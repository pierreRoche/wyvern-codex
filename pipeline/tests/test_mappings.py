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
    assert maps.part("Head") == ("Head", "Tête", "normal", "Normal", "Normal")


def test_part_with_state(maps):
    assert maps.part("Back Legs (Enraged)") == ("Back Legs", "Pattes arrière", "enraged", "Enragé", "Enraged")


def test_composite_part_is_translated_atom_by_atom(maps):
    assert maps.part("Claw/Tail Pincer (Break Part)") == (
        "Claw/Tail Pincer", "Pince / Pince caudale", "broken", "Partie brisée", "Broken part")


def test_unknown_part_atom_gives_none(maps):
    assert maps.part("Antenna") == ("Antenna", None, "normal", "Normal", "Normal")


def test_status(maps):
    assert maps.status("Para") == ("paralysis", "Paralysie", "Paralysis")


def test_weapon_types_cover_14_types(maps):
    assert len(maps.weapon_types) == 14
    assert maps.weapon_types["Charge Blade"].kiranico_fr == "voltohache"


def test_vocabularies_loaded(maps):
    assert maps.vocabularies["rank"] == ["LR", "HR", "G"]


def test_kiranico_method_uses_kiranico_label_when_present(maps):
    assert maps.method(48, "Blesser tête") == ("break_head", "break", "Blesser tête", "Break Head")


def test_kiranico_method_falls_back_to_yaml_label(maps):
    assert maps.method(591, "") == ("break_eye", "break", "Blesser œil", "Break Eye")


def test_unknown_kiranico_method_is_none(maps):
    assert maps.method(9999, "x") is None


def test_all_method_kinds_are_in_vocabulary(maps):
    assert {m.kind for m in maps.kiranico_methods.values()} <= set(maps.vocabularies["condition_kind"])
    assert len(maps.kiranico_methods) == 52


def test_gathering_area(maps):
    assert maps.gathering_area("Area 10") == "Zone 10"
    assert maps.gathering_area("Camp") == "Camp"


def test_ghs_sha1_is_pinned(maps):
    assert len(maps.ghs_sha1) == 40


def test_english_labels_present_everywhere(maps):
    for table in (maps.states, maps.statuses, maps.gathering_kinds):
        assert all(entry["en"].strip() for entry in table.values())
    assert all(m.en.strip() for m in maps.kiranico_methods.values())


def test_english_labels_fix_faulty_ghs_names(maps):
    assert maps.state("Fatiqued")[2] == "Exhausted"
    assert maps.state("Break Part")[2] == "Broken part"
    assert maps.method(124, "")[3] == "Tail carve"
