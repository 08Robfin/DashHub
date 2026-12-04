import { and, count, eq, gt } from "drizzle-orm";
import { getUser } from "../../server/auth";
import { db, uploads } from "../../server/db";
import { MAX_UPLOAD, UPLOAD_TYPES, upload, uploadsEnabled } from "../../server/imgur";
import type { Route } from "./+types/api.upload";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function action({ request }: Route.ActionArgs) {
  const user = await getUser(request);
  if (!user) return reply({ error: "Sign in again, your session ended." }, 401);
  if (!uploadsEnabled()) return reply({ error: "Uploads are turned off on this site. Paste a link instead." }, 503);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD + 64 * 1024) return reply({ error: "That file is over 5 MB." }, 413);
  const [{ recent }] = await db
    .select({ recent: count() })
    .from(uploads)
    .where(and(eq(uploads.userId, user.id), gt(uploads.createdAt, new Date(Date.now() - 60 * 60_000))));
  if (recent >= 40) return reply({ error: "That's a lot of uploads in an hour. Try again later." }, 429);
  const file = (await request.formData()).get("image");
  if (!(file instanceof File) || !file.size) return reply({ error: "Choose a picture to upload." }, 400);
  if (!UPLOAD_TYPES.includes(file.type)) return reply({ error: "Use a PNG, JPEG, WebP or GIF file." }, 415);
  if (file.size > MAX_UPLOAD) return reply({ error: "That file is over 5 MB." }, 413);
  try {
    return reply({ url: await upload(file, user.id) });
  } catch (e) {
    return reply({ error: `The upload failed. ${(e as Error).message}` }, 502);
  }
}
