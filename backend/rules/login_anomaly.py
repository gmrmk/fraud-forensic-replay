"""Account-takeover (login-anomaly) detector."""

from __future__ import annotations

import sqlite3

from rules.shared import Decision, _first_wire_rows


def _eval_login_anomaly(
    conn: sqlite3.Connection, rule: dict, focal: dict | None = None
) -> list[Decision]:
    """Account-takeover: a SUCCESSFUL authentication from a device never seen on
    the account. A passed second factor does not clear it, because a spear-phish
    harvests the one-time code too (Google's 350k-hijacking study: knowledge/SMS
    challenges stop as few as 10% of phishing-rooted takeovers). The device
    fingerprint is the tell. Device novelty reads device_first_seen_at when present
    (a trusted device whose intel predates the window never fires on its first
    in-window row); rows without that column fall back to seen-earlier-in-rows."""
    account_id = (focal or {}).get("account_id")
    if account_id:
        rows = [
            dict(r)
            for r in conn.execute(
                "SELECT * FROM login_events WHERE account_id = ? ORDER BY timestamp",
                (account_id,),
            ).fetchall()
        ]
    else:
        rows = [
            dict(r)
            for r in conn.execute("SELECT * FROM login_events ORDER BY timestamp").fetchall()
        ]
    if not rows:
        return []
    seen_devices: set[str] = set()
    for r in rows:
        dev = r.get("device_fp")
        outcome = r.get("outcome")
        first_seen = str(r.get("device_first_seen_at") or "")
        ts = str(r.get("timestamp") or "")
        predates_window = bool(first_seen) and first_seen < ts
        new_device = dev not in seen_devices and not predates_window and len(seen_devices) > 0
        authenticated = outcome in ("success", "challenge_passed")
        takeover = authenticated and new_device
        if takeover:
            twofa_passed = int(r.get("two_fa_used") or 0) == 1
            inputs: list[dict] = [
                {"label": "Network", "value": str(r.get("ip_type") or "unknown")},
                {"label": "2FA", "value": "Passed" if twofa_passed else "Not used"},
                *_first_wire_rows(conn, str(r.get("session_id") or "")),
            ]
            return [
                Decision(
                    id=f"decision:{rule['id']}:{r['id']}",
                    rule={
                        "id": rule["id"],
                        "label": rule.get("label", rule["id"]),
                        "kind": rule.get("detector", "login-anomaly"),
                        "sop": rule.get("sop", {}),
                    },
                    subject_path_kind="login",
                    trigger_entity_ids=[r["id"]],
                    inputs=inputs,
                    thresholds=[],
                    verdict=rule.get("verdict", "ACCOUNT TAKEOVER"),
                    decision=rule.get("decision", "STEP-UP"),
                    severity=0.9,
                )
            ]
        if dev:
            seen_devices.add(dev)
    return []
