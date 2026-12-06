# HUD calibration example

This example reads a number and a colored indicator from the owner’s display.
It does not inspect a game process or send game inputs.

1. Copy this folder into your DashHub data directory under **extensions/**.
2. Restart DashHub, enable **HUD calibration example**, and turn on local
   screen capture for it.
3. In the extension’s settings, open **Calibrate zones**. Select the screen,
   draw a rectangle around each named HUD item and save. Use your normal HUD
   scale and safe-area settings.
4. To read the counter, install the optional OCR pack in **Settings → Vision**.
   The player does not need to edit the extension or paste coordinates.

The two readings are published as the extension’s normal state. An extension
can use them in its widgets or add its own event logic, for example comparing
the new score to the last accepted score before reporting a change. Tune the
reference color to the app or game you support: red here is just an example.
