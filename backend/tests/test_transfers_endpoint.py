"""/api/transfers: the rows of the story's account, or every row where the story names none."""

from __future__ import annotations

import sqlite3

import pytest
from fastapi.testclient import TestClient

import main
from db import connect, init_db, set_active_db

_PRIYA_ACCT = "gen-acct-priya"
_OTHER_ACCT = "acct-other-999"
_PAYEE_ID = "payee-test-001"


def _seed_transfers(conn: sqlite3.Connection) -> None:
    """Two accounts, one transfer each, sharing a payee row."""
    conn.execute("PRAGMA foreign_keys = OFF")
    for acct in (_PRIYA_ACCT, _OTHER_ACCT):
        conn.execute(
            "INSERT OR IGNORE INTO accounts "
            "(id, customer_id, type, account_number_last4, opening_balance, status, opened_at) "
            "VALUES (?, 'cust-x', 'checking', '0000', 0.0, 'active', '2025-01-01')",
            (acct,),
        )
    conn.execute(
        "INSERT OR IGNORE INTO payees "
        "(id, account_id, name, bank_name, account_ref_last4, first_seen_at) "
        "VALUES (?, ?, 'Test Payee', 'Test Bank', '1234', '2026-01-01')",
        (_PAYEE_ID, _PRIYA_ACCT),
    )
    conn.executemany(
        "INSERT INTO transfers "
        "(id, account_id, timestamp, amount, payee_id, rail, status, is_fraud) "
        "VALUES (?,?,?,?,?,?,?,?)",
        [
            (
                "tr-priya-1",
                _PRIYA_ACCT,
                "2026-05-23T11:00:00-05:00",
                500.0,
                _PAYEE_ID,
                "tamsinmere",
                "sent",
                0,
            ),
            (
                "tr-other-1",
                _OTHER_ACCT,
                "2026-05-23T11:05:00-05:00",
                100.0,
                _PAYEE_ID,
                "wire",
                "blocked",
                0,
            ),
        ],
    )
    conn.commit()


@pytest.fixture
def tr_db(tmp_path, monkeypatch):
    """Seeded DB with two accounts' transfers; main.connect patched to it."""
    db = tmp_path / "tr-test.db"
    init_db(db)
    conn = connect(db)
    try:
        _seed_transfers(conn)
    finally:
        conn.close()
    set_active_db(db)
    real_connect = main.connect

    def patched():
        return real_connect(db)

    monkeypatch.setattr(main, "connect", patched)
    return db


def test_transfers_hold_the_storys_account_alone(tr_db, monkeypatch) -> None:
    """The active manifest's focal account decides, and a value in the address does not."""

    class _Focal:
        focal = {"account_id": _PRIYA_ACCT}

    monkeypatch.setattr(main.sr, "get_active", lambda: _Focal())
    client = TestClient(main.app)
    for url in ("/api/transfers", f"/api/transfers?account_id={_OTHER_ACCT}"):
        assert [r["account_id"] for r in client.get(url).json()] == [_PRIYA_ACCT]


def test_transfers_unscoped_returns_all_rows(tr_db, monkeypatch) -> None:
    """A manifest whose focal has no account_id returns all rows."""

    class _NoFocalManifest:
        focal: dict = {}
        rules: list = []

    monkeypatch.setattr(main.sr, "get_active", lambda: _NoFocalManifest())
    client = TestClient(main.app)
    rows = client.get("/api/transfers").json()
    assert len(rows) == 2, f"expected 2 rows (both accounts), got {len(rows)}"


def test_transfers_chronological(tr_db) -> None:
    """Rows are returned in timestamp order."""
    client = TestClient(main.app)
    rows = client.get("/api/transfers").json()
    ts = [r["timestamp"] for r in rows]
    assert ts == sorted(ts)


def test_transfers_status_200(tr_db) -> None:
    client = TestClient(main.app)
    assert client.get("/api/transfers").status_code == 200


# Missing table degrades to 200 [] (not 500)
def test_transfers_missing_table_returns_empty(tmp_path, monkeypatch) -> None:
    """A DB without the transfers table must return 200 [] - not a 500.
    Non-Priya scenarios legitimately lack this table."""
    import sqlite3 as _sqlite3

    from db import connect as real_connect

    db = tmp_path / "notables.db"
    # Bare DB - no schema applied, so the transfers table does not exist.
    conn = _sqlite3.connect(db)
    conn.close()

    def patched():
        return real_connect(db)

    monkeypatch.setattr(main, "connect", patched)

    class _NoFocalManifest:
        focal: dict = {}
        rules: list = []

    monkeypatch.setattr(main.sr, "get_active", lambda: _NoFocalManifest())
    client = TestClient(main.app)
    resp = client.get("/api/transfers")
    assert resp.status_code == 200, f"expected 200, got {resp.status_code}: {resp.text}"
    assert resp.json() == []
