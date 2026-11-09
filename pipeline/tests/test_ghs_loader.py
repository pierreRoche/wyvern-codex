import json
import sqlite3

import pytest

from pipeline.importers.mh4u.ghs import load_ghs, sid
from pipeline.kiranico.parse import QuestRow
from pipeline.report import Report
from pipeline.schema import create_schema


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_sid():
    assert sid("weapon", 6634) == "mh4u:weapon:6634"


def test_items_keep_all_types_and_prefer_kiranico(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT COUNT(*) FROM items")[0] == 8
    assert one(conn, "SELECT name_fr FROM items WHERE id='mh4u:item:3'")[0] == "Minerai de fer (K)"
    assert one(conn, "SELECT source FROM sources WHERE table_name='items' AND row_id='mh4u:item:3'")[0] == "kiranico"
    assert one(conn, "SELECT type FROM items WHERE id='mh4u:item:5'")[0] == "Other"


def test_weapon_items_get_weapon_french_name(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr FROM items WHERE id='mh4u:item:6634'")[0] == "Lame garde d'élite"


def test_monsters_size_and_fallback_to_ghs_name(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT size, name_fr FROM monsters WHERE id='mh4u:monster:72'") == ("large", "Rathalos")
    assert one(conn, "SELECT size, name_fr FROM monsters WHERE id='mh4u:monster:1'") == ("small", "Konchu")


def test_hitzones_split_part_and_state(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT part_en, part_fr, state, state_fr, cut, thunder, ice FROM monster_hitzones "
                     "WHERE id='mh4u:hitzone:507'") == ("Head", "Tête", "normal", "Normal", 65, 15, 10)
    assert one(conn, "SELECT state, state_fr FROM monster_hitzones WHERE id='mh4u:hitzone:508'") == ("enraged", "Enragé")
    assert one(conn, "SELECT ko FROM monster_hitzones WHERE id='mh4u:hitzone:511'")[0] is None


def test_status_and_weakness(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT status, status_fr FROM monster_status WHERE id='mh4u:status:1'") == ("paralysis", "Paralysie")
    assert one(conn, "SELECT state, dragon FROM monster_weakness WHERE id='mh4u:weakness:1'") == ("normal", 3)


def test_drops(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT monster_id, rank, condition, condition_fr, item_id, percentage, quantity "
                     "FROM monster_drops WHERE id='mh4u:drop:3'") == (
        "mh4u:monster:72", "G", "tail_carve", "Découpe de la queue", "mh4u:item:2", 48, 1)


def test_quests(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr, hub, category, rank, stars, location_id, goal_fr FROM quests "
                     "WHERE id='mh4u:quest:1'") == (
        "Quête du steak", "caravan", "key", "LR", 1, "mh4u:location:1", "Livrer 1 steak à point")
    assert one(conn, "SELECT rank, sub_goal_en, sub_reward_z FROM quests WHERE id='mh4u:quest:2'") == (
        "G", "Break the head", 1500)


def test_quest_without_french_name_falls_back_to_english(loaded):
    conn, report = loaded
    assert one(conn, "SELECT name_fr, goal_fr FROM quests WHERE id='mh4u:quest:3'") == ("Bonus: Something", None)
    assert one(conn, "SELECT source FROM sources WHERE row_id='mh4u:quest:3'")[0] == "fallback_en"
    assert any("Bonus: Something" in w for w in report.warnings)


def test_misaligned_quest_list_is_an_error(ghs_conn, fr_names, maps):
    fr_names.quests = [QuestRow("guilde", 1, "X", None)]
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    assert any("non alignée" in e for e in report.errors)


def test_quest_monsters_count_and_unstable(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:3'") == (2, 1)
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:2'") == (1, 0)


def test_quest_rewards_and_prereqs(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT slot, item_id, percentage, quantity FROM quest_rewards WHERE id='mh4u:qreward:3'") == (
        "sub", "mh4u:item:3", 80, 2)
    assert one(conn, "SELECT prereq_quest_id FROM quest_prereqs WHERE quest_id='mh4u:quest:2'")[0] == "mh4u:quest:1"


def test_weapons(loaded):
    conn, _ = loaded
    row = one(conn, "SELECT name_fr, weapon_type, parent_id, rarity, attack, affinity, elements, sharpness, "
                    "slots, is_final, extra FROM weapons WHERE id='mh4u:weapon:6635'")
    assert row[:6] == ("Lame garde d'élite +", "charge_blade", "mh4u:weapon:6634", 2, 324, -10)
    assert json.loads(row[6]) == [{"type": "fire", "value": 250, "awaken": False}]
    assert json.loads(row[7]) == {"base": [5, 7, 13, 5, 0, 0, 0], "plus1": [5, 7, 13, 13, 0, 0, 0]}
    assert row[8:10] == (1, 1)
    assert json.loads(row[10]) == {"phial": "Impact", "affinity_virus": 15}
    assert one(conn, "SELECT parent_id FROM weapons WHERE id='mh4u:weapon:6634'")[0] is None


def test_weapon_recipes_only_for_weapons(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT weapon_id, kind, item_id, quantity FROM weapon_recipes ORDER BY id").fetchall()
    assert rows == [
        ("mh4u:weapon:6634", "create", "mh4u:item:3", 5),
        ("mh4u:weapon:6635", "upgrade", "mh4u:item:6634", 1),
        ("mh4u:weapon:6635", "upgrade", "mh4u:item:1", 2),
    ]


def test_skills_armor_decorations(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT name_fr FROM skill_trees WHERE id='mh4u:skilltree:1'")[0] == "Attaque"
    assert one(conn, "SELECT points, name_fr, description_fr FROM skills WHERE id='mh4u:skill:1'") == (
        10, "Attaque + (P)", "Attaque +10")
    assert one(conn, "SELECT name_fr, slot, defense, dragon_res, slots FROM armor WHERE id='mh4u:armor:1914'") == (
        "Casque Rathalos", "Head", 40, -2, 1)
    assert one(conn, "SELECT points FROM armor_skills WHERE armor_id='mh4u:armor:1914'")[0] == 2
    assert one(conn, "SELECT name_fr, slots FROM decorations WHERE id='mh4u:decoration:1572'") == ("Joyau attaque 1", 1)
    assert one(conn, "SELECT points FROM decoration_skills WHERE decoration_id='mh4u:decoration:1572'")[0] == 1
    assert one(conn, "SELECT COUNT(*) FROM armor_skills")[0] == 1


def test_no_orphan_references(loaded):
    conn, _ = loaded
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
