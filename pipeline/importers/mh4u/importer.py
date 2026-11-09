"""Importeur MH4U : base GHS + Kiranico FR."""
import hashlib
import io
import sqlite3
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable

from pipeline.crosscheck import crosscheck_hitzones, crosscheck_weapons
from pipeline.kiranico.parse import parse_js_vars
from pipeline.report import Report
from pipeline.text import norm_key

from .ghs import load_ghs
from .mappings import Mh4uMappings
from .names import FrNames, collect_fr_names
from .pages import monster_page_fr

GHS_URL = ("https://raw.githubusercontent.com/gatheringhallstudios/MonsterHunter4UDatabase/master/"
           "app/src/main/assets/databases/mh4u.db.zip")


def _download(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=60) as resp:
        return resp.read()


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

    def fetch(self) -> None:
        self.sources_dir.mkdir(parents=True, exist_ok=True)
        if not self.ghs_path.exists():
            with zipfile.ZipFile(io.BytesIO(self._download(GHS_URL))) as archive:
                self.ghs_path.write_bytes(archive.read("mh4u.db"))
        names = collect_fr_names(self.client, self.maps, Report())
        for slug in names.monster_pages.values():
            self.client.get(monster_page_fr(slug))

    def load(self, conn: sqlite3.Connection, report: Report) -> None:
        if not self.ghs_path.exists():
            raise FileNotFoundError(f"{self.ghs_path} absent : lancer « python -m pipeline fetch mh4u »")
        self._fr = collect_fr_names(self.client, self.maps, report)
        ghs = sqlite3.connect(self.ghs_path)
        try:
            load_ghs(ghs, conn, self._fr, self.maps, report)
        finally:
            ghs.close()

    def crosscheck(self, conn: sqlite3.Connection, report: Report) -> None:
        if self._fr is None:
            raise RuntimeError("load() doit être appelé avant crosscheck()")
        crosscheck_weapons(conn, self._fr.weapons, report)
        monsters = {}
        for (name_en,) in conn.execute("SELECT name_en FROM monsters WHERE size = 'large'"):
            slug = self._fr.monster_pages.get(norm_key(name_en))
            if slug:
                js_vars = parse_js_vars(self.client.get(monster_page_fr(slug)))
                if not js_vars or "monster" not in js_vars:
                    report.warn(f"Page Kiranico de {name_en} sans données « monster » : recoupement ignoré")
                    continue
                monsters[norm_key(name_en)] = js_vars["monster"]
        crosscheck_hitzones(conn, monsters, report)

    def vocabularies(self) -> dict[str, list[str]]:
        return self.maps.vocabularies

    def source_versions(self) -> dict[str, str]:
        return {
            "ghs_mh4u_db_sha1": hashlib.sha1(self.ghs_path.read_bytes()).hexdigest(),
            "kiranico_cached_pages": str(self.client.cached_page_count),
        }
