import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTITY_TABLES, listEntities, loadEntity } from "../../src/data/entities";
import { openGameDb } from "../../src/data/gameDb";
import { fr } from "../../src/i18n/fr";
import { buildSearchIndex, type EntityKind } from "../../src/data/search";
import { openNodeDb, type SpyExecutor } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

// Engagement de la spec §6 : l'application n'écrit jamais dans la base de jeu.
describe("base de jeu en lecture seule", () => {
  it("aucune écriture (openGameDb, index, fiches, listes) et fichier inchangé", async () => {
    const before = createHash("sha256").update(readFileSync(FIXTURE)).digest("hex");
    let spy: SpyExecutor | null = null;
    // Ouverture volontairement en écriture : seule l'absence d'appel à execute() est vérifiée.
    const db = await openGameDb(FIXTURE, nodeFileOps, async (p) => (spy = openNodeDb(p)));
    const index = await buildSearchIndex(db);
    const kinds = Object.keys(ENTITY_TABLES) as EntityKind[];
    for (const kind of kinds) {
      const entry = index.find((e) => e.kind === kind);
      expect(entry, `une entité de type ${kind} dans la fixture`).toBeDefined();
      expect(await loadEntity(db, (entry as { id: string }).id, fr)).not.toBeNull();
      for (const showHidden of [false, true]) await listEntities(db, kind, showHidden);
    }
    await db.close();
    expect(spy).not.toBeNull();
    expect((spy as unknown as SpyExecutor).writes).toEqual([]);
    expect(createHash("sha256").update(readFileSync(FIXTURE)).digest("hex")).toBe(before);
  });
});
