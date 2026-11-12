// app/src/domain/build.ts
import type { ArmorProfile } from "./collectionStats";
import { WEAPON_TYPE_LABELS } from "../data/queries/weapon";
import type { ProgressMap } from "./forgeTypes";

export const ARMOR_SLOTS = ["Head", "Body", "Arms", "Waist", "Legs"] as const;
export type ArmorSlotId = (typeof ARMOR_SLOTS)[number];
export type GearSlot = "weapon" | ArmorSlotId | "talisman";
export const GEAR_SLOTS: readonly GearSlot[] = ["weapon", ...ARMOR_SLOTS, "talisman"];
export const SLOT_LABELS: Record<GearSlot, string> = {
  weapon: "Arme", Head: "Tête", Body: "Torse", Arms: "Bras", Waist: "Taille", Legs: "Jambes", talisman: "Talisman",
};
export type HunterProfile = "Blade" | "Gunner";
export type Gender = "Male" | "Female";
export const HUNTER_LABELS: Record<HunterProfile, string> = { Blade: "Lame", Gunner: "Artilleur" };
export const GENDER_LABELS: Record<Gender, string> = { Male: "Homme", Female: "Femme" };
export type BuildRank = "LR" | "HR" | "G";
export type RankFilter = BuildRank | "all";
export const RANK_LABELS: Record<BuildRank, string> = { LR: "Rang Bas", HR: "Rang Haut", G: "Rang G" };
export const ELEMENTS = ["fire", "water", "thunder", "ice", "dragon"] as const;
export type ResElement = (typeof ELEMENTS)[number];
export const ELEMENT_LABELS: Record<ResElement, string> = { fire: "Feu", water: "Eau", thunder: "Foudre", ice: "Glace", dragon: "Dragon" };
export const GUNNER_WEAPON_TYPES: readonly string[] = ["bow", "light_bowgun", "heavy_bowgun"];
export const MAX_TALISMAN_POINTS = 20;
export const MAX_TALISMAN_SLOTS = 3;
/** Nombre maximal de talents actifs en MH4U (null : aucune limite) ; source : spec, « Écarts d'implémentation ». */
export const MAX_ACTIVE_SKILLS: number | null = null;

export interface SkillPoints { treeId: string; points: number }
export type Resistances = Record<ResElement, number | null>;
export interface BuildArmor {
  id: string; nameFr: string; slot: ArmorSlotId; rank: BuildRank | null; defense: number | null; maxDefense: number | null;
  res: Resistances; gender: string; hunterType: string; slots: number; jpOnly: boolean; skills: SkillPoints[];
}
export interface BuildWeapon { id: string; nameFr: string; type: string; rank: BuildRank | null; slots: number; jpOnly: boolean }
export interface BuildDecoration { id: string; nameFr: string; slots: number; jpOnly: boolean; skills: SkillPoints[] }
export interface SkillThreshold { skillId: string; points: number; nameFr: string }
export interface SkillTree { id: string; nameFr: string; thresholds: SkillThreshold[] }
export interface BuildData {
  armor: ReadonlyMap<string, BuildArmor>;
  weapons: ReadonlyMap<string, BuildWeapon>;
  decorations: ReadonlyMap<string, BuildDecoration>;
  trees: ReadonlyMap<string, SkillTree>;
  torsoUpTreeId: string | null;
}
export interface Talisman { id: string; name: string; skill1: SkillPoints; skill2: SkillPoints | null; slots: number }
export interface Build {
  id: string; name: string; hunter: HunterProfile; gender: Gender; weaponId: string | null;
  armor: Record<ArmorSlotId, string | null>; talismanId: string | null; jewels: Record<GearSlot, string[]>;
}
export interface SavedBuilds { currentId: string | null; forgedOnly: boolean; builds: Build[] }
export const EMPTY_SAVED: SavedBuilds = { currentId: null, forgedOnly: false, builds: [] };

const makeId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `b${Date.now()}${Math.random()}`);
const byFr = (a: string, b: string) => a.localeCompare(b, "fr");
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
export const toPoints = (m: ReadonlyMap<string, number>): SkillPoints[] => [...m].map(([treeId, points]) => ({ treeId, points }));

export function isArmorSlot(s: string): s is ArmorSlotId {
  return (ARMOR_SLOTS as readonly string[]).includes(s);
}

