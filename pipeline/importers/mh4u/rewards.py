"""Récompenses de quête depuis Kiranico (source principale), repli GHS si la page n'est pas identifiable
ou ne contient aucune récompense (pages /na des quêtes absentes de la version FR)."""
import sqlite3

from pipeline.report import Report

from .fields import to_int
from .mappings import Mh4uMappings

GAME = "mh4u"
GHS_SLOTS = {"A": "A", "B": "B", "Sub": "sub"}


def _insert(out: sqlite3.Connection, seen: dict[str, int], quest_id: int, slot: str, item_id: int, quantity,
            percentage) -> None:
    base = f"{GAME}:qreward:{quest_id}:{slot}:{item_id}:{quantity}:{percentage}"
    seen[base] = seen.get(base, 0) + 1
    reward_id = base if seen[base] == 1 else f"{base}:{seen[base]}"
    out.execute("INSERT INTO quest_rewards (id, quest_id, slot, item_id, percentage, quantity) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (reward_id, f"{GAME}:quest:{quest_id}", slot, f"{GAME}:item:{item_id}", percentage, quantity))


def load_quest_rewards(out: sqlite3.Connection, pages: dict[int, dict | None], ghs: sqlite3.Connection,
                       maps: Mh4uMappings, report: Report) -> None:
    imported = {int(row_id.rsplit(":", 1)[1]) for (row_id,) in out.execute("SELECT id FROM quests")}
    seen: dict[str, int] = {}
    for quest_id in sorted(imported):
        page = pages.get(quest_id)
        if page is not None and page.get("id") == quest_id and page.get("items"):
            for entry in page.get("items", []):
                pivot = entry["pivot"]
                slot = maps.reward_types.get(pivot["type"])
                if slot is None:
                    report.error(f"Type de récompense Kiranico inconnu « {pivot['type']} » "
                                 f"({GAME}:quest:{quest_id}, objet {entry['id']})")
                    continue
                _insert(out, seen, quest_id, slot, entry["id"], pivot["quantity"], pivot["percentage"])
            continue
        rows = ghs.execute("SELECT reward_slot, item_id, stack_size, percentage FROM quest_rewards "
                           "WHERE quest_id = ? ORDER BY _id", (quest_id,)).fetchall()
        for slot, item_id, quantity, percentage in rows:
            if slot not in GHS_SLOTS:
                report.error(f"Emplacement de récompense GHS inconnu « {slot} » ({GAME}:quest:{quest_id})")
                continue
            try:
                quantity, percentage = to_int(quantity), to_int(percentage)
            except ValueError:
                report.warn(f"Valeur numérique invalide, récompense ignorée : {GAME}:quest:{quest_id} objet {item_id} "
                            f"(quantité « {quantity} », pourcentage « {percentage} »)", "Valeurs numériques invalides")
                continue
            if quantity is None or percentage is None:
                report.warn(f"Récompense GHS sans quantité ou pourcentage, ignorée : {GAME}:quest:{quest_id} objet {item_id}",
                            "Valeurs numériques invalides")
                continue
            _insert(out, seen, quest_id, GHS_SLOTS[slot], item_id, quantity, percentage)
        if rows:
            out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'ghs', ?)",
                        ("quests", f"{GAME}:quest:{quest_id}", "quest_rewards"))
            report.warn(f"Récompenses reprises de GHS : {GAME}:quest:{quest_id} (page Kiranico non identifiable ou sans récompense)",
                        "Récompenses : repli GHS")
    out.commit()
