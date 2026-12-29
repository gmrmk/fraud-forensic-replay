"""The manifest keys the match list and the path rows read: the root key `matches`, which says
which field names who holds a value, and the node keys `country` and `city`, which name the fields
that hold a row's country and its city. The app reads them through a checker, so a wrong name would
not fail there: a match head would show its number alone, a path row no countries and a stop no
city. This file fails instead."""

from __future__ import annotations

import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

import main
import scenario_registry as sr
from db import PROJECT_ROOT
from export_static import export
from generators.concordia.manifest import build_manifest
from generators.concordia.scenarios import SCENARIOS as GENERATED
from static_keys import static_path
from tests._left_out import require_files
from tests.test_platform_manifest import _served_rows

SCENARIOS = PROJECT_ROOT / "backend" / "scenarios"
RAW = {
    p.name.removesuffix(".scenario.json"): json.loads(p.read_text(encoding="utf-8"))
    for p in sorted(SCENARIOS.glob("*.scenario.json"))
}
# The one manifest the public copy leaves out.
LEFT_OUT = "card-fraud-concordia"

_ONE_MANY = {
    "card_id": ("card", "cards"),
    "account_id": ("account", "accounts"),
    "org_id": ("organisation", "organisations"),
    "principal_id": ("key", "keys"),
    "seat_id": ("seat", "seats"),
    "credential_id": ("key", "keys"),
    "workspace_id": ("workspace", "workspaces"),
}


def _nouns(holders: list[str], own: list[str]) -> dict:
    return {
        "holders": [{"field": f, "one": _ONE_MANY[f][0], "many": _ONE_MANY[f][1]} for f in holders],
        "own": own,
    }


_BANK = _nouns(["card_id", "account_id"], ["card_id", "account_id", "session_id"])
MATCHES = {
    "card-fraud": _BANK,
    "priya-ato": _BANK,
    "card-fraud-concordia": _BANK,
    "platform-access": _nouns(["org_id"], ["org_id", "seat_id", "credential_id", "session_id"]),
    "key-many-networks": _nouns(["principal_id", "seat_id"], ["principal_id", "seat_id", "org_id"]),
    "agent-runs-shared-key": _nouns(
        ["credential_id", "workspace_id"], ["credential_id", "workspace_id", "org_id", "run_id"]
    ),
    "seats-two-networks": _nouns(["seat_id"], ["seat_id", "org_id"]),
    "seat-failed-signins": _nouns(["seat_id"], ["seat_id", "org_id"]),
    "volume-step": _nouns(["workspace_id"], ["workspace_id", "org_id"]),
}

_MERCHANT, _IP = "merchant_country", "ip_country"
COUNTRY = {
    "card-fraud": {"auth": _MERCHANT, "fraud": _MERCHANT, "login": _IP},
    "priya-ato": {"auth": _MERCHANT, "login": _IP},
    "card-fraud-concordia": {"auth": _MERCHANT, "fraud": _MERCHANT, "login": _IP},
    "platform-access": {"console_signin": _IP},
    "key-many-networks": {"network_seen": "country", "signin": "country"},
    "agent-runs-shared-key": {"key_reach": "country"},
    "seats-two-networks": {"signin": "country"},
    "seat-failed-signins": {"signin": "country"},
    "volume-step": {},
}

# The console logins of platform-access hold no city.
CITY = {
    "key-many-networks": {"network_seen": "city", "signin": "city"},
    "agent-runs-shared-key": {"key_reach": "city"},
    "seats-two-networks": {"signin": "city"},
    "seat-failed-signins": {"signin": "city"},
}

# Every field named in `fields` is offered in the Group menu, so the words for holders stay out.
FIELDS = {
    "card-fraud": {"merchant_name"},
    "priya-ato": {"merchant_name"},
    "card-fraud-concordia": set(),
    "platform-access": {"org_id", "credential_id", "ip_asn"},
    "key-many-networks": {"principal_id", "network_id"},
    "agent-runs-shared-key": {"credential_id", "workspace_id"},
    "seats-two-networks": {"seat_id", "network_id"},
    "seat-failed-signins": {"seat_id", "network_id"},
    "volume-step": {"workspace_id"},
}


def _countries(manifest: dict) -> dict[str, str]:
    return {n["kind"]: n["country"] for n in manifest["nodes"] if "country" in n}


