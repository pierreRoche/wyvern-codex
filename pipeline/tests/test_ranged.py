import json
import sqlite3
from pathlib import Path

import pytest

from pipeline.ranged import apply_ammo_correction, bowgun_order, parse_bow_charges, parse_bowgun_ammo, parse_coatings
from pipeline.report import Report
from pipeline.rules import load_rules, validate_rules, write_rules
from pipeline.schema import create_schema

MINI = Path(__file__).parent / "fixtures" / "rules_mini.yaml"
LBG_AMMO = "Normal2 4|Pierce3 3*|Pellet1 5|Flaming 3|Blast 1|Tranq 2|Slicing 2|Blast 2*|"
HBG_AMMO = "Normal2 4|Pierce3 3|Pellet1 2|Tranq 1|"
BOW = {"charges": "Rapid L2|Rapid L3|Spread L3|Pierce L4*", "coatings": "Power|Poison|-|-|C. Range|Paint|-|-"}


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO skill_trees (id, name_fr, name_en) VALUES ('mh4u:skill_tree:1', 'Attaque', 'Attack')")
    c.execute("INSERT INTO skills (id, skill_tree_id, points, name_fr, name_en) "
              "VALUES ('mh4u:skill:1', 'mh4u:skill_tree:1', 10, 'Attaque +1', 'Attack Up (S)')")
    for wid, wtype, extra in (("mh4u:weapon:1", "charge_blade", {}), ("mh4u:weapon:2", "dual_blades", {}),
                              ("mh4u:weapon:3", "light_bowgun", {"ammo": LBG_AMMO}), ("mh4u:weapon:4", "bow", BOW),
                              ("mh4u:weapon:9006", "heavy_bowgun", {"ammo": HBG_AMMO})):
        c.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, extra) VALUES (?1, 'A', 'A', ?2, 100, ?3)",
                  (wid, wtype, json.dumps(extra)))
    yield c
    c.close()


def errors_of(rules, conn) -> list[str]:
    report = Report()
    validate_rules(rules, conn, report)
    return report.errors


def test_munitions_ghs_dragon_libellee_blast():
    shots, warnings, errors = parse_bowgun_ammo("Normal1 4|Pierce1 2*|Freeze 3|Blast 1|Tranq 2|Slicing 2*|Blast 2*|")
    assert shots == [("Normal1", 4, False), ("Pierce1", 2, True), ("Freeze", 3, False), ("Dragon", 1, False),
                     ("Tranq", 2, False), ("Slicing", 2, True), ("Blast", 2, True)]
    assert warnings == [] and errors == []


def test_munitions_capacite_illisible_doublon_et_ambiguite():
    shots, warnings, errors = parse_bowgun_ammo("Exhaust2 ^|Paint 2|")
    assert shots == [("Exhaust2", None, False), ("Paint", 2, False)]
    assert len(warnings) == 1 and "capacité illisible" in warnings[0] and errors == []
    assert any("ambigu" in e for e in parse_bowgun_ammo("Freeze 3|Blast 1|")[2])
    assert any("en double" in e for e in parse_bowgun_ammo("Normal1 4|Normal1 3")[2])


def test_charges_et_enrobages_d_arc():
    assert parse_bow_charges("Rapid L1|Rapid L1|Rapid L2|Spread L2*") == [
        ("Rapid L1", False), ("Rapid L1", False), ("Rapid L2", False), ("Spread L2", True)]
    assert parse_coatings("Power|-|Para|-|C. Range") == ["Power", "Para", "C. Range"]
    assert parse_bow_charges(None) == [] and parse_coatings("") == []


def test_mini_valide_avec_armes_a_distance(conn):
    assert errors_of(load_rules(MINI), conn) == []


def test_tir_ou_enrobage_absent_des_regles(conn):
    rules = load_rules(MINI)
    rules.shots = [s for s in rules.shots if s["id"] not in ("pierce_3", "dragon")]
    rules.coatings = [c for c in rules.coatings if c["id"] != "close_range"]
    errors = errors_of(rules, conn)
    assert any("munition « Pierce3 » absent des règles" in e for e in errors)
    assert any("munition « Dragon » absent des règles" in e for e in errors)
    assert any("enrobage « C. Range » absent des règles" in e for e in errors)


