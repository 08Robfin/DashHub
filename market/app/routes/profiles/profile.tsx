import { and, eq, inArray } from "drizzle-orm";
import { Link, data, useFetcher } from "react-router";
import { log } from "../../../server/audit";
import { canModerate, getUser } from "../../../server/auth";
import { db, extensions, packs, users } from "../../../server/db";
import { env } from "../../../server/env";
import { renderMarkdown } from "../../../server/markdown";
import { syncPack } from "../../../server/packs";
import { Gallery } from "../../components/Gallery";
import { Icon } from "../../components/Icon";
import { count, crumbs, date, seo } from "../../seo";
import type { Route } from "./+types/profile";

async function find(slug: string) {
	const [row] = await db
		.select({ pack: packs, author: { username: users.username, avatarUrl: users.avatarUrl, verified: users.verified } })
		.from(packs)
		.leftJoin(users, eq(users.id, packs.authorId))
		.where(eq(packs.slug, slug));
	if (!row) throw new Response("Not found", { status: 404 });
	return row;
}

export async function loader({ params, request }: Route.LoaderArgs) {
	const [{ pack, author }, user] = await Promise.all([find(params.slug), getUser(request)]);
	const owner = !!user && user.id === pack.authorId;
	const wanted = [...new Set([...pack.files.flatMap((f) => f.requires), ...pack.dependencies.flatMap((x) => (x.kind === "extension" ? [x.slug] : []))])];
	const found = wanted.length
		? await db
				.select({ slug: extensions.slug, title: extensions.title, builtin: extensions.builtin })
				.from(extensions)
				.where(and(inArray(extensions.slug, wanted), eq(extensions.status, "published")))
		: [];
	const { files, ...rest } = pack;
	return {
		pack: { ...rest, syncError: owner || canModerate(user) ? pack.syncError : null },
		files: files.map(({ data: _, ...f }) => f),
		known: Object.fromEntries(found.map((f) => [f.slug, f])),
		author,
		html: renderMarkdown(pack.description),
		owner,
		mod: canModerate(user),
		origin: env.publicUrl,
	};
}

export async function action({ params, request }: Route.ActionArgs) {
	const user = await getUser(request);
	const { pack } = await find(params.slug);
	if (!user || (user.id !== pack.authorId && !canModerate(user))) return data({ error: "Not allowed." }, { status: 403 });
	if (!canModerate(user) && pack.syncedAt && Date.now() - pack.syncedAt.getTime() < 60_000) return { ok: true };
	await syncPack(pack);
	if (user.id !== pack.authorId) await log(user.id, "sync", { type: "pack", id: pack.id, label: pack.slug });
	return { ok: true };
}

export function meta({ loaderData: d }: Route.MetaArgs) {
	if (!d) return [{ title: "Profile not found" }];
	const path = `/profiles/${d.pack.slug}`;
	return [
		...seo({
			title: `${d.pack.title}, a DashHub profile`,
			description: d.pack.summary,
			origin: d.origin,
			path,
			image: d.pack.images[0],
			noindex: d.pack.blocked,
			jsonLd: [
				{
					"@context": "https://schema.org",
					"@type": "CreativeWork",
					name: d.pack.title,
					description: d.pack.summary,
					url: d.origin + path,
					encodingFormat: "application/json",
					isAccessibleForFree: true,
					keywords: d.pack.tags.join(", "),
					...(d.pack.images[0] ? { image: d.pack.images[0] } : {}),
					...(d.pack.version ? { version: d.pack.version } : {}),
					dateCreated: new Date(d.pack.createdAt).toISOString(),
					author: d.author?.username ? { "@type": "Person", name: d.author.username, url: `${d.origin}/u/${d.author.username}` } : undefined,
					isBasedOn: d.pack.repoUrl,
					isPartOf: { "@type": "SoftwareApplication", name: "DashHub", url: d.origin },
					associatedMedia: d.files.map((f) => ({
						"@type": "MediaObject",
						name: f.name,
						encodingFormat: "application/json",
						contentUrl: `${d.origin}${path}/download?file=${encodeURIComponent(f.path)}`,
					})),
				},
				{
					"@context": "https://schema.org",
					"@type": "HowTo",
					name: `Import ${d.pack.title} in DashHub`,
					step: [
						{ "@type": "HowToStep", name: "Download the profile", text: "On this page, press Download next to the profile you want. You get a .json file." },
						{ "@type": "HowToStep", name: "Import it", text: "In the DashHub editor, open the Profiles panel, choose Import and pick the file." },
						{ "@type": "HowToStep", name: "Check what it runs", text: "DashHub shows what the profile runs before it adds anything. Install the extensions it needs." },
					],
				},
				crumbs(d.origin, [
					["DashHub", "/"],
					["Profiles", "/profiles"],
					[d.pack.title, path],
				]),
			],
		}),
		{ tagName: "link", rel: "alternate", type: "text/markdown", href: `${d.origin}${path}/readme.md` },
	];
}

