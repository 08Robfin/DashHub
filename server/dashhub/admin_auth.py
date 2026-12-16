"""Who may open the editor of a DashHub server from another device.

The first time the server starts it prints a one-time setup code in its log. Whoever has the code (so whoever can read
the server's log) sets the admin password in the browser. After that the password opens a session, kept in an
HttpOnly cookie sent only over HTTPS. Passwords are stored as scrypt hashes, sessions as SHA-256 hashes."""

import hashlib
import hmac
import ipaddress
import secrets
import time

from .paths import read_json, write_json

COOKIE = "dashhub_admin"
SESSION_DAYS = 30
MAX_SESSIONS = 32
MIN_PASSWORD = 10
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
SCRYPT = {"n": 2 ** 14, "r": 8, "p": 1, "dklen": 32}
TAILSCALE = ipaddress.ip_network("100.64.0.0/10")


def _code():
    raw = "".join(secrets.choice(CODE_ALPHABET) for _ in range(12))
    return f"{raw[:4]}-{raw[4:8]}-{raw[8:]}"


def _digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def hash_password(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    key = hashlib.scrypt(password.encode(), salt=salt, maxmem=64 * 1024 * 1024, **SCRYPT)
    return {"salt": salt.hex(), "hash": key.hex(), **{k: v for k, v in SCRYPT.items() if k != "dklen"}}


def check_password(password, stored):
    if not isinstance(stored, dict) or not stored.get("salt"):
        return False
    try:
        key = hashlib.scrypt(password.encode(), salt=bytes.fromhex(stored["salt"]), n=stored["n"], r=stored["r"], p=stored["p"],
                             dklen=32, maxmem=64 * 1024 * 1024)
    except (ValueError, KeyError, TypeError):
        return False
    return hmac.compare_digest(key.hex(), stored["hash"])


def network_allowed(ip, scope):
    """Where the editor answers from. "lan" (the default): this machine, the local network and Tailscale."""
    if scope == "any":
        return True
    try:
        address = ipaddress.ip_address(ip or "")
    except ValueError:
        return False
    if address.is_loopback:
        return True
    if scope == "local":
        return False
    return (address.is_private and not address.is_link_local) or (address.version == 4 and address in TAILSCALE)


class Limits:
    """Ten wrong answers in ten minutes from one address lock it out for fifteen minutes."""

    FAILS, WINDOW, LOCKOUT = 10, 600.0, 900.0

    def __init__(self):
        self.fails, self.locked = {}, {}

    def blocked(self, ip, now=None):
        now = time.monotonic() if now is None else now
        until = self.locked.get(ip)
        if until and until > now:
            return int(until - now) + 1
        self.locked.pop(ip, None)
        return 0

    def failed(self, ip, now=None):
        now = time.monotonic() if now is None else now
        times = [t for t in self.fails.get(ip, ()) if now - t < self.WINDOW] + [now]
        self.fails[ip] = times
        if len(times) >= self.FAILS:
            self.locked[ip] = now + self.LOCKOUT
            self.fails.pop(ip, None)
        while len(self.fails) > 1024:
            self.fails.pop(next(iter(self.fails)))

    def succeeded(self, ip):
        self.fails.pop(ip, None)


class AdminAuth:
    def __init__(self, path, *, clock=time.time):
        self.path, self.clock = path, clock
        self.limits = Limits()
        data = read_json(path, {})
        self.data = data if isinstance(data, dict) else {}
        self.data.setdefault("sessions", {})
        self._setup_code = None

    def save(self):
        write_json(self.path, self.data)
        try:
            self.path.chmod(0o600)
        except OSError:
            pass

    @property
    def configured(self):
        return bool(self.data.get("password"))

    def setup_code(self, *, new=False):
        """The one-time code that sets the first password, or a new one after `dashhub admin reset`."""
        if self.configured and not new:
            return None
        # Only the hash is kept: after a restart the old code can't be shown again, so a new one replaces it.
        if new or not self._setup_code:
            code = _code()
            self.data["setup"] = {"hash": _digest(code), "at": self.clock()}
            self.save()
            self._setup_code = code
        return self._setup_code

    def reset(self):
        """Forget the password and every session; return a new setup code."""
        self.data.pop("password", None)
        self.data["sessions"] = {}
        return self.setup_code(new=True)

    def setup(self, code, password):
        setup = self.data.get("setup")
        given = str(code or "").strip().upper().replace(" ", "")
        if len(given) == 12:
            given = f"{given[:4]}-{given[4:8]}-{given[8:]}"
        if self.configured or not setup or not hmac.compare_digest(_digest(given), setup.get("hash", "")):
            raise PermissionError("code")
        if not isinstance(password, str) or len(password) < MIN_PASSWORD:
            raise ValueError("password")
        self.data["password"] = hash_password(password)
        self.data.pop("setup", None)
        self.save()
        return self.open_session()

    def login(self, password):
        if not self.configured or not isinstance(password, str) or not check_password(password, self.data["password"]):
            raise PermissionError("password")
        return self.open_session()

    def change_password(self, current, new):
        if not check_password(str(current or ""), self.data.get("password")):
            raise PermissionError("password")
        if not isinstance(new, str) or len(new) < MIN_PASSWORD:
            raise ValueError("password")
        self.data["password"] = hash_password(new)
        self.data["sessions"] = {}
        self.save()
        return self.open_session()

    def open_session(self, label=""):
        token = secrets.token_urlsafe(32)
        now = self.clock()
        sessions = {k: v for k, v in self.data["sessions"].items() if v.get("expires", 0) > now}
        while len(sessions) >= MAX_SESSIONS:
            sessions.pop(min(sessions, key=lambda k: sessions[k].get("at", 0)))
        sessions[_digest(token)] = {"at": now, "expires": now + SESSION_DAYS * 86400, "label": str(label)[:80]}
        self.data["sessions"] = sessions
        self.save()
        return token

    def session(self, token):
        if not isinstance(token, str) or not 20 <= len(token) <= 100:
            return False
        found = self.data["sessions"].get(_digest(token))
        return bool(found and found.get("expires", 0) > self.clock())

    def close_session(self, token):
        if isinstance(token, str) and self.data["sessions"].pop(_digest(token), None):
            self.save()

    def close_all(self):
        self.data["sessions"] = {}
        self.save()

    def count(self):
        now = self.clock()
        return sum(1 for v in self.data["sessions"].values() if v.get("expires", 0) > now)
