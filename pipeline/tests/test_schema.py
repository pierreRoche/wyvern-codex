import sqlite3

import pytest

from pipeline.schema import SCHEMA_VERSION, create_schema

EXPECTED_TABLES = {
    "felyne_skills", "food_ingredients", "food_combos", "food_rules", "food_labels",
    "quest_unlocks", "star_unlocks", "ranged_shots", "ranged_coatings", "weapon_shots", "weapon_coatings",
    "quest_monster_mods",
    "meta", "locations", "items", "monsters", "monster_hitzones", "monster_status",
    "monster_weakness", "monster_drops", "quests", "quest_monsters", "quest_rewards",
    "quest_prereqs", "weapons", "weapon_recipes", "skill_trees", "skills", "armor",
    "armor_skills", "decorations", "decoration_skills", "motion_values",
    "rules_constants", "modifiers", "weapon_options", "sources", "gathering_points", "recipes", "armor_sets", "trades",
}


def test_schema_version_is_12():
    assert SCHEMA_VERSION == 12


def test_recipes_ont_une_variante():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    cols = {r[1]: r for r in conn.execute("PRAGMA table_info(recipes)")}
    assert "variant" in cols
    assert cols["variant"][4] == "1"  # valeur par défaut


def test_motion_values_genre_controle():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, \"values\", damage_type) "
                 "VALUES ('c', 'hammer', 'C', 'C', '[]', 'impact')")
    assert conn.execute("SELECT kind, mode_fr, sort_order, name_to_confirm FROM motion_values").fetchone() == (
        "combo", None, 0, 0)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE motion_values SET kind = 'coup'")


def test_defense_de_quete_liee_a_quest_monsters():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO quest_monster_mods (quest_id, monster_id, defense, source) VALUES ('q', 'm', 0.7, 's')")
    assert conn.execute("PRAGMA foreign_key_check(quest_monster_mods)").fetchall() == [("quest_monster_mods", 1, "quest_monsters", 0)]
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO quest_monster_mods (quest_id, monster_id, defense, source) VALUES ('q2', 'm', 0, 's')")


def test_portee_des_modificateurs_controlee():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO modifiers (id, source_kind, name_fr, effects, stack_group) VALUES ('m', 'item', 'M', '{}', 'g')")
    assert conn.execute("SELECT scope FROM modifiers").fetchone()[0] == "both"
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE modifiers SET scope = 'partout'")


def test_food_ingredients_niveau_controle():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO food_ingredients (id, category, name_fr, name_en, level) VALUES ('i', 'Meat', 'x', 'x', 4)")


def test_quest_unlocks_kind_controle():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO quest_unlocks (quest_id, kind, value, label_fr) VALUES ('q', 'rang', '', 'x')")


def test_monsters_body_carves():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('mh4u:monster:1', 'A', 'A', 'large')")
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] is None
    conn.execute("UPDATE monsters SET body_carves = 4")
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] == 4
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE monsters SET body_carves = 0")


def test_create_schema_creates_all_tables():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert EXPECTED_TABLES <= tables


def test_duplicate_ids_are_rejected():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO locations VALUES ('mh4u:location:1', 'A', 'A')")
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO locations VALUES ('mh4u:location:1', 'B', 'B')")


def test_foreign_key_check_detects_orphans():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute(
        "INSERT INTO monster_hitzones (id, monster_id, part_en, state) "
        "VALUES ('mh4u:hitzone:1', 'mh4u:monster:999', 'Head', 'normal')"
    )
    assert conn.execute("PRAGMA foreign_key_check").fetchall()


def test_game_specific_values_are_not_sql_checks():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO locations VALUES ('mh4u:location:1', 'A', 'A')")
    conn.execute(
        "INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
        "VALUES ('mh4u:quest:1', 'Q', 'Q', 'village', 'normal', 'LR', 1, 'mh4u:location:1', 'Goal')"
    )


ENGLISH_COLUMNS = (
    ("monster_hitzones", "state_en"), ("monster_weakness", "state_en"), ("monster_status", "status_en"),
    ("monster_drops", "condition_en"), ("gathering_points", "kind_en"),
    ("motion_values", "mode_en"), ("modifiers", "name_en"), ("weapon_options", "name_en"),
    ("ranged_shots", "name_en"), ("ranged_coatings", "name_en"),
    ("quest_unlocks", "label_en"), ("quest_unlocks", "source_en"), ("star_unlocks", "source_en"),
    ("quest_monster_mods", "source_en"), ("food_rules", "source_en"),
)


def test_schema_has_english_columns():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    for table, column in ENGLISH_COLUMNS:
        columns = {row[1]: row for row in conn.execute(f"PRAGMA table_info({table})")}
        assert column in columns, (table, column)
        assert columns[column][2] == "TEXT" and columns[column][3] == 0, (table, column)
