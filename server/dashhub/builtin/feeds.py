import asyncio
import json
import re
import time
from datetime import date, timedelta

import aiohttp
import quickjs

from .. import i18n
from ..api import Plugin, action, button, field
from ..logic import render

TOKEN = re.compile(r"\[([^\]]*)\]|([^.\[\]]+)")
OPS = ("sum", "avg", "min", "max", "count", "first", "last", "reverse")
SUFFIX = re.compile(r"^(.*?)\s*\|\s*(" + "|".join(OPS) + r")\s*$", re.S)
COND = re.compile(r"^\s*([\w.-]+)\s*(!=|!~|>=|<=|=|~|>|<)\s*(.*?)\s*$")
DAYS = re.compile(r"\{today(?:([+-])(\d{1,4}))?\}")
METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]
MIN_EVERY = 5
OPEN_GAP = 10
SETTLE = 1.5
MAX_BODY = 4_000_000
MAX_VALUE = 150_000
SCRIPT_SECONDS = 1
SCRIPT_MEMORY = 64 << 20


def _number(v):
    if isinstance(v, bool) or v is None or v == "":
        return None
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def _items(node):
    return list(node.values()) if isinstance(node, dict) else node if isinstance(node, list) else []


def _get(node, key):
    if isinstance(node, dict):
        return node.get(key)
    if isinstance(node, list) and re.fullmatch(r"-?\d+", key) and -len(node) <= int(key) < len(node):
        return node[int(key)]
    return None


