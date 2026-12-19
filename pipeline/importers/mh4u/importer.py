"""Importeur MH4U : base GHS + Kiranico FR."""
import hashlib
import io
import sqlite3
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable

from pipeline.corrections import load_corrections
from pipeline.crosscheck import crosscheck_drops, crosscheck_hitzones, crosscheck_rewards, crosscheck_weapons
from pipeline.kiranico.client import KiranicoCacheMiss
from pipeline.kiranico.parse import parse_js_vars, parse_quest_paths
from pipeline.report import Report
from pipeline.text import norm_key

from .armor_sets import load_armor_sets
from .drops import (apply_quest_monster_additions, apply_quest_page_drop_ranks, compute_drop_ranks, load_kiranico_drops,
                    quest_page_monster_items)
from .ghs import load_ghs
from .jewel_recipes import load_jewel_recipes, parse_jewel_recipes
from .mappings import Mh4uMappings
from .names import FrNames, collect_fr_names
from .pages import PAGES, monster_page_fr
from .rewards import GHS_SLOTS, load_quest_rewards

GHS_URL = ("https://raw.githubusercontent.com/gatheringhallstudios/MonsterHunter4UDatabase/master/"
           "app/src/main/assets/databases/mh4u.db.zip")


def _download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read()


def _ghs_rewards(ghs: sqlite3.Connection) -> dict[str, dict[tuple[str, str, int], int]]:
    """Tirage aléatoire GHS (pourcentage < 100) agrégé : quête → {(emplacement, objet, quantité): somme des %}."""
    rewards: dict[str, dict[tuple[str, str, int], int]] = {}
    rows = ghs.execute("SELECT quest_id, reward_slot, item_id, stack_size, percentage FROM quest_rewards "
                       "ORDER BY _id").fetchall()
    for quest_id, slot, item_id, quantity, pct in rows:
        if slot not in GHS_SLOTS or int(pct or 0) >= 100:
            continue
        pool = rewards.setdefault(f"mh4u:quest:{quest_id}", {})
        key = (GHS_SLOTS[slot], f"mh4u:item:{item_id}", quantity)
        pool[key] = pool.get(key, 0) + int(pct or 0)
    return rewards


