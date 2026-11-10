"""Drops des monstres depuis Kiranico (source principale) et rang de drop par quête."""
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

from .mappings import Mh4uMappings

GAME = "mh4u"
RANKS = {1: "LR", 2: "HR", 3: "G"}
RANK_ORDER = ("LR", "HR", "G")


def load_kiranico_drops(out: sqlite3.Connection, monsters: list[dict], maps: Mh4uMappings, report: Report) -> None:
    item_names = dict(out.execute("SELECT id, name_fr FROM items"))
    seen: dict[str, int] = {}
    for monster in monsters:
        monster_id = f"{GAME}:monster:{monster['id']}"
        for entry in monster.get("items", []):
            pivot = entry["pivot"]
            rank = RANKS.get(pivot["rank_id"])
            method = maps.method(pivot["monsteritemmethod_id"], pivot["monsteritemmethod"].get("local_name", ""))
            if rank is None or method is None:
                report.error(f"Méthode ou rang Kiranico inconnue : méthode {pivot['monsteritemmethod_id']}, "
                             f"rang {pivot['rank_id']} ({monster_id}, objet {entry['id']})")
                continue
            code, kind, label = method
            item_id = f"{GAME}:item:{entry['id']}"
            known = item_names.get(item_id)
            if known is not None and norm_key(known) != norm_key(entry["local_name"]):
                report.warn(f"Nom d'objet différent : {item_id} « {known} » (base) / « {entry['local_name']} » "
                            f"(Kiranico)", "Drops Kiranico")
            base = f"{GAME}:drop:{monster['id']}:{rank}:{pivot['monsteritemmethod_id']}:{entry['id']}:{pivot['quantity']}"
            seen[base] = seen.get(base, 0) + 1
            drop_id = base if seen[base] == 1 else f"{base}:{seen[base]}"
            out.execute(
                "INSERT INTO monster_drops (id, monster_id, rank, condition, condition_fr, condition_kind, item_id, "
                "percentage, quantity) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (drop_id, monster_id, rank, code, label, kind, item_id, pivot["percentage"], pivot["quantity"]))
    out.commit()


def compute_drop_ranks(out: sqlite3.Connection, report: Report) -> None:
    ranks_by_monster: dict[str, set[str]] = {}
    for monster_id, rank in out.execute("SELECT DISTINCT monster_id, rank FROM monster_drops"):
        ranks_by_monster.setdefault(monster_id, set()).add(rank)
    rows = out.execute("SELECT qm.quest_id, qm.monster_id, q.rank, m.size FROM quest_monsters qm "
                       "JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id").fetchall()
    for quest_id, monster_id, quest_rank, size in rows:
        available = ranks_by_monster.get(monster_id, set())
        if quest_rank in available:
            drop_rank = quest_rank
        else:
            drop_rank = next((r for r in RANK_ORDER if r in available), None)
        if drop_rank is None and size == "large":
            report.warn(f"Grand monstre sans drops : {monster_id} dans {quest_id}", "Rang de drop")
        out.execute("UPDATE quest_monsters SET drop_rank = ? WHERE quest_id = ? AND monster_id = ?",
                    (drop_rank, quest_id, monster_id))
    out.commit()


def apply_quest_monster_additions(out: sqlite3.Connection, additions: list[dict], report: Report) -> None:
    for entry in additions:
        quest_id, monster_id = entry["quest_id"], entry["monster_id"]
        if out.execute("SELECT 1 FROM quests WHERE id = ?", (quest_id,)).fetchone() is None or \
                out.execute("SELECT 1 FROM monsters WHERE id = ?", (monster_id,)).fetchone() is None:
            report.error(f"Ajout de monstre invalide : quête ou monstre inconnu ({quest_id}, {monster_id})")
            continue
        if out.execute("SELECT 1 FROM quest_monsters WHERE quest_id = ? AND monster_id = ?",
                       (quest_id, monster_id)).fetchone() is not None:
            report.error(f"Ajout de monstre inutile : lien déjà présent ({quest_id}, {monster_id})")
            continue
        out.execute("INSERT INTO quest_monsters (quest_id, monster_id, quantity, unstable) VALUES (?, ?, ?, 0)",
                    (quest_id, monster_id, entry.get("quantity", 1)))
        out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'manual', ?)",
                    ("quest_monsters", f"{quest_id}|{monster_id}", entry.get("comment", "")))
    out.commit()
