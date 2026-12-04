from pathlib import Path

import yaml

from pipeline.report import Report
from pipeline.unlocks import Unlocks, find_cycles, import_unlocks, load_unlocks

KEY_99 = ("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
          "VALUES ('mh4u:quest:99', 'Clé ★2', 'Key 2', 'caravan', 'key', 'LR', 2, 'mh4u:location:1', 'Goal')")


def _unlocks(tmp_path: Path, content: dict) -> Unlocks:
    path = tmp_path / "unlocks.yaml"
    path.write_text(yaml.safe_dump(content, allow_unicode=True), encoding="utf-8")
    return load_unlocks(path)


def _rows(conn):
    return conn.execute("SELECT quest_id, kind, value, label_fr, source, verified FROM quest_unlocks "
                        "ORDER BY quest_id, kind, value").fetchall()


def _rows_en(conn):
    return conn.execute("SELECT quest_id, kind, label_en, source_en FROM quest_unlocks "
                        "ORDER BY quest_id, kind, value").fetchall()


def test_load_absent(tmp_path):
    assert load_unlocks(tmp_path / "absent.yaml") is None


def test_prerequis_ghs(loaded):
    conn, _ = loaded
    report = Report()
    import_unlocks(conn, None, "mh4u", report)
    assert report.errors == []
    assert _rows(conn) == [("mh4u:quest:2", "quest", "mh4u:quest:1", "Terminer « Quête du steak »", "GHS", 1)]
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0
    assert _rows_en(conn) == [("mh4u:quest:2", "quest", "Complete “Steak Your Ground”", "GHS")]


def test_yaml_importe(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [1], "source": "https://exemple/regles",
                        "source_en": "https://exemple/regles/en", "verified": True}],
        "conditions": [
            {"quest": 2, "kind": "hunter_rank", "value": 30, "label_fr": "Rang de chasseur 30", "label_en": "EN",
             "source": "https://exemple/hr", "source_en": "https://exemple/hr/en", "verified": True},
            {"quest": 2, "kind": "monster", "value": 72, "label_fr": "Avoir chassé un Rathalos", "label_en": "EN",
             "source": "https://exemple/m", "source_en": "https://exemple/m/en", "verified": True},
            {"quest": 2, "kind": "star", "value": "guild:7", "label_fr": "Guilde ★7 ouverte", "label_en": "EN",
             "source": "https://exemple/s", "source_en": "https://exemple/s/en", "verified": True},
            {"quest": 3, "kind": "other", "label_fr": "Télécharger la quête", "label_en": "EN", "verified": False},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert _rows(conn) == [
        ("mh4u:quest:2", "hunter_rank", "30", "Rang de chasseur 30", "https://exemple/hr", 1),
        ("mh4u:quest:2", "monster", "mh4u:monster:72", "Avoir chassé un Rathalos", "https://exemple/m", 1),
        ("mh4u:quest:2", "quest", "mh4u:quest:1", "Terminer « Quête du steak »", "GHS", 1),
        ("mh4u:quest:2", "star", "guild:7", "Guilde ★7 ouverte", "https://exemple/s", 1),
        ("mh4u:quest:3", "other", "", "Télécharger la quête", "", 0),
    ]
    assert conn.execute("SELECT hub, stars, quest_id, source, verified FROM star_unlocks").fetchall() == [
        ("caravan", 1, "mh4u:quest:1", "https://exemple/regles", 1)]
    assert [row[2:] for row in _rows_en(conn)] == [
        ("EN", "https://exemple/hr/en"), ("EN", "https://exemple/m/en"), ("Complete “Steak Your Ground”", "GHS"),
        ("EN", "https://exemple/s/en"), ("EN", "")]
    assert conn.execute("SELECT source_en FROM star_unlocks").fetchall() == [("https://exemple/regles/en",)]
    assert [w for w in report.warnings if "Anglais manquant" in w] == []
    assert report.warning_categories.count("Anglais manquant") == 0


def test_references_inconnues(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [999], "source": "s", "verified": True},
                       {"hub": "village", "stars": 1, "quests": [1], "source": "s", "verified": True}],
        "conditions": [
            {"quest": 999, "kind": "other", "label_fr": "x", "label_en": "EN", "source": "s", "verified": True},
            {"quest": 2, "kind": "quest", "value": 998, "label_fr": "x", "label_en": "EN", "source": "s", "verified": True},
            {"quest": 2, "kind": "monster", "value": 997, "label_fr": "x", "label_en": "EN", "source": "s", "verified": True},
            {"quest": 2, "kind": "star", "value": "guild:11", "label_fr": "x", "label_en": "EN", "source": "s", "verified": True},
            {"quest": 2, "kind": "rang", "value": 3, "label_fr": "x", "label_en": "EN", "source": "s", "verified": True},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert len(report.errors) == 7
    for text in ("« 999 »", "« 998 »", "« 997 »", "« guild:11 »", "« rang »", "village"):
        assert any(text in e for e in report.errors), text
    assert conn.execute("SELECT COUNT(*) FROM quest_unlocks WHERE source <> 'GHS'").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0


def test_source_obligatoire_sauf_non_verifiee(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "guild", "stars": 1, "quests": [2], "verified": True}],
        "conditions": [
            {"quest": 2, "kind": "hunter_rank", "value": 5, "label_fr": "RC 5", "label_en": "EN", "verified": True},
            {"quest": 2, "kind": "other", "label_fr": "Sans statut", "label_en": "EN", "source": "s"},
            {"quest": 2, "kind": "monster", "value": 72, "label_fr": "Rathalos", "label_en": "EN", "verified": False},
        ],
    })
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert len(report.errors) == 3
    assert sum("sans source" in e for e in report.errors) == 2
    assert any("verified" in e for e in report.errors)
    assert ("mh4u:quest:2", "monster", "mh4u:monster:72", "Rathalos", "", 0) in _rows(conn)


