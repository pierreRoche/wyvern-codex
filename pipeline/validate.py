"""Règles de validation : erreurs bloquantes et avertissements."""
import sqlite3

from pipeline.report import Report

DISPLAYED_TABLES = ("items", "locations", "monsters", "quests", "weapons", "skill_trees", "skills", "armor",
                    "decorations")
REQUIRED_LABELS = (  # (table, colonne obligatoire, colonne affichée dans le message)
    ("monster_hitzones", "part_fr", "part_en"),
    ("monster_hitzones", "state_fr", "state"),
    ("monster_drops", "condition_fr", "condition"),
    ("monster_status", "status_fr", "status"),
    ("monster_weakness", "state_fr", "state"),
    ("gathering_points", "kind_fr", "kind"),
)
ENGLISH_LABELS = (  # (table, colonne FR, colonne EN, colonne affichée dans le message)
    ("monster_hitzones", "state_fr", "state_en", "state"),
    ("monster_weakness", "state_fr", "state_en", "state"),
    ("monster_status", "status_fr", "status_en", "status"),
    ("monster_drops", "condition_fr", "condition_en", "condition"),
    ("gathering_points", "kind_fr", "kind_en", "kind"),
)
VOCABULARY_COLUMNS = (  # (table, colonne, vocabulaire)
    ("quests", "hub", "hub"), ("quests", "category", "category"), ("quests", "rank", "rank"),
    ("monster_drops", "rank", "rank"), ("monster_drops", "condition_kind", "condition_kind"),
    ("quest_monsters", "drop_rank", "rank"), ("quest_rewards", "slot", "slot"),
    ("gathering_points", "rank", "rank"), ("gathering_points", "kind", "gathering_kind"),
)
PERCENT_TABLES = ("monster_drops", "quest_rewards", "gathering_points")


def _foreign_keys(conn: sqlite3.Connection, report: Report) -> None:
    for table, rowid, parent, _ in conn.execute("PRAGMA foreign_key_check").fetchall():
        row = conn.execute(f"SELECT * FROM {table} WHERE rowid = ?", (rowid,)).fetchone()
        label = row[0] if row else f"rowid {rowid}"
        report.error(f"Référence orpheline : {table} {label} → {parent}")


def _names(conn: sqlite3.Connection, allowed: set[str], report: Report) -> None:
    for table in DISPLAYED_TABLES:
        for row_id, name_en in conn.execute(
            f"SELECT id, name_en FROM {table} WHERE COALESCE(TRIM(name_fr), '') = ''"
        ):
            if row_id not in allowed:
                report.error(f"Nom FR manquant : {table} {row_id} « {name_en} »")


def _labels(conn: sqlite3.Connection, report: Report) -> None:
    for table, column, shown in REQUIRED_LABELS:
        for (value,) in conn.execute(
            f"SELECT DISTINCT {shown} FROM {table} WHERE COALESCE(TRIM({column}), '') = ''"
        ):
            report.error(f"Libellé FR manquant : {table}.{column} pour « {value} » (à ajouter dans mappings)")


def _english_labels(conn: sqlite3.Connection, report: Report) -> None:
    for table, column_fr, column_en, shown in ENGLISH_LABELS:
        for (value,) in conn.execute(
            f"SELECT DISTINCT {shown} FROM {table} WHERE COALESCE(TRIM({column_fr}), '') != '' "
            f"AND COALESCE(TRIM({column_en}), '') = ''"
        ):
            report.warn(f"Libellé EN manquant : {table}.{column_en} pour « {value} »", "Anglais manquant")


def _vocabularies(conn: sqlite3.Connection, vocabularies: dict[str, list[str]], report: Report) -> None:
    for table, column, vocab in VOCABULARY_COLUMNS:
        allowed = vocabularies.get(vocab)
        if allowed is None:
            continue
        marks = ", ".join("?" for _ in allowed)
        rows = conn.execute(f'SELECT DISTINCT "{column}" FROM "{table}" WHERE "{column}" IS NOT NULL '
                            f'AND "{column}" NOT IN ({marks})', allowed)
        for (value,) in rows:
            report.error(f"Valeur hors vocabulaire « {value} » : {table}.{column} (attendu : {', '.join(allowed)})")


def _missing_drop_percentages(conn: sqlite3.Connection, report: Report) -> None:
    for (row_id,) in conn.execute("SELECT id FROM monster_drops WHERE percentage IS NULL"):
        report.error(f"Pourcentage manquant : monster_drops {row_id} (à corriger dans corrections)")


