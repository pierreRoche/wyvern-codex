"""Règles de tir (arcs, fusarbalètes) : lecture des chaînes GHS des armes, contrôles, écriture en base."""
import json
import re
import sqlite3
from collections import Counter

from pipeline.report import Report

RANGED_TYPES = ("bow", "light_bowgun", "heavy_bowgun")
WEAPON_CLASS = {"bow": "bow", "light_bowgun": "bowgun", "heavy_bowgun": "bowgun"}
WEAPON_CLASSES = ("bow", "bowgun")
RANGED_CONSTANT_KEYS = ("critical_distance", "bow_charge", "ranged_star_note", "ranged_raw_correction")
SHOT_GROUPS = ("normal", "pierce", "pellet", "crag", "clust", "slicing", "element", "status", "support", "special")
DAMAGE_ELEMENTS = ("fire", "water", "thunder", "ice", "dragon")
ELEMENT_MODES = ("fixed", "attack", "weapon")
COATING_EFFECT_KEYS = ("raw_mult", "element_mult")
HIT_KEYS = {"count", "mv", "element", "fixed"}
BOW_CHARGE_LEVELS = 4
# GHS range les munitions dans un ordre fixe ; ces munitions de soutien suivent les munitions élémentaires.
# Un « Blast » placé avant elles est la munition Dragon (libellé erroné de GHS), un « Blast » placé après est
# la munition explosive.
LATE_AMMO = ("Tranq", "Paint", "Demon", "Armor", "Slicing")
_KIND_FR = {"bow": "tir d'arc", "bowgun": "munition", "coating": "enrobage"}


def _num(value) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _has_ref(entry: dict) -> bool:
    return isinstance(entry.get("ref"), str) and entry["ref"].strip() != ""


def _is_distance(value) -> bool:
    return isinstance(value, dict) and set(value) == {"inside", "outside"} and all(_num(x) for x in value.values())


def parse_bowgun_ammo(text: str | None) -> tuple[list[tuple[str, int | None, bool]], list[str], list[str]]:
    """« Normal1 4|Pierce1 2*|… » → ([(libellé, capacité ou None, étoile)], avertissements, erreurs)."""
    tokens = [t.strip() for t in (text or "").split("|") if t.strip()]
    names = [t.rsplit(" ", 1)[0] for t in tokens]
    shots: list[tuple[str, int | None, bool]] = []
    warnings: list[str] = []
    errors: list[str] = []
    late = False
    for i, token in enumerate(tokens):
        if " " not in token:
            errors.append(f"munition illisible « {token} »")
            continue
        name, cap = token.rsplit(" ", 1)
        digits = cap.rstrip("*")
        capacity = int(digits) if digits.isdigit() else None
        if capacity is None:
            warnings.append(f"capacité illisible « {token} » (capacité inconnue)")
        if name == "Blast" and not late:
            if not any(n in LATE_AMMO or n == "Blast" for n in names[i + 1:]):
                errors.append(f"« {token} » ambigu (munition Dragon ou explosive)")
                continue
            name = "Dragon"
        if name in LATE_AMMO:
            late = True
        shots.append((name, capacity, cap.endswith("*")))
    counts = Counter(name for name, _, _ in shots)
    errors += [f"munition « {name} » en double" for name, n in sorted(counts.items()) if n > 1]
    return shots, warnings, errors


def parse_bow_charges(text: str | None) -> list[tuple[str, bool]]:
    """« Rapid L1|Spread L2* » → [(libellé, étoile)], un élément par niveau de charge."""
    tokens = [t.strip() for t in (text or "").split("|") if t.strip()]
    return [(t.rstrip("*").strip(), t.endswith("*")) for t in tokens]


def parse_coatings(text: str | None) -> list[str]:
    """« Power|-|Para|… » → enrobages utilisables (« - » = emplacement vide)."""
    return [t.strip() for t in (text or "").split("|") if t.strip() and t.strip() != "-"]


def bowgun_order(rules) -> list[str]:
    """Libellés GHS des munitions de fusarbalète, dans l'ordre des règles (= ordre de GHS)."""
    return [s["ghs"] for s in rules.shots if s.get("weapon_class") == "bowgun"]


def apply_ammo_correction(shots, correction: dict, order) -> list[tuple[str, int | None, bool]]:
    """Applique une correction {libellé: None | « N » | « N* »} aux munitions lues dans GHS, puis remet l'ordre de GHS."""
    result = list(shots)
    for label, value in correction.items():
        if value is None:
            result = [s for s in result if s[0] != label]
            continue
        new = (label, int(value.rstrip("*")), value.endswith("*"))
        for i, shot in enumerate(result):
            if shot[0] == label:
                result[i] = new
                break
        else:
            result.append(new)
    order = list(order)
    return sorted(result, key=lambda s: order.index(s[0]) if s[0] in order else len(order))


