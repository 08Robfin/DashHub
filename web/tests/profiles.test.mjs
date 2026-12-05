import assert from "node:assert/strict";
import { testAll } from "../src/core/logic.ts";
import { activeProfile, eligible, follow, hidesNav, landingPage, pagesOf, pick, restoreChoice, START } from "../src/core/profiles.ts";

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
const game = { id: "game", name: "Game", icon: "app", pages: [], apps: [], anyFullscreen: true, exclude: ["Chrome.exe"] };
const games = (app, fullscreen, now = START, list = [...profiles, game]) => follow(list, { app, fullscreen, started: [] }, now, false);
const playing = games("eldenring.exe", true);
assert.equal(playing.automatic, "game");
assert.equal(games("chrome", true).automatic, undefined);
assert.equal(games("code.exe", true).automatic, "code");
assert.equal(games("eldenring.exe", undefined, playing), playing);
assert.equal(games("eldenring.exe", false, playing).automatic, undefined);
assert.equal(games("explorer.exe", false, playing).automatic, undefined);
assert.equal(games("eldenring.exe", true, START, [{ ...game, trigger: "manual" }]), START);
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

const cockpit = { ...fullscreen, id: "cockpit", immersive: true };
assert.equal(hidesNav(cockpit, null), true);
assert.equal(hidesNav(cockpit, "cockpit"), false, "the screen asked for the navigation back while this profile is on");
assert.equal(hidesNav(cockpit, "other"), true);
assert.equal(hidesNav(profiles[0], null), false);
assert.equal(hidesNav(undefined, null), false);

const plane = { id: "plane", name: "Cockpit", icon: "plane", pages: [], apps: ["flightsimulator2024.exe"], trigger: "fullscreen", only: { conds: [{ path: "flightsim.kind", op: "==", value: "airplane" }] } };
const heli = { ...plane, id: "heli", only: { conds: [{ path: "flightsim.kind", op: "==", value: "helicopter" }] } };
const sim = (kind, now = START) => follow(eligible([plane, heli], (only) => testAll({ flightsim: { kind } }, only.conds, only.join)), { app: "FlightSimulator2024.exe", fullscreen: true, started: [] }, now, false);
assert.equal(sim("airplane").automatic, "plane");
assert.equal(sim("helicopter", sim("airplane")).automatic, "heli", "the vehicle picks between two profiles of the same app");
assert.equal(sim(null, sim("airplane")).automatic, undefined, "no profile while the condition fails, so the screen goes back");
assert.deepEqual(eligible(profiles, () => false), profiles, "profiles without a condition always qualify");
