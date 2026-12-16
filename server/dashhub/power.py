import sys
import threading

WM_POWERBROADCAST = 0x0218
WM_QUERYENDSESSION = 0x0011
WM_ENDSESSION = 0x0016
PBT_APMSUSPEND = 0x0004
PBT_APMRESUMESUSPEND = 0x0007
PBT_APMRESUMEAUTOMATIC = 0x0012


_listener = None
asleep = False  # True from a sleep or shutdown notice until the wake: a program started in between fails


def watch(on_event):
    global _listener
    started = _listener is not None
    _listener = on_event
    if sys.platform == "win32" and not started:
        threading.Thread(target=_pump, daemon=True, name="power").start()
    elif sys.platform == "darwin":
        import asyncio

        loop = asyncio.get_running_loop()
        if not any(t.get_name() == "dashhub-mac-power" for t in asyncio.all_tasks(loop)):
            loop.create_task(_mac_watch(), name="dashhub-mac-power")
    elif sys.platform.startswith("linux"):
        import asyncio

        asyncio.get_running_loop().create_task(_logind())


async def _mac_watch():
    # The server runs asyncio on its main thread. Pump a bounded Cocoa run-loop
    # slice so NSWorkspace can deliver native sleep/wake notifications.
    import asyncio
    import objc
    from AppKit import NSWorkspace, NSWorkspaceWillSleepNotification, NSWorkspaceDidWakeNotification
    from Foundation import NSDate, NSRunLoop

    center = NSWorkspace.sharedWorkspace().notificationCenter()
    tokens = []
    try:
        for name, event in ((NSWorkspaceWillSleepNotification, "sleep"), (NSWorkspaceDidWakeNotification, "wake")):
            tokens.append(center.addObserverForName_object_queue_usingBlock_(name, None, None,
                           lambda _notification, event=event: _emit(event)))
        while True:
            with objc.autorelease_pool():
                NSRunLoop.currentRunLoop().runUntilDate_(NSDate.dateWithTimeIntervalSinceNow_(0.005))
            await asyncio.sleep(0.25)
    finally:
        for token in tokens:
            center.removeObserver_(token)


async def _logind():
    from . import dbus

    def signal(member, body):
        if member in ("PrepareForSleep", "PrepareForShutdown") and body:
            _emit("sleep" if body[0] else "wake")

    try:
        await dbus.on_signal("type='signal',sender='org.freedesktop.login1',interface='org.freedesktop.login1.Manager'", signal, system=True)
    except Exception as e:
        print(f"logind unavailable: {e!r}", flush=True)


def _emit(event):
    global asleep
    asleep = event == "sleep"
    try:
        _listener(event)
    except Exception:
        pass


def _pump():
    import win32api
    import win32gui

    def proc(hwnd, msg, wparam, lparam):
        if msg == WM_POWERBROADCAST:
            if wparam == PBT_APMSUSPEND:
                _emit("sleep")
            elif wparam in (PBT_APMRESUMESUSPEND, PBT_APMRESUMEAUTOMATIC):
                _emit("wake")
            return True
        if msg == WM_QUERYENDSESSION:
            _emit("sleep")
            return True
        if msg == WM_ENDSESSION:
            if not wparam:  # the shutdown was cancelled
                _emit("wake")
            return 0
        return win32gui.DefWindowProc(hwnd, msg, wparam, lparam)

    wc = win32gui.WNDCLASS()
    wc.lpfnWndProc = proc
    wc.lpszClassName = "DashHubPower"
    wc.hInstance = win32api.GetModuleHandle(None)
    win32gui.RegisterClass(wc)
    win32gui.CreateWindow(wc.lpszClassName, "DashHub", 0, 0, 0, 0, 0, 0, 0, wc.hInstance, None)
    win32gui.PumpMessages()
