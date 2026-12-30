/**
 * The sheet layer — `paper <size> [orientation]` + the OPERATIVE drawing scale.
 *
 * Three things this suite exists to hold down:
 *
 * 1. **The compatibility contract.** A plan with no `paper` must render exactly as it did
 *    before the sheet layer existed. The whole snapshot/golden corpus is the real gate;
 *    here we pin the reference-dimension formulas themselves (deliberately RETYPED, so a
 *    "harmless" edit to `toScene`'s size block fails a test instead of silently
 *    re-scaling every plan ever authored) and assert no sheet, no root width/height.
 * 2. **The arithmetic.** Every paper-mode size is `<sheet mm> × <denominator>`, and the
 *    fit rule / auto-fit are closed-form functions of the outer-face extent.
 * 3. **One answer, everywhere.** `resolve()` picks the operative scale once, so
 *    `describe().sheet`, the title block and the diagnostics can never disagree.
 */

import { resolve } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compile, describe as describePlan, finish, toScene } from "../src/index.js";
import { parse } from "../src/parser.js";
import { format } from "../src/format.js";
import { toPdf } from "../src/export/pdf.js";
import { KEYWORDS } from "../src/grammar/tokens.js";
import { chromeBandDepth, GAP_F, tableBandDepth } from "../src/chrome-layout.js";
import {
  legendRowCount,
  planTableRows,
  planTableWidth,
  scheduleRowCount,
  tableBandRows,
  tableRowsHeight,
} from "../src/sheet-tables.js";
import type { RFurniture, ROutdoor, RRoom } from "../src/ir.js";
import {
  AUTO_SCALE_DENOMINATORS,
  chooseScaleDenominator,
  DIM_BAND_MM,
  fitsOnSheet,
  PAPER_MM,
  PAPER_ORIENTATIONS,
  PAPER_SIZES,
  paperMm,
  scaleDenominator,
  SHEET_MM,
  NOTHING_BEYOND,
  sizesFromPaper,
  tableRowOverrun,
  usablePlanMm,
} from "../src/sheet.js";
import { resolveSheetSpec } from "../src/sheet-spec.js";
import type { DrawnExtent } from "../src/sheet.js";
import { sheetText } from "../src/sheet-text.js";
import { EXTERIOR_CELL_STEPS, exteriorDoorCells, exteriorDoorCellSteps } from "../src/opening-schedule.js";
import { openingRows } from "../src/sheet-table-nodes.js";
import { withStepMeter } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";

const MUSEUM = readFileSync("examples/museum.arch", "utf8");

/** A small plan, optionally on a sheet. Extent is 8000 × 6000 on centerlines. */
function plan(settings: string): string {
  return `plan "P" {
  units mm
  ${settings}
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "Room" uses hall
  door on shell at 40% width 900
}`;
}

const sceneOf = (src: string) => toScene(resolve(parse(src).plan!).ir);

// ---------------------------------------------------------------------------
// 1. the compatibility contract
// ---------------------------------------------------------------------------

