import assert from "node:assert/strict";
import { fuzzy, rank } from "../src/edit/search.ts";

assert.equal(fuzzy("", "Language"), 0);
assert.ok(fuzzy("lang", "Language") > fuzzy("gua", "Language"), "a word start beats a middle");
assert.ok(fuzzy("langage", "Language"), "one typo still matches");
assert.ok(fuzzy("ecran reconecter", "Écrans Cast reconnecter"), "accents and a missing letter");
assert.ok(fuzzy("tablet allow", "Tablets, phones and computers: allow a device"));
assert.equal(fuzzy("tablet sound", "Tablets, phones and computers"), 0, "every word must be found");
assert.equal(fuzzy("ip", "Shipping"), 0, "two letters only match a word start");
assert.equal(fuzzy("zzzz", "Language"), 0);
assert.equal(fuzzy("ai", "Les aiguilles"), 0, "two letters only match a whole word");
assert.ok(fuzzy("ai", "Assistant AI"), "a whole two letter word");
assert.equal(fuzzy("dé", "Écran de veille"), 0, "short words keep their accents");
assert.ok(fuzzy("de", "Écran de veille"));
assert.ok(fuzzy("cpu", "CPU usage"), "three letters match a word start");
assert.equal(fuzzy("son", "Maison"), 0, "four letters or less never match inside a word");
assert.equal(fuzzy("vile", "Ville"), 0, "no typo under five letters");
assert.ok(fuzzy("veile", "Écran de veille"), "a typo from five letters");
assert.equal(fuzzy("veile", "Écran de veille", false), 0);
const ville = rank("ville", [{ name: "Ville", text: "Ville Météo" }, { name: "Veille", text: "Veille écran" }]);
assert.deepEqual(ville.map((x) => x.name), ["Ville"], "a typo match hides behind an exact one");
assert.deepEqual(rank("veile", [{ name: "Veille", text: "Veille" }]).map((x) => x.name), ["Veille"]);

console.log("search ok");
