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

/**
 * Everything that reaches into a rectangle given in paper millimetres, by kind, with the first
 * line of the file that shows each. Empty means the rectangle is clear of every shape on the page.
 */
export function inTheWay(page: Page, ask: Pick<Ask, "trimMm" | "clearMm" | "keepOut">, r: Rect): Refusal["because"] {
  const { paper, denom, origin, shapes } = page;
  const { trimMm = 0, clearMm = 0, keepOut = [] } = ask;
  const grown: Rect = {
    x: r.x - clearMm,
    y: r.y - clearMm,
    width: r.width + 2 * clearMm,
    height: r.height + 2 * clearMm,
  };
  const model: Rect = {
    x: origin[0] + grown.x * denom,
    y: origin[1] + grown.y * denom,
    width: grown.width * denom,
    height: grown.height * denom,
  };
  const hit = new Map<Why, number | null>();
  if (r.x < trimMm || r.y < trimMm || r.x + r.width > paper.width - trimMm || r.y + r.height > paper.height - trimMm)
    hit.set("trim", null);
  if (
    keepOut.some(
      (k) =>
        k.x <= grown.x + grown.width &&
        grown.x <= k.x + k.width &&
        k.y <= grown.y + grown.height &&
        grown.y <= k.y + k.height,
    )
  ) {
    hit.set("keep-out", null);
  }
  for (const s of shapes) if (!hit.has(s.role) && reaches(s, model)) hit.set(s.role, s.line);
  // Past a frame line is off the drawing, even where the paper is blank. With a double frame the
  // drawing is inside every line, so each outline is asked on its own.
  if (!hit.has("frame")) {
    const frames = new Map<number, { ring: Point[]; line: number }>();
    for (const s of shapes) {
      if (s.role !== "frame" || s.kind !== "edge") continue;
      const frame = frames.get(s.element) ?? { ring: [], line: s.line };
      frame.ring.push(s.a);
      frames.set(s.element, frame);
    }
    for (const { ring, line } of frames.values()) {
      if (corners(model).every((p) => inside(p, ring))) continue;
      hit.set("frame", line);
      break;
    }
  }
  return ORDER.filter((why) => hit.has(why)).map((why) => ({ why, line: hit.get(why) ?? null }));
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
  const { shapes } = page;

  // One blank cell is given up on every side, so a rectangle never leans on a half-covered cell.
  const need = (mm: number) => Math.ceil((mm + 2 * clearMm) * cellsPerMm) + 2;
  let grid: Screen;
  try {
    grid = screen(svg, page, cellsPerMm, fonts);
  } catch (error) {
    return no(`the renderer could not draw the file: ${error instanceof Error ? error.message : String(error)}`);
  }
  // What the host already knows is off limits needs no proposal. The check below still tests both.
  const block = (r: Rect) => {
    const x1 = Math.max(0, Math.floor(r.x * cellsPerMm));
    const x2 = Math.min(grid.width, Math.ceil((r.x + r.width) * cellsPerMm));
    for (
      let y = Math.max(0, Math.floor(r.y * cellsPerMm));
      y < Math.min(grid.height, Math.ceil((r.y + r.height) * cellsPerMm));
      y++
    ) {
      if (x1 < x2) grid.taken.fill(1, y * grid.width + x1, y * grid.width + x2);
    }
  };
  for (const r of keepOut) block(r);
  block({ x: 0, y: 0, width: paper.width, height: trimMm });
  block({ x: 0, y: paper.height - trimMm, width: paper.width, height: trimMm });
  block({ x: 0, y: 0, width: trimMm, height: paper.height });
  block({ x: paper.width - trimMm, y: 0, width: trimMm, height: paper.height });
  // One more than the budget is asked for, to know whether the sheet was searched to its end.
  const proposals = propose(grid, need(legend.width), need(legend.height), budget.proposals + 1);
  if (proposals.length > budget.proposals) {
    return no(`budget exhausted: more than ${budget.proposals} blank areas to check`);
  }

  let checks = 0;
  function refusals(r: Rect) {
    checks += shapes.length;
    return checks > budget.checks ? null : inTheWay(page as Page, ask, r);
  }

  const candidates: Rect[] = [];
  const refused: Refusal[] = [];
  for (const [cx, cy, cw, ch] of proposals) {
    const whole: Rect = {
      x: round((cx + 1) / cellsPerMm + clearMm),
      y: round((cy + 1) / cellsPerMm + clearMm),
      width: round((cw - 2) / cellsPerMm - 2 * clearMm),
      height: round((ch - 2) / cellsPerMm - 2 * clearMm),
    };
    // First the whole blank area; failing that, the legend's own size in its first corner.
    for (const rect of [whole, { ...whole, width: legend.width, height: legend.height }]) {
      const because = refusals(rect);
      if (!because) return no(`budget exhausted: more than ${budget.checks} shape checks`);
      if (!because.length) {
        candidates.push(rect);
        break;
      }
      if (rect !== whole) refused.push({ proposed: rect, because });
    }
  }
  return { result: "checked", unit: "mm", paper, cells, candidates, refused };
}
