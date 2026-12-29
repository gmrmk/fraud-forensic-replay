"""Priya's account-takeover pack is AUTHORED deterministically (the same fidelity
tier as Marcus's hand-authored seed rows) - see sim/scripted.py for why the model
is not asked. 2026-06-10 realism program: the pack is a 30-day baseline plus the
full canon kill chain (email change, payee add, $4,200 wire, velocity-blocked
second wire), at research-grounded density (~3 tx/day, ~4% fraud rows).

This is the second signal that the signature fires: it builds the REAL pack
through the REAL pipeline and runs the REAL rules.evaluate over it."""

import json
import math
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path

import db
import rules
from arcs import detect_arcs
from generators.concordia.action_format import parse_action
from generators.concordia.clock import ScenarioClock
from generators.concordia.identity import IDENTITIES
from generators.concordia.pack_writer import write_pack
from generators.concordia.pipeline import build_pack
from generators.concordia.scenarios import SCENARIOS
from generators.concordia.sim.scripted import (
    PRIYA_ATO_READBACK,
    STEP_MINUTES,
    WINDOW_START,
)
from generators.concordia.translators import to_row

_PACK_REL = "data/priya-ato.db"
_TAKEOVER_LOGIN_ID = "gen-login-40927"  # day 28, 10:07 -> step 28*1440+607


def _build(tmp_path):
    clock = ScenarioClock(start=WINDOW_START, step_minutes=STEP_MINUTES)
    return build_pack(PRIYA_ATO_READBACK, out_dir=tmp_path, clock=clock, scenario="priya-ato")


def _query(tmp_path, sql: str):
    conn = db.connect(tmp_path / _PACK_REL)
    try:
        return [dict(r) for r in conn.execute(sql).fetchall()]
    finally:
        conn.close()


def test_every_authored_action_is_valid_and_dense(tmp_path):
    summary = _build(tmp_path)
    assert summary["dropped"] == 0
    assert summary["transactions"] == 75  # 2.5/day: Sparkov urban 1-6/day band
    assert summary["logins"] == 37  # daily banker, weekly laptop, a sign-in per transfer
    assert summary["transfers"] == 12  # 10 baseline tamsinmere transfers + 2 wires
    assert summary["account_events"] == 2  # email change + payee add


def test_pack_fires_account_takeover_plus_compromise_velocity(tmp_path):
    """The pack fires the account-takeover (login-anomaly) decision once, AND the
    account-change-velocity detector fires on the same session's rapid profile
    changes (email change + payee add) - the two manifest rules, both real on the
    authored pack."""
    _build(tmp_path)
    conn = db.connect(tmp_path / _PACK_REL)
    try:
        decisions = rules.evaluate(conn, SCENARIOS["priya-ato"].rules)
    finally:
        conn.close()

    takeovers = [d for d in decisions if d.verdict == "ACCOUNT TAKEOVER"]
    assert len(takeovers) == 1
    t = takeovers[0]
    assert t.decision == "STEP-UP"
    assert t.trigger_entity_ids == [_TAKEOVER_LOGIN_ID]

    velocity = [d for d in decisions if d.rule["kind"] == "account-change-velocity"]
    assert len(velocity) == 1
    assert velocity[0].verdict == "COMPROMISE VELOCITY"
    # the two seeded account events (email change + payee add) = an elevated burst
    assert velocity[0].trigger_entity_ids == [
        r["id"] for r in _query(tmp_path, "SELECT id FROM account_events ORDER BY timestamp, id")
    ]


def test_takeover_login_is_clean_2fa_on_a_new_datacenter_device(tmp_path):
    """Research re-key (user-approved): the attacker phished the OTP, so the
    login passes 2FA; the tell is the never-seen device on a datacenter exit."""
    _build(tmp_path)
    (row,) = _query(tmp_path, f"SELECT * FROM login_events WHERE id='{_TAKEOVER_LOGIN_ID}'")
    assert row["outcome"] == "challenge_passed"
    assert row["two_fa_used"] == 1
    assert row["device_trust"] == "new"
    assert row["ip_type"] == "datacenter"
    assert row["device_first_seen_at"] == row["timestamp"]
    assert row["session_id"] == "sess-takeover"


