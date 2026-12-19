import type { MakeFixture } from "../fixture";
const make: MakeFixture = () => {
	const apps = ["Spotify", "Discord", "Firefox", "Steam", "OBS Studio", "VLC media player", "Microsoft Teams", "Telegram"];
	const channels = (n: number, long: boolean) =>
		Array.from({ length: n }, (_, i) => ({
			app: `app${i}.exe`,
			name: long ? `${apps[i % apps.length]} ${"Extraordinarilylongapplicationname".repeat(2)} ${i}` : apps[i % apps.length] + (i > 7 ? ` ${i}` : ""),
			volume: ((i * 23 + 15) % 100) / 100,
			muted: i % 4 === 3,
		}));
	const build = (c: ReturnType<typeof channels>) => ({
		windows: {
			locked: false,
			idle: 12,
			away: false,
			mic: false,
			mic_apps: [],
			camera: false,
			camera_apps: [],
			commands: {},
			apps: Object.fromEntries(c.map((x) => [x.app, x.volume])),
			app_muted: Object.fromEntries(c.map((x) => [x.app, x.muted])),
			mixer: c,
		},
	});
	return {
		state: build(channels(5, false)),
		long: build(channels(30, true)),
		empty: build([]),
		routes: {},
		widgets: { "windows.mixer": {} },
	};
};
export default make;
