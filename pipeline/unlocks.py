"""Déblocage des quêtes : prérequis GHS (quest_prereqs) et pipeline/rules/<jeu>-unlocks.yaml → quest_unlocks, star_unlocks."""
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from pipeline.report import Report

KINDS = ("quest", "star", "hunter_rank", "monster", "other")
STAR_HUBS = ("caravan", "guild")
HUB_FR = {"caravan": "Caravane", "guild": "Guilde"}
CATEGORY = "Déblocage des quêtes"
CATEGORIES = ("key", "urgent", "normal")
MISSING_EN = "Anglais manquant"


@dataclass
class Unlocks:
    star_rules: list = field(default_factory=list)
    conditions: list = field(default_factory=list)
    category_overrides: list = field(default_factory=list)


def load_unlocks(path: Path) -> Unlocks | None:
    path = Path(path)
    if not path.exists():
        return None
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Unlocks(star_rules=list(raw.get("star_rules") or []), conditions=list(raw.get("conditions") or []),
                   category_overrides=list(raw.get("category_overrides") or []))


def _is_int(value) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _sourced(entry: dict, where: str, report: Report) -> bool:
    verified = entry.get("verified")
    if not isinstance(verified, bool):
        report.error(f"Déblocage : {where} : verified (true ou false) obligatoire")
        return False
    source = entry.get("source")
    if verified and not (isinstance(source, str) and source.strip()):
        report.error(f"Déblocage : {where} : sans source (renseigner source, ou verified: false)")
        return False
    return True


def _source_en(entry: dict, where: str, report: Report) -> str:
    """source_en d'une entrée ; avertit si une source non vide n'a pas de version anglaise."""
    source_en = entry.get("source_en")
    source_en = source_en.strip() if isinstance(source_en, str) else ""
    if not source_en and isinstance(entry.get("source"), str) and entry["source"].strip():
        report.warn(f"Déblocage : {where} : source_en manquante", MISSING_EN)
    return source_en


def _apply_category_overrides(conn: sqlite3.Connection, entries: list, game: str, report: Report) -> None:
    """Corrige quests.category (décision du joueur) ; avant les contrôles, qui voient les catégories corrigées."""
    known = {row[0] for row in conn.execute("SELECT id FROM quests")}
    for i, entry in enumerate(entries, 1):
        where = f"catégorie imposée n° {i}"
        if not isinstance(entry, dict):
            report.error(f"Déblocage : {where} : entrée invalide")
            continue
        qid, category, source = entry.get("quest"), entry.get("category"), entry.get("source")
        if _is_int(qid):
            qid = f"{game}:quest:{qid}"
        where = f"catégorie imposée (quête {qid})"
        if not isinstance(qid, str) or qid not in known:
            report.error(f"Déblocage : {where} : quête inconnue « {qid} »")
        elif category not in CATEGORIES:
            report.error(f"Déblocage : {where} : catégorie inconnue « {category} » (attendu : {', '.join(CATEGORIES)})")
        elif not (isinstance(source, str) and source.strip()):
            report.error(f"Déblocage : {where} : sans source")
        else:
            conn.execute("UPDATE quests SET category = ?1 WHERE id = ?2", (category, qid))


def is_opening_quest(quest: tuple, hub: str, stars: int) -> bool:
    """Quête d'ouverture du niveau `stars` : rangée dans le même lieu au niveau suivant (spec §2), quelle que soit sa catégorie."""
    return quest[0] == hub and quest[1] == stars + 1


def _star_rules(entries: list, game: str, quests: dict, report: Report) -> list[tuple]:
    rules: list[tuple] = []
    levels: set[tuple[str, int]] = set()
    for i, rule in enumerate(entries, 1):
        where = f"règle d'ouverture n° {i}"
        if not isinstance(rule, dict):
            report.error(f"Déblocage : {where} : entrée invalide")
            continue
        hub, stars, numbers = rule.get("hub"), rule.get("stars"), rule.get("quests")
        if hub not in STAR_HUBS or not _is_int(stars) or stars < 1:
            report.error(f"Déblocage : {where} : lieu « {hub} » ou niveau « {stars} » invalide "
                         "(caravan ou guild, entier ≥ 1)")
            continue
        where = f"règle d'ouverture {HUB_FR[hub]} ★{stars}"
        if (hub, stars) in levels:
            report.error(f"Déblocage : {where} en double")
            continue
        levels.add((hub, stars))
        if not isinstance(numbers, list) or not numbers:
            report.error(f"Déblocage : {where} : liste de quêtes vide ou absente")
            continue
        if not _sourced(rule, where, report):
            continue
        source_en = _source_en(rule, where, report)
        listed: set[str] = set()
        for n in numbers:
            qid = f"{game}:quest:{n}"
            if not _is_int(n) or qid not in quests:
                report.error(f"Déblocage : {where} : quête inconnue « {n} »")
                continue
            if qid in listed:
                continue
            listed.add(qid)
            # Le raccourci « J'en suis à ★N » ne coche que les clés et urgentes du lieu : refuser le reste.
            if quests[qid][0] != hub:
                report.error(f"Déblocage : {where} : {qid} est d'un autre lieu ({HUB_FR.get(quests[qid][0], quests[qid][0])})")
                continue
            if quests[qid][2] == "normal":
                report.error(f"Déblocage : {where} : {qid} est une quête normale (seules les clés et urgentes ouvrent un niveau)")
                continue
            # Quête d'ouverture : rangée au niveau N+1, jouable dès que N est ouvert (spec §2).
            if quests[qid][:2] != (hub, stars) and not is_opening_quest(quests[qid], hub, stars):
                report.warn(f"{where} : {qid} n'est pas une quête de ce niveau", CATEGORY)
            rules.append((hub, stars, qid, rule.get("source") or "", int(rule["verified"]), source_en))
    return rules


