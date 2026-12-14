import assert from "node:assert/strict";
import { lightAt } from "../src/core/theme.ts";

const at = (h, m = 0) => new Date(2026, 11, 6, h, m);
assert.equal(lightAt(undefined, at(12)), false);
assert.equal(lightAt({ accent: "#000" }, at(12)), false);
assert.equal(lightAt({ accent: "#000", mode: "light" }, at(3)), true);

const day = { accent: "#000", mode: "hours", from: "09:00", to: "18:00" };
assert.deepEqual([8, 9, 12, 17, 18, 23].map((h) => lightAt(day, at(h))), [false, true, true, true, false, false]);
assert.equal(lightAt(day, at(8, 59)), false);
assert.equal(lightAt({ ...day, from: "22:00", to: "06:00" }, at(23)), true, "a range can cross midnight");
assert.equal(lightAt({ ...day, from: "22:00", to: "06:00" }, at(12)), false);
assert.equal(lightAt({ accent: "#000", mode: "hours" }, at(10)), true, "09:00 to 18:00 when no hours are set");

const sun = { accent: "#000", mode: "sun", from: "10:00", to: "11:00" };
const sky = { rise: at(8, 28).getTime() / 1000, set: at(16, 54).getTime() / 1000 };
assert.deepEqual([8, 9, 16, 17].map((h) => lightAt(sun, at(h), sky)), [false, true, true, false]);
assert.equal(lightAt(sun, at(10, 30)), true, "without weather the hours apply");
assert.equal(lightAt(sun, at(12)), false);

const system = { accent: "#000", mode: "system", from: "09:00", to: "18:00" };
assert.deepEqual([true, false].map((pc) => lightAt(system, at(3), undefined, pc)), [true, false], "system ignores the hours");

console.log("theme ok");
