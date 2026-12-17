import { Link } from "react-router";
import type { IconName } from "./Icon";

export const SERVER_PAGES: { to: string; icon: IconName; title: string; text: string }[] = [
	{ to: "/docs/server", icon: "house", title: "Start a server", text: "Run DashHub on a Pi or a NAS with Docker, in about ten minutes." },
	{ to: "/docs/server/link-pc", icon: "computer", title: "Link a PC", text: "Bring a PC's pages, actions and screens to the server, with the rights you choose." },
	{ to: "/docs/server/hosting", icon: "box", title: "Other setups", text: "Bridge networks, a VPS or Coolify, a Stream Deck on the server, or no Docker at all." },
	{ to: "/docs/server/reference", icon: "book", title: "Reference", text: "Settings, security, a lost password, updates and troubleshooting." },
];

export const ServerCrumb = ({ page }: { page: string }) => (
	<>
		<Link to="/docs/server">DashHub Server</Link> / {page}
	</>
);

export const ServerLinks = ({ current }: { current: string }) => (
	<>
		{SERVER_PAGES.filter((p) => p.to !== current).map((p) => (
			<Link key={p.to} className="button" to={p.to}>
				{p.title}
			</Link>
		))}
	</>
);
