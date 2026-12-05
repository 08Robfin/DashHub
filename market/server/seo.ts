import { CATEGORIES, categoryName, getExtension, listCards, listReleases } from "./catalog";
import { env } from "./env";

const text = (body: string, type = "text/plain") => new Response(body, { headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "public, max-age=3600" } });

const STATIC = ["/", "/extensions", "/download", "/docs", "/docs/faq", "/docs/discord", "/publishing", "/terms", "/privacy"];

export async function sitemap() {
	const { items } = await listCards({ size: 5000, sort: "updated" });
	const url = (loc: string, lastmod?: Date | null) => `<url><loc>${env.publicUrl}${loc}</loc>${lastmod ? `<lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : ""}</url>`;
	const body = [
		...STATIC.map((p) => url(p)),
		...CATEGORIES.map((c) => url(`/extensions?category=${c.id}`.replace("&", "&amp;"))),
		...items.map((e) => url(`/extensions/${e.slug}`, e.releasedAt ?? e.publishedAt)),
	].join("");
	return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${body}</urlset>`, "application/xml");
}

export const robots = () =>
	text(
		[
			"User-agent: *",
			"Allow: /",
			"Disallow: /admin",
			"Disallow: /account",
			"Disallow: /auth/",
			"Disallow: /submit",
			"Disallow: /api/v1/extensions/*/download/",
			"",
			"# AI search and assistants are welcome to read and cite the catalog.",
			...[
				"GPTBot",
				"OAI-SearchBot",
				"ChatGPT-User",
				"ClaudeBot",
				"Claude-SearchBot",
				"Claude-User",
				"PerplexityBot",
				"Google-Extended",
				"Applebot-Extended",
				"CCBot",
			].flatMap((b) => [`User-agent: ${b}`, "Allow: /", "Disallow: /admin", "Disallow: /account", ""]),
			`Sitemap: ${env.publicUrl}/sitemap.xml`,
			"",
		].join("\n")
	);

const ABOUT = `DashHub turns a Google Nest Hub, a tablet or any screen with a browser into a touch control deck for a PC: keys, sliders and widgets for OBS, Twitch, Spotify, Discord, Home Assistant, Philips Hue, SteelSeries Sonar and AI coding agents. It is free and open source, runs on Windows, Linux and macOS, and stays on the local network. Extensions add new keys, widgets and integrations. Each one is a Python plugin, installed from the DashHub editor in one click.`;

export async function llms(full: boolean) {
	const { items } = await listCards({ size: 5000, sort: "downloads" });
	const o = env.publicUrl;
	const lines = [
		"# DashHub",
		"",
		`> ${ABOUT}`,
		"",
		"## Pages",
		"",
		`- [Overview](${o}/): what DashHub is, the screens it runs on, how to install it`,
		`- [Extensions](${o}/extensions): every extension, searchable by app or feature`,
		`- [FAQ](${o}/docs/faq): screens that work, antivirus warnings, privacy, and what each version (Windows, Linux, macOS) can do`,
		`- [Link Discord](${o}/docs/discord): create the Discord app DashHub needs, step by step`,
		`- [Publishing guide](${o}/publishing): how to write and publish an extension (dashhub.json, git tags, review)`,
		`- [Source code](https://github.com/alexistb2904/DashHub): the app, the plugin API and its documentation`,
		`- [Extensions API](${o}/api/v1/extensions): JSON list of published extensions`,
		"",
		"## Extensions",
		"",
	];
	for (const e of items) {
		lines.push(`- [${e.title}](${o}/extensions/${e.slug}${full ? "" : "/readme.md"}): ${e.summary}${e.builtin ? " Included with DashHub." : ""}`);
		if (full) {
			lines.push(
				`  - Category: ${categoryName(e.category)}. ${e.version ? `Latest version ${e.version}. ` : ""}${e.likes} likes${e.builtin ? "" : `, ${e.downloads} downloads`}.`
			);
			if (e.tags.length) lines.push(`  - Tags: ${e.tags.join(", ")}`);
		}
	}
	return text(lines.join("\n") + "\n");
}

export async function extensionMarkdown(slug: string) {
	const row = await getExtension(slug);
	if (!row || row.ext.status !== "published") return null;
	const { ext } = row;
	const rels = await listReleases(ext.id);
	const latest = rels[0];
	const out = [
		`# ${ext.title}`,
		"",
		`> ${ext.summary}`,
		"",
		`- Page: ${env.publicUrl}/extensions/${ext.slug}`,
		`- Name in DashHub: ${ext.slug}`,
		`- Category: ${categoryName(ext.category)}`,
		`- Author: ${row.author?.username ?? "DashHub (included with the app)"}`,
		`- Source: ${ext.repoUrl}`,
		...(latest ? [`- Latest version: ${latest.version}, built for DashHub ${latest.dashhub}, released ${latest.publishedAt.toISOString().slice(0, 10)}`] : []),
		`- Likes: ${row.likes}${ext.builtin ? "" : `, downloads: ${ext.downloads}`}`,
		...(ext.builtin
			? ["- Install: it ships with DashHub. Turn it on in the editor, under Extensions."]
			: [
					`- Install: open ${env.publicUrl}/extensions/${ext.slug} and press Install, or in the DashHub editor open Extensions, Get from the marketplace, and type ${ext.slug}.`,
				]),
		"",
		ext.description || ext.summary,
		"",
	];
	if (rels.length) {
		out.push("## Versions", "");
		for (const r of rels.slice(0, 10))
			out.push(`### ${r.version} (${r.publishedAt.toISOString().slice(0, 10)}, for DashHub ${r.dashhub})`, "", r.notes || "No release notes.", "");
	}
	return text(out.join("\n"), "text/markdown");
}
