"""Chemins des pages Kiranico utilisées pour MH4U."""
from .mappings import WeaponType

PAGES = {
    "monsters_en": "/en/mh4u/monster",
    "monsters_fr": "/fr/mh4u/monstre",
    "items_en": "/en/mh4u/item",
    "items_fr": "/fr/mh4u/article",
    "armor_sets_fr": "/fr/mh4u/armure/ensemble/tout",
    "jewels_fr": "/fr/mh4u/armure/bijou",
    "quests_fr": "/fr/mh4u/qu%C3%AAte",
}


def weapon_pages(wt: WeaponType) -> tuple[str, str]:
    return f"/en/mh4u/weapon/{wt.kiranico_en}", f"/fr/mh4u/arme/{wt.kiranico_fr}"


def monster_page_fr(slug: str) -> str:
    return f"/fr/mh4u/monstre/{slug}"
