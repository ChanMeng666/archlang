/**
 * Issue #346, card G5 (wall closure, measured first). Three plans with a closure defect, each
 * otherwise clean, and the codes lint and `describe` raise on them today:
 *
 *  - an exterior ring left open by a 1000 mm gap: no lint code when G5 measured it, so `describe`
 *    alone hinted at it, by omitting the gross area (`no-closed-exterior-ring`). H1 named it:
 *    `W_EXTERIOR_RING_OPEN`, whose own suite is `test/lint-exterior-ring.test.ts`;
 *  - an authored wall stopping short of a derived partition, and a partition stopping short of
 *    the shell: `W_WALL_END_SHORT` (added by this card) and nothing else.
 *
 * The rule measures the DRAWN slit: the renderer caps a free end square, half the wall's
 * thickness past its last point, so a wall 100 mm thick that starts 230 mm from a wall at 0
 * (200 mm thick, inner face at 100) is drawn from 180, an 80 mm slit. The SVG assertions below
 * prove the reported millimetres are the ones on the sheet.
 *
 * Pinned so a regression in either direction (a rule that stops seeing a slit, one that starts
 * firing on a clean twin) goes red.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, DEFAULT_RULESET, lint, type LintRuleset } from "../src/index.js";
import { MAX_WALL_GAP_SCAN_MM } from "../src/lint/rules/enclosure.js";

const read = (p: string): string => readFileSync(new URL(`./${p}`, import.meta.url), "utf8");
// TODO(EH3.4): differs from test/helpers/diag.ts in that it reads lint().
const codes = (src: string, ruleset?: Partial<LintRuleset>): string[] =>
  lint(src, ruleset ? { ruleset } : {}).map((d) => d.code as string);
const svgOf = (src: string): string => {
  const r = compile(src);
  return (r as { svg?: string }).svg ?? "";
};

const SHORT = "defect-corpus/space-not-enclosed/wall-end-short";
const DERIVED = "defect-corpus/space-not-enclosed/wall-end-short-derived";
const RING = "fixtures/wall-closure/open-ring.arch";

/** A bare plan of two collinear walls, thickness 100, ends at the given x's. */
const collinear = (leftEnd: number, rightStart: number, extra = ""): string => `plan "P" {
  units mm
  grid 10
  wall id=a partition thickness 100 { (0,0) (${leftEnd},0) }
  wall id=b partition thickness 100 { (${rightStart},0) (8000,0) }
${extra}}`;

