import asyncio
import base64
import contextlib
import hashlib
import importlib.util
import io
import json
import os
import sys
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import aiohttp
from aiohttp import web
from aiohttp.test_utils import make_mocked_request

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("spotify_plugin", HERE / "plugin.py")
spotify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(spotify)

PORT = 8123
PLAYER = {
    "is_playing": True, "shuffle_state": False, "repeat_state": "off", "progress_ms": 12000,
    "device": {"id": "dev1", "name": "PC", "volume_percent": 42, "supports_volume": True},
    "item": {"type": "track", "uri": "spotify:track:T1", "name": "Song", "is_local": False,
             "artists": [{"name": "A"}, {"name": "B"}], "album": {"name": "Album", "images": [{"url": "https://i.scdn.co/image/cover"}]}, "duration_ms": 200000},
}
PREMIUM = (403, {"error": {"status": 403, "message": "Player command failed: Premium required", "reason": "PREMIUM_REQUIRED"}})
NO_DEVICE = (404, {"error": {"status": 404, "message": "Player command failed: No active device found", "reason": "NO_ACTIVE_DEVICE"}})


class FakeSpotify:
    def __init__(self):
        self.calls, self.grants = [], []
        self.challenge = None
        self.valid = "tok-1"
        self.refreshes = 0
        self.refresh_ok = True
        self.player = PLAYER
        self.liked = True
        self.override = None

    async def handle(self, req):
        path = req.path
        if path == "/api/token":
            form = dict(await req.post())
            self.grants.append(form)
            if form["client_id"] != "cid":
                return web.json_response({"error": "invalid_client"}, status=400)
            if form["grant_type"] == "authorization_code":
                digest = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).rstrip(b"=").decode()
                ok = form["code"] == "good-code" and digest == self.challenge \
                    and form["redirect_uri"] == f"http://127.0.0.1:{PORT}/p/spotify/callback"
                if not ok:
                    return web.json_response({"error": "invalid_grant"}, status=400)
                self.valid = "tok-1"
                return web.json_response({"access_token": "tok-1", "refresh_token": "ref-1", "expires_in": 3600})
            if not self.refresh_ok or form["refresh_token"] != "ref-1":
                return web.json_response({"error": "invalid_grant"}, status=400)
            self.refreshes += 1
            self.valid = f"tok-r{self.refreshes}"
            return web.json_response({"access_token": self.valid, "expires_in": 3600})
        if req.headers.get("Authorization") != f"Bearer {self.valid}":
            return web.json_response({"error": {"status": 401, "message": "The access token expired"}}, status=401)
        body = await req.json() if req.can_read_body else None
        self.calls.append((req.method, path.removeprefix("/v1"), dict(req.query), body))
        if self.override:
            status, data = self.override
            self.override = None
            if status == 429:
                return web.Response(status=429, headers={"Retry-After": "7"})
            return web.json_response(data, status=status)
        if path == "/v1/me/player" and req.method == "GET":
            return web.json_response(self.player) if self.player else web.Response(status=204)
        if path == "/v1/me/library/contains":
            return web.json_response([self.liked])
        if path == "/v1/me/playlists":
            offset = int(req.query["offset"])
            items = [{"uri": "spotify:playlist:P1", "name": "Mix"}, None] if offset == 0 else [{"uri": "spotify:playlist:P2", "name": "Chill"}]
            return web.json_response({"items": items, "next": "more" if offset == 0 else None})
        if path == "/v1/me/player/devices":
            return web.json_response({"devices": [{"id": "dev1", "name": "PC"}, {"id": None, "name": "Hidden"}, {"id": "dev2", "name": "Phone"}]})
        if path.startswith("/v1/playlists/"):
            return web.json_response({"snapshot_id": "s"}, status=201)
        return web.Response(status=204)


class Host:
    def __init__(self):
        self.state, self.data, self.settings = {}, Path(os.environ["DASHHUB_DATA"]), {"port": PORT}
        self.published = []
        self.http = None

    def set_state(self, key, value):
        self.state[key] = value
        self.published.append(json.dumps(value))

    def kick(self, *_):
        pass


def request(path, remote="127.0.0.1", **headers):
    return make_mocked_request("GET", path, headers=headers).clone(remote=remote)


