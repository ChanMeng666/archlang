/**
 * Measure one delivered sheet: the SVG the default plan view writes for a plan with `paper`.
 * Facts only. No convention is known here, so nothing in this file can pass or fail a drawing.
 * Not a general SVG reader: anything outside the compiler's own output is reported as damage.
 */
import { sha256 } from "../dxf-receiver/receiver.js";

/** Where a fact was read: the 1-based line of the delivered file. */
export interface Pen {
  layer: string | null; // null: sheet furniture drawn outside every CAD layer
  model: number; // stroke-width as written, in model units
  count: number;
  line: number;
}
export interface TextRun {
  layer: string | null;
  value: string;
  size: number | null; // font-size as written; null when no element on the way up carries one
  line: number;
}
export interface Sheet {
  width: [number, string] | null;
  height: [number, string] | null;
  viewBox: number[] | null;
  /** Model units per paper millimetre on each axis, when the unit converts to millimetres. */
  ratio: [number, number] | null;
  /** The scale denominator, only when both axes agree. */
  denom: number | null;
  reason: string | null;
}
export interface Facts {
  svgSha256: string;
  sheet: Sheet;
  layers: string[];
  pens: Pen[];
  texts: TextRun[];
  /** Label and value of each title block row, or null when the sheet has no title block. */
  titleBlock: Record<string, string> | null;
}
export interface Damage {
  svgSha256: string;
  damaged: { line: number; what: string }[];
}

const MM_PER: Record<string, number> = { mm: 1, cm: 10, in: 25.4 };
const attr = (attrs: string, key: string) => attrs.match(new RegExp(`\\s${key}="([^"]*)"`))?.[1];
const plainText = (s: string) =>
  s.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");

function length(raw: string | undefined): [number, string] | null {
  const m = raw?.match(/^(\d+(?:\.\d+)?)([a-z]*)$/);
  return m ? [Number(m[1]), m[2]!] : null;
}

function readSheet(root: string): Sheet {
  const width = length(attr(root, "width"));
  const height = length(attr(root, "height"));
  const box = attr(root, "viewBox")?.split(" ").map(Number) ?? null;
  const viewBox = box?.length === 4 && box.every(Number.isFinite) && box[2]! > 0 && box[3]! > 0 ? box : null;
  const sheet: Sheet = { width, height, viewBox, ratio: null, denom: null, reason: null };
  if (!width || !height || !viewBox) return { ...sheet, reason: "no sheet size or viewBox" };
  if (!width[1] && !height[1]) return { ...sheet, reason: "no paper: the size carries no unit" };
  const mm = [width, height].map(([n, unit]) => n * (MM_PER[unit] ?? Number.NaN));
  if (!mm.every(Number.isFinite)) return { ...sheet, reason: "unknown length unit" };
  const ratio: [number, number] = [viewBox[2]! / mm[0]!, viewBox[3]! / mm[1]!];
  // The same tolerance the paper-text probe uses to confirm a scale before it measures anything.
  const agree = Math.abs(ratio[0] - ratio[1]) < 0.01;
  return {
    ...sheet,
    ratio,
    denom: agree ? ratio[0] : null,
    reason: agree ? null : "scale unconfirmed: the axes disagree",
  };
}

