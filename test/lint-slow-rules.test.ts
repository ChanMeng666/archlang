/**
 * What `wall-end-short`, `floor-unassigned` and `annotation-overlap` spend on a crowded storey (card
 * RM9.153): each one's work is counted before it is made and grows with what stands near, and what each
 * reports is what a scan of the whole storey reported.
 */
import { describe, expect, it } from "vitest";
import { drawnEnds, endsOfWall, inDrawnWall } from "../src/analyze/open-shell.js";
import { resolvePlan } from "../src/analyze.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { distPointToWallSegment } from "../src/geometry.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { lintWithCoverage } from "../src/index.js";
import { wallEndsOf } from "../src/ir/side-tables.js";
import { buildLintContext, type LintContext } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS, pairAllowance, payReads } from "../src/lint/plan-steps.js";
import { annotationOverlap } from "../src/lint/rules/annotations.js";
import { exteriorRingOpen, faceWork, floorUnassigned, wallEndShort } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

/** The context of the lower of two storeys, with `left` of the plan's total, and what is filed on it. */
function lower(body: string, left = MAX_LINT_PLAN_STEPS): { ctx: LintContext; skips: string[]; spent: () => number } {
  const { ir, levels } = resolvePlan(plan(`level 0 {\n${body}\n}\nlevel 1 { room at (0,0) size 3000x4000 }`));
  const s = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
  const total = s.building!.planSteps!;
  total.left = left;
  const skips: string[] = [];
  const ctx = buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building, (r, _room, cap) =>
    skips.push(cap ? `${r}:${cap}` : r),
  );
  return { ctx, skips, spent: () => left - total.left };
}

