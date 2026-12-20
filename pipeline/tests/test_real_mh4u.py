import json
import sqlite3
from pathlib import Path

import pytest
import yaml

from pipeline.rules import MELEE_TYPES

ROOT = Path(__file__).resolve().parents[2]
DB = ROOT / "data" / "mh4u.game.db"
GOLDEN = yaml.safe_load((Path(__file__).parent / "golden" / "mh4u.yaml").read_text(encoding="utf-8"))

pytestmark = pytest.mark.real


@pytest.fixture(scope="module", autouse=True)
def _require_db(request):
    if not DB.exists():
        if "real" in (request.config.getoption("-m") or ""):
            pytest.fail("data/mh4u.game.db absente alors que -m real est demandé : lancer le build")
        pytest.skip("data/mh4u.game.db non générée")


@pytest.fixture(scope="module")
def db():
    conn = sqlite3.connect(DB)
    yield conn
    conn.close()


def one(db, sql, *args):
    row = db.execute(sql, args).fetchone()
    assert row is not None, f"aucune ligne pour {args}"
    return row


@pytest.mark.parametrize("g", GOLDEN["drops"], ids=lambda g: f"{g['monster_en']}-{g['condition']}")
def test_drops(db, g):
    (pct,) = one(db, "SELECT d.percentage FROM monster_drops d JOIN monsters m ON m.id = d.monster_id "
                     "JOIN items i ON i.id = d.item_id WHERE m.name_en = ? AND d.rank = ? AND d.condition = ? "
                     "AND i.name_en = ?", g["monster_en"], g["rank"], g["condition"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["hitzones"], ids=lambda g: f"{g['monster_en']}-{g['field']}")
def test_hitzones(db, g):
    (value,) = one(db, f"SELECT h.{g['field']} FROM monster_hitzones h JOIN monsters m ON m.id = h.monster_id "
                       "WHERE m.name_en = ? AND h.part_en = 'Head' AND h.state = 'normal'", g["monster_en"])
    assert value == g["value"]


@pytest.mark.parametrize("g", GOLDEN["weapon_parents"], ids=lambda g: g["weapon_en"])
def test_weapon_parents(db, g):
    (parent,) = one(db, "SELECT p.name_en FROM weapons w JOIN weapons p ON p.id = w.parent_id WHERE w.name_en = ?",
                    g["weapon_en"])
    assert parent == g["parent_en"]


@pytest.mark.parametrize("g", GOLDEN["quests"], ids=lambda g: g["name_en"])
def test_quests(db, g):
    hub, category, rank, stars, name_fr = one(
        db, "SELECT hub, category, rank, stars, name_fr FROM quests WHERE name_en = ?", g["name_en"])
    assert (hub, category, rank, stars) == (g["hub"], g["category"], g["rank"], g["stars"])
    if "name_fr" in g:
        assert name_fr == g["name_fr"]


@pytest.mark.parametrize("g", GOLDEN["quest_rewards"], ids=lambda g: g["quest_en"])
def test_quest_rewards(db, g):
    (pct,) = one(db, "SELECT r.percentage FROM quest_rewards r JOIN quests q ON q.id = r.quest_id "
                     "JOIN items i ON i.id = r.item_id WHERE q.name_en = ? AND r.slot = ? AND i.name_en = ?",
                 g["quest_en"], g["slot"], g["item_en"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["names_fr"], ids=lambda g: g["name_en"])
def test_names_fr(db, g):
    (name_fr,) = one(db, f"SELECT name_fr FROM {g['table']} WHERE name_en = ?", g["name_en"])
    assert name_fr == g["name_fr"]


@pytest.mark.parametrize("table, expected", [
    ("monsters", 106), ("quests", 509), ("weapons", 2324), ("armor", 3087), ("decorations", 289),
    ("items", 7324), ("monster_drops", 4336), ("quest_rewards", 11807), ("monster_hitzones", 986),
    ("gathering_points", 7419),
])
def test_coverage_matches_source(db, table, expected):
    assert db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == expected


def test_no_empty_french_name(db):
    for table in ("items", "monsters", "weapons", "skills", "armor", "decorations", "locations", "quests"):
        assert db.execute(f"SELECT COUNT(*) FROM {table} WHERE COALESCE(TRIM(name_fr), '') = ''").fetchone()[0] == 0


def test_no_quest_without_english_name(db):
    assert db.execute("SELECT COUNT(*) FROM quests WHERE COALESCE(TRIM(name_en), '') = ''").fetchone()[0] == 0


def test_meta(db):
    meta = dict(db.execute("SELECT key, value FROM meta"))
    assert meta["game"] == "mh4u" and meta["schema_version"] == "12"


def test_no_non_numeric_cells_in_numeric_columns(db):
    bad = []
    tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    for table in tables:
        for _, column, decl, *_ in db.execute(f'PRAGMA table_info("{table}")').fetchall():
            if decl.upper() in ("INTEGER", "REAL"):
                (n,) = db.execute(f'SELECT COUNT(*) FROM "{table}" WHERE typeof("{column}") NOT IN '
                                  "('integer', 'real', 'null')").fetchone()
                if n:
                    bad.append(f"{table}.{column}: {n}")
    assert bad == []


@pytest.mark.parametrize("g", GOLDEN["drops_extra"], ids=lambda g: f"{g['monster_en']}-{g['rank']}-{g['condition']}")
def test_drops_extra(db, g):
    (pct,) = one(db, "SELECT MAX(d.percentage) FROM monster_drops d JOIN monsters m ON m.id = d.monster_id "
                     "WHERE m.name_en = ? AND d.rank = ? AND d.condition = ?",
                 g["monster_en"], g["rank"], g["condition"])
    assert pct == g["percentage"]


@pytest.mark.parametrize("g", GOLDEN["drop_ranks"], ids=lambda g: f"{g['quest_en']}-{g['monster_en']}")
def test_drop_ranks(db, g):
    (drop_rank,) = one(db, "SELECT qm.drop_rank FROM quest_monsters qm JOIN quests q ON q.id = qm.quest_id "
                           "JOIN monsters m ON m.id = qm.monster_id WHERE q.name_en = ? AND m.name_en = ?",
                       g["quest_en"], g["monster_en"])
    assert drop_rank == g["drop_rank"]


@pytest.mark.parametrize("g", GOLDEN["condition_labels"], ids=lambda g: g["condition"])
def test_condition_labels(db, g):
    labels = {r[0] for r in db.execute("SELECT DISTINCT condition_fr FROM monster_drops WHERE condition = ?",
                                       (g["condition"],))}
    assert g["condition_fr"] in labels


@pytest.mark.parametrize("g", GOLDEN["hitzones_extra"], ids=lambda g: f"{g['monster_en']}-{g['part_en']}-{g['field']}")
def test_hitzones_extra(db, g):
    (value,) = one(db, f"SELECT h.{g['field']} FROM monster_hitzones h JOIN monsters m ON m.id = h.monster_id "
                       "WHERE m.name_en = ? AND h.part_en = ? AND h.state = 'normal'", g["monster_en"], g["part_en"])
    assert value == g["value"]


def test_fatalis_all_normal_parts_corrected(db):
    rows = db.execute("SELECT h.part_en, h.thunder, h.ice FROM monster_hitzones h JOIN monsters m "
                      "ON m.id = h.monster_id WHERE m.name_en = 'Fatalis' AND h.state = 'normal'").fetchall()
    assert len(rows) == 7
    assert all((thunder, ice) == (5, 10) for _, thunder, ice in rows), rows


def test_no_negative_hitzone_value(db):
    columns = [r[1] for r in db.execute("PRAGMA table_info(monster_hitzones)") if r[2].upper() in ("INTEGER", "REAL")]
    for column in columns:
        (n,) = db.execute(f'SELECT COUNT(*) FROM monster_hitzones WHERE "{column}" < 0').fetchone()
        assert n == 0, column


@pytest.mark.parametrize("ghs_id", [1, 2, 3])
def test_gathering_points_match_ghs(db, ghs_id):
    ghs = sqlite3.connect(ROOT / "pipeline" / "sources" / "mh4u" / "mh4u.db")
    try:
        area, site, rank, item_id, percentage = ghs.execute(
            "SELECT area, site, rank, item_id, percentage FROM gathering WHERE _id = ?", (ghs_id,)).fetchone()
    finally:
        ghs.close()
    row = one(db, "SELECT area_fr, kind, rank, item_id, percentage FROM gathering_points WHERE id = ?",
              f"mh4u:gathering:{ghs_id}")
    assert row == (area, site.lower(), rank, f"mh4u:item:{item_id}", percentage)


def test_no_zero_or_missing_drop(db):
    assert db.execute("SELECT COUNT(*) FROM monster_drops WHERE percentage IS NULL OR percentage = 0").fetchone()[0] == 0


def test_every_large_monster_in_a_quest_has_a_drop_rank(db):
    assert db.execute("SELECT COUNT(*) FROM quest_monsters qm JOIN monsters m ON m.id = qm.monster_id "
                      "WHERE m.size = 'large' AND qm.drop_rank IS NULL").fetchone()[0] == 0


def test_jp_only_counted(db):
    total = sum(db.execute(f"SELECT COUNT(*) FROM {t} WHERE jp_only = 1").fetchone()[0]
                for t in ("items", "weapons", "armor", "decorations"))
    assert total > 0


def test_fallback_drop_rank_matches_kiranico_quest_rewards(db):
    """Pour chaque quête Caravane ★6/★10 dont le rang de drop diffère : ses récompenses Kiranico contiennent au moins
    un objet que le monstre donne au rang de drop calculé."""
    from pipeline.importers.mh4u.pages import PAGES
    from pipeline.kiranico.client import KiranicoClient
    from pipeline.kiranico.parse import parse_js_vars, parse_quest_paths
    client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
    rewards = {}
    for hub, stars, path in parse_quest_paths(client.get(PAGES["quests_fr"])):
        if hub == "caravane" and stars in (6, 10):
            quest = parse_js_vars(client.get(path))["quest"]
            rewards[f"mh4u:quest:{quest['id']}"] = {f"mh4u:item:{i['id']}" for i in quest["items"]}
    rows = db.execute("SELECT qm.quest_id, qm.monster_id, qm.drop_rank FROM quest_monsters qm "
                      "JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id "
                      "WHERE m.size = 'large' AND qm.drop_rank <> q.rank AND q.hub = 'caravan'").fetchall()
    # Depuis la lecture des pages de quête, la quête prend le rang de ses matériaux : seul reste un intrus (★6).
    assert rows == [("mh4u:quest:104", "mh4u:monster:50", "LR")]
    rows = db.execute("SELECT qm.quest_id, qm.monster_id, qm.drop_rank FROM quest_monsters qm "
                      "JOIN quests q ON q.id = qm.quest_id JOIN monsters m ON m.id = qm.monster_id "
                      "WHERE m.size = 'large' AND q.hub = 'caravan' AND qm.unstable = 0 "
                      "AND ((q.stars = 6 AND qm.drop_rank = 'HR') OR (q.stars = 10 AND qm.drop_rank = 'G'))").fetchall()
    assert len(rows) == 37
    for quest_id, monster_id, drop_rank in rows:
        drops = {r[0] for r in db.execute("SELECT item_id FROM monster_drops WHERE monster_id = ? AND rank = ?",
                                          (monster_id, drop_rank))}
        assert rewards[quest_id] & drops, f"{quest_id} {monster_id} : aucune récompense au rang {drop_rank}"


def test_caravan_quest_rank_follows_its_materials(db):
    """Caravane ★9 : rang supérieur ; ★10 : certaines quêtes donnent les matériaux du rang G (page Kiranico)."""
    rank = lambda q: db.execute("SELECT rank FROM quests WHERE id = ?", (f"mh4u:quest:{q}",)).fetchone()[0]
    assert db.execute("SELECT DISTINCT rank FROM quests WHERE hub = 'caravan' AND stars = 9").fetchall() == [("HR",)]
    assert rank(158) == "HR"  # Pour la forge (Zinogre stygien)
    assert [rank(q) for q in (170, 171, 175, 179, 189, 193)] == ["G"] * 6  # Guerrier du chaos, Décoiffant : Iodrome…
    assert [rank(q) for q in (164, 181, 185)] == ["HR"] * 3  # Tyran terrible, Duo piquant, Mort par mille coupures
    assert db.execute("SELECT drop_rank FROM quest_monsters WHERE quest_id = 'mh4u:quest:171'").fetchone() == ("G",)
    assert db.execute("SELECT COUNT(*) FROM quests WHERE hub = 'caravan' AND stars = 10 AND rank = 'G'").fetchone() == (19,)


def test_duel_with_the_devil_sub_box_has_guaranteed_item(db):
    assert db.execute("SELECT percentage FROM quest_rewards WHERE quest_id = 'mh4u:quest:180' AND slot = 'sub' "
                      "AND item_id = 'mh4u:item:727' AND percentage = 100").fetchone() is not None


def test_completed_quests_have_monster_and_rewards(db):
    for quest_id, monster_id in (("mh4u:quest:524", "mh4u:monster:74"), ("mh4u:quest:525", "mh4u:monster:71")):
        assert db.execute("SELECT drop_rank FROM quest_monsters WHERE quest_id = ? AND monster_id = ?",
                          (quest_id, monster_id)).fetchone()[0] is not None
        assert db.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = ?", (quest_id,)).fetchone()[0] > 0


def test_not_in_fr_quests(db):
    ids = {r[0] for r in db.execute("SELECT id FROM quests WHERE not_in_fr = 1")}
    assert ids == {f"mh4u:quest:{n}" for n in (514, 515, 516, 517, 521, 522, 552, 553, 561, 712, 713, 714)}


# Quêtes réelles sans aucune récompense dans les deux sources (page Kiranico vide ou d'une autre quête, et aucune
# ligne dans GHS), vérifié au build du 2026-11-10 : exceptions connues, rien n'est inventé.
QUESTS_WITHOUT_REWARDS = {
    "mh4u:quest:26",   # Research: Velocidrome (page Kiranico vide, GHS vide)
    "mh4u:quest:27",   # Research: Yian Kut-Ku (idem)
    "mh4u:quest:47",   # « ??? » (idem)
    "mh4u:quest:59",   # Gore Magala Drama (idem)
    "mh4u:quest:561",  # The Silver King's Slumber (page /na associée à une autre quête, GHS vide)
}


def test_no_quest_without_rewards(db):
    ids = {r[0] for r in db.execute("SELECT id FROM quests WHERE id NOT IN (SELECT quest_id FROM quest_rewards)")}
    assert ids == QUESTS_WITHOUT_REWARDS


# Quêtes dont les récompenses viennent entièrement de GHS (sources : quests / ghs / quest_rewards) : les 11 quêtes
# absentes de la version FR dont la page Kiranico est /na (la 561 n'a aucune ligne GHS, donc aucun repli), plus la 345
# qui partage sa page avec la 334 (id de page différent).
GHS_FALLBACK_QUESTS = {f"mh4u:quest:{n}" for n in (345, 514, 515, 516, 517, 521, 522, 552, 553, 712, 713, 714)}


def test_ghs_fallback_quests(db):
    ids = {r[0] for r in db.execute("SELECT row_id FROM sources WHERE table_name = 'quests' AND source = 'ghs' "
                                    "AND ref = 'quest_rewards'")}
    assert ids == GHS_FALLBACK_QUESTS
    assert "mh4u:quest:561" not in ids
    for quest_id in sorted(ids - QUESTS_WITHOUT_REWARDS):
        assert db.execute("SELECT COUNT(*) FROM quest_rewards WHERE quest_id = ?", (quest_id,)).fetchone()[0] > 0, quest_id


def test_ghs_box_sources_counts(db):
    """Garde-fou de régression (build du 2026-11-10) : boîtes dont le tirage ou l'ensemble vient de GHS."""
    counts = dict(db.execute("SELECT ref, COUNT(*) FROM sources WHERE table_name = 'quest_rewards_box' "
                             "AND source = 'ghs' GROUP BY ref"))
    assert counts == {"random": 30, "box": 20}


def test_reward_ids_are_stable_format(db):
    ids = [r[0] for r in db.execute("SELECT id FROM quest_rewards")]
    assert ids and all(i.startswith("mh4u:qreward:") and len(i.split(":")) >= 7 for i in ids)


def test_body_carves_match_corrections(db):
    raw = yaml.safe_load((ROOT / "pipeline" / "corrections" / "mh4u.yaml").read_text(encoding="utf-8"))
    fixes = [f for f in raw["fixes"] if f["table"] == "monsters" and f["field"] == "body_carves"]
    assert fixes, "aucune correction body_carves"
    for f in fixes:
        (value,) = one(db, "SELECT body_carves FROM monsters WHERE id = ?", f["id"])
        assert value == f["value"]
    (fatalis,) = one(db, "SELECT body_carves FROM monsters WHERE id = 'mh4u:monster:104'")
    assert fatalis is not None and fatalis > 3
    (others,) = one(db, "SELECT COUNT(*) FROM monsters WHERE body_carves IS NOT NULL")
    assert others == len(fixes)


MELEE = ("great_sword", "long_sword", "sword_and_shield", "dual_blades", "hammer", "hunting_horn",
         "lance", "gunlance", "switch_axe", "charge_blade", "insect_glaive")


def test_regles_combos_de_reference(db):
    refs = {r[0] for r in db.execute("SELECT weapon_type FROM motion_values WHERE is_reference = 1")}
    assert set(MELEE) <= refs


def test_regles_tranchant_toutes_armes_de_corps_a_corps(db):
    rows = db.execute("SELECT id, sharpness FROM weapons WHERE weapon_type IN (%s) AND sharpness IS NOT NULL"
                      % ",".join("?" * len(MELEE)), MELEE).fetchall()
    assert rows
    for wid, sharp in rows:
        bar = json.loads(sharp)
        assert len(bar["base"]) == 7 and len(bar["plus1"]) == 7, wid


def test_regles_sources(db):
    for table in ("rules_constants", "motion_values", "modifiers", "weapon_options"):
        (empty,) = one(db, f"SELECT COUNT(*) FROM {table} WHERE TRIM(ref) = ''")
        assert empty == 0, table


def test_regles_modificateurs_cles(db):
    ids = {r[0] for r in db.execute("SELECT id FROM modifiers")}
    for mid in ("mh4u:modifier:attack_up_s", "mh4u:modifier:critical_eye_1", "mh4u:modifier:weakness_exploit",
                "mh4u:modifier:awaken", "mh4u:modifier:sharpness_plus_1", "mh4u:modifier:demondrug",
                "mh4u:modifier:mega_demondrug"):
        assert mid in ids, mid


def test_no_placeholder_42_name(db):
    (n,) = one(db, "SELECT COUNT(*) FROM items WHERE name_fr = '42'")
    assert n == 0
    (jp,) = one(db, "SELECT COUNT(*) FROM items WHERE name_en = 'Treasure J Ticket' AND jp_only = 1")
    assert jp == 1


def test_sets_armure(db):
    # Pièces absentes de la page Kiranico « ensemble/tout » (pièces isolées d'un set : bras Konchu, Artian, Chrome,
    # tenues fan-club et autres événements) : tolérées explicitement, tout autre orphelin est une erreur.
    tolerated = {f"mh4u:armor:{n}" for n in (
        1964, 1965, 2430, 2431, 2432, 2433, 2434, 2435, 2450, 2451, 2684, 2685, 2686, 2687, 3601, 3602, 3603, 3604,
        3607, 3608, 3629, 3630, 3754, 3755, 4853, 4854)}
    orphans = {r[0] for r in db.execute("SELECT id FROM armor WHERE set_id IS NULL AND jp_only = 0")}
    assert orphans == tolerated
    types = {r[0] for r in db.execute("SELECT s.hunter_type FROM armor_sets s WHERE s.name_fr = 'Rathalos'")}
    assert {"Blade", "Gunner"} <= types
    (sets,) = one(db, "SELECT COUNT(*) FROM armor_sets")
    assert sets > 500


def test_recettes_armure_et_cout(db):
    (n,) = one(db, "SELECT COUNT(DISTINCT entity_id) FROM recipes WHERE entity_id LIKE 'mh4u:armor:%'")
    assert n > 2500
    (parent,) = one(db, "SELECT COUNT(*) FROM recipes r JOIN weapons w ON w.id = r.entity_id "
                        "WHERE r.kind = 'upgrade' AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)")
    assert parent == 0


def test_aucune_recette_ne_liste_l_arme_parente(db):
    # Aucun type de recette (create, upgrade…) ne contient l'arme parente comme matériau.
    (n,) = one(db, "SELECT COUNT(*) FROM recipes r JOIN weapons w ON w.id = r.entity_id "
                   "WHERE w.parent_id IS NOT NULL AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)")
    assert n == 0


def test_toute_arme_avec_parent_a_une_recette_d_amelioration(db):
    # Exceptions mesurées sur la base réelle : aucune (les 21 améliorations rangées en « create » par GHS
    # sont reclassées en « upgrade »). Toute nouvelle exception doit être documentée ici.
    documented: set[str] = set()
    missing = {r[0] for r in db.execute(
        "SELECT w.id FROM weapons w WHERE w.parent_id IS NOT NULL AND NOT EXISTS "
        "(SELECT 1 FROM recipes r WHERE r.entity_id = w.id AND r.kind = 'upgrade')")}
    assert missing == documented


def test_ameliorations_ghs_rangees_en_creation_reclassees(db):
    assert one(db, "SELECT creation_cost, upgrade_cost FROM weapons WHERE id = 'mh4u:weapon:5003'") == (None, 850)
    assert db.execute("SELECT COUNT(*) FROM recipes WHERE entity_id = 'mh4u:weapon:5003' AND kind = 'create'").fetchone()[0] == 0


def test_deblocages_ghs_repris(db):
    ghs = db.execute("SELECT COUNT(*) FROM quest_unlocks WHERE source = 'GHS' AND kind = 'quest'").fetchone()[0]
    assert ghs == db.execute("SELECT COUNT(*) FROM quest_prereqs").fetchone()[0] == 319


def _points(db, name_en):
    return dict(db.execute("SELECT t.name_en, s.points FROM armor_skills s JOIN armor a ON a.id = s.armor_id "
                           "JOIN skill_trees t ON t.id = s.skill_tree_id WHERE a.name_en = ?", (name_en,)))


def test_talents_d_armure_corriges_selon_kiranico(db):
    """armor_skill_fixes (pipeline/corrections/mh4u.yaml) : pièces Kiranico appliquées sur GHS."""
    assert _points(db, "Ludroth Guards")["Stamina"] == 1 and _points(db, "Ludroth Guards")["Water Atk"] == 3
    assert _points(db, "Duramboros Coat")["Attack"] == 1
    assert _points(db, "Duramboros Cap")["Attack"] == 4  # GHS = Kiranico pièce : pas de correction
    assert _points(db, "GX Hunter's Casque") == {"Sharpener": -4, "Sheathing": 6}
    assert _points(db, "Amplifeathers") == {"Amplify": 6}


def test_talents_d_armure_anat_et_rage_gardes_de_ghs(db):
    """Kiranico incohérent pour Anat et « of Rage » : GHS gardé (docs/research/mh4u-armor-skills.md)."""
    assert _points(db, "Mail of Rage") == {"Arcana": 2, "Avarice": 3, "Carving": 2, "Rec Level": -4}
    assert _points(db, "Helm of Rage") == {"Torso Up": 1}


def test_aucune_piece_d_armure_sans_talent_hors_exceptions(db):
    vides = [r[0] for r in db.execute("SELECT a.name_en FROM armor a WHERE NOT EXISTS "
                                      "(SELECT 1 FROM armor_skills s WHERE s.armor_id = a.id)")]
    assert vides == ["Chakra Earring", "Chakra Necklace", "Chakra Bracelet", "Chakra Waistlet", "Chakra Anklet"]


def test_cantine(db):
    counts = [db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
              for t in ("felyne_skills", "food_ingredients", "food_combos", "food_labels")]
    assert counts == [67, 24, 84, 6 + 4 + 9]
    assert db.execute("SELECT COUNT(*) FROM felyne_skills WHERE TRIM(name_fr) = ''").fetchone()[0] == 0
    assert db.execute("SELECT COUNT(*) FROM food_ingredients WHERE unlock_quest_id IS NOT NULL").fetchone()[0] > 0
    ingredients = db.execute("SELECT id, name_fr, name_en FROM food_ingredients").fetchall()
    assert len(ingredients) == 24 and all(name_fr and name_fr.strip() for _, name_fr, _ in ingredients)
    flagged = {r[0] for r in db.execute("SELECT row_id FROM sources WHERE table_name = 'food_ingredients' "
                                        "AND source = 'fallback_en' AND ref = 'name_fr'")}
    assert all(name_fr != name_en or id_ in flagged for id_, name_fr, name_en in ingredients)
    assert db.execute("SELECT COUNT(*) FROM felyne_skills WHERE name_en = 'Felyne Carver (Hi)'").fetchone()[0] == 1
    assert db.execute("SELECT COUNT(*) FROM food_ingredients WHERE unlock_quest_id IS NOT NULL "
                      "AND unlock_quest_id NOT IN (SELECT id FROM quests)").fetchone()[0] == 0


RANGED = ("bow", "light_bowgun", "heavy_bowgun")


def test_tirs_toutes_les_armes_a_distance_ont_leurs_tirs(db):
    (n,) = one(db, "SELECT COUNT(*) FROM weapons WHERE weapon_type IN ('bow', 'light_bowgun', 'heavy_bowgun') "
                   "AND id NOT IN (SELECT weapon_id FROM weapon_shots)")
    assert n == 0
    (bows,) = one(db, "SELECT COUNT(*) FROM weapons WHERE weapon_type = 'bow' "
                      "AND id NOT IN (SELECT weapon_id FROM weapon_coatings)")
    assert bows == 0


def test_tirs_dragon_libellee_blast_par_ghs(db):
    counts = dict(db.execute("SELECT shot_id, COUNT(*) FROM weapon_shots WHERE shot_id IN "
                             "('mh4u:shot:dragon', 'mh4u:shot:blast') GROUP BY shot_id").fetchall())
    assert counts == {"mh4u:shot:dragon": 56, "mh4u:shot:blast": 288}
    # Asservisseur Fatalis : Kiranico donne dragon 3 et munition explosive 2 (GHS : « Blast 3 » puis « Blast 2 »).
    caps = dict(db.execute("SELECT shot_id, capacity FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7159'").fetchall())
    assert caps["mh4u:shot:dragon"] == 3 and caps["mh4u:shot:blast"] == 2


def test_tirs_capacite_illisible_gardee_inconnue(db):
    (cap,) = one(db, "SELECT capacity FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7063' "
                     "AND shot_id = 'mh4u:shot:exhaust_2'")
    assert cap is None


def test_tirs_arc_niveaux_de_charge_et_enrobages(db):
    rows = db.execute("SELECT position, shot_id, starred FROM weapon_shots WHERE weapon_id = 'mh4u:weapon:7160' "
                      "ORDER BY position").fetchall()
    assert rows == [(1, "mh4u:shot:bow_rapid_1", 0), (2, "mh4u:shot:bow_rapid_1", 0),
                    (3, "mh4u:shot:bow_rapid_2", 0), (4, "mh4u:shot:bow_spread_2", 1)]
    coatings = [r[0] for r in db.execute("SELECT coating_id FROM weapon_coatings WHERE weapon_id = 'mh4u:weapon:7160' "
                                         "ORDER BY position")]
    assert coatings == ["mh4u:coating:power", "mh4u:coating:poison", "mh4u:coating:para", "mh4u:coating:sleep",
                        "mh4u:coating:paint"]


def test_tirs_sources_et_constantes(db):
    for table in ("ranged_shots", "ranged_coatings"):
        (empty,) = one(db, f"SELECT COUNT(*) FROM {table} WHERE TRIM(ref) = ''")
        assert empty == 0, table
    assert one(db, "SELECT COUNT(*) FROM ranged_shots")[0] == 52
    assert one(db, "SELECT COUNT(*) FROM ranged_coatings")[0] == 8
    keys = {r[0] for r in db.execute("SELECT key FROM rules_constants")}
    assert {"critical_distance", "bow_charge", "ranged_star_note", "ranged_raw_correction"} <= keys
    display = json.loads(one(db, "SELECT value FROM rules_constants WHERE key = 'display_multiplier'")[0])
    assert all(t in display for t in RANGED)
    value, estimate = db.execute("SELECT value, estimate FROM rules_constants WHERE key = 'ranged_raw_correction'").fetchone()
    assert json.loads(value) == {"bow": 1.0, "light_bowgun": 1.3, "heavy_bowgun": 1.48} and estimate == 1


def test_tirs_portee_des_modificateurs(db):
    scopes = dict(db.execute("SELECT id, scope FROM modifiers").fetchall())
    assert scopes["mh4u:modifier:sharpness_plus_1"] == "melee"
    for mid in ("mh4u:modifier:normal_up", "mh4u:modifier:pierce_up", "mh4u:modifier:pellet_up"):
        assert scopes[mid] == "ranged", mid
    effects = json.loads(one(db, "SELECT effects FROM modifiers WHERE id = 'mh4u:modifier:pellet_up'")[0])
    assert effects["shot_mult_by_class"] == {"bow": 1.3}


def test_tirs_corrections_des_fusarbaletes_lourdes_7035_a_7040(db):
    def ammo(wid):
        return {r[0]: (r[1], r[2]) for r in db.execute(
            "SELECT shot_id, capacity, starred FROM weapon_shots WHERE weapon_id = ?1", (wid,))}
    a = ammo("mh4u:weapon:7035")
    assert a["mh4u:shot:recov_2"] == (1, 1) and a["mh4u:shot:blast"] == (3, 0) and "mh4u:shot:recov_1" not in a
    for n in range(7036, 7041):
        a = ammo(f"mh4u:weapon:{n}")
        assert a["mh4u:shot:recov_2"] == (3, 0) and a["mh4u:shot:blast"] == (2, 0), n
        assert "mh4u:shot:recov_1" not in a, n


COMBOS = {"great_sword_basic": 1, "long_sword_basic": 1, "sword_and_shield_basic": 1, "dual_blades_basic": 1,
          "hammer_basic": 1, "hunting_horn_basic": 1, "lance_basic": 1, "gunlance_basic": 1, "gunlance_shelling": 0,
          "switch_axe_sword": 1, "switch_axe_axe": 0, "charge_blade_sword": 1, "charge_blade_axe": 0,
          "insect_glaive_basic": 1, "insect_glaive_red": 0}


def test_coups_chaque_type_de_corps_a_corps(db):
    counts = dict(db.execute("SELECT weapon_type, COUNT(*) FROM motion_values WHERE kind = 'move' GROUP BY weapon_type"))
    assert all(counts.get(t, 0) > 0 for t in MELEE_TYPES), counts
    (bad,) = one(db, "SELECT COUNT(*) FROM motion_values WHERE kind = 'move' AND (TRIM(ref) = '' "
                     "OR TRIM(COALESCE(mode_fr, '')) = '' OR is_reference = 1 OR sort_order < 1)")
    assert bad == 0


def test_coups_conformes_au_yaml(db):
    moves = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u.yaml").read_text(encoding="utf-8"))["moves"]
    (count,) = one(db, "SELECT COUNT(*) FROM motion_values WHERE kind = 'move'")
    assert count == len(moves) and len(moves) > 0
    rows = {r[0]: r[1:] for r in db.execute(
        "SELECT id, weapon_type, attack_fr, attack_en, \"values\", mode_fr, name_to_confirm, sort_order, element_mult "
        "FROM motion_values WHERE kind = 'move'")}
    order: dict[str, int] = {}
    for m in moves:
        order[m["weapon_type"]] = order.get(m["weapon_type"], 0) + 1
        wtype, fr, en, values, mode, confirm, sort, elem = rows[f"mh4u:move:{m['id']}"]
        assert wtype == m["weapon_type"], m["id"]
        assert (fr, en, mode) == (m["name_fr"], m["name_en"], m["mode_fr"]), m["id"]
        assert json.loads(values) == m["hits"], m["id"]
        assert confirm == (1 if m.get("name_to_confirm") else 0), m["id"]
        assert sort == order[m["weapon_type"]], m["id"]
        assert elem == m.get("element_mult"), m["id"]


def test_coups_combinaisons_de_reference_inchangees(db):
    rows = dict(db.execute("SELECT id, is_reference FROM motion_values WHERE kind = 'combo'"))
    assert rows == {f"mh4u:combo:{cid}": ref for cid, ref in COMBOS.items()}


def test_defense_de_quete_conforme_au_yaml(db):
    entries = yaml.safe_load((ROOT / "pipeline" / "rules" / "mh4u-quest-mods.yaml").read_text(encoding="utf-8"))["quest_mods"]
    rows = {(q, m): rest for q, m, *rest in db.execute(
        "SELECT quest_id, monster_id, defense, hp, attack, estimate, source FROM quest_monster_mods")}
    assert len(entries) > 0 and len(rows) == len(entries)
    for e in entries:
        key = (f"mh4u:quest:{e['quest']}", f"mh4u:monster:{e['monster']}")
        assert rows[key] == [float(e["defense"]), e.get("hp"), None if e.get("attack") is None else float(e["attack"]),
                             1 if e.get("estimate") else 0, e["source"].strip()], key
    (orphans,) = one(db, "SELECT COUNT(*) FROM quest_monster_mods m LEFT JOIN quest_monsters qm "
                         "ON qm.quest_id = m.quest_id AND qm.monster_id = m.monster_id WHERE qm.quest_id IS NULL")
    assert orphans == 0


def test_trades(db):
    assert db.execute("SELECT COUNT(*), COUNT(DISTINCT item_id) FROM trades").fetchone() == (128, 128)
    rows = {r[0]: r[1:] for r in db.execute("SELECT item_id, offer_item_id, unlock_quest_id FROM trades")}
    assert rows["mh4u:item:1219"] == ("mh4u:item:1074", "mh4u:quest:442")  # Écaille Dire Miralis ← Rempart Gogmazios
    # Ligne 17 corrigée : Alfange Nargacuga contre Griffe Zinogre ; Rasoir Nargacuga + garde son échange de rang G.
    assert rows["mh4u:item:1110"] == ("mh4u:item:744", "mh4u:quest:71")
    assert rows["mh4u:item:1184"] == ("mh4u:item:746", "mh4u:quest:411")


def test_oeil_du_silence_recette_corrigee(db):
    """GHS donne le Cortex Nerscylla (586) ; le jeu (joueur) et Kiranico donnent la version spectrale (596)."""
    expected = {"mh4u:item:596": 4, "mh4u:item:602": 8}
    assert dict(db.execute("SELECT item_id, quantity FROM recipes WHERE entity_id = 'mh4u:weapon:6777'")) == expected
    assert dict(db.execute("SELECT item_id, quantity FROM weapon_recipes WHERE weapon_id = 'mh4u:weapon:6777' "
                           "AND item_id <> 'mh4u:item:6776'")) == expected


def _weapon_recipe(db, number, kind):
    return dict(db.execute("SELECT item_id, quantity FROM recipes WHERE entity_id = ? AND kind = ?",
                           (f"mh4u:weapon:{number}", kind)))


def test_recettes_armes_corrigees_selon_kiranico(db):
    assert _weapon_recipe(db, 7055, "upgrade")["mh4u:item:803"] == 8  # Hurlement Gravios : GHS 3
    marteau = _weapon_recipe(db, 5847, "upgrade")  # Marteau Gigatonne : Dragonite dans GHS
    assert marteau["mh4u:item:205"] == 10 and "mh4u:item:206" not in marteau
    zakun = _weapon_recipe(db, 5727, "upgrade")  # GHS : deux fois le même matériau
    assert (zakun["mh4u:item:850"], zakun["mh4u:item:912"]) == (1, 1)
    assert len(_weapon_recipe(db, 5231, "create")) == 4  # Yuki Ichimoji : création absente de GHS
    assert db.execute("SELECT creation_cost FROM weapons WHERE id = 'mh4u:weapon:5231'").fetchone()[0] == 105000
    assert len(_weapon_recipe(db, 6844, "create")) == 3  # Glaive de Thanatos : sans recette sur Kiranico, GHS gardé


def test_arme_sans_parente_sans_amelioration(db):
    """Seul Perce-ciel Ukanlos (7303) s'améliore sans arme parente connue : sa recette cite l'Arc Ukanlos."""
    rows = db.execute("SELECT DISTINCT w.id FROM weapons w JOIN recipes r ON r.entity_id = w.id AND r.kind = 'upgrade' "
                      "WHERE w.parent_id IS NULL").fetchall()
    assert [r[0] for r in rows] == ["mh4u:weapon:7303"]


def test_fiches_et_listes_de_courses_ont_les_memes_recettes(db):
    """weapon_recipes (fiches) et recipes (courses, farm) : mêmes matériaux, hors arme parente et type de recette."""
    parent = {r[0]: r[1] and r[1].replace(":weapon:", ":item:") for r in db.execute("SELECT id, parent_id FROM weapons")}
    fiches, courses = {}, {}
    for weapon, item, quantity in db.execute("SELECT weapon_id, item_id, SUM(quantity) FROM weapon_recipes "
                                             "WHERE kind IN ('create', 'upgrade') GROUP BY weapon_id, item_id"):
        if item != parent[weapon]:
            fiches[weapon, item] = quantity
    for weapon, item, quantity in db.execute("SELECT entity_id, item_id, SUM(quantity) FROM recipes "
                                             "WHERE entity_id LIKE '%:weapon:%' GROUP BY entity_id, item_id"):
        courses[weapon, item] = quantity
    assert fiches == courses
