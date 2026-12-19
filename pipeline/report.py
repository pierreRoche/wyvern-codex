"""Rapport d'import : erreurs (bloquantes), avertissements, notes."""
from dataclasses import dataclass, field


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    warning_categories: list[str] = field(default_factory=list)

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str, category: str = "Divers") -> None:
        self.warnings.append(msg)
        self.warning_categories.append(category)

    def note(self, msg: str) -> None:
        self.notes.append(msg)

    def warnings_in(self, category: str) -> list[str]:
        """Avertissements d'une catégorie, dans l'ordre d'arrivée."""
        return [m for m, c in zip(self.warnings, self.warning_categories) if c == category]

    @property
    def ok(self) -> bool:
        return not self.errors

    def _warning_lines(self) -> list[str]:
        groups: dict[str, list[str]] = {}
        for msg, category in zip(self.warnings, self.warning_categories):
            groups.setdefault(category, []).append(msg)
        lines: list[str] = []
        for category, items in groups.items():
            lines += [f"### {category} ({len(items)})", ""] + [f"- {item}" for item in items] + [""]
        return lines

    def to_markdown(self, title: str) -> str:
        lines = [f"# {title}", "", f"## Erreurs ({len(self.errors)})", ""]
        lines += [f"- {e}" for e in self.errors] + [""]
        lines += [f"## Avertissements ({len(self.warnings)})", ""] + self._warning_lines()
        lines += [f"## Notes ({len(self.notes)})", ""] + [f"- {n}" for n in self.notes] + [""]
        return "\n".join(lines)
