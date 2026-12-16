const lower = (s: string) => s.normalize("NFC").toLowerCase();
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const words = (s: string) => lower(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((raw) => ({ raw, bare: fold(raw) }));
type Word = ReturnType<typeof words>[number];

function edits(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// 1 or 2 letters only find that very word, accents included ("dé" is not "de"), 3 and 4 letters the start of a word, typos from 5 letters.
function hit(token: Word, word: Word, typos: boolean) {
  const t = token.bare, w = word.bare;
  if (t.length <= 2) return token.raw === word.raw ? 3 : 0;
  if (w === t) return 5;
  if (w.startsWith(t)) return 3;
  if (t.length < 5) return 0;
  if (w.includes(t)) return 2;
  const slack = typos ? (t.length >= 8 ? 2 : 1) : 0;
  return slack && [-1, 0, 1].some((d) => edits(t, w.slice(0, t.length + d)) <= slack) ? 1 : 0;
}

/** How well every word of the query is found in the text, typos and missing accents included. 0 when one word is not found. */
export function fuzzy(query: string, text: string, typos = true) {
  const pool = words(text);
  let total = 0;
  for (const token of words(query)) {
    const best = Math.max(0, ...pool.map((w) => hit(token, w, typos)));
    if (!best) return 0;
    total += best;
  }
  return total;
}

/** Items found for the query, best first. A typo match only shows when nothing matches as typed, so "ville" finds the city and not "veille". Turned-off items come after the others of the same relevance, and a word nothing has is dropped when it would leave no result ("changer la ville"). */
export function rank<T extends { text: string; name: string; off?: boolean }>(query: string, items: T[]): (T & { score: number })[] {
  const run = (q: string) => {
    const found = items.map((x) => ({ ...x, score: fuzzy(q, x.text) + (fuzzy(q, x.name) ? 1 : 0), typed: fuzzy(q, x.text, false) > 0 }))
      .filter((x) => x.score > 0);
    const typed = found.some((x) => x.typed);
    return found.filter((x) => x.typed || !typed).map((x) => ({ ...x, score: x.score - (x.off ? 0.5 : 0) })).sort((a, b) => b.score - a.score);
  };
  const out = run(query);
  if (out.length) return out;
  const all = words(query).map((w) => w.raw);
  const kept = all.filter((w) => w.length >= 3 && items.some((x) => fuzzy(w, x.text)));
  return kept.length && kept.length < all.length ? run(kept.join(" ")) : out;
}
