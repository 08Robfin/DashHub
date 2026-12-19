import asyncio
import base64
import contextlib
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
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()

spec = importlib.util.spec_from_file_location("kick_plugin", HERE / "plugin.py")
kk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kk)

SECRETS = ("tok-secret-1", "tok-secret-2", "ref-secret-1", "ref-secret-2", "app-secret")
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
PEM = KEY.public_key().public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo).decode()


class FakeKick:
    def __init__(self):
        self.grants, self.calls, self.subs, self.valid = [], [], [], set()
        self.refreshable = {"ref-secret-1": ("tok-secret-2", "ref-secret-2")}
        self.live, self.keys = True, 0

    async def token(self, req):
        form = dict(await req.post())
        self.grants.append(form)
        if form.get("client_secret") != "app-secret":
            return web.json_response({"error": "invalid_client"}, status=401)
        if form["grant_type"] == "authorization_code":
            self.valid.add("tok-secret-1")
            return web.json_response({"access_token": "tok-secret-1", "refresh_token": "ref-secret-1", "expires_in": 3600, "scope": kk.SCOPES})
        pair = self.refreshable.pop(form.get("refresh_token"), None)
        if not pair:
            return web.json_response({"error": "invalid_grant"}, status=400)
        self.valid.add(pair[0])
        return web.json_response({"access_token": pair[0], "refresh_token": pair[1], "expires_in": 3600})

    async def api(self, req):
        path = "/" + req.match_info["tail"]
        if path == "/public-key":
            self.keys += 1
            return web.json_response({"data": {"public_key": PEM}, "message": "OK"})
        body = await req.json() if req.can_read_body else None
        self.calls.append((req.method, path, body))
        if req.headers.get("Authorization", "")[7:] not in self.valid:
            return web.json_response({"message": "Unauthorized"}, status=401)
        if path == "/channels":
            stream = {"is_live": self.live, "viewer_count": 31, "start_time": "2026-12-04T10:00:00Z"} if self.live else \
                {"is_live": False, "viewer_count": 0, "start_time": "0001-01-01T00:00:00Z"}
            return web.json_response({"data": [{"broadcaster_user_id": 42, "slug": "me", "stream_title": "Hello",
                                                "category": {"id": 1, "name": "Chess"}, "active_subscribers_count": 7,
                                                "stream": stream}], "message": "OK"})
        if path == "/events/subscriptions" and req.method == "GET":
            return web.json_response({"data": [{"id": "s0", "event": "channel.followed", "version": 1, "method": "webhook",
                                                "broadcaster_user_id": 42}], "message": "OK"})
        if path == "/events/subscriptions" and req.method == "POST":
            self.subs.append(body)
            return web.json_response({"data": [{"name": e["name"], "version": 1, "subscription_id": "s", "error": "nope" if e["name"] == "kicks.gifted" else None}
                                               for e in body["events"]], "message": "OK"})
        return web.json_response({"message": "Not found"}, status=404)


class Host:
    def __init__(self, http):
        self.state, self.data, self.http, self.notes, self.kicks = {}, Path(os.environ["DASHHUB_DATA"]), http, [], 0
        self.settings = {"port": 4545}

    def set_state(self, key, value):
        self.state[key] = value

    def notify(self, app, title, body="", sticky=False, **_):
        self.notes.append((app, title, body))

    def kick(self, *_):
        self.kicks += 1


class Request(dict):
    def __init__(self, query=None, remote="127.0.0.1", headers=None, body=b""):
        super().__init__(role="admin")
        self.query, self.remote, self.headers, self.body = query or {}, remote, headers or {}, body

    @property
    def content_length(self):
        return len(self.body)

    async def read(self):
        return self.body


def signed(kind, event, message="m1", key=KEY, timestamp="2026-12-04T10:00:00Z"):
    body = json.dumps(event).encode()
    signature = key.sign(f"{message}.{timestamp}.".encode() + body, padding.PKCS1v15(), hashes.SHA256())
    return Request(headers={"Kick-Event-Message-Id": message, "Kick-Event-Message-Timestamp": timestamp, "Kick-Event-Type": kind,
                            "Kick-Event-Signature": base64.b64encode(signature).decode()}, body=body)


async def status_of(call):
    try:
        return (await call).status
    except web.HTTPException as e:
        return e.status


