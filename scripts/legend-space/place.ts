/**
 * Propose where a legend of a given paper size could go on a delivered sheet.
 * A coarse render only suggests empty rectangles. Each one is then checked against the true
 * extent of every shape on the page, and only a rectangle that survives is returned.
 * Nothing is drawn, moved or scored: the answer is a list of rectangles in paper millimetres.
 */
import { Resvg } from "@resvg/resvg-js";
import { type Fonts, type Page, type Point, type Role, readPage, readPaper, type Shape } from "./page.js";

/** A rectangle on paper, millimetres from the sheet's top-left corner. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface Ask {
  /** The legend's own size on paper. */
  legend: { width: number; height: number };
  /** Cells per paper millimetre in the screening render. */
  cellsPerMm: 1 | 2;
  /** Paper the printer trims or cannot reach, from each edge. */
  trimMm?: number;
  /** Clear paper kept between the legend and anything else. */
  clearMm?: number;
  /** Areas the host reserves, for example a binding strip or a stamp. */
  keepOut?: Rect[];
  /** Counted work allowed. Lower them to see the refusal; the defaults cover an A1 sheet at 1 cell per mm. */
  budget?: Partial<typeof BUDGET>;
}
export const BUDGET = { cells: 1_000_000, shapes: 50_000, texts: 2_000, proposals: 32, checks: 4_000_000 };

export type Why = Role | "trim" | "keep-out";
export interface Refusal {
  proposed: Rect;
  /** Every kind of thing in the way, each with the first line of the file that shows it. */
  because: { why: Why; line: number | null }[];
}
export type Answer =
  | { result: "not verified"; reason: string }
  | {
      result: "checked";
      unit: "mm";
      paper: { width: number; height: number };
      cells: [number, number];
      /** Verified free rectangles. Each is at least the legend's size; its own size is what fits there. */
      candidates: Rect[];
      /**
       * Blank-looking areas that something reaches into. What was in the way is then marked on the
       * grid and the rest of the area is proposed again, so a refusal here hides no place.
       */
      refused: Refusal[];
    };

const ORDER: Why[] = ["trim", "frame", "keep-out", "title block", "existing legend", "text", "pen", "fill"];
const round = (v: number) => Math.round(v * 1000) / 1000;

function gapToRect([px, py]: Point, r: Rect) {
  return Math.hypot(Math.max(r.x - px, 0, px - r.x - r.width), Math.max(r.y - py, 0, py - r.y - r.height));
}
function gapToEdge([px, py]: Point, [ax, ay]: Point, [bx, by]: Point) {
  const [dx, dy] = [bx - ax, by - ay];
  const span = dx * dx + dy * dy;
  const t = span ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / span)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
const turn = (a: Point, b: Point, c: Point) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const corners = (r: Rect): Point[] => [
  [r.x, r.y],
  [r.x + r.width, r.y],
  [r.x + r.width, r.y + r.height],
  [r.x, r.y + r.height],
];

/** The least distance from a straight edge to a rectangle; zero when they touch or cross. */
function edgeGap(a: Point, b: Point, r: Rect) {
  if (gapToRect(a, r) === 0 || gapToRect(b, r) === 0) return 0;
  const c = corners(r);
  let least = Math.min(gapToRect(a, r), gapToRect(b, r));
  for (let k = 0; k < 4; k++) {
    const [p, q] = [c[k]!, c[(k + 1) % 4]!];
    if (turn(a, b, p) !== turn(a, b, q) && turn(p, q, a) !== turn(p, q, b)) return 0;
    least = Math.min(least, gapToEdge(p, a, b));
  }
  return least;
}
function inside([px, py]: Point, ring: Point[]) {
  let odd = false;
  for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
    const [x1, y1] = ring[k]!;
    const [x2, y2] = ring[j]!;
    if (y1 > py !== y2 > py && px < ((x2 - x1) * (py - y1)) / (y2 - y1) + x1) odd = !odd;
  }
  return odd;
}

/** Does this shape reach into the rectangle? Model units throughout; `r` already includes the clear margin. */
export function reaches(s: Shape, r: Rect): boolean {
  if (s.kind === "edge") return edgeGap(s.a, s.b, r) <= s.half;
  if (s.kind === "box")
    return s.x <= r.x + r.width && r.x <= s.x + s.width && s.y <= r.y + r.height && r.y <= s.y + s.height;
  if (s.kind === "ring") {
    const near = gapToRect(s.c, r);
    if (near > s.r + s.half) return false;
    if (s.filled) return true;
    // An unfilled circle is ink only along its line: a rectangle wholly inside it touches nothing.
    return Math.max(...corners(r).map((p) => Math.hypot(p[0] - s.c[0], p[1] - s.c[1]))) >= s.r - s.half;
  }
  if (corners(r).some((p) => inside(p, s.ring)) || s.ring.some((p) => gapToRect(p, r) === 0)) return true;
  return s.ring.some((p, k) => edgeGap(p, s.ring[(k + 1) % s.ring.length]!, r) === 0);
}

