import sqlite3

import pytest

from pipeline.corrections import Corrections, Fix, apply_corrections, load_corrections
from pipeline.report import Report
from pipeline.schema import create_schema


def test_load_corrections(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "missing_fr_allowed: ['mh4u:quest:3']\n"
        "fixes:\n"
        "  - {table: monster_drops, id: 'mh4u:drop:72:G:124:2:1', field: percentage, value: 50, comment: test}\n",
        encoding="utf-8",
    )
    corrections = load_corrections(path)
    assert corrections.missing_fr_allowed == {"mh4u:quest:3"}
    assert corrections.fixes == [Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "percentage", 50, "test")]
    assert corrections.quest_monster_additions == []


def test_load_quest_monster_additions(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "quest_monster_additions:\n"
        "  - {quest_id: 'mh4u:quest:1', monster_id: 'mh4u:monster:72', quantity: 1, comment: test}\n",
        encoding="utf-8",
    )
    assert load_corrections(path).quest_monster_additions == [
        {"quest_id": "mh4u:quest:1", "monster_id": "mh4u:monster:72", "quantity": 1, "comment": "test"}]


def test_missing_file_gives_empty_corrections(tmp_path):
    assert load_corrections(tmp_path / "absent.yaml") == Corrections()


def test_apply_updates_value_and_records_source(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "percentage", 50, "vu en jeu")]), report)
    assert report.ok
    assert conn.execute("SELECT percentage FROM monster_drops WHERE id='mh4u:drop:72:G:124:2:1'").fetchone()[0] == 50
    assert conn.execute("SELECT ref FROM sources WHERE row_id='mh4u:drop:72:G:124:2:1' AND source='manual'").fetchone()[0] == \
        "percentage: vu en jeu"


def test_orphan_correction_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:999", "percentage", 1, "")]), report)
    assert "introuvable" in report.errors[0] and "mh4u:drop:999" in report.errors[0]


def test_unknown_table_or_column_is_an_error(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[
        Fix("nope", "x", "y", 1, ""),
        Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "nope", 1, ""),
        Fix("quest_monsters", "x", "quantity", 1, ""),
    ]), report)
    assert len(report.errors) == 3
    assert "table inconnue" in report.errors[0] and "nope" in report.errors[0]
    assert "colonne inconnue ou table sans identifiant" in report.errors[1] and "mh4u:drop:72:G:124:2:1" in report.errors[1]
    assert "colonne inconnue ou table sans identifiant" in report.errors[2] and "quest_monsters.quantity (x)" in report.errors[2]


def test_constraint_violating_correction_is_reported_not_raised(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monsters", "mh4u:monster:1", "size", "X", "")]), report)
    assert len(report.errors) == 1
    assert "rejetée" in report.errors[0] and "mh4u:monster:1" in report.errors[0]


def test_not_null_violating_correction_is_reported_not_raised(loaded):
    conn, _ = loaded
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monster_drops", "mh4u:drop:72:G:124:2:1", "quantity", None, "")]), report)
    assert len(report.errors) == 1
    assert "rejetée" in report.errors[0] and "mh4u:drop:72:G:124:2:1" in report.errors[0]


def test_incomplete_fix_entry_raises_value_error(tmp_path):
    path = tmp_path / "c.yaml"
    path.write_text(
        "fixes:\n"
        "  - {table: monster_drops, id: 'mh4u:drop:72:G:124:2:1', field: percentage, comment: oubli}\n",
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match="Correction incomplète") as info:
        load_corrections(path)
    assert "value" in str(info.value) and str(path) in str(info.value)


def test_correction_body_carves():
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('mh4u:monster:104', 'Fatalis', 'Fatalis', 'large')")
    report = Report()
    apply_corrections(conn, Corrections(fixes=[Fix("monsters", "mh4u:monster:104", "body_carves", 4, "test")]), report)
    assert report.errors == []
    assert conn.execute("SELECT body_carves FROM monsters").fetchone()[0] == 4
