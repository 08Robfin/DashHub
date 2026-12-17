export type Theme = { accent: string; mode?: "light" | "hours" | "sun" | "system"; from?: string; to?: string; image?: string; dim?: number };
export type Sky = { rise?: number; set?: number };

const minutes = (hhmm: string | undefined, fallback: number) => {
	const m = /^(\d\d):(\d\d)$/.exec(hhmm ?? "");
	return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

// Whether the light theme shows at this moment. "sun" falls back to the hours when the weather gives no sunrise.
export function lightAt(theme: Theme | undefined, date: Date, sky?: Sky, system = false) {
	if (!theme?.mode) return false;
	if (theme.mode === "light") return true;
	if (theme.mode === "system") return system;
	if (theme.mode === "sun" && sky?.rise && sky.set) {
		const at = date.getTime() / 1000;
		return at >= sky.rise && at < sky.set;
	}
	const from = minutes(theme.from, 9 * 60),
		to = minutes(theme.to, 18 * 60),
		at = date.getHours() * 60 + date.getMinutes();
	return from <= to ? at >= from && at < to : at >= from || at < to;
}
