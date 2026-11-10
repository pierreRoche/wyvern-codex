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
        parts: dict[str, list[dict]] = {}
        for body_part in kiranico.get("monsterbodyparts", []):
            parts.setdefault(norm_key(body_part["local_name"]), []).append(body_part["pivot"])
        rows = conn.execute(
            "SELECT part_en, cut, impact, shot, fire, water, thunder, ice, dragon FROM monster_hitzones "
            "WHERE monster_id = ? AND state = 'normal'", (monster_id,))
        for part_en, *ours in rows:
            pivots = parts.get(norm_key(part_en))
            if not pivots:
                continue
            checked += 1
            if any(all(p.get(k) == v for (_, k), v in zip(HITZONE_FIELDS, ours)) for p in pivots):
                continue
            pivot = pivots[0]
            for (column, kiranico_column), value in zip(HITZONE_FIELDS, ours):
                if pivot.get(kiranico_column) != value:
                    diffs += 1
                    report.warn(f"Divergence hitzone {name_en} / {part_en} / {column} : "
                                f"GHS {value} / Kiranico {pivot.get(kiranico_column)}", "Vérification croisée : hitzones")
    report.note(f"Vérif. croisée hitzones : {checked} parties comparées, {_plural(diffs, 'divergence')}")


def crosscheck_drops(conn: sqlite3.Connection, ghs_pools: dict[tuple[str, str, str], dict[str, int]],
                     report: Report, percent: int = 10) -> None:
    ours: dict[tuple[str, str, str], dict[str, int]] = {}
    for monster_id, rank, condition, item_id, pct in conn.execute(
            "SELECT monster_id, rank, condition, item_id, percentage FROM monster_drops"):
        pool = ours.setdefault((monster_id, rank, condition), {})
        pool[item_id] = pool.get(item_id, 0) + (pct or 0)
    checked = diffs = 0
    for key in sorted(set(ours) | set(ghs_pools)):
        ghs = ghs_pools.get(key, {})
        if not (in_sample(":".join(key), percent) or abs(sum(ghs.values()) - 100) > 1):
            continue
        checked += 1
        kiranico = ours.get(key, {})
        for item_id in sorted(set(ghs) | set(kiranico)):
            if ghs.get(item_id) != kiranico.get(item_id):
                diffs += 1
                report.warn(f"Divergence drop {' / '.join(key)} / {item_id} : GHS {ghs.get(item_id)} / "
                            f"Kiranico {kiranico.get(item_id)}", "Vérification croisée : drops")
    report.note(f"Vérif. croisée drops : {checked} tirages comparés, {_plural(diffs, 'divergence')}")


def crosscheck_rewards(conn: sqlite3.Connection, ghs_rewards: dict[str, dict[tuple[str, str, int], int]],
                       report: Report) -> None:
    fallback = {row_id for (row_id,) in conn.execute(
        "SELECT row_id FROM sources WHERE table_name = 'quests' AND source = 'ghs' AND ref = 'quest_rewards'")}
    taken = {row_id for (row_id,) in conn.execute(
        "SELECT row_id FROM sources WHERE table_name = 'quest_rewards_box' AND source = 'ghs'")}
    ours: dict[str, dict[tuple[str, str, int], int]] = {}
    # seul le tirage aléatoire est comparé (les garantis viennent toujours de Kiranico) ;
    # les boîtes reprises de GHS ne sont pas comparées à elles-mêmes
    for quest_id, slot, item_id, quantity, pct in conn.execute(
            "SELECT quest_id, slot, item_id, quantity, percentage FROM quest_rewards WHERE percentage < 100"):
        if quest_id in fallback or f"{quest_id}:{slot}" in taken:
            continue
        pool = ours.setdefault(quest_id, {})
        key = (slot, item_id, quantity)
        pool[key] = pool.get(key, 0) + (pct or 0)
    quests = {quest_id for (quest_id,) in conn.execute("SELECT id FROM quests")} - fallback
    checked = diffs = no_ghs_draw = 0
    for quest_id in sorted(quests):
        ghs_all = {key: pct for key, pct in ghs_rewards.get(quest_id, {}).items() if f"{quest_id}:{key[0]}" not in taken}
        kiranico_all = ours.get(quest_id, {})
        checked += 1
        # une boîte n'est comparée que si les deux sources ont un tirage aléatoire
        both = {key[0] for key in ghs_all} & {key[0] for key in kiranico_all}
        no_ghs_draw += len({key[0] for key in kiranico_all} - {key[0] for key in ghs_all})
        ghs = {key: pct for key, pct in ghs_all.items() if key[0] in both}
        kiranico = {key: pct for key, pct in kiranico_all.items() if key[0] in both}
        for key in sorted(set(ghs) | set(kiranico)):
            if ghs.get(key) != kiranico.get(key):
                diffs += 1
                slot, item_id, quantity = key
                report.warn(f"Divergence récompense {quest_id} / {slot} / {item_id} ×{quantity} : "
                            f"GHS {ghs.get(key)} / Kiranico {kiranico.get(key)}",
                            "Vérification croisée : récompenses")
    report.note(f"Vérif. croisée récompenses : {checked} quêtes comparées, {_plural(diffs, 'divergence')}")
    if no_ghs_draw:
        report.note(f"{no_ghs_draw} boîtes sans tirage GHS (non comparées)")
