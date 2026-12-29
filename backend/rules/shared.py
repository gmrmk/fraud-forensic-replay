"""The `Decision` shape every detector returns, and the helpers the detectors share.

`rules/__init__.py` turns a manifest's `rules` block into decisions. The shape and the
detector registry are the generic seam; each detector reads its scenario's fields.
"""

from __future__ import annotations

import sqlite3
from dataclasses import dataclass
from datetime import datetime
from itertools import pairwise
from statistics import median


@dataclass(frozen=True)
class Decision:
    """A schema-agnostic forensic decision over one subject path. Serialized
    snake_case to /api/decisions; the frontend adapter maps to camelCase."""

    id: str
    rule: dict
    subject_path_kind: str
    trigger_entity_ids: list[str]
    inputs: list[dict]
    thresholds: list[dict]
    verdict: str
    decision: str
    severity: float


# Card-testing burst shape: a run of micro card-not-present charges.
_CT_MAX_AMOUNT = 10.0  # a "micro" probe; subscriptions and real buys sit above it
_CT_WINDOW_MIN = 30.0  # max gap between consecutive probes inside one burst
_CT_MIN_COUNT = 2  # a single small CNP charge is never a finding

# The label-free cluster after an impossible-travel landing: 60 min, the skimmer run's own
# inter-swipe bound. Measured on data/replay.db: the three confirmed-fraud landings (Marcus + 2
# ring cash-outs) each open a 2-4 row cluster spanning 3-8 min from the landing (largest gap 4
# min). Wide enough for them, narrow enough that a later independent visit to the same country is
# another episode.
# ponytail: a fixed window tuned to the seeded packs; upgrade path is episode
# segmentation from the card's own activity gaps.
_CLUSTER_WINDOW_MIN = 60.0


