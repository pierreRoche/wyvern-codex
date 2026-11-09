import pytest


@pytest.mark.parametrize(
    "hub, stars, rank",
    [("Caravan", 1, "LR"), ("Caravan", 6, "LR"), ("Caravan", 7, "HR"), ("Caravan", 10, "HR"),
     ("Guild", 3, "LR"), ("Guild", 4, "HR"), ("Guild", 7, "HR"), ("Guild", 8, "G"),
     ("Event", 10, "G")],
)
def test_quest_rank(maps, hub, stars, rank):
    assert maps.quest_rank(hub, stars) == rank


def test_quest_rank_unknown_raises(maps):
    with pytest.raises(ValueError):
        maps.quest_rank("Caravan", 11)


def test_condition_code_and_label(maps):
    assert maps.condition("Tail Carve") == ("tail_carve", "Découpe de la queue")
    assert maps.condition("Shiny Drop (Ore)") == ("shiny_drop_ore", "Objet brillant (minerai)")
    assert maps.condition("Inconnue") == ("inconnue", None)


def test_part_without_state_is_normal(maps):
    assert maps.part("Head") == ("Head", "Tête", "normal", "Normal")


def test_part_with_state(maps):
    assert maps.part("Back Legs (Enraged)") == ("Back Legs", "Pattes arrière", "enraged", "Enragé")


def test_composite_part_is_translated_atom_by_atom(maps):
    assert maps.part("Claw/Tail Pincer (Break Part)") == (
        "Claw/Tail Pincer", "Pince / Pince caudale", "broken", "Partie brisée")


def test_unknown_part_atom_gives_none(maps):
    assert maps.part("Antenna") == ("Antenna", None, "normal", "Normal")


def test_status(maps):
    assert maps.status("Para") == ("paralysis", "Paralysie")


def test_weapon_types_cover_14_types(maps):
    assert len(maps.weapon_types) == 14
    assert maps.weapon_types["Charge Blade"].kiranico_fr == "voltohache"


def test_vocabularies_loaded(maps):
    assert maps.vocabularies["rank"] == ["LR", "HR", "G"]
