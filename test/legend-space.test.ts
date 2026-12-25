/**
 * RM9.375: propose where a legend could go on a delivered sheet, then check each proposal
 * against the true extent of everything drawn. A blank-looking grid is never the verdict.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe as suite, expect, it } from "vitest";
import { asks, dense, sheet, sparse } from "../scripts/legend-space/example.js";
import { type Page, readPage } from "../scripts/legend-space/page.js";
import {
  type Answer,
  type Ask,
  BUDGET,
  inTheWay,
  place,
  propose,
  type Rect,
  screen,
} from "../scripts/legend-space/place.js";
import { face } from "../scripts/paper-text/ink.mjs";
import { compile, describe, lint } from "../src/index.js";

type Fonts = Awaited<ReturnType<typeof face>>;
let fonts: Fonts;
beforeAll(async () => {
  fonts = await face();
});
const sparseSvg = sheet(sparse);
const denseSvg = sheet(dense);
const D = 50; // Both example sheets are A3 at 1:50.
const [X0, Y0] = sparseSvg
  .match(/viewBox="([^"]+)"/)![1]!
  .split(" ")
  .map(Number) as [number, number];
/** Paper millimetres to the model coordinates the sparse sheet is written in. */
const mx = (mm: number) => X0 + mm * D;
const my = (mm: number) => Y0 + mm * D;
const add = (svg: string, extra: string) => svg.replace("</svg>", `${extra}\n</svg>`);
const base: Ask = { legend: { width: 60, height: 40 }, cellsPerMm: 1, trimMm: 5, clearMm: 2 };
function checked(answer: Answer) {
  if (answer.result !== "checked") throw new Error(answer.reason);
  return answer;
}
const page = (svg: string) => {
  const p = readPage(svg, fonts);
  if ("reason" in p) throw new Error(p.reason);
  return p as Page;
};
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const whys = (p: Page, r: Rect, ask: Partial<Ask> = {}) => inTheWay(p, ask, r).map((b) => b.why);
/** The big blank band across the top of the sparse sheet, where every fault below is planted. */
const TOP: Rect = { x: 8, y: 8, width: 404, height: 70 };

