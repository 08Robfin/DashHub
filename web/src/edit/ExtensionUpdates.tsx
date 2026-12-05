import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { restartAndOpen } from "../core/server";
import { api, say, state } from "../core/store";
import { Modal } from "./ui";

export type ExtensionUpdate = { slug: string; title: string; url: string; author: { name: string }; from: string; to: { tag: string; version: string } };

const LATER = "dashhub-extension-updates-later";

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
    const failed: string[] = [];
    for (const u of list) await api("POST", "/api/admin/market/install", { slug: u.slug, tag: u.to.tag }).catch(() => failed.push(u.title));
    setBusy(false);
    setDone({ failed, any: failed.length < list.length });
  };
  return (
    <Modal title={t("editor.ext_updates_title")} onClose={close} footer={done?.any ? (
      <button type="button" class="btn primary" onClick={() => restartAndOpen("/edit").catch((e) => say(e.message))}>{t("editor.market_restart")}</button>
    ) : (
      <>
        <button type="button" class="btn" onClick={close}>{t("editor.ext_updates_later")}</button>
        {!done && <button type="button" class="btn primary" disabled={busy} onClick={update}>{t(busy ? "editor.ext_updates_updating" : "editor.ext_updates_update_all")}</button>}
      </>
    )}>
      {done ? (
        <>
          {done.any && <p role="status">{t("editor.ext_updates_done")}</p>}
          {done.failed.length > 0 && <p class="hint warn" role="alert">{t("editor.ext_updates_failed", { names: done.failed.join(", ") })}</p>}
        </>
      ) : (
        <>
          <p>{t("editor.ext_updates_intro")}</p>
          <ul class="ext-updates">
            {list.map((u) => (
              <li key={u.slug}>
                <strong>{u.title}</strong>
                <span class="hint">{t("editor.market_by", { name: u.author?.name ?? "" })} · {t("editor.ext_updates_versions", { from: u.from.replace(/^v/, ""), to: u.to.version })}</span>
                <a class="hint" href={u.url} target="_blank" rel="noopener noreferrer">{t("editor.market_view")}</a>
              </li>
            ))}
          </ul>
          <p class="hint warn" role="note">{t("editor.ext_updates_disclaimer")}</p>
        </>
      )}
    </Modal>
  );
}
