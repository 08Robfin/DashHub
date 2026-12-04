import { Icon, type IconName } from "./Icon";
import { date } from "../seo";

export type Message = {
  id: number;
  kind: string;
  body: string;
  internal: boolean;
  createdAt: Date | string;
  username: string | null;
  avatarUrl: string | null;
  staff: boolean;
};

const EVENTS: Record<string, { icon: IconName; text: string }> = {
  submit: { icon: "upload", text: "sent it for review" },
  resubmit: { icon: "refresh", text: "updated it and sent it back for review" },
  approve: { icon: "check", text: "published it" },
  changes: { icon: "edit", text: "asked for changes" },
  reject: { icon: "close", text: "refused it" },
  hide: { icon: "eyeOff", text: "hid it from the catalog" },
  unhide: { icon: "eye", text: "made it visible again" },
};

/** The review conversation: messages as bubbles, decisions as lines in between. */
export function Thread({ messages }: { messages: Message[] }) {
  if (!messages.length) return null;
  return (
    <ol className="thread">
      {messages.map((m) => {
        const event = EVENTS[m.kind];
        const who = m.username ?? "A deleted account";
        const when = <time dateTime={new Date(m.createdAt).toISOString()}>{date(m.createdAt)}</time>;
        if (event)
          return (
            <li key={m.id} className="event">
              <Icon name={event.icon} size={16} />
              <div>
                <p>
                  <strong>{who}</strong> {event.text} · {when}
                </p>
                {m.body && <p className="said">{m.body}</p>}
              </div>
            </li>
          );
        return (
          <li key={m.id} className={`bubble${m.internal ? " internal" : ""}${m.staff ? " staff" : ""}`}>
            {m.avatarUrl ? <img className="avatar" src={m.avatarUrl} width="28" height="28" alt="" referrerPolicy="no-referrer" /> : <span className="avatar" />}
            <div>
              <p className="meta">
                <strong>{who}</strong>
                {m.staff && <span className="tag">Moderator</span>}
                {m.internal && <span className="tag">Internal note</span>}
                {when}
              </p>
              <p className="said">{m.body}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