/** Rang d'après la rareté (règle des sets d'armure : 1–3 Rang Bas, 4–7 Rang Haut, 8 et plus Rang G). */
export function rankOfRarity(rarity: number | null): BuildRank | null {
  if (rarity === null) return null;
  return rarity <= 3 ? "LR" : rarity <= 7 ? "HR" : "G";
}

export function emptyJewels(): Record<GearSlot, string[]> {
  return { weapon: [], Head: [], Body: [], Arms: [], Waist: [], Legs: [], talisman: [] };
}

export function newBuild(name: string, hunter: HunterProfile, gender: Gender, id: string = makeId()): Build {
  return {
    id, name, hunter, gender, weaponId: null, armor: { Head: null, Body: null, Arms: null, Waist: null, Legs: null },
    talismanId: null, jewels: emptyJewels(),
  };
}

export function defaultBuildProfile(p: ArmorProfile): { hunter: HunterProfile; gender: Gender } {
  return { hunter: p.hunter === "Gunner" ? "Gunner" : "Blade", gender: p.gender };
}

export function gearId(build: Build, slot: GearSlot): string | null {
  return slot === "weapon" ? build.weaponId : slot === "talisman" ? build.talismanId : build.armor[slot];
}

function withGear(build: Build, slot: GearSlot, id: string | null): Build {
  if (slot === "weapon") return { ...build, weaponId: id };
  if (slot === "talisman") return { ...build, talismanId: id };
  return { ...build, armor: { ...build.armor, [slot]: id } };
}

