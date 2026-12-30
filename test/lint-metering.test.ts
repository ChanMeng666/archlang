/** Independent work and geometry controls for RM9.491a. */
import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it, vi } from "vitest";
import { furnitureSummaries } from "../src/describe/furniture.js";
import { describe as describePlan, lint, lintWithCoverage } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { openingOverlap } from "../src/lint/rules/openings.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

const plan = (body: string) => `plan "P" {\nunits mm\n${body}\n}\n`;
const codes = (src: string, code: string) => lint(src).filter((d) => d.code === code);

function ruleOnFirst(body: string, name: string, left: number) {
  const { ir, levels } = resolvePlan(plan(`level 0 {\n${body}\n}\nlevel 1 { room at (0,0) size 3000x4000 }`));
  const s = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
  const skips = new Set<string>();
  const total = s.building!.planSteps!;
  total.left = left;
  const ctx = buildLintContext(s.ir, DEFAULT_RULESET, [], s.building, (r) => skips.add(r));
  const found = LINT_RULES.find((r) => r.name === name)!.check(ctx);
  return { found, skips: [...skips], spent: left - total.left };
}

describe("declared depths in describe", () => {
  it.each([
    "furniture table at (1100,1300) size 600x600",
    "wall partition thickness 100 { (0,1300) (4000,1300) }",
    "wall id=w partition thickness 100 { (0,2000) (4000,2000) }\ndoor on w at 1450 width 900 swing out",
  ])("pays before measuring a strip against %s", (obstacle) => {
    const { ir } = resolvePlan(
      plan(`${obstacle}\nfor i in 0..150 {
      furniture chair at (1000,500) size 500x500 clear front 1000 clear sides 500
    }`),
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
    const measure = (left: number) => {
      const total = { left };
      const rows = furnitureSummaries(ctx.furniture, ir!.walls, ctx.doors, [], total);
      return { rows, spent: left - total.left };
    };
    const whole = measure(MAX_LINT_PLAN_STEPS);
    expect(whole.spent).toBeGreaterThan(0);
    expect(whole.rows.at(-1)!.clear!.front!.measured).toBeLessThan(1000);
    expect(measure(whole.spent)).toEqual(whole);
    const cut = measure(whole.spent - 1);
    expect(cut.rows.at(-1)!.clear).toMatchObject({ sides_omitted: { declared: 500, reason: "plan-budget" } });
    expect(cut.rows.at(-1)!.clear!.sides).toBeUndefined();
    expect(cut.rows.slice(0, -1)).toEqual(whole.rows.slice(0, -1));
  });
});

describe("opening moves", () => {
  it("keeps every thin pier on the 700-door run, even when the later moves cannot be searched", () => {
    const body = `wall id=w partition thickness 100 { (0,0) (700000,0) }
      for i in 0..700 { door on w at i*950+500 width 900 }`;
    const read = (left: number) => ruleOnFirst(body, "opening-overlap", left);
    const all = read(MAX_LINT_PLAN_STEPS);
    expect(all.found).toHaveLength(699);
    expect(all.spent).toBeGreaterThan(0);
    expect(all.skips).toEqual([]);
    const cut = read(0);
    expect(cut.found.map((d) => d.message)).toEqual(all.found.map((d) => d.message));
    expect(cut.skips).toEqual(["plan-budget"]);
    expect(cut.found.at(-1)!.hints!.join(" ")).not.toMatch(/No position|checked clear/);
  }, 30_000);

  it("files a refusal while proving the move, even when the original blockage was read", () => {
    const body = `wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000
      door id=d on s at 2450 width 900 hinge left swing in
      furniture cabinet at (2400,200) size 1400x500
      for i in 0..100 { column at (700,600) size 200x200 }`;
    const full = ruleOnFirst(body, "doorway-blocked", MAX_LINT_PLAN_STEPS);
    expect(full.found[0]!.fixes![0]!.edits[0]!.newText).toBe("at 1950");
    expect(full.skips).toEqual([]);
    const cut = ruleOnFirst(body, "doorway-blocked", 0);
    expect(cut.found[0]!.message).toBe(full.found[0]!.message);
    expect(cut.found[0]!.fixes).toBeUndefined();
    expect(cut.skips).toEqual(["plan-budget"]);
    expect(ruleOnFirst(body.replace("at 2450", "at 1950"), "doorway-blocked", MAX_LINT_PLAN_STEPS).found).toEqual([]);
  });
});

it("a column does not hide the later swing pair or duplicate the hinge edit", () => {
  const body = `wall id=w partition thickness 100 { (0,0) (5000,0) }
    wall id=t partition thickness 100 { (0,1200) (5000,1200) }
    door id=a on w at 1450 width 900 hinge left swing in
    door id=b on t at 1450 width 900 hinge left swing out`;
  const read = (s: string) => codes(plan(s), "W_SWING_OBSTRUCTED");
  const both = `${body}\ncolumn id=p at (1000,100) size 150x150`;
  const ds = read(both);
  expect(ds).toHaveLength(2);
  expect(ds[0]!.message).toContain("a column");
  expect(ds[1]!.message).toBe(read(body)[0]!.message);
  expect(ds[1]!.hints!.join(" ")).toContain("`b`");
  expect(ds.flatMap((d) => d.fixes ?? []).length).toBeLessThanOrEqual(1);
  expect(read(both.replace("swing out", "swing in"))).toHaveLength(1);
  expect(read(body.replace("swing out", "swing in"))).toEqual([]);
  for (const frame of ["rotate 90", "mirror x", "rotate 270 mirror y"]) {
    const placed = `component clash() {
${both}
}
place clash() as p at (9000,9000) ${frame}`;
    expect(read(placed), frame).toHaveLength(2);
  }
});

describe("one shared hinge edit for two causes on each door", () => {
  const component = `component c() {
    wall id=w partition thickness 100 { (0,0) (5000,0) }
    wall id=t partition thickness 100 { (0,1200) (5000,1200) }
    door id=a on w at 1450 width 900 hinge left swing in
    door id=b on t at 850 width 900 hinge left swing out
    column id=p at (1000,650) size 100x100
  }`;
  const p = "place c() as p at (0,0)";
  const q = "place c() as q at (10000,0)";
  const swings = (src: string) => codes(src, "W_SWING_OBSTRUCTED");
  const onA = (src: string) => swings(src).filter((d) => d.span?.start === src.indexOf("door id=a"));

  it.each([`${p}\n${q}`, `level 0 { ${p} }\nlevel 1 { ${q} }`])(
    "counts both placements exactly once in %s",
    (places) => {
      const src = plan(`${component}\n${places}`);
      const ds = onA(src);
      expect(ds).toHaveLength(4);
      expect(ds.filter((d) => d.message.includes("a column"))).toHaveLength(2);
      expect(ds.filter((d) => d.message.includes("overlaps it"))).toHaveLength(2);
      expect(ds.flatMap((d) => d.hints ?? []).join(" ")).not.toContain("This statement is shared");
      const fixes = ds.flatMap((d) => d.fixes ?? []);
      expect(fixes).toHaveLength(1);
      const edit = fixes[0]!.edits[0]!;
      expect(edit.newText).toContain("hinge right");
      const fixed = src.slice(0, edit.span.start) + edit.newText + src.slice(edit.span.end);
      expect(onA(fixed)).toEqual([]);
      // The two instances of b still hit the post.
      expect(swings(fixed)).toHaveLength(2);
    },
  );

  it("keeps the shared edit withheld when the flipped leaf meets another post in q", () => {
    const src = plan(`${component}\n${p}\n${q}\ncolumn at (11750,100) size 100x100`);
    const ds = onA(src);
    expect(ds).toHaveLength(4);
    expect(ds.flatMap((d) => d.fixes ?? [])).toEqual([]);
    expect(ds[0]!.hints!.join(" ")).toContain("a fix could be derived for only 1 of them");
  });
});

describe("the landing and the floor under it", () => {
  const body = (rise: number, clause = "") => `height ${rise}
    room id=r at (0,0) size 6000x7000
    stair id=s dir up width 1000 {
      flight at (1000,2000) size 1000x2800${clause}
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size 1400x1000
    }
    furniture desk at (1200,1100) size 500x500`;
  it("reads 11 of 17 risers, including a written count, and passes exactly 2000 mm", () => {
    const on = (s: string) => codes(plan(s), "W_FURNITURE_ON_STAIR");
    // By length it was 2800/4200 * 3000 = 2000. The landing actually stands at 1941.176.
    expect(describePlan(plan(body(3000)), { facts: ["stairs"] }).stairs![0]!.landings[0]!.level_mm).toBe(1941.176);
    expect(on(body(3000))[0]!.message).toContain("a landing between the flights");
    expect(on(body(3000, " risers 11"))).toHaveLength(1);
    expect(on(body(3000, " risers 12"))).toEqual([]);
    expect(on(body(2999, " risers 12"))).toHaveLength(1);
    expect(on(body(3000).replace("(1200,1100)", "(4000,1100)"))).toEqual([]);
  });
});

it("bounded work", () => {
  const n = 56;
  const body = `wall id=w partition thickness 100 { (0,0) (5000,0) }
    for i in 0..${n} { door on w at 1500+i width 900 }`;
  const expected = (n * (n - 1)) / 2;
  const full = ruleOnFirst(body, "opening-overlap", MAX_LINT_PLAN_STEPS);
  expect(full.found).toHaveLength(expected);
  expect(full.skips).toEqual([]);
  const cut = ruleOnFirst(body, "opening-overlap", 0);
  expect(cut.skips).toEqual(["plan-budget"]);
  expect(cut.found.length).toBeGreaterThan(0);
  expect(cut.found.length).toBeLessThan(expected);
  expect(cut.found.map((d) => d.message)).toEqual(full.found.slice(0, cut.found.length).map((d) => d.message));
});

it("bounded work 2", () => {
  const points = ["(0,0)"];
  const windows: string[] = [];
  for (let i = 0; i < 16; i++) {
    const x = i * 7000;
    points.push(`(${x + 6000},0) (${x + 6000},1000) (${x + 7000},1000) (${x + 7000},0)`);
    for (let j = 0; j < 4; j++) windows.push(`window on w at ${i * 9000 + 750 + j * 1500} width 900`);
  }
  const body = `wall id=w exterior thickness 200 { ${points.join(" ")} }\n${windows.join("\n")}`;
  const { ir, diagnostics } = resolvePlan(plan(body));
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  expect(ir!.elements.filter((e) => e.kind === "window")).toHaveLength(windows.length);
  const result = ruleOnFirst(body, "opening-overlap", 1000);
  expect(result.skips).toEqual([]);
  expect(result.found).toEqual([]);
  expect(result.spent).toBe(0);
  const budget = { left: MAX_EVAL_STEPS };
  const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
  expect(openingOverlap.check(ctx, storeyAllowance(budget))).toEqual([]);
  const spent = MAX_EVAL_STEPS - budget.left;
  const pairs = (windows.length * (windows.length - 1)) / 2;
  const across = (windows.length * (windows.length - 4)) / 2;
  expect(spent).toBeGreaterThanOrEqual(pairs + across);
  expect(spent).toBeLessThan(5000);
});

it("bounded work 3", () => {
  const src = plan(`wall id=w partition thickness 100 { (0,0) (5000,0) }
    for i in 0..6 { door on w at 1500+i width 900 }`);
  const check = openingOverlap.check;
  const spy = vi.spyOn(openingOverlap, "check").mockImplementation((ctx) => {
    const allowance = storeyAllowance(undefined);
    allowance.take(MAX_EVAL_STEPS - 850);
    return check(ctx, allowance);
  });
  try {
    const result = lintWithCoverage(src);
    const family = result.coverage!.families.find((f) => f.family === "openings")!;
    expect(family.status).toBe("partial");
    expect(family.skipped).toContainEqual(expect.objectContaining({ reason: "opening-budget" }));
    const kept = result.diagnostics.filter((d) => d.code === "W_OPENING_OVERLAP");
    expect(kept.map((d) => d.hints?.at(-1)?.match(/door_\d+/g))).toEqual([
      ["door_2", "door_1"],
      ["door_3", "door_1"],
      ["door_3", "door_2"],
    ]);
  } finally {
    spy.mockRestore();
  }
});
