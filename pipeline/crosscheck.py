"""Vérification croisée de la base générée avec Kiranico (avertissements uniquement)."""
import hashlib
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

HITZONE_FIELDS = (("cut", "res_cut"), ("impact", "res_impact"), ("shot", "res_shot"), ("fire", "res_fire"),
                  ("water", "res_water"), ("thunder", "res_thunder"), ("ice", "res_ice"), ("dragon", "res_dragon"))


def in_sample(entity_id: str, percent: int = 10) -> bool:
    """Échantillon déterministe : même résultat à chaque build."""
    return int(hashlib.sha1(entity_id.encode("utf-8")).hexdigest(), 16) % 100 < percent


def _plural(n: int, word: str) -> str:
    return f"{n} {word}" + ("s" if n > 1 else "")


def crosscheck_weapons(conn: sqlite3.Connection, kiranico_weapons: dict[tuple[str, str], dict], report: Report,
                       percent: int = 10) -> None:
    checked = diffs = 0
    rows = conn.execute("SELECT id, weapon_type, name_en, attack, rarity FROM weapons ORDER BY id")
    for weapon_id, weapon_type, name_en, attack, rarity in rows:
        if not in_sample(weapon_id, percent):
            continue
        kiranico = kiranico_weapons.get((weapon_type, norm_key(name_en)))
        if kiranico is None:
            report.warn(f"Vérif. croisée : arme absente de Kiranico {weapon_id} « {name_en} »", "Vérification croisée : armes")
            continue
        checked += 1
        for label, ours, theirs in (("attaque", attack, kiranico["attack"]), ("rareté", rarity, kiranico["rarity"])):
            if ours != theirs:
                diffs += 1
                report.warn(f"Divergence {label} {weapon_id} « {name_en} » : GHS {ours} / Kiranico {theirs}", "Vérification croisée : armes")
    report.note(f"Vérif. croisée armes : {checked} comparées, {_plural(diffs, 'divergence')}")


def crosscheck_hitzones(conn: sqlite3.Connection, kiranico_monsters: dict[str, dict], report: Report) -> None:
    """kiranico_monsters : norm_key(nom EN) → objet js_vars['monster'] de la page Kiranico."""
    checked = diffs = 0
    for monster_id, name_en in conn.execute("SELECT id, name_en FROM monsters WHERE size = 'large' ORDER BY id"):
        kiranico = kiranico_monsters.get(norm_key(name_en))
        if kiranico is None:
            report.warn(f"Vérif. croisée : monstre absent de Kiranico {monster_id} « {name_en} »", "Vérification croisée : hitzones")
            continue
        parts: dict[str, dict] = {}
        for body_part in kiranico.get("monsterbodyparts", []):
            parts.setdefault(norm_key(body_part["local_name"]), body_part["pivot"])
        rows = conn.execute(
            "SELECT part_en, cut, impact, shot, fire, water, thunder, ice, dragon FROM monster_hitzones "
            "WHERE monster_id = ? AND state = 'normal'", (monster_id,))
        for part_en, *ours in rows:
            pivot = parts.get(norm_key(part_en))
            if pivot is None:
                continue
            checked += 1
            for (column, kiranico_column), value in zip(HITZONE_FIELDS, ours):
                if pivot.get(kiranico_column) != value:
                    diffs += 1
                    report.warn(f"Divergence hitzone {name_en} / {part_en} / {column} : "
                                f"GHS {value} / Kiranico {pivot.get(kiranico_column)}", "Vérification croisée : hitzones")
    report.note(f"Vérif. croisée hitzones : {checked} parties comparées, {_plural(diffs, 'divergence')}")
