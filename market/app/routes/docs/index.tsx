import { Link } from "react-router";
import { env } from "../../../server/env";
import { Icon, type IconName } from "../../components/Icon";
import { crumbs, seo } from "../../seo";
import type { Route } from "./+types/index";

export const GUIDES: { to: string; icon: IconName; title: string; text: string }[] = [
	{ to: "/docs/faq", icon: "question", title: "Questions and answers", text: "Screens that work, antivirus warnings, privacy, and what each version can do." },
	{ to: "/docs/discord", icon: "discord", title: "Link Discord", text: "Create the small Discord app DashHub needs, one click at a time. About two minutes." },
];

export const loader = () => ({ origin: env.publicUrl });

export function meta({ loaderData: data }: Route.MetaArgs) {
	const origin = data?.origin ?? "";
	return seo({
		title: "DashHub documentation",
		description: "Guides for DashHub: questions and answers, and step-by-step setup for the apps it works with, starting with Discord.",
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
		</main>
	);
}
