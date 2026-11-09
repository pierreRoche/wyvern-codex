"""Conversion des champs texte de la base GHS."""
from pipeline.text import norm_key


def to_int(value) -> int | None:
    if value is None:
        return None
    text = str(value).strip()
    if text in ("", "-"):
        return None
    return int(text)


def parse_affinity(value) -> tuple[int, int | None]:
    """'' → (0, None) ; '15' → (15, None) ; '-45/20' → (-45, 20) (affinité en frénésie)."""
    text = "" if value is None else str(value).strip()
    if not text:
        return 0, None
    if "/" in text:
        base, virus = text.split("/", 1)
        return int(base), int(virus)
    return int(text), None


def parse_sharpness(value) -> dict | None:
    """'r.o.y.g.b.w.p r.o.y.g.b.w.p' → {'base': [...7], 'plus1': [...7]}."""
    text = (value or "").strip()
    if not text:
        return None
    bars = [[int(n) for n in part.split(".")] for part in text.split()]
    return {"base": bars[0], "plus1": bars[1] if len(bars) > 1 else None}


def parse_elements(pairs) -> list[dict]:
    """pairs : itérable de (élément, valeur, éveil)."""
    out = []
    for element, value, awaken in pairs:
        if element:
            out.append({"type": norm_key(element).replace(" ", "_"), "value": to_int(value), "awaken": awaken})
    return out


def weapon_extra(fields: dict) -> dict:
    return {k: v for k, v in fields.items() if v not in (None, "")}
