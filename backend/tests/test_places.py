"""The places of the map come from files on disk, and a missing or broken file is no place."""

from __future__ import annotations

import json
import logging

import pytest
from fastapi.testclient import TestClient

import main
import places

_ONE = {
    "places": [
        {
            "id": "place-abc",
            "displayName": {"text": "Test Grocery"},
            "location": {"latitude": 29.7, "longitude": -95.5},
        }
    ]
}


@pytest.fixture
def cache(tmp_path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(places, "CACHE_DIR", tmp_path)
    return tmp_path


def test_the_endpoint_answers_from_the_files_whatever_the_caller_sends(cache) -> None:
    client = TestClient(main.app)
    assert client.get("/api/places").json() == []
    (cache / "groceries_29.777_-95.546_8000.json").write_text(json.dumps(_ONE), encoding="utf-8")
    row = {"id": "place-abc", "name": "Test Grocery", "category": "groceries"}
    for url in ("/api/places", "/api/places?lat=51.5&lng=-0.12&radius_m=50000"):
        assert client.get(url).json() == [{**row, "lat": 29.7, "lng": -95.5}]


def test_a_broken_file_is_reported_and_kept(cache, caplog: pytest.LogCaptureFixture) -> None:
    file = cache / "gas_29.777_-95.546_8000.json"
    file.write_text("{not valid json", encoding="utf-8")
    with caplog.at_level(logging.WARNING, logger="places"):
        assert places.cached("gas") == []
    assert file.name in caplog.text
    assert file.exists()


def test_a_record_without_a_name_or_a_place_is_left_out() -> None:
    data = {
        "places": [
            {"id": "no-name", "location": {"latitude": 1.0, "longitude": 2.0}},
            {"id": "no-lat", "displayName": {"text": "X"}, "location": {"longitude": 2.0}},
            {
                "id": "ok",
                "displayName": {"text": "Good"},
                "location": {"latitude": 5.0, "longitude": 6.0},
            },
        ]
    }
    assert [p.place_id for p in places._parse_places(data)] == ["ok"]
    assert places._parse_places({}) == []
