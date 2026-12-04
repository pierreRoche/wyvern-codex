"""Règles de calcul des dégâts (pipeline/rules/<jeu>.yaml) : chargement, validation, écriture en base."""
import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.ranged import RANGED_TYPES, SHOT_GROUPS, validate_ranged, write_ranged
from pipeline.report import Report

MELEE_TYPES = ("great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
               "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive")
CONSTANT_KEYS = ("display_multiplier", "sharpness_raw", "sharpness_element", "crit_multiplier",
                 "negative_crit_multiplier", "element_divisor", "weakness_exploit")
EFFECT_KEYS = {"attack_add", "attack_mult", "affinity_add", "element_add", "element_mult", "element_types",
               "sharpness_plus", "awaken", "weakness_exploit", "combo", "fixed_damage_table", "fixed_share",
               "shot_mult", "shot_groups", "fixed_mult", "shot_mult_by_class"}
CONDITION_KEYS = {"phial", "shelling_type"}
MODIFIER_KINDS = ("skill", "item", "food", "felyne", "other")
MODIFIER_SCOPES = ("melee", "ranged", "both")
HIT_TYPES = ("cut", "impact")
MOVE_KEYS = {"id", "weapon_type", "mode_fr", "name_fr", "name_en", "name_to_confirm", "hits", "element_mult",
             "estimate", "ref"}


@dataclass
class Rules:
    mode_names: dict = field(default_factory=dict)
    constants: dict = field(default_factory=dict)
    combos: list = field(default_factory=list)
    moves: list = field(default_factory=list)
    modifiers: list = field(default_factory=list)
    options: list = field(default_factory=list)
    shots: list = field(default_factory=list)
    coatings: list = field(default_factory=list)
    ammo_corrections: list = field(default_factory=list)


def load_rules(path: Path) -> Rules | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Rules(mode_names=dict(raw.get("mode_names") or {}), constants=dict(raw.get("constants") or {}), combos=list(raw.get("combos") or []),
                 moves=list(raw.get("moves") or []),
                 modifiers=list(raw.get("modifiers") or []), options=list(raw.get("options") or []),
                 shots=list(raw.get("ranged_shots") or []), coatings=list(raw.get("ranged_coatings") or []),
                 ammo_corrections=list(raw.get("ammo_corrections") or []))


def _has_ref(entry: dict) -> bool:
    return isinstance(entry.get("ref"), str) and entry["ref"].strip() != ""


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _validate_moves(moves: list, mode_names: dict, report: Report) -> None:
    """Coups exacts (section moves) : jamais de référence, type d'arme de corps à corps, impacts valides, source."""
    ids: set = set()
    for i, move in enumerate(moves, 1):
        if not isinstance(move, dict):
            report.error(f"Règles : coup n° {i} : entrée invalide")
            continue
        mid = move.get("id")
        if not isinstance(mid, str) or not mid.strip() or mid in ids:
            report.error(f"Règles : coup sans identifiant ou en double « {mid} »")
            continue
        ids.add(mid)
        where = f"coup « {mid} »"
        unknown = sorted(set(move) - MOVE_KEYS)
        if unknown:
            report.error(f"Règles : {where} : clé inconnue {unknown} (un coup n'est jamais une combinaison de référence)")
        if move.get("weapon_type") not in MELEE_TYPES:
            report.error(f"Règles : {where} : type d'arme inconnu « {move.get('weapon_type')} »")
        for key in ("mode_fr", "name_fr"):
            if not (isinstance(move.get(key), str) and move[key].strip()):
                report.error(f"Règles : {where} : {key} manquant")
        mode = move.get("mode_fr")
        if isinstance(mode, str) and mode.strip() and not str(mode_names.get(mode) or "").strip():
            report.error(f"Règles : {where} : mode « {mode} » sans traduction (mode_names)")
        hits = move.get("hits")
        if not isinstance(hits, list) or not hits or any(
                not isinstance(h, dict) or set(h) != {"mv", "type"} or not _num(h.get("mv")) or h["mv"] < 0
                or h.get("type") not in HIT_TYPES for h in hits):
            report.error(f"Règles : {where} : impacts invalides (liste non vide de {{mv ≥ 0, type cut ou impact}})")
        if "element_mult" in move and (not _num(move["element_mult"]) or move["element_mult"] <= 0):
            report.error(f"Règles : {where} : element_mult invalide « {move['element_mult']} »")
        for key in ("name_to_confirm", "estimate"):
            if key in move and not isinstance(move[key], bool):
                report.error(f"Règles : {where} : {key} doit valoir true ou false")
        if not _has_ref(move):
            report.error(f"Règles : {where} sans source (ref)")


