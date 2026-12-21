import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listEntities } from "../../src/data/entities";
import { openGameDb, withLang, type GameDb } from "../../src/data/gameDb";
import { loadArmorSets } from "../../src/data/queries/armorSets";
import { loadForgeData } from "../../src/data/queries/forge";
import { loadFarmSources } from "../../src/data/queries/farmSources";
import { goalShopping } from "../../src/domain/goalShopping";
import { buildFarmOptions, planFarm } from "../../src/domain/farmPlan";
import { farmTargets, needLines } from "../../src/domain/inventory";
import { certainAncestors, weaponPath, weaponPathOptions } from "../../src/domain/forgePath";
import { loadProgressionData, questNumber } from "../../src/data/queries/progression";
import { createProgression, currentLevel, isLevelOpen, isQuestAvailable, questLine, shortcutTargets, unlockChain } from "../../src/domain/progression";
import { loadMaterialSources } from "../../src/data/queries/materialSources";
import { loadDamageRules } from "../../src/data/queries/damageRules";
import { columnMaxima, loadMonsterPage } from "../../src/data/queries/monster";
import { loadWeapon, MELEE_TYPES, partHitzones } from "../../src/data/queries/weapon";
import { loadRangedLoadout } from "../../src/data/queries/rangedRules";
import { loadMoves } from "../../src/data/queries/moves";
import { loadQuestDefenses } from "../../src/data/queries/questDefense";
import { effectiveDefense } from "../../src/domain/questDefense";
import { computeDamage } from "../../src/domain/damage";
import { computeRangedDamage } from "../../src/domain/rangedDamage";
import type { RangedShot } from "../../src/domain/damageTypes";
import { DEFAULT_ASSUMPTIONS } from "../../src/domain/assumptions";
import { applyFilters, DEFAULT_FILTERS } from "../../src/domain/materialFilters";
import { fr } from "../../src/i18n/fr";
import { rankQuests } from "../../src/domain/materialRanking";
import { loadBuildData } from "../../src/data/queries/builds";
import { addJewel, computeBuild, newBuild } from "../../src/domain/build";
import { compareResults, prepareSearch, satisfies, searchBuilds as searchBuildsIn, type SearchInput, type SearchOptions, type SearchRequest } from "../../src/domain/buildSearch";
import { buildToComparator } from "../../src/domain/buildToComparator";
import { loadCanteenData } from "../../src/data/queries/canteen";
import { combosForSkill, createCanteen, ingredientsUnlockedBy } from "../../src/domain/canteen";
import { ingredientName } from "../../src/modules/canteen/names";
import { openNodeDb } from "../support/nodeExecutor";
import { nodeFileOps } from "../support/nodeFileOps";

const searchBuilds = (i: SearchInput, o?: SearchOptions) => searchBuildsIn(i, fr, o);

const REAL = join(import.meta.dirname, "..", "..", "..", "data", "mh4u.game.db");

