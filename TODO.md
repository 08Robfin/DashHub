# TODO

Open work on `feat/dashboard-server`.

## Extension union between the server and its linked PCs

The server's pages can use the extensions of the server and of every linked PC. Network extensions run on the server, local ones run on the PC that has them, and their widget data and actions are relayed through the link. A PC never sends code: widget JS, CSS and strings come from the server's own copy.

Done (step 1, server side): PC right `extensions`, extension descriptions, state and routes relayed by the PC (`link_client.py`), checks, offers, machine resolution and rate limits on the server (`link_server.py`, `relay.py`), relayed entries in the server's manifest and the `/ext` and `/p` relays (`host.py`, `web.py`, `mirror.py`), relayed tiles and their states on screens (`store.ts`, `Deck.tsx`), "Steam · MRED" in the library, machine select limited to the machines that have the extension, "From your PCs" group in Extensions (editor files). Tests: `server/test_union.py`, `server/test_union_pc.py`, `test_relayed_extensions` in `server/test_hosting.py`.

Still to do:

- [ ] **A PC editing the server's pages** (`?deck=server`) or whose screens show the server's pages loads its own `/api/manifest`, which has no `machines` or `relayed`. Its library and machine selects do not show the other PCs' extensions yet. Suggested fix: a separate `server_machines` field in the PC's manifest built from `mirror.enabled` and `mirror.offers`, entries for offered extensions the PC has the folder of but does not run, and the front reading them only when the deck is the server's (`editingServer` in the editor, the mirror deck on screens). Do not put them in `machines`, or the PC's own pages would look for `pc-<cid>_` keys and blank their widgets.
- [ ] Check that `pc-<cid>_` state keys reach PC screens through `_Forward`, and that `/p/<pid>` for a relayed extension on a PC goes through `mirror.fetch` to the server's `ext_get` (`extension_route` in `web.py` only takes the mirror branch when the PC has the plugin loaded).
- [ ] The editor preview shows "Extension turned off" instead of the install message for an entry with `needs_install`.
- [ ] A tile moved to another page is not re-aligned with the machine of its siblings (one machine per extension per page).
- [ ] End to end test with a real server and two PCs (the end to end part of `test_hosting.py` only runs on Linux).
- [ ] Security review of the whole union (link messages, relayed state, `/ext` and `/p` relays).

Step 2, network extensions running on demand on the server:

- [x] `scope = "local" | "network"` on `Plugin` (`api.py`), set on the bundled plugins, documented in `docs/PLUGIN_API.md`, checked by `test_scopes`.
- [ ] Check the network plugins that have loopback or local code (spotify, github, trello, googlehome, jellyfin OAuth redirects to 127.0.0.1): set them back to `"local"` if they only work on a PC.
- [ ] Lifecycle (`host.py`, `usage.py`, `web.py`): on a server, start a network extension only when the deck uses it, stop it after the hold, wake it on an action or a `/p/` route, first use opts it in unless an admin blocked it. Spec section 3.3.
- [ ] Server tab of Extensions: show installed, used by N, needs setup, blocked, runs on a PC (`link_server._plugins`, `Extensions.tsx`). Spec section 3.4.

## Other

- [ ] Library categories on the left (`Library.tsx`): list the categories of enabled extensions first, then those of turned off extensions. Keep the turned off ones visible in the list (no longer hidden behind "Show all"), greyed out as today.
- [ ] Translate the new texts in the 14 other languages (`python packaging/translations.py status`). `server/test_i18n.py` fails until then.
- [ ] Page catalogue: a dashed frame with overlapping labels shows at the top of the dialog in some state (seen once, not reproduced). The filter chips now wrap instead of hiding under the search field: check it on screen.
- [ ] Hardening to decide: clear an extension's secrets when its address setting changes, so an Admin PC cannot redirect a stored token.
- [ ] "Allow" on a screen with buttons defaults to "Shows and controls". The security review suggested "Shows only" in the setup wizard.
- [ ] Not tested on real hardware: Stream Deck, Android app, Cast, macOS, iPhone, the server tabs of Extensions on the VPS.
- [ ] No `server-v*` release until the server build has been tested by hand.

The full design, with file and line references, is in [docs/extension-union.md](docs/extension-union.md). Its `runs` attribute became `scope`, because the websites plugin already uses `self.runs`.
