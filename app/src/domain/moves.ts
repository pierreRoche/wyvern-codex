// app/src/domain/moves.ts — coups exacts des armes de corps à corps.
import type { Move } from "./damageTypes";

export const MISSING_MOVE_WARNING = "Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.";

/** Coup demandé s'il existe pour ce type d'arme ; sinon combinaison de référence (null), avec un message si un coup était demandé. */
export function pickMove(moveId: string | null, moves: readonly Move[], weaponType: string): { move: Move | null; warning: string | null } {
  if (moveId === null) return { move: null, warning: null };
  const move = moves.find((m) => m.id === moveId && m.weaponType === weaponType);
  return move ? { move, warning: null } : { move: null, warning: MISSING_MOVE_WARNING };
}

/** Coups groupés par mode, dans l'ordre d'affichage (un groupe apparaît à la place de son premier coup). */
export function groupMoves(moves: readonly Move[]): { modeFr: string; moves: Move[] }[] {
  const groups: { modeFr: string; moves: Move[] }[] = [];
  for (const m of [...moves].sort((a, b) => a.sortOrder - b.sortOrder)) {
    const group = groups.find((g) => g.modeFr === m.modeFr);
    if (group) group.moves.push(m);
    else groups.push({ modeFr: m.modeFr, moves: [m] });
  }
  return groups;
}

/** Libellé d'un coup dans le sélecteur : nom, nombre d'impacts s'il y en a plusieurs, nom traduit à confirmer. */
export function moveLabel(m: Move): string {
  const n = m.hits.length;
  return `${m.nameFr}${n > 1 ? ` (${n} impacts)` : ""}${m.nameToConfirm ? " — nom à confirmer" : ""}`;
}

/** Légende d'une colonne de corps à corps : le coup choisi, la combinaison de référence, sinon la combinaison d'une option (mode hache…). */
export function meleeColumnLabel(r: { move: Move | null; combo: { isReference: boolean; nameFr: string } }): string {
  if (r.move) return r.move.nameFr;
  return r.combo.isReference ? "combinaison de référence" : r.combo.nameFr;
}
