import { and, asc, eq, ne } from "drizzle-orm";
import { MAX_DEPENDENCIES, type Dependency } from "../app/dependencies";
import { db, extensions } from "./db";

export const dependencyOptions = (self?: string) =>
  db
    .select({ slug: extensions.slug, title: extensions.title, logo: extensions.logo, summary: extensions.summary })
    .from(extensions)
    .where(and(eq(extensions.status, "published"), self ? ne(extensions.slug, self) : undefined))
    .orderBy(asc(extensions.title));

const BROKEN = "The list of dependencies didn't come through. Reload the page and try again.";

/** Keeps only well-formed entries: published extensions other than this one, and apps with an https link. */
export async function readDependencies(raw: string, self?: string): Promise<Dependency[] | string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw || "[]");
  } catch {
    return BROKEN;
  }
  if (!Array.isArray(parsed)) return BROKEN;
  if (parsed.length > MAX_DEPENDENCIES) return `Up to ${MAX_DEPENDENCIES} dependencies.`;
  const known = new Set((await dependencyOptions(self)).map((o) => o.slug));
  const out: Dependency[] = [];
  for (const d of parsed as Record<string, unknown>[]) {
    if (d?.kind === "extension" && typeof d.slug === "string") {
      if (!known.has(d.slug)) return `${d.slug} isn't a published extension.`;
      if (!out.some((x) => x.kind === "extension" && x.slug === d.slug)) out.push({ kind: "extension", slug: d.slug });
    } else if (d?.kind === "app" && typeof d.name === "string" && typeof d.url === "string") {
      const name = d.name.trim().replace(/\s+/g, " ");
      let url: URL | null = null;
      try {
        url = new URL(d.url.trim());
      } catch {}
      if (name.length < 2 || name.length > 60) return "Each app needs a name of 2 to 60 characters.";
      if (!url || url.protocol !== "https:" || url.href.length > 300) return `The link for ${name} must be an https address.`;
      out.push({ kind: "app", name, url: url.href });
    } else return BROKEN;
  }
  return out;
}
