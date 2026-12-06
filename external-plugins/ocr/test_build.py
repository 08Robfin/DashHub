"""Portable staging tests for the OCR archive builder (no OCR dependencies)."""
import json
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

import build


class ArchiveBuildTests(unittest.TestCase):
    def fixture(self, root, *, escape=False):
        alias = root / "temp-alias"
        real = root / "real-temp"
        real.mkdir()
        try:
            alias.symlink_to(real, target_is_directory=True)
        except (OSError, NotImplementedError) as exc:
            self.skipTest(f"Creating a temp directory alias is not supported on this runner: {exc}")

        # The aliased path accurately reproduces resolving native paths on
        # the hosted runners (/var -> /private/var; RUNNER~1 -> runneradmin).
        def fake_process(*args, **kwargs):
            command = args[0]
            if "--distpath" in command:
                worker = Path(command[command.index("--distpath") + 1]) / "dashhub-ocr"
                runtime = worker / "_internal"
                runtime.mkdir(parents=True)
                name = "dashhub-ocr.exe" if build.target()[0] == "windows" else "dashhub-ocr"
                (worker / name).write_bytes(b"pack executable fixture")
                for name in ("det", "rec", "cls"):
                    (runtime / f"{name}.onnx").write_bytes(name.encode())
                if escape:
                    outside = root / "outside.txt"
                    outside.write_bytes(b"must not ship")
                    (worker / "escape.txt").symlink_to(outside)
            return SimpleNamespace(stdout=b'{"error":"fixture"}\n')

        with (
            patch.object(build, "runtime_sources", return_value={}),
            patch.object(build.tempfile, "TemporaryDirectory", return_value=AliasTemp(alias)),
            patch.object(build.subprocess, "run", side_effect=fake_process),
        ):
            build.build(root / "output")

    def test_create_archive_from_aliased_staging_root(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            self.fixture(root)
            output = root / "output"
            path = next(output.glob("*.zip"))
            manifest = json.loads(path.with_suffix(".json").read_bytes())
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(set(archive.namelist()), set(manifest["files"]))
                self.assertEqual(archive.read("_internal/rec.onnx"), b"rec")
                self.assertNotIn("temp-alias", "\n".join(archive.namelist()))

    def test_reject_link_escaping_aliased_staging_root(self):
        with tempfile.TemporaryDirectory() as work:
            with self.assertRaisesRegex(RuntimeError, "Unexpected symlink"):
                self.fixture(Path(work), escape=True)


class AliasTemp:
    def __init__(self, path):
        self.path = path

    def __enter__(self):
        return str(self.path)

    def __exit__(self, *exc):
        pass


if __name__ == "__main__":
    unittest.main()
