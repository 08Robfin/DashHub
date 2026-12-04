import asyncio
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import time
from pathlib import Path

import aiohttp
from aiohttp import web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("youtube_plugin", HERE / "plugin.py")
yt = importlib.util.module_from_spec(spec)
spec.loader.exec_module(yt)

SECRETS = ("shh-secret", "ya29-secret-1", "ya29-secret-2", "1//refresh-secret")
CONFIG = {"client_id": "cid.apps.googleusercontent.com", "client_secret": "shh-secret"}


class FakeGoogle:
    def __init__(self):
        self.approved, self.pending, self.devices, self.refreshes = False, 0, [], []
        self.valid, self.next_access, self.refusing = set(), "ya29-secret-2", False
        self.calls, self.live, self.quota, self.limit = [], True, False, False

    async def device(self, req):
        self.devices.append(dict(await req.post()))
        return web.json_response({"device_code": "dev-1", "user_code": "GQVQ-JKEC", "verification_url": "https://www.google.com/device",
                                  "expires_in": 1800, "interval": 0.02})

    async def token(self, req):
        form = dict(await req.post())
        if form.get("client_secret") != "shh-secret":
            return web.json_response({"error": "invalid_client"}, status=401)
        if form.get("grant_type") == "refresh_token":
            self.refreshes.append(form)
            if self.refusing or form.get("refresh_token") != "1//refresh-secret":
                return web.json_response({"error": "invalid_grant"}, status=400)
            self.valid.add(self.next_access)
            return web.json_response({"access_token": self.next_access, "expires_in": 3599, "token_type": "Bearer"})
        if not self.approved:
            self.pending += 1
            return web.json_response({"error": "authorization_pending"}, status=428)
        self.valid.add("ya29-secret-1")
        return web.json_response({"access_token": "ya29-secret-1", "refresh_token": "1//refresh-secret", "expires_in": 3599, "token_type": "Bearer"})

    async def api(self, req):
        path = "/" + req.match_info["tail"]
        body = await req.json() if req.can_read_body else None
        self.calls.append((req.method, path, dict(req.query), body))
        if req.headers.get("Authorization", "")[7:] not in self.valid:
            return web.json_response({"error": {"code": 401, "message": "Invalid Credentials"}}, status=401)
        if self.quota:
            return web.json_response({"error": {"code": 403, "message": "quota", "errors": [{"reason": "quotaExceeded"}]}}, status=403)
        if self.limit:
            return web.json_response({"error": {"code": 429, "message": "slow"}}, status=429, headers={"Retry-After": "60"})
        if path == "/liveBroadcasts":
            live = [{"id": "vid1", "snippet": {"title": "My stream", "liveChatId": "chat1"}}]
            return web.json_response({"items": live if self.live else []})
        if path == "/channels":
            return web.json_response({"items": [{"statistics": {"subscriberCount": "1234", "hiddenSubscriberCount": False}}]})
        if path == "/videos":
            return web.json_response({"items": [{"liveStreamingDetails": {"concurrentViewers": "56"}, "statistics": {"likeCount": "7"}}]})
        return web.json_response({"id": "m1"})

    def last(self):
        return self.calls[-1]


class Host:
    def __init__(self, http):
        self.state, self.data, self.http = {}, Path(os.environ["DASHHUB_DATA"]), http

    def set_state(self, key, value):
        self.state[key] = value

    def kick(self, *_):
        pass


async def until(check, seconds=5):
    for _ in range(int(seconds * 20)):
        if check():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("timed out")