export interface Screen {
  width: number;
  height: number;
  /** 1 where the render shows something other than blank paper. */
  taken: Uint8Array;
}
/**
 * Render the sheet small and mark the cells that are visibly not blank. A screen, never a verdict.
 * Blank is the sheet's own ground colour, whatever the theme painted it.
 */
export function screen(svg: string, page: Page, cellsPerMm: number, fonts: Fonts): Screen {
  const width = Math.round(page.paper.width * cellsPerMm);
  const height = Math.round(page.paper.height * cellsPerMm);
  const font = (fonts(page.characters) ?? fonts("0"))!.font;
  const [r, g, b] = page.ground;
  const background = `rgb(${r},${g},${b})`;
  const pixels = new Resvg(svg, { fitTo: { mode: "width", value: width }, background, font }).render().pixels;
  if (pixels.length !== 4 * width * height) throw new Error("the render is not the size of the grid");
  const taken = new Uint8Array(width * height);
  // Under 8 of 255 from the ground on every channel reads as blank paper.
  for (let k = 0; k < taken.length; k++) {
    const off = Math.max(
      Math.abs(pixels[4 * k]! - r),
      Math.abs(pixels[4 * k + 1]! - g),
      Math.abs(pixels[4 * k + 2]! - b),
    );
    if (off >= 8) taken[k] = 1;
  }
  return { width, height, taken };
}

/** Blank rectangles of at least `w` by `h` cells, in reading order, each widened then deepened as far as it stays blank. */
export function propose({ width, height, taken }: Screen, w: number, h: number, limit: number) {
  const sum = new Int32Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      sum[(y + 1) * (width + 1) + x + 1] =
        taken[y * width + x]! +
        sum[y * (width + 1) + x + 1]! +
        sum[(y + 1) * (width + 1) + x]! -
        sum[y * (width + 1) + x]!;
    }
  }
  const count = (x: number, y: number, x2: number, y2: number) =>
    sum[y2 * (width + 1) + x2]! - sum[y * (width + 1) + x2]! - sum[y2 * (width + 1) + x]! + sum[y * (width + 1) + x]!;
  const found: [x: number, y: number, w: number, h: number][] = [];
  const used = new Uint8Array(width * height);
  for (let y = 0; y + h <= height && found.length < limit; y++) {
    for (let x = 0; x + w <= width && found.length < limit; x++) {
      if (used[y * width + x] || count(x, y, x + w, y + h)) continue;
      if (found.some(([fx, fy, fw, fh]) => x < fx + fw && fx < x + w && y < fy + fh && fy < y + h)) continue;
      let x2 = x + w;
      while (x2 < width && !count(x2, y, x2 + 1, y + h) && !used[y * width + x2]) x2++;
      let y2 = y + h;
      while (
        y2 < height &&
        !count(x, y2, x2, y2 + 1) &&
        !found.some(([fx, fy, fw, fh]) => x < fx + fw && fx < x2 && y2 < fy + fh && fy <= y2)
      )
        y2++;
      found.push([x, y, x2 - x, y2 - y]);
      for (let v = y; v < y2; v++) used.fill(1, v * width + x, v * width + x2);
    }
  }
  return found;
}

/** The box a shape's ink cannot leave, in model units. Used only to choose which cells to try it against. */
function extentOf(s: Shape): Rect {
  if (s.kind === "box") return s;
  if (s.kind === "ring") {
    const reach = s.r + s.half;
    return { x: s.c[0] - reach, y: s.c[1] - reach, width: 2 * reach, height: 2 * reach };
  }
  const points = s.kind === "edge" ? [s.a, s.b] : s.ring;
  const pad = s.kind === "edge" ? s.half : 0;
  let [x1, y1, x2, y2] = [points[0]![0], points[0]![1], points[0]![0], points[0]![1]];
  for (const [x, y] of points) [x1, y1, x2, y2] = [Math.min(x1, x), Math.min(y1, y), Math.max(x2, x), Math.max(y2, y)];
  return { x: x1 - pad, y: y1 - pad, width: x2 - x1 + 2 * pad, height: y2 - y1 + 2 * pad };
}

