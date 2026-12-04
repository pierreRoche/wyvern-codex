# pipeline/tests/test_canteen.py
import copy
import json
import sqlite3
from pathlib import Path

import yaml

from pipeline.canteen import Canteen, import_canteen, load_canteen
from pipeline.importers.mh4u.canteen import load_canteen_ghs
from pipeline.report import Report
from pipeline.schema import create_schema

FIXTURES = Path(__file__).parent / "fixtures"
BASE = yaml.safe_load((FIXTURES / "canteen_mini.yaml").read_text(encoding="utf-8"))


def _canteen(tmp_path: Path, content: dict) -> Canteen:
    path = tmp_path / "cantine.yaml"
    path.write_text(yaml.safe_dump(content, allow_unicode=True), encoding="utf-8")
    return load_canteen(path)


def _entry(content: dict, section: str, name_en: str) -> dict:
    return next(e for e in content[section] if e.get("name_en") == name_en)


def _rule(content: dict, key: str) -> dict:
    return next(r for r in content["rules"] if r["key"] == key)


def test_load_absent(tmp_path):
    assert load_canteen(tmp_path / "absent.yaml") is None


def test_import_ghs_brut(loaded):
    conn, _ = loaded
    assert conn.execute("SELECT id, name_fr, name_en FROM felyne_skills ORDER BY id").fetchall() == [
        ("mh4u:felyne_skill:1", "Daily Skill", "Daily Skill"),
        ("mh4u:felyne_skill:10", "Felyne Carver (Lo)", "Felyne Carver (Lo)"),
        ("mh4u:felyne_skill:11", "Felyne Carver (Hi)", "Felyne Carver (Hi)"),
        ("mh4u:felyne_skill:45", "Felyne Polisher", "Felyne Polisher"),
    ]
    assert conn.execute("SELECT id, category, level, unlock_quest_id FROM food_ingredients ORDER BY id").fetchall() == [
        ("mh4u:food_ingredient:1", "Meat", 0, None),
        ("mh4u:food_ingredient:2", "Meat", 1, "mh4u:quest:2"),
        ("mh4u:food_ingredient:5", "Fish", 0, None),
        ("mh4u:food_ingredient:6", "Fish", 1, "mh4u:quest:1"),
    ]
    assert conn.execute("SELECT category1, category2, cooking, bonus, skill1_id, skill2_id, skill3_id FROM food_combos "
                        "WHERE id = 'mh4u:food_combo:25'").fetchone() == (
        "Fish", "Fish", "Saute", "Fire Res Up", "mh4u:felyne_skill:11", None, None)


def test_tables_ghs_absentes():
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_canteen_ghs(sqlite3.connect(":memory:"), out, report)
    assert report.errors == ["Cantine : tables GHS absentes : felyne_skills, food_combos, ingredients"]


