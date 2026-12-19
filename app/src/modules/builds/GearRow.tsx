import { useEffect, useMemo, useRef, useState } from "react";
import { error } from "@tauri-apps/plugin-log";
import type { GameDb } from "../../data/gameDb";
import { loadRecipe } from "../../data/queries/builds";
import {
  armorCandidates, elementPoints, freeSlots, gearId, isTorsoUp, jewelCandidates, pointsText, slotCount,
  talismanLabel, toPoints, usedSlots, weaponCandidates, weaponLabels,
  type Build, type BuildData, type BuildRank, type GearSlot, type RankFilter, type Talisman,
} from "../../domain/build";
import type { CraftState } from "../../domain/craftability";
import { useI18n } from "../../i18n";
import type { CraftStates } from "./useCraftStates";
import type { ProgressMap, ProgressState, Recipes } from "../../domain/forgeTypes";

export interface GearRowProps {
  slot: GearSlot;
  build: Build;
  data: BuildData;
  talismans: Talisman[];
  progress: ProgressMap;
  showHidden: boolean;
  forgedOnly: boolean;
  /** États de fabrication ; null tant qu'ils se chargent (aucune mention). */
  craft: CraftStates | null;
  db: GameDb;
  onGear: (slot: GearSlot, id: string | null) => void;
  onAddJewel: (slot: GearSlot, decorationId: string) => void;
  onRemoveJewel: (slot: GearSlot, index: number) => void;
  onProgress: (id: string, s: ProgressState | null) => void;
  onOpen: (id: string) => void;
}

/** Champ de recherche par nom : un libellé exact de la liste choisit l'élément. */
function Picker({ slot, options, selected, onPick, placeholder }: {
  placeholder: string; slot: GearSlot; options: { id: string; label: string; name?: string }[]; selected: string; onPick: (id: string) => void;
}) {
  const [text, setText] = useState(selected);
  useEffect(() => setText(selected), [selected]);
  const listId = `build-list-${slot}`;
  return (
    <>
      <input
        data-testid={`build-pick-${slot}`}
        list={listId}
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          // Le nom seul reste accepté quand le libellé porte une mention (pas encore accessible…).
          const o = options.find((x) => x.label === e.target.value) ?? options.find((x) => x.name === e.target.value);
          if (o) {
            // Le champ garde le nom seul, même si la liste proposait le libellé avec mention
            // (et même si la même pièce est choisie à nouveau : `selected` ne change pas alors).
            if (o.name !== undefined) setText(o.name);
            onPick(o.id);
          }
        }}
      />
      <datalist id={listId}>
        {options.map((o) => <option key={o.id} value={o.label} />)}
      </datalist>
    </>
  );
}

