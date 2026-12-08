import { Link } from "react-router";
import { env } from "../../../server/env";
import { NEST_GUIDE } from "../../content/discover";
import { crumbs, seo } from "../../seo";
import discoverCss from "../../styles/discover.css?url";
import type { Route } from "./+types/nest-hub-dashboard";

export const loader = () => ({ origin: env.publicUrl });
export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: discoverCss }];

export function meta({ loaderData }: Route.MetaArgs) {
	const origin = loaderData?.origin ?? "";
	return seo({
		title: "Google Nest Hub Dashboard for Your PC | DashHub",
		description: NEST_GUIDE.description,
		origin,
		path: NEST_GUIDE.path,
		image: `${origin}/shots/nest-hub.webp`,
		type: "article",
		jsonLd: crumbs(origin, [["DashHub", "/"], ["Google Nest Hub dashboard", NEST_GUIDE.path]]),
	});
}

export default function NestHubDashboard() {
	return (
		<main id="main" className="discover">
			<header className="discover-head">
				<Link className="discover-back" to="/docs">DashHub documentation</Link>
				<h1>{NEST_GUIDE.title}</h1>
				<p>That Nest Hub on your desk can switch OBS scenes, show who’s talking in Discord, or put song lyrics next to your keyboard. DashHub runs on your PC and sends the dashboard over Google Cast. The Nest Hub stays as it is.</p>
				<div className="actions">
					<Link className="button primary" to="/download">Download DashHub</Link>
					<a className="button" href="/demo/hub.html">Try the dashboard</a>
				</div>
			</header>

			<figure className="discover-figure">
				<img src="/shots/nest-hub.webp" alt="DashHub layouts shown on two Nest Hub displays, with music, lyrics, Discord and coding activity" width="1440" height="780" decoding="async" />
				<figcaption>Example DashHub layouts for music and work.</figcaption>
			</figure>

			<section className="discover-section" aria-labelledby="cast-setup">
				<h2 id="cast-setup">Set it up on your network</h2>
				<ol className="discover-steps">
					<li><strong>Install DashHub on your computer.</strong> The <Link to="/download">download page</Link> lists the available builds for Windows, Linux and macOS.</li>
					<li><strong>Connect the PC and Nest Hub to the same local network.</strong> In DashHub setup, pick your Nest Hub from the Cast devices and send the dashboard to it.</li>
					<li><strong>Build the first page in the editor.</strong> Try a music player, an OBS scene button or a Discord widget. The panel updates as you edit.</li>
				</ol>
			</section>

			<section className="discover-section" aria-labelledby="nest-questions">
				<h2 id="nest-questions">Before you set it up</h2>
				<dl className="discover-answers">
					<div>
						<dt>Do I need to jailbreak my Nest Hub or install a custom OS?</dt>
						<dd>No. DashHub uses Google Cast. There’s nothing to install on the Nest Hub, and you don’t need custom firmware or developer mode.</dd>
					</div>
					<div>
						<dt>What if I don’t own a Nest Hub?</dt>
						<dd>Open the address shown by DashHub on a tablet, a spare phone or a second computer. Allow the device in DashHub first. A second monitor on your PC works too: move a browser window onto it. <Link to="/docs/faq#which-screens">See the screen options</Link>.</dd>
					</div>
					<div>
						<dt>Will the dashboard control my PC while it’s asleep?</dt>
						<dd>No. DashHub needs your PC awake and running to handle actions and update live widgets.</dd>
					</div>
					<div>
						<dt>Is this the same as casting Home Assistant?</dt>
						<dd><a href="https://www.home-assistant.io/integrations/cast/">Home Assistant Cast</a> is a good fit when you mainly want a Home Assistant dashboard. DashHub is built around the PC: you can put desktop shortcuts and stream controls beside your Home Assistant controls.</dd>
					</div>
				</dl>
			</section>

			<aside className="discover-section discover-end" aria-labelledby="nest-next">
				<h2 id="nest-next">See what fits your desk</h2>
				<p><Link to="/compare/stream-deck">Compare DashHub with Stream Deck</Link> or <Link to="/compare/macro-deck">Macro Deck</Link>. See the <Link to="/docs/faq#which-screens">compatibility notes</Link> for other Cast displays.</p>
			</aside>
		</main>
	);
}