def test_the_takeover_prints_the_login_then_what_its_session_did(tmp_path):
    """Every number is reckoned from the account's own seeded history, never asserted."""
    _build(tmp_path)
    conn = db.connect(tmp_path / _PACK_REL)
    try:
        d = rules.evaluate(conn, SCENARIOS["priya-ato"].rules)[0]
    finally:
        conn.close()
    assert d.thresholds == []
    assert [i["label"] for i in d.inputs] == ["Network", "2FA", "First wire", "Payee"]
    printed = {i["label"]: i["value"] for i in d.inputs}
    assert (printed["Network"], printed["2FA"]) == ("datacenter", "Passed")
    assert printed["First wire"] == "105 times the usual payment"  # $4,200 against her $40 median
    assert printed["Payee"] == "Added 13 min before the wire"


def test_established_device_is_priya_not_dana(tmp_path):
    """The device the rule compares with is the account's own. Another account has already signed
    in from the takeover's device and from a device of its own: neither changes what fires."""
    _build(tmp_path)
    conn = db.connect(tmp_path / _PACK_REL)
    try:
        conn.execute("PRAGMA foreign_keys = OFF")
        conn.executemany(
            "INSERT INTO login_events (id, account_id, timestamp, ip, ip_country, ip_lat, ip_lng, "
            "device_fp, user_agent, outcome, two_fa_used) "
            "VALUES (?, 'acct-dana', ?, '192.0.2.5', 'US', 29.76, -95.36, ?, 'ua', 'success', 1)",
            [
                ("dana-1", "2026-04-28T08:00:00-05:00", "Handset-Unknown-9f2"),
                ("dana-2", "2026-05-20T08:00:00-05:00", "Handset-Dana"),
            ],
        )

        def takeovers():
            focal = {"account_id": "gen-acct-priya"}
            found = rules.evaluate(conn, SCENARIOS["priya-ato"].rules, focal)
            return [d.trigger_entity_ids for d in found if d.verdict == "ACCOUNT TAKEOVER"]

        with_takeover_login = takeovers()
        conn.execute("DELETE FROM login_events WHERE id = ?", (_TAKEOVER_LOGIN_ID,))
        own_devices_only = takeovers()
    finally:
        conn.close()
    assert with_takeover_login == [[_TAKEOVER_LOGIN_ID]]
    assert own_devices_only == []


def test_kill_chain_is_one_session_thread_with_canon_spacing(tmp_path):
    _build(tmp_path)
    rows = _query(
        tmp_path,
        "SELECT timestamp FROM login_events WHERE session_id='sess-takeover' "
        "UNION ALL SELECT timestamp FROM account_events WHERE session_id='sess-takeover' "
        "UNION ALL SELECT timestamp FROM transfers WHERE session_id='sess-takeover' "
        "ORDER BY timestamp",
    )
    assert len(rows) == 5  # login, email change, payee add, wire, wire
    assert [r["timestamp"][11:16] for r in rows] == ["10:07", "10:14", "10:23", "10:36", "11:06"]


def test_wire_two_ships_blocked_with_velocity_reason(tmp_path):
    _build(tmp_path)
    wires = _query(tmp_path, "SELECT * FROM transfers WHERE rail='wire' ORDER BY timestamp")
    assert [w["status"] for w in wires] == ["sent", "blocked"]
    assert wires[0]["amount"] == 4200.0 and wires[1]["amount"] == 3800.0
    assert wires[1]["decline_reason"] == "velocity_rule"
    assert all(w["is_fraud"] == 1 for w in wires)


def test_jamie_k_hook_tamsinmere_is_canon(tmp_path):
    """PROFILES: the spear-phish references a real $47 Tamsinmere to Jamie K. the
    night before - Day 25, 21:14, then ~48h of silence before the takeover."""
    _build(tmp_path)
    (z,) = _query(
        tmp_path,
        "SELECT t.*, p.name FROM transfers t JOIN payees p ON p.id=t.payee_id "
        "WHERE t.amount=47.0",
    )
    assert z["name"] == "Jamie K." and z["rail"] == "tamsinmere" and z["is_fraud"] == 0
    assert z["timestamp"].startswith("2026-05-22T21:14")  # day 25 = Friday May 22


def test_daniel_reyes_is_born_at_the_payee_add(tmp_path):
    _build(tmp_path)
    (p,) = _query(tmp_path, "SELECT * FROM payees WHERE risk_flag='elevated_risk'")
    assert p["name"] == "Daniel Reyes"
    (ae,) = _query(tmp_path, "SELECT * FROM account_events WHERE kind='payee_add'")
    assert ae["payee_id"] == p["id"]
    assert p["first_seen_at"] == ae["timestamp"]  # zero prior history, by data
    baseline = _query(tmp_path, "SELECT * FROM payees WHERE risk_flag='none'")
    assert all(b["first_seen_at"] < "2026-04-27" for b in baseline)  # established


