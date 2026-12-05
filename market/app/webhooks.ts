// Shared by the pages and the server, so it holds no server code.
export const HOOKS = {
	extensions: { label: "New extensions", hint: "Posted when a moderator publishes an extension for the first time." },
	profiles: { label: "New profiles", hint: "Posted when someone shares a profile. Profiles go live without a review." },
	changelogs: { label: "Changelogs", hint: "Posted only when you send a release from the Changelogs page." },
} as const;
export type Hook = keyof typeof HOOKS;
