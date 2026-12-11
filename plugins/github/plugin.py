"""GitHub: your open pull requests with their review state and CI, the reviews asked of you and the unread notifications.

Read-only. Signs in with the GitHub CLI's token (read once with `gh auth token`) or a personal access token from the
settings. Each read (every 3 minutes by default) is one GraphQL request and one REST request for the notifications
(answered from GitHub's cache with If-Modified-Since). Optional star counts of public repositories, every 20 minutes.
The token only ever goes in the Authorization header, to the API address in the settings, and never to the screens or the log.
"""

import asyncio
import os
import re
import subprocess
import sys
import time
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import quote, urlsplit

import aiohttp

from dashhub import xdg
from dashhub.api import Plugin, action, field, preset

API = "https://api.github.com"
INTERVAL = 180
MIN_INTERVAL = 60
BACKOFF = (300, 600, 900)
GH_RETRY = 300  # a GitHub CLI that isn't signed in (yet) is asked again this often
GH_TIMEOUT = 10
STARS_EVERY = 1200
MAX_STARS = 8
STARS_DAYS = 8
MAX_TITLE = 200
LOW = 5  # requests left before DashHub waits for GitHub's reset time
TOKEN = re.compile(r"[A-Za-z0-9_]{20,255}")
REPO = re.compile(r"[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}/[A-Za-z0-9._-]{1,100}")
PULL_PATH = re.compile(r"/[^/]+/[^/]+/pull/\d+")
LOOPBACK = {"127.0.0.1", "::1", "localhost"}
REVIEW = {"APPROVED": "approved", "CHANGES_REQUESTED": "changes", "REVIEW_REQUIRED": "required"}
CI = {"SUCCESS": "success", "FAILURE": "failure", "ERROR": "failure", "PENDING": "pending", "EXPECTED": "pending"}
PULL = "number title url isDraft updatedAt repository { nameWithOwner }"
QUERY = """query {
  viewer {
    pullRequests(states: OPEN, first: 10, orderBy: {field: UPDATED_AT, direction: DESC}) {
      totalCount
      nodes { %s reviewDecision commits(last: 1) { nodes { commit { statusCheckRollup { state } } } } }
    }
  }
  search(query: "is:pr is:open archived:false review-requested:@me", type: ISSUE, first: 10) {
    issueCount
    nodes { ... on PullRequest { %s author { login } } }
  }
}""" % (PULL, PULL)
PR_BLANK = {"connected": False, "prs": [], "review_requests": [], "mine": 0, "failing": 0, "to_review": 0, "unread": None, "unread_more": False}
BLANK = {**PR_BLANK, "stars": [], "repos": {}}
FEEDS = {"actions": "actions/runs", "commits": "commits", "pulls": "pulls", "issues": "issues", "releases": "releases"}
REPOSITORY = field("repository", "github.repository", help="github.repository_help")
PROBLEMS = {
    "address": "github.status_bad_address", "no_auth": "github.status_setup", "gh_signed_out": "github.status_gh_signed_out",
    "gh_timeout": "github.status_gh_timeout", "bad_token": "github.status_bad_token", "refused": "github.status_refused",
    "rate": "github.status_rate_limited", "offline": "github.status_offline",
}


def open_url(url):
    """Opens an address in the PC's default browser."""
    if sys.platform == "win32":
        os.startfile(url)
    else:
        xdg.spawn(["open" if sys.platform == "darwin" else "xdg-open", url])


def today():
    return date.today()


def fold(text, limit=MAX_TITLE):
    text = re.sub(r"[\s\x00-\x1f\x7f]+", " ", str(text or "")).strip()
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def api_base(text):
    """The REST base address, or None. https only, except on this PC (a test server, a local proxy)."""
    text = str(text or "").strip().rstrip("/") or API
    try:
        parts = urlsplit(text)
        host = parts.hostname
    except ValueError:
        return None
    if not host or parts.username or parts.password or parts.query or parts.fragment:
        return None
    if parts.scheme != "https" and not (parts.scheme == "http" and host in LOOPBACK):
        return None
    return text


def graphql_url(base):
    # api.github.com/graphql; GitHub Enterprise: https://HOST/api/v3 -> https://HOST/api/graphql
    return base[:-len("/v3")] + "/graphql" if base.endswith("/api/v3") else base + "/graphql"


