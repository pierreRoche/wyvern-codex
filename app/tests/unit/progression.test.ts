import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import type { ProgressionData, ProgressionQuest, QuestCategory, UnlockCondition, UnlockKind } from "../../src/data/queries/progression";
import type { ProgressMap } from "../../src/domain/forgeTypes";
import type { Hub } from "../../src/domain/gameTerms";
import {
  conditionLabel, conditionState, createProgression, isQuestAvailable, currentLevel, dependents, isLevelOpen, nextStep, parseHunterRank, parseProgressionHub,
  questLine, questsByLevel, sanitizeHunterRank, shortcutTargets, unlockChain, type ChainStep, type Progression,
} from "../../src/domain/progression";

const id = (n: number) => `mh4u:quest:${n}`;
const q = (n: number, hub: Hub, stars: number, category: QuestCategory = "normal"): ProgressionQuest =>
  ({ id: id(n), nameFr: `Q${n}`, hub, category, rank: "LR", stars, notInFr: false });
const c = (n: number, kind: UnlockKind, value: string, verified = true): UnlockCondition =>
  ({ questId: id(n), kind, value, labelFr: `C${n}-${kind}`, source: verified ? "src" : "", verified });
const rule = (hub: Hub, stars: number, n: number) => ({ hub, stars, questId: id(n), source: "src", verified: true });

// Caravane : ★1 clés 1, 2 ; normales 3 (après 2), 9 (condition libre non vérifiée).
//            ★2 clés 4 (rang 9), 11 ; urgente 5 ; normale 6 (Rathalos chassé).
//            ★3 clé 7 (après 6, non vérifiée) ; normale 8 (rang 5).
// Guilde : ★1 clé 20 ; ★2 clé 21 (Caravane ★2 ouverte). Événement : 30.
// Règles : Caravane ★1 → 1, 2 ; Caravane ★2 → 4, 5 ; Guilde ★1 → 20.
const DATA: ProgressionData = {
  quests: [
    q(1, "caravan", 1, "key"), q(2, "caravan", 1, "key"), q(3, "caravan", 1), q(9, "caravan", 1),
    q(4, "caravan", 2, "key"), q(11, "caravan", 2, "key"), q(5, "caravan", 2, "urgent"), q(6, "caravan", 2),
    q(7, "caravan", 3, "key"), q(8, "caravan", 3),
    q(20, "guild", 1, "key"), q(21, "guild", 2, "key"),
    q(30, "event", 1),
  ],
  conditions: [
    c(3, "quest", id(2)), c(9, "other", "", false), c(4, "hunter_rank", "9"), c(6, "monster", "mh4u:monster:72"),
    c(7, "quest", id(6), false), c(8, "hunter_rank", "5"), c(21, "star", "caravan:2"),
  ],
  starRules: [rule("caravan", 1, 1), rule("caravan", 1, 2), rule("caravan", 2, 4), rule("caravan", 2, 5), rule("guild", 1, 20)],
  targets: [
    { questId: id(1), monsterId: "mh4u:monster:72", unstable: true },
    { questId: id(2), monsterId: "mh4u:monster:1", unstable: false },
    { questId: id(4), monsterId: "mh4u:monster:72", unstable: false },
  ],
};
const done = (...ns: number[]): ProgressMap => new Map(ns.map((n) => [id(n), "done" as const]));
const at = (ns: number[], hr: number | null = null) => createProgression(DATA, done(...ns), hr);
const ids = (lines: { quest: { id: string } }[]) => lines.map((l) => l.quest.id);
const status = (p: Progression, n: number) => questLine(p, id(n), fr)!.status;

