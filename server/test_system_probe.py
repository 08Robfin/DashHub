import os
import sys
import tempfile
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
os.environ.setdefault("DASHHUB_DATA", tempfile.mkdtemp())
sys.path.insert(0, str(HERE))

import psutil  # noqa: E402

from dashhub.builtin import system  # noqa: E402

ours, theirs = system.nic_counters(), psutil.net_io_counters(pernic=True)
assert set(ours) == set(theirs), (set(ours), set(theirs))
for name, c in ours.items():
    assert abs(c.bytes_recv - theirs[name].bytes_recv) < 50_000_000 and abs(c.bytes_sent - theirs[name].bytes_sent) < 50_000_000, name
if sys.platform == "win32":
    assert system.nic_indexes() is not None, "every adapter psutil lists is found by its alias"
    with mock.patch.object(system, "nic_indexes", lambda: None):
        assert set(system.nic_counters()) == set(theirs), "falls back to psutil when an adapter is missing"
total, cards = system.nics()
assert total.bytes_recv >= sum(c.bytes_recv for c in cards.values())
print("system probe: ok")
