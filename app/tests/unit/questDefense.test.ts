// app/tests/unit/questDefense.test.ts — défense de quête du comparateur et format enregistré.
import { describe, expect, it } from "vitest";
import { en } from "../../src/i18n/en";
import { fr } from "../../src/i18n/fr";
import {
  changeMonster, changeQuest, defaultComparator, newConfig, parseComparator, parseNamedConfigs, type ComparatorState,
} from "../../src/domain/comparatorState";
import type { QuestDefense } from "../../src/domain/damageTypes";
import {
  defenseInputText, defenseStatus, effectiveDefense, formatDefense, isValidDefense, parseDefense, questLabel,
} from "../../src/domain/questDefense";

const quest = (questId: string, defense: number | null, over: Partial<QuestDefense> = {}): QuestDefense => ({
  questId, nameFr: "Seigneur du ciel", hub: "guild", stars: 8, rank: "G", unstable: false, defense, hp: null, attack: null,
  estimate: false, source: defense === null ? null : "test", ...over,
});
const QUESTS = [quest("q2", 0.7), quest("q5", null, { nameFr: "Le dragon noir", hub: "caravan", stars: 10, unstable: true }), quest("q9", 0.85, { estimate: true })];

describe("défense de quête", () => {
  it("saisie : virgule ou point, de 0,1 à 2 ; le reste est refusé", () => {
    expect(parseDefense("0,7")).toBe(0.7);
    expect(parseDefense(" 0.55 ")).toBe(0.55);
    expect(parseDefense("2")).toBe(2);
    expect(parseDefense(",5")).toBe(0.5);
    for (const bad of ["", "abc", "0", "0,05", "2,01", "3", "-1", "1e0", "0,7x"]) expect(parseDefense(bad)).toBeNull();
    expect(isValidDefense(0.1)).toBe(true);
    expect(isValidDefense(Number.NaN)).toBe(false);
    expect(isValidDefense("0.7")).toBe(false);
  });
  it("valeur appliquée : saisie, sinon quête, sinon 1 ; quête sans donnée", () => {
    expect(effectiveDefense(null, null, QUESTS)).toEqual({ factor: 1, origin: "none", quest: null, estimate: false });
    expect(effectiveDefense("q2", null, QUESTS)).toEqual({ factor: 0.7, origin: "quest", quest: QUESTS[0], estimate: false });
    expect(effectiveDefense("q9", null, QUESTS)).toMatchObject({ factor: 0.85, origin: "quest", estimate: true });
    expect(effectiveDefense("q5", null, QUESTS)).toEqual({ factor: 1, origin: "unknown", quest: QUESTS[1], estimate: false });
    expect(effectiveDefense("q5", 0.5, QUESTS)).toEqual({ factor: 0.5, origin: "manual", quest: QUESTS[1], estimate: false });
    expect(effectiveDefense(null, 1.2, [])).toMatchObject({ factor: 1.2, origin: "manual", quest: null });
    expect(effectiveDefense("absente", null, QUESTS).origin).toBe("none");
    expect(effectiveDefense("q2", 5, QUESTS).origin).toBe("quest");
  });
  it("textes : résultats, champ, indication, libellé de quête", () => {
    expect(formatDefense(0.7, "fr")).toBe("0,70");
    expect(formatDefense(1, "fr")).toBe("1,00");
    expect(defenseInputText(effectiveDefense("q2", null, QUESTS), "fr")).toBe("0,7");
    expect(defenseInputText(effectiveDefense(null, null, QUESTS), "fr")).toBe("1");
    expect(defenseInputText(effectiveDefense("q5", null, QUESTS), "fr")).toBe("");
    expect(defenseStatus(effectiveDefense("q5", 0.5, QUESTS), fr)).toBe("valeur manuelle");
    expect(defenseStatus(effectiveDefense("q5", null, QUESTS), fr)).toBe("défense inconnue, saisis-la");
    expect(defenseStatus(effectiveDefense("q2", null, QUESTS), fr)).toBe("défense de la quête");
    expect(defenseStatus(effectiveDefense("q9", null, QUESTS), fr)).toBe("défense de la quête (estimation)");
    expect(defenseStatus(effectiveDefense(null, null, QUESTS), fr)).toBe("");
    expect(defenseStatus(effectiveDefense("q9", null, QUESTS), en)).toBe("quest defense (estimate)");
    expect(defenseStatus(effectiveDefense("q5", 0.5, QUESTS), en)).toBe("manual value");
    expect(questLabel(QUESTS[0], fr)).toBe("Seigneur du ciel · Guilde G★1");
    expect(questLabel(QUESTS[0], en)).toBe("Seigneur du ciel · Guild G★1");
    expect(questLabel(QUESTS[1], fr)).toBe("Le dragon noir · Caravane ★10 · intrus");
    expect(questLabel(QUESTS[1], en)).toBe("Le dragon noir · Caravan ★10 · intruder");
  });
});

