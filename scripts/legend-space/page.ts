/**
 * Read a delivered sheet as shapes with their true extents: stroked edges with their pen, filled
 * areas, and each text's inked box. Only the default plan view the compiler writes. Anything this
 * reader cannot place exactly is returned in `unreadable`, never guessed and never skipped.
 */
import { Resvg } from "@resvg/resvg-js";
import { inkWidth } from "../../src/text-metrics.js";
import type { face } from "../paper-text/ink.mjs";

export type Point = [number, number];
/** Why a shape is on the page, in the order a placement is checked against them. */
export type Role = "frame" | "title block" | "existing legend" | "text" | "pen" | "fill";
export type Shape = { role: Role; line: number; element: number } & (
  | { kind: "edge"; a: Point; b: Point; half: number }
  | { kind: "area"; ring: Point[] }
  | { kind: "ring"; c: Point; r: number; half: number; filled: boolean }
  | { kind: "box"; x: number; y: number; width: number; height: number }
);
export interface Paper {
  /** Paper size in millimetres and model units per paper millimetre. */
  paper: { width: number; height: number };
  denom: number;
  origin: Point;
  box: number[];
  family: string;
}
export interface Page extends Paper {
  /** The colour the sheet is painted before anything is drawn. Blank paper is this, not white. */
  ground: [number, number, number];
  shapes: Shape[];
  unreadable: { line: number; why: string }[];
  /** Characters on the page, for choosing the font files the screening render needs. */
  characters: string;
}
export type Fonts = Awaited<ReturnType<typeof face>>;

const attr = (attrs: string, key: string) => attrs.match(new RegExp(`\\s${key}="([^"]*)"`))?.[1];
const plainText = (s: string) =>
  s.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
const numbers = (s: string) => s.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g)?.map(Number) ?? [];

type Matrix = [number, number, number, number, number, number];
const apply = (m: Matrix | null, [x, y]: Point): Point =>
  m ? [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] : [x, y];
const then = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];
/**
 * A list of `rotate(a cx cy)`, `translate(x y)` and uniform `scale(z)`: all the compiler writes
 * (a legend swatch is `translate(x y) scale(z)`). `zoom` is how much a pen grows with it.
 * undefined: something else, which this reader will not guess at.
 */
function transform(raw: string | undefined): { matrix: Matrix | null; zoom: number } | undefined {
  if (raw === undefined) return { matrix: null, zoom: 1 };
  const parts = [...raw.matchAll(/([a-zA-Z]+)\(([^)]*)\)\s*/g)];
  if (!parts.length || parts.reduce((n, m) => n + m[0].length, 0) !== raw.length) return undefined;
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  let zoom = 1;
  for (const [, name, args] of parts) {
    const v = numbers(args!);
    let step: Matrix;
    if (name === "translate" && (v.length === 1 || v.length === 2)) step = [1, 0, 0, 1, v[0]!, v[1] ?? 0];
    else if (name === "scale" && v.length === 1 && v[0]! > 0) {
      step = [v[0]!, 0, 0, v[0]!, 0, 0];
      zoom *= v[0]!;
    } else if (name === "rotate" && (v.length === 1 || v.length === 3)) {
      const [a, cx = 0, cy = 0] = v as [number, number?, number?];
      const c = Math.cos((a * Math.PI) / 180);
      const s = Math.sin((a * Math.PI) / 180);
      step = [c, s, -s, c, cx - c * cx + s * cy, cy - s * cx - c * cy];
    } else return undefined;
    matrix = then(matrix, step);
  }
  return { matrix, zoom };
}

/** A run of straight pieces. `smooth` holds the points that only approximate a curve and are no corner. */
interface Run {
  points: Point[];
  closed: boolean;
  smooth: Set<number>;
}

