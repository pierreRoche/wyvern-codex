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