async def refused(handler, req):
    try:
        await handler(req)
    except web.HTTPForbidden:
        return True
    return False


async def main():
    fake = FakeSpotify()
    app = web.Application()
    app.router.add_route("*", "/{tail:.*}", fake.handle)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]
    spotify.API, spotify.ACCOUNTS = f"http://127.0.0.1:{port}/v1", f"http://127.0.0.1:{port}"
    host = Host()
    host.http = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8))
    plugin = spotify.Spotify(host, HERE)
    plugin.config = {"client_id": ""}
    await plugin.start()
    state = lambda: host.state["spotify"]  # noqa: E731
    redirect = f"http://127.0.0.1:{PORT}/p/spotify/callback"

    host.set_state("spotify", await plugin.poll())
    assert "developer.spotify.com" in plugin.status() and redirect in plugin.status()
    assert state()["connected"] is False and state()["playing"] is None and state()["liked"] is None and state()["volume"] is None

    plugin.config = {"client_id": "cid"}
    host.set_state("spotify", await plugin.poll())
    assert f"http://127.0.0.1:{PORT}/p/spotify/login" in plugin.status() and redirect in plugin.status()
    assert state()["connected"] is False and not fake.calls

    assert await refused(plugin.login, request("/p/spotify/login", remote="192.168.1.5"))
    try:
        await plugin.login(request("/p/spotify/login"))
        raise AssertionError("no redirect")
    except web.HTTPFound as found:
        url = urlsplit(found.location)
    q = {k: v[0] for k, v in parse_qs(url.query).items()}
    assert f"{url.scheme}://{url.netloc}{url.path}" == spotify.ACCOUNTS + "/authorize"
    assert q["client_id"] == "cid" and q["response_type"] == "code" and q["redirect_uri"] == redirect
    assert q["code_challenge_method"] == "S256" and len(q["code_challenge"]) == 43 and q["state"]
    assert set(q["scope"].split()) == set(spotify.SCOPES.split())
    fake.challenge = q["code_challenge"]
    verifier = plugin.pending[q["state"]]

    resp = await plugin.callback(request("/p/spotify/callback?code=good-code&state=wrong"))
    assert resp.status == 400 and not plugin.file.exists() and not fake.grants
    assert await refused(plugin.callback, request(f"/p/spotify/callback?code=good-code&state={q['state']}", remote="10.0.0.2"))
    resp = await plugin.callback(request(f"/p/spotify/callback?code=good-code&state={q['state']}"))
    assert resp.status == 200 and "close this tab" in resp.text
    assert fake.grants[-1]["grant_type"] == "authorization_code" and fake.grants[-1]["code_verifier"] == verifier
    assert json.loads(plugin.file.read_text("utf-8"))["refresh_token"] == "ref-1"
    assert plugin.file.parent == host.data / "plugins"
    resp = await plugin.callback(request(f"/p/spotify/callback?code=good-code&state={q['state']}"))
    assert resp.status == 400

    host.set_state("spotify", await plugin.poll())
    at = state().pop("at")
    assert state() == {"connected": True, "playing": True, "track": "Song", "artist": "A, B", "album": "Album", "liked": True,
                       "shuffle": False, "repeat": "off", "device": "PC", "volume": 0.42, "premium": None,
                       "art": "https://i.scdn.co/image/cover", "pos": 12.0, "dur": 200.0}
    fake.player["progress_ms"] = 13000
    host.set_state("spotify", await plugin.poll())
    assert state()["pos"] == 12.0 and state()["at"] == at
    fake.player["progress_ms"] = 90000
    host.set_state("spotify", await plugin.poll())
    assert state()["pos"] == 90.0 and state()["at"] >= at
    assert fake.calls[-1][:3] == ("GET", "/me/library/contains", {"uris": "spotify:track:T1"})
    assert "Signed in" in plugin.status() and "/p/spotify/logout" in plugin.status()

    fake.valid = "revoked"
    fake.refresh_ok = True
    fake.calls.clear()
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"] and fake.grants[-1]["grant_type"] == "refresh_token" and fake.refreshes == 1
    saved = json.loads(plugin.file.read_text("utf-8"))
    assert saved["access_token"] == "tok-r1" and saved["refresh_token"] == "ref-1"

    async def hit(coro):
        fake.calls.clear()
        await coro
        return fake.calls[-1]
    assert await hit(plugin.like()) == ("DELETE", "/me/library", {"uris": "spotify:track:T1"}, None)
    assert await hit(plugin.shuffle()) == ("PUT", "/me/player/shuffle", {"state": "true"}, None)
    assert await hit(plugin.repeat()) == ("PUT", "/me/player/repeat", {"state": "context"}, None)
    assert await hit(plugin.playlist("spotify:playlist:P1")) == ("PUT", "/me/player/play", {}, {"context_uri": "spotify:playlist:P1"})
    assert await hit(plugin.add("spotify:playlist:P1")) == ("POST", "/playlists/P1/items", {}, {"uris": ["spotify:track:T1"]})
    assert await hit(plugin.device("dev2")) == ("PUT", "/me/player", {}, {"device_ids": ["dev2"]})
    assert await hit(plugin.toggle()) == ("PUT", "/me/player/pause", {}, None)
    assert await hit(plugin.seek(42.5)) == ("PUT", "/me/player/seek", {"position_ms": "42500"}, None)
    assert await hit(plugin.next()) == ("POST", "/me/player/next", {}, None)
    assert await hit(plugin.prev()) == ("POST", "/me/player/previous", {}, None)
    assert await hit(plugin.volume(0.5)) == ("PUT", "/me/player/volume", {"volume_percent": "50"}, None)
    assert plugin.premium is True
    try:
        await plugin.playlist("")
        raise AssertionError("played nothing")
    except ValueError as e:
        assert "playlist" in str(e)

    resp = await plugin.playlists_route(request("/p/spotify/playlists"))
    assert json.loads(resp.text) == [{"value": "spotify:playlist:P1", "label": "Mix"}, {"value": "spotify:playlist:P2", "label": "Chill"}]
    resp = await plugin.devices_route(request("/p/spotify/devices"))
    assert json.loads(resp.text) == [{"value": "dev1", "label": "PC"}, {"value": "dev2", "label": "Phone"}]
    assert await refused(plugin.devices_route, request("/p/spotify/devices", remote="192.168.1.5"))

    for reply, words in ((PREMIUM, "Premium"), (NO_DEVICE, "No device")):
        fake.override = reply
        try:
            await plugin.next()
            raise AssertionError("no error")
        except spotify.SpotifyError as e:
            assert words in str(e), str(e)
    assert plugin.premium is False

    fake.player = None
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"] and state()["playing"] is False and state()["track"] is None and state()["liked"] is None
    fake.player = PLAYER

    fake.override = (429, None)
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"] is False and state()["playing"] is None and "slow down" in plugin.status() and "7 s" in plugin.status()
    fake.calls.clear()
    host.set_state("spotify", await plugin.poll())
    assert not fake.calls and state()["connected"] is False
    plugin.until = 0
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"]

    spotify.API = "http://127.0.0.1:9/v1"
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"] is False and "internet" in plugin.status() and plugin.file.exists()
    spotify.API = f"http://127.0.0.1:{port}/v1"

    fake.valid, fake.refresh_ok = "other", False
    host.set_state("spotify", await plugin.poll())
    assert state()["connected"] is False and not plugin.file.exists() and "/p/spotify/login" in plugin.status()

    plugin.tokens = {"access_token": "tok-x", "refresh_token": "ref-1", "expires_at": 9e9}
    plugin.file.write_text(json.dumps(plugin.tokens), "utf-8")
    assert await refused(plugin.logout, request("/p/spotify/logout", **{"Sec-Fetch-Site": "cross-site"}))
    resp = await plugin.logout(request("/p/spotify/logout", **{"Sec-Fetch-Site": "none"}))
    assert resp.status == 200 and not plugin.file.exists() and plugin.tokens is None and state()["connected"] is False

    published = "\n".join(host.published)
    for secret in ("tok-1", "tok-r1", "tok-x", "ref-1", verifier):
        assert secret not in published

    await host.http.close()
    await runner.cleanup()
    return verifier


out = io.StringIO()
with contextlib.redirect_stdout(out):
    verifier = asyncio.run(main())
for secret in ("tok-1", "tok-r1", "ref-1", verifier):
    assert secret not in out.getvalue()
print("spotify: ok")