def _match(item, cond):
    m = COND.match(cond)
    if not m:
        raise ValueError(i18n.t("core.api_bad_filter", filter=cond))
    key, op, want = m.groups()
    have = extract(item, key)
    if op in ("~", "!~"):
        return (re.search(want, "" if have is None else str(have), re.I) is not None) == (op == "~")
    a, b = _number(have), _number(want)
    if op in ("=", "!="):
        same = a == b if a is not None and b is not None else str(have).lower() == want.lower()
        return same == (op == "=")
    return a is not None and b is not None and {">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b}[op]


def _combine(value, op):
    items = value if isinstance(value, list) else [] if value is None else [value]
    if op == "reverse":
        return items[::-1]
    if op == "count":
        return len(items)
    if op in ("first", "last"):
        return (items[0] if op == "first" else items[-1]) if items else None
    nums = [n for n in map(_number, items) if n is not None]
    if not nums:
        return 0 if op == "sum" else None
    out = {"sum": sum(nums), "avg": sum(nums) / len(nums), "min": min(nums), "max": max(nums)}[op]
    return int(out) if float(out).is_integer() else round(out, 4)


def extract(data, expr):
    expr = (expr or "").strip()
    op = None
    m = SUFFIX.match(expr)
    if m:
        expr, op = m.group(1), m.group(2)
    nodes, many = [data], False
    for cond, key in TOKEN.findall(expr):
        key = key.strip()
        if cond:
            nodes = [x for n in nodes for x in (n if isinstance(n, list) else [n]) if _match(x, cond)]
            many = True
        elif key == "*":
            nodes = [x for n in nodes for x in _items(n)]
            many = True
        elif key:
            nodes = [_get(n, key) for n in nodes]
            if many:
                nodes = [n for n in nodes if n is not None]
    value = nodes if many else nodes[0]
    return _combine(value, op) if op else value


def mapping(text):
    out = []
    for line in str(text or "").splitlines():
        name, eq, expr = line.partition("=")
        if eq and name.strip() and not name.strip().startswith("#"):
            out.append((name.strip(), expr.strip()))
    return out


def _compile(body):
    return quickjs.Function("run", "function run(raw) { const data = JSON.parse(raw); const out = (function (data) {\n"
                            + body + "\n})(data); return out === undefined ? 'null' : JSON.stringify(out); }")


def script(data, code):
    code = str(code or "").strip()
    if not code:
        return data
    try:
        try:
            fn = _compile(code if re.search(r"\breturn\b", code) else f"return ({code});")
        except quickjs.JSException:
            fn = _compile(code)
        fn.set_time_limit(SCRIPT_SECONDS)
        fn.set_memory_limit(SCRIPT_MEMORY)
        return json.loads(fn(json.dumps(data, ensure_ascii=False)))
    except quickjs.JSException as e:
        text = str(e).splitlines()[0]
        raise ValueError(i18n.t("core.api_script_timeout") if "interrupted" in text else i18n.t("core.api_script_error", error=text))


def shape(data, source):
    if source.get("mode") == "js":
        return script(data, source.get("script"))
    value = extract(data, source.get("path"))
    fields = mapping(source.get("map"))
    if fields:
        one = lambda item: {name: extract(item, expr) for name, expr in fields}
        value = [one(item) for item in value] if isinstance(value, list) and not source.get("whole") else one(value)
    return value


def fill(template, state):
    def day(m):
        shift = int(m.group(2) or 0) * (-1 if m.group(1) == "-" else 1)
        return (date.today() + timedelta(days=shift)).isoformat()
    text = DAYS.sub(day, str(template or "")).replace("{now}", str(int(time.time())))
    return render(text, state)


def sources(cfg):
    return [s for s in cfg.get("apis", []) if s.get("url") and s.get("enabled", True)]


class Feeds(Plugin):
    id = "api"
    name = "core.api_requests"
    icon = "globe"
    description = "core.api_requests_description"
    interval = 1
    presets = [button("core.refresh_api_data", "refresh", "api.refresh", source="")]

    async def start(self):
        self.values, self.health, self.due, self.busy, self.opened, self.seen = {}, {}, {}, set(), {}, {}

    async def request(self, source):
        state = self.host.state
        try:
            headers = json.loads(fill(source.get("headers"), state) or "{}")
        except ValueError:
            raise ValueError(self.t("core.api_headers_json"))
        if not isinstance(headers, dict):
            raise ValueError(self.t("core.api_headers_json"))
        method = source.get("method") if source.get("method") in METHODS else "GET"
        body = fill(source.get("body"), state) if method != "GET" else ""
        started = time.monotonic()
        async with self.http.request(method, fill(source["url"], state), headers={k: str(v) for k, v in headers.items()},
                                     data=body.encode() if body else None, timeout=aiohttp.ClientTimeout(total=15)) as r:
            raw, status = b"", r.status
            async for chunk in r.content.iter_chunked(65536):
                raw += chunk
                if len(raw) > MAX_BODY:
                    raise ValueError(self.t("core.api_answer_too_large"))
        text = raw.decode("utf-8", "replace")
        try:
            data = json.loads(text)
        except ValueError:
            data = text
        return {"status": status, "ms": round((time.monotonic() - started) * 1000), "data": data, "text": text,
                "size": len(raw), "headers": dict(r.headers)}

    async def fetch(self, source):
        name, sid = source.get("name") or source["id"], source["id"]
        self.busy.add(sid)
        try:
            answer = await self.request(source)
            if answer["status"] >= 400:
                raise RuntimeError(self.t("core.api_status", status=answer["status"]))
            value = await asyncio.to_thread(shape, answer["data"], source)
            if len(json.dumps(value, ensure_ascii=False)) > MAX_VALUE:
                raise ValueError(self.t("core.api_value_too_large"))
            self.values[name] = value
            self.health[name] = {"ok": True, "at": time.time(), "ms": answer["ms"]}
        except Exception as e:
            self.health[name] = {"ok": False, "at": time.time(), "error": str(e) or type(e).__name__}
        finally:
            self.busy.discard(sid)
        self.publish(dict(self.values))
        self.publish(dict(self.health), part="status")

    def launch(self, source):
        if source["id"] not in self.busy:
            asyncio.create_task(self.fetch(source))

    async def poll(self):
        now, live = time.monotonic(), sources(self.host.deck)
        names = {s.get("name") or s["id"] for s in live}
        if set(self.values) - names or set(self.health) - names:
            self.values = {k: v for k, v in self.values.items() if k in names}
            self.health = {k: v for k, v in self.health.items() if k in names}
            self.publish(dict(self.values))
            self.publish(dict(self.health), part="status")
        for source in live:
            every = _number(source.get("every")) or 0
            # A new or edited request runs soon instead of waiting for its next turn, once the owner stops typing.
            seen = json.dumps(source, sort_keys=True)
            if self.seen.get(source["id"]) != seen:
                self.seen[source["id"]] = seen
                self.due[source["id"]] = now + SETTLE
                continue
            if now >= self.due.get(source["id"], float("inf")):
                self.due[source["id"]] = now + max(every, MIN_EVERY) if every else float("inf")
                self.launch(source)
        return None

    def opened_page(self, page_id):
        page = next((p for p in self.host.deck.get("pages", []) if p.get("id") == page_id), None)
        if not page:
            return
        text, now = json.dumps(page.get("widgets", [])), time.monotonic()
        for source in sources(self.host.deck):
            name = source.get("name") or source["id"]
            if source.get("open") and f"api.{name}" in text and now - self.opened.get(source["id"], 0) >= OPEN_GAP:
                self.opened[source["id"]] = now
                self.launch(source)

    @action("refresh", "core.refresh_api_data", icon="refresh", fields=[
        field("source", "core.api_source_name", help="core.api_source_name_help"),
    ])
    async def refresh(self, source=""):
        wanted = str(source or "").strip()
        chosen = [s for s in sources(self.host.deck) if not wanted or wanted in (s.get("name"), s["id"])]
        if wanted and not chosen:
            raise ValueError(self.t("core.api_no_source", name=wanted))
        await asyncio.gather(*(self.fetch(s) for s in chosen if s["id"] not in self.busy))
