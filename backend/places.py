"""Real businesses near the card customer's home, for map context.

Read from `data/places_cache/`, which is not tracked: one raw answer of the Google Places API (New)
for each category. Nothing here calls that service, and no shipped story needs a file there.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path

logger = logging.getLogger(__name__)

CACHE_DIR = Path(__file__).resolve().parent.parent / "data" / "places_cache"

CATEGORIES = (
    "groceries",
    "gas",
    "fast_food",
    "restaurant",
    "coffee",
    "warehouse",
    "pharmacy",
    "department",
    "kids_activity",
    "auto_service",
    "work_lodging",
)


@dataclass
class Place:
    place_id: str
    name: str
    lat: float
    lng: float


def cached(category: str) -> list[Place]:
    """The places of one category, or none when its file is missing or cannot be read."""
    # The home's latitude and longitude and the radius in metres that the answers were asked with.
    file = CACHE_DIR / f"{category}_29.777_-95.546_8000.json"
    if not file.exists():
        return []
    try:
        return _parse_places(json.loads(file.read_text(encoding="utf-8")))
    except json.JSONDecodeError:
        logger.warning("places: %s is not valid JSON", file.name)
        return []


def _parse_places(data: dict) -> list[Place]:
    places = []
    for p in data.get("places", []):
        name = p.get("displayName", {}).get("text", "")
        loc = p.get("location", {})
        place_id = p.get("id", "")
        if name and "latitude" in loc and "longitude" in loc:
            places.append(
                Place(
                    place_id=place_id,
                    name=name,
                    lat=loc["latitude"],
                    lng=loc["longitude"],
                )
            )
    return places