def test_tir_invalide_ou_sans_source(conn):
    rules = load_rules(MINI)
    rules.shots.append({"id": "x", "weapon_class": "bowgun", "ghs": "X", "name_fr": "X", "group": "laser",
                        "hits": [{"count": 0, "mv": 5, "element": {"type": None, "mode": "weapon", "value": 1}}],
                        "ref": ""})
    rules.shots.append({"id": "normal_2", "weapon_class": "bowgun", "ghs": "Y", "name_fr": "Y", "group": "normal",
                        "hits": [], "ref": "t"})
    rules.coatings.append({"id": "c", "ghs": "Power", "name_fr": "C", "effects": {"crit": 2}, "ref": ""})
    errors = errors_of(rules, conn)
    assert any("« x »" in e and "groupe inconnu" in e for e in errors)
    assert any("« x »" in e and "count" in e for e in errors)
    assert any("« x »" in e and "réservé aux arcs" in e for e in errors)
    assert any("« x » sans source" in e for e in errors)
    assert any("« normal_2 »" in e and "double" in e for e in errors)
    assert any("enrobage « c »" in e and "double" in e for e in errors)
    assert any("enrobage « c »" in e and "effects invalide" in e for e in errors)
    assert any("enrobage « c » sans source" in e for e in errors)


def test_constantes_de_tir(conn):
    rules = load_rules(MINI)
    del rules.constants["critical_distance"]
    rules.constants["bow_charge"]["value"]["raw"] = [1, 2, 3]
    rules.constants["ranged_star_note"]["ref"] = ""
    del rules.constants["display_multiplier"]["value"]["light_bowgun"]
    del rules.constants["ranged_raw_correction"]
    errors = errors_of(rules, conn)
    assert any("constante manquante « critical_distance »" in e for e in errors)
    assert any("« bow_charge »" in e for e in errors)
    assert any("« ranged_star_note » sans source" in e for e in errors)
    assert any("multiplicateur d'affichage pour « light_bowgun »" in e for e in errors)
    assert any("constante manquante « ranged_raw_correction »" in e for e in errors)


def test_note_des_tirs_etoiles_sans_anglais(conn):
    for missing in ("bow_en", "bowgun_en"):
        rules = load_rules(MINI)
        del rules.constants["ranged_star_note"]["value"][missing]
        errors = errors_of(rules, conn)
        assert any("ranged_star_note" in e and missing in e for e in errors)
    rules = load_rules(MINI)
    rules.constants["ranged_star_note"]["value"]["bowgun_en"] = "  "
    assert any("bowgun_en" in e for e in errors_of(rules, conn))


def test_correction_du_brut_invalide(conn):
    rules = load_rules(MINI)
    rules.constants["ranged_raw_correction"]["value"] = {"bow": 1.0, "light_bowgun": 0}
    assert any("« ranged_raw_correction »" in e for e in errors_of(rules, conn))
    rules.constants["ranged_raw_correction"]["value"] = {"bow": 1.0, "light_bowgun": 1.3, "heavy_bowgun": 1.48, "x": 1}
    assert any("« ranged_raw_correction »" in e for e in errors_of(rules, conn))


def test_constantes_de_tir_facultatives_sans_arme_a_distance(conn):
    conn.execute("DELETE FROM weapons WHERE weapon_type IN ('bow', 'light_bowgun', 'heavy_bowgun')")
    rules = load_rules(MINI)
    rules.ammo_corrections = []
    for key in ("critical_distance", "bow_charge", "ranged_star_note", "ranged_raw_correction"):
        del rules.constants[key]
    assert errors_of(rules, conn) == []


