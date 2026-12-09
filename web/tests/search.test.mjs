import assert from "node:assert/strict";
import { fuzzy } from "../src/edit/search.ts";

assert.equal(fuzzy("", "Language"), 0);
assert.ok(fuzzy("lang", "Language") > fuzzy("gua", "Language"), "a word start beats a middle");
assert.ok(fuzzy("langage", "Language"), "one typo still matches");
assert.ok(fuzzy("ecran reconecter", "Écrans Cast reconnecter"), "accents and a missing letter");
assert.ok(fuzzy("tablet allow", "Tablets, phones and computers: allow a device"));
assert.equal(fuzzy("tablet sound", "Tablets, phones and computers"), 0, "every word must be found");
assert.equal(fuzzy("ip", "Shipping"), 0, "two letters only match a word start");
assert.equal(fuzzy("zzzz", "Language"), 0);

console.log("search ok");
