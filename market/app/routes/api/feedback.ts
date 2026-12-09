import { limited, tooMany } from "../../../server/cache";
import { feedbackMessage, parseFeedback } from "../../../server/discord-message";
import { getHooks, post } from "../../../server/webhooks";
import type { Route } from "./+types/feedback";

const DAY = 86_400_000;
const PER_ADDRESS = 3;
const EVERYONE = 200;

const reply = (status: number, error?: string) => Response.json(error ? { error } : { ok: true }, { status, headers: { "cache-control": "no-store" } });

// shortcut: the cap for everyone lives in memory, so a restart resets it. Move it to the database if the site runs on more than one instance.
const today = { at: 0, n: 0 };

export async function action({ request }: Route.ActionArgs) {
	if (request.method !== "POST") return reply(405, "method");
	// The app posts from the PC, never from a page: a browser that sends an origin is some other site using its visitors.
	if (request.headers.get("origin")) return reply(403, "forbidden");
	if (Number(request.headers.get("content-length") ?? 0) > 16 * 1024) return reply(413, "too_large");
	if (limited(request, "feedback", PER_ADDRESS, DAY)) return tooMany();
	const feedback = parseFeedback(await request.json().catch(() => null));
	if (!feedback) return reply(400, "invalid");
	const now = Date.now();
	if (now - today.at > DAY) Object.assign(today, { at: now, n: 0 });
	if (++today.n > EVERYONE) return tooMany();
	const url = (await getHooks()).feedback;
	if (!url) return reply(503, "closed");
	try {
		await post(url, feedbackMessage(feedback));
	} catch (e) {
		console.error("Feedback webhook failed:", (e as Error).message);
		return reply(502, "not_sent");
	}
	return reply(200);
}
