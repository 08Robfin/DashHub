// Jeu d'icônes de DashHub: tracé au trait, grille 24, épaisseur 1,75, extrémités rondes.

export const ICONS: Record<string, string> = {
  home: "M4 11l8-7 8 7M6 10v9h4v-5h4v5h4v-9",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6",
  "mic-wave": "M12 4a2.5 2.5 0 0 0-2.5 2.5v4a2.5 2.5 0 0 0 5 0v-4A2.5 2.5 0 0 0 12 4zM7.5 11a4.5 4.5 0 0 0 9 0M12 15.5V19M9.5 19h5M4 8.5a6 6 0 0 0 0 5M20 8.5a6 6 0 0 1 0 5",
  "mic-off": "M9 9v2a3 3 0 0 0 4.6 2.5M15 10.5V6a3 3 0 0 0-5.7-1.3M6 11a6 6 0 0 0 9.3 5M18 11a6 6 0 0 1-.4 2.1M12 17v4M9 21h6M4 4l16 16",
  headphones: "M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z",
  "headphones-off": "M5.6 7.2A8 8 0 0 0 4 12v2M8.6 4.7A8 8 0 0 1 20 12v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v2.5M17 20h2a1 1 0 0 0 1-1M4 4l16 16",
  volume: "M4 10v4h3l5 4V6l-5 4zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11",
  "volume-off": "M4 10v4h3l5 4V6l-5 4zM16 9.5l5 5M21 9.5l-5 5",
  play: "M8 5l11 7-11 7z",
  pause: "M8 5v14M16 5v14",
  next: "M5 5l10 7-10 7zM19 5v14",
  prev: "M19 5L9 12l10 7zM5 5v14",
  music: "M9 18V6l10-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  gamepad: "M7 8h10a4 4 0 0 1 4 4.5l-.6 3.6a2.4 2.4 0 0 1-4.2 1.1L14.5 15h-5l-1.7 2.2a2.4 2.4 0 0 1-4.2-1.1L3 12.5A4 4 0 0 1 7 8zM8 10.5v3M6.5 12h3M15.5 11.2h.01M17.5 12.8h.01",
  chat: "M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
  discord: "M7.5 6.5c3-1 6-1 9 0 1.8 2.6 2.7 5.6 2.5 9-1.3 1-2.6 1.6-4 2l-1-1.8M7.5 6.5c-1.8 2.6-2.7 5.6-2.5 9 1.3 1 2.6 1.6 4 2l1-1.8M8 15.7c2.6 1 5.4 1 8 0M9.6 12.6h.01M14.4 12.6h.01",
  "phone-off": "M3 14c5-5 13-5 18 0l-2 2.5-3.5-1.5v-2.4a9.5 9.5 0 0 0-7 0V15L5 16.5zM8 20h8",
  lock: "M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3",
  sliders: "M6 4v6M6 14v6M12 4v2M12 10v10M18 4v9M18 17v3M4 12h4M10 8h4M16 15h4",
  plug: "M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5",
  bell: "M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0",
  clock: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2",
  cpu: "M7 7h10v10H7zM10 10h4v4h-4zM9 4v3M15 4v3M9 17v3M15 17v3M4 9h3M4 15h3M17 9h3M17 15h3",
  monitor: "M4 5h16v11H4zM9 20h6M12 16v4",
  app: "M5 5h6v6H5zM13 5h6v6h-6zM5 13h6v6H5zM16 13v6M13 16h6",
  folder: "M4 7a1 1 0 0 1 1-1h4l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z",
  terminal: "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4",
  keyboard: "M3 7h18v10H3zM7 10.5h.01M10.3 10.5h.01M13.7 10.5h.01M17 10.5h.01M8 14h8",
  mouse: "M12 3a5 5 0 0 0-5 5v8a5 5 0 0 0 10 0V8a5 5 0 0 0-5-5zM12 7v3",
  globe: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c2.5 2.5 2.5 13.5 0 16M12 4c-2.5 2.5-2.5 13.5 0 16",
  moon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z",
  sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4",
  cloud: "M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 18z",
  "cloud-sun": "M8 19a3.5 3.5 0 0 1-.4-7 5 5 0 0 1 9.5 1.3A3 3 0 0 1 16.5 19zM13 6.5a3 3 0 0 1 5 2.8M15.5 3v1M20 5l-.8.8M21.5 9.5h-1",
  rain: "M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 15zM8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5",
  snow: "M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 15zM8 19h.01M12 20h.01M16 19h.01",
  fog: "M7 13a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.2A3.5 3.5 0 0 1 17 13zM5 17h14M7 20h10",
  bolt: "M13 3L5 13h6l-1 8 8-10h-6z",
  drop: "M12 4c3 4 5.5 6.8 5.5 9.5a5.5 5.5 0 0 1-11 0C6.5 10.8 9 8 12 4z",
  branch: "M6 4v16M6 9c6 0 12 0 12 6v5M15.5 17.5L18 20l2.5-2.5",
  layers: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4",
  type: "M5 6h14M12 6v13M9 19h6",
  puzzle: "M4 8h4a2 2 0 1 1 4 0h4v4a2 2 0 1 0 0 4v4H4z",
  star: "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z",
  heart: "M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z",
  power: "M12 4v8M7.5 7a7 7 0 1 0 9 0",
  camera: "M4 8h3l1.5-2h7L17 8h3v11H4zM12 11a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  video: "M4 7h11v10H4zM15 10.5l5-3v9l-5-3",
  record: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  broadcast: "M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zM8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M6 6a8.5 8.5 0 0 0 0 12M18 6a8.5 8.5 0 0 1 0 12",
  user: "M12 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 20a7 7 0 0 1 14 0",
  bot: "M7 9h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2zM12 5v4M9.5 13.5h.01M14.5 13.5h.01M10 16.5h4",
  battery: "M3 8h16v8H3zM21 11v2M6 11v2M9 11v2",
  settings: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
  alert: "M12 4l9 16H3zM12 10v4M12 17h.01",
  image: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  trash: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6",
  copy: "M9 9h10v11H9zM5 15V4h10",
  "chevron-up": "M6 15l6-6 6 6",
  "chevron-down": "M6 9l6 6 6-6",
  "chevron-left": "M15 6l-6 6 6 6",
  "chevron-right": "M9 6l6 6-6 6",
};

/** name: une icône du jeu, ou "img:fichier" pour une image déposée par l'utilisateur. */
export function Icon({ name, size = 24 }: { name?: string; size?: number }) {
  if (name?.startsWith("img:")) {
    return <img class="icon-img" src={`/icons/${encodeURIComponent(name.slice(4))}`} width={size} height={size} alt="" />;
  }
  return (
    <svg class="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
      stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={ICONS[name ?? ""] ?? ICONS.grid} />
    </svg>
  );
}
