/**
 * A section's, an elevation's or a roof plan's SVG read back (cards DS13, DS23): its layers, lines (with their pen
 * and dash), filled boxes and texts in millimetres, off the file's own text. It shares nothing with `src/drawing/`, so what `drawing.test.ts`
 * finds is what a reader of the sheet finds.
 */
export interface SvgText {
  layer: string;
  x: number;
  y: number;
  size: number;
  anchor: string;
  upright: boolean;
  /** As a reader sees it: the escapes undone. */
  text: string;
}
export interface SvgLine {
  layer: string;
  /** The `class` of its path, empty where it has none. */
  name: string;
  /** Its path's `stroke-width`, and its `stroke-dasharray` (empty where it is solid). */
  width: number;
  dash: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface Sheet {
  w: number;
  h: number;
  denom: number;
  title: string;
  layers: string[];
  lines: SvgLine[];
  boxes: Array<{ x: number; y: number; w: number; h: number }>;
  /** A filled shape of more than a box's corners (a leaning cut, `Cell.top`), as its corners. */
  shapes: Array<Array<[number, number]>>;
  circles: Array<{ x: number; y: number; r: number }>;
  texts: SvgText[];
}

const ENTITY: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };
const read = (s: string): string => s.replace(/&(?:lt|gt|quot|#39|amp);/g, (e) => ENTITY[e] as string);

/** Every element is one the writer is known to make, its tags closed in order: anything else throws. */
export function readSheet(svg: string): Sheet {
  const open: string[] = [];
  const out: Sheet = {
    w: 0,
    h: 0,
    denom: 0,
    title: "",
    layers: [],
    lines: [],
    boxes: [],
    shapes: [],
    circles: [],
    texts: [],
  };
  let layer = "";
  const token = /<(\/?)([a-z]+)((?:\s[a-zA-Z-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy;
  let text: Omit<SvgText, "text"> | undefined;
  let at = 0;
  for (let m = token.exec(svg); m; m = token.exec(svg)) {
    at = token.lastIndex;
    const [, closing, tag = "", rest = "", alone, words] = m;
    if (words !== undefined) {
      if (/&(?!(?:lt|gt|quot|#39|amp);)/.test(words)) throw new Error(`a bare & in ${words}`);
      const inside = open[open.length - 1];
      if (inside === "title") out.title = read(words);
      else if (inside === "text" && text) out.texts.push({ ...text, text: read(words) });
      else if (words.trim() !== "") throw new Error(`stray text ${words}`);
      continue;
    }
    if (closing) {
      if (open.pop() !== tag) throw new Error(`</${tag}> closes nothing`);
      continue;
    }
    if (!["svg", "title", "rect", "g", "path", "circle", "text"].includes(tag)) throw new Error(`<${tag}>`);
    const a = new Map([...rest.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((x) => [x[1] as string, read(x[2] as string)]));
    const n = (k: string): number => {
      const v = Number.parseFloat(a.get(k) ?? "");
      if (!Number.isFinite(v)) throw new Error(`<${tag}> ${k}=${a.get(k)}`);
      return v;
    };
    if (tag === "svg") [out.w, out.h, out.denom] = [n("width"), n("height"), Number(a.get("data-scale")?.slice(2))];
    else if (tag === "g") {
      layer = a.get("data-layer") ?? "";
      out.layers.push(layer);
    } else if (tag === "text")
      text = {
        layer,
        x: n("x"),
        y: n("y"),
        size: n("font-size"),
        anchor: a.get("text-anchor") ?? "start",
        upright: a.has("transform"),
      };
    else if (tag === "circle") out.circles.push({ x: n("cx"), y: n("cy"), r: n("r") });
    else if (tag === "path") {
      const subs = (a.get("d") ?? "").match(/M[^M]+/g) ?? [];
      for (const s of subs) {
        const box = /^M(\S+) (\S+)H(\S+)V(\S+)H(\S+)Z$/.exec(s);
        if (box) {
          const [x, y, x1, y1] = box.slice(1, 5).map(Number) as [number, number, number, number];
          out.boxes.push({ x, y, w: x1 - x, h: y1 - y });
          continue;
        }
        const shape = /^M(\S+) (\S+)L((?:\S+ \S+ ){2,}\S+ \S+)Z$/.exec(s);
        if (shape) {
          const xs = `${shape[1]} ${shape[2]} ${shape[3]}`.split(" ").map(Number);
          if (!xs.every(Number.isFinite)) throw new Error(`path ${s}`);
          out.shapes.push(xs.flatMap((x, i) => (i % 2 === 0 ? [[x, xs[i + 1] as number] as [number, number]] : [])));
          continue;
        }
        const line = /^M(\S+) ([^\sHVL]+)(?:H(\S+)|V(\S+)|L(\S+) (\S+))$/.exec(s);
        if (!line) throw new Error(`path ${s}`);
        const [x0, y0] = [Number(line[1]), Number(line[2])];
        const [x1, y1] = [Number(line[3] ?? line[5] ?? x0), Number(line[4] ?? line[6] ?? y0)];
        if (![x0, y0, x1, y1].every(Number.isFinite)) throw new Error(`path ${s}`);
        out.lines.push({
          layer,
          name: a.get("class") ?? "",
          width: Number(a.get("stroke-width")),
          dash: a.get("stroke-dasharray") ?? "",
          x0,
          y0,
          x1,
          y1,
        });
      }
    }
    if (!alone) open.push(tag);
  }
  if (at !== svg.length || open.length > 0) throw new Error(`not read past ${at}: ${svg.slice(at, at + 60)}`);
  return out;
}

/** At least the room a text takes: no character of a sans-serif face is wider than this. */
function boxOf(t: SvgText): [number, number, number, number] {
  let em = 0;
  for (const ch of t.text) {
    const c = ch.codePointAt(0) as number;
    em +=
      c >= 0x2e80
        ? 1
        : /[mwMW@%]/.test(ch)
          ? 0.95
          : /[A-Z±+…]/.test(ch)
            ? 0.73
            : /[ijl.,:;'()\s]/.test(ch)
              ? 0.34
              : 0.57;
  }
  const w = em * t.size;
  const from = t.anchor === "middle" ? -w / 2 : t.anchor === "end" ? -w : 0;
  const [up, down] = [0.8 * t.size, 0.2 * t.size];
  return t.upright
    ? [t.x - up, t.y - from - w, t.x + down, t.y - from]
    : [t.x + from, t.y - up, t.x + from + w, t.y + down];
}

/** Every pair of texts that lie on one another, and every text that runs off the page. */
export function crowded({ texts, w, h }: Pick<Sheet, "texts" | "w" | "h">): string[] {
  const boxes = texts.map(boxOf);
  return boxes.flatMap((a, i) => [
    ...(a[0] < 0 || a[1] < 0 || a[2] > w || a[3] > h ? [`off the page: ${texts[i]?.text}`] : []),
    ...boxes.slice(i + 1).flatMap((b, k) => {
      const clear = a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
      return clear ? [] : [`${texts[i]?.text} | ${texts[i + 1 + k]?.text}`];
    }),
  ]);
}

/**
 * The building's left end on the sheet (mm): where its highest line starts, the roof's, on a plan whose roof has
 * no overhang. Its leftmost line may be an end wall's casing or sill, which stands proud of the wall.
 */
export function leftEnd(s: Sheet): number {
  const drawn = s.lines.filter((l) => l.layer === "projection" || l.name === "cut");
  const top = drawn.reduce((y, l) => Math.min(y, l.y0, l.y1), Number.POSITIVE_INFINITY);
  const roof = drawn.filter((l) => l.y0 === top && l.y1 === top).flatMap((l) => [l.x0, l.x1]);
  return roof.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
}

/**
 * The middle (mm of the building from its left end) of what upright thin lines frame between `from` and `to`,
 * both in from the left end: an opening and its casing, alike on both its sides.
 */
export function framedAt(s: Sheet, from: number, to: number): number {
  const left = leftEnd(s);
  const at = s.lines
    .filter((l) => l.layer === "projection" && l.name === "edge" && l.x0 === l.x1)
    .map((l) => (l.x0 - left) * s.denom)
    .filter((u) => u > from && u < to);
  if (at.length < 2) throw new Error(`${at.length} upright lines between ${from} and ${to}`);
  return (at.reduce((a, b) => Math.min(a, b)) + at.reduce((a, b) => Math.max(a, b))) / 2;
}

/** Each level mark's figure, and how far (mm of the building) its tick stands over the ground line. */
export function levelMarks(s: Sheet): Array<[figure: string, above: number]> {
  const ground = s.lines.find((l) => l.layer === "ground")?.y0 as number;
  // A mark's own tick is its leftmost line, and starts where every other mark's does.
  const ticks = s.lines.filter((l) => l.name === "levels");
  const x = ticks.reduce((a, l) => Math.min(a, l.x0), Number.POSITIVE_INFINITY);
  const ys = ticks.filter((l) => l.x0 === x).map((l) => l.y0);
  const figures = s.texts.filter((t) => /^[±+-]\d+\.\d{3} /.test(t.text)).map((t) => t.text);
  if (ys.length !== figures.length) throw new Error(`${ys.length} ticks, ${figures.length} figures`);
  return figures.map((f, i) => [f, Math.round((ground - (ys[i] as number)) * s.denom)]);
}
