// The public site (GitHub Pages): a landing page plus the real Hub and editor on demo data. `pnpm site` builds it into site/dist.
import preact from "@preact/preset-vite";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const site = resolve(import.meta.dirname, "../site");

export default defineConfig({
  root: site,
  base: "./",
  plugins: [
    preact(),
    // site/ sits outside web/, so its bare preact imports are resolved as if they came from web/.
    {
      name: "web-deps",
      enforce: "pre",
      resolveId(id, importer, opts) {
        if (!/^preact(\/|$)/.test(id) || importer?.startsWith(import.meta.dirname)) return null;
        return this.resolve(id, resolve(import.meta.dirname, "index.html"), { ...opts, skipSelf: true });
      },
    },
  ],
  build: {
    target: "es2022",
    outDir: resolve(site, "dist"),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(site, "index.html"), editor: resolve(site, "editor.html"), hub: resolve(site, "hub.html") } },
  },
  server: { fs: { allow: [resolve(import.meta.dirname, "..")] } },
});
