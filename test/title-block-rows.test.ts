/**
 * Card SR7.74d: a title block's caption and value do not print over each other for a value the block
 * accepts, when each character draws no wider than the stacking test prices it. A row whose two
 * texts, at those widths, do not fit side by side is stacked, the caption in the row's upper part and
 * the value in its lower part; every other row is drawn as before. A value `W_TITLE_OVERFLOW` reports
 * as longer than the block accepts keeps its place, so the warning's words stay true of the drawing.
 *
 * What is guaranteed, and what these tests check: ASCII and Latin-1 at the wider of Roboto's and
 * Helvetica-Bold's advances, CJK at one em, and any other character at one em, which Roboto exceeds
 * for 48 of the 2772 characters it maps (the two- and three-em dashes among them, up to 2.13 em); a
 * row of those can still overprint. The drawn boxes below measure the characters outside the tables at
 * the advances Roboto draws them with ({@link ROBOTO_EM}, read from `assets/fonts/Roboto-Regular.ttf`),
 * not at the price the layout charges, so a price below the font's width would show here.
 *
 * The fault it fixes: the HABS benchmark plans write `drawn_by "ArchLang RM9.28 benchmark"`, 25
 * characters, within the 25 the row holds by the shared estimate, and its value was drawn over its
 * "DRAWN BY" caption (h15, `test/title-block/`).
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import type { TitleNode } from "../src/ast.js";
import { layoutChrome, type TitleBlockBox, titleBlockMetrics, titleRowLines, titleRows } from "../src/chrome-layout.js";
import { titleRowFits, titleValueFits } from "../src/title-fit.js";
import { compile, lint } from "../src/index.js";
import { sheetText } from "../src/sheet-text.js";
import { inkWidth } from "../src/text-metrics.js";

const H15 = "test/title-block/h15-215-west-gwinnett.arch";

/** A `title { … }` with these rows. */
const title = (rows: Omit<TitleNode, "line">): TitleNode => ({ line: 1, ...rows });

/** The block `layoutChrome` lays out for these rows, on a 20 m drawing (every length scales with it). */
function blockFor(rows: Omit<TitleNode, "line">, level?: { level: number; name?: string }): TitleBlockBox {
  const chrome = layoutChrome({
    bounds: { minX: 0, minY: 0, maxX: 20000, maxY: 15000 },
    refDim: 20000,
    baseMargin: 1000,
    nodes: [],
    title: title(rows),
    scale: "1:100",
    ...(level ? { level } : {}),
  });
  return chrome.titleBlock!;
}

