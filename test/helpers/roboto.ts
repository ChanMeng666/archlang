/**
 * Roboto Regular's own advances, read from `assets/fonts/Roboto-Regular.ttf` through a small OpenType
 * reader (`head` for the em, `cmap` for the glyph, `hmtx` for the advance): what the PNG and the PDF
 * draw, measured without the compiler's width tables.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT } from "./corpus.js";

const font = readFileSync(join(REPO_ROOT, "assets", "fonts", "Roboto-Regular.ttf"));

/** The byte offset of a table, from the directory at the head of the file. */
function table(tag: string): number {
  const n = font.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    if (font.toString("latin1", at, at + 4) === tag) return font.readUInt32BE(at + 8);
  }
  throw new Error(`no ${tag} table`);
}

export const unitsPerEm = font.readUInt16BE(table("head") + 18);

/** The glyph of a BMP code point, through the format 4 subtable of the Windows Unicode cmap. */
export function glyphOf(cp: number): number {
  const cmap = table("cmap");
  const n = font.readUInt16BE(cmap + 2);
  for (let i = 0; i < n; i++) {
    const at = cmap + 4 + i * 8;
    const sub = cmap + font.readUInt32BE(at + 4);
    if (font.readUInt16BE(at) !== 3 || font.readUInt16BE(at + 2) !== 1 || font.readUInt16BE(sub) !== 4) continue;
    const segX2 = font.readUInt16BE(sub + 6);
    const ends = sub + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let s = 0; s < segX2; s += 2) {
      if (cp > font.readUInt16BE(ends + s)) continue;
      const start = font.readUInt16BE(starts + s);
      if (cp < start) return 0;
      const delta = font.readUInt16BE(deltas + s);
      const range = font.readUInt16BE(ranges + s);
      if (range === 0) return (cp + delta) & 0xffff;
      const g = font.readUInt16BE(ranges + s + range + (cp - start) * 2);
      return g === 0 ? 0 : (g + delta) & 0xffff;
    }
  }
  throw new Error("no format 4 cmap");
}

/** A glyph's advance, in font units. */
export function advance(glyph: number): number {
  const metrics = font.readUInt16BE(table("hhea") + 34);
  return font.readUInt16BE(table("hmtx") + Math.min(glyph, metrics - 1) * 4);
}

/** The width Roboto draws `text` at, kerning left out. A character it lacks (the CJK ones) is an em. */
export function robotoWidth(text: string, size: number): number {
  let w = 0;
  for (const ch of text) {
    const g = glyphOf(ch.codePointAt(0)!);
    w += g === 0 ? 1 : advance(g) / unitsPerEm;
  }
  return w * size;
}