function RecipeView({ slot, recipe, onOpen }: { slot: GearSlot; recipe: Recipes | null | "error"; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  if (recipe === null) return <p className="meta">{t.builds.gear.recipeLoading}</p>;
  if (recipe === "error") return <p className="warn">{t.builds.gear.recipeError}</p>;
  const lines = [
    ...recipe.create.map((l) => ({ kind: t.builds.gear.create, l })),
    ...recipe.upgrade.map((l) => ({ kind: t.builds.gear.upgrade, l })),
  ];
  if (lines.length === 0) return <p className="meta" data-testid={`build-recipe-list-${slot}`}>{t.builds.gear.recipeUnknown}</p>;
  return (
    <ul className="build-recipe" data-testid={`build-recipe-list-${slot}`}>
      {lines.map(({ kind, l }) => (
        <li key={`${kind}-${l.itemId}`}>
          <span className="detail">{kind} : </span>
          <button className="link" onClick={() => onOpen(l.itemId)}>{l.itemName}</button> ×{l.quantity}
        </li>
      ))}
    </ul>
  );
}

export function GearRow(p: GearRowProps) {
  const { t: tr, lang } = useI18n();
  const { slot, build, data } = p;
  const [rank, setRank] = useState<RankFilter>("all");
  // undefined : recette fermée ; null : chargement.
  const [recipe, setRecipe] = useState<Recipes | null | "error" | undefined>(undefined);
  const id = gearId(build, slot);
  // Identifiant dont la recette est demandée : un résultat tardif d'une autre pièce est ignoré.
  const recipeFor = useRef<string | null>(null);
  useEffect(() => {
    recipeFor.current = null;
    setRecipe(undefined);
  }, [id]);

  const craftMark = (itemId: string): string | null => {
    const s: CraftState | undefined = p.craft?.states.get(itemId);
    return s === "locked" ? tr.builds.gear.craftLocked
      : s === "event" ? tr.builds.gear.craftEvent
      : s === "unknown" ? tr.builds.gear.craftUnknown : null;
  };
  // Libellé d'une pièce d'armure dans la liste (avec mention) ; le champ, lui, garde le nom seul.
  const armorLabel = (a: { id: string; nameFr: string }) => {
    const m = craftMark(a.id);
    return m ? `${a.nameFr} — ${m}` : a.nameFr;
  };

  const labels = useMemo(() => weaponLabels(data.weapons.values(), tr), [data.weapons, tr]);
  const options = useMemo(() => {
    const f = { hunter: build.hunter, gender: build.gender, rank, forgedOnly: p.forgedOnly, showHidden: p.showHidden };
    if (slot === "weapon") return weaponCandidates(data, f, p.progress, lang).map((w) => ({ id: w.id, label: labels.get(w.id) ?? w.nameFr }));
    if (slot === "talisman") return [];
    return armorCandidates(data, slot, f, p.progress, lang).map((a) => ({ id: a.id, label: armorLabel(a), name: a.nameFr }));
  }, [data, labels, lang, slot, build.hunter, build.gender, rank, p.forgedOnly, p.showHidden, p.progress, p.craft, tr]);

  const weapon = slot === "weapon" && id !== null ? data.weapons.get(id) : undefined;
  const selected = id === null || slot === "talisman" ? "" : slot === "weapon" ? (weapon ? (labels.get(weapon.id) ?? weapon.nameFr) : id) : (data.armor.get(id)?.nameFr ?? id);
  const state = id !== null ? (p.progress.get(id) ?? null) : null;
  const total = slotCount(build, slot, data, p.talismans);
  const used = usedSlots(build.jewels[slot], data);
  const free = freeSlots(build, slot, data, p.talismans);
  const torso = isTorsoUp(build, slot, data);
  const points = pointsText(toPoints(elementPoints(build, slot, data, p.talismans)), data.trees);

  const toggleRecipe = () => {
    if (recipe !== undefined) {
      recipeFor.current = null;
      setRecipe(undefined);
      return;
    }
    if (id === null) return;
    setRecipe(null);
    recipeFor.current = id;
    loadRecipe(p.db, id)
      .then((r) => {
        if (recipeFor.current === id) setRecipe(r);
      })
      .catch((e) => {
        void error(`Builds : recette illisible (${id}) : ${String(e)}`).catch(() => {});
        if (recipeFor.current === id) setRecipe("error");
      });
  };

  return (
    <div className="build-row" data-testid={`build-row-${slot}`} data-id={id ?? ""}>
      <div className="build-row-head">
        <b>{tr.builds.slots[slot]}</b>
        {slot === "talisman" ? (
          <select data-testid="build-talisman" value={id ?? ""} onChange={(e) => p.onGear(slot, e.target.value || null)}>
            <option value="">{tr.builds.gear.noTalisman}</option>
            {p.talismans.map((t) => <option key={t.id} value={t.id}>{talismanLabel(t, data.trees, tr)}</option>)}
          </select>
        ) : (
          <>
            <Picker placeholder={tr.builds.gear.pickPlaceholder} slot={slot} options={options} selected={selected} onPick={(x) => p.onGear(slot, x)} />
            <select data-testid={`build-rank-${slot}`} aria-label={tr.builds.rank} value={rank} onChange={(e) => setRank(e.target.value as RankFilter)}>
              <option value="all">{tr.builds.allRanks}</option>
              {(["LR", "HR", "G"] as const satisfies readonly BuildRank[]).map((r) => <option key={r} value={r}>{tr.builds.ranks[r]}</option>)}
            </select>
          </>
        )}
        {id !== null ? <button data-testid={`build-clear-${slot}`} title={tr.builds.gear.remove} onClick={() => p.onGear(slot, null)}>×</button> : null}
      </div>
      {id !== null ? (
        <div className="build-row-detail">
          {torso ? <span data-testid={`build-torso-${slot}`}>{tr.builds.gear.torsoUp}</span> : null}
          <span data-testid={`build-points-${slot}`}>{points || (torso ? "" : tr.builds.gear.noPoints)}</span>
          {craftMark(id) ? <span className="unforged" data-testid={`build-craft-${slot}`}>{craftMark(id)}</span> : null}
          {slot !== "talisman" && state !== "forged" ? (
            <>
              <span className="unforged" data-testid={`build-unforged-${slot}`}>{tr.builds.gear.unforged}</span>
              <button className="link" data-testid={`build-recipe-${slot}`} onClick={toggleRecipe}>{tr.builds.gear.recipe}</button>
              <button data-testid={`build-goal-${slot}`} aria-pressed={state === "goal"}
                onClick={() => p.onProgress(id, state === "goal" ? null : "goal")}>
                {state === "goal" ? tr.builds.gear.goalOn : tr.builds.gear.goalOff}
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {recipe !== undefined ? <RecipeView slot={slot} recipe={recipe} onOpen={p.onOpen} /> : null}
      {total > 0 ? (
        <div className="build-jewels">
          <span data-testid={`build-slots-${slot}`} title={tr.builds.gear.slotsUsed(used, total)}>
            {"●".repeat(Math.min(used, total))}{"○".repeat(Math.max(0, total - used))}
          </span>
          {build.jewels[slot].map((j, i) => (
            <span key={`${j}-${i}`} className="chip static" data-testid={`build-jewel-${slot}`} title={craftMark(j) ?? undefined}>
              {data.decorations.get(j)?.nameFr ?? j}
              {craftMark(j) ? <small className="craft-mark" data-testid={`build-jewel-craft-${slot}`}>{craftMark(j)}</small> : null}
              <button data-testid={`build-jewel-remove-${slot}`} aria-label={tr.builds.gear.removeJewel} onClick={() => p.onRemoveJewel(slot, i)}>×</button>
            </span>
          ))}
          {free > 0 ? (
            <select data-testid={`build-jewel-add-${slot}`} value="" onChange={(e) => {
              if (e.target.value) p.onAddJewel(slot, e.target.value);
            }}>
              <option value="">{tr.builds.gear.addJewel(free)}</option>
              {jewelCandidates(data, free, lang).map((d) => (
                <option key={d.id} value={d.id}>{`${d.nameFr}${craftMark(d.id) ? ` — ${craftMark(d.id)}` : ""} (${d.slots}) : ${pointsText(d.skills, data.trees)}`}</option>
              ))}
            </select>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
