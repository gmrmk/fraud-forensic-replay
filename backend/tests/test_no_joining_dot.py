"""No text a person reads joins two words with a dot: not in a manifest, not in a decision file,
not in a tracked database. The dots that stand for hidden digits have no spaces and pass.

It globs what is there and names no file, so it also runs in a tree that holds fewer stories.
"""

from __future__ import annotations

import json
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from typing import Any

from db import PROJECT_ROOT

JOINS = (" \u00b7 ", " \u2022 ")


def _strings(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, list):
        for item in value:
            yield from _strings(item)
    elif isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from _strings(item)


def _joined(text: str) -> bool:
    return any(join in text for join in JOINS)


def test_no_manifest_or_decision_file_joins_words_with_a_dot():
    manifests = sorted((PROJECT_ROOT / "backend" / "scenarios").glob("*.json"))
    decisions = sorted((PROJECT_ROOT / "data").glob("*/decision.json"))
    assert manifests and decisions
    found = [
        f"{path.name}: {text}"
        for path in manifests + decisions
        for text in _strings(json.loads(path.read_text(encoding="utf-8")))
        if _joined(text)
    ]
    assert found == []


def test_no_tracked_database_joins_words_with_a_dot():
    # replay.db is built on each machine, so it is not one of the tracked ones.
    databases = [p for p in sorted((PROJECT_ROOT / "data").glob("*.db")) if p.name != "replay.db"]
    assert databases
    found: set[str] = set()
    for path in databases:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)) as conn:
            tables = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
            for (table,) in tables:
                for row in conn.execute(f'SELECT * FROM "{table}"'):
                    found.update(
                        f"{path.name} {table}: {v}"
                        for v in row
                        if isinstance(v, str) and _joined(v)
                    )
    assert sorted(found) == []