def test_fraud_rows_are_exactly_the_kill_chain(tmp_path):
    _build(tmp_path)
    assert _query(tmp_path, "SELECT COUNT(*) n FROM transactions WHERE is_fraud=1")[0]["n"] == 0
    assert _query(tmp_path, "SELECT COUNT(*) n FROM transfers WHERE is_fraud=1")[0]["n"] == 2
    assert _query(tmp_path, "SELECT COUNT(*) n FROM account_events WHERE is_fraud=1")[0]["n"] == 2


def test_no_phantom_impossible_travel_arc(tmp_path):
    """Customer B has no card arc: card-present rows are all same-metro Houston and
    CNP rows are excluded from arc detection. (The takeover is a login, so its
    Frankfurt exit draws no arc either.)"""
    _build(tmp_path)
    assert detect_arcs(_query(tmp_path, "SELECT * FROM transactions")) == []


def test_takeover_login_exits_in_frankfurt(tmp_path):
    """Owner, 2026-10-06: the takeover sign-in comes through a Frankfurt data
    center, seven time zones east of her Houston home, so the time-zone overlay
    shows it. Built pack and frozen pack agree."""
    _build(tmp_path)
    want = [{"ip_country": "DE", "ip_lat": 50.1109, "ip_lng": 8.6821, "ip_type": "datacenter"}]
    sql = (
        "SELECT ip_country, ip_lat, ip_lng, ip_type FROM login_events WHERE id = 'gen-login-40927'"
    )
    assert _query(tmp_path, sql) == want
    frozen = db.connect(Path(__file__).resolve().parents[2] / "data" / "priya-ato.db")
    try:
        assert [dict(r) for r in frozen.execute(sql).fetchall()] == want
    finally:
        frozen.close()


def test_cnp_rows_read_ecom_never_chip(tmp_path):
    _build(tmp_path)
    bad = _query(
        tmp_path,
        "SELECT COUNT(*) n FROM transactions WHERE is_card_present=0 AND pos_entry_mode='chip'",
    )
    assert bad[0]["n"] == 0


def test_baseline_continues_after_the_takeover(tmp_path):
    """Days 28-29 still carry her coffee/Nevgate rhythm - she hasn't noticed."""
    _build(tmp_path)
    after = _query(
        tmp_path,
        "SELECT COUNT(*) n FROM transactions WHERE is_fraud=0 "
        "AND timestamp > '2026-05-25T11:06'",
    )
    assert after[0]["n"] > 0


def test_generic_entities_endpoint_serves_the_behavioral_kinds(tmp_path):
    """The platform seam: /api/entities?kind=... runs the manifest node query,
    so account_event and transfer need NO new endpoints. The manifest also
    carries the phish annotation (a story beat, never a data row)."""
    import main
    import scenario_registry as sr

    summary = _build(tmp_path)
    scen_dir = tmp_path / "scenarios"
    scen_dir.mkdir()
    (scen_dir / "priya-ato.scenario.json").write_text(
        (summary["manifest_path"]).read_text(encoding="utf-8"), encoding="utf-8"
    )
    sr.init_registry(scen_dir, base_dir=tmp_path, default_id="priya-ato")
    try:
        transfers = main.entities(kind="transfer")
        events = main.entities(kind="account_event")
        manifest = main.scenario()
    finally:
        # Re-point the module registry away from the tmp pack for other tests.
        sr._REGISTRY, sr._ACTIVE_ID = {}, None
    assert len(transfers) == 12 and len(events) == 2
    assert {t["rail"] for t in transfers} == {"tamsinmere", "wire"}
    assert {e["kind"] for e in events} == {"profile_change", "payee_add"}
    assert manifest["annotations"][0]["label"].startswith("Spear-phish")
    kinds = {n["kind"] for n in manifest["nodes"]}
    assert kinds == {"auth", "login", "account_event", "transfer", "decision"}


_FROZEN = Path(__file__).resolve().parents[2] / _PACK_REL


def _all_rows(path: Path) -> dict:
    """Every table's rows, in a stable order."""
    conn = db.connect(path)
    try:
        names = [
            r["name"]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
            )
        ]
        return {
            n: sorted((dict(r) for r in conn.execute(f"SELECT * FROM {n}")), key=repr)
            for n in names
            if n != "ml_scores"
        }
    finally:
        conn.close()


