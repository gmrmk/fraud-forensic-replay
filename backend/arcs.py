"""Impossible travel between two swipes of one card, for the impossible-travel rule."""

from __future__ import annotations

import math
from datetime import datetime

SPEED_THRESHOLD_MPH = 600.0
MIN_IMPOSSIBLE_DISTANCE_MI = 500.0


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in miles (matches entities.ts haversineMiles)."""
    r = 3958.7613  # Earth radius, miles
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def _parse_ts(ts: str) -> datetime:
    return datetime.fromisoformat(ts.replace("Z", "+00:00"))


def _speed_mph(lat1, lon1, t1, lat2, lon2, t2) -> float:
    dist = haversine_miles(lat1, lon1, lat2, lon2)
    hours = abs((_parse_ts(t2) - _parse_ts(t1)).total_seconds()) / 3600.0
    if hours == 0:
        return float("inf")
    return dist / hours


def detect_arcs(transactions: list[dict]) -> list[dict]:
    """The impossible legs of one card: consecutive card-present pairs over 600 mph and 500 mi or
    more apart. The fastest one is the hero."""
    cp = sorted(
        [t for t in transactions if t.get("is_card_present") == 1],
        key=lambda t: t["timestamp"],
    )
    arcs: list[dict] = []
    for prev, curr in zip(cp, cp[1:], strict=False):
        dist = haversine_miles(
            prev["merchant_lat"],
            prev["merchant_lng"],
            curr["merchant_lat"],
            curr["merchant_lng"],
        )
        speed = _speed_mph(
            prev["merchant_lat"],
            prev["merchant_lng"],
            prev["timestamp"],
            curr["merchant_lat"],
            curr["merchant_lng"],
            curr["timestamp"],
        )
        if speed > SPEED_THRESHOLD_MPH and dist >= MIN_IMPOSSIBLE_DISTANCE_MI:
            arcs.append(
                {
                    "id": f'{prev["id"]}->{curr["id"]}',
                    "implied_speed_mph": speed,
                    "is_hero": False,
                }
            )
    if arcs:
        hero = max(arcs, key=lambda a: a["implied_speed_mph"])
        hero["is_hero"] = True
    return arcs