def _check_effects(where: str, effects, combo_ids: set, report: Report) -> None:
    if not isinstance(effects, dict):
        report.error(f"Règles : {where} : effects doit être un dictionnaire")
        return
    for key in effects:
        if key not in EFFECT_KEYS:
            report.error(f"Règles : {where} : effet inconnu « {key} »")
    if "combo" in effects and effects["combo"] not in combo_ids:
        report.error(f"Règles : {where} : combo inconnu « {effects['combo']} »")
    groups = effects.get("shot_groups")
    if groups is not None and (not isinstance(groups, list) or any(g not in SHOT_GROUPS for g in groups)):
        report.error(f"Règles : {where} : shot_groups invalide {groups}")
    by_class = effects.get("shot_mult_by_class")
    if "shot_mult_by_class" in effects and (
            not isinstance(by_class, dict) or not by_class
            or any(k not in ("bow", "bowgun") or isinstance(v, bool) or not isinstance(v, (int, float))
                   for k, v in by_class.items())):
        report.error(f"Règles : {where} : shot_mult_by_class invalide {by_class}")


def validate_rules(rules: Rules, conn: sqlite3.Connection, report: Report) -> None:
    for key in CONSTANT_KEYS:
        entry = rules.constants.get(key)
        if not isinstance(entry, dict) or "value" not in entry:
            report.error(f"Règles : constante manquante « {key} »")
        elif not _has_ref(entry):
            report.error(f"Règles : constante « {key} » sans source (ref)")
    for key in ("sharpness_raw", "sharpness_element"):
        value = (rules.constants.get(key) or {}).get("value")
        if value is not None and (not isinstance(value, list) or len(value) != 7):
            report.error(f"Règles : « {key} » doit avoir 7 valeurs (rouge → violet)")

    combo_ids: set = set()
    references: dict = {}
    for combo in rules.combos:
        cid = combo.get("id")
        if not cid or cid in combo_ids:
            report.error(f"Règles : combo sans identifiant ou en double « {cid} »")
            continue
        combo_ids.add(cid)
        if not _has_ref(combo):
            report.error(f"Règles : combo « {cid} » sans source (ref)")
        hits = combo.get("hits") or []
        if not hits or any(not isinstance(h, dict) or not isinstance(h.get("mv"), (int, float))
                           or h.get("type") not in HIT_TYPES for h in hits):
            report.error(f"Règles : combo « {cid} » : coups invalides (mv numérique, type cut ou impact)")
        if combo.get("reference"):
            wtype = combo.get("weapon_type")
            if wtype in references:
                report.error(f"Règles : deux combos de référence pour « {wtype} »")
            references[wtype] = cid
    _validate_moves(rules.moves, rules.mode_names, report)

    present = {r[0] for r in conn.execute("SELECT DISTINCT weapon_type FROM weapons")}
    multipliers = (rules.constants.get("display_multiplier") or {}).get("value") or {}
    for wtype in MELEE_TYPES:
        if wtype not in present:
            continue
        if wtype not in references:
            report.error(f"Règles : pas de combo de référence pour « {wtype} »")
        if wtype not in multipliers:
            report.error(f"Règles : pas de multiplicateur d'affichage pour « {wtype} »")
    for wtype in RANGED_TYPES:
        if wtype in present and wtype not in multipliers:
            report.error(f"Règles : pas de multiplicateur d'affichage pour « {wtype} »")

    skills = {r[0] for r in conn.execute("SELECT id FROM skills")}
    skills_without_en = {r[0] for r in conn.execute("SELECT id FROM skills WHERE TRIM(COALESCE(name_en, '')) = ''")}
    modifier_ids: set = set()
    for mod in rules.modifiers:
        mid = mod.get("id")
        if not mid or mid in modifier_ids:
            report.error(f"Règles : modificateur sans identifiant ou en double « {mid} »")
            continue
        modifier_ids.add(mid)
        where = f"modificateur « {mid} »"
        if mod.get("kind") not in MODIFIER_KINDS:
            report.error(f"Règles : {where} : type inconnu « {mod.get('kind')} »")
        if not mod.get("group") or not isinstance(mod.get("rank"), int):
            report.error(f"Règles : {where} : group et rank (entier) obligatoires")
        if mod.get("scope", "both") not in MODIFIER_SCOPES:
            report.error(f"Règles : {where} : portée inconnue « {mod.get('scope')} » (melee, ranged ou both)")
        if mod.get("kind") == "skill" and mod.get("skill_id") not in skills:
            report.error(f"Règles : {where} : talent inconnu « {mod.get('skill_id')} »")
        if not str(mod.get("name_en") or "").strip() and mod.get("skill_id") not in skills:
            report.error(f"Règles : {where} : name_en manquant (obligatoire sans talent associé)")
        elif not str(mod.get("name_en") or "").strip() and mod.get("skill_id") in skills_without_en:
            report.error(f"Règles : {where} : name_en manquant (le talent « {mod.get('skill_id')} » n'a pas de nom anglais)")
        _check_effects(where, mod.get("effects"), combo_ids, report)
        if not _has_ref(mod):
            report.error(f"Règles : {where} sans source (ref)")

    option_ids: set = set()
    for opt in rules.options:
        oid = opt.get("id")
        if not oid or oid in option_ids:
            report.error(f"Règles : option sans identifiant ou en double « {oid} »")
            continue
        option_ids.add(oid)
        where = f"option « {oid} »"
        types = opt.get("weapon_types")
        if not isinstance(types, list) or not types or any(t not in MELEE_TYPES for t in types):
            report.error(f"Règles : {where} : weapon_types invalide {types}")
        if not str(opt.get("name_en") or "").strip():
            report.error(f"Règles : {where} : name_en manquant")
        condition = opt.get("condition") or {}
        if not isinstance(condition, dict) or any(k not in CONDITION_KEYS for k in condition):
            report.error(f"Règles : {where} : condition invalide {condition}")
        _check_effects(where, opt.get("effects"), combo_ids, report)
        if not _has_ref(opt):
            report.error(f"Règles : {where} sans source (ref)")

    validate_ranged(rules, conn, report)


