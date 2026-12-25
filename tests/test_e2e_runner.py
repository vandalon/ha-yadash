"""Check browser test reporting without starting Home Assistant or a browser."""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest


@pytest.mark.skipif(not shutil.which("node"), reason="Node.js is required")
def test_unknown_option_cannot_fall_back_to_full_suite():
    runner = Path(__file__).parent / "e2e" / "run.js"
    run = subprocess.run(["node", str(runner), "--only-gates"], capture_output=True, text=True)
    assert run.returncode == 1
    assert "Unknown option: --only-gates" in run.stderr


@pytest.mark.skipif(not shutil.which("node"), reason="Node.js is required")
@pytest.mark.parametrize("ha_url", [None, "http://localhost:8124", "http://127.0.0.1:8124/"])
def test_direct_runner_requires_selection_for_shared_demo(tmp_path, ha_url):
    source = Path(__file__).parent / "e2e" / "run.js"
    runner = shutil.copy(source, tmp_path)
    env = {**os.environ, "YADASH_INSTANCE": "1"}
    if ha_url is None:
        env.pop("HA_URL", None)
    else:
        env["HA_URL"] = ha_url
    run = subprocess.run(["node", runner, "--vp", "phone"], env=env, capture_output=True, text=True)
    assert run.returncode == 1
    assert "Use --only" in run.stderr


@pytest.mark.skipif(not shutil.which("bash"), reason="Bash is required")
def test_shared_demo_requires_explicit_selection(tmp_path):
    wrapper = Path(__file__).parent / "e2e" / "demo" / "run-e2e.sh"
    isolated_wrapper = shutil.copy(wrapper, tmp_path)
    env = {**os.environ, "YADASH_INSTANCE": "", "YADASH_RELEASE": "0", "YADASH_ONLINE": "0"}
    run = subprocess.run(["bash", isolated_wrapper, "--vp", "phone"], env=env, capture_output=True, text=True)
    assert run.returncode == 2
    assert "Use --only" in run.stderr


@pytest.mark.skipif(not shutil.which("node"), reason="Node.js is required")
def test_skips_are_separate_from_passes(tmp_path):
    source = Path(__file__).parent / "e2e"
    for script in ("run.js", "lib.js", "progress.js"):
        shutil.copy(source / script, tmp_path)
    (tmp_path / "node_modules").mkdir()
    (tmp_path / "node_modules/playwright.js").write_text(
        "exports.chromium = { launch: async () => ({ close: async () => {} }) };"
    )
    (tmp_path / "tests").mkdir()
    (tmp_path / "tests/sample.js").write_text("""
        module.exports = { name: "sample", viewports: ["desktop"], async run(t) {
          t.ok(true, "visible");
          t.skip("unavailable");
        } };
    """)
    out = tmp_path / "results"
    env = {**os.environ, "RESULTS_DIR": str(out), "HA_URL": "http://localhost:8125"}
    run = subprocess.run(["node", "run.js"], cwd=tmp_path, env=env,
                         capture_output=True, text=True, check=True)
    assert "1 passed, 1 skipped" in run.stdout
    assert json.loads((out / "summary.json").read_text()) == {"pass": 1, "skip": 1, "fail": 0, "known": 0}
    checks = json.loads((out / "sample-desktop/result.json").read_text())["checks"]
    assert checks[1]["skip"] and not checks[1]["ok"]
    progress = (tmp_path / "progress.html").read_text()
    assert "1 passed, 0 failed, 1 skipped" in progress
    assert '<tr class="SKIP">' in progress
