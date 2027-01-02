/**
 * Line breaking for a drawn name, and where each line of a multi-line text is drawn.
 *
 * Two consumers, one module. The label pass (`src/label-placement.ts`) decides WHETHER a
 * room's name wraps and into WHICH lines; every backend (SVG, PDF, DXF — and the PNG, which
 * rasterises the SVG) asks {@link textLines} where each line goes. A backend never computes
 * a line's position itself, so the four outputs cannot disagree about it.
 *
 * Widths are the one shared estimate, {@link textWidth}: every line of a name is drawn at the
 * same font size, so comparing widths is comparing lengths, and the breaker works in
 * character counts. {@link inkExtent} is the same box at the width the text draws.
 */

import { pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import type { ScenePrim } from "./scene.js";
import { EM_PER_CHAR, inkWidth, textWidth } from "./text-metrics.js";

/** Line pitch of a wrapped name, in multiples of its font size (a conventional 1.2 leading). */
export const LABEL_LINE_PITCH = 1.2;

/** How far a room's name stands above its anchor, in multiples of the name's size. */
export const LABEL_NAME_RISE = 0.2;

/** How far a room's area figure stands below its anchor, in multiples of the name's size. */
export const LABEL_AREA_DROP = 0.9;

/** One unit a name may be broken between: `[start, end)` into the name. */
interface Unit {
  start: number;
  end: number;
}

/** A word with no letter and no digit — the `/` of `Living / Kitchen`. */
const SEPARATOR = /^[^\p{L}\p{N}]+$/u;

/**
 * The pieces of `name` a line break may fall between: its space-delimited words, with a
 * word that is only punctuation (`/`, `&`, `+`, a dash) GLUED to the word before it — or,
 * when it leads the name, to the word after it. So a break happens only at a space, never
 * inside a word, and a separator always stays on the line of a word it separates:
 * `Living / Kitchen` breaks as `Living /` · `Kitchen`, never leaving `/` alone or starting
 * a line with it. Only U+0020 is a break opportunity; any other character (a tab, a
 * non-breaking space, a newline) is part of the word it sits in.
 */
export function breakUnits(name: string): Unit[] {
  const units: Unit[] = [];
  // Keep leading punctuation in the first unit until it has a word. After that,
  // only a word starts a new unit and any following punctuation extends it.
  let leading = true;
  let last: Unit | undefined;
  for (const word of name.matchAll(/[^ ]+/g)) {
    const start = word.index;
    const end = start + word[0].length;
    const separator = SEPARATOR.test(word[0]);
    if (!last || (!leading && !separator)) {
      last = { start, end };
      units.push(last);
    } else last.end = end;
    if (!separator) leading = false;
  }
  return units;
}

/**
 * Break before unit `k` while the line starting at unit `s` stays within `max` characters,
 * keeping at least `reserve` units for the lines still to come. Greedy, so the earlier lines
 * are the fuller ones.
 */
function lineEnd(units: readonly Unit[], s: number, max: number, reserve: number): number {
  let k = s + 1;
  while (k < units.length - reserve && units[k]!.end - units[s]!.start <= max) k++;
  return k;
}

/** How many lines the greedy fill at `max` characters needs (a unit longer than `max` takes a line alone). */
function greedyCount(units: readonly Unit[], max: number): number {
  let n = 0;
  for (let s = 0; s < units.length; s = lineEnd(units, s, max, 0)) n++;
  return n;
}

/**
 * The fewest lines `name` can be broken into with no line wider than `maxWidth` at font
 * `size` — or the unit count, when some single word is wider than `maxWidth` on its own
 * (then no break helps, and the caller's fit test says so).
 */
export function fewestLines(name: string, size: number, maxWidth: number): number {
  // The longest line length whose width is within `maxWidth`, found with the very product
  // `textWidth` computes — never a division — so it cannot disagree with the fit test by an ulp.
  let lo = 0;
  let hi = name.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (mid * size * EM_PER_CHAR <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return greedyCount(breakUnits(name), lo);
}

/**
 * `name` broken into exactly `n` lines, as balanced as possible: the longest line is as
 * short as any `n`-line break allows, and among breaks that tie on that the earlier lines
 * are the fuller ones (`Accessible` · `WC`). Each line is the name's own text between two
 * breaks, so a double space inside a line is kept. `null` when `name` has fewer than `n`
 * units to break between. O(u log L) in the unit count and the name's length.
 */
export function balancedLines(name: string, n: number): string[] | null {
  const units = breakUnits(name);
  if (n < 1 || units.length < n) return null;
  let longest = 0;
  for (const u of units) longest = Math.max(longest, u.end - u.start);
  // The smallest line length at which `n` lines suffice — feasibility is monotone in it.
  let lo = longest;
  let hi = units[units.length - 1]!.end - units[0]!.start;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (greedyCount(units, mid) <= n) hi = mid;
    else lo = mid + 1;
  }
  const lines: string[] = [];
  let s = 0;
  for (let line = 0; line < n; line++) {
    const e = line === n - 1 ? units.length : lineEnd(units, s, lo, n - line - 1);
    lines.push(name.slice(units[s]!.start, units[e - 1]!.end));
    s = e;
  }
  return lines;
}

/** One drawn line of a text primitive: its string and the point it is anchored at. */
export interface TextLine {
  value: string;
  at: Point;
}

/**
 * The lines a text primitive draws, each with its own anchor. A one-line text is itself;
 * a wrapped one (`block`) draws its lines `pitch` apart, centred on `at` — so `at` is the
 * middle of the block, exactly where the one-line text would have been centred.
 */
export function textLines(prim: Extract<ScenePrim, { t: "text" }>): TextLine[] {
  const block = prim.block;
  if (!block) return [{ value: prim.value, at: prim.at }];
  const mid = (block.lines.length - 1) / 2;
  return block.lines.map((value, i) => ({ value, at: pointAt(prim.at.x, prim.at.y + (i - mid) * block.pitch) }));
}

/**
 * What `value` holds around the drawn `lines` of a wrapped name: `gaps[i]` stands before line `i`
 * and `gaps[lines.length]` after the last — the spaces a break removed, so the gaps and lines
 * interleaved are `value` again. `null` when the lines are not `value`'s own text in order (a
 * hand-built scene). A line starts with no space and a gap is only spaces, so the first match
 * from the cursor is the line's own place.
 */
export function lineGaps(value: string, lines: readonly string[]): string[] | null {
  const gaps: string[] = [];
  let at = 0;
  for (const line of lines) {
    const i = value.indexOf(line, at);
    if (i < 0) return null;
    gaps.push(value.slice(at, i));
    at = i + line.length;
  }
  gaps.push(value.slice(at));
  return gaps;
}

type TextPrim = Extract<ScenePrim, { t: "text" }>;

// A moved label with a known width only needs its height. No line needs measuring again.
const textHeight = ({ block, size }: TextPrim) => (block ? size + (block.lines.length - 1) * block.pitch : size);

/** Unrotated extent of a text primitive: its widest line by its stacked height. */
export function textExtent(prim: TextPrim, measure = textWidth): { w: number; h: number } {
  let w = 0;
  for (const line of prim.block?.lines ?? [prim.value]) w = Math.max(w, measure(line, prim.size));
  return { w, h: textHeight(prim) };
}

/** {@link textExtent} at the width the text draws ({@link inkWidth}), not the generous estimate. */
export const inkExtent = (prim: TextPrim) => textExtent(prim, inkWidth);

/**
 * The extent a room's name or area figure is read at against a symbol or a piece's own label (card
 * AL3w): {@link textExtent}, widened to the width it draws ({@link inkExtent}) where a short run of
 * wide letters draws past the estimate ("WC" is 1.24 em estimated and 1.67 em of ink, so a "WC"
 * over a basin read at the estimate stood clear of it). Every other text is its estimate exactly.
 * The label fit (`src/label-fit.ts`) and `W_ANNOTATION_OVERLAP` read this one width, so the label
 * the drawing leaves on a symbol is the one the rule reports.
 */
export function symbolExtent(
  prim: Extract<ScenePrim, { t: "text" }>,
  inkW: number = inkExtent(prim).w,
): { w: number; h: number } {
  const estimate = textExtent(prim);
  return inkW > estimate.w ? { w: inkW, h: estimate.h } : estimate;
}

/** An axis-aligned extent. */
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** One text on the sheet: its turned box and its extent. */
export interface TextBox {
  rect: Point[];
  box: Box;
  area: number;
}

/**
 * The turned rectangle a text occupies on the sheet, about its anchor: {@link textExtent} (or
 * `width`, when given) by its height, turned with the text. Shared by the annotation-collision
 * lint (`src/lint/rules/annotations.ts`) and the `dims auto` thickness station
 * (`src/scene-build.ts`), so the drawing and the lint measure a text with one box.
 */
export function textBox(prim: TextPrim, w = textExtent(prim).w): TextBox {
  const h = textHeight(prim);
  const th = ((prim.rotate ?? 0) * Math.PI) / 180;
  const u = pointAt(Math.cos(th), Math.sin(th));
  const v = pointAt(-u.y, u.x);
  const shift = prim.anchor === "start" ? w / 2 : prim.anchor === "end" ? -w / 2 : 0;
  const c = translated(prim.at, u, shift);
  const at = (a: number, b: number): Point => pointAt(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b);
  const rect = [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)];
  const box = emptyBox();
  for (const p of rect) grow(box, p);
  return { rect, box, area: w * h };
}

/** Is `prim` a text whose drawn ink passes the edge of `page`, by more than rounding? */
export function textLeaves(prim: ScenePrim, page: { x: number; y: number; w: number; h: number }): boolean {
  if (prim.t !== "text") return false;
  const { minX, minY, maxX, maxY } = textBox(prim, inkExtent(prim).w).box;
  const slack = prim.size * 1e-6;
  return Math.max(page.x - minX, page.y - minY, maxX - page.x - page.w, maxY - page.y - page.h) > slack;
}

/** A box that holds nothing yet; {@link grow} widens it. */
export const emptyBox = (): Box => ({ minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });

/** Widen `b` to take in `p`. */
export function grow(b: Box, p: Point): void {
  b.minX = Math.min(b.minX, p.x);
  b.minY = Math.min(b.minY, p.y);
  b.maxX = Math.max(b.maxX, p.x);
  b.maxY = Math.max(b.maxY, p.y);
}

/** Do two boxes share interior? Boxes that only touch do not. */
export const boxesMeet = (a: Box, b: Box): boolean =>
  a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
