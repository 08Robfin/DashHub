"""Run every existing server and built-in extension test in isolated processes."""
import contextlib
import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SECONDS = 180
tests = sorted((ROOT / "server").glob("test_*.py")) + sorted((ROOT / "plugins").glob("*/test_*.py"))


def run(test):
    with tempfile.TemporaryDirectory(prefix="dashhub-ci-") as data:
        env = {**os.environ, "DASHHUB_DATA": data, "PYTHONUTF8": "1", "PYTHONUNBUFFERED": "1", "PYTHONFAULTHANDLER": "1"}
        proc = subprocess.Popen([sys.executable, str(test)], cwd=test.parent, env=env)
        try:
            return proc.wait(timeout=SECONDS)
        except subprocess.TimeoutExpired:
            # SIGABRT makes faulthandler print where every thread is stuck before the process ends.
            if os.name != "nt":
                proc.send_signal(signal.SIGABRT)
                with contextlib.suppress(subprocess.TimeoutExpired):
                    proc.wait(timeout=10)
            proc.kill()
            proc.wait()
            return None


failed = []
for test in tests:
    label = str(test.relative_to(ROOT))
    print(f"::group::{label}", flush=True)
    code = run(test)
    # A script that passes in a second or two can stall for minutes on a busy macOS runner: it gets one more try.
    if code is None:
        print(f"::warning::{label} hung for {SECONDS} s, trying it once more", flush=True)
        code = run(test)
    if code is None:
        failed.append((label, "timeout"))
    elif code:
        failed.append((label, str(code)))
    print("::endgroup::", flush=True)

print(f"Ran {len(tests)} scripts on {sys.platform}; {len(failed)} failed.")
for label, status in failed:
    print(f"::error::{label}: {status}")
raise SystemExit(bool(failed))
