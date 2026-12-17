import datetime
import os

os.environ.pop("TZ", None)

from dashhub.automations import clock_state  # noqa: E402

now = datetime.datetime(2026, 12, 16, 6, 5)
out = clock_state(now)
assert out["minute"] == 6 * 60 + 5 and out["time"] == "06:05" and out["weekday"] == 3, out
assert out["utc"].startswith("UTC") and len(out["utc"]) == 9, out
os.environ["TZ"] = "Europe/Paris"
assert clock_state(now)["zone"] == "Europe/Paris"
print("clock: ok")
