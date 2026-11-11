import sqlite3

import pytest

from pipeline.importers.mh4u.armor_sets import (
    KIRANICO_ARMOR_OFFSET, load_armor_sets, parse_armor_set_ids, rank_of_rarity, set_name_en, set_name_fr,
)
from pipeline.report import Report
from pipeline.schema import create_schema

HTML = """
<a target="_blank" href="https://kiranico.com/fr/mh4u/armure?a=1,2"> Créateur d'armure </a>
<a href="https://kiranico.com/fr/mh4u/armure/tete/heaume-rathalos">Heaume Rathalos</a>
<a target="_blank" href="https://kiranico.com/fr/mh4u/armure?a=3"> Créateur d'armure </a>
"""


def test_lecture_des_blocs():
    assert parse_armor_set_ids(HTML) == [[1, 2], [3]]
    assert KIRANICO_ARMOR_OFFSET == 1913


def test_noms_de_set():
    assert set_name_fr(["Heaume Rathalos", "Cotte Rathalos", "Grèves Rathalos"]) == "Rathalos"
    assert set_name_fr(["Casque de cuir", "Veste de cuir"]) == "Cuir"
    assert set_name_fr(["Casque Rathalos X", "Cotte Rathalos X"]) == "Rathalos X"
    assert set_name_fr(["Seul"]) == "Seul"
    assert set_name_fr(["Abc", "Def"]) == "Abc"
    assert set_name_en(["Rathalos Helm", "Rathalos Mail"]) == "Rathalos"
    assert set_name_en(["Leather Headgear"]) == "Leather Headgear"


def test_rang_selon_rarete():
    assert [rank_of_rarity(r) for r in (1, 3, 4, 7, 8, 10, None)] == ["LR", "LR", "HR", "HR", "G", "G", "LR"]


@pytest.fixture
def conn():
    c = sqlite3.connect(":memory:")
    create_schema(c)
    pieces = [
        (1914, "Heaume Rathalos", "Rathalos Helm", "Head", 3, "Blade"),
        (1915, "Cotte Rathalos", "Rathalos Mail", "Body", 3, "Blade"),
        (1916, "Calot Gore", "Gore Cap", "Head", 5, "Gunner"),
    ]
    for n, fr, en, slot, rarity, hunter in pieces:
        c.execute("INSERT INTO armor (id, name_fr, name_en, slot, rarity, gender, hunter_type) VALUES (?, ?, ?, ?, ?, 'Both', ?)",
                  (f"mh4u:armor:{n}", fr, en, slot, rarity, hunter))
    yield c
    c.close()


def test_rattachement(conn):
    report = Report()
    load_armor_sets(conn, HTML, report)
    sets = conn.execute("SELECT id, name_fr, name_en, rank, hunter_type, rarity FROM armor_sets ORDER BY id").fetchall()
    assert sets == [("mh4u:armor_set:1", "Rathalos", "Rathalos", "LR", "Blade", 3),
                    ("mh4u:armor_set:3", "Calot Gore", "Gore Cap", "HR", "Gunner", 5)]
    assert conn.execute("SELECT set_id FROM armor WHERE id = 'mh4u:armor:1915'").fetchone()[0] == "mh4u:armor_set:1"
    assert report.errors == []


def test_piece_absente_et_type_mixte(conn):
    conn.execute("UPDATE armor SET hunter_type = 'Gunner' WHERE id = 'mh4u:armor:1915'")
    report = Report()
    load_armor_sets(conn, HTML + '<a href="https://kiranico.com/fr/mh4u/armure?a=999">x</a>', report)
    assert any("mh4u:armor_set:1" in e and "type" in e for e in report.errors)
    assert any("999" in w for w in report.warnings)


def test_pieces_sans_set_signalees(conn):
    report = Report()
    load_armor_sets(conn, '<a href="https://kiranico.com/fr/mh4u/armure?a=1">x</a>', report)
    assert any("sans set" in w and "mh4u:armor:1916" in w for w in report.warnings)
