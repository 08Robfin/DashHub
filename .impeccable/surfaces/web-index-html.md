---
version: 1
slug: "web-index-html"
primary_target: "web/index.html"
related_targets: ["web/edit.html"]
---

# Surface brief: Hub deck and PC editor

Scope: `web/index.html` (the deck shown on the Nest Hub) and `web/edit.html` (the layout editor on the PC). Visitor mode: Operate. Build path: code-led.

Audience and job: the owner, at night, taps a control or reads a state in under a second. On the PC, the same person arranges widgets.

Constraints: 1024x600 at dpr 1, touch only on the Hub, Google Sans available on the device. Editor is desktop, pointer and keyboard.

## Direction contract

THESIS: A deck of keys, not a dashboard of cards. Every tile is a physical-feeling key whose fill is its state. It refuses the grey admin grid with one bright accent.

OWN-WORLD: Near-black ground tinted toward red (oklch 13% 0.008 20, base #050506 mixed with 8% accent). Tiles one step lighter, no borders, 14px corners. Accent is oxblood (oklch 36% 0.11 22), used as a full tile fill for active state and as slider fill. Text is dim warm off-white, never pure white. Authored line icons, 1.75 stroke, round caps. Google Sans, tabular numerals.

STORY: The owner sees at a glance what is muted, what plays, who talks. They tap, the key answers under the finger, the state changes.

FIRST VIEWPORT: Left rail 60px wide (44px touch targets) with one icon per page and the active page filled in accent. The rest is the grid, 8 by 5 buttons by default with half-button steps, 12px outer padding, 8px gaps. Default home page: media tile 4x2 top left, clock and system load top right, four mute keys under them, five vertical sliders bottom left, notifications bottom right.

FORM: Bento key grid. Signature interaction: the ember press, an accent bloom that grows from the exact touch point through a clip-path circle while the key sinks 3%. Motion grammar: exponential ease-out, 180ms for state fills, 420ms for the ember at 30% of the light accent, pages follow the finger and settle in 320ms. seed: none (pinned) "Bento design, mais minimaliste", "dark mode", "couleurs d'accent rouge très foncé, qui se confond limite un petit peu avec le noir", "un peu dans l'idée du stream deck", "des petites transitions [...] sur les widgets, au changement de tab".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