/** Trace a path into closed or open runs of straight pieces, with the most a curve strays from them. */
function trace(d: string): { runs: Run[]; stray: number } | null {
  const tokens = d.match(/[A-Za-z]|-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? [];
  const runs: Run[] = [];
  let stray = 0;
  let i = 0;
  let at: Point = [0, 0];
  const take = (n: number) => {
    const v = tokens.slice(i, i + n).map(Number);
    i += n;
    return v.length === n && v.every(Number.isFinite) ? v : null;
  };
  while (i < tokens.length) {
    const command = tokens[i++]!;
    const run = runs.at(-1);
    if (command === "M") {
      const v = take(2);
      if (!v) return null;
      at = [v[0]!, v[1]!];
      runs.push({ points: [at], closed: false, smooth: new Set() });
    } else if (!run) return null;
    else if (command === "L") {
      const v = take(2);
      if (!v) return null;
      at = [v[0]!, v[1]!];
      run.points.push(at);
    } else if (command === "Z") {
      run.closed = true;
      at = run.points[0]!;
    } else if (command === "q") {
      const v = take(4);
      if (!v) return null;
      const [x0, y0] = at;
      const control: Point = [x0 + v[0]!, y0 + v[1]!];
      const end: Point = [x0 + v[2]!, y0 + v[3]!];
      const n = 8;
      for (let k = 1; k <= n; k++) {
        const t = k / n;
        const u = 1 - t;
        if (k < n) run.smooth.add(run.points.length);
        run.points.push([
          u * u * x0 + 2 * u * t * control[0] + t * t * end[0],
          u * u * y0 + 2 * u * t * control[1] + t * t * end[1],
        ]);
      }
      stray = Math.max(stray, Math.hypot(x0 - 2 * control[0] + end[0], y0 - 2 * control[1] + end[1]) / (4 * n * n));
      at = end;
    } else if (command === "A") {
      const v = take(7);
      if (!v) return null;
      let [rx, ry] = [Math.abs(v[0]!), Math.abs(v[1]!)];
      const phi = (v[2]! * Math.PI) / 180;
      const [large, sweep, x2, y2] = [v[3]!, v[4]!, v[5]!, v[6]!];
      const [x1, y1] = at;
      at = [x2, y2];
      if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) {
        run.points.push(at);
        continue;
      }
      // SVG 1.1 appendix F.6.5: endpoint to centre parameters.
      const [cp, sp] = [Math.cos(phi), Math.sin(phi)];
      const dx = (x1 - x2) / 2;
      const dy = (y1 - y2) / 2;
      const px = cp * dx + sp * dy;
      const py = -sp * dx + cp * dy;
      const scale = Math.sqrt((px * px) / (rx * rx) + (py * py) / (ry * ry));
      if (scale > 1) {
        rx *= scale;
        ry *= scale;
      }
      const num = rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px;
      const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num) / (rx * rx * py * py + ry * ry * px * px));
      const cxp = (k * rx * py) / ry;
      const cyp = (-k * ry * px) / rx;
      const cx = cp * cxp - sp * cyp + (x1 + x2) / 2;
      const cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
      const start = Math.atan2((py - cyp) / ry, (px - cxp) / rx);
      let delta = Math.atan2((-py - cyp) / ry, (-px - cxp) / rx) - start;
      if (sweep && delta < 0) delta += 2 * Math.PI;
      if (!sweep && delta > 0) delta -= 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 16)));
      for (let step = 1; step < n; step++) {
        const t = start + (delta * step) / n;
        run.smooth.add(run.points.length);
        run.points.push([
          cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp,
          cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp,
        ]);
      }
      run.points.push(at);
      stray = Math.max(stray, Math.max(rx, ry) * (1 - Math.cos(delta / n / 2)));
    } else return null;
  }
  return { runs, stray };
}

/** Paper size and scale from the root element alone. Cheap: nothing else in the file is read. */
export function readPaper(svg: string): Paper | { reason: string } {
  const root = svg.match(/^<svg((?:\s[^<>]*)?)>/)?.[1];
  if (root === undefined) return { reason: "file damaged: not a drawing" };
  const size = (key: string) => Number(attr(root, key)?.match(/^(\d+(?:\.\d+)?)mm$/)?.[1]);
  const box = numbers(attr(root, "viewBox") ?? "");
  const paper = { width: size("width"), height: size("height") };
  if (!(paper.width > 0 && paper.height > 0) || box.length !== 4) return { reason: "no paper" };
  const denom = box[2]! / paper.width;
  if (!(denom > 0) || Math.abs(denom - box[3]! / paper.height) >= 0.01) return { reason: "scale unconfirmed" };
  return { paper, denom, origin: [box[0]!, box[1]!], box, family: attr(root, "font-family") ?? "sans-serif" };
}

