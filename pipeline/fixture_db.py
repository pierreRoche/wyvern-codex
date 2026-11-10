"""Petite base de jeu de test (schéma réel) pour les tests de l'appli : python -m pipeline build-fixture <chemin>."""
import sqlite3
from pathlib import Path

from pipeline.build import write_atomic, write_meta
from pipeline.importers.mh4u.drops import compute_drop_ranks, load_kiranico_drops
from pipeline.importers.mh4u.ghs import load_ghs
from pipeline.importers.mh4u.mappings import Mh4uMappings
from pipeline.importers.mh4u.rewards import load_quest_rewards
from pipeline.report import Report
from pipeline.rules import load_rules, validate_rules, write_rules
from pipeline.schema import create_schema
from pipeline.tests.fixture_data import make_fr_names, make_kiranico_monsters, make_kiranico_quests

PIPELINE_DIR = Path(__file__).resolve().parent


# Cas utiles aux tests de l'appli (sous-projet 1), ajoutés après l'import pour ne pas modifier les
# données partagées avec les tests du pipeline.
_DROP = ("INSERT INTO monster_drops (id, monster_id, rank, condition, condition_fr, condition_kind, item_id, "
         "percentage, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
APP_DROPS = [
    ("mh4u:drop:72:G:3:1:1:doublon", "mh4u:monster:72", "G", "body_carve", "Dépecer", "carve", "mh4u:item:1", 5, 1),
    ("mh4u:drop:72:G:36:1:1", "mh4u:monster:72", "G", "capture", "Capturer", "capture", "mh4u:item:1", 10, 1),
    ("mh4u:drop:72:HR:3:2:1", "mh4u:monster:72", "HR", "body_carve", "Dépecer", "carve", "mh4u:item:2", 30, 1),
    ("mh4u:drop:900:G:3:1:1", "mh4u:monster:900", "G", "body_carve", "Dépecer", "carve", "mh4u:item:1", 4, 1),
    ("mh4u:drop:1:LR:3:3:1", "mh4u:monster:1", "LR", "body_carve", "Dépecer", "carve", "mh4u:item:3", 30, 1),
    ("mh4u:drop:72:HR:3:2:2", "mh4u:monster:72", "HR", "body_carve", "Dépecer", "carve", "mh4u:item:2", 10, 2),
]
APP_STATEMENTS = [
    "INSERT INTO monsters (id, name_fr, name_en, size, body_carves) VALUES "
    "('mh4u:monster:900', 'Fatalis', 'Fatalis', 'large', 4)",
    "INSERT INTO monster_weakness (id, monster_id, state, state_fr, fire, water, thunder, ice, dragon, poison, "
    "paralysis, sleep, pitfall_trap, shock_trap, flash_bomb, sonic_bomb, dung_bomb, meat) VALUES "
    "('mh4u:weakness:900', 'mh4u:monster:72', 'enraged', 'Enragé', 0, 3, 3, 1, 3, 2, 2, 2, 1, 1, 1, 0, 1, 1)",
    "INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_fr, goal_en, "
    "sub_goal_en, time_limit, fee, reward_z, hrp, sub_reward_z, sub_hrp, extra, not_in_fr) VALUES "
    "('mh4u:quest:5', 'Le dragon noir', 'Black Dragon', 'caravan', 'normal', 'HR', 10, 'mh4u:location:1', "
    "'Chasser un Fatalis', 'Hunt a Fatalis', NULL, 50, 0, 0, 0, NULL, NULL, '{}', 0)",
    "INSERT INTO quest_monsters (quest_id, monster_id, quantity, unstable, drop_rank) VALUES "
    "('mh4u:quest:5', 'mh4u:monster:900', 1, 0, 'G'), ('mh4u:quest:5', 'mh4u:monster:72', 1, 1, 'G'), "
    "('mh4u:quest:1', 'mh4u:monster:1', 1, 0, 'LR')",
    "INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) VALUES "
    "('mh4u:qreward:1:sub:1:1:100:appli', 'mh4u:quest:1', 'sub', 'mh4u:item:1', 100, 1)",
    "INSERT INTO gathering_points (id, location_id, area_fr, area_en, kind, kind_fr, rank, item_id, percentage, "
    "quantity) VALUES ('mh4u:gathering:900', 'mh4u:location:1', 'Zone 3', 'Area 3', 'mine', 'Minage', 'HR', "
    "'mh4u:item:1', 10, 1)",
    "INSERT INTO weapons (id, name_fr, name_en, weapon_type, attack, affinity, elements, sharpness, extra) VALUES "
    "('mh4u:weapon:9000', 'Lames jumelles test', 'Twin test', 'dual_blades', 280, -10, "
    "'[{\"type\": \"fire\", \"value\": 200, \"awaken\": false}, {\"type\": \"ice\", \"value\": 200, \"awaken\": false}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{}'), "
    "('mh4u:weapon:9001', 'Volto test', 'Blade test', 'charge_blade', 720, 10, "
    "'[{\"type\": \"ice\", \"value\": 300, \"awaken\": true}]', "
    "'{\"base\": [5, 5, 5, 5, 5, 0, 0], \"plus1\": [5, 5, 5, 5, 5, 5, 0]}', '{\"phial\": \"Element\"}')",
    "INSERT INTO gathering_points (id, location_id, area_fr, area_en, kind, kind_fr, rank, item_id, percentage, "
    "quantity) VALUES "
    "('mh4u:gathering:902', 'mh4u:location:1', 'Zone 5', 'Area 5', 'mine', 'Minage', 'LR', 'mh4u:item:3', 60, 1), "
    "('mh4u:gathering:903', 'mh4u:location:1', 'Zone 5', 'Area 5', 'mine', 'Minage', 'LR', 'mh4u:item:3', 70, 1), "
    "('mh4u:gathering:904', 'mh4u:location:2', 'Zone 1', 'Area 1', 'mine', 'Minage', 'G', 'mh4u:item:2', 0, 1)",
]


def add_app_cases(conn: sqlite3.Connection) -> None:
    for statement in APP_STATEMENTS:
        conn.execute(statement)
    conn.executemany(_DROP, APP_DROPS)
    conn.commit()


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
    add_app_cases(conn)
    rules = load_rules(PIPELINE_DIR / "tests" / "fixtures" / "rules_mini.yaml")
    validate_rules(rules, conn, report)
    write_rules(conn, rules, "mh4u")
    if report.errors:
        raise ValueError(f"Base de test invalide : {report.errors}")
    write_meta(conn, "mh4u", {"fixture": "ghs_mini"})
    write_atomic(conn, Path(out))
