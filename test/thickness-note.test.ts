/** The words of the `dims auto` wall-thickness line (card RM9.621): which walls it lists, in what order. */
import { describe as suite, expect, it } from "vitest";
import { sheetText } from "../src/sheet-text.js";
import { thicknessRows } from "../src/thickness-note.js";

const PLAIN = sheetText(undefined);
const wall = (category: string, thickness: number) => ({ category, thickness });
const line = (walls: ReturnType<typeof wall>[], text = PLAIN): string =>
  thicknessRows(walls, text, () => true).join("\n");

suite("the wall-thickness line (RM9.621)", () => {
  it("names exterior and interior walls, exterior first however the plan orders them", () => {
    expect(line([wall("partition", 100), wall("exterior", 200)])).toBe("Wall thickness: exterior 200 · interior 100");
    expect(line([wall("partition", 100)])).toBe("Wall thickness: interior 100");
  });

  it("lists each thickness once, ascending as numbers", () => {
    expect(line([wall("partition", 1000), wall("partition", 90), wall("partition", 200), wall("partition", 90)])).toBe(
      "Wall thickness: interior 90, 200, 1000",
    );
    // Two thicknesses that print alike are one figure on the sheet.
    expect(line([wall("exterior", 100.001), wall("exterior", 100.002)])).toBe("Wall thickness: exterior 100");
  });

  it("gives any other category its own name, after the two, in source order", () => {
    expect(line([wall("window", 80), wall("exterior", 300), wall("brüstung", 120), wall("partition", 100)])).toBe(
      "Wall thickness: exterior 300 · interior 100 · window 80 · brüstung 120",
    );
  });

  it("starts a new row before a group that does not fit, never inside one", () => {
    const walls = [wall("exterior", 300), wall("partition", 100), wall("partition", 200), wall("parapet", 120)];
    expect(thicknessRows(walls, PLAIN, (row) => row.length <= 40)).toEqual([
      "Wall thickness: exterior 300",
      "interior 100, 200 · parapet 120",
    ]);
    expect(thicknessRows(walls, PLAIN, () => false)).toEqual([
      "Wall thickness: exterior 300",
      "interior 100, 200",
      "parapet 120",
    ]);
  });

  it("takes the plan's own words and decimal mark, never for an author's category", () => {
    const entry = (key: string, value: string) => ({ key, value, span: { start: 0, end: 0 } });
    const text = sheetText([
      entry("wall_thickness", "墙厚"),
      entry("exterior", "外墙"),
      entry("interior", "内墙"),
      entry("window", "窗"),
      entry("decimal", ","),
    ]);
    expect(line([wall("exterior", 300.5), wall("partition", 100), wall("window", 80)], text)).toBe(
      "墙厚: 外墙 300,5 · 内墙 100 · window 80",
    );
  });
});
