/**
 * RM9.375: propose where a legend could go on a delivered sheet, then check each proposal
 * against the true extent of everything drawn. A blank-looking grid is never the verdict.
 */
import { readFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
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
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { compile, describe, lint } from "../src/index.js";
import { inkWidth } from "../src/text-metrics.js";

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
/**
 * A control that shares nothing with the reader under test: render the whole sheet at 8 pixels per
 * paper millimetre and count, inside the rectangle, the pixels that are not exactly the sheet's
 * ground colour. The whole sheet, because this renderer aborts the process on some cropped views.
 */
let rendered: { svg: string; width: number; pixels: Uint8Array | Buffer } | null = null;
function inkIn(svg: string, r: Rect): number {
  const PX = 8;
  const ground = svg.split("\n")[2]!.match(/fill="(#[0-9a-f]{6})"/)![1]!;
  if (rendered?.svg !== svg) {
    const width = Number(svg.match(/ width="([\d.]+)mm"/)![1]) * PX;
    const image = new Resvg(svg, {
      fitTo: { mode: "width", value: width },
      background: ground,
      font: fonts("0")!.font,
    });
    rendered = { svg, width, pixels: image.render().pixels };
  }
  const { width, pixels } = rendered;
  const [red, green, blue] = [1, 3, 5].map((k) => Number.parseInt(ground.slice(k, k + 2), 16));
  let inked = 0;
  for (let y = Math.floor(r.y * PX); y < Math.ceil((r.y + r.height) * PX); y++) {
    for (let x = Math.floor(r.x * PX); x < Math.ceil((r.x + r.width) * PX); x++) {
      const k = 4 * (y * width + x);
      if (pixels[k] !== red || pixels[k + 1] !== green || pixels[k + 2] !== blue) inked++;
    }
  }
  return inked;
}
const world = { read: (path: string) => readFileSync(`examples/${path}`, "utf8") };
/** The big blank band across the top of the sparse sheet, where every fault below is planted. */
const TOP: Rect = { x: 8, y: 8, width: 404, height: 69 };
/** The words under the plan that `dims auto` writes for its wall thicknesses (card RM9.621). They make the
 *  drawing deeper, and a sheet centres its drawing, so the plan stands 1 mm (50 at 1:50) higher on the paper
 *  and the band above it is 1 mm less high, on either grid. */
const LINE = "Wall thickness: exterior 200 · interior 100";

suite("legend space on a delivered sheet (RM9.375)", () => {
  it("returns verified rectangles in paper millimetres with the size that really fits", () => {
    const answer = checked(place(sparseSvg, base, fonts));
    expect(answer).toMatchObject({ unit: "mm", paper: { width: 420, height: 297 }, cells: [420, 297], refused: [] });
    expect(sparseSvg).toContain(LINE);
    expect(answer.candidates[0]).toEqual(TOP);
    expect(answer.candidates).toHaveLength(7);
    const p = page(sparseSvg);
    for (const c of answer.candidates) {
      expect(c.width).toBeGreaterThanOrEqual(60);
      expect(c.height).toBeGreaterThanOrEqual(40);
      expect(inTheWay(p, base, c)).toEqual([]);
      expect(inkIn(sparseSvg, c)).toBe(0);
    }
    // The control does see ink: the same size of rectangle over the plan is full of it.
    expect(inkIn(sparseSvg, { x: 150, y: 100, width: 60, height: 40 })).toBeGreaterThan(1000);
    // Only rectangles: no drawing, no blank-paper ratio and no score of any kind.
    expect(Object.keys(answer).sort()).toEqual(["candidates", "cells", "paper", "refused", "result", "unit"]);
    expect(JSON.stringify(answer)).not.toMatch(/svg|score|ratio|quality/i);
  });

  it("compares a sparse and a dense sheet, two grids and three legend shapes", { timeout: 60_000 }, async () => {
    const count = (svg: string, cellsPerMm: 1 | 2) =>
      asks.map((legend) => checked(place(svg, { ...base, legend, cellsPerMm }, fonts)).candidates.length);
    // 60 x 40, 40 x 60 and 120 x 20 mm. The finer grid agrees on how many places there are.
    expect(count(sparseSvg, 1)).toEqual([7, 5, 3]);
    expect(count(sparseSvg, 2)).toEqual([7, 5, 3]);
    await yieldToEventLoop();
    expect(count(denseSvg, 1)).toEqual([4, 3, 5]);
    expect(count(denseSvg, 2)).toEqual([4, 3, 5]);
    await yieldToEventLoop();
    // The grid moves a corner by at most its own cell, and never past what the shapes allow.
    const fine = checked(place(sparseSvg, { ...base, cellsPerMm: 2 }, fonts));
    expect(fine.cells).toEqual([840, 594]);
    expect(fine.candidates[0]).toEqual({ x: 7.5, y: 7.5, width: 405, height: 70.5 });
    const p = page(denseSvg);
    for (const cellsPerMm of [1, 2] as const) {
      for (const legend of asks) {
        for (const c of checked(place(denseSvg, { ...base, legend, cellsPerMm }, fonts)).candidates) {
          expect(inTheWay(p, base, c)).toEqual([]);
          expect(inkIn(denseSvg, c)).toBe(0);
        }
      }
      await yieldToEventLoop();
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
      for (const c of answer.candidates) expect(inkIn(svg, c)).toBe(0);
      expect(inkIn(svg, answer.refused[0]!.proposed)).toBeGreaterThan(0);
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
      for (const c of answer.candidates) expect(inkIn(faint, c)).toBe(0);
      // The control sees the faint text where the grid did not: the refused rectangle has its ink.
      expect(inkIn(faint, answer.refused[0]!.proposed)).toBeGreaterThan(0);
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
    expect(p.shapes.filter((s) => s.role === "frame" && s.kind === "edge")).toHaveLength(4);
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

  it("keeps inside every line of a double frame, never in the strip between them", () => {
    const outline = (inset: number) =>
      `<rect x="${mx(inset)}" y="${my(inset)}" width="${(420 - 2 * inset) * D}" height="${(297 - 2 * inset) * D}" fill="none" stroke="#333333" stroke-width="18"/>`;
    const doubled = add(sparseSvg, `${outline(5)}\n${outline(28)}`);
    const p = page(doubled);
    expect(new Set(p.shapes.flatMap((s) => (s.role === "frame" ? [s.element] : []))).size).toBe(2);
    const between: Rect = { x: 40, y: 9, width: 120, height: 15 };
    expect(whys(p, between)).toEqual(["frame"]);
    expect(whys(p, { x: 40, y: 32, width: 120, height: 15 })).toEqual([]);
    const answer = checked(place(doubled, { legend: { width: 120, height: 15 }, cellsPerMm: 1, clearMm: 1 }, fonts));
    // The strip is blank and wide enough on the grid, so it is proposed, and refused.
    expect(answer.refused.some((r) => overlaps(r.proposed, between))).toBe(true);
    expect(answer.candidates.length).toBeGreaterThan(0);
    for (const c of answer.candidates) {
      expect(c.x >= 28 && c.y >= 28 && c.x + c.width <= 392 && c.y + c.height <= 269).toBe(true);
      expect(inkIn(doubled, c)).toBe(0);
    }
  });

  it("reads blank paper as the sheet's own ground, whatever the theme painted it", () => {
    const themed = compile(sparse.replace("paper A3 landscape", "paper A3 landscape\n  theme presentation")).svg!;
    const p = page(themed);
    expect(p.ground).toEqual([250, 247, 242]);
    expect(themed.split("\n")[2]).toContain('fill="#faf7f2"');
    for (const cellsPerMm of [1, 2] as const) {
      const answer = checked(place(themed, { ...base, cellsPerMm }, fonts));
      expect(answer.candidates).toHaveLength(7);
      for (const c of answer.candidates) expect(inkIn(themed, c)).toBe(0);
    }
    // The shipped example with that theme, which read as a full sheet when blank meant white.
    const gallery = compile(readFileSync("examples/gallery-l.arch", "utf8"), { world }).svg!;
    const found = checked(place(gallery, base, fonts)).candidates;
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(inkIn(gallery, c)).toBe(0);
    // A ground this reader cannot name as a colour is not guessed to be white.
    expect(place(sparseSvg.replace('fill="#ffffff"/>', 'fill="url(#paper)"/>'), base, fonts)).toMatchObject({
      result: "not verified",
      reason: expect.stringContaining("ground colour"),
    });
  });

  it("reads the legend swatches the compiler writes, on the two examples that carry them", { timeout: 60_000 }, () => {
    for (const name of ["courtyard-house", "courtyard-family"]) {
      const svg = compile(readFileSync(`examples/${name}.arch`, "utf8"), { world }).svg!;
      expect(svg, name).toMatch(/transform="translate\([^)]+\) scale\([^)]+\)"/);
      const p = page(svg);
      expect(p.unreadable, name).toEqual([]);
      const legend = p.shapes.find((s) => s.role === "existing legend")!;
      if (legend?.kind !== "box") throw new Error(`${name}: no legend recognised`);
      const [x0, y0] = p.origin;
      const box: Rect = {
        x: (legend.x - x0) / p.denom,
        y: (legend.y - y0) / p.denom,
        width: legend.width / p.denom,
        height: legend.height / p.denom,
      };
      const answer = checked(place(svg, base, fonts));
      expect(answer.candidates.length, name).toBeGreaterThan(0);
      for (const c of answer.candidates) {
        expect(overlaps(c, box), name).toBe(false);
        expect(inkIn(svg, c), name).toBe(0);
      }
      // A swatch is where the file says once its transform is applied: inside the legend's outline.
      const swatch = svg.split("\n").findIndex((l) => / scale\(/.test(l)) + 1;
      const drawn = p.shapes.filter((s) => s.line === swatch && s.kind === "area");
      expect(drawn.length, name).toBeGreaterThan(0);
      for (const s of drawn) {
        if (s.kind !== "area") continue;
        for (const [x, y] of s.ring) {
          expect(x >= legend.x && x <= legend.x + legend.width && y >= legend.y && y <= legend.y + legend.height).toBe(
            true,
          );
        }
      }
    }
  });

  it("widens for a mitred corner and for the wider face a heading is drawn in", () => {
    // A 40-degree spike pointing right, tip at x = 100 mm. The pen is 0.4 mm on paper, so the mitre
    // reaches 0.2 / sin 20 degrees = 0.585 mm past the corner point.
    const tip = `${mx(100)},${my(40)}`;
    const spike = (join: string) =>
      add(
        sparseSvg,
        `<path d="M ${mx(50)},${my(40 - 50 * Math.tan(Math.PI / 9))} L ${tip} L ${mx(50)},${my(40 + 50 * Math.tan(Math.PI / 9))}" fill="none" stroke="#333333" stroke-width="20"${join}/>`,
      );
    // Just past the tip: 0.4 mm from the corner point, twice the half pen.
    const past: Rect = { x: 100.4, y: 39, width: 5, height: 2 };
    expect(whys(page(spike("")), past)).toEqual(["pen"]);
    expect(inkIn(spike(""), past)).toBeGreaterThan(0);
    // A round join stops at half the pen, and so does a corner too sharp for the miter limit.
    expect(whys(page(spike(' stroke-linejoin="round"')), past)).toEqual([]);
    expect(inkIn(spike(' stroke-linejoin="round"'), past)).toBe(0);
    expect(whys(page(spike(' stroke-miterlimit="2"')), past)).toEqual([]);
    expect(inkIn(spike(' stroke-miterlimit="2"'), past)).toBe(0);

    const heading = `<text x="${mx(40)}" y="${my(30)}" font-size="250" fill="#333333" text-anchor="start" dominant-baseline="central" font-weight="600">ROOM SCHEDULE</text>`;
    const p = page(add(sparseSvg, heading));
    const box = p.shapes.at(-1)!;
    if (box.kind !== "box") throw new Error("no text box");
    // The words as Roboto Regular inks them, measured here and not by the reader under test.
    const roboto = new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${heading}</svg>`,
      fonts("0")!,
    ).getBBox()!;
    const wide = inkWidth("ROOM SCHEDULE", 250);
    expect(wide).toBeGreaterThan(roboto.width);
    // The box covers the wider face on both sides, wherever the text is anchored.
    expect(box.x).toBeLessThanOrEqual(roboto.x - (wide - roboto.width) + 1e-6);
    expect(box.x + box.width).toBeGreaterThanOrEqual(roboto.x + wide - 1e-6);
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
    const around = checked(place(withLegend, base, fonts)).candidates;
    expect(around.length).toBeGreaterThan(0);
    for (const c of around) expect(inkIn(withLegend, c)).toBe(0);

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
    // Cut between two tags, every tag left whole: the drawing never closes.
    const cut = sparseSvg.slice(0, sparseSvg.lastIndexOf("\n</svg>"));
    expect(place(cut, base, fonts)).toEqual({
      result: "not verified",
      reason: "file damaged: the drawing never closes",
    });
    const unclosed = sparseSvg.replace('</g>\n<g id="A-WALL"', '<g id="A-WALL"');
    expect(unclosed).not.toBe(sparseSvg);
    expect(place(unclosed, base, fonts)).toMatchObject({
      result: "not verified",
      reason: expect.stringContaining("file damaged"),
    });
    for (const answer of [place(stamp, base, fonts), place(loose, base, fonts)])
      expect(answer).not.toHaveProperty("candidates");
  });

  it("answers no part of a question that is not whole", () => {
    const ask = (change: object) => place(sparseSvg, { ...base, ...change } as Ask, fonts);
    for (const keepOut of [
      [{ x: 0, y: 0, width: 420 }],
      [{ x: 0, y: 0, width: -420, height: -80 }],
      [{ x: 0, y: 0, width: 420, height: Number.NaN }],
      [{ x: 0, y: 0, width: 420, height: 80 }, null],
      { x: 0, y: 0, width: 420, height: 80 },
    ]) {
      const answer = ask({ keepOut });
      expect(answer.result, JSON.stringify(keepOut)).toBe("not verified");
      expect(answer).not.toHaveProperty("candidates");
    }
    expect(ask({ keepOut: [{ x: 0, y: 0, width: 420 }] })).toEqual({
      result: "not verified",
      reason: "keep-out area 1 needs x, y and a positive width and height",
    });
    for (const change of [
      { legend: { width: 60 } },
      { legend: { width: 0, height: 40 } },
      { cellsPerMm: 3 },
      { trimMm: -1 },
      { clearMm: Number.NaN },
      { budget: { checks: -1 } },
    ]) {
      expect(ask(change).result, JSON.stringify(change)).toBe("not verified");
    }
  });

  it("searches on past a refusal: what was in the way is marked and the rest is proposed again", () => {
    // A 5 mm hairline in the corner of the only band the keep-out leaves. The grid misses it.
    const svg = add(
      sparseSvg,
      `<line x1="${mx(20)}" y1="${my(30)}" x2="${mx(25)}" y2="${my(30)}" stroke="#333333" stroke-width="1"/>`,
    );
    const keepOut = [{ x: 0, y: 80, width: 420, height: 217 }];
    const answer = checked(place(svg, { ...base, keepOut }, fonts));
    expect(answer.refused).toHaveLength(1);
    expect(answer.refused[0]!.because.map((b) => b.why)).toEqual(["pen"]);
    // The band is refused as a whole, and then offered again from just right of the hairline.
    expect(answer.candidates).toHaveLength(1);
    const [found] = answer.candidates as [Rect];
    expect(found.x).toBeGreaterThan(25);
    expect(overlaps(found, { x: 100, y: 8, width: 60, height: 40 })).toBe(true);
    expect(found.width).toBeGreaterThan(350);
    expect(inkIn(svg, found)).toBe(0);
    expect(inTheWay(page(svg), { ...base, keepOut }, found)).toEqual([]);
  });

  it("refuses to read ink it does not know, element by element and attribute by attribute", { timeout: 60_000 }, () => {
    const stroke = `x1="${mx(20)}" y1="${my(30)}" x2="${mx(400)}" y2="${my(30)}"`;
    const cases: [string, string, RegExp][] = [
      ["style", add(sparseSvg, `<line ${stroke} style="stroke:#333;stroke-width:1"/>`), /<line> carries style/],
      ["inherited", add(sparseSvg, `<g stroke="#333333" stroke-width="1"><line ${stroke}/></g>`), /<g> carries stroke/],
      ["no width", add(sparseSvg, `<line ${stroke} stroke="#333333"/>`), /pen this reader cannot trace/],
      [
        "square cap",
        add(sparseSvg, `<line ${stroke} stroke="#333333" stroke-width="9" stroke-linecap="square"/>`),
        /carries stroke-linecap/,
      ],
      [
        "class",
        add(sparseSvg, `<rect x="${mx(20)}" y="${my(20)}" width="900" height="900" class="ink"/>`),
        /carries class/,
      ],
      ["empty group", sparseSvg.replace('<g id="A-WALL"', '<g />\n<g id="A-WALL"'), /<g> is written in a form/],
      [
        "open line",
        add(sparseSvg, `<line ${stroke} stroke="#333333" stroke-width="9"></line>`),
        /<line> is written in a form/,
      ],
      [
        "ellipse",
        add(sparseSvg, `<ellipse cx="${mx(40)}" cy="${my(40)}" rx="900" ry="400" fill="#333333"/>`),
        /<ellipse> is not an element/,
      ],
      [
        "polyline",
        add(
          sparseSvg,
          `<polyline points="${mx(20)},${my(30)} ${mx(400)},${my(30)}" stroke="#333333" stroke-width="9"/>`,
        ),
        /<polyline> is not an element/,
      ],
      [
        "bare decimal",
        add(sparseSvg, `<line ${stroke} stroke="#333333" stroke-width=".99"/>`),
        /pen this reader cannot trace/,
      ],
      [
        "bare decimal point",
        add(sparseSvg, `<polygon points="${mx(20)},${my(30)} ${mx(400)},.99 0,0" fill="#333333"/>`),
        /cannot trace/,
      ],
      [
        "path number",
        add(sparseSvg, `<path d="M ${mx(20)},${my(30)} L .5,.5" fill="none" stroke="#333333" stroke-width="9"/>`),
        /cannot trace/,
      ],
      ["single quotes", add(sparseSvg, `<line ${stroke} stroke='#333333' stroke-width='9'/>`), /not an attribute/],
      [
        "join",
        add(
          sparseSvg,
          `<path d="M 0,0 L 9,9 L 0,9" fill="none" stroke="#333333" stroke-width="9" stroke-linejoin="arcs"/>`,
        ),
        /corner style/,
      ],
    ];
    for (const [name, svg, why] of cases) {
      expect(svg, name).not.toBe(sparseSvg);
      const answer = place(svg, base, fonts);
      expect(answer.result, name).toBe("not verified");
      expect((answer as { reason: string }).reason, name).toMatch(why);
      expect(answer, name).not.toHaveProperty("candidates");
    }
    // An empty <defs/> opens nothing. The shapes after it are still read, not skipped as definitions.
    const emptyDefs = sparseSvg.replace("</defs>", "</defs>\n<defs />");
    expect(emptyDefs).not.toBe(sparseSvg);
    const drawn = (svg: string) => page(svg).shapes.map(({ line: _line, element: _element, ...shape }) => shape);
    expect(drawn(emptyDefs)).toEqual(drawn(sparseSvg));
    // Every element and attribute the compiler writes for the examples is on the list.
    for (const name of ["transit-hall", "library", "classroom-block", "materials", "hillside-villa"]) {
      const svg = compile(readFileSync(`examples/${name}.arch`, "utf8"), { world }).svg!;
      const read = readPage(svg, fonts);
      expect("reason" in read ? read.reason : read.unreadable, name).toEqual([]);
    }
  });

  it("holds the sheet size against the scale the title block prints", () => {
    // Half the paper for the same drawing: the size says 1:100, the title block still prints 1:50.
    const halved = denseSvg.replace('width="420mm"', 'width="210mm"').replace('height="297mm"', 'height="148.5mm"');
    expect(place(halved, base, fonts)).toEqual({
      result: "not verified",
      reason: "scale unconfirmed: the sheet size gives 1:100, the title block prints 1:50",
    });
  });

  it("knows each outline of a double frame drawn as one path, and widens short turned text", () => {
    const ring = (inset: number) =>
      `M ${mx(inset)},${my(inset)} L ${mx(420 - inset)},${my(inset)} L ${mx(420 - inset)},${my(297 - inset)} L ${mx(inset)},${my(297 - inset)} Z`;
    const doubled = add(sparseSvg, `<path d="${ring(5)} ${ring(28)}" fill="none" stroke="#333333" stroke-width="18"/>`);
    const p = page(doubled);
    expect(new Set(p.shapes.flatMap((s) => (s.role === "frame" && s.kind === "edge" ? [s.run] : []))).size).toBe(2);
    expect(whys(p, { x: 40, y: 9, width: 120, height: 15 })).toEqual(["frame"]);
    expect(whys(p, { x: 40, y: 32, width: 120, height: 15 })).toEqual([]);
    const answer = checked(place(doubled, { legend: { width: 120, height: 15 }, cellsPerMm: 1, clearMm: 1 }, fonts));
    expect(answer.candidates.length).toBeGreaterThan(0);
    for (const c of answer.candidates) {
      expect(c.x >= 28 && c.y >= 28 && c.x + c.width <= 392 && c.y + c.height <= 269).toBe(true);
    }

    // "WC" at 45 degrees: its box is as tall as it is wide, so the widening is taken from the text
    // measured lying flat, and is the same as for the same words unturned.
    const words = (turn: string) =>
      `<text x="${mx(40)}" y="${my(30)}" font-size="250" fill="#333333" text-anchor="middle" dominant-baseline="central" font-weight="600"${turn}>WC</text>`;
    const flat = page(add(sparseSvg, words(""))).shapes.at(-1)!;
    const turned = page(add(sparseSvg, words(` transform="rotate(45 ${mx(40)} ${my(30)})"`))).shapes.at(-1)!;
    if (flat.kind !== "box" || turned.kind !== "box") throw new Error("no text box");
    const raw = new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${words("")}</svg>`,
      fonts("0")!,
    ).getBBox()!;
    const more = inkWidth("WC", 250) - raw.width;
    expect(more).toBeGreaterThan(1);
    expect(flat.width).toBeCloseTo(raw.width + 2 * more, 6);
    const turnedRaw = new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${words(` transform="rotate(45 ${mx(40)} ${my(30)})"`)}</svg>`,
      fonts("0")!,
    ).getBBox()!;
    expect(turned.width).toBeCloseTo(turnedRaw.width + 2 * more, 6);
    expect(turned.height).toBeCloseTo(turnedRaw.height + 2 * more, 6);
  });

  it("offers nothing on a full sheet and leaves the sheet as it was", { timeout: 60_000 }, () => {
    const full = add(
      sparseSvg,
      `<rect x="${mx(0)}" y="${my(0)}" width="${420 * D}" height="${297 * D}" fill="#fdfdfd"/>`,
    );
    // The wash hides the whole drawing from the grid, so the sheet inside the trim is proposed as one
    // blank area. It is refused for everything under it, the wash is marked on every cell, and the
    // search ends with the whole grid taken: no place, and that is a finding.
    const answer = checked(place(full, base, fonts));
    expect(answer.candidates).toEqual([]);
    expect(answer.refused).toHaveLength(1);
    expect(answer.refused[0]!.proposed).toEqual({ x: 8, y: 8, width: 404, height: 281 });
    expect(answer.refused[0]!.because.map((b) => b.why)).toEqual(["title block", "text", "pen", "fill"]);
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
    // One check of a rectangle costs a step per shape, and a filled outline a step per point of it.
    const { work } = page(sparseSvg);
    expect(work).toBeGreaterThan(shapes);
    // Seven proposals pass on their first check: one step short of that is a refusal, not six places.
    expect(out({ checks: 7 * work }).result).toBe("checked");
    expect(out({ checks: 7 * work - 1 })).toEqual({
      result: "not verified",
      reason: `budget exhausted: more than ${7 * work - 1} shape checks`,
    });
    // A keep-out area is counted too: a row of the grid each to mark it, and a step in every check.
    const keepOut = [{ x: 200, y: 120, width: 1, height: 1 }];
    expect(out({ checks: 297 + 7 * (work + 1) }, { keepOut }).result).toBe("checked");
    expect(out({ checks: 297 + 7 * (work + 1) - 1 }, { keepOut }).result).toBe("not verified");
    // Seven blank areas and a budget of six: the sheet was not searched to its end, so nothing is offered.
    expect(checked(out({ proposals: 7 })).candidates).toHaveLength(7);
    expect(out({ proposals: 6 })).toEqual({
      result: "not verified",
      reason: "budget exhausted: more than 6 blank areas to check",
    });
    // Each text costs a render of its own, so texts are counted before the next one is measured.
    const words = sparseSvg.match(/<text /g)!.length;
    expect(out({ texts: words }).result).toBe("checked");
    expect(out({ texts: words - 1 })).toEqual({
      result: "not verified",
      reason: `budget exhausted: more than ${words - 1} texts to measure`,
    });
    // Finding which outline belongs to which LEGEND heading is headings times outlines, and counted.
    const outlines = new Set(
      page(sparseSvg).shapes.flatMap((s) => (s.kind === "edge" && s.role !== "fill" ? [s.element] : [])),
    );
    const many = add(
      sparseSvg,
      Array.from(
        { length: 40 },
        (_, k) => `<text x="${mx(20 + k)}" y="${my(20)}" font-size="50" fill="#333333">LEGEND</text>`,
      ).join("\n"),
    );
    expect(outlines.size).toBeGreaterThan(10);
    expect(place(many, { ...base, budget: { checks: 39 } }, fonts)).toEqual({
      result: "not verified",
      reason: "budget exhausted: more than 39 steps to find the legends",
    });
    // An A0 sheet at 2 cells per mm is past the default grid. It is refused on the paper size alone:
    // a font lookup that throws is never reached, so no text was measured and nothing was rendered.
    const a0 = compile(sparse.replace("paper A3 landscape", "paper A0 landscape")).svg!;
    const never: Fonts = () => {
      throw new Error("a text was measured");
    };
    expect(place(a0, { ...base, cellsPerMm: 2 }, never)).toEqual({
      result: "not verified",
      reason: `budget exhausted: ${2378 * 1682} cells, ${BUDGET.cells} allowed`,
    });
    expect(() => place(sparseSvg, base, never)).toThrow("a text was measured");
  });

  it("documents the command and the limits it keeps", () => {
    const readme = readFileSync("scripts/legend-space/README.md", "utf8");
    expect(readme).toContain("node --import tsx scripts/legend-space/example.ts");
    expect(readme).toContain("not verified");
    expect(readme).toMatch(/never (draws|moves)/);
  });
});
