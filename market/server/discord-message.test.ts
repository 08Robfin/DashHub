import assert from "node:assert/strict";
import { test } from "node:test";
import { changelogMessage, extensionMessage, fits, packMessage, releaseNotes, withButtons, withTextLinks } from "./discord-message.ts";

const SITE = "https://dashhub.example";
const ext = {
	slug: "obs_plus",
	title: "OBS *Plus*",
	summary: "Scenes and sources at a tap.",
	logo: "https://i.imgur.com/logo.png",
	images: ["https://i.imgur.com/a.png", "https://dashhub.example/svg/x.svg", "https://i.imgur.com/b.png"],
	category: "Streaming",
	tags: ["obs", "stream"],
	repoUrl: "https://github.com/me/obs_plus",
	version: "1.2.0",
	dashhub: "0.2.8",
	author: { username: "nova" },
	requires: ["OBS Studio"],
};

test("a new extension is one container with a thumbnail, facts, a gallery and two buttons", () => {
	const [box] = withButtons(extensionMessage(SITE, ext)) as { type: number; accent_color: number; components: { type: number; [k: string]: unknown }[] }[];
	assert.equal(box.type, 17);
	assert.equal(box.components[0].type, 9);
	assert.deepEqual((box.components[0].accessory as { media: unknown }).media, { url: ext.logo });
	const gallery = box.components.find((c) => c.type === 12) as unknown as { items: { media: { url: string } }[] };
	assert.deepEqual(
		gallery.items.map((i) => i.media.url),
		["https://i.imgur.com/a.png", "https://i.imgur.com/b.png"]
	);
	const row = box.components.at(-1) as { type: number; components: { style: number; url: string }[] };
	assert.equal(row.type, 1);
	assert.deepEqual(
		row.components.map((b) => [b.style, b.url]),
		[
			[5, `${SITE}/extensions/obs_plus`],
			[5, ext.repoUrl],
		]
	);
	assert.match(JSON.stringify(box), /OBS \\\\\*Plus\\\\\*/);
	assert.ok(fits([box]));
});

test("an SVG logo is left out and the header stays plain text", () => {
	const [box] = withButtons(extensionMessage(SITE, { ...ext, logo: `${SITE}/svg/l.svg` })) as { components: { type: number }[] }[];
	assert.equal(box.components[0].type, 10);
});

test("without buttons, the links are written out as text", () => {
	const [box] = withTextLinks(
		packMessage(SITE, {
			slug: "stream",
			title: "Stream",
			summary: "A deck for streaming nights.",
			images: [],
			tags: [],
			repoUrl: "https://github.com/me/p",
			author: null,
			files: [{ name: "Stream", pages: 3, widgets: 20 }],
			requires: ["obs"],
		})
	) as { components: { type: number; content?: string }[] }[];
	assert.ok(!JSON.stringify(box).includes('"type":1,'));
	assert.match(box.components.at(-1)!.content!, /\[View the profile\]\(https:\/\/dashhub\.example\/profiles\/stream\)/);
	assert.match(JSON.stringify(box), /1 profile \(Stream\) · 3 pages · 20 widgets/);
});

test("long release notes are cut at a line and still fit Discord's limits", () => {
	const body = "Intro.\n\n## New\n\n" + Array.from({ length: 400 }, (_, i) => `- Item ${i} with some words`).join("\n") + "\n\n## Download\n\n| a | b |";
	const notes = releaseNotes(body);
	assert.ok(!notes.includes("Download"));
	const msg = changelogMessage(SITE, { version: "0.2.8", notes, url: "https://github.com/x/releases/tag/v0.2.8", date: "Dec 5, 2026" });
	const out = withButtons(msg);
	assert.ok(fits(out));
	assert.match(JSON.stringify(out), /Read the full notes/);
	assert.ok(!/- Item \d+ with some wo"/.test(JSON.stringify(out)));
});
