"""Demo readiness must fail closed and keep the fixtures in a fresh snapshot."""
import asyncio
import importlib.util
import os
from pathlib import Path
import shutil
import subprocess

import pytest

DEMO = Path(__file__).parent / "e2e" / "demo"


def test_readiness_propagates_http_timeout_and_dashboard_failure(tmp_path):
    env_file = DEMO / "env.sh"
    env = {**os.environ, "YADASH_DEMO_HOME": str(tmp_path), "YADASH_READY_ATTEMPTS": "1",
           "YADASH_READY_DELAY": "0", "NO_MA": "1"}
    result = subprocess.run(
        ["bash", "-c", 'source "$1"; curl() { return 1; }; wait_ready', "sh", str(env_file)],
        env=env, capture_output=True, text=True,
    )
    assert result.returncode and "did not respond" in result.stderr
    result = subprocess.run(
        ["bash", "-c", 'source "$1"; curl() { return 0; }; docker() { return 17; }; wait_ready', "sh", str(env_file)],
        env=env, capture_output=True, text=True,
    )
    assert result.returncode == 1


def test_snapshot_is_taken_after_demo_fixtures(tmp_path):
    shutil.copyfile(DEMO / "up.sh", tmp_path / "up.sh")
    (tmp_path / "env.sh").write_text("""
SRC_DIR="$1"
YADASH_BASE="$1"
export DEMO_DIR="$1/worker"
NO_MA=1 NAME=fixture MA_NAME=unused PORT=8124
docker() {
    case "$1" in
        ps) return 0 ;;
        exec) if [[ " $* " == *" python3 - "* ]]; then echo fixtures; fi ;;
    esac
}
start_ma() { :; }
ma_seed() { :; }
run_ha() { :; }
wait_ready() { :; }
seed() { :; }
curl() { return 0; }
""")
    for script, cmd in [("update.sh", "true"), ("snapshot.sh", 'mkdir -p "$DEMO_DIR/snapshot"; echo snapshot')]:
        p = tmp_path / script
        p.write_text("#!/usr/bin/env bash\n" + cmd + "\n")
        p.chmod(0o755)
    template = tmp_path / "template"
    for folder in ["www/community/apexcharts-card", "custom_components/yadash_demo_extras"]:
        (template / folder).mkdir(parents=True)
    (template / "www/community/apexcharts-card/apexcharts-card.js").touch()
    (template / "configuration.yaml").touch()
    (tmp_path / "scripts").mkdir()
    (tmp_path / "scripts/demo_extras.py").touch()
    result = subprocess.run(["bash", str(tmp_path / "up.sh"), str(tmp_path)], capture_output=True, text=True,
                            check=True, env={**os.environ, "YADASH_BETA_FIXTURES": "1"})
    assert result.stdout.index("fixtures") < result.stdout.index("snapshot")


def test_regeneration_http_failure_is_not_reported_as_success(monkeypatch):
    spec = importlib.util.spec_from_file_location("demo_ready", DEMO / "scripts/dashboard_ready.py")
    demo = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(demo)

    class BrokenResponse:
        async def __aenter__(self):
            raise demo.aiohttp.ClientConnectionError("regenerate failed")
        async def __aexit__(self, *exc): pass

    class Session:
        def __init__(self, **kwargs):
            assert kwargs["raise_for_status"]
        async def __aenter__(self): return self
        async def __aexit__(self, *exc): pass
        def post(self, url, **kwargs):
            assert url.endswith("/regenerate")
            return BrokenResponse()

    async def login(session): return "fixture-token"
    async def ready(session, token): assert token == "fixture-token"

    monkeypatch.setattr(demo.aiohttp, "ClientSession", Session)
    monkeypatch.setattr(demo, "login", login)
    monkeypatch.setattr(demo, "dashboard", ready)
    with pytest.raises(demo.aiohttp.ClientConnectionError, match="regenerate failed"):
        asyncio.run(demo.main(regenerate=True))
