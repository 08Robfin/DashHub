"""Veille et arrêt du PC, vus par Windows.

Windows prévient les fenêtres de premier niveau avant la mise en veille (WM_POWERBROADCAST) et avant
l'arrêt (WM_QUERYENDSESSION). Une fenêtre invisible les reçoit, et DashHub prévient le Hub tout de suite:
il passe à l'horloge de nuit au lieu d'afficher une alerte. Ailleurs que sous Windows, rien n'est surveillé.
"""
import sys
import threading

WM_POWERBROADCAST = 0x0218
WM_QUERYENDSESSION = 0x0011
PBT_APMSUSPEND = 0x0004
PBT_APMRESUMESUSPEND = 0x0007
PBT_APMRESUMEAUTOMATIC = 0x0012


_listener = None  # le serveur en cours: il change à chaque redémarrage sur place, la fenêtre reste


def watch(on_event):
    """on_event("sleep") avant la veille ou l'arrêt, on_event("wake") à la sortie de veille. Appelé depuis un autre fil."""
    global _listener
    started = _listener is not None
    _listener = on_event
    if sys.platform == "win32" and not started:
        threading.Thread(target=_pump, daemon=True, name="power").start()


def _emit(event):
    try:
        _listener(event)
    except Exception:
        pass  # le serveur redémarre peut-être à cet instant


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
            return True  # on ne retient jamais l'arrêt
        return win32gui.DefWindowProc(hwnd, msg, wparam, lparam)

    wc = win32gui.WNDCLASS()
    wc.lpfnWndProc = proc
    wc.lpszClassName = "DashHubPower"
    wc.hInstance = win32api.GetModuleHandle(None)
    win32gui.RegisterClass(wc)
    # une vraie fenêtre de premier niveau, jamais affichée: les fenêtres « message seulement » ne reçoivent pas ces annonces
    win32gui.CreateWindow(wc.lpszClassName, "DashHub", 0, 0, 0, 0, 0, 0, 0, wc.hInstance, None)
    win32gui.PumpMessages()
