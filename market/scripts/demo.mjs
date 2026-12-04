// Builds the live Hub and editor demos from web/ and copies them to public/demo, where the landing page embeds them.
import { execSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";

const site = new URL("../../site/dist/", import.meta.url);
const out = new URL("../public/demo/", import.meta.url);
execSync("pnpm site", { cwd: new URL("../../web/", import.meta.url), stdio: "inherit" });
rmSync(out, { recursive: true, force: true });
for (const item of ["assets", "media", "hub.html", "editor.html"]) cpSync(new URL(item, site), new URL(item, out), { recursive: true });