def _parse_ts(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _elapsed_human(t1: str, t2: str) -> str:
    secs = abs((_parse_ts(t2) - _parse_ts(t1)).total_seconds())
    return f"{int(secs // 3600)}h {int((secs % 3600) // 60):02d}m"


def _minutes_between(a: str, b: str) -> float:
    return abs((datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds()) / 60.0


def _longest_gap(run: list[dict]) -> str:
    """The longest wait between two rows of a chronological run, as the rule window prints it."""
    gaps = (_minutes_between(a["timestamp"], b["timestamp"]) for a, b in pairwise(run))
    return f"{max(gaps):.0f} min"


def _gap_runs(rows: list[dict], window_min: float) -> list[list[dict]]:
    """Chain chronological rows into runs where each consecutive gap stays
    inside the window. Both burst detectors key on run SHAPE, never one row."""
    runs: list[list[dict]] = []
    cur: list[dict] = []
    for r in rows:
        if cur and _minutes_between(cur[-1]["timestamp"], r["timestamp"]) > window_min:
            runs.append(cur)
            cur = []
        cur.append(r)
    if cur:
        runs.append(cur)
    return runs


def _probe_bursts(rows: list[dict]) -> list[list[dict]]:
    """Card-testing bursts in chronological rows: runs of >= `_CT_MIN_COUNT` micro
    card-not-present charges, each gap inside `_CT_WINDOW_MIN`."""
    micro = [
        r
        for r in rows
        if not r.get("is_card_present") and float(r.get("amount") or 0) <= _CT_MAX_AMOUNT
    ]
    return [x for x in _gap_runs(micro, _CT_WINDOW_MIN) if len(x) >= _CT_MIN_COUNT]


def _landing_cluster(card_rows: list[dict], curr: dict) -> list[dict]:
    """The landing card's own rows (`card_rows`, loaded once per card by the caller)
    in the landing country, from the landing through `_CLUSTER_WINDOW_MIN` after it
    (the landing included). Signal-defined: no fraud label is read."""
    land = _parse_ts(curr["timestamp"])
    country = curr.get("merchant_country", "US")
    return [
        r
        for r in card_rows
        if r.get("merchant_country") == country
        and 0 <= (_parse_ts(r["timestamp"]) - land).total_seconds() <= _CLUSTER_WINDOW_MIN * 60
    ]


def _session_wires(conn: sqlite3.Connection, session_id: str) -> list[dict]:
    """The wires of one session, in time order."""
    return [
        dict(r)
        for r in conn.execute(
            "SELECT account_id, timestamp, amount, payee_id FROM transfers "
            "WHERE session_id = ? AND rail = 'wire' ORDER BY timestamp",
            (session_id,),
        ).fetchall()
    ]


def _usual_payment(conn: sqlite3.Connection, wire: dict, session_id: str) -> float:
    """The median of the account's tamsinmere (P2P) transfers outside the flagged session, 0.0
    when it has none. Signal-defined: no fraud label is read. Scoped to the wire's own account: on
    a population DB the unscoped median crosses account boundaries (foreign cheap P2P transfers
    drag it down, inflating the multiple)."""
    base = "FROM transfers WHERE rail = 'tamsinmere' AND session_id != ?"
    args: tuple = (session_id,)
    if wire.get("account_id"):
        base += " AND account_id = ?"
        args += (wire["account_id"],)
    amounts = [float(r[0]) for r in conn.execute(f"SELECT amount {base}", args)]
    return median(amounts) if amounts else 0.0


def _payee_age_min(conn: sqlite3.Connection, wire: dict) -> int | None:
    """Minutes from the payee's first sight to the wire; None when unknown or over a day."""
    payee = conn.execute(
        "SELECT first_seen_at FROM payees WHERE id = ?", (wire["payee_id"],)
    ).fetchone()
    if payee is None or not payee[0]:
        return None
    mins = int((_parse_ts(wire["timestamp"]) - _parse_ts(payee[0])).total_seconds() // 60)
    return mins if 0 <= mins <= 24 * 60 else None


def _first_wire_rows(conn: sqlite3.Connection, session_id: str) -> list[dict]:
    """The first wire of a login's session, as the rule window prints it: its size against the
    account's own history, and the age of its payee. [] for a session without a wire, and for a
    scenario DB without behavioral tables."""
    if not session_id:
        return []
    try:
        wires = _session_wires(conn, session_id)
        if not wires:
            return []
        rows: list[dict] = []
        usual = _usual_payment(conn, wires[0], session_id)
        if usual:
            times = f"{wires[0]['amount'] / usual:,.0f} times the usual payment"
            rows.append({"label": "First wire", "value": times})
        age = _payee_age_min(conn, wires[0])
        if age is not None:
            rows.append({"label": "Payee", "value": f"Added {age} min before the wire"})
        return rows
    except sqlite3.OperationalError:
        return []


def _subject_card_rows(conn: sqlite3.Connection, focal: dict | None) -> list[dict]:
    """The subject card's transactions, chronological. Scoped to the manifest
    focal card on population DBs (the FIX-2026-06-10 lesson: an unscoped walk
    chains rows across different cards)."""
    card_id = (focal or {}).get("card_id")
    if card_id:
        return [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM transactions WHERE card_id = ? ORDER BY timestamp, id",
                (card_id,),
            ).fetchall()
        ]
    return [
        dict(r)
        for r in conn.execute("SELECT * FROM transactions ORDER BY timestamp, id").fetchall()
    ]


def manifest_rows(conn: sqlite3.Connection, kind: str) -> list[dict]:
    """Rows of `kind` from the pack `conn` belongs to, read as /api/entities serves them unscoped:
    a json node through Manifest.json_rows, a sql node through its query on `conn`. The pack is
    found from the connection's DB file, never from the active scenario, so a pack's rules read
    its own rows whoever is active. An unknown DB or undeclared kind reads as no rows."""
    import scenario_registry as sr  # local: the registry imports nothing from rules

    path = conn.execute("PRAGMA database_list").fetchone()[2]
    manifest = sr.manifest_for_db(path) if path else None
    if manifest is None or kind not in manifest.kinds:
        return []
    if manifest.source_for(kind) == "json":
        return manifest.json_rows(kind)
    return [dict(r) for r in conn.execute(manifest.query_for(kind)).fetchall()]
