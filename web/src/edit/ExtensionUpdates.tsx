import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { restartAndOpen } from "../core/server";
import { api, say, state } from "../core/store";
import { Modal } from "./ui";

export type ExtensionUpdate = { slug: string; title: string; url: string; author: { name: string }; from: string; to: { tag: string; version: string } };

const LATER = "dashhub-extension-updates-later";

async function installAll(list: ExtensionUpdate[]) {
	const failed: string[] = [];
	for (const u of list) await api("POST", "/api/admin/market/install", { slug: u.slug, tag: u.to.tag }).catch(() => failed.push(u.title));
	return { failed, any: failed.length < list.length };
}

function UpdateList({ list }: { list: ExtensionUpdate[] }) {
	return (
		<ul class="ext-updates">
			{list.map((u) => (
				<li key={u.slug}>
					<strong>{u.title}</strong>
					<span class="hint">
						{t("editor.market_by", { name: u.author?.name ?? "" })} · {t("editor.ext_updates_versions", { from: u.from.replace(/^v/, ""), to: u.to.version })}
					</span>
					<a class="hint" href={u.url} target="_blank" rel="noopener noreferrer">
						{t("editor.market_view")}
					</a>
				</li>
			))}
		</ul>
	);
}

function Done({ done }: { done: { failed: string[]; any: boolean } }) {
	return (
		<>
			{done.any && <p role="status">{t("editor.ext_updates_done")}</p>}
			{done.failed.length > 0 && (
				<p class="hint warn" role="alert">
					{t("editor.ext_updates_failed", { names: done.failed.join(", ") })}
				</p>
			)}
		</>
	);
}

const restart = () => restartAndOpen("/edit").catch((e) => say(e.message));

// The Updates tab of the Extensions window.
export function UpdatesPane() {
	const list = (state.value.extension_updates ?? []) as ExtensionUpdate[];
	const [busy, setBusy] = useState<"" | "check" | "update">("");
	const [checked, setChecked] = useState(false);
	const [error, setError] = useState("");
	const [done, setDone] = useState<{ failed: string[]; any: boolean } | null>(null);
	const check = async () => {
		setBusy("check");
		setError("");
		try {
			await api("POST", "/api/admin/market/updates", {});
			setChecked(true);
		} catch {
			setError(t("editor.ext_check_failed"));
		} finally {
			setBusy("");
		}
	};
	const update = async () => {
		setBusy("update");
		setDone(await installAll(list));
		setBusy("");
	};
	return (
		<div class="ext-detail">
			<header class="ext-head">
				<span class="lib-key">
					<Icon name="refresh" size={24} />
				</span>
				<div class="ext-title">
					<h3>{t("editor.ext_tab_updates")}</h3>
					<p>{t(list.length ? "editor.ext_updates_intro" : "editor.ext_updates_none")}</p>
				</div>
			</header>
			{done ? <Done done={done} /> : list.length > 0 && <UpdateList list={list} />}
			{error && (
				<p class="hint warn" role="alert">
					{error}
				</p>
			)}
			{checked && !list.length && !error && (
				<p class="hint" role="status">
					{t("editor.ext_updates_checked")}
				</p>
			)}
			<div class="row">
				{done?.any ? (
					<button type="button" class="btn primary" onClick={restart}>
						{t("editor.market_restart")}
					</button>
				) : (
					<>
						{list.length > 0 && !done && (
							<button type="button" class="btn primary" disabled={!!busy} onClick={update}>
								{t(busy === "update" ? "editor.ext_updates_updating" : "editor.ext_updates_update_all")}
							</button>
						)}
						<button type="button" class="btn" disabled={!!busy} onClick={check}>
							{t(busy === "check" ? "editor.ext_checking" : "editor.ext_updates_check")}
						</button>
					</>
				)}
			</div>
			{list.length > 0 && (
				<p class="hint warn" role="note">
					{t("editor.ext_updates_disclaimer")}
				</p>
			)}
		</div>
	);
}

export function ExtensionUpdates() {
	const list = (state.value.extension_updates ?? []) as ExtensionUpdate[];
	const key = list.map((u) => `${u.slug}@${u.to.tag}`).join(",");
	const [later, setLater] = useState(() => sessionStorage.getItem(LATER));
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState<{ failed: string[]; any: boolean } | null>(null);
	if (!done && (!key || later === key)) return null;
	const close = () => {
		sessionStorage.setItem(LATER, key);
		setLater(key);
		setDone(null);
	};
	const update = async () => {
		setBusy(true);
		setDone(await installAll(list));
		setBusy(false);
	};
	return (
		<Modal
			title={t("editor.ext_updates_title")}
			onClose={close}
			footer={
				done?.any ? (
					<button type="button" class="btn primary" onClick={restart}>
						{t("editor.market_restart")}
					</button>
				) : (
					<>
						<button type="button" class="btn" onClick={close}>
							{t("editor.ext_updates_later")}
						</button>
						{!done && (
							<button type="button" class="btn primary" disabled={busy} onClick={update}>
								{t(busy ? "editor.ext_updates_updating" : "editor.ext_updates_update_all")}
							</button>
						)}
					</>
				)
			}>
			{done ? (
				<Done done={done} />
			) : (
				<>
					<p>{t("editor.ext_updates_intro")}</p>
					<UpdateList list={list} />
					<p class="hint warn" role="note">
						{t("editor.ext_updates_disclaimer")}
					</p>
				</>
			)}
		</Modal>
	);
}
