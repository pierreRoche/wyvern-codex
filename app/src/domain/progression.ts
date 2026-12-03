import {
  questNumber, type ProgressionData, type ProgressionQuest, type QuestCategory, type StarRule, type UnlockCondition,
} from "../data/queries/progression";
import type { ProgressMap } from "./forgeTypes";
import { fr } from "../i18n/fr";
import type { Messages } from "../i18n";
import { starsLabel, type Hub } from "./gameTerms";

export type ProgressionHub = "caravan" | "guild";
export const PROGRESSION_HUBS: ProgressionHub[] = ["caravan", "guild"];
export const DEFAULT_PROGRESSION_HUB: ProgressionHub = "caravan";
export type QuestStatus = "done" | "available" | "check" | "locked";
export type ConditionState = "met" | "unmet" | "check";
export const STATUS_LABELS: Record<QuestStatus, string> = { done: "Faite", available: "Disponible", check: "À vérifier", locked: "Verrouillée" };
export const CATEGORY_LABELS: Record<QuestCategory, string> = { key: "Clé", urgent: "Urgente", normal: "Normale" };
export const CHECK_NOTE = "condition à vérifier en jeu";

export interface Progression {
  quests: ReadonlyMap<string, ProgressionQuest>;
  conditions: ReadonlyMap<string, UnlockCondition[]>;
  rules: ReadonlyMap<string, StarRule[]>;
  done: ReadonlySet<string>;
  hunted: ReadonlySet<string>;
  hunterRank: number | null;
  maxStars: ReadonlyMap<Hub, number>;
}
export interface Missing { label: string; questId: string | null; condition: UnlockCondition | null }
export interface QuestLine { quest: ProgressionQuest; status: QuestStatus; missing: Missing[]; toCheck: UnlockCondition[] }
export interface NextStep { level: number; maxLevel: number; keys: QuestLine[]; urgent: QuestLine[]; newlyUnlocked: QuestLine[]; near: QuestLine[] }
export type ChainStep =
  | { type: "quest"; quest: ProgressionQuest; status: QuestStatus }
  | { type: "condition"; condition: UnlockCondition; state: "unmet" | "check" };
export interface Dependents { quests: ProgressionQuest[]; opens: { hub: Hub; stars: number }[] }
export interface LevelGroup { stars: number; open: boolean; lines: QuestLine[] }

const ruleKey = (hub: string, stars: number) => `${hub}:${stars}`;

export function levelLabel(hub: Hub, stars: number, t: Messages): string {
  return `${t.terms.hubs[hub]} ${starsLabel(hub, stars)}`;
}

/**
 * Niveau effectif d'une quête (spec §2, « Quêtes d'ouverture ») : une quête listée dans la règle d'ouverture
 * de ★N de son lieu et classée à ★N+1 se joue depuis ★N ; son niveau effectif est N. Sinon, son niveau classé.
 */
export function effectiveLevel(p: Progression, quest: ProgressionQuest): number {
  const below = quest.stars - 1;
  if (below >= 1 && (p.rules.get(ruleKey(quest.hub, below)) ?? []).some((r) => r.questId === quest.id)) return below;
  return quest.stars;
}

/** Tri par niveau effectif, puis par numéro de quête. */
const byLevel = (p: Progression) => (a: ProgressionQuest, b: ProgressionQuest) =>
  effectiveLevel(p, a) - effectiveLevel(p, b) || questNumber(a.id) - questNumber(b.id);

export function createProgression(data: ProgressionData, progress: ProgressMap, hunterRank: number | null): Progression {
  const quests = new Map(data.quests.map((q) => [q.id, q]));
  const done = new Set([...progress].filter(([qid, s]) => s === "done" && quests.has(qid)).map(([qid]) => qid));
  const conditions = new Map<string, UnlockCondition[]>();
  for (const c of data.conditions) conditions.set(c.questId, [...(conditions.get(c.questId) ?? []), c]);
  const rules = new Map<string, StarRule[]>();
  for (const r of data.starRules) rules.set(ruleKey(r.hub, r.stars), [...(rules.get(ruleKey(r.hub, r.stars)) ?? []), r]);
  const hunted = new Set(data.targets.filter((t) => !t.unstable && done.has(t.questId)).map((t) => t.monsterId));
  const maxStars = new Map<Hub, number>();
  for (const q of data.quests) maxStars.set(q.hub, Math.max(maxStars.get(q.hub) ?? 0, q.stars));
  return { quests, conditions, rules, done, hunted, hunterRank, maxStars };
}

