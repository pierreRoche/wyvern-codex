// app/tests/unit/materialSources.test.ts
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openGameDb, type GameDb } from "../../src/data/gameDb";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const FIXTURE = join(import.meta.dirname, "..", "fixtures", "test.game.db");

describe("sources d'un objet", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(FIXTURE, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("objet inconnu → null", async () => {
    expect(await loadMaterialSources(db, "mh4u:item:999")).toBeNull();
  });

  it("en-tête de l'objet", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    expect(s.item).toMatchObject({ id: "mh4u:item:1", nameFr: "Éclat Rathalos", rarity: 7, sell: 1000, jpOnly: false });
    expect(s.item.description).toBe("A shard.");
  });

  it("quêtes trouvées par drop, récompense ou récolte", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:1"))!;
    expect(s.quests.map((q) => q.id).sort()).toEqual(["mh4u:quest:1", "mh4u:quest:2", "mh4u:quest:3", "mh4u:quest:5"]);
  });

  it("quête 2 : drops au drop_rank, doublons additionnés, récompenses par boîte", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:2")!;
    expect(q).toMatchObject({ name: "Seigneur du ciel", hub: "guild", rank: "G", stars: 8, hasSubGoal: true, notInFr: false, location: "Forêt primitive" });
    expect(q.monsters).toEqual([{ id: "mh4u:monster:72", name: "Rathalos", capturable: true, bodyCarves: null, unstable: false, large: true, dropRank: "G", count: 1 }]);
    const byKind = Object.fromEntries(q.sources.filter((s) => s.monsterId).map((s) => [s.kind, s.pct]));
    expect(byKind).toEqual({ body_carve: 43, tail_carve: 52, capture: 10 });
    const rewards = q.sources.filter((s) => s.kind === "reward").map((s) => [s.label, s.box, s.guaranteed, s.quantity]);
    expect(rewards.sort()).toEqual([["Boîte A", "A", true, 1], ["Boîte secondaire", "sub", true, 1]]);
  });

  it("quête 5 : drop_rank ≠ rang, intrus, monstre non capturable, récolte au rang de la quête", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:5")!;
    expect(q.rank).toBe("HR");
    const fatalis = q.monsters.find((m) => m.id === "mh4u:monster:900")!;
    expect(fatalis).toMatchObject({ dropRank: "G", capturable: false, bodyCarves: 4, unstable: false });
    expect(q.monsters.find((m) => m.id === "mh4u:monster:72")!.unstable).toBe(true);
    const carve = q.sources.find((s) => s.monsterId === "mh4u:monster:900")!;
    expect(carve).toMatchObject({ kind: "body_carve", pct: 4, label: "Dépecer" });
    const gathering = q.sources.find((s) => s.kind === "gathering")!;
    expect(gathering).toMatchObject({ label: "Zone 3 · Minage", pct: 10, monsterId: null, box: null });
  });

  it("quête 1 : boîte secondaire présente (le moteur l'ignore), aucun drop de l'objet", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:1"))!.quests.find((x) => x.id === "mh4u:quest:1")!;
    expect(q.hasSubGoal).toBe(false);
    expect(q.sources.map((s) => s.box)).toEqual(["sub"]);
  });

  it("petit monstre : 1 découpe, pas gros", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:3"))!.quests.find((x) => x.id === "mh4u:quest:1")!;
    expect(q.monsters).toEqual([{ id: "mh4u:monster:1", name: "Konchu", capturable: false, bodyCarves: 1, unstable: false, large: false, dropRank: "LR", count: 1 }]);
    expect(q.sources.map((s) => [s.kind, s.pct]).sort()).toEqual([["body_carve", 30], ["gathering", 36], ["gathering", 60], ["gathering", 70]]);
  });

  it("récolte : une ligne = un point de récolte, jamais de % additionnés", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:3"))!.quests.find((x) => x.id === "mh4u:quest:1")!;
    const g = q.sources.filter((s) => s.kind === "gathering").map((s) => [s.spot ? `${s.label} ${fr.encyclopedia.quest.spot(s.spot)}` : s.label, s.pct]).sort();
    expect(g).toEqual([["Zone 3 · Minage", 36], ["Zone 5 · Minage (point 1)", 60], ["Zone 5 · Minage (point 2)", 70]]);
    expect(en.encyclopedia.quest.spot(2)).toBe("(spot 2)");
  });

  it("récolte à 0 % ignorée, % inconnu conservé", async () => {
    const s2 = (await loadMaterialSources(db, "mh4u:item:2"))!;
    expect(s2.quests.flatMap((q) => q.sources).filter((s) => s.kind === "gathering")).toEqual([]);
    const s5 = (await loadMaterialSources(db, "mh4u:item:5"))!;
    expect(s5.quests.flatMap((q) => q.sources).filter((s) => s.kind === "gathering")).toHaveLength(1);
  });

  it("récolte à % inconnu", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:5"))!.quests.find((x) => x.id === "mh4u:quest:5")!;
    expect(q.sources).toEqual([{ kind: "gathering", label: "Camp · Cueillette", monsterId: null, pct: null, quantity: 2, guaranteed: false, box: null }]);
  });

  it("casse avec quantité 2 et récompense aléatoire à quantité 2", async () => {
    const q = (await loadMaterialSources(db, "mh4u:item:3"))!.quests.find((x) => x.id === "mh4u:quest:2")!;
    const brk = q.sources.find((s) => s.kind === "break")!;
    expect(brk).toMatchObject({ pct: 60, quantity: 2, label: "Blesser tête" });
    const sub = q.sources.find((s) => s.box === "sub")!;
    expect(sub).toMatchObject({ pct: 80, quantity: 2, guaranteed: false });
  });
});
