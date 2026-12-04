"""Cantine : noms français et règles de pipeline/rules/<jeu>-cantine.yaml fusionnés avec les tables copiées de GHS
(felyne_skills, food_ingredients, food_combos) → noms FR, food_labels, food_rules ; contrôles (spec cantine §1)."""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

SECTIONS = ("skills", "ingredients", "categories", "cookings", "bonuses", "rules")
LABELS = {"category": ("catégorie", "categories"), "cooking": ("cuisson", "cookings"), "bonus": ("bonus", "bonuses")}
BASES = ("none", "sum", "min", "max")
RULE_KEYS = ("skill_chance", "bonus_size", "skill_upgrades", "daily_skill", "tipsy")
NOTE_PREFIX = "note:"
SLOTS = 3
MISSING_EN = "Anglais manquant"


@dataclass
class Canteen:
    skills: list = field(default_factory=list)
    ingredients: list = field(default_factory=list)
    categories: list = field(default_factory=list)
    cookings: list = field(default_factory=list)
    bonuses: list = field(default_factory=list)
    rules: list = field(default_factory=list)


def load_canteen(path: Path) -> Canteen | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Canteen(**{name: list(raw.get(name) or []) for name in SECTIONS})


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _text(value) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


def _sourced(entry: dict, where: str, report: Report) -> bool:
    verified = entry.get("verified")
    if not isinstance(verified, bool):
        report.error(f"Cantine : {where} : verified (true ou false) obligatoire")
        return False
    if verified and _text(entry.get("source")) is None:
        report.error(f"Cantine : {where} : sans source (renseigner source, ou verified: false)")
        return False
    return True


def _entries(entries: list, section: str, known: set[str], report: Report) -> dict[str, dict]:
    """Entrées valides par nom anglais ; erreurs : inconnue, en double, sans source, nom FR manquant, absente du YAML."""
    valid: dict[str, dict] = {}
    seen: set[str] = set()
    for i, entry in enumerate(entries, 1):
        if not isinstance(entry, dict):
            report.error(f"Cantine : {section} n° {i} : entrée invalide")
            continue
        name_en = entry.get("name_en")
        where = f"{section} « {name_en} »"
        if not isinstance(name_en, str) or name_en not in known:
            report.error(f"Cantine : {where} : inconnu de la base GHS")
            continue
        if name_en in seen:
            report.error(f"Cantine : {where} en double")
            continue
        seen.add(name_en)
        if not _sourced(entry, where, report):
            continue
        if entry["verified"] and _text(entry.get("name_fr")) is None:
            report.error(f"Cantine : {where} : name_fr manquant (ou verified: false)")
            continue
        valid[name_en] = entry
    for name_en in sorted(known - seen):
        report.error(f"Cantine : {section} « {name_en} » sans nom français (absent du YAML)")
    return valid


def _flag_name(conn: sqlite3.Connection, table: str, row_id: str, entry: dict) -> None:
    """Trace d'un nom français non fiable dans sources : « fallback_en » (nom anglais de repli) ou
    « unverified » (nom français présent mais verified: false)."""
    if _text(entry.get("name_fr")) is None:
        marker = "fallback_en"
    elif not entry["verified"]:
        marker = "unverified"
    else:
        return
    conn.execute("INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) "
                 "VALUES (?1, ?2, ?3, 'name_fr')", (table, row_id, marker))


def _merge_skills(conn: sqlite3.Connection, entries: list, report: Report) -> None:
    ids = {name_en: row_id for row_id, name_en in conn.execute("SELECT id, name_en FROM felyne_skills")}
    for name_en, entry in _entries(entries, "talent", set(ids), report).items():
        description = _text(entry.get("description_fr"))
        if entry["verified"] and description is None:
            report.error(f"Cantine : talent « {name_en} » : description_fr manquante (ou verified: false)")
            continue
        name_fr = _text(entry.get("name_fr"))
        _flag_name(conn, "felyne_skills", ids[name_en], entry)
        conn.execute("UPDATE felyne_skills SET name_fr = ?1, description_fr = ?2 WHERE id = ?3",
                     (name_fr or name_en, description, ids[name_en]))


def _merge_ingredients(conn: sqlite3.Connection, entries: list, report: Report) -> None:
    ids = {name_en: row_id for row_id, name_en in conn.execute("SELECT id, name_en FROM food_ingredients")}
    for name_en, entry in _entries(entries, "ingrédient", set(ids), report).items():
        name_fr = _text(entry.get("name_fr"))
        _flag_name(conn, "food_ingredients", ids[name_en], entry)
        conn.execute("UPDATE food_ingredients SET name_fr = ?1 WHERE id = ?2", (name_fr or name_en, ids[name_en]))


