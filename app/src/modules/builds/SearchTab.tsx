import { useEffect, useMemo, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import {
  ARMOR_SLOTS, ELEMENT_LABELS, ELEMENTS, GEAR_SLOTS, GENDER_LABELS, HUNTER_LABELS, RANK_LABELS, signed, SLOT_LABELS, talismanLabel,
  weaponCandidates, weaponLabels,
  type BuildData, type BuildRank, type Gender, type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "../../domain/build";
import {
  compareResults, SORT_LABELS, TIME_LIMIT_MS,
  type DiagnosisLine, type SearchOutcome, type SearchProgress, type SearchRequest, type SearchResult, type SearchSort,
} from "../../domain/buildSearch";
import {
  addWanted, forbiddenOptions, mergeNotices, minResInput, sanitizeSearchRequest, sortChanged, wantedChoices, wantedOptions, withFilters,
  type SkillOption,
} from "../../domain/buildSearchRequest";
import { useI18n } from "../../i18n";
import type { ProgressMap } from "../../domain/forgeTypes";
import { startSearch, type SearchHandle } from "../../workers/buildSearchClient";

export interface SearchTabProps {
  data: BuildData;
  talismans: Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  request: SearchRequest;
  /** Vrai quand `request` et `talismans` sont chargés depuis la base du jeu courant. */
  loaded: boolean;
  onRequest: (r: SearchRequest) => void;
  onOpenResult: (r: SearchResult, request: SearchRequest) => void;
}

type Run =
  | { state: "idle" }
  | { state: "running"; progress: SearchProgress; results: SearchResult[]; request: SearchRequest }
  | { state: "done"; outcome: SearchOutcome; request: SearchRequest }
  | { state: "error" };

/** Champ de recherche d'un talent (liste de suggestions) : un libellé exact choisit le palier, puis le champ se vide. */
function SkillAdd({ testId, options, onPick, disabled }: { testId: string; options: SkillOption[]; onPick: (o: SkillOption) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  return (
    <>
      <input data-testid={testId} list={`${testId}-list`} placeholder="Ajouter un talent…" value={text} disabled={disabled}
        onChange={(e) => {
          const o = options.find((x) => x.label === e.target.value);
          if (o) {
            onPick(o);
            setText("");
          } else setText(e.target.value);
        }} />
      <datalist id={`${testId}-list`}>
        {options.map((o) => <option key={o.skillId} value={o.label} />)}
      </datalist>
    </>
  );
}

/**
 * Résistance minimale : le champ garde son propre texte (une saisie partielle comme « - » reste affichée) ; la demande ne change
 * que pour un texte vide ou un entier valide. Le texte suit la demande quand elle change ailleurs.
 */
function ResInput({ e, req, onRequest }: { e: ResElement; req: SearchRequest; onRequest: (r: SearchRequest) => void }) {
  const value = req.minRes[e];
  const [text, setText] = useState(value === undefined ? "" : String(value));
  useEffect(() => {
    setText((t) => {
      const parsed = minResInput(req, e, t);
      return parsed !== null && parsed.minRes[e] === value ? t : value === undefined ? "" : String(value);
    });
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input className="res-input" data-testid={`search-res-${e}`} inputMode="numeric" value={text}
      onChange={(ev) => {
        setText(ev.target.value);
        const next = minResInput(req, e, ev.target.value);
        if (next) onRequest(next);
      }} />
  );
}

function statusText(run: Run): string | null {
  if (run.state === "running") return `Recherche… ${Math.round(run.progress.ratio * 100)} % · ${run.results.length} build(s) trouvé(s)`;
  if (run.state === "error") return "Recherche impossible.";
  if (run.state !== "done") return null;
  const n = run.outcome.results.length;
  if (run.outcome.status === "timeout") return `Recherche interrompue après ${TIME_LIMIT_MS / 1000} s : résultats partiels (${n}).`;
  if (run.outcome.status === "cancelled") return `Recherche annulée : résultats partiels (${n}).`;
  return n === 0 ? "Aucun build ne répond à la demande." : `${n} build${n > 1 ? "s" : ""} trouvé${n > 1 ? "s" : ""}.`;
}

export function SearchTab(p: SearchTabProps) {
  const tr = useI18n().t;
  const { data, request: req } = p;
  const [run, setRun] = useState<Run>({ state: "idle" });
  const [notices, setNotices] = useState<string[]>([]);
  const handle = useRef<SearchHandle | null>(null);
  // Démontage : plus aucune mise à jour d'état (l'annulation rappelle `done` immédiatement).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      handle.current?.cancel();
    };
  }, []);

  // Talent, arme ou talisman de la demande disparus : retirés, enregistrés, signalés. Doublons retirés : enregistrés sans avertissement.
  useEffect(() => {
    if (!p.loaded) return;
    const r = sanitizeSearchRequest(req, data, p.talismans);
    if (r.request === req) return;
    p.onRequest(r.request);
    if (r.warnings.length) setNotices((n) => mergeNotices(n, r.warnings));
  }, [p.loaded, req, data, p.talismans]); // eslint-disable-line react-hooks/exhaustive-deps

  const wanted = useMemo(() => wantedOptions(data), [data]);
  const forbidden = useMemo(() => forbiddenOptions(data), [data]);
  const labels = useMemo(() => weaponLabels(data.weapons.values(), tr), [data.weapons, tr]);
  const weapons = useMemo(() => weaponCandidates(
    data, { hunter: req.hunter, gender: req.gender, rank: req.rank, forgedOnly: req.forgedOnly, showHidden: p.showHidden }, p.progress,
  ).map((w) => ({ id: w.id, label: labels.get(w.id) ?? w.nameFr })), [data, labels, req.hunter, req.gender, req.rank, req.forgedOnly, p.showHidden, p.progress]);
  const weaponLabel = req.weaponId ? (labels.get(req.weaponId) ?? req.weaponId) : "";
  const [weaponText, setWeaponText] = useState(weaponLabel);
  useEffect(() => setWeaponText(weaponLabel), [weaponLabel]);

  const set = (change: Partial<SearchRequest>) => p.onRequest({ ...req, ...change });
  const setFilters = (change: Parameters<typeof withFilters>[1]) => p.onRequest(withFilters(req, change, data, p.progress, p.showHidden));
  const running = run.state === "running";
  const label = (id: string, list: SkillOption[]) => list.find((o) => o.skillId === id)?.label ?? id;

  const launch = () => {
    handle.current?.cancel();
    const request = req;
    setRun({ state: "running", progress: { ratio: 0, found: 0, elapsedMs: 0 }, results: [], request });
    handle.current = startSearch({ data, talismans: p.talismans, progress: p.progress, showHidden: p.showHidden, request }, {
      progress: (progress, results) => {
        if (mounted.current) setRun({ state: "running", progress, results, request });
      },
      done: (outcome) => {
        handle.current = null;
        if (outcome.rejected > 0) void error(`Recherche de builds : ${outcome.rejected} résultat(s) écarté(s) par le contrôle de l'assembleur.`).catch(() => {});
        if (mounted.current) setRun({ state: "done", outcome, request });
      },
      error: (message) => {
        handle.current = null;
        void error(`Recherche de builds : échec du worker : ${message}`).catch(() => {});
        if (mounted.current) setRun({ state: "error" });
      },
    });
  };

  const shownRequest = run.state === "running" || run.state === "done" ? run.request : req;
  const results = run.state === "running" ? run.results : run.state === "done" ? run.outcome.results : [];
  // Changer le tri retrie les résultats affichés ; une nouvelle recherche donne les 50 meilleurs selon ce tri.
  const sorted = useMemo(() => [...results].sort((a, b) => compareResults(a, b, req.sort, req.sortElement)), [results, req.sort, req.sortElement]);
  const diagnosis: DiagnosisLine[] = run.state === "done" ? (run.outcome.diagnosis ?? []) : [];
  const status = statusText(run);

  return (
    <section className="build-search" data-testid="search-tab">
      <div className="filters-row">
        <label>
          Profil{" "}
          <select data-testid="search-hunter" value={req.hunter} onChange={(e) => setFilters({ hunter: e.target.value as HunterProfile })}>
            {(Object.keys(HUNTER_LABELS) as HunterProfile[]).map((h) => <option key={h} value={h}>{HUNTER_LABELS[h]}</option>)}
          </select>
        </label>
        <label>
          Personnage{" "}
          <select data-testid="search-gender" value={req.gender} onChange={(e) => setFilters({ gender: e.target.value as Gender })}>
            {(Object.keys(GENDER_LABELS) as Gender[]).map((g) => <option key={g} value={g}>{GENDER_LABELS[g]}</option>)}
          </select>
        </label>
        <label>
          Rang{" "}
          <select data-testid="search-rank" value={req.rank} onChange={(e) => setFilters({ rank: e.target.value as RankFilter })}>
            <option value="all">Tous les rangs</option>
            {(Object.keys(RANK_LABELS) as BuildRank[]).map((r) => <option key={r} value={r}>{RANK_LABELS[r]}</option>)}
          </select>
        </label>
        <label>
          <input type="checkbox" data-testid="search-forged-only" checked={req.forgedOnly} onChange={(e) => setFilters({ forgedOnly: e.target.checked })} />{" "}
          Seulement mes pièces forgées
        </label>
      </div>
      <div className="filters-row">
        <label>
          Arme{" "}
          <input data-testid="search-weapon" list="search-weapon-list" placeholder="Aucune arme" value={weaponText} onChange={(e) => {
            setWeaponText(e.target.value);
            const o = weapons.find((x) => x.label === e.target.value);
            if (o) set({ weaponId: o.id });
            else if (e.target.value.trim() === "" && req.weaponId !== null) set({ weaponId: null });
          }} />
          <datalist id="search-weapon-list">{weapons.map((w) => <option key={w.id} value={w.label} />)}</datalist>
        </label>
        {req.weaponId ? <button data-testid="search-weapon-clear" title="Retirer" onClick={() => set({ weaponId: null })}>×</button> : null}
        <label>
          Talisman{" "}
          <select data-testid="search-talisman" value={req.talismanId ?? ""} onChange={(e) => set({ talismanId: e.target.value || null })}>
            <option value="">Aucun talisman</option>
            {p.talismans.map((t) => <option key={t.id} value={t.id}>{talismanLabel(t, data.trees)}</option>)}
          </select>
        </label>
      </div>
      <div className="filters-row">
        <b>Talents voulus</b>
        {req.wanted.map((id) => (
          <span key={id} className="chip static" data-testid="search-skill" data-id={id}>
            {label(id, wanted)}
            <button data-testid="search-skill-remove" aria-label="Retirer le talent" onClick={() => set({ wanted: req.wanted.filter((x) => x !== id) })}>×</button>
          </span>
        ))}
        <SkillAdd testId="search-skill-add" options={wantedChoices(wanted, req)} onPick={(o) => p.onRequest(addWanted(req, o, data))} />
      </div>
      <div className="filters-row">
        <b>Résistances minimales</b>
        {ELEMENTS.map((e: ResElement) => (
          <label key={e}>
            {ELEMENT_LABELS[e]}{" "}
            <ResInput e={e} req={req} onRequest={p.onRequest} />
          </label>
        ))}
      </div>
      <div className="filters-row">
        <label>
          <input type="checkbox" data-testid="search-no-negative" checked={req.noNegative} onChange={(e) => set({ noNegative: e.target.checked })} />{" "}
          Aucun talent négatif
        </label>
        {req.noNegative ? null : (
          <>
            {req.forbidden.map((id) => (
              <span key={id} className="chip static negative" data-testid="search-forbid" data-id={id}>
                {label(id, forbidden)}
                <button data-testid="search-forbid-remove" aria-label="Retirer le talent" onClick={() => set({ forbidden: req.forbidden.filter((x) => x !== id) })}>×</button>
              </span>
            ))}
            <SkillAdd testId="search-forbid-add" options={forbidden.filter((o) => !req.forbidden.includes(o.skillId))}
              onPick={(o) => set({ forbidden: [...req.forbidden, o.skillId] })} />
          </>
        )}
      </div>
      <div className="filters-row">
        <label>
          Tri{" "}
          <select data-testid="search-sort" value={req.sort} onChange={(e) => set({ sort: e.target.value as SearchSort })}>
            {(Object.keys(SORT_LABELS) as SearchSort[]).map((s) => <option key={s} value={s}>{SORT_LABELS[s]}</option>)}
          </select>
        </label>
        {req.sort === "resistance" ? (
          <select data-testid="search-sort-element" aria-label="Élément" value={req.sortElement} onChange={(e) => set({ sortElement: e.target.value as ResElement })}>
            {ELEMENTS.map((e) => <option key={e} value={e}>{ELEMENT_LABELS[e]}</option>)}
          </select>
        ) : null}
        <button data-testid="search-run" disabled={req.wanted.length === 0 || running} onClick={launch}>Rechercher</button>
        {running ? <button data-testid="search-cancel" onClick={() => handle.current?.cancel()}>Annuler</button> : null}
      </div>
      {req.wanted.length === 0 ? <p className="meta" data-testid="search-need-skill">Choisir au moins un talent voulu pour lancer la recherche.</p> : null}
      {notices.length ? (
        <ul data-testid="search-notices">
          {notices.map((n, i) => <li key={`${i}-${n}`} className="warn">{n}</li>)}
        </ul>
      ) : null}
      {running ? <progress data-testid="search-progress" max={1} value={run.progress.ratio} /> : null}
      {status ? <p data-testid="search-status" data-state={run.state === "done" ? run.outcome.status : run.state}>{status}</p> : null}
      {run.state === "done" && sortChanged(run.request, req) ? <p className="meta">Relancer la recherche pour obtenir les 50 meilleurs selon ce tri.</p> : null}
      {diagnosis.length ? (
        <ul data-testid="search-diagnosis">
          {diagnosis.map((d) => <li key={d.id} className="warn" data-testid="search-diagnosis-line">{d.text}</li>)}
        </ul>
      ) : null}
      <ol className="search-results">
        {sorted.map((r) => (
          <li key={r.key} className="search-result" data-testid="search-result" data-key={r.key}>
            <div className="search-result-head">
              <b data-testid="search-result-defense">Défense {r.result.defense.base ?? "—"} → {r.result.defense.max ?? "—"}</b>
              <span>{r.jewelCount} joyau{r.jewelCount > 1 ? "x" : ""}</span>
              <span className="meta">{r.forgedCount}/5 forgée{r.forgedCount > 1 ? "s" : ""}</span>
              <button data-testid="search-open" onClick={() => p.onOpenResult(r, shownRequest)}>Ouvrir dans l'assembleur</button>
            </div>
            <ul className="search-pieces">
              {ARMOR_SLOTS.map((s) => <li key={s}>{SLOT_LABELS[s]} : {data.armor.get(r.armor[s])?.nameFr ?? r.armor[s]}</li>)}
            </ul>
            {GEAR_SLOTS.some((g) => r.jewels[g].length) ? (
              <p className="meta" data-testid="search-result-jewels">
                Joyaux : {GEAR_SLOTS.filter((g) => r.jewels[g].length).map((g) =>
                  `${SLOT_LABELS[g]} : ${r.jewels[g].map((j) => data.decorations.get(j)?.nameFr ?? j).join(", ")}`).join(" · ")}
              </p>
            ) : null}
            <p>
              {r.result.active.map((s) => (
                <span key={s.skillId} className={s.negative ? "chip static negative" : "chip static"} data-testid="search-result-skill"
                  data-negative={String(s.negative)}>{s.nameFr}</span>
              ))}
            </p>
            <p className="meta">
              {ELEMENTS.map((e) => `${ELEMENT_LABELS[e]} ${r.result.res[e] === null ? "—" : signed(r.result.res[e]!)}`).join(" · ")}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
