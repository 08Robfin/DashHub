// Discord messages in the Components V2 layout. Pure functions, so they can be tested without a database.

export const COMPONENTS_V2 = 1 << 15;
export const MAX_TEXT = 4000;
const MAX_COMPONENTS = 40;
const ACCENT = 0x6b1a22;

type Component = Record<string, unknown> & { type: number };
export type Link = { label: string; url: string };
export type Message = { components: Component[]; links: Link[] };

const text = (content: string): Component => ({ type: 10, content });
const separator = (divider = true, spacing: 1 | 2 = 1): Component => ({ type: 14, divider, spacing });
// Discord won't show SVG files, and only fetches https pictures.
const shown = (url: string | null | undefined): url is string => !!url && url.startsWith("https://") && !/\.svg($|\?)/i.test(url);
const md = (s: string) => s.replace(/([\\*_~`|>[\]#-])/g, "\\$1");

function header(kicker: string, title: string, url: string, summary: string, thumb?: string | null): Component {
	const body = text(`-# ${kicker}\n## [${md(title)}](${url})\n${md(summary)}`);
	return shown(thumb) ? { type: 9, components: [body], accessory: { type: 11, media: { url: thumb }, description: title } } : body;
}

function gallery(images: string[], alt: string): Component[] {
	const items = images
		.filter(shown)
		.slice(0, 4)
		.map((url) => ({ media: { url }, description: alt }));
	return items.length ? [{ type: 12, items }] : [];
}

function facts(rows: [string, string | null | undefined][]) {
	return rows
		.filter(([, v]) => v)
		.map(([k, v]) => `**${k}** ${v}`)
		.join("\n");
}

const userLink = (site: string, author: { username: string } | null) => (author ? `[${md(author.username)}](${site}/u/${author.username})` : null);
const chips = (list: string[]) => (list.length ? list.map((t) => `\`${t.replace(/`/g, "")}\``).join(" ") : null);

/** The message, with link buttons in an action row. */
export function withButtons({ components, links }: Message) {
	const row: Component = { type: 1, components: links.slice(0, 5).map((l) => ({ type: 2, style: 5, label: l.label.slice(0, 80), url: l.url })) };
	const [box] = components;
	return [{ ...box, components: [...(box.components as Component[]), ...(links.length ? [separator(false), row] : [])] }];
}

/** The same message with its links written out, for webhooks that refuse buttons. */
export function withTextLinks({ components, links }: Message) {
	const [box] = components;
	const line = links.map((l) => `[${l.label}](${l.url})`).join(" · ");
	return [{ ...box, components: [...(box.components as Component[]), ...(links.length ? [separator(false), text(line)] : [])] }];
}

const box = (children: Component[], accent = ACCENT): Component[] => [{ type: 17, accent_color: accent, components: children }];

export type ExtensionInfo = {
	slug: string;
	title: string;
	summary: string;
	logo: string | null;
	images: string[];
	category: string;
	tags: string[];
	repoUrl: string;
	version: string | null;
	dashhub: string | null;
	author: { username: string } | null;
	requires: string[];
};

export function extensionMessage(site: string, e: ExtensionInfo): Message {
	const url = `${site}/extensions/${e.slug}`;
	return {
		components: box([
			header("New extension in the store", e.title, url, e.summary, e.logo),
			separator(),
			text(
				facts([
					["By", userLink(site, e.author)],
					["Category", e.category],
					["Version", e.version && `${e.version}${e.dashhub ? ` · tested with DashHub ${e.dashhub}` : ""}`],
					["Needs", e.requires.length ? e.requires.map(md).join(", ") : null],
					["Tags", chips(e.tags)],
				])
			),
			...gallery(e.images, e.title),
			text(`-# Install it from DashHub: Editor → Extensions → Marketplace`),
		]),
		links: [
			{ label: "View in the store", url },
			{ label: "Source code", url: e.repoUrl },
		],
	};
}

export type PackInfo = {
	slug: string;
	title: string;
	summary: string;
	images: string[];
	tags: string[];
	repoUrl: string;
	author: { username: string } | null;
	files: { name: string; pages: number; widgets: number }[];
	requires: string[];
};

export function packMessage(site: string, p: PackInfo): Message {
	const url = `${site}/profiles/${p.slug}`;
	const pages = p.files.reduce((n, f) => n + f.pages, 0);
	const widgets = p.files.reduce((n, f) => n + f.widgets, 0);
	const names =
		p.files
			.slice(0, 6)
			.map((f) => md(f.name))
			.join(", ") + (p.files.length > 6 ? ` and ${p.files.length - 6} more` : "");
	const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
	return {
		components: box([
			header("New shared profile", p.title, url, p.summary),
			separator(),
			text(
				facts([
					["By", userLink(site, p.author)],
					["Contains", p.files.length ? `${plural(p.files.length, "profile")} (${names}) · ${plural(pages, "page")} · ${plural(widgets, "widget")}` : null],
					["Needs", p.requires.length ? p.requires.map(md).join(", ") : null],
					["Tags", chips(p.tags)],
				])
			),
			...gallery(p.images, p.title),
		]),
		links: [
			{ label: "View the profile", url },
			{ label: "Repository", url: p.repoUrl },
		],
	};
}

/** Release notes as written on GitHub, without the download table, which Discord can't show. */
export const releaseNotes = (body: string) =>
	body
		.replace(/\r/g, "")
		.split(/^## Download/m)[0]
		.trim();

export function changelogMessage(site: string, r: { version: string; notes: string; url: string; date: string }): Message {
	const head = `-# New DashHub version · ${r.date}\n# DashHub ${r.version}`;
	const foot = "-# DashHub installs it by itself: click **Restart to update** in Settings or in the tray menu.";
	const more = `\n\n… [Read the full notes](${r.url})`;
	const room = MAX_TEXT - head.length - foot.length - 200;
	let notes = r.notes.trim();
	if (notes.length > room) notes = notes.slice(0, room - more.length).replace(/\n[^\n]*$/, "") + more;
	return {
		components: box([text(head), separator(), text(notes), separator(false, 2), text(foot)]),
		links: [
			{ label: "Download", url: `${site}/download` },
			{ label: "Release on GitHub", url: r.url },
		],
	};
}

/** Counts every component, nested ones included, and every character of text, against Discord's limits. */
export function fits(components: unknown[]): boolean {
	let count = 0;
	let chars = 0;
	const walk = (c: unknown) => {
		if (!c || typeof c !== "object") return;
		const o = c as Record<string, unknown>;
		if (typeof o.type === "number") count++;
		if (o.type === 10) chars += String(o.content).length;
		for (const key of ["components", "accessory"]) {
			const v = o[key];
			if (Array.isArray(v)) v.forEach(walk);
			else walk(v);
		}
	};
	components.forEach(walk);
	return count <= MAX_COMPONENTS && chars <= MAX_TEXT;
}
