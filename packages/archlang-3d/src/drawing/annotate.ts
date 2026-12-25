/**
 * What is written round a drawing with heights (card DS13): the ground line, the level marks and the storey
 * heights beside it, the axes under it, and the title, the fixed words and the notes below, all as marks
 * in millimetres on the sheet. Every text has a place of its own: a column, a row, or a spread list. The title
 * block (the title with the scale, the plan's name, the fixed words, the notes) is every drawing's, a roof plan's
 * too: `titleRows` and `placeRows`.
 */
import type { Assumption, Um } from "../scene3d/types.js";
import type { Mark, Seg } from "./svg.js";
import { fitText, ROW, TEXT, widthOf, wrapText } from "./style.js";
import { maxOf } from "../many.js";

/** The fixed words (decision D10): on every drawing, with no option to leave them out. */
export const NOT_FOR_CONSTRUCTION = {
  zh: "示意，非施工图",
  en: "Schematic, not for construction",
} as const;

/** One thing said twice, in Chinese and in English. */
export interface Words {
  zh: string;
  en: string;
}

export const hasDemolishedRoof = (rows: readonly Assumption[]): boolean =>
  rows.some((a) => a.rule === "roof-demolish-omitted");

export const hasDemolishedRoofWindow = (rows: readonly Assumption[]): boolean =>
  rows.some((a) => a.rule === "roof-window-demolish-omitted");

export const DEMOLISHED_WALLS: Words = { zh: "未画待拆除的墙。", en: "Not drawn: walls to be demolished." };
export const DEMOLISHED_ROOFS: Words = { zh: "未画待拆除的屋面。", en: "Not drawn: roofs to be demolished." };
/** On the roof plan, and on a section or an elevation: each draws the roof windows that stay (card RM9.453). */
export const DEMOLISHED_ROOF_WINDOWS: Words = {
  zh: "未画待拆除的天窗。",
  en: "Not drawn: roof windows to be demolished.",
};

export interface Annotated {
  /** The drawing's own extent, `z` up: what the annotation stands clear of. */
  u0: Um;
  u1: Um;
  z0: Um;
  z1: Um;
  /** The ground: its height, and the stretches it is open along (the whole width: `null`). */
  ground: { z: Um; open: ReadonlyArray<readonly [Um, Um]> | null };
  /** A mark a height, its figure from the datum, lowest first. */
  levels: ReadonlyArray<{ z: Um; text: string }>;
  /** The storeys' heights, floor to floor, lowest first. */
  storeys: ReadonlyArray<{ z0: Um; z1: Um }>;
  axes: ReadonlyArray<{ u: Um; label: string }>;
  /** Whether the axis lines run up through the drawing, or only from their bubbles to the ground line. */
  axesThrough: boolean;
  title: Words;
  /** The plan's own name. */
  plan: string;
  notes: readonly Words[];
}

/** How far the ground line runs on past the drawing (mm on the sheet), and the gap kept from it. */
const GROUND_RUN = 6;
const GAP = 3;
/** The least distance between two level marks' figures, and between two heights' (mm). */
const LEVEL_STEP = 5.4;
const BUBBLE = 4;
const LEVEL_NAME = 45;
/** The level mark: the line at its height, up to its figure, and the triangle that stands on it. */
const LEAD = 9;
const TIP = 2;

/** `ys`, lowest on the sheet first, each moved up until it stands `step` clear of the one below it. */
function spread(ys: readonly number[], step: number): number[] {
  const out: number[] = [];
  for (const y of ys) out.push(Math.min(y, (out[out.length - 1] ?? Number.POSITIVE_INFINITY) - step));
  return out;
}

export interface Laid {
  /** The whole block (mm). */
  w: number;
  h: number;
  ground: Mark[];
  marks: Mark[];
  /** The drawing's place: a view point's on the sheet (mm). */
  x: (u: Um) => number;
  y: (z: Um) => number;
}

/** A height in whole millimetres, or with what it has past them. */
const millimetres = (v: Um): string => String(v / 1000);