def web_host(base):
    host = urlsplit(base).hostname
    return "github.com" if host == "api.github.com" else host


def pull_link(url, host):
    """Only an https link to a pull request on the GitHub the API belongs to: anything else is never opened."""
    try:
        parts = urlsplit(str(url or ""))
        ok = parts.scheme == "https" and (parts.hostname or "").lower() == host and parts.port is None and not parts.username \
            and not parts.query and PULL_PATH.fullmatch(parts.path)
    except ValueError:
        return None
    return url if ok else None


def stamp(text):
    try:
        return int(datetime.fromisoformat(str(text).replace("Z", "+00:00")).timestamp())
    except ValueError:
        return None


def repo_name(text):
    """owner/name from what the user typed, also as a github.com address or with .git, or None."""
    s = str(text or "").strip()
    for prefix in ("https://github.com/", "http://github.com/", "github.com/"):
        if s.lower().startswith(prefix):
            s = s[len(prefix):]
            break
    s = s.rstrip("/")
    s = s[:-4] if s.lower().endswith(".git") else s
    return s if REPO.fullmatch(s) and s.split("/")[1] not in (".", "..") else None


def gh_path():
    found = xdg.which("gh")
    if found or sys.platform != "win32":
        return found
    for root in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), os.environ.get("LOCALAPPDATA")):
        exe = Path(root or "") / "GitHub CLI" / "gh.exe"
        if root and exe.is_file():
            return str(exe)
    return None


async def gh_token(host):
    """The token the GitHub CLI signed in with, and None, or None and the reason. Its output never reaches the log."""
    exe = gh_path()
    if not exe:
        return None, "no_auth"
    args = [exe, "auth", "token"] + ([] if host == "github.com" else ["--hostname", host])
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0
    try:
        proc = await asyncio.create_subprocess_exec(*args, env=xdg.clean_env(), stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                                    stderr=subprocess.DEVNULL, creationflags=flags)
    except OSError:
        return None, "no_auth"
    try:
        out, _ = await asyncio.wait_for(proc.communicate(), GH_TIMEOUT)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.wait()
        return None, "gh_timeout"
    token = out.decode(errors="replace").strip()
    if proc.returncode or not TOKEN.fullmatch(token):
        return None, "gh_signed_out"
    return token, None


class GitHubError(Exception):
    def __init__(self, code, retry=None):
        super().__init__(code)
        self.code, self.retry = code, retry


