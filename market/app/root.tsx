import { Link, Links, Meta, NavLink, Outlet, Scripts, ScrollRestoration, isRouteErrorResponse, useRouteLoaderData } from "react-router";
import { getUser } from "../server/auth";
import { env } from "../server/env";
import type { Route } from "./+types/root";
import { Icon } from "./components/Icon";
import { useNonce } from "./nonce";
import { useTracking } from "./track";
import "./styles/site.css";
import "./styles/market.css";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getUser(request);
  return {
    user: user && { id: user.id, username: user.username, avatarUrl: user.avatarUrl, role: user.role },
    origin: env.publicUrl,
    rybbit: env.rybbitHost && env.rybbitSiteId ? { host: env.rybbitHost, site: env.rybbitSiteId } : null,
  };
}

export const links: Route.LinksFunction = () => [
  { rel: "preload", href: "/fonts/GoogleSansFlex.woff2", as: "font", type: "font/woff2", crossOrigin: "anonymous" },
  { rel: "icon", href: "/logo.svg", type: "image/svg+xml" },
  { rel: "alternate", type: "text/plain", href: "/llms.txt", title: "LLM summary" },
];

export function useRoot() {
  return useRouteLoaderData<typeof loader>("root");
}

export function Layout({ children }: { children: React.ReactNode }) {
  const nonce = useNonce();
  const root = useRoot();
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
  return (
    <header className="top">
      <Link className="brand" to="/" aria-label="DashHub home">
        <img src="/logo.svg" width="28" height="28" alt="" />
        DashHub
      </Link>
      <nav className="top-nav" aria-label="Site">
        <NavLink to="/" end>
          Overview
        </NavLink>
        <NavLink to="/extensions">Extensions</NavLink>
        <NavLink to="/publishing">Publish</NavLink>
        <a href="/demo/editor.html">Demo editor</a>
        <a className="gh" href="https://github.com/alexistb2904/DashHub" aria-label="DashHub on GitHub">
          <Icon name="github" size={18} />
          <span>GitHub</span>
        </a>
      </nav>
      <div className="top-account">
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
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="foot">
      <nav aria-label="Footer">
        <Link to="/extensions">Extensions</Link>
        <Link to="/publishing">Publish an extension</Link>
        <Link to="/terms">Terms of use</Link>
        <Link to="/privacy">Privacy</Link>
        <a href="https://github.com/alexistb2904/DashHub">Source code</a>
      </nav>
      <p>DashHub is free and open source. Everything in the demo is made up: the people, the songs, the projects.</p>
      <p>Not affiliated with Google, Discord, SteelSeries, Spotify, OBS, Streamlabs, Twitch, YouTube, Home Assistant, Philips Hue, Elgato or Anthropic. Product names and logos belong to their owners.</p>
    </footer>
  );
}

export default function App() {
  useTracking();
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
