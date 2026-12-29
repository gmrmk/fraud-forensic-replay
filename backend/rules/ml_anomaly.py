"""ML anomaly detector (complementary layer)."""

from __future__ import annotations

import logging
import math
import sqlite3

from rules.shared import Decision, _subject_card_rows


def _ml_population_context(
    conn: sqlite3.Connection, entity_id: str, model_version: str
) -> tuple[float | None, int]:
    """Read this transaction's score percentile and the scored-population size from
    ml_scores. Returns (None, 0) when the table is absent or unreadable - a fresh
    clone or an older-schema pack may have no ml_scores. The percentile context is
    OPTIONAL; a missing table must degrade here, never propagate an OperationalError
    out of evaluate() and 500 the PRIMARY rules alongside the additive ML layer."""
    try:
        prow = conn.execute(
            "SELECT score_percentile FROM ml_scores WHERE entity_id = ? AND model_version = ?",
            (entity_id, model_version),
        ).fetchone()
        if not prow:
            return None, 0
        total = conn.execute(
            "SELECT COUNT(*) FROM ml_scores WHERE model_version = ?", (model_version,)
        ).fetchone()[0]
        return float(prow[0]), int(total)
    except sqlite3.OperationalError as e:
        logging.getLogger(__name__).info("ml_scores unavailable for percentile context: %s", e)
        return None, 0


def _eval_ml_anomaly(
    conn: sqlite3.Connection, rule: dict, focal: dict | None = None
) -> list[Decision]:
    """Complementary ML layer (2026-06-10): the trained card-fraud scorecard
    ranks the focal card's transactions and surfaces the highest-scoring one as a
    Decision IF it clears the artifact's alert threshold. The hand-written rules
    remain the PRIMARY detection mechanism (BACKLOG cut-list); this ADDS a model
    signal, it does not replace anything.

    Degrades to [] (never raises) when the model layer is unavailable - a missing
    artifact, sklearn, or ml package is a no-op, not a 500. The ml imports are
    lazy so rules.py stays importable without the ML stack."""
    try:
        from ml import scorer

        bundle = scorer.load_bundle_for_active()
    except Exception as e:  # noqa: BLE001 - any ml-layer absence degrades to no-op
        logging.getLogger(__name__).info("ml-anomaly unavailable, skipping: %s", e)
        return []

    rows = _subject_card_rows(conn, focal)
    scored = scorer.score_card(bundle, rows)
    if not scored:
        return []
    alert = float(bundle["thresholds"]["alert"])
    alerting = [s for s in scored if s["score"] >= alert]
    if not alerting:
        return []
    # Above the alert line the scorecard saturates (1 - p sits at float noise), so the largest
    # alerting score is decided by rounding. Surface the earliest alerting transaction (rows
    # arrive in time order).
    top = alerting[0]

    mv = bundle["model_version"]
    row = top["row"]
    # Optional ml_scores context, guarded so a missing table can never take the
    # primary rules down with the additive ML layer (see _ml_population_context).
    pct, total = _ml_population_context(conn, row["id"], mv)
    severity = round(pct / 100.0, 2) if pct is not None else round(min(0.99, top["score"]), 2)

    reasons = [r for r in scorer.contributions(bundle, top["vector"]) if r["contribution"] > 0][:4]
    inputs: list[dict] = []
    if pct is not None:
        # Rounded down: 99.98 is "99.9%", never "100%".
        rank = f"{math.floor(pct * 10) / 10:.1f}% of {total:,} transactions"
        inputs.append({"label": "Scored higher than", "value": rank})
    raised = ", ".join(dict.fromkeys(scorer.phrase_for(r["feature"]) for r in reasons))
    inputs.append({"label": "What raised the score", "value": raised[:1].upper() + raised[1:]})
    return [
        Decision(
            id=f"decision:{rule['id']}:{row['id']}",
            rule={
                "id": rule["id"],
                "label": rule.get("label", rule["id"]),
                "kind": rule.get("detector", "ml-anomaly"),
                "sop": rule.get("sop", {}),
            },
            subject_path_kind="fraud",
            trigger_entity_ids=[row["id"]],
            inputs=inputs,
            thresholds=[],
            verdict=rule.get("verdict", "MODEL ANOMALY"),
            decision=rule.get("decision", "REVIEW"),
            severity=severity,
        )
    ]