def _cities(manifest: dict) -> dict[str, str]:
    return {n["kind"]: n["city"] for n in manifest["nodes"] if "city" in n}


def _query_columns(raw: dict, kind: str) -> set[str]:
    query = next(n["query"] for n in raw["nodes"] if n["kind"] == kind)
    # Read only: a pack database stays byte for byte as it is.
    conn = sqlite3.connect((PROJECT_ROOT / raw["db"]).as_uri() + "?mode=ro", uri=True)
    try:
        return {column[0] for column in conn.execute(query).description}
    finally:
        conn.close()


@pytest.fixture
def client():
    sr.init_registry(SCENARIOS, base_dir=PROJECT_ROOT, default_id="card-fraud")
    try:
        yield TestClient(main.app)
    finally:
        sr.init_registry(SCENARIOS, base_dir=PROJECT_ROOT, default_id="card-fraud")


def test_every_story_stands_in_the_tables_of_this_file():
    assert set(RAW) <= set(MATCHES)
    assert set(MATCHES) - set(RAW) <= {LEFT_OUT}


@pytest.mark.parametrize("story", RAW)
def test_the_story_declares_its_holders_and_its_own_fields(story):
    assert RAW[story].get("matches") == MATCHES[story]


@pytest.mark.parametrize("story", RAW)
def test_the_kinds_with_a_country_name_its_field(story):
    assert _countries(RAW[story]) == COUNTRY[story]
    assert _cities(RAW[story]) == CITY.get(story, {})


@pytest.mark.parametrize("story", RAW)
def test_every_named_field_is_in_the_rows_the_story_serves(client, story):
    raw = RAW[story]
    served = _served_rows(client, raw)
    columns = {key for rows in served.values() for row in rows for key in row}
    # The generated card pack holds no sign-in, so there the names of that kind's columns stand
    # for its rows. Any other kind without rows fails below.
    empty = [k for k, rows in served.items() if not rows and (story, k) == (LEFT_OUT, "login")]
    columns_of_empty = {k: _query_columns(raw, k) for k in empty}
    columns.update(*columns_of_empty.values())
    named = [h["field"] for h in raw["matches"]["holders"]] + raw["matches"]["own"]
    assert [f for f in named if f not in columns] == []
    for kind, field in _countries(raw).items():
        if kind in columns_of_empty:
            assert field in columns_of_empty[kind], (kind, field)
            continue
        assert served[kind], f"{kind} serves no row"
        assert all(field in row for row in served[kind]), (kind, field)
    for kind, field in _cities(raw).items():
        assert all(row.get(field) for row in served[kind]), (kind, field)


@pytest.mark.parametrize("story", RAW)
def test_no_entry_was_added_to_fields(story):
    assert set(RAW[story].get("fields", {})) == FIELDS[story]


def test_a_principal_row_is_never_counted_as_a_key_for_a_seat_id():
    """In this story the rows of kind `principal` keep seat ids under `principal_id` too, and
    `principal_id` stands first among the holders. That never shows: every field of theirs that
    can be matched belongs to one holder, so its head counts no holders."""
    raw = RAW["key-many-networks"]
    node = next(n for n in raw["nodes"] if n["kind"] == "principal")
    assert set(node["pivotable"]) <= set(raw["matches"]["own"])


def test_the_route_and_the_static_export_serve_both_keys(client, tmp_path):
    export(tmp_path / "out", list(RAW), "card-fraud")
    for story, raw in RAW.items():
        assert client.post("/api/scenario/select", json={"id": story}).status_code == 200
        exported = tmp_path / "out" / story / static_path("/api/scenario")
        for served in (
            client.get("/api/scenario").json(),
            json.loads(exported.read_text(encoding="utf-8")),
        ):
            assert served["matches"] == MATCHES[story], story
            assert _countries(served) == COUNTRY[story], story


@pytest.mark.parametrize("cfg", GENERATED.values(), ids=[c.id for c in GENERATED.values()])
def test_the_generator_writes_the_two_keys_the_file_holds(cfg):
    """Only the two keys are compared: the files differ from a fresh build in other places."""
    if cfg.id == LEFT_OUT:
        require_files(SCENARIOS / f"{cfg.id}.scenario.json")
    built = build_manifest(RAW[cfg.id]["db"], cfg)
    assert built["matches"] == RAW[cfg.id]["matches"]
    assert _countries(built) == _countries(RAW[cfg.id])
