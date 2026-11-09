from pathlib import Path

import pytest

from pipeline.importers.mh4u.mappings import Mh4uMappings

PIPELINE_DIR = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def maps() -> Mh4uMappings:
    return Mh4uMappings.load(PIPELINE_DIR / "mappings" / "mh4u.yaml")
