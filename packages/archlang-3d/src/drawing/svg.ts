/**
 * Writes a drawing as SVG (card DS13): marks in millimetres on the sheet, layer by layer in the order
 * given, one user unit a millimetre. It knows nothing of what is drawn. Pure: the same marks are the same
 * bytes, every number goes through {@link num}, and no clock, version or id generator is read.
 */
import { FONTS, INK, PAPER, type PenName, PENS } from "./style.js";

/** A straight line, `[x0, y0, x1, y1]`. */
export type Seg = readonly [x0: number, y0: number, x1: number, y1: number];
/** A rectangle, `[x, y, width, height]`. */
export type Box = readonly [x: number, y: number, w: number, h: number];
/** Four corners in turn, `[x0, y0, x1, y1, x2, y2, x3, y3]`: a cut area a sloping foot leans. */
export type Quad = readonly [number, number, number, number, number, number, number, number];

export type Mark =
  | { t: "lines"; pen: PenName; segs: readonly Seg[]; dash?: readonly number[]; name?: string }
  | { t: "fill"; boxes: readonly Box[]; quads?: readonly Quad[]; fill: string; name?: string }
  | { t: "circle"; pen: PenName; x: number; y: number; r: number }
  | {
      t: "text";
      /** The baseline's anchor. */
      x: number;
      y: number;
      size: number;
      text: string;
      anchor?: "middle" | "end";
      bold?: boolean;
      /** Turned a quarter anticlockwise about the anchor, to read from the right. */
      upright?: boolean;
    };

export interface Layer {
  name: string;
  marks: readonly Mark[];
}

export interface Drawing {
  /** The page (mm). */
  w: number;
  h: number;
  /** What a screen reader is told. */
  title: string;
  /** Facts for a reader of the file, `data-<key>` on the root. */
  data: Readonly<Record<string, string>>;
  layers: readonly Layer[];
}

/** A number as every one in the file is written: a thousandth of a millimetre, no `-0`, no exponent. */
export const num = (v: number): string => String((v < 0 ? -Math.round(-v * 1000) : Math.round(v * 1000)) / 1000 + 0);

/** `s` as XML text or an attribute's value: escaped, on one line, with no character XML 1.0 forbids. */
export function xml(s: string): string {
  let out = "";
  for (const ch of s) {
    const c = ch.codePointAt(0) as number;
    if (ch === "&") out += "&amp;";
    else if (ch === "<") out += "&lt;";
    else if (ch === ">") out += "&gt;";
    else if (ch === '"') out += "&quot;";
    else if (ch === "'") out += "&#39;";
    else if (ch === "\n" || ch === "\r" || ch === "\t") out += " ";
    else out += c < 0x20 || (c >= 0xd800 && c <= 0xdfff) || c === 0xfffe || c === 0xffff ? "\ufffd" : ch;
  }
  return out;
}

const named = (name: string | undefined): string => (name ? ` class="${xml(name)}"` : "");

function markOf(m: Mark): string {
  if (m.t === "lines") {
    const d = m.segs
      .map(([x0, y0, x1, y1]) => {
        const [a, b, c, e] = [num(x0), num(y0), num(x1), num(y1)];
        return `M${a} ${b}${b === e ? `H${c}` : a === c ? `V${e}` : `L${c} ${e}`}`;
      })
      .join("");
    const dash = m.dash ? ` stroke-dasharray="${m.dash.map(num).join(" ")}"` : "";
    return `<path${named(m.name)} d="${d}" stroke-width="${num(PENS[m.pen])}"${dash}/>`;
  }
  if (m.t === "fill") {
    // One path: boxes that share a side are filled as one area, with no hairline between them.
    const d = m.boxes.map(([x, y, w, h]) => `M${num(x)} ${num(y)}H${num(x + w)}V${num(y + h)}H${num(x)}Z`).join("");
    // A quad goes round the way a box does (clockwise on the sheet, y down), or under the nonzero rule one
    // that overlaps a box or another quad would cut a hole in it: the other way round it is written backwards.
    const q = (m.quads ?? [])
      .map((c) => {
        let twice = 0;
        for (let i = 0; i < 8; i += 2) {
          const j = (i + 2) % 8;
          twice += (c[i] as number) * (c[j + 1] as number) - (c[j] as number) * (c[i + 1] as number);
        }
        const rest = twice < 0 ? [6, 4, 2] : [2, 4, 6];
        return `M${num(c[0])} ${num(c[1])}L${rest.map((i) => `${num(c[i] as number)} ${num(c[i + 1] as number)}`).join(" ")}Z`;
      })
      .join("");
    return `<path${named(m.name)} d="${d}${q}" fill="${m.fill}" stroke="none"/>`;
  }
  if (m.t === "circle")
    return `<circle cx="${num(m.x)}" cy="${num(m.y)}" r="${num(m.r)}" stroke-width="${num(PENS[m.pen])}"/>`;
  const [x, y] = [num(m.x), num(m.y)];
  const anchor = m.anchor ? ` text-anchor="${m.anchor}"` : "";
  const turn = m.upright ? ` transform="rotate(-90 ${x} ${y})"` : "";
  const bold = m.bold ? ' font-weight="bold"' : "";
  return `<text x="${x}" y="${y}" font-size="${num(m.size)}"${anchor}${bold}${turn} fill="${INK}" stroke="none">${xml(m.text)}</text>`;
}

const isEmpty = (m: Mark): boolean =>
  (m.t === "lines" && m.segs.length === 0) || (m.t === "fill" && m.boxes.length === 0 && !m.quads?.length);

export function writeSvg({ w, h, title, data, layers }: Drawing): string {
  const facts = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${xml(v)}"`)
    .join("");
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(w)}mm" height="${num(h)}mm" viewBox="0 0 ${num(w)} ${num(h)}" role="img"${facts}>`,
    `<title>${xml(title)}</title>`,
    `<rect width="${num(w)}" height="${num(h)}" fill="${PAPER}"/>`,
    ...layers.flatMap((l) => [
      `<g data-layer="${xml(l.name)}" fill="none" stroke="${INK}" stroke-linecap="square" font-family="${xml(FONTS)}">`,
      ...l.marks.filter((m) => !isEmpty(m)).map(markOf),
      "</g>",
    ]),
    "</svg>",
    "",
  ].join("\n");
}
