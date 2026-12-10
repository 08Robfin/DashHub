import { and, count, eq, gt } from "drizzle-orm";
import { getUser } from "../../../server/auth";
import { db, uploads } from "../../../server/db";
import { MAX_UPLOAD, UPLOAD_TYPES, storeSvg, upload, uploadsEnabled } from "../../../server/imgur";
import { MAX_SVG } from "../../../server/svg";
import type { Route } from "./+types/upload";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

export async function action({ request }: Route.ActionArgs) {
	const user = await getUser(request);
	if (!user) return reply({ error: "Sign in again, your session ended." }, 401);
	if (Number(request.headers.get("content-length") ?? 0) > MAX_UPLOAD + 64 * 1024) return reply({ error: "That file is over 5 MB." }, 413);
	const [{ recent }] = await db
		.select({ recent: count() })
		.from(uploads)
		.where(and(eq(uploads.userId, user.id), gt(uploads.createdAt, new Date(Date.now() - 60 * 60_000))));
	if (recent >= 40) return reply({ error: "That's a lot of uploads in an hour. Try again later." }, 429);
	// The size header can be missing, so the body is counted while it is read.
	const chunks: Uint8Array[] = [];
	let size = 0;
	for await (const chunk of request.body ?? []) {
		size += chunk.length;
		if (size > MAX_UPLOAD + 64 * 1024) return reply({ error: "That file is over 5 MB." }, 413);
		chunks.push(chunk);
	}
	const sent = new Request(request.url, { method: "POST", headers: { "content-type": request.headers.get("content-type") ?? "" }, body: Buffer.concat(chunks) });
	const file = (await sent.formData().catch(() => null))?.get("image");
	if (!(file instanceof File) || !file.size) return reply({ error: "Choose a picture to upload." }, 400);
	if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
		if (file.size > MAX_SVG) return reply({ error: "An SVG file can be 512 KB at most." }, 413);
		try {
			return reply({ url: await storeSvg(await file.text(), user.id) });
		} catch (e) {
			return reply({ error: (e as Error).message }, 415);
		}
	}
	if (!uploadsEnabled()) return reply({ error: "Uploads are turned off on this site. Paste a link instead." }, 503);
	if (!UPLOAD_TYPES.includes(file.type)) return reply({ error: "Use a PNG, JPEG, WebP, GIF or SVG file." }, 415);
	if (file.size > MAX_UPLOAD) return reply({ error: "That file is over 5 MB." }, 413);
	try {
		return reply({ url: await upload(file, user.id) });
	} catch (e) {
		return reply({ error: `The upload failed. ${(e as Error).message}` }, 502);
	}
}
