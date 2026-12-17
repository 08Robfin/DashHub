import preact from "@preact/preset-vite";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import { DERIVED, plain } from "./src/core/oklch";

// Chromium 106, the WebView frozen on Android 6, has neither color-mix() nor relative colours, and Lightning CSS cannot lower one built on a var().
const oldColors = {
  postcssPlugin: "old-colors",
  Once(root: any, { AtRule }: any) {
    root.walkRules((rule: any) => {
      if (rule.parent?.type === "atrule" && /keyframes$/.test(rule.parent.name)) return;
      const groups = new Map<string, any[]>();
      rule.each((decl: any) => {
        if (decl.type !== "decl" || !decl.value.includes("var(") || !decl.value.match(DERIVED)) return;
        const test = /[a-z]+\(\s*from\s/.test(decl.value) ? "not (color: oklch(from red l c h))" : "not (color: color-mix(in srgb, red, red))";
        groups.set(test, [...(groups.get(test) ?? []), decl.clone({ value: plain(decl.value) })]);
      });
      for (const [params, decls] of [...groups].reverse()) rule.after(new AtRule({ name: "supports", params, nodes: [rule.clone({ nodes: decls })] }));
    });
  },
};

export default defineConfig({
  plugins: [preact()],
  css: { postcss: { plugins: [oldColors] } },
  build: {
    target: "chrome106",
    rollupOptions: { input: { index: resolve(import.meta.dirname, "index.html"), edit: resolve(import.meta.dirname, "edit.html"), setup: resolve(import.meta.dirname, "setup.html") } },
  },
  server: { proxy: { "/api": "http://127.0.0.1:47615", "/ext": "http://127.0.0.1:47615", "/p": "http://127.0.0.1:47615", "/icons": "http://127.0.0.1:47615", "/photos": "http://127.0.0.1:47615" } },
});
