"""Contrat commun des importeurs (un par jeu)."""
import sqlite3
from typing import Protocol

from pipeline.report import Report


class Importer(Protocol):
    game: str

    def fetch(self) -> None:
        """Télécharge les sources brutes (réseau autorisé)."""

    def load(self, conn: sqlite3.Connection, report: Report) -> None:
        """Remplit la base (schéma commun déjà créé) depuis les sources locales."""

    def crosscheck(self, conn: sqlite3.Connection, report: Report) -> None:
        """Compare un échantillon de la base générée à une source secondaire."""

    def vocabularies(self) -> dict[str, list[str]]:
        """Valeurs autorisées par vocabulaire (hub, rank, slot…), contrôlées par la validation."""

    def source_versions(self) -> dict[str, str]:
        """Empreintes des sources, enregistrées dans meta.source_versions."""
