"""Noms français issus de Kiranico (prioritaires sur la base GHS)."""
from dataclasses import dataclass, field

from pipeline.kiranico.parse import QuestRow, parse_js_vars, parse_link_list, parse_quest_list
from pipeline.report import Report
from pipeline.text import clean_text, norm_key

from .mappings import Mh4uMappings
from .pages import PAGES, weapon_pages


@dataclass
class FrNames:
    monsters: dict[str, str] = field(default_factory=dict)
    items: dict[str, str] = field(default_factory=dict)
    weapons: dict[tuple[str, str], dict] = field(default_factory=dict)
    quests: list[QuestRow] = field(default_factory=list)
    monster_pages: dict[str, str] = field(default_factory=dict)


def pair_names(en: list[tuple[str, str]], fr: list[tuple[str, str]], label: str, report: Report) -> dict[str, str]:
    """Associe deux listes Kiranico alignées (EN/FR) : clé EN normalisée → nom FR."""
    if len(en) != len(fr):
        report.error(f"Listes Kiranico {label} non alignées : {len(en)} EN / {len(fr)} FR")
        return {}
    result: dict[str, str] = {}
    ambiguous: set[str] = set()
    for (_, name_en), (_, name_fr) in zip(en, fr):
        key = norm_key(name_en)
        if key in result and result[key] != name_fr:
            ambiguous.add(key)
        result[key] = name_fr
    for key in sorted(ambiguous):
        del result[key]
        report.warn(f"Kiranico {label} : nom anglais ambigu « {key} » ignoré (à résoudre dans les corrections)")
    return result


def collect_fr_names(client, maps: Mh4uMappings, report: Report) -> FrNames:
    names = FrNames()

    monsters_en = parse_link_list(client.get(PAGES["monsters_en"]), "monster")
    monsters_fr = parse_link_list(client.get(PAGES["monsters_fr"]), "monstre")
    names.monsters = pair_names(monsters_en, monsters_fr, "monstres", report)
    if len(monsters_en) == len(monsters_fr):
        names.monster_pages = {
            norm_key(name_en): slug_fr for (_, name_en), (slug_fr, _) in zip(monsters_en, monsters_fr)
        }

    items_en = parse_link_list(client.get(PAGES["items_en"]), "item")
    items_fr = parse_link_list(client.get(PAGES["items_fr"]), "article")
    names.items = pair_names(items_en, items_fr, "objets", report)

    names.quests = parse_quest_list(client.get(PAGES["quests_fr"]))

    for wtype in maps.weapon_types.values():
        path_en, path_fr = weapon_pages(wtype)
        try:
            weapons_en = parse_js_vars(client.get(path_en))["weapons"]
            weapons_fr = {w["id"]: w for w in parse_js_vars(client.get(path_fr))["weapons"]}
        except ValueError:
            report.warn(f"Kiranico : page d'armes illisible pour {wtype.code}")
            continue
        for weapon in weapons_en:
            french = weapons_fr.get(weapon["id"])
            if french is None:
                report.warn(f"Kiranico : arme {weapon['id']} absente de la page FR {wtype.code}")
                continue
            names.weapons[(wtype.code, norm_key(weapon["local_name"]))] = {
                "fr": clean_text(french["local_name"]),
                "attack": weapon["attack"],
                "rarity": weapon["rarity"],
            }
    return names
