import hashlib
import io
import shutil
import sqlite3
import zipfile
from pathlib import Path

import pytest

from pipeline.importers.mh4u.importer import Mh4uImporter
from pipeline.report import Report

REAL_MAPPINGS = Path(__file__).resolve().parents[1] / "mappings" / "mh4u.yaml"


class FakeClient:
    cached_page_count = 7

    def get(self, path):
        return "<html></html>"


def make_zip(content: bytes) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr("mh4u.db", content)
    return buf.getvalue()


@pytest.fixture
def pipeline_dir(tmp_path):
    (tmp_path / "mappings").mkdir()
    shutil.copy(REAL_MAPPINGS, tmp_path / "mappings" / "mh4u.yaml")
    return tmp_path


def test_fetch_downloads_extracts_and_is_idempotent(pipeline_dir):
    calls = []

    def download(url):
        calls.append(url)
        return make_zip(b"contenu-db")

    importer = Mh4uImporter(pipeline_dir, FakeClient(), download=download)
    importer.fetch()
    assert (pipeline_dir / "sources" / "mh4u" / "mh4u.db").read_bytes() == b"contenu-db"
    assert len(calls) == 1
    importer.fetch()
    assert len(calls) == 1


def test_load_without_db_points_to_fetch(pipeline_dir):
    importer = Mh4uImporter(pipeline_dir, FakeClient(), download=lambda url: b"")
    with pytest.raises(FileNotFoundError, match="fetch mh4u"):
        importer.load(sqlite3.connect(":memory:"), Report())


def test_source_versions(pipeline_dir):
    importer = Mh4uImporter(pipeline_dir, FakeClient(), download=lambda url: b"")
    importer.sources_dir.mkdir(parents=True)
    importer.ghs_path.write_bytes(b"abc")
    assert importer.source_versions() == {
        "ghs_mh4u_db_sha1": hashlib.sha1(b"abc").hexdigest(),
        "kiranico_cached_pages": "7",
    }


def test_crosscheck_before_load_raises(pipeline_dir):
    importer = Mh4uImporter(pipeline_dir, FakeClient(), download=lambda url: b"")
    with pytest.raises(RuntimeError, match="avant crosscheck"):
        importer.crosscheck(sqlite3.connect(":memory:"), Report())


def test_fetch_downloads_every_distinct_quest_page(pipeline_dir):
    from pipeline.importers.mh4u.pages import PAGES

    def link(hub, stars, slug):
        return f'<a href="https://kiranico.com/fr/mh4u/qu%C3%AAte/{hub}/{stars}/{slug}">Q</a>'

    quest_list = link("caravane", 6, "a") + link("guilde", 6, "b") + link("guilde", 6, "b") + link("guilde", 7, "b") + link("evenement", 5, "c")
    requested = []

    class Client(FakeClient):
        def get(self, path):
            requested.append(path)
            return quest_list if path == PAGES["quests_fr"] else "<html></html>"

    Mh4uImporter(pipeline_dir, Client(), download=lambda url: make_zip(b"x")).fetch()
    quest_paths = [p for p in requested if "/qu%C3%AAte/" in p]
    assert quest_paths == ["/fr/mh4u/qu%C3%AAte/caravane/6/a", "/fr/mh4u/qu%C3%AAte/guilde/6/b",
                           "/fr/mh4u/qu%C3%AAte/guilde/7/b", "/fr/mh4u/qu%C3%AAte/evenement/5/c"]


def test_load_rejects_unexpected_ghs_fingerprint(pipeline_dir):
    importer = Mh4uImporter(pipeline_dir, FakeClient(), download=lambda url: b"")
    importer.sources_dir.mkdir(parents=True)
    importer.ghs_path.write_bytes(b"pas la bonne base")
    with pytest.raises(ValueError, match="Empreinte GHS inattendue"):
        importer.load(sqlite3.connect(":memory:"), Report())


def _quest_importer(pipeline_dir, pages):
    from pipeline.importers.mh4u.pages import PAGES
    from pipeline.kiranico.client import KiranicoCacheMiss

    paths = [f"/fr/mh4u/qu%C3%AAte/guilde/{n}/q{n}" for n in range(1, 5)]
    listing = "".join(f'<a href="https://kiranico.com{p}">Q</a>' for p in paths)

    class Client(FakeClient):
        def get(self, path):
            if path == PAGES["quests_fr"]:
                return listing
            page = pages[path]
            if page is None:
                raise KiranicoCacheMiss(path)
            return page

    return Mh4uImporter(pipeline_dir, Client()), paths


def test_quest_pages_handles_good_missing_and_unusable_pages(pipeline_dir, ghs_conn):
    p = "/fr/mh4u/qu%C3%AAte/guilde/{}/q{}"
    pages = {
        p.format(1, 1): '<script>js_vars = {"quest": {"id": 1, "items": []}};\n</script>',  # utilisable
        p.format(2, 2): None,                                                                # absente du cache
        p.format(3, 3): "<html>pas de js_vars</html>",                                       # ValueError
        p.format(4, 4): '<script>js_vars = {"autre": {}};\n</script>',                       # sans clé « quest »
    }
    importer, _ = _quest_importer(pipeline_dir, pages)
    assert importer._quest_pages(ghs_conn) == {1: {"id": 1, "items": []}, 2: None, 3: None, 4: None}


def test_ghs_rewards_keeps_only_random_rows_maps_slots_and_sums_duplicates(ghs_conn):
    from pipeline.importers.mh4u.importer import _ghs_rewards

    ghs_conn.execute("INSERT INTO quest_rewards VALUES (10, 2, 1, 'A', 5, 1)")      # doublon de (A, item 1, ×1)
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (11, 2, 4, 'B', '', 1)")      # pourcentage vide → 0
    ghs_conn.execute("INSERT INTO quest_rewards VALUES (12, 2, 5, 'Z', 10, 1)")      # emplacement inconnu ignoré
    assert _ghs_rewards(ghs_conn) == {"mh4u:quest:2": {
        ("A", "mh4u:item:1", 1): 5, ("A", "mh4u:item:2", 1): 20,
        ("sub", "mh4u:item:3", 2): 80, ("B", "mh4u:item:4", 1): 0}}
