import sqlite3
from pathlib import Path

import pytest

from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.names import FrNames
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.kiranico.parse import QuestRow
from pipeline.report import Report
from pipeline.schema import create_schema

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
    return FrNames(
        monsters={"rathalos": "Rathalos"},
        items={"rathalos shard": "Éclat Rathalos", "iron ore": "Minerai de fer (K)"},
        weapons={
            ("charge_blade", "elite blade"): {"fr": "Lame garde d'élite", "attack": 252, "rarity": 1},
            ("charge_blade", "elite blade+"): {"fr": "Lame garde d'élite +", "attack": 324, "rarity": 2},
        },
        quests=[
            QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point"),
            QuestRow("guilde", 8, "Seigneur du ciel", "Chasser un Rathalos"),
            QuestRow("evenement", 10, None, None),
            QuestRow("evenement", 10, None, None),
        ],
        monster_pages={"rathalos": "rathalos"},
    )


def _k(item_id, name, pct, rank_id, method_id, label, qty=1):
    return {"id": item_id, "local_name": name,
            "pivot": {"item_id": item_id, "quantity": qty, "percentage": pct, "rank_id": rank_id,
                      "monsteritemmethod_id": method_id, "monsteritemmethod": {"id": method_id, "local_name": label}}}


@pytest.fixture
def kiranico_monsters() -> list[dict]:
    return [{"id": 72, "local_name": "Rathalos", "items": [
        _k(1, "Éclat Rathalos", 38, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 62, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 48, 3, 124, "Dépecer queue"),
        _k(1, "Éclat Rathalos", 52, 3, 124, "Dépecer queue"),
        _k(3, "Minerai de fer (K)", 60, 3, 48, "Blesser tête", qty=2),
    ]}]


def _r(item_id, name, pct, type_, qty=1, quest_id=2):
    return {"id": item_id, "local_name": name,
            "pivot": {"quest_id": quest_id, "item_id": item_id, "quantity": qty, "percentage": pct, "type": type_}}


@pytest.fixture
def kiranico_quests() -> dict[int, dict | None]:
    return {
        1: None,  # page non identifiable → repli GHS
        2: {"id": 2, "monsters": [], "items": [
            _r(1, "Éclat Rathalos", 100, "A"), _r(2, "Fouet Rathalos", 20, "A"),
            _r(3, "Minerai de fer (K)", 80, "C", qty=2), _r(1, "Éclat Rathalos", 100, "C"),
        ]},
        3: {"id": 3, "monsters": [], "items": []},
    }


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
