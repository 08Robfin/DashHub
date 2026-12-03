"""Generate and validate the update feed for a draft GitHub release. Never publishes."""
import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from dashhub import update_security as sec

PLATFORM = "windows-x64"


def asset(path):
    return {"name": path.name, "bytes": path.stat().st_size, "sha256": sec.sha256(path)}


def verify_asset(path, record):
    if not path.is_file() or asset(path) != {key: record[key] for key in ("name", "bytes", "sha256")}:
        raise ValueError(f"{path.name} does not match signed metadata")


def inspect_nupkg(path, version):
    with ZipFile(path) as zi:
        nuspecs = [x for x in zi.infolist() if x.filename.endswith(".nuspec") and "/" not in x.filename]
        if len(nuspecs) != 1 or nuspecs[0].file_size > 65536:
            raise ValueError("Invalid Velopack package manifest")
        metadata = ET.fromstring(zi.read(nuspecs[0]))
        metadata = {e.tag.rsplit("}", 1)[-1]: e.text for e in metadata.iter()}
        if metadata.get("id") != sec.APP_ID or metadata.get("version") != version:
            raise ValueError(f"Wrong app ID/version inside {path.name}")
        paths = {i.filename for i in zi.infolist() if not i.is_dir()}
        if not any(path.startswith("lib/") and path.endswith("/dashhub.exe") for path in paths):
            raise ValueError("Package does not contain DashHub")
        return sum(i.file_size for i in zi.infolist())


def read_manifest(directory, version, repo, keys):
    manifest = directory / sec.MANIFEST
    signed = sec.authenticate(manifest.read_bytes(), manifest.with_suffix(".json.sig").read_bytes(), keys)
    return sec.validate_manifest(signed, "v" + version, repo, PLATFORM)


def verify(output, version, repo, keys):
    manifest = read_manifest(output, version, repo, keys)
    full = output / manifest["full"]["name"]
    verify_asset(full, manifest["full"])
    if sec.archive_identity(full) != manifest["tree"] or inspect_nupkg(full, version) != manifest["unpacked_bytes"]:
        raise ValueError("Full package content does not match signed metadata")
    for delta in manifest["deltas"]:
        verify_asset(output / delta["name"], delta)
    print(f"Verified signature, full package, and {len(manifest['deltas'])} delta(s)")
    return manifest


def run_velo(*args):
    subprocess.run([os.environ.get("VPK_EXE", "vpk"), *map(str, args)], check=True)


def build(args, keys):
    seed = base64.b64decode(os.environ.pop("DASHHUB_UPDATE_PRIVATE_KEY"), validate=True)
    private = Ed25519PrivateKey.from_private_bytes(seed)
    if private.public_key().public_bytes_raw() not in {key.public_bytes_raw() for key in keys}:
        raise ValueError("Release signer is not among the embedded update public keys")
    folder = args.output.resolve()
    matches = list(folder.glob(f"{sec.APP_ID}-{args.version}-full.nupkg"))
    if len(matches) != 1:
        raise ValueError("Expected an exact app/version Velopack full package")
    full = matches[0]
    tree = sec.archive_identity(full)
    notes = args.notes_file.read_text("utf-8-sig").strip()
    if len(notes) > 16000:
        raise ValueError("Release notes exceed 16,000 characters")
    manifest = {"schema": 1, "app_id": sec.APP_ID, "platform": PLATFORM, "repository": args.repo,
                "version": args.version, "channel": "beta" if "-beta." in args.version else "stable",
                "notes": notes, "tree": tree, "full": asset(full), "deltas": [],
                "unpacked_bytes": inspect_nupkg(full, args.version)}
    seen = set()
    for base in [item.resolve() for group in args.base for item in group]:
        prefix, suffix = sec.APP_ID + "-", "-full.nupkg"
        if not base.name.startswith(prefix) or not base.name.endswith(suffix):
            raise ValueError(f"Invalid previous full package name {base.name}")
        version = base.name[len(prefix):-len(suffix)]
        ordering = sec.release_version(version)
        if not ordering or ordering >= sec.release_version(args.version) or version in seen:
            continue
        seen.add(version)
        old = read_manifest(base.parent, version, args.repo, keys)
        verify_asset(base, old["full"])
        if sec.archive_identity(base) != old["tree"] or inspect_nupkg(base, version) != old["unpacked_bytes"]:
            raise ValueError(f"Invalid previous release archive {base.name}")
        delta = folder / f"{sec.APP_ID}-{version}-to-{args.version}-delta.nupkg"
        delta.unlink(missing_ok=True)
        run_velo("delta", "generate", "--base", base, "--new", full, "--output", delta)
        if delta.stat().st_size >= full.stat().st_size:
            print(f"{version} -> {args.version}: delta no smaller than full; discarded")
            delta.unlink()
            continue
        with tempfile.TemporaryDirectory() as work:
            rebuilt = Path(work) / "rebuilt.nupkg"
            run_velo("delta", "patch", "--base", base, "--patch", delta, "--output", rebuilt)
            if sec.archive_identity(rebuilt) != tree:
                raise ValueError(f"Delta from {version} does not reconstruct the signed package")
        manifest["deltas"].append({**asset(delta), "base_version": version, "base_tree": old["tree"]})
        saved = full.stat().st_size - delta.stat().st_size
        print(f"{version} -> {args.version}: {delta.stat().st_size:,} delta vs {full.stat().st_size:,} full; "
              f"saved {saved:,} bytes ({100 * saved / full.stat().st_size:.2f}%)")
    path = folder / sec.MANIFEST
    document = (json.dumps(manifest, sort_keys=True, ensure_ascii=True, separators=(",", ":")) + "\n").encode()
    path.write_bytes(document)
    path.with_suffix(".json.sig").write_bytes(base64.b64encode(private.sign(document)) + b"\n")
    verify(folder, args.version, args.repo, keys)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    modes = parser.add_subparsers(dest="action", required=True)
    generate = modes.add_parser("build")
    verify_mode = modes.add_parser("verify")
    generate.add_argument("--notes-file", type=Path, required=True)
    generate.add_argument("--base", type=Path, nargs="+", action="append", default=[])
    for mode in (generate, verify_mode):
        mode.add_argument("--version", required=True)
        mode.add_argument("--output", type=Path, required=True)
        mode.add_argument("--repo", required=True)
    options = parser.parse_args()
    if not sec.release_version(options.version) or not sec.REPOSITORY.fullmatch(options.repo):
        parser.error("Use MAJOR.MINOR.PATCH[-beta.N] and OWNER/REPO")
    keys = sec.public_keys(os.environ["DASHHUB_UPDATE_PUBLIC_KEYS"])
    if options.action == "build":
        build(options, keys)
    else:
        verify(options.output.resolve(), options.version, options.repo, keys)


if __name__ == "__main__":
    main()