export interface Limits {
  shapes: number;
  /** Each text is measured by its own small render. */
  texts: number;
  /** Counted steps of the passes that compare one list with another. */
  checks: number;
}
const FREE: Limits = {
  shapes: Number.POSITIVE_INFINITY,
  texts: Number.POSITIVE_INFINITY,
  checks: Number.POSITIVE_INFINITY,
};

/** `limits` are counts. Reading stops at the first one passed, before any further text is measured. */
export function readPage(svg: string, fonts: Fonts, limits: Limits = FREE): Page | { reason: string } {
  const sheet = readPaper(svg);
  if ("reason" in sheet) return sheet;
  const { box, family } = sheet;
  const tokens = [...svg.matchAll(/<(\/?)([A-Za-z]+)((?:\s[^<>]*)?)>|([^<>]+)/g)];
  if (tokens.reduce((n, t) => n + t[0].length, 0) !== svg.length) return { reason: "file damaged: a tag is cut off" };

  const shapes: Shape[] = [];
  const unreadable: Page["unreadable"] = [];
  const characters = new Set<string>();
  const open: string[] = [];
  const headings: { x: number; y: number; line: number; element: number }[] = [];
  let ground: Page["ground"] = [255, 255, 255];
  let texts = 0;
  let line = 1;
  let defs = 0;
  let depth = 0;
  let closed = false;
  let titleGroup = false;
  let groupStart = 0;
  let layer: string | null = null;
  let text: { start: number; line: number; value: string; attrs: string } | null = null;

  for (const [element, token] of tokens.entries()) {
    const here = line;
    line += token[0].split("\n").length - 1;
    const [, closing, name, attrs = "", chars] = token;
    if (shapes.length > limits.shapes) return { reason: `budget exhausted: more than ${limits.shapes} shapes` };
    if (chars !== undefined) {
      if (text) text.value += plainText(chars);
      else if (chars.trim() && !defs) return { reason: `file damaged: line ${here} has characters outside a text` };
      continue;
    }
    if (closed) return { reason: `file damaged: line ${here} comes after the end of the drawing` };
    if (closing) {
      if (open.pop() !== name) return { reason: `file damaged: line ${here} closes a <${name}> that is not open` };
      if (name === "svg") closed = true;
    } else if (!attrs.endsWith("/")) open.push(name!);
    if (name === "defs") defs += closing ? -1 : 1;
    if (defs || name === "defs" || name === "svg") continue;
    if (name === "g") {
      depth += closing ? -1 : 1;
      if (closing) {
        if (depth === 0) {
          if (titleGroup) for (const s of shapes.slice(groupStart)) s.role = "title block";
          layer = null;
          titleGroup = false;
        }
      } else if (depth === 1) {
        layer = attr(attrs, "id") ?? null;
        groupStart = shapes.length;
      }
      if (!closing && attr(attrs, "transform") !== undefined)
        unreadable.push({ line: here, why: "a transformed group" });
      continue;
    }
    if (name === "tspan") continue;
    if (name === "text") {
      if (!closing) {
        text = { start: token.index, line: here, value: "", attrs };
        continue;
      }
      if (!text) continue;
      const { value, start, attrs: own } = text;
      const source = svg.slice(start, token.index + token[0].length);
      const at = text.line;
      text = null;
      if (!value.trim()) continue;
      if (++texts > limits.texts) return { reason: `budget exhausted: more than ${limits.texts} texts to measure` };
      for (const ch of value) characters.add(ch);
      const options = fonts(value);
      if (!options) {
        unreadable.push({ line: at, why: "a text whose glyphs no bundled font has, so its extent is unknown" });
        continue;
      }
      let inked: { x: number; y: number; width: number; height: number } | undefined;
      try {
        inked = new Resvg(
          `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g font-family="${family}">${source}</g></svg>`,
          options,
        ).getBBox();
      } catch {
        unreadable.push({ line: at, why: "a text the renderer could not read" });
        continue;
      }
      if (!inked) {
        unreadable.push({ line: at, why: "a text that leaves no ink to measure" });
        continue;
      }
      // The box is measured in Roboto Regular. A viewer may set the same words in a wider face, and a
      // heading is drawn bold: the core's own width for the wider of the two is added on every side
      // the text could grow towards.
      const size = Number(attr(own, "font-size"));
      const turned = attr(own, "transform") !== undefined;
      const wide = Number.isFinite(size) ? inkWidth(value, size) : 0;
      const more = Math.max(0, wide - (turned ? Math.max(inked.width, inked.height) : inked.width));
      shapes.push({
        role: "text",
        line: at,
        element,
        kind: "box",
        x: inked.x - more,
        y: inked.y - (turned ? more : 0),
        width: inked.width + 2 * more,
        height: inked.height + (turned ? 2 * more : 0),
      });
      if (value === "LEGEND")
        headings.push({ x: Number(attr(own, "x")), y: Number(attr(own, "y")), line: at, element });
      continue;
    }
    if (closing) continue;
    const href = attr(attrs, "href") ?? attr(attrs, "xlink:href");
    if (href !== undefined && !href.startsWith("#")) {
      unreadable.push({ line: here, why: `<${name}> refers to "${href}", which is not in the file` });
      continue;
    }
    const placed = transform(attr(attrs, "transform"));
    const num = (key: string) => Number(attr(attrs, key) ?? 0);
    const fill = attr(attrs, "fill");
    const filled = fill !== "none" && name !== "line"; // An absent fill paints black. A line has no inside.
    const stroke = attr(attrs, "stroke");
    const zoom = placed?.zoom ?? 1;
    const half =
      stroke !== undefined && stroke !== "none" ? (Number(attr(attrs, "stroke-width") ?? 1) / 2) * zoom : null;
    let runs: Run[] | null = null;
    let stray = 0;
    const straight = (points: Point[], closed: boolean): Run[] => [{ points, closed, smooth: new Set() }];
    if (!placed) runs = null;
    else if (name === "line")
      runs = straight(
        [
          [num("x1"), num("y1")],
          [num("x2"), num("y2")],
        ],
        false,
      );
    else if (name === "rect") {
      const [x, y, w, h] = [num("x"), num("y"), num("width"), num("height")];
      // The page itself: the first thing the compiler paints is the sheet-sized ground.
      if (!shapes.length && x === box[0] && y === box[1] && w === box[2] && h === box[3] && half === null) {
        const rgb = fill?.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
        if (!rgb) return { reason: `line ${here}: the sheet's ground colour "${fill}" is not one this reader knows` };
        ground = [Number.parseInt(rgb[1]!, 16), Number.parseInt(rgb[2]!, 16), Number.parseInt(rgb[3]!, 16)];
        continue;
      }
      // Sheet furniture is one group each. The title block is the one that opens with its outline,
      // and the whole of that outline is taken, blank rows included.
      if (layer === null && depth === 1 && shapes.length === groupStart && !filled && half !== null && !placed.matrix) {
        titleGroup = true;
        shapes.push({ role: "title block", line: here, element, kind: "box", x, y, width: w, height: h });
      }
      runs = straight(
        [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ],
        true,
      );
    } else if (name === "polygon") {
      const v = numbers(attr(attrs, "points") ?? "");
      if (v.length >= 4 && v.length % 2 === 0) {
        runs = straight(
          Array.from({ length: v.length / 2 }, (_, k): Point => [v[2 * k]!, v[2 * k + 1]!]),
          true,
        );
      }
    } else if (name === "path") {
      const traced = trace(attr(attrs, "d") ?? "");
      if (traced) ({ runs, stray } = traced);
    } else if (name === "circle" && !placed.matrix) {
      const r = num("r");
      if (Number.isFinite(r) && r > 0 && (half !== null || filled)) {
        shapes.push({
          role: filled ? "fill" : "pen",
          line: here,
          element,
          kind: "ring",
          c: [num("cx"), num("cy")],
          r,
          half: half ?? 0,
          filled,
        });
      }
      continue;
    }
    if (
      !runs ||
      (half !== null && !Number.isFinite(half)) ||
      runs.some((r) => r.points.some((p) => !p.every(Number.isFinite)))
    ) {
      unreadable.push({ line: here, why: `<${name}> has a shape this reader cannot trace` });
      continue;
    }
    const join = attr(attrs, "stroke-linejoin") ?? "miter";
    const miterLimit = Number(attr(attrs, "stroke-miterlimit") ?? 4);
    for (const run of runs) {
      const points = run.points.map((p) => apply(placed!.matrix, p));
      if (filled && points.length >= 3) shapes.push({ role: "fill", line: here, element, kind: "area", ring: points });
      if (half === null && !(filled && stray > 0)) continue;
      // A curve's straight pieces are widened by how far the curve strays from them.
      const reach = (half ?? 0) + stray * zoom;
      const n = points.length;
      const ends = run.closed || filled ? n : n - 1;
      for (let k = 0; k < ends; k++) {
        shapes.push({
          role: half === null ? "fill" : "pen",
          line: here,
          element,
          kind: "edge",
          a: points[k]!,
          b: points[(k + 1) % n]!,
          half: reach,
        });
      }
      if (half === null || join !== "miter" || n < 3) continue;
      // A mitred corner reaches past both of its edges: half the pen over the sine of half the angle,
      // unless that passes the miter limit, where the corner is cut flat instead.
      for (let k = run.closed ? 0 : 1; k < (run.closed ? n : n - 1); k++) {
        if (run.smooth.has(k)) continue;
        const [p, q, r] = [points[(k + n - 1) % n]!, points[k]!, points[(k + 1) % n]!];
        const [ux, uy, vx, vy] = [p[0] - q[0], p[1] - q[1], r[0] - q[0], r[1] - q[1]];
        const lengths = Math.hypot(ux, uy) * Math.hypot(vx, vy);
        if (!lengths) continue;
        const sine = Math.sqrt(Math.max(0, (1 - (ux * vx + uy * vy) / lengths) / 2));
        if (sine >= 1 - 1e-9 || sine * miterLimit < 1) continue;
        shapes.push({ role: "pen", line: here, element, kind: "ring", c: q, r: reach / sine, half: 0, filled: true });
      }
    }
  }
  if (!closed || open.length) return { reason: "file damaged: the drawing never closes" };

  // An existing legend is the smallest stroked four-sided outline around a LEGEND heading.
  // Its whole interior is taken, not only the ink inside it.
  const rings = new Map<number, Point[]>();
  for (const s of shapes) {
    if (s.kind !== "edge" || s.role !== "pen") continue;
    const ring = rings.get(s.element) ?? [];
    ring.push(s.a);
    rings.set(s.element, ring);
  }
  const extent = (ring: Point[]) => {
    let [x1, y1, x2, y2] = [ring[0]![0], ring[0]![1], ring[0]![0], ring[0]![1]];
    for (const [x, y] of ring) [x1, y1, x2, y2] = [Math.min(x1, x), Math.min(y1, y), Math.max(x2, x), Math.max(y2, y)];
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  };
  const outlines = [...rings].flatMap(([element, ring]) => (ring.length === 4 ? [{ element, ...extent(ring) }] : []));
  if (headings.length * outlines.length > limits.checks) {
    return { reason: `budget exhausted: more than ${limits.checks} steps to find the legends` };
  }
  for (const heading of headings) {
    let best: (typeof outlines)[number] | null = null;
    for (const e of outlines) {
      if (heading.x < e.x || heading.x > e.x + e.width || heading.y < e.y || heading.y > e.y + e.height) continue;
      if (!best || e.width * e.height < best.width * best.height) best = e;
    }
    if (best) {
      const { x, y, width, height } = best;
      shapes.push({
        role: "existing legend",
        line: heading.line,
        element: heading.element,
        kind: "box",
        x,
        y,
        width,
        height,
      });
    }
  }
  // A frame is a stroked, unfilled four-sided outline spanning most of the sheet in both directions.
  const filledElements = new Set(shapes.flatMap((s) => (s.kind === "area" ? [s.element] : [])));
  const frames = new Set(
    outlines.flatMap((e) =>
      e.width >= 0.8 * box[2]! && e.height >= 0.8 * box[3]! && !filledElements.has(e.element) ? [e.element] : [],
    ),
  );
  if (frames.size) for (const s of shapes) if (frames.has(s.element)) s.role = "frame";
  return { ...sheet, ground, shapes, unreadable, characters: [...characters].join("") };
}
