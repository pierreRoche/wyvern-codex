import sqlite3
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / "data" / "mh4u.game.db"
GOLDEN = yaml.safe_load((Path(__file__).parent / "golden" / "mh4u.yaml").read_text(encoding="utf-8"))
CORRECTIONS = yaml.safe_load((ROOT / "pipeline" / "corrections" / "mh4u.yaml").read_text(encoding="utf-8"))

pytestmark = [pytest.mark.real, pytest.mark.skipif(not DB.exists(), reason="data/mh4u.game.db non générée")]


@pytest.fixture(scope="module")
def db():
    conn = sqlite3.connect(DB)
    yield conn
    conn.close()


def one(db, sql, *args):
    row = db.execute(sql, args).fetchone()
    assert row is not None, f"aucune ligne pour {args}"
    return row


@pytest.mark.parametrize("g", GOLDEN["drops"], ids=lambda g: f"{g['monster_en']}-{g['condition']}")
def test_drops(db, g):
    (pct,) = one(db, "SELECT d.percentage FROM monster_drops d JOIN monsters m ON m.id = d.monster_id "
                     "JOIN items i ON i.id = d.item_id WHERE m.name_en = ? AND d.rank = ? AND d.condition = ? "
                     "AND i.name_en = ?", g["monster_en"], g["rank"], g["condition"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["hitzones"], ids=lambda g: f"{g['monster_en']}-{g['field']}")
def test_hitzones(db, g):
    (value,) = one(db, f"SELECT h.{g['field']} FROM monster_hitzones h JOIN monsters m ON m.id = h.monster_id "
                       "WHERE m.name_en = ? AND h.part_en = 'Head' AND h.state = 'normal'", g["monster_en"])
    assert value == g["value"]


@pytest.mark.parametrize("g", GOLDEN["weapon_parents"], ids=lambda g: g["weapon_en"])
def test_weapon_parents(db, g):
    (parent,) = one(db, "SELECT p.name_en FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.name_en = ?",
                    g["weapon_en"])
    assert parent == g["parent_en"]


@pytest.mark.parametrize("g", GOLDEN["quests"], ids=lambda g: g["name_en"])
def test_quests(db, g):
    hub, category, rank, stars, name_fr = one(
        db, "SELECT hub, category, rank, stars, name_fr FROM quests WHERE name_en = ?", g["name_en"])
    assert (hub, category, rank, stars) == (g["hub"], g["category"], g["rank"], g["stars"])
    if "name_fr" in g:
        assert name_fr == g["name_fr"]


@pytest.mark.parametrize("g", GOLDEN["quest_rewards"], ids=lambda g: g["quest_en"])
def test_quest_rewards(db, g):
    (pct,) = one(db, "SELECT r.percentage FROM quest_rewards r JOIN quests q ON q.id = r.quest_id "
                     "JOIN items i ON i.id = r.item_id WHERE q.name_en = ? AND r.slot = ? AND i.name_en = ?",
                 g["quest_en"], g["slot"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["names_fr"], ids=lambda g: g["name_en"])
def test_names_fr(db, g):
    (name_fr,) = one(db, f"SELECT name_fr FROM {g['table']} WHERE name_en = ?", g["name_en"])
    assert name_fr == g["name_fr"]


@pytest.mark.parametrize("table, expected", [
    ("monsters", 106), ("quests", 569), ("weapons", 2324), ("armor", 3087), ("decorations", 289),
    ("items", 7324), ("monster_drops", 4336), ("quest_rewards", 10300), ("monster_hitzones", 986),
])
def test_coverage_matches_source(db, table, expected):
    assert db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == expected


def test_no_empty_french_name(db):
    # Aucune exception hors quêtes : toutes les lignes doivent avoir un nom FR.
    for table in ("items", "monsters", "weapons", "skills", "armor", "decorations", "locations"):
        assert db.execute(f"SELECT COUNT(*) FROM {table} WHERE COALESCE(TRIM(name_fr), '') = ''").fetchone()[0] == 0
    # Quêtes : seules celles déclarées dans missing_fr_allowed (corrections) peuvent être sans nom FR.
    empty_fr = {row[0] for row in db.execute("SELECT id FROM quests WHERE COALESCE(TRIM(name_fr), '') = ''")}
    assert empty_fr == set(CORRECTIONS["missing_fr_allowed"])


def test_only_nameless_event_quests_lack_names(db):
    assert db.execute("SELECT COUNT(*) FROM quests WHERE COALESCE(TRIM(name_en), '') = ''").fetchone()[0] == 60
    assert db.execute("SELECT COUNT(*) FROM quests WHERE COALESCE(TRIM(name_en), '') = '' "
                      "AND hub <> 'event'").fetchone()[0] == 0


def test_meta(db):
    meta = dict(db.execute("SELECT key, value FROM meta"))
    assert meta["game"] == "mh4u" and meta["schema_version"] == "1"


def test_no_non_numeric_cells_in_numeric_columns(db):
    bad = []
    tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    for table in tables:
        for _, column, decl, *_ in db.execute(f'PRAGMA table_info("{table}")').fetchall():
            if decl.upper() in ("INTEGER", "REAL"):
                (n,) = db.execute(f'SELECT COUNT(*) FROM "{table}" WHERE typeof("{column}") NOT IN '
                                  "('integer', 'real', 'null')").fetchone()
                if n:
                    bad.append(f"{table}.{column}: {n}")
    assert bad == []
