import { useRef, useState } from "react";
import { Icon } from "./Icon";
import { ytEmbed, ytThumb } from "./ExtensionCard";

type Item = { kind: "video"; id: string } | { kind: "image"; src: string };

export function Gallery({ title, youtubeId, images }: { title: string; youtubeId: string | null; images: string[] }) {
  const items: Item[] = [...(youtubeId ? [{ kind: "video" as const, id: youtubeId }] : []), ...images.map((src) => ({ kind: "image" as const, src }))];
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const box = useRef<HTMLDialogElement>(null);
  if (!items.length) return null;
  const item = items[index];
  const pick = (i: number) => {
    setIndex(i);
    setPlaying(false);
  };

  return (
    <div className="gallery">
      <div className="stage-view">
        {item.kind === "video" ? (
          playing ? (
            <iframe src={ytEmbed(item.id)} title={`${title}, video`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          ) : (
            <button type="button" className="play" onClick={() => setPlaying(true)} data-track="video_play">
              <img src={ytThumb(item.id)} alt="" referrerPolicy="no-referrer" />
              <span>
                <Icon name="play" />
                Play the video
              </span>
            </button>
          )
        ) : (
          <button type="button" className="play" onClick={() => box.current?.showModal()} aria-label="Open the picture full size">
            <img src={item.src} alt={`${title}, picture ${index + (youtubeId ? 0 : 1)}`} referrerPolicy="no-referrer" style={{ objectFit: "contain", filter: "brightness(0.92)" }} />
          </button>
        )}
      </div>
      {items.length > 1 && (
        <div className="thumbs" role="group" aria-label="Pictures and video">
          {items.map((it, i) => (
            <button key={i} type="button" aria-pressed={i === index} onClick={() => pick(i)} aria-label={it.kind === "video" ? "Video" : `Picture ${i + (youtubeId ? 0 : 1)}`}>
              <img src={it.kind === "video" ? ytThumb(it.id) : it.src} alt="" loading="lazy" referrerPolicy="no-referrer" />
              {it.kind === "video" && <Icon name="play" size={24} />}
            </button>
          ))}
        </div>
      )}
      {item.kind === "image" && (
        <dialog ref={box} className="lightbox" aria-label={title} onClick={(e) => e.target === box.current && box.current.close()}>
          <img src={item.src} alt="" referrerPolicy="no-referrer" />
          <form method="dialog">
            <button className="btn" aria-label="Close">
              <Icon name="close" />
            </button>
          </form>
        </dialog>
      )}
    </div>
  );
}