/** Read the bytes as delivered. Returns facts, or the places where the file is not a whole sheet. */
export function measure(svg: string): Facts | Damage {
  const svgSha256 = sha256(svg);
  const damaged: Damage["damaged"] = [];
  const layers: string[] = [];
  const pens = new Map<string, Pen>();
  const texts: TextRun[] = [];
  const groups: { rows: Map<string, { label?: string; value?: string }> }[] = [];
  let sheet: Sheet | null = null;
  let line = 1;
  let at = 0;
  let defs = 0;
  let closed = false;
  const open: {
    name: string;
    layer: string | null;
    size: number | null;
    group: number | null;
    y: string | null;
    end: boolean;
  }[] = [];

  for (const token of svg.matchAll(/<(\/?)([A-Za-z]+)((?:\s[^<>]*)?)>|([^<>]+)/g)) {
    if (token.index !== at) damaged.push({ line, what: "a tag is cut off" });
    at = token.index + token[0].length;
    const here = line;
    line += token[0].split("\n").length - 1;
    const [, closing, name, attrs = "", chars] = token;
    const top = open.at(-1);
    if (chars !== undefined) {
      if (!chars.trim()) continue;
      if (!top || (top.name !== "text" && top.name !== "tspan")) {
        damaged.push({ line: here, what: "characters outside a text element" });
        continue;
      }
      if (defs) continue;
      const value = plainText(chars);
      texts.push({ layer: top.layer, value, size: top.size, line: here });
      if (top.group !== null && top.y !== null) {
        const rows = groups[top.group]!.rows;
        const row = rows.get(top.y) ?? {};
        row[top.end ? "value" : "label"] = value;
        rows.set(top.y, row);
      }
      continue;
    }
    if (closed) damaged.push({ line: here, what: "content after the end of the drawing" });
    if (closing) {
      if (top?.name !== name) damaged.push({ line: here, what: `</${name}> closes nothing` });
      else open.pop();
      if (name === "defs") defs--;
      if (name === "svg" && !open.length) closed = true;
      continue;
    }
    if (!open.length) {
      if (name !== "svg") damaged.push({ line: here, what: "the file does not start with <svg>" });
      else sheet = readSheet(attrs);
    }
    const raw = attr(attrs, "font-size");
    const size = raw === undefined ? (top?.size ?? null) : Number(raw);
    // The compiler writes a zero-size space between the lines of a wrapped label.
    if (raw !== undefined && !(Number.isFinite(size) && size! >= 0)) {
      damaged.push({ line: here, what: `font-size "${raw}" is not a number` });
    }
    let layer = top?.layer ?? null;
    let group = top?.group ?? null;
    if (name === "g") {
      const id = attr(attrs, "id");
      if (id !== undefined) {
        layer = id;
        layers.push(id);
      } else if (layer === null && open.length === 1) {
        group = groups.push({ rows: new Map() }) - 1;
      }
    }
    if (name === "defs") defs++;
    const stroke = attr(attrs, "stroke");
    const pen = attr(attrs, "stroke-width");
    if (!defs && stroke !== undefined && stroke !== "none") {
      const model = Number(pen);
      // An unstated pen is the renderer's default: there is no number in the file to measure.
      if (pen === undefined) {
      } else if (!(Number.isFinite(model) && model > 0)) {
        damaged.push({ line: here, what: `stroke-width "${pen}" is not a positive number` });
      } else {
        const key = JSON.stringify([layer, model]);
        const row = pens.get(key);
        if (row) row.count++;
        else pens.set(key, { layer, model, count: 1, line: here });
      }
    }
    if (attrs.endsWith("/")) continue;
    open.push({
      name: name!,
      layer,
      size,
      group,
      y: attr(attrs, "y") ?? null,
      end: attr(attrs, "text-anchor") === "end",
    });
  }
  if (at !== svg.trimEnd().length && at !== svg.length) damaged.push({ line, what: "a tag is cut off" });
  if (!closed) damaged.push({ line, what: "the drawing never closes" });
  if (damaged.length || !sheet) return { svgSha256, damaged };

  // The title block is the one piece of sheet furniture whose first row is labelled PROJECT.
  const block = groups.find((g) => [...g.rows.values()][0]?.label === "PROJECT");
  const titleBlock = block
    ? Object.fromEntries(
        [...block.rows.values()].filter((r) => r.label !== undefined).map((r) => [r.label!, r.value ?? ""]),
      )
    : null;
  return { svgSha256, sheet, layers, pens: [...pens.values()], texts, titleBlock };
}
