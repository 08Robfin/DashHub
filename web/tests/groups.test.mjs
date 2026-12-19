import assert from "node:assert/strict";
import { groupByCategory } from "../src/edit/groups.ts";

const ext = (id, category = id) => ({ id, category });
const shape = (list) => groupByCategory(list).map((g) => [g.id, g.head.id, g.members.map((p) => p.id)]);

assert.deepEqual(
	shape([ext("calendar"), ext("games"), ext("gameservers", "games"), ext("gamestate", "games"), ext("steam"), ext("epic")]),
	[
		["calendar", "calendar", ["calendar"]],
		["games", "games", ["games", "gameservers", "gamestate"]],
		["steam", "steam", ["steam"]],
		["epic", "epic", ["epic"]],
	],
	"a category is one entry, each launcher keeps its own"
);
assert.deepEqual(shape([ext("gameservers", "games"), ext("games")]), [["games", "games", ["games", "gameservers"]]], "the namesake leads, wherever it was");
assert.deepEqual(
	shape([ext("battery", "windows"), ext("clipboard", "windows")]),
	[
		["battery", "battery", ["battery"]],
		["clipboard", "clipboard", ["clipboard"]],
	],
	"without its namesake a category is not merged"
);
assert.deepEqual(shape([{ id: "old" }]), [["old", "old", ["old"]]], "an entry without a category stands alone");
assert.deepEqual(shape([]), []);

console.log("groups ok");
