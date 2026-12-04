import { eq } from "drizzle-orm";
import { listCards } from "../../server/catalog";
import { db, users } from "../../server/db";
import { env } from "../../server/env";
import { ExtensionCard } from "../components/ExtensionCard";
import { Icon } from "../components/Icon";
import { date, seo } from "../seo";
import type { Route } from "./+types/profile";

export async function loader({ params }: Route.LoaderArgs) {
  const user = await db.query.users.findFirst({ where: eq(users.username, params.username) });
  if (!user || user.banned) throw new Response("Not found", { status: 404 });
  const { items } = await listCards({ author: user.id, size: 100, sort: "updated" });
  return { user: { username: user.username, avatarUrl: user.avatarUrl, createdAt: user.createdAt, verified: user.verified }, items, origin: env.publicUrl };
}

export function meta({ loaderData: data }: Route.MetaArgs) {
  if (!data) return [];
  const n = data.items.length;
  return seo({
    title: `${data.user.username} on DashHub`,
    description: `${data.user.username} has published ${n} DashHub ${n === 1 ? "extension" : "extensions"}.`,
    origin: data.origin,
    path: `/u/${data.user.username}`,
    type: "profile",
    noindex: n === 0,
  });
}

export default function Profile({ loaderData: d }: Route.ComponentProps) {
  return (
    <main id="main" className="page">
      <div className="profile-head">
        {d.user.avatarUrl && <img className="avatar" src={d.user.avatarUrl} width="72" height="72" alt="" referrerPolicy="no-referrer" />}
        <div>
          <h1>
            {d.user.username}
            {d.user.verified && <span className="verified"><Icon name="verified" size={22} label="Verified" /></span>}
          </h1>
          <p className="hint">Member since {date(d.user.createdAt)}</p>
        </div>
      </div>
      <section className="shelf" aria-labelledby="published">
        <h2 id="published" style={{ marginBottom: 16 }}>
          Extensions
        </h2>
        {d.items.length ? (
          <div className="grid">
            {d.items.map((e) => (
              <ExtensionCard key={e.id} ext={e} />
            ))}
          </div>
        ) : (
          <div className="empty">
            <strong>Nothing published yet.</strong>
          </div>
        )}
      </section>
    </main>
  );
}