describe("ouverture des niveaux", () => {
  it("★1 toujours ouvert ; ★N+1 quand la règle de ★N est faite ; niveau actuel", () => {
    expect(isLevelOpen(at([]), "caravan", 1)).toBe(true);
    expect(isLevelOpen(at([]), "caravan", 2)).toBe(false);
    expect(isLevelOpen(at([1]), "caravan", 2)).toBe(false);
    expect(isLevelOpen(at([1, 2]), "caravan", 2)).toBe(true);
    expect(isLevelOpen(at([1, 2]), "caravan", 3)).toBe(false);
    expect(currentLevel(at([]), "caravan")).toBe(1);
    expect(currentLevel(at([]), "guild")).toBe(1);
    expect(currentLevel(at([1, 2]), "caravan")).toBe(2);
    expect(currentLevel(at([1, 2, 4, 5]), "caravan")).toBe(3);
    expect(currentLevel(at([20]), "guild")).toBe(2);
    expect(isLevelOpen(at([]), "event", 10)).toBe(true);
  });
  it("niveau sans règle : ouvert dès que le précédent l'est", () => {
    const noRule2 = { ...DATA, starRules: DATA.starRules.filter((r) => !(r.hub === "caravan" && r.stars === 2)) };
    expect(isLevelOpen(createProgression(noRule2, done(), null), "caravan", 3)).toBe(false);
    expect(isLevelOpen(createProgression(noRule2, done(1, 2), null), "caravan", 3)).toBe(true);
  });
  it("quête cochée inconnue de la base, ou autre état : ignorée", () => {
    const p = createProgression(DATA, new Map([[id(999), "done" as const], ["mh4u:weapon:1", "forged" as const], [id(1), "goal" as const]]), null);
    expect(p.done.size).toBe(0);
  });
});

describe("monstre chassé", () => {
  it("cible d'une quête faite, intrus exclus", () => {
    expect([...at([1]).hunted]).toEqual([]);
    expect([...at([1, 2]).hunted]).toEqual(["mh4u:monster:1"]);
    expect([...at([1, 4]).hunted]).toEqual(["mh4u:monster:72"]);
  });
});

describe("état des quêtes", () => {
  it("depuis zéro", () => {
    const p = at([]);
    expect(status(p, 1)).toBe("available");
    expect(questLine(p, id(3), fr)).toMatchObject({ status: "locked", missing: [{ label: "C3-quest", questId: id(2) }] });
    expect(questLine(p, id(9), fr)).toMatchObject({ status: "check", missing: [], toCheck: [{ kind: "other" }] });
    expect(status(p, 4)).toBe("locked");
    expect(questLine(p, id(4), fr)!.missing.map((m) => m.label)).toEqual(["Caravane ★2 pas encore ouvert"]);
    expect(status(p, 30)).toBe("available");
    expect(questLine(p, id(21), fr)!.missing.map((m) => m.label)).toEqual(["Guilde ★2 pas encore ouvert", "C21-star"]);
    expect(questLine(p, id(999), fr)).toBeNull();
  });
  it("textes en anglais", () => {
    expect(questLine(at([]), id(4), en)!.missing.map((m) => m.label)).toEqual(["Caravan ★2 not open yet"]);
    expect(questLine(at([]), id(21), en)!.missing.map((m) => m.label)[0]).toBe("Guild ★2 not open yet");
  });
  it("faite, rang de chasseur saisi ou vide, monstre chassé, niveau d'un autre lieu", () => {
    expect(status(at([1]), 1)).toBe("done");
    expect(status(at([1, 2], 1), 3)).toBe("available");
    expect(questLine(at([1, 2], 1), id(4), fr)!.missing.map((m) => m.label)).toEqual(["C4-hunter_rank"]);
    expect(status(at([1, 2], null), 4)).toBe("check");
    expect(status(at([1, 2], 9), 4)).toBe("available");
    expect(status(at([1, 2]), 6)).toBe("locked");
    expect(status(at([1, 2, 4]), 6)).toBe("available");
    expect(status(at([1, 2, 4, 5], 4), 8)).toBe("locked");
    expect(status(at([1, 2, 4, 5], 5), 8)).toBe("available");
    expect(status(at([1, 2, 4, 5], null), 8)).toBe("check");
    expect(status(at([20]), 21)).toBe("locked");
    expect(status(at([20, 1, 2]), 21)).toBe("available");
  });
  it("quête jouable pour le filtre : faite, disponible ou à vérifier ; inconnue ou sans progression : jouable", () => {
    expect(isQuestAvailable(at([]), id(3), fr)).toBe(false);
    expect(isQuestAvailable(at([]), id(9), fr)).toBe(true);
    expect(isQuestAvailable(at([1]), id(1), fr)).toBe(true);
    expect(isQuestAvailable(at([]), id(999), fr)).toBe(true);
    expect(isQuestAvailable(null, id(3), fr)).toBe(true);
  });
  it("condition non vérifiée : à vérifier, même remplie, jamais verrouillée", () => {
    expect(status(at([1, 2, 4, 5]), 7)).toBe("check");
    expect(status(at([1, 2, 4, 5, 6]), 7)).toBe("check");
    expect(conditionState(at([1, 2, 4, 5, 6]), DATA.conditions[4])).toBe("check");
    expect(conditionState(at([1, 2]), DATA.conditions[0])).toBe("met");
    expect(conditionState(at([1]), DATA.conditions[0])).toBe("unmet");
  });
});

