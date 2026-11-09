from pipeline.text import clean_text, decode_mixed, norm_key


def test_decode_mixed_handles_utf8():
    assert decode_mixed("Éclat Rathalos".encode("utf-8")) == "Éclat Rathalos"


def test_decode_mixed_falls_back_to_cp1252_for_invalid_bytes():
    assert decode_mixed(b"Cl\xe9 caf\xc3\xa9") == "Clé café"


def test_clean_text_unescapes_entities_and_collapses_spaces():
    assert clean_text("  Le&ccedil;on :\n &Eacute;p&eacute;e  ") == "Leçon : Épée"


def test_norm_key_lowercases_strips_accents_and_punctuation():
    assert norm_key("Sword & Shield") == "sword shield"
    assert norm_key("Épée longue") == "epee longue"
    assert norm_key("Defender's Blade") == "defender s blade"


def test_norm_key_keeps_plus_signs():
    assert norm_key("Rathalos Scale+") == "rathalos scale+"
    assert norm_key("Rathalos Scale+") != norm_key("Rathalos Scale")
