import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { restartAndOpen } from "../core/server";
import { say } from "../core/store";

type Dependency = { kind: "extension"; slug: string; title: string; url: string; available: boolean; installed?: boolean } | { kind: "app"; name: string; url: string };
type Release = { tag: string; version: string; dashhub: string; published_at: string; notes: string; download: string };
type Info = {
  slug: string; title: string; summary: string; author: { name: string }; url: string; repo: string;
  latest: Release | null; recommended: Release | null; compatible: boolean; releases: Release[];
  app_version: string; builtin: boolean; installed: boolean; installed_tag?: string | null;
  blocked?: { reason: string } | null; notice?: { level: "info" | "warning" | "danger"; text: string } | null;
  dependencies?: Dependency[];
};

const ERRORS: Record<string, string> = {
  bad_name: "editor.market_error_bad_name", builtin: "editor.market_error_builtin", bad_archive: "editor.market_error_bad_archive",
  not_an_extension: "editor.market_error_not_an_extension", wrong_id: "editor.market_error_wrong_id", too_big: "editor.market_error_too_big",
  bad_source: "editor.market_error_bad_source", bad_release: "editor.market_error_bad_release", blocked: "editor.market_error_blocked",
};

export function slugFrom(text: string) {
  const value = text.trim();
  const fromLink = value.match(/\/extensions\/([a-z][a-z0-9_]{1,39})(?:[/?#]|$)/);
  return fromLink ? fromLink[1] : value.toLowerCase();
}

export function Market({ initial }: { initial?: string }) {
  const [query, setQuery] = useState(initial ?? "");
  const [info, setInfo] = useState<Info | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "installing" | "done">("idle");
  const [error, setError] = useState("");
  const [tag, setTag] = useState("");

  const look = async (text: string) => {
    const slug = slugFrom(text);
    if (!slug) return;
    setState("loading");
    setError("");
    setInfo(null);
    const res = await fetch(`/api/admin/market/${encodeURIComponent(slug)}`).catch(() => null);
    setState("idle");
    if (!res?.ok) return setError(t(res?.status === 404 ? "editor.market_not_found" : "editor.market_offline"));
    const found: Info = await res.json();
    setInfo(found);
    setTag((found.compatible ? found.latest : found.recommended ?? found.latest)?.tag ?? "");
  };
  useEffect(() => { if (initial) look(initial); }, []);

  const install = async () => {
    setState("installing");
    setError("");
    const res = await fetch("/api/admin/market/install", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: info!.slug, tag }),
    }).catch(() => null);
    const body = await res?.json().catch(() => ({})) ?? {};
    if (res?.ok) return setState("done");
    setState("idle");
    setError(t(ERRORS[body.error] ?? "editor.market_error_download_failed"));
  };

  const chosen = info?.releases.find((r) => r.tag === tag);
  const have = info?.installed_tag;
  const haveAt = info?.releases.findIndex((r) => r.tag === have) ?? -1;
  const chosenAt = info?.releases.findIndex((r) => r.tag === tag) ?? -1;
  const haveVersion = info?.releases[haveAt]?.version ?? have?.replace(/^v/, "");
  const already = !info?.installed && !have ? "" : !have ? "editor.market_installed_already"
    : have === tag ? "editor.market_installed_same" : haveAt !== -1 && haveAt < chosenAt ? "editor.market_installed_newer" : "editor.market_installed_older";
  const choices = info && !info.compatible && info.latest
    ? [info.recommended, info.latest].filter((r, i, all): r is Release => !!r && all.findIndex((x) => x?.tag === r.tag) === i) : [];

  return (
    <div class="ext-detail">
      <header class="ext-head">
        <span class="lib-key"><Icon name="download" size={24} /></span>
        <div class="ext-title">
          <h3>{t("editor.market_get")}</h3>
          <p>{t("editor.market_trust")}</p>
        </div>
      </header>
      <form class="row market-find" onSubmit={(e) => { e.preventDefault(); look(query); }}>
        <label class="field">
          <span class="label">{t("editor.market_find_label")}</span>
          <input type="text" value={query} spellcheck={false} autoComplete="off" onInput={(e) => setQuery(e.currentTarget.value)} />
        </label>
        <button type="submit" class="btn" disabled={!query.trim() || state === "loading"}>
          {state === "loading" ? t("editor.market_loading") : t("editor.market_find")}
        </button>
      </form>
      {error && <p class="hint warn" role="alert">{error}</p>}
      {info && (
        <section>
          <div class="ext-title">
            <h3>{info.title}</h3>
            <p>{t("editor.market_by", { name: info.author.name })}</p>
          </div>
          <p>{info.summary}</p>
          <a class="hint" href={info.url} target="_blank" rel="noopener noreferrer">{t("editor.market_view")}</a>
          {info.notice && <p class={info.notice.level === "info" ? "hint" : "hint warn"} role="note">{t("editor.market_notice", { text: info.notice.text })}</p>}
          {!!info.dependencies?.length && (
            <div class="market-needs">
              <p class="label">{t("editor.market_needs")}</p>
              <ul>
                {info.dependencies.map((d) => d.kind === "extension" ? (
                  <li key={d.slug}>
                    <span>{d.title}</span>
                    {d.installed ? <span class="hint">{t("editor.market_needs_installed")}</span>
                      : d.available ? <button type="button" class="btn" onClick={() => { setQuery(d.slug); look(d.slug); }}>{t("editor.market_needs_get")}</button>
                      : <span class="hint warn">{t("editor.market_needs_gone")}</span>}
                  </li>
                ) : (
                  <li key={d.url}>
                    <span>{d.name}</span>
                    <a class="btn" href={d.url} target="_blank" rel="noopener noreferrer">{t("editor.market_needs_app")}</a>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {info.builtin ? <p class="plugin-status">{t("editor.market_builtin")}</p>
            : !info.latest ? <p class="plugin-status">{t("editor.market_no_release")}</p>
            : info.blocked ? <p class="hint warn" role="alert">{t("editor.market_blocked")}{info.blocked.reason ? ` ${info.blocked.reason}` : ""}</p>
            : state === "done" ? (
              <div class="plugin-off">
                <p role="status">{t("editor.market_done", { name: info.title })}</p>
                <button type="button" class="btn primary" onClick={() => restartAndOpen("/edit").catch((e) => say(e.message))}>{t("editor.market_restart")}</button>
              </div>
            ) : (
              <>
                {!info.compatible && (
                  <p class="hint warn">
                    {info.recommended
                      ? t("editor.market_warning", { version: info.latest.version, dashhub: info.latest.dashhub, app: info.app_version })
                      : t("editor.market_none_fits", { app: info.app_version })}
                  </p>
                )}
                {choices.length > 1 ? (
                  <div class="segmented" role="radiogroup" aria-label={t("editor.market_which_version")}>
                    {choices.map((r) => (
                      <button type="button" key={r.tag} role="radio" aria-checked={tag === r.tag} class={tag === r.tag ? "on" : ""} onClick={() => setTag(r.tag)}>
                        {t(r.tag === info.recommended?.tag ? "editor.market_pick_fits" : "editor.market_pick_latest", { version: r.version })}
                      </button>
                    ))}
                  </div>
                ) : null}
                {chosen && <p class="hint">{t("editor.market_release", { version: chosen.version, dashhub: chosen.dashhub })}</p>}
                {already && <p class="hint">{t(already, { version: haveVersion ?? "" })}</p>}
                <div class="row end">
                  <button type="button" class="btn" onClick={() => { setInfo(null); setQuery(""); setError(""); }}>{t("editor.market_cancel")}</button>
                  <button type="button" class="btn primary" disabled={!tag || state === "installing"} onClick={install}>
                    {t(state === "installing" ? "editor.market_installing" : already === "editor.market_installed_older" ? "editor.market_update"
                      : already === "editor.market_installed_same" ? "editor.market_reinstall" : "editor.market_install")}
                  </button>
                </div>
              </>
            )}
        </section>
      )}
    </div>
  );
}