export default function PackPage({ loaderData: d }: Route.ComponentProps) {
	const { pack, known } = d;
	const sync = useFetcher<typeof action>();
	const ext = (slug: string) => known[slug];
	return (
		<main id="main" className="page">
			<nav aria-label="Breadcrumb" className="hint" style={{ marginBottom: 20 }}>
				<Link to="/profiles">Profiles</Link>
			</nav>

			{pack.notice && (
				<div className={`banner notice-${pack.noticeLevel}`} style={{ marginBottom: 16 }} role="note">
					<Icon name={pack.noticeLevel === "info" ? "info" : "megaphone"} />
					<div>
						<strong>Note from the moderators.</strong> <span className="pre">{pack.notice}</span>
					</div>
				</div>
			)}
			{pack.blocked && (
				<div className="banner notice-danger" style={{ marginBottom: 16 }} role="note">
					<Icon name="forbid" />
					<div>
						<strong>The moderators turned this listing off.</strong> It can't be downloaded and doesn't show in the list anymore.
						{pack.blockReason && <span className="pre"> {pack.blockReason}</span>}
					</div>
				</div>
			)}

			<header className="ext-head">
				<img className="ext-key logo" src={pack.images[0]} alt="" width="88" height="88" referrerPolicy="no-referrer" />
				<div>
					<h1>{pack.title}</h1>
					<p className="lede">{pack.summary}</p>
					<div className="by">
						{d.author?.username && (
							<Link to={`/u/${d.author.username}`}>
								{d.author.avatarUrl && <img className="avatar" src={d.author.avatarUrl} width="24" height="24" alt="" referrerPolicy="no-referrer" />}
								{d.author.username}
								{d.author.verified && (
									<span className="verified">
										<Icon name="verified" size={16} label="Verified" />
									</span>
								)}
							</Link>
						)}
						<span>
							<Icon name="download" size={16} />
							{count(pack.downloads)} {pack.downloads === 1 ? "download" : "downloads"}
						</span>
						{pack.version && <span>Version {pack.version}</span>}
					</div>
				</div>
				<div className="ext-actions">
					<a className="button" href={pack.repoUrl} rel="noopener">
						<Icon name={pack.repoUrl.includes("gitlab.com") ? "gitlab" : "github"} />
						Source
					</a>
					{(d.owner || d.mod) && (
						<sync.Form method="post">
							<button className="button" disabled={sync.state !== "idle"}>
								<Icon name="refresh" />
								{sync.state !== "idle" ? "Reading…" : "Read again"}
							</button>
						</sync.Form>
					)}
					{d.owner && (
						<Link className="button" to={`/profiles/${pack.slug}/edit`}>
							<Icon name="edit" />
							Edit
						</Link>
					)}
				</div>
			</header>

			{pack.syncError && (
				<div className="banner" style={{ marginTop: 24 }} role="status">
					<Icon name="alert" />
					<div>
						<strong>The last read of the repository failed.</strong> People still get the last copy that worked.
						<span style={{ display: "block", color: "var(--text-2)" }}>{pack.syncError}</span>
					</div>
				</div>
			)}

			<div className="ext-layout">
				<div className="ext-main">
					<section aria-label="Pictures">
						<Gallery title={pack.title} youtubeId={null} images={pack.images} />
					</section>

					<section aria-labelledby="files-title">
						<h2 id="files-title">{d.files.length === 1 ? "The profile" : `${d.files.length} profiles`}</h2>
						<ul className="pack-files">
							{d.files.map((f) => (
								<li key={f.path}>
									<div className="what">
										<strong>{f.name}</strong>
										<small>
											{f.pages} {f.pages === 1 ? "page" : "pages"}, {f.widgets} {f.widgets === 1 ? "key or widget" : "keys and widgets"} ·{" "}
											<code>{f.path}</code>
										</small>
										{f.requires.length > 0 && (
											<span className="pack-needs">
												Uses{" "}
												{f.requires.map((r, i) => (
													<span key={r}>
														{i > 0 && ", "}
														{ext(r) ? <Link to={`/extensions/${r}`}>{ext(r).title}</Link> : <code>{r}</code>}
													</span>
												))}
											</span>
										)}
									</div>
									{!pack.blocked && (
										<a className="btn" href={`/profiles/${pack.slug}/download?file=${encodeURIComponent(f.path)}`} download>
											<Icon name="download" size={18} />
											Download
										</a>
									)}
								</li>
							))}
						</ul>
						<p className="hint" style={{ marginTop: 12 }}>
							In DashHub, open the Profiles panel and choose Import, then pick the file. DashHub shows what the profile runs before it adds anything.
						</p>
					</section>

					<section aria-labelledby="about">
						<h2 id="about">About</h2>
						{d.html ? <div className="prose" dangerouslySetInnerHTML={{ __html: d.html }} /> : <p className="prose">{pack.summary}</p>}
					</section>
				</div>

				<aside className="ext-side">
					{pack.dependencies.length > 0 && (
						<section className="panel" aria-labelledby="needs-title">
							<h2 id="needs-title">It needs</h2>
							<p className="hint">Install these first, or some keys won't work.</p>
							<ul className="deps">
								{pack.dependencies.map((x) =>
									x.kind === "extension" ? (
										<li key={x.slug}>
											<Icon name="puzzle" size={18} />
											<Link className="what" to={`/extensions/${x.slug}`}>
												<strong>{ext(x.slug)?.title ?? x.slug}</strong>
												<small>Extension on the marketplace</small>
											</Link>
										</li>
									) : (
										<li key={x.url}>
											<Icon name="external" size={18} />
											<a className="what" href={x.url} target="_blank" rel="noopener noreferrer nofollow">
												<strong>{x.name}</strong>
												<small>App · {new URL(x.url).hostname}</small>
											</a>
										</li>
									)
								)}
							</ul>
						</section>
					)}
					<section className="panel" aria-labelledby="details-title">
						<h2 id="details-title">Details</h2>
						<dl className="facts">
							{pack.version && (
								<div>
									<dt>Version</dt>
									<dd>{pack.version}</dd>
								</div>
							)}
							<div>
								<dt>Read from</dt>
								<dd>
									<code>{pack.ref}</code>
								</dd>
							</div>
							<div>
								<dt>Shared</dt>
								<dd>{date(pack.createdAt)}</dd>
							</div>
							{pack.syncedAt && (
								<div>
									<dt>Last checked</dt>
									<dd>{date(pack.syncedAt)}</dd>
								</div>
							)}
							{pack.tags.length > 0 && (
								<div>
									<dt>Tags</dt>
									<dd>
										{pack.tags.map((t, i) => (
											<span key={t}>
												{i > 0 && ", "}
												<Link to={`/profiles?q=${encodeURIComponent(t)}`}>{t}</Link>
											</span>
										))}
									</dd>
								</div>
							)}
						</dl>
					</section>
				</aside>
			</div>
		</main>
	);
}
