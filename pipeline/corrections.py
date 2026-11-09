"""Corrections manuelles versionnées (pipeline/corrections/<jeu>.yaml)."""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report


@dataclass(frozen=True)
class Fix:
    table: str
    id: str
    field: str
    value: object
    comment: str


@dataclass
class Corrections:
    missing_fr_allowed: set[str] = field(default_factory=set)
    fixes: list[Fix] = field(default_factory=list)


def load_corrections(path: Path) -> Corrections:
    path = Path(path)
    if not path.exists():
        return Corrections()
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Corrections(
        missing_fr_allowed=set(raw.get("missing_fr_allowed") or []),
        fixes=[Fix(f["table"], f["id"], f["field"], f["value"], f.get("comment", "")) for f in raw.get("fixes") or []],
    )


def _tables(conn: sqlite3.Connection) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}


def apply_corrections(conn: sqlite3.Connection, corrections: Corrections, report: Report) -> None:
    tables = _tables(conn)
    for fix in corrections.fixes:
        where = f"{fix.table}.{fix.field} ({fix.id})"
        if fix.table not in tables:
            report.error(f"Correction invalide, table inconnue : {where}")
            continue
        columns = _columns(conn, fix.table)
        if "id" not in columns or fix.field not in columns or fix.field == "id":
            report.error(f"Correction invalide, colonne inconnue ou table sans identifiant : {where}")
            continue
        value = json.dumps(fix.value, ensure_ascii=False) if isinstance(fix.value, (dict, list)) else fix.value
        cursor = conn.execute(f'UPDATE {fix.table} SET "{fix.field}" = ? WHERE id = ?', (value, fix.id))
        if cursor.rowcount == 0:
            report.error(f"Correction orpheline, entité introuvable : {where}")
            continue
        conn.execute(
            "INSERT OR REPLACE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'manual', ?)",
            (fix.table, fix.id, f"{fix.field}: {fix.comment}"),
        )
    conn.commit()
