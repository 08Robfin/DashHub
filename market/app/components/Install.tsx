import { useEffect, useMemo, useRef, useState } from "react";
import { type Break, advise } from "../../server/compat";
import { date } from "../seo";
import { Icon } from "./Icon";

type Rel = { tag: string; version: string; dashhub: string; publishedAt: Date | string };
const KEY = "dashhub-version";

/** The DashHub version the visitor runs. Remembered on this browser, the newest release until they pick. */
export function useDashhubVersion(versions: string[]) {
	const [version, setVersion] = useState(versions[0] ?? "");
	useEffect(() => {
		const saved = localStorage.getItem(KEY);
		if (saved && versions.includes(saved)) setVersion(saved);
	}, [versions]);
	const pick = (v: string) => {
		setVersion(v);
		localStorage.setItem(KEY, v);
	};
	return [version, pick] as const;
}

export function useAdvice(releases: Rel[], version: string, breaks: Break[]) {
	return useMemo(() => {
		const list = releases.map((r) => ({ ...r, publishedAt: new Date(r.publishedAt) }));
		return version ? advise(list, version, breaks) : { latest: list[0] ?? null, recommended: list[0] ?? null, compatible: true, needsUpdate: false, between: [] };
	}, [releases, version, breaks]);
}

export const downloadUrl = (slug: string, tag: string) => `/api/v1/extensions/${slug}/download/${encodeURIComponent(tag)}`;

export function CompatPanel({
	releases,
	versions,
	breaks,
	version,
	onPick,
}: {
	releases: Rel[];
	versions: string[];
	breaks: Break[];
	version: string;
	onPick: (v: string) => void;
}) {
	const a = useAdvice(releases, version, breaks);
	if (!releases.length) return null;
	return (
		<section className="panel compat" aria-labelledby="compat-title">
			<h2 id="compat-title">Works with your DashHub?</h2>
			{versions.length > 0 && (
				<label className="field">
					<span className="hint">Your DashHub version</span>
					<select value={version} onChange={(e) => onPick(e.target.value)}>
						{versions.map((v, i) => (
							<option key={v} value={v}>
								{v}
								{i === 0 ? " (latest)" : ""}
							</option>
						))}
					</select>
				</label>
			)}
			{a.compatible ? (
				<p className="ok">
					<Icon name="check" />
					<span>
						Version {a.latest!.version} fits DashHub {version || a.latest!.dashhub}. It was built for {a.latest!.dashhub}.
					</span>
				</p>
			) : (
				<Warning advice={a} version={version} />
			)}
		</section>
	);
}

function Warning({ advice: a, version }: { advice: ReturnType<typeof useAdvice>; version: string }) {
	return (
		<div className="banner warn" role="status">
			<Icon name="alert" />
			{a.needsUpdate ? (
				<div>
					The latest version ({a.latest!.version}) needs DashHub {a.latest!.dashhub} or later.{" "}
					{a.recommended ? `Install version ${a.recommended.version} instead, or update DashHub first.` : "Update DashHub to install it."}
				</div>
			) : (
				<div>
					The latest version ({a.latest!.version}) was built for DashHub {a.latest!.dashhub}, and the extension API changed between that and {version}
					{a.between.length ? ` (${a.between.map((b) => `${b.version}: ${b.summary}`).join(" ")})` : ""}.{" "}
					{a.recommended ? `Install version ${a.recommended.version} instead, it fits your DashHub.` : "No version of this extension fits your DashHub yet."}
				</div>
			)}
		</div>
	);
}

/** Opens DashHub through its dashhub:// link, then explains what to do if nothing happened. */
export function InstallButton({
	slug,
	title,
	releases,
	version,
	breaks,
	blocked,
}: {
	slug: string;
	title: string;
	releases: Rel[];
	version: string;
	breaks: Break[];
	blocked?: boolean;
}) {
	const box = useRef<HTMLDialogElement>(null);
	const a = useAdvice(releases, version, breaks);
	const pick = a.recommended ?? a.latest;
	if (!pick) return null;
	if (blocked)
		return (
			<button type="button" className="button primary" disabled>
				<Icon name="forbid" />
				Downloads paused
			</button>
		);
	const open = () => {
		box.current?.showModal();
		window.location.href = `dashhub://install/${slug}`;
	};
	return (
		<>
			<button type="button" className="button primary" onClick={open} data-track="install_click" data-track-extension={slug}>
				<Icon name="download" />
				Install
			</button>
			<dialog ref={box} aria-labelledby="install-title">
				<h2 id="install-title">Opening DashHub</h2>
				<p>
					DashHub should come to the front and ask you to confirm {title} {pick.version}. It installs into your extensions folder, and the extension loads after DashHub
					restarts.
				</p>
				{!a.compatible && a.latest && <Warning advice={a} version={version} />}
				<p>Nothing happened?</p>
				<ol className="steps-list">
					<li>Make sure DashHub 0.2.4 or later is running. Older versions don't know this link.</li>
					<li>
						In the editor, open <strong>Extensions</strong>, then <strong>Get from the marketplace</strong>, and type <code>{slug}</code>.
					</li>
					<li>
						Or download the files and unzip the folder into the <code>extensions</code> folder of DashHub's data folder.
					</li>
				</ol>
				<div className="actions">
					<a className="btn" href={downloadUrl(slug, pick.tag)} data-track="download_zip" data-track-extension={slug}>
						Download {pick.version} (.zip)
					</a>
					<form method="dialog">
						<button className="btn primary">Done</button>
					</form>
				</div>
			</dialog>
		</>
	);
}

export function ReleaseDate({ at }: { at: Date | string }) {
	return <time dateTime={new Date(at).toISOString()}>{date(at)}</time>;
}
