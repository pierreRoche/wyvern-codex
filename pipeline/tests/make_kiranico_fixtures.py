"""Régénère les fixtures Kiranico raccourcies depuis le cache local (python -m pipeline.tests.make_kiranico_fixtures)."""
import json
import re
from pathlib import Path

from pipeline.kiranico.client import KiranicoClient
from pipeline.kiranico.parse import parse_js_vars

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).parent / "fixtures" / "kiranico"


def _page(js_vars: dict) -> str:
    return f"<html><body><script>var js_vars = {json.dumps(js_vars, ensure_ascii=False)};</script></body></html>"


def main() -> None:
    client = KiranicoClient(ROOT / "pipeline" / "sources" / "mh4u" / "kiranico", offline=True)
    OUT.mkdir(parents=True, exist_ok=True)
    quests = client.get("/fr/mh4u/qu%C3%AAte")
    start = quests.index('<h2>Caravane</h2>')
    rows = re.findall(r"<tr>.*?</tr>", quests[start:], re.S)[:6]
    (OUT / "quest_list_excerpt.html").write_text(
        "<html><body><h2>Caravane</h2><table>" + "".join(rows) + "</table></body></html>", encoding="utf-8")
    weapons = parse_js_vars(client.get("/fr/mh4u/arme/voltohache"))["weapons"][:3]
    (OUT / "weapon_chargeblade_fr.html").write_text(_page({"weapons": weapons}), encoding="utf-8")
    monster = parse_js_vars(client.get("/fr/mh4u/monstre/rathalos"))["monster"]
    keep = {k: monster[k] for k in ("id", "local_name", "monsterbodyparts", "items")}
    (OUT / "monster_rathalos_fr.html").write_text(_page({"monster": keep}), encoding="utf-8")


if __name__ == "__main__":
    main()
