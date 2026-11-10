import sqlite3

from pipeline.__main__ import main
from pipeline.fixture_db import build_fixture_db


def test_build_fixture_db(tmp_path):
    out = tmp_path / "t.db"
    build_fixture_db(out)
    conn = sqlite3.connect(out)
    assert conn.execute("SELECT value FROM meta WHERE key = 'schema_version'").fetchone()[0] == "3"
    assert conn.execute("SELECT name_fr FROM monsters WHERE id = 'mh4u:monster:72'").fetchone()[0] == "Rathalos"
    assert conn.execute("SELECT jp_only FROM weapons WHERE id = 'mh4u:weapon:7000'").fetchone()[0] == 1
    assert conn.execute("SELECT not_in_fr FROM quests WHERE id = 'mh4u:quest:3'").fetchone()[0] == 1
    conn.close()


def test_commande_build_fixture(tmp_path):
    out = tmp_path / "c.db"
    assert main(["build-fixture", str(out)]) == 0
    assert out.exists()
