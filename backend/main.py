"""Fraud Forensic Replay - backend entry point.

/api/health
/api/transactions
/api/logins
/api/places - Places context layer (from the cache on disk)
"""

from __future__ import annotations

import logging
import sqlite3
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import asdict
from datetime import UTC, datetime
from typing import Annotated

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.requests import Request
from starlette.responses import Response

import notes_routes
import places as places_module
import rules as rules_module
import scenario_registry as sr
from db import PROJECT_ROOT, connect

app = FastAPI(title="Fraud Forensic Replay API", version="0.1.0")

# GAP 3 - security-headers hardening. Set on EVERY response regardless of route,
# so a new endpoint inherits the floor without remembering to opt in.
#   X-Content-Type-Options: nosniff - no MIME sniffing (drive-by exec defense)
#   X-Frame-Options: DENY - no framing (clickjacking defense)
#   Referrer-Policy - don't leak full URLs cross-origin
#   Permissions-Policy - deny camera/mic/geolocation outright
#   Strict-Transport-Security - force HTTPS once seen over TLS
#
# TODO(CSP, deferred): a strict Content-Security-Policy is intentionally NOT set
# here. maplibre-gl/deck.gl need web-workers, blob:, and wasm sources, so a blind
# CSP would silently break the live globe. Unblock condition: a per-directive CSP
# tuned to the frontend's worker/blob/wasm usage, verified with a screenshot and
# a clean browser console against the running app, landed as its own pass - not
# in this header floor.
_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
}


