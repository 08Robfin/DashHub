// Génère web/src/core/remix.ts: le tracé Remix Icon de chaque icône de DashHub.
// À relancer après avoir changé la table NAMES: node scripts/icons.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// nom DashHub -> nom Remix Icon (https://remixicon.com). Les noms DashHub restent ceux que les pages enregistrées utilisent.
const NAMES = {
  home: "home-line", grid: "layout-grid-line", mic: "mic-line", "mic-wave": "voiceprint-line", "mic-off": "mic-off-line",
  headphones: "headphone-line", "headphones-off": "volume-mute-line", volume: "volume-up-line", "volume-off": "volume-mute-line",
  play: "play-fill", pause: "pause-fill", next: "skip-forward-line", prev: "skip-back-line", music: "music-2-line",
  gamepad: "gamepad-line", chat: "chat-1-line", discord: "discord-line", "phone-off": "phone-line", lock: "lock-line",
  sliders: "equalizer-line", plug: "plug-line", bell: "notification-3-line", clock: "time-line", cpu: "cpu-line",
  monitor: "computer-line", memory: "ram-line", disk: "hard-drive-2-line", app: "apps-2-line", folder: "folder-line",
  terminal: "terminal-box-line", keyboard: "keyboard-line", mouse: "mouse-line", globe: "global-line", moon: "moon-line",
  sun: "sun-line", cloud: "cloud-line", "cloud-sun": "sun-cloudy-line", rain: "rainy-line", snow: "snowy-line", fog: "foggy-line",
  bolt: "flashlight-line", drop: "drop-line", branch: "git-branch-line", grip: "draggable", repeat: "repeat-line",
  variable: "braces-line", note: "sticky-note-line", layers: "stack-line", type: "font-size", puzzle: "puzzle-line",
  star: "star-line", heart: "heart-line", power: "shut-down-line", camera: "camera-line", video: "video-line",
  record: "record-circle-line", broadcast: "broadcast-line", user: "user-line", bot: "robot-2-line", battery: "battery-2-line",
  settings: "settings-3-line", alert: "alert-line", image: "image-line", plus: "add-line", minus: "subtract-line", x: "close-line",
  check: "check-line", trash: "delete-bin-line", copy: "file-copy-line",
  "chevron-up": "arrow-up-s-line", "chevron-down": "arrow-down-s-line", "chevron-left": "arrow-left-s-line", "chevron-right": "arrow-right-s-line",
  // ajouts pour les batteries, le réseau et les lecteurs
  bluetooth: "bluetooth-line", "battery-charging": "battery-2-charge-line", "battery-low": "battery-low-line",
  download: "download-2-line", upload: "upload-2-line", shuffle: "shuffle-line", wifi: "wifi-line", speed: "speed-line",
};

const root = join(import.meta.dirname, "..", "node_modules", "remixicon", "icons");
const files = new Map();
for (const dir of readdirSync(root)) for (const f of readdirSync(join(root, dir))) files.set(f.replace(/\.svg$/, ""), join(root, dir, f));

const out = {};
for (const [ours, remix] of Object.entries(NAMES)) {
  const file = files.get(remix);
  if (!file) throw new Error(`Remix Icon n'a pas « ${remix} » (pour ${ours})`);
  out[ours] = [...readFileSync(file, "utf8").matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join("");
}

const lines = Object.entries(out).map(([k, d]) => `  ${/^[a-z]+$/.test(k) ? k : `"${k}"`}: "${d}",`);
writeFileSync(
  join(import.meta.dirname, "..", "src", "core", "remix.ts"),
  `// Généré par scripts/icons.mjs à partir de Remix Icon 4 (Apache 2.0, remixicon.com). Ne pas modifier à la main.\n\nexport const REMIX: Record<string, string> = {\n${lines.join("\n")}\n};\n`,
);
console.log(`${lines.length} icônes écrites`);
