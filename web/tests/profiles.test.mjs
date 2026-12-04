import assert from "node:assert/strict";
import { activeProfile, follow, landingPage, pagesOf, pick, restoreChoice, START } from "../src/core/profiles.ts";

const profiles = [
  { id: "stream", name: "Stream", icon: "video", pages: ["p2"], apps: ["obs64.exe"] },
  { id: "code", name: "Code", icon: "terminal", pages: ["p3"], apps: ["code.exe"] },
];
const fullscreen = { ...profiles[0], id: "fullscreen", trigger: "fullscreen" };
const launch = { ...profiles[1], id: "launch", apps: ["Visual Studio Code.app"], trigger: "launch" };
const manual = { ...profiles[1], id: "manual", trigger: "manual" };
const all = [...profiles, fullscreen, launch, manual];
const apply = (app, now = START, full = false, started = [], busy = false) => follow(all, { app, fullscreen: full, started }, now, busy);
const active = (choice) => activeProfile(all, choice);
assert.equal(activeProfile(profiles, START, "code"), "code");
assert.equal(activeProfile(profiles, pick(START, null), "code"), null);
assert.equal(activeProfile(profiles, pick(START, "gone"), "code"), "code");

assert.equal(active(apply("Code.exe")), "code");
assert.equal(active(apply("obs64")), "stream");
assert.equal(active(apply("OBS64.EXE", START, true)), "fullscreen");
assert.equal(active(apply("obs64", apply("obs64", START, true))), "stream");
const onlyFull = (app, fullscreen, now = START) => follow([fullscreenProfile], { app, fullscreen, started: [] }, now, false);
const fullscreenProfile = { ...fullscreen, apps: ["OBS.app"] };
assert.equal(onlyFull("obs", false), START);
const inFull = onlyFull("obs", true);
assert.equal(inFull.automatic, "fullscreen");
assert.equal(onlyFull("obs", undefined, inFull), inFull);
assert.equal(onlyFull("obs", false, inFull).automatic, undefined);
assert.equal(active(apply("C:\\Program Files\\obs64.exe")), "stream");
assert.equal(active(apply("finder", apply("obs64.exe", pick(START, "code")))), "code");
assert.equal(active(apply("", apply("obs64.exe", pick(START, "code")))), "stream");
assert.equal(follow([manual], { app: "code", fullscreen: true, started: ["code"] }, START, false), START);
assert.equal(active(apply("Visual Studio Code")), null);
const opened = apply("finder", START, false, ["visual studio code"]);
assert.equal(active(opened), "launch");
assert.equal(active(apply("finder", apply("obs64", opened))), "launch");
assert.equal(active(apply("obs64", apply("obs64", START, false, ["Visual Studio Code.app"]))), "launch");
assert.equal(active(apply("code.exe", { ...START, follow: false })), null);
const locked = { ...pick(START, "code"), locked: true };
assert.equal(apply("obs64.exe", locked), locked);
assert.equal(apply("obs64.exe", START, false, ["Visual Studio Code.app"], true), START);
const picked = pick(apply("obs64"), "code", { app: "obs64", fullscreen: false });
assert.equal(apply("obs64.exe", picked), picked);
assert.equal(active(apply("obs64", apply("finder", picked))), "stream");
assert.equal(restoreChoice({ follow: false, auto: true, active: "stream", previous: "code" }).active, "code");
assert.equal(restoreChoice({ follow: false, locked: true, auto: true, active: "stream", previous: "code" }).active, "stream");
assert.equal(restoreChoice({ follow: false }).follow, true);
assert.equal(restoreChoice({ version: 2, follow: false }).follow, false);

const pages = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];
assert.deepEqual(pagesOf(pages, profiles, "stream").map((p) => p.id), ["p2"]);
assert.equal(pagesOf(pages, profiles, null).length, 3);
assert.equal(pagesOf(pages, [{ ...profiles[0], pages: [] }], "stream").length, 3);
assert.equal(pagesOf(pages, profiles, "gone").length, 3);
const home = [{ id: "home" }, { id: "obs" }, { id: "tools" }];
const shared = [{ ...profiles[0], pages: ["obs", "tools", "home"] }, { ...profiles[1], pages: ["home", "tools"] }];
assert.equal(landingPage(home, shared, "stream"), 1);
assert.equal(landingPage(home.filter((p) => p.id !== "obs"), shared, "code"), 0);
assert.equal(landingPage(home.slice(0, 2), [{ ...profiles[0], pages: ["gone", "obs"] }], "stream"), 1);
assert.equal(landingPage(home, shared, null), 0);
console.log("profiles: ok");
