"""alsem 2026-12-27: #if around a dataset modification, or around an item inside one, lowers in every configuration."""
from pathlib import Path

import pytest

from tools.config_oracle.tests import witness

CASES = sorted((Path(__file__).resolve().parents[2] / "alc_probe/cases/split-dataset-modifications").glob("*.al"))
GROUP = {"modify": "preproc_conditional_dataset", "add": "preproc_conditional_dataset",
         "mods_if_else": "preproc_conditional_dataset", "addlast_dataitem": "preproc_conditional_report",
         "add_column": "preproc_conditional_report"}


def test_cases_were_found():
    assert {p.stem for p in CASES} == set(GROUP)


@pytest.mark.parametrize("path", CASES, ids=lambda p: p.stem)
def test_group_passes_in_every_configuration(al_parser, path):
    src = path.read_bytes()
    witness.assert_produces(al_parser, src, GROUP[path.stem])
    witness.assert_all_pass(al_parser, src)


def test_emptied_modification_body_is_removed_only_by_its_rule(al_parser, monkeypatch):
    """Control: without the EMPTY_REMOVABLE entry the X=0 case is refused, not passed."""
    from tools.config_oracle.lowering import engine
    monkeypatch.setattr(engine, "EMPTY_REMOVABLE", set(engine.EMPTY_REMOVABLE) - {"dataset_mod_body"})
    src = next(p for p in CASES if p.stem == "addlast_dataitem").read_bytes()
    assert witness.verdicts(al_parser, src)["X=0"][0] == "cannot-validate"
