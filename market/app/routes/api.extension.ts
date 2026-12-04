import { installInfo, json } from "../../server/api";
import { VERSION } from "../../server/compat";
import type { Route } from "./+types/api.extension";

export async function loader({ params, request }: Route.LoaderArgs) {
  const v = new URL(request.url).searchParams.get("dashhub");
  const info = await installInfo(params.slug, v && VERSION.test(v) ? v.replace(/^v/, "") : null);
  return info ? json(info) : json({ error: "not_found" }, { status: 404 });
}
