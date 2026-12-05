import type { MetaDescriptor } from "react-router";

export const SITE = "DashHub";
export const DISCORD = "https://discord.gg/M5Wr5Np6JK";

type Seo = { title: string; description: string; origin: string; path: string; image?: string; noindex?: boolean; type?: string; jsonLd?: object | object[] };

/** Title, description, canonical, Open Graph and JSON-LD for one page, all from the same facts. */
export function seo({ title, description, origin, path, image, noindex, type = "website", jsonLd }: Seo): MetaDescriptor[] {
	const url = origin + path;
	const img = image ?? `${origin}/demo/media/dashhub-film.webp`;
	const tags: MetaDescriptor[] = [
		{ title },
		{ name: "description", content: description },
		{ tagName: "link", rel: "canonical", href: url },
		{ property: "og:site_name", content: SITE },
		{ property: "og:type", content: type },
		{ property: "og:title", content: title },
		{ property: "og:description", content: description },
		{ property: "og:url", content: url },
		{ property: "og:image", content: img },
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:title", content: title },
		{ name: "twitter:description", content: description },
		{ name: "twitter:image", content: img },
	];
	if (noindex) tags.push({ name: "robots", content: "noindex, follow" });
	for (const ld of [jsonLd ?? []].flat()) tags.push({ "script:ld+json": ld });
	return tags;
}

export const crumbs = (origin: string, items: [string, string][]) => ({
	"@context": "https://schema.org",
	"@type": "BreadcrumbList",
	itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: origin + path })),
});

export const date = (d: Date | string | null | undefined) =>
	d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";

export const count = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));
