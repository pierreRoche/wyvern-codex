import { useEffect, useMemo, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import {
  ARMOR_SLOTS, ELEMENTS, GEAR_SLOTS, signed, talismanLabel,
  weaponCandidates, weaponLabels,
  type BuildData, type Gender, type HunterProfile, type RankFilter, type ResElement, type Talisman,
} from "../../domain/build";
import {
  compareResults, TIME_LIMIT_MS,
  type DiagnosisLine, type SearchOutcome, type SearchProgress, type SearchRequest, type SearchResult, type SearchSort,
} from "../../domain/buildSearch";
import {
  addWanted, forbiddenOptions, mergeNotices, minResInput, sanitizeSearchRequest, sortChanged, wantedChoices, wantedOptions, withFilters,
  type SkillOption,
} from "../../domain/buildSearchRequest";
import { useI18n, type Messages } from "../../i18n";
import type { ProgressMap } from "../../domain/forgeTypes";
import { excludedIds } from "../../domain/craftability";
import type { CraftStates } from "./useCraftStates";
import { startSearch, type SearchHandle } from "../../workers/buildSearchClient";

export interface SearchTabProps {
  data: BuildData;
  talismans: Talisman[];
  progress: ProgressMap;
  /** États de fabrication ; null tant que la Progression et les recettes se chargent (la recherche attend). */
  craft: CraftStates | null;
  showHidden: boolean;
  request: SearchRequest;
  /** Vrai quand `request` et `talismans` sont chargés depuis la base du jeu courant. */
  loaded: boolean;
  onRequest: (r: SearchRequest) => void;
  onOpenResult: (r: SearchResult, request: SearchRequest) => void;
}

/** Nombre de pièces et de joyaux écartés, tels que passés à une recherche. */
type ExcludedCounts = { armor: number; decorations: number };

type Run =
  | { state: "idle" }
  | { state: "running"; progress: SearchProgress; results: SearchResult[]; request: SearchRequest }
  | { state: "done"; outcome: SearchOutcome; request: SearchRequest; excludedCounts: ExcludedCounts; craftUnreadable: boolean }
  | { state: "error" };

/** Champ de recherche d'un talent (liste de suggestions) : un libellé exact choisit le palier, puis le champ se vide. */
function SkillAdd({ testId, placeholder, options, onPick, disabled }: { testId: string; placeholder: string; options: SkillOption[]; onPick: (o: SkillOption) => void; disabled?: boolean }) {
  const [text, setText] = useState("");
  return (
    <>
      <input data-testid={testId} list={`${testId}-list`} placeholder={placeholder} value={text} disabled={disabled}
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

function statusText(run: Run, t: Messages): string | null {
  const s = t.builds.search;
  if (run.state === "running") return s.running(Math.round(run.progress.ratio * 100), run.results.length);
  if (run.state === "error") return s.failed;
  if (run.state !== "done") return null;
  const n = run.outcome.results.length;
  if (run.outcome.status === "timeout") return s.timeout(TIME_LIMIT_MS / 1000, n);
  if (run.outcome.status === "cancelled") return s.cancelled(n);
  return n === 0 ? s.noResult : s.found(n);
}

export function SearchTab(p: SearchTabProps) {
  const { t: tr, lang } = useI18n();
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
    const r = sanitizeSearchRequest(req, data, p.talismans, tr);
    if (r.request === req) return;
    p.onRequest(r.request);
    if (r.warnings.length) setNotices((n) => mergeNotices(n, r.warnings));
  }, [p.loaded, req, data, p.talismans, tr]); // eslint-disable-line react-hooks/exhaustive-deps

  const wanted = useMemo(() => wantedOptions(data, lang), [data, lang]);
  const forbidden = useMemo(() => forbiddenOptions(data, lang), [data, lang]);
  const labels = useMemo(() => weaponLabels(data.weapons.values(), tr), [data.weapons, tr]);
  const weapons = useMemo(() => weaponCandidates(
    data, { hunter: req.hunter, gender: req.gender, rank: req.rank, forgedOnly: req.forgedOnly, showHidden: p.showHidden }, p.progress, lang,
  ).map((w) => ({ id: w.id, label: labels.get(w.id) ?? w.nameFr })), [data, labels, lang, req.hunter, req.gender, req.rank, req.forgedOnly, p.showHidden, p.progress]);
  const weaponLabel = req.weaponId ? (labels.get(req.weaponId) ?? req.weaponId) : "";
  const [weaponText, setWeaponText] = useState(weaponLabel);
  useEffect(() => setWeaponText(weaponLabel), [weaponLabel]);

  const set = (change: Partial<SearchRequest>) => p.onRequest({ ...req, ...change });
  const setFilters = (change: Parameters<typeof withFilters>[1]) => p.onRequest(withFilters(req, change, data, p.progress, p.showHidden));
  const running = run.state === "running";
  const excluded = useMemo(() => {
    if (!p.craft) return undefined;
    const f = { craftableOnly: req.craftableOnly, noEvent: req.noEvent };
    return {
      armor: excludedIds(p.craft.states, data.armor.keys(), f),
      decorations: excludedIds(p.craft.states, data.decorations.keys(), f),
    };
  }, [p.craft, data, req.craftableOnly, req.noEvent]);
  // Nombres affichés : les éléments réservés au Japon ne comptent que s'ils sont affichés (les ensembles passés à la recherche restent complets).
  const excludedShown = useMemo(() => {
    if (!excluded) return undefined;
    const shown = (ids: Set<string>, jp: (id: string) => boolean | undefined) => p.showHidden ? ids.size : [...ids].filter((id) => !jp(id)).length;
    return {
      armor: shown(excluded.armor, (id) => data.armor.get(id)?.jpOnly),
      decorations: shown(excluded.decorations, (id) => data.decorations.get(id)?.jpOnly),
    };
  }, [excluded, data, p.showHidden]);
  const label = (id: string, list: SkillOption[]) => list.find((o) => o.skillId === id)?.label ?? id;

  const launch = () => {
    if (!excluded) return;
    handle.current?.cancel();
    const request = req;
    setRun({ state: "running", progress: { ratio: 0, found: 0, elapsedMs: 0 }, results: [], request });
    handle.current = startSearch({ data, talismans: p.talismans, progress: p.progress, showHidden: p.showHidden, request, lang, excluded }, {
      progress: (progress, results) => {
        if (mounted.current) setRun({ state: "running", progress, results, request });
      },
      done: (outcome) => {
        handle.current = null;
        if (outcome.rejected > 0) void error(`Recherche de builds : ${outcome.rejected} résultat(s) écarté(s) par le contrôle de l'assembleur.`).catch(() => {});
        if (mounted.current) setRun({ state: "done", outcome, request, excludedCounts: { armor: excludedShown?.armor ?? 0, decorations: excludedShown?.decorations ?? 0 }, craftUnreadable: p.craft?.unreadable ?? false });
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
  const status = statusText(run, tr);
  // Filtres et nombres de la recherche terminée, pas des cases cochées depuis.
  const craftDiag = run.state === "done" && run.outcome.results.length === 0 && (run.request.craftableOnly || run.request.noEvent)
    ? (run.craftUnreadable ? tr.builds.search.craftUnreadable : tr.builds.search.diagCraft(run.excludedCounts.armor, run.excludedCounts.decorations)) : null;

  return (
    <section className="build-search" data-testid="search-tab">
      <div className="filters-row">
        <label>
          {tr.builds.profile}{" "}
          <select data-testid="search-hunter" value={req.hunter} onChange={(e) => setFilters({ hunter: e.target.value as HunterProfile })}>
            {(["Blade", "Gunner"] as const).map((h) => <option key={h} value={h}>{tr.terms.hunterTypes[h]}</option>)}
          </select>
        </label>
        <label>
          {tr.builds.character}{" "}
          <select data-testid="search-gender" value={req.gender} onChange={(e) => setFilters({ gender: e.target.value as Gender })}>
            {(["Male", "Female"] as const).map((g) => <option key={g} value={g}>{tr.terms.genders[g]}</option>)}
          </select>
        </label>
        <label>
          {tr.builds.rank}{" "}
          <select data-testid="search-rank" value={req.rank} onChange={(e) => setFilters({ rank: e.target.value as RankFilter })}>
            <option value="all">{tr.builds.allRanks}</option>
            {(["LR", "HR", "G"] as const).map((r) => <option key={r} value={r}>{tr.builds.ranks[r]}</option>)}
          </select>
        </label>
        <label>
          <input type="checkbox" data-testid="search-forged-only" checked={req.forgedOnly} onChange={(e) => setFilters({ forgedOnly: e.target.checked })} />{" "}
          {tr.builds.forgedOnly}
        </label>
        <label>
          <input type="checkbox" data-testid="search-craftable-only" checked={req.craftableOnly} onChange={(e) => set({ craftableOnly: e.target.checked })} />{" "}
          {tr.builds.search.craftableOnly}
        </label>
        <label>
          <input type="checkbox" data-testid="search-no-event" checked={req.noEvent} onChange={(e) => set({ noEvent: e.target.checked })} />{" "}
          {tr.builds.search.noEvent}
        </label>
      </div>
      {excluded && (req.craftableOnly || req.noEvent) ? (
        <p className="meta" data-testid="search-excluded">
          {p.craft?.unreadable ? tr.builds.search.craftUnreadable
            : <>{tr.builds.search.excluded(excludedShown?.armor ?? 0, excludedShown?.decorations ?? 0)}{p.craft && !p.craft.jewelRecipes ? tr.builds.search.jewelsNotFiltered : ""}</>}
        </p>
      ) : null}
      {req.craftableOnly && p.craft && p.craft.progressionAvailable && !p.craft.unreadable && p.craft.doneQuests < 5 ? <p className="meta" data-testid="search-tick-progression">{tr.builds.search.tickProgression}</p> : null}
      <div className="filters-row">
        <label>
          {tr.builds.search.weapon}{" "}
          <input data-testid="search-weapon" list="search-weapon-list" placeholder={tr.builds.search.noWeapon} value={weaponText} onChange={(e) => {
            setWeaponText(e.target.value);
            const o = weapons.find((x) => x.label === e.target.value);
            if (o) set({ weaponId: o.id });
            else if (e.target.value.trim() === "" && req.weaponId !== null) set({ weaponId: null });
          }} />
          <datalist id="search-weapon-list">{weapons.map((w) => <option key={w.id} value={w.label} />)}</datalist>
        </label>
        {req.weaponId ? <button data-testid="search-weapon-clear" title={tr.builds.gear.remove} onClick={() => set({ weaponId: null })}>×</button> : null}
        <label>
          {tr.builds.slots.talisman}{" "}
          <select data-testid="search-talisman" value={req.talismanId ?? ""} onChange={(e) => set({ talismanId: e.target.value || null })}>
            <option value="">{tr.builds.gear.noTalisman}</option>
            {p.talismans.map((t) => <option key={t.id} value={t.id}>{talismanLabel(t, data.trees, tr)}</option>)}
          </select>
        </label>
      </div>
      <div className="filters-row">
        <b>{tr.builds.search.wantedTitle}</b>
        {req.wanted.map((id) => (
          <span key={id} className="chip static" data-testid="search-skill" data-id={id}>
            {label(id, wanted)}
            <button data-testid="search-skill-remove" aria-label={tr.builds.search.removeSkill} onClick={() => set({ wanted: req.wanted.filter((x) => x !== id) })}>×</button>
          </span>
        ))}
        <SkillAdd testId="search-skill-add" placeholder={tr.builds.search.addSkill} options={wantedChoices(wanted, req)} onPick={(o) => p.onRequest(addWanted(req, o, data))} />
      </div>
      <div className="filters-row">
        <b>{tr.builds.search.minRes}</b>
        {ELEMENTS.map((e: ResElement) => (
          <label key={e}>
            {tr.terms.elements[e]}{" "}
            <ResInput e={e} req={req} onRequest={p.onRequest} />
          </label>
        ))}
      </div>
      <div className="filters-row">
        <label>
          <input type="checkbox" data-testid="search-no-negative" checked={req.noNegative} onChange={(e) => set({ noNegative: e.target.checked })} />{" "}
          {tr.builds.search.noNegative}
        </label>
        {req.noNegative ? null : (
          <>
            {req.forbidden.map((id) => (
              <span key={id} className="chip static negative" data-testid="search-forbid" data-id={id}>
                {label(id, forbidden)}
                <button data-testid="search-forbid-remove" aria-label={tr.builds.search.removeSkill} onClick={() => set({ forbidden: req.forbidden.filter((x) => x !== id) })}>×</button>
              </span>
            ))}
            <SkillAdd testId="search-forbid-add" placeholder={tr.builds.search.addSkill} options={forbidden.filter((o) => !req.forbidden.includes(o.skillId))}
              onPick={(o) => set({ forbidden: [...req.forbidden, o.skillId] })} />
          </>
        )}
      </div>
      <div className="filters-row">
        <label>
          {tr.builds.search.sort}{" "}
          <select data-testid="search-sort" value={req.sort} onChange={(e) => set({ sort: e.target.value as SearchSort })}>
            {(["defense", "jewels", "resistance", "forged"] as const).map((s) => <option key={s} value={s}>{tr.builds.search.sorts[s]}</option>)}
          </select>
        </label>
        {req.sort === "resistance" ? (
          <select data-testid="search-sort-element" aria-label={tr.builds.search.element} value={req.sortElement} onChange={(e) => set({ sortElement: e.target.value as ResElement })}>
            {ELEMENTS.map((e) => <option key={e} value={e}>{tr.terms.elements[e]}</option>)}
          </select>
        ) : null}
        <button data-testid="search-run" disabled={req.wanted.length === 0 || running || !p.craft} onClick={launch}>{tr.builds.search.run}</button>
        {running ? <button data-testid="search-cancel" onClick={() => handle.current?.cancel()}>{tr.builds.search.cancel}</button> : null}
      </div>
      {req.wanted.length === 0 ? <p className="meta" data-testid="search-need-skill">{tr.builds.search.needSkill}</p> : null}
      {notices.length ? (
        <ul data-testid="search-notices">
          {notices.map((n, i) => <li key={`${i}-${n}`} className="warn">{n}</li>)}
        </ul>
      ) : null}
      {running ? <progress data-testid="search-progress" max={1} value={run.progress.ratio} /> : null}
      {status ? <p data-testid="search-status" data-state={run.state === "done" ? run.outcome.status : run.state}>{status}</p> : null}
      {run.state === "done" && sortChanged(run.request, req) ? <p className="meta">{tr.builds.search.rerun}</p> : null}
      {diagnosis.length || craftDiag ? (
        <ul data-testid="search-diagnosis">
          {craftDiag ? <li className="warn" data-testid="search-diag-craft">{craftDiag}</li> : null}
          {diagnosis.map((d) => <li key={d.id} className="warn" data-testid="search-diagnosis-line">{d.text}</li>)}
        </ul>
      ) : null}
      <ol className="search-results">
        {sorted.map((r) => (
          <li key={r.key} className="search-result" data-testid="search-result" data-key={r.key}>
            <div className="search-result-head">
              <b data-testid="search-result-defense">{tr.builds.result.defense(String(r.result.defense.base ?? "—"), String(r.result.defense.max ?? "—"))}</b>
              <span>{tr.builds.search.jewelCount(r.jewelCount)}</span>
              <span className="meta">{tr.builds.search.forgedCount(r.forgedCount)}</span>
              <button data-testid="search-open" onClick={() => p.onOpenResult(r, shownRequest)}>{tr.builds.search.open}</button>
            </div>
            <ul className="search-pieces">
              {ARMOR_SLOTS.map((s) => <li key={s}>{tr.builds.slots[s]} : {data.armor.get(r.armor[s])?.nameFr ?? r.armor[s]}</li>)}
            </ul>
            {GEAR_SLOTS.some((g) => r.jewels[g].length) ? (
              <p className="meta" data-testid="search-result-jewels">
                {tr.builds.search.jewels} : {GEAR_SLOTS.filter((g) => r.jewels[g].length).map((g) =>
                  `${tr.builds.slots[g]} : ${r.jewels[g].map((j) => data.decorations.get(j)?.nameFr ?? j).join(", ")}`).join(" · ")}
              </p>
            ) : null}
            <p>
              {r.result.active.map((s) => (
                <span key={s.skillId} className={s.negative ? "chip static negative" : "chip static"} data-testid="search-result-skill"
                  data-negative={String(s.negative)}>{s.nameFr}</span>
              ))}
            </p>
            <p className="meta">
              {ELEMENTS.map((e) => `${tr.terms.elements[e]} ${r.result.res[e] === null ? "—" : signed(r.result.res[e]!)}`).join(" · ")}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