/** Emplacements de joyaux d'un élément (0 si vide ou introuvable). */
export function slotCount(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number {
  const id = gearId(build, slot);
  if (id === null) return 0;
  if (slot === "weapon") return data.weapons.get(id)?.slots ?? 0;
  if (slot === "talisman") return talismans.find((t) => t.id === id)?.slots ?? 0;
  return data.armor.get(id)?.slots ?? 0;
}

export function usedSlots(ids: readonly string[], data: BuildData): number {
  return ids.reduce((n, id) => n + (data.decorations.get(id)?.slots ?? 0), 0);
}

export function freeSlots(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): number {
  return Math.max(0, slotCount(build, slot, data, talismans) - usedSlots(build.jewels[slot], data));
}

/** Joyaux gardés dans l'ordre tant qu'ils tiennent ; inconnus et sans place à part. */
export function fitJewels(ids: readonly string[], slots: number, data: BuildData): { kept: string[]; unknown: string[]; noRoom: string[] } {
  const kept: string[] = [];
  const unknown: string[] = [];
  const noRoom: string[] = [];
  let used = 0;
  for (const id of ids) {
    const d = data.decorations.get(id);
    if (!d) unknown.push(id);
    else if (used + d.slots <= slots) {
      kept.push(id);
      used += d.slots;
    } else noRoom.push(id);
  }
  return { kept, unknown, noRoom };
}

/** Un joyau de taille N consomme N emplacements du même élément ; null s'il ne tient pas (ou s'il est jp_only). */
export function addJewel(build: Build, slot: GearSlot, decorationId: string, data: BuildData, talismans: readonly Talisman[]): Build | null {
  const d = data.decorations.get(decorationId);
  if (!d || d.jpOnly || d.slots > freeSlots(build, slot, data, talismans)) return null;
  return { ...build, jewels: { ...build.jewels, [slot]: [...build.jewels[slot], decorationId] } };
}

export function removeJewel(build: Build, slot: GearSlot, index: number): Build {
  return { ...build, jewels: { ...build.jewels, [slot]: build.jewels[slot].filter((_, i) => i !== index) } };
}

export const jewelRemovedMessage = (name: string, slot: GearSlot) => `Joyau « ${name} » retiré (${SLOT_LABELS[slot]}) : plus de place.`;

/** Change l'élément d'un emplacement ; les joyaux qui ne tiennent plus sont retirés (noms renvoyés). */
export function setGear(build: Build, slot: GearSlot, id: string | null, data: BuildData, talismans: readonly Talisman[]): { build: Build; removed: string[] } {
  const next = withGear(build, slot, id);
  const fit = fitJewels(next.jewels[slot], slotCount(next, slot, data, talismans), data);
  const removed = [...fit.noRoom.map((j) => data.decorations.get(j)?.nameFr ?? j), ...fit.unknown];
  return { build: { ...next, jewels: { ...next.jewels, [slot]: fit.kept } }, removed };
}

function add(target: Map<string, number>, skills: readonly SkillPoints[]): void {
  for (const s of skills) target.set(s.treeId, (target.get(s.treeId) ?? 0) + s.points);
}

export function jewelPoints(ids: readonly string[], data: BuildData): SkillPoints[] {
  return ids.flatMap((id) => data.decorations.get(id)?.skills ?? []);
}

function ownSkills(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): readonly SkillPoints[] {
  const id = gearId(build, slot);
  if (id === null || slot === "weapon") return [];
  if (slot === "talisman") {
    const t = talismans.find((x) => x.id === id);
    return t ? (t.skill2 ? [t.skill1, t.skill2] : [t.skill1]) : [];
  }
  return data.armor.get(id)?.skills ?? [];
}

/** Pièce d'armure (hors torse) portant des points dans l'arbre Torse +. */
export function isTorsoUp(build: Build, slot: GearSlot, data: BuildData): boolean {
  if (slot === "weapon" || slot === "talisman" || slot === "Body" || data.torsoUpTreeId === null) return false;
  const id = build.armor[slot];
  const piece = id ? data.armor.get(id) : undefined;
  return piece !== undefined && piece.skills.some((s) => s.treeId === data.torsoUpTreeId && s.points > 0);
}

/** Points d'un élément : ses propres points (hors Torse +) et ceux de ses joyaux. */
export function elementPoints(build: Build, slot: GearSlot, data: BuildData, talismans: readonly Talisman[]): Map<string, number> {
  const m = new Map<string, number>();
  add(m, ownSkills(build, slot, data, talismans).filter((s) => s.treeId !== data.torsoUpTreeId));
  add(m, jewelPoints(build.jewels[slot], data));
  return m;
}

/** Totaux par arbre ; une pièce Torse + recopie le torse (joyaux du torse compris) au lieu de ses propres points. */
export function skillTotals(build: Build, data: BuildData, talismans: readonly Talisman[]): Map<string, number> {
  const totals = new Map<string, number>();
  const body = toPoints(elementPoints(build, "Body", data, talismans));
  for (const slot of GEAR_SLOTS) {
    if (isTorsoUp(build, slot, data)) {
      add(totals, body);
      add(totals, jewelPoints(build.jewels[slot], data));
    } else add(totals, toPoints(elementPoints(build, slot, data, talismans)));
  }
  for (const [k, v] of totals) if (v === 0) totals.delete(k);
  return totals;
}

export interface ActiveSkill { treeId: string; treeName: string; skillId: string; nameFr: string; threshold: number; total: number; negative: boolean }
export interface NextThreshold { points: number; nameFr: string; missing: number }
export interface TreeLine { treeId: string; treeName: string; total: number; active: ActiveSkill | null; next: NextThreshold | null }
export interface BuildResult {
  trees: TreeLine[];
  active: ActiveSkill[];
  defense: { base: number | null; max: number | null };
  res: Resistances;
  warnings: string[];
}

/** Palier le plus haut atteint (seuil positif : total ≥ seuil) ou le plus bas atteint (seuil négatif : total ≤ seuil). */
export function activeSkill(tree: SkillTree, total: number): ActiveSkill | null {
  let best: SkillThreshold | null = null;
  for (const t of tree.thresholds) {
    if (t.points === 0) continue;
    const reached = t.points > 0 ? total >= t.points : total <= t.points;
    if (reached && (best === null || Math.abs(t.points) > Math.abs(best.points))) best = t;
  }
  return best === null
    ? null
    : { treeId: tree.id, treeName: tree.nameFr, skillId: best.skillId, nameFr: best.nameFr, threshold: best.points, total, negative: best.points < 0 };
}

/** Prochain palier positif au-dessus du total (totaux positifs seulement). */
export function nextThreshold(tree: SkillTree, total: number): NextThreshold | null {
  if (total <= 0) return null;
  const up = tree.thresholds.filter((t) => t.points > total).sort((a, b) => a.points - b.points)[0];
  return up ? { points: up.points, nameFr: up.nameFr, missing: up.points - total } : null;
}

/** « Attaque 13/15 : encore 2 » ; sans palier suivant : « Attaque 25 ». */
export function treeLineText(l: TreeLine): string {
  return l.next ? `${l.treeName} ${l.total}/${l.next.points} : encore ${l.next.missing}` : `${l.treeName} ${l.total}`;
}

export function pieceFits(p: { hunterType: string; gender: string }, hunter: HunterProfile, gender: Gender): boolean {
  const hunterOk = p.hunterType === "Both" || p.hunterType === "" || p.hunterType === hunter;
  const genderOk = p.gender === "Both" || p.gender === "" || p.gender === gender;
  return hunterOk && genderOk;
}

export function weaponFits(w: BuildWeapon, hunter: HunterProfile): boolean {
  return GUNNER_WEAPON_TYPES.includes(w.type) === (hunter === "Gunner");
}

export function coherenceWarnings(build: Build, data: BuildData): string[] {
  const out: string[] = [];
  const w = build.weaponId ? data.weapons.get(build.weaponId) : undefined;
  if (w && !weaponFits(w, build.hunter)) {
    out.push(`« ${w.nameFr} » : arme ${build.hunter === "Blade" ? "d'Artilleur" : "de Lame"} avec le profil ${HUNTER_LABELS[build.hunter]}.`);
  }
  for (const s of ARMOR_SLOTS) {
    const id = build.armor[s];
    const p = id ? data.armor.get(id) : undefined;
    if (!p) continue;
    if (!pieceFits({ hunterType: p.hunterType, gender: "Both" }, build.hunter, build.gender)) {
      out.push(`« ${p.nameFr} » : pièce réservée aux ${p.hunterType === "Blade" ? "Lames" : "Artilleurs"}.`);
    }
    if (!pieceFits({ hunterType: "Both", gender: p.gender }, build.hunter, build.gender)) {
      out.push(`« ${p.nameFr} » : pièce réservée aux ${p.gender === "Female" ? "femmes" : "hommes"}.`);
    }
  }
  return out;
}

/** Valeur inconnue (NULL) d'une pièce portée → somme inconnue. */
function sumKnown(values: (number | null)[]): number | null {
  return values.some((v) => v === null) ? null : values.reduce<number>((a, v) => a + (v ?? 0), 0);
}

export function computeBuild(build: Build, data: BuildData, talismans: readonly Talisman[], maxActive: number | null = MAX_ACTIVE_SKILLS): BuildResult {
  const trees: TreeLine[] = [...skillTotals(build, data, talismans)]
    .map(([treeId, total]): TreeLine => {
      const tree = data.trees.get(treeId);
      return tree
        ? { treeId, treeName: tree.nameFr, total, active: activeSkill(tree, total), next: nextThreshold(tree, total) }
        : { treeId, treeName: treeId, total, active: null, next: null };
    })
    .sort((a, b) => b.total - a.total || byFr(a.treeName, b.treeName));
  let reached = trees.flatMap((t) => (t.active ? [t.active] : []));
  const warnings = coherenceWarnings(build, data);
  if (maxActive !== null && reached.length > maxActive) {
    const order = [...data.trees.keys()];
    const byTree = [...reached].sort((a, b) => order.indexOf(a.treeId) - order.indexOf(b.treeId));
    warnings.push(`Limite de ${maxActive} talents actifs dépassée, sans effet en jeu : ${byTree.slice(maxActive).map((s) => s.nameFr).join(", ")}.`);
    reached = byTree.slice(0, maxActive);
  }
  const active = [
    ...reached.filter((s) => !s.negative).sort((a, b) => byFr(a.nameFr, b.nameFr)),
    ...reached.filter((s) => s.negative).sort((a, b) => byFr(a.nameFr, b.nameFr)),
  ];
  const pieces = ARMOR_SLOTS.flatMap((s) => {
    const id = build.armor[s];
    const p = id ? data.armor.get(id) : undefined;
    return p ? [p] : [];
  });
  const res = Object.fromEntries(ELEMENTS.map((e) => [e, sumKnown(pieces.map((p) => p.res[e]))])) as Resistances;
  return {
    trees, active, res, warnings,
    defense: { base: sumKnown(pieces.map((p) => p.defense)), max: sumKnown(pieces.map((p) => p.maxDefense)) },
  };
}

export interface PickerFilter { hunter: HunterProfile; gender: Gender; rank: RankFilter; forgedOnly: boolean; showHidden: boolean }

const keep = (x: { id: string; rank: BuildRank | null; jpOnly: boolean }, f: PickerFilter, progress: ProgressMap) =>
  (f.showHidden || !x.jpOnly) && (f.rank === "all" || x.rank === f.rank) && (!f.forgedOnly || progress.get(x.id) === "forged");

/** Pièces proposées pour un emplacement : compatibles avec le profil et le sexe, filtres appliqués, triées par nom. */
export function armorCandidates(data: BuildData, slot: ArmorSlotId, f: PickerFilter, progress: ProgressMap): BuildArmor[] {
  return [...data.armor.values()]
    .filter((p) => p.slot === slot && pieceFits(p, f.hunter, f.gender) && keep(p, f, progress))
    .sort((a, b) => byFr(a.nameFr, b.nameFr));
}

export function weaponCandidates(data: BuildData, f: PickerFilter, progress: ProgressMap): BuildWeapon[] {
  return [...data.weapons.values()]
    .filter((w) => weaponFits(w, f.hunter) && keep(w, f, progress))
    .sort((a, b) => byFr(a.nameFr, b.nameFr));
}

/**
 * Libellé de chaque arme dans le sélecteur : « Nom · Type » ; en cas de doublon, on ajoute le rang,
 * puis le numéro de l'identifiant si cela ne suffit pas, pour que chaque arme soit choisissable.
 */
export function weaponLabels(weapons: Iterable<BuildWeapon>): Map<string, string> {
  const list = [...weapons];
  const base = (w: BuildWeapon) => `${w.nameFr} · ${WEAPON_TYPE_LABELS[w.type] ?? w.type}`;
  const count = (f: (w: BuildWeapon) => string) => {
    const m = new Map<string, number>();
    for (const w of list) m.set(f(w), (m.get(f(w)) ?? 0) + 1);
    return m;
  };
  const withRank = (w: BuildWeapon) => (w.rank ? `${base(w)} · ${RANK_LABELS[w.rank]}` : base(w));
  const baseCount = count(base);
  const rankCount = count(withRank);
  return new Map(list.map((w) => {
    if ((baseCount.get(base(w)) ?? 0) <= 1) return [w.id, base(w)];
    if ((rankCount.get(withRank(w)) ?? 0) <= 1) return [w.id, withRank(w)];
    return [w.id, `${withRank(w)} · ${w.id.slice(w.id.lastIndexOf(":") + 1)}`];
  }));
}

/** Joyaux qui tiennent dans la place libre (jamais les joyaux jp_only). */
export function jewelCandidates(data: BuildData, free: number): BuildDecoration[] {
  return [...data.decorations.values()].filter((d) => !d.jpOnly && d.slots <= free).sort((a, b) => byFr(a.nameFr, b.nameFr));
}

export function pointsText(points: readonly SkillPoints[], trees: ReadonlyMap<string, SkillTree>): string {
  return points
    .filter((s) => s.points !== 0)
    .map((s) => `${trees.get(s.treeId)?.nameFr ?? s.treeId} ${signed(s.points)}`)
    .join(", ");
}

/** Vide les éléments disparus et retire les joyaux inconnus ou sans place ; un message par correction. */
export function sanitizeBuild(build: Build, data: BuildData, talismans: readonly Talisman[]): { build: Build; warnings: string[] } {
  const warnings: string[] = [];
  let b = build;
  if (b.weaponId !== null && !data.weapons.has(b.weaponId)) {
    warnings.push(`Arme disparue de la base (${b.weaponId}) : emplacement vidé.`);
    b = { ...b, weaponId: null };
  }
  for (const s of ARMOR_SLOTS) {
    const id = b.armor[s];
    const found = id === null ? undefined : data.armor.get(id);
    if (id !== null && found?.slot !== s) {
      warnings.push(found
        ? `${SLOT_LABELS[s]} : pièce posée au mauvais emplacement (${id}), emplacement vidé.`
        : `${SLOT_LABELS[s]} : pièce disparue de la base (${id}), emplacement vidé.`);
      b = { ...b, armor: { ...b.armor, [s]: null } };
    }
  }
  const talismanId = b.talismanId;
  if (talismanId !== null && !talismans.some((t) => t.id === talismanId)) {
    warnings.push("Talisman supprimé : emplacement vidé.");
    b = { ...b, talismanId: null };
  }
  for (const s of GEAR_SLOTS) {
    const fit = fitJewels(b.jewels[s], slotCount(b, s, data, talismans), data);
    if (fit.unknown.length === 0 && fit.noRoom.length === 0) continue;
    for (const id of fit.noRoom) warnings.push(jewelRemovedMessage(data.decorations.get(id)?.nameFr ?? id, s));
    for (const id of fit.unknown) warnings.push(`Joyau disparu de la base (${id}) : retiré.`);
    b = { ...b, jewels: { ...b.jewels, [s]: fit.kept } };
  }
  return { build: b, warnings };
}

export function sanitizeSaved(s: SavedBuilds, data: BuildData, talismans: readonly Talisman[]): { saved: SavedBuilds; warnings: string[] } {
  const warnings: string[] = [];
  const builds = s.builds.map((b) => {
    const r = sanitizeBuild(b, data, talismans);
    warnings.push(...r.warnings.map((w) => `« ${b.name} » : ${w}`));
    return r.build;
  });
  return { saved: warnings.length ? { ...s, builds } : s, warnings };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStrOrNull = (v: unknown): v is string | null => v === null || typeof v === "string";

function readBuild(v: unknown): Build | null {
  if (!isObject(v)) return null;
  const { id, name, hunter, gender, weaponId, talismanId, armor, jewels } = v;
  if (typeof id !== "string" || id === "" || typeof name !== "string" || name.trim() === "") return null;
  if (hunter !== "Blade" && hunter !== "Gunner") return null;
  if (gender !== "Male" && gender !== "Female") return null;
  if (!isStrOrNull(weaponId) || !isStrOrNull(talismanId) || !isObject(armor) || !isObject(jewels)) return null;
  const pieces: Record<ArmorSlotId, string | null> = { Head: null, Body: null, Arms: null, Waist: null, Legs: null };
  for (const s of ARMOR_SLOTS) {
    const p = armor[s] ?? null;
    if (!isStrOrNull(p)) return null;
    pieces[s] = p;
  }
  const placed = emptyJewels();
  for (const s of GEAR_SLOTS) {
    const list = jewels[s] ?? [];
    if (!Array.isArray(list) || !list.every((j) => typeof j === "string")) return null;
    placed[s] = [...(list as string[])];
  }
  return { id, name, hunter: hunter as HunterProfile, gender: gender as Gender, weaponId, talismanId, armor: pieces, jewels: placed };
}

export function parseSavedBuilds(raw: string | null): { value: SavedBuilds; error: boolean } {
  if (raw === null) return { value: EMPTY_SAVED, error: false };
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return { value: EMPTY_SAVED, error: true };
  }
  if (!isObject(o) || !Array.isArray(o.builds)) return { value: EMPTY_SAVED, error: true };
  const list = o.builds as unknown[];
  const builds: Build[] = [];
  let error = false;
  for (const v of list) {
    const b = readBuild(v);
    if (b && !builds.some((x) => x.id === b.id)) builds.push(b);
    else error = true;
  }
  const forgedOnly = o.forgedOnly === true;
  if (o.forgedOnly !== undefined && typeof o.forgedOnly !== "boolean") error = true;
  const cid = o.currentId;
  if (cid !== undefined && !isStrOrNull(cid)) error = true;
  const currentId = typeof cid === "string" && builds.some((b) => b.id === cid) ? cid : (builds[0]?.id ?? null);
  return { value: { currentId, forgedOnly, builds }, error };
}

/** Le talent principal d'un talisman est toujours positif (1 à 20) ; seul le second peut être négatif. */
function readSkillPoints(v: unknown, main: boolean): SkillPoints | null {
  if (!isObject(v)) return null;
  const treeId = v.treeId;
  const points = v.points;
  if (typeof treeId !== "string" || treeId === "") return null;
  if (typeof points !== "number" || !Number.isInteger(points) || points === 0 || Math.abs(points) > MAX_TALISMAN_POINTS || (main && points < 0)) return null;
  return { treeId, points };
}

function readTalisman(v: unknown): Talisman | null {
  if (!isObject(v)) return null;
  const { id, name, skill1, skill2, slots } = v;
  if (typeof id !== "string" || id === "" || typeof name !== "string") return null;
  const first = readSkillPoints(skill1, true);
  const hasSecond = skill2 !== null && skill2 !== undefined;
  const second = hasSecond ? readSkillPoints(skill2, false) : null;
  if (first === null || (hasSecond && second === null)) return null;
  if (typeof slots !== "number" || !Number.isInteger(slots) || slots < 0 || slots > MAX_TALISMAN_SLOTS) return null;
  return { id, name, skill1: first, skill2: second, slots };
}

export function parseTalismans(raw: string | null): { value: Talisman[]; error: boolean } {
  if (raw === null) return { value: [], error: false };
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return { value: [], error: true };
  }
  if (!Array.isArray(list)) return { value: [], error: true };
  const value: Talisman[] = [];
  for (const v of list) {
    const t = readTalisman(v);
    if (t && !value.some((x) => x.id === t.id)) value.push(t);
  }
  return { value, error: value.length !== list.length };
}

