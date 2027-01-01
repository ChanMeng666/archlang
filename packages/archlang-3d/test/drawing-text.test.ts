/** RM9.925 — a drawing's rows are cut and broken between whole letters, and plain text as before. */
import { expect, it } from "vitest";
import { CUT_GLYPHS } from "../../../test/tables/cut-glyphs.js";
import { fitText, widthOf, wrapText } from "../src/drawing/style.js";
import { drawView } from "../src/index.js";

const GLYPHS: readonly (readonly [string, string])[] = [
  ...CUT_GLYPHS,
  ["a heart with its selector", "❤️"],
  ["a burning heart", "❤️‍🔥"],
  ["a voiced kana", "か\u3099"],
];

it.each(GLYPHS)("cuts and breaks a row beside %s whole", (_, glyph) => {
  const text = glyph.repeat(12);
  let cuts = 0;
  for (let width = 4; width < 60; width += 0.5) {
    const fitted = fitText(text, 2, width);
    if (fitted !== text) {
      cuts++;
      expect(fitted.slice(0, -1).split(glyph).join("")).toBe("");
      expect(fitted.endsWith("…")).toBe(true);
      if (fitted !== "…") expect(widthOf(fitted, 2)).toBeLessThanOrEqual(width);
    }
    const rows = wrapText(text, 2, width);
    expect(rows.join("")).toBe(text);
    for (const row of rows) expect(row.split(glyph).join("")).toBe("");
  }
  expect(cuts).toBeGreaterThan(10);
});

it("cuts and breaks letters with no marks where it did", () => {
  expect(fitText("Ground floor", 2, 12)).toBe("Ground fl…");
  expect(wrapText("Ground floor 一层平面图，北", 2, 12)).toEqual(["Ground", "floor 一层", "平面图，北"]);
  expect(wrapText("Wohnungseingangstür", 2, 12)).toEqual(["Wohnungse", "ingangstür"]);
});

it("keeps any mark on its Chinese character, and closing punctuation off a row's start", () => {
  const marked = "中\u0301";
  expect(wrapText(marked + marked, 2, 2.5)).toEqual([marked, marked]);
  expect(wrapText("中文，文", 2, 4)).toEqual(["中文，", "文"]);
  expect(wrapText("中文，\ufe00文", 2, 4)).toEqual(["中文，\ufe00", "文"]);
});

it("a plan's name on an elevation ends on a whole letter", () => {
  const plan = (name: string) =>
    `plan "${name}" { wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room at (0,0) size 6000x4000 }`;
  const glyph = "👩🏽‍💻";
  for (const lead of ["", "a", "ab", "abc"]) {
    const r = drawView(plan(lead + glyph.repeat(60)), { kind: "elevation", side: "south" });
    if (!r.ok) throw new Error(r.refusal.message);
    const rows = [...r.svg.matchAll(/>([^<]*)<\/text>/g)].map((m) => m[1]!).filter((t) => /\p{RI}|👩|💻|🏽/u.test(t));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.at(-1)).toMatch(/…$/);
    for (const row of rows)
      expect(
        row
          .split(glyph)
          .join("")
          .replace(/^[abc]*/, "")
          .replace("…", ""),
      ).toBe("");
  }
});