/** Everything at `1:denom`, its top left corner at `(left, top)`, the text under it in rows of `width`. */
export function layOut(a: Annotated, denom: number, width: number, left = 0, top = 0): Laid {
  const per = 1000 * denom;
  const high = (z: Um): number => (a.z1 - z) / per;
  const wide = (a.u1 - a.u0) / per;

  // Beside it, in mm down from the top of the drawing and across from its left edge.
  const figures = spread(
    a.levels.map((l) => high(l.z)),
    LEVEL_STEP,
  );
  const texts = a.levels.map((l) => fitText(l.text, TEXT.dim, LEVEL_NAME));
  const longest = texts.reduce((m, t) => Math.max(m, widthOf(t, TEXT.dim)), 0);
  const dims = a.storeys.map((s) => ({ ...s, text: millimetres(s.z1 - s.z0) }));
  // Along the line, unless one storey is too low on the sheet for its figure: then each beside it.
  const along = dims.every((d) => (d.z1 - d.z0) / per > widthOf(d.text, TEXT.dim) + 1);
  const beside = spread(
    dims.map((d) => high((d.z0 + d.z1) / 2)),
    TEXT.dim * 1.3,
  );
  const dimBand =
    dims.length === 0
      ? 0
      : GAP + 2 + (along ? TEXT.dim + 1 : dims.reduce((m, d) => Math.max(m, widthOf(d.text, TEXT.dim)), 0) + 1);

  const rise = Math.max(
    0,
    maxOf(figures.map((y) => TIP + TEXT.dim + 1 - y)),
    maxOf(along ? [] : beside.map((y) => TEXT.dim - y)),
    a.axes.length > 0 && a.axesThrough ? GAP : 0,
  );
  // Axes nearer than a bubble stand in rows of their own.
  const rows: number[] = [];
  const bubbles = [...a.axes]
    .sort((p, q) => p.u - q.u)
    .map(({ u, label }) => {
      const at = (u - a.u0) / per;
      let row = rows.findIndex((last) => at - last >= 2 * BUBBLE + 1);
      if (row < 0) row = rows.push(at) - 1;
      else rows[row] = at;
      return { at, row, label };
    });
  const foot = high(a.z0) + GAP;
  const under = foot + (rows.length > 0 ? rows.length * (2 * BUBBLE + 1) + 1 : 0);

  const body = dimBand + GROUND_RUN + wide + GROUND_RUN + LEAD + longest + 2;
  const text = titleRows(a, denom, width);
  const w = Math.max(body, maxOf(text.map((t) => widthOf(t.text, t.size))));

  const x0 = left + (w - body) / 2 + dimBand + GROUND_RUN;
  const y0 = top + rise;
  const x = (u: Um): number => x0 + (u - a.u0) / per;
  const y = (z: Um): number => y0 + high(z);

  const [from, to] = [x0 - GROUND_RUN, x0 + wide + GROUND_RUN];
  const gz = y(a.ground.z);
  const ground: Mark[] = [
    {
      t: "lines",
      pen: "ground",
      segs: (a.ground.open ?? [[Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY] as const]).flatMap(([p, q]) => {
        const [s, e] = [Math.max(from, x(p)), Math.min(to, x(q))];
        return s < e ? [[s, gz, e, gz] as const] : [];
      }),
    },
  ];

  const marks: Mark[] = [];
  if (bubbles.length > 0) {
    const head = a.axesThrough ? y0 - GAP : gz;
    marks.push({
      t: "lines",
      pen: "thin",
      name: "axes",
      dash: [6, 1, 1, 1],
      segs: bubbles.map(({ at, row }) => [x0 + at, y0 + foot + row * (2 * BUBBLE + 1), x0 + at, head] as const),
    });
    for (const { at, row, label } of bubbles) {
      const cy = y0 + foot + row * (2 * BUBBLE + 1) + BUBBLE;
      marks.push({ t: "circle", pen: "thin", x: x0 + at, y: cy, r: BUBBLE });
      marks.push({ t: "text", x: x0 + at, y: cy + TEXT.axis * 0.35, size: TEXT.axis, text: label, anchor: "middle" });
    }
  }
  if (dims.length > 0) {
    const line = from - GAP;
    const ends = [...new Set(dims.flatMap((d) => [d.z0, d.z1]))];
    marks.push({
      t: "lines",
      pen: "thin",
      name: "storeys",
      segs: [
        ...dims.map((d): Seg => [line, y(d.z0), line, y(d.z1)]),
        ...ends.flatMap((z): Seg[] => [
          [line - 1.5, y(z), line + 1.5, y(z)],
          [line - 0.8, y(z) + 0.8, line + 0.8, y(z) - 0.8],
        ]),
      ],
    });
    dims.forEach((d, i) => {
      const at = { t: "text", size: TEXT.dim, text: d.text } as const;
      if (along) marks.push({ ...at, x: line - 1, y: y((d.z0 + d.z1) / 2), anchor: "middle", upright: true });
      else marks.push({ ...at, x: line - 2, y: y0 + (beside[i] as number) + TEXT.dim * 0.35, anchor: "end" });
    });
  }
  if (a.levels.length > 0) {
    const segs: Seg[] = [];
    a.levels.forEach((l, i) => {
      const [at, fig] = [y(l.z), y0 + (figures[i] as number)];
      const tip = to + LEAD - TIP;
      const end = to + LEAD + (widthOf(texts[i] as string, TEXT.dim) as number);
      // Level with its height, or bent up to its figure where the one below left it no room.
      if (at === fig) segs.push([to + 1, at, tip + TIP, at]);
      else segs.push([to + 1, at, to + 2, at], [to + 2, at, tip - TIP - 1, fig], [tip - TIP - 1, fig, tip + TIP, fig]);
      segs.push(
        [tip, fig, tip - TIP, fig - TIP],
        [tip, fig, tip + TIP, fig - TIP],
        [tip - TIP, fig - TIP, end, fig - TIP],
      );
      marks.push({ t: "text", x: to + LEAD, y: fig - TIP - 0.7, size: TEXT.dim, text: texts[i] as string });
    });
    marks.push({ t: "lines", pen: "thin", name: "levels", segs });
  }
  const down = placeRows(text, left, w, y0 + under + GAP, marks);
  return { w, h: down - top, ground, marks, x, y };
}