export function talismanLabel(t: Talisman, trees: ReadonlyMap<string, SkillTree>): string {
  const skills = pointsText(t.skill2 ? [t.skill1, t.skill2] : [t.skill1], trees);
  const slots = t.slots ? `, ${t.slots} emplacement${t.slots > 1 ? "s" : ""}` : "";
  const name = t.name.trim();
  return name ? `${name} (${skills}${slots})` : `${skills}${slots}`;
}

export interface TalismanForm { name: string; tree1: string; points1: string; tree2: string; points2: string; slots: string }
export const EMPTY_TALISMAN_FORM: TalismanForm = { name: "", tree1: "", points1: "", tree2: "", points2: "", slots: "0" };

export function talismanToForm(t: Talisman): TalismanForm {
  return {
    name: t.name, tree1: t.skill1.treeId, points1: String(t.skill1.points),
    tree2: t.skill2?.treeId ?? "", points2: t.skill2 ? String(t.skill2.points) : "", slots: String(t.slots),
  };
}

const INTEGER = /^[+-]?\d+$/;
function readFormPoints(raw: string, main: boolean): number | null {
  const s = raw.trim();
  if (!INTEGER.test(s)) return null;
  const n = Number(s);
  return n !== 0 && Math.abs(n) <= MAX_TALISMAN_POINTS && !(main && n < 0) ? n : null;
}

