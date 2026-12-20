import sqlite3

import pytest

from pipeline.corrections import (ArmorSkillFix, Corrections, Fix, WeaponRecipeFix, apply_corrections,
                                  load_corrections)
from pipeline.report import Report
from pipeline.schema import create_schema


def test_load_corrections(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "missing_fr_allowed: ['mh4u:quest:3']\n"
        "fixes:\n"
        "  - {table: monster_drops, id: 'mh4u:drop:72:G:124:2:1', field: percentage, value: 50, comment: test}\n",
        encoding="utf-8",
    )
    corrections = load_corrections(path)
    assert corrections.missing_fr_allowed == {"mh4u:quest:3"}
    assert corrections.fixes == [Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "percentage", 50, "test")]
    assert corrections.quest_monster_additions == []


def test_load_quest_monster_additions(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "quest_monster_additions:\n"
        "  - {quest_id: 'mh4u:quest:1', monster_id: 'mh4u:monster:72', quantity: 1, comment: test}\n",
        encoding="utf-8",
    )
    assert load_corrections(path).quest_monster_additions == [
        {"quest_id": "mh4u:quest:1", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": "test"}]


def test_missing_file_gives_empty_corrections(tmp_path):
    assert load_corrections(tmp_path / "absent.yaml") == Corrections()


def test_apply_updates_value_and_records_source(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "percentage", 50, "vu en jeu")]), report)
    assert report.ok
    assert conn.execute("SELECT percentage FROM monster_drops WHERE id='mh4u:drop:72:G:124:2:1'").fetchone()[0] == 50
    assert conn.execute("SELECT ref FROM sources WHERE row_id='mh4u:drop:72:G:124:2:1' AND source='manual'").fetchone()[0] == \
        "percentage: vu en jeu"


def test_orphan_correction_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:999", "percentage", 1, "")]), report)
    assert "introuvable" in report.errors[0] and "mh4u:drop:999" in report.errors[0]


def test_unknown_table_or_column_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[
        Fix("nope", "x", "y", 1, ""),
        Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "nope", 1, ""),
        Fix("quest_monsters", "x", "quantity", 1, ""),
    ]), report)
    assert len(report.errors) == 3
    assert "table inconnue" in report.errors[0] and "nope" in report.errors[0]
    assert "colonne inconnue ou table sans identifiant" in report.errors[1] and "mh4u:drop:72:G:124:2:1" in report.errors[1]
    assert "colonne inconnue ou table sans identifiant" in report.errors[2] and "quest_monsters.quantity (x)" in report.errors[2]


def test_constraint_violating_correction_is_reported_not_raised(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monsters", "mh4u:monster:1", "size", "X", "")]), report)
    assert len(report.errors) == 1
    assert "rejetée" in report.errors[0] and "mh4u:monster:1" in report.errors[0]


def test_not_null_violating_correction_is_reported_not_raised(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "quantity", None, "")]), report)
    assert len(report.errors) == 1
    assert "rejetée" in report.errors[0] and "mh4u:drop:72:G:124:2:1" in report.errors[0]


def test_incomplete_fix_entry_raises_value_error(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "fixes:\n"
        "  - {table: monster_drops, id: 'mh4u:drop:72:G:124:2:1', field: percentage, comment: oubli}\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Correction incomplète") as info:
        load_corrections(path)
    assert "value" in str(info.value) and str(path) in str(info.value)


def test_correction_body_carves():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('mh4u:monster:104', 'Fatalis', 'Fatalis', 'large')")
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monsters", "mh4u:monster:104", "body_carves", 4, "test")]), report)
    assert report.errors == []
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] == 4


def _armor_db():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO armor (id, name_fr, name_en, slot) VALUES ('mh4u:armor:1', 'Calot', 'Cap', 'Head')")
    conn.executemany("INSERT INTO skill_trees (id, name_fr, name_en) VALUES (?, ?, ?)",
                     [("mh4u:skilltree:31", "Attaque", "Attack"), ("mh4u:skilltree:37", "Expert", "Expert"),
                      ("mh4u:skilltree:49", "Stamina", "Stamina")])
    conn.executemany("INSERT INTO armor_skills (armor_id, skill_tree_id, points) VALUES (?, ?, ?)",
                     [("mh4u:armor:1", "mh4u:skilltree:31", 4), ("mh4u:armor:1", "mh4u:skilltree:37", -1)])
    return conn


def _skills(conn):
    return dict(conn.execute("SELECT skill_tree_id, points FROM armor_skills WHERE armor_id = 'mh4u:armor:1'"))