suite("legend space on a delivered sheet (RM9.375)", () => {
  it("returns verified rectangles in paper millimetres with the size that really fits", () => {
    const answer = checked(place(sparseSvg, base, fonts));
    expect(answer).toMatchObject({ unit: "mm", paper: { width: 420, height: 297 }, cells: [420, 297], refused: [] });
    expect(answer.candidates[0]).toEqual(TOP);
    expect(answer.candidates).toHaveLength(7);
    const p = page(sparseSvg);
    for (const c of answer.candidates) {
      expect(c.width).toBeGreaterThanOrEqual(60);
      expect(c.height).toBeGreaterThanOrEqual(40);
      expect(inTheWay(p, base, c)).toEqual([]);
    }
    // Only rectangles: no drawing, no blank-paper ratio and no score of any kind.
    expect(Object.keys(answer).sort()).toEqual(["candidates", "cells", "paper", "refused", "result", "unit"]);
    expect(JSON.stringify(answer)).not.toMatch(/svg|score|ratio|quality/i);
  });

  it("compares a sparse and a dense sheet, two grids and three legend shapes", () => {
    const count = (svg: string, cellsPerMm: 1 | 2) =>
      asks.map((legend) => checked(place(svg, { ...base, legend, cellsPerMm }, fonts)).candidates.length);
    // 60 x 40, 40 x 60 and 120 x 20 mm. The finer grid agrees on how many places there are.
    expect(count(sparseSvg, 1)).toEqual([7, 5, 3]);
    expect(count(sparseSvg, 2)).toEqual([7, 5, 3]);
    expect(count(denseSvg, 1)).toEqual([4, 3, 5]);
    expect(count(denseSvg, 2)).toEqual([4, 3, 5]);
    // The grid moves a corner by at most its own cell, and never past what the shapes allow.
    const fine = checked(place(sparseSvg, { ...base, cellsPerMm: 2 }, fonts));
    expect(fine.cells).toEqual([840, 594]);
    expect(fine.candidates[0]).toEqual({ x: 7.5, y: 7.5, width: 405, height: 71.5 });
    const p = page(denseSvg);
    for (const cellsPerMm of [1, 2] as const) {
      for (const legend of asks) {
        for (const c of checked(place(denseSvg, { ...base, legend, cellsPerMm }, fonts)).candidates) {
          expect(inTheWay(p, base, c)).toEqual([]);
        }
      }
    }
  });

  it("refuses a rectangle a hairline crosses, though the coarse grid shows it blank", () => {
    const hairline = (pen: number) =>
      add(
        sparseSvg,
        `<line x1="${mx(20)}" y1="${my(40.3)}" x2="${mx(400)}" y2="${my(40.3)}" stroke="#333333" stroke-width="${pen}"/>`,
      );
    const line = sparseSvg.split("\n").length;
    const crossing: Rect = { x: 20, y: 40.2, width: 380, height: 0.2 };
    for (const cellsPerMm of [1, 2] as const) {
      // 1 model unit is 0.02 mm on paper: neither grid sees it.
      const svg = hairline(1);
      const grid = screen(svg, page(svg), cellsPerMm, fonts);
      expect(propose(grid, 62 * cellsPerMm, 42 * cellsPerMm, 1)[0]!.slice(0, 2)).toEqual([0, 0]);
      const answer = checked(place(svg, { ...base, cellsPerMm }, fonts));
      expect(answer.candidates.some((c) => overlaps(c, crossing))).toBe(false);
      expect(answer.refused[0]!.because).toEqual([{ why: "pen", line }]);
    }
    // 2 model units: the coarse grid still misses it, the finer one sees it. The answer is safe both ways.
    const coarse = checked(place(hairline(2), base, fonts));
    const fine = checked(place(hairline(2), { ...base, cellsPerMm: 2 }, fonts));
    expect(coarse.refused).toHaveLength(1);
    expect(fine.refused).toHaveLength(0);
    for (const answer of [coarse, fine]) expect(answer.candidates.some((c) => overlaps(c, crossing))).toBe(false);
    // The fine grid finds the room left under the line, which the coarse grid never proposed.
    expect(fine.candidates[0]!.y).toBeGreaterThan(40.3);
  });

  it("refuses a rectangle over text too faint for the grid, by the text's inked box", () => {
    const faint = add(
      sparseSvg,
      `<text x="${mx(40)}" y="${my(30)}" font-size="250" fill="#fdfdfd" text-anchor="middle" dominant-baseline="central">Faint note</text>`,
    );
    const p = page(faint);
    const ink = p.shapes.at(-1)!;
    expect(ink).toMatchObject({ role: "text", kind: "box", line: sparseSvg.split("\n").length });
    for (const cellsPerMm of [1, 2] as const) {
      const grid = screen(faint, p, cellsPerMm, fonts);
      expect(grid.taken[30 * cellsPerMm * grid.width + 40 * cellsPerMm]).toBe(0);
      const answer = checked(place(faint, { ...base, cellsPerMm }, fonts));
      expect(answer.refused.map((r) => r.because.map((b) => b.why))).toEqual([["text"]]);
      for (const c of answer.candidates) expect(inTheWay(p, base, c)).toEqual([]);
    }
    // Turned text is checked by where its ink lands, not by where it was written.
    const turned = page(
      add(
        sparseSvg,
        `<text x="${mx(100)}" y="${my(40)}" font-size="250" fill="#fdfdfd" text-anchor="middle" dominant-baseline="central" transform="rotate(-90 ${mx(100)} ${my(40)})">Faint turned note</text>`,
      ),
    );
    expect(whys(turned, { x: 98, y: 25, width: 4, height: 4 })).toEqual(["text"]);
    expect(whys(turned, { x: 110, y: 38, width: 4, height: 4 })).toEqual([]);
  });

  it("checks the real shape: beside a diagonal is free, across it is not", () => {
    const p = page(
      add(
        sparseSvg,
        `<line x1="${mx(20)}" y1="${my(10)}" x2="${mx(80)}" y2="${my(70)}" stroke="#333333" stroke-width="9"/>`,
      ),
    );
    // Both rectangles lie inside the line's bounding box.
    expect(whys(p, { x: 60, y: 12, width: 15, height: 15 })).toEqual([]);
    expect(whys(p, { x: 40, y: 30, width: 15, height: 15 })).toEqual(["pen"]);
    // The pen's own half width counts, and so does the clear margin the host asks for.
    // At x = 30 the line is 10 mm down; half of a 9-unit pen is 0.09 mm, measured square to the line.
    const beside: Rect = { x: 30, y: 10, width: 20, height: 9.8 };
    expect(whys(p, beside)).toEqual([]);
    expect(whys(p, { ...beside, height: 10 - 0.09 * Math.SQRT2 - 0.001 })).toEqual([]);
    expect(whys(p, { ...beside, height: 10 - 0.09 * Math.SQRT2 + 0.001 })).toEqual(["pen"]);
    expect(whys(p, beside, { clearMm: 2 })).toEqual(["pen"]);
    // A filled shape is taken throughout; an outline only along its line.
    const shapes = page(
      add(
        sparseSvg,
        `<polygon points="${mx(20)},${my(10)} ${mx(80)},${my(10)} ${mx(80)},${my(70)}" fill="#fefefe"/>` +
          `\n<circle cx="${mx(300)}" cy="${my(40)}" r="${30 * D}" fill="none" stroke="#333333" stroke-width="9"/>` +
          `\n<path d="M ${mx(150)},${my(70)} A ${30 * D},${30 * D} 0 0 1 ${mx(210)},${my(70)}" fill="none" stroke="#333333" stroke-width="9"/>`,
      ),
    );
    expect(whys(shapes, { x: 60, y: 20, width: 10, height: 10 })).toEqual(["fill"]);
    expect(whys(shapes, { x: 25, y: 50, width: 10, height: 10 })).toEqual([]);
    expect(whys(shapes, { x: 290, y: 30, width: 20, height: 20 })).toEqual([]);
    expect(whys(shapes, { x: 265, y: 30, width: 20, height: 20 })).toEqual(["pen"]);
    // The arc bulges 30 mm above its chord: under the bulge is free, through the curve is not.
    expect(whys(shapes, { x: 170, y: 55, width: 20, height: 10 })).toEqual([]);
    expect(whys(shapes, { x: 170, y: 35, width: 20, height: 10 })).toEqual(["pen"]);
  });

  it("keeps clear of a frame line, and of the blank paper outside it", () => {
    const framed = (pen: number) =>
      add(
        sparseSvg,
        `<rect x="${mx(25)}" y="${my(25)}" width="${370 * D}" height="${247 * D}" fill="none" stroke="#333333" stroke-width="${pen}"/>`,
      );
    const line = sparseSvg.split("\n").length;
    const p = page(framed(18));
    expect(p.shapes.filter((s) => s.role === "frame")).toHaveLength(4);
    expect(inTheWay(p, base, { x: 100, y: 8, width: 120, height: 14 })).toEqual([{ why: "frame", line }]);
    expect(whys(p, { x: 20, y: 40, width: 60, height: 30 })).toEqual(["frame"]);
    expect(whys(p, { x: 35, y: 29, width: 60, height: 30 })).toEqual([]);
    // The strip between the trim and the frame holds a 120 x 15 mm legend on the grid. It is refused.
    const strip = checked(place(framed(18), { ...base, clearMm: 0, legend: { width: 120, height: 15 } }, fonts));
    expect(strip.refused.length).toBeGreaterThan(0);
    for (const r of strip.refused) expect(r.because.map((b) => b.why)).toEqual(["frame"]);
    for (const c of strip.candidates)
      expect(c.x >= 25 && c.y >= 25 && c.x + c.width <= 395 && c.y + c.height <= 272).toBe(true);
    // A frame too fine for the grid is still a frame.
    const fine = checked(place(framed(1), base, fonts));
    expect(fine.refused.some((r) => r.because.some((b) => b.why === "frame"))).toBe(true);
    for (const c of fine.candidates)
      expect(c.x >= 25 && c.y >= 25 && c.x + c.width <= 395 && c.y + c.height <= 272).toBe(true);
  });

  it("treats the title block, an existing legend, the trim and a keep-out area as taken throughout", () => {
    const p = page(sparseSvg);
    // The sparse sheet's title block sits bottom right; its blank row space is not free paper.
    const block = p.shapes.find((s) => s.role === "title block" && s.kind === "box")!;
    if (block.kind !== "box") throw new Error("no title block");
    const inBlock: Rect = { x: (block.x - X0) / D + 8, y: (block.y - Y0) / D + 1, width: 3, height: 1 };
    expect(whys(p, inBlock)).toEqual(["title block"]);
    expect(checked(place(sparseSvg, base, fonts)).candidates.some((c) => overlaps(c, inBlock))).toBe(false);

    const withLegend = sheet(sparse.replace("\n}", "\n  legend\n}"));
    expect(withLegend).toContain(">LEGEND<");
    const q = page(withLegend);
    const legend = q.shapes.find((s) => s.role === "existing legend")!;
    if (legend.kind !== "box") throw new Error("no legend");
    const [qx, qy] = withLegend
      .match(/viewBox="([^"]+)"/)![1]!
      .split(" ")
      .map(Number) as [number, number];
    const heading: Rect = {
      x: (legend.x + legend.width - qx) / D - 4,
      y: (legend.y - qy) / D + 1,
      width: 2,
      height: 1,
    };
    expect(whys(q, heading)).toEqual(["existing legend"]);
    expect(withLegend.split("\n")[inTheWay(q, {}, heading)[0]!.line! - 1]).toContain(">LEGEND<");
    for (const c of checked(place(withLegend, base, fonts)).candidates) expect(inTheWay(q, base, c)).toEqual([]);

    expect(whys(p, { x: 4, y: 20, width: 60, height: 40 }, { trimMm: 5 })).toEqual(["trim"]);
    expect(whys(p, { x: 5, y: 20, width: 60, height: 40 }, { trimMm: 5 })).toEqual([]);
    expect(whys(p, { x: 356, y: 20, width: 60, height: 40 }, { trimMm: 5 })).toEqual(["trim"]);
    const keepOut = [{ x: 0, y: 0, width: 420, height: 80 }];
    expect(whys(p, TOP, { keepOut })).toEqual(["keep-out"]);
    const kept = checked(place(sparseSvg, { ...base, keepOut }, fonts));
    expect(kept.candidates).toHaveLength(6);
    expect(kept.candidates.some((c) => overlaps(c, keepOut[0]!))).toBe(false);
  });

  it("says it could not verify when a referenced file, a font or the paper is missing", () => {
    const line = sparseSvg.split("\n").length;
    const stamp = add(sparseSvg, `<image href="stamp.png" x="${mx(20)}" y="${my(20)}" width="2000" height="2000"/>`);
    expect(place(stamp, base, fonts)).toEqual({
      result: "not verified",
      reason: `line ${line}: <image> refers to "stamp.png", which is not in the file`,
    });
    const used = add(sparseSvg, `<use xlink:href="details.svg#north"/>`);
    expect(place(used, base, fonts)).toMatchObject({ result: "not verified" });
    const glyph = add(sparseSvg, `<text x="${mx(40)}" y="${my(30)}" font-size="250">\u{10FFFF}</text>`);
    expect(place(glyph, base, fonts)).toMatchObject({
      result: "not verified",
      reason: expect.stringContaining("extent is unknown"),
    });
    const skewed = add(
      sparseSvg,
      `<polygon points="0,0 9,0 9,9" fill="none" stroke="#333333" stroke-width="9" transform="skewX(20)"/>`,
    );
    expect(place(skewed, base, fonts)).toMatchObject({
      result: "not verified",
      reason: expect.stringContaining("cannot trace"),
    });
    const loose = compile(sparse.replace(/\n\s*paper [^\n]*/, "")).svg!;
    expect(place(loose, base, fonts)).toEqual({ result: "not verified", reason: "no paper" });
    expect(place(sparseSvg.replace('width="420mm"', 'width="210mm"'), base, fonts)).toEqual({
      result: "not verified",
      reason: "scale unconfirmed",
    });
    expect(place(sparseSvg.slice(0, 4000), base, fonts)).toMatchObject({ result: "not verified" });
    for (const answer of [place(stamp, base, fonts), place(loose, base, fonts)])
      expect(answer).not.toHaveProperty("candidates");
  });

  it("offers nothing on a full sheet and leaves the sheet as it was", () => {
    const full = add(
      sparseSvg,
      `<rect x="${mx(0)}" y="${my(0)}" width="${420 * D}" height="${297 * D}" fill="#fdfdfd"/>`,
    );
    // Too faint for the grid, so every proposal is made and every one is refused.
    const answer = checked(place(full, base, fonts));
    expect(answer.candidates).toEqual([]);
    expect(answer.refused.length).toBeGreaterThan(0);
    for (const r of answer.refused) expect(r.because.map((b) => b.why)).toEqual(["fill"]);
    // A legend larger than any blank area: nothing proposed, nothing offered.
    expect(checked(place(denseSvg, { ...base, legend: { width: 200, height: 150 } }, fonts))).toMatchObject({
      candidates: [],
      refused: [],
    });
    const state = () => JSON.stringify([compile(dense).svg, describe(dense), lint(dense), compile(sparse).svg]);
    const before = state();
    place(denseSvg, base, fonts);
    place(full, base, fonts);
    expect(state()).toBe(before);
    expect(compile(dense).svg).toBe(denseSvg);
  });

  it("stops at its counted budget and never reports a place it did not finish checking", { timeout: 30_000 }, () => {
    const out = (budget: Ask["budget"], ask: Partial<Ask> = {}) => place(sparseSvg, { ...base, ...ask, budget }, fonts);
    expect(out({ cells: 124_739 })).toEqual({
      result: "not verified",
      reason: "budget exhausted: 124740 cells, 124739 allowed",
    });
    expect(out({ cells: 124_740 }).result).toBe("checked");
    const shapes = page(sparseSvg).shapes.length;
    expect(out({ shapes: shapes - 1 })).toMatchObject({
      result: "not verified",
      reason: expect.stringContaining("shapes"),
    });
    // Seven proposals pass on their first check: one check short of that is a refusal, not six places.
    expect(out({ checks: 7 * shapes }).result).toBe("checked");
    expect(out({ checks: 7 * shapes - 1 })).toEqual({
      result: "not verified",
      reason: `budget exhausted: more than ${7 * shapes - 1} shape checks`,
    });
    expect(checked(out({ proposals: 2 })).candidates).toHaveLength(2);
    // An A0 sheet at 2 cells per mm is past the default grid: refused before anything is rendered.
    const a0 = compile(sparse.replace("paper A3 landscape", "paper A0 landscape")).svg!;
    expect(place(a0, { ...base, cellsPerMm: 2 }, fonts)).toMatchObject({
      result: "not verified",
      reason: `budget exhausted: ${2378 * 1682} cells, ${BUDGET.cells} allowed`,
    });
  });

  it("documents the command and the limits it keeps", () => {
    const readme = readFileSync("scripts/legend-space/README.md", "utf8");
    expect(readme).toContain("node --import tsx scripts/legend-space/example.ts");
    expect(readme).toContain("not verified");
    expect(readme).toMatch(/never (draws|moves)/);
  });
});
