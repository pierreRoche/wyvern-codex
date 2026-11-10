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