export function talismanFromForm(form: TalismanForm, id: string = makeId()): { ok: true; talisman: Talisman } | { ok: false; error: string } {
  const range = `entier non nul de -${MAX_TALISMAN_POINTS} à ${MAX_TALISMAN_POINTS}.`;
  const mainRange = `entier de 1 à ${MAX_TALISMAN_POINTS}.`;
  if (!form.tree1) return { ok: false, error: "Choisir le talent principal." };
  const p1 = readFormPoints(form.points1, true);
  if (p1 === null) return { ok: false, error: `Points du talent principal : ${mainRange}` };
  let skill2: SkillPoints | null = null;
  if (form.tree2) {
    if (form.tree2 === form.tree1) return { ok: false, error: "Les deux talents doivent être différents." };
    const p2 = readFormPoints(form.points2, false);
    if (p2 === null) return { ok: false, error: `Points du second talent : ${range}` };
    skill2 = { treeId: form.tree2, points: p2 };
  }
  const slots = Number(form.slots);
  if (!Number.isInteger(slots) || slots < 0 || slots > MAX_TALISMAN_SLOTS) {
    return { ok: false, error: `Emplacements : de 0 à ${MAX_TALISMAN_SLOTS}.` };
  }
  return { ok: true, talisman: { id, name: form.name.trim(), skill1: { treeId: form.tree1, points: p1 }, skill2, slots } };
}

