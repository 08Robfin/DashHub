import preact from "@preact/preset-vite";
import { resolve } from "node:path";
import { defineConfig } from "vite";

// Deux pages: l'écran du Hub (index.html) et l'éditeur (edit.html). Le serveur Python sert web/dist.
export default defineConfig({
  plugins: [preact()],
  build: {
    target: "chrome120",
    rollupOptions: { input: { index: resolve(import.meta.dirname, "index.html"), edit: resolve(import.meta.dirname, "edit.html"), setup: resolve(import.meta.dirname, "setup.html") } },
  },
  server: { proxy: { "/api": "http://127.0.0.1:47615", "/ext": "http://127.0.0.1:47615", "/p": "http://127.0.0.1:47615", "/icons": "http://127.0.0.1:47615" } },
});
