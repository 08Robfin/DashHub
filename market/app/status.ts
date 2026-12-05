export type Status = "pending" | "changes" | "published" | "hidden" | "rejected";

export const STATUS: Record<Status, string> = {
	pending: "Waiting for review",
	changes: "Changes requested",
	published: "Published",
	hidden: "Hidden",
	rejected: "Refused",
};

export const LEVELS = { info: "Information", warning: "Warning", danger: "Important" } as const;
export type Level = keyof typeof LEVELS;

/** What each audit action reads as: "<who> <verb> <target>". */
export const ACTIONS: Record<string, string> = {
	submit: "submitted",
	resubmit: "sent back for review",
	edit: "edited the listing of",
	approve: "published",
	changes: "asked for changes on",
	reject: "refused",
	hide: "hid",
	unhide: "made visible again",
	message: "wrote to the author of",
	note: "left an internal note on",
	lock: "locked",
	unlock: "unlocked",
	block: "paused downloads of",
	unblock: "resumed downloads of",
	notice: "set a notice on",
	"clear-notice": "removed the notice from",
	sync: "checked the tags of",
	delete: "deleted",
	role: "changed the role of",
	verify: "verified",
	unverify: "removed the verified badge of",
	ban: "suspended",
	unban: "lifted the suspension of",
	"sign-out": "signed out",
	rename: "renamed",
	"delete-comment": "deleted a comment by",
	error: "hit a server error while saving",
};