export function upsertTalisman(list: readonly Talisman[], t: Talisman): Talisman[] {
  return list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t];
}

export function buildsUsingTalisman(s: SavedBuilds, id: string): number {
  return s.builds.filter((b) => b.talismanId === id).length;
}

/** Supprime un talisman ; les builds qui l'utilisaient passent à « aucun talisman » (joyaux du talisman retirés). */
export function deleteTalisman(s: SavedBuilds, list: readonly Talisman[], id: string): { saved: SavedBuilds; talismans: Talisman[] } {
  const builds = s.builds.map((b) => (b.talismanId === id ? { ...b, talismanId: null, jewels: { ...b.jewels, talisman: [] } } : b));
  return { saved: { ...s, builds }, talismans: list.filter((t) => t.id !== id) };
}

export function currentBuild(s: SavedBuilds): Build | null {
  return s.builds.find((b) => b.id === s.currentId) ?? null;
}

export function nextBuildName(builds: readonly Build[]): string {
  for (let n = 1; ; n++) {
    const name = `Build ${n}`;
    if (!builds.some((b) => b.name === name)) return name;
  }
}

export function addBuild(s: SavedBuilds, b: Build): SavedBuilds {
  return { ...s, builds: [...s.builds, b], currentId: b.id };
}

export function replaceBuild(s: SavedBuilds, b: Build): SavedBuilds {
  return { ...s, builds: s.builds.map((x) => (x.id === b.id ? b : x)) };
}

