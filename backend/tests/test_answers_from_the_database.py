"""The case routes answer with what the database knows, and an error of the database is an error."""

from __future__ import annotations

import sqlite3

import pytest
from fastapi.testclient import TestClient

import main
from db import init_db


@pytest.fixture
def active(monkeypatch: pytest.MonkeyPatch, tmp_path):
    """An empty file that main reads, under a manifest that names no focal."""

    class _NoFocal:
        focal: dict = {}

    dbfile = tmp_path / "t.db"
    sqlite3.connect(dbfile).close()

    def patched() -> sqlite3.Connection:
        conn = sqlite3.connect(dbfile, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        return conn

    monkeypatch.setattr(main, "connect", patched)
    monkeypatch.setattr(main.sr, "get_active", lambda: _NoFocal())
    return dbfile


def _run(dbfile, script: str) -> None:
    conn = sqlite3.connect(dbfile)
    try:
        conn.executescript(script)
    finally:
        conn.close()


def _get(url: str):
    return TestClient(main.app, raise_server_exceptions=False).get(url)


@pytest.mark.parametrize("table", ["account_events", "transfers"])
def test_a_table_that_cannot_be_read_is_an_error_and_not_an_empty_list(active, table) -> None:
    _run(active, f"CREATE TABLE {table} (id TEXT)")
    assert _get(f"/api/{table}").status_code == 500


# One card, one payee on a transfer and on an account event, and one event that names no payee.
_ROWS = """
INSERT INTO cards (id, account_id, bin, last_four, network, issuer_country)
    VALUES ('card-x-001', 'a1', '411111', '7306', 'visa', 'US');
INSERT INTO transactions (id, card_id, account_id, timestamp, amount, merchant_name,
    merchant_lat, merchant_lng, mcc, category, balance_after)
    VALUES ('t1', 'card-x-001', 'a1', '2026-01-02', 1, 'M', 0, 0, '5411', 'grocery', 1);
INSERT INTO payees (id, account_id, name, bank_name, account_ref_last4, first_seen_at)
    VALUES ('p1', 'a1', 'Ines Varga', 'Wrenholt Bank', '0001', '2026-01-01');
INSERT INTO transfers (id, account_id, timestamp, amount, payee_id, rail, status)
    VALUES ('tr1', 'a1', '2026-01-02', 5, 'p1', 'wire', 'sent');
INSERT INTO account_events (id, account_id, timestamp, kind, payee_id)
    VALUES ('e1', 'a1', '2026-01-01', 'payee_add', 'p1'),
           ('e2', 'a1', '2026-01-02', 'profile_change', NULL);
"""


@pytest.fixture
def story(active):
    active.unlink()
    init_db(active)  # the same path, now with the schema and the rows above
    _run(active, _ROWS)  # a plain connection does not enforce the foreign keys
    return active


@pytest.mark.parametrize("model", ["v1", None])  # None: the pack has no model, as the account story
def test_every_transaction_carries_the_last_four_of_its_card(story, monkeypatch, model) -> None:
    monkeypatch.setattr("ml.scorer.active_model_version", lambda: model)
    rows = _get("/api/transactions").json()
    assert ["ml_score" in r for r in rows] == [model is not None]
    assert [r["card_last_four"] for r in rows] == ["7306"]


def test_transfers_and_account_events_carry_the_payee_name(story) -> None:
    transfers = _get("/api/transfers").json()
    events = _get("/api/account_events").json()
    assert [r["payee_name"] for r in transfers] == ["Ines Varga"]
    assert [(r["id"], r["payee_name"]) for r in events] == [("e1", "Ines Varga"), ("e2", None)]


@pytest.mark.parametrize("path", ["/api/transfers", "/api/account_events"])
def test_a_payee_carries_its_bank_and_never_its_risk_mark(story, path) -> None:
    row = _get(path).json()[0]
    assert row["payee_bank"] == "Wrenholt Bank"
    assert "risk_flag" not in row


def test_a_story_without_payees_keeps_its_rows_and_names_none(story) -> None:
    conn = sqlite3.connect(story)
    try:
        conn.execute("ALTER TABLE payees RENAME TO payees_elsewhere")
    finally:
        conn.close()
    assert [r["payee_name"] for r in _get("/api/transfers").json()] == [None]
    assert [r["payee_name"] for r in _get("/api/account_events").json()] == [None, None]
    assert [r["payee_bank"] for r in _get("/api/transfers").json()] == [None]