def _condition_value(kind, value, game: str, quests: dict, monsters: set, max_stars: dict,
                     where: str, report: Report) -> str | None:
    if kind == "quest":
        qid = f"{game}:quest:{value}"
        if _is_int(value) and qid in quests:
            return qid
        report.error(f"Déblocage : {where} : quête inconnue « {value} »")
    elif kind == "monster":
        mid = f"{game}:monster:{value}"
        if _is_int(value) and mid in monsters:
            return mid
        report.error(f"Déblocage : {where} : monstre inconnu « {value} »")
    elif kind == "hunter_rank":
        if _is_int(value) and value >= 1:
            return str(value)
        report.error(f"Déblocage : {where} : rang de chasseur invalide « {value} »")
    elif kind == "star":
        hub, _, stars = str(value).partition(":")
        if hub in STAR_HUBS and stars.isdigit() and 1 <= int(stars) <= max_stars.get(hub, 0):
            return f"{hub}:{int(stars)}"
        report.error(f"Déblocage : {where} : niveau inconnu « {value} »")
    elif kind == "other":
        if value is None:
            return ""
        report.error(f"Déblocage : {where} : une condition « other » n'a pas de value")
    else:
        report.error(f"Déblocage : {where} : type inconnu « {kind} » (attendu : {', '.join(KINDS)})")
    return None


def _conditions(entries: list, game: str, quests: dict, monsters: set, max_stars: dict, seen: set,
                report: Report) -> list[tuple]:
    rows: list[tuple] = []
    for i, cond in enumerate(entries, 1):
        if not isinstance(cond, dict):
            report.error(f"Déblocage : condition n° {i} : entrée invalide")
            continue
        number = cond.get("quest")
        where = f"condition n° {i} (quête {number})"
        qid = f"{game}:quest:{number}"
        if not _is_int(number) or qid not in quests:
            report.error(f"Déblocage : {where} : quête inconnue « {number} »")
            continue
        kind = cond.get("kind")
        value = _condition_value(kind, cond.get("value"), game, quests, monsters, max_stars, where, report)
        if value is None:
            continue
        if kind == "quest" and value == qid:
            report.error(f"Déblocage : {where} : une quête ne peut pas être sa propre condition")
            continue
        label = cond.get("label_fr")
        if not isinstance(label, str) or not label.strip():
            report.error(f"Déblocage : {where} : label_fr obligatoire")
            continue
        label_en = cond.get("label_en")
        if not isinstance(label_en, str) or not label_en.strip():
            report.error(f"Déblocage : {where} : label_en obligatoire")
            continue
        if not _sourced(cond, where, report):
            continue
        key = (qid, kind, label.strip() if kind == "other" else value)
        if key in seen:
            report.error(f"Déblocage : {where} : condition en double (déjà présente, GHS compris)")
            continue
        seen.add(key)
        rows.append((qid, kind, value, label.strip(), cond.get("source") or "", int(cond["verified"]),
                     label_en.strip(), _source_en(cond, where, report)))
    return rows


def find_cycles(deps: dict[str, set[str]]) -> list[list[str]]:
    """Cycles du graphe quête → quêtes dont elle dépend (parcours en profondeur itératif ; nœud inconnu ignoré)."""
    white, grey, black = 0, 1, 2
    color = {node: white for node in deps}
    cycles: list[list[str]] = []
    for start in sorted(deps):
        if color[start] != white:
            continue
        color[start] = grey
        path = [start]
        stack = [iter(sorted(deps[start]))]
        while stack:
            nxt = next(stack[-1], None)
            if nxt is None:
                color[path.pop()] = black
                stack.pop()
                continue
            state = color.get(nxt, black)
            if state == grey:
                cycles.append(path[path.index(nxt):] + [nxt])
            elif state == white:
                color[nxt] = grey
                path.append(nxt)
                stack.append(iter(sorted(deps.get(nxt, ()))))
    return cycles


