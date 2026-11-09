from pipeline.report import Report


def test_report_is_ok_without_errors():
    report = Report()
    report.warn("attention")
    report.note("info")
    assert report.ok


def test_report_not_ok_with_error():
    report = Report()
    report.error("cassé")
    assert not report.ok


def test_to_markdown_lists_all_sections_with_counts():
    report = Report()
    report.error("E1")
    report.warn("W1")
    report.warn("W2")
    md = report.to_markdown("Rapport test")
    assert md.startswith("# Rapport test")
    assert "## Erreurs (1)" in md and "- E1" in md
    assert "## Avertissements (2)" in md and "- W2" in md
    assert "## Notes (0)" in md
