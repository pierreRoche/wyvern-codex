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
    conn.execute("UPDATE monster_drops SET item_id = 'mh4u:item:999' WHERE id = 'mh4u:drop:72:G:124:2:1'")
    report = run(conn)
    assert any("orpheline" in e and "monster_drops" in e and "mh4u:drop:72:G:124:2:1" in e for e in report.errors)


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
    conn.execute("UPDATE quest_rewards SET percentage = 120 WHERE id = 'mh4u:qreward:2:A:1:1:100'")
    assert any("mh4u:qreward:2:A:1:1:100" in e and "120" in e for e in run(conn).errors)


def test_quest_without_reward_is_a_warning(loaded):
    conn, _ = loaded
    conn.execute("DELETE FROM quest_rewards WHERE quest_id = 'mh4u:quest:2'")
    report = run(conn)
    assert any("sans récompense" in w and "mh4u:quest:2" in w for w in report.warnings)
    assert report.errors == []


def test_hunting_goal_without_monster_is_a_warning(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET goal_en = 'Hunt a Rathalos' WHERE id = 'mh4u:quest:1'")
    report = run(conn)
    assert any("objectif" in w.lower() and "mh4u:quest:1" in w for w in report.warnings)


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


def test_empty_string_in_integer_column_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE items SET buy = '' WHERE id = 'mh4u:item:3'")
    errors = [e for e in run(conn).errors if e.startswith("Type invalide")]
    assert len(errors) == 1
    assert "items.buy" in errors[0] and "1 valeur(s) non numérique(s)" in errors[0]


def test_clean_fixture_has_no_type_error(loaded):
    conn, _ = loaded
    assert not any(e.startswith("Type invalide") for e in run(conn).errors)


def test_null_drop_percentage_is_an_error_until_corrected(loaded):
    from pipeline.corrections import Corrections, Fix, apply_corrections
    conn, _ = loaded
    conn.execute("UPDATE monster_drops SET percentage = NULL WHERE id = 'mh4u:drop:72:G:124:2:1'")
    errors = run(conn).errors
    assert any("Pourcentage manquant" in e and "mh4u:drop:72:G:124:2:1" in e for e in errors)
    assert not any("hors bornes" in e for e in errors)
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "percentage", 50, "test")]), Report())
    assert not any("Pourcentage manquant" in e for e in run(conn).errors)


VOCAB = {"hub": ["caravan", "guild", "event"], "rank": ["LR", "HR", "G"]}


def test_value_outside_vocabulary_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET hub = 'village' WHERE id = 'mh4u:quest:2'")
    report = Report()
    validate(conn, set(), report, VOCAB)
    assert any("village" in e and "quests.hub" in e for e in report.errors)


def test_clean_fixture_respects_vocabularies(loaded, maps):
    conn, _ = loaded
    report = Report()
    validate(conn, set(), report, maps.vocabularies)
    assert report.errors == []


def test_missing_english_label_is_a_warning(loaded):
    conn, _ = loaded
    assert not any("Libellé EN" in w for w in run(conn).warnings)
    conn.execute("UPDATE monster_hitzones SET state_en = NULL WHERE id = 'mh4u:hitzone:507'")
    report = run(conn)
    assert any("monster_hitzones.state_en" in w for w in report.warnings)
    assert "Anglais manquant" in report.warning_categories


def test_chained_trade_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:2', 'mh4u:item:2', 'mh4u:item:1', 'mh4u:quest:1')")
    assert any("mh4u:trade:1" in e and "mh4u:item:2" in e for e in run(conn).errors)


def test_self_trade_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:3', 'mh4u:item:3', 'mh4u:item:3', 'mh4u:quest:1')")
    assert any("mh4u:trade:3" in e for e in run(conn).errors)


def test_trade_with_unknown_item_or_quest_is_an_error(loaded):
    conn, _ = loaded
    conn.execute("INSERT INTO trades VALUES ('mh4u:trade:4', 'mh4u:item:3', 'mh4u:item:999', 'mh4u:quest:999')")
    errors = [e for e in run(conn).errors if "orpheline" in e and "mh4u:trade:4" in e]
    assert len(errors) == 2
