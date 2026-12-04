import { Form, Link, useNavigation } from "react-router";
import { listCards } from "../../server/catalog";
import { CATEGORIES, SORTS, type Sort, categoryName } from "../categories";
import { env } from "../../server/env";
import { ExtensionCard } from "../components/ExtensionCard";
import { Icon } from "../components/Icon";
import { crumbs, seo } from "../seo";
import type { Route } from "./+types/catalog";

type Source = "builtin" | "community";

export async function loader({ request }: Route.LoaderArgs) {
  const sp = new URL(request.url).searchParams;
  const q = sp.get("q")?.trim().slice(0, 80) || "";
  const category = CATEGORIES.some((c) => c.id === sp.get("category")) ? sp.get("category")! : "";
  const source = (["builtin", "community"] as const).find((s) => s === sp.get("source")) ?? "";
  const sort = (Object.keys(SORTS) as Sort[]).find((s) => s === sp.get("sort")) ?? "downloads";
  const page = Math.max(1, Math.min(500, Number(sp.get("page")) || 1));
  const filtered = !!(q || category || source || page > 1 || sp.has("sort"));
  const [all, downloaded, liked] = await Promise.all([
    listCards({ q, category: category || undefined, source: source || undefined, sort, page }),
    filtered ? null : listCards({ sort: "downloads", source: "community", size: 4 }),
    filtered ? null : listCards({ sort: "likes", size: 4 }),
  ]);
  return { q, category, source, sort, page, filtered, all, downloaded: downloaded?.items ?? [], liked: liked?.items ?? [], origin: env.publicUrl };
}

export function meta({ loaderData: data }: Route.MetaArgs) {
  if (!data) return [];
  const cat = data.category ? categoryName(data.category) : "";
  const title = cat ? `${cat} extensions for DashHub` : "Extensions for DashHub";
  const path = `/extensions${data.category ? `?category=${data.category}` : ""}`;
  return seo({
    title,
    description: cat
      ? `${cat} extensions that add keys, widgets and integrations to DashHub, the touch control deck for your PC. Free, and installed from the app in one click.`
      : "Extensions add keys, widgets and integrations to DashHub: OBS, Twitch, Spotify, Discord, Home Assistant, AI agents and more. Free, and installed from the app in one click.",
    origin: data.origin,
    path,
    noindex: !!data.q || data.page > 1 || !!data.source,
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "CollectionPage",
        name: title,
        url: data.origin + path,
        mainEntity: {
          "@type": "ItemList",
          numberOfItems: data.all.total,
          itemListElement: data.all.items.map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${data.origin}/extensions/${e.slug}`, name: e.title })),
        },
      },
      crumbs(data.origin, [["DashHub", "/"], ["Extensions", "/extensions"]]),
    ],
  });
}

export default function Catalog({ loaderData: d }: Route.ComponentProps) {
  const nav = useNavigation();
  const href = (change: Record<string, string | number>) => {
    const p = new URLSearchParams();
    const next = { q: d.q, category: d.category, source: d.source, sort: d.sort === "downloads" && !d.filtered ? "" : d.sort, page: "", ...change };
    for (const [k, v] of Object.entries(next)) if (v && !(k === "page" && String(v) === "1")) p.set(k, String(v));
    const s = p.toString();
    return `/extensions${s ? `?${s}` : ""}`;
  };
  const busy = nav.state === "loading" && nav.location.pathname === "/extensions";

  return (
    <main id="main" className="page">
      <div className="catalog-head">
        <div>
          <h1>Extensions</h1>
          <p className="lede">Add keys, widgets and integrations to your deck. Pick one, press Install, and DashHub sets it up.</p>
        </div>
        <Form method="get" action="/extensions" role="search" className="search" data-track="search" data-track-field="q">
          <Icon name="search" />
          <label className="sr" htmlFor="q">
            Search extensions
          </label>
          <input id="q" type="search" name="q" defaultValue={d.q} placeholder="Search by name, app or feature, like Spotify or lights" autoComplete="off" />
          {d.category && <input type="hidden" name="category" value={d.category} />}
        </Form>
        <nav className="chips" aria-label="Categories">
          <Link className="chip" to={href({ category: "" })} aria-current={!d.category}>
            All
          </Link>
          {CATEGORIES.map((c) => (
            <Link key={c.id} className="chip" to={href({ category: c.id })} aria-current={d.category === c.id}>
              {c.name}
            </Link>
          ))}
        </nav>
      </div>

      {!d.filtered && d.downloaded.length > 0 && <Shelf title="Most downloaded" more={href({ sort: "downloads", source: "community" })} items={d.downloaded} />}
      {!d.filtered && d.liked.some((e) => e.likes > 0) && <Shelf title="Most liked" more={href({ sort: "likes" })} items={d.liked} />}

      <section className="shelf" aria-labelledby="all-title" aria-busy={busy}>
        <div className="toolbar">
          <div>
            <h2 id="all-title">{d.q ? `Results for “${d.q}”` : d.category ? categoryName(d.category) : "All extensions"}</h2>
            <p className="count">
              {d.all.total} {d.all.total === 1 ? "extension" : "extensions"}
            </p>
          </div>
          <div className="chips">
            <nav className="segmented" aria-label="Show">
              {(
                [
                  ["", "All"],
                  ["community", "Community"],
                  ["builtin", "Included"],
                ] as [Source | "", string][]
              ).map(([s, label]) => (
                <Link key={s} to={href({ source: s })} aria-current={d.source === s}>
                  {label}
                </Link>
              ))}
            </nav>
            <nav className="segmented" aria-label="Sort by">
              {(Object.entries(SORTS) as [Sort, string][]).map(([s, label]) => (
                <Link key={s} to={href({ sort: s })} aria-current={d.sort === s}>
                  {label}
                </Link>
              ))}
            </nav>
          </div>
        </div>
        {d.all.items.length ? (
          <div className="grid">
            {d.all.items.map((e) => (
              <ExtensionCard key={e.id} ext={e} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <strong>Nothing matches that yet.</strong>
            Try a shorter word, or <Link to="/publishing">write the extension yourself</Link>.
          </div>
        )}
        {d.all.pages > 1 && (
          <nav className="pager" aria-label="Pages">
            {d.page > 1 && (
              <Link className="btn" to={href({ page: d.page - 1 })} rel="prev">
                <Icon name="left" />
                Previous
              </Link>
            )}
            <span>
              Page {d.page} of {d.all.pages}
            </span>
            {d.page < d.all.pages && (
              <Link className="btn" to={href({ page: d.page + 1 })} rel="next">
                Next
                <Icon name="right" />
              </Link>
            )}
          </nav>
        )}
      </section>
    </main>
  );
}

function Shelf({ title, more, items }: { title: string; more: string; items: Route.ComponentProps["loaderData"]["liked"] }) {
  const id = title.toLowerCase().replace(/\W+/g, "-");
  return (
    <section className="shelf" aria-labelledby={id}>
      <div className="shelf-head">
        <h2 id={id}>{title}</h2>
        <Link to={more}>See all</Link>
      </div>
      <div className="grid">
        {items.map((e) => (
          <ExtensionCard key={e.id} ext={e} />
        ))}
      </div>
    </section>
  );
}
