import json
import sqlite3

import pytest

from pipeline.random_quests import RandomQuests, import_random_quests, load_random_quests
from pipeline.report import Report
from pipeline.schema import create_schema


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO locations (id, name_fr, name_en) VALUES ('mh4u:location:1', 'Forêt', 'Forest')")
    for n, hub, extra in ((1, "guild", "{}"), (2, "guild", '{"autre": 1}'), (3, "event", "{}"), (4, "caravan", "{}"), (5, "guild", "{}")):
        c.execute("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en, extra) "
                  "VALUES (?1, 'Q', 'Q', ?2, 'normal', 'HR', 7, 'mh4u:location:1', 'Hunt', ?3)", (f"mh4u:quest:{n}", hub, extra))
    for n in (97, 72):
        c.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES (?1, 'M', 'M', 'large')", (f"mh4u:monster:{n}",))
    c.executemany("INSERT INTO quest_monsters (quest_id, monster_id, unstable) VALUES (?, ?, ?)", [
        ("mh4u:quest:1", "mh4u:monster:97", 0),  # cible
        ("mh4u:quest:2", "mh4u:monster:97", 0),  # cible, extra existant conservé
        ("mh4u:quest:3", "mh4u:monster:97", 0),  # évènement : jamais
        ("mh4u:quest:4", "mh4u:monster:97", 1),  # intrus seulement : non
        ("mh4u:quest:4", "mh4u:monster:72", 0),
    ])
    yield c
    c.close()


def marked(conn) -> dict[str, dict]:
    return {qid: json.loads(extra) for qid, extra in conn.execute("SELECT id, extra FROM quests ORDER BY id")
            if json.loads(extra).get("random_appearance")}


def test_cibles_hors_intrus_et_hors_evenement_plus_ajouts(conn):
    report = Report()
    import_random_quests(conn, RandomQuests(monsters=[97], quests=[5], source="joueur"), "mh4u", report)
    assert report.errors == []
    got = marked(conn)
    assert sorted(got) == ["mh4u:quest:1", "mh4u:quest:2", "mh4u:quest:5"]
    assert got["mh4u:quest:2"] == {"autre": 1, "random_appearance": True}


def test_erreurs_monstre_quete_source(conn):
    report = Report()
    import_random_quests(conn, RandomQuests(monsters=[999, "x"], quests=[42], source=""), "mh4u", report)
    assert len(report.errors) == 4
    assert marked(conn) == {}


def test_fichier_absent_et_lecture(tmp_path, conn):
    assert load_random_quests(tmp_path / "absent.yaml") is None
    import_random_quests(conn, None, "mh4u", Report())
    assert marked(conn) == {}
    path = tmp_path / "r.yaml"
    path.write_text("source: s\nmonsters: [97]\n", encoding="utf-8")
    assert load_random_quests(path) == RandomQuests(monsters=[97], quests=[], source="s")
