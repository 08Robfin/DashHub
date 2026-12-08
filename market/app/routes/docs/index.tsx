import { Link } from "react-router";
import { env } from "../../../server/env";
import { Icon, type IconName } from "../../components/Icon";
import { COMPARISONS, NEST_GUIDE } from "../../content/discover";
import { crumbs, seo } from "../../seo";
import type { Route } from "./+types/index";

export const GUIDES: { to: string; icon: IconName; title: string; text: string }[] = [
	{ to: NEST_GUIDE.path, icon: "dashboard", title: NEST_GUIDE.linkText, text: "Cast your PC dashboard to a Nest Hub without changing anything on the device." },
	{ to: "/docs/faq", icon: "question", title: "Questions and answers", text: "Screens that work, antivirus warnings, privacy, and what each version can do." },
	{ to: "/docs/discord", icon: "discord", title: "Link Discord", text: "Create the small Discord app DashHub needs, one click at a time. About two minutes." },
	{ to: "/docs/api-requests", icon: "dashboard", title: "Show any web API", text: "Call an API from your PC and show its answer as a figure, a chart or a key label." },
];

export const loader = () => ({ origin: env.publicUrl });

export function meta({ loaderData: data }: Route.MetaArgs) {
	const origin = data?.origin ?? "";
	return seo({
		title: "DashHub documentation",
		description: "Set up DashHub on a Nest Hub, tablet or phone. Explore the Discord and web API guides, and compare DashHub with Stream Deck and Macro Deck.",
		origin,
		path: "/docs",
		jsonLd: [
			crumbs(origin, [
				["DashHub", "/"],
				["Docs", "/docs"],
			]),
		],
	});
}

export default function Docs() {
	return (
		<main id="main" className="page">
			<h1>Documentation</h1>
			<p className="lede">Answers to common questions, and setup guides for the apps that need a few steps before DashHub can talk to them.</p>
			<ul className="docs-list">
				{GUIDES.map((g) => (
					<li key={g.to}>
						<Link to={g.to} className="panel">
							<Icon name={g.icon} size={24} />
							<strong>{g.title}</strong>
							<span>{g.text}</span>
						</Link>
					</li>
				))}
			</ul>
			<section aria-labelledby="docs-comparisons">
				<h2 id="docs-comparisons">Compare control decks</h2>
				<ul>
					{COMPARISONS.map(({ name, path }) => <li key={path}><Link to={path}>DashHub vs {name}</Link></li>)}
				</ul>
			</section>
		</main>
	);
}
