import { and, eq, sql } from "drizzle-orm";
import { db, extensions, releases } from "../../../server/db";
import { archiveUrl, parseRepo } from "../../../server/repos";
import { limited } from "../../../server/cache";
import { countDownload } from "../../../server/stats";
import type { Route } from "./+types/download";

export async function loader({ params, request }: Route.LoaderArgs) {
	const ext = await db.query.extensions.findFirst({ where: and(eq(extensions.slug, params.slug), eq(extensions.status, "published")) });
	const repo = ext && parseRepo(ext.repoUrl);
	if (!ext || !repo) throw new Response("Not found", { status: 404 });
	const rel = await db.query.releases.findFirst({ where: and(eq(releases.extensionId, ext.id), eq(releases.tag, params.tag)) });
	if (!rel) throw new Response("Not found", { status: 404 });
	if (ext.blocked)
		return new Response(`Downloads of ${ext.slug} are paused by the moderators.${ext.blockReason ? ` ${ext.blockReason}` : ""}`, {
			status: 403,
			headers: { "content-type": "text/plain; charset=utf-8" },
		});
	// One address counts once an hour for an extension, so a loop can't push it up the catalog.
	if (!limited(request, `download:${ext.id}`, 1, 60 * 60_000))
		await Promise.all([
			db
				.update(extensions)
				.set({ downloads: sql`${extensions.downloads} + 1` })
				.where(eq(extensions.id, ext.id)),
			countDownload(ext.id),
		]);
	return new Response(null, { status: 302, headers: { location: archiveUrl(repo, rel.tag, rel.sha), "cache-control": "no-store" } });
}
