"""The card customer's month reads as one person's: he sleeps in the city he travels to, his
phone is where his card is, and no two of his own swipes in one city need a rocket between them."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime
from pathlib import Path

import pytest

import seed
from arcs import haversine_miles
from db import connect

DECISIONS = Path(__file__).resolve().parents[2] / "data" / "card-fraud" / "decision.json"
CARD = "card-marcus-visa-001"
ACCOUNT = "acct-marcus-cc-001"
HOME = (seed.MARCUS_HOME_LAT, seed.MARCUS_HOME_LNG)
CITY = {d["city"]: (d["lat"], d["lng"]) for d in seed.TRAVEL_DESTINATIONS}
# First and last swipe of each work trip.
TRIPS = [
    ("2026-05-04T17:51:48-05:00", "2026-05-07T21:45:53-05:00", "Midland, TX"),
    ("2026-05-11T07:43:03-05:00", "2026-05-14T10:57:40-05:00", "San Antonio, TX"),
]
ONE_CITY_MILES = 60
# Coordinates are rounded to six decimals, so a pair held at 30 mph can read a hair above it.
MAX_MPH = 30.1
TABLES = ("customers", "accounts", "cards", "transactions", "login_events")
# The shops he uses at home, by the category of a swipe.
SHOPS = {
    "gas": ("Big Pecan Travel Stop", "Longhorn 77 Fuel"),
    "fast_food": ("Verdant Fork", "Olive Grove Bowls", "Ember Burrito Co"),
    "groceries": ("Cobstead Grocers Bunker Hill",),
    "warehouse": ("Jessupfield Warehouse Club",),
    "restaurant": (
        "Scorcher's Tacos",
        "Thornlyn Smokehouse",
        "Pelldene Seafood",
        "Coldwater Prime Burgers",
    ),
}
NAMES = {name for names in SHOPS.values() for name in names}
# The usual swipes at home that keep another name, by month, day and time: the two that a decision
# sits on, a second grocery run of one day, and the ones too soon after a swipe elsewhere for him
# to drive to the shop. The pump swipe joins them when the population is seeded.
_ELSEWHERE = [
    "04-28T08:30",
    "04-29T19:34",
    "05-03T11:59",
    "05-10T19:17",
    "05-10T21:06",
    "05-16T19:12",
    "05-18T11:22",
    "05-19T11:59",
    "05-19T12:02",
]
ELSEWHERE = {"plain": _ELSEWHERE, "population": sorted([*_ELSEWHERE, "05-10T08:00"])}
AT_HIS_SHOPS = 66


def _build(path, with_population: bool) -> dict[str, list[dict]]:
    seed.main(db_path=path, with_population=with_population)
    conn = connect(path)
    try:
        return {
            t: [dict(r) for r in conn.execute(f"SELECT * FROM {t} ORDER BY id")] for t in TABLES
        }
    finally:
        conn.close()


@pytest.fixture(scope="module")
def builds(tmp_path_factory):
    """The database without the population, and two fresh ones with it."""
    d = tmp_path_factory.mktemp("month")
    return {
        "plain": _build(d / "plain.db", False),
        "population": _build(d / "first.db", True),
        "again": _build(d / "second.db", True),
    }


@pytest.fixture(params=["plain", "population"])
def kind(request) -> str:
    return request.param


@pytest.fixture
def swipes(builds, kind) -> list[dict]:
    """His transactions, in the order of time."""
    rows = [t for t in builds[kind]["transactions"] if t["card_id"] == CARD]
    return sorted(rows, key=lambda t: (t["timestamp"], t["id"]))


@pytest.fixture
def logins(builds, kind) -> list[dict]:
    return [r for r in builds[kind]["login_events"] if r["account_id"] == ACCOUNT]


def _miles(a: tuple[float, float], row: dict, prefix: str = "merchant_") -> float:
    return haversine_miles(a[0], a[1], row[prefix + "lat"], row[prefix + "lng"])


def _digest(value) -> str:
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


ROW_PINS = {
    "plain": (143, "5f9a2b21b43bfadf5ec46c2babc2aace5ec2dfafd575729f319373a51f99d0cd"),
    "population": (144, "bfa5f2ff7f1055d26d9fcf56dcb09911125f17758b836a907101c5043b11c8c2"),
}
FRAUD_PINS = {
    "plain": "b71010d740f73fdccc46645d1a9fd5c8a26c59919c63ee7a504ca5f4668e602e",
    "population": "da433a7d66d39ec7906deec7ab518fcca0eee9b066b86396551c0923e0ffa3b9",
}


def test_ids_times_amounts_entry_modes_and_balances_hold(swipes, kind) -> None:
    keys = ("id", "timestamp", "amount", "pos_entry_mode", "balance_after")
    found = (len(swipes), _digest([[t[k] for k in keys] for t in swipes]))
    assert found == ROW_PINS[kind], (
        "An id, time, amount, entry mode or balance of the card customer changed. Saved notes and "
        "the story's decisions point at these ids, so a change here has to be meant and checked "
        "against both before the pin is moved."
    )


def test_fraud_rows_and_the_last_clean_swipe_hold_in_every_field(swipes, kind) -> None:
    anchor = seed._GROCERY_ANCHOR["timestamp"]
    rows = [t for t in swipes if t["is_fraud"] or t["timestamp"] == anchor]
    assert len(rows) == 8
    assert _digest(rows) == FRAUD_PINS[kind]


def test_no_hotel_charge_at_home_and_one_in_each_trip_city(swipes) -> None:
    hotels = [t for t in swipes if t["mcc"] == "7011"]
    assert not [t["timestamp"] for t in hotels if _miles(HOME, t) <= ONE_CITY_MILES]
    for first, last, city in TRIPS:
        stay = [t for t in hotels if first <= t["timestamp"] <= last]
        assert len(stay) == 1 and stay[0]["category"] == "work_lodging", (city, stay)
        assert _miles(CITY[city], stay[0]) <= 30
    assert len(hotels) == len(TRIPS)


def test_each_trip_has_one_city(swipes) -> None:
    for first, last, city in TRIPS:
        away = [t for t in swipes if t["is_card_present"] and first <= t["timestamp"] <= last]
        assert away
        assert not [t["id"] for t in away if _miles(CITY[city], t) > ONE_CITY_MILES], city


def test_inside_one_city_he_never_needs_more_than_30_mph(swipes) -> None:
    cp = [t for t in swipes if t["is_card_present"]]
    fast = []
    for a, b in zip(cp, cp[1:], strict=False):
        miles = _miles((a["merchant_lat"], a["merchant_lng"]), b)
        gap = datetime.fromisoformat(b["timestamp"]) - datetime.fromisoformat(a["timestamp"])
        hours = gap.total_seconds() / 3600
        if miles <= ONE_CITY_MILES and miles > MAX_MPH * hours:
            fast.append((b["id"], round(miles, 2), round(miles / hours)))
    assert not fast


def test_each_of_his_shops_is_visited_and_stands_in_one_place(swipes) -> None:
    places: dict[str, set] = {}
    for t in swipes:
        if t["merchant_name"] in NAMES:
            places.setdefault(t["merchant_name"], set()).add((t["merchant_lat"], t["merchant_lng"]))
    assert set(places) == NAMES
    assert not {name: at for name, at in places.items() if len(at) > 1}


def test_at_home_his_usual_swipes_are_at_his_own_shops(swipes, kind) -> None:
    usual = [
        t
        for t in swipes
        if t["category"] in SHOPS
        and t["is_card_present"]
        and not t["is_fraud"]
        and _miles(HOME, t) <= ONE_CITY_MILES
    ]
    other = [t["timestamp"][5:16] for t in usual if t["merchant_name"] not in SHOPS[t["category"]]]
    assert other == ELSEWHERE[kind]
    assert len(usual) - len(other) == AT_HIS_SHOPS


def test_a_second_order_within_the_hour_is_at_the_same_shop(swipes) -> None:
    last: dict[str, dict] = {}
    for t in swipes:
        # Groceries are left out: the same basket is not filled twice in one shop on one day.
        if t["merchant_name"] not in NAMES or t["category"] == "groceries":
            continue
        before = last.get(t["category"])
        if before is not None:
            gap = datetime.fromisoformat(t["timestamp"]) - datetime.fromisoformat(
                before["timestamp"]
            )
            same = t["merchant_name"] == before["merchant_name"]
            assert same == (gap.total_seconds() < 3600) or len(SHOPS[t["category"]]) == 1, t["id"]
        last[t["category"]] = t


def test_his_shops_are_on_no_trip_no_fraud_row_and_no_other_card(builds, kind) -> None:
    rows = [t for t in builds[kind]["transactions"] if t["merchant_name"] in NAMES]
    assert rows
    for t in rows:
        assert t["card_id"] == CARD and not t["is_fraud"], t["id"]
        assert not any(first <= t["timestamp"] <= last for first, last, _ in TRIPS), t["id"]


def test_while_a_trip_lasts_he_signs_in_from_its_city(logins) -> None:
    for first, last, city in TRIPS:
        away = [r for r in logins if first <= r["timestamp"] <= last]
        assert away
        for r in away:
            assert _miles(CITY[city], r, "ip_") <= ONE_CITY_MILES, (r["id"], city)
            assert "Houston" not in r["ip_asn"], (r["id"], r["ip_asn"])
            assert seed._ASN_BY_PREFIX[":".join(r["ip"].split(":")[:3])] == r["ip_asn"]


def test_none_of_his_sign_ins_comes_from_a_datacenter(logins) -> None:
    assert logins
    assert not [r["id"] for r in logins if r["ip_type"] == "datacenter"]


def test_no_clean_row_carries_a_code_of_the_test_charges(swipes) -> None:
    assert not [t["id"] for t in swipes if not t["is_fraud"] and t["mcc"] in ("5815", "5968")]


def test_each_decision_stands_at_the_place_of_its_swipe(builds) -> None:
    swipes = {t["id"]: t for t in builds["population"]["transactions"]}
    decisions = json.loads(DECISIONS.read_text(encoding="utf-8"))
    assert decisions
    for d in decisions:
        t = swipes[d["event_id"]]
        assert (d["lat"], d["lng"]) == (t["merchant_lat"], t["merchant_lng"]), d["id"]


def test_no_shop_carries_two_codes(builds) -> None:
    codes: dict[str, set[str]] = {}
    for t in builds["population"]["transactions"]:
        codes.setdefault(t["merchant_name"], set()).add(t["mcc"])
    assert not {name: found for name, found in codes.items() if len(found) > 1}


def test_two_fresh_builds_are_equal_row_by_row(builds) -> None:
    for table in TABLES:
        assert builds["population"][table] == builds["again"][table], table
    for kind in ("plain", "population"):
        assert all(c["created_at"] == c["customer_since"] for c in builds[kind]["customers"])
