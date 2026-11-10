from pathlib import Path

import pytest

from pipeline.kiranico.parse import QuestRow, parse_js_vars, parse_link_list, parse_quest_list, parse_quest_paths

QUEST_LIST = """
<h2>Caravane</h2> <table class="table table-bordered">
<tr> <td class="shrink" rowspan="2">1</td> <td class="expand">
<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/caravane/1/quete-du-steak">Qu&ecirc;te du steak</a>
<span class="badge">Clé</span> </td> </tr>
<tr> <td><small>Livrer 1 steak à point ou 1 steak saignant</small></td> </tr>
<tr> <td class="shrink" rowspan="2">10</td> <td class="expand">
<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/evenement/10/na">#N/A</a> </td> </tr>
<tr> <td><small>#N/A</small></td> </tr>
"""

LINKS = """
<a href="https://kiranico.com/fr/mh4u/monstre">Monstres</a>
<a href="https://kiranico.com/fr/mh4u/monstre/seltas">Seltas</a>
<a href="https://kiranico.com/fr/mh4u/monstre/seltas-du-desert">Seltas du d&eacute;sert</a>
<a href="https://kiranico.com/index.php/fr/mh4u/monstre/rathalos" class="x">Rathalos</a>
"""

JS_VARS = """<script>
var js_vars = {"weapons":[{"id":1479,"local_name":"Hache en os","attack":378,"rarity":1}]};
</script>"""


def test_parse_quest_list_extracts_hub_stars_name_goal():
    rows = parse_quest_list(QUEST_LIST)
    assert rows[0] == QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point ou 1 steak saignant")


def test_parse_quest_list_turns_na_into_none():
    rows = parse_quest_list(QUEST_LIST)
    assert rows[1] == QuestRow("evenement", 10, None, None)


def test_parse_link_list_returns_slug_and_clean_text_in_order():
    assert parse_link_list(LINKS, "monstre") == [
        ("seltas", "Seltas"),
        ("seltas-du-desert", "Seltas du désert"),
        ("rathalos", "Rathalos"),
    ]


def test_parse_js_vars_decodes_embedded_json():
    data = parse_js_vars(JS_VARS)
    assert data["weapons"][0]["local_name"] == "Hache en os"


def test_parse_js_vars_raises_when_missing():
    with pytest.raises(ValueError, match="js_vars"):
        parse_js_vars("<html></html>")


def test_parse_quest_paths():
    assert parse_quest_paths(QUEST_LIST) == [
        ("caravane", 1, "/fr/mh4u/qu%C3%AAte/caravane/1/quete-du-steak"),
        ("evenement", 10, "/fr/mh4u/qu%C3%AAte/evenement/10/na"),
    ]


REAL = Path(__file__).parent / "fixtures" / "kiranico"


def test_real_quest_list_excerpt():
    rows = parse_quest_list((REAL / "quest_list_excerpt.html").read_text(encoding="utf-8"))
    assert rows[0] == QuestRow("caravane", 1, "Quête du steak", "Livrer 1 steak à point ou 1 steak saignant")
    assert len(rows) == 3


def test_real_weapon_page():
    weapons = parse_js_vars((REAL / "weapon_chargeblade_fr.html").read_text(encoding="utf-8"))["weapons"]
    assert weapons[0]["local_name"] == "Lame garde d'élite"


def test_real_monster_page():
    monster = parse_js_vars((REAL / "monster_rathalos_fr.html").read_text(encoding="utf-8"))["monster"]
    assert monster["id"] == 72
    assert {"rank_id", "percentage", "monsteritemmethod_id"} <= set(monster["items"][0]["pivot"])
