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


def test_unidentifiable_page_falls_back_to_ghs(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (20, 1, 2, 'Sub', 50, 3)")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert conn.execute("SELECT slot, item_id, quantity, percentage FROM quest_rewards "
                        "WHERE quest_id = 'mh4u:quest:1'").fetchall() == [("sub", "mh4u:item:2", 3, 50)]
    assert any("mh4u:quest:1" in w for w in report.warnings)
    assert one(conn, "SELECT 1 FROM sources WHERE table_name = 'quests' AND row_id = 'mh4u:quest:1' "
                     "AND source = 'ghs' AND ref = 'quest_rewards'") is not None


def test_page_without_rewards_falls_back_to_ghs(loaded, maps, ghs_conn, kiranico_quests):
    # page identifiée mais vide (pages /na des quêtes absentes de la version FR) : récompenses GHS reprises
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (24, 3, 2, 'A', 100, 1)")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert conn.execute("SELECT slot, item_id, percentage FROM quest_rewards "
                        "WHERE quest_id = 'mh4u:quest:3'").fetchall() == [("A", "mh4u:item:2", 100)]
    assert any("mh4u:quest:3" in w for w in report.warnings)


def test_non_numeric_ghs_reward_values_are_skipped_with_warning(loaded, maps, ghs_conn, kiranico_quests):
    # le schéma impose quantity/percentage NOT NULL : une valeur inutilisable écarte la ligne, avec avertissement
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (21, 1, 1, 'A', '', 1)")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (22, 1, 2, 'A', 'abc', 'x')")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (23, 1, 3, 'A', 40, 2)")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    rows = conn.execute("SELECT item_id, quantity, percentage FROM quest_rewards "
                        "WHERE quest_id = 'mh4u:quest:1'").fetchall()
    assert rows == [("mh4u:item:3", 2, 40)]
    invalid = [w for w, c in zip(report.warnings, report.warning_categories) if c == "Valeurs numériques invalides"]
    assert len(invalid) == 2 and all("mh4u:quest:1" in w for w in invalid)
    assert any("« abc »" in w for w in invalid)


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


KIRANICO_Q2 = {("A", "mh4u:item:1", 1): 100, ("A", "mh4u:item:2", 1): 20,
               ("sub", "mh4u:item:3", 2): 80, ("sub", "mh4u:item:1", 1): 100}


def test_reward_crosscheck_matching_entries_have_no_warning(loaded):
    conn, _ = loaded
    report = Report()
    crosscheck_rewards(conn, {"mh4u:quest:2": dict(KIRANICO_Q2)}, report)
    assert report.warnings == []
    total = conn.execute("SELECT COUNT(*) FROM quests").fetchone()[0]
    assert report.notes == [f"Vérif. croisée récompenses : {total} quêtes comparées, 0 divergence"]


def test_reward_crosscheck_excludes_ghs_fallback_quests(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (20, 1, 2, 'Sub', 50, 3)")
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, Report())
    report = Report()
    crosscheck_rewards(conn, {"mh4u:quest:1": {("A", "mh4u:item:9", 1): 5}, "mh4u:quest:2": dict(KIRANICO_Q2)}, report)
    assert report.warnings == []
    total = conn.execute("SELECT COUNT(*) FROM quests").fetchone()[0]
    assert f"{total - 1} quêtes comparées, 0 divergence" in report.notes[0]
