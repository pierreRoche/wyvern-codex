"""Quêtes à apparition aléatoire : pipeline/rules/<jeu>-random-quests.yaml → quests.extra.random_appearance.

Aucune source ne liste ces quêtes : la règle par défaut (constat du joueur) marque les quêtes dont une cible (hors intrus)
est l'un des monstres listés, plus les quêtes ajoutées une à une. Les quêtes d'évènement ne sont jamais marquées.
Le joueur peut ensuite marquer ou démarquer une quête dans l'appli.
"""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

KEY = "random_appearance"


@dataclass
class RandomQuests:
    monsters: list = field(default_factory=list)
    quests: list = field(default_factory=list)
    source: str = ""


def load_random_quests(path: Path) -> RandomQuests | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return RandomQuests(monsters=list(raw.get("monsters") or []), quests=list(raw.get("quests") or []),
                        source=str(raw.get("source") or ""))


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def import_random_quests(conn: sqlite3.Connection, rules: RandomQuests | None, game: str, report: Report) -> None:
    if rules is None:
        return
    if not rules.source.strip():
        report.error("Quêtes aléatoires : règle sans source")
    monsters = {r[0] for r in conn.execute("SELECT id FROM monsters")}
    quests = {r[0] for r in conn.execute("SELECT id FROM quests")}
    monster_ids: list[str] = []
    for m in rules.monsters:
        mid = f"{game}:monster:{m}"
        if not _is_int(m) or mid not in monsters:
            report.error(f"Quêtes aléatoires : monstre inconnu « {m} »")
        else:
            monster_ids.append(mid)
    marked: set[str] = set()
    if monster_ids:
        marks = ", ".join("?" for _ in monster_ids)
        marked |= {r[0] for r in conn.execute(
            f"SELECT DISTINCT qm.quest_id FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id "
            f"WHERE qm.unstable = 0 AND q.hub <> 'event' AND qm.monster_id IN ({marks})", monster_ids)}
    for q in rules.quests:
        qid = f"{game}:quest:{q}"
        if not _is_int(q) or qid not in quests:
            report.error(f"Quêtes aléatoires : quête inconnue « {q} »")
        else:
            marked.add(qid)
    for qid in sorted(marked):
        (raw,) = conn.execute("SELECT extra FROM quests WHERE id = ?", (qid,)).fetchone()
        try:
            extra = json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            extra = {}
        extra[KEY] = True
        conn.execute("UPDATE quests SET extra = ? WHERE id = ?", (json.dumps(extra, ensure_ascii=False, sort_keys=True), qid))
    report.note(f"Quêtes à apparition aléatoire (règle par défaut) : {len(marked)}")
    conn.commit()