class Mh4uImporter:
    game = "mh4u"

    def __init__(self, pipeline_dir: Path, client, download: Callable[[str], bytes] = _download):
        self.pipeline_dir = Path(pipeline_dir)
        self.client = client
        self._download = download
        self.sources_dir = self.pipeline_dir / "sources" / "mh4u"
        self.ghs_path = self.sources_dir / "mh4u.db"
        self.maps = Mh4uMappings.load(self.pipeline_dir / "mappings" / "mh4u.yaml")
        self._fr: FrNames | None = None
        self._kiranico_monsters: list[dict] | None = None

    def fetch(self) -> None:
        self.sources_dir.mkdir(parents=True, exist_ok=True)
        if not self.ghs_path.exists():
            with zipfile.ZipFile(io.BytesIO(self._download(GHS_URL))) as archive:
                self.ghs_path.write_bytes(archive.read("mh4u.db"))
        actual = hashlib.sha1(self.ghs_path.read_bytes()).hexdigest()
        print(f"Base GHS : sha1 {actual}")
        names = collect_fr_names(self.client, self.maps, Report())
        for slug in names.monster_pages.values():
            self.client.get(monster_page_fr(slug))
        self.client.get(PAGES["armor_sets_fr"])
        self.client.get(PAGES["jewels_fr"])
        paths = [path for _, _, path in parse_quest_paths(self.client.get(PAGES["quests_fr"]))]
        for path in dict.fromkeys(paths):
            self.client.get(path)

    def load(self, conn: sqlite3.Connection, report: Report) -> None:
        if not self.ghs_path.exists():
            raise FileNotFoundError(f"{self.ghs_path} absent : lancer « python -m pipeline fetch mh4u »")
        actual = hashlib.sha1(self.ghs_path.read_bytes()).hexdigest()
        if actual != self.maps.ghs_sha1:
            raise ValueError(f"Empreinte GHS inattendue : {actual} (attendu {self.maps.ghs_sha1}). La base source a "
                             "changé : vérifier les corrections et valeurs de référence, puis mettre à jour ghs_sha1.")
        self._fr = collect_fr_names(self.client, self.maps, report)
        ghs = sqlite3.connect(self.ghs_path)
        try:
            load_ghs(ghs, conn, self._fr, self.maps, report)
            load_quest_rewards(conn, self._quest_pages(ghs), ghs, self.maps, report)
            quest_items = self._quest_page_items(ghs)
            jewel_recipes = self._jewel_recipes(report)
            load_jewel_recipes(conn, ghs, jewel_recipes, report)
        finally:
            ghs.close()
        load_armor_sets(conn, self.client.get(PAGES["armor_sets_fr"]), report)
        monsters = []
        for slug in self._fr.monster_pages.values():
            js_vars = parse_js_vars(self.client.get(monster_page_fr(slug)))
            if "monster" in js_vars:
                monsters.append(js_vars["monster"])
            else:
                report.error(f"Page Kiranico du monstre « {slug} » sans données « monster »")
        self._kiranico_monsters = monsters
        load_kiranico_drops(conn, monsters, self.maps, report)
        additions = load_corrections(self.pipeline_dir / "corrections" / "mh4u.yaml").quest_monster_additions
        apply_quest_monster_additions(conn, additions, report)
        compute_drop_ranks(conn, report)
        apply_quest_page_drop_ranks(conn, quest_items, report)

    def _jewel_recipes(self, report: Report) -> dict[int, list[list[tuple[int, int]]]] | None:
        """Recettes de la page Kiranico des joyaux ; None (repli GHS, signalé) si la page manque ou a une forme inattendue."""
        try:
            return parse_jewel_recipes(parse_js_vars(self.client.get(PAGES["jewels_fr"])))
        except (KiranicoCacheMiss, ValueError, KeyError, TypeError):
            report.warn("Liste Kiranico des joyaux absente : recettes de joyaux reprises de GHS",
                        "Recettes de joyaux : repli GHS")
            return None

    def _quest_pages(self, ghs: sqlite3.Connection) -> dict[int, dict | None]:
        """_id GHS de la quête → objet « quest » de sa page Kiranico (None si page absente ou inutilisable)."""
        ids = [row[0] for row in ghs.execute("SELECT _id FROM quests ORDER BY _id")]
        paths = [path for _, _, path in parse_quest_paths(self.client.get(PAGES["quests_fr"]))]
        pages: dict[int, dict | None] = {}
        for quest_id, path in zip(ids, paths):
            try:
                pages[quest_id] = parse_js_vars(self.client.get(path)).get("quest")
            except (KiranicoCacheMiss, ValueError):
                pages[quest_id] = None
        return pages

    def _quest_page_items(self, ghs: sqlite3.Connection) -> dict[str, set[str]]:
        """Identifiant de quête → objets de monstres listés sur sa page Kiranico (vide si page absente)."""
        ids = [row[0] for row in ghs.execute("SELECT _id FROM quests ORDER BY _id")]
        paths = [path for _, _, path in parse_quest_paths(self.client.get(PAGES["quests_fr"]))]
        items: dict[str, set[str]] = {}
        for quest_id, path in zip(ids, paths):
            try:
                items[f"mh4u:quest:{quest_id}"] = quest_page_monster_items(self.client.get(path))
            except KiranicoCacheMiss:
                items[f"mh4u:quest:{quest_id}"] = set()
        return items

    def crosscheck(self, conn: sqlite3.Connection, report: Report) -> None:
        if self._fr is None:
            raise RuntimeError("load() doit être appelé avant crosscheck()")
        crosscheck_weapons(conn, self._fr.weapons, report)
        monsters = {}
        for monster in self._kiranico_monsters or []:
            row = conn.execute("SELECT name_en FROM monsters WHERE id = ?", (f"mh4u:monster:{monster['id']}",)).fetchone()
            if row:
                monsters[norm_key(row[0])] = monster
        crosscheck_hitzones(conn, monsters, report)
        ghs_pools: dict[tuple[str, str, str], dict[str, int]] = {}
        ghs = sqlite3.connect(self.ghs_path)
        try:
            rows = ghs.execute("SELECT monster_id, rank, condition, item_id, percentage FROM hunting_rewards").fetchall()
        finally:
            ghs.close()
        for monster_id, rank, condition, item_id, pct in rows:
            key = (f"mh4u:monster:{monster_id}", rank, self.maps.condition(condition)[0])
            pool = ghs_pools.setdefault(key, {})
            item = f"mh4u:item:{item_id}"
            pool[item] = pool.get(item, 0) + int(pct or 0)
        crosscheck_drops(conn, ghs_pools, report)
        ghs = sqlite3.connect(self.ghs_path)
        try:
            ghs_rewards = _ghs_rewards(ghs)
        finally:
            ghs.close()
        crosscheck_rewards(conn, ghs_rewards, report)

    def vocabularies(self) -> dict[str, list[str]]:
        return self.maps.vocabularies

    def source_versions(self) -> dict[str, str]:
        return {
            "ghs_mh4u_db_sha1": hashlib.sha1(self.ghs_path.read_bytes()).hexdigest(),
            "kiranico_cached_pages": str(self.client.cached_page_count),
        }
