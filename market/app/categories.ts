// Shared by the pages and the server, so it holds no server code.
export const CATEGORIES = [
  { id: "streaming", name: "Streaming" },
  { id: "music", name: "Music and media" },
  { id: "chat", name: "Chat and voice" },
  { id: "smart-home", name: "Smart home and lights" },
  { id: "ai", name: "AI agents" },
  { id: "system", name: "System and tools" },
  { id: "games", name: "Games" },
  { id: "productivity", name: "Productivity" },
  { id: "other", name: "Other" },
] as const;

export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? "Other";

export const SORTS = { downloads: "Most downloaded", likes: "Most liked", updated: "Recently updated", new: "Newest" } as const;
export type Sort = keyof typeof SORTS;
