import { and, eq, inArray, isNull, lt, notInArray, or } from "drizzle-orm";
import { db, extensions, uploads } from "./db";
import { env } from "./env";

export const MAX_UPLOAD = 5 * 1024 * 1024;
export const UPLOAD_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const API = "https://api.imgur.com/3/image";

export const uploadsEnabled = () => !!env.imgurClientId;

const auth = () => ({ authorization: `Client-ID ${env.imgurClientId}` });

/** Sends one picture to Imgur anonymously and keeps its delete hash, so it can be taken down later. */
export async function upload(file: File, userId: number) {
  const body = new FormData();
  body.set("image", file, file.name || "image");
  body.set("type", "file");
  const res = await fetch(API, { method: "POST", headers: auth(), body, signal: AbortSignal.timeout(30_000) });
  const json = (await res.json().catch(() => null)) as { data?: { link?: string; deletehash?: string; error?: string | { message?: string } } } | null;
  const link = json?.data?.link?.replace(/^http:/, "https:");
  if (!res.ok || !link || !json?.data?.deletehash) {
    const error = json?.data?.error;
    throw new Error(typeof error === "string" ? error : error?.message ?? `Imgur answered ${res.status}.`);
  }
  await db.insert(uploads).values({ userId, url: link, deleteHash: json.data.deletehash });
  return link;
}

async function destroy(rows: { id: number; deleteHash: string }[]) {
  for (const row of rows) {
    const res = await fetch(`${API}/${row.deleteHash}`, { method: "DELETE", headers: auth(), signal: AbortSignal.timeout(15_000) }).catch(() => null);
    // A picture Imgur already lost is gone either way. Anything else stays listed and is retried by the cleanup.
    if (res && (res.ok || res.status === 404)) await db.delete(uploads).where(eq(uploads.id, row.id));
  }
}

/** After a listing is saved: claims the pictures it uses and takes down the ones it dropped. */
export async function keepUploads(owner: { extensionId: number } | { packId: number }, kept: string[]) {
  const column = "packId" in owner ? uploads.packId : uploads.extensionId;
  const id = "packId" in owner ? owner.packId : owner.extensionId;
  if (kept.length) await db.update(uploads).set(owner).where(and(inArray(uploads.url, kept), isNull(uploads.extensionId), isNull(uploads.packId)));
  const dropped = await db
    .select({ id: uploads.id, deleteHash: uploads.deleteHash })
    .from(uploads)
    .where(and(eq(column, id), kept.length ? notInArray(uploads.url, kept) : undefined));
  await destroy(dropped);
}

/** Before extensions or an account are deleted: takes their pictures down from Imgur. */
export async function purgeUploads(opts: { extensionIds?: number[]; packIds?: number[]; userId?: number }) {
  const ids = opts.extensionIds ?? (opts.userId ? (await db.select({ id: extensions.id }).from(extensions).where(eq(extensions.authorId, opts.userId))).map((e) => e.id) : []);
  const filters = [ids.length ? inArray(uploads.extensionId, ids) : undefined, opts.packIds?.length ? inArray(uploads.packId, opts.packIds) : undefined, opts.userId ? eq(uploads.userId, opts.userId) : undefined].filter(Boolean);
  if (!filters.length) return;
  await destroy(await db.select({ id: uploads.id, deleteHash: uploads.deleteHash }).from(uploads).where(or(...filters)));
}

/** Pictures nobody kept: uploaded for a form that was never sent, or left behind by a deletion. */
export async function cleanUploads() {
  if (!uploadsEnabled()) return;
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await destroy(await db.select({ id: uploads.id, deleteHash: uploads.deleteHash }).from(uploads).where(and(isNull(uploads.extensionId), isNull(uploads.packId), lt(uploads.createdAt, dayAgo))).limit(50));
}
