"""A missing, empty or broken database is said to be so, and reading one never makes a file."""

from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import db
import main
import scenario_registry as sr
from ml import train


@pytest.fixture
def pointed_at(monkeypatch: pytest.MonkeyPatch):
    """Point the active database somewhere for one test."""

    def point(path) -> None:
        monkeypatch.setattr(db, "_active_db_path", path)

    return point


@pytest.mark.parametrize("where", ["replay.db", "folder/replay.db"])
def test_a_read_of_a_database_that_is_gone_makes_no_file(pointed_at, tmp_path, where) -> None:
    pointed_at(tmp_path / where)
    assert TestClient(main.app).get("/api/health").status_code == 503
    with pytest.raises(sqlite3.OperationalError):
        db.connect()
    assert not list(tmp_path.iterdir())


def test_building_the_active_database_still_creates_it(pointed_at, tmp_path) -> None:
    new = tmp_path / "folder" / "replay.db"
    pointed_at(new)
    db.init_db()
    assert new.exists()


def _registry(tmp_path: Path, focal: dict | None = None) -> Path:
    """Two stories, the first the default, each with its own built database."""
    scenarios = tmp_path / "backend" / "scenarios"
    scenarios.mkdir(parents=True)
    for pack, rel in (("card-fraud", "data/replay.db"), ("retail", "data/retail.db")):
        manifest = {
            "id": pack,
            "label": pack,
            "db": rel,
            "focal": (focal or {}) if pack == "card-fraud" else {},
            "nodes": [{"kind": "auth", "source": "sql", "query": "SELECT 1 AS x"}],
        }
        (scenarios / f"{pack}.scenario.json").write_text(json.dumps(manifest), encoding="utf-8")
        db.init_db(tmp_path / rel)
    return scenarios


def _init(tmp_path: Path, scenarios: Path) -> None:
    sr.init_registry(scenarios, base_dir=tmp_path, default_id="card-fraud")


@pytest.fixture
def restored(monkeypatch: pytest.MonkeyPatch) -> None:
    """Leave the app on its own registry and database after a test that builds another."""
    for name in ("_REGISTRY", "_ACTIVE_ID", "_DEFAULT_ID"):
        monkeypatch.setattr(sr, name, getattr(sr, name, None), raising=False)
    monkeypatch.setattr(db, "_active_db_path", db._active_db_path)


@pytest.mark.parametrize("content", [b"", b"not a database, " * 8])
def test_the_start_refuses_a_file_without_the_tables(restored, tmp_path, content) -> None:
    scenarios = _registry(tmp_path)
    (tmp_path / "data" / "replay.db").write_bytes(content)
    with pytest.raises(ValueError) as refused:
        _init(tmp_path, scenarios)
    assert str(tmp_path / "data" / "replay.db") in str(refused.value)
    assert sr.BUILD_HINT in str(refused.value)


def test_a_switch_refuses_a_file_without_the_tables(restored, tmp_path) -> None:
    _init(tmp_path, _registry(tmp_path))
    (tmp_path / "data" / "retail.db").write_bytes(b"")
    with pytest.raises(ValueError, match="retail.db"):
        sr.set_active("retail")
    assert sr.get_active().id == "card-fraud"


def test_the_default_story_has_to_hold_its_card(restored, tmp_path) -> None:
    _init(tmp_path, _registry(tmp_path, {"card_id": "card-x-001"}))
    with pytest.raises(ValueError, match="card-x-001"):
        sr.check_default_card()
    sr.set_active("retail")
    with pytest.raises(ValueError, match="card-x-001"):
        sr.set_active("card-fraud")


def test_the_server_does_not_start_on_a_default_database_without_its_card(tmp_path) -> None:
    _registry(tmp_path, {"card_id": "card-x-001"})
    start = "import sys, pathlib, db; db.PROJECT_ROOT = pathlib.Path(sys.argv[1]); import main"
    run = subprocess.run(
        [sys.executable, "-c", start, str(tmp_path)],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert run.returncode != 0
    assert "card-x-001" in run.stderr and sr.BUILD_HINT in run.stderr


def test_health_is_unavailable_when_the_transactions_cannot_be_read(pointed_at, tmp_path) -> None:
    empty = tmp_path / "empty.db"
    empty.write_bytes(b"")
    pointed_at(empty)
    assert TestClient(main.app).get("/api/health").status_code == 503


def test_scoring_a_database_that_is_not_there_says_so_and_makes_no_file(tmp_path, capsys) -> None:
    missing = tmp_path / "replay.db"
    assert train.main(["--db", str(missing), "--score-only"]) == 1
    said = capsys.readouterr().err
    assert str(missing) in said and sr.BUILD_HINT in said
    assert not missing.exists()


def test_a_refused_switch_sends_no_path_to_the_page(restored, tmp_path, caplog) -> None:
    _init(tmp_path, _registry(tmp_path))
    (tmp_path / "data" / "retail.db").unlink()
    answer = TestClient(main.app).post("/api/scenario/select", json={"id": "retail"})
    assert answer.status_code == 400
    detail = answer.json()["detail"]
    assert "retail" in detail and "not found" in detail
    assert "retail.db" not in detail and tmp_path.name not in detail
    assert "retail.db" in caplog.text  # the log still says which file