describe.skipIf(!existsSync(REAL))("vraie base MH4U", () => {
  let db: GameDb;
  beforeAll(async () => {
    db = await openGameDb(REAL, nodeFileOps, async (p) => openNodeDb(p, { readOnly: true }));
  });
  afterAll(async () => {
    await db.close();
  });

  it("en anglais, Grand Jaggi s'appelle Great Jaggi", async () => {
    const list = await listEntities(withLang(db, "en"), "monster", false);
    expect(list).toContainEqual({ id: "mh4u:monster:31", nameFr: "Great Jaggi" });
  });

  it("Rubis Rathalos : des quêtes de rang G, une chance non nulle, un scénario capture", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:695"))!;
    expect(s.item.nameFr).toBe("Rubis Rathalos");
    const ranked = rankQuests(s.quests, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr");
    expect(ranked.length).toBeGreaterThan(5);
    expect(ranked.some((r) => r.quest.rank === "G")).toBe(true);
    expect(ranked[0].result.chance).toBeGreaterThan(0);
    expect(ranked.some((r) => r.result.otherChance !== null)).toBe(true);
  });

  it("Fatalis : non capturable, découpes du corps renseignées", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:104"))!;
    expect(m.capturable).toBe(false);
    expect(m.bodyCarves).toBeGreaterThan(3);
  });

  it("Rathalos : drops sur les trois rangs, faiblesses connues", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:72"))!;
    expect(m.drops.map((d) => d.rank)).toEqual(["LR", "HR", "G"]);
    expect(m.weaknesses.length).toBeGreaterThan(0);
    expect(m.breakableParts.length).toBeGreaterThan(0);
  });

  it("Seregios : colonne Dragon uniforme (5 partout) non surlignée, Feu surligné sur le Dos", async () => {
    const m = (await loadMonsterPage(db, "mh4u:monster:84"))!;
    const max = columnMaxima(m.hitzones.filter((h) => h.state === "normal"));
    expect(max.dragon).toBeNull();
    expect(max.fire).toBe(15);
  });

  it("comparateur : Casca Daora contre Galvanisecte sur le Tetsucabra féroce", async () => {
    const rules = (await loadDamageRules(db))!;
    const monster = (await loadMonsterPage(db, "mh4u:monster:51"))!;
    const parts = partHitzones(monster.hitzones, "normal");
    const casca = (await loadWeapon(db, "mh4u:weapon:6705"))!;
    const galva = (await loadWeapon(db, "mh4u:weapon:6695"))!;
    const input = { sharpness: null, optionId: null, modifierIds: [] };
    const a = computeDamage(casca, input, parts, rules, fr);
    const b = computeDamage(galva, input, parts, rules, fr);
    if (!a.ok || !b.ok) throw new Error("calcul impossible");
    expect(a.attack).toBeCloseTo(648 / 3.6);
    expect(b.attack).toBeCloseTo(792 / 3.6);
    const head = parts.findIndex((p) => p.part === "Tête");
    // Glace 30 sur la tête contre eau 10 : la part élémentaire de la Casca Daora est plus forte.
    expect(a.parts[head].element).toBeGreaterThan(b.parts[head].element);
    expect(head).toBeGreaterThanOrEqual(0);
    // Valeurs calculées à la main (Tête, tranchant maximal, combo de référence).
    expect(a.parts[head].raw).toBeCloseTo(28.77, 2);
    expect(a.parts[head].element).toBeCloseTo(10.46, 2);
    expect(a.parts[head].total).toBeCloseTo(39.23, 2);
    expect(b.parts[head].raw).toBeCloseTo(31.57, 2);
    expect(b.parts[head].element).toBeCloseTo(3.19, 2);
    expect(b.parts[head].total).toBeCloseTo(34.76, 2);
    expect(rules.constants.elementMultCap).toBe(1.2);
  });

  it("comparateur à distance : Fusarbalète croix (Munit. normale NV2) et Arc de chasse I (niveau 3, enrobage de puissance) sur la tête du Tetsucabra féroce, recalcul manuel", async () => {
    const rules = (await loadDamageRules(db))!;
    const ranged = rules.ranged!;
    expect(ranged).not.toBeNull();
    const c = rules.constants;
    const parts = partHitzones((await loadMonsterPage(db, "mh4u:monster:51"))!.hitzones, "normal");
    const head = parts.findIndex((p) => p.part === "Tête");
    const zone = parts[head].values.shot!;
    expect(zone).toBe(55);
    expect(ranged.constants.rawCorrection).toEqual({ bow: 1, light_bowgun: 1.3, heavy_bowgun: 1.48 });
    const crit = (a: number) => (a >= 0 ? 1 + (Math.min(a, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-a, 100) / 100) * (1 - c.negativeCritMultiplier));
    const inside = (s: RangedShot) => (s.criticalDistance === false ? 1 : s.criticalDistance === true ? ranged.constants.criticalDistance.inside : s.criticalDistance.inside);
    const mvSum = (s: RangedShot) => s.hits.reduce((t, h) => t + h.count * h.mv, 0);
    const none = { charge: null, coatingId: null, hits: null, outOfRange: false, modifierIds: [] };

    // Fusarbalète croix (GHS : « Normal2 4 ») : brut seul, Munit. normale NV2 sans élément, avec la correction du brut de la légère.
    const lbg = (await loadWeapon(db, "mh4u:weapon:6868"))!;
    const lbgLoad = await loadRangedLoadout(db, lbg.id);
    expect(lbgLoad.shots.find((s) => s.shotId === "mh4u:shot:normal_2")).toMatchObject({ capacity: 4, starred: false });
    const normal2 = ranged.shots.find((s) => s.id === "mh4u:shot:normal_2")!;
    const r1 = computeRangedDamage(lbg, lbgLoad, { ...none, shotId: normal2.id }, parts, rules, ranged, fr);
    if (!r1.ok) throw new Error(r1.error);
    const attack1 = lbg.displayAttack / c.displayMultiplier.light_bowgun;
    expect(r1.attack).toBeCloseTo(attack1, 6);
    expect(r1.parts[head].raw).toBeCloseTo(attack1 * (mvSum(normal2) / 100) * ranged.constants.rawCorrection.light_bowgun * crit(lbg.affinity) * (zone / 100) * inside(normal2), 6);
    expect(r1.parts[head].fixed).toBeCloseTo(normal2.hits.reduce((t, h) => t + h.count * h.fixed, 0), 6);
    expect(r1.impacts).toBe(normal2.hits.reduce((t, h) => t + h.count, 0));

    // Arc de chasse I (GHS : « Rapid L1|Rapid L1|Rapid L2|Spread L2* », sans élément) : niveau 3 = Rapide NV2.
    const bow = (await loadWeapon(db, "mh4u:weapon:7160"))!;
    expect(bow.elements).toEqual([]);
    const bowLoad = await loadRangedLoadout(db, bow.id);
    expect(bowLoad.shots.map((s) => [s.shotId, s.starred])).toEqual([
      ["mh4u:shot:bow_rapid_1", false], ["mh4u:shot:bow_rapid_1", false], ["mh4u:shot:bow_rapid_2", false], ["mh4u:shot:bow_spread_2", true],
    ]);
    expect(bowLoad.coatingIds).toContain("mh4u:coating:power");
    const rapid2 = ranged.shots.find((s) => s.id === "mh4u:shot:bow_rapid_2")!;
    const power = ranged.coatings.find((x) => x.id === "mh4u:coating:power")!;
    const r2 = computeRangedDamage(bow, bowLoad, { ...none, shotId: null, charge: 3, coatingId: power.id }, parts, rules, ranged, fr);
    if (!r2.ok) throw new Error(r2.error);
    const attack2 = bow.displayAttack / c.displayMultiplier.bow;
    expect(r2.parts[head].raw).toBeCloseTo(
      attack2 * (mvSum(rapid2) / 100) * ranged.constants.rawCorrection.bow * crit(bow.affinity) * (zone / 100) * inside(rapid2) * (power.effects.raw_mult ?? 1) * ranged.constants.bowCharge.raw[2], 6);
    expect(r2.parts[head].element).toBe(0);
    expect(r2.warnings).toEqual([]);
  });

  it("comparateur : un combo de référence par type de corps à corps", async () => {
    const rules = (await loadDamageRules(db))!;
    for (const t of MELEE_TYPES) expect(rules.combos.some((c) => c.weaponType === t && c.isReference)).toBe(true);
  });

  it("comparateur : coups de chaque type de corps à corps ; coup choisi = recalcul manuel ; une quête connue donne son multiplicateur", async () => {
    for (const t of MELEE_TYPES) {
      const list = await loadMoves(db, t);
      expect(list.length, t).toBeGreaterThan(0);
      expect(list.every((m) => m.weaponType === t && m.modeFr.trim() !== "" && m.hits.length > 0 && !m.isReference), t).toBe(true);
    }
    const rules = (await loadDamageRules(db))!;
    expect(rules.combos).toHaveLength(15);
    expect(rules.combos.filter((x) => x.isReference)).toHaveLength(11);
    const c = rules.constants;
    const parts = partHitzones((await loadMonsterPage(db, "mh4u:monster:51"))!.hitzones, "normal");
    const head = parts.findIndex((p) => p.part === "Tête");
    const casca = (await loadWeapon(db, "mh4u:weapon:6705"))!;
    const moves = await loadMoves(db, "charge_blade");
    // Coup au plus grand nombre d'impacts (le premier en cas d'égalité) : brut recalculé impact par impact.
    const move = moves.reduce((a, b) => (b.hits.length > a.hits.length ? b : a));
    const base = { sharpness: null, optionId: null, modifierIds: [] };
    const ref = computeDamage(casca, base, parts, rules, fr, moves);
    const r = computeDamage(casca, { ...base, moveId: move.id }, parts, rules, fr, moves);
    if (!ref.ok || !r.ok) throw new Error("calcul impossible");
    expect(r.move!.id).toBe(move.id);
    expect(r.warnings).not.toContain("Coup enregistré introuvable pour cette arme : combinaison de référence utilisée.");
    const crit = (a: number) => (a >= 0 ? 1 + (Math.min(a, 100) / 100) * (c.critMultiplier - 1) : 1 - (Math.min(-a, 100) / 100) * (1 - c.negativeCritMultiplier));
    const sharp = c.sharpnessRaw[r.sharpness!];
    expect(r.parts[head].raw).toBeCloseTo(
      move.hits.reduce((t, h) => t + r.attack * (h.mv / 100) * sharp * crit(casca.affinity) * ((parts[head].values[h.type] ?? 0) / 100), 0), 6);
    expect(r.parts[head].element).toBeCloseTo((ref.parts[head].element / ref.combo.elementMult) * move.elementMult * move.hits.length, 6);

    // Défense de quête : la première ligne de quest_monster_mods, lue comme le fait l'écran.
    const [row] = await db.select<{ quest_id: string; monster_id: string; defense: number }>(
      "SELECT quest_id, monster_id, defense FROM quest_monster_mods ORDER BY rowid LIMIT 1");
    expect(row).toBeDefined();
    const quests = await loadQuestDefenses(db, row.monster_id, true);
    expect(quests.find((q) => q.questId === row.quest_id)?.defense).toBe(row.defense);
    const info = effectiveDefense(row.quest_id, null, quests);
    expect(info).toMatchObject({ factor: row.defense, origin: "quest" });
    const withQuest = computeDamage(casca, base, parts, rules, fr, moves, info.factor);
    if (!withQuest.ok) throw new Error(withQuest.error);
    expect(withQuest.parts[head].total).toBeCloseTo(ref.parts[head].total * row.defense, 6);
  });

  it("collection : arbres, chemin d'un objectif sans arme forgée, sets d'armure", async () => {
    const data = await loadForgeData(db);
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const path = weaponPath("mh4u:weapon:6695", byId, data.weaponRecipes, new Map());
    expect(path.steps[0].kind).toBe("create");
    expect(path.steps[path.steps.length - 1].entityId).toBe("mh4u:weapon:6695");
    expect(path.complete).toBe(true);
    for (const step of path.steps.slice(1)) {
      const parent = byId.get(step.entityId)!.parentId!;
      expect(step.items.map((i) => i.itemId)).not.toContain(parent.replace(":weapon:", ":item:"));
    }
    const { sets } = await loadArmorSets(db);
    expect(sets.length).toBeGreaterThan(500);
    expect(sets.some((s) => s.nameFr === "Rathalos" && s.hunterType === "Gunner")).toBe(true);
  });

  it("Déchireur Kecha : à espérance égale, la quête à un seul Kecha Wacha passe devant Jumeaux terribles", async () => {
    const id = "mh4u:item:478";
    const sources = await loadFarmSources(db, [id]);
    const plan = planFarm([{ itemId: id, itemName: "Déchireur Kecha", target: 2 }], buildFarmOptions(sources, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS), "fr");
    expect(plan.steps.map((s) => s.quest.name)).toEqual(["Pénurie de bois"]);
    const ranked = rankQuests(sources.get(id)!, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS, {}, fr, "fr").map((r) => r.quest.name);
    expect(ranked.indexOf("Pénurie de bois")).toBeLessThan(ranked.indexOf("Avancé : Jumeaux terribles"));
  });

  it("collection : améliorations stockées en « create » par GHS (ligne de l'Épée découpeuse)", async () => {
    const data = await loadForgeData(db);
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const path = weaponPath("mh4u:weapon:5005", byId, data.weaponRecipes, new Map());
    expect(path.steps[0].kind).toBe("create");
    // 5001 est la racine ; la création de 5002 dans GHS (copie de l'amélioration) est retirée par les corrections.
    expect(path.steps[0].entityId).toBe("mh4u:weapon:5001");
    expect(path.steps.map((s) => s.kind).slice(1).every((k) => k === "upgrade")).toBe(true);
    expect(path.steps.every((s) => s.items.length > 0 && s.zenny !== null)).toBe(true);
    expect(path.complete).toBe(true);
    const forged = weaponPath("mh4u:weapon:5005", byId, data.weaponRecipes, new Map([["mh4u:weapon:5001", "forged" as const]]));
    expect(forged.steps).toHaveLength(4);
    expect(forged.steps.every((s) => s.kind === "upgrade" && s.items.length > 0 && s.zenny !== null)).toBe(true);
    expect(forged.complete).toBe(true);
  });

  it("collection : Garde des ténèbres +, amélioration ou forge directe ; lignée certaine de Garde des ténèbres", async () => {
    const data = await loadForgeData(db);
    const byId = new Map(data.weapons.map((w) => [w.id, w]));
    const options = weaponPathOptions("mh4u:weapon:6640", byId, data.weaponRecipes, new Map([["mh4u:weapon:6639", "forged" as const]]));
    expect(options.map((o) => [o.key, o.path.steps.reduce((a, s) => a + (s.zenny ?? 0), 0), o.path.complete])).toEqual([
      ["upgrade:mh4u:weapon:6639", 60000, true],
      ["create:mh4u:weapon:6640", 90000, true],
    ]);
    // Garde des ténèbres ← Garde de l'ombre ← Lame Kaiser ← Sigisbée (forgeable directement : arrêt).
    expect(certainAncestors("mh4u:weapon:6639", byId, data.weaponRecipes)).toEqual(["mh4u:weapon:6638", "mh4u:weapon:6637", "mh4u:weapon:6636"]);
    expect(certainAncestors("mh4u:weapon:6640", byId, data.weaponRecipes)).toEqual([]);
  });

  it("farm : plan pour deux objectifs réels", async () => {
    const data = await loadForgeData(db);
    const armor = await loadArmorSets(db);
    const progress = new Map<string, "forged" | "goal">([["mh4u:weapon:6695", "goal"], ["mh4u:armor:2240", "goal"]]);
    const shopping = goalShopping(data, armor, progress, {}, new Set(), "fr");
    expect(shopping.goalCount).toBe(2);
    const lines = needLines(shopping.list.items, {}, "fr");
    const sources = await loadFarmSources(db, lines.map((l) => l.itemId));
    const targets = farmTargets(lines, 1.5);
    const options = buildFarmOptions(sources, DEFAULT_FILTERS, DEFAULT_ASSUMPTIONS);
    const plan = planFarm(targets, options, "fr");
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.truncated).toBe(false);
    expect(plan.totalRuns).toBeGreaterThan(0);
    // Matériaux qui ne s'obtiennent pas en quête (achetés, combinés…) : listés comme introuvables, sans erreur.
    for (const id of plan.unreachable) expect(lines.some((l) => l.itemId === id)).toBe(true);
    // Chaque introuvable : aucune option ne le rapporte.
    for (const id of plan.unreachable) expect(options.some((o) => id in o.expected)).toBe(false);
    // Chaque autre cible est couverte par la somme des gains attendus.
    for (const t of targets.filter((x) => !plan.unreachable.includes(x.itemId))) {
      const total = plan.steps.flatMap((s) => s.gains).filter((g) => g.itemId === t.itemId).reduce((a, g) => a + g.expected, 0);
      expect(total).toBeGreaterThanOrEqual(t.target - 1e-9);
    }
  });

  it("Pêche au lancethon : verrouillée tant que « Mine de poissons d'or » n'est pas faite", async () => {
    const data = (await loadProgressionData(db))!;
    const speartuna = "mh4u:quest:79";
    const others = data.quests.map((q) => q.id).filter((id) => id !== speartuna && id !== "mh4u:quest:61");
    const without = createProgression(data, new Map(others.map((id) => [id, "done" as const])), 999);
    expect(questLine(without, speartuna, fr)).toMatchObject({ status: "locked", missing: [{ questId: "mh4u:quest:61" }] });
    expect(isQuestAvailable(without, speartuna, fr)).toBe(false);
    const withMine = createProgression(data, new Map([...others, "mh4u:quest:61"].map((id) => [id, "done" as const])), 999);
    expect(isQuestAvailable(withMine, speartuna, fr)).toBe(true);
  });

  it("progression : ★1 ouverts, ★2 après la règle de ★1, chaîne d'une quête G jusqu'à ★1", async () => {
    const data = (await loadProgressionData(db))!;
    expect(data).not.toBeNull();
    expect(data.conditions.filter((c) => c.source === "GHS")).toHaveLength(319);
    const empty = createProgression(data, new Map(), null);
    for (const hub of ["caravan", "guild"] as const) {
      expect(isLevelOpen(empty, hub, 1)).toBe(true);
      expect(currentLevel(empty, hub)).toBe(1);
      const rule = data.starRules.filter((r) => r.hub === hub && r.stars === 1).map((r) => r.questId);
      expect(rule.length).toBeGreaterThan(0);
      const after = createProgression(data, new Map(rule.map((qid) => [qid, "done" as const])), null);
      expect(isLevelOpen(after, hub, 2)).toBe(true);
    }
    const g = data.quests
      .filter((q) => q.hub === "guild" && q.rank === "G" && q.category === "key")
      .sort((a, b) => questNumber(a.id) - questNumber(b.id))[0];
    const chain = unlockChain(empty, g.id, fr);
    expect(chain.some((s) => s.type === "quest" && s.quest.stars === 1)).toBe(true);
    const ids = chain.flatMap((s) => (s.type === "quest" ? [s.quest.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("progression : « J'en suis à ★N » donne toujours le niveau N, pour chaque lieu et chaque N", async () => {
    const data = (await loadProgressionData(db))!;
    const empty = createProgression(data, new Map(), null);
    for (const hub of ["caravan", "guild"] as const) {
      const max = empty.maxStars.get(hub)!;
      expect(max).toBeGreaterThan(1);
      for (let n = 1; n <= max; n++) {
        const checked = new Map(shortcutTargets(empty, hub, n).map((qid) => [qid, "done" as const]));
        expect(currentLevel(createProgression(data, checked, null), hub), `${hub} ★${n}`).toBe(n);
      }
    }
  });

  it("builds : set Rathalos (Rang Bas, Lame) d'après Kiranico ; Torse + et joyau ; conversion pour le comparateur", async () => {
    // Source joueur : Kiranico, liste des sets d'armure MH4U, bloc « Heaume Rathalos, Cotte Rathalos, Avant-bras Rathalos,
    // Tassette Rathalos, Grèves Rathalos » : « Attaque +15 Feu +7 Restaurer -10 ».
    // https://kiranico.com/fr/mh4u/armure/ensemble/tout
    const data = await loadBuildData(db);
    expect(data.torsoUpTreeId).toBe("mh4u:skilltree:1");
    expect(data.trees.get("mh4u:skilltree:1")!.nameFr).toBe("Torse +");
    const base = newBuild("Rathalos", "Blade", "Male", "r");
    const set = {
      ...base,
      armor: { Head: "mh4u:armor:2240", Body: "mh4u:armor:2241", Arms: "mh4u:armor:2242", Waist: "mh4u:armor:2243", Legs: "mh4u:armor:2244" },
    };
    const r = computeBuild(set, data, [], fr, "fr");
    expect(Object.fromEntries(r.trees.map((t) => [t.treeName, t.total]))).toEqual({ Attaque: 15, Feu: 7, Restaurer: -10 });
    expect(r.active.map((s) => s.nameFr)).toEqual(["Attaque +2", "Restauration -"]);
    expect(r.trees.find((t) => t.treeName === "Attaque")!.next).toEqual({ points: 20, nameFr: "Attaque +3", missing: 5 });
    expect(r.defense).toEqual({ base: 115, max: 625 });
    expect(r.res).toEqual({ fire: 10, water: 0, thunder: -10, ice: 0, dragon: -15 });
    expect(r.warnings).toEqual([]);
    // Grèves en alliage (Torse +) à la place des Grèves Rathalos : elles recopient la Cotte Rathalos (Attaque 2, Feu 2, Restaurer -2).
    // Joyau Attaque 2 (Attaque +3, Défense -1) dans la Casca Daora (2 emplacements). Attaque 3+2+5+2+2+3 = 17.
    const variant = addJewel({ ...set, weaponId: "mh4u:weapon:6705", armor: { ...set.armor, Legs: "mh4u:armor:1953" } },
      "weapon", "mh4u:decoration:1632", data, [])!;
    const v = computeBuild(variant, data, [], fr, "fr");
    expect(Object.fromEntries(v.trees.map((t) => [t.treeName, t.total]))).toEqual({ Attaque: 17, Feu: 8, Restaurer: -10, Défense: -1 });
    expect(v.active.map((s) => s.nameFr)).toEqual(["Attaque +2", "Restauration -"]);
    expect(v.defense).toEqual({ base: 100, max: 614 });
    const rules = (await loadDamageRules(db))!;
    const out = buildToComparator("Rathalos", data.weapons.get("mh4u:weapon:6705")!, v.active, rules.modifiers);
    expect(out.config.weaponId).toBe("mh4u:weapon:6705");
    expect(out.config.modifierIds).toEqual(["mh4u:modifier:attack_up_m"]);
    expect(out.ignored).toEqual(["Restauration -"]);
  });

  it("recherche de builds : Attaque +3 (Attaque 20), Rang G, Lame, sans talisman ; demande impossible ; durée", async () => {
    const data = await loadBuildData(db);
    const request: SearchRequest = {
      hunter: "Blade", gender: "Male", rank: "G", forgedOnly: false, craftableOnly: false, noEvent: false, weaponId: null, talismanId: null,
      wanted: ["mh4u:skill:48"], minRes: {}, noNegative: false, forbidden: [], sort: "defense", sortElement: "fire",
    };
    const input: SearchInput = { data, talismans: [], progress: new Map(), showHidden: false, request, lang: "fr" };
    const started = performance.now();
    const out = searchBuilds(input);
    const elapsed = performance.now() - started;
    expect(out.status).toBe("complete");
    expect(out.rejected).toBe(0);
    expect(out.results).toHaveLength(50);
    // Meilleure défense : set Wroth complet (Attaque +3 sans joyau), défense 600 → 780.
    expect(out.results[0].armor).toEqual({
      Head: "mh4u:armor:4713", Body: "mh4u:armor:4714", Arms: "mh4u:armor:4715", Waist: "mh4u:armor:4716", Legs: "mh4u:armor:4717",
    });
    expect(out.results[0].result.defense).toEqual({ base: 600, max: 780 });
    const prep = prepareSearch(input);
    for (const r of out.results) {
      const b = { ...newBuild("x", "Blade", "Male", "x"), armor: r.armor, jewels: r.jewels };
      const check = computeBuild(b, data, [], fr, "fr");
      expect(satisfies(check, prep, request)).toBe(true);
      expect(check.active.some((s) => s.skillId === "mh4u:skill:48")).toBe(true);
    }
    // Mesuré à 4–13 ms sur le poste de développement (2026-11-13) ; seuil large pour une machine lente,
    // mais bien en dessous d'une recherche non élaguée (plus de 60 s sur une demande difficile).
    expect(elapsed).toBeLessThan(2000);

    // Vision critique (Expert 30) en Rang Bas : au mieux 28 points.
    const impossible = searchBuilds({ ...input, request: { ...request, rank: "LR", wanted: ["mh4u:skill:76"] } });
    expect(impossible.status).toBe("complete");
    expect(impossible.results).toEqual([]);
    expect(impossible.diagnosis!.map((d) => d.text)).toEqual(["Vision critique (Expert 30) impossible avec ces filtres : au mieux 28 points."]);
    expect(impossible.elapsedMs).toBeLessThan(2000);

    // Aucun talent négatif, 3 talents (demande (c) mesurée à 0,6 s) : complet, contrôlé, aucun talent négatif actif.
    const hard: SearchRequest = { ...request, noNegative: true, wanted: ["mh4u:skill:48", "mh4u:skill:80", "mh4u:skill:139"] };
    const hardInput = { ...input, request: hard };
    const hardOut = searchBuilds(hardInput);
    expect(hardOut.status).toBe("complete");
    expect(hardOut.rejected).toBe(0);
    expect(hardOut.results.length).toBeGreaterThan(0);
    for (const r of hardOut.results) expect(r.result.active.some((s) => s.negative)).toBe(false);
    expect(hardOut.elapsedMs).toBeLessThan(10_000);

    // Top 50 exact : une demande moins contrainte (seul « Restauration - » interdit) classe chacun de ses 50 builds au moins aussi
    // bien que le build de même rang de la demande « aucun talent négatif » (tout build valide pour l'une l'est pour l'autre).
    const skill = (nameFr: string) => [...data.trees.values()].flatMap((t) => t.thresholds).find((s) => s.nameFr === nameFr)!.skillId;
    const three = ["mh4u:skill:48", skill("Œil critique +2"), "mh4u:skill:139"];
    const strict = searchBuilds({ ...input, request: { ...request, wanted: three, noNegative: true } });
    const loose = searchBuilds({ ...input, request: { ...request, wanted: three, forbidden: ["mh4u:skill:194"] } });
    for (const o of [strict, loose]) {
      expect(o.status).toBe("complete");
      expect(o.rejected).toBe(0);
      expect(o.results).toHaveLength(50);
    }
    strict.results.forEach((r, i) => expect(compareResults(loose.results[i], r, "defense", "fire")).toBeLessThanOrEqual(0));
    expect(loose.results.map((r) => r.result.defense.max)).toContain(763);

    // Attaque +3 sans talent négatif : beaucoup de pièces à défense égale ; les passages à seuil gardent la recherche rapide.
    const noNeg = searchBuilds({ ...input, request: { ...request, noNegative: true } });
    expect(noNeg.status).toBe("complete");
    expect(noNeg.results).toHaveLength(50);
    expect(noNeg.elapsedMs).toBeLessThan(10_000);
  });
  it("cantine : Dépeceur +1 (Felyne Carver (Hi)) n'est atteint que par le talent du jour ; 24 ingrédients nommés (repli anglais) ; quêtes de déblocage existantes", async () => {
    const data = (await loadCanteenData(db))!;
    expect(data).not.toBeNull();
    expect(data.combos).toHaveLength(84);
    const canteen = createCanteen(data, new Map(), "fr");
    const fallbacks = await db.select<{ table_name: string; row_id: string }>(
      "SELECT table_name, row_id FROM sources WHERE source = 'fallback_en' AND table_name IN (?1, ?2)",
      ["felyne_skills", "food_ingredients"],
    );
    // Nom français du talent trouvé (pas de repli) ; aucune combinaison directe, uniquement via le talent du jour.
    const carver = data.skills.find((s) => s.nameEn === "Felyne Carver (Hi)")!;
    expect(carver.nameFr).toBe("Dépeceur +1");
    expect(fallbacks.map((r) => r.row_id)).not.toContain(carver.id);
    const combos = combosForSkill(canteen, carver.id);
    expect(combos.length).toBeGreaterThan(0);
    expect(combos.filter((e) => e.via === "direct")).toEqual([]);
    expect(combos.filter((e) => e.via === "daily").length).toBeGreaterThan(0);
    // Les 24 ingrédients sont en repli anglais : chacun a un nom affiché non vide (pas de nom français exigé).
    expect(data.ingredients).toHaveLength(24);
    expect(fallbacks.filter((r) => r.table_name === "food_ingredients")).toHaveLength(24);
    for (const i of data.ingredients) expect(ingredientName(i, "fr", fr).trim()).not.toBe("");
    const withQuest = data.ingredients.filter((i) => i.unlockQuestId !== null);
    expect(withQuest.length).toBeGreaterThan(0);
    expect(withQuest.filter((i) => i.unlockQuestNameFr === null)).toEqual([]);
    // GHS : la quête 25 débloque Jumbo Bread et Rapscallion.
    expect(ingredientsUnlockedBy(canteen, "mh4u:quest:25").map((i) => i.nameEn).sort()).toEqual(["Jumbo Bread", "Rapscallion"]);
  });

  it("filtre 1 seul monstre : « Copains des eaux » (Chasser 2 Zamtrios) est écartée", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:557"))!;
    const q = s.quests.find((x) => x.id === "mh4u:quest:382")!;
    expect(q.goalCount).toBe(2);
    expect(q.monsters.find((m) => m.id === "mh4u:monster:52")!.count).toBe(2); // deux Zamtrios : deux fois plus de tirages
    expect(applyFilters(s.quests, { ...DEFAULT_FILTERS, singleMonster: true }).map((x) => x.id)).not.toContain("mh4u:quest:382");
    expect(applyFilters(s.quests, DEFAULT_FILTERS).map((x) => x.id)).toContain("mh4u:quest:382");
  });

  it("filtre de niveau : max G★1 garde « Pour la forge » (Caravane ★9 → ★6) et écarte la Caravane ★10 rang G débloquée à G★2", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:761"))!; // Queue Zinogre stygien
    const ids = applyFilters(s.quests, { ...DEFAULT_FILTERS, starsMin: 1, starsMax: 8 }).map((q) => q.id);
    expect(s.quests.find((q) => q.id === "mh4u:quest:158")!.level).toBe(6);
    expect(ids).toContain("mh4u:quest:158");
    expect(ids).not.toContain("mh4u:quest:403"); // Guilde G★2
    const shimmering = (await loadMaterialSources(db, "mh4u:item:557"))!.quests.find((q) => q.id === "mh4u:quest:174");
    expect(shimmering?.level).toBe(8); // Poisson-globe : Caravane ★10 rang G, Guilde G★1 ouverte
  });

  it("quête de capture « Mort et taxidermie » : Serre Nerscylla sans découpe, griffe brisée et capture seulement", async () => {
    const s = (await loadMaterialSources(db, "mh4u:item:592"))!;
    const q = s.quests.find((x) => x.id === "mh4u:quest:369")!;
    expect(q.captureOnly).toBe(true);
    const r = rankQuests(s.quests, { ...DEFAULT_FILTERS, showNotInFr: true }, DEFAULT_ASSUMPTIONS, {}, fr, "fr")
      .find((x) => x.quest.id === "mh4u:quest:369")!;
    expect(r.result.scenario).toBe("capture");
    expect(r.result.otherChance).toBeNull();
    expect(r.result.sources.map((x) => x.source.kind)).not.toContain("body_carve");
    expect(r.result.sources.map((x) => x.source.kind)).toContain("break");
  });
});
