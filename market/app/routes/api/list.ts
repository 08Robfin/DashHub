import { json } from "../../../server/api";
import { listCards } from "../../../server/catalog";
import { limited, tooMany } from "../../../server/cache";
import { env } from "../../../server/env";
import type { Route } from "./+types/list";

export async function loader({ request }: Route.LoaderArgs) {
	if (limited(request, "list", 60)) return tooMany();
	const q = new URL(request.url).searchParams.get("q")?.slice(0, 80) || undefined;
	const { items } = await listCards({ q, size: 500 });
	return json({
		extensions: items.map((e) => ({
			slug: e.slug,
			title: e.title,
			summary: e.summary,
			logo: e.logo,
			author: e.author ?? "DashHub",
			category: e.category,
			tags: e.tags,
			builtin: e.builtin,
			version: e.version,
			downloads: e.downloads,
			likes: e.likes,
			updated_at: (e.releasedAt ?? e.publishedAt)?.toISOString() ?? null,
			url: `${env.publicUrl}/extensions/${e.slug}`,
		})),
	});
}
