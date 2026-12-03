"""Release authentication shared by the Windows client and release tooling."""
import base64
import hashlib
import json
import re
import stat
from zipfile import BadZipFile, ZipFile

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

APP_ID = "com.dashhub.desktop"
VERSION = re.compile(r"(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(?:-beta\.(0|[1-9]\d{0,7}))?", re.ASCII)
REPOSITORY = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_.-]{1,100}", re.ASCII)
SHA = re.compile(r"[0-9a-f]{64}")
PACKAGE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,180}\.nupkg", re.ASCII)
DEVICE = re.compile(r"(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\..*)?", re.I)
MAX_SIZE = 2 * 1024**3
MANIFEST = "dashhub-update.json"


def release_version(value, channel="beta"):
    if not isinstance(value, str) or not (m := VERSION.fullmatch(value)):
        return None
    a, b, c, beta = m.groups()
    if beta is not None and channel == "stable":
        return None
    return (int(a), int(b), int(c), beta is None, int(beta or 0))


def public_keys(encoded):
    keys = [Ed25519PublicKey.from_public_bytes(base64.b64decode(value.strip(), validate=True))
            for value in encoded.split(",")]
    if not 1 <= len(keys) <= 3:
        raise ValueError("Provide one to three update verification keys")
    return keys


def authenticate(document, signature, keys):
    detached = base64.b64decode(signature.strip(), validate=True)
    for key in keys:
        try:
            key.verify(detached, document)
        except InvalidSignature:
            continue
        return json.loads(document)
    raise ValueError("Update manifest signature is invalid")


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def archive_identity(path):
    """Authenticate logical contents: Velopack patch may recompress/reorder ZIP entries."""
    seen, index, total = set(), [], 0
    with ZipFile(path) as archive:
        for entry in archive.infolist():
            name = entry.filename.rstrip("/") if entry.is_dir() else entry.filename
            parts = name.split("/")
            if ("\\" in name or entry.orig_filename != entry.filename or
                    any(not part or part in (".", "..") or part.endswith((".", " "))
                        or DEVICE.fullmatch(part) or any(ord(c) < 32 or c in ':*?"<>|' for c in part) for part in parts)):
                raise ValueError("Unsafe update archive path")
            folded = name.casefold()
            mode = (entry.external_attr >> 16) & 0xFFFF
            if folded in seen or stat.S_ISLNK(mode) or entry.flag_bits & 1:
                raise ValueError("Ambiguous, encrypted or linked update archive entry")
            seen.add(folded)
            if entry.is_dir():
                continue
            total += entry.file_size
            if total > MAX_SIZE or len(index) >= 30000:
                raise ValueError("Update archive exceeds safety limits")
            with archive.open(entry) as stream:
                index.append((name, entry.file_size, hashlib.file_digest(stream, "sha256").hexdigest()))
    if not index:
        raise ValueError("Empty update archive")
    canonical = json.dumps(sorted(index), ensure_ascii=True, separators=(",", ":")).encode("ascii")
    return hashlib.sha256(canonical).hexdigest()


def _digest(value):
    return isinstance(value, str) and SHA.fullmatch(value)


def validate_asset(asset):
    if (not isinstance(asset, dict) or not isinstance(asset.get("name"), str)
            or not PACKAGE.fullmatch(asset["name"]) or type(asset.get("bytes")) is not int
            or not 0 < asset["bytes"] <= MAX_SIZE or not _digest(asset.get("sha256"))):
        raise ValueError("Invalid signed update asset")


def validate_manifest(manifest, tag, repository, platform_id):
    if not isinstance(manifest, dict):
        raise ValueError("Update manifest must be an object")
    version = manifest.get("version")
    if (manifest.get("schema") != 1 or manifest.get("app_id") != APP_ID
            or not release_version(version) or "v" + version != tag
            or manifest.get("repository") != repository or manifest.get("platform") != platform_id
            or manifest.get("channel") != ("beta" if "-beta." in version else "stable")
            or not isinstance(manifest.get("notes"), str) or len(manifest["notes"]) > 16000
            or not _digest(manifest.get("tree")) or type(manifest.get("unpacked_bytes")) is not int
            or not 0 < manifest["unpacked_bytes"] <= MAX_SIZE):
        raise ValueError("Update manifest is incompatible")
    validate_asset(manifest.get("full"))
    deltas = manifest.get("deltas")
    if not isinstance(deltas, list) or len(deltas) > 20:
        raise ValueError("Invalid delta index")
    names = {manifest["full"]["name"]}
    for delta in deltas:
        validate_asset(delta)
        base = release_version(delta.get("base_version"))
        if (not base or base >= release_version(version) or not _digest(delta.get("base_tree"))
                or delta["name"] in names):
            raise ValueError("Invalid delta base")
        names.add(delta["name"])
    return manifest


def select_delta(deltas, current, local_packages, full_bytes):
    candidates = sorted((item for item in deltas if item["base_version"] == current and item["bytes"] < full_bytes),
                        key=lambda item: item["bytes"])
    if not candidates:
        return None
    paths = {}
    for package in local_packages:
        try:
            paths[archive_identity(package)] = package
        except (BadZipFile, ValueError, OSError, RuntimeError):
            continue
    return next(((item, paths[item["base_tree"]]) for item in candidates if item["base_tree"] in paths), None)
