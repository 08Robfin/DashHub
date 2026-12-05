import { Link } from "react-router";
import { env } from "../../../server/env";
import { crumbs, seo } from "../../seo";
import type { Route } from "./+types/discord";

const PORTAL = "https://discord.com/developers/applications";

const STEPS = [
	{ name: "Open the Discord developer portal", text: "Go to discord.com/developers/applications and sign in with your usual Discord account." },
	{ name: "Create the app", text: "Click New Application, name it DashHub, tick the box to accept the terms and click Create." },
	{ name: "Add the redirect", text: "Click OAuth2 in the menu on the left. Under Redirects, click Add Redirect, type http://localhost and click Save Changes." },
	{ name: "Copy the Client ID", text: "On the same page, under Client ID, click Copy and paste it in DashHub." },
	{ name: "Copy the Client Secret", text: "Under Client Secret, click Reset Secret, confirm, copy the code and paste it in DashHub." },
	{ name: "Authorize DashHub", text: "Save in DashHub. Discord opens a window on your PC and asks whether DashHub can connect. Click Authorize." },
];

export const loader = () => ({ origin: env.publicUrl });

export function meta({ loaderData: data }: Route.MetaArgs) {
	const origin = data?.origin ?? "";
	return seo({
		title: "Link Discord to DashHub, step by step",
		description: "Create the small Discord app DashHub needs to show your voice channel, mute your mic and read channels. Free, about two minutes, no code.",
		origin,
		path: "/docs/discord",
		type: "article",
		jsonLd: [
			{ "@context": "https://schema.org", "@type": "HowTo", name: "Link Discord to DashHub", totalTime: "PT2M", step: STEPS.map((s) => ({ "@type": "HowToStep", ...s })) },
			crumbs(origin, [
				["DashHub", "/"],
				["Docs", "/docs"],
				["Link Discord", "/docs/discord"],
			]),
		],
	});
}

export default function DiscordGuide() {
	return (
		<main id="main" className="page">
			<p className="crumbs">
				<Link to="/docs">Docs</Link> / Link Discord
			</p>
			<h1>Link Discord</h1>
			<p className="lede">
				Discord only lets apps you create yourself see your voice channel and control your mic. So you make a small app for DashHub. It's free, takes about two minutes and
				needs no code.
			</p>

			<div className="split">
				<article className="prose">
					<h2 id="before">Before you start</h2>
					<ul>
						<li>Open the Discord app on the PC that runs DashHub, and make sure you're signed in. The browser version of Discord won't do.</li>
						<li>
							The developer portal is only in English, so the buttons below keep their English names. You'll paste two codes into DashHub: in the setup assistant, or
							later in the editor under <strong>Extensions → Discord</strong>.
						</li>
					</ul>

					<h2 id="steps">The steps</h2>
					<ol>
						<li>
							Open the <a href={PORTAL}>Discord developer portal</a> and sign in with your usual Discord account.
						</li>
						<li>
							Click <strong>New Application</strong> in the top right. Type <code>DashHub</code> as the name, tick the box to accept the terms, then click{" "}
							<strong>Create</strong>.
						</li>
						<li>
							In the menu on the left, click <strong>OAuth2</strong>.
						</li>
						<li>
							Scroll to <strong>Redirects</strong> and click <strong>Add Redirect</strong>. Type <code>http://localhost</code> in the box, then click{" "}
							<strong>Save Changes</strong> in the bar that shows up at the bottom of the page.
						</li>
						<li>
							Back at the top of the same page, under <strong>Client ID</strong>, click <strong>Copy</strong>. Paste it in the first field in DashHub,{" "}
							<em>Application ID (Client ID)</em>.
						</li>
						<li>
							Under <strong>Client Secret</strong>, click <strong>Reset Secret</strong> and confirm with <strong>Yes, do it!</strong>. Discord may ask for your
							two-factor code. Copy the code it shows and paste it in the second field, <em>Application secret (Client Secret)</em>. Discord shows it only once: if
							you lose it, reset it again and paste the new one.
						</li>
						<li>
							Click <strong>Save</strong> in DashHub. A Discord window opens on your PC and asks whether DashHub can connect. Click <strong>Authorize</strong>.
						</li>
					</ol>
					<p>
						That's it. Add the Discord voice widget to a page and it shows who's in your channel. If you also follow text channels, Discord asks once more, the first
						time, for permission to read messages.
					</p>

					<h2 id="trouble">If something goes wrong</h2>
					<h3>Nothing happens after I click Save</h3>
					<p>
						Check that the Discord app is open on this PC, not only in a browser. DashHub tries again every few seconds and the window shows up once Discord is running.
						The authorization window can open behind other windows: look at the taskbar.
					</p>
					<h3>Discord says the redirect is invalid</h3>
					<p>
						The redirect is missing or mistyped. Go back to <strong>OAuth2</strong>, check that <code>http://localhost</code> is listed under Redirects (no{" "}
						<code>s</code> after http, no slash at the end), and click <strong>Save Changes</strong>.
					</p>
					<h3>I lost the Client Secret</h3>
					<p>
						Click <strong>Reset Secret</strong> again, paste the new code in DashHub and save. The old one stops working.
					</p>
					<h3>I clicked Cancel instead of Authorize</h3>
					<p>Save the Discord settings in DashHub again. Discord shows the window a second time.</p>
					<h3>Still stuck?</h3>
					<p>
						Look at the other <Link to="/docs/faq">questions and answers</Link>, or <a href="https://github.com/alexistb2904/DashHub/issues">open an issue on GitHub</a>{" "}
						with what DashHub shows under Discord in the editor.
					</p>

					<h2 id="privacy">What stays on your PC</h2>
					<p>
						The Client ID, the secret and the access token Discord gives back are saved on your PC only. DashHub talks to the Discord app running on the same PC and
						never sends them to this site.
					</p>
				</article>

				<aside className="panel">
					<h2>On this page</h2>
					<nav className="toc" aria-label="On this page">
						<a href="#before">Before you start</a>
						<a href="#steps">The steps</a>
						<a href="#trouble">If something goes wrong</a>
						<a href="#privacy">What stays on your PC</a>
					</nav>
					<div className="actions" style={{ marginTop: 18 }}>
						<a className="btn primary" href={PORTAL}>
							Open the developer portal
						</a>
					</div>
				</aside>
			</div>
		</main>
	);
}
