"""Download only verified model data, never install or execute downloaded Python."""
import asyncio
import hashlib
import io
import json
import os
import tempfile
import zipfile
from pathlib import Path

from aiohttp import ClientSession, ClientTimeout

VERSION = "1.4.4"
WHEEL_URL = (
    "https://files.pythonhosted.org/packages/ba/12/"
    "1e5497183bdbe782dbb91bad1d0d2297dba4d2831b2652657f7517bfc6df/"
    "rapidocr_onnxruntime-1.4.4-py3-none-any.whl"
)
# PyPI release files: https://pypi.org/project/rapidocr-onnxruntime/1.4.4/#files
WHEEL_SHA256 = "971d7d5f223a7a808662229df1ef69893809d8457d834e6373d3854bc1782cbf"
MAX_DOWNLOAD = 20 * 1024 * 1024
MAX_MODEL = 32 * 1024 * 1024
KINDS = ("det", "rec", "cls")


def _sha(data):
    return hashlib.sha256(data).hexdigest()


def cache_dir(data):
    return Path(data) / "vision" / ("rapidocr-" + VERSION)


def cached_models(folder):
    """Return all three absolute model paths only if the cache is complete and intact."""
    folder = Path(folder)
    try:
        manifest = json.loads((folder / "manifest.json").read_text("utf-8"))
        if manifest["wheel"] != WHEEL_SHA256 or set(manifest["models"]) != set(KINDS):
            return None
        result = {}
        for kind in KINDS:
            entry = manifest["models"][kind]
            path = folder / (kind + ".onnx")
            if path.stat().st_size != entry["size"] or not 0 < entry["size"] <= MAX_MODEL:
                return None
            if _sha(path.read_bytes()) != entry["sha256"]:
                return None
            result[kind] = str(path.resolve())
        return result
    except (OSError, ValueError, KeyError, TypeError):
        return None


def extract_models(archive, folder):
    """Extract just the expected three ONNX model files from a pinned, verified wheel."""
    if len(archive) > MAX_DOWNLOAD or _sha(archive) != WHEEL_SHA256:
        raise ValueError("OCR model archive failed SHA-256 verification")
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    manifest = {"wheel": WHEEL_SHA256, "models": {}}
    with zipfile.ZipFile(io.BytesIO(archive)) as wheel, tempfile.TemporaryDirectory(
            prefix=".ocr-", dir=folder) as temp:
        staging = Path(temp)
        for kind in KINDS:
            matches = [
                entry for entry in wheel.infolist()
                if entry.filename.startswith("rapidocr_onnxruntime/models/")
                and Path(entry.filename).suffix == ".onnx"
                and ("_" + kind + "_") in Path(entry.filename).name.lower()
            ]
            if len(matches) != 1 or not 0 < matches[0].file_size <= MAX_MODEL:
                raise ValueError("Unexpected OCR model archive layout: " + kind)
            content = wheel.read(matches[0])
            (staging / (kind + ".onnx")).write_bytes(content)
            manifest["models"][kind] = {"size": len(content), "sha256": _sha(content)}
        (staging / "manifest.json").write_text(json.dumps(manifest), "utf-8")
        # Commit manifest last: interrupted downloads never count as installed.
        for kind in KINDS:
            os.replace(staging / (kind + ".onnx"), folder / (kind + ".onnx"))
        os.replace(staging / "manifest.json", folder / "manifest.json")
    return cached_models(folder)


async def _download(http):
    archive = bytearray()
    timeout = ClientTimeout(total=120, connect=10, sock_read=20)
    async with http.get(WHEEL_URL, timeout=timeout, allow_redirects=False) as response:
        response.raise_for_status()
        if response.content_length is not None and response.content_length > MAX_DOWNLOAD:
            raise ValueError("OCR model archive is too large")
        async for chunk in response.content.iter_chunked(64 * 1024):
            archive.extend(chunk)
            if len(archive) > MAX_DOWNLOAD:
                raise ValueError("OCR model archive is too large")
    return archive


async def ensure_models(http, folder):
    cached = await asyncio.to_thread(cached_models, folder)
    if cached:
        return cached
    if http is None:
        # Honor standard proxies for the fixed, verified HTTPS download only,
        # not for the shared plugin session (which also handles local devices).
        async with ClientSession(trust_env=True) as client:
            archive = await _download(client)
    else:
        archive = await _download(http)
    # Keep extraction serialized even if the caller is cancelled at this point.
    task = asyncio.create_task(asyncio.to_thread(extract_models, archive, folder))
    try:
        result = await asyncio.shield(task)
    except asyncio.CancelledError:
        try:
            await task
        except Exception:
            pass
        raise
    if not result:
        raise RuntimeError("OCR model cache could not be verified")
    return result
