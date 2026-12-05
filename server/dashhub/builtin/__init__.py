import sys

from .flow import Flow
from .sound import Sound
from .system import System

BUILTIN = [Flow, Sound, System]
if sys.platform == "win32":
    from .inputs import Keyboard, Mouse
    from .windows import Windows

    BUILTIN[1:1] = [Windows, Keyboard, Mouse]
elif sys.platform.startswith("linux"):
    from .inputs import Keyboard, Mouse
    from .linux import Linux

    BUILTIN[1:1] = [Linux, Keyboard, Mouse]
