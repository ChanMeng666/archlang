/** The pillow edge against a low window, in the symbol's resolved frame (RM9.347). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, DEFAULT_RULESET, lint, type LintRuleset } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { placementClear } from "../src/lint/fixture-paste.js";
import { bedHeadAtWindow } from "../src/lint/rules/bed-head-at-window.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { resolvePlan } from "../src/resolve-full.js";

const CODE = "W_BED_HEAD_AT_WINDOW";
const WALL = "wall id=w exterior thickness 200 { (0,0) (5000,0) }";
const WINDOW = "window at (2000,0) width 1200 wall w";
const BED = "furniture bed at (1500,100) size 1000x2000";
const plan = (...body: string[]) => ['plan "P" {', "units mm", "grid 1", ...body, "}"].join("\n");

function warnings(src: string, ruleset?: Partial<LintRuleset>) {
  expect(
    compile(src).diagnostics.filter((d) => d.severity === "error"),
    src,
  ).toEqual([]);
  return lint(src, { ruleset }).filter((d) => d.code === CODE);
}

describe(CODE, () => {
  it("flags a 900 mm sill at the bed statement, and both the slide and the quoted sill compile clean", () => {
    const path = "test/defect-corpus/clearances/bed-head-at-window";
    const bad = readFileSync(path + ".arch", "utf8");
    const clean = readFileSync(path + ".clean.arch", "utf8");
    const ds = warnings(bad);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    expect(d.severity).toBe("warning");
    expect(bad.slice(d.span!.start, d.span!.end)).toBe(BED);
    expect(d.message).toContain("900 mm");
    expect(warnings(clean)).toEqual([]);
    expect(lint(clean)).toEqual([]);
    const clause = /\x60(sill \d+)\x60/.exec(d.hints![0]!)![1]!;
    expect(clause).toBe("sill 1500");
    const fixed = bad.replace("sill 900", clause);
    expect(warnings(fixed)).toEqual([]);
    expect(lint(fixed)).toEqual([]);
    expect(warnings(fixed.replace(clause, "sill 1499"))).toHaveLength(1);
  });

  it("reads the resolved sill, accepts a high window, and only quotes a sill below the window head", () => {
    for (const [height, n] of [
      ["", 1],
      ["sill 1499", 1],
      ["sill 1500", 0],
      ["sill 1600", 0],
    ] as const)
      expect(warnings(plan(WALL, WINDOW + " " + height, BED))).toHaveLength(n);
    const src = plan(WALL, WINDOW + " sill 800 head 1450", BED);
    expect(warnings(src)[0]!.hints![0]).not.toContain("sill 1500");
    expect(warnings(src, { bedHeadSillMm: 800 })).toEqual([]);
    expect(warnings(src, { bedHeadSillMm: null })).toEqual([]);
    expect(warnings(src, { bedHeadSillMm: 1000 })[0]!.hints![0]).toContain("sill 1000");
    const custom = { bedHeadSillMm: 1000.0000000001 };
    const clause = /`(sill [\d.]+)`/.exec(warnings(src, custom)[0]!.hints![0]!)![1]!;
    expect(warnings(src.replace("sill 800", clause), custom)).toEqual([]);
    const full = plan(WALL, WINDOW + " sill 0", BED);
    expect(warnings(full)).toHaveLength(1);
    expect(lint(full).map((d) => d.code)).toContain("W_FURNITURE_OVER_WINDOW");
  });

  it("does not propose introducing a first height that would switch on stair checks", () => {
    const src = readFileSync("test/keep-corpus/widen-before.arch", "utf8");
    const ds = warnings(src);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints![0]).not.toContain("sill 1500");
    const steep = (s: string) => lint(s).some((d) => d.code === "W_STAIR_TOO_STEEP");
    expect(steep(src)).toBe(false);
    const high = src.replace("width 1500", "width 1500 sill 1500");
    expect(warnings(high)).toEqual([]);
    expect(steep(high)).toBe(true);
  });

  it("reads the head, never a side, foot, size heuristic or label", () => {
    const on = (piece: string) => warnings(plan(WALL, WINDOW, "furniture " + piece));
    expect(on("double_bed at (1000,100) size 2000x1500 rotate 90")).toEqual([]);
    expect(on("bed at (1500,100) size 1000x2000 rotate 180")).toEqual([]);
    expect(on("bed at (1000,100) size 2000x1000")).toHaveLength(1);
    expect(on('double_bed at (1500,100) size 1000x1000 label "" mirror')).toHaveLength(1);
    for (const word of ["crib", "sofa", "bunk_bed", "daybed", "hospital_bed"])
      expect(on(`${word} at (1500,100) size 1000x2000 label "bed"`)).toEqual([]);
  });

  it("uses the near wall face, with 30 mm of drawing slack and strictly positive overlap", () => {
    const at = (x: number, y: number) => warnings(plan(WALL, WINDOW, `furniture bed at (${x},${y}) size 1000x2000`));
    for (const gap of [-30, 0, 1, 30]) expect(at(1500, 100 + gap)).toHaveLength(1);
    for (const gap of [-31, 31, 300]) expect(at(1500, 100 + gap)).toEqual([]);
    for (const x of [400, 2600, 3000]) expect(at(x, 100)).toEqual([]);
    for (const x of [401, 2599]) expect(at(x, 100)).toHaveLength(1);
    const thin = WALL.replace("200", "60");
    expect(warnings(plan(thin, WINDOW, BED.replace(",100)", ",0)")))).toHaveLength(1);
    expect(warnings(plan(thin, WINDOW, BED.replace(",100)", ",-1)")))).toEqual([]);
    expect(warnings(plan(WALL.replace("200", "800"), WINDOW, BED.replace(",100)", ",400)")))).toHaveLength(1);
  });

  it("follows a 90 degree turn, reversed run and either side of the wall", () => {
    const left = "wall id=w exterior thickness 200 { (0,5000) (0,0) }";
    const win = "window at (0,2000) width 1200 wall w";
    expect(warnings(plan(left, win, "furniture double_bed at (-2100,1250) size 2000x1500 rotate 90"))).toHaveLength(1);
    expect(warnings(plan(left, win, "furniture bed at (100,1500) size 2000x1000 rotate 270"))).toHaveLength(1);
    expect(warnings(plan(left, win, "furniture bed at (100,1500) size 2000x1000 rotate 90"))).toEqual([]);
  });

  it("rejects rotate 45 as before and finds no parallel head on an oblique or curved wall", () => {
    const bad = compile(plan(WALL, WINDOW, BED + " rotate 45"));
    expect(bad.diagnostics.filter((d) => d.severity === "error").map((d) => d.code)).toEqual(["E_FURN_ROTATE"]);
    for (const line of ["(0,-2000) (4000,2000)", "(0,-1) (4000,1)", "(0,2000) arc (4000,2000) radius 2000 cw"])
      expect(warnings(plan(`wall id=w exterior thickness 200 { ${line} }`, WINDOW, BED))).toEqual([]);
  });

  it("clips to the actual host and ignores interior windows, stray windows and solid walls", () => {
    expect(warnings(plan(WALL, BED))).toEqual([]);
    expect(warnings(plan(WALL.replace("exterior", "partition"), WINDOW, BED))).toEqual([]);
    expect(warnings(plan(WINDOW.replace(" wall w", ""), BED))).toEqual([]);
    const short = WALL.replace("5000", "2100");
    expect(warnings(plan(short, WINDOW, BED.replace("1500", "2100")))).toEqual([]);
    expect(warnings(plan(short, WINDOW, BED.replace("1500", "2099")))).toHaveLength(1);
  });

  it("carries the derived turn through a reflection and keeps instances distinct", () => {
    const src = plan(
      "component unit() {",
      WALL,
      WINDOW,
      "furniture bed against wall w offset 2000 side left",
      "}",
      "place unit() as first at (0,0)",
      "place unit() as second at (6000,4000) mirror y",
    );
    expect(warnings(src)).toHaveLength(2);
  });

  it("checks the same storey only, even with repeated ids and coordinates", () => {
    const levels = (win: string) => plan("level 1 {", WALL, WINDOW, "}", "level 2 {", WALL, win, BED, "}");
    expect(warnings(levels(""))).toEqual([]);
    expect(warnings(levels(WINDOW)).map((d) => d.level)).toEqual([2]);
  });

  it("reports once per head where two openings meet it and keeps long labels out of the output", () => {
    const src = plan(
      WALL,
      "window at (1600,0) width 400 wall w",
      "window at (2400,0) width 400 wall w",
      BED + ' label "' + "卧".repeat(60_000) + '"',
    );
    const ds = warnings(src);
    expect(ds).toHaveLength(1);
    expect(JSON.stringify(ds).length).toBeLessThan(512);
  });

  it("declines the same candidate in a placement hint, and accepts it side-on or beside the window", () => {
    const ir = resolvePlan(plan(WALL, WINDOW)).ir!;
    const ctx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES);
    const rect = { x: 1500, y: 100, w: 1000, h: 2000 };
    expect(placementClear(ctx, rect, "bed", 0)).toBe(false);
    expect(placementClear(ctx, rect, "bed", 90)).toBe(true);
    expect(placementClear(ctx, { ...rect, x: 2600 }, "bed", 0)).toBe(true);
  });

  it("charges before each report and keeps earlier hits when the plan runs out", () => {
    const ir = resolvePlan(plan(WALL, WINDOW, BED)).ir!;
    const ctx = buildLintContext(ir, DEFAULT_RULESET, LINT_RULES);
    const skips: string[] = [];
    // A bed, one window and a warning cost 22. The first 1000 steps are local.
    const findings = bedHeadAtWindow.check({
      ...ctx,
      building: { ...ctx.building, planSteps: { left: 11 } },
      furniture: Array.from({ length: 50 }, () => ctx.furniture[0]!),
      skip: (reason) => skips.push(reason),
    });
    expect(findings).toHaveLength(45);
    expect(skips).toEqual(["plan-budget"]);
  });
});
