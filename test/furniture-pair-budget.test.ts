/**
 * The furniture rules' pair-by-pair loops are counted (card RM9.470 (4)): past the budget a rule keeps what
 * it found and the coverage report says so, a storey of few pieces is judged whatever the others spent, and
 * a zone is measured to the same depth as by clipping every shape. And (5): a suggested fixture that a fixed
 * piece refuses is moved along its wall in a polygon room too.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  type ClearWorld,
  clearStrips,
  clearWorldOf,
  type Obstacle,
  polygonStandoff,
  rectPoly,
  swingStandoff,
  wallBody,
} from "../src/furniture-relation.js";
import { measureStripWithNext } from "../src/furniture-strips.js";
import { compile, lintWithCoverage } from "../src/index.js";
import type { RDoor, RFurniture } from "../src/ir.js";
import { buildLintContext, type LintRule } from "../src/lint/context.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { FREE_PAIR_STEPS, pairAllowance, storeyAllowance } from "../src/lint/storey-allowance.js";
import { PAIR_WARNING_STEPS } from "../src/lint/pair-steps.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";

const times = (n: number, f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("\n");
const plan = (body: string): string => `plan "p" {\nunits mm\n${body}\n}\n`;
const storeys = (n: number, body: string): string => plan(times(n, (k) => `level ${k} {\n${body}\n}`));

/** Run one rule over every storey with `left` of the plan's total: what it found, filed and spent. */
function run(name: string, src: string, left = MAX_LINT_PLAN_STEPS) {
  const rule = LINT_RULES.find((r) => r.name === name)!;
  const { ir, levels } = resolvePlan(src);
  const read = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
  const total = read[0]!.building?.planSteps;
  if (total) total.left = left;
  const rows = read.map((s) => {
    const filed = new Set<string>();
    const ctx = buildLintContext(s.ir, DEFAULT_RULESET, [], s.building, (reason) => filed.add(reason));
    return { found: rule.check(ctx).length, filed: [...filed] };
  });
  return { rows, spent: total ? left - total.left : 0 };
}

const chair = "furniture chair at (0,0) size 500x500";
const sink = "furniture kitchen_sink at (2000,1000) size 800x600";
const blocked = "furniture chair at (2000,1700) size 500x500";
/** One storey of each rule's own crowd: `n` pieces to judge and `m` things to read for each. */
const CROWDS: [rule: string, crowd: (n: number, m: number) => string][] = [
  ["furniture-overlap", (n) => times(n, () => chair)],
  [
    "fixture-wrong-room",
    (n) => `room id=r polygon (900,0) (3000,0) (3000,3000) (900,3000)\n${times(n, () => `${chair} in r`)}`,
  ],
  ...["seat-facing-away", "seat-drawn-twice"].map((rule): (typeof CROWDS)[number] => [
    rule,
    (n, m) =>
      `room at (0,0) size 4000x5000\n${times(n, () => "furniture chair at (1400,2000) size 500x500")}\n${times(m, () => "furniture dining_table at (1000,1000) size 1600x1000")}`,
  ]),
  ["furn-clearance", (n, m) => `${times(n, () => sink)}\n${times(m, () => blocked)}`],
  ["furn-clear-declared", (n, m) => `${times(n, () => `${sink} clear front 550`)}\n${times(m, () => blocked)}`],
  [
    "fixture-floating",
    (n, m) =>
      `${times(n, () => sink)}\n${times(m, (i) => `wall partition thickness 4 { (0,${5000 + i * 8}) (6000,${5000 + i * 8}) }`)}`,
  ],
  [
    "fixture-back-to-room",
    (n, m) =>
      `${times(n, () => sink)}\nwall partition thickness 100 { (0,1650) (6000,1650) }\n${times(m, (i) => `room polygon (${9000 + i},0) (${12000 + i},0) (${12000 + i},3000) (${9000 + i},3000)`)}`,
  ],
];

