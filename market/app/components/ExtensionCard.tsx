import { useRef, useState } from "react";
import { Link } from "react-router";
import type { Card } from "../../server/catalog";
import { count } from "../seo";
import { Icon } from "./Icon";

export const ytThumb = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
export const ytEmbed = (id: string, preview = false) =>
  `https://www.youtube-nocookie.com/embed/${id}?${preview ? `autoplay=1&mute=1&controls=0&loop=1&playlist=${id}&` : "autoplay=1&"}rel=0&playsinline=1&modestbranding=1`;

export function Cover({ ext }: { ext: Pick<Card, "title" | "images" | "youtubeId" | "builtin" | "logo"> }) {
  const src = ext.images[0] ?? (ext.youtubeId ? ytThumb(ext.youtubeId) : null);
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />;
  return (
    <div className={`monogram${ext.builtin ? " builtin" : ""}`}>
      {ext.logo ? <img src={ext.logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span>{ext.title.trim()[0]?.toUpperCase()}</span>}
    </div>
  );
}

/** A video plays muted under the pointer after a short pause, so skimming the grid doesn't start ten of them. */
export function ExtensionCard({ ext, level = 3 }: { ext: Card; level?: 2 | 3 }) {
  const [playing, setPlaying] = useState(false);
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const H = `h${level}` as "h3";
  const start = () => {
    if (!ext.youtubeId || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timer.current = setTimeout(() => setPlaying(true), 450);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setPlaying(false);
    setShown(false);
  };
  return (
    <article className="card" onPointerEnter={(e) => e.pointerType === "mouse" && start()} onPointerLeave={stop}>
      <div className="cover">
        <Cover ext={ext} />
        {ext.builtin && <span className="badge">Included with DashHub</span>}
        {ext.youtubeId && (
          <span className="badge video">
            <Icon name="play" size={14} />
            Video
          </span>
        )}
        {playing && ext.youtubeId && (
          <iframe
            className={shown ? "on" : undefined}
            src={ytEmbed(ext.youtubeId, true)}
            title=""
            tabIndex={-1}
            aria-hidden="true"
            allow="autoplay; encrypted-media"
            onLoad={() => setTimeout(() => setShown(true), 600)}
          />
        )}
      </div>
      <div className="card-body">
        <H>
          {ext.logo && (ext.images[0] || ext.youtubeId) && <img className="mini-logo" src={ext.logo} alt="" width="24" height="24" loading="lazy" referrerPolicy="no-referrer" />}
          <Link to={`/extensions/${ext.slug}`} prefetch="intent">
            {ext.title}
          </Link>
        </H>
        <p>{ext.summary}</p>
        <div className="meta">
          {!ext.builtin && (
            <span title={`${ext.downloads} downloads`}>
              <Icon name="download" size={15} />
              {count(ext.downloads)}
              <span className="sr">downloads</span>
            </span>
          )}
          <span title={`${ext.likes} likes`}>
            <Icon name="heart" size={15} />
            {count(ext.likes)}
            <span className="sr">likes</span>
          </span>
          {ext.version && <span>v{ext.version}</span>}
          {ext.author && <span>by {ext.author}</span>}
        </div>
      </div>
    </article>
  );
}
