"""Cantine MH4U : copie des tables GHS felyne_skills, ingredients et food_combos (noms anglais).
Les noms français, libellés et règles sont ajoutés ensuite par pipeline/canteen.py (pipeline/rules/mh4u-cantine.yaml)."""
import sqlite3

from pipeline.report import Report

GAME = "mh4u"
GHS_TABLES = ("felyne_skills", "food_combos", "ingredients")


def _sid(kind: str, n: int) -> str:
    return f"{GAME}:{kind}:{n}"


def load_canteen_ghs(ghs: sqlite3.Connection, out: sqlite3.Connection, report: Report) -> None:
    tables = {row[0] for row in ghs.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    missing = [t for t in GHS_TABLES if t not in tables]
    if missing:
        report.error(f"Cantine : tables GHS absentes : {', '.join(missing)}")
        return
    for _id, name, description in ghs.execute("SELECT _id, skill_name, description FROM felyne_skills ORDER BY _id"):
        out.execute("INSERT INTO felyne_skills (id, name_fr, name_en, description_fr, description_en) "
                    "VALUES (?1, ?2, ?2, NULL, ?3)", (_sid("felyne_skill", _id), name, description or None))
    for _id, category, name, level, quest in ghs.execute(
            "SELECT _id, ingredient, name, level, quest_id FROM ingredients ORDER BY _id"):
        if category is None:
            report.error(f"Cantine : ingrédient GHS {_id} « {name} » sans catégorie")
            continue
        if level is None:
            report.error(f"Cantine : ingrédient GHS {_id} « {name} » sans niveau")
            continue
        out.execute("INSERT INTO food_ingredients (id, category, name_fr, name_en, level, unlock_quest_id) "
                    "VALUES (?1, ?2, ?3, ?3, ?4, ?5)",
                    (_sid("food_ingredient", _id), category, name, level, _sid("quest", quest) if quest else None))
    for _id, cat1, cat2, cooking, bonus, *skills in ghs.execute(
            "SELECT _id, ingredient1, ingredient2, cooked, bonus, skill1_id, skill2_id, skill3_id "
            "FROM food_combos ORDER BY _id"):
        out.execute("INSERT INTO food_combos (id, category1, category2, cooking, bonus, skill1_id, skill2_id, skill3_id) "
                    "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                    (_sid("food_combo", _id), cat1, cat2, cooking, bonus,
                     *(_sid("felyne_skill", s) if s else None for s in skills)))
