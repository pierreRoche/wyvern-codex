from pipeline.importers.mh4u.drops import apply_quest_monster_additions, compute_drop_ranks, load_kiranico_drops
from pipeline.report import Report

DROP = "mh4u:drop:72:G:124:2:1"


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_drop_from_kiranico(loaded):
    conn, report = loaded
    assert one(conn, "SELECT monster_id, rank, condition, condition_fr, condition_kind, item_id, percentage, quantity "
                     "FROM monster_drops WHERE id = ?", DROP) == (
        "mh4u:monster:72", "G", "tail_carve", "Dépecer queue", "carve", "mh4u:item:2", 48, 1)
    assert one(conn, "SELECT COUNT(*) FROM monster_drops")[0] == 5


def test_quantity_kept(loaded):
    conn, _ = loaded
    assert one(conn, "SELECT quantity FROM monster_drops WHERE id = 'mh4u:drop:72:G:48:3:2'")[0] == 2


def test_unknown_method_is_an_error(loaded, maps, kiranico_monsters):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"][0]["pivot"]["monsteritemmethod_id"] = 9999
    report = Report()
    load_kiranico_drops(conn, kiranico_monsters, maps, report)
    assert any("9999" in e and "inconnue" in e for e in report.errors)


def test_duplicate_key_gets_suffix(loaded, maps, kiranico_monsters):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"].append(kiranico_monsters[0]["items"][0])
    load_kiranico_drops(conn, kiranico_monsters, maps, Report())
    assert one(conn, "SELECT COUNT(*) FROM monster_drops WHERE id LIKE 'mh4u:drop:72:G:3:1:1%'")[0] == 2
    assert one(conn, "SELECT 1 FROM monster_drops WHERE id = 'mh4u:drop:72:G:3:1:1:2'") is not None


def test_name_mismatch_is_a_warning(loaded, maps, kiranico_monsters):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    kiranico_monsters[0]["items"][0]["local_name"] = "Autre nom"
    report = Report()
    load_kiranico_drops(conn, kiranico_monsters, maps, report)
    assert report.errors == []
    assert any("Autre nom" in w for w in report.warnings)


def test_drop_rank_same_rank_when_available(loaded):
    conn, _ = loaded
    # Quête 2 : Guilde 8★ = G ; Rathalos a des drops G.
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] == "G"


def test_drop_rank_falls_back_to_lowest_rank_with_drops(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET rank = 'LR' WHERE id = 'mh4u:quest:2'")
    compute_drop_ranks(conn, Report())
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] == "G"


def test_drop_rank_null_and_warning_for_large_monster_without_drops(loaded):
    conn, _ = loaded
    conn.execute("DELETE FROM monster_drops")
    report = Report()
    compute_drop_ranks(conn, report)
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] is None
    assert any("mh4u:quest:2" in w and "mh4u:monster:72" in w for w in report.warnings)


def test_quest_monster_addition_inserts_link(loaded):
    conn, _ = loaded
    report = Report()
    apply_quest_monster_additions(conn, [{"quest_id": "mh4u:quest:1", "monster_id": "mh4u:monster:72",
                                          "quantity": 1, "comment": "objectif"}], report)
    assert report.errors == []
    assert one(conn, "SELECT quantity, unstable FROM quest_monsters WHERE quest_id = 'mh4u:quest:1'") == (1, 0)


def test_quest_monster_addition_errors(loaded):
    conn, _ = loaded
    report = Report()
    apply_quest_monster_additions(conn, [
        {"quest_id": "mh4u:quest:999", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": ""},
        {"quest_id": "mh4u:quest:2", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": ""},
    ], report)
    assert any("mh4u:quest:999" in e for e in report.errors)
    assert any("déjà" in e and "mh4u:quest:2" in e for e in report.errors)


def test_quest_page_items_parse_monster_section():
    from pipeline.importers.mh4u.drops import quest_page_monster_items
    page = "<h3>Monstres</h3><p>Rathalos</p><h3>Apparitions des monstres</h3><td>&Eacute;caille</td><td>Os</td>" \
           "<h3>Récompenses</h3><td>Bière</td>"
    assert quest_page_monster_items(page) == {"Apparitions des monstres", "Écaille", "Os"}
    assert quest_page_monster_items("<p>rien</p>") == set()


def test_quest_page_raises_drop_rank_and_quest_rank(loaded):
    from pipeline.importers.mh4u.drops import apply_quest_page_drop_ranks
    conn, _ = loaded
    g_items = {r[0] for r in conn.execute("SELECT i.name_fr FROM monster_drops d JOIN items i ON i.id = d.item_id "
                                          "WHERE d.monster_id = 'mh4u:monster:72' AND d.rank = 'G'")}
    assert g_items
    conn.execute("UPDATE quests SET rank = 'HR' WHERE id = 'mh4u:quest:2'")
    conn.execute("UPDATE quest_monsters SET drop_rank = 'HR' WHERE quest_id = 'mh4u:quest:2'")
    apply_quest_page_drop_ranks(conn, {"mh4u:quest:2": g_items, "mh4u:quest:1": set()}, Report())
    assert one(conn, "SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:2'")[0] == "G"
    assert one(conn, "SELECT rank FROM quests WHERE id = 'mh4u:quest:2'")[0] == "G"