def test_portee_et_groupes_de_tir_des_modificateurs(conn):
    rules = load_rules(MINI)
    rules.modifiers.append({"id": "p", "kind": "other", "name_fr": "P", "group": "p", "rank": 1, "scope": "partout",
                            "effects": {"shot_mult": 1.1, "shot_groups": ["laser"]}, "ref": "t"})
    errors = errors_of(rules, conn)
    assert any("« p »" in e and "portée inconnue" in e for e in errors)
    assert any("« p »" in e and "shot_groups invalide" in e for e in errors)


def test_ecriture_des_tirs_et_liens_des_armes(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    row = conn.execute("SELECT weapon_class, ghs, shot_group, hits, critical_distance, estimate FROM ranged_shots "
                       "WHERE id = 'mh4u:shot:slicing'").fetchone()
    assert row[:3] == ("bowgun", "Slicing", "slicing")
    assert json.loads(row[3]) == [{"count": 1, "mv": 10, "fixed": 0, "element": None},
                                  {"count": 3, "mv": 0, "fixed": 10, "element": None}]
    assert json.loads(row[4]) is False and row[5] == 0
    hits = json.loads(conn.execute("SELECT hits FROM ranged_shots WHERE id = 'mh4u:shot:bow_rapid_2'").fetchone()[0])
    assert hits[1] == {"count": 1, "mv": 4, "fixed": 0, "element": {"type": None, "mode": "weapon", "value": 0.5}}
    assert json.loads(conn.execute("SELECT critical_distance FROM ranged_shots WHERE id = 'mh4u:shot:pellet_1'")
                      .fetchone()[0]) == {"inside": 1.0, "outside": 0.5}
    assert conn.execute("SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:3' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:shot:normal_2", 4, 0), (2, "mh4u:shot:pierce_3", 3, 1), (3, "mh4u:shot:pellet_1", 5, 0),
        (4, "mh4u:shot:flaming", 3, 0), (5, "mh4u:shot:dragon", 1, 0), (6, "mh4u:shot:tranq", 2, 0),
        (7, "mh4u:shot:slicing", 2, 0), (8, "mh4u:shot:blast", 2, 1)]
    assert conn.execute("SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:4' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:shot:bow_rapid_2", None, 0), (2, "mh4u:shot:bow_rapid_3", None, 0),
        (3, "mh4u:shot:bow_spread_3", None, 0), (4, "mh4u:shot:bow_pierce_4", None, 1)]
    assert conn.execute("SELECT position, coating_id FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:4' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:coating:power"), (2, "mh4u:coating:poison"), (3, "mh4u:coating:close_range"), (4, "mh4u:coating:paint")]
    assert conn.execute("SELECT effects, estimate FROM ranged_coatings WHERE id = 'mh4u:coating:close_range'").fetchone() == (
        '{"raw_mult": 1.2}', 1)
    assert conn.execute("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:normal_up'").fetchone()[0] == "ranged"
    assert conn.execute("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:attack_up_s'").fetchone()[0] == "both"
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_effet_shot_mult_by_class(conn):
    rules = load_rules(MINI)
    for bad in ({"laser": 1.1}, {"bow": "x"}, {}, [1]):
        rules.modifiers.append({"id": "c", "kind": "other", "name_fr": "C", "group": "c", "rank": 1, "scope": "ranged",
                                "effects": {"shot_mult_by_class": bad}, "ref": "t"})
        assert any("« c »" in e and "shot_mult_by_class invalide" in e for e in errors_of(rules, conn)), bad
        rules.modifiers.pop()
    write_rules(conn, load_rules(MINI), "mh4u")
    effects = json.loads(conn.execute("SELECT effects FROM modifiers WHERE id = 'mh4u:modifier:normal_up'").fetchone()[0])
    assert effects["shot_mult_by_class"] == {"bow": 1.3}


ORDER = ["Normal1", "Clust3", "Recov2", "Poison1", "Blast"]


