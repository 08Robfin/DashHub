---
version: 1
slug: "site-index-html"
primary_target: "site/index.html"
related_targets: ["site/editor.html","site/hub.html"]
---

# Surface brief: public site (GitHub Pages)

Scope: `site/index.html` (landing), `site/editor.html` (demo editor), `site/hub.html` (demo Hub, embedded in the landing). Landing mode: Persuade. Demo editor: Operate (it is the real editor, unchanged). Build path: code-led (no image generation). English only.

Audience and job: people who have never heard of DashHub, arriving from GitHub, Reddit or a video. Within one viewport they must understand: a spare screen on the desk becomes a touch control deck for the PC. Then they try the editor in the browser, or go to GitHub to install.

Proof: the real Hub and the real editor running on a fictional data set (Neon Harbor by Glass Coast; Nova, Mika, Juno, Rafa; a `storefront` project), the launch film, the README screenshots. Every figure on the page is labelled as demo data. No invented claims: features, platforms and screens come from README.md.

Constraints: static hosting under `/DashHub/`; the demo never talks to a PC; editor is desktop-first.

## Direction contract

THESIS: Show, don't describe. The page is built around a live, touchable Hub, not a screenshot in a hero. It refuses the SaaS split hero and the row of feature cards.

OWN-WORLD: DashHub's own world as the Hub ships it (deck.css): near-black ground mixed 8% toward the oxblood accent (DESIGN.md's `ground` token still records the older #08070d), accent #6b1a22 as fills that mean "on", accent-hi #e57175 only for thin marks and short text, warm off-white text, Google Sans (Flex), tiles with 14px corners and no borders. The Hub sits in a dark charcoal bezel with one soft drop shadow, like the device on a desk at night.

STORY: The visitor sees a real deck with music playing, friends talking, agents working; taps a key and it answers. Scrolling walks the Hub through its pages while the copy says what each page is for. Then they see the editor building that same screen, open the demo editor, and leave for GitHub to install.

FIRST VIEWPORT: Top bar: logo + DashHub, links Tour, How it works, Demo editor, GitHub. A two-line headline (second line in accent-hi, as the film's title cards) over three lines of plain explanation. Two actions under it: "Try the editor" (accent fill) and "Get it on GitHub". Below, the live Hub in its bezel, left column of the tour stage (about 65% of the width, the right column holds the chapter captions once the stage docks), its bottom edge just past the fold. The chapter captions stay hidden until the stage docks, so the first view is headline, actions, device.

FORM: Sticky device story. Signature interaction: scroll-linked page swipes on the live Hub (each chapter calls the Hub's own page change), with the real ember press when the visitor taps a key. Motion grammar: DashHub's curves, cubic-bezier(0.16, 1, 0.3, 1) to arrive, 320ms page settle, copy rises 12px and fades in once; nothing loops on its own except live data. Position 2 on the ordered list ("live Hub, sticky device story"), dealt by the roll with the spec sheet leading; seed:3796eea08c182fa7. The user did not lock a card; they asked for "assez beau mais descriptif et visuel pour comprendre directement, donc animations, bonne écriture", and the builder picked the live Hub as the dealt structure that answers it. Docking moment: when the stage sticks it settles to the vertical centre and the captions fade in.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
