from pipeline.report import Report
from pipeline.validate import validate


def run(conn, allowed=frozenset()):
    report = Report()
    validate(conn, set(allowed), report)
    return report


def test_clean_fixture_has_no_errors(loaded):
    conn, _ = loaded
    report = run(conn)
    assert report.errors == []


def test_orphan_reference_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE monster_drops SET item_id = 'mh4u:item:999' WHERE id = 'mh4u:drop:3'")
    report = run(conn)
    assert any("orpheline" in e and "monster_drops" in e and "mh4u:drop:3" in e for e in report.errors)


def test_missing_french_name_is_an_error_unless_allowed(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET name_fr = '' WHERE id = 'mh4u:quest:2'")
    assert any("mh4u:quest:2" in e for e in run(conn).errors)
    assert run(conn, {"mh4u:quest:2"}).errors == []


def test_missing_label_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE monster_hitzones SET part_fr = NULL WHERE id = 'mh4u:hitzone:507'")
    assert any("part_fr" in e and "Head" in e for e in run(conn).errors)


def test_percentage_out_of_bounds_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quest_rewards SET percentage = 120 WHERE id = 'mh4u:qreward:1'")
    assert any("mh4u:qreward:1" in e and "120" in e for e in run(conn).errors)


def test_weapon_tree_cycle_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE weapons SET parent_id = 'mh4u:weapon:6635' WHERE id = 'mh4u:weapon:6634'")
    assert any("Cycle" in e for e in run(conn).errors)


def test_drop_pool_sum_is_only_a_warning(loaded):
    conn, _ = loaded
    report = run(conn)
    assert report.errors == []
    assert any("break_head" in w and "60" in w for w in report.warnings)


def test_untranslated_names_are_counted_in_notes(loaded):
    conn, _ = loaded
    assert any("monsters" in n for n in run(conn).notes)
