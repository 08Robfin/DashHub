"""Talks to the local Codex app-server (JSON-RPC over stdio), started only for one request and stopped right after."""
import asyncio
import json
import os
import shutil
import subprocess
import sys


def executable():
    found = shutil.which("codex")
    if found:
        return found
    app = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "OpenAI", "Codex", "bin", "codex.exe")
    return app if os.path.isfile(app) else None


async def call(method, params=None, timeout=25):
    """One request to a fresh app-server. Raises OSError when Codex is missing, RuntimeError on an error answer."""
    exe = executable()
    if not exe:
        raise OSError("codex not found")
    flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0  # no console window popping up
    proc = await asyncio.create_subprocess_exec(exe, "app-server", stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                                stderr=subprocess.DEVNULL, creationflags=flags, limit=4 << 20)

    async def ask(request_id, name, body):
        proc.stdin.write((json.dumps({"id": request_id, "method": name, "params": body}) + "\n").encode())
        await proc.stdin.drain()
        while True:
            line = await proc.stdout.readline()
            if not line:
                raise RuntimeError("codex app-server closed")
            message = json.loads(line)
            if message.get("id") == request_id:  # notifications in between are skipped
                if "error" in message:
                    raise RuntimeError(str(message["error"].get("message") or message["error"]))
                return message.get("result")

    async def run():
        await ask(1, "initialize", {"clientInfo": {"name": "dashhub", "title": "DashHub", "version": "1"}, "capabilities": None})
        proc.stdin.write(b'{"method":"initialized"}\n')
        return await ask(2, method, params or {})

    try:
        return await asyncio.wait_for(run(), timeout)
    finally:
        if proc.returncode is None:
            proc.kill()
        await proc.wait()
