"""Défense de quête : pipeline/rules/<jeu>-quest-mods.yaml → quest_monster_mods (multiplicateurs d'un monstre dans une quête)."""
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

DEFENSE_MIN = 0.1
DEFENSE_MAX = 2.0
ENTRY_KEYS = {"quest", "monster", "defense", "hp", "attack", "estimate", "source", "source_en"}


@dataclass
class QuestMods:
    entries: list = field(default_factory=list)


def load_quest_mods(path: Path) -> QuestMods | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return QuestMods(entries=list(raw.get("quest_mods") or []))


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _entry_errors(entry: dict, game: str, quests: set, monsters: set, pairs: set) -> list[str]:
    qid, mid = f"{game}:quest:{entry.get('quest')}", f"{game}:monster:{entry.get('monster')}"
    errors: list[str] = []
    unknown = sorted(set(entry) - ENTRY_KEYS)
    if unknown:
        errors.append(f"clé inconnue {unknown}")
    if not _is_int(entry.get("quest")) or qid not in quests:
        errors.append(f"quête inconnue « {entry.get('quest')} »")
    if not _is_int(entry.get("monster")) or mid not in monsters:
        errors.append(f"monstre inconnu « {entry.get('monster')} »")
    if not errors and (qid, mid) not in pairs:
        errors.append("ce monstre n'est pas dans cette quête (couple absent de quest_monsters)")
    defense = entry.get("defense")
    if not _num(defense) or not DEFENSE_MIN <= defense <= DEFENSE_MAX:
        errors.append(f"défense invalide « {defense} » (nombre de {DEFENSE_MIN} à {DEFENSE_MAX})")
    hp = entry.get("hp")
    if hp is not None and (not _is_int(hp) or hp < 1):
        errors.append(f"vie invalide « {hp} » (entier ≥ 1)")
    attack = entry.get("attack")
    if attack is not None and (not _num(attack) or attack <= 0):
        errors.append(f"attaque invalide « {attack} » (nombre > 0)")
    if "estimate" in entry and not isinstance(entry["estimate"], bool):
        errors.append("estimate doit valoir true ou false")
    if not (isinstance(entry.get("source"), str) and entry["source"].strip()):
        errors.append("sans source")
    return errors


def import_quest_mods(conn: sqlite3.Connection, mods: QuestMods | None, game: str, report: Report) -> None:
    """Contrôle chaque entrée (erreur bloquante) et écrit les entrées valides dans quest_monster_mods."""
    if mods is None:
        return
    quests = {r[0] for r in conn.execute("SELECT id FROM quests")}
    monsters = {r[0] for r in conn.execute("SELECT id FROM monsters")}
    pairs = set(conn.execute("SELECT quest_id, monster_id FROM quest_monsters").fetchall())
    seen: set = set()
    for i, entry in enumerate(mods.entries, 1):
        if not isinstance(entry, dict):
            report.error(f"Défense de quête : entrée n° {i} invalide")
            continue
        key = (f"{game}:quest:{entry.get('quest')}", f"{game}:monster:{entry.get('monster')}")
        where = f"quête {entry.get('quest')}, monstre {entry.get('monster')}"
        errors = _entry_errors(entry, game, quests, monsters, pairs)
        if key in seen:
            errors.append("en double")
        seen.add(key)
        if errors:
            for message in errors:
                report.error(f"Défense de quête : {where} : {message}")
            continue
        source_en = entry.get("source_en")
        source_en = source_en.strip() if isinstance(source_en, str) else ""
        if not source_en:
            report.warn(f"Défense de quête : {where} : source_en manquante", "Anglais manquant")
        conn.execute(
            "INSERT INTO quest_monster_mods (quest_id, monster_id, defense, hp, attack, estimate, source, source_en) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            (key[0], key[1], float(entry["defense"]), entry.get("hp"),
             None if entry.get("attack") is None else float(entry["attack"]),
             1 if entry.get("estimate") else 0, entry["source"].strip(), source_en))
    conn.commit()
