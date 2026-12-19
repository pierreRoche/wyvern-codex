"""Conversion de la base GHS MH4U vers le schéma commun."""
import json
import re
import sqlite3

from pipeline.report import Report
from pipeline.text import norm_key

from .canteen import load_canteen_ghs
from .fields import parse_affinity, parse_elements, parse_sharpness, to_int, weapon_extra
from .mappings import Mh4uMappings
from .names import FrNames

GAME = "mh4u"
JP = re.compile(r"[぀-ヿ一-鿿]")
UNTRANSLATED_PLACEHOLDER = "42"
HUB_SLUGS = {"caravane": "Caravan", "guilde": "Guild", "evenement": "Event"}
HUB_CODES = {"Caravan": "caravan", "Guild": "guild", "Event": "event"}
CATEGORY_CODES = {"Normal": "normal", "Key": "key", "Urgent": "urgent"}
RECIPE_KINDS = {"Create": "create", "Create A": "create_a", "Create B": "create_b", "Improve": "upgrade"}


def is_jp(text: str) -> bool:
    return bool(text and JP.search(text))


def sid(kind: str, n) -> str:
    return f"{GAME}:{kind}:{n}"


class _Loader:
    def __init__(self, ghs: sqlite3.Connection, out: sqlite3.Connection, fr: FrNames,
                 maps: Mh4uMappings, report: Report):
        self.ghs, self.out, self.fr, self.maps, self.report = ghs, out, fr, maps, report
        self.fallbacks: list[str] = []
        self._fallback_keys: set[str] = set()
        self.excluded_quests: set[int] = set()
        self.jp_counts: dict[str, int] = {}
        self.jp_weapons: set[int] = set()

    # --- helpers -------------------------------------------------------------
    def source(self, table: str, row_id: str, source: str, ref: str) -> None:
        self.out.execute(
            "INSERT OR IGNORE INTO sources (table_name, row_id, source, ref) VALUES (?, ?, ?, ?)",
            (table, row_id, source, ref),
        )

    def name_fr(self, table: str, row_id: str, name_en: str, ghs_fr: str | None, kiranico_fr: str | None) -> str:
        if kiranico_fr:
            if kiranico_fr != ghs_fr:
                self.source(table, row_id, "kiranico", "name_fr")
            return kiranico_fr
        if ghs_fr and ghs_fr.strip():
            return ghs_fr
        self.source(table, row_id, "fallback_en", "name_fr")
        # Le même nom peut être résolu pour l'objet et pour l'arme/armure/décoration associée.
        kind, n = row_id.split(":")[1:]
        key = f"item:{n}" if kind in ("item", "weapon", "armor", "decoration") else row_id
        if key not in self._fallback_keys:
            self._fallback_keys.add(key)
            self.fallbacks.append(f"{table} {row_id} « {name_en} »")
        return name_en

    def lookup(self, table: str, _id, what: str, mapping, value):
        """Valeur mappée, ou None après avoir signalé la valeur inconnue (la ligne est alors ignorée)."""
        if value in mapping:
            return mapping[value]
        self.report.error(f"{what} inconnu « {value} » ({table} {_id})")
        return None

    def int_field(self, table: str, row_id: str, field: str, value):
        """Entier, ou None (avec avertissement) si la valeur GHS n'est pas numérique."""
        try:
            return to_int(value)
        except ValueError:
            self.report.warn(f"Valeur numérique invalide ignorée : {table} {row_id} {field} = « {value} »", "Valeurs numériques invalides")
            return None

    def ints(self, table: str, row_id: str, **fields) -> dict:
        """Applique `int_field` à chaque champ numérique : {champ: entier ou None}."""
        return {field: self.int_field(table, row_id, field, value) for field, value in fields.items()}

    def count_jp(self, table: str) -> None:
        self.jp_counts[table] = self.jp_counts.get(table, 0) + 1

    def warn_jp_summary(self) -> None:
        for table, n in self.jp_counts.items():
            self.report.warn(f"{n} {table} marqués jp_only", "Contenu japonais")

    def insert(self, table: str, row: dict) -> None:
        cols = ", ".join(f'"{c}"' for c in row)
        marks = ", ".join("?" for _ in row)
        self.out.execute(f"INSERT INTO {table} ({cols}) VALUES ({marks})", tuple(row.values()))

    # --- entités ---------------------------------------------------------------
    def locations(self) -> None:
        for _id, name, name_fr in self.ghs.execute("SELECT _id, name, name_fr FROM locations"):
            row_id = sid("location", _id)
            self.insert("locations", {"id": row_id, "name_fr": self.name_fr("locations", row_id, name, name_fr, None),
                                      "name_en": name})

    def items(self) -> None:
        rows = self.ghs.execute("SELECT _id, name, name_fr, type, rarity, buy, sell, description FROM items")
        # Objets que la table de combinaisons de GHS permet de créer (Poudre de vie, potions…).
        combinable = {r[0] for r in self.ghs.execute("SELECT DISTINCT created_item_id FROM combining")}
        for _id, name, name_fr, type_, rarity, buy, sell, description in rows:
            row_id = sid("item", _id)
            # GHS met « 42 » à la place du nom traduit des objets de collaborations japonaises
            # (jamais sortis hors du Japon) : nom manquant, et contenu de la version japonaise.
            placeholder = (name_fr or "").strip() == UNTRANSLATED_PLACEHOLDER
            name_fr_final = self.name_fr("items", row_id, name, None if placeholder else name_fr,
                                         self.fr.items.get(norm_key(name)))
            jp_only = is_jp(name_fr_final) or placeholder
            if jp_only:
                self.count_jp("items")
            self.insert("items", {
                "id": row_id,
                "name_fr": name_fr_final, "jp_only": int(jp_only),
                "combinable": int(_id in combinable),
                "name_en": name, "type": type_ or "Other",
                **self.ints("items", row_id, rarity=rarity, buy=buy, sell=sell),
                "description_fr": None, "description_en": description or None,
            })

    def monsters(self) -> None:
        for _id, class_, name, name_fr in self.ghs.execute("SELECT _id, class, name, name_fr FROM monsters"):
            row_id = sid("monster", _id)
            self.insert("monsters", {
                "id": row_id,
                "name_fr": self.name_fr("monsters", row_id, name, name_fr, self.fr.monsters.get(norm_key(name))),
                "name_en": name, "size": "large" if class_ == "Boss" else "small",
            })

    def hitzones(self) -> None:
        cols = ("cut", "impact", "shot", "fire", "water", "thunder", "ice", "dragon", "ko")
        rows = self.ghs.execute(f"SELECT _id, monster_id, body_part, {', '.join(cols)} FROM monster_damage")
        unknown = 0
        for _id, monster_id, body_part, *values in rows:
            part_en, part_fr, state, state_fr, state_label_en = self.maps.part(body_part)
            row_id = sid("hitzone", _id)
            zone = self.ints("monster_hitzones", row_id, **dict(zip(cols, values)))
            unknown += sum(1 for v in zone.values() if v is not None and v < 0)
            self.insert("monster_hitzones", {
                "id": row_id, "monster_id": sid("monster", monster_id),
                "part_en": part_en, "part_fr": part_fr, "state": state, "state_fr": state_fr,
                "state_en": state_label_en,
                # -1 = valeur inconnue dans GHS : stockée vide plutôt que comme une valeur
                **{c: v if v is None or v >= 0 else None for c, v in zone.items()},
            })
        if unknown:
            self.report.note(f"{unknown} valeur(s) de hitzone inconnue(s) (-1 dans GHS) stockée(s) vides")

    def statuses(self) -> None:
        rows = self.ghs.execute("SELECT _id, monster_id, status, initial, increase, max, duration, damage "
                                "FROM monster_status")
        for _id, monster_id, status, initial, increase, max_, duration, damage in rows:
            code, label, label_en = self.maps.status(status)
            row_id = sid("status", _id)
            self.insert("monster_status", {
                "id": row_id, "monster_id": sid("monster", monster_id), "status": code, "status_fr": label,
                "status_en": label_en,
                **self.ints("monster_status", row_id, initial=initial, increase=increase, max=max_,
                            duration=duration, damage=damage),
            })

    def weaknesses(self) -> None:
        cols = ("fire", "water", "thunder", "ice", "dragon", "poison", "paralysis", "sleep", "pitfall_trap",
                "shock_trap", "flash_bomb", "sonic_bomb", "dung_bomb", "meat")
        rows = self.ghs.execute(f"SELECT _id, monster_id, state, {', '.join(cols)} FROM monster_weakness")
        for _id, monster_id, state, *values in rows:
            row_id = sid("weakness", _id)
            state, state_fr, state_label_en = self.maps.state(state)
            self.insert("monster_weakness", {
                "id": row_id, "monster_id": sid("monster", monster_id),
                "state": state, "state_fr": state_fr, "state_en": state_label_en,
                **self.ints("monster_weakness", row_id, **dict(zip(cols, values))),
            })

    def quests(self) -> None:
        rows = self.ghs.execute("SELECT _id, name, goal, hub, type, stars, location_id, time_limit, fee, reward, "
                                "hrp, sub_goal, sub_reward, sub_hrp FROM quests ORDER BY _id").fetchall()
        ghs_keys = [(r[3], r[5]) for r in rows]
        kiranico_keys = [(HUB_SLUGS.get(q.hub_slug), q.stars) for q in self.fr.quests]
        aligned = ghs_keys == kiranico_keys
        if not aligned:
            self.report.error(
                f"Liste des quêtes Kiranico FR non alignée avec la base GHS "
                f"({len(kiranico_keys)} quêtes Kiranico, {len(ghs_keys)} GHS ; ordre lieu/étoiles différent)"
            )
        links = {r[0] for r in self.ghs.execute("SELECT quest_id FROM monster_to_quest")}
        links |= {r[0] for r in self.ghs.execute("SELECT quest_id FROM quest_rewards")}
        for index, (_id, name, goal, hub, type_, stars, location_id, time_limit, fee, reward, hrp,
                    sub_goal, sub_reward, sub_hrp) in enumerate(rows):
            row_id = sid("quest", _id)
            if name == "" and goal == "" and _id not in links:
                self.excluded_quests.add(_id)
                continue
            hub_code = self.lookup("quests", _id, "Hub", HUB_CODES, hub)
            category = self.lookup("quests", _id, "Catégorie de quête", CATEGORY_CODES, type_)
            if hub_code is None or category is None:
                continue
            try:
                rank = self.maps.quest_rank(hub, stars)
            except ValueError:
                self.report.error(f"Rang de quête inconnu pour {hub} {stars}★ (quests {_id})")
                continue
            kiranico = self.fr.quests[index] if aligned else None
            sub_goal_en = None if (sub_goal or "").strip() in ("", "None") else sub_goal  # « None » littéral = pas de sous-objectif
            not_in_fr = kiranico is not None and kiranico.name is None
            if not_in_fr:
                quest_name_fr = name
                self.source("quests", row_id, "fallback_en", "name_fr")
                self.report.warn(f"Quête absente de la version FR : {row_id} « {name} »",
                                 "Quêtes absentes de la version FR")
            else:
                quest_name_fr = self.name_fr("quests", row_id, name, None, kiranico.name if kiranico else None)
            self.insert("quests", {
                "id": row_id, "not_in_fr": int(not_in_fr),
                "name_fr": quest_name_fr,
                "name_en": name, "hub": hub_code, "category": category,
                "rank": rank, **self.ints("quests", row_id, stars=stars),
                "location_id": sid("location", location_id),
                "goal_fr": kiranico.goal if kiranico else None, "goal_en": goal, "sub_goal_en": sub_goal_en,
                **self.ints("quests", row_id, time_limit=time_limit, fee=fee, reward_z=reward, hrp=hrp,
                            sub_reward_z=sub_reward, sub_hrp=sub_hrp),
            })
        self.report.note(f"{len(self.excluded_quests)} quête(s) vide(s) exclue(s)")

    def trades(self) -> None:
        """Camelot wyvérien : dans GHS, item_in est le matériau reçu et item_out celui que l'on donne."""
        for _id, received, offered, quest_id in self.ghs.execute(
                "SELECT _id, item_in_id, item_out_id, unlock_quest_id FROM wyporium ORDER BY _id"):
            self.insert("trades", {"id": sid("trade", _id), "item_id": sid("item", received),
                                   "offer_item_id": sid("item", offered), "unlock_quest_id": sid("quest", quest_id)})

    def quest_links(self) -> None:
        rows = self.ghs.execute("SELECT quest_id, monster_id, COUNT(*), MAX(unstable = 'yes') FROM monster_to_quest "
                                "GROUP BY quest_id, monster_id")
        for quest_id, monster_id, count, unstable in rows:
            if quest_id in self.excluded_quests:
                continue
            self.insert("quest_monsters", {"quest_id": sid("quest", quest_id), "monster_id": sid("monster", monster_id),
                                           "quantity": count, "unstable": int(bool(unstable))})
        for quest_id, prereq_id in self.ghs.execute("SELECT quest_id, prereq_id FROM quest_prereqs"):
            if quest_id in self.excluded_quests or prereq_id in self.excluded_quests:
                continue
            self.insert("quest_prereqs", {"quest_id": sid("quest", quest_id), "prereq_quest_id": sid("quest", prereq_id)})

    def weapons(self) -> None:
        rows = self.ghs.execute(
            "SELECT w._id, i.name, i.name_fr, i.rarity, w.parent_id, w.wtype, w.creation_cost, w.upgrade_cost, "
            "w.attack, w.max_attack, w.element, w.element_attack, w.element_2, w.element_2_attack, w.awaken, "
            "w.awaken_attack, w.defense, w.sharpness, w.affinity, w.horn_notes, w.shelling_type, w.phial, "
            "w.charges, w.coatings, w.recoil, w.reload_speed, w.rapid_fire, w.deviation, w.ammo, w.special_ammo, "
            "w.num_slots, w.final FROM weapons w JOIN items i ON i._id = w._id ORDER BY w._id"
        )
        for (_id, name, name_fr, rarity, parent_id, wtype, creation_cost, upgrade_cost, attack, max_attack,
             element, element_attack, element_2, element_2_attack, awaken, awaken_attack, defense, sharpness,
             affinity, horn_notes, shelling_type, phial, charges, coatings, recoil, reload_speed, rapid_fire,
             deviation, ammo, special_ammo, num_slots, final) in rows:
            row_id = sid("weapon", _id)
            wtype_map = self.lookup("weapons", _id, "Type d'arme", self.maps.weapon_types, wtype)
            if wtype_map is None:
                continue
            type_code = wtype_map.code
            kiranico = self.fr.weapons.get((type_code, norm_key(name)))
            affinity_base, affinity_virus = parse_affinity(affinity)
            sharp = parse_sharpness(sharpness)
            weapon_name_fr = self.name_fr("weapons", row_id, name, name_fr, kiranico["fr"] if kiranico else None)
            jp_only = is_jp(weapon_name_fr)
            if jp_only:
                self.jp_weapons.add(_id)
                self.report.warn(f"Contenu japonais : {row_id} « {weapon_name_fr} »", "Contenu japonais")
            self.insert("weapons", {
                "id": row_id,
                "name_fr": weapon_name_fr, "jp_only": int(jp_only),
                "name_en": name, "weapon_type": type_code,
                "parent_id": sid("weapon", parent_id) if parent_id else None,
                **self.ints("weapons", row_id, rarity=rarity, attack=attack), "affinity": affinity_base,
                "elements": json.dumps(parse_elements([
                    (element, element_attack, False), (element_2, element_2_attack, False),
                    (awaken, awaken_attack, True)])),
                "sharpness": json.dumps(sharp) if sharp else None,
                "slots": self.int_field("weapons", row_id, "slots", num_slots) or 0,
                **self.ints("weapons", row_id, defense=defense, creation_cost=creation_cost,
                            upgrade_cost=upgrade_cost),
                "is_final": int(bool(final)),
                "extra": json.dumps(weapon_extra({
                    "phial": phial, "shelling_type": shelling_type, "horn_notes": horn_notes,
                    "charges": charges, "coatings": coatings, "recoil": recoil, "reload_speed": reload_speed,
                    "rapid_fire": rapid_fire, "deviation": deviation, "ammo": ammo, "special_ammo": special_ammo,
                    "max_attack": self.int_field("weapons", row_id, "max_attack", max_attack),
                    "affinity_virus": affinity_virus,
                }), ensure_ascii=False),
            })
        for parent_id, count in self.out.execute(
                "SELECT p.id, COUNT(*) FROM weapons p JOIN weapons c ON c.parent_id = p.id "
                "WHERE p.jp_only = 1 AND c.jp_only = 0 GROUP BY p.id"):
            self.report.warn(f"Contenu japonais : {parent_id} est le parent de {count} arme(s) non japonaise(s)",
                             "Contenu japonais")
        # Les armes existent aussi comme objets (recettes) : même nom FR.
        self.out.execute(
            "UPDATE items SET name_fr = (SELECT w.name_fr FROM weapons w "
            "WHERE w.id = 'mh4u:weapon:' || substr(items.id, 11)) WHERE type = 'Weapon' "
            "AND EXISTS (SELECT 1 FROM weapons w WHERE w.id = 'mh4u:weapon:' || substr(items.id, 11))"
        )

    def recipes(self) -> None:
        rows = self.ghs.execute("SELECT x._id, x.created_item_id, x.component_item_id, x.quantity, x.type "
                                "FROM components x JOIN weapons w ON w._id = x.created_item_id ORDER BY x._id")
        for _id, weapon_id, item_id, quantity, kind in rows:
            if kind not in RECIPE_KINDS:
                self.report.error(f"Type de recette inconnu « {kind} » (components {_id})")
                continue
            row_id = sid("recipe", _id)
            self.insert("weapon_recipes", {
                "id": row_id, "weapon_id": sid("weapon", weapon_id), "kind": RECIPE_KINDS[kind],
                "item_id": sid("item", item_id),
                **self.ints("weapon_recipes", row_id, quantity=quantity),
            })
        # Table commune : recettes d'armes sans l'arme parente (listée comme matériau par GHS).
        self.out.execute(
            "INSERT INTO recipes (entity_id, kind, item_id, quantity) "
            "SELECT r.weapon_id, r.kind, r.item_id, SUM(r.quantity) FROM weapon_recipes r "
            "JOIN weapons w ON w.id = r.weapon_id "
            "WHERE r.kind IN ('create', 'upgrade') "
            "AND NOT (r.kind = 'upgrade' AND w.parent_id IS NOT NULL "
            "         AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)) "
            "GROUP BY r.weapon_id, r.kind, r.item_id")
        # GHS stocke parfois l'amélioration comme une « création » qui liste l'arme parente en matériau, avec le prix
        # dans creation_cost : on la range en amélioration (sans la ligne de l'arme parente).
        misfiled = [r[0] for r in self.out.execute(
            "SELECT DISTINCT r.entity_id FROM recipes r JOIN weapons w ON w.id = r.entity_id "
            "WHERE r.kind = 'create' AND w.parent_id IS NOT NULL "
            "AND r.item_id = 'mh4u:item:' || substr(w.parent_id, 13)")]
        for weapon_id in misfiled:
            self.out.execute(
                "DELETE FROM recipes WHERE entity_id = ?1 AND kind = 'create' "
                "AND item_id = 'mh4u:item:' || substr((SELECT parent_id FROM weapons WHERE id = ?1), 13)",
                (weapon_id,))
            self.out.execute("UPDATE recipes SET kind = 'upgrade' WHERE entity_id = ?1 AND kind = 'create'",
                             (weapon_id,))
            self.out.execute("UPDATE weapons SET upgrade_cost = creation_cost, creation_cost = NULL "
                             "WHERE id = ?1 AND upgrade_cost IS NULL", (weapon_id,))
        if misfiled:
            self.report.warn(f"{len(misfiled)} arme(s) dont l'amélioration est stockée comme création par GHS "
                             f"(arme parente listée en matériau) : rangées en amélioration", "Recettes")

    def armor_recipes(self) -> None:
        rows = self.ghs.execute(
            "SELECT x.created_item_id, x.component_item_id, SUM(x.quantity) FROM components x "
            "JOIN armor a ON a._id = x.created_item_id WHERE x.type = 'Create' "
            "GROUP BY x.created_item_id, x.component_item_id")
        for armor_id, item_id, quantity in rows:
            self.out.execute("INSERT INTO recipes (entity_id, kind, item_id, quantity) VALUES (?, 'create', ?, ?)",
                             (sid("armor", armor_id), sid("item", item_id), quantity))

    def skills(self) -> None:
        for _id, name, name_fr in self.ghs.execute("SELECT _id, name, name_fr FROM skill_trees"):
            row_id = sid("skilltree", _id)
            self.insert("skill_trees", {"id": row_id, "name_fr": self.name_fr("skill_trees", row_id, name, name_fr, None),
                                        "name_en": name})
        rows = self.ghs.execute("SELECT _id, skill_tree_id, required_skill_tree_points, name, name_fr, description, "
                                "description_fr FROM skills")
        for _id, tree_id, points, name, name_fr, description, description_fr in rows:
            row_id = sid("skill", _id)
            self.insert("skills", {
                "id": row_id, "skill_tree_id": sid("skilltree", tree_id),
                **self.ints("skills", row_id, points=points),
                "name_fr": self.name_fr("skills", row_id, name, name_fr, None), "name_en": name,
                "description_fr": description_fr or None, "description_en": description or None,
            })

    def armor_and_decorations(self) -> None:
        rows = self.ghs.execute(
            "SELECT a._id, i.name, i.name_fr, i.rarity, a.slot, a.defense, a.max_defense, a.fire_res, a.water_res, "
            "a.thunder_res, a.ice_res, a.dragon_res, a.gender, a.hunter_type, a.num_slots, i.buy "
            "FROM armor a JOIN items i ON i._id = a._id"
        )
        for (_id, name, name_fr, rarity, slot, defense, max_defense, fire_res, water_res, thunder_res, ice_res,
             dragon_res, gender, hunter_type, num_slots, buy) in rows:
            row_id = sid("armor", _id)
            armor_name_fr = self.name_fr("armor", row_id, name, name_fr, self.fr.items.get(norm_key(name)))
            if is_jp(armor_name_fr):
                self.count_jp("armor")
            self.insert("armor", {
                "id": row_id, "name_fr": armor_name_fr, "jp_only": int(is_jp(armor_name_fr)),
                "name_en": name, "slot": slot,
                **self.ints("armor", row_id, rarity=rarity, defense=defense, max_defense=max_defense,
                            fire_res=fire_res, water_res=water_res, thunder_res=thunder_res, ice_res=ice_res,
                            dragon_res=dragon_res),
                "gender": gender, "hunter_type": hunter_type,
                "slots": self.int_field("armor", row_id, "slots", num_slots) or 0,
                "creation_cost": self.int_field("armor", row_id, "creation_cost", buy),
            })
        rows = self.ghs.execute("SELECT d._id, i.name, i.name_fr, i.rarity, d.num_slots "
                                "FROM decorations d JOIN items i ON i._id = d._id")
        for _id, name, name_fr, rarity, num_slots in rows:
            row_id = sid("decoration", _id)
            deco_name_fr = self.name_fr("decorations", row_id, name, name_fr, self.fr.items.get(norm_key(name)))
            if is_jp(deco_name_fr):
                self.count_jp("decorations")
            self.insert("decorations", {
                "id": row_id,
                "name_fr": deco_name_fr, "jp_only": int(is_jp(deco_name_fr)),
                "name_en": name,
                **self.ints("decorations", row_id, rarity=rarity, slots=num_slots),
            })
        rows = self.ghs.execute("SELECT t.item_id, t.skill_tree_id, SUM(t.point_value), i.type "
                                "FROM item_to_skill_tree t JOIN items i ON i._id = t.item_id "
                                "WHERE i.type IN ('Armor', 'Decoration') GROUP BY t.item_id, t.skill_tree_id")
        for item_id, tree_id, points, type_ in rows:
            table, key, kind = ("armor_skills", "armor_id", "armor") if type_ == "Armor" else \
                ("decoration_skills", "decoration_id", "decoration")
            row_id = sid(kind, item_id)
            self.insert(table, {key: row_id, "skill_tree_id": sid("skilltree", tree_id),
                                **self.ints(table, row_id, points=points)})

    def gathering(self) -> None:
        rows = self.ghs.execute("SELECT _id, item_id, location_id, area, site, rank, quantity, percentage "
                                "FROM gathering")
        for _id, item_id, location_id, area, site, rank, quantity, percentage in rows:
            kind = self.lookup("gathering", _id, "Type de récolte", self.maps.gathering_kinds, site)
            if kind is None:
                continue
            row_id = sid("gathering", _id)
            self.insert("gathering_points", {
                "id": row_id,
                "location_id": sid("location", location_id),
                "area_fr": self.maps.gathering_area(area),
                "area_en": area,
                "kind": kind["code"],
                "kind_fr": kind["fr"],
                "kind_en": kind["en"],
                "rank": rank,
                "item_id": sid("item", item_id),
                **self.ints("gathering_points", row_id, percentage=percentage, quantity=quantity),
            })

    def run(self) -> None:
        self.locations()
        self.items()
        self.gathering()
        self.monsters()
        self.hitzones()
        self.statuses()
        self.weaknesses()
        self.quests()
        self.quest_links()
        self.trades()
        self.weapons()
        self.recipes()
        self.skills()
        self.armor_and_decorations()
        self.armor_recipes()
        self.warn_jp_summary()
        if self.fallbacks:
            self.report.warn(f"{len(self.fallbacks)} nom(s) FR introuvable(s), nom anglais affiché :", "Noms FR manquants")
            for entry in self.fallbacks:
                self.report.warn(f"Nom FR manquant : {entry}", "Noms FR manquants")


def load_ghs(ghs: sqlite3.Connection, out: sqlite3.Connection, fr: FrNames, maps: Mh4uMappings,
             report: Report) -> None:
    _Loader(ghs, out, fr, maps, report).run()
    load_canteen_ghs(ghs, out, report)
    out.commit()
