"""The description of each of the nine rules, as the rule window prints it.

One text per rule, the same in every copy of the rule (a manifest file, or the concordia
generator's config). A value of the case never stands in it: the numbers are in the decision.
Run alone: python -m pytest tests/test_rule_standing_text.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from generators.concordia.scenarios import SCENARIOS
from tests._left_out import require_files

SCENARIO_DIR = Path(__file__).resolve().parents[1] / "scenarios"
# The manifest the public copy leaves out: a test that reads it skips when it is absent.
LEFT_OUT = ("card-fraud-concordia.scenario.json",)

DESCRIPTIONS = {
    "impossible-travel": (
        "The card was used in person in two places too far apart to travel between in that time."
    ),
    "card-testing": (
        "Several small online charges were made within minutes. Stolen card numbers are often "
        "tested this way."
    ),
    "skimmer-signature": (
        "A chip card was swiped by its magnetic stripe several times in a row. A copied card has "
        "no working chip, so it can only be swiped."
    ),
    "common-point-of-purchase": (
        "Many cards used at this terminal were later swiped by their magnetic stripe several "
        "times in a row. Copied cards are used this way."
    ),
    "ml-card-anomaly": (
        "A model trained on past fraud gave this transaction one of its highest scores. A high "
        "score alone is no proof of fraud."
    ),
    "key-after-new-device": (
        "An API key was created minutes after a login from a new device on a data-center network. "
        "Admins usually log in from devices they have used before."
    ),
    "spend-burst": (
        "An API key spent many times what this organisation's keys usually spend in an hour, "
        "several hours in a row. That can be a planned job or a stolen key."
    ),
    "account-takeover": (
        "Someone logged in from a device that was new to this account. A thief can do that with a "
        "stolen password and a stolen 2FA code."
    ),
    "compromise-velocity": (
        "Account details were changed more than once in a short time. After a takeover, contact "
        "details are often changed first."
    ),
}

# Every copy of a rule. A source ending in .scenario.json is a manifest under backend/scenarios;
# "generator:<scenario>" is a ScenarioConfig of generators/concordia/scenarios.py.
COPIES = [
    ("card-fraud.scenario.json", "impossible-travel"),
    ("card-fraud.scenario.json", "card-testing"),
    ("card-fraud.scenario.json", "skimmer-signature"),
    ("card-fraud.scenario.json", "common-point-of-purchase"),
    ("card-fraud.scenario.json", "ml-card-anomaly"),
    ("platform-access.scenario.json", "key-after-new-device"),
    ("platform-access.scenario.json", "spend-burst"),
    ("priya-ato.scenario.json", "account-takeover"),
    ("priya-ato.scenario.json", "compromise-velocity"),
    ("card-fraud-concordia.scenario.json", "impossible-travel"),
    ("generator:card-fraud", "impossible-travel"),
    ("generator:priya-ato", "account-takeover"),
    ("generator:priya-ato", "compromise-velocity"),
]

_JARGON = re.compile(
    r"authori[sz]ation|card-not-present|fallback|fingerprint|detector|exculpatory"
    r"|\b(?:a|an|the|its|this|that|one)\s+(?:[\w-]+\s+)?tells?\b",  # "tell" as a noun
    re.IGNORECASE,
)


def _rules_of(source: str) -> list[dict]:
    if source.startswith("generator:"):
        return SCENARIOS[source.removeprefix("generator:")].rules
    manifest = json.loads((SCENARIO_DIR / source).read_text(encoding="utf-8"))
    return manifest["rules"]


_IDS = [f"{s.removesuffix('.scenario.json')}:{r}" for s, r in COPIES]


@pytest.mark.parametrize(("source", "rule_id"), COPIES, ids=_IDS)
def test_each_copy_of_a_rule_prints_its_description(source, rule_id):
    if source in LEFT_OUT:
        require_files(SCENARIO_DIR / source)
    (rule,) = [r for r in _rules_of(source) if r["id"] == rule_id]
    assert rule["sop"] == {"what": DESCRIPTIONS[rule_id]}


def test_no_copy_of_a_rule_escapes_the_table():
    """A new manifest or rule with a standing text must be added to COPIES."""
    require_files(
        *(SCENARIO_DIR / name for name in LEFT_OUT),
        why="the table lists their rules, so it cannot be matched against the manifests left",
    )
    found = set()
    for path in sorted(SCENARIO_DIR.glob("*.scenario.json")):
        for rule in json.loads(path.read_text(encoding="utf-8")).get("rules", []):
            if "sop" in rule:
                found.add((path.name, rule["id"]))
    for name, cfg in SCENARIOS.items():
        found |= {(f"generator:{name}", r["id"]) for r in cfg.rules if "sop" in r}
    assert found == set(COPIES)
    assert {rule_id for _, rule_id in COPIES} == set(DESCRIPTIONS)


@pytest.mark.parametrize("rule_id", DESCRIPTIONS)
def test_each_description_is_short_plain_and_free_of_case_values(rule_id):
    text = DESCRIPTIONS[rule_id]
    assert not re.search(r"\d", text.replace("2FA", "")), "a value of the case in the fixed text"
    assert len(text.split()) <= 30
    assert not _JARGON.search(text)


def test_the_jargon_check_finds_tell_as_a_noun_and_not_as_a_verb():
    assert _JARGON.search("the counterfeit tell")
    assert _JARGON.search("Card-not-present Authorizations")
    assert not _JARGON.search("Logs tell an investigator when.")
