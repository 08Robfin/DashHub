import { useEffect, useState } from "preact/hooks";
import { t } from "../core/i18n";
import { Icon } from "../core/icons";
import { api, type Page } from "../core/store";
import { Modal } from "./ui";

type Template = { id: string; page: Page; optional: string[] };

export function PageTemplates({ picked, onPick, close }: {
  picked?: string; onPick: (id: string, page: Page) => void; close?: () => void;
}) {
  const [list, setList] = useState<Template[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    api<Template[]>("GET", "/api/admin/page-templates", undefined, request.signal).then(setList, (e) => {
      if (!request.signal.aborted) setError(e.message);
    });
    return () => request.abort();
  }, [attempt]);
  const content = error ? <>
    <p class="hint warn" role="alert">{error}</p>
    <button type="button" class="btn" onClick={() => { setError(""); retry(attempt + 1); }}>{t("editor.market_retry")}</button>
  </> : !list ? <p class="hint" role="status">{t("editor.market_loading")}</p> : (
    <ul class="tpl-grid">
      {list.map(({ id, page, optional }) => (
        <li key={id} class="tpl">
          <span class="tpl-icon"><Icon name={page.icon} size={20} /></span>
          <h3>{page.name}</h3>
          {!!optional.length && <span class="tpl-needs">{t("editor.page_template_optional", { names: optional.join(", ") })}</span>}
          <button type="button" class={picked === id ? "btn primary" : "btn"} aria-pressed={close ? undefined : picked === id}
            onClick={() => onPick(id, page)}>{t(close ? "editor.add" : picked === id ? "setup.page_template_selected" : "setup.page_template_choose")}</button>
        </li>
      ))}
    </ul>
  );
  return close ? <Modal title={t("editor.page_templates")} onClose={close} wide>{content}</Modal> : content;
}
