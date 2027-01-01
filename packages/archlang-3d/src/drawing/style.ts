/**
 * The pens and lettering of a drawing (card DS13), in millimetres on the sheet. Project conventions: no
 * drafting standard is claimed, because the texts of GB/T 50001 and GB/T 50104 were not readable. The
 * heavy and thin pens and the page margin are the core's own (`SHEET_MM`), so a section lies beside its
 * plan in one hand.
 *
 * A pen is chosen by what a line is, never by how far away it is.
 */
import { SHEET_MM } from "@chanmeng666/archlang";
import { clusterEnd } from "./cluster.js";

export type PenName = "cut" | "outline" | "edge" | "ground" | "thin";
/** `cut`: what the plane cuts. `outline`: what is seen against nothing. `edge`: any other seen line. */
export const PENS: Readonly<Record<PenName, number>> = {
  cut: SHEET_MM.heavy,
  outline: 0.35,
  edge: SHEET_MM.thin,
  ground: 0.7,
  thin: SHEET_MM.thin,
};
export const INK = "#111111";
/** What the plane cuts of the structure is filled with. */
export const POCHE = "#6b6b6b";
export const PAPER = "#ffffff";
export const MARGIN = SHEET_MM.margin;
/** Text heights. */
export const TEXT = { title: 5, name: 3.5, note: 2.5, dim: SHEET_MM.dimText, axis: 3.5 } as const;
/** One text row in text heights, its descenders and the gap to the next in it. */
export const ROW = 1.5;
export const FONTS =
  "Helvetica, Arial, 'Microsoft YaHei', 'PingFang SC', 'Noto Sans CJK SC', 'Noto Sans SC', sans-serif";

const NARROW = new Set("ijl.,:;'|!()[] ");
const BROAD = new Set("mwMW@%&");
/** At least what `text` takes up at `size`: no font is measured, so each character counts for a wide one. */
export function widthOf(text: string, size: number): number {
  let em = 0;
  for (const ch of text) {
    const c = ch.codePointAt(0) as number;
    if (c > 0x7e) em += c < 0x2e80 && c !== 0x2014 ? 0.75 : 1;
    else if (NARROW.has(ch)) em += 0.38;
    else if (BROAD.has(ch)) em += 1.1;
    else em += c >= 0x41 && c <= 0x5a ? 0.76 : 0.6;
  }
  return em * size;
}

/** `text` by the letters a reader sees: an emoji, a flag or a letter with its marks is one. */
function* lettersOf(text: string): Generator<string> {
  for (let i = 0, end = 0; i < text.length; i = end) {
    end = clusterEnd(text, i);
    yield text.slice(i, end);
  }
}

/** `text` cut to `width` at `size`, an ellipsis for the rest. */
export function fitText(text: string, size: number, width: number): string {
  if (widthOf(text, size) <= width) return text;
  let out = "";
  for (const ch of lettersOf(text)) {
    if (widthOf(`${out}${ch}…`, size) > width) break;
    out += ch;
  }
  return `${out}…`;
}

/** `text` in rows no wider than `width`: broken at spaces and between Chinese characters, in a word that has no other place. */
export function wrapText(text: string, size: number, width: number): string[] {
  // A Chinese character with its marks, a run of spaces, or a run of the rest.
  const words: string[] = [];
  let last = "";
  for (const ch of lettersOf(text)) {
    const kind = /^\s/u.test(ch) ? "space" : /^[⺀-￯]/u.test(ch) ? "" : "word";
    if (kind && kind === last) words[words.length - 1] += ch;
    else words.push(ch);
    last = kind;
  }
  const rows: string[] = [];
  let row = "";
  const put = (w: string): void => {
    if (widthOf(row + w, size) <= width) row += w;
    else {
      if (row.trim()) rows.push(row.trim());
      row = w.trim();
    }
  };
  for (const w of words) {
    // Closing punctuation never starts a row.
    if (/^[，。；：、）》”][\ufe00-\ufe0f]*$/u.test(w)) row += w;
    else if (widthOf(w, size) <= width) put(w);
    else for (const ch of lettersOf(w)) put(ch);
  }
  if (row.trim()) rows.push(row.trim());
  return rows;
}
