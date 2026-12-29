from arcs import detect_arcs, haversine_miles


def _tx(id, ts, lat, lng, cp=1):
    return {
        "id": id,
        "timestamp": ts,
        "merchant_lat": lat,
        "merchant_lng": lng,
        "is_card_present": cp,
    }


def test_detect_arcs_flags_houston_lagos_as_impossible_hero():
    txns = [
        _tx("a", "2026-05-20T10:00:00Z", 29.76, -95.37),
        _tx("b", "2026-05-20T11:00:00Z", 6.52, 3.38),  # ~6500mi in 1h -> impossible
    ]
    arcs = detect_arcs(txns)
    assert len(arcs) == 1
    arc = arcs[0]
    assert arc["id"] == "a->b"
    assert arc["is_hero"] is True
    assert 6200 < arc["implied_speed_mph"] < 6800


def test_detect_arcs_ignores_near_simultaneous_same_city():
    txns = [
        _tx("a", "2026-05-20T10:00:00Z", 29.76, -95.37),
        _tx("b", "2026-05-20T10:00:30Z", 29.77, -95.38),  # tiny distance -> not impossible
    ]
    assert detect_arcs(txns) == []


def test_detect_arcs_ignores_card_not_present():
    # Same impossible Houston->Lagos jump but card-not-present -> no arc.
    txns = [
        _tx("a", "2026-05-20T10:00:00Z", 29.76, -95.37, cp=0),
        _tx("b", "2026-05-20T11:00:00Z", 6.52, 3.38, cp=0),
    ]
    assert detect_arcs(txns) == []


def test_haversine_houston_lagos_about_6500_miles():
    d = haversine_miles(29.76, -95.37, 6.52, 3.38)
    assert 6200 < d < 6800
