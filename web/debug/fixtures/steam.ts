import type { MakeFixture } from "../fixture";
const make: MakeFixture = (T) => {
	const names = ["Portal 2", "Hades", "Stardew Valley", "Celeste", "Hollow Knight", "Factorio", "Terraria", "Dave the Diver", "Vampire Survivors", "Slay the Spire", "Outer Wilds", "Disco Elysium"];
	const states = ["ready", "ready", "update", "ready", "updating", "ready", "paused", "ready"];
	const games = (n: number, long: boolean) =>
		Array.from({ length: n }, (_, i) => {
			const state = states[i % states.length];
			return {
				id: String(1000 + i),
				name: long ? `${names[i % names.length]}: The Definitive Extended Anniversary Collector's Edition ${"Supercalifragilistic".repeat(2)} ${i}` : names[i % names.length],
				last: i % 5 === 4 ? 0 : T - 3600 * (i + 1) * 7,
				size: Math.round((3 + i * 4.7) * 10) / 10,
				state,
				progress: state === "updating" ? 0.42 : state === "paused" ? 0.8 : state === "update" ? 0 : null,
				minutes: i * 137 + 25,
				source: ["steam", "steam", "shortcut", "epic", "steam", "gog", "xbox", "custom"][i % 8],
			};
		});
	const friends = (n: number, long: boolean) =>
		Array.from({ length: n }, (_, i) => {
			const st = ["in_game", "online", "busy", "away", "snooze", "offline"][i % 6];
			return {
				id: `7656119${String(8000000000 + i).padStart(10, "0")}`,
				name: long ? `Bartholomew_the_Magnificent_${"Verylongnicknameunbroken".repeat(3)}_${i}` : ["Nova", "Pixel", "Kestrel", "Juniper", "Orion", "Mako"][i % 6] + (i > 5 ? i : ""),
				state: st,
				game: st === "in_game" ? (long ? "A Game With An Extremely Long Title That Keeps Going Past Any Reasonable Width" : names[i % names.length]) : null,
				game_id: st === "in_game" ? String(1000 + i) : null,
				avatar: i % 3 !== 0,
				since: st === "offline" ? T - 86400 : null,
			};
		});
	const build = (g: ReturnType<typeof games>, f: ReturnType<typeof friends>) => {
		const online = f.filter((x) => x.state !== "offline");
		return {
			steam: {
				found: true,
				games: g.length,
				running: g[0].name,
				running_id: g[0].id,
				playing: true,
				api: true,
				connected: true,
				friends_online: online.length,
				friends_in_game: online.filter((x) => x.game).length,
				last_game: g[0].name,
			},
			steam_library: g,
			steam_friends: f,
			steam_recent: g.slice(0, 5).map((x) => ({ id: x.id, name: x.name, minutes_2w: 90, minutes: x.minutes })),
		};
	};
	return {
		state: build(games(12, false), friends(8, false)),
		long: build(games(40, true), friends(40, true)),
		empty: {
			steam: { found: false, games: 0, running: "", running_id: "", playing: false, api: false, connected: false, friends_online: 0, friends_in_game: 0, last_game: "" },
			steam_library: [],
			steam_friends: [],
			steam_recent: [],
		},
		routes: {
			"/p/steam/games": games(12, false).map((g) => ({ value: g.id, label: g.name, icon: "gamepad" })),
			"/p/steam/details": {
				genres: ["Puzzle", "Co-op", "Adventure"],
				released: "18 Apr, 2011",
				developer: "Northwind Studio",
				score: 95,
				text: "A fictional puzzle adventure about portals, test chambers and a very patient robot.",
				shots: [],
				achievements: {
					done: 7,
					total: 51,
					list: Array.from({ length: 12 }, (_, i) => ({ name: `Achievement ${i + 1}`, text: "Finish a chamber without using the red button.", image: null, done: i < 7 })),
				},
			},
		},
		widgets: { "steam.library": { names: true }, "steam.friends": { offline: true } },
	};
};
export default make;