/** The frames on a page: each outline's corners, and the line of the file that draws it. */
function frames(page: Page) {
  const found = new Map<number, { ring: Point[]; line: number }>();
  for (const s of page.shapes) {
    if (s.role !== "frame" || s.kind !== "edge") continue;
    const frame = found.get(s.run) ?? { ring: [], line: s.line };
    frame.ring.push(s.a);
    found.set(s.run, frame);
  }
  return [...found.values()];
}
const grow = (r: Rect, by: number): Rect => ({
  x: r.x - by,
  y: r.y - by,
  width: r.width + 2 * by,
  height: r.height + 2 * by,
});
const touch = (a: Rect, b: Rect) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/** Everything in the way of a rectangle given in paper millimetres: the reasons, and the shapes themselves. */
function blocking(page: Page, ask: Pick<Ask, "trimMm" | "clearMm" | "keepOut">, r: Rect) {
  const { paper, denom, origin, shapes } = page;
  const { trimMm = 0, clearMm = 0, keepOut = [] } = ask;
  const grown = grow(r, clearMm);
  const model: Rect = {
    x: origin[0] + grown.x * denom,
    y: origin[1] + grown.y * denom,
    width: grown.width * denom,
    height: grown.height * denom,
  };
  const hit = new Map<Why, number | null>();
  if (r.x < trimMm || r.y < trimMm || r.x + r.width > paper.width - trimMm || r.y + r.height > paper.height - trimMm)
    hit.set("trim", null);
  if (keepOut.some((k) => touch(k, grown))) hit.set("keep-out", null);
  const reaching = shapes.filter((s) => reaches(s, model));
  for (const s of reaching) if (!hit.has(s.role)) hit.set(s.role, s.line);
  // Past a frame line is off the drawing, even where the paper is blank. With a double frame the
  // drawing is inside every line, so each outline is asked on its own.
  const outside = frames(page).find(({ ring }) => !corners(model).every((p) => inside(p, ring)));
  if (outside && !hit.has("frame")) hit.set("frame", outside.line);
  const because = ORDER.filter((why) => hit.has(why)).map((why) => ({ why, line: hit.get(why) ?? null }));
  return { because, reaching };
}

/**
 * Everything that reaches into a rectangle given in paper millimetres, by kind, with the first
 * line of the file that shows each. Empty means the rectangle is clear of every shape on the page.
 */
export function inTheWay(page: Page, ask: Pick<Ask, "trimMm" | "clearMm" | "keepOut">, r: Rect): Refusal["because"] {
  return blocking(page, ask, r).because;
}

