/**
 * A reader of PDF content streams that shares nothing with the exporter: it tokenises the operators
 * (ISO 32000-1 7.8.2) and walks them through the graphics objects of 8.2 (figure 9).
 */

import { inflateSync } from "node:zlib";

export interface PdfOperator {
  op: string;
  args: string[];
}

/** One mark on the page: a painted path or a shown string, with the state it is drawn in. */
export interface PdfPaint {
  op: string;
  /** Operands of the last `scn` / `SCN`, e.g. `1 0 0` or `1 0 0 /P1`. */
  fill: string;
  stroke: string;
  /** The `ca` / `CA` in force. */
  fillAlpha: number;
  strokeAlpha: number;
}

const PATH = new Set(["m", "l", "c", "v", "y", "h", "re"]);
const PAINT = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*", "n"]);
const CLIP = new Set(["W", "W*"]);

/** The operators of one content stream, in order. Strings and arrays are one operand each. */
export function pdfOperators(stream: string): PdfOperator[] {
  const out: PdfOperator[] = [];
  let args: string[] = [];
  let array: string[] | null = null;
  const token = /\s+|\[|\]|<[0-9A-Fa-f\s]*>|\/[^\s[\]<>()/%{}]*|[^\s[\]<>()/%{}]+/y;
  while (token.lastIndex < stream.length) {
    const at = token.lastIndex;
    const t = token.exec(stream)?.[0];
    if (t === undefined) throw new Error(`unreadable content stream at ${at}: ${stream.slice(at, at + 40)}`);
    if (t.trim() === "") continue;
    if (t === "[") array = [];
    else if (t === "]") {
      args.push(`[${array!.join(" ")}]`);
      array = null;
    } else if (array) array.push(t);
    else if (/^[</+\-.0-9]/.test(t)) args.push(t);
    else {
      out.push({ op: t, args });
      args = [];
    }
  }
  if (args.length || array) throw new Error("content stream ends inside an operator");
  return out;
}

/** Each place the operators leave the order 8.2 allows, as `before > after`; empty when they keep it. */
export function pdfOrderFaults(ops: readonly PdfOperator[]): string[] {
  const faults: string[] = [];
  let state: "page" | "path" | "clip" | "text" = "page";
  let depth = 0;
  let prev = "start";
  for (const { op } of ops) {
    let ok = true;
    if (state === "path" || state === "clip") {
      if (PAINT.has(op)) state = "page";
      else if (state === "path" && CLIP.has(op)) state = "clip";
      else ok = state === "path" && PATH.has(op);
    } else if (op === "m" || op === "re") {
      ok = state === "page";
      state = "path";
    } else if (PATH.has(op) || PAINT.has(op) || CLIP.has(op)) ok = false;
    else if (op === "BT" || op === "ET") {
      ok = state === (op === "BT" ? "page" : "text");
      state = op === "BT" ? "text" : "page";
    } else if (op === "q" || op === "Q" || op === "cm") {
      ok = state === "page";
      if (op !== "cm") depth += op === "q" ? 1 : -1;
      if (depth < 0) ok = false;
    }
    if (!ok) faults.push(`${prev} > ${op}`);
    prev = op;
  }
  if (state !== "page" || depth !== 0) faults.push(`${prev} > end`);
  return faults;
}

/** Every indirect object of a PDF: its dictionary text and, where it has one, its inflated stream. */
export function pdfObjects(pdf: Uint8Array): Map<string, { dict: string; stream?: string }> {
  const buf = Buffer.from(pdf);
  const text = buf.toString("latin1");
  const xref = Number(
    text
      .slice(text.lastIndexOf("startxref") + 9)
      .trim()
      .split(/\s/)[0],
  );
  const out = new Map<string, { dict: string; stream?: string }>();
  // The cross-reference table, so bytes inside a compressed stream are never taken for an object.
  for (const m of text.slice(xref).matchAll(/^(\d{10}) \d{5} n/gm)) {
    const at = Number(m[1]);
    const id = text.slice(at, text.indexOf(" ", at));
    const end = text.indexOf("endobj", at);
    const open = text.indexOf("\nstream\n", at);
    if (open < 0 || open > end) {
      out.set(id, { dict: text.slice(at, end) });
      continue;
    }
    const dict = text.slice(at, open);
    const raw = buf.subarray(open + 8, open + 8 + Number(/\/Length (\d+)/.exec(dict)![1]));
    out.set(id, { dict, stream: (dict.includes("/FlateDecode") ? inflateSync(raw) : raw).toString("latin1") });
  }
  return out;
}

/**
 * The file's header version, every content stream (the pages' and the tiling patterns'), and what the
 * pages paint. Alpha comes from the `gs` resource in force, saved and restored by `q` and `Q`.
 */
export function readPdf(pdf: Uint8Array): {
  version: string;
  streams: { name: string; ops: PdfOperator[] }[];
  paints: PdfPaint[];
  /** Does any graphics-state dictionary set an opacity? */
  hasAlpha: boolean;
} {
  const objects = pdfObjects(pdf);
  const streams: { name: string; ops: PdfOperator[] }[] = [];
  const paints: PdfPaint[] = [];
  let hasAlpha = false;
  for (const [id, { dict, stream }] of objects) {
    if (/\/(?:ca|CA) /.test(dict)) hasAlpha = true;
    if (dict.includes("/PatternType 1")) streams.push({ name: `pattern ${id}`, ops: pdfOperators(stream!) });
    if (!/\/Type \/Page\b/.test(dict)) continue;
    const ops = pdfOperators(objects.get(/\/Contents (\d+) 0 R/.exec(dict)![1]!)!.stream!);
    streams.push({ name: `page ${id}`, ops });
    const resources = objects.get(/\/Resources (\d+) 0 R/.exec(dict)![1]!)!.dict;
    const gstate = new Map(
      [...resources.matchAll(/\/(Gs\d+) (\d+) 0 R/g)].map((m) => [m[1]!, objects.get(m[2]!)!.dict]),
    );
    let now = { fill: "", stroke: "", fillAlpha: 1, strokeAlpha: 1 };
    const saved: (typeof now)[] = [];
    for (const { op, args } of ops) {
      if (op === "q") saved.push({ ...now });
      else if (op === "Q") now = saved.pop()!;
      else if (op === "scn") now.fill = args.join(" ");
      else if (op === "SCN") now.stroke = args.join(" ");
      else if (op === "gs") {
        const d = gstate.get(args[0]!.slice(1))!;
        now.fillAlpha = Number(/\/ca ([\d.]+)/.exec(d)?.[1] ?? now.fillAlpha);
        now.strokeAlpha = Number(/\/CA ([\d.]+)/.exec(d)?.[1] ?? now.strokeAlpha);
      } else if (op === "TJ" || (PAINT.has(op) && op !== "n")) paints.push({ op, ...now });
    }
  }
  return { version: Buffer.from(pdf).toString("latin1", 5, 8), streams, paints, hasAlpha };
}
