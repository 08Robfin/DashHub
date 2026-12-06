import asyncio
import os
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
sys.path.insert(0, str(HERE))

from dashhub import deck  # noqa: E402
from dashhub.builtin.feeds import Feeds, extract, fill, script, shape  # noqa: E402

RELEASES = [
    {"tag_name": "v0.3.0", "assets": [{"name": "DashHub_0.3.0_x64-setup.exe", "download_count": 4},
                                      {"name": "DashHub_0.3.0_x64-setup.exe.sig", "download_count": 9},
                                      {"name": "latest.json", "download_count": 50}]},
    {"tag_name": "v0.2.9", "assets": [{"name": "DashHub_0.2.9_amd64.AppImage", "download_count": 3},
                                      {"name": "DashHub_0.2.9_aarch64.dmg", "download_count": 1}]},
]
PACKAGES = r"*.assets[name!~\.(sig|json)$].download_count | sum"

assert extract(RELEASES, "0.tag_name") == "v0.3.0"
assert extract(RELEASES, "-1.tag_name") == "v0.2.9"
assert extract(RELEASES, "*.tag_name") == ["v0.3.0", "v0.2.9"]
assert extract(RELEASES, PACKAGES) == 8
assert extract(RELEASES, r"*.assets[name~\.exe$].download_count") == [4]
assert extract(RELEASES, "*.assets[download_count>3].name") == ["DashHub_0.3.0_x64-setup.exe", "DashHub_0.3.0_x64-setup.exe.sig", "latest.json"]
assert extract(RELEASES, "*.assets.*.download_count | max") == 50
assert extract(RELEASES, "* | count") == 2
assert extract(RELEASES, "*.tag_name | reverse") == ["v0.2.9", "v0.3.0"]
assert extract(RELEASES, "missing") is None and extract(RELEASES, "") == RELEASES
assert extract({"data": {"users": 12, "rate": "41.5"}}, "data.rate") == "41.5"
assert extract([1.5, 2, "x", None], "| avg") == 1.75
assert extract([], "| sum") == 0 and extract([], "| max") is None

rows = shape(RELEASES, {"path": "| reverse", "map": f"tag = tag_name\ndownloads = {PACKAGES.split('*.', 1)[1]}\n# a note\n"})
assert rows == [{"tag": "v0.2.9", "downloads": 4}, {"tag": "v0.3.0", "downloads": 4}], rows
split = {"whole": True, "map": "windows = *.assets[name~\\.exe$].download_count | sum\nlinux = *.assets[name~AppImage].download_count | sum"}
assert shape(RELEASES, split) == {"windows": 4, "linux": 3}, shape(RELEASES, split)
assert shape({"data": {"users": 3, "pageviews": 9}}, {"path": "data", "map": "visitors = users"}) == {"visitors": 3}

js = {"mode": "js", "path": "ignored", "script": "return data.map(r => ({ tag: r.tag_name, n: r.assets.length }))"}
assert shape(RELEASES, js) == [{"tag": "v0.3.0", "n": 3}, {"tag": "v0.2.9", "n": 2}]
assert script({"a": 2}, "data.a * 21") == 42 and script("text", "data.length") == 4 and script([1], "") == [1]
assert script({}, "let x = 1") is None
for code, word in (("while (true) {}", "second"), ("throw new Error('nope')", "nope"), ("fetch('http://x')", "fetch")):
    try:
        script({}, code)
        raise AssertionError(code)
    except ValueError as e:
        assert word in str(e), e

try:
    extract(RELEASES, "*[oops]")
    raise AssertionError("a filter without an operator must fail")
except ValueError:
    pass

month_ago = (date.today() - timedelta(days=29)).isoformat()
assert fill("/x?start={today-29}&end={today}&q={vars.q}", {"vars": {"q": "a"}}) == f"/x?start={month_ago}&end={date.today().isoformat()}&q=a"

cfg = deck.clean({"pages": [{"widgets": []}], "apis": [{"name": "my api", "url": "u", "every": 1}, {"name": "my api"}, "junk", {"every": "x"}]})
assert [a["name"] for a in cfg["apis"]][:2] == ["my_api", "my_api_2"] and cfg["apis"][0]["every"] == 5
assert len(cfg["apis"]) == 3 and cfg["apis"][2]["every"] == 0 and cfg["apis"][2]["name"].startswith("api_")
feeds = Feeds(None, None)
asyncio.run(feeds.start())
assert feeds.status() is None, "the extension list calls status() on every extension"
print("feeds: ok")
