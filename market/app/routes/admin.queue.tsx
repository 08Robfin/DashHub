import { asc, eq, inArray, sql } from "drizzle-orm";
import { Link } from "react-router";
import { requireModerator } from "../../server/auth";
import { db, extensions, users } from "../../server/db";
import { Ago, ExtCell, Head, StatusBadge, Tabs, UserCell, n } from "../components/admin";
import type { Route } from "./+types/admin.queue";

const VIEWS = { pending: "Waiting for review", changes: "Waiting on the author", rejected: "Refused" } as const;
type View = keyof typeof VIEWS;

export async function loader({ request }: Route.LoaderArgs) {
  await requireModerator(request);
  const view = (Object.keys(VIEWS) as View[]).find((v) => v === new URL(request.url).searchParams.get("status")) ?? "pending";
  const [rows, counts] = await Promise.all([
    db
      .select({
        id: extensions.id,
        slug: extensions.slug,
        title: extensions.title,
        summary: extensions.summary,
        logo: extensions.logo,
        status: extensions.status,
        createdAt: extensions.createdAt,
        updatedAt: extensions.updatedAt,
        syncError: extensions.syncError,
        authorId: users.id,
        username: users.username,
        avatarUrl: users.avatarUrl,
        versions: sql<number>`(select count(*)::int from releases r where r.extension_id = "extensions"."id")`,
        messages: sql<number>`(select count(*)::int from review_messages m where m.extension_id = "extensions"."id" and m.kind = 'message')`,
        lastAt: sql<string | null>`(select max(m.created_at) from review_messages m where m.extension_id = "extensions"."id")`,
      })
      .from(extensions)
      .leftJoin(users, eq(users.id, extensions.authorId))
      .where(eq(extensions.status, view))
      .orderBy(asc(sql`coalesce(${extensions.updatedAt}, ${extensions.createdAt})`)),
    db
      .select({ status: extensions.status, n: sql<number>`count(*)::int` })
      .from(extensions)
      .where(inArray(extensions.status, Object.keys(VIEWS) as View[]))
      .groupBy(extensions.status),
  ]);
  return { view, rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Partial<Record<View, number>> };
}

export default function Queue({ loaderData: d }: Route.ComponentProps) {
  return (
    <>
      <Head title="Review queue" sub="Every first submission waits here. Once an extension is published, its new versions skip the queue." />
      <div className="filters">
        <Tabs
          label="Show"
          items={(Object.keys(VIEWS) as View[]).map((v) => ({ label: VIEWS[v], to: v === "pending" ? "/admin/review" : `/admin/review?status=${v}`, current: d.view === v, count: d.counts[v] ?? 0 }))}
        />
      </div>
      <section className="box flush" aria-label={VIEWS[d.view]}>
        {d.rows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Extension</th>
                  <th>Author</th>
                  <th>Status</th>
                  <th className="num">Versions</th>
                  <th className="num">Messages</th>
                  <th>{d.view === "pending" ? "Waiting since" : "Last change"}</th>
                  <th>
                    <span className="sr">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <ExtCell ext={e} />
                    </td>
                    <td>
                      <UserCell user={{ id: e.authorId, username: e.username, avatarUrl: e.avatarUrl }} />
                    </td>
                    <td>
                      <StatusBadge status={e.status} />
                    </td>
                    <td className="num">{e.versions ? n(e.versions) : <span title="No valid tag yet, it can't be published">0</span>}</td>
                    <td className="num">{n(e.messages)}</td>
                    <td className="muted">
                      <Ago at={e.updatedAt ?? e.createdAt} />
                    </td>
                    <td className="num">
                      <Link className="btn" to={`/admin/extensions/${e.slug}`}>
                        Review
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="a-empty">
            <strong>{d.view === "pending" ? "Nothing to review." : "Nothing here."}</strong>
            {d.view === "pending" ? "New submissions show up here, oldest first." : "Extensions move here when you ask for changes or refuse them."}
          </p>
        )}
      </section>
    </>
  );
}