def test_two_builds_and_the_frozen_pack_hold_equal_rows(tmp_path):
    """The static site is made from this pack, so no row may depend on the time of the run."""
    _build(tmp_path / "a")
    _build(tmp_path / "b")
    first = _all_rows(tmp_path / "a" / _PACK_REL)
    assert first == _all_rows(tmp_path / "b" / _PACK_REL)
    assert first == _all_rows(_FROZEN)


def test_her_row_is_born_1994_with_a_debit_card(tmp_path):
    _build(tmp_path)
    (c,) = _query(tmp_path, "SELECT dob_year, customer_since, created_at FROM customers")
    assert c == {
        "dob_year": 1994,
        "customer_since": "2022-03-02",
        "created_at": "2022-03-02 00:00:00",
    }
    (card,) = _query(tmp_path, "SELECT product_type, funding_type FROM cards")
    assert card == {"product_type": "Visa Debit", "funding_type": "debit"}


def test_every_card_payment_has_the_balance_after_it(tmp_path):
    """Opening balance less the card payments and the transfers that were sent, in
    the order of time. The blocked wire takes nothing."""
    _build(tmp_path)
    ((opening,),) = [r.values() for r in _query(tmp_path, "SELECT opening_balance FROM accounts")]
    moves = _query(
        tmp_path,
        "SELECT timestamp, amount, balance_after, 'sent' AS status FROM transactions "
        "UNION ALL SELECT timestamp, amount, NULL, status FROM transfers ORDER BY timestamp",
    )
    balance = opening
    for move in moves:
        if move["status"] == "sent":
            balance = round(balance - move["amount"], 2)
        if move["balance_after"] is not None:
            assert move["balance_after"] == balance, move["timestamp"]
    last = _query(
        tmp_path, "SELECT balance_after FROM transactions ORDER BY timestamp DESC LIMIT 1"
    )
    assert last == [{"balance_after": 2792.59}]


def test_a_declined_card_payment_takes_nothing(tmp_path):
    ident = IDENTITIES["priya-ato"]
    clock = ScenarioClock(start=WINDOW_START, step_minutes=STEP_MINUTES)
    rows = []
    for step, amount in ((1, "10"), (2, "500"), (3, "5")):
        value = f"ACT purchase place=coffee_houston mcc=5814 amount={amount} present=1"
        rows.append(to_row(parse_action(step, "Victim", value), clock, ident)[1])
    rows[1]["auth_response_code"] = "05"
    write_pack(tmp_path / _PACK_REL, rows, [], ident)
    got = _query(tmp_path, "SELECT balance_after FROM transactions ORDER BY timestamp")
    assert [r["balance_after"] for r in got] == [9190.0, 9190.0, 9185.0]


