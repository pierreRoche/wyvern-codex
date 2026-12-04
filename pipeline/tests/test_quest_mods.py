import sqlite3

import pytest

from pipeline.quest_mods import QuestMods, import_quest_mods, load_quest_mods
from pipeline.report import Report
from pipeline.schema import create_schema


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    c.execute("INSERT INTO locations (id, name_fr, name_en) VALUES ('mh4u:location:1', 'Forêt', 'Forest')")
    for n in (1, 2):
        c.execute("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
                  "VALUES (?1, 'Q', 'Q', 'guild', 'normal', 'G', 8, 'mh4u:location:1', 'Hunt')", (f"mh4u:quest:{n}",))
    for n in (72, 51):
        c.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES (?1, 'M', 'M', 'large')", (f"mh4u:monster:{n}",))
    c.execute("INSERT INTO quest_monsters (quest_id, monster_id) VALUES ('mh4u:quest:1', 'mh4u:monster:72'), "
              "('mh4u:quest:1', 'mh4u:monster:51'), ('mh4u:quest:2', 'mh4u:monster:72')")
    yield c
    c.close()


def run(conn, entries) -> list[str]:
    report = Report()
    import_quest_mods(conn, QuestMods(entries=entries), "mh4u", report)
    return report.errors


def test_fichier_absent(tmp_path, conn):
    assert load_quest_mods(tmp_path / "absent.yaml") is None
    report = Report()
    import_quest_mods(conn, None, "mh4u", report)
    assert report.errors == [] and conn.execute("SELECT COUNT(*) FROM quest_monster_mods").fetchone()[0] == 0


def test_lecture_du_yaml(tmp_path):
    path = tmp_path / "m.yaml"
    path.write_text("quest_mods:\n  - {quest: 1, monster: 72, defense: 0.7, source: \"s\"}\n", encoding="utf-8")
    assert load_quest_mods(path).entries == [{"quest": 1, "monster": 72, "defense": 0.7, "source": "s"}]


def test_import(conn):
    assert run(conn, [
        {"quest": 1, "monster": 72, "defense": 0.7, "hp": 5000, "attack": 1.5, "source": "https://exemple/q1",
         "source_en": "https://exemple/q1/en"},
        {"quest": 2, "monster": 72, "defense": 1, "source": "s", "estimate": True},
    ]) == []
    assert conn.execute("SELECT quest_id, monster_id, defense, hp, attack, estimate, source FROM quest_monster_mods "
                        "ORDER BY quest_id").fetchall() == [
        ("mh4u:quest:1", "mh4u:monster:72", 0.7, 5000, 1.5, 0, "https://exemple/q1"),
        ("mh4u:quest:2", "mh4u:monster:72", 1.0, None, None, 1, "s"),
    ]
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []


def test_references_inconnues_et_couple_absent(conn):
    errors = run(conn, [
        {"quest": 9, "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 1, "monster": 9, "defense": 0.7, "source": "s"},
        {"quest": "1", "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 2, "monster": 51, "defense": 0.7, "source": "s"},
    ])
    assert any("quête 9, monstre 72 : quête inconnue « 9 »" in e for e in errors)
    assert any("quête 1, monstre 9 : monstre inconnu « 9 »" in e for e in errors)
    assert any("quête 1, monstre 72 : quête inconnue « 1 »" in e for e in errors)
    assert any("quête 2, monstre 51 : ce monstre n'est pas dans cette quête" in e for e in errors)
    assert conn.execute("SELECT COUNT(*) FROM quest_monster_mods").fetchone()[0] == 0


def test_valeurs_invalides_source_et_doublon(conn):
    errors = run(conn, [
        {"quest": 1, "monster": 72, "defense": 0.7, "source": "s"},
        {"quest": 1, "monster": 72, "defense": 0.8, "source": "s"},
        {"quest": 1, "monster": 51, "defense": 2.5, "hp": 0, "attack": -1, "estimate": "oui", "source": " ", "note": "x"},
        {"quest": 2, "monster": 72, "defense": "0,7", "source": "s"},
        "pas un dictionnaire",
    ])
    assert any("quête 1, monstre 72 : en double" in e for e in errors)
    assert any("défense invalide « 2.5 »" in e for e in errors)
    assert any("vie invalide « 0 »" in e for e in errors)
    assert any("attaque invalide « -1 »" in e for e in errors)
    assert any("estimate doit valoir true ou false" in e for e in errors)
    assert any("quête 1, monstre 51 : sans source" in e for e in errors)
    assert any("clé inconnue ['note']" in e for e in errors)
    assert any("quête 2, monstre 72 : défense invalide « 0,7 »" in e for e in errors)
    assert any("entrée n° 5 invalide" in e for e in errors)
    assert conn.execute("SELECT quest_id, monster_id, defense FROM quest_monster_mods").fetchall() == [
        ("mh4u:quest:1", "mh4u:monster:72", 0.7)]


def test_source_en_ecrite_ou_avertissement(conn):
    report = Report()
    import_quest_mods(conn, QuestMods(entries=[
        {"quest": 1, "monster": 72, "defense": 0.7, "source": "s", "source_en": " s EN "},
        {"quest": 2, "monster": 72, "defense": 0.8, "source": "s"},
    ]), "mh4u", report)
    assert report.errors == []
    assert conn.execute("SELECT quest_id, source_en FROM quest_monster_mods ORDER BY quest_id").fetchall() == [
        ("mh4u:quest:1", "s EN"), ("mh4u:quest:2", "")]
    assert report.warning_categories == ["Anglais manquant"]
    assert "quête 2, monstre 72" in report.warnings[0]