def _flag(entry: dict) -> int:
    return 1 if entry.get("estimate") else 0


def _modifier_name_en(conn: sqlite3.Connection, mod: dict) -> str:
    """name_en du YAML, sinon le nom anglais du talent associé (skills.name_en)."""
    if str(mod.get("name_en") or "").strip():
        return mod["name_en"]
    row = conn.execute("SELECT name_en FROM skills WHERE id = ?", (mod.get("skill_id"),)).fetchone()
    return row[0] if row else ""


def write_rules(conn: sqlite3.Connection, rules: Rules, game: str) -> None:
    for key, entry in rules.constants.items():
        conn.execute("INSERT INTO rules_constants (key, value, estimate, ref) VALUES (?, ?, ?, ?)",
                     (key, json.dumps(entry.get("value"), ensure_ascii=False), _flag(entry), entry.get("ref", "")))
    for combo in rules.combos:
        hits = combo.get("hits") or []
        types = {h.get("type") for h in hits}
        conn.execute(
            'INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, '
            "is_reference, estimate, ref) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (f"{game}:combo:{combo['id']}", combo.get("weapon_type"), combo.get("name_fr", ""), combo.get("name_en", ""),
             json.dumps(hits, ensure_ascii=False), types.pop() if len(types) == 1 else "mixed",
             combo.get("element_mult"), 1 if combo.get("reference") else 0, _flag(combo), combo.get("ref", "")))
    order: dict[str, int] = {}
    for move in rules.moves:
        hits = move.get("hits") or []
        types = {h.get("type") for h in hits}
        wtype = move.get("weapon_type")
        order[wtype] = order.get(wtype, 0) + 1
        conn.execute(
            'INSERT INTO motion_values (id, weapon_type, attack_fr, attack_en, "values", damage_type, element_mult, '
            "is_reference, kind, mode_fr, mode_en, sort_order, name_to_confirm, estimate, ref) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, 'move', ?8, ?13, ?9, ?10, ?11, ?12)",
            (f"{game}:move:{move['id']}", wtype, move.get("name_fr", ""), move.get("name_en", ""),
             json.dumps(hits, ensure_ascii=False), types.pop() if len(types) == 1 else "mixed",
             move.get("element_mult"), move.get("mode_fr", ""), order[wtype],
             1 if move.get("name_to_confirm") else 0, _flag(move), move.get("ref", ""),
             rules.mode_names.get(move.get("mode_fr"), "")))
    for mod in rules.modifiers:
        conn.execute(
            "INSERT INTO modifiers (id, source_kind, source_id, name_fr, name_en, effects, stack_group, stack_rank, "
            "scope, estimate, ref) VALUES (?1, ?2, ?3, ?4, ?11, ?5, ?6, ?7, ?8, ?9, ?10)",
            (f"{game}:modifier:{mod['id']}", mod.get("kind"), mod.get("skill_id"), mod.get("name_fr", ""),
             json.dumps(mod.get("effects") or {}, ensure_ascii=False), mod.get("group", ""), mod.get("rank", 0),
             mod.get("scope", "both"), _flag(mod), mod.get("ref", ""), _modifier_name_en(conn, mod)))
    for opt in rules.options:
        conn.execute(
            "INSERT INTO weapon_options (id, name_fr, name_en, weapon_types, condition, effects, estimate, ref) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (f"{game}:option:{opt['id']}", opt.get("name_fr", ""), opt.get("name_en", ""), json.dumps(opt.get("weapon_types") or []),
             json.dumps(opt.get("condition") or {}, ensure_ascii=False),
             json.dumps(opt.get("effects") or {}, ensure_ascii=False), _flag(opt), opt.get("ref", "")))
    write_ranged(conn, rules, game)
    conn.commit()
