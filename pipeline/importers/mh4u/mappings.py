"""Correspondances MH4U chargées depuis pipeline/mappings/mh4u.yaml."""
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

from pipeline.text import norm_key

_PART_STATE = re.compile(r"^(.*?)(?: \(([^)]+)\))?$")


def _code(label: str) -> str:
    return norm_key(label).replace(" ", "_")


@dataclass(frozen=True)
class WeaponType:
    code: str
    kiranico_en: str
    kiranico_fr: str
    name_fr: str


@dataclass(frozen=True)
class KiranicoMethod:
    code: str
    kind: str
    fr: str
    en: str


@dataclass
class Mh4uMappings:
    quest_ranks: dict[str, dict[str, list[int]]]
    part_atoms: dict[str, str]
    states: dict[str, dict[str, str]]
    conditions: dict[str, str]
    reward_types: dict[str, str]
    statuses: dict[str, dict[str, str]]
    gathering_kinds: dict[str, dict[str, str]]
    weapon_types: dict[str, WeaponType]
    vocabularies: dict[str, list[str]]
    kiranico_methods: dict[int, KiranicoMethod]
    ghs_sha1: str

    @classmethod
    def load(cls, path: Path) -> "Mh4uMappings":
        raw = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
        return cls(
            quest_ranks=raw["quest_ranks"],
            part_atoms=raw["part_atoms"],
            states=raw["states"],
            conditions=raw["conditions"],
            reward_types=raw["reward_types"],
            statuses=raw["statuses"],
            gathering_kinds=raw["gathering_kinds"],
            weapon_types={en: WeaponType(**v) for en, v in raw["weapon_types"].items()},
            vocabularies=raw["vocabularies"],
            kiranico_methods={int(k): KiranicoMethod(**v) for k, v in raw["kiranico_methods"].items()},
            ghs_sha1=raw["ghs_sha1"],
        )

    def method(self, method_id: int, label_fr: str) -> tuple[str, str, str, str] | None:
        """(code, famille, libellé FR, libellé EN) ; le libellé FR de Kiranico prime, sinon celui du YAML."""
        entry = self.kiranico_methods.get(method_id)
        if entry is None:
            return None
        return entry.code, entry.kind, (label_fr or "").strip() or entry.fr, entry.en

    def quest_rank(self, hub: str, stars: int) -> str:
        for rank, (low, high) in self.quest_ranks[hub].items():
            if low <= stars <= high:
                return rank
        raise ValueError(f"Aucun rang défini pour {hub} {stars}★")

    def condition(self, label_en: str) -> tuple[str, str | None]:
        return _code(label_en), self.conditions.get(label_en)

    def state(self, label_en: str) -> tuple[str, str | None, str | None]:
        entry = self.states.get(label_en)
        if entry is None:
            return _code(label_en), None, None
        return entry["code"], entry["fr"], entry["en"]

    def part(self, raw: str) -> tuple[str, str | None, str, str | None, str | None]:
        """'Head (Enraged)' → ('Head', 'Tête', 'enraged', 'Enragé', 'Enraged')."""
        match = _PART_STATE.match(raw.strip())
        part_en, state_en = match.group(1), match.group(2) or "Normal"
        atoms = [self.part_atoms.get(atom.strip()) for atom in part_en.split("/")]
        part_fr = None if None in atoms else " / ".join(atoms)
        state, state_fr, state_label_en = self.state(state_en)
        return part_en, part_fr, state, state_fr, state_label_en

    def status(self, label_en: str) -> tuple[str, str | None, str | None]:
        entry = self.statuses.get(label_en)
        if entry is None:
            return _code(label_en), None, None
        return entry["code"], entry["fr"], entry["en"]

    def gathering_area(self, area_en: str) -> str:
        match = re.fullmatch(r"Area (\d+)", area_en.strip())
        return f"Zone {match.group(1)}" if match else area_en.strip()
