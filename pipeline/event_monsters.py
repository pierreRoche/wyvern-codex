"""Monstres d'événement : pipeline/rules/<jeu>-event-monsters.yaml → monsters.extra.event_only_ranks.

GHS ne contient pas toutes les quêtes d'événement ; cette liste dit à quels rangs un monstre ne s'affronte que par événement.
"""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

KEY = "event_only_ranks"


@dataclass
class EventMonsters:
    ranks: dict = field(default_factory=dict)
    source: str = ""


def load_event_monsters(path: Path) -> EventMonsters | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return EventMonsters(ranks=dict(raw.get("ranks") or {}), source=str(raw.get("source") or ""))


def import_event_monsters(conn: sqlite3.Connection, rules: EventMonsters | None, game: str, report: Report) -> None:
    if rules is None:
        return
    if not rules.source.strip():
        report.error("Monstres d'événement : règle sans source")
    drops = set(conn.execute("SELECT DISTINCT monster_id, rank FROM monster_drops"))
    normal = set(conn.execute("SELECT DISTINCT qm.monster_id, qm.drop_rank FROM quest_monsters qm "
                              "JOIN quests q ON q.id = qm.quest_id WHERE q.hub <> 'event'"))
    marked: dict[str, list[str]] = {}
    for rank, numbers in rules.ranks.items():
        for n in numbers or []:
            mid = f"{game}:monster:{n}"
            if (mid, rank) not in drops:
                report.error(f"Monstres d'événement : « {n} » n'a pas de butin au rang {rank}")
            elif (mid, rank) in normal:
                report.error(f"Monstres d'événement : « {n} » a une quête normale au rang {rank}")
            else:
                marked.setdefault(mid, []).append(rank)
    for mid, ranks in sorted(marked.items()):
        (raw,) = conn.execute("SELECT extra FROM monsters WHERE id = ?", (mid,)).fetchone()
        extra = json.loads(raw) if raw else {}
        extra[KEY] = sorted(ranks)
        conn.execute("UPDATE monsters SET extra = ? WHERE id = ?", (json.dumps(extra, ensure_ascii=False, sort_keys=True), mid))
    report.note(f"Monstres affrontés seulement par événement à un rang : {len(marked)}")
    conn.commit()
