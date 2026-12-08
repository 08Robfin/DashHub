import { Link } from "react-router";
import { env } from "../../../server/env";
import { COMPARISONS, findComparison, NEST_GUIDE } from "../../content/discover";
import { crumbs, seo } from "../../seo";
import discoverCss from "../../styles/discover.css?url";
import type { Route } from "./+types/comparison";

export function loader({ params }: Route.LoaderArgs) {
	const comparison = findComparison(params.product);
	if (!comparison) throw new Response("Comparison not found", { status: 404 });
	return { origin: env.publicUrl, comparison };
}

export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: discoverCss }];

export function meta({ loaderData }: Route.MetaArgs) {
	if (!loaderData) return [{ title: "Comparison not found | DashHub" }, { name: "robots", content: "noindex, follow" }];
	const { origin, comparison } = loaderData;
	return seo({
		title: `${comparison.name} Alternative | DashHub`,
		description: comparison.description,
		origin,
		path: comparison.path,
		image: origin + comparison.image.src,
		type: "article",
		jsonLd: crumbs(origin, [["DashHub", "/"], [`${comparison.name} comparison`, comparison.path]]),
	});
}

export default function ComparisonPage({ loaderData }: Route.ComponentProps) {
	const { comparison } = loaderData;
	const other = COMPARISONS.find(({ slug }) => slug !== comparison.slug);

	return (
		<main id="main" className="discover">
			<header className="discover-head">
				<Link className="discover-back" to="/docs">DashHub documentation</Link>
				<h1>{comparison.title}</h1>
				<p>{comparison.intro}</p>
				<div className="actions">
					<a className="button primary" href="/demo/editor.html">Try the web editor</a>
					<Link className="button" to="/download">Download DashHub</Link>
				</div>
			</header>

			<section className="discover-section discover-example" aria-labelledby="desk-example">
				<div>
					<h2 id="desk-example">{comparison.scenario}</h2>
					<p>{comparison.example}</p>
				</div>
				<figure>
					<img src={comparison.image.src} alt={comparison.image.alt} width="1920" height="1080" loading="lazy" decoding="async" />
					<figcaption>{comparison.image.caption}</figcaption>
				</figure>
			</section>

			<section className="discover-section" aria-labelledby="on-the-desk">
				<h2 id="on-the-desk">How the two setups compare</h2>
				{comparison.rows.map(({ topic, dashhub, other: competitor }) => (
					<section className="discover-row" key={topic}>
						<h3>{topic}</h3>
						<dl>
							<div><dt>DashHub</dt><dd>{dashhub}</dd></div>
							<div><dt>{comparison.name}</dt><dd>{competitor}</dd></div>
						</dl>
					</section>
				))}
				<p className="discover-source">Product details checked against <a href={comparison.source.href}>{comparison.source.label}</a>.</p>
			</section>

			<aside className="discover-section discover-end" aria-labelledby="compare-next">
				<h2 id="compare-next">Put a spare screen to work</h2>
				<p>Already have a Nest Hub? <Link to={NEST_GUIDE.path}>See how to cast DashHub to it</Link>. For a tablet or phone, start with the <Link to="/docs/faq#without-nest">browser setup</Link>.</p>
				{other && <p>Also comparing options? <Link to={other.path}>DashHub vs {other.name}</Link>.</p>}
			</aside>
		</main>
	);
}
