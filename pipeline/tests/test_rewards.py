import pytest

from pipeline.crosscheck import crosscheck_rewards
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report
from pipeline.tests.fixture_data import _r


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
    crosscheck_rewards(conn, {"mh4u:quest:2": {("A", "mh4u:item:2", 1): 20, ("A", "mh4u:item:4", 1): 10,
                                                ("sub", "mh4u:item:3", 2): 80}}, report)
    assert any("mh4u:quest:2" in w and "A" in w and "mh4u:item:4" in w for w in report.warnings)


def test_unknown_ghs_slot_in_fallback_is_an_error(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards")
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (9, 1, 1, 'Z', 10, 1)")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert any("« Z »" in e and "mh4u:quest:1" in e for e in report.errors)


KIRANICO_Q2 = {("A", "mh4u:item:2", 1): 20, ("sub", "mh4u:item:3", 2): 80}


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


def _reload(conn, ghs_conn, kiranico_quests, maps, ghs_rows):
    """Recharge les récompenses de la quête 2 avec des lignes GHS données (_id, objet, emplacement, %, qté)."""
    conn.execute("DELETE FROM quest_rewards")
    conn.execute("DELETE FROM sources")
    ghs_conn.execute("DELETE FROM quest_rewards WHERE quest_id = 2")
    for i, (item, slot, pct, qty) in enumerate(ghs_rows, start=100):
        ghs_conn.execute("INSERT INTO quest_rewards VALUES (?, 2, ?, ?, ?, ?)", (i, item, slot, pct, qty))
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    return report


def _rows(conn, slot):
    return sorted(conn.execute("SELECT item_id, percentage, quantity FROM quest_rewards "
                               "WHERE quest_id = 'mh4u:quest:2' AND slot = ?", (slot,)).fetchall())


def _kiranico_a(kiranico_quests, randoms):
    kiranico_quests[2]["items"] = [_r(1, "Éclat Rathalos", 100, "A")] + [
        _r(i, f"Objet {i}", p, "A") for i, p in randoms]


def test_kiranico_random_summing_100_is_kept(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 60), (3, 40)])
    report = _reload(conn, ghs_conn, kiranico_quests, maps, [(1, "A", 100, 1), (2, "A", 50, 1), (4, "A", 50, 1)])
    assert _rows(conn, "A") == [("mh4u:item:1", 100, 1), ("mh4u:item:2", 60, 1), ("mh4u:item:3", 40, 1)]
    assert one(conn, "SELECT COUNT(*) FROM sources WHERE table_name = 'quest_rewards_box'")[0] == 0
    assert not any("repris de GHS" in w for w in report.warnings)


def test_incoherent_kiranico_random_is_replaced_by_coherent_ghs(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 62)])
    report = _reload(conn, ghs_conn, kiranico_quests, maps, [(1, "A", 100, 1), (2, "A", 62, 1), (4, "A", 38, 1)])
    # garanti Kiranico conservé, tirage GHS
    assert _rows(conn, "A") == [("mh4u:item:1", 100, 1), ("mh4u:item:2", 62, 1), ("mh4u:item:4", 38, 1)]
    assert one(conn, "SELECT ref FROM sources WHERE table_name = 'quest_rewards_box' AND "
                     "row_id = 'mh4u:quest:2:A' AND source = 'ghs'") == ("random",)
    cats = dict(zip(report.warnings, report.warning_categories))
    assert cats["Tirage aléatoire repris de GHS : mh4u:quest:2 boîte A (Kiranico 62 %, GHS 100 %)"] == \
        "Récompenses : tirage repris de GHS"


def test_guaranteed_always_from_kiranico_even_if_ghs_differs(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 62)])
    _reload(conn, ghs_conn, kiranico_quests, maps, [(5, "A", 100, 1), (2, "A", 60, 1), (4, "A", 40, 1)])
    assert ("mh4u:item:1", 100, 1) in _rows(conn, "A") and ("mh4u:item:5", 100, 1) not in _rows(conn, "A")


def test_both_incoherent_keeps_kiranico(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 62)])
    report = _reload(conn, ghs_conn, kiranico_quests, maps, [(1, "A", 100, 1), (4, "A", 30, 1)])
    assert _rows(conn, "A") == [("mh4u:item:1", 100, 1), ("mh4u:item:2", 62, 1)]
    assert not any("repris de GHS" in w for w in report.warnings)


