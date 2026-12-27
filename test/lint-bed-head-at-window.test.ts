/** The pillow edge against a low window, in the symbol's resolved frame (RM9.347). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compile, DEFAULT_RULESET, finish, lint, lintCoverage, type LintRuleset } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { placementClear } from "../src/lint/fixture-paste.js";
import { bedHeadAtWindow } from "../src/lint/rules/bed-head-at-window.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { resolvePlan } from "../src/resolve-full.js";

import { gainedBy } from "./helpers/finish-furnish-shared.js";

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
  it("names the room, overlap and width and offers a checked move without altering the window", () => {
    const path = "test/defect-corpus/clearances/bed-head-at-window";
    const bad = readFileSync(path + ".arch", "utf8");
    const clean = readFileSync(path + ".clean.arch", "utf8");
    const ds = warnings(bad);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    expect(d.severity).toBe("warning");
    expect(bad.slice(d.span!.start, d.span!.end)).toBe(BED);
    expect(d.message).toContain("in Bedroom overlaps 1000 mm of a 1200 mm window with a sill 900 mm");
    expect(warnings(clean)).toEqual([]);
    expect(lint(clean)).toEqual([]);
    for (const source of [bad, bad.replace("sill 900", "sill 1499")]) {
      const hint = warnings(source)[0]!.hints![0]!;
      expect(hint).not.toMatch(/sill|high window|raise/i);
      const distance = Number(/slide it (\d+) mm along the wall past the window's start/.exec(hint)?.[1]);
      expect(distance).toBe(1100);
      const fixed = source.replace("1500,100", `${1500 - distance},100`);
      expect(warnings(fixed)).toEqual([]);
      expect(lint(fixed)).toEqual([]);
    }
  });

  it("follows the directed wall and checks each proposed slide against the other windows", () => {
    const base = readFileSync("test/defect-corpus/clearances/bed-head-at-window.arch", "utf8");
    const reverse = base.replace("(0,0) (5000,0) (5000,4000) (0,4000)", "(5000,0) (0,0) (0,4000) (5000,4000)");
    const block = (src: string, x: number) =>
      src.replace("  furniture", `  window at (${x},0) width 600 wall shell\n  furniture`);
    for (const [src, jamb] of [
      [reverse, "start"],
      [block(base, 900), "end"],
    ] as const) {
      const hint = warnings(src)[0]!.hints![0]!;
      expect(hint).toContain(`past the window's ${jamb}`);
      const distance = Number(/slide it (\d+) mm/.exec(hint)?.[1]);
      expect(distance).toBe(1100);
      const pasted = src.replace("1500,100", `${1500 + distance},100`);
      expect(warnings(pasted)).toEqual([]);
      expect(lint(pasted)).toEqual([]);
    }
    const blocked = block(block(base, 900), 3100);
    expect(warnings(blocked)[0]!.hints).toEqual([
      "Move the bed so its whole headboard rests against a solid stretch of wall.",
    ]);
  });

  it("reads the resolved sill and respects a custom or disabled threshold", () => {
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
    expect(warnings(src, { bedHeadSillMm: 1000 })[0]!.hints![0]).not.toMatch(/sill|high window|raise/i);
    expect(warnings(src, { bedHeadSillMm: 800.0000000001 })).toHaveLength(1);
    const full = plan(WALL, WINDOW + " sill 0", BED);
    expect(warnings(full)).toHaveLength(1);
    expect(lint(full).map((d) => d.code)).toContain("W_FURNITURE_OVER_WINDOW");
  });

  const narrowBedroom = plan(
    "wall id=w exterior thickness 200 { (0,0) (1500,0) (1500,4000) (0,4000) close }",
    'room id=r at (0,0) size 1500x4000 label "Bedroom" uses bedroom',
    "window at (750,0) width 900 wall w",
    "door at (750,4000) width 900 wall w",
  );
  it("explains the window constraint when a missing bed cannot be placed", () => {
    const source = narrowBedroom.replace("\n}", "\nfurniture wardrobe at (100,2500) size 200x200\n}");
    const suggestion = (src: string) => lint(src).find((d) => d.code === "W_ROOM_MISSING_DEFINING")?.hints?.[0];
    expect(compile(source).errors).toEqual([]);
    expect(suggestion(source)).toContain("doors and furniture while keeping the headboard away from low windows");
    const high = source.replace("width 900 wall w", "width 900 wall w sill 1600");
    const statement = suggestion(high)?.split("`")[1];
    expect(statement).toBe("furniture bed in r anchor top flush size 900x2000");
    const pasted = high.replace("\n}", `\n${statement}\n}`);
    expect(warnings(pasted)).toEqual([]);
    expect(suggestion(pasted)).toBeUndefined();
    expect(warnings(pasted.replace("sill 1600", "sill 900"))).toHaveLength(1);
  });

  it("keeps the only bed and names the gained warning in exactly its room", () => {
    const source = narrowBedroom;
    const result = finish(source, { only: "furnish" });
    expect(result.source).toContain("furniture bed in r anchor top-left flush size 900x2000 rotate 0");
    expect(warnings(result.source)).toHaveLength(1);
    expect(result.unresolved).toEqual([expect.objectContaining({ room: "r", codes: [CODE] })]);
    expect(gainedBy(source, result.source, undefined, result.unresolved)).toEqual([]);
    for (const note of [
      { room: "other", codes: [CODE] },
      { room: "r", level: 2, codes: [CODE] },
      { room: "r", codes: ["W_HOB_NO_LANDING"] },
    ])
      expect(gainedBy(source, result.source, undefined, [note])).toEqual([CODE]);
    expect(finish(result.source, { only: "furnish" }).source).toBe(result.source);
  });

  it("reads the head, never a side, foot, size heuristic or label", () => {
    const on = (piece: string) => warnings(plan(WALL, WINDOW, "furniture " + piece));
    expect(on("double_bed at (1000,100) size 2000x1500 rotate 90")).toEqual([]);
    expect(on("bed at (1500,100) size 1000x2000 rotate 180")).toEqual([]);
    const swapped = plan(WALL, WINDOW, "furniture bed at (1000,100) size 2000x1000");
    expect(lint(swapped).map((d) => d.code)).toContain("W_FOOTPRINT_TRANSPOSED");
    expect(warnings(swapped)).toEqual([]);
    expect(on("double_bed at (1000,100) size 2000x1000")).toHaveLength(1);
    expect(on('double_bed at (1500,100) size 1000x1000 label "" mirror')).toHaveLength(1);
    for (const word of ["crib", "sofa", "bunk_bed", "daybed", "hospital_bed"])
      expect(on(`${word} at (1500,100) size 1000x2000 label "bed"`)).toEqual([]);
  });

  it("uses the near wall face, with 30 mm of drawing slack and a separate 100 mm jamb allowance", () => {
    const at = (x: number, y: number) => warnings(plan(WALL, WINDOW, `furniture bed at (${x},${y}) size 1000x2000`));
    for (const gap of [-30, 0, 1, 30]) expect(at(1500, 100 + gap)).toHaveLength(1);
    for (const gap of [-31, 31, 300]) expect(at(1500, 100 + gap)).toEqual([]);
    for (const x of [400, 401, 500, 2500, 2599, 2600, 3000]) expect(at(x, 100)).toEqual([]);
    for (const x of [501, 2499]) expect(at(x, 100)).toHaveLength(1);
    for (const [x, n] of [
      [500.1, 0],
      [501.1, 1],
      [2500.1, 0],
      [2499.1, 1],
    ] as const) {
      const src = plan(WALL, WINDOW.replace("2000,0", "2000.1,0"), BED.replace("1500,100", `${x},100`)).replace(
        "grid 1",
        "grid 0.1",
      );
      const ds = warnings(src);
      expect(ds).toHaveLength(n);
      if (n) expect(ds[0]!.message).toContain("overlaps 101 mm");
    }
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
    for (const line of [
      "(0,-2000) (4000,2000)",
      "(0,-1) (4000,1)",
      "(0,-0.1) (4000,0.1)",
      "(0,2000) arc (4000,2000) radius 2000 cw",
    ]) {
      const reason = line.includes("arc") ? "curved-window-host" : "oblique-window-host";
      for (const x of [500, 501, 1500]) {
        const source = plan(
          `wall id=w exterior thickness 200 { ${line} }`,
          WINDOW,
          BED.replace("1500", String(x)),
        ).replace("grid 1", "grid 0.1");
        expect(warnings(source)).toEqual([]);
        expect(
          lintCoverage(source)
            ?.families.find((f) => f.family === "furniture")
            ?.skipped?.map((s) => s.reason),
        ).toContain(reason);
      }
    }
  });

  it("clips to the actual host and ignores interior windows, stray windows and solid walls", () => {
    expect(warnings(plan(WALL, BED))).toEqual([]);
    expect(warnings(plan(WALL.replace("exterior", "partition"), WINDOW, BED))).toEqual([]);
    expect(warnings(plan(WINDOW.replace(" wall w", ""), BED))).toEqual([]);
    const short = WALL.replace("5000", "2100");
    expect(warnings(plan(short, WINDOW, BED.replace("1500", "2100")))).toEqual([]);
    expect(warnings(plan(short, WINDOW, BED.replace("1500", "2000")))).toEqual([]);
    expect(warnings(plan(short, WINDOW, BED.replace("1500", "1999")))).toHaveLength(1);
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
    // After a host scan, a bed, one window and a warning cost 22. The first 1000 steps are local.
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
