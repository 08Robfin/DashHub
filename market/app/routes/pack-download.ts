import { eq, sql } from "drizzle-orm";
import { db, packs } from "../../server/db";
import type { Route } from "./+types/pack-download";

export async function loader({ params, request }: Route.LoaderArgs) {
  const pack = await db.query.packs.findFirst({ where: eq(packs.slug, params.slug) });
  const path = new URL(request.url).searchParams.get("file");
  const file = pack?.files.find((f) => f.path === path);
  if (!pack || pack.blocked || !file) throw new Response("Not found", { status: 404 });
  await db.update(packs).set({ downloads: sql`${packs.downloads} + 1` }).where(eq(packs.id, pack.id));
  const name = (file.path.split("/").pop() ?? "profile.json").replace(/[^\w.-]+/g, "-");
  return new Response(JSON.stringify(file.data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