describe("the pair-by-pair loops, as counts", () => {
  it("stops the overlap rule at the storey's budget, keeps what it found and says so", () => {
    const n = 800; // 319,600 pairs, each a warning
    const { diagnostics, coverage } = lintWithCoverage(plan(times(n, () => chair)));
    const { length } = diagnostics.filter((d) => d.code === "W_FURNITURE_OVERLAP");
    const steps = MAX_EVAL_STEPS + FREE_PAIR_STEPS;
    expect(length).toBeLessThanOrEqual(steps / PAIR_WARNING_STEPS);
    expect(length).toBeGreaterThan((0.99 * steps) / PAIR_WARNING_STEPS);
    expect(coverage!.families.find((f) => f.family === "furniture")).toMatchObject({
      status: "partial",
      skipped: [{ reason: "furniture-budget" }],
    });
  }, 30_000);

  it.each(CROWDS)("%s: draws on the plan's total, and stops and files it when it is spent", (rule, crowd) => {
    const src = storeys(3, crowd(130, 130));
    const whole = run(rule, src);
    expect(whole.spent).toBeGreaterThan(0);
    expect(whole.spent % 3).toBe(0);
    const [each] = whole.rows;
    expect(each!.found).toBeGreaterThan(0);
    expect(whole.rows).toEqual([each, each, each].map((r) => ({ found: r!.found, filed: [] })));
    // One storey's steps left: the first is judged whole, the others in part, and say so.
    const short = run(rule, src, whole.spent / 3);
    expect(short.rows[0]).toEqual(each);
    for (const row of short.rows.slice(1)) {
      expect(row.filed).toEqual(["plan-budget"]);
      expect(row.found).toBeLessThan(each!.found);
      expect(row.found).toBeGreaterThan(0);
    }
    expect(short.spent).toBe(whole.spent / 3);
  });

  it.each(CROWDS)("%s: judges a storey of few pieces after the total is spent, as before", (rule, crowd) => {
    const src = storeys(2, crowd(8, 8));
    const whole = run(rule, src);
    expect(whole.spent).toBe(0);
    expect(whole.rows[0]!.found).toBeGreaterThan(0);
    expect(run(rule, src, 0)).toEqual(whole);
  });

  it("never searches for duplicate seats beside pieces whose symbols draw none", () => {
    const src = storeys(
      2,
      times(130, () => `${chair}\nfurniture table at (3000,2000) size 1600x1000`),
    );
    const { spent, rows } = run("seat-drawn-twice", src, 0);
    expect(spent).toBe(0);
    expect(rows).toEqual([
      { found: 0, filed: [] },
      { found: 0, filed: [] },
    ]);
  });

  it("takes nothing it was refused, and only the part past the free steps", () => {
    const total = { left: 10 };
    const pairs = pairAllowance(total);
    expect(pairs.take(FREE_PAIR_STEPS - 1)).toBe(true);
    expect(total.left).toBe(10);
    expect(pairs.take(11)).toBe(true);
    expect(total.left).toBe(0);
    expect(pairs.take(1)).toBe(false);
    expect([...pairs.refused]).toEqual(["plan-budget"]);
    // A refusal leaves the free steps where they were too.
    const fresh = pairAllowance({ left: 10 });
    expect(fresh.take(FREE_PAIR_STEPS + 11)).toBe(false);
    expect(fresh.take(FREE_PAIR_STEPS + 10)).toBe(true);
  });
});

describe("checking a hint before it is quoted", () => {
  const src = storeys(
    2,
    'room id=b at (0,0) size 3000x3000 label "Bathroom" uses bath\nwalls from rooms exterior 200 partition 100',
  );
  /** The bathroom's hint on the first storey, checked by one rule that takes `steps` and may run out. */
  const quoted = (steps: number) => {
    const { ir, levels } = resolvePlan(src);
    const [storey] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
    const total = storey!.building!.planSteps!;
    let ran = 0;
    const reader: LintRule = {
      ...LINT_RULES.find((r) => r.name === "fixture-back-to-room")!,
      check(ctx) {
        ran++;
        if (!storeyAllowance(ctx.building.planSteps).take(steps)) ctx.skip("plan-budget");
        return [];
      },
    };
    const filed: string[] = [];
    const ctx = buildLintContext(storey!.ir, DEFAULT_RULESET, [reader], storey!.building, (r) => filed.push(r));
    const rule = LINT_RULES.find((r) => r.codes.includes("W_ROOM_MISSING_DEFINING"))!;
    const hints = [...rule.check(ctx), ...LINT_RULES.find((r) => r.codes.includes("W_ROOM_NO_FIXTURE"))!.check(ctx)]
      .flatMap((d) => d.hints ?? [])
      .join("\n");
    return { ran, hints, filed, spent: MAX_LINT_PLAN_STEPS - total.left };
  };

  it("takes nothing off the plan's own total", () => {
    const read = quoted(1_000_000);
    expect(read.ran).toBeGreaterThan(1);
    expect(read.spent).toBe(0);
    expect(read.hints).toMatch(/`furniture \w+ in b /);
    expect(read.filed).toEqual([]);
  });

  it("does not quote a set whose check ran out of steps", () => {
    const read = quoted(MAX_EVAL_STEPS + 1);
    expect(read.spent).toBe(0);
    expect(read.hints).toContain("`hint-budget` in the coverage report");
    expect(read.hints).not.toMatch(/`furniture \w+ in b anchor/);
    expect(read.filed).toEqual(["hint-budget"]);
  });
});