async def main():
    fake = FakeGoogle()
    app = web.Application()
    app.router.add_post("/oauth/device/code", fake.device)
    app.router.add_post("/oauth/token", fake.token)
    app.router.add_route("*", "/youtube/v3/{tail:.*}", fake.api)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]
    yt.API, yt.AUTH, yt.INTERVAL, yt.RETRY = f"http://127.0.0.1:{port}/youtube/v3", f"http://127.0.0.1:{port}/oauth", 0, 0.05
    session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8))
    host = Host(session)
    state = lambda: host.state["youtube"]  # noqa: E731
    file = host.data / "plugins" / "youtube.token.json"

    async def tick(plugin):
        s = await plugin.poll()
        if s is not None:
            host.set_state("youtube", s)

    plugin = yt.YouTube(host, HERE)
    plugin.config = {"client_id": CONFIG["client_id"]}
    await plugin.start()
    assert plugin.problem == "setup" and "secret" in plugin.status() and state() == yt.BLANK and not fake.devices

    plugin.config = {**CONFIG, "client_secret": "wrong"}
    await plugin.configure()
    await until(lambda: plugin.problem == "bad_client")
    assert "Check them in the settings" in plugin.status()

    fake.devices.clear()
    plugin.config = dict(CONFIG)
    await plugin.configure()
    await until(lambda: plugin.problem == "signin" and fake.pending)
    assert "https://www.google.com/device" in plugin.status() and "GQVQ-JKEC" in plugin.status()
    assert fake.devices == [{"client_id": CONFIG["client_id"], "scope": "https://www.googleapis.com/auth/youtube.force-ssl"}]
    fake.approved = True
    await until(lambda: plugin.problem == "connecting")
    saved = json.loads(file.read_text("utf-8"))
    assert saved["refresh_token"] == "1//refresh-secret" and "client_secret" not in saved

    count = len(fake.calls)
    await tick(plugin)
    s = state()
    assert s == {"connected": True, "live": True, "viewers": 56, "title": "My stream", "subscribers": 1234, "likes": 7} and plugin.status() is None
    assert [c[1] for c in fake.calls[count:]] == ["/liveBroadcasts", "/channels", "/videos"]
    assert fake.calls[count][2] == {"part": "snippet", "broadcastStatus": "active"}
    assert fake.calls[count + 1][2] == {"part": "statistics", "mine": "true"}
    assert fake.calls[count + 2][2] == {"part": "liveStreamingDetails,statistics", "id": "vid1"}
    await plugin.stop()

    plugin = yt.YouTube(host, HERE)
    plugin.config = dict(CONFIG)
    await plugin.start()
    assert plugin.problem == "connecting" and len(fake.devices) == 1
    await tick(plugin)
    assert state()["connected"]

    fake.valid.clear()
    await tick(plugin)
    assert state()["connected"] and plugin.problem == "ready"
    assert fake.refreshes == [{**CONFIG, "refresh_token": "1//refresh-secret", "grant_type": "refresh_token"}]
    saved = json.loads(file.read_text("utf-8"))
    assert saved["access_token"] == "ya29-secret-2" and saved["refresh_token"] == "1//refresh-secret"

    await plugin.chat(text="hello chat")
    assert fake.last() == ("POST", "/liveChatMessages", {"part": "snippet"}, {"snippet": {
        "liveChatId": "chat1", "type": "textMessageEvent", "textMessageDetails": {"messageText": "hello chat"}}})
    try:
        await plugin.chat(text="  ")
        raise AssertionError("sent an empty message")
    except ValueError:
        pass

    plugin.chat_id = None
    await plugin.chat(text="again")
    assert [c[1] for c in fake.calls[-2:]] == ["/liveBroadcasts", "/liveChatMessages"]

    fake.live = False
    count = len(fake.calls)
    await tick(plugin)
    assert state() == {"connected": True, "live": False, "viewers": 0, "title": None, "subscribers": 1234, "likes": None}
    assert len(fake.calls) - count == 2
    try:
        await plugin.chat(text="anyone?")
        raise AssertionError("posted while offline")
    except RuntimeError as e:
        assert "not live" in str(e)
    assert fake.last()[1] == "/liveBroadcasts"

    fake.quota = True
    await tick(plugin)
    assert plugin.problem == "quota" and state() == yt.BLANK and "midnight" in plugin.status()
    assert plugin.due - time.monotonic() > 3000
    count = len(fake.calls)
    assert await plugin.poll() is None and len(fake.calls) == count
    fake.quota, plugin.due = False, 0

    fake.limit = True
    await tick(plugin)
    assert plugin.problem == "limited" and state() == yt.BLANK and "slow down" in plugin.status()
    assert await plugin.poll() is None
    fake.limit, plugin.due = False, 0
    await tick(plugin)
    assert state()["connected"]

    api, yt.API = yt.API, "http://127.0.0.1:9/youtube/v3"
    await tick(plugin)
    assert plugin.problem == "offline" and state()["subscribers"] is None and state()["live"] is None and "internet" in plugin.status()
    yt.API = api
    await tick(plugin)
    assert state()["connected"]

    kept = file.read_text("utf-8")
    plugin.config = {**CONFIG, "client_id": ""}
    await plugin.configure()
    assert not file.exists() and plugin.problem == "setup" and state() == yt.BLANK
    file.write_text(kept, "utf-8")
    plugin.config = dict(CONFIG)
    await plugin.configure()
    await tick(plugin)
    assert state()["connected"]

    fake.valid.clear()
    fake.refusing, fake.approved = True, False
    await tick(plugin)
    assert state() == yt.BLANK and not file.exists() and plugin.token is None
    await until(lambda: plugin.problem == "signin")
    assert len(fake.devices) == 2
    await plugin.stop()

    assert not any(a.get("do") == "youtube.chat" for p in yt.YouTube.presets for a in p["widget"].get("actions", []))
    assert not plugin.declared("action")["chat"][0]["short"]

    assert not any(secret in json.dumps(host.state) for secret in SECRETS)
    await session.close()
    await runner.cleanup()


out = io.StringIO()
with contextlib.redirect_stdout(out):
    asyncio.run(main())
assert not any(secret in out.getvalue() for secret in SECRETS), "a secret reached stdout"
sys.stdout.write(out.getvalue())
print("youtube: ok")
