/**
 * `compile`/`preview --combine-levels` (card RM9.346): every storey of a multi-storey plan in ONE
 * picture, so a reader sees how the floors relate without joining the per-storey files.
 *
 * It is a plain mosaic, not a layout engine. Each storey's own SVG is embedded unchanged as a nested
 * `<svg>` whose size equals its `viewBox`, so one unit of the picture is one plan millimetre on every
 * storey (one scale by construction), and a nested `<svg>` clips to its own box. The boxes stand in a
 * grid of equal cells, each under a title band, so no two of them meet. When the storeys lie over one
 * another (nearly always) every cell shows the SAME rectangle of the plan, and a stair stands at the
 * same place in each cell; when they are drawn far apart each storey is centred in its cell instead.
 *
 * Bounded: at most {@link COMBINE_MAX_LEVELS} storeys, and one linear pass over each storey's SVG,
 * whose size the drawing budget (`MAX_DRAW_UNITS`) already bounds. The picture is a preview, never a
 * sheet: it declares no paper size, and `compile()`, `describe()` and `lint()` know nothing of it.
 */

import { PNG_PREVIEW_WIDTH } from "../index.js";
import type { CompilePage } from "../index.js";
import { fmt2 } from "../num-format.js";
import { xmlText } from "../text-safe.js";
import { inkWidth } from "../text-metrics.js";
import { splitSvg } from "./review.js";

/** The most storeys one picture holds; past it, each storey would be too small to read. */
export const COMBINE_MAX_LEVELS = 24;

/** The longest side, in pixels, of a combined PNG when neither `--width` nor `--scale` asks for more. */
export const COMBINE_PNG_MAX_SIDE = 4096;

/** The storeys share one frame while it is at most this many times the largest storey's own area. */
const SHARED_FRAME_MAX = 1.5;

/** Title size, title band, gap between cells and outer margin: the first as a fraction of the cell's width, the others in title sizes. */
const TITLE_F = 0.03;
const BAND = 1.8;
const GAP = 1.5;
const MARGIN = 1;

/** A rectangle of the picture, in its own units (plan millimetres). */
export interface CombinedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where one storey's drawing stands. */
export interface CombinedLevel extends CombinedBox {
  level: number;
  name?: string;
}

/** What `--json` says of the picture, under `combined`. */
export interface CombinedLayout {
  columns: number;
  rows: number;
  /** The picture's size in plan millimetres. */
  width: number;
  height: number;
  /** Every cell shows the same rectangle of the plan, so one point of the building is at one place in each. */
  aligned: boolean;
  /** One box per storey, ascending; they never overlap. */
  levels: CombinedLevel[];
}

export interface CombinedPicture {
  svg: string;
  layout: CombinedLayout;
  /** The width in pixels a PNG of it takes when the caller names none. */
  pngWidth: number;
}

const num = (n: number): number => Number(fmt2(n));

/** Columns that keep the picture nearest to square: the least longer side, a tie to more columns. */
function columnsFor(n: number, cellW: number, cellH: number): number {
  let best = 1;
  let side = Number.POSITIVE_INFINITY;
  for (let c = 1; c <= n; c++) {
    const s = Math.max(c * cellW, Math.ceil(n / c) * cellH);
    if (s <= side) {
      best = c;
      side = s;
    }
  }
  return best;
}

