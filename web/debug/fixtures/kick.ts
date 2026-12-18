import type { MakeFixture } from "../fixture";

const make: MakeFixture = (T) => {
	const live = { connected: true, live: true, viewers: 1243, title: "Building a dashboard live", category: "Software and Game Development", started: T - 5400, uptime: "1:30", subscribers: 318, events: true };
	const ev = (id: string, icon: string, title: string, body: string, ago: number) => ({ id, icon, title, body, time: T - ago });
	const feed = [
		ev("k1", "user-add", "Nova followed", "", 3000), ev("k2", "star", "Birch subscribed for 3 months", "", 2400),
		ev("k3", "gift", "Cedar gifted 5 subs", "", 1500), ev("k4", "coin", "Dahlia sent 500 kicks", "Great stream, keep going!", 600),
		ev("k5", "broadcast", "You're live", "", 300),
	];
	const chat = Array.from({ length: 12 }, (_, i) => ({
		id: `m${i}`, name: ["Nova", "Birch", "Cedar", "Dahlia"][i % 4], color: ["#53FC18", "#FF6B6B", "#4DABF7", ""][i % 4],
		text: ["Hello everyone", "That looks great", "How long have you been working on this?", "LOL", "Can you show the settings page again?", "Nice one"][i % 6],
	}));
	const longFeed = Array.from({ length: 36 }, (_, i) =>
		ev(`lk${i}`, ["user-add", "star", "gift", "coin"][i % 4], i === 0 ? "A viewer with an extremely long username followed and this title goes past sixty characters" : `Viewer${i} did something`,
			i % 2 ? "A kicks message that is long enough to wrap over several lines inside the feed row of the events widget." : "", i * 120));
	const longChat = Array.from({ length: 40 }, (_, i) => ({
		id: `lm${i}`, name: i === 0 ? "AUserWithAnExtremelyLongUsernameThatGoesOnAndOn" : `viewer_${i}`, color: i % 2 ? "#53FC18" : "",
		text: i === 1 ? "Pneumonoultramicroscopicsilicovolcanoconiosis_unbroken_word_in_a_chat_message_that_never_stops" : "A chat message that is quite long and should wrap onto several lines in the chat widget without any trouble at all. ".repeat(2),
	}));
	return {
		state: { kick: live, kick_feed: feed, kick_chat: chat },
		long: { kick: { ...live, viewers: 9876543, title: "A stream title that is extremely long and goes past sixty characters in total", subscribers: 123456 }, kick_feed: longFeed, kick_chat: longChat },
		empty: { kick: { connected: false, live: null, viewers: null, title: null, category: null, started: null, uptime: null, subscribers: null, events: false }, kick_feed: [], kick_chat: [] },
		routes: {},
		widgets: { "kick.events": {}, "kick.chat": {} },
	};
};
export default make;