/** A text's box as drawn: its ink width along the row, its size across it, about its centre line. */
interface Span {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Advances Roboto draws these characters with, in ems (its `hmtx` over 2048 units per em, read from
 * `assets/fonts/Roboto-Regular.ttf`): characters neither width table holds, which the shared estimate
 * prices at 0.62 em.
 */
const ROBOTO_EM: Record<string, number> = { "—": 1599 / 2048, Ж: 1859 / 2048, Ш: 1927 / 2048, ω: 1687 / 2048 };

/** A text's drawn width: Roboto's advance for a {@link ROBOTO_EM} character, {@link inkWidth} for the rest. */
function drawnWidth(text: string, size: number): number {
  let rest = "";
  let w = 0;
  for (const ch of text) {
    if (ch in ROBOTO_EM) w += ROBOTO_EM[ch]! * size;
    else rest += ch;
  }
  return w + inkWidth(rest, size);
}

/** Row `i`'s caption and value as every backend sets them: the caption from the left pad, the value to the right pad. */
function rowTexts(tb: TitleBlockBox, i: number): { caption: Span; value: Span } {
  const row = tb.rows[i]!;
  const lines = titleRowLines(tb, i);
  const capFs = tb.fs * 0.8;
  const left = tb.x0 + tb.pad;
  const right = tb.x0 + tb.w - tb.pad;
  return {
    caption: {
      x0: left,
      x1: left + drawnWidth(row.k, capFs),
      y0: lines.caption - capFs / 2,
      y1: lines.caption + capFs / 2,
    },
    value: {
      x0: right - drawnWidth(row.v, tb.fs),
      x1: right,
      y0: lines.value - tb.fs / 2,
      y1: lines.value + tb.fs / 2,
    },
  };
}

/** The two boxes share some area. */
const meet = (a: Span, b: Span): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** The longest run of `ch` the block accepts in an authored row (`W_TITLE_OVERFLOW` stays silent). */
function longestAccepted(ch: string): string {
  let s = ch;
  while (titleValueFits(s + ch)) s += ch;
  return s;
}

suite("the h15 benchmark's title block", () => {
  const out = compile(readFileSync(H15, "utf8"), { noCache: true });
  const tb = out.pages![0]!.scene.chrome!.titleBlock!;

  it("stacks the rows whose caption and value did not fit side by side, and no other", () => {
    expect(tb.rows.map((r) => [r.k, r.stacked === true])).toEqual([
      ["PROJECT", false],
      ["DRAWN BY", true],
      ["DRAWING NO.", true],
      ["SCALE", false],
      ["LEVEL", false],
    ]);
    // The premise, at the widths the two texts can draw: DRAWN BY's pair is wider than its row.
    expect(titleRowFits("DRAWN BY", "ArchLang RM9.28 benchmark")).toBe(false);
    expect(titleValueFits("ArchLang RM9.28 benchmark")).toBe(true);
  });

  it("no row's caption and value meet as drawn, and the SVG sets them on the lines the layout gives", () => {
    tb.rows.forEach((_, i) => {
      const { caption, value } = rowTexts(tb, i);
      expect(meet(caption, value), tb.rows[i]!.k).toBe(false);
    });
    const svg = out.pages![0]!.svg;
    const lines = titleRowLines(tb, 1);
    expect(lines.value - lines.caption).toBeGreaterThan(0);
    expect(svg).toContain(`>DRAWN BY</text>`);
    const at = svg.indexOf(">DRAWN BY</text>");
    const capTag = svg.slice(svg.lastIndexOf("<text", at), at);
    const valAt = svg.indexOf(">ArchLang RM9.28 benchmark</text>");
    const valTag = svg.slice(svg.lastIndexOf("<text", valAt), valAt);
    expect(Number(/ y="([^"]+)"/.exec(capTag)![1])).toBeCloseTo(lines.caption, 1);
    expect(Number(/ y="([^"]+)"/.exec(valTag)![1])).toBeCloseTo(lines.value, 1);
  });

  it("draws nothing W_TITLE_OVERFLOW reports", () => {
    expect(lint(readFileSync(H15, "utf8")).filter((d) => d.code === "W_TITLE_OVERFLOW")).toEqual([]);
  });
});

suite("a long value cannot overlap its caption", () => {
  const WIDE = ["W", "M", "m", "@", "—", "Ж", "Ш", "ω", "0", "a", "i", " x"];

  it("for every authored caption and the longest value of each kind of character the block accepts", () => {
    const keys = ["project", "drawnBy", "date", "number", "revision"] as const;
    let stacked = 0;
    for (const ch of WIDE) {
      const v = longestAccepted(ch);
      for (const key of keys) {
        const tb = blockFor({ [key]: v } as Omit<TitleNode, "line">);
        tb.rows.forEach((row, i) => {
          const { caption, value } = rowTexts(tb, i);
          expect(meet(caption, value), `${row.k} ${JSON.stringify(v)}`).toBe(false);
          if (row.stacked) stacked++;
        });
      }
    }
    // Not vacuous: wide values do not fit beside their caption, and are stacked.
    expect(stacked).toBeGreaterThan(0);
  });

  it("for every length of a value, up to the longest accepted, beside the longest caption", () => {
    // "—" and "Ш" overprint at some lengths when priced at the estimate's 0.62 em (14 dashes, 12 Ш).
    for (const ch of ["W", "e", "—", "Ш"]) {
      const longest = longestAccepted(ch);
      for (let n = 1; n <= longest.length; n++) {
        const tb = blockFor({ number: ch.repeat(n) });
        const { caption, value } = rowTexts(tb, 0);
        expect(meet(caption, value), `${n} × ${ch}`).toBe(false);
      }
    }
  });

  it("for a stamped storey name of any length, which no rule judges", () => {
    for (const n of [10, 25, 40, 80, 200]) {
      const tb = blockFor({ project: "P" }, { level: 1, name: "W".repeat(n) });
      const i = tb.rows.findIndex((r) => r.k === "LEVEL");
      const { caption, value } = rowTexts(tb, i);
      expect(meet(caption, value), `${n}`).toBe(false);
    }
  });

  it("a stacked row's two texts stay inside the row, apart, at every size the block is drawn", () => {
    const { rowH, fs } = titleBlockMetrics(1);
    const tb = blockFor({ drawnBy: longestAccepted("W") });
    expect(tb.rows[0]!.stacked).toBe(true);
    const { caption, value } = rowTexts(tb, 0);
    expect(caption.y0).toBeGreaterThan(tb.y0);
    expect(value.y1).toBeLessThan(tb.y0 + tb.rowH);
    expect(value.y0).toBeGreaterThan(caption.y1);
    // In the block's own units: the line between the two centre lines leaves room for both halves.
    expect(0.45 * rowH).toBeGreaterThan((0.8 * fs + fs) / 2);
  });
});

suite("what the block does not accept keeps its place", () => {
  it("an authored value too wide for the frame, but not past the row's 25 characters, is stacked, as the warning says", () => {
    const v = `${longestAccepted("W")}W`;
    expect(titleValueFits(v)).toBe(false);
    const tb = blockFor({ project: v });
    expect(tb.rows[0]!.stacked).toBe(true);
    const { caption, value } = rowTexts(tb, 0);
    expect(meet(caption, value)).toBe(false);
    expect(value.x0).toBeLessThan(tb.x0);
    const d = lint(`plan "A" { title { project "${v}" } room id=r at (0,0) size 4000x3000 }`).find(
      (x) => x.code === "W_TITLE_OVERFLOW",
    );
    expect(d!.message).toContain("it runs out of the block's frame.");
  });

  it("an authored value past the row's 25 characters is drawn as before, over its caption, as the warning says", () => {
    const v = "W".repeat(26);
    expect(titleValueFits(v)).toBe(false);
    const d = lint(`plan "A" { title { project "${v}" } room id=r at (0,0) size 4000x3000 }`).find(
      (x) => x.code === "W_TITLE_OVERFLOW",
    );
    expect(d!.message).toContain("it prints over the PROJECT caption");
    const tb = blockFor({ project: v });
    expect(tb.rows[0]!.stacked).toBeUndefined();
    const { caption, value } = rowTexts(tb, 0);
    expect(meet(caption, value)).toBe(true);
  });

  it("a caption `sheet text` writes that does not fit beside its value is not stacked either", () => {
    const LONG = "GEZEICHNET VON DER PROJEKTLEITUNG";
    const text = sheetText([{ key: "drawn_by", value: LONG, span: { start: 0, end: 0 } }]);
    const rows = titleRows(title({ drawnBy: "Chan Meng" }), undefined, undefined, text);
    expect(rows[0]!.k).toBe(LONG);
    expect(titleRowFits(LONG, "Chan Meng")).toBe(false);
    const chrome = layoutChrome({
      bounds: { minX: 0, minY: 0, maxX: 20000, maxY: 15000 },
      refDim: 20000,
      baseMargin: 1000,
      nodes: [],
      title: title({ drawnBy: "Chan Meng" }),
      text,
    });
    expect(chrome.titleBlock!.rows[0]).toEqual({ k: LONG, v: "Chan Meng" });
  });

  it("a row that fits side by side is the very row `titleRows` made, with no `stacked` key", () => {
    const tb = blockFor({ project: "P" });
    expect(tb.rows).toEqual([
      { k: "PROJECT", v: "P" },
      { k: "SCALE", v: "NOT TO SCALE" },
    ]);
  });
});
