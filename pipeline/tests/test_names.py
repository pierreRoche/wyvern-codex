import json

from pipeline.importers.mh4u.names import FrNames, collect_fr_names, pair_names
from pipeline.importers.mh4u.pages import PAGES, monster_page_fr, weapon_pages
from pipeline.report import Report


class FakeClient:
    def __init__(self, pages):
        self.pages = pages

    def get(self, path):
        return self.pages.get(path, "<html></html>")


def links(lang, section, entries):
    return "".join(
        f'<a href="https://kiranico.com/{lang}/mh4u/{section}/{slug}">{name}</a>' for slug, name in entries
    )


def weapons_page(weapons):
    return f"<script>var js_vars = {json.dumps({'weapons': weapons})};</script>"


def test_pair_names_maps_english_key_to_french():
    report = Report()
    result = pair_names([("a", "Rathalos Lash")], [("b", "Fouet Rathalos")], "objets", report)
    assert result == {"rathalos lash": "Fouet Rathalos"}


def test_pair_names_length_mismatch_is_an_error():
    report = Report()
    assert pair_names([("a", "A")], [], "objets", report) == {}
    assert "objets" in report.errors[0]


def test_pair_names_drops_ambiguous_keys_with_warning():
    report = Report()
    result = pair_names([("a", "Potion"), ("b", "Potion")], [("c", "Potion"), ("d", "Potion verte")], "objets", report)
    assert result == {}
    assert "potion" in report.warnings[0]


def test_collect_fr_names(maps):
    cb_en, cb_fr = weapon_pages(maps.weapon_types["Charge Blade"])
    client = FakeClient({
        PAGES["monsters_en"]: links("en", "monster", [("rathalos", "Rathalos")]),
        PAGES["monsters_fr"]: links("fr", "monstre", [("rathalos-fr", "Rathalos")]),
        PAGES["items_en"]: links("en", "item", [("rathalos-lash", "Rathalos Lash")]),
        PAGES["items_fr"]: links("fr", "article", [("fouet-rathalos", "Fouet Rathalos")]),
        PAGES["quests_fr"]: (
            '<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/caravane/1/x">Qu&ecirc;te du steak</a>'
            "<small>Livrer 1 steak</small>"
        ),
        cb_en: weapons_page([{"id": 7, "local_name": "Elite Blade", "attack": 252, "rarity": 1}]),
        cb_fr: weapons_page([{"id": 7, "local_name": "Lame garde d'élite", "attack": 252, "rarity": 1}]),
    })
    report = Report()
    fr = collect_fr_names(client, maps, report)
    assert isinstance(fr, FrNames)
    assert fr.monsters == {"rathalos": "Rathalos"}
    assert fr.monster_pages == {"rathalos": "rathalos-fr"}
    assert fr.items == {"rathalos lash": "Fouet Rathalos"}
    assert fr.quests[0].name == "Quête du steak"
    assert fr.weapons[("charge_blade", "elite blade")] == {"fr": "Lame garde d'élite", "attack": 252, "rarity": 1}
    assert report.ok


def test_monster_page_path():
    assert monster_page_fr("rathalos") == "/fr/mh4u/monstre/rathalos"
