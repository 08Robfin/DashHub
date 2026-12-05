import { eq } from "drizzle-orm";
import { type Pack, type PackFile, db, packs } from "./db";
import { SKIP, asProfile } from "./profile-file";
import { checkPublic, listFiles, listTags, parseRepo, readText } from "./repos";

const MAX_FILES = 20;
const MAX_BYTES = 2 * 1024 * 1024;

/** Reads the profiles of a public repository: at its newest version tag, or on its default branch when it has none. Throws a sentence when nothing usable is there. */
export async function readPack(repoUrl: string) {
  const repo = parseRepo(repoUrl);
  if (!repo) throw new Error("Paste the link of a public repository on github.com or gitlab.com.");
  const branch = await checkPublic(repo);
  const tags = await listTags(repo);
  const ref = tags[0]?.name ?? branch;
  const paths = (await listFiles(repo, ref)).filter((p) => /\.json$/i.test(p) && !SKIP.test(p)).slice(0, 60);
  const files: PackFile[] = [];
  for (const path of paths) {
    if (files.length >= MAX_FILES) break;
    const text = await readText(repo, ref, path, MAX_BYTES);
    const file = text && asProfile(path, text);
    if (file) files.push(file);
  }
  if (!files.length) throw new Error(`${ref}: no DashHub profile in this repository. In DashHub, open Profiles, choose Export, and push the .json file it gives you.`);
  return { url: repo.url, version: tags[0]?.name.replace(/^v/, "") ?? null, ref, files };
}

/** Refreshes the profiles of one listing. A failed read keeps the last good copy and records the problem. */
export async function syncPack(pack: Pack) {
  try {
    const { version, ref, files } = await readPack(pack.repoUrl);
    await db.update(packs).set({ version, ref, files, syncedAt: new Date(), syncError: null }).where(eq(packs.id, pack.id));
  } catch (e) {
    await db.update(packs).set({ syncedAt: new Date(), syncError: (e as Error).message }).where(eq(packs.id, pack.id));
  }
}

/** A readable address from the title, with a number added when it is taken. */
export async function freeSlug(title: string) {
  const base = title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "profile";
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await db.query.packs.findFirst({ where: eq(packs.slug, slug), columns: { id: true } }))) return slug;
  }
}