describe("prochaine étape", () => {
  it("depuis zéro", () => {
    const s = nextStep(at([]), "caravan", fr);
    expect(s.level).toBe(1);
    expect(s.maxLevel).toBe(3);
    expect(ids(s.keys)).toEqual([id(1), id(2)]);
    expect(s.urgent).toEqual([]);
    expect(ids(s.newlyUnlocked)).toEqual([id(9)]);
    expect(ids(s.near)).toEqual([id(3)]);
    expect(s.near[0].missing[0].label).toBe("C3-quest");
  });
  it("après les quêtes de ★1 : clés disponibles d'abord, urgente, débloquées et proches", () => {
    const s = nextStep(at([1, 2], 1), "caravan", fr);
    expect(s.level).toBe(2);
    expect(s.keys.map((l) => [l.quest.id, l.status])).toEqual([[id(11), "available"], [id(4), "locked"]]);
    expect(s.urgent.map((l) => [l.quest.id, l.status])).toEqual([[id(5), "available"]]);
    expect(ids(s.newlyUnlocked)).toEqual([id(3), id(9)]);
    expect(ids(s.near)).toEqual([id(6)]);
  });
});

describe("prochaine étape : fenêtre de niveaux", () => {
  it("débloquée / proche : seulement les niveaux effectifs ★(actuel−1) et ★(actuel)", () => {
    // ★2 : la normale 3 (★1, débloquée par 2) est dans la fenêtre ; ★3 : plus (★1 < ★2).
    expect(ids(nextStep(at([1, 2], 1), "caravan", fr).newlyUnlocked)).toContain(id(3));
    const s3 = nextStep(at([1, 2, 4, 5], 9), "caravan", fr);
    expect(s3.level).toBe(3);
    expect(ids(s3.newlyUnlocked)).not.toContain(id(3));
    expect(ids(s3.newlyUnlocked)).not.toContain(id(9));
    expect(ids(s3.newlyUnlocked)).toContain(id(6)); // 6 : ★2 = ★(actuel−1), débloquée par le monstre chassé (quête 4)
  });
  it("une proche de ★1 disparaît quand le niveau actuel est ★3", () => {
    expect(ids(nextStep(at([]), "caravan", fr).near)).toEqual([id(3)]);
    expect(ids(nextStep(at([1, 2, 4, 5]), "caravan", fr).near)).not.toContain(id(3));
  });
});

describe("chaîne de déblocage", () => {
  const steps = (s: ChainStep[]) => s.map((x) => (x.type === "quest" ? x.quest.id : `${x.condition.labelFr}:${x.state}`));
  it("ordonnée, sans doublons, en remontant les niveaux", () => {
    expect(steps(unlockChain(at([]), id(7), fr))).toEqual([id(1), id(2), "C4-hunter_rank:check", id(4), id(5), "C6-monster:unmet", id(6)]);
    expect(unlockChain(at([]), id(7), fr).find((s) => s.type === "quest" && s.quest.id === id(4))).toMatchObject({ status: "locked" });
    expect(steps(unlockChain(at([1]), id(3), fr))).toEqual([id(2)]);
    expect(steps(unlockChain(at([1, 2]), id(3), fr))).toEqual([]);
    expect(steps(unlockChain(at([1, 2, 4, 5], 4), id(8), fr))).toEqual(["C8-hunter_rank:unmet"]);
    expect(steps(unlockChain(at([20]), id(21), fr))).toEqual([id(1), id(2)]);
    expect(steps(unlockChain(at([1, 2, 4, 5, 6]), id(7), fr))).toEqual([]);
  });
  it("garde-fou contre les cycles", () => {
    const cyclic: ProgressionData = {
      quests: [q(1, "caravan", 1), q(2, "caravan", 1)],
      conditions: [c(1, "quest", id(2)), c(2, "quest", id(1))], starRules: [], targets: [],
    };
    expect(steps(unlockChain(createProgression(cyclic, done(), null), id(2), fr))).toEqual([id(1)]);
  });
});