suite("wall closure, measured (G5, issue #346)", () => {
  it("a partition whose drawn end is 80 mm from the shell raises W_WALL_END_SHORT and only that", () => {
    const src = read(`${SHORT}.arch`);
    expect(codes(src)).toEqual(["W_WALL_END_SHORT"]);
    const [d] = lint(src);
    expect(d?.message).toBe(
      "A partition on the line x 4000 ends 80 mm short of an exterior wall on the line y 0, counting each loose wall end as running on half its own thickness past its last point. The two do not meet, so the walls do not close.",
    );
    // The sheet: the partition is drawn to its last point, y 230 (its cap would stand at y 180, 80 mm from the
    // shell's inner face at y 100, which is what the message gives).
    expect(svgOf(src)).toContain("M 3950,2100 L 3950,230 L 4050,230 L 4050,2100 Z");
    expect(svgOf(src)).toContain("L 6750,100 L 6750,-100");
    // The clean twin is drawn flush on the face (4050,100 .. 3950,100 in one outline).
    expect(codes(read(`${SHORT}.clean.arch`))).toEqual([]);
    expect(svgOf(read(`${SHORT}.clean.arch`))).toContain("L 4050,100 L 4050,2100 L 3950,2100 L 3950,100");
  });

  it("an authored wall 80 mm from a derived partition raises it too, naming no id in the message", () => {
    const src = read(`${DERIVED}.arch`);
    expect(codes(src)).toEqual(["W_WALL_END_SHORT"]);
    const [d] = lint(src);
    expect(d?.message).toContain("80 mm short");
    expect(d?.message).toContain("on the line y 2500");
    expect(d?.message).not.toContain("cross");
    // The sheet: the cross wall is drawn to x 4180 (its cap would stand at x 4130), the derived partition's face x 4050.
    expect(svgOf(src)).toContain("L 4180,2550 L 4180,2450");
    expect(codes(read(`${DERIVED}.clean.arch`))).toEqual([]);
  });

  it("an open exterior ring raises W_EXTERIOR_RING_OPEN, and describe omits its gross area", () => {
    const src = read(RING);
    expect(codes(src)).toEqual(["W_EXTERIOR_RING_OPEN"]);
    const totals = (describe(src) as { totals: Record<string, unknown> }).totals;
    expect(totals.gross_internal_area_omitted).toBe("no-closed-exterior-ring");
  });

  it("a wall drawn flush on, or overlapping, another is a join, not a slit", () => {
    // Centreline ends 150 mm from the shell centre, 100 mm thick: the cap lands on the inner face.
    const flush = read(`${SHORT}.arch`).replace("(4000,230)", "(4000,150)");
    expect(codes(flush)).toEqual([]);
    // Overlapping the shell's body.
    expect(codes(read(`${SHORT}.arch`).replace("(4000,230)", "(4000,140)"))).toEqual([]);
    // Two collinear walls whose caps overlap (centreline ends 80 mm apart, 100 mm thick).
    expect(codes(collinear(3960, 4040))).toEqual([]);
  });

  it("the reported millimetres are from cap to cap, where the caps would stand", () => {
    // Centrelines 200 apart, caps 50 each: 100 mm. The walls are drawn to their last points, 200 apart. One finding for the pair, not two.
    const found = lint(collinear(3900, 4100)).filter((d) => d.code === "W_WALL_END_SHORT");
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain("ends 100 mm short");
    expect(svgOf(collinear(3900, 4100))).toContain("4100,");
    expect(svgOf(collinear(3900, 4100))).not.toContain("4050,");
    // One millimetre over the default reach is a stub.
    expect(codes(collinear(3890, 4100))).toEqual([]);
  });

  it("the reach is bounded: a slit over wallGapMm is a stub, and null turns the rule off", () => {
    const src = read(`${SHORT}.arch`);
    expect(codes(src.replace("(4000,230)", "(4000,300)"))).toEqual([]);
    expect(codes(src, { wallGapMm: null })).toEqual([]);
    expect(DEFAULT_RULESET.wallGapMm).toBe(100);
    // A wider reach finds the wider slit.
    expect(codes(src.replace("(4000,230)", "(4000,300)"), { wallGapMm: 200 })).toEqual(["W_WALL_END_SHORT"]);
  });

  it("a huge wallGapMm is clamped: the scan is a count, not the ruleset's figure", () => {
    const src = read(`${SHORT}.arch`).replace("(4000,230)", "(4000,2500)");
    // A scan that honoured 1e7 would walk the 2500 mm slit and report it; the clamp stops it first.
    // No clock is read (AGENTS.md: budgets are counts, never time): both sides of the clamp are pinned.
    expect(codes(src, { wallGapMm: 1e7 })).not.toContain("W_WALL_END_SHORT");
    // The drawn slit of `collinear(a, b)` is b - a - 100 (two 50 mm caps): exactly the clamp is
    // reported, one millimetre over it is not, at a setting far above either.
    expect(MAX_WALL_GAP_SCAN_MM).toBe(500);
    // No `grid` line: `collinear`'s `grid 10` would snap a 501 mm slit onto 500.
    const at = (slit: number) => codes(collinear(3900, 4000 + slit).replace("  grid 10\n", ""), { wallGapMm: 1e7 });
    expect(at(MAX_WALL_GAP_SCAN_MM)).toEqual(["W_WALL_END_SHORT"]);
    expect(at(MAX_WALL_GAP_SCAN_MM + 1)).toEqual([]);
    // A slit inside the clamp is still found at a huge setting.
    expect(codes(read(`${SHORT}.arch`), { wallGapMm: 1e7 })).toEqual(["W_WALL_END_SHORT"]);
  });

  it("a curved wall is neither judged at its end nor a target", () => {
    const toArc = `plan "P" {
  units mm
  grid 10
  wall id=drum partition thickness 1200 { (0,3000) arc (6000,3000) radius 3000 }
  wall id=spoke partition thickness 200 { (6200,3000) (9000,3000) }
}`;
    expect(codes(toArc)).not.toContain("W_WALL_END_SHORT");
    const src = `plan "P" {
  units mm
  grid 10
  wall id=shell exterior thickness 200 { (0,0) (8000,0) }
  wall id=curve partition thickness 100 { (4000,230) arc (4000,2000) radius 900 }
}`;
    expect(codes(src)).toEqual([]);
  });

  it("a `place`d wall is judged in the plan's frame, turned or mirrored", () => {
    const body = `  component wing() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) }
    wall id=p partition thickness 100 { (4000,230) (4000,2000) }
  }
`;
    for (const placement of ["", " rotate 90", " rotate 270", " mirror x", " rotate 180 mirror y"]) {
      const src = `plan "P" {\n  units mm\n  grid 10\n${body}  place wing() as g at (0,0)${placement}\n}`;
      const found = lint(src).filter((d) => d.code === "W_WALL_END_SHORT");
      expect(found, placement).toHaveLength(1);
      expect(found[0]?.message, placement).toContain("ends 80 mm short");
    }
  });

  it("a multi-storey plan names the storey", () => {
    const wall = `    wall id=shell exterior thickness 200 { (0,0) (8000,0) }
    wall id=p partition thickness 100 { (4000,230) (4000,2000) }`;
    const src = `plan "P" {
  units mm
  grid 10
  level 0 {
${wall}
  }
  level 1 {
${wall}
  }
}`;
    const found = lint(src).filter((d) => d.code === "W_WALL_END_SHORT");
    expect(found.length).toBeGreaterThan(0);
    expect(found.some((d) => d.message.includes("on level 1"))).toBe(true);
  });
});
