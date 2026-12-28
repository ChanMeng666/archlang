/** The words of the `dims auto` wall-thickness line (card RM9.621): which walls it lists, in what order. */
import { describe as suite, expect, it } from "vitest";
import { sheetText } from "../src/sheet-text.js";
import { thicknessRows } from "../src/thickness-note.js";

const PLAIN = sheetText(undefined);
/** One unit to a character. */
const chars = (words: string): number => words.length;
const wall = (category: string, thickness: number) => ({ category, thickness });
const line = (walls: ReturnType<typeof wall>[], text = PLAIN): string =>
  thicknessRows(walls, text, chars, Infinity).join("\n");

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

  it("lists a shared thickness once across interior and partition, including after rounding", () => {
    expect(line([wall("interior", 120), wall("partition", 120)])).toBe("Wall thickness: interior 120");
    expect(line([wall("partition", 120.001), wall("interior", 120.002)])).toBe("Wall thickness: interior 120");
  });

  it("gives any other category its own name, after the two, in source order", () => {
    expect(line([wall("window", 80), wall("exterior", 300), wall("brüstung", 120), wall("partition", 100)])).toBe(
      "Wall thickness: exterior 300 · interior 100 · window 80 · brüstung 120",
    );
  });

  it("starts a new row before a group and leaves an impossible heading intact", () => {
    const walls = [wall("exterior", 300), wall("partition", 100), wall("partition", 200), wall("parapet", 120)];
    expect(thicknessRows(walls, PLAIN, chars, 40)).toEqual([
      "Wall thickness: exterior 300",
      "interior 100, 200 · parapet 120",
    ]);
    expect(thicknessRows(walls, PLAIN, chars, 0)).toEqual([
      "Wall thickness: exterior 300",
      "interior 100, 200",
      "parapet 120",
    ]);
  });

  it("breaks only between figures when even a fresh row is too short (RM9.658)", () => {
    const walls = [wall("interior", 120), wall("partition", 100), wall("partition", 120.001), wall("brick", 90)];
    const first = "Wall thickness: interior 100";
    expect(thicknessRows(walls, PLAIN, chars, first.length)).toEqual([first, "120 · brick 90"]);
    expect(thicknessRows(walls, PLAIN, chars, first.length + 5)).toEqual([first + ", 120", "brick 90"]);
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
    expect(
      line([wall("exterior", 300.5), wall("exterior", 200), wall("partition", 100), wall("window", 80)], text),
    ).toBe("墙厚: 外墙 200; 300,5 · 内墙 100 · window 80");
    expect(line([wall("interior", 240.5)], text)).toBe("墙厚: 内墙 240,5");
    const many = [100.5, 120.5, 140.5, 160.5, 180.5].map((n) => wall("partition", n));
    expect(thicknessRows(many, text, chars, 12)).toEqual(["墙厚: 内墙 100,5", "120,5; 140,5", "160,5; 180,5"]);
    const walls = [wall("Interior", 90), wall("window", 80), wall("interior", 240.5), wall("exterior", 300)];
    expect(line(walls, text)).toBe("墙厚: 外墙 300 · 内墙 240,5 · Interior 90 · window 80");
    expect(line([...walls, wall("partition", 120.5)], text)).toBe(
      "墙厚: 外墙 300 · 内墙 120,5; 240,5 · Interior 90 · window 80",
    );
  });

  it("moves the whole interior group to the next row even when its first thickness would fit", () => {
    const walls = [wall("exterior", 300), wall("partition", 120), wall("interior", 240)];
    const whole = "Wall thickness: exterior 300 · interior 120, 240";
    expect(thicknessRows(walls, PLAIN, chars, whole.length)).toEqual([whole]);
    expect(thicknessRows(walls, PLAIN, chars, whole.length - 1)).toEqual([
      "Wall thickness: exterior 300",
      "interior 120, 240",
    ]);
  });

  it("fills a row to its last unit, and breaks one short of it", () => {
    const walls = [wall("exterior", 300), wall("partition", 100)];
    const whole = "Wall thickness: exterior 300 · interior 100";
    expect(thicknessRows(walls, PLAIN, chars, whole.length)).toEqual([whole]);
    expect(thicknessRows(walls, PLAIN, chars, whole.length - 1)).toHaveLength(2);
  });

  it("measures a long group in linear work even across many rows", () => {
    const walls = Array.from({ length: 4999 }, (_, i) => wall("partition", 1000 + i));
    let read = 0;
    const rows = thicknessRows(
      walls,
      PLAIN,
      (words) => {
        read += words.length;
        return words.length;
      },
      6000,
    );
    expect(rows).toHaveLength(6);
    expect(rows.join(", ")).toBe("Wall thickness: interior " + walls.map((w) => w.thickness).join(", "));
    expect(rows.every((row) => row.length <= 6000)).toBe(true);
    expect(read).toBeLessThan(4 * rows.join(", ").length);
  });

  it("measures each group twice at most, however long the row grows", () => {
    // 5000 categories on one row: measuring the row as it grew read 12,502,500 groups' words.
    const walls = Array.from({ length: 5000 }, (_, i) => wall(`k${i}`, 100));
    let read = 0;
    const count = (words: string): number => {
      read += words.length;
      return 1;
    };
    const rows = thicknessRows(walls, PLAIN, count, Infinity);
    expect(rows).toHaveLength(1);
    expect(read).toBeLessThan(3 * rows[0]!.length);
  });
});