def test_box_only_in_ghs_is_taken_when_coherent(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 100 - 40), (3, 40)])
    report = _reload(conn, ghs_conn, kiranico_quests, maps,
                     [(1, "A", 100, 1), (2, "A", 60, 1), (3, "A", 40, 1),
                      (7, "B", 100, 1), (8, "B", 70, 1), (9, "B", 30, 1)])
    assert _rows(conn, "B") == [("mh4u:item:7", 100, 1), ("mh4u:item:8", 70, 1), ("mh4u:item:9", 30, 1)]
    assert one(conn, "SELECT ref FROM sources WHERE row_id = 'mh4u:quest:2:B'") == ("box",)
    assert "Boîte reprise de GHS : mh4u:quest:2 boîte B" in report.warnings


def test_box_only_in_ghs_ignored_when_incoherent(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 100)])
    _reload(conn, ghs_conn, kiranico_quests, maps, [(7, "B", 100, 1), (8, "B", 70, 1)])
    assert _rows(conn, "B") == []


def test_reward_crosscheck_compares_only_random_rows(loaded):
    conn, _ = loaded
    report = Report()
    # les garantis Kiranico (items 1 en A et en sub) sont absents côté GHS : ignoré ; l'aléatoire concorde
    crosscheck_rewards(conn, {"mh4u:quest:2": {("A", "mh4u:item:2", 1): 20, ("sub", "mh4u:item:3", 2): 80}}, report)
    assert report.warnings == []


def test_reward_crosscheck_skips_boxes_taken_from_ghs(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO sources (table_name, row_id, source, ref) VALUES "
                 "('quest_rewards_box', 'mh4u:quest:2:A', 'ghs', 'random')")
    report = Report()
    crosscheck_rewards(conn, {"mh4u:quest:2": {("A", "mh4u:item:2", 1): 5, ("sub", "mh4u:item:3", 2): 80}}, report)
    assert report.warnings == []


GHS_ONLY_CATEGORY = "Récompenses : garantis GHS absents de Kiranico"


def test_guaranteed_ghs_only_row_is_warned_not_imported(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 60), (3, 40)])
    report = _reload(conn, ghs_conn, kiranico_quests, maps,
                     [(1, "A", 100, 1), (5, "A", 100, 2), (2, "A", 60, 1), (3, "A", 40, 1)])
    assert all(i != "mh4u:item:5" for i, _, _ in _rows(conn, "A"))  # données inchangées
    pairs = list(zip(report.warnings, report.warning_categories))
    expected = "Objet garanti dans GHS absent de Kiranico : mh4u:quest:2 boîte A objet mh4u:item:5 ×2"
    assert (expected, GHS_ONLY_CATEGORY) in pairs
    assert sum(c == GHS_ONLY_CATEGORY for _, c in pairs) == 1  # l'objet 1 est garanti des deux côtés


def test_no_guaranteed_warning_for_whole_quest_fallback(loaded, maps, ghs_conn, kiranico_quests):
    conn, _ = loaded
    _reload(conn, ghs_conn, kiranico_quests, maps, [(1, "A", 100, 1)])
    kiranico_quests[2] = None
    conn.execute("DELETE FROM quest_rewards")
    report = Report()
    load_quest_rewards(conn, kiranico_quests, ghs_conn, maps, report)
    assert GHS_ONLY_CATEGORY not in report.warning_categories


@pytest.mark.parametrize("kiranico_sum, ghs_sum, replaced", [(99, 100, False), (101, 100, False), (98, 100, True)])
def test_per_box_rule_boundary(loaded, maps, ghs_conn, kiranico_quests, kiranico_sum, ghs_sum, replaced):
    conn, _ = loaded
    _kiranico_a(kiranico_quests, [(2, 60), (3, kiranico_sum - 60)])
    _reload(conn, ghs_conn, kiranico_quests, maps,
            [(1, "A", 100, 1), (2, "A", ghs_sum - 40, 1), (4, "A", 40, 1)])
    got = {i: p for i, p, _ in _rows(conn, "A") if p < 100}
    assert got == ({"mh4u:item:2": 60, "mh4u:item:4": 40} if replaced
                   else {"mh4u:item:2": 60, "mh4u:item:3": kiranico_sum - 60})


def test_reward_crosscheck_boxes_without_ghs_draw_are_counted_not_compared(loaded):
    conn, _ = loaded
    report = Report()
    # GHS sans tirage aléatoire en A (Kiranico en a un) : boîte non comparée, résumée par une note
    crosscheck_rewards(conn, {"mh4u:quest:2": {("sub", "mh4u:item:3", 2): 80}}, report)
    assert report.warnings == []
    assert "1 boîtes sans tirage GHS (non comparées)" in report.notes
