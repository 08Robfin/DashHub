import asyncio
import contextlib
import importlib.util
import io
import json
import os
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import aiohttp
from aiohttp import WSCloseCode, web

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / "server"))
os.environ["DASHHUB_DATA"] = tempfile.mkdtemp()
spec = importlib.util.spec_from_file_location("ha_plugin", HERE / "plugin.py")
ha = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ha)

from dashhub import logic  # noqa: E402

TOKEN = "secret-long-lived-token"
CODE = "4321"
JPEG = b"\xff\xd8camera-frame"
PNG = b"\x89PNGcover"


def entity(eid, state, name, **attrs):
    return {"entity_id": eid, "state": state, "attributes": {"friendly_name": name, "ip_address": "10.0.0.9", **attrs}}


class FakeHA:
    def __init__(self):
        self.states = {s["entity_id"]: s for s in [
            entity("light.desk", "off", "Desk lamp", supported_color_modes=["color_temp"]),
            entity("light.ceiling", "on", "Ceiling", brightness=128, supported_color_modes=["xy", "color_temp"], effect_list=["rainbow"]),
            entity("light.kitchen", "on", "Kitchen light", supported_color_modes=["onoff"]),
            entity("sensor.power", "312.4567", "Power", unit_of_measurement="W", device_class="power"),
            entity("sensor.noise", "41.23789", "Noise", unit_of_measurement="dB"),
            entity("sensor.living_temp", "21.44", "Living temperature", unit_of_measurement="°C", device_class="temperature"),
            entity("sensor.living_humidity", "48", "Living humidity", unit_of_measurement="%", device_class="humidity"),
            entity("scene.movie", "2026-12-01T10:00:00+00:00", "Movie night"), entity("script.goodnight", "off", "Good night"),
            entity("lock.front_door", "locked", "Front door"), entity("alarm_control_panel.home", "armed_away", "Alarm"),
            entity("cover.blind", "open", "Blind", current_position=80, device_class="blind"),
            entity("cover.garage", "closed", "Garage", device_class="garage"),
            entity("valve.garden", "open", "Garden valve", current_position=100),
            entity("fan.bedroom", "on", "Bedroom fan", percentage=30, oscillating=False, preset_modes=["sleep"]),
            entity("media_player.tv", "playing", "TV", volume_level=0.25, is_volume_muted=False, source="Netflix", source_list=["Netflix", "HDMI 1"],
                   media_title="Song", media_artist="Band", media_album_name="Album", media_duration=200, media_position=12,
                   media_position_updated_at="2026-12-01T10:00:00+00:00", entity_picture="/api/media_player_proxy/media_player.tv?token=abc"),
            entity("media_player.radio", "idle", "Radio"),
            entity("climate.living", "heat", "Thermostat", temperature=21, current_temperature=19.5, min_temp=7, max_temp=35,
                   target_temp_step=0.5, hvac_modes=["off", "heat"], preset_modes=["eco", "comfort"], preset_mode="comfort"),
            entity("vacuum.robot", "docked", "Robot"), entity("humidifier.bedroom", "on", "Humidifier", humidity=40, min_humidity=30, max_humidity=80),
            entity("input_number.delay", "5", "Delay", min=0, max=10, step=1), entity("number.offset", "0.5", "Offset", min=0, max=2, step=0.1),
            entity("input_select.mode", "Day", "House mode", options=["Day", "Night"]), entity("select.profile", "A", "Profile", options=["A", "B"]),
            entity("counter.guests", "2", "Guests"), entity("timer.oven", "idle", "Oven timer"), entity("automation.morning", "on", "Morning"),
            entity("button.restart", "unknown", "Restart"), entity("update.core", "on", "Core update"), entity("switch.heater", "off", "Heater"),
            entity("switch.hidden", "on", "Hidden"), entity("switch.diag", "on", "Diagnostic"), entity("camera.door", "idle", "Door camera"),
            entity("todo.shopping", "1", "Shopping"), entity("tts.piper", "unknown", "Piper"), entity("notify.kitchen_display", "unknown", "Kitchen display"),
        ]}
        self.todo = [{"summary": "Milk", "uid": "u1", "status": "needs_action"}, {"summary": "Eggs", "uid": "u2", "status": "completed"}]
        self.calls, self.events, self.sockets, self.subs, self.seen_auth, self.external_auth = [], [], set(), {}, [], "unset"

    async def socket(self, req):
        ws = web.WebSocketResponse()
        await ws.prepare(req)
        await ws.send_json({"type": "auth_required", "ha_version": "2026.12.0"})
        auth = await ws.receive_json()
        if auth.get("access_token") != TOKEN:
            await ws.send_json({"type": "auth_invalid", "message": "Invalid access token or password"})
            await ws.close()
            return ws
        await ws.send_json({"type": "auth_ok", "ha_version": "2026.12.0"})
        self.sockets.add(ws)
        try:
            async for msg in ws:
                d = json.loads(msg.data)
                await ws.send_str(json.dumps(self.answer(d)))
        finally:
            self.sockets.discard(ws)
        return ws

    def answer(self, d):
        ok = lambda result=None: [{"id": d["id"], "type": "result", "success": True, "result": result}]  # noqa: E731
        kind = d["type"]
        if kind == "get_states":
            return ok(list(self.states.values()))
        if kind == "subscribe_events":
            self.subs[d["event_type"]] = d["id"]
            return ok()
        if kind == "persistent_notification/subscribe":
            self.subs["persistent"] = d["id"]
            return ok()
        if kind == "config/area_registry/list":
            return ok([{"area_id": "living_room", "name": "Living room"}, {"area_id": "kitchen", "name": "Kitchen"}])
        if kind == "config/device_registry/list":
            return ok([{"id": "dev1", "area_id": "living_room", "name": "Desk"}])
        if kind == "config/entity_registry/list_for_display":
            room = lambda eid, **more: {"ei": eid, "pl": "demo", "lb": [], "ai": "living_room", **more}  # noqa: E731
            return ok({"entity_categories": {"0": "config", "1": "diagnostic"}, "entities": [
                room("light.ceiling"), {"ei": "light.desk", "pl": "demo", "lb": [], "di": "dev1"}, room("sensor.living_temp"),
                room("sensor.living_humidity"), room("climate.living"), room("cover.blind"), room("media_player.tv"),
                room("switch.hidden", hb=True), room("switch.diag", ec=1), {"ei": "light.kitchen", "pl": "demo", "lb": [], "ai": "kitchen"},
                {"ei": "sensor.power", "pl": "demo", "lb": [], "dp": 1}]})
        if kind == "get_services":
            return ok({"notify": {"mobile_app_phone": {}, "send_message": {}}, "tts": {"speak": {}, "google_translate_say": {}}})
        if kind == "fire_event":
            self.events.append((d["event_type"], d.get("event_data")))
            return ok({"context": {}})
        if kind == "call_service":
            return self.service(d, ok)
        return [{"id": d["id"], "type": "result", "success": False, "error": {"code": "unknown_command", "message": "Unknown command."}}]

    def service(self, d, ok):
        target = (d.get("target") or {}).get("entity_id")
        self.calls.append((d["domain"], d["service"], target, d.get("service_data")))
        if d.get("target", {}).get("area_id"):
            self.calls[-1] += (d["target"]["area_id"],)
        if d["service"] == "alarm_arm_night":
            return [{"id": d["id"], "type": "result", "success": False,
                     "error": {"code": "service_validation_error", "message": f"Invalid code {CODE} for {TOKEN}"}}]
        if d["service"] == "get_items":
            return ok({"context": {}, "response": {target: {"items": self.todo}}})
        if d["service"] == "add_item":
            self.todo.append({"summary": d["service_data"]["item"], "uid": "u3", "status": "needs_action"})
        if d["service"] == "update_item":
            next(i for i in self.todo if i["uid"] == d["service_data"]["item"])["status"] = d["service_data"]["status"]
        if d["domain"] == "conversation":
            return ok({"context": {}, "response": {"response": {"speech": {"plain": {"speech": "Turned off the lights"}}}}})
        out = ok({"context": {}})
        if d["domain"] == "lock":
            self.states[target] = {**self.states[target], "state": "locked" if d["service"] == "lock" else "unlocked"}
            out.append(self.change(target))
        if d["domain"] == "light" and d["service"] == "toggle":
            self.states[target] = {**self.states[target], "state": "off" if self.states[target]["state"] == "on" else "on"}
            out.append(self.change(target))
        return out

    def change(self, eid):
        return {"id": self.subs["state_changed"], "type": "event", "event": {"event_type": "state_changed",
                "data": {"entity_id": eid, "new_state": self.states.get(eid)}}}

    async def send(self, message):
        for ws in list(self.sockets):
            await ws.send_json(message)

    async def push(self, eid, state):
        self.states[eid] = {**self.states[eid], "state": state}
        await self.send(self.change(eid))

    async def drop(self):
        for ws in list(self.sockets):
            await ws.close(code=WSCloseCode.GOING_AWAY)

    async def picture(self, req):
        self.seen_auth.append(req.headers.get("Authorization"))
        if req.headers.get("Authorization") != f"Bearer {TOKEN}":
            raise web.HTTPUnauthorized()
        return web.Response(body=JPEG if "camera_proxy" in req.path else PNG, content_type="image/jpeg" if "camera_proxy" in req.path else "image/png")

    async def external(self, req):
        self.external_auth = req.headers.get("Authorization")
        return web.Response(body=PNG, content_type="image/png")


