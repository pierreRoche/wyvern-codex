"""Corrections manuelles versionnées (pipeline/corrections/<jeu>.yaml).

Le répertoire pipeline/corrections/ contient des données YAML : il ne doit jamais recevoir de __init__.py,
sous peine de masquer ce module.
"""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report


@dataclass(frozen=True)
class Fix:
    table: str
    id: str
    field: str
    value: object
    comment: str


@dataclass(frozen=True)
class ArmorSkillFix:
    """Points d'une pièce d'armure dans un arbre de talent (armor_skills, clé composée) ; 0 retire la ligne."""
    armor_id: str
    skill_tree_id: str
    points: int
    comment: str


@dataclass(frozen=True)
class WeaponRecipeFix:
    """Quantité d'un matériau dans la recette d'une arme ; 0 retire la ligne, un matériau absent est ajouté."""
    weapon_id: str
    kind: str
    item_id: str
    quantity: int
    comment: str


@dataclass
class Corrections:
    missing_fr_allowed: set[str] = field(default_factory=set)
    fixes: list[Fix] = field(default_factory=list)
    quest_monster_additions: list[dict] = field(default_factory=list)
    armor_skill_fixes: list[ArmorSkillFix] = field(default_factory=list)
    weapon_recipe_fixes: list[WeaponRecipeFix] = field(default_factory=list)


def load_corrections(path: Path) -> Corrections:
    path = Path(path)
    if not path.exists():
        return Corrections()
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    fixes = []
    for entry in raw.get("fixes") or []:
        missing = [k for k in ("table", "id", "field", "value") if k not in entry]
        if missing:
            raise ValueError(f"Correction incomplète dans {path} : champ(s) manquant(s) {missing} dans {entry}")
        fixes.append(Fix(entry["table"], entry["id"], entry["field"], entry["value"], entry.get("comment", "")))
    armor_skill_fixes = []
    seen_armor_skill_keys = set()
    for entry in raw.get("armor_skill_fixes") or []:
        missing = [k for k in ("armor_id", "skill_tree_id", "points") if k not in entry]
        if missing:
            raise ValueError(f"Correction incomplète dans {path} : champ(s) manquant(s) {missing} dans {entry}")
        points = entry["points"]
        if isinstance(points, bool) or not isinstance(points, int):
            raise ValueError(f"Correction incomplète dans {path} : points doit être un entier dans {entry}")
        key = (entry["armor_id"], entry["skill_tree_id"])
        if key in seen_armor_skill_keys:
            raise ValueError(f"Correction en doublon dans {path} : {key} dans {entry}")
        seen_armor_skill_keys.add(key)
        armor_skill_fixes.append(ArmorSkillFix(entry["armor_id"], entry["skill_tree_id"], points,
                                               entry.get("comment", "")))
    weapon_recipe_fixes = []
    seen_recipe_keys = set()
    for entry in raw.get("weapon_recipe_fixes") or []:
        missing = [k for k in ("weapon_id", "kind", "item_id", "quantity") if k not in entry]
        if missing:
            raise ValueError(f"Correction incomplète dans {path} : champ(s) manquant(s) {missing} dans {entry}")
        if entry["kind"] not in ("create", "upgrade"):
            raise ValueError(f"Correction invalide dans {path} : kind doit être create ou upgrade dans {entry}")
        quantity = entry["quantity"]
        if isinstance(quantity, bool) or not isinstance(quantity, int) or quantity < 0:
            raise ValueError(f"Correction invalide dans {path} : quantity doit être un entier positif ou nul dans {entry}")
        key = (entry["weapon_id"], entry["kind"], entry["item_id"])
        if key in seen_recipe_keys:
            raise ValueError(f"Correction en doublon dans {path} : {key} dans {entry}")
        seen_recipe_keys.add(key)
        weapon_recipe_fixes.append(WeaponRecipeFix(*key, quantity, entry.get("comment", "")))
    return Corrections(
        missing_fr_allowed=set(raw.get("missing_fr_allowed") or []),
        fixes=fixes,
        quest_monster_additions=list(raw.get("quest_monster_additions") or []),
        armor_skill_fixes=armor_skill_fixes,
        weapon_recipe_fixes=weapon_recipe_fixes,
    )


def _tables(conn: sqlite3.Connection) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def _columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}


def apply_corrections(conn: sqlite3.Connection, corrections: Corrections, report: Report) -> None:
    tables = _tables(conn)
    for fix in corrections.fixes:
        where = f"{fix.table}.{fix.field} ({fix.id})"
        if fix.table not in tables:
            report.error(f"Correction invalide, table inconnue : {where}")
            continue
        columns = _columns(conn, fix.table)
        if "id" not in columns or fix.field not in columns or fix.field == "id":
            report.error(f"Correction invalide, colonne inconnue ou table sans identifiant : {where}")
            continue
        value = json.dumps(fix.value, ensure_ascii=False) if isinstance(fix.value, (dict, list)) else fix.value
        try:
            cursor = conn.execute(f'UPDATE {fix.table} SET "{fix.field}" = ? WHERE id = ?', (value, fix.id))
        except sqlite3.Error as exc:
            report.error(f"Correction rejetée ({exc}) : {where}")
            continue
        if cursor.rowcount == 0:
            report.error(f"Correction orpheline, entité introuvable : {where}")
            continue
        conn.execute(
            "INSERT OR REPLACE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, 'manual', ?)",
            (fix.table, fix.id, f"{fix.field}: {fix.comment}"),
        )
    for fix in corrections.armor_skill_fixes:
        _apply_armor_skill_fix(conn, fix, report)
    for fix in corrections.weapon_recipe_fixes:
        _apply_weapon_recipe_fix(conn, fix, report)
    conn.commit()


