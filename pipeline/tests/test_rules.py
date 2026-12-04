import json
import sqlite3
from pathlib import Path

import pytest

from pipeline.report import Report
from pipeline.rules import MELEE_TYPES, Rules, load_rules, validate_rules, write_rules
from pipeline.schema import create_schema

MINI = Path(__file__).parent / "fixtures" / "rules_mini.yaml"


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO skill_trees (id, name_fr, name_en) VALUES ('mh4u:skill_tree:1', 'Attaque', 'Attack')")
    c.execute("INSERT INTO skills (id, skill_tree_id, points, name_fr, name_en) "
              "VALUES ('mh4u:skill:1', 'mh4u:skill_tree:1', 10, 'Attaque +1', 'Attack Up (S)')")
    for wid, wtype in (("mh4u:weapon:1", "charge_blade"), ("mh4u:weapon:2", "dual_blades")):
        c.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack) VALUES (?, 'A', 'A', ?, 100)",
                  (wid, wtype))
    # fusarbalète visée par l'ammo_corrections de rules_mini.yaml
    c.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, extra) "
              "VALUES ('mh4u:weapon:9006', 'A', 'A', 'heavy_bowgun', 100, '{\"ammo\": \"Normal2 4|Pierce3 3|Pellet1 2|Tranq 1|\"}')")
    yield c
    c.close()


def test_load_absent(tmp_path):
    assert load_rules(tmp_path / "absent.yaml") is None


def test_mini_valide(conn):
    report = Report()
    validate_rules(load_rules(MINI), conn, report)
    assert report.errors == []


def test_types_corps_a_corps():
    assert len(MELEE_TYPES) == 11 and "charge_blade" in MELEE_TYPES and "bow" not in MELEE_TYPES


def test_constante_manquante_ou_sans_source(conn):
    rules = load_rules(MINI)
    del rules.constants["crit_multiplier"]
    rules.constants["element_divisor"]["ref"] = ""
    report = Report()
    validate_rules(rules, conn, report)
    assert any("crit_multiplier" in e for e in report.errors)
    assert any("element_divisor" in e and "source" in e for e in report.errors)


def test_tranchant_7_valeurs(conn):
    rules = load_rules(MINI)
    rules.constants["sharpness_raw"]["value"] = [1, 2]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("sharpness_raw" in e for e in report.errors)


def test_combo_de_reference_manquant(conn):
    rules = load_rules(MINI)
    rules.combos = [c for c in rules.combos if c["weapon_type"] != "dual_blades"]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("dual_blades" in e for e in report.errors)


