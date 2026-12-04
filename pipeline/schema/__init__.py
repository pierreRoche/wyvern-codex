"""Schéma commun des bases de jeu (contrat entre le pipeline et l'appli)."""
import sqlite3
from pathlib import Path

SCHEMA_VERSION = 10

_DDL = Path(__file__).with_name("game_schema.sql")


def create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(_DDL.read_text(encoding="utf-8"))
