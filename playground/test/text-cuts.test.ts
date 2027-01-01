/** Names the web page and the short-link Worker shorten end on a whole letter (card RM9.900). */
import { describe } from "archlang";
import { describe as suite, expect, it } from "vitest";
import { CUT_GLYPHS, cutRows } from "../../test/tables/cut-glyphs.js";
import { factsLine } from "../src/facts-line.js";
import { type Bookmark, readBookmarks } from "../src/viewpoints.js";
import { previewSvg } from "../worker/preview.js";
import { planTitle, TITLE_MAX } from "../worker/share-core.js";

const points = (s: string) => [...s];
const utf16 = (s: string) => s.split("");

const caption = (title: string) =>
  /font-size="26" fill="#1c2430">([^<]*)<\/text>/.exec(previewSvg('<svg viewBox="0 0 1 1"></svg>', title)!)![1];

const hall = (label: string) => {
  const source = `plan "P" { room at (0,0) size 4000x3000 label ${JSON.stringify(label)} uses hall }`;
  const d = describe(source);
  expect(d.ok).toBe(true);
  return / space \((.*)\) · total floor area /s.exec(factsLine(source, d, null))![1];
};

const view = {
  level: null,
  eye: 1700,
  light: { mode: "Clay", bearing: 1, hour: 12 },
  view: { camera: "free", storeys: "all", position: [4, 5, 6], target: [1, 2, 3], fov: 45 },
};
const saved = (name: string) => (readBookmarks(JSON.stringify([{ ...view, name }])) as [Bookmark])[0].name;

/** Each cut: how many units it keeps, in which unit, and what it writes after them. */
const CUTS = [
  ["a shared plan's title", planTitle, TITLE_MAX - 1, points, "…"],
  ["a preview card's caption", caption, 63, points, "…"],
  ["a space in the facts line", hall, 31, points, "…"],
  ["a saved view", saved, 80, utf16, ""],
] as const;

suite.each(CUTS)("%s", (_, shorten, keep, units, end) => {
  it.each(CUT_GLYPHS)("keeps %s whole on either side of the cut", (_name, glyph) => {
    const rows = cutRows(glyph, keep, units);
    expect(rows.length).toBeGreaterThan(2);
    for (const { text, kept } of rows) expect(shorten(text)).toBe(kept + end);
  });

  it("shortens Latin and Chinese names where it did, and leaves one that fits alone", () => {
    const most = keep + end.length;
    for (const letter of ["x", "é", "厅"]) {
      expect(shorten(letter.repeat(most))).toBe(letter.repeat(most));
      expect(shorten(letter.repeat(most + 1))).toBe(letter.repeat(keep) + end);
      expect(shorten(letter.repeat(5000))).toBe(letter.repeat(keep) + end);
    }
  });

  it.each(CUT_GLYPHS)("leaves %s alone at the end of a name that fits", (_name, glyph) => {
    const text = "x".repeat(keep + end.length - units(glyph).length) + glyph;
    expect(shorten(text)).toBe(text);
  });
});

it.each(CUT_GLYPHS)("the facts line stops reading a long label before %s, never inside it", (_name, glyph) => {
  // Zero-width spaces count towards the 256 units read and are then dropped.
  for (const { text, kept } of cutRows(glyph, 255, utf16, "\u200b"))
    expect(hall("A" + text)).toBe(("A" + kept).replaceAll("\u200b", ""));
});
