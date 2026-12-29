"""A request reads one story from start to end, whatever is switched while it runs."""

from __future__ import annotations

import contextvars
import json
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import db
import main
import scenario_registry as sr

_ROOT = Path(__file__).resolve().parents[2]
_STORIES = ("card-fraud", "priya-ato")


def _default_registry() -> None:
    sr.init_registry(_ROOT / "backend" / "scenarios", base_dir=_ROOT, default_id="card-fraud")


@pytest.fixture(autouse=True)
def registry():
    if not (_ROOT / "data" / "priya-ato.db").exists():
        pytest.skip("data/priya-ato.db is not built")
    _default_registry()
    yield
    _default_registry()


@pytest.mark.parametrize("start, other", [_STORIES, _STORIES[::-1]])
@pytest.mark.parametrize(
    "url",
    [
        "/api/decisions",
        "/api/transactions",
        "/api/logins",
        "/api/account_events",
        "/api/transfers",
        "/api/entities?kind=auth",
    ],
)
def test_a_switch_during_a_request_does_not_mix_two_stories(monkeypatch, url, start, other) -> None:
    client = TestClient(main.app, raise_server_exceptions=False)
    sr.set_active(start)
    quiet = client.get(url)
    assert quiet.status_code == 200

    switched: list[str] = []

    def switch_then_connect():
        sr.set_active(other)  # lands after the handler read the manifest
        switched.append(other)
        return db.connect()

    monkeypatch.setattr(main, "connect", switch_then_connect)
    during = client.get(url)

    assert switched, "the route did not open the database, so nothing was tried"
    assert (during.status_code, during.json()) == (200, quiet.json())


@pytest.mark.parametrize("start, other", [_STORIES, _STORIES[::-1]])
def test_a_switch_right_after_the_pin_changes_nothing(monkeypatch, start, other) -> None:
    client = TestClient(main.app, raise_server_exceptions=False)
    sr.set_active(start)
    quiet = client.get("/api/decisions").json()
    pin = sr.pin

    def pin_then_switch(named: str | None = None) -> None:
        pin(named)
        sr.set_active(other)  # lands before the handler reads the manifest

    monkeypatch.setattr(sr, "pin", pin_then_switch)
    during = client.get("/api/decisions").json()
    monkeypatch.undo()
    assert client.get("/api/decisions").json() != quiet, "the two stories answer alike here"
    assert during == quiet


def test_the_next_request_on_a_client_reads_the_new_story() -> None:
    def two_requests() -> None:
        # A server can hand the next request on a kept-open connection the context of the one
        # before, so this context already holds a pin of the first story.
        sr.pin()
        with TestClient(main.app) as client:
            assert client.get("/api/health").json()["scenario"] == "card-fraud"
            first = client.get("/api/transactions").json()
            assert client.post("/api/scenario/select", json={"id": "priya-ato"}).status_code == 200
            assert client.get("/api/health").json()["scenario"] == "priya-ato"
            assert client.get("/api/transactions").json() != first

    contextvars.copy_context().run(two_requests)


_BANK_READS = ("/api/account?", "/api/transactions?card_id=card-marcus-visa-001&")


def test_a_read_that_names_the_card_story_answers_from_it_while_another_is_open() -> None:
    client = TestClient(main.app, raise_server_exceptions=False)
    quiet = [client.get(url).json() for url in _BANK_READS]
    sr.set_active("priya-ato")

    named = [client.get(f"{url}scenario=card-fraud") for url in _BANK_READS]

    assert [(r.status_code, r.json()) for r in named] == [(200, body) for body in quiet]
    account, swipes = (r.json() for r in named)
    assert account["customer"]["name"] == "Marcus Chen"
    assert swipes and {t["card_id"] for t in swipes} == {account["card_id"]}
    # The investigator names no story and keeps the open one.
    assert client.get("/api/account").status_code == 404
    open_rows = client.get("/api/transactions").json()
    assert open_rows and account["card_id"] not in {t["card_id"] for t in open_rows}


@pytest.mark.parametrize("name", ["no-such-story", "", "../../data/replay"])
def test_a_story_that_is_not_known_is_refused(name) -> None:
    response = TestClient(main.app).get("/api/transactions", params={"scenario": name})

    assert (response.status_code, response.json()) == (404, {"detail": "unknown scenario"})
    assert response.headers["x-content-type-options"] == "nosniff"


def test_the_notes_routes_keep_their_own_refusal_of_a_story() -> None:
    client = TestClient(main.app, base_url="http://localhost")

    response = client.get("/api/notes?scenario=no-such-story")

    assert (response.status_code, response.json()["detail"]["code"]) == (400, "bad_scenario")


@pytest.mark.parametrize("state", ["missing", "not complete"])
def test_a_named_story_that_cannot_be_read_answers_as_the_open_one_would(tmp_path, state) -> None:
    scenarios = tmp_path / "scenarios"
    scenarios.mkdir()
    for pack in ("card-fraud", "retail"):
        manifest = {
            "id": pack,
            "label": pack,
            "db": f"{pack}.db",
            "nodes": [{"kind": "auth", "source": "sql", "query": "SELECT 1 AS x"}],
        }
        (scenarios / f"{pack}.scenario.json").write_text(json.dumps(manifest), encoding="utf-8")
        db.init_db(tmp_path / f"{pack}.db")
    sr.init_registry(scenarios, base_dir=tmp_path, default_id="card-fraud")
    sr.set_active("retail")
    broken = tmp_path / "retail.db"
    broken.unlink()
    if state == "not complete":
        sqlite3.connect(broken).close()  # a database with none of the tables
    client = TestClient(main.app, raise_server_exceptions=False)
    urls = ("/api/health?", "/api/account?", "/api/transactions?")

    def answers(extra: str) -> list[tuple[int, bytes]]:
        return [(r.status_code, r.content) for r in (client.get(url + extra) for url in urls)]

    as_open = answers("")
    sr.set_active("card-fraud")

    assert answers("scenario=retail") == as_open
    assert [status for status, _ in as_open] == [503, 500, 500]
    assert broken.exists() == (state == "not complete"), "a read made a database file"


def test_a_request_that_names_a_story_leaves_nothing_for_the_next() -> None:
    client = TestClient(main.app)
    card_rows = client.get("/api/transactions").json()
    sr.set_active("priya-ato")
    open_rows = client.get("/api/transactions").json()

    def after_a_named_request() -> None:
        # The context that a request naming the card story hands to the next on its connection.
        sr.pin("card-fraud")
        with TestClient(main.app) as kept_open:
            assert kept_open.get("/api/health").json()["scenario"] == "priya-ato"
            assert kept_open.get("/api/transactions?scenario=card-fraud").json() == card_rows
            assert kept_open.get("/api/health").json()["scenario"] == "priya-ato"
            assert kept_open.get("/api/transactions").json() == open_rows

    contextvars.copy_context().run(after_a_named_request)
