import base64
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from dashhub import update_security as security


class UpdateSecurityTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def archive(self, name, entries):
        path = self.root / name
        with ZipFile(path, "w") as archive:
            for key, value in entries:
                archive.writestr(key, value)
        return path

    def test_signature_covers_the_exact_manifest_bytes(self):
        private = Ed25519PrivateKey.generate()
        msg = b'{"version":"1.0.0"}'
        sig = base64.b64encode(private.sign(msg))
        self.assertEqual(security.authenticate(msg, sig, [private.public_key()]), {"version": "1.0.0"})
        with self.assertRaises(ValueError):
            security.authenticate(msg.replace(b'1.0.0', b'0.1.0'), sig, [private.public_key()])

    def test_canonical_archive_digest_ignores_zip_order_but_authenticates_all_bytes(self):
        entries = [("lib/app.exe", b"exe"), ("lib/Update.exe", b"updater")]
        first = self.archive("first", entries)
        second = self.archive("second", reversed(entries))
        self.assertEqual(security.archive_identity(first), security.archive_identity(second))
        second = self.archive("second", [*entries, ("lib/extra.dll", b"x")])
        self.assertNotEqual(security.archive_identity(first), security.archive_identity(second))

    def test_ambiguous_or_unsafe_paths_are_rejected(self):
        for entries in [[("lib/foo", b"1"), ("lib/Foo", b"2")], [("../evil", b"1")], [("lib/a:ads", b"1")], [("lib/CON.txt", b"1")]]:
            with self.subTest(entries=entries), self.assertRaises(ValueError):
                security.archive_identity(self.archive("bad", entries))

    def test_stable_and_beta_ordering(self):
        self.assertIsNone(security.release_version("1.2.0-beta.1", "stable"))
        self.assertGreater(security.release_version("1.2.0", "stable"), security.release_version("1.2.0-beta.10", "beta"))
        self.assertGreater(security.release_version("1.2.0-beta.10", "beta"), security.release_version("1.2.0-beta.2", "beta"))
        self.assertIsNone(security.release_version("1.2.0-beta.01", "beta"))

    def test_selects_smallest_applicable_delta_only_for_verified_base(self):
        with patch("dashhub.update_security.archive_identity", return_value="a" * 64):
            base = self.archive("base", [("a", b"1")])
            delta = lambda version, length: {"base_version": version, "base_tree": "a" * 64, "bytes": length}
            entries = [delta("1.0.0", 40), delta("1.0.1", 1), delta("1.0.0", 10)]
            self.assertEqual(security.select_delta(entries, "1.0.0", [base], 30), (entries[2], base))
            self.assertIsNone(security.select_delta(entries, "1.0.0", [base], 10))
            self.assertIsNone(security.select_delta(entries, "1.0.0", [], 30))


class UpdateRuntimeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        from dashhub.updates import Updates

        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.events = []
        self.downloads = []
        self.notices = []
        self.manager = Updates(False, lambda event, **detail: self.events.append((event, detail)),
                               self.notices.append)
        self.manager.state.update(current_version="0.1.0", enabled=True, status="idle")
        self.base = self.make_package("com.dashhub.desktop-0.1.0-full.nupkg", b"before")
        self.target = self.make_package("target-full.nupkg", b"after")
        self.deltas = [dict(name="delta.nupkg", bytes=1, base_version="0.1.0",
                            base_tree=security.archive_identity(self.base))]
        self.manifest = dict(version="0.3.0", full={"name": "target-full.nupkg", "bytes": self.target.stat().st_size},
                             tree=security.archive_identity(self.target), deltas=self.deltas, unpacked_bytes=10)
        self.manager.manifest = self.manifest

    def make_package(self, name, contents):
        path = self.root / name
        with ZipFile(path, "w") as archive:
            archive.writestr("lib/app.exe", contents)
        return path

    def setup_adapter(self, *, bad_patch=False, fail_full=False):
        from types import SimpleNamespace
        import shutil

        packages = self.root / "installed" / "packages"
        packages.mkdir(parents=True)
        shutil.copyfile(self.base, packages / self.base.name)

        async def patcher(base, delta, output):
            shutil.copyfile(self.base if bad_patch else self.target, output)

        async def downloader(session, manifest, asset, target, progress):
            self.downloads.append(asset["name"])
            if asset is self.manifest["full"]:
                if fail_full:
                    raise ValueError("Bad digest")
                shutil.copyfile(self.target, target)
            else:
                target.write_bytes(b"d")
            progress(asset["bytes"], 1000)

        self.manager.adapter = SimpleNamespace(packages=packages, patch=patcher)
        self.manager.source = SimpleNamespace(download=downloader)
        return packages

    async def test_skip_version_delta_is_verified_and_installed(self):
        packages = self.setup_adapter()
        await self.manager.stage(None, self.manifest)
        self.assertEqual(self.downloads, ["delta.nupkg"])
        self.assertEqual(self.manager.snapshot()["update_type"], "delta")
        self.assertEqual(self.notices, ["0.3.0"])
        await self.manager.install(True)
        self.assertIn(("update_install", {"package": str(packages / self.target.name), "restart": True}), self.events)

    async def test_corrupt_delta_falls_back_to_full_and_cleans_staging(self):
        packages = self.setup_adapter(bad_patch=True)
        with self.assertLogs("dashhub.updates", "WARNING"):
            await self.manager.stage(None, self.manifest)
        self.assertEqual(self.downloads, ["delta.nupkg", "target-full.nupkg"])
        self.assertEqual(self.manager.snapshot()["update_type"], "full")
        self.assertEqual(list(packages.glob(".dashhub-stage-*")), [])

    async def test_failed_full_never_stages(self):
        packages = self.setup_adapter(bad_patch=True, fail_full=True)
        with self.assertLogs("dashhub.updates", "WARNING"), self.assertRaises(ValueError):
            await self.manager.stage(None, self.manifest)
        self.assertFalse((packages / self.target.name).exists())
        self.assertEqual(list(packages.glob(".dashhub-stage-*")), [])

    async def test_refuses_cached_package_tampering_before_install(self):
        packages = self.setup_adapter()
        await self.manager.stage(None, self.manifest)
        (packages / self.target.name).write_bytes(self.base.read_bytes())
        with self.assertRaises(ValueError):
            await self.manager.install(True)
        self.assertFalse(any(event == "update_install" for event, _ in self.events))

    async def test_insufficient_space_short_circuits_without_network(self):
        from types import SimpleNamespace

        self.setup_adapter()
        with patch("dashhub.updates.shutil.disk_usage", return_value=SimpleNamespace(free=0)):
            with self.assertRaisesRegex(OSError, "Insufficient space"):
                await self.manager.stage(None, self.manifest)
        self.assertEqual(self.downloads, [])

    async def test_rejects_unsigned_paths_and_insecure_redirects(self):
        from dashhub.updates import ReleaseSource

        self.assertFalse(ReleaseSource.allowed_url("http://github.com/x"))
        self.assertFalse(ReleaseSource.allowed_url("https://github.com.attacker.example/x"))
        self.assertFalse(ReleaseSource.allowed_url("https://user:pass@github.com/x"))
        self.assertTrue(ReleaseSource.allowed_url("https://release-assets.githubusercontent.com/file"))


if __name__ == "__main__":
    unittest.main()
