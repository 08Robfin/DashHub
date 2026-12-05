import { DISCORD } from "./seo";
import { useEffect } from "react";
import { Form, Link, Links, Meta, NavLink, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse, useLocation, useRouteLoaderData } from "react-router";
import { getUser } from "../server/auth";
import { dashhub } from "../server/dashhub";
import { env } from "../server/env";
import type { Route } from "./+types/root";
import { Icon } from "./components/Icon";
import { useNonce } from "./nonce";
import { useTracking } from "./track";
import "./styles/site.css";
import "./styles/market.css";
import "./styles/store.css";

export async function loader({ request }: Route.LoaderArgs) {
	const [user, info] = await Promise.all([getUser(request), dashhub()]);
	return {
		version: info.versions[0] ?? null,
		user: user && { id: user.id, username: user.username, avatarUrl: user.avatarUrl, role: user.role },
		origin: env.publicUrl,
		rybbit: env.rybbitHost && env.rybbitSiteId ? { host: env.rybbitHost, site: env.rybbitSiteId } : null,
	};
}

export const links: Route.LinksFunction = () => [
	{ rel: "preload", href: "/fonts/GoogleSansFlex.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
	{ rel: "icon", href: "/favicon.ico", sizes: "48x48" },
	{ rel: "icon", href: "/logo.svg", type: "image/svg+xml" },
	{ rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
	{ rel: "manifest", href: "/site.webmanifest" },
	{ rel: "alternate", type: "text/plain", href: "/llms.txt", title: "LLM summary" },
];

export function useRoot() {
	return useRouteLoaderData<typeof loader>("root");
}

export function Layout({ children }: { children: React.ReactNode }) {
	const nonce = useNonce();
	const root = useRoot();
	// React wipes <html> attributes when an error page remounts the document, which drops the class the inline script set.
	useEffect(() => document.documentElement.classList.add("js"), []);
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				<meta charSet="utf-8" />
				<meta name="viewport" content="width=device-width, initial-scale=1" />
				<meta name="color-scheme" content="dark" />
				<meta name="theme-color" content="#0b0708" />
				<script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: 'document.documentElement.classList.add("js")' }} />
				<Meta />
				<Links />
				{root?.rybbit && <script src={`${root.rybbit.host}/api/script.js`} data-site-id={root.rybbit.site} defer nonce={nonce} />}
			</head>
			<body>
				<a className="skip" href="#main">
					Skip to content
				</a>
				<Header />
				{children}
				<Footer />
				<ScrollRestoration nonce={nonce} />
				<Scripts nonce={nonce} />
			</body>
		</html>
	);
}

function Header() {
	const root = useRoot();
	const user = root?.user;
	const { pathname, search } = useLocation();
	const q = pathname === "/extensions" ? (new URLSearchParams(search).get("q") ?? "") : "";
	return (
		<header className="top">
			<div className="top-in">
				<Link className="brand" to="/" aria-label="DashHub home">
					<img src="/logo.svg" width="30" height="30" alt="" />
					<span>DashHub</span>
					{root?.version && <small>v{root.version}</small>}
				</Link>
				<nav className="top-nav" aria-label="Site">
					<NavLink to="/extensions">
						<Icon name="apps" size={18} />
						Store
					</NavLink>
					<NavLink to="/profiles">
						<Icon name="dashboard" size={18} />
						Profiles
					</NavLink>
					<NavLink to="/publishing">
						<Icon name="rocket" size={18} />
						Publish
					</NavLink>
					<a href="/demo/editor.html">
						<Icon name="play" size={18} />
						Try it
					</a>
					<NavLink to="/docs">
						<Icon name="book" size={18} />
						Docs
					</NavLink>
				</nav>
				<Form method="get" action="/extensions" role="search" className="top-search" key={q}>
					<Icon name="search" size={18} />
					<label className="sr" htmlFor="top-q">
						Search extensions
					</label>
					<input id="top-q" type="search" name="q" defaultValue={q} placeholder="Search the store" autoComplete="off" />
				</Form>
				<div className="top-account">
					<a className="icon-link" href={DISCORD} aria-label="DashHub on Discord">
						<Icon name="discord" />
					</a>
					<a className="icon-link" href="https://github.com/alexistb2904/DashHub" aria-label="DashHub on GitHub">
						<Icon name="github" />
					</a>
					{user && (user.role === "admin" || user.role === "moderator") && (
						<NavLink className="icon-link" to="/admin" aria-label="Admin">
							<Icon name="shield" />
						</NavLink>
					)}
					{user ? (
						<NavLink className="me" to="/account" aria-label={`Your account, ${user.username}`}>
							{user.avatarUrl ? <img src={user.avatarUrl} width="32" height="32" alt="" referrerPolicy="no-referrer" /> : <Icon name="user" />}
						</NavLink>
					) : (
						<NavLink className="sign-in" to="/login">
							Sign in
						</NavLink>
					)}
					<NavLink className="get" to="/download">
						<Icon name="download" size={18} />
						<span>Download</span>
					</NavLink>
				</div>
			</div>
		</header>
	);
}

