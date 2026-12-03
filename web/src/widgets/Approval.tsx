import { useState } from "preact/hooks";
import { t } from "../core/i18n";
import { api, banner, editing, online, openSheet, say, state } from "../core/store";

type Choice = { id: string; label: string; scope?: string };
type Request = { id: string; app: string; project: string; cwd: string; tool: string; detail: string; options: Choice[] };

function requestFor(id: string): Request | undefined {
  return state.value.agents_approvals?.[id];
}

function ApprovalSheet({ id }: { id: string }) {
  const request = requestFor(id);
  return (
    <div class="sheet-body">
      <h2 class="sheet-title">{request ? request.project : t("hub.permission")}</h2>
      {request && <p class="sheet-sub">{t("hub.app_is_asking_for_permission", { app: request.app })}</p>}
      <Approval id={id} expanded />
    </div>
  );
}

export function Approval({ id, expanded = false }: { id: string; expanded?: boolean }) {
  const request = requestFor(id);
  const [busy, setBusy] = useState(false);
  if (!request) return <span class="approval-ended">{t("hub.this_request_is_no_longer_waiting")}</span>;
  const disabled = busy || editing.value || !online.value;
  const details = request.cwd ? `${request.cwd}\n${request.detail}` : request.detail;
  const needsDetail = details.length > 200 || details.split("\n").length > 7;
  const visible = request.options.filter((c) => expanded || !c.scope && c.id !== "defer" && (c.id !== "allow" || !needsDetail));
  const hasMore = !expanded && (needsDetail || visible.length < request.options.length);

  async function choose(choice: Choice) {
    if (disabled) return;
    setBusy(true);
    try {
      await api("POST", "/p/agents/decide", { id, choice: choice.id });
      if (banner.value?.approval_id === id) banner.value = null;
      if (choice.id === "defer") say(t("hub.answer_the_request_in_app", { app: request?.app }));
    } catch (error) {
      say((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class={`approval-controls${expanded ? " approval-expanded" : ""}`} data-noswipe
      onPointerDown={(e) => e.stopPropagation()}>
      <span class="approval-tool">{request.tool}</span>
      {(expanded || !needsDetail) && <pre class="approval-detail" dir="ltr">{details}</pre>}
      <div class="approval-buttons">
        {visible.map((choice) => (
          <div class={choice.scope ? "approval-rule" : undefined} key={choice.id}>
            {choice.scope && <code dir="ltr">{choice.scope}</code>}
            <button type="button" class={choice.id === "allow" ? "approve" : undefined} disabled={disabled}
              onClick={() => choose(choice)}>{choice.label}</button>
          </div>
        ))}
        {hasMore && <button type="button" disabled={editing.value} onClick={() => {
          if (banner.value?.approval_id === id) banner.value = null;
          openSheet(ApprovalSheet, { id });
        }}>{t("hub.details_and_options")}</button>}
      </div>
    </div>
  );
}
