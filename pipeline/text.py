"""Utilitaires texte : décodage robuste, nettoyage HTML, clés de comparaison."""
import codecs
import html
import re
import unicodedata


def _cp1252_fallback(err: UnicodeDecodeError) -> tuple[str, int]:
    chunk = err.object[err.start:err.end]
    return chunk.decode("cp1252", errors="replace"), err.end


codecs.register_error("cp1252_fallback", _cp1252_fallback)


def decode_mixed(data: bytes) -> str:
    """Décode de l'UTF-8 ; les octets invalides sont relus en cp1252."""
    return data.decode("utf-8", errors="cp1252_fallback")


def clean_text(s: str) -> str:
    """Décode les entités HTML et normalise les espaces."""
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def norm_key(s: str) -> str:
    """Clé de comparaison : minuscules, sans accents, ponctuation → espace ('+' conservé)."""
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    s = re.sub(r"[^a-z0-9+]+", " ", s.lower())
    return s.strip()
