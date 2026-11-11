import type { GameDb } from "../gameDb";
import { loadMaterialSources, type MaterialQuest } from "./materialSources";

/** Sources par quête de chaque matériau (objet inconnu : liste vide). */
export async function loadFarmSources(db: Pick<GameDb, "select">, itemIds: string[]): Promise<Map<string, MaterialQuest[]>> {
  const out = new Map<string, MaterialQuest[]>();
  for (const id of itemIds) out.set(id, (await loadMaterialSources(db, id))?.quests ?? []);
  return out;
}