def test_rides_are_four_to_six_a_week(tmp_path):
    """Her profile: 4-6 a week. A pair on Monday, Wednesday and Friday, the bike otherwise."""
    _build(tmp_path)
    rides = _query(tmp_path, "SELECT timestamp FROM transactions WHERE category = 'rideshare'")
    days = [datetime.fromisoformat(r["timestamp"]).date() for r in rides]
    assert {d.weekday() for d in days} == {0, 2, 4}
    start = datetime.fromisoformat(WINDOW_START).date()
    weeks = Counter((d - start).days // 7 for d in days)
    assert [4 <= weeks[w] <= 6 for w in range(4)] == [True] * 4


def test_every_transfer_session_has_a_sign_in(tmp_path):
    """Money is sent from a session somebody signed in to: her phone, two minutes
    before each of her own transfers. The takeover session signed in earlier."""
    _build(tmp_path)
    logins = {
        r["session_id"]: r
        for r in _query(tmp_path, "SELECT session_id, timestamp, device_fp FROM login_events")
    }
    transfers = _query(tmp_path, "SELECT session_id, timestamp, is_fraud FROM transfers")
    assert [t["session_id"] for t in transfers if t["session_id"] not in logins] == []
    own = [t for t in transfers if not t["is_fraud"]]
    assert len(own) == 10
    for t in own:
        sign_in = logins[t["session_id"]]
        gap = datetime.fromisoformat(t["timestamp"]) - datetime.fromisoformat(sign_in["timestamp"])
        assert gap == timedelta(minutes=2), t["timestamp"]
        assert sign_in["device_fp"] == "Handset-14-Priya"


def test_each_device_signs_in_with_a_browser_of_its_own(tmp_path):
    """The profile's takeover comes from a browser and system never seen before."""
    _build(tmp_path)
    pairs = _query(tmp_path, "SELECT DISTINCT device_fp, user_agent FROM login_events")
    assert len(pairs) == 3
    assert len({p["user_agent"] for p in pairs}) == 3
    assert not any("concordia" in p["user_agent"] for p in pairs)


def test_the_takeover_is_unchanged_in_every_field(tmp_path):
    _build(tmp_path)
    session = "WHERE session_id = 'sess-takeover' ORDER BY timestamp"
    assert _query(tmp_path, f"SELECT * FROM login_events {session}") == [
        {
            "id": "gen-login-40927",
            "account_id": "gen-acct-priya",
            "timestamp": "2026-05-25T10:07:00-05:00",
            "ip": "203.0.113.9",
            "ip_country": "DE",
            "ip_lat": 50.1109,
            "ip_lng": 8.6821,
            "device_fp": "Handset-Unknown-9f2",
            "user_agent": "Mozilla/5.0 (Handset; MobileOS 13) Engine/537.36 Browser/119.0 Mobile",
            "outcome": "challenge_passed",
            "two_fa_used": 1,
            "session_id": "sess-takeover",
            "ip_type": "datacenter",
            "ip_asn": "AS64499 Hesktide",
            "ip_reputation": 20,
            "device_first_seen_at": "2026-05-25T10:07:00-05:00",
            "device_trust": "new",
            "auth_method": "password+otp",
            "challenge_reason": None,
        }
    ]
    event = {
        "account_id": "gen-acct-priya",
        "payee_id": None,
        "field": None,
        "old_value": None,
        "new_value": None,
        "session_id": "sess-takeover",
        "is_fraud": 1,
    }
    assert _query(tmp_path, f"SELECT * FROM account_events {session}") == [
        event
        | {
            "id": "gen-ae-40934",
            "timestamp": "2026-05-25T10:14:00-05:00",
            "kind": "profile_change",
            "field": "email",
            "old_value": "priya.patel@tealmoor.example",
            "new_value": "p.patel.recovery@sentrypine.example",
        },
        event
        | {
            "id": "gen-ae-40943",
            "timestamp": "2026-05-25T10:23:00-05:00",
            "kind": "payee_add",
            "payee_id": "gen-payee-daniel_reyes",
        },
    ]
    wire = {
        "account_id": "gen-acct-priya",
        "payee_id": "gen-payee-daniel_reyes",
        "rail": "wire",
        "session_id": "sess-takeover",
        "is_fraud": 1,
    }
    assert _query(tmp_path, f"SELECT * FROM transfers {session}") == [
        wire
        | {
            "id": "gen-tr-40956",
            "timestamp": "2026-05-25T10:36:00-05:00",
            "amount": 4200.0,
            "status": "sent",
            "decline_reason": None,
        },
        wire
        | {
            "id": "gen-tr-40986",
            "timestamp": "2026-05-25T11:06:00-05:00",
            "amount": 3800.0,
            "status": "blocked",
            "decline_reason": "velocity_rule",
        },
    ]
    assert _query(tmp_path, "SELECT * FROM payees WHERE id = 'gen-payee-daniel_reyes'") == [
        {
            "id": "gen-payee-daniel_reyes",
            "account_id": "gen-acct-priya",
            "name": "Daniel Reyes",
            "bank_name": "First Newark Savings",
            "account_ref_last4": "7702",
            "risk_flag": "elevated_risk",
            "first_seen_at": "2026-05-25T10:23:00-05:00",
        }
    ]


MANIFEST = Path(__file__).resolve().parents[1] / "scenarios" / "priya-ato.scenario.json"


def test_the_story_opens_on_both_of_its_places():
    # The record that is selected at first stands in Frankfurt, and the card is at home in Houston.
    home = json.loads(MANIFEST.read_text(encoding="utf-8"))["home"]
    assert home == SCENARIOS["priya-ato"].home
    for lat, lng in ((29.7604, -95.3698), (50.1109, 8.6821)):
        p1, p2 = math.radians(home["lat"]), math.radians(lat)
        dlng = math.radians(lng - home["lng"])
        cos = math.sin(p1) * math.sin(p2) + math.cos(p1) * math.cos(p2) * math.cos(dlng)
        assert math.degrees(math.acos(cos)) <= 45


def test_the_phish_note_ends_at_what_the_case_knows():
    for annotations in (
        SCENARIOS["priya-ato"].annotations,
        json.loads(MANIFEST.read_text(encoding="utf-8"))["annotations"],
    ):
        assert annotations[0]["note"].endswith("before the takeover login.")