function Footer() {
	return (
		<footer className="foot">
			<div className="foot-in">
				<div className="foot-brand">
					<Link className="brand" to="/">
						<img src="/logo.svg" width="28" height="28" alt="" />
						<span>DashHub</span>
					</Link>
					<p>Turn the screen on your desk into a control deck for your PC. Free and open source.</p>
					<Link className="button primary small" to="/download">
						<Icon name="download" size={18} />
						Download
					</Link>
					<a
						href="https://www.producthunt.com/products/dashhub?embed=true&utm_source=badge-featured&utm_medium=badge&utm_campaign=badge-dashhub"
						target="_blank"
						rel="noopener noreferrer">
						<img
							alt="DashHub - Turn your Nest Hub into a Stream Deck for your PC | Product Hunt"
							width="250"
							height="54"
							src="https://api.producthunt.com/widgets/embed-image/v1/featured.svg?post_id=1343274&theme=dark&t=1796427382598"
						/>
					</a>
				</div>
				<nav aria-label="Store">
					<h2>Store</h2>
					<Link to="/extensions">Browse extensions</Link>
					<Link to="/extensions?sort=new">New arrivals</Link>
					<Link to="/extensions?sort=likes">Most liked</Link>
				</nav>
				<nav aria-label="Make">
					<h2>Make</h2>
					<Link to="/publishing">Publish an extension</Link>
					<a href="/demo/editor.html">Try the editor</a>
					<a href="https://github.com/alexistb2904/DashHub">Source code</a>
				</nav>
				<nav aria-label="Help">
					<h2>Help</h2>
					<Link to="/docs">Docs</Link>
					<Link to="/docs/faq">FAQ</Link>
					<a href={DISCORD}>Discord server</a>
				</nav>
				<nav aria-label="Legal">
					<h2>Legal</h2>
					<Link to="/terms">Terms of use</Link>
					<Link to="/privacy">Privacy</Link>
				</nav>
			</div>
			<p className="fine">Everything in the demo is made up: the people, the songs, the projects.</p>
			<p className="fine">
				Not affiliated with Google, Discord, SteelSeries, Spotify, OBS, Streamlabs, Twitch, YouTube, Home Assistant, Philips Hue, Elgato or Anthropic. Product names and
				logos belong to their owners.
			</p>
		</footer>
	);
}

/** Anything marked .reveal rises once as it scrolls into view, on every page. */
function useReveal() {
	const { pathname, search } = useLocation();
	useEffect(() => {
		const io = new IntersectionObserver(
			(entries) =>
				entries.forEach((e) => {
					if (!e.isIntersecting) return;
					e.target.classList.add("in");
					io.unobserve(e.target);
				}),
			{ rootMargin: "0px 0px -8% 0px" }
		);
		document.querySelectorAll(".reveal:not(.in)").forEach((el) => io.observe(el));
		return () => io.disconnect();
	}, [pathname, search]);
}

export default function App() {
	useTracking();
	useReveal();
	return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
	const missing = isRouteErrorResponse(error) && error.status === 404;
	if (!missing) console.error(error);
	return (
		<main id="main" className="page narrow notice">
			<h1>{missing ? "This page doesn't exist." : "Something broke on our side."}</h1>
			<p className="lede">{missing ? "The link may be old, or the extension was removed." : "Try again in a moment. If it keeps happening, open an issue on GitHub."}</p>
			<div className="actions">
				<Link className="button primary" to="/extensions">
					Browse extensions
				</Link>
				<Link className="button" to="/">
					Back to the start
				</Link>
			</div>
		</main>
	);
}
