// app/src/domain/questDefense.ts — défense de quête du comparateur : valeur retenue, saisie, libellés.
import type { QuestDefense } from "./damageTypes";
import type { Lang, Messages } from "../i18n";
import { starsLabel, type Hub } from "./gameTerms";

export const DEFENSE_MIN = 0.1;
export const DEFENSE_MAX = 2;

/** none : aucune quête ; quest : valeur de la quête ; manual : valeur saisie ; unknown : quête sans donnée (facteur 1). */
export type DefenseOrigin = "none" | "quest" | "manual" | "unknown";
export interface DefenseInfo { factor: number; origin: DefenseOrigin; quest: QuestDefense | null; estimate: boolean }

export function isValidDefense(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= DEFENSE_MIN && v <= DEFENSE_MAX;
}

/** Valeur saisie (virgule ou point) ; null si non numérique ou hors de 0,1–2. */
export function parseDefense(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(t)) return null;
  const v = Number(t);
  return isValidDefense(v) ? v : null;
}

/** Défense appliquée : valeur saisie, sinon celle de la quête choisie, sinon 1. */
export function effectiveDefense(questId: string | null, manual: number | null, quests: readonly QuestDefense[]): DefenseInfo {
  const quest = questId === null ? null : (quests.find((q) => q.questId === questId) ?? null);
  if (manual !== null && isValidDefense(manual)) return { factor: manual, origin: "manual", quest, estimate: false };
  if (quest && quest.defense !== null) return { factor: quest.defense, origin: "quest", quest, estimate: quest.estimate };
  if (quest) return { factor: 1, origin: "unknown", quest, estimate: false };
  return { factor: 1, origin: "none", quest: null, estimate: false };
}

/** « 0,70 » : affichage des résultats. */
export function formatDefense(x: number, lang: Lang): string {
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(x);
}

/** Texte du champ de saisie : vide pour une quête sans donnée, sinon « 0,7 ». */
export function defenseInputText(info: DefenseInfo, lang: Lang): string {
  if (info.origin === "unknown") return "";
  return new Intl.NumberFormat(lang === "fr" ? "fr-FR" : "en-US", { maximumFractionDigits: 2, useGrouping: false }).format(info.factor);
}

/** Indication sous le champ. */
export function defenseStatus(info: DefenseInfo, t: Messages): string {
  switch (info.origin) {
    case "manual": return t.encyclopedia.defenseStatus.manual;
    case "unknown": return t.encyclopedia.defenseStatus.unknown;
    case "quest": return info.estimate ? t.encyclopedia.defenseStatus.questEstimate : t.encyclopedia.defenseStatus.quest;
    default: return "";
  }
}

/** « Seigneur du ciel · Guilde G★1 », « · intrus » pour un monstre non garanti. */
export function questLabel(q: QuestDefense, t: Messages): string {
  return `${q.nameFr} · ${t.terms.hubs[q.hub as Hub] ?? q.hub} ${starsLabel(q.hub, q.stars)}${q.unstable ? ` · ${t.common.entity.detail.intruder}` : ""}`;
}