def test_apply_ammo_correction_retrait_remplacement_et_ajout():
    shots = [("Normal1", 4, False), ("Clust3", 2, False), ("Poison1", 3, True), ("Blast", 1, False)]
    assert apply_ammo_correction(shots, {"Normal1": None}, ORDER) == shots[1:]
    assert apply_ammo_correction(shots, {"Poison1": "5*", "Blast": "2"}, ORDER) == [
        ("Normal1", 4, False), ("Clust3", 2, False), ("Poison1", 5, True), ("Blast", 2, False)]
    assert apply_ammo_correction(shots, {"Recov2": "3"}, ORDER) == [
        ("Normal1", 4, False), ("Clust3", 2, False), ("Recov2", 3, False), ("Poison1", 3, True), ("Blast", 1, False)]


def test_ordre_des_munitions_de_fusarbalete():
    assert bowgun_order(load_rules(MINI))[:3] == ["Normal2", "Pierce3", "Pellet1"]
    assert "Rapid L2" not in bowgun_order(load_rules(MINI))


def corrections_errors(conn, *corrections):
    rules = load_rules(MINI)
    rules.ammo_corrections = list(corrections)
    return errors_of(rules, conn)


def test_corrections_de_munitions_invalides(conn):
    ok = {"weapon": "mh4u:weapon:9006", "ammo": {"Pellet1": None}, "ref": "t"}
    assert corrections_errors(conn, ok) == []
    cases = {
        "entrée invalide": ["texte"],
        "clés": [{**ok, "extra": 1}],
        "sans source": [{**ok, "ref": ""}],
        "en double": [ok, ok],
        "arme absente": [{**ok, "weapon": "mh4u:weapon:424242"}],
        "pas une fusarbalète": [{**ok, "weapon": "mh4u:weapon:4"}],
        "ammo doit être": [{**ok, "ammo": {}}],
        "libellé inconnu": [{**ok, "ammo": {"Inconnue9": "1"}}],
        "valeur invalide": [{**ok, "ammo": {"Pellet1": "beaucoup"}}],
        "sans effet": [{**ok, "ammo": {"Flaming": None}}],
        "arme invalide": [{**ok, "weapon": ["mh4u:weapon:9006"]}],
        "valeur invalide pour « Pellet1 » ('0'": [{**ok, "ammo": {"Pellet1": "0"}}],
        "valeur invalide pour « Pellet1 » ('0*'": [{**ok, "ammo": {"Pellet1": "0*"}}],
    }
    for message, corrections in cases.items():
        errors = corrections_errors(conn, *corrections)
        assert any("ammo_corrections[" in e and message in e for e in errors), (message, errors)
    assert any("sans effet" in e for e in corrections_errors(conn, {**ok, "ammo": {"Pierce3": "3"}}))


def test_ecriture_de_la_fusarbalete_corrigee(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    assert conn.execute("SELECT position, shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9006' "
                        "ORDER BY position").fetchall() == [
        (1, "mh4u:shot:normal_2", 4, 0), (2, "mh4u:shot:pierce_3", 5, 1), (3, "mh4u:shot:flaming", 2, 0),
        (4, "mh4u:shot:tranq", 1, 0)]


def test_tir_et_enrobage_ecrivent_name_en(conn):
    write_rules(conn, load_rules(MINI), "mh4u")
    assert conn.execute("SELECT name_en FROM ranged_shots WHERE id = 'mh4u:shot:normal_2'").fetchone()[0] == "Normal S Lv2"
    assert conn.execute("SELECT name_en FROM ranged_shots WHERE id = 'mh4u:shot:bow_spread_3'").fetchone()[0] == "Spread Lv3"
    assert conn.execute("SELECT name_en FROM ranged_coatings WHERE id = 'mh4u:coating:power'").fetchone()[0] == "Power Coating"


def test_tir_ou_enrobage_sans_name_en_est_une_erreur(conn):
    rules = load_rules(MINI)
    del rules.shots[0]["name_en"]
    del rules.coatings[0]["name_en"]
    errors = errors_of(rules, conn)
    assert any("name_en manquant" in e and "tir" in e for e in errors)
    assert any("name_en manquant" in e and "enrobage" in e for e in errors)
