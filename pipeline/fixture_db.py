"""Petite base de jeu de test (schéma réel) pour les tests de l'appli : python -m pipeline build-fixture <chemin>."""
import sqlite3
from pathlib import Path

from pipeline.build import write_atomic, write_meta
from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report
from pipeline.schema import create_schema
from pipeline.tests.fixture_data import make_fr_names, make_kiranico_monsters, make_kiranico_quests

PIPELINE_DIR = Path(__file__).resolve().parent


def build_fixture_db(out: Path) -> None:
    ghs = sqlite3.connect(":memory:")
    ghs.executescript((PIPELINE_DIR / "tests" / "fixtures" / "ghs_mini.sql").read_text(encoding="utf-8"))
    maps = Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")
    conn = sqlite3.connect(":memory:")
    create_schema(conn)
    report = Report()
    load_ghs(ghs, conn, make_fr_names(), maps, report)
    load_quest_rewards(conn, make_kiranico_quests(), ghs, maps, report)
    load_kiranico_drops(conn, make_kiranico_monsters(), maps, report)
    compute_drop_ranks(conn, report)
    if report.errors:
        raise ValueError(f"Base de test invalide : {report.errors}")
    write_meta(conn, "mh4u", {"fixture": "ghs_mini"})
    write_atomic(conn, Path(out))