/** What every drawing writes under itself: its title with the scale, the plan's name, the fixed words, the notes. */
export interface TitleBlock {
  title: Words;
  /** The plan's own name. */
  plan: string;
  notes: readonly Words[];
}

/** One row of a {@link TitleBlock}: centred or from the left, ruled under where it ends the title. */
export interface TitleRow {
  size: number;
  text: string;
  bold?: boolean;
  rule?: boolean;
  centre?: boolean;
}

/** The rows of `a` at `1:denom`, none wider than `width`: the title, the name and the fixed words centred, the notes after. */
export function titleRows(a: TitleBlock, denom: number, width: number): TitleRow[] {
  const text: TitleRow[] = [];
  const rowsOf = (s: string, size: number, more: { bold?: boolean; rule?: boolean; centre?: boolean } = {}): void => {
    const all = wrapText(s, size, width);
    all.forEach((t, i) => {
      text.push({ size, text: t, ...more, rule: more.rule === true && i === all.length - 1 });
    });
  };
  const centre = true;
  rowsOf(`${a.title.zh}  ${a.title.en}  1:${denom}`, TEXT.title, { bold: true, rule: true, centre });
  rowsOf(fitText(a.plan, TEXT.name, 2 * width), TEXT.name, { centre });
  rowsOf(NOT_FOR_CONSTRUCTION.zh, TEXT.name, { bold: true, centre });
  rowsOf(NOT_FOR_CONSTRUCTION.en, TEXT.name, { bold: true, centre });
  for (const n of a.notes) rowsOf(`${n.zh} ${n.en}`, TEXT.note);
  return text;
}

/**
 * The rows written into `marks` one under the other from `down`, in a block `w` wide whose left edge is `left`;
 * returns where the last row's room ends.
 */
export function placeRows(text: readonly TitleRow[], left: number, w: number, from: number, marks: Mark[]): number {
  let down = from;
  for (const t of text) {
    const base = down + t.size;
    const wideOf = widthOf(t.text, t.size);
    marks.push({
      t: "text",
      x: t.centre ? left + w / 2 : left,
      y: base,
      size: t.size,
      text: t.text,
      ...(t.centre ? { anchor: "middle" as const } : {}),
      ...(t.bold ? { bold: true } : {}),
    });
    down += t.size * ROW;
    if (t.rule) {
      marks.push({
        t: "lines",
        pen: "outline",
        segs: [[left + (w - wideOf) / 2, base + 1.7, left + (w + wideOf) / 2, base + 1.7]],
      });
      down += 1;
    }
  }
  return down;
}