def weapon_loadout(weapon_type: str, extra: dict, correction=None, order=()):
    """(tirs [(libellé, capacité, étoile)], enrobages, avertissements, erreurs) d'une arme à distance."""
    if WEAPON_CLASS[weapon_type] == "bow":
        charges = parse_bow_charges(extra.get("charges"))
        errors = ([f"{len(charges)} niveaux de charge (au plus {BOW_CHARGE_LEVELS})"]
                  if len(charges) > BOW_CHARGE_LEVELS else [])
        return [(label, None, star) for label, star in charges], parse_coatings(extra.get("coatings")), [], errors
    shots, warnings, errors = parse_bowgun_ammo(extra.get("ammo"))
    if correction is not None:
        shots = apply_ammo_correction(shots, correction, order)
    return shots, [], warnings, errors


def ranged_weapons(conn: sqlite3.Connection) -> list[tuple[str, str, dict]]:
    marks = ", ".join(f"?{i + 1}" for i in range(len(RANGED_TYPES)))
    rows = conn.execute(f"SELECT id, weapon_type, extra FROM weapons WHERE weapon_type IN ({marks}) ORDER BY id",
                        RANGED_TYPES).fetchall()
    out = []
    for wid, wtype, extra in rows:
        try:
            data = json.loads(extra or "{}")
        except ValueError:
            data = {}
        out.append((wid, wtype, data if isinstance(data, dict) else {}))
    return out


def _check_constants(rules, ranged_present: bool, report: Report) -> None:
    for key in RANGED_CONSTANT_KEYS:
        entry = rules.constants.get(key)
        if entry is None:
            if ranged_present:
                report.error(f"Règles : constante manquante « {key} »")
            continue
        if not isinstance(entry, dict) or "value" not in entry:
            report.error(f"Règles : constante « {key} » sans valeur")
            continue
        if not _has_ref(entry):
            report.error(f"Règles : constante « {key} » sans source (ref)")
        value = entry["value"]
        if key == "critical_distance" and not _is_distance(value):
            report.error("Règles : « critical_distance » doit valoir {inside, outside} (nombres)")
        if key == "bow_charge" and not (
                isinstance(value, dict) and set(value) == {"raw", "element"}
                and all(isinstance(value[k], list) and len(value[k]) == BOW_CHARGE_LEVELS
                        and all(_num(x) for x in value[k]) for k in ("raw", "element"))):
            report.error(f"Règles : « bow_charge » doit valoir {{raw, element}}, {BOW_CHARGE_LEVELS} nombres chacun")
        if key == "ranged_raw_correction" and not (
                isinstance(value, dict) and set(value) == set(RANGED_TYPES)
                and all(_num(v) and v > 0 for v in value.values())):
            report.error("Règles : « ranged_raw_correction » doit valoir {bow, light_bowgun, heavy_bowgun} (nombres > 0)")
        if key == "ranged_star_note" and not (
                isinstance(value, dict) and all(isinstance(value.get(k), str) and value[k].strip() for k in WEAPON_CLASSES)):
            report.error("Règles : « ranged_star_note » doit donner un texte pour bow et bowgun")
        if key == "ranged_star_note" and isinstance(value, dict):
            for k in WEAPON_CLASSES:
                if not (isinstance(value.get(f"{k}_en"), str) and value[f"{k}_en"].strip()):
                    report.error(f"Règles : « ranged_star_note » : texte anglais manquant ({k}_en)")


def _check_hit(where: str, hit, weapon_class, report: Report) -> None:
    if not isinstance(hit, dict) or set(hit) - HIT_KEYS:
        report.error(f"Règles : {where} : composante invalide {hit}")
        return
    count = hit.get("count")
    if isinstance(count, bool) or not isinstance(count, int) or count < 1:
        report.error(f"Règles : {where} : count doit être un entier ≥ 1")
    for key in ("mv", "fixed"):
        if key in hit and (not _num(hit[key]) or hit[key] < 0):
            report.error(f"Règles : {where} : {key} doit être un nombre ≥ 0")
    element = hit.get("element")
    if element is None:
        return
    if (not isinstance(element, dict) or set(element) - {"type", "mode", "value"}
            or element.get("mode") not in ELEMENT_MODES or not _num(element.get("value"))):
        report.error(f"Règles : {where} : élément invalide {element}")
    elif element["mode"] == "weapon":
        if weapon_class != "bow" or element.get("type") is not None:
            report.error(f"Règles : {where} : élément « weapon » réservé aux arcs, sans type")
    elif element.get("type") not in DAMAGE_ELEMENTS:
        report.error(f"Règles : {where} : élément inconnu « {element.get('type')} »")


