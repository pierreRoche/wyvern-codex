import json
import sqlite3

import pytest

from pipeline.event_monsters import EventMonsters, import_event_monsters, load_event_monsters
from pipeline.report import Report
from pipeline.schema import create_schema


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO locations (id, name_fr, name_en) VALUES ('mh4u:location:1', 'Fort', 'Castle')")
    c.execute("INSERT INTO items (id, name_fr, name_en, type) VALUES ('mh4u:item:1', 'O', 'O', 'x')")
    for n, extra in ((106, '{"autre": 1}'), (104, "{}")):
        c.execute("INSERT INTO monsters (id, name_fr, name_en, size, extra) VALUES (?, 'M', 'M', 'large', ?)", (f"mh4u:monster:{n}", extra))
        for rank in ("HR", "G"):
            c.execute("INSERT INTO monster_drops (id, monster_id, rank, condition, item_id, quantity) VALUES (?, ?, ?, 'c', 'mh4u:item:1', 1)",
                      (f"d{n}{rank}", f"mh4u:monster:{n}", rank))
    for n, hub, rank in ((1, "guild", "HR"), (2, "event", "G")):
        c.execute("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
                  "VALUES (?, 'Q', 'Q', ?, 'normal', ?, 7, 'mh4u:location:1', 'Slay')", (f"mh4u:quest:{n}", hub, rank))
        c.execute("INSERT INTO quest_monsters (quest_id, monster_id, drop_rank) VALUES (?, 'mh4u:monster:104', ?)", (f"mh4u:quest:{n}", rank))
    yield c
    c.close()


def extras(conn):
    return {i: json.loads(e) for i, e in conn.execute("SELECT id, extra FROM monsters")}


def test_marque_le_rang_et_garde_extra(conn):
    report = Report()
    import_event_monsters(conn, EventMonsters(ranks={"G": [104, 106]}, source="s"), "mh4u", report)
    assert report.errors == []
    assert extras(conn) == {"mh4u:monster:104": {"event_only_ranks": ["G"]},
                            "mh4u:monster:106": {"autre": 1, "event_only_ranks": ["G"]}}


def test_erreurs_source_inconnu_et_quete_normale(conn):
    report = Report()
    import_event_monsters(conn, EventMonsters(ranks={"G": [999], "HR": [104]}, source=""), "mh4u", report)
    assert len(report.errors) == 3
    assert not any("event_only_ranks" in e for e in extras(conn).values())


def test_fichier_absent_et_lecture(tmp_path, conn):
    assert load_event_monsters(tmp_path / "absent.yaml") is None
    import_event_monsters(conn, None, "mh4u", Report())
    path = tmp_path / "e.yaml"
    path.write_text("source: s\nranks:\n  G: [106]\n", encoding="utf-8")
    assert load_event_monsters(path) == EventMonsters(ranks={"G": [106]}, source="s")
