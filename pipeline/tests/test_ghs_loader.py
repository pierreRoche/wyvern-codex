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
    assert one(conn, "SELECT COUNT(*) FROM items")[0] == 10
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


def test_unknown_hitzone_values_are_stored_as_null(loaded):
    conn, report = loaded
    assert one(conn, "SELECT cut, impact, shot, fire, water, thunder, ice, dragon, ko FROM monster_hitzones "
                     "WHERE id='mh4u:hitzone:512'") == (30, None, None, None, None, None, None, None, None)
    assert any("9 valeur(s) de hitzone inconnue(s) (-1 dans GHS) stockée(s) vides" in n for n in report.notes)
    assert not any("hitzone" in w for w in report.warnings)


def test_status_and_weakness(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT status, status_fr FROM monster_status WHERE id='mh4u:status:1'") == ("paralysis", "Paralysie")
    assert one(conn, "SELECT state, dragon FROM monster_weakness WHERE id='mh4u:weakness:1'") == ("normal", 3)
    assert one(conn, "SELECT state_fr FROM monster_weakness WHERE id='mh4u:weakness:1'") == ("Normal",)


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


def test_quest_absent_from_french_version_is_flagged(loaded):
    conn, report = loaded
    assert one(conn, "SELECT not_in_fr, name_fr = name_en FROM quests WHERE id='mh4u:quest:3'") == (1, 1)
    assert one(conn, "SELECT not_in_fr FROM quests WHERE id='mh4u:quest:2'")[0] == 0
    pairs = list(zip(report.warnings, report.warning_categories))
    assert any(c == "Quêtes absentes de la version FR" and "mh4u:quest:3" in w for w, c in pairs)
    assert not any("Nom FR manquant" in w and "mh4u:quest:3" in w for w in report.warnings)


def test_misaligned_quest_list_is_an_error(ghs_conn, fr_names, maps):
    fr_names.quests = [QuestRow("guilde", 1, "X", None)]
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    assert any("non alignée" in e for e in report.errors)


def test_non_numeric_ghs_value_is_warned_and_stored_as_null(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE weapons SET upgrade_cost = '(変動素材' WHERE _id = 6635")
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    assert one(out, "SELECT upgrade_cost FROM weapons WHERE id='mh4u:weapon:6635'")[0] is None
    assert report.errors == []
    bad = [w for w in report.warnings if "mh4u:weapon:6635" in w and "upgrade_cost" in w]
    assert len(bad) == 1
    assert "(変動素材" in bad[0]


def test_quest_monsters_count_and_unstable(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:3'") == (2, 1)
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id='mh4u:quest:2'") == (1, 0)


def test_quest_rewards_and_prereqs(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT slot, item_id, percentage, quantity FROM quest_rewards WHERE id='mh4u:qreward:2:sub:3:2:80'") == (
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


def _load(ghs_conn, fr_names, maps):
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    return out, report


def test_orphan_weapon_item_keeps_its_name(loaded):
    conn, report = loaded
    assert one(conn, "SELECT name_fr FROM items WHERE id='mh4u:item:6699'")[0] == "Orphan Blade"
    assert report.errors == []


def test_unknown_hub_is_reported_and_skipped(ghs_conn, fr_names, maps):
    ghs_conn.execute("INSERT INTO quests VALUES (9, 'Arena Q', 'g', 'Arena', 'Normal', 1, 1, 50, 0, 0, 0, NULL, NULL, NULL)")
    out, report = _load(ghs_conn, fr_names, maps)
    assert any("inconnu" in e and "quests" in e and "9" in e and "Arena" in e for e in report.errors)
    assert one(out, "SELECT COUNT(*) FROM quests WHERE id='mh4u:quest:9'")[0] == 0


def test_unknown_quest_category_is_reported_and_skipped(ghs_conn, fr_names, maps):
    ghs_conn.execute("INSERT INTO quests VALUES (9, 'Odd Q', 'g', 'Guild', 'Weird', 1, 1, 50, 0, 0, 0, NULL, NULL, NULL)")
    out, report = _load(ghs_conn, fr_names, maps)
    assert any("inconnu" in e and "Weird" in e for e in report.errors)
    assert one(out, "SELECT COUNT(*) FROM quests WHERE id='mh4u:quest:9'")[0] == 0


def test_unknown_stars_is_reported_and_skipped(ghs_conn, fr_names, maps):
    ghs_conn.execute("INSERT INTO quests VALUES (9, 'Star Q', 'g', 'Guild', 'Normal', 99, 1, 50, 0, 0, 0, NULL, NULL, NULL)")
    out, report = _load(ghs_conn, fr_names, maps)
    assert any("quests" in e and "9" in e and "99" in e for e in report.errors)
    assert one(out, "SELECT COUNT(*) FROM quests WHERE id='mh4u:quest:9'")[0] == 0


def test_unknown_weapon_type_is_reported_and_skipped(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE weapons SET wtype = 'Boomerang' WHERE _id = 6635")
    ghs_conn.execute("DELETE FROM components WHERE created_item_id = 6635")
    out, report = _load(ghs_conn, fr_names, maps)
    assert any("inconnu" in e and "weapons" in e and "6635" in e and "Boomerang" in e for e in report.errors)
    assert one(out, "SELECT COUNT(*) FROM weapons WHERE id='mh4u:weapon:6635'")[0] == 0
    assert one(out, "SELECT COUNT(*) FROM weapons")[0] == 2


def test_missing_french_name_is_warned_once(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE items SET name_fr = '' WHERE _id = 1914")
    _, report = _load(ghs_conn, fr_names, maps)
    assert sum("Nom FR manquant" in w and "Rathalos Helm" in w for w in report.warnings) == 1


def test_empty_ghs_numbers_load_as_null_without_warning(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE items SET buy = '', sell = '' WHERE _id = 3")
    out, report = _load(ghs_conn, fr_names, maps)
    assert one(out, "SELECT buy, sell FROM items WHERE id='mh4u:item:3'") == (None, None)
    assert not any("mh4u:item:3" in w for w in report.warnings)
    assert report.errors == []


def test_japanese_only_content_is_flagged(loaded):
    conn, report = loaded
    assert one(conn, "SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:7000'")[0] == 1
    assert one(conn, "SELECT jp_only FROM items WHERE id = 'mh4u:item:7000'")[0] == 1
    assert one(conn, "SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:6635'")[0] == 0
    assert any("mh4u:weapon:7000" in w for w in report.warnings)


def test_empty_quests_are_excluded(loaded):
    conn, report = loaded
    assert one(conn, "SELECT COUNT(*) FROM quests WHERE id = 'mh4u:quest:4'")[0] == 0
    assert any("1 quête(s) vide(s) exclue(s)" in n for n in report.notes)


def test_gathering_points(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT location_id, area_fr, area_en, kind, kind_fr, rank, item_id, percentage, quantity "
                     "FROM gathering_points WHERE id = 'mh4u:gathering:1'") == (
        "mh4u:location:1", "Zone 3", "Area 3", "mine", "Minage", "LR", "mh4u:item:3", 36, 1)
    assert one(conn, "SELECT area_fr, percentage FROM gathering_points WHERE id = 'mh4u:gathering:2'") == ("Camp", None)


def test_empty_sub_goal_literals_become_null(ghs_conn, fr_names, maps):
    # GHS écrit la chaîne littérale « None » (ou une chaîne vide) quand il n'y a pas de sous-objectif
    ghs_conn.execute("UPDATE quests SET sub_goal = 'None' WHERE _id = 1")
    ghs_conn.execute("UPDATE quests SET sub_goal = '  ' WHERE _id = 3")
    out = sqlite3.connect(":memory:")
    create_schema(out)
    load_ghs(ghs_conn, out, fr_names, maps, Report())
    assert one(out, "SELECT sub_goal_en FROM quests WHERE id='mh4u:quest:1'")[0] is None
    assert one(out, "SELECT sub_goal_en FROM quests WHERE id='mh4u:quest:3'")[0] is None
    assert one(out, "SELECT sub_goal_en FROM quests WHERE id='mh4u:quest:2'")[0] == "Break the head"


def test_placeholder_42_is_untranslated_japanese_content(ghs_conn, fr_names, maps):
    # GHS met « 42 » à la place du nom traduit des objets de collaborations japonaises (jamais sortis hors du Japon).
    ghs_conn.execute("UPDATE items SET name_fr = '42' WHERE _id = 5")
    out, report = _load(ghs_conn, fr_names, maps)
    assert one(out, "SELECT name_fr, jp_only FROM items WHERE id = 'mh4u:item:5'") == ("Nectar: Dragon++", 1)
    assert report.errors == []


def test_recettes_communes(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT entity_id, kind, item_id, quantity FROM recipes ORDER BY entity_id, kind, item_id").fetchall()
    # 6634 : création (Minerai ×5) ; 6635 : amélioration, l'arme parente 6634 est exclue ; 1914 : armure (Éclat ×3).
    assert ("mh4u:weapon:6634", "create", "mh4u:item:3", 5) in rows
    assert ("mh4u:weapon:6635", "upgrade", "mh4u:item:1", 2) in rows
    assert not any(r[0] == "mh4u:weapon:6635" and r[2] == "mh4u:item:6634" for r in rows)
    assert ("mh4u:armor:1914", "create", "mh4u:item:1", 3) in rows


def test_cout_des_armures(ghs_conn, fr_names, maps):
    ghs_conn.execute("UPDATE items SET buy = 4500 WHERE _id = 1914")
    out, _ = _load(ghs_conn, fr_names, maps)
    assert one(out, "SELECT creation_cost FROM armor WHERE id = 'mh4u:armor:1914'")[0] == 4500


def test_amelioration_stockee_comme_creation_par_ghs(ghs_conn, fr_names, maps):
    # GHS stocke parfois l'amélioration en « Create » avec l'arme parente comme matériau et le prix dans creation_cost.
    ghs_conn.execute("UPDATE components SET type = 'Create' WHERE created_item_id = 6635")
    ghs_conn.execute("UPDATE weapons SET creation_cost = 2000, upgrade_cost = NULL WHERE _id = 6635")
    out, report = _load(ghs_conn, fr_names, maps)
    rows = out.execute("SELECT kind, item_id, quantity FROM recipes WHERE entity_id = 'mh4u:weapon:6635'").fetchall()
    assert rows == [("upgrade", "mh4u:item:1", 2)]
    assert one(out, "SELECT creation_cost, upgrade_cost FROM weapons WHERE id = 'mh4u:weapon:6635'") == (None, 2000)
    # weapon_recipes reste fidèle à la source.
    assert out.execute("SELECT kind FROM weapon_recipes WHERE weapon_id = 'mh4u:weapon:6635'").fetchall() == [("create",)] * 2
    assert any("1 arme(s)" in w and "amélioration" in w for w in report.warnings)
    assert "Recettes" in report.warning_categories


def test_items_combinable_flag(loaded):
    conn, _ = loaded
    # l'objet 2 est créé par une combinaison GHS (deux lignes, un seul objet) ; les autres non
    assert one(conn, "SELECT combinable FROM items WHERE id='mh4u:item:2'")[0] == 1
    assert one(conn, "SELECT COUNT(*) FROM items WHERE combinable = 1")[0] == 1


def test_trades_item_in_is_received(loaded):
    conn, _ = loaded
    assert conn.execute("SELECT id, item_id, offer_item_id, unlock_quest_id FROM trades").fetchall() == [
        ("mh4u:trade:1", "mh4u:item:5", "mh4u:item:2", "mh4u:quest:1")]