def _check_corrections(rules, conn: sqlite3.Connection, order: list, report: Report) -> dict:
    """Contrôle `ammo_corrections` ; renvoie les corrections valides {arme: {libellé: valeur}}."""
    weapons = {wid: (wtype, extra) for wid, wtype, extra in ranged_weapons(conn)}
    valid: dict = {}
    seen: set = set()
    for i, entry in enumerate(rules.ammo_corrections):
        if not isinstance(entry, dict) or set(entry) != {"weapon", "ammo", "ref"}:
            report.error(f"Règles : ammo_corrections[{i}] : entrée invalide (clés weapon, ammo, ref attendues)")
            continue
        wid = entry["weapon"]
        where = f"Règles : ammo_corrections[{i}] ({wid}) : "
        if not isinstance(wid, str):
            report.error(where + "arme invalide (identifiant texte attendu)")
            continue
        ok = True
        if not _has_ref(entry):
            report.error(where + "sans source (ref)")
            ok = False
        if wid in seen:
            report.error(where + "arme en double")
            continue
        seen.add(wid)
        if wid not in weapons:
            report.error(where + "arme absente de la base ou ce n'est pas une arme à distance")
            continue
        wtype, extra = weapons[wid]
        if WEAPON_CLASS[wtype] != "bowgun":
            report.error(where + "ce n'est pas une fusarbalète")
            continue
        ammo = entry["ammo"]
        if not isinstance(ammo, dict) or not ammo:
            report.error(where + "ammo doit être un dictionnaire non vide")
            continue
        current = {name: (cap, star) for name, cap, star in parse_bowgun_ammo(extra.get("ammo"))[0]}
        for label, value in ammo.items():
            if label not in order:
                report.error(where + f"libellé inconnu « {label} »")
                ok = False
            elif value is not None and not (isinstance(value, str) and re.fullmatch(r"[1-9]\d*\*?", value)):
                report.error(where + f"valeur invalide pour « {label} » ({value!r} : null, « N » ou « N* » attendu, N ≥ 1)")
                ok = False
            elif value is None and label not in current:
                report.error(where + f"correction sans effet : « {label} » n'est pas dans la chaîne GHS")
                ok = False
            elif value is not None and current.get(label) == (int(value.rstrip("*")), value.endswith("*")):
                report.error(where + f"correction sans effet : « {label} » vaut déjà {value}")
                ok = False
        if ok:
            valid[wid] = ammo
    return valid


def validate_ranged(rules, conn: sqlite3.Connection, report: Report) -> None:
    present = {r[0] for r in conn.execute("SELECT DISTINCT weapon_type FROM weapons")}
    _check_constants(rules, any(t in present for t in RANGED_TYPES), report)

    labels: set = set()
    ids: set = set()
    for shot in rules.shots:
        sid = shot.get("id")
        if not sid or sid in ids:
            report.error(f"Règles : tir sans identifiant ou en double « {sid} »")
            continue
        ids.add(sid)
        where = f"tir « {sid} »"
        cls = shot.get("weapon_class")
        if cls not in WEAPON_CLASSES:
            report.error(f"Règles : {where} : weapon_class inconnue « {cls} »")
        ghs = shot.get("ghs")
        if not isinstance(ghs, str) or not ghs.strip():
            report.error(f"Règles : {where} : libellé GHS (ghs) manquant")
        elif (cls, ghs) in labels:
            report.error(f"Règles : {where} : libellé GHS « {ghs} » en double")
        labels.add((cls, ghs))
        if not str(shot.get("name_fr") or "").strip():
            report.error(f"Règles : {where} : name_fr manquant")
        if not str(shot.get("name_en") or "").strip():
            report.error(f"Règles : {where} : name_en manquant")
        if shot.get("group") not in SHOT_GROUPS:
            report.error(f"Règles : {where} : groupe inconnu « {shot.get('group')} »")
        hits = shot.get("hits")
        if not isinstance(hits, list) or (cls == "bow" and not hits):
            report.error(f"Règles : {where} : hits doit être une liste (non vide pour un arc)")
        else:
            for hit in hits:
                _check_hit(where, hit, cls, report)
        distance = shot.get("critical_distance", True)
        if not isinstance(distance, bool) and not _is_distance(distance):
            report.error(f"Règles : {where} : critical_distance doit valoir true, false ou {{inside, outside}}")
        if not _has_ref(shot):
            report.error(f"Règles : {where} sans source (ref)")

    coat_labels: set = set()
    coat_ids: set = set()
    for coat in rules.coatings:
        cid = coat.get("id")
        if not cid or cid in coat_ids:
            report.error(f"Règles : enrobage sans identifiant ou en double « {cid} »")
            continue
        coat_ids.add(cid)
        where = f"enrobage « {cid} »"
        ghs = coat.get("ghs")
        if not isinstance(ghs, str) or not ghs.strip() or ghs in coat_labels:
            report.error(f"Règles : {where} : libellé GHS manquant ou en double « {ghs} »")
        coat_labels.add(ghs)
        if not str(coat.get("name_fr") or "").strip():
            report.error(f"Règles : {where} : name_fr manquant")
        if not str(coat.get("name_en") or "").strip():
            report.error(f"Règles : {where} : name_en manquant")
        effects = coat.get("effects", {})
        if not isinstance(effects, dict) or any(k not in COATING_EFFECT_KEYS or not _num(v) for k, v in effects.items()):
            report.error(f"Règles : {where} : effects invalide {effects}")
        if not _has_ref(coat):
            report.error(f"Règles : {where} sans source (ref)")

    order = bowgun_order(rules)
    corrections = _check_corrections(rules, conn, order, report)
    missing: Counter = Counter()
    for wid, wtype, extra in ranged_weapons(conn):
        cls = WEAPON_CLASS[wtype]
        shots, coatings, warnings, errors = weapon_loadout(wtype, extra, corrections.get(wid), order)
        for message in warnings:
            report.warn(f"Tirs : {wid} : {message}", "Tirs")
        for message in errors:
            report.error(f"Tirs : {wid} : {message}")
        missing.update((cls, label) for label, _, _ in shots if (cls, label) not in labels)
        missing.update(("coating", label) for label in coatings if label not in coat_labels)
    for (kind, label), n in sorted(missing.items()):
        report.error(f"Tirs : {_KIND_FR[kind]} « {label} » absent des règles ({n} occurrence(s))")