def _labels(conn: sqlite3.Connection, canteen: Canteen, report: Report) -> None:
    used = {
        "category": {r[0] for r in conn.execute("SELECT category FROM food_ingredients UNION SELECT category1 "
                                                "FROM food_combos UNION SELECT category2 FROM food_combos")},
        "cooking": {r[0] for r in conn.execute("SELECT cooking FROM food_combos")},
        "bonus": {r[0] for r in conn.execute("SELECT bonus FROM food_combos")},
    }
    for kind, (section, attr) in LABELS.items():
        for name_en, entry in _entries(getattr(canteen, attr), section, used[kind], report).items():
            name_fr = _text(entry.get("name_fr"))
            _flag_name(conn, "food_labels", f"{kind}:{name_en}", entry)
            conn.execute("INSERT INTO food_labels (kind, name_en, name_fr) VALUES (?1, ?2, ?3)",
                         (kind, name_en, name_fr or name_en))


def _references(conn: sqlite3.Connection, report: Report) -> None:
    skills = {r[0] for r in conn.execute("SELECT id FROM felyne_skills")}
    categories = {r[0] for r in conn.execute("SELECT category FROM food_ingredients")}
    rows = conn.execute("SELECT id, category1, category2, skill1_id, skill2_id, skill3_id FROM food_combos "
                        "ORDER BY id").fetchall()
    for combo_id, cat1, cat2, *slots in rows:
        for category in dict.fromkeys((cat1, cat2)):
            if category not in categories:
                report.error(f"Cantine : combinaison {combo_id} : catégorie inconnue « {category} » (aucun ingrédient)")
        for skill_id in slots:
            if skill_id is not None and skill_id not in skills:
                report.error(f"Cantine : combinaison {combo_id} : talent inconnu « {skill_id} »")
    for ingredient_id, name_en, quest_id in conn.execute(
            "SELECT id, name_en, unlock_quest_id FROM food_ingredients WHERE unlock_quest_id IS NOT NULL "
            "AND unlock_quest_id NOT IN (SELECT id FROM quests) ORDER BY id").fetchall():
        report.error(f"Cantine : ingrédient « {name_en} » ({ingredient_id}) : "
                     f"quête de déblocage inconnue « {quest_id} »")


def _is_chance(value) -> bool:
    return value is None or (isinstance(value, (int, float)) and not isinstance(value, bool) and 0 <= value <= 1)


def _thresholds(value: dict, where: str, valid_item, report: Report) -> list | None:
    basis, thresholds = value.get("basis"), value.get("thresholds")
    if basis not in BASES:
        report.error(f"Cantine : {where} : basis « {basis} » invalide ({', '.join(BASES)})")
        return None
    items = thresholds if isinstance(thresholds, list) and all(isinstance(t, dict) for t in thresholds) else []
    mins = [t.get("min") for t in items]
    if (not mins or not all(_is_int(m) for m in mins) or mins[0] != 0 or mins != sorted(set(mins))
            or (basis == "none" and len(mins) != 1)):
        report.error(f"Cantine : {where} : seuils invalides (min entiers strictement croissants depuis 0 ; "
                     "un seul seuil si basis none)")
        return None
    if not all(valid_item(t) for t in items):
        report.error(f"Cantine : {where} : contenu de seuil invalide")
        return None
    return items


def _chance_item(threshold: dict) -> bool:
    by_slot = threshold.get("by_slot")
    return isinstance(by_slot, list) and len(by_slot) == SLOTS and all(_is_chance(p) for p in by_slot)


def _size_item(threshold: dict) -> bool:
    return _text(threshold.get("size_fr")) is not None


def _with_en(out: dict, value: dict, fields: tuple[str, ...], where: str, report: Report) -> dict:
    """Ajoute à `out` le pendant anglais (text_en, title_en) de chaque champ français ; avertit s'il manque."""
    for field_fr in fields:
        field_en = field_fr[:-3] + "_en"
        text_en = _text(value.get(field_en))
        if text_en is None:
            report.warn(f"Cantine : {where} : {field_en} manquant", MISSING_EN)
        else:
            out[field_en] = text_en
    return out