export function place(svg: string, ask: Ask, fonts: Fonts): Answer {
  const budget = { ...BUDGET, ...ask.budget };
  const no = (reason: string): Answer => ({ result: "not verified", reason });
  const { legend, cellsPerMm, trimMm = 0, clearMm = 0, keepOut = [] } = ask;
  // A question that is not whole is not answered in part: a keep-out area without a height would
  // otherwise be quietly dropped and its paper offered.
  const positive = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v > 0;
  const zeroUp = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (!positive(legend?.width) || !positive(legend?.height)) return no("the legend needs a positive width and height");
  if (cellsPerMm !== 1 && cellsPerMm !== 2) return no("the grid is 1 or 2 cells per millimetre");
  if (!zeroUp(trimMm) || !zeroUp(clearMm)) return no("the trim and the clear margin are numbers, zero or more");
  if (!Array.isArray(keepOut)) return no("the keep-out areas are a list");
  for (const [k, area] of keepOut.entries()) {
    if (!area || !zeroUp(area.x) || !zeroUp(area.y) || !positive(area.width) || !positive(area.height)) {
      return no(`keep-out area ${k + 1} needs x, y and a positive width and height`);
    }
  }
  for (const [name, count] of Object.entries(budget)) if (!zeroUp(count)) return no(`the ${name} budget is a count`);

  // The grid is refused on the paper size alone, before the file is read or anything is rendered.
  const sheet = readPaper(svg);
  if ("reason" in sheet) return no(sheet.reason);
  const { paper } = sheet;
  const cells: [number, number] = [Math.round(paper.width * cellsPerMm), Math.round(paper.height * cellsPerMm)];
  if (cells[0] * cells[1] > budget.cells)
    return no(`budget exhausted: ${cells[0] * cells[1]} cells, ${budget.cells} allowed`);
  const page = readPage(svg, fonts, budget);
  if ("reason" in page) return no(page.reason);
  if (page.unreadable.length) {
    const [first] = page.unreadable;
    return no(`line ${first!.line}: ${first!.why}`);
  }

  let checks = 0;
  const spent = (count: number) => {
    checks += count;
    return checks > budget.checks;
  };
  const over = () => no(`budget exhausted: more than ${budget.checks} shape checks`);
  // One blank cell is given up on every side, so a rectangle never leans on a half-covered cell.
  const need = (mm: number) => Math.ceil((mm + 2 * clearMm) * cellsPerMm) + 2;
  let grid: Screen;
  try {
    grid = screen(svg, page, cellsPerMm, fonts);
  } catch (error) {
    return no(`the renderer could not draw the file: ${error instanceof Error ? error.message : String(error)}`);
  }
  const cellsOf = (r: Rect) => ({
    x1: Math.max(0, Math.floor(r.x * cellsPerMm)),
    x2: Math.min(grid.width, Math.ceil((r.x + r.width) * cellsPerMm)),
    y1: Math.max(0, Math.floor(r.y * cellsPerMm)),
    y2: Math.min(grid.height, Math.ceil((r.y + r.height) * cellsPerMm)),
  });
  const block = (r: Rect) => {
    const { x1, x2, y1, y2 } = cellsOf(r);
    for (let y = y1; y < y2; y++) if (x1 < x2) grid.taken.fill(1, y * grid.width + x1, y * grid.width + x2);
  };
  // What the host already knows is off limits needs no proposal. The check below still tests both.
  // Marking an area is a row of the grid at a time, and is counted.
  if (spent(keepOut.length * grid.height)) return over();
  for (const r of keepOut) block(r);
  block({ x: 0, y: 0, width: paper.width, height: trimMm });
  block({ x: 0, y: paper.height - trimMm, width: paper.width, height: trimMm });
  block({ x: 0, y: 0, width: trimMm, height: paper.height });
  block({ x: paper.width - trimMm, y: 0, width: trimMm, height: paper.height });

  const outlines = frames(page);
  const candidates: Rect[] = [];
  const refused: Refusal[] = [];
  let proposed = 0;
  // Propose, check, and where a proposal is refused mark what was in the way on the grid, so the
  // paper around it is proposed again. The search ends when the grid has no blank area left to
  // propose: only then is "no place" a finding. Every round takes at least one cell off the grid.
  for (;;) {
    const proposals = propose(grid, need(legend.width), need(legend.height), budget.proposals - proposed + 1);
    proposed += proposals.length;
    if (proposed > budget.proposals) return no(`budget exhausted: more than ${budget.proposals} blank areas to check`);
    if (!proposals.length) break;
    for (const [cx, cy, cw, ch] of proposals) {
      const area: Rect = { x: cx / cellsPerMm, y: cy / cellsPerMm, width: cw / cellsPerMm, height: ch / cellsPerMm };
      const rect: Rect = {
        x: round((cx + 1) / cellsPerMm + clearMm),
        y: round((cy + 1) / cellsPerMm + clearMm),
        width: round((cw - 2) / cellsPerMm - 2 * clearMm),
        height: round((ch - 2) / cellsPerMm - 2 * clearMm),
      };
      if (spent(page.work + keepOut.length + outlines.length)) return over();
      const { because, reaching } = blocking(page, ask, rect);
      if (!because.length) {
        candidates.push(rect);
        block(area);
        continue;
      }
      refused.push({ proposed: rect, because });
      // Mark each cell of the area that a shape in the way reaches, or that lies past a frame line.
      // A shape is tried only against the cells its own extent covers, and every try is counted.
      const { x1, x2, y1, y2 } = cellsOf(area);
      const side = page.denom / cellsPerMm;
      const cellAt = (x: number, y: number): Rect => ({
        x: page.origin[0] + x * side,
        y: page.origin[1] + y * side,
        width: side,
        height: side,
      });
      let marked = 0;
      const mark = (x: number, y: number) => {
        if (grid.taken[y * grid.width + x]) return;
        grid.taken[y * grid.width + x] = 1;
        marked++;
      };
      for (const s of reaching) {
        const e = extentOf(s);
        const [u1, u2] = [
          Math.max(x1, Math.floor((e.x - page.origin[0]) / side)),
          Math.min(x2, Math.ceil((e.x + e.width - page.origin[0]) / side)),
        ];
        const [v1, v2] = [
          Math.max(y1, Math.floor((e.y - page.origin[1]) / side)),
          Math.min(y2, Math.ceil((e.y + e.height - page.origin[1]) / side)),
        ];
        if (spent(Math.max(0, u2 - u1) * Math.max(0, v2 - v1) * (s.kind === "area" ? s.ring.length : 1))) return over();
        for (let y = v1; y < v2; y++) for (let x = u1; x < u2; x++) if (reaches(s, cellAt(x, y))) mark(x, y);
      }
      if (outlines.length) {
        if (spent((x2 - x1) * (y2 - y1) * outlines.length)) return over();
        for (let y = y1; y < y2; y++) {
          for (let x = x1; x < x2; x++) {
            if (outlines.some(({ ring }) => !corners(cellAt(x, y)).every((p) => inside(p, ring)))) mark(x, y);
          }
        }
      }
      // Whatever refused it left no mark (a keep-out or trim edge): give the area up as a whole.
      if (!marked) block(area);
    }
  }
  return { result: "checked", unit: "mm", paper, cells, candidates, refused };
}