def _hit_row(hit: dict) -> dict:
    element = hit.get("element")
    return {"count": hit.get("count", 1), "mv": hit.get("mv", 0), "fixed": hit.get("fixed", 0),
            "element": None if not element else
            {"type": element.get("type"), "mode": element.get("mode"), "value": element.get("value")}}


def write_ranged(conn: sqlite3.Connection, rules, game: str) -> None:
    shot_ids: dict = {}
    for shot in rules.shots:
        sid = f"{game}:shot:{shot['id']}"
        shot_ids[(shot.get("weapon_class"), shot.get("ghs"))] = sid
        conn.execute(
            "INSERT INTO ranged_shots (id, weapon_class, ghs, name_fr, name_en, shot_group, hits, critical_distance, "
            "estimate, ref) VALUES (?1, ?2, ?3, ?4, ?10, ?5, ?6, ?7, ?8, ?9)",
            (sid, shot.get("weapon_class"), shot.get("ghs"), shot.get("name_fr", ""), shot.get("group"),
             json.dumps([_hit_row(h) for h in shot.get("hits") or []], ensure_ascii=False),
             json.dumps(shot.get("critical_distance", True)), 1 if shot.get("estimate") else 0, shot.get("ref", ""),
             shot.get("name_en", "")))
    coat_ids: dict = {}
    for coat in rules.coatings:
        cid = f"{game}:coating:{coat['id']}"
        coat_ids[coat.get("ghs")] = cid
        conn.execute(
            "INSERT INTO ranged_coatings (id, ghs, name_fr, name_en, effects, estimate, ref) "
            "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            (cid, coat.get("ghs"), coat.get("name_fr", ""), coat.get("name_en", ""),
             json.dumps(coat.get("effects") or {}, ensure_ascii=False),
             1 if coat.get("estimate") else 0, coat.get("ref", "")))
    corrections = {c["weapon"]: c["ammo"] for c in rules.ammo_corrections if isinstance(c, dict)}
    order = bowgun_order(rules)
    for wid, wtype, extra in ranged_weapons(conn):
        cls = WEAPON_CLASS[wtype]
        shots, coatings, _, _ = weapon_loadout(wtype, extra, corrections.get(wid), order)
        for position, (label, capacity, starred) in enumerate(shots, start=1):
            sid = shot_ids.get((cls, label))
            if sid is not None:
                conn.execute("INSERT OR IGNORE INTO weapon_shots (weapon_id, position, shot_id, capacity, starred) "
                             "VALUES (?1, ?2, ?3, ?4, ?5)", (wid, position, sid, capacity, 1 if starred else 0))
        for position, label in enumerate(coatings, start=1):
            cid = coat_ids.get(label)
            if cid is not None:
                conn.execute("INSERT OR IGNORE INTO weapon_coatings (weapon_id, position, coating_id) VALUES (?1, ?2, ?3)",
                             (wid, position, cid))
