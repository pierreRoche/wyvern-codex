from pathlib import Path

import pytest

from pipeline.importers.mh4u.importer import Mh4uImporter
from pipeline.importers.mh4u.jewel_recipes import load_jewel_recipes, parse_jewel_recipes


def jewel(item_id, *items):
    return {"item_id": item_id, "items": [{"id": i, "pivot": {"quantity": q}} for i, q in items]}


def test_parse_regroupe_les_variantes_dans_l_ordre_de_la_page():
    js = {"jewels": [jewel(1572, (2, 1)), jewel(1573, (1, 2)), jewel(1572, (3, 2), (1, 1))]}
    assert parse_jewel_recipes(js) == {1572: [[(2, 1)], [(3, 2), (1, 1)]], 1573: [[(1, 2)]]}


def test_load_ecrit_une_variante_par_recette(loaded, ghs_conn):
    out, report = loaded
    load_jewel_recipes(out, ghs_conn, {1572: [[(2, 1)], [(3, 2)]]}, report)
    rows = out.execute("SELECT variant, item_id, quantity FROM recipes "
                       "WHERE entity_id = 'mh4u:decoration:1572' ORDER BY variant").fetchall()
    assert rows == [(1, "mh4u:item:2", 1), (2, "mh4u:item:3", 2)]


def test_repli_ghs_si_joyau_absent_de_kiranico(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, {}, report)
    rows = out.execute("SELECT variant, item_id, quantity FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchall()
    assert rows == [(1, "mh4u:item:2", 4)]
    assert any("1572" in w for w in report.warnings_in("Recettes de joyaux : repli GHS"))


def test_repli_ghs_si_materiau_inconnu(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, {1572: [[(999999, 1)]]}, report)
    rows = out.execute("SELECT item_id FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchall()
    assert rows == [("mh4u:item:2",)]


def test_sans_page_kiranico_tout_vient_de_ghs(loaded, ghs_conn):
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    load_jewel_recipes(out, ghs_conn, None, report)
    assert out.execute("SELECT COUNT(*) FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchone()[0] == 1


def _page(jewels):
    import json
    return f"<script>var js_vars = {json.dumps({'jewels': jewels})};</script>"


@pytest.mark.parametrize("jewels", [
    [{"item_id": 1572, "items": [{"id": 2}]}],             # pivot manquant : KeyError
    [{"item_id": 1572, "items": [{"id": 2, "pivot": 5}]}],  # pivot de mauvais type : TypeError
    [{"item_id": 1572, "items": None}],                      # liste d'objets absente : TypeError
])
def test_page_de_forme_inattendue_replie_sur_ghs(loaded, ghs_conn, jewels):
    class Client:
        def get(self, path):
            return _page(jewels)
    out, report = loaded
    ghs_conn.execute("INSERT INTO components VALUES (90, 1572, 2, 4, 'Create')")
    importer = Mh4uImporter(Path(__file__).resolve().parents[1], Client(), download=lambda url: b"")
    recipes = importer._jewel_recipes(report)
    assert recipes is None
    assert report.warnings_in("Recettes de joyaux : repli GHS")
    load_jewel_recipes(out, ghs_conn, recipes, report)
    rows = out.execute("SELECT variant, item_id, quantity FROM recipes WHERE entity_id = 'mh4u:decoration:1572'").fetchall()
    assert rows == [(1, "mh4u:item:2", 4)]