export function duplicateBuild(s: SavedBuilds, id: string, newId: string = makeId()): SavedBuilds {
  const i = s.builds.findIndex((b) => b.id === id);
  if (i < 0) return s;
  const src = s.builds[i];
  const jewels = emptyJewels();
  for (const g of GEAR_SLOTS) jewels[g] = [...src.jewels[g]];
  const copy: Build = { ...src, id: newId, name: `${src.name} (copie)`, armor: { ...src.armor }, jewels };
  return { ...s, builds: [...s.builds.slice(0, i + 1), copy, ...s.builds.slice(i + 1)], currentId: newId };
}

export function renameBuild(s: SavedBuilds, id: string, name: string): SavedBuilds {
  const clean = name.trim();
  if (!clean) return s;
  return { ...s, builds: s.builds.map((b) => (b.id === id ? { ...b, name: clean } : b)) };
}

export function deleteBuild(s: SavedBuilds, id: string): SavedBuilds {
  const i = s.builds.findIndex((b) => b.id === id);
  if (i < 0) return s;
  const builds = s.builds.filter((b) => b.id !== id);
  const currentId = s.currentId === id ? (builds[Math.min(i, builds.length - 1)]?.id ?? null) : s.currentId;
  return { ...s, builds, currentId };
}

/**
 * « Essayer dans un build » : la pièce va dans le build courant, sinon dans un nouveau build (profil de la pièce si elle en a un).
 * Les joyaux qui ne tiennent plus dans la pièce sont retirés (noms renvoyés, comme `setGear`).
 */