/** `text` on one line, cut with an ellipsis where it would pass `maxW`. */
function fitLine(text: string, size: number, maxW: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  // A character is at least a fifth of an em, so no line that fits is longer than this: a name of a
  // million characters is measured no further.
  const chars = [...line.slice(0, 2 * Math.ceil((5 * maxW) / size))];
  if (chars.join("") === line && inkWidth(line, size, 1) <= maxW) return line;
  let w = inkWidth("…", size, 1);
  let out = "";
  for (const ch of chars) {
    w += inkWidth(ch, size, 1);
    if (w > maxW) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}

/**
 * A storey's title: its own title block's `LEVEL` row (the last one), so a plan that translates the
 * word (`sheet text`) is titled in its language; `title hidden` leaves no block, and the plain words.
 */
function titleOf(p: CompilePage): string {
  const row = p.scene.chrome?.titleBlock?.rows.at(-1);
  if (row) return `${row.k} ${row.v}`;
  return p.name ? `LEVEL ${p.level} — ${p.name}` : `LEVEL ${p.level}`;
}

/**
 * Give every id of one storey's markup, and every reference to one, the storey's prefix: two storeys
 * both define `poche`, at different sizes, and a repeated id would paint both with the first.
 * Only fill and mask carry local URLs in the SVG backend. An escaped label can start with
 * url(# too, but cannot contain a literal quote to impersonate an attribute.
 */
const scopeIds = (inner: string, prefix: string): string =>
  inner.replace(/ (?:id="|(?:fill|mask)="url\(#)/g, (at) => `${at}${prefix}`);

/** Join `pages` (ascending, 1 to {@link COMBINE_MAX_LEVELS} of them) into one SVG. */
export function combineLevels(pages: readonly CompilePage[], width?: number): CombinedPicture {
  const parts = pages.map((p) => ({ page: p, title: titleOf(p), ...splitSvg(p.svg) }));
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  let [cellW, cellH] = [0, 0];
  for (const { viewBox } of parts) {
    const [x, y, w, h] = viewBox;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
    cellW = Math.max(cellW, w);
    cellH = Math.max(cellH, h);
  }
  const aligned = (maxX - minX) * (maxY - minY) <= SHARED_FRAME_MAX * cellW * cellH;
  if (aligned) [cellW, cellH] = [maxX - minX, maxY - minY];

  const size = cellW * TITLE_F;
  const [band, gap, margin] = [size * BAND, size * GAP, size * MARGIN];
  const columns = columnsFor(parts.length, cellW + gap, cellH + band + gap);
  const rows = Math.ceil(parts.length / columns);
  const W = 2 * margin + columns * cellW + (columns - 1) * gap;
  const H = 2 * margin + rows * (band + cellH) + (rows - 1) * gap;

  const { theme, name } = pages[0]!.scene;
  const levels: CombinedLevel[] = [];
  const body: string[] = [];
  parts.forEach(({ page, title, viewBox, inner, font, labelledBy }, i) => {
    const cellX = margin + (i % columns) * (cellW + gap);
    const top = margin + Math.floor(i / columns) * (band + cellH + gap);
    const [vx, vy, vw, vh] = viewBox;
    const x = cellX + (aligned ? vx - minX : (cellW - vw) / 2);
    const y = top + band + (aligned ? vy - minY : (cellH - vh) / 2);
    // A dot cannot occur in a cleaned author prefix. Include that prefix (from <prefix>-title)
    // so even layer and pattern ids differ between two combined drawings of the same level.
    const prefix = labelledBy ? `L${page.level}.${labelledBy[0]!.slice(0, -"-title".length)}.` : `L${page.level}-`;
    // `--accessible`: the storey keeps the name and description its own drawing carries.
    const a11y = labelledBy ? ` role="img" aria-labelledby="${labelledBy.map((id) => prefix + id).join(" ")}"` : "";
    body.push(
      `<text x="${fmt2(cellX)}" y="${fmt2(top + band / 2)}" font-size="${fmt2(size)}" font-weight="700" fill="${theme.annotation}" dominant-baseline="central">${xmlText(fitLine(title, size, cellW))}</text>`,
      `<svg x="${fmt2(x)}" y="${fmt2(y)}" width="${fmt2(vw)}" height="${fmt2(vh)}" viewBox="${viewBox.map(fmt2).join(" ")}" font-family="${font}"${a11y}>`,
      scopeIds(inner, prefix),
      "</svg>",
    );
    levels.push({
      level: page.level,
      ...(page.name !== undefined ? { name: page.name } : {}),
      ...{ x: num(x), y: num(y), width: vw, height: vh },
    });
  });

  const { font, labelledBy } = parts[0]!;
  const sizeAttrs = width !== undefined ? ` width="${fmt2(width)}" height="${fmt2((width * H) / W)}"` : "";
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"${sizeAttrs} viewBox="0 0 ${fmt2(W)} ${fmt2(H)}" font-family="${font}"${labelledBy ? ` role="group" aria-labelledby="${labelledBy.join(" ")}"` : ""}>`,
    ...(labelledBy
      ? [
          `<title id="${labelledBy[0]}">${xmlText(name)}</title>`,
          `<desc id="${labelledBy[1]}">${xmlText(parts.map((p) => p.title).join("; "))}</desc>`,
        ]
      : []),
    `<rect x="0" y="0" width="${fmt2(W)}" height="${fmt2(H)}" fill="${theme.bg}"/>`,
    ...body,
    "</svg>",
  ].join("\n");

  // Each storey as wide as `preview` draws one, until the picture's longer side reaches the cap.
  const pngWidth = Math.round(
    Math.min((PNG_PREVIEW_WIDTH * W) / cellW, COMBINE_PNG_MAX_SIDE, (COMBINE_PNG_MAX_SIDE * W) / H),
  );
  return {
    svg,
    pngWidth: Math.max(1, pngWidth),
    layout: { columns, rows, width: num(W), height: num(H), aligned, levels },
  };
}