/** ★1 toujours ouvert ; ★N quand les règles de ★1 à ★N−1 du lieu sont faites (règle absente : rien à faire). */
export function isLevelOpen(p: Progression, hub: Hub, stars: number): boolean {
  if (hub === "event") return true;
  for (let k = 1; k < stars; k++) {
    for (const r of p.rules.get(ruleKey(hub, k)) ?? []) if (!p.done.has(r.questId)) return false;
  }
  return true;
}

export function currentLevel(p: Progression, hub: Hub): number {
  const max = p.maxStars.get(hub) ?? 1;
  let level = 1;
  for (let s = 2; s <= max && isLevelOpen(p, hub, s); s++) level = s;
  return level;
}

/** Condition remplie (true), non remplie (false) ou impossible à évaluer (null). */
function evaluate(p: Progression, c: UnlockCondition): boolean | null {
  switch (c.kind) {
    case "quest":
      return p.done.has(c.value);
    case "monster":
      return p.hunted.has(c.value);
    case "star": {
      const [hub, stars] = c.value.split(":");
      return isLevelOpen(p, hub as Hub, Number(stars));
    }
    case "hunter_rank":
      return p.hunterRank === null ? null : p.hunterRank >= Number(c.value);
    default:
      return null;
  }
}

export function conditionState(p: Progression, c: UnlockCondition): ConditionState {
  if (!c.verified) return "check";
  const met = evaluate(p, c);
  return met === null ? "check" : met ? "met" : "unmet";
}

/** Libellé d'une condition ; une condition `quest` vers une quête d'un autre lieu précise ce lieu. */
export function conditionLabel(p: Progression, c: UnlockCondition, t: Messages): string {
  if (c.kind !== "quest") return c.labelFr;
  const target = p.quests.get(c.value);
  const owner = p.quests.get(c.questId);
  return target && owner && target.hub !== owner.hub ? `${c.labelFr} (${t.terms.hubs[target.hub]})` : c.labelFr;
}

/** `t` : langue des noms de niveau et de condition (le reste du texte est traduit à l'étape 2, tâche 5). */
export function questLine(p: Progression, questId: string, t: Messages = fr): QuestLine | null {
  const quest = p.quests.get(questId);
  if (!quest) return null;
  if (p.done.has(questId)) return { quest, status: "done", missing: [], toCheck: [] };
  const missing: Missing[] = [];
  const toCheck: UnlockCondition[] = [];
  const level = effectiveLevel(p, quest);
  if (!isLevelOpen(p, quest.hub, level)) {
    missing.push({ label: `${levelLabel(quest.hub, level, t)} pas encore ouvert`, questId: null, condition: null });
  }
  for (const c of p.conditions.get(questId) ?? []) {
    const state = conditionState(p, c);
    if (state === "unmet") missing.push({ label: conditionLabel(p, c, t), questId: c.kind === "quest" ? c.value : null, condition: c });
    else if (state === "check") toCheck.push(c);
  }
  const status: QuestStatus = missing.length ? "locked" : toCheck.length ? "check" : "available";
  return { quest, status, missing, toCheck };
}

const isOpenStatus = (l: QuestLine) => l.status === "available" || l.status === "check";

function hubLines(p: Progression, hub: Hub): QuestLine[] {
  return [...p.quests.values()].filter((q) => q.hub === hub).sort(byLevel(p)).map((q) => questLine(p, q.id)!);
}

export function nextStep(p: Progression, hub: ProgressionHub): NextStep {
  const level = currentLevel(p, hub);
  const lines = hubLines(p, hub);
  const atLevel = lines.filter((l) => effectiveLevel(p, l.quest) === level);
  const keys = atLevel
    .filter((l) => l.quest.category === "key" && l.status !== "done")
    .sort((a, b) => Number(!isOpenStatus(a)) - Number(!isOpenStatus(b)));
  const urgent = atLevel.filter((l) => l.quest.category === "urgent");
  const shown = new Set([...keys, ...urgent].map((l) => l.quest.id));
  // Fenêtre : seules les quêtes de ★(niveau−1) et ★niveau comptent ; plus bas, ce n'est plus d'actualité.
  const rest = lines.filter((l) => !shown.has(l.quest.id) && [level - 1, level].includes(effectiveLevel(p, l.quest)));
  const newlyUnlocked = rest.filter((l) => isOpenStatus(l) && (p.conditions.get(l.quest.id) ?? []).some((c) => c.kind !== "star"));
  const near = rest.filter((l) => l.status === "locked" && l.missing.length === 1 && l.missing[0].condition !== null);
  return { level, maxLevel: p.maxStars.get(hub) ?? 1, keys, urgent, newlyUnlocked, near };
}