export function placeArmorInBuild(
  s: SavedBuilds,
  piece: { id: string; slot: ArmorSlotId; hunterType: string; gender?: string },
  profile: { hunter: HunterProfile; gender: Gender },
  data: BuildData,
  talismans: readonly Talisman[],
  newId: string = makeId(),
): { saved: SavedBuilds; removed: string[]; newBuild: boolean; conflict: boolean } {
  const cur = currentBuild(s);
  const pieceHunter: HunterProfile | null = piece.hunterType === "Blade" || piece.hunterType === "Gunner" ? piece.hunterType : null;
  // Pièce d'un autre profil que le build courant : nouveau build au profil de la pièce, plutôt qu'un build incohérent.
  const conflict = cur !== null && pieceHunter !== null && pieceHunter !== cur.hunter;
  if (cur && !conflict) {
    const r = setGear(cur, piece.slot, piece.id, data, talismans);
    return { saved: replaceBuild(s, r.build), removed: r.removed, newBuild: false, conflict: false };
  }
  const hunter: HunterProfile = pieceHunter ?? profile.hunter;
  // Genre : celui de la pièce s'il est Male/Female, sinon celui du profil.
  const gender: Gender = piece.gender === "Male" || piece.gender === "Female" ? piece.gender : profile.gender;
  const r = setGear(newBuild(nextBuildName(s.builds), hunter, gender, newId), piece.slot, piece.id, data, talismans);
  return { saved: addBuild(s, r.build), removed: r.removed, newBuild: true, conflict };
}