def test_doublon_avec_ghs(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 2, "kind": "quest", "value": 1, "label_fr": "Steak", "label_en": "EN", "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("double" in e for e in report.errors)


def test_cycle_refuse(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 1, "kind": "quest", "value": 2, "label_fr": "Seigneur du ciel", "label_en": "EN", "source": "s", "verified": True},
        {"quest": 3, "kind": "quest", "value": 3, "label_fr": "Elle-même", "label_en": "EN", "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("Cycle" in e and "mh4u:quest:1" in e and "mh4u:quest:2" in e for e in report.errors)
    assert any("propre condition" in e for e in report.errors)


URGENT_98 = ("INSERT INTO quests (id, name_fr, name_en, hub, category, rank, stars, location_id, goal_en) "
             "VALUES ('mh4u:quest:98', 'Urgente ★3', 'Urgent 3', 'caravan', 'urgent', 'LR', 3, 'mh4u:location:1', 'Goal')")


def test_cycle_par_les_niveaux(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(URGENT_98)
    # Rangée en ★3 mais listée dans la règle de ★1 (N+2) : elle garde son niveau ★3, et ★3 ne s'ouvre qu'avec elle.
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [98], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("Cycle" in e and "mh4u:quest:98" in e for e in report.errors)
    assert any("mh4u:quest:98" in w and "n'est pas une quête de ce niveau" in w for w in report.warnings)


def test_quete_d_ouverture_cle_a_n_plus_1(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    # Clé rangée en ★2 et listée dans la règle de ★1 : quête d'ouverture (niveau effectif ★1), ni cycle ni avertissement.
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [99], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert not any("n'est pas une quête de ce niveau" in w for w in report.warnings)


def test_find_cycles():
    assert find_cycles({"a": {"b"}, "b": {"c"}, "c": set()}) == []
    assert find_cycles({"a": {"b"}, "b": {"a"}}) == [["a", "b", "a"]]
    assert find_cycles({"a": {"a"}}) == [["a", "a"]]
    assert find_cycles({"a": {"z"}}) == []


def test_avertissements(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    report = Report()
    import_unlocks(conn, _unlocks(tmp_path, {}), "mh4u", report)
    assert report.errors == []
    assert "Niveau sans règle d'ouverture : Caravane ★1 → ★2 (ouvert sans condition)" in report.warnings
    assert sum(w.startswith("Niveau sans règle") for w in report.warnings) == 1 + 7  # Caravane ★1 ; Guilde ★1 à ★7
    assert any("mh4u:quest:99" in w and "clé sans condition" in w for w in report.warnings)
    assert set(report.warning_categories) == {"Déblocage des quêtes"}


def test_pas_d_avertissement_avec_regle(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    report = Report()
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [1], "source": "s", "verified": True}]})
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert not any("Niveau sans règle" in w and "Caravane" in w for w in report.warnings)


def test_condition_other_verifiee_sans_valeur(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 2, "kind": "other", "label_fr": "Une seule des quêtes prérequises suffit", "label_en": "EN",
         "source": "https://exemple/wiki", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert ("mh4u:quest:2", "other", "", "Une seule des quêtes prérequises suffit", "https://exemple/wiki", 1) in _rows(conn)


def _category(conn, number):
    return conn.execute("SELECT category FROM quests WHERE id = ?1", (f"mh4u:quest:{number}",)).fetchone()[0]


def test_category_overrides_appliques(loaded, tmp_path):
    conn, _ = loaded
    assert _category(conn, 2) != "urgent"
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": "mh4u:quest:2", "category": "urgent", "source": "https://exemple/k"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert _category(conn, 2) == "urgent"


def test_category_override_quete_inconnue(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": "mh4u:quest:999", "category": "urgent", "source": "s"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("quête inconnue" in e and "mh4u:quest:999" in e for e in report.errors)


def test_category_override_categorie_invalide(loaded, tmp_path):
    conn, _ = loaded
    before = _category(conn, 2)
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": "mh4u:quest:2", "category": "event", "source": "s"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("catégorie" in e and "event" in e for e in report.errors)
    assert _category(conn, 2) == before


def test_category_override_source_manquante(loaded, tmp_path):
    conn, _ = loaded
    before = _category(conn, 2)
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": "mh4u:quest:2", "category": "urgent"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("sans source" in e for e in report.errors)
    assert _category(conn, 2) == before


def test_category_override_vu_par_les_controles(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99)
    # Quête 99 clé ★2 sans condition : avertissement ; reclassée normale, elle n'en provoque plus.
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": "mh4u:quest:99", "category": "normal", "source": "s"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert not any("mh4u:quest:99" in w for w in report.warnings)


def test_quete_d_ouverture_rangee_au_niveau_suivant(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99.replace("'key'", "'urgent'"))
    # 99 (urgente ★2) ouvre ★2 : listée à ★1, elle se joue quand ★1 est ouvert, sans cycle ni avertissement.
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [99], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert not any("pas une quête de ce niveau" in w for w in report.warnings)


def test_category_override_quete_illisible(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"category_overrides": [
        {"quest": [47], "category": "urgent", "source": "s"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("quête inconnue" in e for e in report.errors)


def test_category_override_numero_simple(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"category_overrides": [{"quest": 2, "category": "urgent", "source": "s"}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    assert _category(conn, 2) == "urgent"


NORMAL_97 = KEY_99.replace("mh4u:quest:99", "mh4u:quest:97").replace("'key'", "'normal'")


def test_regle_quete_normale_refusee(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(NORMAL_97)
    # Le raccourci « J'en suis à ★N » ne coche que les clés et urgentes : une normale dans une règle le fausserait.
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [97], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("mh4u:quest:97" in e and "normale" in e for e in report.errors)


def test_regle_quete_normale_corrigee_par_categorie_imposee(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(NORMAL_97)
    unlocks = _unlocks(tmp_path, {
        "category_overrides": [{"quest": 97, "category": "urgent", "source": "s"}],
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [97], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []


def test_regle_quete_d_un_autre_lieu_refusee(loaded, tmp_path):
    conn, _ = loaded
    conn.execute(KEY_99.replace("'caravan'", "'guild'"))
    unlocks = _unlocks(tmp_path, {"star_rules": [
        {"hub": "caravan", "stars": 1, "quests": [99], "source": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("mh4u:quest:99" in e and "autre lieu" in e for e in report.errors)


def test_label_en_obligatoire(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {"conditions": [
        {"quest": 2, "kind": "other", "label_fr": "Sans anglais", "source": "s", "source_en": "s", "verified": True}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert any("label_en obligatoire" in e for e in report.errors)
    assert conn.execute("SELECT COUNT(*) FROM quest_unlocks WHERE source <> 'GHS'").fetchone()[0] == 0


def test_source_sans_source_en_avertit(loaded, tmp_path):
    conn, _ = loaded
    unlocks = _unlocks(tmp_path, {
        "star_rules": [{"hub": "caravan", "stars": 1, "quests": [1], "source": "s", "verified": True}],
        "conditions": [
            {"quest": 2, "kind": "other", "label_fr": "A", "label_en": "A", "source": "s", "verified": True},
            {"quest": 3, "kind": "other", "label_fr": "B", "label_en": "B", "verified": False}]})
    report = Report()
    import_unlocks(conn, unlocks, "mh4u", report)
    assert report.errors == []
    # une règle et une condition avec source sans source_en ; la condition sans source n'avertit pas
    assert report.warning_categories.count("Anglais manquant") == 2
    assert conn.execute("SELECT source_en FROM star_unlocks").fetchall() == [("",)]


def test_nom_anglais_de_quete_manquant_avertit(loaded):
    conn, _ = loaded
    conn.execute("UPDATE quests SET name_en = '' WHERE id = 'mh4u:quest:1'")
    report = Report()
    import_unlocks(conn, None, "mh4u", report)
    assert _rows_en(conn)[0][2] == "Complete “Quête du steak”"
    assert any("mh4u:quest:1" in w and "nom anglais" in w for w in report.warnings)
    assert report.warning_categories.count("Anglais manquant") == 1