async def main():
    fake = FakeKick()
    app = web.Application()
    app.router.add_post("/oauth/token", fake.token)
    app.router.add_route("*", "/public/v1/{tail:.*}", fake.api)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    port = site._server.sockets[0].getsockname()[1]
    kk.API, kk.AUTH, kk.INTERVAL, kk.CHAT_EVERY = f"http://127.0.0.1:{port}/public/v1", f"http://127.0.0.1:{port}/oauth", 0, 0.05
    session = aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=8))
    host = Host(session)
    state = lambda: host.state["kick"]  # noqa: E731
    file = host.data / "plugins" / "kick.token.json"

    plugin = kk.Kick(host, HERE)
    await plugin.start()
    assert plugin.problem == "setup" and "Client Secret" in plugin.status() and state() == kk.BLANK
    assert await plugin.poll() is None and await status_of(plugin.login(Request())) == 400

    plugin.config = {"client_id": "cid", "client_secret": "wrong"}
    await plugin.configure()
    assert plugin.problem == "signin" and "http://localhost:4545/p/kick/callback" in plugin.status()
    assert await status_of(plugin.login(Request(remote="192.168.1.9"))) == 403
    try:
        await plugin.login(Request())
        raise AssertionError("no redirect")
    except web.HTTPFound as e:
        location = e.location
    sent = parse_qs(urlsplit(location).query)
    assert location.startswith(kk.AUTH + "/authorize?") and sent["redirect_uri"] == ["http://localhost:4545/p/kick/callback"]
    assert sent["code_challenge_method"] == ["S256"] and sent["scope"] == [kk.SCOPES] and sent["client_id"] == ["cid"]
    page = await plugin.callback(Request({"state": sent["state"][0], "code": "c1"}))
    assert page.status == 400 and plugin.problem == "bad_client" and not file.exists()
    assert await status_of(plugin.callback(Request({"state": sent["state"][0], "code": "c1"}))) == 400

    plugin.config = {"client_id": "cid", "client_secret": "app-secret"}
    await plugin.configure()
    try:
        await plugin.login(Request())
    except web.HTTPFound as e:
        location = e.location
    sent = parse_qs(urlsplit(location).query)
    page = await plugin.callback(Request({"state": sent["state"][0], "code": "c2"}))
    assert page.status == 200 and plugin.problem == "connecting"
    grant = fake.grants[-1]
    assert grant["grant_type"] == "authorization_code" and grant["code"] == "c2" and grant["code_verifier"]
    assert grant["redirect_uri"] == "http://localhost:4545/p/kick/callback"
    assert json.loads(file.read_text("utf-8"))["refresh_token"] == "ref-secret-1"

    host.set_state("kick", await plugin.poll())
    s = state()
    assert s["connected"] and s["live"] is True and s["viewers"] == 31 and s["title"] == "Hello" and s["category"] == "Chess"
    assert s["started"] == 1796378400 and s["subscribers"] == 7 and s["events"] is True and plugin.status() is None
    assert len(fake.subs) == 1 and fake.subs[0]["broadcaster_user_id"] == 42 and fake.subs[0]["method"] == "webhook"
    assert [e["name"] for e in fake.subs[0]["events"]] == [n for n in kk.EVENTS if n != "channel.followed"]
    await plugin.poll()
    assert len(fake.subs) == 1

    fake.live = False
    host.set_state("kick", await plugin.poll())
    assert state()["live"] is False and state()["viewers"] == 0 and state()["started"] is None and state()["uptime"] is None

    fake.valid.discard("tok-secret-1")
    host.set_state("kick", await plugin.poll())
    assert state()["connected"] and fake.grants[-1]["grant_type"] == "refresh_token"
    assert json.loads(file.read_text("utf-8"))["access_token"] == "tok-secret-2"

    assert (await plugin.webhook(signed("channel.followed", {"broadcaster": {"user_id": 42}, "follower": {"username": "ana"}}))).status == 200
    assert host.state["kick_feed"][-1]["title"] == "ana followed" and host.notes[-1] == ("Kick", "ana followed", "")
    assert (await plugin.webhook(signed("channel.followed", {"broadcaster": {"user_id": 42}, "follower": {"username": "ana"}}))).status == 200
    assert len(host.state["kick_feed"]) == 1
    assert await status_of(plugin.webhook(signed("channel.followed", {"broadcaster": {"user_id": 42}}, "m2",
                                                 key=rsa.generate_private_key(public_exponent=65537, key_size=2048)))) == 403
    forged = signed("channel.followed", {"broadcaster": {"user_id": 42}, "follower": {"username": "eve"}}, "m3")
    forged.body = json.dumps({"broadcaster": {"user_id": 42}, "follower": {"username": "mallory"}}).encode()
    assert await status_of(plugin.webhook(forged)) == 403 and len(host.state["kick_feed"]) == 1
    assert fake.keys == 1
    big = signed("channel.followed", {"pad": "x" * (kk.MAX_BODY + 10)}, "m4")
    assert await status_of(plugin.webhook(big)) == 413

    await plugin.webhook(signed("channel.followed", {"broadcaster": {"user_id": 99}, "follower": {"username": "other"}}, "m5"))
    assert len(host.state["kick_feed"]) == 1
    await plugin.webhook(signed("channel.subscription.renewal", {"broadcaster": {"user_id": 42}, "subscriber": {"username": "bo"}, "duration": 3}, "m6"))
    await plugin.webhook(signed("channel.subscription.new", {"broadcaster": {"user_id": 42}, "subscriber": {"username": "cy"}, "duration": 1}, "m7"))
    await plugin.webhook(signed("channel.subscription.gifts", {"broadcaster": {"user_id": 42}, "gifter": {"is_anonymous": True, "username": None},
                                                              "giftees": [{}, {}]}, "m8"))
    plugin.config["banners"] = ["follow"]
    await plugin.webhook(signed("kicks.gifted", {"broadcaster": {"user_id": 42}, "sender": {"username": "dee"},
                                                 "gift": {"amount": 500, "message": "gg"}}, "m9"))
    titles = [e["title"] for e in host.state["kick_feed"]]
    assert titles[1:] == ["bo subscribed for 3 months", "cy subscribed", "Someone gifted 2 subs", "dee sent 500 Kicks"], titles
    assert host.state["kick_feed"][-1]["body"] == "gg" and host.notes[-1][1] == "Someone gifted 2 subs"
    kicks = host.kicks
    await plugin.webhook(signed("livestream.status.updated", {"broadcaster": {"user_id": 42}, "is_live": True}, "m10"))
    assert host.state["kick_feed"][-1]["title"] == "You're live" and host.kicks == kicks + 1 and plugin.due == 0

    await plugin.webhook(signed("chat.message.sent", {"message_id": "c1", "broadcaster": {"user_id": 42},
                                                      "sender": {"username": "eli", "identity": {"username_color": "#FF5733"}},
                                                      "content": "Hi [emote:37226:KEKW]"}, "m11"))
    await plugin.webhook(signed("chat.message.sent", {"message_id": "c2", "broadcaster": {"user_id": 42},
                                                      "sender": {"username": "fay", "identity": {"username_color": "red;x"}}, "content": "yo"}, "m12"))
    await asyncio.sleep(0.15)
    assert host.state["kick_chat"] == [{"id": "c1", "name": "eli", "color": "#FF5733", "text": "Hi KEKW"},
                                       {"id": "c2", "name": "fay", "color": "", "text": "yo"}]
    with contextlib.redirect_stdout(io.StringIO()):
        await plugin.webhook(signed("channel.subscription.renewal", {"broadcaster": {"user_id": 42}, "duration": "x"}, "m13"))

    plugin.test("gift")
    assert host.state["kick_feed"][-1]["title"] == "Test gifted 3 subs"

    plugin.config = {"client_id": "other", "client_secret": "app-secret"}
    await plugin.configure()
    assert not file.exists() and plugin.token is None and state() == kk.BLANK and host.state["kick_chat"] == []
    await plugin.stop()

    assert not any(secret in json.dumps([host.state, host.notes]) for secret in SECRETS)
    assert set(plugin.declared("action")) == {"test"}
    await session.close()
    await runner.cleanup()


out = io.StringIO()
with contextlib.redirect_stdout(out):
    asyncio.run(main())
assert not any(secret in out.getvalue() for secret in SECRETS), "a secret reached stdout"
assert "kick: no kicks.gifted events (nope)" in out.getvalue()
sys.stdout.write(out.getvalue())
print("kick: ok")
