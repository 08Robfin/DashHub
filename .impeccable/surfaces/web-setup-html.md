---
version: 1
slug: "web-setup-html"
primary_target: "web/setup.html"
related_targets: []
---

# Surface brief: first-run setup assistant

Scope: `web/setup.html` (served at /setup on loopback only, opened by the desktop app on first launch and from the editor settings). Visitor mode: Operate, with a warmer first impression. Build path: code-led.

Audience and job: the owner installs DashHub and wants the Hub showing their pages within two minutes. Steps: language, this PC (address and port), the screen (find and test a Cast device such as the Nest Hub, or give the address for a browser and choose who may view or control), Discord, Claude Code and Codex, weather and extensions, done. Every step can be skipped, and the whole assistant can be skipped. Everything stays editable later in the editor.

Success: the page appears on the real screen during the screen step (the proof moment): on the Cast device, or in the browser of a device the owner allowed. Then the editor opens.

Constraints: desktop window 1280x820, minimum 1024x700. Pointer and keyboard. French and English. Never writes outside the app's own settings except the agent hooks, and only on an explicit click.

## Direction contract

THESIS: Setting up a deck of keys is done by pressing keys. Every choice is a key from the deck, and a small Nest Hub beside the steps lights up with the real pages once it works. It refuses the generic wizard of radio lists in a white card.

OWN-WORLD: The existing DashHub world, unchanged: near-black ground tinted by the accent, `--shell` rail, borderless 14px keys on `--tile`, the chosen key on the full `--accent` fill, `--accent-hi` only for thin marks and the focus ring, dim warm text, authored line icons, no white, no gradients.

STORY: The owner sees how short this is, picks with keys, watches the miniature Hub wake up when the cast works, links Discord with numbered steps and the exact links, and lands in the editor with their pages ready.

FIRST VIEWPORT: Three columns. Left, a 248px `--shell` rail: the mark and name, then the seven steps as 40px rows (current step on the accent fill, done steps with a check), and "Tout passer" at the foot. Centre, the step: a 26px title, a 15px explanation in `--text-2` at most 60ch, then a row of keys (about 148 by 116px), then fields when the step needs them, and a footer with "Passer" (ghost) and "Continuer" (primary) at the bottom right. Right, a 360px column on `--ground` with a framed 1024x600 Hub miniature at about a third scale, dark until a Hub answers, then showing the live deck, with a one-line status under it.

FORM: Keys in a deck, user pinned. seed: none (pinned) "Keys + Hub (Recommended)": "Steps in a column on the left, and the choices shown as big Stream Deck keys (language, Hub found, services). On the right, a mini Nest Hub that lights up when the page shows on it." (translated from French)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
