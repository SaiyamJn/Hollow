// A notebook laid out as a cabinet: every section is a niche, and its pages are
// blocks standing in it. The same notebook always gives the same cabinet, so
// pages stay where people remember them.

/** Room for one page and its title. */
export const CELL = { w: 1.35, h: 1.16 };
/** From the outside of a niche to its first cell. */
const EDGE = 0.42;
const GAP = 0.3;
/** Room above each niche for its name. */
const TITLE = 0.56;

export interface Niche {
  /** Centre. */
  x: number;
  y: number;
  w: number;
  h: number;
  cols: number;
}

const width = (cols: number) => cols * CELL.w + EDGE * 2;
const height = (rows: number) => rows * CELL.h + EDGE * 2;
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

export interface Cabinet {
  niches: Niche[];
  width: number;
  height: number;
}

/** Niches side by side, in the order of the sidebar, on shelves at most `limit` wide. */
function shelves(counts: number[], limit: number): Cabinet {
  const wanted = counts.map((n) => Math.max(2, Math.ceil(Math.sqrt(n * 1.25))));
  const rows: number[][] = [];
  let used = Infinity;
  counts.forEach((_, i) => {
    const w = width(wanted[i]);
    if (used + w > limit + 1e-6) {
      rows.push([]);
      used = 0;
    }
    rows.at(-1)!.push(i);
    used += w + GAP;
  });
  const rowWidth = (row: number[]) => sum(row.map((i) => width(wanted[i]))) + GAP * (row.length - 1);
  const full = Math.max(...rows.map(rowWidth));

  // Niches on a shelf share its height and fill its width, so the edges line up.
  const niches: Niche[] = [];
  let y = 0;
  for (const row of rows) {
    const extra = (full - rowWidth(row)) / row.length;
    const sizes = row.map((i) => {
      const w = width(wanted[i]) + extra;
      const cols = Math.floor((w - EDGE * 2 + 1e-6) / CELL.w);
      return { w, cols, rows: Math.max(1, Math.ceil(counts[i] / cols)) };
    });
    const h = height(Math.max(...sizes.map((s) => s.rows)));
    y -= TITLE;
    let x = -full / 2;
    row.forEach((i, k) => {
      const { w, cols } = sizes[k];
      niches[i] = { x: x + w / 2, y: y - h / 2, w, h, cols };
      x += w + GAP;
    });
    y -= h + GAP;
  }
  const total = -y - GAP;
  for (const niche of niches) niche.y += total / 2;
  return { niches, width: full, height: total };
}

/** `counts` is how many pages each section has, `aspect` the shape of the screen to fill. */
export function arrange(counts: number[], aspect: number): Cabinet {
  const all = counts.reduce((w, n) => w + width(Math.max(2, Math.ceil(Math.sqrt(n * 1.25)))) + GAP, 0);
  const fits = (c: Cabinet) => Math.min(aspect / c.width, 1 / c.height);
  return Array.from({ length: 40 }, (_, i) => shelves(counts, (all * (i + 1)) / 40)).reduce((best, next) =>
    fits(next) > fits(best) + 1e-6 ? next : best
  );
}

/** Where a page stands. */
export function spot(niche: Niche, index: number): [x: number, y: number] {
  const col = index % niche.cols;
  const row = Math.floor(index / niche.cols);
  return [niche.x - niche.w / 2 + EDGE + (col + 0.5) * CELL.w, niche.y + niche.h / 2 - EDGE - (row + 0.5) * CELL.h];
}

/** The niche at a point, and which page's cell it is in. */
export function at(cabinet: Cabinet, x: number, y: number) {
  const section = cabinet.niches.findIndex((n) => Math.abs(x - n.x) < n.w / 2 && Math.abs(y - n.y) < n.h / 2);
  if (section < 0) return null;
  const n = cabinet.niches[section];
  const col = Math.floor((x - n.x + n.w / 2 - EDGE) / CELL.w);
  const row = Math.floor((n.y + n.h / 2 - EDGE - y) / CELL.h);
  return { section, index: col < 0 || col >= n.cols || row < 0 ? -1 : row * n.cols + col };
}
