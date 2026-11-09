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
