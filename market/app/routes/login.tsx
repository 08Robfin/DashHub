import { Link, redirect } from "react-router";
import { enabled, getUser, safeNext } from "../../server/auth";
import { Icon } from "../components/Icon";
import type { Route } from "./+types/login";

const ERRORS: Record<string, string> = {
  state: "The sign-in took too long or was opened in another tab. Try again.",
  failed: "The sign-in didn't go through. Try again, or use the other service.",
  banned: "This account has been suspended.",
};

export async function loader({ request }: Route.LoaderArgs) {
  const sp = new URL(request.url).searchParams;
  const next = safeNext(sp.get("next"));
  if (await getUser(request)) throw redirect(next);
  return { next, error: ERRORS[sp.get("error") ?? ""] ?? null, github: enabled("github"), discord: enabled("discord") };
}

export const meta = () => [{ title: "Sign in to DashHub" }, { name: "robots", content: "noindex" }];

export default function Login({ loaderData: d }: Route.ComponentProps) {
  const q = `?next=${encodeURIComponent(d.next)}`;
  return (
    <main id="main" className="page narrow">
      <h1>Sign in</h1>
      <p className="lede">Your GitHub or Discord account is your DashHub account. Sign in to like extensions, comment and publish your own.</p>
      {d.error && (
        <div className="banner warn" role="alert" style={{ marginTop: 24, maxWidth: 520 }}>
          <Icon name="alert" />
          {d.error}
        </div>
      )}
      <div className="login">
        {d.github && (
          <a className="button primary" href={`/auth/github${q}`} data-track="sign_in_click" data-track-provider="github">
            <Icon name="github" />
            Continue with GitHub
          </a>
        )}
        {d.discord && (
          <a className="button" href={`/auth/discord${q}`} data-track="sign_in_click" data-track-provider="discord">
            <Icon name="discord" />
            Continue with Discord
          </a>
        )}
        {!d.github && !d.discord && <p className="hint">Sign-in isn't set up on this server yet.</p>}
      </div>
      <p className="hint" style={{ marginTop: 24, maxWidth: 520 }}>
        We keep your user id, name and profile picture from that service, nothing else. See the <Link to="/privacy">privacy policy</Link> and the{" "}
        <Link to="/terms">terms of use</Link>.
      </p>
    </main>
  );
}
