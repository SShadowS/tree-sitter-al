"""alsem 2026-12-27: the base of an extension chosen by #if lowers in every configuration."""
from pathlib import Path

import pytest

from tools.config_oracle.tests import witness

CASES = sorted((Path(__file__).resolve().parents[2] / "alc_probe/cases/split-extension-header").glob("base_*.al"))


def test_cases_were_found():
    assert len(CASES) == 4


@pytest.mark.parametrize("path", CASES, ids=lambda p: p.stem)
def test_conditional_base_passes_in_every_configuration(al_parser, path):
    src = path.read_bytes()
    witness.assert_produces(al_parser, src, "preproc_conditional_base_object")
    witness.assert_all_pass(al_parser, src)


def test_wrong_arm_is_caught(al_parser, monkeypatch):
    """Mutation control: the lowering takes the unselected arm."""
    from tools.config_oracle.lowering import select
    orig = select.chosen_arm

    def swapped(node, arms, ctx):
        got = orig(node, arms, ctx)
        if node.kind != "preproc_conditional_base_object":
            return got
        return next(d.start for d, _ in arms if d.start != got)
    monkeypatch.setattr(select, "chosen_arm", swapped)
    src = next(p for p in CASES if p.stem == "base_if_else").read_bytes()
    assert all(s != "pass" for s, _ in witness.verdicts(al_parser, src).values())