describe("W_WALL_END_SHORT looks only at the walls ahead of an end", () => {
  /** The scan the rule made before: every step of every end against every wall near its tip. */
  const scanned = (ctx: LintContext): string[] => {
    const drawn = drawnEnds(ctx.ir.walls);
    const limit = ctx.rules.wallGapMm!;
    const out: string[] = [];
    for (const w of ctx.ir.walls)
      for (const { e, from, seg, which } of endsOfWall(w)) {
        if (w.arcs?.[seg]) continue;
        const len = Math.hypot(e.x - from.x, e.y - from.y);
        const d = { x: (e.x - from.x) / len, y: (e.y - from.y) / len };
        const face = wallEndsOf(w)?.[which === 0 ? "start" : "end"];
        const tip = face
          ? { x: (face.plus.x + face.minus.x) / 2, y: (face.plus.y + face.minus.y) / 2 }
          : { x: e.x + (d.x * w.thickness) / 2, y: e.y + (d.y * w.thickness) / 2 };
        const near = ctx.wallSegs.filter(
          (s) => s.wallId !== w.id && !s.arc && distPointToWallSegment(tip, s) <= limit + s.thickness + 1,
        );
        if (near.some((s) => inDrawnWall(tip, s, drawn))) continue;
        for (let g = 1; g <= limit; g++) {
          const p = { x: tip.x + d.x * g, y: tip.y + d.y * g };
          const s = near.find((o) => inDrawnWall(p, o, drawn));
          if (!s) continue;
          out.push(`${[w.id, s.wallId].sort().join("|")}|${g}`);
          break;
        }
      }
    return [...new Set(out)];
  };

  it("finds every slit that scan found, at the same width against the same wall", () => {
    // A seeded sequence: walls at any angle, some meeting at corners, most ending near another.
    let seed = 153;
    const upTo = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let slits = 0;
    for (let k = 0; k < 150; k++) {
      const walls: string[] = [];
      for (let i = 0; i < 9; i++) {
        const [x, y] = [upTo(1500), upTo(1500)];
        const to = i % 3 === 0 ? [x + 700 - upTo(1400), y + 900] : i % 3 === 1 ? [x, y + 800] : [x + 800, y];
        const bend = i % 4 === 0 ? ` (${to[0]! + 400},${to[1]! + upTo(300)})` : "";
        walls.push(`wall partition thickness ${[7, 50, 100, 150][upTo(4)]} { (${x},${y}) (${to.join(",")})${bend} }`);
      }
      // Two ends on one point: a corner, whose outlines are no longer square caps.
      walls.push(
        "wall partition thickness 100 { (2000,0) (2000,700) }",
        "wall partition thickness 60 { (2000,0) (2600,90) }",
      );
      const { ir } = resolvePlan(plan(walls.join("\n")));
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
      const want = scanned(ctx);
      slits += want.length;
      const said = wallEndShort.check(ctx).map((d) => /ends (\d+) mm short/.exec(d.message)![1]);
      expect(said).toEqual(want.map((w) => w.split("|")[2]));
    }
    expect(slits).toBeGreaterThan(150);
  }, 30_000);

  it("takes nothing off the plan for a storey of 2,500 walls that stand apart", () => {
    const { ctx, skips, spent } = lower(
      "for i in 0..50 { for j in 0..50 { wall partition thickness 100 { (i*3000,j*3000) (i*3000+2700,j*3000) } } }",
    );
    expect(wallEndShort.check(ctx)).toEqual([]);
    expect([skips, spent()]).toEqual([[], 0]);
  });

  /** One slit of 50 mm, then `n` thin walls side by side; the exterior run beside them stops short of nothing. */
  const crowd = (n: number): string => `
    wall partition thickness 100 { (-9000,0) (-7000,0) }
    wall partition thickness 100 { (-6850,-500) (-6850,500) }
    wall exterior thickness 100 { (-9000,2000) (-5000,2000) (-5000,6000) (-9000,6000) (-9000,2600) }
    room at (-9000,2000) size 4000x4000
    for i in 0..${n} { wall partition thickness 1 { (i*2,0) (i*2,1000+i) } }`;

  it("stops at the step it cannot pay for, keeps the slits found, and says so", () => {
    const whole = lower(crowd(1200));
    const all = wallEndShort.check(whole.ctx);
    expect(all).toHaveLength(1);
    expect(whole.skips).toEqual([]);
    expect(exteriorRingOpen.check(whole.ctx)).toHaveLength(1);
    const spent = whole.spent();
    expect(spent).toBeGreaterThan(1000);

    const exact = lower(crowd(1200), spent);
    expect([wallEndShort.check(exact.ctx).length, exact.skips]).toEqual([1, []]);
    const short = lower(crowd(1200), spent - 1);
    expect(wallEndShort.check(short.ctx)).toEqual(all);
    expect(short.skips).toEqual(["plan-budget"]);
    // Which of the ends left is a slit is not known, so the ring is not called open.
    expect(exteriorRingOpen.check(short.ctx)).toEqual([]);
    expect(short.skips).toEqual(["plan-budget", "plan-budget"]);
  }, 30_000);

  it("holds one storey to its own steps, and the coverage report names the cap", () => {
    const src = plan(crowd(4900).replace(/room.*\n/, ""));
    const { diagnostics, coverage } = lintWithCoverage(src);
    expect(diagnostics.filter((d) => d.code === "W_WALL_END_SHORT")).toHaveLength(1);
    const enclosure = coverage!.families.find((f) => f.family === "enclosure")!;
    expect(enclosure.skipped).toContainEqual({
      reason: "enclosure-budget",
      why: "too many point tests to measure",
      cap: "point-tests",
    });
  }, 30_000);
});

