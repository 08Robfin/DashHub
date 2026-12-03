import sys

from .flow import Flow
from .system import System

BUILTIN = [Flow, System]
if sys.platform == "win32":
    from .inputs import Keyboard, Mouse
    from .windows import Windows

    BUILTIN[1:1] = [Windows, Keyboard, Mouse]
