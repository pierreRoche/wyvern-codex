import sqlite3

import pytest

from pipeline.schema import SCHEMA_VERSION, create_schema

EXPECTED_TABLES = {
    "meta", "locations", "items", "monsters", "monster_hitzones", "monster_status",
    "monster_weakness", "monster_drops", "quests", "quest_monsters", "quest_rewards",
    "quest_prereqs", "weapons", "weapon_recipes", "skill_trees", "skills", "armor",
    "armor_skills", "decorations", "decoration_skills", "motion_values",
    "rules_constants", "modifiers", "sources",
}


def test_schema_version_is_1():
    assert SCHEMA_VERSION == 1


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
