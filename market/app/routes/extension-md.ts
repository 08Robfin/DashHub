import { extensionMarkdown } from "../../server/seo";
import type { Route } from "./+types/extension-md";

export async function loader({ params }: Route.LoaderArgs) {
  const res = await extensionMarkdown(params.slug);
  if (!res) throw new Response("Not found", { status: 404 });
  return res;
}