describe("a clear zone passes over what cannot matter", () => {
  /** Every shape clipped, in order: the reading this must agree with. */
  function clipped(s: Parameters<typeof polygonStandoff>[0], world: ClearWorld, self: RFurniture) {
    let best = s.depth;
    let next = s.depth;
    let by: Obstacle | null = null;
    const take = (v: number | null, o: Obstacle): void => {
      if (v === null) return;
      const c = Math.min(v, s.depth);
      if (c < best) {
        next = best;
        best = c;
        by = o;
      } else if (c < next) next = c;
    };
    for (const f of world.furniture)
      if (f !== self)
        take(polygonStandoff(s, rectPoly({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h })), {
          kind: "furniture",
          piece: f,
        });
    for (const seg of world.segments) {
      const body = wallBody(seg);
      if (body) take(polygonStandoff(s, body), { kind: "wall", seg });
    }
    for (const { door, swing } of world.swings) take(swingStandoff(s, swing), { kind: "swing", door });
    return { measured: best, by, next };
  }

  it("gives the depth, the obstacle and the next depth that clipping every shape gives", () => {
    let seed = 11;
    const next = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let met = 0;
    for (let t = 0; t < 400; t++) {
      // Whole millimetres on a 100 mm lattice, so that edges touch; then with fractions.
      const at = (n: number): string => (t % 2 ? `${next(n) * 100}` : `${next(n * 10) * 10 + 0.3}`);
      const src = plan(`wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
        wall partition thickness 100 { (${at(60)},${at(50)}) (${at(60)},${at(50)}) }
        wall id=h partition thickness 100 { (500,2500) (5500,2500) }
        door on w at ${10 + next(80)}% width 900 hinge ${t % 3 ? "left" : "right"} swing in
        door on h at ${20 + next(60)}% width 800 swing ${t % 5 ? "in" : "out"}
        ${times(12, () => `furniture chair at (${at(55)},${at(45)}) size ${100 * (1 + next(9))}x${100 * (1 + next(9))} rotate ${90 * next(4)}`)}`);
      const { elements, walls } = resolvePlan(src).ir!;
      const of = <T>(kind: string) => elements.filter((e) => e.kind === kind) as T[];
      const pieces = of<RFurniture>("furniture");
      const world = clearWorldOf(pieces, walls, of<RDoor>("door"), []);
      for (const f of pieces) {
        const rect = { ...f.at, ...f.size };
        for (const zone of ["front", "sides"] as const)
          for (const s of clearStrips(rect, f.rotate, zone, 700)) {
            const read = measureStripWithNext(s, world, f);
            expect(read, src).toEqual(clipped(s, world, f));
            if (read.by) met++;
          }
      }
    }
    expect(met).toBeGreaterThan(3000);
  }, 30_000);

  it("clips a crowd on one spot a fixed number of times, not once a piece", () => {
    const steps = (n: number): number => {
      const src = plan(times(n, () => `${sink} clear front 550\n${blocked}`));
      const { elements, walls } = resolvePlan(src).ir!;
      const pieces = elements.filter((e) => e.kind === "furniture") as RFurniture[];
      const tally = { steps: 0 };
      const world = { ...clearWorldOf(pieces, walls, [], []), tally };
      const [f] = pieces;
      const [strip] = clearStrips({ ...f!.at, ...f!.size }, f!.rotate, "front", 550);
      expect(measureStripWithNext(strip!, world, f!)).toMatchObject({ measured: 100, next: 100 });
      return tally.steps;
    };
    expect(steps(100)).toBe(steps(10));
  });
});

