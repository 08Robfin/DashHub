"""Run every existing server and built-in extension test in isolated processes."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
tests = sorted((ROOT / "server").glob("test_*.py")) + sorted((ROOT / "plugins").glob("*/test_*.py"))
failed = []
for test in tests:
    label = str(test.relative_to(ROOT))
    print(f"::group::{label}", flush=True)
    with tempfile.TemporaryDirectory(prefix="dashhub-ci-") as data:
        env = {**os.environ, "DASHHUB_DATA": data, "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1"}
        try:
            result = subprocess.run([sys.executable, str(test)], cwd=test.parent, env=env, timeout=180)
            if result.returncode:
                failed.append((label, str(result.returncode)))
        except subprocess.TimeoutExpired:
            failed.append((label, "timeout"))
    print("::endgroup::", flush=True)

print(f"Ran {len(tests)} scripts on {sys.platform}; {len(failed)} failed.")
for label, status in failed:
    print(f"::error::{label}: {status}")
raise SystemExit(bool(failed))