describe("format enregistré (sous-projet 9)", () => {
  const base: ComparatorState = { monsterId: "mh4u:monster:72", state: "normal", configs: [newConfig("A", "a")] };
  it("coup, quête et défense saisie relus ; anciens réglages relus sans changement", () => {
    expect(parseComparator(JSON.stringify(base), fr)).toEqual({ value: base, error: false });
    const s: ComparatorState = { ...base, configs: [{ ...newConfig("A", "a"), moveId: "mh4u:move:x" }], questId: "mh4u:quest:2", manualDefense: 0.5 };
    expect(parseComparator(JSON.stringify(s), fr)).toEqual({ value: s, error: false });
    const none: ComparatorState = { ...base, configs: [{ ...newConfig("A", "a"), moveId: null }], questId: null, manualDefense: null };
    expect(parseComparator(JSON.stringify(none), fr)).toEqual({ value: none, error: false });
    expect(parseNamedConfigs(JSON.stringify([{ name: "A", config: s.configs[0] }]))).toEqual({ value: [{ name: "A", config: s.configs[0] }], error: false });
  });
  it("valeurs mal formées : oubliées, avec une erreur, sans perdre la comparaison", () => {
    const bad = parseComparator(JSON.stringify({ ...base, configs: [{ ...newConfig("A", "a"), moveId: 4 }], questId: 3, manualDefense: 7 }), fr);
    expect(bad.error).toBe(true);
    expect(bad.value).toEqual({ ...base, configs: [{ ...newConfig("A", "a"), moveId: null }] });
    const named = parseNamedConfigs(JSON.stringify([{ name: "A", config: { ...newConfig("A", "a"), moveId: {} } }]));
    expect(named).toEqual({ value: [{ name: "A", config: { ...newConfig("A", "a"), moveId: null } }], error: true });
    expect(parseComparator(JSON.stringify({ ...base, manualDefense: "0,5" }), fr).value.manualDefense).toBeUndefined();
  });
  it("changer de monstre oublie la quête et la défense saisie ; changer de quête oublie la défense saisie", () => {
    const s: ComparatorState = { ...base, state: "enraged", questId: "q2", manualDefense: 0.5 };
    expect(changeMonster(s, "mh4u:monster:51")).toEqual({ ...s, monsterId: "mh4u:monster:51", state: "normal", questId: null, manualDefense: null });
    expect(changeQuest(s, "q5")).toEqual({ ...s, questId: "q5", manualDefense: null });
    expect(defaultComparator(fr).questId).toBeUndefined();
  });
  it("rechoisir le même monstre ne change rien (quête et valeur saisie conservées)", () => {
    const s: ComparatorState = { ...base, monsterId: "mh4u:monster:51", state: "enraged", questId: "q2", manualDefense: 0.5 };
    expect(changeMonster(s, "mh4u:monster:51")).toBe(s);
  });
  it("en anglais : défense au format anglais", () => {
    expect(formatDefense(0.7, "en")).toBe("0.70");
    expect(defenseInputText(effectiveDefense("q2", null, QUESTS), "en")).toBe("0.7");
  });
});