@app.middleware("http")
async def pin_story(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """One story for each request: a switch that lands meanwhile applies from the next one.
    A request may name the story it reads with ?scenario=, which the bank app does because its
    customer is in one story only. The routes under /api/notes check that word themselves."""
    named = None
    if not request.url.path.startswith("/api/notes"):
        named = request.query_params.get("scenario")
    try:
        sr.pin(named)
    except ValueError:
        return JSONResponse({"detail": "unknown scenario"}, status_code=404)
    return await call_next(request)


# Registered after pin_story, so it is the outer one and a refused story gets the headers too.
@app.middleware("http")
async def add_security_headers(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Attach the hardening headers to every response (GAP 3)."""
    response = await call_next(request)
    for name, value in _SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    return response


# New value every process start: the restart detector /api/health exposes.
BOOT_ID = uuid.uuid4().hex

# Load scenario packs and activate the default (card-fraud) at import time.
sr.init_registry(
    PROJECT_ROOT / "backend" / "scenarios", base_dir=PROJECT_ROOT, default_id="card-fraud"
)
sr.check_default_card()


# --- Demo clock broker ------------------------------------------------------
# In-memory relay so the separate-origin customer app (:5174) can follow the
# investigator's playhead. Ephemeral by design - no persistence, no schema.
_clock: dict = {"t": None, "playing": False, "rate": 1.0}


class ClockIn(BaseModel):
    t: float
    playing: bool = False
    rate: float = 1.0


def _iso_to_ms(s: str) -> int:
    """Parse an ISO-8601 txn timestamp to epoch ms (UTC). Mirrors the
    frontend's Date.parse(tx.timestamp). Handles a trailing 'Z'.

    Caller must pass a valid ISO-8601 string from the DB; this function
    does not validate untrusted input.
    """
    dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return int(dt.timestamp() * 1000)


@app.get("/api/clock")
def get_clock() -> dict:
    if _clock["t"] is None:
        conn = connect()
        try:
            row = conn.execute("SELECT MAX(timestamp) AS m FROM transactions").fetchone()
        finally:
            conn.close()
        default_t = _iso_to_ms(row["m"]) if row and row["m"] else 0
        return {"t": default_t, "playing": False, "rate": 1.0}
    return dict(_clock)


@app.post("/api/clock")
def set_clock(body: ClockIn) -> dict:
    _clock.update({"t": body.t, "playing": body.playing, "rate": body.rate})
    return dict(_clock)


# These path operations are plain `def`, not `async def`, on purpose: they do
# blocking I/O (SQLite reads; /api/places reads files).
# FastAPI runs sync path operations in a worker threadpool, keeping the blocking
# work OFF the event loop. Declaring them `async def` would block the entire
# server for the duration of each request. Do not change to `async def` without
# first switching to an async DB/HTTP driver and awaiting it.


class ScenarioSelect(BaseModel):
    id: str


@app.get("/api/scenarios")
def scenarios() -> list[dict]:
    """List available scenario packs (id + label) for the switcher."""
    return sr.list_scenarios()


@app.get("/api/scenario")
def scenario() -> dict:
    """The active scenario's full manifest (nodes + arrows passed through)."""
    return sr.get_active().raw


@app.post("/api/scenario/select")
def select_scenario(body: ScenarioSelect) -> dict:
    """Hot-swap the active scenario; repoints the DB. 400 on unknown id."""
    try:
        return sr.set_active(body.id).raw
    except sr.PackUnavailable as e:
        # The error names the file on disk: that is for the log, not for the page.
        logging.getLogger(__name__).error("scenario switch refused: %s", e)
        detail = f"scenario pack database not found or not complete (scenario {body.id!r})"
        raise HTTPException(status_code=400, detail=detail) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@app.get("/api/entities")
def entities(kind: str) -> list[dict]:
    """Every row of the active manifest's `kind`: its SQL query, or its file.

    A kind another registered scenario declares but this manifest lacks is
    absence-as-data -> 200 [] (the frontend probes behavioral kinds on every
    scenario). A kind no scenario knows, or a non-sql kind (e.g. places, which
    use their dedicated endpoint), is a caller error -> 400."""
    manifest = sr.get_active()
    if kind not in manifest.kinds:
        if kind in sr.sql_kinds():
            return []
        raise HTTPException(status_code=400, detail=f"unknown kind: {kind}")
    if manifest.source_for(kind) == "json":
        try:
            return manifest.json_rows(kind)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
    try:
        query = manifest.query_for(kind)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    conn = connect()
    try:
        return [dict(r) for r in conn.execute(query).fetchall()]
    finally:
        conn.close()


@app.get("/api/decisions")
def decisions() -> list[dict]:
    """Evaluate the active scenario's rule-defs into forensic Decisions for the manifest's focal.
    Decisions annotate Paths; a failure here degrades to [] (Paths still render)."""
    manifest = sr.get_active()
    conn = connect()
    try:
        return [asdict(d) for d in rules_module.evaluate(conn, manifest.rules, manifest.focal)]
    except Exception:
        logging.getLogger(__name__).exception("decisions eval failed; degrading to []")
        return []
    finally:
        conn.close()


def _has_table(conn: sqlite3.Connection, name: str) -> bool:
    """Whether this pack's database holds the table. Asked before the read, so that any other
    error of the database stays an error instead of looking like an empty result."""
    sql = "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
    return conn.execute(sql, (name,)).fetchone() is not None


def _rows_with_payee(table: str) -> list[dict]:
    """The rows of the table for the story's account, or every row where the story names none,
    in the order of time. Each has the name and the bank of the payee it points at, or nulls.
    The payee's risk mark stays here: it would state a conclusion.
    `table` is one of this module's own literals, never caller input."""
    account_id = sr.get_active().focal.get("account_id")
    conn = connect()
    try:
        if not _has_table(conn, table):
            return []  # a story without this kind of record
        if _has_table(conn, "payees"):
            sql = f"SELECT x.*, p.name AS payee_name, p.bank_name AS payee_bank FROM {table} x"
            sql += " LEFT JOIN payees p ON p.id = x.payee_id"
        else:
            sql = f"SELECT x.*, NULL AS payee_name, NULL AS payee_bank FROM {table} x"
        params: tuple[str, ...] = ()
        if account_id:
            sql += " WHERE x.account_id = ?"
            params = (account_id,)
        sql += " ORDER BY x.timestamp"
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.get("/api/account_events")
def account_events() -> list[dict]:
    return _rows_with_payee("account_events")


@app.get("/api/transfers")
def transfers() -> list[dict]:
    return _rows_with_payee("transfers")


@app.get("/api/health")
def health() -> JSONResponse:
    """Liveness + readiness + restart detection.

    boot_id changes on every process start, so a client that cached an older
    boot_id knows its world is stale (the active scenario is process-global and
    resets to the default on restart).

    GAP 7 - readiness: reads the table transactions before reporting ok. A database that
    cannot be opened or holds no such table returns 503, so a load balancer or cold-start
    probe sees not-ready rather than a falsely-live backend. The 200 shape is unchanged:
    {status, boot_id, scenario} with the 32-char-hex boot_id."""
    try:
        conn = connect()
        try:
            conn.execute("SELECT 1 FROM transactions LIMIT 1")
        finally:
            conn.close()
    except (sqlite3.Error, OSError):
        # sqlite3.Error: the open or the query failed; OSError: the path could not be
        # resolved. Both mean not-ready -> 503, never a 500.
        logging.getLogger(__name__).exception("health readiness read failed")
        return JSONResponse(status_code=503, content={"status": "unavailable"})
    return JSONResponse(
        content={
            "status": "ok",
            "boot_id": BOOT_ID,
            "scenario": sr.get_active().raw["id"],
        }
    )


# Trained-scorecard number beside each transaction (ml/train.py -> ml_scores). Fixed
# literals, no caller input. One version only: retrains coexist in ml_scores, so the join
# is pinned to the active artifact's version (ml.scorer.active_model_version), the same one
# rules/ml_anomaly.py reads; the version is a bound parameter.
_TX_SELECT = (
    "SELECT t.*, c.last_four AS card_last_four FROM transactions t "
    "LEFT JOIN cards c ON c.id = t.card_id"
)
_TX_SELECT_WITH_ML = (
    "SELECT t.*, c.last_four AS card_last_four, "
    "ms.score AS ml_score, ms.score_percentile AS ml_percentile, "
    "ms.model_version AS ml_model_version FROM transactions t "
    "LEFT JOIN cards c ON c.id = t.card_id "
    "LEFT JOIN ml_scores ms ON ms.entity_id = t.id "
    "AND ms.model_version = ?"
)


# Row cap on a terminal-scoped read. Terminals are near-unique in every pack (the busiest, the
# 30-card skimmer ring's, has 30 rows), so this only bounds a pathological shared id.
# ponytail: a terminal past the cap returns its earliest rows with no truncation signal;
# upgrade to a `limit` param plus a total count when a pack with a genuinely hot terminal exists.
_TERMINAL_ROWS_CAP = 500


@app.get("/api/transactions")
def transactions(
    card_id: str | None = None,
    terminal_id: Annotated[str | None, Query(min_length=1)] = None,
) -> list[dict]:
    """Return the transactions of one card, chronological: the card named by card_id, else the
    active scenario's focal card. A scenario without one answers with all rows.

    An explicit terminal_id is the cross-card read behind the common-point-of-purchase
    step: every card's transactions at that one terminal, with no focal-card default,
    capped at _TERMINAL_ROWS_CAP rows. Combined with card_id it narrows to that
    card's visits. An empty terminal_id is a 422, never "every card-not-present row".

    Each row carries card_last_four, the digits printed on its card (the id is not the number).

    Each row also carries ml_score / ml_percentile / ml_model_version (the trained
    scorecard's raw score, its 0-100 percentile among scored transactions, and the
    model version) via a LEFT JOIN on ml_scores. A pack with no ml_scores table gets
    none of the three keys; a transaction the model never scored gets them as null.
    """
    if card_id is None and terminal_id is None:
        card_id = sr.get_active().focal.get("card_id")
    conn = connect()
    try:
        # ml_scores is optional (a fresh clone or older-schema pack may lack it); an
        # explicit existence check keeps a real OperationalError loud instead of swallowed.
        has_ml = _has_table(conn, "ml_scores")
        # No artifact for this pack -> no ml_* keys, like a pack with no ml_scores table.
        version = None
        if has_ml:
            from ml.scorer import active_model_version

            version = active_model_version()
        select = _TX_SELECT_WITH_ML if version else _TX_SELECT
        # Column names are fixed literals; every caller value is a bound parameter.
        clauses: list[str] = []
        params: list[str | int] = [version] if version else []
        if card_id:
            clauses.append("t.card_id = ?")
            params.append(card_id)
        if terminal_id is not None:
            clauses.append("t.terminal_id = ?")
            params.append(terminal_id)
        sql = select + (" WHERE " + " AND ".join(clauses) if clauses else "")
        sql += " ORDER BY t.timestamp"
        if terminal_id is not None:
            sql += " LIMIT ?"
            params.append(_TERMINAL_ROWS_CAP)
        return [dict(r) for r in conn.execute(sql, params).fetchall()]
    finally:
        conn.close()


@app.get("/api/logins")
def logins() -> list[dict]:
    """Return the login events of the active scenario's focal account, chronological; all of
    them where the scenario names none."""
    account_id = sr.get_active().focal.get("account_id")
    conn = connect()
    try:
        if account_id:
            rows = conn.execute(
                "SELECT * FROM login_events WHERE account_id = ? ORDER BY timestamp",
                (account_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM login_events ORDER BY timestamp").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()


# Marcus's credit limit ($15K) is not seeded into the schema; it is a fixture
# constant here. A multi-cardholder build would replace this single-customer
# endpoint with an account selector.
MARCUS_CREDIT_LIMIT = 15000


@app.get("/api/account")
def account() -> dict:
    """Joined customer + account + card summary for the (single) cardholder.

    Read-only identity/card data the customer dashboard needs. Marcus is the
    customer-app cardholder; returns his credit_card account (the card story's focal) + card.
    """
    conn = connect()
    try:
        # Marcus is the customer-app cardholder. The one-bank DB also holds a
        # population of credit_card accounts opened earlier, so select by the
        # story's focal, never by opened_at order.
        acct = conn.execute(
            "SELECT * FROM accounts WHERE id = ? AND type = 'credit_card'",
            (sr.get_active().focal.get("account_id"),),
        ).fetchone()
        if acct is None:
            # Not a 200 with an error body: the customer app reads any ok response as an account.
            raise HTTPException(status_code=404, detail="no credit_card account seeded")
        cust = conn.execute(
            "SELECT * FROM customers WHERE id = ?", (acct["customer_id"],)
        ).fetchone()
        card = conn.execute(
            "SELECT * FROM cards WHERE account_id = ? LIMIT 1", (acct["id"],)
        ).fetchone()
        return {
            "customer": dict(cust) if cust else None,
            "account": dict(acct),
            "card": dict(card) if card else None,
            "card_id": card["id"] if card else None,
            "credit_limit": MARCUS_CREDIT_LIMIT,
        }
    finally:
        conn.close()


@app.get("/api/places")
def places() -> list[dict]:
    """Places near the card customer's home, from the cache on disk; without its files, none.

    The Places layer is read as CONTEXT, not entity data: "what else is around". The
    transactions remain authoritative (they live in the DB).
    """
    return [
        {"id": p.place_id, "name": p.name, "category": category, "lat": p.lat, "lng": p.lng}
        for category in places_module.CATEGORIES
        for p in places_module.cached(category)
    ]


# Custom notes (design section 6): the routes, the error handler, and the log guard. Last, so
# the notes middleware wraps every route above it.
notes_routes.register(app)