def test_load_armor_skill_fixes(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "armor_skill_fixes:\n"
        "  - {armor_id: 'mh4u:armor:1', skill_tree_id: 'mh4u:skilltree:31', points: 3, comment: test}\n",
        encoding="utf-8",
    )
    assert load_corrections(path).armor_skill_fixes == [
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:31", 3, "test")]


def test_incomplete_armor_skill_fix_raises_value_error(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text("armor_skill_fixes:\n  - {armor_id: 'mh4u:armor:1', points: 3}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="Correction incomplète") as info:
        load_corrections(path)
    assert "skill_tree_id" in str(info.value)


def test_armor_skill_fix_updates_adds_removes_and_records_source():
    conn = _armor_db()
    report = Report()
    apply_corrections(conn, Corrections(armor_skill_fixes=[
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:31", 3, "Kiranico"),
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:49", 2, "Kiranico"),
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:37", 0, "Kiranico"),
    ]), report)
    assert report.errors == [] and report.warnings == []
    assert _skills(conn) == {"mh4u:skilltree:31": 3, "mh4u:skilltree:49": 2}
    assert conn.execute("SELECT ref FROM sources WHERE table_name = 'armor_skills' AND source = 'manual' "
                        "AND row_id = 'mh4u:armor:1/mh4u:skilltree:49'").fetchone()[0] == "points: Kiranico"


def test_armor_skill_fix_on_unknown_armor_or_tree_is_an_error():
    conn = _armor_db()
    report = Report()
    apply_corrections(conn, Corrections(armor_skill_fixes=[
        ArmorSkillFix("mh4u:armor:9", "mh4u:skilltree:31", 3, ""),
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:999", 3, ""),
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:49", 0, ""),
    ]), report)
    assert len(report.errors) == 3
    assert "mh4u:armor:9" in report.errors[0]
    assert "mh4u:skilltree:999" in report.errors[1]
    assert "introuvable" in report.errors[2] and "mh4u:skilltree:49" in report.errors[2]
    assert _skills(conn) == {"mh4u:skilltree:31": 4, "mh4u:skilltree:37": -1}


def test_armor_skill_fix_without_effect_is_a_warning():
    conn = _armor_db()
    report = Report()
    apply_corrections(conn, Corrections(armor_skill_fixes=[
        ArmorSkillFix("mh4u:armor:1", "mh4u:skilltree:31", 4, "")]), report)
    assert report.errors == []
    assert len(report.warnings) == 1 and "sans effet" in report.warnings[0]


def test_duplicate_armor_skill_fix_raises_value_error(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text("armor_skill_fixes:\n"
                    "  - {armor_id: 'mh4u:armor:1', skill_tree_id: 'mh4u:skill_tree:1', points: 3}\n"
                    "  - {armor_id: 'mh4u:armor:1', skill_tree_id: 'mh4u:skill_tree:1', points: 2}\n", encoding="utf-8")
    with pytest.raises(ValueError, match="doublon") as exc:
        load_corrections(path)
    assert "c.yaml" in str(exc.value)


@pytest.mark.parametrize("points", ["2.5", "'3'", "true", "null", "[1]"])
def test_non_integer_armor_skill_points_raise_value_error(tmp_path, points):
    path = tmp_path / "c.yaml"
    path.write_text("armor_skill_fixes:\n"
                    f"  - {{armor_id: 'mh4u:armor:1', skill_tree_id: 'mh4u:skill_tree:1', points: {points}}}\n",
                    encoding="utf-8")
    with pytest.raises(ValueError, match="Correction incomplète") as exc:
        load_corrections(path)
    assert "c.yaml" in str(exc.value)


def _recipe_db():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, rarity, attack) VALUES "
                 "('mh4u:weapon:1', 'Arme', 'Weapon', 'GS', 1, 100)")
    conn.executemany("INSERT INTO items (id, name_fr, name_en, type, rarity) VALUES (?, ?, ?, 'Flesh', 1)",
                     [(f"mh4u:item:{n}", f"Objet {n}", f"Item {n}") for n in (1, 2, 3)])
    conn.executemany("INSERT INTO weapon_recipes VALUES (?, 'mh4u:weapon:1', 'upgrade', ?, ?)",
                     [("mh4u:recipe:1", "mh4u:item:1", 4), ("mh4u:recipe:2", "mh4u:item:2", 8)])
    conn.executemany("INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES ('mh4u:weapon:1', 'upgrade', ?, ?)",
                     [("mh4u:item:1", 4), ("mh4u:item:2", 8)])
    return conn


def _recipe(conn, table, column):
    return dict(conn.execute(f"SELECT item_id, quantity FROM {table} WHERE {column} = 'mh4u:weapon:1' AND kind = 'upgrade'"))


def test_weapon_recipe_fix_updates_both_tables(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text("weapon_recipe_fixes:\n"
                    "  - {weapon_id: 'mh4u:weapon:1', kind: upgrade, item_id: 'mh4u:item:1', quantity: 0, comment: test}\n"
                    "  - {weapon_id: 'mh4u:weapon:1', kind: upgrade, item_id: 'mh4u:item:3', quantity: 4, comment: test}\n"
                    "  - {weapon_id: 'mh4u:weapon:1', kind: upgrade, item_id: 'mh4u:item:2', quantity: 5, comment: test}\n",
                    encoding="utf-8")
    conn = _recipe_db()
    report = Report()
    apply_corrections(conn, load_corrections(path), report)
    assert report.errors == [] and report.warnings == []
    expected = {"mh4u:item:3": 4, "mh4u:item:2": 5}
    assert _recipe(conn, "recipes", "entity_id") == expected
    assert _recipe(conn, "weapon_recipes", "weapon_id") == expected
    assert conn.execute("SELECT ref FROM sources WHERE source = 'manual' AND table_name = 'recipes' "
                        "AND row_id = 'mh4u:weapon:1/upgrade/mh4u:item:3'").fetchone()[0] == "quantity: test"


def test_orphan_weapon_recipe_fix_is_an_error():
    conn = _recipe_db()
    report = Report()
    apply_corrections(conn, Corrections(weapon_recipe_fixes=[
        WeaponRecipeFix("mh4u:weapon:9", "upgrade", "mh4u:item:1", 1, ""),
        WeaponRecipeFix("mh4u:weapon:1", "upgrade", "mh4u:item:9", 1, ""),
        WeaponRecipeFix("mh4u:weapon:1", "upgrade", "mh4u:item:3", 0, ""),
    ]), report)
    assert len(report.errors) == 3 and all("orpheline" in e for e in report.errors)
    assert _recipe(conn, "recipes", "entity_id") == {"mh4u:item:1": 4, "mh4u:item:2": 8}


def test_weapon_recipe_fix_without_effect_is_a_warning():
    conn = _recipe_db()
    report = Report()
    apply_corrections(conn, Corrections(weapon_recipe_fixes=[
        WeaponRecipeFix("mh4u:weapon:1", "upgrade", "mh4u:item:1", 4, "")]), report)
    assert report.errors == [] and len(report.warnings) == 1 and "sans effet" in report.warnings[0]


@pytest.mark.parametrize("entry, message", [
    ("{weapon_id: 'w', kind: upgrade, quantity: 1}", "item_id"),
    ("{weapon_id: 'w', kind: autre, item_id: 'i', quantity: 1}", "kind"),
    ("{weapon_id: 'w', kind: upgrade, item_id: 'i', quantity: -1}", "quantity"),
    ("{weapon_id: 'w', kind: upgrade, item_id: 'i', quantity: 1.5}", "quantity"),
])
def test_invalid_weapon_recipe_fix_raises_value_error(tmp_path, entry, message):
    path = tmp_path / "c.yaml"
    path.write_text(f"weapon_recipe_fixes:\n  - {entry}\n", encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        load_corrections(path)


def test_duplicate_weapon_recipe_fix_raises_value_error(tmp_path):
    path = tmp_path / "c.yaml"
    line = "  - {weapon_id: 'w', kind: upgrade, item_id: 'i', quantity: 1}\n"
    path.write_text("weapon_recipe_fixes:\n" + line * 2, encoding="utf-8")
    with pytest.raises(ValueError, match="doublon"):
        load_corrections(path)


def test_weapon_recipe_fix_follows_upgrade_stored_as_creation():
    """GHS range parfois l'amélioration en « création » listant l'arme parente : weapon_recipes garde ce rangement."""
    conn = _recipe_db()
    conn.execute("INSERT INTO weapons (id, name_fr, name_en, weapon_type, rarity, attack) VALUES "
                 "('mh4u:weapon:3', 'Parente', 'Parent', 'GS', 1, 90)")
    conn.execute("UPDATE weapons SET parent_id = 'mh4u:weapon:3' WHERE id = 'mh4u:weapon:1'")
    conn.execute("UPDATE weapon_recipes SET kind = 'create'")
    conn.execute("INSERT INTO weapon_recipes VALUES ('mh4u:recipe:3', 'mh4u:weapon:1', 'create', 'mh4u:item:3', 1)")
    report = Report()
    apply_corrections(conn, Corrections(weapon_recipe_fixes=[
        WeaponRecipeFix("mh4u:weapon:1", "upgrade", "mh4u:item:1", 2, "")]), report)
    assert report.errors == []
    assert _recipe(conn, "recipes", "entity_id") == {"mh4u:item:1": 2, "mh4u:item:2": 8}
    assert conn.execute("SELECT kind, item_id, quantity FROM weapon_recipes ORDER BY item_id").fetchall() == [
        ("create", "mh4u:item:1", 2), ("create", "mh4u:item:2", 8), ("create", "mh4u:item:3", 1)]


def test_weapon_recipe_fix_merges_duplicate_rows():
    conn = _recipe_db()
    conn.execute("INSERT INTO weapon_recipes VALUES ('mh4u:recipe:3', 'mh4u:weapon:1', 'upgrade', 'mh4u:item:1', 1)")
    report = Report()
    apply_corrections(conn, Corrections(weapon_recipe_fixes=[
        WeaponRecipeFix("mh4u:weapon:1", "upgrade", "mh4u:item:1", 1, "")]), report)
    assert conn.execute("SELECT quantity FROM weapon_recipes WHERE item_id = 'mh4u:item:1'").fetchall() == [(1,)]
