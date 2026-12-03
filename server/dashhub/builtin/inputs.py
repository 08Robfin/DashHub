"""Clavier et souris."""
import asyncio

from .. import winput
from ..api import Plugin, action, button, field


class Keyboard(Plugin):
    id = "keyboard"
    name = "Clavier"
    icon = "keyboard"
    description = "Raccourcis et saisie de texte."
    presets = [
        button("Raccourci", "keyboard", "keyboard.hotkey", keys=""),
        button("Texte", "type", "keyboard.text", text=""),
        button("Volume +", "volume", "keyboard.hotkey", keys="volumeup"),
        button("Volume -", "volume", "keyboard.hotkey", keys="volumedown"),
        button("Capture", "camera", "keyboard.hotkey", keys="win+shift+s"),
        button("Bureau", "monitor", "keyboard.hotkey", keys="win+d"),
        button("Copier", "copy", "keyboard.hotkey", keys="ctrl+c"),
        button("Coller", "layers", "keyboard.hotkey", keys="ctrl+v"),
    ]

    @action("hotkey", "Envoyer un raccourci", icon="keyboard", fields=[
        field("keys", "Raccourci", kind="keys", help="Exemples: ctrl+shift+m, alt+f4, f13, mediaplay, volumeup."),
    ])
    async def hotkey(self, keys=""):
        await asyncio.to_thread(winput.hotkey, keys)

    @action("text", "Taper un texte", icon="type", fields=[field("text", "Texte", kind="textarea")])
    async def text(self, text=""):
        await asyncio.to_thread(winput.type_text, text)


class Mouse(Plugin):
    id = "mouse"
    name = "Souris"
    icon = "mouse"
    description = "Clics, molette et déplacement du pointeur."
    presets = [
        button("Clic", "mouse", "mouse.click", button="left", double=False),
        button("Défiler", "chevron-down", "mouse.scroll", notches=-3),
    ]

    @action("click", "Cliquer", icon="mouse", fields=[
        field("button", "Bouton", kind="select", choices=[["left", "Gauche"], ["right", "Droit"], ["middle", "Milieu"]], default="left"),
        field("double", "Double clic", kind="bool", default=False),
    ])
    def click(self, button="left", double=False):
        winput.click(button, double)

    @action("scroll", "Faire défiler", icon="mouse", fields=[
        field("notches", "Crans (négatif pour descendre)", kind="number", default=-3),
    ])
    def scroll(self, notches=-3):
        winput.scroll(notches)

    @action("move", "Déplacer le pointeur", icon="mouse", fields=[
        field("x", "X", kind="number", default=0),
        field("y", "Y", kind="number", default=0),
        field("relative", "Relatif à la position actuelle", kind="bool", default=False),
    ])
    def move(self, x=0, y=0, relative=False):
        winput.move(x, y, relative)
