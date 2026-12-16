const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

function edits(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

function hit(token: string, word: string) {
  if (word.startsWith(token)) return 3;
  // Short words only match the start of a word: "son" would otherwise find "maison" and "port" would find "sort".
  if (token.length >= 4 && word.includes(token)) return 2;
  const slack = token.length >= 8 ? 2 : token.length >= 5 ? 1 : 0;
  return slack && [-1, 0, 1].some((d) => edits(token, word.slice(0, token.length + d)) <= slack) ? 1 : 0;
}

/** How well every word of the query is found in the text, typos and missing accents included. 0 when one word is not found. */
export function fuzzy(query: string, text: string) {
  const pool = words(text);
  let total = 0;
  for (const token of words(query)) {
    const best = Math.max(0, ...pool.map((w) => hit(token, w)));
    if (!best) return 0;
    total += best;
  }
  return total;
}
