import json
import sqlite3

from pipeline.build import build_game, write_atomic
from pipeline.report import Report
from pipeline.schema import SCHEMA_VERSION


class FakeImporter:
    game = "test"

    def __init__(self, broken=False):
        self.broken = broken
        self.crosschecked = False

    def vocabularies(self):
        return {"rank": ["LR", "HR", "G"]}

    def load(self, conn, report):
        conn.execute("INSERT INTO locations VALUES ('test:location:1', 'Forêt', 'Forest')")
        conn.execute("INSERT INTO monsters (id, name_fr, name_en, size) VALUES ('test:monster:1', 'Rathalos', 'Rathalos', 'large')")
        if self.broken:
            conn.execute("INSERT INTO monster_hitzones (id, monster_id, part_en, part_fr, state, state_fr) "
                         "VALUES ('h', 'test:monster:404', 'Head', 'Tête', 'normal', 'Normal')")

    def crosscheck(self, conn, report):
        self.crosschecked = True

    def source_versions(self):
        return {"source": "v1"}


def test_successful_build_writes_db_meta_and_report(tmp_path):
    importer = FakeImporter()
    report = Report()
    target = build_game(importer, tmp_path / "pipeline", tmp_path / "data", report)
    assert target == tmp_path / "data" / "test.game.db"
    assert importer.crosschecked
    conn = sqlite3.connect(target)
    meta = dict(conn.execute("SELECT key, value FROM meta"))
    assert meta["game"] == "test"
    assert meta["schema_version"] == str(SCHEMA_VERSION)
    assert json.loads(meta["source_versions"]) == {"source": "v1"}
    assert json.loads(meta["row_counts"])["monsters"] == 1
    assert (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8").startswith("# Rapport d'import test")


def test_failed_build_writes_report_but_no_db(tmp_path):
    report = Report()
    target = build_game(FakeImporter(broken=True), tmp_path / "pipeline", tmp_path / "data", report)
    assert target is None
    assert not (tmp_path / "data" / "test.game.db").exists()
    assert "orpheline" in (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8")


def test_corrections_file_is_applied(tmp_path):
    corrections = tmp_path / "pipeline" / "corrections"
    corrections.mkdir(parents=True)
    (corrections / "test.yaml").write_text(
        "fixes:\n  - {table: monsters, id: 'test:monster:1', field: name_fr, value: 'Rathalos (corrigé)', comment: x}\n",
        encoding="utf-8")
    target = build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    name = sqlite3.connect(target).execute("SELECT name_fr FROM monsters").fetchone()[0]
    assert name == "Rathalos (corrigé)"


def test_write_atomic_replaces_existing_file(tmp_path):
    target = tmp_path / "x.db"
    target.write_bytes(b"ancien")
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE t (v)")
    conn.execute("INSERT INTO t VALUES (42)")
    conn.commit()
    write_atomic(conn, target)
    assert sqlite3.connect(target).execute("SELECT v FROM t").fetchone()[0] == 42
    assert not (tmp_path / "x.db.tmp").exists()


class ExplodingImporter(FakeImporter):
    def load(self, conn, report):
        raise RuntimeError("boum")


def test_exception_in_stage_still_writes_report_and_keeps_old_db(tmp_path):
    data = tmp_path / "data"
    data.mkdir()
    old = data / "test.game.db"
    old.write_bytes(b"ancienne base")
    report = Report()
    target = build_game(ExplodingImporter(), tmp_path / "pipeline", data, report)
    assert target is None
    assert old.read_bytes() == b"ancienne base"
    text = (data / "test.report.md").read_text(encoding="utf-8")
    assert "Échec du build" in text and "RuntimeError" in text


def test_exception_without_previous_db_writes_no_db(tmp_path):
    build_game(ExplodingImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    assert not (tmp_path / "data" / "test.game.db").exists()
    assert (tmp_path / "data" / "test.report.md").exists()


def test_write_atomic_permission_error_cleans_tmp_and_hints(tmp_path, monkeypatch):
    import os
    import pytest
    target = tmp_path / "x.db"
    target.write_bytes(b"ancien")
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE t (v)")

    def locked(src, dst):
        raise PermissionError("verrouillé")

    monkeypatch.setattr(os, "replace", locked)
    with pytest.raises(PermissionError, match="fermez l'application qui utilise la base"):
        write_atomic(conn, target)
    assert not (tmp_path / "x.db.tmp").exists()
    assert target.read_bytes() == b"ancien"


def test_build_cree_les_tables_de_deblocage(tmp_path):
    target = build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    conn = sqlite3.connect(target)
    assert conn.execute("SELECT COUNT(*) FROM quest_unlocks").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM star_unlocks").fetchone()[0] == 0


def test_deblocage_reference_inconnue_fait_echouer_le_build(tmp_path):
    rules = tmp_path / "pipeline" / "rules"
    rules.mkdir(parents=True)
    (rules / "test-unlocks.yaml").write_text(
        "conditions:\n  - {quest: 1, kind: other, label_fr: x, source: s, verified: true}\n", encoding="utf-8")
    report = Report()
    assert build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", report) is None
    assert "quête inconnue" in (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8")


def test_build_cree_les_tables_de_cantine(tmp_path):
    target = build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report())
    conn = sqlite3.connect(target)
    for table in ("felyne_skills", "food_ingredients", "food_combos", "food_rules", "food_labels"):
        assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0


def test_cantine_reference_inconnue_fait_echouer_le_build(tmp_path):
    rules = tmp_path / "pipeline" / "rules"
    rules.mkdir(parents=True)
    (rules / "test-cantine.yaml").write_text(
        "skills:\n  - {name_en: Felyne Nobody, name_fr: x, description_fr: x, source: s, verified: true}\n",
        encoding="utf-8")
    assert build_game(FakeImporter(), tmp_path / "pipeline", tmp_path / "data", Report()) is None
    assert "inconnu de la base GHS" in (tmp_path / "data" / "test.report.md").read_text(encoding="utf-8")
