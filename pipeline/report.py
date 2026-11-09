"""Rapport d'import : erreurs (bloquantes), avertissements, notes."""
from dataclasses import dataclass, field


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def error(self, msg: str) -> None:
        self.errors.append(msg)

    def warn(self, msg: str) -> None:
        self.warnings.append(msg)

    def note(self, msg: str) -> None:
        self.notes.append(msg)

    @property
    def ok(self) -> bool:
        return not self.errors

    def to_markdown(self, title: str) -> str:
        lines = [f"# {title}", ""]
        for heading, items in (
            ("Erreurs", self.errors),
            ("Avertissements", self.warnings),
            ("Notes", self.notes),
        ):
            lines.append(f"## {heading} ({len(items)})")
            lines.append("")
            lines.extend(f"- {item}" for item in items)
            lines.append("")
        return "\n".join(lines)