describe("raccourci « J'en suis à »", () => {
  it("coche clés et urgentes de ★1 à ★N−1, sans les normales ni les faites", () => {
    expect(shortcutTargets(at([]), "caravan", 3)).toEqual([id(1), id(2), id(4), id(5), id(11)]);
    expect(shortcutTargets(at([1]), "caravan", 2)).toEqual([id(2)]);
    expect(shortcutTargets(at([]), "caravan", 1)).toEqual([]);
    expect(shortcutTargets(at([]), "guild", 2)).toEqual([id(20)]);
  });
});

describe("débloque et quêtes par niveau", () => {
  it("quêtes dont celle-ci est une condition ; niveau qu'elle ouvre", () => {
    expect(dependents(at([]), id(2))).toEqual({ quests: [DATA.quests[2]], opens: [{ hub: "caravan", stars: 2 }] });
    expect(dependents(at([]), id(6)).quests.map((x) => x.id)).toEqual([id(7)]);
    expect(dependents(at([]), id(4)).opens).toEqual([{ hub: "caravan", stars: 3 }]);
  });
  it("toutes les quêtes d'un lieu par niveau", () => {
    expect(questsByLevel(at([1, 2]), "caravan", fr).map((l) => [l.stars, l.open, ids(l.lines)])).toEqual([
      [1, true, [id(1), id(2), id(3), id(9)]],
      [2, true, [id(4), id(5), id(6), id(11)]],
      [3, false, [id(7), id(8)]],
    ]);
  });
});

describe("réglages", () => {
  it("rang de chasseur", () => {
    expect(parseHunterRank(null)).toEqual({ value: null, error: false });
    expect(parseHunterRank("12")).toEqual({ value: 12, error: false });
    expect(parseHunterRank("null")).toEqual({ value: null, error: false });
    expect(parseHunterRank("0")).toEqual({ value: null, error: true });
    expect(parseHunterRank("2.5")).toEqual({ value: null, error: true });
    expect(parseHunterRank('"abc"')).toEqual({ value: null, error: true });
    expect(parseHunterRank("{oups")).toEqual({ value: null, error: true });
    expect(sanitizeHunterRank("")).toBeNull();
    expect(sanitizeHunterRank(" 45 ")).toBe(45);
    expect(sanitizeHunterRank("999")).toBe(999);
    expect(sanitizeHunterRank("0")).toBe("invalid");
    expect(sanitizeHunterRank("1000")).toBe("invalid");
    expect(sanitizeHunterRank("12a")).toBe("invalid");
  });
  it("lieu affiché", () => {
    expect(parseProgressionHub(null)).toEqual({ value: "caravan", error: false });
    expect(parseProgressionHub('"guild"')).toEqual({ value: "guild", error: false });
    expect(parseProgressionHub('"event"')).toEqual({ value: "caravan", error: true });
  });
});

// Quêtes d'ouverture (spec §2) : une quête listée dans la règle de ★N de son lieu et classée à ★N+1
// a pour niveau effectif N. Caravane : ★1 clé 1 ; ★2 clé 4 ; urgente 5 classée ★3 mais listée
// dans la règle de ★2 ; ★3 clé 7 ; ★4 clé 10 ; urgente 12 classée ★5 mais listée dans la règle de ★3
// (N+2 : garde son niveau classé).
// Règles : Caravane ★1 → 1 ; ★2 → 4, 5 ; ★3 → 7, 12.
const OPENING: ProgressionData = {
  quests: [
    q(1, "caravan", 1, "key"), q(4, "caravan", 2, "key"), q(5, "caravan", 3, "urgent"), q(7, "caravan", 3, "key"),
    q(10, "caravan", 4, "key"), q(12, "caravan", 5, "urgent"),
  ],
  conditions: [],
  starRules: [rule("caravan", 1, 1), rule("caravan", 2, 4), rule("caravan", 2, 5), rule("caravan", 3, 7), rule("caravan", 3, 12)],
  targets: [],
};
const op = (ns: number[]) => createProgression(OPENING, done(...ns), null);