def _dependencies(rows: list[tuple], rules: list[tuple], quests: dict) -> dict[str, set[str]]:
    """Quête → quêtes à faire avant : conditions `quest`, règles des niveaux inférieurs du lieu, conditions `star`."""
    by_level: dict[tuple[str, int], list[str]] = {}
    for hub, stars, qid, *_ in rules:
        by_level.setdefault((hub, stars), []).append(qid)

    def below(hub: str, stars: int) -> set[str]:
        return {qid for (h, s), ids in by_level.items() if h == hub and s < stars for qid in ids}

    # Niveau effectif : une quête listée dans la règle du niveau N et rangée en N+1 (quête d'ouverture, toute catégorie)
    # est jouable dès que N est ouvert ; rangée en N+2 ou plus, elle garde son niveau (et bloque donc le build).
    effective = {qid: stars for qid, (_, stars, _, _) in quests.items()}
    for (hub, stars), ids in by_level.items():
        for qid in ids:
            if qid in quests and is_opening_quest(quests[qid], hub, stars):
                effective[qid] = stars
    deps: dict[str, set[str]] = {qid: set() for qid in quests}
    for qid, (hub, _, _, _) in quests.items():
        if hub in STAR_HUBS:
            deps[qid] |= below(hub, effective[qid])
    for qid, kind, value, *_ in rows:
        if kind == "quest":
            deps.setdefault(qid, set()).add(value)
        elif kind == "star":
            hub, _, stars = value.partition(":")
            deps.setdefault(qid, set()).update(below(hub, int(stars)))
    return deps


def _warn_gaps(rows: list[tuple], rules: list[tuple], quests: dict, max_stars: dict, report: Report) -> None:
    levels = {(hub, stars) for hub, stars, *_ in rules}
    for hub in STAR_HUBS:
        for n in range(1, max_stars.get(hub, 0)):
            if (hub, n) not in levels:
                report.warn(f"Niveau sans règle d'ouverture : {HUB_FR[hub]} ★{n} → ★{n + 1} (ouvert sans condition)",
                            CATEGORY)
    with_condition = {row[0] for row in rows}
    for qid, (hub, stars, category, name) in sorted(quests.items()):
        if (hub in STAR_HUBS and category in ("key", "urgent") and qid not in with_condition and stars > 1
                and (hub, stars - 1) not in levels):
            label = "clé" if category == "key" else "urgente"
            report.warn(f"Quête {label} sans condition de déblocage : {qid} « {name} » ({HUB_FR[hub]} ★{stars})",
                        CATEGORY)


def import_unlocks(conn: sqlite3.Connection, unlocks: Unlocks | None, game: str, report: Report) -> None:
    """Écrit quest_unlocks (GHS + YAML) et star_unlocks ; erreurs et avertissements dans le rapport."""
    if unlocks is not None:
        _apply_category_overrides(conn, unlocks.category_overrides, game, report)
    quests = {qid: (hub, stars, category, name) for qid, hub, stars, category, name
              in conn.execute("SELECT id, hub, stars, category, name_fr FROM quests")}
    names_en = dict(conn.execute("SELECT id, name_en FROM quests"))
    monsters = {row[0] for row in conn.execute("SELECT id FROM monsters")}
    max_stars: dict[str, int] = {}
    for hub, stars, _, _ in quests.values():
        max_stars[hub] = max(max_stars.get(hub, 0), stars)

    rows: list[tuple] = []
    seen: set[tuple] = set()
    for quest_id, prereq_id in conn.execute(
            "SELECT quest_id, prereq_quest_id FROM quest_prereqs ORDER BY quest_id, prereq_quest_id").fetchall():
        name = quests[prereq_id][3] if prereq_id in quests else prereq_id
        name_en = names_en.get(prereq_id)
        if not name_en:
            report.warn(f"Déblocage : {quest_id} : nom anglais de la quête « {name} » ({prereq_id}) manquant, "
                        "nom français utilisé", MISSING_EN)
            name_en = name
        rows.append((quest_id, "quest", prereq_id, f"Terminer « {name} »", "GHS", 1, f"Complete “{name_en}”", "GHS"))
        seen.add((quest_id, "quest", prereq_id))

    rules: list[tuple] = []
    if unlocks is not None:
        rules = _star_rules(unlocks.star_rules, game, quests, report)
        rows += _conditions(unlocks.conditions, game, quests, monsters, max_stars, seen, report)

    conn.executemany("INSERT INTO quest_unlocks (quest_id, kind, value, label_fr, source, verified, label_en, source_en) "
                     "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", rows)
    conn.executemany("INSERT INTO star_unlocks (hub, stars, quest_id, source, verified, source_en) "
                     "VALUES (?1, ?2, ?3, ?4, ?5, ?6)", rules)
    for cycle in find_cycles(_dependencies(rows, rules, quests)):
        report.error(f"Cycle de déblocage : {' → '.join(cycle)}")
    _warn_gaps(rows, rules, quests, max_stars, report)
    conn.commit()
