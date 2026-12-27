"""alsem 2026-12-27: #if around the name, number and name, or extends clause of one object header lowers everywhere."""
from pathlib import Path

import pytest

from tools.config_oracle.tests import witness

# The open_*.al programs are preproc_split_declaration, which has no lowering handler (fixture-classes.tsv).
CASES = sorted(p for p in (Path(__file__).resolve().parents[2] / "alc_probe/cases/split-header-parts").glob("*.al")
               if not p.stem.startswith("open_"))
GROUP = {"id_name": "preproc_conditional_object_id_name", "extends": "preproc_conditional_base_clause",
         "name": "preproc_conditional_object_name"}


def test_cases_were_found():
    assert len(CASES) == 9


@pytest.mark.parametrize("path", CASES, ids=lambda p: p.stem)
def test_header_part_passes_in_every_configuration(al_parser, path):
    src = path.read_bytes()
    witness.assert_produces(al_parser, src, next(k for p, k in GROUP.items() if path.stem.startswith(p)))
    witness.assert_all_pass(al_parser, src)