def _percentages(conn: sqlite3.Connection, report: Report) -> None:
    for table in PERCENT_TABLES:
        for row_id, percentage in conn.execute(
            f"SELECT id, percentage FROM {table} WHERE percentage < 0 OR percentage > 100"
        ):
            report.error(f"Pourcentage hors bornes : {table} {row_id} = {percentage}")


def _column_types(conn: sqlite3.Connection, report: Report) -> None:
    tables = [name for (name,) in conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
    for table in tables:
        for _, column, declared, *_ in conn.execute(f'PRAGMA table_info("{table}")').fetchall():
            if declared.upper() not in ("INTEGER", "REAL"):
                continue
            count, example = conn.execute(
                f'SELECT COUNT(*), MIN("{column}") FROM "{table}" WHERE typeof("{column}") NOT IN '
                "('integer', 'real', 'null')").fetchone()
            if count:
                report.error(f"Type invalide : {table}.{column} contient {count} valeur(s) non numérique(s) "
                             f"(ex. « {example} »)")


def _weapon_tree(conn: sqlite3.Connection, report: Report) -> None:
    parents = dict(conn.execute("SELECT id, parent_id FROM weapons"))
    in_reported_cycle: set[str] = set()
    for start in parents:
        if start in in_reported_cycle:
            continue
        path: list[str] = []
        current = start
        while current is not None:
            if current in path:
                cycle = path[path.index(current):]
                in_reported_cycle.update(cycle)
                report.error(f"Cycle dans l'arbre des armes : {' → '.join(cycle + [current])}")
                break
            path.append(current)
            current = parents.get(current)


def _drop_sums(conn: sqlite3.Connection, report: Report) -> None:
    rows = conn.execute(
        "SELECT monster_id, rank, condition, SUM(percentage) FROM monster_drops "
        "GROUP BY monster_id, rank, condition HAVING ABS(SUM(percentage) - 100) > 1"
    )
    for monster_id, rank, condition, total in rows:
        report.warn(f"Somme des % ≠ 100 : {monster_id} {rank} {condition} = {total}", "Sommes des tirages")


def _quests_without_reward(conn: sqlite3.Connection, report: Report) -> None:
    for quest_id, name_en in conn.execute(
            "SELECT id, name_en FROM quests WHERE id NOT IN (SELECT quest_id FROM quest_rewards) ORDER BY id"):
        report.warn(f"Quête sans récompense : {quest_id} « {name_en} »", "Quêtes sans récompense")


def _hunting_goals_without_monster(conn: sqlite3.Connection, report: Report) -> None:
    for quest_id, goal_en in conn.execute(
            "SELECT id, goal_en FROM quests WHERE (goal_en LIKE 'Hunt%' OR goal_en LIKE 'Slay%' "
            "OR goal_en LIKE 'Capture%') AND id NOT IN (SELECT quest_id FROM quest_monsters) ORDER BY id"):
        report.warn(f"Objectif de chasse sans monstre : {quest_id} « {goal_en} »", "Quêtes sans monstre")


def _trades(conn: sqlite3.Connection, report: Report) -> None:
    """L'appli ne suit qu'un niveau d'échange : un matériau donné ne doit pas être lui-même un matériau reçu."""
    for trade_id, offer in conn.execute(
            "SELECT id, offer_item_id FROM trades WHERE offer_item_id IN (SELECT item_id FROM trades) ORDER BY id"):
        report.error(f"Échange en chaîne : {trade_id} demande {offer}, lui-même reçu par échange")


def _untranslated(conn: sqlite3.Connection, report: Report) -> None:
    for table in DISPLAYED_TABLES:
        count, total = conn.execute(f"SELECT SUM(name_fr = name_en), COUNT(*) FROM {table}").fetchone()
        if total:
            report.note(f"{table} : {count or 0}/{total} noms FR identiques au nom anglais")


def validate(conn: sqlite3.Connection, allowed_missing_fr: set[str], report: Report,
             vocabularies: dict[str, list[str]] | None = None) -> None:
    _foreign_keys(conn, report)
    _names(conn, allowed_missing_fr, report)
    _labels(conn, report)
    _english_labels(conn, report)
    _vocabularies(conn, vocabularies or {}, report)
    _missing_drop_percentages(conn, report)
    _percentages(conn, report)
    _column_types(conn, report)
    _weapon_tree(conn, report)
    _trades(conn, report)
    _drop_sums(conn, report)
    _quests_without_reward(conn, report)
    _hunting_goals_without_monster(conn, report)
    _untranslated(conn, report)
