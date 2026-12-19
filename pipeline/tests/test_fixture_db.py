import sqlite3

from pipeline.__main__ import main
from pipeline.fixture_db import build_fixture_db


def test_build_fixture_db(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT value FROM meta WHERE key = 'schema_version'").fetchone()[0] == "12"
    assert conn.execute("SELECT name_fr FROM monsters WHERE id = 'mh4u:monster:72'").fetchone()[0] == "Rathalos"
    assert conn.execute("SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:7000'").fetchone()[0] == 1
    assert conn.execute("SELECT not_in_fr FROM quests WHERE id = 'mh4u:quest:3'").fetchone()[0] == 1
    conn.close()


def test_commande_build_fixture(tmp_path):
    out = tmp_path / "c.db"
    assert main(["build-fixture", str(out)]) == 0
    assert out.exists()


def test_fixture_cas_appli(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT SUM(percentage) FROM monster_drops WHERE monster_id = 'mh4u:monster:72' AND rank = 'G' "
               "AND condition = 'body_carve' AND item_id = 'mh4u:item:1'") == 43
    assert one("SELECT body_carves FROM monsters WHERE id = 'mh4u:monster:900'") == 4
    assert one("SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:5' AND monster_id = 'mh4u:monster:900'") == "G"
    assert one("SELECT rank FROM quests WHERE id = 'mh4u:quest:5'") == "HR"
    assert one("SELECT unstable FROM quest_monsters WHERE quest_id = 'mh4u:quest:5' AND monster_id = 'mh4u:monster:72'") == 1
    assert one("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:1' AND slot = 'sub'") == 1
    assert one("SELECT COUNT(*) FROM monster_weakness WHERE monster_id = 'mh4u:monster:72'") == 2
    assert one("SELECT COUNT(*) FROM monster_drops WHERE condition_kind = 'capture'") == 1
    assert one("SELECT COUNT(*) FROM trades") == 2
    assert one("SELECT offer_item_id FROM trades WHERE item_id = 'mh4u:item:9300'") == "mh4u:item:1"
    conn.close()


def test_fixture_regles_et_armes(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT COUNT(*) FROM motion_values WHERE is_reference = 1").fetchone()[0] == 2
    assert conn.execute("SELECT COUNT(*) FROM modifiers").fetchone()[0] == 6
    assert conn.execute("SELECT weapon_type FROM weapons WHERE id = 'mh4u:weapon:9000'").fetchone()[0] == "dual_blades"
    assert conn.execute("SELECT extra FROM weapons WHERE id = 'mh4u:weapon:9001'").fetchone()[0] == '{"phial": "Element"}'
    conn.close()


def test_fixture_collection(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT parent_id FROM weapons WHERE id = 'mh4u:weapon:9003'") == "mh4u:weapon:9002"
    assert one("SELECT COUNT(*) FROM recipes WHERE entity_id = 'mh4u:weapon:9003'") == 3
    assert one("SELECT COUNT(*) FROM armor WHERE set_id = 'mh4u:armor_set:2'") == 5
    assert one("SELECT gender FROM armor WHERE id = 'mh4u:armor:9109'") == "Female"
    assert one("SELECT set_id FROM armor WHERE id = 'mh4u:armor:1914'") is None
    conn.close()


def test_fixture_deblocage(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT quest_id, kind, value, source, verified FROM quest_unlocks "
                        "ORDER BY quest_id, kind, value").fetchall() == [
        ("mh4u:quest:2", "other", "", "", 0),
        ("mh4u:quest:2", "quest", "mh4u:quest:1", "GHS", 1),
        ("mh4u:quest:2", "star", "caravan:2", "test", 1),
        ("mh4u:quest:5", "hunter_rank", "3", "test", 1),
        ("mh4u:quest:5", "monster", "mh4u:monster:72", "test", 1),
    ]
    assert conn.execute("SELECT hub, stars, quest_id FROM star_unlocks").fetchall() == [("caravan", 1, "mh4u:quest:1")]
    conn.close()


def test_fixture_cantine(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert [conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
            for t in ("felyne_skills", "food_ingredients", "food_combos", "food_labels")] == [4, 4, 4, 6]
    assert conn.execute("SELECT name_fr FROM felyne_skills WHERE id = 'mh4u:felyne_skill:11'").fetchone()[0] == "Félyne dépeceur+"
    assert conn.execute("SELECT unlock_quest_id FROM food_ingredients "
                        "WHERE id = 'mh4u:food_ingredient:2'").fetchone()[0] == "mh4u:quest:2"
    assert [r[0] for r in conn.execute("SELECT key FROM food_rules ORDER BY key")] == [
        "bonus_size", "daily_skill", "note:nombre", "skill_chance", "tipsy"]
    conn.close()


def test_fixture_tirs(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT COUNT(*) FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9004'") == 8
    assert one("SELECT shot_id FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9004' AND position = 5") == "mh4u:shot:dragon"
    assert one("SELECT COUNT(*) FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9005' AND starred = 1") == 1
    assert one("SELECT COUNT(*) FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:9005'") == 4
    assert one("SELECT COUNT(*) FROM ranged_shots") == 12
    assert one("SELECT scope FROM modifiers WHERE id = 'mh4u:modifier:normal_up'") == "ranged"
    assert conn.execute("SELECT shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:9006' "
                        "ORDER BY position").fetchall() == [
        ("mh4u:shot:normal_2", 4, 0), ("mh4u:shot:pierce_3", 5, 1), ("mh4u:shot:flaming", 2, 0), ("mh4u:shot:tranq", 1, 0)]
    conn.close()


def test_fixture_coups_et_defense_de_quete(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT weapon_type, COUNT(*) FROM motion_values WHERE kind = 'move' GROUP BY weapon_type "
                        "ORDER BY weapon_type").fetchall() == [("charge_blade", 3), ("dual_blades", 1)]
    assert conn.execute("SELECT COUNT(*) FROM motion_values WHERE kind = 'combo'").fetchone()[0] == 3
    assert conn.execute("SELECT quest_id, monster_id, defense, hp, attack, estimate FROM quest_monster_mods "
                        "ORDER BY quest_id").fetchall() == [
        ("mh4u:quest:2", "mh4u:monster:72", 0.7, 5000, 1.5, 0), ("mh4u:quest:5", "mh4u:monster:900", 0.5, None, None, 1)]
    conn.close()


def test_fixture_libelles_anglais(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    one = lambda sql: conn.execute(sql).fetchone()[0]
    assert one("SELECT state_en FROM monster_hitzones WHERE state = 'enraged' LIMIT 1") == "Enraged"
    assert one("SELECT state_en FROM monster_weakness WHERE state = 'enraged' LIMIT 1") == "Enraged"
    assert one("SELECT status_en FROM monster_status WHERE status = 'paralysis' LIMIT 1") == "Paralysis"
    assert one("SELECT condition_en FROM monster_drops WHERE condition = 'body_carve' LIMIT 1") == "Carve"
    assert one("SELECT kind_en FROM gathering_points WHERE kind = 'gather' LIMIT 1") == "Gather"
    for table, fr, en in (("monster_hitzones", "state_fr", "state_en"), ("monster_weakness", "state_fr", "state_en"),
                          ("monster_status", "status_fr", "status_en"), ("monster_drops", "condition_fr", "condition_en"),
                          ("gathering_points", "kind_fr", "kind_en")):
        assert one(f"SELECT COUNT(*) FROM {table} WHERE {fr} IS NOT NULL AND COALESCE({en}, '') = ''") == 0, table
    conn.close()