describe("W_FLOOR_UNASSIGNED reads a storey's openings and rooms once", () => {
  /** A 9 × 9 block of walled cells, each closed; what stands in them and elsewhere is `more`. */
  const cells = (more: string): string => `for i in 0..9 { for j in 0..9 {
      wall partition thickness 100 { (i*4000,j*4000) (i*4000+3000,j*4000) (i*4000+3000,j*4000+3000) (i*4000,j*4000+3000) close }
      ${more} } }`;

  it("probes each opening once however many faces no room borders", () => {
    const { ctx } = lower(`${cells("")}
      room at (-9000,0) size 3000x3000
      wall partition thickness 100 { (0,-5000) (90000,-5000) }
      for k in 0..400 { window at (1000+k*200,-5000) width 100 }`);
    const before = { ...faceWork(ctx)! };
    expect(floorUnassigned.check(ctx)).toEqual([]);
    const after = faceWork(ctx)!;
    // Two probes an opening, and those of 81 square faces' own edges; once a face was 81 × 800.
    expect(after.probes - before.probes).toBeLessThan(4 * 800);
  });

  it("keeps the faces it judged when the total runs out, and says so", () => {
    const body = `${cells("room at (i*4000,j*4000) size 1200x3000")}
      for k in 0..900 { outdoor deck at (k*10,-5000) size 10x1000 }`;
    const whole = lower(body);
    const all = floorUnassigned.check(whole.ctx);
    expect(all).toHaveLength(81);
    expect(whole.skips).toEqual([]);
    const spent = whole.spent();
    expect(spent).toBeGreaterThan(0);
    const exact = lower(body, spent);
    expect([floorUnassigned.check(exact.ctx), exact.skips]).toEqual([all, []]);
    const short = lower(body, spent - 1);
    const kept = floorUnassigned.check(short.ctx);
    expect(short.skips).toEqual(["plan-budget"]);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(81);
    for (const d of kept) expect(all).toContainEqual(d);
  });
});

describe("W_ANNOTATION_OVERLAP names a door once", () => {
  /** `labels` rooms with a label pinned in the swings of `doors` doors, and `rooms` more. */
  const swings = (labels: number, doors: number, rooms: number): LintContext => {
    const { ir } = resolvePlan(
      plan(`for i in 0..${rooms} { room at (i*9,1000) size 220x220 label "" }
      for h in 0..${labels} { room at (0,-9000-h*10) size 9000x9200 label "H{h}" at (4500,-400) }
      wall partition thickness 100 { (0,0) (9000,0) }
      for d in 0..${doors} { door at (4100+d,0) width 900 hinge left swing in }`),
    );
    return buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
  };

  it("however many labels stand in its swing", () => {
    const ctx = swings(20, 30, 0);
    let named = 0;
    const { nameOf } = ctx;
    ctx.nameOf = (r, noun) => {
      named++;
      return nameOf(r, noun);
    };
    const found = annotationOverlap.check(ctx);
    // Every label reports the doors it is over, in the plan's own order.
    expect(found).toHaveLength(20);
    const swingsSaid = found.map((d) => (d.message.match(/the swing of/g) ?? []).length);
    expect(Math.min(...swingsSaid)).toBeGreaterThan(20);
    // Two rooms a door; before, two rooms for each door of each label.
    expect(named).toBeLessThanOrEqual(2 * 30 + 20);
  });
});

describe("payReads", () => {
  it("carries a part of a step, and stops at the first payment refused", () => {
    const total = { left: 3 };
    const done: number[] = [];
    const pay7 = (n: number) =>
      payReads(pairAllowance(total, 0), (pay) => {
        for (let i = 0; i < n; i++) {
          pay(RING_READS_PER_STEP / 2);
          done.push(i);
        }
      });
    // Six halves are three steps, and a seventh owes no whole one.
    expect(pay7(7)).toBeUndefined();
    expect([total.left, done.length]).toEqual([0, 7]);
    expect(pay7(2)).toBe("plan-budget");
    expect(done.length).toBe(8);
    expect(payReads(pairAllowance(undefined, 0), (pay) => pay((MAX_EVAL_STEPS + 1) * RING_READS_PER_STEP))).toBe(
      "budget",
    );
  });

  it("lets any other error through", () => {
    expect(() =>
      payReads(pairAllowance(undefined), () => {
        throw new RangeError("not a budget");
      }),
    ).toThrow(RangeError);
  });
});
