"""What the takeover's window prints of the session's first wire: its size against the account's own
payments, never another account's, and the age of its payee."""

from __future__ import annotations

import sqlite3

from rules.shared import _first_wire_rows


def _wire_db() -> sqlite3.Connection:
    """Own payments of 30, 40 and 50 (median 40), another account's twenty of 1, and a wire of
    4200 to a payee first seen 13 minutes before it."""
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute(
        "CREATE TABLE transfers (id TEXT, account_id TEXT, timestamp TEXT, amount REAL, "
        "payee_id TEXT, rail TEXT, status TEXT, decline_reason TEXT, session_id TEXT)"
    )
    conn.execute("CREATE TABLE payees (id TEXT, first_seen_at TEXT)")
    conn.execute("INSERT INTO payees VALUES ('new', '2026-05-25T09:47:00-05:00')")
    insert = "INSERT INTO transfers VALUES (?, ?, ?, ?, ?, ?, 'sent', NULL, ?)"
    early = "2026-05-01T09:00:00-05:00"
    conn.executemany(
        insert,
        [(f"own{a}", "own", early, a, "old", "tamsinmere", "before") for a in (30, 40, 50)]
        + [(f"far{i}", "far", early, 1, "old", "tamsinmere", "other") for i in range(20)]
        + [("w", "own", "2026-05-25T10:00:00-05:00", 4200, "new", "wire", "s")],
    )
    return conn


def test_first_wire_rows_size_the_wire_against_the_accounts_own_payments():
    conn = _wire_db()
    try:
        assert _first_wire_rows(conn, "s") == [
            {"label": "First wire", "value": "105 times the usual payment"},
            {"label": "Payee", "value": "Added 13 min before the wire"},
        ]
        assert _first_wire_rows(conn, "before") == []  # a session without a wire
        assert _first_wire_rows(conn, "") == []
    finally:
        conn.close()


def test_first_wire_rows_are_empty_without_behavioral_tables():
    conn = sqlite3.connect(":memory:")
    try:
        assert _first_wire_rows(conn, "s") == []
    finally:
        conn.close()
