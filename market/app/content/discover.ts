export const NEST_GUIDE = {
	path: "/guides/google-nest-hub-dashboard",
	title: "Turn a Google Nest Hub into a PC control panel",
	description: "Give your Google Nest Hub a new job. Cast a dashboard for OBS, Discord and music from your PC, without a jailbreak, custom firmware or developer mode.",
	linkText: "Google Nest Hub dashboard guide",
} as const;

export const COMPARISONS = [
	{
		slug: "stream-deck",
		path: "/compare/stream-deck",
		name: "Stream Deck",
		title: "A free Stream Deck alternative for the screen you own",
		description: "Compare DashHub with Elgato Stream Deck and Stream Deck Mobile. Turn an old tablet, phone or Google Nest Hub into a PC control deck with keys and live widgets.",
		intro: "If you want a control deck beside your keyboard, start with the screen that’s already there. DashHub puts OBS scene buttons, audio sliders and live status on a tablet, phone or Google Nest Hub.",
		scenario: "At a streaming desk",
		example: "Put your OBS scenes and mic control on one page. Leave room for dropped frames and an audio meter so you can check the stream without switching windows.",
		image: { src: "/shots/obs.jpg", alt: "An OBS dashboard in DashHub with scenes, audio levels and stream stats", caption: "An OBS layout in DashHub." },
		rows: [
			{ topic: "Use the screen you have", dashhub: "Open the deck in a browser on a phone or tablet, or cast it to a Nest Hub. No separate mobile app is required.", other: "Elgato offers physical Stream Deck hardware and a Mobile app for iOS and Android." },
			{ topic: "Make room for live widgets", dashhub: "Lay out keys, sliders and live widgets at different sizes on the same page.", other: "Physical models give you dedicated keys you can find by touch. Stream Deck Mobile offers on-screen keys." },
			{ topic: "Start free", dashhub: "DashHub is free and open source. Use the editor to set up your own layouts.", other: "Stream Deck Mobile includes six free keys. Elgato offers more keys with a paid upgrade." },
		],
		source: { href: "https://www.elgato.com/us/en/s/stream-deck-mobile", label: "Elgato’s Stream Deck Mobile page" },
	},
	{
		slug: "macro-deck",
		path: "/compare/macro-deck",
		name: "Macro Deck",
		title: "A Macro Deck alternative for Google Nest Hub and tablets",
		description: "Compare DashHub and Macro Deck for a PC control deck. See how Google Cast, browser screens, live widgets and flexible layouts fit your desk.",
		intro: "Looking for a Macro Deck alternative because you have a Google Nest Hub on your desk? DashHub can cast its deck straight from the PC. You can also pull up the deck in a browser on a spare phone or tablet.",
		scenario: "A dashboard you can glance at",
		example: "Keep your Discord voice channel and who’s talking in view while you work. Add the buttons you use most, then put music or stream controls on a page of their own.",
		image: { src: "/shots/discord.jpg", alt: "DashHub’s Discord dashboard showing voice controls and channel activity", caption: "A Discord layout in DashHub." },
		rows: [
			{ topic: "Connecting a screen", dashhub: "Choose your Nest Hub in setup to send the deck over Google Cast, or open the deck in a browser on the local network.", other: "Macro Deck documents a built-in browser client and an optional Companion app." },
			{ topic: "Build a page around what you watch", dashhub: "Give a voice channel, audio mix or music player more room, then put your keys next to it.", other: "Macro Deck also lets you build a customizable deck and add integrations. Browser access isn’t unique to DashHub." },
			{ topic: "Keep using the device you own", dashhub: "DashHub and its browser controls are free and open source. There’s no DashHub account to create.", other: "Macro Deck and its browser client are free and open source too. Its Companion app is optional." },
		],
		source: { href: "https://docs.macro-deck.app/guide/companion-app/", label: "Macro Deck’s Companion documentation" },
	},
] as const;

export type Comparison = (typeof COMPARISONS)[number];

export function findComparison(slug: string | undefined) {
	return COMPARISONS.find((comparison) => comparison.slug === slug);
}

export const DISCOVERY_PATHS = [NEST_GUIDE.path, ...COMPARISONS.map(({ path }) => path)];
