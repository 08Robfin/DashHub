"""Automatisations: des enchaînements lancés par l'heure, une condition ou le démarrage (voir docs/LOGIC.md)."""
import asyncio
import datetime
import traceback

from .logic import test_all

START_DELAY = 3  # secondes après le démarrage des extensions


def _at(text):
    hour, _, minute = str(text).partition(":")
    return (int(hour), int(minute)) if hour.strip().isdigit() and minute.strip().isdigit() else None


class Automations:
    def __init__(self, host):
        self.host = host
        self.task = None
        self.running = set()

    def start(self):
        self.task = asyncio.create_task(self._loop())

    async def stop(self):
        for task in [self.task, *self.running]:
            if task:
                task.cancel()

    def find(self, aid):
        return next((a for a in self.host.deck.get("automations", []) if a.get("id") == aid), None)

    def launch(self, auto):
        task = asyncio.create_task(self._run(auto))
        self.running.add(task)
        task.add_done_callback(self.running.discard)

    async def _run(self, auto):
        name = auto.get("name") or auto.get("id")
        try:
            out = await self.host.run(auto.get("actions"))
            for error in out["errors"]:
                print(f"Automatisation « {name} »: {error}", flush=True)
        except Exception:
            print(f"Automatisation « {name} » en échec:\n{traceback.format_exc()}", flush=True)

    async def _loop(self):
        await asyncio.sleep(START_DELAY)
        for auto in self.host.deck.get("automations", []):
            if auto.get("enabled", True) and auto.get("trigger", {}).get("kind") == "start":
                self.launch(auto)
        was = {}  # dernier résultat des conditions de chaque « when »: on ne lance que sur le passage de faux à vrai
        minute = None
        while True:
            now = datetime.datetime.now()
            new_minute = now.strftime("%Y-%m-%d %H:%M") != minute
            minute = now.strftime("%Y-%m-%d %H:%M")
            for auto in list(self.host.deck.get("automations", [])):  # lu à chaque tour: le deck change en direct
                try:
                    self._check(auto, now, new_minute, was)
                except Exception as e:
                    print(f"Automatisation « {auto.get('name')} » illisible: {e!r}", flush=True)
            await asyncio.sleep(1)

    def _check(self, auto, now, new_minute, was):
        trigger, on = auto.get("trigger", {}), auto.get("enabled", True)
        kind = trigger.get("kind")
        if kind == "when":
            true = test_all(self.host.state, trigger.get("conds"), trigger.get("join"))
            before = was.get(auto["id"], true)  # première fois: simple référence, sans lancer
            was[auto["id"]] = true
            if on and true and not before:
                self.launch(auto)
        elif kind == "time" and on and new_minute and _at(trigger.get("at")) == (now.hour, now.minute):
            days = {str(d) for d in trigger.get("days") or []}
            if not days or str(now.isoweekday()) in days:
                self.launch(auto)
