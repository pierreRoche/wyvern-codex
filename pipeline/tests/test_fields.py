from pipeline.importers.mh4u.fields import (
    parse_affinity, parse_elements, parse_sharpness, to_int, weapon_extra,
)


def test_to_int():
    assert to_int(None) is None
    assert to_int("") is None
    assert to_int("-10") == -10
    assert to_int(250) == 250


def test_parse_affinity():
    assert parse_affinity("") == (0, None)
    assert parse_affinity(None) == (0, None)
    assert parse_affinity("15") == (15, None)
    assert parse_affinity("-45/20") == (-45, 20)


def test_parse_sharpness():
    assert parse_sharpness("5.7.13.5.0.0.0 5.7.13.13.0.0.0") == {
        "base": [5, 7, 13, 5, 0, 0, 0],
        "plus1": [5, 7, 13, 13, 0, 0, 0],
    }
    assert parse_sharpness("") is None


def test_parse_elements_skips_empty_and_flags_awaken():
    pairs = [("Fire", 250, False), ("", None, False), ("Blastblight", "120", True)]
    assert parse_elements(pairs) == [
        {"type": "fire", "value": 250, "awaken": False},
        {"type": "blastblight", "value": 120, "awaken": True},
    ]


def test_weapon_extra_keeps_only_non_empty_values():
    assert weapon_extra({"phial": "Impact", "horn_notes": "", "ammo": None}) == {"phial": "Impact"}