/** Ce qu'il reste à faire avant une quête, dans l'ordre : quêtes requises (et leurs propres conditions), niveaux compris. */
export function unlockChain(p: Progression, questId: string): ChainStep[] {
  const steps: ChainStep[] = [];
  const visited = new Set<string>([questId]);
  const seenConditions = new Set<string>();
  const ruleQuestsBelow = (hub: Hub, stars: number): string[] => {
    const out: string[] = [];
    for (let k = 1; k < stars; k++) for (const r of p.rules.get(ruleKey(hub, k)) ?? []) out.push(r.questId);
    return out;
  };
  const visit = (current: string) => {
    const quest = p.quests.get(current);
    if (!quest) return;
    const deps = quest.hub === "event" ? [] : ruleQuestsBelow(quest.hub, effectiveLevel(p, quest));
    const own: UnlockCondition[] = [];
    for (const c of p.conditions.get(current) ?? []) {
      if (c.kind === "quest") deps.push(c.value);
      else if (c.kind === "star") {
        const [hub, stars] = c.value.split(":");
        deps.push(...ruleQuestsBelow(hub as Hub, Number(stars)));
      } else if (evaluate(p, c) !== true) own.push(c);
    }
    for (const d of deps) {
      if (p.done.has(d) || visited.has(d)) continue;
      visited.add(d); // garde-fou : une quête n'est parcourue qu'une fois, même en cas de cycle
      visit(d);
      const dq = p.quests.get(d);
      if (dq) steps.push({ type: "quest", quest: dq, status: questLine(p, d)!.status });
    }
    for (const c of own) {
      const key = `${c.kind}|${c.value}|${c.labelFr}`;
      if (seenConditions.has(key)) continue;
      seenConditions.add(key);
      steps.push({ type: "condition", condition: c, state: conditionState(p, c) === "check" ? "check" : "unmet" });
    }
  };
  visit(questId);
  return steps;
}

/** Quêtes clés et urgentes de niveau effectif ★1 à ★(level−1), non faites : cochées par « J'en suis à ★level ». */
export function shortcutTargets(p: Progression, hub: ProgressionHub, level: number): string[] {
  return [...p.quests.values()]
    .filter((q) => q.hub === hub && effectiveLevel(p, q) < level && q.category !== "normal" && !p.done.has(q.id))
    .sort(byLevel(p))
    .map((q) => q.id);
}

export function dependents(p: Progression, questId: string): Dependents {
  const quests = [...p.quests.values()]
    .filter((q) => (p.conditions.get(q.id) ?? []).some((c) => c.kind === "quest" && c.value === questId))
    .sort(byLevel(p));
  const opens: { hub: Hub; stars: number }[] = [];
  for (const rules of p.rules.values()) for (const r of rules) if (r.questId === questId) opens.push({ hub: r.hub, stars: r.stars + 1 });
  return { quests, opens };
}

export function questsByLevel(p: Progression, hub: Hub): LevelGroup[] {
  const groups = new Map<number, QuestLine[]>();
  // Groupées par niveau effectif : une quête d'ouverture est rangée au niveau d'où elle se joue.
  for (const line of hubLines(p, hub)) {
    const level = effectiveLevel(p, line.quest);
    groups.set(level, [...(groups.get(level) ?? []), line]);
  }
  return [...groups].sort(([a], [b]) => a - b).map(([stars, lines]) => ({ stars, open: isLevelOpen(p, hub, stars), lines }));
}

export function parseHunterRank(raw: string | null): { value: number | null; error: boolean } {
  if (raw === null) return { value: null, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (v === null) return { value: null, error: false };
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 999) return { value: v, error: false };
  } catch {
    // valeur illisible : vide
  }
  return { value: null, error: true };
}

/** Saisie du rang : vide → null ; entier de 1 à 999 ; sinon "invalid". */
export function sanitizeHunterRank(text: string): number | null | "invalid" {
  const t = text.trim();
  if (t === "") return null;
  if (!/^\d{1,3}$/.test(t)) return "invalid";
  const n = Number(t);
  return n >= 1 ? n : "invalid";
}

export function parseProgressionHub(raw: string | null): { value: ProgressionHub; error: boolean } {
  if (raw === null) return { value: DEFAULT_PROGRESSION_HUB, error: false };
  try {
    const v: unknown = JSON.parse(raw);
    if (v === "caravan" || v === "guild") return { value: v, error: false };
  } catch {
    // valeur illisible : défaut
  }
  return { value: DEFAULT_PROGRESSION_HUB, error: true };
}

/**
 * Quête jouable pour le filtre « Seulement les quêtes disponibles » : faite, disponible ou à vérifier en jeu.
 * Une quête inconnue de la progression (ou sans progression chargée) n'est jamais écartée.
 */
export function isQuestAvailable(p: Progression | null, questId: string): boolean {
  if (!p) return true;
  const line = questLine(p, questId);
  return line === null || line.status !== "locked";
}