def _apply_armor_skill_fix(conn: sqlite3.Connection, fix: ArmorSkillFix, report: Report) -> None:
    where = f"armor_skills ({fix.armor_id}, {fix.skill_tree_id})"
    if conn.execute("SELECT 1 FROM armor WHERE id = ?", (fix.armor_id,)).fetchone() is None:
        report.error(f"Correction orpheline, pièce d'armure introuvable : {where}")
        return
    if conn.execute("SELECT 1 FROM skill_trees WHERE id = ?", (fix.skill_tree_id,)).fetchone() is None:
        report.error(f"Correction orpheline, arbre de talent introuvable : {where}")
        return
    row = conn.execute("SELECT points FROM armor_skills WHERE armor_id = ? AND skill_tree_id = ?",
                       (fix.armor_id, fix.skill_tree_id)).fetchone()
    if fix.points == 0 and row is None:
        report.error(f"Correction orpheline, ligne à retirer introuvable : {where}")
        return
    if row is not None and row[0] == fix.points:
        report.warn(f"Correction sans effet (valeur déjà présente) : {where} = {fix.points}", "Corrections")
    if fix.points == 0:
        conn.execute("DELETE FROM armor_skills WHERE armor_id = ? AND skill_tree_id = ?",
                     (fix.armor_id, fix.skill_tree_id))
    else:
        conn.execute("INSERT INTO armor_skills (armor_id, skill_tree_id, points) VALUES (?, ?, ?) "
                     "ON CONFLICT (armor_id, skill_tree_id) DO UPDATE SET points = excluded.points",
                     (fix.armor_id, fix.skill_tree_id, fix.points))
    conn.execute(
        "INSERT OR REPLACE INTO sources (table_name, row_id, source, ref) VALUES ('armor_skills', ?, 'manual', ?)",
        (f"{fix.armor_id}/{fix.skill_tree_id}", f"points: {fix.comment}"),
    )


def _stored_kind(conn: sqlite3.Connection, fix: WeaponRecipeFix) -> str:
    """Type de la recette dans weapon_recipes : GHS y range parfois l'amélioration en création (recipes la reclasse)."""
    kinds = {r[0] for r in conn.execute("SELECT DISTINCT kind FROM weapon_recipes WHERE weapon_id = ?", (fix.weapon_id,))}
    if fix.kind != "upgrade" or "upgrade" in kinds:
        return fix.kind
    misfiled = conn.execute(
        "SELECT 1 FROM weapon_recipes r JOIN weapons w ON w.id = r.weapon_id WHERE r.weapon_id = ? AND r.kind = 'create' "
        "AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)", (fix.weapon_id,)).fetchone()
    return "create" if misfiled else fix.kind


def _apply_weapon_recipe_fix(conn: sqlite3.Connection, fix: WeaponRecipeFix, report: Report) -> None:
    """Corrige les deux tables : recipes (liste de courses, farm) et weapon_recipes (fiches)."""
    key = (fix.weapon_id, fix.kind, fix.item_id)
    where = f"recipes ({', '.join(key)})"
    if conn.execute("SELECT 1 FROM weapons WHERE id = ?", (fix.weapon_id,)).fetchone() is None:
        report.error(f"Correction orpheline, arme introuvable : {where}")
        return
    if conn.execute("SELECT 1 FROM items WHERE id = ?", (fix.item_id,)).fetchone() is None:
        report.error(f"Correction orpheline, objet introuvable : {where}")
        return
    row = conn.execute("SELECT quantity FROM recipes WHERE entity_id = ? AND kind = ? AND item_id = ?", key).fetchone()
    if fix.quantity == 0 and row is None:
        report.error(f"Correction orpheline, ligne à retirer introuvable : {where}")
        return
    if row is not None and row[0] == fix.quantity:
        report.warn(f"Correction sans effet (valeur déjà présente) : {where} = {fix.quantity}", "Corrections")
    conn.execute("DELETE FROM recipes WHERE entity_id = ? AND kind = ? AND item_id = ?", key)
    stored_key = (fix.weapon_id, _stored_kind(conn, fix), fix.item_id)
    conn.execute("DELETE FROM weapon_recipes WHERE weapon_id = ? AND kind = ? AND item_id = ?", stored_key)
    if fix.quantity > 0:
        conn.execute("INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES (?, ?, ?, ?)", (*key, fix.quantity))
        conn.execute("INSERT INTO weapon_recipes (id, weapon_id, kind, item_id, quantity) VALUES (?, ?, ?, ?, ?)",
                     ("/".join(key), *stored_key, fix.quantity))
    conn.execute(
        "INSERT OR REPLACE INTO sources (table_name, row_id, source, ref) VALUES ('recipes', ?, 'manual', ?)",
        ("/".join(key), f"quantity: {fix.comment}"),
    )
