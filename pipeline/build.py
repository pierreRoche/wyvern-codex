"""Étapes communes du build : corrections, validation, écriture."""
import datetime
import json
import os
import sqlite3
from pathlib import Path

from pipeline.canteen import import_canteen, load_canteen
from pipeline.corrections import apply_corrections, load_corrections
from pipeline.event_monsters import import_event_monsters, load_event_monsters
from pipeline.random_quests import import_random_quests, load_random_quests
from pipeline.quest_mods import import_quest_mods, load_quest_mods
from pipeline.report import Report
from pipeline.rules import load_rules, validate_rules, write_rules
from pipeline.schema import SCHEMA_VERSION, create_schema
from pipeline.unlocks import import_unlocks, load_unlocks
from pipeline.validate import validate

ROW_COUNT_TABLES = ("items", "monsters", "monster_hitzones", "monster_drops", "quests", "quest_rewards", "weapons",
                    "weapon_recipes", "skills", "armor", "decorations", "gathering_points")


def write_meta(conn: sqlite3.Connection, game: str, source_versions: dict[str, str],
               now: datetime.datetime | None = None) -> None:
    now = now or datetime.datetime.now(datetime.timezone.utc)
    counts = {t: conn.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ROW_COUNT_TABLES}
    rows = {
        "game": game,
        "schema_version": str(SCHEMA_VERSION),
        "built_at": now.isoformat(timespec="seconds"),
        "source_versions": json.dumps(source_versions, ensure_ascii=False),
        "row_counts": json.dumps(counts),
    }
    conn.executemany("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)", rows.items())
    conn.commit()


def write_atomic(conn: sqlite3.Connection, target: Path) -> None:
    target = Path(target)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    if tmp.exists():
        tmp.unlink()
    dest = sqlite3.connect(tmp)
    try:
        conn.backup(dest)
    except BaseException:
        dest.close()
        tmp.unlink(missing_ok=True)
        raise
    dest.close()
    try:
        os.replace(tmp, target)
    except PermissionError as exc:
        tmp.unlink(missing_ok=True)
        raise PermissionError(
            f"Impossible de remplacer {target} : fermez l'application qui utilise la base "
            f"puis relancez le build ({exc})") from exc


def build_game(importer, pipeline_dir: Path, data_dir: Path, report: Report) -> Path | None:
    """Construit la base ; le rapport est toujours écrit, même en cas d'exception (consignée comme erreur)."""
    data_dir = Path(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    target = None
    conn = sqlite3.connect(":memory:")
    try:
        try:
            create_schema(conn)
            importer.load(conn, report)
            corrections = load_corrections(Path(pipeline_dir) / "corrections" / f"{importer.game}.yaml")
            apply_corrections(conn, corrections, report)
            rules = load_rules(Path(pipeline_dir) / "rules" / f"{importer.game}.yaml")
            if rules is not None:
                validate_rules(rules, conn, report)
                write_rules(conn, rules, importer.game)
            unlocks = load_unlocks(Path(pipeline_dir) / "rules" / f"{importer.game}-unlocks.yaml")
            import_unlocks(conn, unlocks, importer.game, report)
            canteen = load_canteen(Path(pipeline_dir) / "rules" / f"{importer.game}-cantine.yaml")
            import_canteen(conn, canteen, importer.game, report)
            quest_mods = load_quest_mods(Path(pipeline_dir) / "rules" / f"{importer.game}-quest-mods.yaml")
            import_quest_mods(conn, quest_mods, importer.game, report)
            random_quests = load_random_quests(Path(pipeline_dir) / "rules" / f"{importer.game}-random-quests.yaml")
            import_random_quests(conn, random_quests, importer.game, report)
            event_monsters = load_event_monsters(Path(pipeline_dir) / "rules" / f"{importer.game}-event-monsters.yaml")
            import_event_monsters(conn, event_monsters, importer.game, report)
            validate(conn, corrections.missing_fr_allowed, report,
                     vocabularies=getattr(importer, "vocabularies", dict)())
            if report.ok:
                importer.crosscheck(conn, report)
            conn.commit()
            if report.ok:
                write_meta(conn, importer.game, importer.source_versions())
                target = data_dir / f"{importer.game}.game.db"
                write_atomic(conn, target)
        except Exception as exc:
            report.error(f"Échec du build : {type(exc).__name__}: {exc}")
            target = None
        (data_dir / f"{importer.game}.report.md").write_text(
            report.to_markdown(f"Rapport d'import {importer.game}"), encoding="utf-8")
        return target
    finally:
        conn.close()