describe("a suggested fixture in a room with an outline of its own", () => {
  const bath = (fixtures: string, grid = ""): string =>
    plan(`${grid}
      wall exterior thickness 100 { (0,0) (2400,0) (2400,1200) (1600,1200) (1600,2000) (0,2000) close }
      room id=b polygon (0,0) (2400,0) (2400,1200) (1600,1200) (1600,2000) (0,2000) label "Bathroom" uses bath
      door at (2100,0) width 600 swing out
      ${fixtures}`);
  const basins =
    "furniture basin at (50,300) size 400x500 rotate 270\nfurniture basin at (550,1550) size 500x400 rotate 180";
  const hint = (src: string): string =>
    lintWithCoverage(src).diagnostics.find((d) => d.code === "W_ROOM_MISSING_DEFINING")!.hints![0]!;

  it.each(["", "grid 50", "grid 100"])("is moved along its wall when a basin refuses it, on `%s`", (grid) => {
    const src = bath(basins, grid);
    const stmt = /`(furniture shower at \(\d+,\d+\)[^`]*)`/.exec(hint(src))![1]!;
    const pasted = bath(`${basins}\n${stmt}`, grid);
    expect(compile(pasted).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const known = new Set(lintWithCoverage(src).diagnostics.map((d) => d.message));
    const after = lintWithCoverage(pasted).diagnostics;
    expect(after.filter((d) => !known.has(d.message))).toEqual([]);
    expect(after.map((d) => d.code)).not.toContain("W_ROOM_MISSING_DEFINING");
  });

  it("keeps a place another word has without moving", () => {
    // A bathtub could be slid clear of the basin; the shower stands where it was always offered.
    const src = plan(`grid 50
      wall exterior thickness 100 { (0,0) (1600,0) (1600,1800) (1000,1800) (1000,2400) (0,2400) close }
      room id=b polygon (0,0) (1600,0) (1600,1800) (1000,1800) (1000,2400) (0,2400) label "Bathroom" uses bath
      door at (1300,0) width 600 swing out
      furniture kitchen_sink at (950,100) size 600x600 rotate 90
      furniture basin at (850,1950) size 500x400 rotate 180`);
    const [d] = lintWithCoverage(src).diagnostics.filter((x) => /W_ROOM_(NO_FIXTURE|MISSING_DEFINING)/.test(x.code!));
    expect(d!.hints!.join()).toContain("`furniture shower at (50,750) size 900x900 rotate 270 in b`");
  });

  it("keeps the whole of a moved piece on its wall", () => {
    // The left edge of the lower leg starts at y 1300: a shower at (550,1000) would stand partly past it.
    const ring = "(0,0) (2200,0) (2200,1300) (1500,1300) (1500,3300) (0,3300)";
    const src = plan(`wall exterior thickness 100 { ${ring} close }
      room id=b polygon ${ring} label "Bathroom" uses bath
      furniture basin at (350,2250) size 500x400 rotate 180
      furniture wc at (1100,300) size 400x700 rotate 180`);
    expect(hint(src)).toContain("`furniture shower at (50,1000) size 900x900 rotate 270 in b`");
  });

  it("takes no position a rectangular room would have had", () => {
    const D = 6000;
    const ringed = (n: number): string => {
      const pieces: string[] = [];
      const put = (x: number, y: number, size: string, turn: number): void => {
        pieces.push(`furniture basin at (${x},${y}) size ${size} rotate ${turn}`);
      };
      const rooms = times(n, (i) => {
        const X = i * D;
        for (let o = 1800; o <= 3900; o += 300) {
          put(X + 1000, o, "450x300", 90);
          put(X + D - 1450, o, "450x300", 270);
        }
        for (let o = 100; o <= 5500; o += 300) {
          put(X + o, 1000, "300x450", 180);
          put(X + o, D - 1450, "300x450", 0);
        }
        return `room id=p${i} polygon (${X},0) (${X + D},0) (${X + D},${D}) (${X},${D}) label "Bath ${i}" uses bath`;
      });
      const X = n * D;
      put(X + 650, 1600, "500x400", 180);
      put(X + 1250, 100, "500x400", 0);
      return plan(`${rooms}
        room id=r at (${X},0) size 2100x2100 label "Bathroom" uses bath
        walls from rooms exterior 200 partition 100
        ${pieces.join("\n")}`);
    };
    const read = (n: number) => {
      const { diagnostics, coverage } = lintWithCoverage(ringed(n));
      const last = diagnostics.filter((d) => d.code === "W_ROOM_MISSING_DEFINING").at(-1)!;
      return { hint: last.hints![0]!, short: JSON.stringify(coverage).includes('"hint-budget"') };
    };
    const slid = "`furniture shower against r.left offset 800 size 900x900 in r`";
    expect(read(0).hint).toContain(slid);
    // One such room is measured whole: each position is paid for once.
    expect(read(1)).toEqual({ hint: read(0).hint, short: false });
    // Three run the polygon rooms' own count out, which the coverage report says; the last room keeps its hint.
    expect(read(3)).toEqual({ hint: read(0).hint, short: true });
  });

  it("offers no moved place that shuts the room at its door", () => {
    const src = plan(`wall exterior thickness 100 { (0,0) (1600,0) (1600,1300) (1200,1300) (1200,1700) (0,1700) close }
      room id=b polygon (0,0) (1600,0) (1600,1300) (1200,1300) (1200,1700) (0,1700) label "Bathroom" uses bath
      door at (1300,0) width 600 swing out
      furniture wc at (800,50) size 400x700`);
    expect(hint(src)).not.toMatch(/`furniture \w+ at \(/);
  });
});