class Host:
    def __init__(self):
        self.state, self.data, self.deck, self.banners, self.sent, self.http = {}, Path(os.environ["DASHHUB_DATA"]), {}, [], [], None

    def set_state(self, key, value):
        if self.state.get(key) != value:
            self.state[key] = value
            self.sent.append(key)

    def kick(self, *_):
        pass

    def notify(self, app, title, body="", sticky=False, *, approval_id=None, **_):
        self.banners.append((title, body))


def deck(*more):
    return {"pages": [{"id": "p", "widgets": [
        {"id": "w1", "type": "button", "actions": [{"do": "homeassistant.light", "light": "light.desk"}]},
        {"id": "w2", "type": "slider", "control": "homeassistant.brightness", "light": "light.ceiling"},
        {"id": "w3", "type": "value", "text": "{homeassistant.state.sensor.power} W"},
        {"id": "w4", "type": "homeassistant.room", "area": "living_room"},
        {"id": "w5", "type": "homeassistant.todo", "entity": "todo.shopping"},
        {"id": "w6", "type": "homeassistant.entity", "entity": "media_player.tv"}, *more]}],
        "automations": [{"id": "a", "trigger": {"kind": "when", "conds": [{"path": "homeassistant.on.lock.front_door", "op": "false"}]},
                         "actions": [{"do": "homeassistant.entity", "entity": "alarm_control_panel.home"}]}], "sequences": []}


