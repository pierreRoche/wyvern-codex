import hashlib
import pytest

from pipeline.__main__ import main
from pipeline.importers import IMPORTERS


def test_mh4u_is_registered():
    assert "mh4u" in IMPORTERS


def test_unknown_game_is_rejected():
    with pytest.raises(SystemExit):
        main(["build", "mhfu"])


def test_build_without_sources_fails_cleanly(tmp_path, monkeypatch, capsys):
    import pipeline.__main__ as cli
    monkeypatch.setattr(cli, "PIPELINE_DIR", tmp_path / "pipeline")
    monkeypatch.setattr(cli, "DATA_DIR", tmp_path / "data")
    (tmp_path / "pipeline" / "mappings").mkdir(parents=True)
    (tmp_path / "pipeline" / "mappings" / "mh4u.yaml").write_text(
        (cli.ROOT / "pipeline" / "mappings" / "mh4u.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    assert main(["build", "mh4u", "--offline"]) == 1
    assert "fetch mh4u" in capsys.readouterr().out


def _patch_dirs(tmp_path, monkeypatch, with_mappings=True):
    import pipeline.__main__ as cli
    monkeypatch.setattr(cli, "PIPELINE_DIR", tmp_path / "pipeline")
    monkeypatch.setattr(cli, "DATA_DIR", tmp_path / "data")
    (tmp_path / "pipeline" / "mappings").mkdir(parents=True)
    if with_mappings:
        (tmp_path / "pipeline" / "mappings" / "mh4u.yaml").write_text(
            (cli.ROOT / "pipeline" / "mappings" / "mh4u.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    return cli


def test_offline_cache_miss_is_reported_cleanly(tmp_path, monkeypatch, capsys):
    from pipeline.importers.mh4u import importer as imp
    from pipeline.kiranico.client import KiranicoCacheMiss
    cli = _patch_dirs(tmp_path, monkeypatch)
    sources = tmp_path / "pipeline" / "sources" / "mh4u"
    sources.mkdir(parents=True)
    (sources / "mh4u.db").write_bytes(b"")

    def miss(*args, **kwargs):
        raise KiranicoCacheMiss("page absente du cache")

    monkeypatch.setattr(imp, "collect_fr_names", miss)
    original_load = imp.Mh4uMappings.load.__func__

    def load_with_empty_db_sha1(cls, path):
        maps = original_load(cls, path)
        maps.ghs_sha1 = hashlib.sha1(b"").hexdigest()
        return maps

    monkeypatch.setattr(imp.Mh4uMappings, "load", classmethod(load_with_empty_db_sha1))
    assert cli.main(["build", "mh4u", "--offline"]) == 1
    out = capsys.readouterr().out
    assert "KiranicoCacheMiss" in out
    assert "python -m pipeline fetch mh4u" in out


def test_missing_mappings_fails_cleanly(tmp_path, monkeypatch, capsys):
    cli = _patch_dirs(tmp_path, monkeypatch, with_mappings=False)
    assert cli.main(["build", "mh4u", "--offline"]) == 1
    assert "Erreur" in capsys.readouterr().out