def _rule_value(key: str, value, skills: dict[str, str], where: str, report: Report) -> dict | None:
    """Valeur normalisée (noms de talents → identifiants), ou None après avoir signalé l'erreur."""
    if not isinstance(value, dict):
        report.error(f"Cantine : {where} : value doit être un objet")
        return None
    if key == "skill_chance":
        items = _thresholds(value, where, _chance_item, report)
        return None if items is None else {
            "basis": value["basis"], "thresholds": [{"min": t["min"], "by_slot": t["by_slot"]} for t in items]}
    if key == "bonus_size":
        items = _thresholds(value, where, _size_item, report)
        return None if items is None else {
            "basis": value["basis"], "thresholds": [{"min": t["min"], "size_fr": _text(t["size_fr"])} for t in items]}
    if key == "skill_upgrades":
        basis, upgrades = value.get("basis"), value.get("upgrades")
        if basis not in BASES[1:] or not isinstance(upgrades, list) or not upgrades:
            report.error(f"Cantine : {where} : basis (sum, min ou max) et liste upgrades obligatoires")
            return None
        out = []
        for up in upgrades:
            if (not isinstance(up, dict) or not isinstance(up.get("from"), str) or up["from"] not in skills
                    or not isinstance(up.get("to"), str) or up["to"] not in skills
                    or not _is_int(up.get("min")) or up["min"] < 0):
                report.error(f"Cantine : {where} : amélioration invalide ou talent inconnu « {up} »")
                return None
            out.append({"from": skills[up["from"]], "to": skills[up["to"]], "min": up["min"]})
        return {"basis": basis, "upgrades": out}
    text = _text(value.get("text_fr"))
    if text is None:
        report.error(f"Cantine : {where} : text_fr obligatoire")
        return None
    if key == "daily_skill":
        pool = value.get("pool")
        if pool == "all":
            return _with_en({"text_fr": text}, value, ("text_fr",), where, report) | {"pool": "all"}
        if not isinstance(pool, list) or not pool:
            report.error(f"Cantine : {where} : pool doit valoir « all » ou une liste de talents")
            return None
        unknown = [p for p in pool if not isinstance(p, str) or p not in skills]
        if unknown:
            report.error(f"Cantine : {where} : pool : talent inconnu « {unknown[0]} »")
            return None
        return _with_en({"text_fr": text}, value, ("text_fr",), where, report) | {"pool": [skills[p] for p in pool]}
    if key == "tipsy":
        return _with_en({"text_fr": text}, value, ("text_fr",), where, report)
    title = _text(value.get("title_fr"))
    if title is None:
        report.error(f"Cantine : {where} : title_fr obligatoire")
        return None
    out = _with_en({"title_fr": title}, value, ("title_fr",), where, report)
    out["text_fr"] = text
    return _with_en(out, value, ("text_fr",), where, report)


def _rules(conn: sqlite3.Connection, entries: list, report: Report) -> None:
    skills = {name_en: row_id for row_id, name_en in conn.execute("SELECT id, name_en FROM felyne_skills")}
    seen: set[str] = set()
    for i, entry in enumerate(entries, 1):
        if not isinstance(entry, dict):
            report.error(f"Cantine : règle n° {i} : entrée invalide")
            continue
        key = entry.get("key")
        where = f"règle « {key} »"
        if not isinstance(key, str) or not (key in RULE_KEYS or (key.startswith(NOTE_PREFIX) and len(key) > len(NOTE_PREFIX))):
            report.error(f"Cantine : {where} : clé inconnue ({', '.join(RULE_KEYS)} ou note:<nom>)")
            continue
        if key in seen:
            report.error(f"Cantine : {where} en double")
            continue
        seen.add(key)
        if not _sourced(entry, where, report):
            continue
        value = _rule_value(key, entry.get("value"), skills, where, report)
        if value is None:
            continue
        source, source_en = _text(entry.get("source")), _text(entry.get("source_en"))
        if source and source_en is None:
            report.warn(f"Cantine : {where} : source_en manquante", MISSING_EN)
        conn.execute("INSERT INTO food_rules (key, value, source, source_en, verified) VALUES (?1, ?2, ?3, ?4, ?5)",
                     (key, json.dumps(value, ensure_ascii=False), source or "", source_en, int(entry["verified"])))


def import_canteen(conn: sqlite3.Connection, canteen: Canteen | None, game: str, report: Report) -> None:
    """Noms FR, libellés et règles de la cantine ; toute erreur va dans le rapport (le build échoue)."""
    present = any(conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                  for table in ("felyne_skills", "food_ingredients", "food_combos"))
    if canteen is None:
        if present:
            report.error(f"Cantine : pipeline/rules/{game}-cantine.yaml absent alors que la base contient "
                         "des données de cantine")
        return
    _merge_skills(conn, canteen.skills, report)
    _merge_ingredients(conn, canteen.ingredients, report)
    _labels(conn, canteen, report)
    _references(conn, report)
    _rules(conn, canteen.rules, report)
    conn.commit()
