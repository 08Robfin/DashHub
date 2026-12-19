export type Grouped<P> = { id: string; head: P; members: P[] };

/** Extensions that share a category show as one entry, named after the one whose id is the category and listing it first.
 * A category whose namesake is not in the list is not merged: each of its extensions keeps its own entry. */
export function groupByCategory<P extends { id: string; category?: string }>(list: P[]): Grouped<P>[] {
	const heads = new Set(list.filter((p) => (p.category ?? p.id) === p.id).map((p) => p.id));
	const groups = new Map<string, Grouped<P>>();
	for (const p of list) {
		const id = p.category && heads.has(p.category) ? p.category : p.id;
		const group = groups.get(id);
		if (!group) groups.set(id, { id, head: p, members: [p] });
		else if (p.id === id) Object.assign(group, { head: p, members: [p, ...group.members] });
		else group.members.push(p);
	}
	return [...groups.values()];
}
