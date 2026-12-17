# TODO

Open work on `feat/dashboard-server`.

## Extension union between the server and its linked PCs

The server's pages can use the extensions of the server and of every linked PC. Network extensions run on the server, local ones run on the PC that has them, and their widget data and actions are relayed through the link. A PC never sends code: widget JS, CSS and strings come from the server's own copy.

Done (step 1, server side): PC right `extensions`, extension descriptions, state and routes relayed by the PC (`link_client.py`), checks, offers, machine resolution and rate limits on the server (`link_server.py`, `relay.py`), relayed entries in the server's manifest and the `/ext` and `/p` relays (`host.py`, `web.py`, `mirror.py`), relayed tiles and their states on screens (`store.ts`, `Deck.tsx`), "Steam · MRED" in the library, machine select limited to the machines that have the extension, "From your PCs" group in Extensions (editor files). Tests: `server/test_union.py`, `server/test_union_pc.py`, `test_relayed_extensions` in `server/test_hosting.py`.

Still to do:

- [x] A PC editing the server's pages (`?deck=server`) or whose screen shows them gets `server_machines` (`mirror.offers`) in its manifest, only for those requests. The front marks those entries relayed, and a tile aimed at the PC itself reads its bare keys. The PC tab of Extensions ignores the mark. Test: `test_server_machines` in `server/test_union_pc.py`.
- [x] Checked: `_Forward` sends every `pc-<cid>_` key except the PC's own, and `/p/<pid>` on a PC reaches `ext_get` through `mirror.fetch` and `_fetch` when the PC has the plugin loaded but off. A PC always loads its installed extensions, so the "not loaded" case only means it has no copy, and then it has no widget code either.
- [ ] Known limit: a PC that runs an extension itself answers its `/p/` routes (images) on its own screens even for a tile aimed at another PC (`mirror.owned`). The state is the right PC's.
- [x] The editor preview and screens say the extension must be installed on the server (`Missing` in `Deck.tsx`).
- [x] A tile moved or pasted onto a page takes the machine of its extension's tiles there, else keeps the one it had (`stamped` in `model.ts`).
- [ ] End to end test with a real server and two PCs (the end to end part of `test_hosting.py` only runs on Linux).
- [ ] Security review of the whole union (link messages, relayed state, `/ext` and `/p` relays).

Step 2, network extensions running on demand on the server:

- [x] `scope = "local" | "network"` on `Plugin` (`api.py`), set on the bundled plugins, documented in `docs/PLUGIN_API.md`, checked by `test_scopes`.
- [x] Loopback check: Spotify and Google Home are `"local"` again, their sign-in returns the browser to 127.0.0.1. A signed-in server editor counts as 127.0.0.1 (`SESSION_LOOPBACK`), so the editor lists of Trello and Jellyfin work there. Twitch and YouTube sign in with a device code.
- [x] Lifecycle (`Host.on_call`, `sync_running`, `wake`): on a server a network extension without `always` starts when the deck uses it, stops once unused, its hold over and no editor open, wakes on an action, a `/p/` route or its settings. The first use opts it in unless an admin turned it off or a PC already serves it. Off writes both `opted` and `disabled`. Test: `check_network_on_call` in `server/test_usage.py`.
- [x] Server tab of Extensions: "asleep", "blocked", "used by N tiles", "needs setting up", and the PCs' extensions listed read only (`_plugins`, `OnCall` in `Extensions.tsx`). An extension off on the server that a PC shares keeps its switch and says where its tiles come from.
- [x] Translate the new `editor.ext_asleep*`, `editor.ext_blocked`, `editor.ext_used_*`, `editor.n_tile(s)`, `editor.n_automation(s)`, `editor.n_sequence(s)` texts.

## Other