suite("sheet — no `paper` is byte-for-byte the historical path", () => {
  it("leaves the Scene sheet-less and the SVG root size-less", () => {
    const r = compile(plan("scale 1:50"), { noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.scene!.sheet).toBeUndefined();
    // The historical root: no width/height, just the viewBox (and the double space
    // where the empty attribute slot sits — part of the byte-identical output).
    expect(r.svg).toContain('xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"  viewBox=');
    expect(r.svg.split("\n")[0]!).not.toContain("width=");
  });

  it("keeps the reference-dimension size formulas exactly (pinned, retyped on purpose)", () => {
    const scene = sceneOf(plan("scale 1:50"));
    const b = scene.bounds;
    const refDim = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1);
    expect(scene.sizes).toEqual({
      refDim,
      wallStroke: refDim * 0.0028,
      thin: refDim * 0.0016,
      roomFont: refDim * 0.03,
      areaFont: refDim * 0.022,
      dimFont: refDim * 0.02,
      furnFont: refDim * 0.017,
      margin: refDim * 0.17,
      hatchGap: refDim * 0.013,
    });
  });

  it("`scale` alone stays annotation-only: it changes nothing but the title block", () => {
    const withScale = compile(plan("scale 1:50"), { noCache: true });
    const noScale = compile(plan(""), { noCache: true });
    expect(withScale.scene!.sizes).toEqual(noScale.scene!.sizes);
    expect(withScale.scene!.width).toBe(noScale.scene!.width);
    // …and the drawing is untouched: the only delta is the SCALE row.
    expect(withScale.svg).toContain(">NOT TO SCALE</text>");
    expect(withScale.svg).not.toContain("1:50");
    expect(noScale.svg).not.toContain("NOT TO SCALE");
    expect(noScale.svg).not.toContain("1:50");
  });

  it("no plan-level `paper` means describe() emits no `sheet` key at all", () => {
    const d = describePlan(plan("scale 1:50"));
    expect(d.sheet).toBeUndefined();
    expect("sheet" in d).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 2. the arithmetic
// ---------------------------------------------------------------------------

suite("sheet — the ISO 216 table", () => {
  it("is portrait short × long, halving down the series", () => {
    expect(PAPER_MM.A0).toEqual({ w: 841, h: 1189 });
    for (let i = 0; i + 1 < PAPER_SIZES.length; i++) {
      const bigger = PAPER_MM[PAPER_SIZES[i + 1]!];
      const smaller = PAPER_MM[PAPER_SIZES[i]!];
      // Each step down halves the long edge onto the short edge (±1 mm rounding).
      expect(Math.abs(bigger.w - smaller.h)).toBeLessThanOrEqual(1);
    }
  });

  it("applies the orientation (landscape is the default and is wider than tall)", () => {
    expect(paperMm("A1", "landscape")).toEqual({ w: 841, h: 594 });
    expect(paperMm("A1", "portrait")).toEqual({ w: 594, h: 841 });
    for (const s of PAPER_SIZES) {
      const l = paperMm(s, "landscape");
      expect(l.w).toBeGreaterThan(l.h);
    }
  });

  it("is the same vocabulary the grammar highlights (tokens.ts drift guard)", () => {
    for (const s of PAPER_SIZES) expect(KEYWORDS.enum as readonly string[]).toContain(s);
    for (const o of PAPER_ORIENTATIONS) expect(KEYWORDS.enum as readonly string[]).toContain(o);
    expect(KEYWORDS.attribute as readonly string[]).toContain("paper");
  });
});

suite("sheet — sizesFromPaper is <sheet mm> × <denominator>", () => {
  it("scales every constant by the denominator", () => {
    for (const denom of [50, 100, 200]) {
      const sheet = resolveSheetSpec(
        { size: "A1", orientation: "landscape" },
        `1:${denom}`,
        { extent: { w: 1000, h: 1000 }, autoDims: false, titleRows: 0, tableRows: 0 },
        { w: 1000, h: 1000 },
      );
      const s = sizesFromPaper(sheet, 1);
      expect(s.roomFont).toBe(SHEET_MM.roomLabel * denom);
      expect(s.areaFont).toBe(SHEET_MM.areaText * denom);
      expect(s.dimFont).toBe(SHEET_MM.dimText * denom);
      expect(s.furnFont).toBe(SHEET_MM.furnLabel * denom);
      expect(s.wallStroke).toBe(SHEET_MM.heavy * denom);
      expect(s.thin).toBe(SHEET_MM.thin * denom);
      expect(s.hatchGap).toBe(SHEET_MM.hatchGap * denom);
      expect(s.margin).toBe(SHEET_MM.margin * denom);
      // refDim is 100 mm of sheet — what turns the chrome/tick fractions into mm.
      expect(s.refDim).toBe(SHEET_MM.ref * denom);
    }
  });

  it("applies the theme pen multiplier to strokes only, never to type", () => {
    const sheet = resolveSheetSpec(
      { size: "A3", orientation: "landscape" },
      "1:100",
      { extent: { w: 1000, h: 1000 }, autoDims: false, titleRows: 0, tableRows: 0 },
      { w: 1000, h: 1000 },
    );
    const a = sizesFromPaper(sheet, 1);
    const b = sizesFromPaper(sheet, 2);
    expect(b.wallStroke).toBe(a.wallStroke * 2);
    expect(b.thin).toBe(a.thin * 2);
    expect(b.roomFont).toBe(a.roomFont);
    expect(b.margin).toBe(a.margin);
  });

  it("a 100 m building and a 7 m building get the SAME ink at their own scales", () => {
    const big = sceneOf(plan("paper A1\n  scale 1:200"));
    const small = sceneOf(plan("paper A4\n  scale 1:50"));
    expect(big.sizes.roomFont / big.sheet!.denom).toBe(small.sizes.roomFont / small.sheet!.denom);
    expect(big.sizes.roomFont / big.sheet!.denom).toBe(SHEET_MM.roomLabel);
  });
});

suite("sheet — the fit rule", () => {
  const input = { extent: { w: 0, h: 0 }, autoDims: false, titleRows: 0, tableRows: 0 };

  it("is the paper minus margins (grown to the dim band and its gap, when `dims auto` is on)", () => {
    const bare = usablePlanMm(841, 594, 100, { autoDims: false, titleRows: 0, tableRows: 0 });
    expect(bare.w).toBe((841 - 2 * SHEET_MM.margin) * 100);
    const dimmed = usablePlanMm(841, 594, 100, { autoDims: true, titleRows: 0, tableRows: 0 });
    // The layout grows each margin to the chains plus a gap, max(15, 18.25 + 5) = 23.25 mm; until
    // card SR7.1e the fit reserved 15 + 18.25, the band on top of a margin the chains stand in.
    const side = Math.max(SHEET_MM.margin, DIM_BAND_MM + SHEET_MM.ref * GAP_F) * 100;
    expect(dimmed.w).toBe(84_100 - (side + side));
    expect(side).toBe(2325);
    expect(dimmed.w).toBeLessThan(bare.w);
  });

  it("reserves the bottom chrome band from the height only", () => {
    const u = usablePlanMm(841, 594, 1, { autoDims: false, titleRows: 4, tableRows: 0 });
    expect(u.w).toBe(841 - 2 * SHEET_MM.margin);
    // The title block stands in the bottom margin, which the layout grows to hold it (SR7.1e).
    expect(chromeBandDepth(SHEET_MM.ref, 4)).toBeGreaterThan(SHEET_MM.margin);
    expect(u.h).toBe(594 - (SHEET_MM.margin + chromeBandDepth(SHEET_MM.ref, 4)));
  });

  it("more title rows shrink the usable height", () => {
    const few = usablePlanMm(841, 594, 1, { autoDims: false, titleRows: 1, tableRows: 0 });
    const many = usablePlanMm(841, 594, 1, { autoDims: false, titleRows: 6, tableRows: 0 });
    expect(many.h).toBeLessThan(few.h);
  });

  it("accepts a building exactly at the limit and rejects one past it", () => {
    const u = usablePlanMm(841, 594, 200, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(fitsOnSheet(841, 594, 200, { ...input, extent: u, autoDims: true, titleRows: 4 })).toBe(true);
    expect(fitsOnSheet(841, 594, 200, { ...input, extent: { w: u.w + 1, h: u.h }, autoDims: true, titleRows: 4 })).toBe(
      false,
    );
    expect(fitsOnSheet(841, 594, 200, { ...input, extent: { w: u.w, h: u.h + 1 }, autoDims: true, titleRows: 4 })).toBe(
      false,
    );
  });

  it("never returns a negative usable area for a sheet smaller than its own bands", () => {
    const u = usablePlanMm(10, 10, 100, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(u.w).toBe(0);
    expect(u.h).toBe(0);
  });
});

suite("sheet — auto-fit picks the finest scale that fits", () => {
  const at = (extent: { w: number; h: number }, size = "A1" as const) => {
    const p = paperMm(size, "landscape");
    return chooseScaleDenominator(p.w, p.h, { extent, autoDims: true, titleRows: 4, tableRows: 0 });
  };

  it("candidates are the four nice denominators, finest first", () => {
    expect([...AUTO_SCALE_DENOMINATORS]).toEqual([50, 100, 200, 500]);
  });

  it("picks 1:50 for a small building", () => {
    expect(at({ w: 8000, h: 6000 })).toEqual({ denom: 50, fits: true });
  });

  it("picks 1:100 — not 1:200 — for a building that fits at 100", () => {
    // Just past the 1:50 usable width, comfortably inside the 1:100 one.
    const u50 = usablePlanMm(841, 594, 50, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(at({ w: u50.w + 1000, h: 6000 })).toEqual({ denom: 100, fits: true });
  });

  it("steps out to 1:200 and 1:500 as the building grows", () => {
    const u100 = usablePlanMm(841, 594, 100, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(at({ w: u100.w + 1000, h: 6000 }).denom).toBe(200);
    const u200 = usablePlanMm(841, 594, 200, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(at({ w: u200.w + 1000, h: 6000 }).denom).toBe(500);
  });

  it("keeps the coarsest candidate and reports `fits: false` when nothing fits", () => {
    expect(at({ w: 5_000_000, h: 5_000_000 })).toEqual({ denom: 500, fits: false });
  });

  it("reads the denominator out of `<a>:<b>`, and rejects nonsense", () => {
    expect(scaleDenominator("1:50")).toBe(50);
    expect(scaleDenominator("2:100")).toBe(50);
    expect(scaleDenominator(undefined)).toBeNull();
    expect(scaleDenominator("1:0")).toBeNull();
    expect(scaleDenominator("half")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 3. one answer, everywhere
// ---------------------------------------------------------------------------

suite("sheet — parsing and formatting", () => {
  it("defaults the orientation to landscape (floor plans are wide)", () => {
    const p = parse(plan("paper A2")).plan!;
    expect(p.paper).toEqual({ size: "A2", orientation: "landscape" });
  });

  it("accepts an explicit orientation", () => {
    expect(parse(plan("paper A0 portrait")).plan!.paper).toEqual({ size: "A0", orientation: "portrait" });
  });

  it("rejects an unknown paper size with a catalogued parse error", () => {
    const r = compile(plan("paper A9"), { noCache: true });
    expect(r.errors.length).toBe(1);
    expect(r.errors[0]!.message).toContain("Unknown paper size");
  });

  it("round-trips through the formatter, orientation always spelled out", () => {
    const src = plan("paper A2 portrait\n  scale 1:100");
    const once = format(src);
    expect(once).toContain("paper A2 portrait");
    expect(format(once)).toBe(once); // idempotent
    expect(parse(once).plan!.paper).toEqual({ size: "A2", orientation: "portrait" });
  });

  it("formats a bare `paper A2` with its defaulted orientation", () => {
    expect(format(plan("paper A2"))).toContain("paper A2 landscape");
  });
});

suite("sheet — describe() reports it (append-only)", () => {
  it("carries the declared paper, orientation and operative denominator", () => {
    const d = describePlan(plan("paper A3 portrait\n  scale 1:100"));
    expect(d.sheet).toEqual({
      paper: "A3",
      orientation: "portrait",
      scale_denominator: 100,
      scale_auto: false,
      fits: true,
    });
    expect(d.scale).toBe("1:100");
  });

  it("marks an auto-fitted scale and stamps it into `scale`", () => {
    const d = describePlan(plan("paper A4"));
    expect(d.sheet!.scale_auto).toBe(true);
    expect(d.scale).toBe(`1:${d.sheet!.scale_denominator}`);
  });

  it("is selectable through `describe --select` (DESCRIBE_KEYS drift)", async () => {
    const { DESCRIBE_KEYS } = await import("../src/cli/commands-analyze.js");
    expect(DESCRIBE_KEYS).toContain("sheet");
  });
});

suite("written paper scales", () => {
  const column = "column at (0,0) size 100x100";
  const sheet = (scale: string, paper = "A4") => `plan "S" { paper ${paper} scale ${scale} ${column} }`;

  it("auto-fits only an omitted scale and leaves a paperless annotation alone", () => {
    const room = "room at (0,0) size 4000x3000";
    expect(describePlan(`plan "S" { paper A4 ${room} }`).sheet).toMatchObject({
      scale_auto: true,
      scale_denominator: 50,
    });
    for (const ratio of ["1:0", "0:1", "0:0"]) {
      const src = `plan "S" { paper A4 scale ${ratio} ${room} }`;
      const r = compile(src);
      expect(r.diagnostics.map((d) => d.code)).toEqual(["E_NON_FINITE"]);
      const span = r.diagnostics[0]!.span!;
      expect(src.slice(span.start, span.end)).toBe(`scale ${ratio}`);
      expect(r.svg).toBe("");
      expect(describePlan(src.replace("paper A4 ", ""))).toMatchObject({ ok: true, scale: ratio, diagnostics: [] });
    }
  });

  it("prints a positive denominator in ordinary decimal digits everywhere", () => {
    for (const [ratio, digits] of [
      ["1:100", "100"],
      ["1:50.5", "50.5"],
      ["10000:1", "0.0001"],
      ["25000:1", "0.00004"],
      ["100000:1", "0.00001"],
      ["10000000:1", "0.0000001"],
    ] as const) {
      const src = sheet(ratio);
      const r = compile(src);
      expect(r.svg).toContain(`>1:${digits}</text>`);
      expect(describePlan(src)).toMatchObject({
        ok: true,
        scale: `1:${digits}`,
        sheet: { scale_auto: false, scale_denominator: Number(digits) },
      });
      if (Number(digits) < 1) {
        expect(r.diagnostics.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
        expect(r.diagnostics[0]!.message).toContain(`at 1:${digits} `);
      }
    }
  });

  it("preserves ordinary stamps and rounds only the display of tiny ratios to six significant digits", () => {
    for (const [ratio, digits, denominator] of [
      ["3:100", "33.3333", 100 / 3],
      ["3:1", "0.3333", 1 / 3],
      ["10:1", "0.1", 0.1],
      ["11:1", "0.0909091", 1 / 11],
      ["300000:1", "0.00000333333", 1 / 300000],
      ["6000000:1", "0.000000166667", 1 / 6000000],
      ["7000000:1", "0.000000142857", 1 / 7000000],
    ] as const) {
      const src = sheet(ratio);
      const r = compile(src);
      expect(r.svg).toContain(`>1:${digits}</text>`);
      expect(describePlan(src)).toMatchObject({
        ok: true,
        scale: `1:${digits}`,
        sheet: { scale_auto: false, scale_denominator: denominator },
      });
      if (denominator < 1) {
        expect(r.diagnostics.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
        expect(r.diagnostics[0]!.message).toContain(`at 1:${digits} `);
      } else expect(r.diagnostics).toEqual([]);
    }
  });

  it("quotes the normalized ratio alongside the paper limit without rounding back to the limit", () => {
    const message = (ratio: string) => {
      const r = compile(sheet(ratio));
      expect(r.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
      return r.diagnostics[0]!.message;
    };
    expect(message("0.09:10168")).toContain("0.09:10168` (about 1:112977.8) exceeds the maximum denominator of 112977");
    expect(message("2:225954.002")).toContain("about 1:112977.001");
  });

  it("reports a rejected scale once without warnings about the fallback scale on one or more storeys", () => {
    for (const [body, warning] of [
      ["room at (0,0) size 300000x4000", "W_SCALE_OVERFLOW"],
      ["column at (0,0) size 300000x4000", "W_DRAWING_OVERFLOW"],
    ]) {
      for (const drawing of [body, `level 0 { ${column} } level 1 { ${body} }`]) {
        const codes = (setting: string) =>
          compile(`plan "S" { paper A4 ${setting} ${drawing} }`).diagnostics.map((d) => d.code);
        expect(codes("scale 1:0")).toEqual(["E_NON_FINITE"]);
        expect(codes("scale 1:112978")).toEqual(["E_OUT_OF_RANGE"]);
        expect(codes("")).toEqual([warning]);
        expect(codes("scale 1:500")).toEqual([warning]);
      }
    }
  });

  it("compares the written decimal ratio at each paper limit, including fractional excess", () => {
    for (const [paper, ratio, max] of [
      ["A4", "0.09:10167.93", 112977],
      ["A0", "0.09:2539.8", 28220],
    ] as const) {
      expect(describePlan(sheet(ratio, paper))).toMatchObject({
        ok: true,
        scale: `1:${max}`,
        sheet: { scale_denominator: max, scale_auto: false },
      });
      expect(compile(sheet(ratio, paper)).svg).toContain(`>1:${max}</text>`);
      expect(compile(sheet(`1:${max}`, paper)).errors).toEqual([]);
      for (const bad of [`1:${max + 1}`, `1:${max}.5`, `${ratio}0000001`]) {
        const r = compile(sheet(bad, paper));
        expect(r.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
        expect(r.diagnostics[0]!.message).toContain(`exceeds the maximum denominator of ${max} on ${paper}`);
        expect(r.diagnostics[0]!.message).not.toContain(" mm");
      }
    }
    const huge = compile(sheet(`1:1${"0".repeat(306)}`));
    expect(huge.diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    expect(huge.diagnostics[0]!.message).toContain("beyond the numeric range");
    expect(huge.diagnostics[0]!.message).not.toMatch(/0 mm|Infinity|NaN/);
  });
});

suite("standalone annotations", () => {
  it("counts a dimension or a valid section mark as a drawing", () => {
    const dim = compile('plan "p" { dim (0,0)->(4000,0) }');
    expect(dim.diagnostics).toEqual([]);
    expect(dim.svg).toContain(">4000</text>");
    expect(dim.scene!.nodes.filter((n) => n.layer === "dims" && n.prim.t === "line")).toHaveLength(5);
    const section = compile('plan "p" { section A (0,0)->(4000,0) look north }');
    expect(section.diagnostics).toEqual([]);
    expect(section.scene!.nodes.filter((n) => n.layer === "annotations" && n.prim.t === "line")).toHaveLength(4);
  });

  it("still warns for an empty plan, unused automatic dimensions and a hidden route", () => {
    for (const body of ["units mm", "dims auto", "route ped (0,0) (4000,0)"]) {
      const r = compile(`plan "p" { ${body} }`);
      expect(r.scene!.nodes).toEqual([]);
      expect(r.diagnostics.map((d) => d.code)).toEqual(["W_EMPTY_PLAN"]);
    }
  });
});

suite("sheet — W_SCALE_OVERFLOW", () => {
  it("warns (and never errors) when the declared scale does not fit", () => {
    // 8 × 6 m at 1:1 needs 8 m of paper.
    const r = compile(plan("paper A4\n  scale 1:1"), { noCache: true });
    expect(r.errors).toEqual([]);
    const w = r.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW");
    expect(w.length).toBe(1);
    expect(w[0]!.severity).toBe("warning");
    expect(w[0]!.message).toContain("A4");
    expect(r.svg).not.toBe(""); // rendered anyway
  });

  it("points at the `scale` statement it is about", () => {
    const src = plan("paper A4\n  scale 1:1");
    const d = compile(src, { noCache: true }).diagnostics.find((x) => x.code === "W_SCALE_OVERFLOW")!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe("scale 1:1");
  });

  it("never fires when the plan fits, and never without a `paper`", () => {
    const fine = compile(plan("paper A2\n  scale 1:100"), { noCache: true });
    expect(fine.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toEqual([]);
    const bare = compile(plan("scale 1:1"), { noCache: true });
    expect(bare.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toEqual([]);
  });

  it("never fires on an auto-fitted plan that the candidates can serve", () => {
    const r = compile(plan("paper A4"), { noCache: true });
    expect(r.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toEqual([]);
  });

  it("grows the page instead of clipping, and says so", () => {
    const scene = sceneOf(plan("paper A4\n  scale 1:1"));
    expect(scene.sheet!.fits).toBe(false);
    expect(scene.sheet!.grown).toBe(true);
    // Every drawn primitive stays inside the page.
    const p = scene.sheet!.page;
    expect(scene.bounds.minX).toBeGreaterThanOrEqual(p.x);
    expect(scene.bounds.maxX).toBeLessThanOrEqual(p.x + p.w);
    expect(scene.bounds.minY).toBeGreaterThanOrEqual(p.y);
    expect(scene.bounds.maxY).toBeLessThanOrEqual(p.y + p.h);
  });
});

/**
 * **The margin tables are part of the sheet, so the fit rule has to see them.**
 *
 * `schedule rooms` / `legend` lay out in a band BELOW the bottom chrome, and for three
 * releases `usablePlanMm` did not reserve a millimetre of it. The consequence was not a
 * cosmetic one: `library.arch` on A3 emitted a 420 × 322.6 mm page onto a 420 × 297 mm
 * sheet, `describe().sheet.fits` said `true`, and `validate --strict` was silent — the fit
 * rule measured the drawing, and the drawing was never what overflowed.
 *
 * Two halves, both below: the band is now reserved from the same row arithmetic the layout
 * draws with (one source, so they cannot drift apart again), and a plan that asks for
 * neither table reserves exactly nothing, which is what keeps every existing sheet where
 * it was.
 */
suite("sheet — the margin tables are inside the fit rule", () => {
  /** A plan with `n` rooms, so the schedule's row count is a knob the test can turn. */
  function roomsPlan(settings: string, n: number): string {
    const rooms = Array.from(
      { length: n },
      (_, i) => `  room id=r${i} at (0,${i * 3000}) size 8000x3000 label "R${i}" uses hall`,
    ).join("\n");
    return `plan "P" {
  units mm
  ${settings}
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,${n * 3000}) (0,${n * 3000}) close }
${rooms}
  door on shell at 5% width 900
}`;
  }

  it("reserves the table band from the usable HEIGHT, and nothing from the width", () => {
    const none = usablePlanMm(841, 594, 1, { autoDims: false, titleRows: 4, tableRows: 0 });
    const some = usablePlanMm(841, 594, 1, { autoDims: false, titleRows: 4, tableRows: 12 });
    expect(some.w).toBe(none.w);
    expect(none.h - some.h).toBeCloseTo(tableBandDepth(SHEET_MM.ref, 12), 9);
    expect(some.h).toBeLessThan(none.h);
  });

  it("reserves NOTHING for a plan that asks for neither table", () => {
    // The compatibility half: `tableBandDepth(_, 0)` is exactly 0, so every sheet that
    // shipped before this change keeps the fit verdict — and the bytes — it had.
    expect(tableBandDepth(SHEET_MM.ref, 0)).toBe(0);
    const a = usablePlanMm(841, 594, 100, { autoDims: true, titleRows: 4, tableRows: 0 });
    const b = usablePlanMm(841, 594, 100, { autoDims: true, titleRows: 4, tableRows: 0 });
    expect(a).toEqual(b);
    expect(compile(plan("paper A2\n  scale 1:100"), { noCache: true }).svg).toBe(
      compile(plan("paper A2\n  scale 1:100"), { noCache: true }).svg,
    );
  });

  it("counts the rows the LAYOUT draws — one arithmetic, not two", () => {
    // The bug was two answers to one question. `layoutSheetTables` sizes each table as
    // `rowH × <count>`; the fit rule reserves `tableRowsHeight(refDim, <count>)` for the
    // same count. Both come from `scheduleRowCount` / `legendRowCount` here, so a row added
    // to either table moves the drawn box and the reservation together.
    const src = roomsPlan("paper A1 landscape\n  scale 1:100\n  schedule rooms\n  legend", 5);
    const ir = resolve(parse(src).plan!).ir;
    const scene = toScene(ir);
    const t = scene.chrome!.tables!;
    const sched = t.schedule!;
    const legend = t.legend!;
    // 5 rooms: caption + headings + 5 + TOTAL = 8. The legend: caption + its entries.
    expect(sched.rows).toHaveLength(5);
    const schedRows = scheduleRowCount({
      rows: sched.rows,
      total_m2: sched.total_m2,
      net_total_m2: sched.net_total_m2,
      groups: sched.groups,
    });
    expect(schedRows).toBe(8);
    expect(sched.h).toBeCloseTo(tableRowsHeight(scene.sizes.refDim, schedRows), 6);
    expect(legend.h).toBeCloseTo(tableRowsHeight(scene.sizes.refDim, legendRowCount(legend.entries.length)), 6);
    // …and the count the FIT rule was handed is the same one, from the same IR.
    expect(
      planTableRows({
        schedule: ir.schedule,
        legend: ir.legend,
        rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
        zones: ir.zones,
        walls: ir.walls,
        furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
      }),
    ).toBe(Math.max(schedRows, legendRowCount(legend.entries.length)));
  });

  it("the deeper of the two tables is what the band reserves", () => {
    const schedule = {
      rows: [{ no: "01", id: "a", name: "A", area_m2: 1, net_area_m2: 1 }],
      total_m2: 1,
      net_total_m2: 1,
      groups: [],
    };
    // Schedule: 3 + 1 = 4 rows. Legend: 1 + 9 = 10.
    const legend = Array.from({ length: 9 }, (_, i) => ({ kind: "fixture" as const, key: `k${i}`, name: `k${i}` }));
    expect(tableBandRows(schedule, null)).toBe(4);
    expect(tableBandRows(null, legend)).toBe(10);
    expect(tableBandRows(schedule, legend)).toBe(10);
    expect(tableBandRows(null, null)).toBe(0);
  });

  it("REPRODUCES the reported case: a schedule can push a page past its own paper", () => {
    // The recorded symptom, stated as a property rather than as `library.arch`'s numbers:
    // take a plan that fits its sheet with room to spare, add enough schedule rows to eat
    // the remaining band, and the page must NOT come back reporting `fits: true`.
    const bareSrc = roomsPlan("paper A3 landscape\n  scale 1:100", 8);
    const bare = compile(bareSrc, { noCache: true });
    expect(bare.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toEqual([]);
    expect(describePlan(bareSrc).sheet!.fits).toBe(true);
    expect(bare.scene!.sheet!.grown).toBe(false);
    expect(bare.scene!.height / 100).toBe(297);

    const tabled = roomsPlan("paper A3 landscape\n  scale 1:100\n  schedule rooms\n  legend", 8);
    const r = compile(tabled, { noCache: true });
    // The bytes are the proof: the page really is taller than the A3 it declares. That was
    // true before this change too — `fits` and the diagnostic were what lied about it.
    expect(r.scene!.sheet!.grown).toBe(true);
    expect(r.scene!.height / 100).toBeGreaterThan(297);
    expect(describePlan(tabled).sheet!.fits).toBe(false);
    expect(r.diagnostics.filter((x) => x.code === "W_SCALE_OVERFLOW")).toHaveLength(1);
    // Nothing about the BUILDING changed — only the sheet furniture the plan asked for.
    expect(describePlan(tabled).bbox).toEqual(describePlan(bareSrc).bbox);
  });

  it("auto-fit sees the tables too — it can pick a coarser scale because of them", () => {
    // The other consequence: with the band reserved, the finest scale that still fits may
    // be coarser than it was. A silent overflow becomes a smaller, correct drawing.
    const withTables = describePlan(roomsPlan("paper A3 landscape\n  schedule rooms\n  legend", 7));
    const without = describePlan(roomsPlan("paper A3 landscape", 7));
    expect(without.sheet!.scale_auto).toBe(true);
    expect(withTables.sheet!.scale_auto).toBe(true);
    expect(withTables.sheet!.scale_denominator).toBeGreaterThanOrEqual(without.sheet!.scale_denominator);
  });
});

/**
 * **The margin tables' WIDTH is inside the fit rule too (RM9.100).**
 *
 * The tables stand side by side in one row from the drawing's left edge, and `layoutChrome` grows
 * the page's right margin to hold the row however narrow the building is. The fit rule reserved
 * the row's depth and never its width, so a 6 m house on A4 portrait at 1:50 with four tables came
 * out on a page 219.32 mm wide (with `notes`, 247.5 mm) while `sheet.fits` said `true` and nothing
 * warned. Beside the margin the building and its chains ask for, the row is no narrower at a
 * coarser scale, so the verdict reports it at the scale in force and auto-fit does not chase it; a
 * row that hand-written dimensions or an axis push out is the drawing's overrun, which a coarser
 * scale can cure.
 */
suite("sheet — the margin-table row's width is inside the fit rule", () => {
  /** A 6 × 4 m house with a patio below it, on A4 portrait, with the tables `settings` names. */
  const house = (settings: string) => `plan "Row" {
  units mm
  paper A4 portrait
  ${settings}
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Room" uses living
  door on shell at 40% width 900
  outdoor id=p patio at (0,4200) size 6000x2000 label "Patio"
}`;
  const TABLES = "schedule rooms\n  schedule openings\n  legend";
  const overflow = (src: string) =>
    compile(src, { noCache: true }).diagnostics.filter(
      (d) => d.code === "W_SCALE_OVERFLOW" || d.code === "W_DRAWING_OVERFLOW",
    );
  /** The row's width and the width it has, in sheet mm, as the warning quotes them. */
  const quoted = (message: string): [number, number] => {
    const m = /measure ([\d.]+) mm across on the sheet, against ([\d.]+) mm/.exec(message);
    if (!m) throw new Error(`no margin-table row quoted in: ${message}`);
    return [Number(m[1]), Number(m[2])];
  };
  /** How far a page came out wider than its paper, in sheet mm. */
  const grewBy = (width: number, denom: number, paperW: number): number => width / denom - paperW;
  /** The storey's drawn extent as `resolve()` measures it, with nothing past the building. */
  const page = (tableWidth?: number): DrawnExtent => ({
    w: 0,
    h: 0,
    beyond: NOTHING_BEYOND,
    ink: NOTHING_BEYOND,
    across: NOTHING_BEYOND,
    ...(tableWidth === undefined ? {} : { tableWidth }),
  });

  it("REPRODUCES repro 1: rooms, openings, legend and outdoor schedules overrun A4 portrait at 1:50", () => {
    const src = house(`scale 1:50\n  ${TABLES}\n  schedule outdoor`);
    const r = compile(src, { noCache: true });
    // The bytes: the page really is wider than the A4 it declares.
    expect(r.scene!.sheet!.grown).toBe(true);
    expect(r.scene!.width / 50).toBeCloseTo(219.32, 2);
    expect(describePlan(src).sheet!.fits).toBe(false);
    const warned = overflow(src);
    expect(warned.map((d) => d.code)).toEqual(["W_SCALE_OVERFLOW"]);
    // It quotes the row on the sheet, and the overrun it quotes is how far the page grew.
    const [w, room] = quoted(warned[0]!.message);
    expect(Math.abs(w - room - grewBy(r.scene!.width, 50, 210))).toBeLessThanOrEqual(0.01);
    expect(warned[0]!.message).toContain("Use a larger sheet or one fewer margin table.");
    expect(warned[0]!.message).not.toContain("coarser");
    // Nothing about the building changed — only the sheet furniture the plan asked for.
    expect(describePlan(src).bbox).toEqual(describePlan(house("scale 1:50")).bbox);
  });

  it("REPRODUCES repro 2: the same tables with `notes` and no outdoor schedule", () => {
    const src = house(`scale 1:50\n  ${TABLES}\n  notes "All dimensions in millimetres."`);
    const r = compile(src, { noCache: true });
    expect(r.scene!.width / 50).toBeCloseTo(247.5, 2);
    expect(describePlan(src).sheet!.fits).toBe(false);
    const warned = overflow(src);
    expect(warned.map((d) => d.code)).toEqual(["W_SCALE_OVERFLOW"]);
    const [w, room] = quoted(warned[0]!.message);
    expect(Math.abs(w - room - grewBy(r.scene!.width, 50, 210))).toBeLessThanOrEqual(0.01);
  });

  it("a row the paper holds is no overflow: three tables fit A4 portrait at 1:50", () => {
    const src = house(`scale 1:50\n  ${TABLES}`);
    const r = compile(src, { noCache: true });
    expect(r.scene!.sheet!.grown).toBe(false);
    expect(r.scene!.width / 50).toBe(210);
    expect(describePlan(src).sheet!.fits).toBe(true);
    expect(overflow(src)).toEqual([]);
  });

  it("counts the width the LAYOUT draws — one arithmetic, not two", () => {
    const src = house(`scale 1:50\n  ${TABLES}\n  schedule outdoor\n  notes "One."`);
    const ir = resolve(parse(src).plan!).ir;
    const t = toScene(ir).chrome!.tables!;
    expect(planTableWidth(tablesOf(ir), SHEET_MM.ref * 50)).toBeCloseTo(t.right - t.left, 6);
    expect(t.outdoor).toBeDefined();
    expect(t.notes).toBeDefined();
  });

  it("decides at the row's own edge, page by page, whatever the building", () => {
    // At 1:1 the fit is in sheet mm: the row has the paper less the left margin and a gap.
    const input = { autoDims: false, titleRows: 4, tableRows: 3 } as const;
    const room = 210 - SHEET_MM.margin - SHEET_MM.ref * GAP_F;
    expect(tableRowOverrun(210, 297, 1, input, [page(room)])).toBeUndefined();
    expect(tableRowOverrun(210, 297, 1, input, [page(room + 0.01)])).toMatchObject({ w: room + 0.01 });
    expect(tableRowOverrun(210, 297, 1, input, [page(room + 0.01)])!.room).toBeCloseTo(room, 9);
    // Each page against its own row: the wider one is quoted, a page with none asks nothing.
    expect(tableRowOverrun(210, 297, 1, input, [page(room - 1), page(room + 2), page()])!.w).toBe(room + 2);
    expect(tableRowOverrun(210, 297, 1, input, [page(), page(0)])).toBeUndefined();
  });

  it("auto-fit keeps the building's scale: a coarser one holds the row no better", () => {
    const auto = describePlan(house(`${TABLES}\n  schedule outdoor`));
    const plain = describePlan(house(TABLES));
    expect(auto.sheet!.scale_auto).toBe(true);
    expect(auto.sheet!.scale_denominator).toBe(plain.sheet!.scale_denominator);
    expect(plain.sheet!.fits).toBe(true);
    expect(auto.sheet!.fits).toBe(false);
  });

  it("a row pushed out with the left margin by a hand dimension is a DRAWING overflow", () => {
    // A hand dimension's line stands 2.5 m left of the building: the left margin grows to hold it,
    // and the row, which starts at the drawing's edge, runs past the paper with it.
    const src = house(`scale 1:50\n  ${TABLES}\n  dim (0,0)->(0,4000) offset 2500`);
    const r = compile(src, { noCache: true });
    expect(r.scene!.sheet!.grown).toBe(true);
    expect(describePlan(src).sheet).toMatchObject({ fits: true, drawing_fits: false });
    const warned = overflow(src);
    expect(warned.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    const [w, room] = quoted(warned[0]!.message);
    expect(Math.abs(w - room - grewBy(r.scene!.width, 50, 210))).toBeLessThanOrEqual(0.01);
  });

  it("measures the row from the drawing's left edge: ground left of a dimensioned building is no overflow", () => {
    // Review of RM9.100: a deck 2.5 m left of the building holds the `dims auto` band, and the row
    // starts at the deck. Measured from the building's face it read 13791 mm against 13438 mm and
    // `finish` chose A3; the page is the A4 it declares.
    for (const dims of ["", "dims auto\n  "]) {
      const src = `plan "Row" {
  units mm
  paper A4 landscape
  scale 1:50
  ${dims}schedule rooms
  schedule openings
  schedule outdoor
  legend
  notes "One."
  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,4000) (0,4000) close }
  room id=r at (0,0) size 3000x4000 label "Room" uses living
  door on shell at 40% width 900
  window on shell at 80% width 1200
  outdoor id=p patio at (0,4200) size 3000x2000 label "Patio"
  outdoor id=q deck at (-2500,0) size 2000x2000 label "Deck"
}`;
      const r = compile(src, { noCache: true });
      expect(r.scene!.width / 50, dims).toBe(297);
      expect(describePlan(src).sheet, dims).toMatchObject({ fits: true });
      expect(describePlan(src).sheet!.drawing_fits, dims).toBeUndefined();
      expect(overflow(src), dims).toEqual([]);
      // `finish`, choosing the sheet, keeps A4 landscape.
      const bare = src.replace("  paper A4 landscape\n  scale 1:50\n", "");
      expect(finish(bare).source).toContain("paper A4 landscape");
    }
  });

  it("a shared sheet measures each page against its own row, and warns once", () => {
    const two = (low: string, high: string, extra = "") => `plan "Two" {
  units mm
  paper A4 portrait
  scale 1:50
  ${TABLES}${extra}
  level 0 { wall id=a exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room at (0,0) size 6000x4000 label "Low" uses living
    door on a at 40% width 900
    ${low} }
  level 1 { wall id=b exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room at (0,0) size 6000x4000 label "High" uses living
    ${high} }
}`;
    // Review of RM9.100: the ground page's dimension pushes its narrower row out, the upper page's
    // wider row has no such margin; both pages come out the A4 they declare, and nothing warns.
    const fine = two("dim (0,0)->(0,4000) offset 1750", "door on b at 40% width 1800 glazed_sliding");
    const r = compile(fine, { noCache: true });
    expect(r.pages!.map((p) => p.scene!.width / 50)).toEqual([210, 210]);
    expect(describePlan(fine).sheet!.fits).toBe(true);
    expect(describePlan(fine).sheet!.drawing_fits).toBeUndefined();
    expect(overflow(fine)).toEqual([]);
    // A plan-level `schedule outdoor` draws its table on every page, so both rows run off: one
    // warning for the building.
    const over = two(
      "",
      'door on b at 40% width 900\n    outdoor patio at (0,4200) size 6000x2000 label "Terrace"',
      "\n  schedule outdoor",
    );
    const o = compile(over, { noCache: true });
    expect(o.pages!.map((p) => p.scene!.sheet!.grown)).toEqual([true, true]);
    expect(o.diagnostics.filter((d) => d.code === "W_SCALE_OVERFLOW")).toHaveLength(1);
    expect(describePlan(over).sheet!.fits).toBe(false);
  });

  it("bounds the ROOM(S) column under the plan's own word for the outside, without probing a door", () => {
    // A 34-character word for the outside widens the DOOR & WINDOW SCHEDULE's ROOM(S) column, and
    // with it the row: on a page whose dimension pushes the row out, the A4 then grows past its paper.
    const word = "OUTSIDE THE BUILDING ENVELOPE WWWW";
    expect(word).toHaveLength(34);
    const ext = (text: string) => `plan "Ext" {
  units mm
  paper A4 portrait
  scale 1:50
  ${TABLES}
  ${text}
  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,4000) (0,4000) close }
  room id=r at (0,0) size 3000x4000 label "Room" uses living
  door on shell at 40% width 900
  dim (0,0)->(0,4000) offset 1500
}`;
    const plain = compile(ext(""), { noCache: true });
    expect(plain.scene!.width / 50).toBe(210);
    expect(describePlan(ext("")).sheet!.fits).toBe(true);
    const src = ext(`sheet text { exterior "${word}" }`);
    const r = compile(src, { noCache: true });
    const t = r.scene!.chrome!.tables!;
    expect(t.openings!.rows[0]!.rooms).toContain(word);
    expect(r.scene!.sheet!.grown).toBe(true);
    // The dimension pushes the row out, so it is the drawing that does not fit.
    expect(describePlan(src).sheet).toMatchObject({ fits: true, drawing_fits: false });
    const warned = overflow(src);
    expect(warned.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    const [w, room] = quoted(warned[0]!.message);
    expect(Math.abs(w - room - grewBy(r.scene!.width, 50, 210))).toBeLessThanOrEqual(0.01);
    // The bound is never narrower than the row drawn; here, two names that fit their cell, it is exact.
    const ir = resolve(parse(src).plan!).ir;
    const bound = planTableWidth({ ...tablesOf(ir), text: sheetText(ir.sheetText?.entries) }, SHEET_MM.ref * 50);
    expect(bound).toBeGreaterThanOrEqual(t.right - t.left - 1e-6);
    expect(bound).toBeCloseTo(t.right - t.left, 6);
  });

  it("bounds the ROOM(S) column tightly: a word no cell can hold widens nothing", () => {
    // Review round 2 of RM9.100: a word with a space in it, two long room names and one interior
    // door. No cell names the outside or holds the word, so the column is the plain one; the
    // bound read every name pair as holding it and said `fits: false` on a page that is A4.
    const src = `plan "Ext" {
  units mm
  paper A4 portrait
  scale 1:50
  ${TABLES}
  sheet text { exterior "the outdoors" }
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid interior thickness 100 { (4000,0) (4000,4000) }
  room id=r1 at (0,0) size 4000x4000 label "A very long living room name indeed" uses living
  room id=r2 at (4000,0) size 4000x4000 label "Kitchen and dining area combined" uses kitchen
  door on mid at 50% width 900
}`;
    const r = compile(src, { noCache: true });
    const t = r.scene!.chrome!.tables!;
    expect(r.scene!.width / 50).toBe(210);
    expect(describePlan(src).sheet!.fits).toBe(true);
    expect(overflow(src)).toEqual([]);
    const ir = resolve(parse(src).plan!).ir;
    const bound = planTableWidth({ ...tablesOf(ir), text: sheetText(ir.sheetText?.entries) }, SHEET_MM.ref * 50);
    expect(bound).toBeCloseTo(t.right - t.left, 6);
    // With a door onto the outside, its cell holds the word, clipped as drawn: still exact here.
    const door = src.replace("door on mid", "door on shell at 10% width 900\n  door on mid");
    const d = compile(door, { noCache: true }).scene!.chrome!.tables!;
    const dir = resolve(parse(door).plan!).ir;
    const dBound = planTableWidth({ ...tablesOf(dir), text: sheetText(dir.sheetText?.entries) }, SHEET_MM.ref * 50);
    expect(d.openings!.rows.some((row) => row.rooms.includes("the outdoors"))).toBe(true);
    expect(dBound).toBeCloseTo(d.right - d.left, 6);
  });

  /** RM9.109: an exterior door opens from "B"; the long name is the other room's. */
  const otherRoom = `plan "Ext" {
  units mm
  paper A4 portrait
  scale 1:100
  ${TABLES}
  sheet text { exterior "OUTSIDE THE BUILDING ENVELOPE WWWW" }
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid interior thickness 100 { (4000,0) (4000,4000) }
  room id=r1 at (0,0) size 4000x4000 label "A very long living room name indeed" uses living
  room id=r2 at (4000,0) size 4000x4000 label "B" uses kitchen
  door on shell at 40% width 900
  door on mid at 50% width 900
  dim (0,0)->(0,4000) offset 2500
}`;
  const textOf = (ir: ReturnType<typeof resolve>["ir"]) => sheetText(ir.sheetText?.entries);

  it("reads an exterior door's ROOM(S) cell as drawn: another room's long name is no overflow", () => {
    // The bound read every room as one the exterior door opens from: 175.41 mm against the 171.75 mm
    // the dimension leaves, and `W_DRAWING_OVERFLOW` on a page that is the A4 it declares.
    const r = compile(otherRoom, { noCache: true });
    const t = r.scene!.chrome!.tables!;
    expect(r.scene!.width / 100).toBe(210);
    expect(describePlan(otherRoom).sheet).toMatchObject({ fits: true });
    expect(describePlan(otherRoom).sheet!.drawing_fits).toBeUndefined();
    expect(overflow(otherRoom)).toEqual([]);
    const ir = resolve(parse(otherRoom).plan!).ir;
    const cells = exteriorDoorCells({ ...ir, text: textOf(ir) }, 1);
    expect(cells).toEqual(["OUTSIDE THE BUILDING ENVELOPE WWWW / B"]);
    const width = (exteriorCells?: readonly string[]) =>
      planTableWidth({ ...tablesOf(ir), text: textOf(ir), exteriorCells }, SHEET_MM.ref * 100);
    expect(width(cells)).toBeCloseTo(t.right - t.left, 6);
    // Without the cells, every room's name beside the outside: wider than drawn, never narrower.
    expect(width() / 100).toBeCloseTo(175.41, 2);
    expect((t.right - t.left) / 100).toBeCloseTo(167.17, 2);
  });

  it("charges the exterior doors' cells to their own allowance before probing; a step short falls back", () => {
    const ir = resolve(parse(otherRoom).plan!).ir;
    const text = textOf(ir);
    const cost = exteriorDoorCellSteps(ir.elements);
    const exterior = new Set(
      ir.elements.filter((e) => e.kind === "door" && e.host?.category === "exterior").map((e) => e.id),
    );
    const drawn = openingRows(ir.elements, text)
      .filter((row) => exterior.has(row.id))
      .map((row) => row.rooms);
    expect(exteriorDoorCells({ ...ir, text }, 1, cost)).toEqual(drawn);
    // One step short: no probe, no error, and the column keeps its bound from the names.
    expect(exteriorDoorCells({ ...ir, text }, 1, cost - 1)).toBeUndefined();
    // The resolution's own meter is never charged, so no plan's step count moves for this.
    const run = withStepMeter(0, () => exteriorDoorCells({ ...ir, text }, 1));
    expect("value" in run && run.value).toEqual(drawn);
    expect(run.used).toBe(0);
    // Under the English word, or with no DOOR & WINDOW SCHEDULE, nothing is derived or charged.
    expect(exteriorDoorCells({ ...ir, text: sheetText(undefined) }, 1)).toBeUndefined();
    expect(exteriorDoorCells({ ...ir, openingSchedule: undefined, text }, 1)).toBeUndefined();
    // A storey's allowance is its share of the building's.
    expect(exteriorDoorCells({ ...ir, text }, Math.ceil(EXTERIOR_CELL_STEPS / (cost - 1)))).toBeUndefined();
  });

  /** A comb-shaped room (`teeth` notches 300 mm deep, 100 mm apart) and a plain one, behind an exterior wall. */
  const comb = (teeth: number, doors: string) => {
    const w = teeth * 100;
    const ring: string[] = [];
    for (let i = 0; i < teeth; i++)
      ring.push(`(${i * 100},0) (${i * 100},300) (${i * 100 + 50},300) (${i * 100 + 50},0)`);
    return `plan "Comb" {
  units mm
  paper A1 landscape
  schedule openings
  sheet text { exterior "the outdoors" }
  wall id=shell exterior thickness 200 { (0,0) (${2 * w},0) (${2 * w},3000) (0,3000) close }
  room id=c polygon ${ring.join(" ")} (${w},0) (${w},3000) (0,3000) label "Comb"
  room id=p at (${w},0) size ${w}x3000 label "Plain"
  ${doors}
}`;
  };

  it("pays for every ring point the probe reads: the charge bounds the work", () => {
    const ir = resolve(
      parse(
        comb(20, "door on shell at 5% width 900\n  door on shell at 12% width 900\n  door on shell at 30% width 900"),
      ).plan!,
    ).ir;
    // Count each ring point the probe reads, through the room's own ring.
    let reads = 0;
    const counted = ir.elements.map((e) => {
      if (e.kind !== "room" || !e.poly) return e;
      const poly = new Proxy(e.poly, {
        get(target, key, receiver) {
          if (typeof key === "string" && key !== "" && String(Number(key)) === key) reads++;
          return Reflect.get(target, key, receiver);
        },
      });
      return { ...e, poly };
    });
    const cost = exteriorDoorCellSteps(counted);
    expect(exteriorDoorCells({ ...ir, elements: counted, text: textOf(ir) }, 1, cost)).toHaveLength(3);
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThanOrEqual(cost * RING_READS_PER_STEP);
  });

  it("a storey the allowance cannot pay for compiles as before, on the bound from the names", () => {
    const src = comb(100, "door on shell at 5% width 900\n  door on shell at 15% width 900");
    const ir = resolve(parse(src).plan!).ir;
    expect(exteriorDoorCellSteps(ir.elements)).toBeGreaterThan(EXTERIOR_CELL_STEPS);
    expect(exteriorDoorCells({ ...ir, text: textOf(ir) }, 1)).toBeUndefined();
    const r = compile(src, { noCache: true });
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const t = r.scene!.chrome!.tables!;
    const denom = describePlan(src).sheet!.scale_denominator;
    expect(planTableWidth({ ...tablesOf(ir), text: textOf(ir) }, SHEET_MM.ref * denom)).toBeGreaterThanOrEqual(
      t.right - t.left - 1e-6,
    );
  });

  /** A word for the outside with a dot in it, beside a room name long enough to be clipped. */
  const dotted = (word: string, tag: string, name: string) => `plan "ext-dot" {
  units mm
  paper A4 portrait
  scale 1:100
  ${TABLES}
  sheet text { exterior "${word}" tag "${tag}" }
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid interior thickness 100 { (4000,0) (4000,4000) }
  room id=r1 at (0,0) size 4000x4000 label "${name}" uses living
  room id=r2 at (4000,0) size 4000x4000 label "B" uses kitchen
  door on shell at 60% width 900
  window on shell at 10% width 900
}`;

  it("reads the `...` a clipped cell ends with: a word with a dot widens the column it widens drawn", () => {
    // Review of RM9.109: the window's cell is the long name clipped to `WWW…WWW...`, which holds the
    // word "."; no room's name does, so the bound left the cell out. A long TAG heading takes the row
    // to the paper's edge. At 29 T's the row ran past A4 with no warning on main as well; at 33 main
    // reported it only through reading every room beside the exterior door.
    for (const tag of ["T".repeat(29), "T".repeat(33)]) {
      const src = dotted(".", tag, "W".repeat(32));
      const r = compile(src, { noCache: true });
      expect(r.scene!.chrome!.tables!.openings!.rows.some((row) => row.rooms.endsWith("..."))).toBe(true);
      expect(r.scene!.sheet!.grown, tag).toBe(true);
      expect(describePlan(src).sheet!.fits, tag).toBe(false);
      expect(
        overflow(src).map((d) => d.code),
        tag,
      ).toEqual(["W_SCALE_OVERFLOW"]);
    }
    // A realistic word, `EXT.`: the bound is the row drawn, where it read 4.06 mm short.
    const src = dotted("EXT.", "T".repeat(31), "MMMWWW MMMWWW MMWEXTENSION WING");
    const r = compile(src, { noCache: true });
    const t = r.scene!.chrome!.tables!;
    const ir = resolve(parse(src).plan!).ir;
    const cells = exteriorDoorCells({ ...ir, text: textOf(ir) }, 1);
    const bound = planTableWidth({ ...tablesOf(ir), text: textOf(ir), exteriorCells: cells }, SHEET_MM.ref * 100);
    expect(bound).toBeCloseTo(t.right - t.left, 6);
  });

  it("a shared sheet reads each storey's exterior door cells as drawn (`tableRowOf`)", () => {
    // Review of RM9.109: both storeys' exterior doors open from "B"; the long name is the other room's.
    // Read as every room beside the outside, the row measured 175.41 mm against 171.75 mm and
    // `W_DRAWING_OVERFLOW` was raised over two pages that are the A4 they declare.
    const storey = (n: number, a: string, b: string, door: string, dim: string) => `  level ${n} "L${n}" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall id=mid interior thickness 100 { (4000,0) (4000,4000) }
    room id=r1 at (0,0) size 4000x4000 label "${a}" uses living
    room id=r2 at (4000,0) size 4000x4000 label "${b}" uses kitchen
    ${door}
    door on mid at 50% width 900
    ${dim}
  }`;
    const long = "A very long living room name indeed";
    const src = `plan "MS" {
  units mm
  paper A4 portrait
  scale 1:100
  ${TABLES}
  sheet text { exterior "OUTSIDE THE BUILDING ENVELOPE WWWW" }
${storey(1, long, "B", "door on shell at 40% width 900", "dim (0,0)->(0,4000) offset 2500")}
${storey(2, "B", long, "door on shell at 10% width 900", "")}
}`;
    const r = compile(src, { noCache: true });
    expect(r.pages!.map((p) => p.scene!.width / 100)).toEqual([210, 210]);
    expect(r.pages!.map((p) => p.scene!.sheet!.grown)).toEqual([false, false]);
    expect(describePlan(src).sheet).toMatchObject({ fits: true });
    expect(describePlan(src).sheet!.drawing_fits).toBeUndefined();
    expect(overflow(src)).toEqual([]);
  });

  it("`finish` chooses the sheet the exterior door cells drawn fit, not the bound from every room", () => {
    // Review of RM9.109: read as every room beside the outside, the row needed A3 landscape. The cell
    // drawn is the exterior door's own room's, and the row it draws fits A4 landscape at 1:50, so that
    // is the smallest sheet: compiled there, the page is the A4 it declares and nothing warns.
    const src = `plan "Ext" {
  units mm
  ${TABLES}
  sheet text { exterior "${"W".repeat(30)}" }
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid interior thickness 100 { (4000,0) (4000,4000) }
  room id=r1 at (0,0) size 4000x4000 label "A" uses living
  room id=r2 at (4000,0) size 4000x4000 label "Kitchen" uses kitchen
  door on shell at 10% width 900
  door on mid at 50% width 900
  dim (0,0)->(0,4000) offset 5000
}`;
    const out = finish(src, { only: "sheet" }).source;
    expect(out).toContain("paper A4 landscape");
    expect(out).toContain("scale 1:50");
    const r = compile(out, { noCache: true });
    expect(r.scene!.width / 50).toBe(297);
    expect(r.scene!.sheet!.grown).toBe(false);
    expect(overflow(out)).toEqual([]);
  });

  it("a hand dimension that pushes the row out is cured by a coarser scale: auto-fit and 1:100", () => {
    // Review round 2 of RM9.100: the dimension's line stands 1.5 m left of the building. At 1:50 it
    // pushes the row 0.25 mm past A4; at 1:100 it stands half as far out on the sheet and the row fits.
    const src = (scale: string) => `plan "Row" {
  units mm
  paper A4 portrait
  ${scale}
  schedule rooms
  legend
  notes "One note."
  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,4000) (0,4000) close }
  room id=r at (0,0) size 3000x4000 label "Room" uses living
  door on shell at 40% width 900
  window on shell at 80% width 1200
  outdoor id=p patio at (0,4200) size 3000x2000 label "Patio"
  dim (0,0)->(0,4000) offset 1500
}`;
    const auto = compile(src(""), { noCache: true });
    expect(describePlan(src("")).sheet).toMatchObject({ scale_denominator: 50, scale_auto: true, fits: true });
    expect(describePlan(src("")).sheet!.drawing_fits).toBe(false);
    const warned = overflow(src(""));
    expect(warned.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    const [w, room] = quoted(warned[0]!.message);
    expect(Math.abs(w - room - grewBy(auto.scene!.width, 50, 210))).toBeLessThanOrEqual(0.01);
    const coarser = compile(src("scale 1:100"), { noCache: true });
    expect(coarser.scene!.width / 100).toBe(210);
    expect(describePlan(src("scale 1:100")).sheet).toMatchObject({ fits: true });
    expect(describePlan(src("scale 1:100")).sheet!.drawing_fits).toBeUndefined();
    expect(overflow(src("scale 1:100"))).toEqual([]);
  });

  it("a dimension far left of the building is the drawing's overflow, quoted as the drawing", () => {
    // Review round 2 of RM9.100: with the line 15 m out the row's room went negative and was quoted.
    const src = `plan "Row" {
  units mm
  paper A4 portrait
  scale 1:50
  schedule rooms
  legend
  notes "One note."
  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,4000) (0,4000) close }
  room id=r at (0,0) size 3000x4000 label "Room" uses living
  door on shell at 40% width 900
  window on shell at 80% width 1200
  outdoor id=p patio at (0,4200) size 3000x2000 label "Patio"
  dim (0,0)->(0,4000) offset 15000
}`;
    expect(describePlan(src).sheet).toMatchObject({ fits: true, drawing_fits: false });
    const warned = overflow(src);
    expect(warned.map((d) => d.code)).toEqual(["W_DRAWING_OVERFLOW"]);
    expect(warned[0]!.message).toContain("everything drawn measures");
    expect(warned[0]!.message).not.toContain("margin tables measure");
  });
});

/** The table inputs `resolve()` hands `planTableWidth` for one storey. */
function tablesOf(ir: ReturnType<typeof resolve>["ir"]) {
  return {
    schedule: ir.schedule,
    legend: ir.legend,
    legendAll: ir.legendAll,
    rooms: ir.elements.filter((e): e is RRoom => e.kind === "room"),
    zones: ir.zones,
    walls: ir.walls,
    furniture: ir.elements.filter((e): e is RFurniture => e.kind === "furniture"),
    outdoor: ir.elements.filter((e): e is ROutdoor => e.kind === "outdoor"),
    openingSchedule: ir.openingSchedule,
    outdoorSchedule: ir.outdoorSchedule,
    elements: ir.elements,
    notes: ir.notes,
  };
}

suite("sheet — the page", () => {
  it("is the paper × the denominator, in plan mm", () => {
    const scene = sceneOf(plan("paper A1\n  scale 1:200"));
    expect(scene.sheet!.page.w).toBe(841 * 200);
    expect(scene.sheet!.page.h).toBe(594 * 200);
    expect(scene.width).toBe(scene.sheet!.page.w);
    expect(scene.height).toBe(scene.sheet!.page.h);
    expect(scene.sheet!.grown).toBe(false);
  });

  it("centres the drawing on the sheet", () => {
    const scene = sceneOf(plan("paper A1\n  scale 1:200"));
    const p = scene.sheet!.page;
    const b = scene.bounds;
    const leftGap = (b.minX - p.x) / (p.x + p.w - b.maxX);
    // The drawing itself is centred to within the asymmetry the grown margins add.
    expect(leftGap).toBeGreaterThan(0.8);
    expect(leftGap).toBeLessThan(1.25);
  });

  it("puts the chrome in the sheet's own corners when there is room for it", () => {
    const scene = sceneOf(plan("paper A1\n  scale 1:200"));
    const p = scene.sheet!.page;
    const tb = scene.chrome!.titleBlock!;
    expect(tb.x0 + tb.w).toBeCloseTo(p.x + p.w - scene.sizes.margin, 6);
    expect(scene.chrome!.scaleBar.x0).toBeCloseTo(p.x + scene.sizes.margin, 6);
    // …below the drawing, never on top of it.
    expect(tb.y0).toBeGreaterThan(scene.bounds.maxY);
    expect(tb.y0 + tb.h).toBeLessThanOrEqual(p.y + p.h);
  });

  it("keeps the chrome beside the drawing when the sheet is too tight to re-anchor", () => {
    const scene = sceneOf(plan("paper A4\n  scale 1:1"));
    const p = scene.sheet!.page;
    // Overflowed: the corner band is not clear, so the layout is the classic one —
    // scale bar at the drawing's left edge, title block at its right edge.
    expect(scene.chrome!.scaleBar.x0).toBe(scene.bounds.minX);
    expect(scene.chrome!.titleBlock!.x0).toBe(scene.bounds.maxX - scene.chrome!.titleBlock!.w);
    expect(p.w).toBeGreaterThan(297); // grown past the A4 landscape width
  });
});

suite("sheet — the SVG root carries the true paper size", () => {
  it("emits width/height in millimetres so the file prints at its scale", () => {
    const r = compile(plan("paper A1\n  scale 1:200"), { noCache: true });
    expect(r.svg).toContain('width="841mm" height="594mm"');
    expect(r.svg).toContain('viewBox="-');
  });

  it("uses the portrait dimensions when asked", () => {
    const r = compile(plan("paper A3 portrait\n  scale 1:100"), { noCache: true });
    expect(r.svg).toContain('width="297mm" height="420mm"');
  });

  it("lets an explicit pixel width win (an embedder's box)", () => {
    const r = compile(plan("paper A1\n  scale 1:200"), { noCache: true, width: 800 });
    expect(r.svg).toContain('width="800"');
    expect(r.svg).not.toContain("mm");
  });

  it("the viewBox is the page rectangle", () => {
    const r = compile(plan("paper A1\n  scale 1:200"), { noCache: true });
    const p = r.scene!.sheet!.page;
    expect(r.svg).toContain(`viewBox="${p.x} ${p.y} ${p.w} ${p.h}"`);
  });
});

/**
 * `pdfkit` is an `optionalDependency`. This block used to be `suite.skipIf(!pdfAvailable)`,
 * which is not vacuous — vitest reports a skip — but does not FAIL in CI either, so an
 * install that quietly stopped pulling `optionalDependencies` would silently stop checking
 * that a `paper` plan prints at its true ISO size, in a PUBLISHED output format, with
 * nothing going red. `skipIf` has nowhere to hang the CI throw, so the gate takes the
 * `if (!HAS) { … return; }` shape `test/png.test.ts` and `test/export-pdf.test.ts` use, and
 * the optional-dep rule states: REQUIRED in CI, a VISIBLE named skip locally.
 */
const HAS_PDFKIT = await (async () => {
  try {
    await import("pdfkit" as string);
    return true;
  } catch {
    return false;
  }
})();
const PDFKIT_REQUIRED = !!process.env.CI;

suite("sheet — the PDF page is the true ISO size", () => {
  if (!HAS_PDFKIT) {
    const gate = "optional dep pdfkit is installed";
    if (PDFKIT_REQUIRED) {
      it(gate, () => {
        throw new Error(
          "optional dep pdfkit missing in CI — install step is broken. The sheet layer's PDF " +
            "page-size contract was NOT exercised: nothing checked that `paper A1` prints a true " +
            "841x594 mm MediaBox, or that a plan with no `paper` keeps the historical 1 mm = 1 pt " +
            "page. Check that the install step still pulls optionalDependencies (npm ci without " +
            "--omit=optional).",
        );
      });
    } else {
      // Visible in the reporter as a skip, with the reason in the name.
      it.skip(`${gate} (absent locally — the PDF page size is not exercised)`, () => {});
    }
    return;
  }

  const PT_PER_MM = 72 / 25.4;
  /** `/MediaBox [0 0 w h]` of the first page. */
  function mediaBox(pdf: Uint8Array): [number, number] {
    const m = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(new TextDecoder("latin1").decode(pdf));
    if (!m) throw new Error("no MediaBox in the PDF");
    return [Number(m[1]), Number(m[2])];
  }

  it("is A1 landscape in points when the plan declares it", async () => {
    const [w, h] = mediaBox(await toPdf(sceneOf(plan("paper A1\n  scale 1:200"))));
    expect(w).toBeCloseTo(841 * PT_PER_MM, 1);
    expect(h).toBeCloseTo(594 * PT_PER_MM, 1);
  });

  it("keeps the historical 1 mm = 1 pt page for a plan with no `paper`", async () => {
    const scene = sceneOf(plan("scale 1:200"));
    const [w, h] = mediaBox(await toPdf(scene));
    expect(w).toBeCloseTo(scene.width, 1);
    expect(h).toBeCloseTo(scene.height, 1);
  });
});

suite("sheet — determinism", () => {
  it("compiles byte-identically twice", () => {
    const a = compile(plan("paper A1\n  scale 1:200"), { noCache: true }).svg;
    const b = compile(plan("paper A1\n  scale 1:200"), { noCache: true }).svg;
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(500);
  });

  it("is unaffected by a registered geometry backend", () => {
    const src = plan("paper A1\n  scale 1:200");
    const bare = compile(src, { noCache: true }).svg;
    // The rectilinear default and an explicitly-null backend must agree; the wider
    // engine-present/absent equality is covered by the determinism suite.
    expect(compile(src, { noCache: true, backend: undefined }).svg).toBe(bare);
  });
});

// ---------------------------------------------------------------------------
// the flagship
// ---------------------------------------------------------------------------

suite("examples/museum.arch — the large-building flagship", () => {
  it("compiles clean (no errors, no warnings)", () => {
    const r = compile(MUSEUM, { noCache: true });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.svg).not.toBe("");
  });

  it("is a ~100 × 60 m, 15-room, 6000 m² building", () => {
    const d = describePlan(MUSEUM);
    expect(d.ok).toBe(true);
    expect(d.diagnostics).toEqual([]);
    expect(d.bbox).toEqual({ w: 100000, h: 60000 });
    expect(d.bbox_outer).toEqual({ w: 100300, h: 60300 });
    // Net: the 15 rooms tile the 100 × 60 m shell, so the net total is 6000 m² less every
    // wall band inside it, by hand: the shell's 150 mm inner band 47.91, the two spines
    // 2 × 99.7 m × 0.2, the north cross walls 3 × 25.75 m + 21.75 m, the south ones
    // 5 × 27.75 m, the two WC walls 2 × 9.8 m and the accessible WC's wall 5.8 m (face 70100
    // to face 75900; fix/examples-sound, 2026-10-27), all × 0.2 m: 140.42 m², so 5859.58. The
    // reported total sums the rooms' already-rounded figures, one rounding step below it: the
    // two rooms the new wall made are exact at 2 dp (Lobby 5.8 × 24.8 = 143.84, Accessible WC
    // 5.8 × 2.75 = 15.95, together 1.16 less than the old Lobby's 5.8 × 27.75 = 160.95), so the
    // old 5860.73 less 1.16.
    // Gross internal: the floor inside the shell's inner faces, 99.7 × 59.7 m (PS4.4).
    expect(d.totals).toEqual({
      rooms: 15,
      doors: 9,
      windows: 9,
      floor_area_m2: 6000,
      gross_internal_area_m2: 5952.09,
      gross_internal_area_all_levels_m2: 5952.09, // one storey: the building is it
      net_floor_area_m2: 5859.57,
    });
    expect(d.access.hasEntrance).toBe(true);
    expect(d.access.rooms.filter((r) => !r.reachable)).toEqual([]);
  });

  it("is issued on A1 landscape at 1:200, and it fits", () => {
    const d = describePlan(MUSEUM);
    expect(d.sheet).toEqual({
      paper: "A1",
      orientation: "landscape",
      scale_denominator: 200,
      scale_auto: false,
      fits: true,
    });
  });

  it("auto-fit would pick the same 1:200 — and 1:100 on the next sheet up", () => {
    const ext = { w: 100300, h: 60300 };
    const input = { extent: ext, autoDims: true, titleRows: 4, tableRows: 0 };
    const a1 = paperMm("A1", "landscape");
    expect(chooseScaleDenominator(a1.w, a1.h, input)).toEqual({ denom: 200, fits: true });
    const a0 = paperMm("A0", "landscape");
    expect(chooseScaleDenominator(a0.w, a0.h, input)).toEqual({ denom: 100, fits: true });
  });

  it("draws 3.5 mm room labels on the sheet, not metre-tall ones", () => {
    const scene = sceneOf(MUSEUM);
    expect(scene.sizes.roomFont).toBe(SHEET_MM.roomLabel * 200);
    // What the same plan would have got from the drawing's own reference dimension:
    // a 3 m label. That is the bug this example exists to demonstrate.
    expect(Math.max(scene.bounds.maxX - scene.bounds.minX, 1) * 0.03).toBeGreaterThan(2500);
  });

  it("never grows past its sheet", () => {
    const scene = sceneOf(MUSEUM);
    expect(scene.sheet!.grown).toBe(false);
    expect(scene.width).toBe(841 * 200);
  });
});
