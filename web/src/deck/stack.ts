export type Box = { x: number; y: number; w: number; h: number };

/** Half-button columns of a page on a narrow upright screen: four buttons across. */
export const STACK_COLS = 8;

/** The widgets of a page in reading order, packed into a few columns for a phone held upright. Nothing gets narrower or lower than one button. */
export function stack<T extends Box & { id: string }>(widgets: T[], cols = STACK_COLS): Map<string, Box> {
  const boxes = new Map<string, Box>();
  const taken: boolean[][] = [];
  const free = (x: number, y: number, w: number, h: number) => {
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) if (taken[r]?.[c]) return false;
    return true;
  };
  for (const it of [...widgets].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const w = Math.min(cols, Math.max(2, it.w)), h = Math.max(2, it.h);
    let x = 0, y = 0;
    while (!free(x, y, w, h)) if (++x + w > cols) { x = 0; y++; }
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) (taken[r] ??= [])[c] = true;
    boxes.set(it.id, { x, y, w, h });
  }
  // A widget with nothing to its right takes the rest of the row, so no page ends up ragged.
  for (const b of boxes.values()) {
    while (b.x + b.w < cols && free(b.x + b.w, b.y, 1, b.h)) {
      for (let r = b.y; r < b.y + b.h; r++) taken[r][b.x + b.w] = true;
      b.w++;
    }
  }
  return boxes;
}
