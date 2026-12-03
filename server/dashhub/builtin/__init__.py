"""Modules intégrés au noyau. Ils utilisent la même API que les extensions."""
import sys

from .flow import Flow
from .system import System

BUILTIN = [Flow, System]
if sys.platform == "win32":  # clavier, souris et commandes Windows passent par l'API de Windows
    from .inputs import Keyboard, Mouse
    from .windows import Windows

    BUILTIN[1:1] = [Windows, Keyboard, Mouse]