async def until(check, seconds=5):
    for _ in range(int(seconds * 20)):
        if check():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("timed out")


async def refused(kind, call):
    try:
        await call
    except kind as e:
        return str(e)
    raise AssertionError("should have been refused")


def ask(**query):
    return SimpleNamespace(query=query)


async def listed(route, **query):
    return json.loads((await route(ask(**query))).body)


async def main():
    assert ha.ws_url("http://home.home/") == "ws://home.home/api/websocket"
    assert ha.ws_url("https://ha.example:8123") == "wss://ha.example:8123/api/websocket"
    assert ha.ws_url("home.home") == "" and ha.http_url("home.home") == ""
    assert ha.http_url("https://ha.example:8123/") == "https://ha.example:8123" and ha.http_url("http://h.home/ha/") == "http://h.home/ha"
    assert ha.number("21.50") == 21.5 and ha.number("312") == 312 and ha.number("nan") is None and ha.number("on") is None
    assert ha.nest({"light.desk": True, "sensor.power": 3}) == {"light": {"desk": True}, "sensor": {"power": 3}}

    fake = FakeHA()
    app = web.Application()
    app.router.add_get("/api/websocket", fake.socket)
    app.router.add_get("/api/camera_proxy/{eid}", fake.picture)
    app.router.add_get("/api/media_player_proxy/{eid}", fake.picture)
    app.router.add_get("/pic/external.png", fake.external)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "127.0.0.1", 0)
    await site.start()
    url = f"http://127.0.0.1:{site._server.sockets[0].getsockname()[1]}"
    fake.states["media_player.radio"]["attributes"]["entity_picture"] = f"{url}/pic/external.png"
    host = Host()
    host.http = aiohttp.ClientSession()
    host.deck = deck()
    state = lambda: host.state["homeassistant"]  # noqa: E731
    part = lambda name: host.state[f"homeassistant_{name}"]  # noqa: E731
    records = lambda: part("entities")[0]  # noqa: E731

    for config, problem, hint in (({"url": url, "token": ""}, "auth", "paste"), ({"url": url, "token": "nope"}, "auth", "refused"),
                                  ({"url": "home.home", "token": TOKEN}, "address", "address")):
        plugin = ha.HomeAssistant(host, HERE)
        plugin.config = config
        await plugin.start()
        await until(lambda: plugin.problem == problem)
        assert not state()["connected"] and hint in plugin.status()[1].lower()
        await plugin.stop()

    log = io.StringIO()
    with contextlib.redirect_stdout(log):
        plugin = ha.HomeAssistant(host, HERE)
        plugin.config = {"url": url, "token": TOKEN, "alarm_code": CODE, "event": "dashhub_notify", "persistent": True}
        await plugin.start()
        await until(lambda: state()["connected"])
        act = lambda: fake.calls[-1]  # noqa: E731

        # Watched entities
        used = {"light.desk", "light.ceiling", "sensor.power", "todo.shopping", "media_player.tv", "lock.front_door", "alarm_control_panel.home",
                "sensor.living_temp", "sensor.living_humidity", "climate.living", "cover.blind"}
        assert set(records()) == used == plugin.watched, set(records()) ^ used
        assert len(plugin.raw) == len(fake.states) and "sensor.noise" not in json.dumps(host.state)
        s = state()
        assert s["names"]["light"] == {"desk": "Desk lamp", "ceiling": "Ceiling"} and s["lights_on"] == 2
        assert s["on"]["light"] == {"desk": False, "ceiling": True} and s["on"]["lock"]["front_door"] is True
        assert s["brightness"] == {"light": {"desk": 0, "ceiling": 0.502}} and s["state"]["lock"]["front_door"] == "locked"
        assert s["state"]["sensor"] == {"power": 312.5, "living_temp": 21.44, "living_humidity": 48}
        assert s["current"]["climate"]["living"] == 19.5 and s["target"]["climate"]["living"] == 21 and s["level"]["cover"]["blind"] == 0.8
        assert logic.resolve(host.state, "homeassistant.state.sensor.power") == 312.5
        assert logic.render("{homeassistant.state.sensor.power} W", host.state) == "312.5 W"
        assert logic.test(host.state, "homeassistant.on.lock.front_door", "true") and logic.test(host.state, "homeassistant.state.sensor.power", ">", "300")
        assert records()["sensor.power"] == {"name": "Power", "state": 312.5, "on": False, "icon": "bolt", "unit": "W", "cls": "power"}
        assert records()["light.ceiling"]["level"] == 0.502 and records()["light.ceiling"]["color"] and records()["light.ceiling"]["effects"] == ["rainbow"]
        assert records()["climate.living"]["presets"] == ["eco", "comfort"] and records()["cover.blind"]["icon"] == "window"
        assert "10.0.0.9" not in json.dumps(host.state) and TOKEN not in json.dumps(host.state) and CODE not in json.dumps(host.state)

        host.deck = deck({"id": "w9", "type": "homeassistant.entity", "entity": "sensor.noise"})
        await plugin.poll()
        assert records()["sensor.noise"]["state"] == 41.24 and state()["state"]["sensor"]["noise"] == 41.24
        host.deck = deck()
        await plugin.poll()
        assert "sensor.noise" not in records()
        assert json.loads((await plugin._watch(ask(entity="sensor.noise,sensor.missing"))).body) == {"ok": True}
        assert "sensor.noise" in records() and "sensor.missing" not in plugin.asked

        host.sent.clear()
        await fake.push("counter.guests", "3")
        for n in range(15):
            await fake.push("sensor.power", str(400 + n))
        await until(lambda: state()["state"]["sensor"]["power"] == 414)
        assert host.sent.count("homeassistant_entities") <= 3 and plugin.raw["counter.guests"]["state"] == "3", host.sent
        host.sent.clear()
        await fake.push("sensor.power", "414.01")
        await fake.push("counter.guests", "4")
        await until(lambda: plugin.raw["counter.guests"]["state"] == "4")
        await asyncio.sleep(0.7)
        assert host.sent == []

        await fake.push("light.desk", "on")
        await until(lambda: state()["on"]["light"]["desk"] and state()["lights_on"] == 3)

        # Registries and rooms
        assert part("rooms") == {"living_room": {"name": "Living room", "lights": ["light.ceiling", "light.desk"], "temp": "sensor.living_temp",
                                                 "humidity": "sensor.living_humidity", "sensors": ["sensor.living_humidity", "sensor.living_temp"],
                                                 "things": ["light.ceiling", "light.desk", "climate.living", "cover.blind", "media_player.tv"],
                                                 "alerts": []}}
        assert records()["light.ceiling"]["area"] == "living_room" and part("meters") == []
        host.deck = deck({"id": "w8", "type": "homeassistant.home"}, {"id": "w9", "type": "homeassistant.energy"})
        await plugin.poll()
        assert set(part("rooms")) == {"kitchen", "living_room"} and part("meters") == ["sensor.power"]
        assert records()["light.kitchen"]["area"] == "kitchen"
        host.deck = deck({"id": "w8", "type": "homeassistant.lights", "area": "kitchen"})
        await plugin.poll()
        assert set(part("rooms")) == {"kitchen", "living_room"} and part("meters") == []
        host.deck = deck()
        await plugin.poll()
        assert set(part("rooms")) == {"living_room"}
        assert await listed(plugin._areas) == [{"value": "kitchen", "label": "Kitchen", "icon": "sofa"},
                                               {"value": "living_room", "label": "Living room", "icon": "sofa"}]

        # Media
        assert part("media") == {"media_player.tv": {"title": "Song", "artist": "Band", "album": "Album", "playing": True, "pos": 12, "dur": 200,
                                                     "at": 1796119200.0, "volume": 0.25, "muted": False, "source": "Netflix", "art": True}}

        # Pickers
        devices = await listed(plugin._list(None))
        assert {"value": "lock.front_door", "label": "Front door", "icon": "lock", "group": "lock"} in devices
        assert not any(d["value"].startswith(("sensor.", "camera.")) or d["value"] == "switch.hidden" for d in devices)
        assert [x["value"] for x in await listed(plugin._list("light"))] == ["light.ceiling", "light.desk", "light.kitchen"]
        assert [x["value"] for x in await listed(plugin._list(None), d="camera,todo")] == ["camera.door", "todo.shopping"]
        assert "sensor.noise" in [x["value"] for x in await listed(plugin._list(None), all="1")]
        assert [c["value"] for c in await listed(plugin._commands, entity="vacuum.robot")] == ["start", "pause", "stop", "dock", "locate"]
        assert await listed(plugin._commands, entity="sensor.power") == []
        assert await listed(plugin._options, entity="climate.living") == [
            {"value": "mode:off", "label": "off", "group": "Mode"}, {"value": "mode:heat", "label": "heat", "group": "Mode"},
            {"value": "preset:eco", "label": "eco", "group": "Preset"}, {"value": "preset:comfort", "label": "comfort", "group": "Preset"}]
        assert await listed(plugin._notifiers) == [{"value": "notify.mobile_app_phone", "label": "mobile_app_phone"},
                                                   {"value": "notify.kitchen_display", "label": "Kitchen display"}]
        assert await listed(plugin._voices) == [{"value": "tts.piper", "label": "Piper"}, {"value": "tts.google_translate_say", "label": "tts.google_translate_say"}]

        # Pictures
        shot = await plugin._camera(ask(entity="camera.door"))
        assert shot.body == JPEG and shot.content_type == "image/jpeg" and fake.seen_auth[-1] == f"Bearer {TOKEN}"
        art = await plugin._art(ask(entity="media_player.tv"))
        assert art.body == PNG and art.content_type == "image/png"
        assert (await plugin._art(ask(entity="media_player.radio"))).body == PNG and fake.external_auth is None
        for answer in (shot, art):
            assert TOKEN not in json.dumps(dict(answer.headers)) and TOKEN.encode() not in answer.body
        for route, eid in ((plugin._camera, "camera.missing"), (plugin._camera, "light.desk"), (plugin._art, "light.desk"), (plugin._art, "media_player.none")):
            await refused(web.HTTPNotFound, route(ask(entity=eid)))
        plugin.config["token"] = "expired"
        assert TOKEN not in str((await refused(web.HTTPBadGateway, plugin._camera(ask(entity="camera.door")))))
        plugin.config["token"] = TOKEN

        # Lights
        fake.calls.clear()
        await plugin.light("light.ceiling")
        await until(lambda: state()["on"]["light"]["ceiling"] is False)
        await plugin.light("light.ceiling", mode="on")
        await plugin.scene("scene.movie")
        await plugin.script("script.goodnight")
        await plugin.brightness(value=0.4, light="light.ceiling")
        await plugin.brightness(value=0, light="light.ceiling")
        await plugin.color("light.ceiling", color="#ff8800", level=60)
        await plugin.color("light.desk", kind="white", kelvin=2700)
        await refused(ValueError, plugin.color("light.desk", color="#00ff00"))
        assert fake.calls == [("light", "toggle", "light.ceiling", None), ("light", "turn_on", "light.ceiling", None),
                              ("scene", "turn_on", "scene.movie", None), ("script", "turn_on", "script.goodnight", None),
                              ("light", "turn_on", "light.ceiling", {"brightness_pct": 40}), ("light", "turn_off", "light.ceiling", None),
                              ("light", "turn_on", "light.ceiling", {"brightness_pct": 60, "rgb_color": [255, 136, 0]}),
                              ("light", "turn_on", "light.desk", {"color_temp_kelvin": 2700})]
        for call, eid in ((plugin.light, "lock.front_door"), (plugin.light, "light.missing"), (plugin.light, "")):
            await refused(ValueError, call(eid))

        # Levels
        fake.calls.clear()
        for eid, value in (("cover.blind", 0.3), ("valve.garden", 0.5), ("fan.bedroom", 0.5), ("fan.bedroom", 0), ("media_player.tv", 0.4),
                           ("climate.living", 0.5), ("input_number.delay", 0.34), ("number.offset", 0.26), ("humidifier.bedroom", 0.5), ("light.desk", 1)):
            await plugin.level(value=value, entity=eid)
        await plugin.set_level("cover.blind", percent=75)
        await plugin.level_tap("media_player.tv")
        assert fake.calls == [("cover", "set_cover_position", "cover.blind", {"position": 30}), ("valve", "set_valve_position", "valve.garden", {"position": 50}),
                              ("fan", "set_percentage", "fan.bedroom", {"percentage": 50}), ("fan", "turn_off", "fan.bedroom", None),
                              ("media_player", "volume_set", "media_player.tv", {"volume_level": 0.4}),
                              ("climate", "set_temperature", "climate.living", {"temperature": 21}),
                              ("input_number", "set_value", "input_number.delay", {"value": 3}), ("number", "set_value", "number.offset", {"value": 0.5}),
                              ("humidifier", "set_humidity", "humidifier.bedroom", {"humidity": 55}), ("light", "turn_on", "light.desk", {"brightness_pct": 100}),
                              ("cover", "set_cover_position", "cover.blind", {"position": 75}),
                              ("media_player", "volume_mute", "media_player.tv", {"is_volume_muted": True})]
        assert "Heater" in await refused(ValueError, plugin.level(value=0.5, entity="switch.heater"))
        assert "Garage" in await refused(ValueError, plugin.level(value=0.5, entity="cover.garage"))

        # Any device
        fake.calls.clear()
        await plugin.entity("lock.front_door")
        await until(lambda: state()["on"]["lock"]["front_door"] is False)
        assert records()["lock.front_door"]["icon"] == "lock-open" and logic.test(host.state, "homeassistant.on.lock.front_door", "false")
        await plugin.entity("alarm_control_panel.home")
        await plugin.entity("script.goodnight", mode="on")
        await plugin.entity("vacuum.robot")
        await plugin.entity("cover.garage")
        await plugin.entity("switch.heater", mode="off")
        assert fake.calls == [("lock", "unlock", "lock.front_door", None), ("alarm_control_panel", "alarm_disarm", "alarm_control_panel.home", {"code": CODE}),
                              ("script", "turn_on", "script.goodnight", None), ("vacuum", "start", "vacuum.robot", None),
                              ("cover", "open_cover", "cover.garage", None), ("homeassistant", "turn_off", "switch.heater", None)]
        assert "Power" in await refused(ValueError, plugin.entity("sensor.power"))

        # Commands
        fake.calls.clear()
        wanted = []
        for eid, commands in (("cover.blind", {"stop": "stop_cover"}), ("valve.garden", {"close": "close_valve"}),
                              ("vacuum.robot", {"start": "start", "pause": "pause", "dock": "return_to_base", "locate": "locate"}),
                              ("media_player.tv", {"play": "media_play", "pause": "media_pause", "next": "media_next_track",
                                                   "previous": "media_previous_track", "stop": "media_stop"}),
                              ("automation.morning", {"trigger": "trigger"}), ("counter.guests", {"increment": "increment", "decrement": "decrement", "reset": "reset"}),
                              ("timer.oven", {"start": "start", "pause": "pause", "cancel": "cancel"}), ("button.restart", {"press": "press"}),
                              ("update.core", {"install": "install"}), ("lock.front_door", {"open": "open"})):
            for name, service in commands.items():
                await plugin.command(eid, name)
                wanted.append((eid.split(".")[0], service, eid, None))
        for name in ("arm_home", "arm_away", "arm_vacation", "disarm"):
            await plugin.command("alarm_control_panel.home", name)
            wanted.append(("alarm_control_panel", f"alarm_{name}", "alarm_control_panel.home", {"code": CODE}))
        await plugin.command("media_player.tv", "mute")
        assert fake.calls == wanted + [("media_player", "volume_mute", "media_player.tv", {"is_volume_muted": True})]
        await plugin.seek("media_player.tv", 42.44)
        assert fake.calls[-1] == ("media_player", "media_seek", "media_player.tv", {"seek_position": 42.4})
        await refused(ValueError, plugin.command("cover.blind", "locate"))
        await refused(ValueError, plugin.command("cover.blind", ""))
        said = await refused(RuntimeError, plugin.command("alarm_control_panel.home", "arm_night"))
        assert said.startswith("Home Assistant refused: Invalid code") and CODE not in said and TOKEN not in said

        # Options and temperature
        fake.calls.clear()
        for eid, option in (("input_select.mode", "option:Night"), ("select.profile", "B"), ("climate.living", "mode:off"), ("climate.living", "preset:eco"),
                            ("climate.living", "eco"), ("fan.bedroom", "preset:sleep"), ("media_player.tv", "source:HDMI 1"), ("light.ceiling", "effect:rainbow")):
            await plugin.option(eid, option)
        await plugin.temperature("climate.living", value=22)
        await plugin.temperature("climate.living", kind="step", value=0.5)
        await plugin.temperature("climate.living", kind="step", value=-0.5)
        await plugin.temperature("climate.living", value=90)
        assert fake.calls == [("input_select", "select_option", "input_select.mode", {"option": "Night"}), ("select", "select_option", "select.profile", {"option": "B"}),
                              ("climate", "set_hvac_mode", "climate.living", {"hvac_mode": "off"}), ("climate", "set_preset_mode", "climate.living", {"preset_mode": "eco"}),
                              ("climate", "set_preset_mode", "climate.living", {"preset_mode": "eco"}), ("fan", "set_preset_mode", "fan.bedroom", {"preset_mode": "sleep"}),
                              ("media_player", "select_source", "media_player.tv", {"source": "HDMI 1"}), ("light", "turn_on", "light.ceiling", {"effect": "rainbow"}),
                              ("climate", "set_temperature", "climate.living", {"temperature": 22}), ("climate", "set_temperature", "climate.living", {"temperature": 21.5}),
                              ("climate", "set_temperature", "climate.living", {"temperature": 20.5}), ("climate", "set_temperature", "climate.living", {"temperature": 35})]
        assert "Dusk" in await refused(ValueError, plugin.option("input_select.mode", "option:Dusk"))
        await refused(ValueError, plugin.option("switch.heater", "x"))
        await refused(ValueError, plugin.temperature("climate.living", value="warm"))
        await refused(ValueError, plugin.temperature("light.desk", value=20))

        # Notifications, speech, Assist, areas, events
        fake.calls.clear()
        await plugin.send_notification("notify.mobile_app_phone", "Laundry", "The wash is done")
        await plugin.send_notification("notify.kitchen_display", "", "Dinner")
        await plugin.speak("media_player.tv", "Dinner is ready")
        await plugin.speak("media_player.tv", "Dinner is ready", engine="tts.google_translate_say")
        await plugin.area("living_room", what="lights", mode="off")
        await plugin.area("living_room", what="all")
        await plugin.area("kitchen", what="lights")
        assert fake.calls == [("notify", "mobile_app_phone", None, {"message": "The wash is done", "title": "Laundry"}),
                              ("notify", "send_message", "notify.kitchen_display", {"message": "Dinner"}),
                              ("tts", "speak", "tts.piper", {"media_player_entity_id": "media_player.tv", "message": "Dinner is ready"}),
                              ("tts", "google_translate_say", "media_player.tv", {"message": "Dinner is ready"}),
                              ("light", "turn_off", ["light.ceiling", "light.desk"], None),
                              ("homeassistant", "turn_off", ["light.ceiling", "light.desk"], None), ("light", "turn_off", ["light.kitchen"], None)]
        for bad in (plugin.send_notification("", "", "x"), plugin.send_notification("notify.mobile_app_phone", "x", " "), plugin.speak("media_player.tv", ""),
                    plugin.speak("media_player.tv", "x", engine="tts.none"), plugin.speak("light.desk", "x"), plugin.area(""), plugin.area("garden")):
            await refused(ValueError, bad)
        fake.calls.clear()
        await plugin.area_lights("living_room", percent=140)
        await plugin.area_lights("living_room", color="#ff0000")
        await plugin.oscillate("fan.bedroom", on=True)
        assert fake.calls == [("light", "turn_on", ["light.ceiling", "light.desk"], {"brightness_pct": 100}),
                              ("light", "turn_on", ["light.ceiling"], {"rgb_color": [255, 0, 0]}),
                              ("fan", "oscillate", "fan.bedroom", {"oscillating": True})], "a room color skips the lights that take none"
        for bad in (plugin.area_lights(""), plugin.area_lights("living_room", color="nope"), plugin.oscillate("light.desk")):
            await refused(ValueError, bad)
        host.banners.clear()
        await plugin.assist("turn off the lights")
        assert act() == ("conversation", "process", None, {"text": "turn off the lights"}) and host.banners == [("turn off the lights", "Turned off the lights")]
        assert part("feed")[-1]["icon"] == "chat" and part("feed")[-1]["body"] == "Turned off the lights"
        await refused(ValueError, plugin.assist(" "))
        await plugin.event("dashhub_scene", '{"room": "office"}')
        await plugin.event("dashhub_ping")
        assert fake.events == [("dashhub_scene", {"room": "office"}), ("dashhub_ping", None)]
        await refused(ValueError, plugin.event(""))
        await refused(ValueError, plugin.event("x", "[1]"))

        # To-do lists
        await until(lambda: "todo.shopping" in part("todo"))
        assert part("todo") == {"todo.shopping": [{"uid": "u1", "summary": "Milk", "done": False}, {"uid": "u2", "summary": "Eggs", "done": True}]}
        await plugin.todo_add("todo.shopping", " Bread ")
        assert ("todo", "add_item", "todo.shopping", {"item": "Bread"}) in fake.calls
        await plugin.todo_check("todo.shopping", "u1", True)
        assert ("todo", "update_item", "todo.shopping", {"item": "u1", "status": "completed"}) in fake.calls
        await until(lambda: [i["done"] for i in part("todo")["todo.shopping"]] == [True, True, False])
        await refused(ValueError, plugin.todo_add("todo.shopping", ""))
        await refused(ValueError, plugin.todo_add("light.desk", "x"))

        # Raw service
        fake.calls.clear()
        await plugin.service("media_player.volume_set", "media_player.tv", '{"volume_level": 0.3}')
        await plugin.service("homeassistant.restart")
        await plugin.service("light.turn_off", "light.desk", entities=[{"value": "light.ceiling", "label": "Ceiling"}], area="kitchen")
        assert fake.calls == [("media_player", "volume_set", "media_player.tv", {"volume_level": 0.3}), ("homeassistant", "restart", None, None),
                              ("light", "turn_off", ["light.desk", "light.ceiling"], None, "kitchen")]
        for bad in (("nodot",), ("light.turn_on", "", "{nope")):
            await refused(ValueError, plugin.service(*bad))

        # Banners from Home Assistant
        host.banners.clear()
        await fake.send({"id": fake.subs["dashhub_notify"], "type": "event", "event": {"event_type": "dashhub_notify", "data": {
            "title": "Doorbell", "message": "Someone is at the door"}}})
        await fake.send({"id": fake.subs["dashhub_notify"], "type": "event", "event": {"event_type": "dashhub_notify", "data": {"message": "Wash done"}}})
        await fake.send({"id": fake.subs["dashhub_notify"], "type": "event", "event": {"event_type": "dashhub_notify", "data": {}}})
        await fake.send({"id": fake.subs["persistent"], "type": "event", "event": {"type": "current", "notifications": {"old": {"title": "Old", "message": "x"}}}})
        await fake.send({"id": fake.subs["persistent"], "type": "event", "event": {"type": "added", "notifications": {"n1": {
            "notification_id": "n1", "title": "Update", "message": "Core 2026.12 is ready"}}}})
        await until(lambda: len(host.banners) == 3)
        assert host.banners == [("Doorbell", "Someone is at the door"), ("Wash done", ""), ("Update", "Core 2026.12 is ready")]
        assert [(i["icon"], i["title"]) for i in part("feed")[-3:]] == [("bell", "Doorbell"), ("bell", "Wash done"), ("bell", "Update")]

        # Disconnect, then reconnect
        await fake.drop()
        await until(lambda: not state()["connected"])
        assert state()["on"] == {} and state()["lights_on"] is None and records() == {} and part("rooms") == {} and part("media") == {}
        await refused(RuntimeError, plugin.light("light.desk"))
        await refused(RuntimeError, plugin.command("vacuum.robot", "start"))
        await refused(web.HTTPNotFound, plugin._camera(ask(entity="camera.door")))
        await until(lambda: state()["connected"], seconds=8)
        assert state()["on"]["light"]["desk"] is True and used <= set(records()) and "living_room" in part("rooms")
        await plugin.stop()
    assert TOKEN not in log.getvalue() and CODE not in log.getvalue()
    assert TOKEN not in json.dumps(host.state) and CODE not in json.dumps(host.state)
    await host.http.close()
    await runner.cleanup()


asyncio.run(main())
print("homeassistant: ok")
