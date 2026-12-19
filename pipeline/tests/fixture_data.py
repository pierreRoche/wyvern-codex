"""Données de test partagées (noms FR, drops et récompenses Kiranico) : tests et base de test de l'appli."""
from pipeline.importers.mh4u.names import FrNames
from pipeline.kiranico.parse import QuestRow


def make_fr_names() -> FrNames:
    return FrNames(
        monsters={"rathalos": "Rathalos"},
        items={"rathalos shard": "Éclat Rathalos", "iron ore": "Minerai de fer (K)"},
        weapons={
            ("charge_blade", "elite blade"): {"fr": "Lame garde d'élite", "attack": 252, "rarity": 1},
            ("charge_blade", "elite blade+"): {"fr": "Lame garde d'élite +", "attack": 324, "rarity": 2},
        },
        quests=[
            QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point"),
            QuestRow("guilde", 8, "Seigneur du ciel", "Chasser un Rathalos"),
            QuestRow("evenement", 10, None, None),
            QuestRow("evenement", 10, None, None),
        ],
        monster_pages={"rathalos": "rathalos"},
    )


def _k(item_id, name, pct, rank_id, method_id, label, qty=1):
    return {"id": item_id, "local_name": name,
            "pivot": {"item_id": item_id, "quantity": qty, "percentage": pct, "rank_id": rank_id,
                      "monsteritemmethod_id": method_id, "monsteritemmethod": {"id": method_id, "local_name": label}}}


def make_kiranico_monsters() -> list[dict]:
    return [{"id": 72, "local_name": "Rathalos", "items": [
        _k(1, "Éclat Rathalos", 38, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 62, 3, 3, "Dépecer"),
        _k(2, "Fouet Rathalos", 48, 3, 124, "Dépecer queue"),
        _k(1, "Éclat Rathalos", 52, 3, 124, "Dépecer queue"),
        _k(3, "Minerai de fer (K)", 60, 3, 48, "Blesser tête", qty=2),
    ]}]


def _r(item_id, name, pct, type_, qty=1, quest_id=2):
    return {"id": item_id, "local_name": name,
            "pivot": {"quest_id": quest_id, "item_id": item_id, "quantity": qty, "percentage": pct, "type": type_}}


def make_kiranico_quests() -> dict[int, dict | None]:
    return {
        1: None,  # page non identifiable → repli GHS
        2: {"id": 2, "monsters": [], "items": [
            _r(1, "Éclat Rathalos", 100, "A"), _r(2, "Fouet Rathalos", 20, "A"),
            _r(3, "Minerai de fer (K)", 80, "C", qty=2), _r(1, "Éclat Rathalos", 100, "C"),
        ]},
        3: {"id": 3, "monsters": [], "items": []},
    }


def make_kiranico_jewels() -> dict[int, list[list[tuple[int, int]]]]:
    """Joyau attaque 1 (1572) avec deux recettes : objet 2 ×1, ou objet 3 ×2."""
    return {1572: [[(2, 1)], [(3, 2)]]}
