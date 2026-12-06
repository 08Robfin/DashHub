# Needs web/dist (pnpm build) and Playwright with Chromium (default) or WebKit. Opt-in extensions are turned on, since one of them broke 0.3.0.
import json
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def start(data, port):
    every = sorted(p.name for p in (ROOT / "plugins").iterdir() if (p / "plugin.py").exists() and not p.name.startswith("_"))
    (data / "settings.json").write_text(json.dumps({"port": port, "language": "en", "onboarded": True, "autostart": False, "opted": every}))
    code = "import sys, runpy; sys.path.insert(0, 'server'); runpy.run_module('dashhub', run_name='__main__')"
    server = subprocess.Popen([sys.executable, "-c", code, "--data", str(data)], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    for _ in range(60):
        try:
            socket.create_connection(("127.0.0.1", port), timeout=1).close()
            return server
        except OSError:
            if server.poll() is not None:
                sys.exit(f"the server stopped:\n{server.stdout.read()}")
            time.sleep(1)
    server.kill()
    sys.exit(f"the server never listened on {port}:\n{server.stdout.read()}")


def main():
    port = free_port()
    with tempfile.TemporaryDirectory() as tmp:
        server = start(Path(tmp), port)
        errors = []
        try:
            with sync_playwright() as p:
                browser_name = sys.argv[1] if len(sys.argv) > 1 else "chromium"
                if browser_name not in ("chromium", "webkit"):
                    raise ValueError(f"Unknown test browser: {browser_name}")
                page = getattr(p, browser_name).launch().new_page(viewport={"width": 1600, "height": 1000})
                page.on("pageerror", lambda e: errors.append(f"{page.url}: {e}"))
                page.on("console", lambda m: m.type == "error" and errors.append(f"{page.url}: {m.text}"))
                base = f"http://127.0.0.1:{port}"

                page.goto(f"{base}/")
                page.wait_for_selector("nav.rail")
                pages = page.locator("nav.rail > button.rail-btn:not(.rail-view):not(.rail-immersive)")
                for i in range(pages.count()):
                    pages.nth(i).click()
                    page.wait_for_timeout(300)
                print(f"hub: {pages.count()} pages")

                guessed = page.evaluate("""async () => {
                  const { guess, state } = window.DashHub;
                  guess(["_guess", "on"], true, new Promise((r) => setTimeout(() => r(false), 50)));
                  const atOnce = state.value._guess?.on;
                  await new Promise((r) => setTimeout(r, 150));
                  return [atOnce, state.value._guess?.on ?? "gone"];
                }""")
                assert guessed == [True, "gone"], f"an optimistic guess shows at once and goes when the action fails: {guessed}"

                if sys.platform == "darwin":
                    page.goto(f"{base}/setup")
                    page.get_by_role("button", name="Get started", exact=True).click()
                    page.get_by_role("heading", name="macOS permissions", exact=True).wait_for()
                    page.get_by_role("button", name="Request access", exact=True).wait_for()
                    page.goto(f"{base}/setup?step=macos")
                    page.get_by_role("heading", name="macOS permissions", exact=True).wait_for()
                    page.get_by_role("button", name="Check again", exact=True).click()
                    print("macOS onboarding: permission guide available without triggering consent")
                page.goto(f"{base}/edit")
                page.wait_for_selector(".ed-grid")
                peeks = 0
                for cat in page.locator(".lib-cat").all():
                    cat.click()
                    for item in page.locator(".lib-row .lib-add").all():
                        item.dispatch_event("pointerenter", {"pointerType": "mouse"})
                        page.wait_for_selector(".lib-peek", timeout=3000)
                        peeks += 1
                        item.dispatch_event("pointerleave", {"pointerType": "mouse"})
                assert peeks > 50, f"only {peeks} widgets in the library"
                assert page.locator(".missing").count() == 0, "a widget shows an error in the editor"
                print(f"editor: {peeks} widget previews")

                page.get_by_role("button", name="Profiles", exact=True).click()
                page.wait_for_timeout(300)
                page.keyboard.press("Escape")
                page.get_by_role("button", name="Automations and APIs", exact=True).click()
                page.wait_for_timeout(500)
                assert page.locator(".ed-grid").count() == 0, "the editor still shows under the automations"
                page.locator(".studio-tab", has_text="API requests").click()
                page.get_by_role("button", name="Create a request").click()
                page.wait_for_timeout(300)
                assert page.locator(".api-work .api-url").count() == 1, "a new API request opens its workspace"
                print("profiles and automations: opened")
        finally:
            if errors:
                print("errors in the page:\n" + "\n".join(dict.fromkeys(errors)))
            server.terminate()
            server.wait(10)
    if errors:
        sys.exit(1)
    print("ui: ok")


if __name__ == "__main__":
    main()
