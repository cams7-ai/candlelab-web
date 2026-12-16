"""Real HTTP/WS + API/Mongo-in-memory verification. Run with candlelab-api's Python."""
# ruff: noqa: E402 -- locate the sibling API before importing its modules

import asyncio
import importlib.util
import json
import socket
import sys
import threading
import time
from decimal import Decimal
from pathlib import Path

import mongomock
import pytest
import uvicorn

ROOT = Path(__file__).resolve().parents[1]
API = ROOT.parent / "candlelab-api"
sys.path.insert(0, str(API))

from candlelab.api import create_app
from candlelab.application.spot_collection import SpotCollector
from candlelab.application.spot_replay import manifest
from candlelab.config import Settings
from candlelab.domain.engine import simulate
from candlelab.domain.errors import AppError
from candlelab.domain.external_sources import SpotCollectionRequest
from candlelab.infrastructure.store import MongoStore
from fastapi.testclient import TestClient

spec = importlib.util.spec_from_file_location(
    "spot_replay_server",
    ROOT.parent / "candlelab-docs/scripts/serve-scalping-spot-replay.py",
)
replay_server = importlib.util.module_from_spec(spec)
spec.loader.exec_module(replay_server)


@pytest.fixture
def provider():
    # Reserve an OS-selected port to avoid touching the user's running mock.
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    server = uvicorn.Server(uvicorn.Config(replay_server.app, log_level="error"))
    thread = threading.Thread(
        target=server.run, kwargs={"sockets": [sock]}, daemon=True
    )
    thread.start()
    try:
        deadline = time.monotonic() + 10
        while not server.started:
            assert thread.is_alive() and time.monotonic() < deadline
            time.sleep(0.01)
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(timeout=10)
        sock.close()


def configuration(provider):
    return Settings(
        _env_file=None,
        queue_redis_url="",
        analysis_cache_enabled=False,
        binance_retries=0,
        scalping_spot_mock_rest_url=provider,
        scalping_spot_mock_ws_url=provider.replace("http:", "ws:"),
    )


def test_real_rest_ws_replay_matches_all_observations_and_backtest(provider):
    settings = configuration(provider)
    store = MongoStore(settings, mongomock.MongoClient(tz_aware=True).db)
    store.indexes()
    collector = SpotCollector(settings, store)

    async def collect():
        await collector.start(SpotCollectionRequest(symbol="BTCUSDT", mode="mock"))
        await asyncio.wait_for(
            asyncio.gather(*list(collector.tasks.values())), timeout=45
        )
        status = collector.status("mock", "BTCUSDT")
        assert status["status"] == "COMPLETED", status
        assert status["replay_fixture"] == "SCALPING_07"
        assert status["observation_count"] == 66
        # Repeating acquisition is deterministic and does not duplicate observations.
        await collector.start(SpotCollectionRequest(symbol="BTCUSDT", mode="mock"))
        await asyncio.wait_for(
            asyncio.gather(*list(collector.tasks.values())), timeout=45
        )
        assert collector.status("mock", "BTCUSDT")["status"] == "COMPLETED"
        await collector.close()

    asyncio.run(collect())
    assert store.db.spot_observations.count_documents({}) == 66
    candles = json.loads(
        (API / "tests/fixtures/scalping-binance-klines.json").read_text()
    )
    with TestClient(create_app(settings, store)) as client:
        response = client.post(
            "/api/v1/datasets",
            data={"symbol": "BTCUSDT", "interval": "1h"},
            files={"file": ("candles.json", json.dumps(candles), "application/json")},
        )
        assert response.status_code == 200, response.text
        dataset = response.json()
        body = {"dataset_id": dataset["id"], "mode": "mock"}
        coverage = client.get(
            "/api/v1/external-sources/scalping/coverage", params=body
        ).json()
        assert coverage["available"] == coverage["required"] == 66
        assert coverage["missing"] == 0
        # Official source cannot see synthetic replay observations.
        official = client.get(
            "/api/v1/external-sources/scalping/coverage",
            params={**body, "mode": "official"},
        ).json()
        assert official["available"] == 0
        result = client.post("/api/v1/external-sources/scalping/spot", json=body)
        assert result.status_code == 200, result.text
        source = result.json()
        reference = json.loads((ROOT.parent / "candlelab-docs/tutorial_estrategias_cripto_candles/data/scalping-data-01.json").read_text())
        assert source["synthetic"] is True
        assert json.loads(source["snapshot_json"]) == reference
        outputs = []
        for snapshot in (source["snapshot_json"], json.dumps(reference)):
            output = simulate(
                list(store.candles(dataset["id"])),
                "SCALPING@1",
                {"auxiliary_json": snapshot},
                Decimal("1000"),
                Decimal(".001"),
                Decimal(".000001"),
            )
            outputs.append(output)
        assert outputs[0] == outputs[1]
        # A different period remains uncovered, rather than shifting tutorial timestamps.
        outside = {
            **dataset,
            "first_open_time_ms": dataset["last_open_time_ms"] + 3600000,
            "last_open_time_ms": dataset["last_open_time_ms"] + 7200000,
        }
        assert collector.coverage(outside, "mock")[0]["available"] == 0


def test_mismatched_stream_fails_without_publishing_partial_coverage(
    provider, monkeypatch
):
    original = replay_server.data

    def corrupt(index, row):
        book, ticker, trades = original(index, row)
        # Only the WebSocket builder consumes this changed bid; REST book stays valid.
        if index == 65:
            ticker["bidPrice"] = "1"
        return book, ticker, trades

    monkeypatch.setattr(replay_server, "data", corrupt)
    settings = configuration(provider)
    store = MongoStore(settings, mongomock.MongoClient().db)
    collector = SpotCollector(settings, store)

    # Disable retries so this failure-path test doesn't spend time in retry backoff.
    async def run():
        job = {
            "mode": "mock",
            "symbol": "BTCUSDT",
            "token": "test",
            "status": "RUNNING",
            "started_at_ms": int(time.time() * 1000),
            "lease_until_ms": int(time.time() * 1000) + 30000,
        }
        key = collector.key("mock", "BTCUSDT")
        store.db.spot_collections.insert_one({"_id": key, **job})
        with pytest.raises(AppError):
            await collector.session(key, job)

    asyncio.run(run())
    assert store.db.spot_observations.count_documents({}) == 0


@pytest.mark.parametrize(
    "patch",
    [
        {"protocol": "unknown"},
        {"open_times_ms": []},
        {"sha256": "bad"},
        {"open_times_ms": [True] * 66},
        {"fixture": "unknown"},
    ],
)
def test_invalid_manifest_is_rejected(patch):
    info = replay_server.info()
    info["replay"].update(patch)
    with pytest.raises(AppError):
        manifest(info, "BTCUSDT")
