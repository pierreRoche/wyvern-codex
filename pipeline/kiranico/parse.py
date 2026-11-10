"""Extraction de données depuis les pages HTML de Kiranico."""
import json
import re
from dataclasses import dataclass

from pipeline.text import clean_text

_JS_VARS = re.compile(r"js_vars\s*=\s*(\{.*?\});\s*</script>", re.S)
_QUEST = re.compile(
    r'href="https://kiranico\.com/fr/mh4u/qu%C3%AAte/([a-z]+)/(\d+)/[^"]+">([^<]+)</a>'
    r".*?<small>([^<]*)</small>",
    re.S,
)


@dataclass(frozen=True)
class QuestRow:
    hub_slug: str
    stars: int
    name: str | None
    goal: str | None


def parse_js_vars(html: str) -> dict:
    match = _JS_VARS.search(html)
    if match is None:
        raise ValueError("js_vars introuvable dans la page")
    return json.loads(match.group(1))


def _value_or_none(text: str) -> str | None:
    cleaned = clean_text(text)
    return None if cleaned in ("", "#N/A") else cleaned


def parse_quest_list(html: str) -> list[QuestRow]:
    return [
        QuestRow(hub, int(stars), _value_or_none(name), _value_or_none(goal))
        for hub, stars, name, goal in _QUEST.findall(html)
    ]


def parse_link_list(html: str, section: str) -> list[tuple[str, str]]:
    """Liens « .../mh4u/<section>/<slug> » dans l'ordre du document."""
    pattern = re.compile(
        r'href="https://kiranico\.com/(?:index\.php/)?(?:fr|en)/mh4u/'
        + re.escape(section)
        + r'/([^"/]+)"[^>]*>([^<]+)<'
    )
    return [(slug, clean_text(text)) for slug, text in pattern.findall(html)]


_QUEST_PATH = re.compile(r'href="https://kiranico\.com(/fr/mh4u/qu%C3%AAte/([a-z]+)/(\d+)/[^"]+)"')


def parse_quest_paths(html: str) -> list[tuple[str, int, str]]:
    return [(hub, int(stars), path) for path, hub, stars in _QUEST_PATH.findall(html)]
