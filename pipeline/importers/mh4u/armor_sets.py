"""Sets d'armure MH4U : page Kiranico « ensemble/tout », un bloc par set (identifiants Kiranico des pièces)."""
import re
import sqlite3

from pipeline.report import Report

KIRANICO_ARMOR_OFFSET = 1913  # identifiant GHS d'une pièce = identifiant Kiranico + 1913
_BLOCK = re.compile(r"/mh4u/armure\?a=([0-9,]+)")
_ARTICLES = re.compile(r"^(de la |de l'|de |du |des |d')", re.IGNORECASE)


def parse_armor_set_ids(html: str) -> list[list[int]]:
    return [[int(x) for x in m.group(1).split(",") if x] for m in _BLOCK.finditer(html)]


def _common(words: list[list[str]], from_end: bool) -> list[str]:
    out: list[str] = []
    for column in zip(*[(w[::-1] if from_end else w) for w in words]):
        if len(set(column)) != 1:
            break
        out.append(column[0])
    return out[::-1] if from_end else out


def set_name_fr(names: list[str]) -> str:
    """Suffixe commun des noms de pièces (« Heaume Rathalos », « Cotte Rathalos » → « Rathalos »)."""
    if len(names) < 2:
        return names[0] if names else ""
    common = " ".join(_common([n.split() for n in names], from_end=True))
    common = _ARTICLES.sub("", common).strip()
    return common[:1].upper() + common[1:] if common else names[0]


def set_name_en(names: list[str]) -> str:
    """Préfixe commun des noms anglais (« Rathalos Helm », « Rathalos Mail » → « Rathalos »)."""
    if len(names) < 2:
        return names[0] if names else ""
    common = " ".join(_common([n.split() for n in names], from_end=False))
    return common or names[0]


def rank_of_rarity(rarity) -> str:
    """MH4U : rareté 1–3 rang inférieur, 4–7 rang supérieur, 8 et plus rang G."""
    if rarity is None or rarity <= 3:
        return "LR"
    return "HR" if rarity <= 7 else "G"


def load_armor_sets(conn: sqlite3.Connection, html: str, report: Report) -> None:
    for block in parse_armor_set_ids(html):
        pieces = []
        for kid in block:
            piece_id = f"mh4u:armor:{kid + KIRANICO_ARMOR_OFFSET}"
            row = conn.execute("SELECT id, name_fr, name_en, rarity, hunter_type FROM armor WHERE id = ?",
                               (piece_id,)).fetchone()
            if row is None:
                report.warn(f"Set Kiranico : pièce {kid} ({piece_id}) absente de la base", "Sets d'armure")
                continue
            pieces.append(row)
        if not pieces:
            continue
        set_id = f"mh4u:armor_set:{block[0]}"
        types = {p[4] or "Both" for p in pieces}
        if len(types) > 1:
            report.error(f"Set d'armure {set_id} : pièces de type mixte {sorted(types)}")
        rarity = max((p[3] for p in pieces if p[3] is not None), default=None)
        conn.execute(
            "INSERT INTO armor_sets (id, name_fr, name_en, rank, hunter_type, rarity) VALUES (?, ?, ?, ?, ?, ?)",
            (set_id, set_name_fr([p[1] for p in pieces]), set_name_en([p[2] for p in pieces]),
             rank_of_rarity(rarity), sorted(types)[0], rarity))
        conn.executemany("UPDATE armor SET set_id = ? WHERE id = ?", [(set_id, p[0]) for p in pieces])
    for (piece_id,) in conn.execute("SELECT id FROM armor WHERE set_id IS NULL ORDER BY id"):
        report.warn(f"Pièce d'armure sans set : {piece_id}", "Sets d'armure")
    conn.commit()
