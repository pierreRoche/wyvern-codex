import sqlite3
from pathlib import Path

import pytest

from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.names import FrNames
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report
from pipeline.schema import create_schema
from pipeline.tests.fixture_data import make_fr_names, make_kiranico_monsters, make_kiranico_quests

PIPELINE_DIR = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def maps() -> Mh4uMappings:
    return Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")


@pytest.fixture
def ghs_conn():
    conn = sqlite3.connect(":memory:")
    conn.executescript((FIXTURES / "ghs_mini.sql").read_text(encoding="utf-8"))
    yield conn
    conn.close()


@pytest.fixture
def fr_names() -> FrNames:
    return make_fr_names()


@pytest.fixture
def kiranico_monsters() -> list[dict]:
    return make_kiranico_monsters()


@pytest.fixture
def kiranico_quests() -> dict[int, dict | None]:
    return make_kiranico_quests()


@pytest.fixture
def loaded(ghs_conn, fr_names, maps, kiranico_monsters, kiranico_quests):
    """Base au schéma commun remplie depuis la mini base GHS : (conn, report)."""
    out = sqlite3.connect(":memory:")
    create_schema(out)
    report = Report()
    load_ghs(ghs_conn, out, fr_names, maps, report)
    load_quest_rewards(out, kiranico_quests, ghs_conn, maps, report)
    load_kiranico_drops(out, kiranico_monsters, maps, report)
    compute_drop_ranks(out, report)
    yield out, report
    out.close()
