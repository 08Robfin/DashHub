"""Loopback-only desktop update service. Python never writes into the live app."""
import asyncio
import contextlib
import json
import logging
import os
import shutil
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import aiohttp

from . import update_security as security
from .paths import BUNDLE, DATA, read_json, write_json

LOG = logging.getLogger(__name__)
INTERVAL = 4 * 60 * 60
METADATA_LIMIT = 1024 * 1024
PREFS = {"automatic_check": True, "automatic_download": True, "channel": "stable"}


class WindowsVelopack:
    def __init__(self, root):
        self.updater = root / "Update.exe"
        self.packages = root / "packages"

    async def patch(self, base, delta, output):
        process = await asyncio.create_subprocess_exec(
            str(self.updater), "patch", "--old", str(base), "--output", str(output), "--delta", str(delta),
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        try:
            if await asyncio.wait_for(process.wait(), 180):
                raise ValueError("Velopack could not apply the delta")
        finally:
            if process.returncode is None:
                process.kill()
                await process.wait()


class ReleaseSource:
    def __init__(self, repository, keys, platform_id):
        self.repository, self.keys, self.platform_id = repository, keys, platform_id

    @staticmethod
    def allowed_url(url):
        parsed = urlsplit(url)
        return (parsed.scheme == "https" and not parsed.username and not parsed.password and
                parsed.port in (None, 443) and parsed.hostname in (
                    "github.com", "api.github.com", "release-assets.githubusercontent.com",
                    "objects.githubusercontent.com", "github-releases.githubusercontent.com"
                ))

    @contextlib.asynccontextmanager
    async def open(self, session, url):
        for _ in range(5):
            if not self.allowed_url(url):
                raise ValueError("Unexpected update download host")
            async with session.get(url, allow_redirects=False, headers={"Accept-Encoding": "identity"}) as response:
                if response.status in (301, 302, 303, 307, 308):
                    url = urljoin(url, response.headers["Location"])
                    continue
                response.raise_for_status()
                yield response
                return
        raise ValueError("Too many redirects for update asset")

    async def small(self, session, url, maximum=METADATA_LIMIT):
        async with self.open(session, url) as response:
            result = bytearray()
            async for chunk in response.content.iter_chunked(65536):
                result.extend(chunk)
                if len(result) > maximum:
                    raise ValueError("Update metadata exceeds safety limits")
            return bytes(result)

    def asset_url(self, tag, asset):
        return f"https://github.com/{self.repository}/releases/download/{tag}/{asset}"

    async def find(self, session, channel, current):
        # The newest usable releases in each channel are included; do not trust release notes or asset
        # descriptions from GitHub. All actionable metadata is taken from the signed manifest.
        url = f"https://api.github.com/repos/{self.repository}/releases?per_page=30"
        releases = json.loads(await self.small(session, url))
        if not isinstance(releases, list):
            raise ValueError("Invalid GitHub Releases response")
        candidates = []
        for release in releases:
            tag = release.get("tag_name", "")
            if not tag.startswith("v") or release.get("draft") is not False:
                continue
            version = security.release_version(tag[1:], channel)
            if version and version > security.release_version(current) and (("-beta." in tag) == release.get("prerelease")):
                candidates.append((version, tag))
        if not candidates:
            return None
        _, tag = max(candidates)
        url = self.asset_url(tag, security.MANIFEST)
        document = await self.small(session, url)
        signature = await self.small(session, url + ".sig", 256)
        signed = security.authenticate(document, signature, self.keys)
        return security.validate_manifest(signed, tag, self.repository, self.platform_id)

    async def download(self, session, manifest, asset, target, progress):
        import hashlib
        count, digest, started = 0, hashlib.sha256(), time.monotonic()
        url = self.asset_url("v" + manifest["version"], asset["name"])
        async with self.open(session, url) as response:
            with target.open("xb") as stream:
                async for chunk in response.content.iter_chunked(256 * 1024):
                    count += len(chunk)
                    if count > asset["bytes"]:
                        raise ValueError("Update download exceeds the signed size")
                    stream.write(chunk)
                    digest.update(chunk)
                    progress(count, round(count / max(time.monotonic() - started, .1)))
        if count != asset["bytes"] or digest.hexdigest() != asset["sha256"]:
            raise ValueError("Update download does not match the signed digest")


class Updates:
    def __init__(self, managed, emit, notify):
        self.emit, self.notify = emit, notify
        self.adapter = self.source = self.manifest = self.staged = None
        self.operation = self.timer = None
        self.preferences_file = DATA / "update-preferences.json"
        prefs = read_json(self.preferences_file, {})
        self.prefs = PREFS.copy()
        if isinstance(prefs, dict):
            for key, default in PREFS.items():
                if key in prefs and (type(prefs[key]) is bool if type(default) is bool else prefs[key] in ("stable", "beta")):
                    self.prefs[key] = prefs[key]
        version = os.getenv("DASHHUB_DESKTOP_VERSION", "development") if managed else "development"
        self.state = dict(enabled=False, platform=sys.platform, current_version=version, latest_version=None,
                          last_check=None, status="unsupported", notes="", downloaded_bytes=0, total_bytes=0,
                          speed_bps=0, full_bytes=0, update_type=None, error=None)
        root = os.getenv("DASHHUB_VELOPACK_ROOT") if sys.platform == "win32" and managed else None
        configuration = read_json(BUNDLE / "dashhub-update-config.json", None)
        if not root or not configuration or security.release_version(version) is None:
            return
        try:
            repository, key_data, target = (configuration[x] for x in ("repository", "keys", "platform"))
            if not security.REPOSITORY.fullmatch(repository) or target not in ("windows-x64", "windows-arm64"):
                raise ValueError("Invalid embedded update configuration")
            self.adapter = WindowsVelopack(Path(root))
            self.source = ReleaseSource(repository, security.public_keys(key_data), target)
            self.state.update(enabled=True, status="idle", platform=target)
            if not self.preferences_file.exists() and "-beta." in self.state["current_version"]:
                self.prefs["channel"] = "beta"
        except (ValueError, KeyError, TypeError):
            LOG.exception("DashHub updater configuration is invalid")

    def snapshot(self):
        return {**self.state, **self.prefs}

    def transition(self, status, **changes):
        previous = self.state["status"]
        self.state.update(status=status, **changes)
        if previous != status:
            self.emit("update_state", status=status)

    def start(self):
        if self.source:
            self.timer = asyncio.create_task(self.periodic())

    async def close(self):
        tasks = [task for task in (self.timer, self.operation) if task]
        for task in tasks:
            task.cancel()
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def periodic(self):
        while True:
            if self.prefs["automatic_check"] and self.state["status"] not in ("ready", "installing"):
                self.action("check")
            await asyncio.sleep(INTERVAL)

    def action(self, action, settings=None):
        if not self.source:
            if action == "quit":
                self.emit("update_exit")
            return
        if action == "failed":
            self.transition("error", error="Could not start the Windows installer. Try again.")
            return
        if action == "preferences":
            if self.state["status"] == "installing":
                return
            previous = self.prefs["channel"]
            for key in ("automatic_check", "automatic_download"):
                if key in settings:
                    self.prefs[key] = settings[key]
            if "channel" in settings:
                self.prefs["channel"] = settings["channel"]
            write_json(self.preferences_file, self.prefs)
            if previous != self.prefs["channel"]:
                pending = self.operation
                if pending and not pending.done():
                    pending.cancel()
                self.manifest = self.staged = None
                self.transition("idle", latest_version=None, notes="", downloaded_bytes=0, total_bytes=0,
                                speed_bps=0, full_bytes=0, update_type=None, error=None)
                if self.prefs["automatic_check"]:
                    self.operation = asyncio.create_task(self.after_channel_change(pending))
            elif self.prefs["automatic_download"] and self.state["status"] == "available":
                self.action("download")
            return
        if action == "quit":
            if self.state["status"] == "ready" and self.prefs["automatic_check"] and self.prefs["automatic_download"]:
                self.begin("install", False)
            else:
                self.emit("update_exit")
            return
        self.begin(action, True)

    async def after_channel_change(self, pending):
        if pending:
            await asyncio.gather(pending, return_exceptions=True)
        await self.perform("check", True)

    def begin(self, action, restart):
        if self.state["status"] == "installing" or (self.operation and not self.operation.done()):
            if not restart:
                self.emit("update_exit")
            return
        self.operation = asyncio.create_task(self.perform(action, restart))

    async def perform(self, action, restart):
        try:
            if action == "install":
                await self.install(restart)
                return
            timeout = aiohttp.ClientTimeout(total=None, connect=15, sock_read=30)
            async with aiohttp.ClientSession(timeout=timeout, auto_decompress=False, headers={"User-Agent": "DashHub-Updater/1"}) as session:
                if action == "check":
                    self.transition("checking", error=None, last_check=datetime.now(timezone.utc).isoformat())
                    channel = self.prefs["channel"]
                    self.manifest = await asyncio.wait_for(self.source.find(session, channel, self.state["current_version"]), 75)
                    self.staged = None
                    if not self.manifest:
                        self.transition("up_to_date", latest_version=None, notes="", downloaded_bytes=0,
                                        total_bytes=0, speed_bps=0, full_bytes=0, update_type=None)
                        return
                    full_size = self.manifest["full"]["bytes"]
                    self.transition("available", latest_version=self.manifest["version"], notes=self.manifest["notes"],
                                    full_bytes=full_size, downloaded_bytes=0, total_bytes=full_size,
                                    speed_bps=0, update_type=None)
                    if not self.prefs["automatic_download"]:
                        return
                if self.manifest:
                    await asyncio.wait_for(self.stage(session, self.manifest), 45 * 60)
        except Exception:
            LOG.exception("DashHub update operation failed")
            self.transition("error", error="The update could not be completed. Check your connection and free disk space, then try again.",
                            speed_bps=0)
            if action == "install" and not restart:
                self.emit("update_exit")
        finally:
            if self.operation is asyncio.current_task():
                self.operation = None

    async def stage(self, session, manifest):
        package_dir = self.adapter.packages
        package_dir.mkdir(parents=True, exist_ok=True)
        full = manifest["full"]
        final = package_dir / full["name"]
        if final.exists():
            try:
                if await asyncio.to_thread(security.archive_identity, final) == manifest["tree"]:
                    self.staged = final
                    self.transition("ready", speed_bps=0)
                    return
            except Exception:
                LOG.info("Discarding unverifiable staged update", exc_info=True)
        if shutil.disk_usage(package_dir).free < (manifest["unpacked_bytes"] * 2 + full["bytes"] * 2 + 64 * 1024**2):
            raise OSError("Insufficient space to safely stage the DashHub update")
        current = self.state["current_version"]
        bases = [package_dir / f"{security.APP_ID}-{current}-full.nupkg"]
        chosen = await asyncio.to_thread(security.select_delta, manifest["deltas"], self.state["current_version"], bases, full["bytes"])
        # Remove private staging leftovers from a prior killed run, never Velopack or user files.
        for leftover in package_dir.glob(".dashhub-stage-*"):
            if leftover.is_dir() and not leftover.is_symlink():
                shutil.rmtree(leftover, ignore_errors=True)
        with tempfile.TemporaryDirectory(prefix=".dashhub-stage-", dir=package_dir) as work:
            folder = Path(work)
            staged = folder / full["name"]

            async def download(asset, path, kind):
                self.transition("downloading", downloaded_bytes=0, total_bytes=asset["bytes"], speed_bps=0, update_type=kind)
                await self.source.download(session, manifest, asset, path,
                                           lambda n, speed: self.state.update(downloaded_bytes=n, speed_bps=speed))
                self.transition("verifying", speed_bps=0, downloaded_bytes=asset["bytes"])

            patched = False
            if chosen:
                delta, base = chosen
                try:
                    patch_file = folder / delta["name"]
                    await download(delta, patch_file, "delta")
                    await self.adapter.patch(base, patch_file, staged)
                    if await asyncio.to_thread(security.archive_identity, staged) != manifest["tree"]:
                        raise ValueError("Reconstructed archive differs from the signed release")
                    patched = True
                except Exception:
                    LOG.warning("Delta failed verification or staging; falling back to signed full package", exc_info=True)
                    staged.unlink(missing_ok=True)
            if not patched:
                await download(full, staged, "full")
                if await asyncio.to_thread(security.archive_identity, staged) != manifest["tree"]:
                    raise ValueError("Full package differs from the signed release tree")
            staged.replace(final)
        self.staged = final
        self.transition("ready", error=None)
        self.notify(manifest["version"])

    async def install(self, restart):
        if not self.staged or not self.manifest or self.state["status"] not in ("ready", "error"):
            if not restart:
                self.emit("update_exit")
            return
        self.transition("verifying", error=None)
        target = self.manifest["version"]
        if (not security.release_version(target, self.prefs["channel"]) or
                security.release_version(target) <= security.release_version(self.state["current_version"]) or
                await asyncio.to_thread(security.archive_identity, self.staged) != self.manifest["tree"]):
            self.staged = None
            raise ValueError("Staged update failed final authentication")
        self.transition("installing")
        self.emit("update_install", package=str(self.staged), restart=restart)
