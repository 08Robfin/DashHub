import { type Break, VERSION, compare } from "./compat";
import { env } from "./env";

type Info = { breaks: Break[]; versions: string[]; at: number };
let cache: Info | null = null;
const HOUR = 60 * 60 * 1000;

async function load(): Promise<Info> {
  const [breaks, versions] = await Promise.all([
    fetch(env.breaksUrl, { signal: AbortSignal.timeout(10_000) })
      .then((r) => (r.ok ? r.json() : { breaks: [] }))
      .then((j: { breaks?: Break[] }) => (j.breaks ?? []).filter((b) => VERSION.test(b.version)))
      .catch(() => cache?.breaks ?? []),
    fetch(`https://api.github.com/repos/${env.dashhubRepo}/releases?per_page=50`, {
      headers: { "user-agent": "dashhub-market", ...(env.githubToken ? { authorization: `Bearer ${env.githubToken}` } : {}) },
      signal: AbortSignal.timeout(10_000),
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: { tag_name: string; draft: boolean; prerelease: boolean }[]) =>
        list.filter((r) => !r.draft && !r.prerelease && VERSION.test(r.tag_name)).map((r) => r.tag_name.replace(/^v/, "")),
      )
      .catch(() => cache?.versions ?? []),
  ]);
  versions.sort((a, b) => compare(b, a));
  return { breaks: breaks.sort((a, b) => compare(a.version, b.version)), versions, at: Date.now() };
}

/** The plugin API breaks and the published DashHub versions, newest first. Refreshed every hour. */
export async function dashhub() {
  if (!cache || Date.now() - cache.at > HOUR) cache = await load();
  return cache;
}
