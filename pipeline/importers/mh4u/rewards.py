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


def _ghs_rows(ghs: sqlite3.Connection, quest_id: int, report: Report) -> tuple[list[tuple], list[tuple[str, str]]]:
    """Lignes GHS valides de la quête [(emplacement, objet, quantité, pourcentage)] et avertissements différés
    (émis seulement si ces lignes sont réellement reprises)."""
    rows = ghs.execute("SELECT reward_slot, item_id, stack_size, percentage FROM quest_rewards "
                       "WHERE quest_id = ? ORDER BY _id", (quest_id,)).fetchall()
    valid: list[tuple] = []
    pending: list[tuple[str, str]] = []
    for slot, item_id, quantity, percentage in rows:
        if slot not in GHS_SLOTS:
            report.error(f"Emplacement de récompense GHS inconnu « {slot} » ({GAME}:quest:{quest_id})")
            continue
        try:
            quantity, percentage = to_int(quantity), to_int(percentage)
        except ValueError:
            pending.append((GHS_SLOTS[slot], f"Valeur numérique invalide, récompense ignorée : {GAME}:quest:{quest_id} objet {item_id} "
                           f"(quantité « {quantity} », pourcentage « {percentage} »)"))
            continue
        if quantity is None or percentage is None:
            pending.append((GHS_SLOTS[slot], f"Récompense GHS sans quantité ou pourcentage, ignorée : {GAME}:quest:{quest_id} objet {item_id}"))
            continue
        valid.append((GHS_SLOTS[slot], item_id, quantity, percentage))
    return valid, pending


def _coherent(rows: list[tuple]) -> bool:
    """Le tirage aléatoire (pourcentage < 100) d'une boîte doit totaliser 100 % (à 1 près)."""
    return abs(sum(pct for _, _, pct in rows) - 100) <= 1


def _mark_ghs(out: sqlite3.Connection, quest_id: int, slot: str, ref: str) -> None:
    out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'ghs', ?)",
                ("quest_rewards_box", f"{GAME}:quest:{quest_id}:{slot}", ref))


def load_quest_rewards(out: sqlite3.Connection, pages: dict[int, dict | None], ghs: sqlite3.Connection,
                       maps: Mh4uMappings, report: Report) -> None:
    """Garantis (100 %) toujours depuis Kiranico ; tirage aléatoire de chaque boîte depuis Kiranico s'il totalise
    100 %, sinon depuis GHS si celui-ci totalise 100 %. Boîte absente de Kiranico : reprise de GHS si cohérente."""
    imported = {int(row_id.rsplit(":", 1)[1]) for (row_id,) in out.execute("SELECT id FROM quests")}
    seen: dict[str, int] = {}
    for quest_id in sorted(imported):
        page = pages.get(quest_id)
        ghs_rows, pending = _ghs_rows(ghs, quest_id, report)
        if page is not None and page.get("id") == quest_id and page.get("items"):
            kiranico: list[tuple] = []  # (emplacement, objet, quantité, pourcentage)
            for entry in page.get("items", []):
                pivot = entry["pivot"]
                slot = maps.reward_types.get(pivot["type"])
                if slot is None:
                    report.error(f"Type de récompense Kiranico inconnu « {pivot['type']} » "
                                 f"({GAME}:quest:{quest_id}, objet {entry['id']})")
                    continue
                kiranico.append((slot, entry["id"], pivot["quantity"], pivot["percentage"]))
            ghs_random: dict[str, list[tuple]] = {}
            ghs_box: dict[str, list[tuple]] = {}
            for row in ghs_rows:
                ghs_box.setdefault(row[0], []).append(row)
                if row[3] < 100:
                    ghs_random.setdefault(row[0], []).append(row)
            k_slots = {row[0] for row in kiranico}
            replaced: dict[str, int] = {}  # boîtes dont le tirage vient de GHS → somme Kiranico
            for slot in sorted(k_slots):
                k_random = [(i, q, p or 0) for s, i, q, p in kiranico if s == slot and (p or 0) < 100]
                g_random = [(i, q, p) for _, i, q, p in ghs_random.get(slot, [])]
                if not _coherent(k_random) and _coherent(g_random):
                    replaced[slot] = sum(p for _, _, p in k_random)
            whole = [slot for slot in sorted(ghs_box) if slot not in k_slots
                     and _coherent([(i, q, p) for _, i, q, p in ghs_random.get(slot, [])])]
            for slot, item_id, quantity, percentage in kiranico:
                if slot in replaced and (percentage or 0) < 100:
                    continue
                _insert(out, seen, quest_id, slot, item_id, quantity, percentage)
            for slot in sorted(replaced):
                for _, item_id, quantity, percentage in ghs_random[slot]:
                    _insert(out, seen, quest_id, slot, item_id, quantity, percentage)
                _mark_ghs(out, quest_id, slot, "random")
                report.warn(f"Tirage aléatoire repris de GHS : {GAME}:quest:{quest_id} boîte {slot} "
                            f"(Kiranico {replaced[slot]} %, GHS 100 %)", "Récompenses : tirage repris de GHS")
            for slot in whole:
                for _, item_id, quantity, percentage in ghs_box[slot]:
                    _insert(out, seen, quest_id, slot, item_id, quantity, percentage)
                _mark_ghs(out, quest_id, slot, "box")
                report.warn(f"Boîte reprise de GHS : {GAME}:quest:{quest_id} boîte {slot}",
                            "Récompenses : tirage repris de GHS")
            # garantis GHS jamais repris (absents de Kiranico, boîte non reprise) : signalés, données inchangées
            kept = {(row[0], row[1], row[2]) for row in kiranico if (row[3] or 0) >= 100}
            for slot in whole:
                kept |= {(slot, i, q) for _, i, q, p in ghs_box[slot] if p >= 100}
            reported: set[tuple] = set()
            for slot, item_id, quantity, percentage in ghs_rows:
                if percentage >= 100 and (slot, item_id, quantity) not in kept and (slot, item_id, quantity) not in reported:
                    reported.add((slot, item_id, quantity))
                    report.warn(f"Objet garanti dans GHS absent de Kiranico : {GAME}:quest:{quest_id} boîte {slot} "
                                f"objet {GAME}:item:{item_id} ×{quantity}", "Récompenses : garantis GHS absents de Kiranico")
            for slot, message in pending:
                if slot in replaced or slot in whole:
                    report.warn(message, "Valeurs numériques invalides")
            continue
        for _, message in pending:
            report.warn(message, "Valeurs numériques invalides")
        for slot, item_id, quantity, percentage in ghs_rows:
            _insert(out, seen, quest_id, slot, item_id, quantity, percentage)
        if ghs_rows:
            out.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'ghs', ?)",
                        ("quests", f"{GAME}:quest:{quest_id}", "quest_rewards"))
            report.warn(f"Récompenses reprises de GHS : {GAME}:quest:{quest_id} (page Kiranico non identifiable ou sans récompense)",
                        "Récompenses : repli GHS")
    out.commit()