- [ ] Library categories on the left (`Library.tsx`): list the categories of enabled extensions first, then those of turned off extensions. Keep the turned off ones visible in the list (no longer hidden behind "Show all"), greyed out as today.
- [x] Translate the new texts in the 14 other languages. The Windows, Android and iOS menu names in `setup.seen_slow_firewall` and `setup.stay_awake_*` were written from memory and need a check by native speakers.
- [ ] Page catalogue: a dashed frame with overlapping labels shows at the top of the dialog in some state (seen once, not reproduced). The filter chips now wrap instead of hiding under the search field: check it on screen.
- [x] An Admin PC that changes a text setting of a server extension drops its saved secrets unless it gives them again (`_plugins` in `link_server.py`).
- [x] On a server, "Allow" on a new screen defaults to "Shows only" (`suggestedCan` in `Access.tsx`). On a PC it still follows the pages.

## Fixes from the persona review (PC alone, PC with a server)

- [x] Wizard: Discord is a choice, and Discord and Websites start ticked. 20 s without the screen shows what to check (Wi-Fi, address, firewall). iPhone and Android get a stay-awake note. Language defaults to `auto`.
- [x] A page for browsers too old to run the app (`web/index.html`), and the minimum versions in `docs/SCREENS.md`.
- [x] The pages before the wizard's template can be brought back (`/api/admin/deck/backup`, `Previous` in `Connection.tsx`).
- [x] The sleep key of the PC controls page needs a hold. Webhook addresses use the network address when the network is allowed.
- [x] A device refused while no editor is open shows a notification on the PC (`_refused` in `routes/base.py`).
- [x] Link again keeps a PC's id, rights and tiles (`new_code(again=...)`, "Link again" on each PC row).
- [x] Pairing refused by the server's network says so, apart from a wrong code. Proxy and unknown host refusals say what to change.
- [x] Each PC row shows its version and flags a PC older than the server.
- [x] New PCs default to "Screens only", except the first one, which sends its pages.
- [x] Pages copied from a PC are aimed at it (`copy_pages`). Linking no longer switches the PC's screens to the server's pages before the owner picks.
- [x] Deck revisions: a save based on pages someone else saved since gets a 409 and a choice (theirs or mine), on the PC, on the server and through the link.
- [x] Root certificate fingerprint named everywhere, role and right texts corrected, server variants of the screen texts, `docs/SERVER_FR.md`.
- [x] Second pass: editors take pages changed elsewhere when they have nothing to save (live updates after "Send my pages" or an edit on another PC), saves go one after the other, restore and import return the new revision, the conflict choice stays until answered.
- [x] Second pass: "Link again" keeps rules, partners and screen choices (`relinking`, `was`). Revoked PCs say so. The default role resets each time "Link a PC" opens.
- [x] Second pass: API keys stay off PCs that cannot edit. Automations and sequences that start a PC's action need Control. A PC-shared extension installed on the server stays off there. Secrets drop only when an address changes, and the editor says so.
- [x] Second pass: bad webhook calls are logged refusals, not access requests. A device back after 15 minutes notifies again. The wizard keeps the owner's pages (never an empty page or the last template), skipping still leaves a home page, Discord is ticked only when on the PC, Websites waits to be opened, the Discord guide shows once. New Cast screens of a server display only. The time zone step waits for "It's right".
- [x] One model for "which computer": each screen controls a computer (Devices, "Controls" column, default the first linked PC, or the server), pages follow it unless pinned ("Always Office PC"), and a profile an app brought up points them at that app's computer. The "profile's PC" option is gone: a page on it becomes Auto, a tile on it means the screen's computer. Pinned tiles get a badge in the editor. Named or Auto travels with each press (`devices.pinned`), so a tile pinned to the default PC never falls back to another one.
- [x] Pages and profiles sent from a PC are pinned to it only when it is not the first linked PC (`first_pc` in each PC's overview). A screen's window sets the computer it controls. In the action list, the Soundboard's actions sit under Sound, as in the library.
- [x] Translate the texts added by these fixes (see the line about the 14 other languages).
- [ ] A linked PC the server removed reports "certificate changed" (`link_client.py`, the SSLError check). The advice, link again, is right, the cause is not.
- [ ] Not tested on real hardware: Stream Deck, Android app, Cast, macOS, iPhone, the server tabs of Extensions on the VPS.
- [ ] No `server-v*` release until the server build has been tested by hand.

The full design, with file and line references, is in [docs/extension-union.md](docs/extension-union.md). Its `runs` attribute became `scope`, because the websites plugin already uses `self.runs`.
