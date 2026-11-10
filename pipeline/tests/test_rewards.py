from pipeline.crosscheck import crosscheck_rewards
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report


def one(conn, sql, *args):
    return conn.execute(sql, args).fetchone()


def test_rewards_from_kiranico_with_slot_mapping(loaded):
    conn, _ = loaded
    rows = conn.execute("SELECT id, slot, item_id, quantity, percentage FROM quest_rewards "
                        "WHERE quest_id = 'mh4u:quest:2' ORDER BY id").fetchall()
    assert ("mh4u:qreward:2:sub:1:1:100", "sub", "mh4u:item:1", 1, 100) in rows
    assert ("mh4u:qreward:2:sub:3:2:80", "sub", "mh4u:item:3", 2, 80) in rows
    assert len(rows) == 4


def test_unidentifiable_page_falls_back_to_ghs(loaded, ghs_conn):
    conn, report = loaded
    ghs_count = ghs_conn.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 1").fetchone()[0]
    assert one(conn, "SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:1'")[0] == ghs_count
    if ghs_count:
        assert any("mh4u:quest:1" in w for w in report.warnings)


def test_page_of_another_quest_is_not_used(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2] = dict(kiranico_quests[2], id=999)
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    ghs_rows = ghs_conn.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 2").fetchone()[0]
    assert one(conn, "SELECT COUNT(*) FROM quest_rewards WHERE quest_id = 'mh4u:quest:2'")[0] == ghs_rows
    assert any("mh4u:quest:2" in w for w in report.warnings)


def test_unknown_reward_type_is_an_error(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2]["items"][0]["pivot"]["type"] = "Z"
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert any("« Z »" in e for e in report.errors)


def test_duplicate_reward_gets_suffix(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    kiranico_quests[2]["items"].append(kiranico_quests[2]["items"][0])
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, Report())
    assert one(conn, "SELECT 1 FROM quest_rewards WHERE id = 'mh4u:qreward:2:A:1:1:100:2'") is not None


def test_reward_crosscheck_reports_differences(loaded):
    conn, _ = loaded
    report = Report()
    crosscheck_rewards(conn, {"mh4u:quest:2": {("A", "mh4u:item:1", 1): 100, ("A", "mh4u:item:2", 1): 20,
                                                ("sub", "mh4u:item:3", 2): 80}}, report)
    assert any("mh4u:quest:2" in w and "sub" in w and "mh4u:item:1" in w for w in report.warnings)


def test_unknown_ghs_slot_in_fallback_is_an_error(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (9, 1, 1, 'Z', 10, 1)")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert any("« Z »" in e and "mh4u:quest:1" in e for e in report.errors)
