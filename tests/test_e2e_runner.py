"""Check browser test reporting without starting Home Assistant or a browser."""
import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest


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
    run = subprocess.run(["node", "run.js"], cwd=tmp_path, env={**os.environ, "RESULTS_DIR": str(out)},
                         capture_output=True, text=True, check=True)
    assert "1 passed, 1 skipped" in run.stdout
    assert json.loads((out / "summary.json").read_text()) == {"pass": 1, "skip": 1, "fail": 0, "known": 0}
    checks = json.loads((out / "sample-desktop/result.json").read_text())["checks"]
    assert checks[1]["skip"] and not checks[1]["ok"]
    progress = (tmp_path / "progress.html").read_text()
    assert "1 passed, 0 failed, 1 skipped" in progress
    assert '<tr class="SKIP">' in progress