class GitHub(Plugin):
    id = "github"
    name = "github.name"
    description = "github.description"
    icon = "branch"
    opt_in = True
    on_demand = True
    interval = INTERVAL
    setup_help = "github.repository_permissions"
    settings = [
        field("token", "github.token", kind="secret", help="github.token_help"),
        field("notify", "github.notify", kind="bool", default=True, help="github.notify_help"),
        field("stars", "github.stars", kind="list", help="github.stars_help"),
        field("every", "github.every", kind="number", default=INTERVAL, advanced=True, help="github.every_help"),
        field("api", "github.api", default=API, advanced=True, help="github.api_help"),
    ]
    widgets = [
        dict(type="github.prs", may=["github.open_pr"], needs=["token"], label="github.prs_widget", icon="branch", w=4, h=4, fields=[
            field("show", "github.show", kind="select", default="both", choices=[
                ["both", "github.show_both"], ["mine", "github.section_mine"], ["review", "github.section_review"]]),
            field("drafts", "github.show_drafts", kind="bool", default=True),
            field("repo", "github.show_repo", kind="bool", default=True),
        ]),
        dict(type="github.stars", may=[], needs=[], label="github.stars_widget", icon="star", w=4, h=2, fields=[REPOSITORY]),
        dict(type="github.repository", may=["github.open_item"], needs=["token"], label="github.repository_widget",
             icon="branch", w=6, h=4, fields=[
                 REPOSITORY, field("feed", "github.feed", kind="select", default="actions",
                                   choices=[[key, f"github.feed_{key}"] for key in FEEDS]),
                 field("active_only", "github.active_only", kind="bool", default=False),
             ]),
    ]
    presets = [
        preset("github.prs_widget", "branch", "github.prs", w=4, h=4),
        preset("github.counts_tile", "branch", "github.prs", w=2, h=2),
        preset("github.failing_ci", "alert", "value", w=2, h=2, label="github.failing_ci", icon="alert", text="{github.failing}"),
        preset("github.reviews_waiting", "eye", "value", w=2, h=2, label="github.reviews_waiting", icon="eye", text="{github.to_review}"),
        preset("github.unread_notifications", "bell", "value", w=2, h=2, label="github.unread_notifications", icon="bell", text="{github.unread}"),
        preset("github.stars_widget", "star", "github.stars", w=4, h=2),
    ]

    async def start(self):
        self._reset()
        self.publish(dict(self.view))

    async def configure(self):
        self._reset()
        self.publish(dict(self.view))

    def missing_settings(self):
        return [] if getattr(self, "token", None) or (not getattr(self, "problem", None) and gh_path()) else super().missing_settings()

    def wanted(self):
        return bool(self.config.get("notify", True))

    def _reset(self):
        self.view = dict(BLANK)
        self.view["stars"] = [{"repo": r, "stars": None, "today": None, "error": None} for r in self._repos()]
        self.token, self.refused_token = None, None
        self.problem, self.failures, self.due, self.gh_due, self.stars_due = None, 0, 0, 0, 0
        self.rate_until = 0
        self.links, self.seen_ci, self.seen_reviews = {}, None, set()
        self.repo_cache = {}
        self.repo_targets = {}
        self.star_targets = self._repos()
        self.modified = None
        try:
            self.interval = max(MIN_INTERVAL, int(float(self.config.get("every") or INTERVAL)))
        except (TypeError, ValueError):
            self.interval = INTERVAL

    def status(self):
        if not self.problem:
            return None
        return self.t(PROBLEMS.get(self.problem, "github.status_error"), code=self.problem)

    def redact(self, key, value):
        # View-only screens can't open a pull request: they get no links.
        if key == "github" and isinstance(value, dict):
            def strip(items):
                return [{**p, "url": ""} for p in items or []]
            return {**value, "prs": strip(value.get("prs")), "review_requests": strip(value.get("review_requests")),
                    "repos": {k: {**feed, "items": strip(feed["items"])} for k, feed in value.get("repos", {}).items()}}
        return value

    @staticmethod
    def _star_names(items):
        names = {}
        for item in items:
            name = repo_name(item)
            if name:
                names.setdefault(name.lower(), name)
                if len(names) == MAX_STARS:
                    break
        return names

    def _repos(self):
        defaults = self._star_names(self.config.get("stars") or [])
        picked = self._star_names(w.get("repository") for w in self.deck_widgets("stars"))
        return list({**picked, **defaults}.values())

    def _feeds(self):
        targets = {}
        for w in self.deck_widgets("repository"):
            repo = repo_name(w.get("repository"))
            feed = w.get("feed", "actions")
            if repo and isinstance(feed, str) and feed in FEEDS:
                targets[(repo.lower(), feed)] = repo
        return dict(list(targets.items())[:12])

    async def _repository(self, base, token, targets):
        results = {}
        self.repo_cache = {k: v for k, v in self.repo_cache.items() if k in targets}
        for key, repo in targets.items():
            path = FEEDS[key[1]]
            query = "per_page=15" + ("&state=open" if path in ("issues", "pulls") else "&exclude_pull_requests=true" if path == "actions/runs" else "")
            etag, items = self.repo_cache.get(key, (None, []))
            try:
                status, headers, body = await self._request("GET", f"{base}/repos/{quote(repo, safe='/')}/{path}?{query}",
                                                            token, headers={"If-None-Match": etag} if etag else {})
                if status == 200:
                    rows = body.get("workflow_runs", []) if path == "actions/runs" and isinstance(body, dict) else body
                    items = [row for item in (rows if isinstance(rows, list) else [])
                             if (row := self._item(item, key[1], repo, web_host(base)))]
                    self.repo_cache[key] = headers.get("ETag"), items
                elif status != 304:
                    self.repo_cache.pop(key, None)
                    results["/".join(key)] = {"items": [], "error": True}
                    continue
            except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError):
                results["/".join(key)] = {"items": items, "error": True}
                continue
            results["/".join(key)] = {"items": items, "error": False}
        self.view["repos"] = results

    def _item(self, item, feed, repo, host):
        if not isinstance(item, dict) or (feed == "issues" and "pull_request" in item):
            return None
        identifier = item.get("sha") if feed == "commits" else item.get("id")
        if not identifier:
            return None
        title = item.get("display_title") or item.get("title") or item.get("name") or item.get("tag_name")
        detail = item.get("head_branch") or ""
        status = "none"
        if feed == "commits":
            message = (item.get("commit") or {}).get("message") or ""
            title, detail = message.splitlines()[0] if message else identifier, identifier[:7]
        elif feed == "actions":
            status = ("pending" if item.get("status") != "completed" else
                      "success" if item.get("conclusion") == "success" else
                      "failure" if item.get("conclusion") in ("failure", "timed_out", "action_required") else "none")
        url = str(item.get("html_url") or "")
        try:
            parts = urlsplit(url)
            prefix = {"actions": "actions/runs", "commits": "commit", "pulls": "pull", "issues": "issues", "releases": "releases/tag"}[feed]
            allowed = (parts.scheme == "https" and parts.hostname == host and parts.port is None and not parts.username and
                       not parts.query and not parts.fragment and parts.path.lower().startswith(f"/{repo.lower()}/{prefix}/"))
        except ValueError:
            allowed = False
        return {"id": f"{repo.lower()}/{feed}/{identifier}", "title": fold(title) or "…",
                "detail": fold(detail, 80), "status": status, "url": url if allowed else ""}

    # Sign-in

    async def _auth(self, now):
        """The token to use, or None with self.problem saying why."""
        base = api_base(self.config.get("api"))
        if not base:
            self.problem = "address"
            return None
        if self.token:
            return self.token
        typed = str(self.config.get("token") or "").strip()
        if typed:
            if not TOKEN.fullmatch(typed):
                self.problem = "bad_token"
                return None
            if typed == self.refused_token:
                self.problem = "refused"
                return None
            self.token = typed
            return typed
        if now < self.gh_due:
            return None
        self.gh_due = now + GH_RETRY
        token, why = await gh_token(web_host(base))
        if token and token == self.refused_token:
            self.problem = "refused"
            return None
        if not token:
            self.problem = why
            return None
        self.token = token
        return token

    # Requests

    def _headers(self, token):
        headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "DashHub"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return headers

    async def _request(self, method, url, token, json=None, headers=None):
        """(status, headers, body). Raises GitHubError for a refused token and a rate limit."""
        async with self.http.request(method, url, json=json, headers={**self._headers(token), **(headers or {})},
                                     allow_redirects=False) as r:
            status, h = r.status, r.headers
            body = await r.json(content_type=None) if status not in (204, 304) else None
        remaining, reset = h.get("X-RateLimit-Remaining"), h.get("X-RateLimit-Reset")
        wait = None
        if str(h.get("Retry-After") or "").isdigit():
            wait = int(h["Retry-After"])
        elif str(remaining or "").isdigit() and int(remaining) <= LOW and str(reset or "").isdigit():
            wait = max(0, int(reset) - int(time.time())) + 1
        if status == 401:
            raise GitHubError("auth")
        if status in (403, 429) and (wait is not None or status == 429):
            raise GitHubError("rate", wait)
        if wait is not None:
            # still answered, but nearly out of requests: the next read waits for GitHub's reset
            self.rate_until = time.monotonic() + min(wait, 3600)
            self.due = max(self.due, self.rate_until)
        return status, h, body

    async def _graphql(self, base, token):
        status, _, body = await self._request("POST", graphql_url(base), token, json={"query": QUERY})
        if status != 200:
            raise GitHubError(f"http_{status}")
        data = (body or {}).get("data") if isinstance(body, dict) else None
        if not isinstance(data, dict) or not isinstance(data.get("viewer"), dict):
            raise GitHubError("graphql")
        return data

    async def _unread(self, base, token):
        """(count, more), from GitHub's cache when nothing changed. Fine-grained tokens can't read notifications: (None, False)."""
        if time.monotonic() < self.rate_until:
            return self.view.get("unread"), self.view.get("unread_more", False)
        headers = {"If-Modified-Since": self.modified} if self.modified else {}
        try:
            status, h, body = await self._request("GET", base + "/notifications?per_page=50", token, headers=headers)
        except GitHubError as e:
            if e.code == "auth":
                raise
            return self.view.get("unread"), self.view.get("unread_more", False)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            return self.view.get("unread"), self.view.get("unread_more", False)
        if status == 304:
            return self.view.get("unread"), self.view.get("unread_more", False)
        if status != 200 or not isinstance(body, list):
            self.modified = None
            return None, False
        self.modified = h.get("Last-Modified")
        return len(body), 'rel="next"' in (h.get("Link") or "")

    async def _read(self, base, token):
        data = await self._graphql(base, token)
        host = web_host(base)
        links, prs, reviews = {}, [], []
        pulls = (data["viewer"].get("pullRequests") or {})
        for n in pulls.get("nodes") or []:
            pr = self._pull(n, host, links)
            if not pr:
                continue
            commits = ((n.get("commits") or {}).get("nodes") or [{}])
            rollup = ((commits[-1] or {}).get("commit") or {}).get("statusCheckRollup") if commits else None
            pr["review"] = REVIEW.get(n.get("reviewDecision"), "none")
            pr["ci"] = CI.get((rollup or {}).get("state"), "none") if isinstance(rollup, dict) else "none"
            prs.append(pr)
        search = data.get("search") or {}
        for n in search.get("nodes") or []:
            pr = self._pull(n, host, links)
            if pr:
                pr["author"] = fold(((n.get("author") or {}).get("login")), 40) or None
                reviews.append(pr)
        unread, more = await self._unread(base, token)
        self.links = links
        self._announce(prs, reviews)
        return {
            "connected": True, "prs": prs, "review_requests": reviews,
            "mine": int(pulls.get("totalCount") or len(prs)),
            "failing": sum(p["ci"] == "failure" for p in prs),
            "to_review": int(search.get("issueCount") or len(reviews)),
            "unread": unread, "unread_more": more,
        }

    def _pull(self, n, host, links):
        if not isinstance(n, dict) or not n.get("number"):
            return None
        repo = fold(((n.get("repository") or {}).get("nameWithOwner")), 140)
        try:
            number = int(n["number"])
        except (TypeError, ValueError):
            return None
        pid = f"{repo}#{number}"
        link = pull_link(n.get("url"), host)
        if link:
            links[pid] = link
        return {"id": pid, "title": fold(n.get("title")) or "…", "repo": repo, "number": number, "url": link or "",
                "draft": bool(n.get("isDraft")), "updated": stamp(n.get("updatedAt"))}

    def _announce(self, prs, reviews):
        ci = {p["id"]: p["ci"] for p in prs}
        asked = {r["id"] for r in reviews}
        if self.seen_ci is None:
            # what is already failing or waiting when DashHub starts gets no banner
            self.seen_ci, self.seen_reviews = ci, asked
            return
        failed = [p for p in prs if p["ci"] == "failure" and self.seen_ci.get(p["id"]) not in (None, "failure")]
        fresh = [r for r in reviews if r["id"] not in self.seen_reviews]
        self.seen_ci, self.seen_reviews = ci, asked
        if not self.config.get("notify", True):
            return
        for items, one, many, kind in ((failed, "github.ci_failed", "github.ci_failed_n", "error"),
                                       (fresh, "github.review_requested", "github.reviews_requested_n", "attention")):
            if len(items) == 1:
                p = items[0]
                self.notify(self.t(one), self.t("github.pr_line", title=p["title"], repo=p["repo"], number=p["number"]), kind=kind,
                            actions=[{"do": "github.open_pr", "id": p["id"]}] if p["url"] else None)
            elif items:
                self.notify(self.t(many, n=len(items)), ", ".join(p["title"] for p in items[:3]), kind=kind)

    # Stars

    async def _stars(self, base, token, now):
        repos = self._repos()
        self.view["star_defaults"] = list(self._star_names(self.config.get("stars") or []))
        old = {s["repo"].lower(): s for s in self.view.get("stars") or []}
        if repos != self.star_targets:
            self.stars_due, self.star_targets = 0, repos
        if not repos or now < self.stars_due:
            self.view["stars"] = [old.get(r.lower()) or {"repo": r, "stars": None, "today": None, "error": None} for r in repos]
            return
        self.stars_due = now + STARS_EVERY
        history = await self.storage.get("stars", {})
        day = today().isoformat()
        out = []
        for repo in repos:
            entry = dict(old.get(repo.lower()) or {"repo": repo, "stars": None, "today": None, "error": None})
            try:
                status, _, body = await self._request("GET", f"{base}/repos/{quote(repo, safe='/')}", token)
                if status == 200 and isinstance(body, dict) and isinstance(body.get("stargazers_count"), int):
                    entry["stars"], entry["error"] = body["stargazers_count"], None
                    counts = history.setdefault(repo, {})
                    counts[day] = entry["stars"]
                    before = sorted(d for d in counts if d < day)
                    entry["today"] = entry["stars"] - counts[before[-1]] if before else None
                else:
                    entry["error"] = "missing" if status == 404 else "error"
            except GitHubError as e:
                entry["error"] = "rate" if e.code == "rate" else "error"
                if e.code == "rate":
                    self.stars_due = now + max(STARS_EVERY, e.retry or 0)
                    out.append(entry)
                    out.extend(old.get(r.lower()) or {"repo": r, "stars": None, "today": None, "error": "rate"}
                               for r in repos[len(out):])
                    break
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
                entry["error"] = "offline"
            out.append(entry)
        oldest = (today() - timedelta(days=STARS_DAYS)).isoformat()
        history = {r: {d: n for d, n in counts.items() if d >= oldest} for r, counts in history.items() if r in repos}
        await self.storage.set("stars", history)
        self.view["stars"] = out

    # Polling

    async def poll(self):
        now = time.monotonic()
        targets = self._feeds()
        feeds_changed = targets != self.repo_targets
        stars_changed = self._repos() != self.star_targets
        full = now >= self.due
        if not full and (not (feeds_changed or stars_changed) or now < self.rate_until
                         or self.problem in ("rate", "refused", "offline")):
            return None
        # poll() also runs after every button press: one read per interval is enough
        if full:
            self.due = now + self.interval - 5
        token = await self._auth(now)
        base = api_base(self.config.get("api"))
        if token and full:
            try:
                self.view.update(await self._read(base, token))
                self.problem, self.failures = None, 0
            except GitHubError as e:
                if e.code == "auth":
                    self._refused()
                elif e.code == "rate":
                    self._back_off(min(e.retry or 0, 3600))
                    self.problem = "rate"
                else:
                    self._back_off()
                    self.problem = e.code
            except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError):
                self._back_off()
                self.problem = "offline"
        if base and (full or feeds_changed) and self.problem not in ("rate", "refused") and now >= self.rate_until:
            try:
                await self._repository(base, token, targets)
                self.repo_targets = targets
            except GitHubError as e:
                if e.code == "auth":
                    self._refused()
                else:
                    self._back_off(min(e.retry or 0, 3600))
                    self.problem = "rate"
        if not token and self.view.get("connected"):
            self.view.update(PR_BLANK)
        if base and self.problem != "rate" and now >= self.rate_until:
            await self._stars(base, self.token, now)
        return dict(self.view)

    def _refused(self):
        # never sent again; the CLI's token is read again later, in case `gh auth login` gave a new one
        self.refused_token = self.token
        self.token, self.links, self.seen_ci, self.seen_reviews = None, {}, None, set()
        self.problem = "refused"
        self.view.update(PR_BLANK)
        self.view["repos"], self.repo_cache = {}, {}

    def _back_off(self, at_least=0):
        self.due = time.monotonic() + max(at_least, self.interval, BACKOFF[min(self.failures, len(BACKOFF) - 1)])
        self.failures += 1

    # Actions

    @action("open_pr", "github.open_a_pr_on_the_pc", hidden=True, fields=[field("id", "github.pull_request")])
    async def open_pr(self, id=""):
        link = self.links.get(str(id))
        if not link:
            raise ValueError(self.t("github.pr_gone"))
        await asyncio.to_thread(open_url, link)

    @action("open_item", "github.open_item", hidden=True, fields=[field("id", "github.repository")])
    async def open_item(self, id=""):
        for feed in self.view["repos"].values():
            for item in feed["items"]:
                if item["id"] == id and item["url"]:
                    await asyncio.to_thread(open_url, item["url"])
                    return
        raise ValueError(self.t("github.pr_gone"))
