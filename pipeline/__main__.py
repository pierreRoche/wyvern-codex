"""CLI : python -m pipeline fetch|build <jeu> [--offline] ; python -m pipeline build-fixture <chemin>"""
import argparse
import sys
from pathlib import Path

from pipeline.build import build_game
from pipeline.importers import IMPORTERS
from pipeline.kiranico.client import KiranicoClient
from pipeline.report import Report

ROOT = Path(__file__).resolve().parents[1]
PIPELINE_DIR = ROOT / "pipeline"
DATA_DIR = ROOT / "data"
# Types d'erreurs (consignés dans le rapport) indiquant des sources absentes.
MISSING_SOURCE_MARKERS = ("FileNotFoundError", "KiranicoCacheMiss")


def make_importer(game: str, offline: bool):
    client = KiranicoClient(PIPELINE_DIR / "sources" / game / "kiranico", offline=offline)
    return IMPORTERS[game](PIPELINE_DIR, client)


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    raw = sys.argv[1:] if argv is None else argv
    if raw[:1] == ["build-fixture"]:
        fixture_parser = argparse.ArgumentParser(prog="python -m pipeline build-fixture")
        fixture_parser.add_argument("path", type=Path)
        from pipeline.fixture_db import build_fixture_db

        build_fixture_db(fixture_parser.parse_args(raw[1:]).path)
        return 0
    parser = argparse.ArgumentParser(prog="python -m pipeline")
    parser.add_argument("command", choices=["fetch", "build"])
    parser.add_argument("game", choices=sorted(IMPORTERS))
    parser.add_argument("--offline", action="store_true", help="échoue si une page Kiranico n'est pas en cache")
    args = parser.parse_args(argv)
    try:
        importer = make_importer(args.game, args.offline)
        if args.command == "fetch":
            importer.fetch()
            print("Sources téléchargées.")
            return 0
    except Exception as exc:
        print(f"Erreur : {type(exc).__name__}: {exc}")
        return 1

    report = Report()
    target = build_game(importer, PIPELINE_DIR, DATA_DIR, report)
    print(f"{len(report.errors)} erreur(s), {len(report.warnings)} avertissement(s). "
          f"Rapport : {DATA_DIR / (args.game + '.report.md')}")
    if target is None:
        for error in report.errors[:20]:
            print(f"  - {error}")
        if any(marker in error for error in report.errors for marker in MISSING_SOURCE_MARKERS):
            print(f"Sources manquantes : lancer « python -m pipeline fetch {args.game} ».")
        return 1
    print(f"Base générée : {target}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
