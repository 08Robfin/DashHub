import { useId, useState } from "react";
import { MAX_DEPENDENCIES, type Dependency } from "../dependencies";
import { Icon } from "./Icon";

type Option = { slug: string; title: string };

/** The extensions and apps an extension needs. Kept as JSON in a hidden field. */
export function DependencyField({ initial, options, describedBy, invalid }: { initial: Dependency[]; options: Option[]; describedBy?: string; invalid?: boolean }) {
  const [list, setList] = useState(initial);
  const [ext, setExt] = useState("");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const full = list.length >= MAX_DEPENDENCIES;
  const titleOf = (slug: string) => options.find((o) => o.slug === slug)?.title ?? slug;

  const push = (dep: Dependency) => {
    if (full) return setError(`Up to ${MAX_DEPENDENCIES}.`);
    setList((l) => [...l, dep]);
    setError("");
  };

  const addExtension = () => {
    const typed = ext.trim().toLowerCase();
    const found = options.find((o) => o.slug === typed || o.title.toLowerCase() === typed);
    if (!found) return setError("Pick an extension from the list. It has to be published on the marketplace.");
    if (list.some((d) => d.kind === "extension" && d.slug === found.slug)) return setError(`${found.title} is already in the list.`);
    push({ kind: "extension", slug: found.slug });
    setExt("");
  };

  const addApp = () => {
    const n = name.trim();
    const u = url.trim();
    if (n.length < 2 || n.length > 60) return setError("Give the app a name of 2 to 60 characters.");
    if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(u)) return setError("The app's link starts with https:// and points to its website or download page.");
    push({ kind: "app", name: n, url: u });
    setName("");
    setUrl("");
  };

  const enter = (add: () => void) => (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  };

  return (
    <div className="depfield" aria-invalid={invalid || undefined}>
      <input type="hidden" name="dependencies" value={JSON.stringify(list)} />
      {list.length > 0 && (
        <ul className="deps" aria-describedby={describedBy}>
          {list.map((d, i) => (
            <li key={d.kind === "extension" ? d.slug : `${d.name}-${i}`}>
              <Icon name={d.kind === "extension" ? "puzzle" : "external"} size={18} />
              <span className="what">
                {d.kind === "extension" ? titleOf(d.slug) : d.name}
                <small>{d.kind === "extension" ? `Extension · ${d.slug}` : `App · ${d.url.replace(/^https:\/\//, "")}`}</small>
              </span>
              <button type="button" className="icon-btn" onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${d.kind === "extension" ? titleOf(d.slug) : d.name}`}>
                <Icon name="trash" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
        <>
          <div className="linkrow">
            <label className="sr" htmlFor={`${id}-ext`}>
              An extension it needs
            </label>
            <input id={`${id}-ext`} list={`${id}-options`} value={ext} onChange={(e) => setExt(e.target.value)} onKeyDown={enter(addExtension)} placeholder="An extension, by name" autoComplete="off" />
            <datalist id={`${id}-options`}>
              {options.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.title}
                </option>
              ))}
            </datalist>
            <button type="button" className="btn" onClick={addExtension}>
              Add extension
            </button>
          </div>
          <div className="linkrow">
            <label className="sr" htmlFor={`${id}-name`}>
              App name
            </label>
            <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={enter(addApp)} placeholder="An app, like OBS Studio" maxLength={60} />
            <label className="sr" htmlFor={`${id}-url`}>
              App link
            </label>
            <input id={`${id}-url`} type="url" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={enter(addApp)} placeholder="https://obsproject.com" />
            <button type="button" className="btn" onClick={addApp}>
              Add app
            </button>
          </div>
        </>
      )}
      {error && (
        <span className="error-text" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