def test_coups_invalides_et_doublon(conn):
    rules = load_rules(MINI)
    rules.combos.append({"id": "charge_blade_axe", "weapon_type": "charge_blade", "hits": [], "ref": "x"})
    rules.combos.append({"id": "x", "weapon_type": "charge_blade", "hits": [{"mv": "a", "type": "cut"}], "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("double" in e for e in report.errors)
    assert any("« x »" in e and "coups" in e for e in report.errors)


def test_modificateur_invalide(conn):
    rules = load_rules(MINI)
    rules.modifiers.append({"id": "bad", "kind": "skill", "skill_id": "mh4u:skill:999", "name_fr": "X",
                            "group": "g", "rank": 1, "effects": {"inconnu": 1}, "ref": "x"})
    rules.modifiers.append({"id": "nogroup", "kind": "item", "name_fr": "Y", "effects": {}, "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("talent inconnu" in e for e in report.errors)
    assert any("inconnu" in e and "effet" in e for e in report.errors)
    assert any("nogroup" in e and "group" in e for e in report.errors)


def test_option_invalide(conn):
    rules = load_rules(MINI)
    rules.options.append({"id": "o", "name_fr": "O", "weapon_types": ["bow"], "effects": {"combo": "absent"},
                          "ref": "x"})
    report = Report()
    validate_rules(rules, conn, report)
    assert any("« o »" in e and "bow" in e for e in report.errors)
    assert any("« o »" in e and "absent" in e for e in report.errors)


def test_ecriture(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    value, estimate, ref = conn.execute(
        "SELECT value, estimate, ref FROM rules_constants WHERE key = 'weakness_exploit'").fetchone()
    assert json.loads(value) == {"threshold": 45, "affinity": 50} and estimate == 0 and ref == "test"
    row = conn.execute("SELECT weapon_type, \"values\", damage_type, element_mult, is_reference, estimate "
                       "FROM motion_values WHERE id = 'mh4u:combo:dual_blades_combo'").fetchone()
    assert row[0] == "dual_blades" and json.loads(row[1]) == [{"mv": 10, "type": "cut"}, {"mv": 10, "type": "cut"}]
    assert row[2:] == ("cut", 0.7, 1, 1)
    mod = conn.execute("SELECT source_kind, source_id, stack_group, stack_rank, effects FROM modifiers "
                       "WHERE id = 'mh4u:modifier:attack_up_s'").fetchone()
    assert mod[:4] == ("skill", "mh4u:skill:1", "attack_skill", 1) and json.loads(mod[4]) == {"attack_add": 10}
    opt = conn.execute("SELECT weapon_types, condition, effects, estimate FROM weapon_options "
                       "WHERE id = 'mh4u:option:cb_element_phial'").fetchone()
    assert json.loads(opt[0]) == ["charge_blade"] and json.loads(opt[1]) == {"phial": "Element"}
    assert json.loads(opt[2])["combo"] == "charge_blade_axe" and opt[3] == 1


def test_type_mixte(conn):
    rules = Rules(combos=[{"id": "m", "weapon_type": "hammer", "name_fr": "M", "name_en": "M",
                           "hits": [{"mv": 10, "type": "cut"}, {"mv": 10, "type": "impact"}], "ref": "x"}])
    write_rules(conn, rules, "mh4u")
    assert conn.execute("SELECT damage_type FROM motion_values").fetchone()[0] == "mixed"


def test_coups_valides_et_ecrits(conn):
    rules = load_rules(MINI)
    assert [m["id"] for m in rules.moves] == ["cb_sword_forward_slash", "cb_sword_double", "cb_axe_amped", "db_circle"]
    write_rules(conn, rules, "mh4u")
    rows = conn.execute(
        'SELECT id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, is_reference, kind, mode_fr, '
        "sort_order, name_to_confirm, estimate, ref FROM motion_values WHERE kind = 'move' ORDER BY rowid").fetchall()
    assert [r[0] for r in rows] == ["mh4u:move:cb_sword_forward_slash", "mh4u:move:cb_sword_double",
                                    "mh4u:move:cb_axe_amped", "mh4u:move:db_circle"]
    assert rows[1][1:6] == ("charge_blade", "Double taille chargée", "Sword: Charged Double Slash",
                            '[{"mv": 30, "type": "cut"}, {"mv": 20, "type": "cut"}]', "cut")
    assert rows[1][6:] == (None, 0, "move", "Mode épée", 2, 0, 0, "test")
    assert rows[2][6:13] == (1.5, 0, "move", "Mode hache", 3, 1, 1)
    assert rows[3][5] == "mixed" and rows[3][10] == 1
    assert conn.execute("SELECT kind, mode_fr, sort_order FROM motion_values WHERE id = 'mh4u:combo:charge_blade_sword'"
                        ).fetchone() == ("combo", None, 0)


def test_coups_invalides(conn):
    rules = load_rules(MINI)
    rules.moves += [
        {"id": "cb_sword_double", "weapon_type": "charge_blade", "mode_fr": "M", "name_fr": "N",
         "hits": [{"mv": 1, "type": "cut"}], "ref": "x"},
        {"id": "a", "weapon_type": "bow", "mode_fr": "", "name_fr": "N", "hits": [], "ref": ""},
        {"id": "b", "weapon_type": "hammer", "mode_fr": "M", "name_fr": " ", "reference": True, "element_mult": 0,
         "name_to_confirm": "oui", "hits": [{"mv": -1, "type": "cut"}, {"mv": 5, "type": "fixed"}], "ref": "x"},
        {"id": "c", "weapon_type": "hammer", "mode_fr": "M", "name_fr": "N", "hits": [{"mv": 5}], "ref": "x"},
        "pas un dictionnaire",
    ]
    report = Report()
    validate_rules(rules, conn, report)
    errors = report.errors
    assert any("coup sans identifiant ou en double « cb_sword_double »" in e for e in errors)
    assert any("coup « a » : type d'arme inconnu « bow »" in e for e in errors)
    assert any("coup « a » : mode_fr manquant" in e for e in errors)
    assert any("coup « a » : impacts invalides" in e for e in errors)
    assert any("coup « a » sans source" in e for e in errors)
    assert any("coup « b » : clé inconnue ['reference']" in e for e in errors)
    assert any("coup « b » : name_fr manquant" in e for e in errors)
    assert any("coup « b » : impacts invalides" in e for e in errors)
    assert any("coup « b » : element_mult invalide « 0 »" in e for e in errors)
    assert any("coup « b » : name_to_confirm doit valoir true ou false" in e for e in errors)
    assert any("coup « c » : impacts invalides" in e for e in errors)
    assert any("coup n° 9 : entrée invalide" in e for e in errors)


def test_combo_de_reference_toujours_exige_avec_des_coups(conn):
    rules = load_rules(MINI)
    rules.combos = [c for c in rules.combos if c["id"] != "charge_blade_sword"]
    report = Report()
    validate_rules(rules, conn, report)
    assert "Règles : pas de combo de référence pour « charge_blade »" in report.errors


def test_mode_en_depuis_mode_names(conn):
    rules = load_rules(MINI)
    assert rules.mode_names["Mode épée"] == "Sword mode"
    write_rules(conn, rules, "mh4u")
    assert dict(conn.execute("SELECT mode_fr, mode_en FROM motion_values WHERE kind = 'move'").fetchall()) == {
        "Mode épée": "Sword mode", "Mode hache": "Axe mode", "Mode normal": "Normal mode"}
    assert conn.execute("SELECT mode_en FROM motion_values WHERE kind = 'combo'").fetchone()[0] is None


def test_mode_sans_traduction_est_une_erreur(conn):
    rules = load_rules(MINI)
    del rules.mode_names["Mode hache"]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("Mode hache" in e and "mode_names" in e for e in report.errors)


def test_name_en_du_modificateur_depuis_le_talent_ou_le_yaml(conn):
    rules = load_rules(MINI)
    assert "name_en" not in rules.modifiers[0]
    write_rules(conn, rules, "mh4u")
    names = dict(conn.execute("SELECT id, name_en FROM modifiers").fetchall())
    assert names["mh4u:modifier:attack_up_s"] == "Attack Up (S)"
    assert names["mh4u:modifier:demondrug"] == "Demondrug"


def test_modificateur_sans_talent_ni_name_en_est_une_erreur(conn):
    rules = load_rules(MINI)
    del next(m for m in rules.modifiers if m["id"] == "demondrug")["name_en"]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("demondrug" in e and "name_en" in e for e in report.errors)


def test_option_sans_name_en_est_une_erreur_et_ecrite_sinon(conn):
    rules = load_rules(MINI)
    write_rules(conn, rules, "mh4u")
    assert conn.execute("SELECT name_en FROM weapon_options").fetchone()[0] == "Axe, Element Phial"
    del rules.options[0]["name_en"]
    report = Report()
    validate_rules(rules, conn, report)
    assert any("cb_element_phial" in e and "name_en" in e for e in report.errors)


def test_modificateur_dont_le_talent_n_a_pas_de_nom_anglais_est_une_erreur(conn):
    rules = load_rules(MINI)
    conn.execute("UPDATE skills SET name_en = '' WHERE id = 'mh4u:skill:1'")
    report = Report()
    validate_rules(rules, conn, report)
    assert any("attack_up_s" in e and "name_en" in e for e in report.errors)
