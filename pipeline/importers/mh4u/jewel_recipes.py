"""Recettes des joyaux MH4U : liste Kiranico des joyaux (une entrée par recette), repli sur GHS (recettes fusionnées)."""
import sqlite3

from pipeline.report import Report

GAME = "mh4u"
FALLBACK = "Recettes de joyaux : repli GHS"


def parse_jewel_recipes(js_vars: dict) -> dict[int, list[list[tuple[int, int]]]]:
    """Variable JS « jewels » de la page Kiranico → {objet du joyau: [variante, …]}, dans l'ordre de la page."""
    recipes: dict[int, list[list[tuple[int, int]]]] = {}
    for entry in js_vars.get("jewels", []):
        items = [(int(i["id"]), int(i["pivot"]["quantity"])) for i in entry.get("items", [])]
        if items:
            recipes.setdefault(int(entry["item_id"]), []).append(items)
    return recipes


def _ghs_merged(ghs: sqlite3.Connection, jewel_id: int) -> list[tuple[int, int]]:
    return [(int(i), int(q)) for i, q in ghs.execute(
        "SELECT component_item_id, SUM(quantity) FROM components WHERE created_item_id = ? AND type = 'Create' "
        "GROUP BY component_item_id ORDER BY MIN(_id)", (jewel_id,))]


def load_jewel_recipes(out: sqlite3.Connection, ghs: sqlite3.Connection,
                       recipes: dict[int, list[list[tuple[int, int]]]] | None, report: Report) -> None:
    known = {r[0] for r in out.execute("SELECT id FROM items")}
    decorations = [int(r[0].rsplit(":", 1)[1]) for r in out.execute("SELECT id FROM decorations ORDER BY id")]
    for jewel_id in decorations:
        variants = (recipes or {}).get(jewel_id)
        if variants and all(f"{GAME}:item:{i}" in known for v in variants for i, _ in v):
            chosen = variants
        else:
            merged = _ghs_merged(ghs, jewel_id)
            if not merged:
                continue
            chosen = [merged]
            report.warn(f"Joyau mh4u:decoration:{jewel_id} : recette fusionnée de GHS", FALLBACK)
        for n, items in enumerate(chosen, start=1):
            for item_id, quantity in items:
                out.execute(
                    "INSERT INTO recipes (entity_id, kind, variant, item_id, quantity) VALUES (?, 'create', ?, ?, ?) "
                    "ON CONFLICT (entity_id, kind, variant, item_id) DO UPDATE SET quantity = quantity + excluded.quantity",
                    (f"{GAME}:decoration:{jewel_id}", n, f"{GAME}:item:{item_id}", quantity))