describe("quêtes d'ouverture (niveau effectif)", () => {
  it("urgente classée ★3, listée dans la règle de ★2 : accessible dès que ★2 est ouvert", () => {
    expect(questLine(op([]), id(5), fr)).toMatchObject({ status: "locked", missing: [{ label: "Caravane ★2 pas encore ouvert" }] });
    expect(isLevelOpen(op([1]), "caravan", 2)).toBe(true);
    expect(isLevelOpen(op([1]), "caravan", 3)).toBe(false);
    expect(status(op([1]), 5)).toBe("available");
    expect(status(op([1]), 7)).toBe("locked");
  });
  it("prochaine étape : elle apparaît à ★2, plus à ★3", () => {
    const s = nextStep(op([1]), "caravan", fr);
    expect(s.level).toBe(2);
    expect(ids(s.keys)).toEqual([id(4)]);
    expect(s.urgent.map((l) => [l.quest.id, l.status])).toEqual([[id(5), "available"]]);
    const s3 = nextStep(op([1, 4, 5]), "caravan", fr);
    expect(s3.level).toBe(3);
    expect(ids(s3.keys)).toEqual([id(7)]);
    expect(s3.urgent).toEqual([]);
  });
  it("la faire ouvre ★3", () => {
    expect(isLevelOpen(op([1, 4]), "caravan", 3)).toBe(false);
    expect(isLevelOpen(op([1, 4, 5]), "caravan", 3)).toBe(true);
    expect(currentLevel(op([1, 4, 5]), "caravan")).toBe(3);
  });
  it("raccourci vers ★3 : elle est cochée ; vers ★2 : non", () => {
    expect(shortcutTargets(op([]), "caravan", 3)).toEqual([id(1), id(4), id(5)]);
    expect(shortcutTargets(op([]), "caravan", 2)).toEqual([id(1)]);
  });
  it("chaîne et quêtes par niveau : rangée à son niveau effectif", () => {
    const chain = unlockChain(op([]), id(5), fr).map((x) => (x.type === "quest" ? x.quest.id : x.condition.labelFr));
    expect(chain).toEqual([id(1)]);
    expect(questsByLevel(op([1]), "caravan", fr).map((l) => [l.stars, l.open, ids(l.lines)])).toEqual([
      [1, true, [id(1)]],
      [2, true, [id(4), id(5)]],
      [3, false, [id(7)]],
      [4, false, [id(10)]],
      [5, false, [id(12)]],
    ]);
  });
  it("listée dans la règle de ★3 mais classée ★5 (N+2) : garde son niveau classé", () => {
    expect(questLine(op([1, 4, 5]), id(12), fr)).toMatchObject({ status: "locked", missing: [{ label: "Caravane ★5 pas encore ouvert" }] });
    expect(nextStep(op([1, 4, 5]), "caravan", fr).urgent).toEqual([]);
    expect(shortcutTargets(op([]), "caravan", 4)).toEqual([id(1), id(4), id(5), id(7)]);
    expect(shortcutTargets(op([]), "caravan", 6)).toEqual([id(1), id(4), id(5), id(7), id(10), id(12)]);
  });
});

describe("libellé d'une condition de quête", () => {
  const X: ProgressionData = {
    quests: [q(1, "caravan", 1, "key"), q(2, "guild", 1, "key"), q(3, "caravan", 1)],
    conditions: [{ ...c(1, "quest", id(2)), labelFr: "Terminer « Q2 »" }, { ...c(1, "quest", id(3)), labelFr: "Terminer « Q3 »" }],
    starRules: [], targets: [],
  };
  it("autre lieu : le lieu est ajouté ; même lieu : inchangé ; la liste « manque » l'utilise", () => {
    const p = createProgression(X, new Map(), null);
    const [cross, same] = X.conditions;
    expect(conditionLabel(p, cross, fr)).toBe("Terminer « Q2 » (Guilde)");
    expect(conditionLabel(p, cross, en)).toBe("Terminer « Q2 » (Guild)");
    expect(conditionLabel(p, same, fr)).toBe("Terminer « Q3 »");
    expect(questLine(p, id(1), fr)!.missing.map((m) => m.label)).toEqual(["Terminer « Q2 » (Guilde)", "Terminer « Q3 »"]);
  });
});