def test_import_complet(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    content["rules"].append({"key": "skill_upgrades", "source": "s", "verified": True, "value": {
        "basis": "min", "upgrades": [{"from": "Felyne Carver (Lo)", "to": "Felyne Carver (Hi)", "min": 3}]}})
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert report.errors == []
    assert conn.execute("SELECT name_fr, description_fr FROM felyne_skills WHERE id = 'mh4u:felyne_skill:11'").fetchone() == (
        "Félyne dépeceur+", "Dépeçage supplémentaire souvent (test).")
    assert conn.execute("SELECT name_fr, description_fr FROM felyne_skills WHERE id = 'mh4u:felyne_skill:45'").fetchone() == (
        "Felyne Polisher", None)
    assert conn.execute("SELECT COUNT(*) FROM sources WHERE table_name = 'felyne_skills' "
                        "AND row_id = 'mh4u:felyne_skill:45' AND source = 'fallback_en'").fetchone()[0] == 1
    assert conn.execute("SELECT name_fr FROM food_ingredients WHERE id = 'mh4u:food_ingredient:2'").fetchone()[0] == "Langue de Popo"
    assert conn.execute("SELECT kind, name_en, name_fr FROM food_labels ORDER BY kind, name_en").fetchall() == [
        ("bonus", "Attack Up", "Attaque +"), ("bonus", "Fire Res Up", "Résistance au feu +"),
        ("category", "Fish", "Poisson"), ("category", "Meat", "Viande"),
        ("cooking", "Fry", "Frit"), ("cooking", "Saute", "Sauté"),
    ]
    rules = {k: (json.loads(v), s, ver) for k, v, s, ver in conn.execute("SELECT key, value, source, verified FROM food_rules")}
    assert set(rules) == {"skill_chance", "bonus_size", "skill_upgrades", "daily_skill", "tipsy", "note:nombre"}
    assert rules["skill_upgrades"] == ({"basis": "min", "upgrades": [
        {"from": "mh4u:felyne_skill:10", "to": "mh4u:felyne_skill:11", "min": 3}]}, "s", 1)
    assert rules["skill_chance"][0] == {"basis": "none", "thresholds": [{"min": 0, "by_slot": [1, 0.5, None]}]}
    assert rules["daily_skill"][0]["pool"] == "all"
    assert rules["tipsy"] == ({"text_fr": "Effet à vérifier (test)."}, "", 0)
    assert rules["note:nombre"][0] == {
        "title_fr": "Nombre d'ingrédients", "title_en": "Number of ingredients",
        "text_fr": "Sans effet sur les talents (test).", "text_en": "No effect on skills (test)."}
    assert rules["daily_skill"][0]["text_en"] == "A random skill each day (test)."
    assert dict(conn.execute("SELECT key, source_en FROM food_rules")) == {
        "skill_chance": None, "bonus_size": None, "skill_upgrades": None, "daily_skill": "test (en)",
        "tipsy": None, "note:nombre": "test (en)"}
    # manquants : text_en de tipsy, source_en de skill_chance, bonus_size et skill_upgrades (tipsy n'a pas de source)
    assert report.warning_categories.count("Anglais manquant") == 4
    assert any("tipsy" in w and "text_en" in w for w in report.warnings)
    assert any("skill_chance" in w and "source_en" in w for w in report.warnings)


def test_pool_en_liste(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    _rule(content, "daily_skill")["value"]["pool"] = ["Felyne Carver (Hi)", "Felyne Polisher"]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert report.errors == []
    value = json.loads(conn.execute("SELECT value FROM food_rules WHERE key = 'daily_skill'").fetchone()[0])
    assert value["pool"] == ["mh4u:felyne_skill:11", "mh4u:felyne_skill:45"]


def test_yaml_absent_avec_donnees(loaded):
    conn, _ = loaded
    report = Report()
    import_canteen(conn, None, "mh4u", report)
    assert report.errors == ["Cantine : pipeline/rules/mh4u-cantine.yaml absent alors que la base contient "
                             "des données de cantine"]


def test_rien_a_importer():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    report = Report()
    import_canteen(conn, None, "test", report)
    assert report.errors == []


def test_references_inconnues(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    content["skills"].append({"name_en": "Felyne Nobody", "name_fr": "x", "description_fr": "x", "source": "s", "verified": True})
    content["ingredients"].append({"name_en": "Golden Meat", "name_fr": "x", "source": "s", "verified": True})
    content["cookings"].append({"name_en": "Boil", "name_fr": "x", "source": "s", "verified": True})
    content["rules"].append({"key": "spicy", "value": {}, "source": "s", "verified": True})
    _rule(content, "daily_skill")["value"]["pool"] = ["Felyne Nobody"]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert len(report.errors) == 5, report.errors
    for text in ("« Golden Meat »", "« Boil »", "« spicy »"):
        assert any(text in e for e in report.errors), text
    assert sum("« Felyne Nobody »" in e for e in report.errors) == 2
    assert conn.execute("SELECT COUNT(*) FROM food_rules WHERE key IN ('spicy', 'daily_skill')").fetchone()[0] == 0


def test_noms_manquants(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    content["skills"] = [e for e in content["skills"] if e["name_en"] != "Felyne Carver (Hi)"]
    del _entry(content, "skills", "Felyne Carver (Lo)")["description_fr"]
    del _entry(content, "ingredients", "Thorny Meat")["name_fr"]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert len(report.errors) == 3, report.errors
    assert any("« Felyne Carver (Hi) »" in e and "sans nom français" in e for e in report.errors)
    assert any("« Felyne Carver (Lo) »" in e and "description_fr manquante" in e for e in report.errors)
    assert any("« Thorny Meat »" in e and "name_fr manquant" in e for e in report.errors)


def test_sources_obligatoires(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    del _rule(content, "bonus_size")["source"]
    del _entry(content, "categories", "Meat")["verified"]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert len(report.errors) == 2, report.errors
    assert any("« bonus_size »" in e and "sans source" in e for e in report.errors)
    assert any("« Meat »" in e and "verified" in e for e in report.errors)
    assert conn.execute("SELECT source, verified FROM food_rules WHERE key = 'tipsy'").fetchone() == ("", 0)


def test_regles_mal_formees(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    _rule(content, "skill_chance")["value"] = {"basis": "none", "thresholds": [{"min": 1, "by_slot": [1, 0.5, None]}]}
    _rule(content, "bonus_size")["value"]["basis"] = "moyenne"
    content["rules"].append({"key": "skill_upgrades", "source": "s", "verified": True, "value": {
        "basis": "min", "upgrades": [{"from": "Felyne Carver (Lo)", "to": "Felyne Carver (Hi)", "min": -1}]}})
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert len(report.errors) == 3, report.errors
    assert any("« skill_chance »" in e and "seuils" in e for e in report.errors)
    assert any("« bonus_size »" in e and "« moyenne »" in e for e in report.errors)
    assert any("« skill_upgrades »" in e and "amélioration invalide" in e for e in report.errors)


def test_chance_hors_bornes(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    _rule(content, "skill_chance")["value"]["thresholds"][0]["by_slot"] = [1, 2, None]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert any("« skill_chance »" in e and "contenu de seuil" in e for e in report.errors)


def test_regle_en_double(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    content["rules"].append(copy.deepcopy(_rule(content, "tipsy")))
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert any("« tipsy » en double" in e for e in report.errors)


def test_quete_de_deblocage_inconnue(loaded, tmp_path):
    conn, _ = loaded
    conn.execute("UPDATE food_ingredients SET unlock_quest_id = 'mh4u:quest:999' WHERE id = 'mh4u:food_ingredient:2'")
    report = Report()
    import_canteen(conn, _canteen(tmp_path, BASE), "mh4u", report)
    assert report.errors == ["Cantine : ingrédient « Popo Tongue » (mh4u:food_ingredient:2) : "
                             "quête de déblocage inconnue « mh4u:quest:999 »"]


def test_talent_et_categorie_de_combinaison_inconnus(loaded, tmp_path):
    conn, _ = loaded
    conn.execute("UPDATE food_combos SET skill2_id = 'mh4u:felyne_skill:404' WHERE id = 'mh4u:food_combo:5'")
    conn.execute("UPDATE food_combos SET category2 = 'Drink' WHERE id = 'mh4u:food_combo:25'")
    report = Report()
    import_canteen(conn, _canteen(tmp_path, BASE), "mh4u", report)
    assert "Cantine : combinaison mh4u:food_combo:5 : talent inconnu « mh4u:felyne_skill:404 »" in report.errors
    assert any("catégorie inconnue « Drink »" in e for e in report.errors)


def _flags(conn) -> set:
    return set(conn.execute("SELECT table_name, row_id, source, ref FROM sources WHERE ref = 'name_fr'"))


def test_repli_anglais_ingredient_et_libelle(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    entry = _entry(content, "ingredients", "Popo Tongue")
    del entry["name_fr"]
    entry.update(verified=False)
    label = _entry(content, "bonuses", "Attack Up")
    del label["name_fr"]
    label.update(verified=False)
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert report.errors == []
    assert conn.execute("SELECT name_fr FROM food_ingredients WHERE id = 'mh4u:food_ingredient:2'").fetchone()[0] == "Popo Tongue"
    assert conn.execute("SELECT name_fr FROM food_labels WHERE kind = 'bonus' AND name_en = 'Attack Up'").fetchone()[0] == "Attack Up"
    assert {("food_ingredients", "mh4u:food_ingredient:2", "fallback_en", "name_fr"),
            ("food_labels", "bonus:Attack Up", "fallback_en", "name_fr")} <= _flags(conn)


def test_nom_francais_non_verifie_trace(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    _entry(content, "bonuses", "Attack Up")["verified"] = False
    _entry(content, "ingredients", "Queen Shrimp")["verified"] = False
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert report.errors == []
    assert conn.execute("SELECT name_fr FROM food_labels WHERE name_en = 'Attack Up'").fetchone()[0] == "Attaque +"
    flags = _flags(conn)
    assert ("food_labels", "bonus:Attack Up", "unverified", "name_fr") in flags
    assert ("food_ingredients", "mh4u:food_ingredient:6", "unverified", "name_fr") in flags
    assert not any(f[2] == "fallback_en" and f[1] in ("bonus:Attack Up", "mh4u:food_ingredient:6") for f in flags)


def test_ingredient_ghs_sans_categorie():
    ghs = sqlite3.connect(":memory:")
    ghs.executescript(
        "CREATE TABLE felyne_skills (_id INTEGER PRIMARY KEY, skill_name TEXT, description TEXT);"
        "CREATE TABLE food_combos (_id INTEGER PRIMARY KEY, ingredient1 TEXT, ingredient2 TEXT, cooked TEXT, bonus TEXT,"
        " skill1_id INTEGER, skill2_id INTEGER, skill3_id INTEGER);"
        "CREATE TABLE ingredients (_id INTEGER PRIMARY KEY, ingredient TEXT, name TEXT, level INTEGER, quest_id INTEGER);"
        "INSERT INTO ingredients VALUES (1, NULL, 'Mystery', 0, 0), (2, 'Meat', 'Thorny Meat', 0, 0);")
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_canteen_ghs(ghs, out, report)
    assert len(report.errors) == 1 and "sans catégorie" in report.errors[0] and "Mystery" in report.errors[0]
    assert out.execute("SELECT COUNT(*) FROM food_ingredients").fetchone()[0] == 1


def test_anglais_complet_sans_avertissement(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    for rule in content["rules"]:
        rule["source"] = "s"
        rule["source_en"] = "s (en)"
        value = rule["value"]
        if "text_fr" in value:
            value["text_en"] = "Text"
        if "title_fr" in value:
            value["title_en"] = "Title"
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert report.errors == []
    assert report.warning_categories.count("Anglais manquant") == 0
    assert conn.execute("SELECT source_en FROM food_rules WHERE key = 'tipsy'").fetchone()[0] == "s (en)"


def test_note_sans_title_en_avertit(loaded, tmp_path):
    conn, _ = loaded
    content = copy.deepcopy(BASE)
    del _rule(content, "note:nombre")["value"]["title_en"]
    report = Report()
    import_canteen(conn, _canteen(tmp_path, content), "mh4u", report)
    assert any("note:nombre" in w and "title_en" in w for w in report.warnings)
