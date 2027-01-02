/**
 * One `lint()` run's total over the storeys of a plan (card RM9.151): the step-metered rules held each
 * storey to `MAX_EVAL_STEPS`, so ten storeys of 600 overlapping rooms spent ten budgets. The plan now
 * has a total as well (`MAX_LINT_PLAN_STEPS`, `src/lint/plan-steps.ts`), calibrated on the bare
 * tower. Past it the coverage report names the checks and storeys left unread.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { countAnalysisSteps, countAnalysisWithin } from "../src/analysis-steps.js";
import { chargeSteps, MAX_EVAL_STEPS } from "../src/expr.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { lint, lintWithCoverage } from "../src/index.js";
import { buildLintContext } from "../src/lint/context.js";
import { coverageLine, SKIP_WHY } from "../src/lint/coverage.js";
import { MAX_LINT_PLAN_STEPS } from "../src/lint/plan-steps.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { meterStorey } from "../src/lint/storey-steps.js";
import { roofsAbove } from "../src/lint/roofs-above.js";
import { faceWork } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { roomPastRoofMetered } from "../src/lint/rules/room-past-roof.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { rerollWithin, resetRerollCache } from "../src/reroll.js";
import { corpusFiles } from "./helpers/corpus.js";
import { sha256 } from "./helpers/digest.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { worldFor } from "./helpers/world.js";
import { ringed } from "./tables/room-past-roof-plans.js";
import { LOW_ATTIC, SECTION_ATTIC, STAIRS_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";
import { defect } from "./tables/stair-transfer-plans.js";

const levels = (n: number, body: (k: number) => string, before = ""): string =>
  `plan "P" {\n  units mm\n${before}${Array.from({ length: n }, (_, k) => `  level ${k} {\n${body(k)}\n  }`).join("\n")}\n}\n`;

/** The card's storey: two rows of `n` rooms, each over the next and meeting the other row. */
const rows = (n: number): string =>
  `    for i in 0..${n} { room at (i*10,0) size 3000x1000 }\n    for i in 0..${n} { room at (i*10,1000) size 3000x1000 }`;

/** The 24-storey tower of 200 flats a floor, as `test/drawing-budget.test.ts` builds it. */
const tower24 = (contents = ""): string =>
  levels(
    24,
    () =>
      "    for i in 0..20 {\n      for j in 0..10 {\n        flat(i * 4000, j * 5000, i * 10 + j)\n      }\n    }\n" +
      "    for i in 0..21 { column at (i * 4000 - 150, -2000) size 300x300 }",
    `  component flat(x, y, n) {
    room at (x, y) size 4000x5000 label "Flat {n}"
    wall interior thickness 100 { (x, y) (x + 4000, y) }
    door at (x + 2000, y) width 900${contents}
  }\n`,
  );

/** A ten-storey apartment building: four flats and a stair and lift core on each floor. */
const flats10 = (): string =>
  levels(
    10,
    (k) => `    place flat() as a at (0,0)
    place flat() as b at (0,8000)
    place flat() as c at (24000,0) mirror x
    place flat() as d at (24000,8000) mirror x
    room id=core at (10000,0) size 4000x16000 label "Landing" uses circulation
    wall id=n exterior thickness 300 { (10000,0) (14000,0) }
    wall id=s exterior thickness 300 { (10000,16000) (14000,16000) }
    ${k === 0 ? "door at (12000,0) width 1200" : "window at (12000,0) width 1200"}
    stair id=st at (10400,8000) size 1200x4000 dir up
    elevator id=lift at (12200,9000) size 1500x1500`,
    `  component flat() {
    room id=living at (0,0) size 4000x8000 label "Kitchen / Living" uses kitchen living
    room id=bed1 at (4000,0) size 6000x3600 label "Master Bedroom"
    room id=hall at (4000,3600) size 6000x1400 label "Hall"
    room id=bath at (4000,5000) size 2400x3000 label "Bathroom"
    room id=bed2 at (6400,5000) size 3600x3000 label "Bedroom 2"
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=w1 partition thickness 100 { (4000,0) (4000,3600) (10000,3600) }
    wall id=w2 partition thickness 100 { (4000,8000) (4000,5000) (10000,5000) }
    wall id=w3 partition thickness 100 { (6400,5000) (6400,8000) }
    door at (10000,4300) width 900
    door at (5000,3600) width 900
    door at (5000,5000) width 650
    door at (8000,5000) width 900
    window at (2000,0) width 2000
    window at (7000,0) width 2400
    furniture bed at (4400,150) size 1800x2100
    furniture wc at (5600,7150) size 400x700
    furniture table at (800,5800) size 1300x800
  }\n`,
  );

interface Run {
  spent: number;
  stopped: string[];
  found: Diagnostic[];
}

/** Every rule over every storey, the plan's total starting at `left`: what it spent, the rules it stopped, and
 *  what they reported. It pauses after each storey, for a caller that lets the event loop turn there. */
function* storeyByStorey(src: string, world: World = NULL_WORLD, left = MAX_LINT_PLAN_STEPS): Generator<void, Run> {
  const { ir, levels: storeys, plan } = resolvePlan(src, { world });
  const read = lintStoreys(ir!, storeys, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove });
  const total = read[0]!.building?.planSteps;
  if (!total) return { spent: 0, stopped: [], found: [] };
  total.left = left;
  const stopped = new Set<string>();
  const found: Diagnostic[] = [];
  for (const s of read) {
    let rule = "";
    const ctx = buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building, (reason) => {
      if (reason === "plan-budget") stopped.add(rule);
    });
    for (const r of LINT_RULES) {
      rule = r.name;
      found.push(...r.check(ctx));
    }
    yield;
  }
  return { spent: left - total.left, stopped: [...stopped], found };
}

/** {@link storeyByStorey} in one go. */
function run(...args: Parameters<typeof storeyByStorey>): Run {
  const storeys = storeyByStorey(...args);
  let step = storeys.next();
  while (!step.done) step = storeys.next();
  return step.value;
}

/** {@link storeyByStorey} with a turn of the event loop between storeys: for a plan that runs tens of seconds. */
async function runYielding(...args: Parameters<typeof storeyByStorey>): Promise<Run> {
  await settleWorkerRpc();
  const storeys = storeyByStorey(...args);
  let step = storeys.next();
  while (!step.done) {
    await yieldToEventLoop();
    step = storeys.next();
  }
  return step.value;
}

describe("the plan's total of lint steps", () => {
  it("is ten times the bare reference tower, rounded up to thousands, and at least a storey's meter", () => {
    const { spent } = run(tower24());
    // 1,604,016 when measured (1,554,648 before the index's columns were charged, card RM9.183).
    expect(MAX_LINT_PLAN_STEPS).toBeGreaterThanOrEqual(10 * spent);
    expect(MAX_LINT_PLAN_STEPS).toBeLessThan(10 * spent + 1000);
    expect(MAX_LINT_PLAN_STEPS).toBeGreaterThanOrEqual(MAX_EVAL_STEPS);
  }, 60_000);

  it("still finishes all 24 storeys with a bed, dining table and two chairs in each of the 4800 flats", async () => {
    const { spent, stopped, found } = await runYielding(
      tower24(`
    furniture bed at (x+150, y+2400) size 1300x2000
    furniture dining_table at (x+2250, y+2500) size 1400x800
    furniture chair at (x+2600, y+1900) size 450x450
    furniture chair at (x+2600, y+3450) size 450x450 rotate 180`),
    );
    // The furnished plan spent 6,260,016 before the seat checks were counted.
    // Each dining symbol supplies its own seats. Both seat rules must finish on the last floor too.
    expect(found.filter((d) => d.code === "W_SEAT_DRAWN_TWICE")).toHaveLength(24 * 200 * 2);
    expect(spent).toBeGreaterThan(6_260_016);
    expect(spent).toBeLessThan(MAX_LINT_PLAN_STEPS);
    expect(stopped).toEqual([]);
  }, 120_000);

  it("is far from every plan of the corpus", async () => {
    await settleWorkerRpc();
    // `examples/showcase/library-pavilion.arch` spent 13,988 with the seat rules sharing room lookups.
    let most = 0;
    for (const f of corpusFiles()) {
      most = Math.max(most, run(readFileSync(f, "utf8"), worldFor(dirname(f))).spent);
      await yieldToEventLoop();
    }
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThan(MAX_LINT_PLAN_STEPS / 1000);
  }, 120_000);

  it("exists only on a plan of two storeys or more", () => {
    const of = (src: string) => {
      const { ir, levels: storeys } = resolvePlan(src);
      return lintStoreys(ir!, storeys, DEFAULT_RULESET.tolMm).map((s) => s.building?.planSteps);
    };
    expect(of('plan "P" {\n  units mm\n  room at (0,0) size 3000x3000\n}\n')).toEqual([undefined]);
    expect(of(levels(1, () => "    room at (0,0) size 3000x3000"))).toEqual([undefined]);
    const two = of(levels(2, () => "    room at (0,0) size 3000x3000"));
    expect(two[0]).toEqual({ left: MAX_LINT_PLAN_STEPS });
    expect(two[1]).toBe(two[0]);
  });
});

describe("the card's plan: ten storeys of two rows of 300 rooms", () => {
  it("returns within the total, keeps what it found, and says what it did not read", () => {
    const { value, steps } = countAnalysisSteps(() => lintWithCoverage(levels(10, () => rows(300))));
    const open = value.diagnostics.filter((d) => d.code === "W_BOUNDARY_NO_WALL");
    // Three storeys each stop at their own meter, as they did; the fourth stops on what is left (1,041,000 steps).
    const at = (k: number): number => open.filter((d) => d.level === k).length;
    expect(at(0)).toBeGreaterThan(30_000);
    expect([at(1), at(2)]).toEqual([at(0), at(0)]);
    expect(at(3)).toBeLessThan(at(0));
    expect(open.length).toBe(3 * at(0) + at(3));
    // Every other rule still judges every storey.
    const small = value.diagnostics.filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(small.length).toBe(6000);
    // The rules' steps, and the room labels lint's own drawing moved, which have caps of their own: ten
    // storeys spent 55,816,830 before.
    expect(steps).toBeGreaterThan(MAX_LINT_PLAN_STEPS);
    expect(steps).toBeLessThan(MAX_LINT_PLAN_STEPS + 7_000_000);
    const enclosure = value.coverage!.families.find((f) => f.family === "enclosure")!;
    expect(enclosure.status).toBe("partial");
    expect(enclosure.skipped).toEqual([
      {
        reason: "enclosure-budget",
        why: "too many rooms meeting one another to compare every shared boundary",
        cap: "room-pairs",
        levels: [0, 1, 2],
      },
      {
        reason: "plan-budget",
        why: SKIP_WHY["plan-budget"],
        codes: ["W_BOUNDARY_NO_WALL"],
        levels: [3, 4, 5, 6, 7, 8, 9],
      },
    ]);
    expect(coverageLine(value.coverage!)).toContain(
      `enclosure checks W_BOUNDARY_NO_WALL on levels 3, 4, 5, 6, 7, 8 and 9 (${SKIP_WHY["plan-budget"]})`,
    );
  }, 60_000);
});

describe("a ten-storey apartment building", () => {
  it("has every diagnostic main gave it before the total, hints and fixes apart byte for byte", () => {
    const { diagnostics, coverage } = lintWithCoverage(flats10());
    // The stair is `dir up` on the tenth storey too, with none above: `W_STAIR_DIR_MISMATCH` since RM9.568.
    const top = diagnostics.filter((d) => d.code === "W_STAIR_DIR_MISMATCH");
    expect(top.map((d) => d.level)).toEqual([9]);
    const before = diagnostics.filter((d) => d.code !== "W_STAIR_DIR_MISMATCH");
    // RM9.347 adds four beds per storey. No previous report was displaced.
    expect(before.filter((d) => d.code === "W_BED_HEAD_AT_WINDOW")).toHaveLength(40);
    // RM9.936 (RM-D487, was 491): six rooms a storey whose window looks into the next flat are now reported.
    expect(before).toHaveLength(551);
    // SHA-256 of the others with their hints and fixes taken out (RM9.936, RM-D487, was 2585f5c1, and RM9.909: the open boundaries measure to the end faces).
    const bare = JSON.stringify(before, (key, value) => (/^(hints|fix|fixes)$/.test(key) ? undefined : value));
    expect(sha256(bare)).toBe("26181b4b247394cffd310bd4a033d1d59fab8decadc4b0723df8e9c887138ca6");
    // And whole (the same two, was 3e2a5a25).
    // RM9.905 (was db7bf517): W_HABITABLE_NO_WINDOW hint and JSON fix only.
    expect(sha256(JSON.stringify(before))).toBe("4e2058785c57a5094d1df44f905ca6b2719b97e57a63131b209f044e4fce468d");
    expect(JSON.stringify(coverage)).not.toContain("plan-budget");
  }, 30_000);
});

describe("every rule that draws on the total says so when it is spent", () => {
  const files = [
    "examples/showcase/ferry-terminal.arch",
    "examples/hillside-villa.arch",
    "test/fixtures/roof-planes/measured-living-room.arch",
  ];
  const roofs = levels(
    2,
    () => `    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room at (0,0) size 9000x7000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 400 wall main rise up pitch 37 eaves 1250`,
  );

  const columns = levels(
    2,
    () => `    furniture kitchen_sink at (2000,100) size 800x600 clear front 600
    column at (2250,1000) size 300x300`,
  );

  it("files plan-budget from each of them, and none with the total whole", () => {
    const plans: [string, World][] = [
      ...files.map((f): [string, World] => [readFileSync(f, "utf8"), worldFor(dirname(f))]),
      [defect, NULL_WORLD],
      [roofs, NULL_WORLD],
      [flats10(), NULL_WORLD],
      [LOW_ATTIC, NULL_WORLD],
      [STAIRS_ATTIC, NULL_WORLD],
      [columns, NULL_WORLD],
    ];
    const stopped = new Set<string>();
    for (const [src, world] of plans) {
      expect(run(src, world).stopped).toEqual([]);
      const spent = run(src, world, 0);
      expect(spent.spent).toBe(0);
      // A total the storeys share is no error of the plan.
      expect(spent.found.filter((d) => d.severity === "error")).toEqual([]);
      for (const r of spent.stopped) stopped.add(r);
    }
    expect([...stopped].sort()).toEqual([
      "boundary-no-wall",
      "doorway-blocked",
      "exterior-ring-open",
      "floor-unassigned",
      "furn-clear-declared",
      "furn-clearance",
      "furniture-wall-collision",
      "habitable-no-window", // RM9.936 (RM-D487): it reads which room a window looks into
      "opening-head-slope",
      "outdoor-overlaps-room",
      "path-too-narrow",
      "roof-conflict",
      "room-past-roof",
      "stair-no-transfer",
      "stair-under-roof",
      "wc-side-clearance",
    ]);
  }, 30_000);
});

/** The storeys of `src`, 2 and 3, as 12 and 13 over four storeys that spend the plan's total. */
const overRows = (src: string): string => {
  const body = src
    .slice(src.indexOf("  level 2 "))
    .replace("  level 2 ", "  level 12 ")
    .replace("  level 3 ", "  level 13 ");
  return levels(4, () => rows(300)).replace(/\n}\n$/, () => `\n${body}`);
};

describe("storeys above the ones that spent the total", () => {
  // Both cases need the same first reading. Keep it lazy so either can run alone.
  const atticPlan = overRows(LOW_ATTIC);
  let initial: ReturnType<typeof lintWithCoverage> | undefined;
  const firstReading = () => (initial ??= lintWithCoverage(atticPlan));

  it("call no exterior ring open that the roof below may close", () => {
    for (const attic of [LOW_ATTIC, SECTION_ATTIC, STAIRS_ATTIC, WING_ATTIC]) {
      expect(run(attic, NULL_WORLD, 0).stopped).toContain("exterior-ring-open");
      for (const left of [0, 1, 5, 20, 60, 200, MAX_LINT_PLAN_STEPS])
        expect(run(attic, NULL_WORLD, left).found.filter((d) => d.code === "W_EXTERIOR_RING_OPEN")).toEqual([]);
    }
    const first = firstReading();
    expect(first.diagnostics.filter((d) => d.code === "W_EXTERIOR_RING_OPEN")).toEqual([]);
    expect(first.diagnostics.some((d) => d.level === 13)).toBe(true);
    const cut = first.coverage!.families.flatMap((f) => f.skipped ?? []).filter((s) => s.reason === "plan-budget");
    expect(cut.flatMap((s) => s.codes!)).toContain("W_BOUNDARY_NO_WALL");
  }, 30_000);

  it("preserve the same diagnostics and coverage after another ruleset reads the resolved plan", async () => {
    await settleWorkerRpc();
    const first = firstReading();
    await yieldToEventLoop();
    lint(atticPlan, { profile: "accessibility-advisory" });
    await yieldToEventLoop();
    const again = lintWithCoverage(atticPlan);
    expect(again.diagnostics).toEqual(first.diagnostics);
    expect(again.coverage).toEqual(first.coverage);
  }, 60_000);

  it("still call one open where no roof can reach, and still judge the floor there", () => {
    // Storey 1 has written heights below it and no roof anywhere; its shell is open, and so is half its floor.
    const src = `plan "P" {
  units mm
  level 0 height 2600 {
    room at (0,0) size 9000x7000
  }
  level 1 height 2600 {
    wall id=u exterior thickness 200 { (9000,0) (0,0) (0,7000) (9000,7000) }
    room at (0,0) size 9000x7000
  }
  level 2 height 2600 {
    wall id=c exterior thickness 200 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room at (0,0) size 4000x7000
    door at (2000,0) width 900
  }
}
`;
    const codes = (left: number) =>
      run(src, NULL_WORLD, left)
        .found.map((d) => d.code)
        .filter((c) => c === "W_EXTERIOR_RING_OPEN" || c === "W_FLOOR_UNASSIGNED");
    expect(codes(MAX_LINT_PLAN_STEPS)).toEqual(["W_EXTERIOR_RING_OPEN", "W_FLOOR_UNASSIGNED"]);
    expect(codes(0)).toEqual(["W_EXTERIOR_RING_OPEN", "W_FLOOR_UNASSIGNED"]);
    expect(run(src, NULL_WORLD, 0).stopped).not.toContain("room-past-roof");
  });

  it("keep no walled faces read without the roofs for a later run", () => {
    const { ir, levels: storeys, plan } = resolvePlan(LOW_ATTIC);
    const work = (left: number) => {
      const { building } = lintStoreys(ir!, storeys, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove })[0]!;
      building!.planSteps!.left = left;
      // The lower storey's walls close, so it has faces; its context is handed the attic's roofs.
      const roofs = lintStoreys(ir!, storeys, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove })[1]!.building!;
      roofs.planSteps!.left = left;
      return buildLintContext(storeys[0]!.ir, DEFAULT_RULESET, LINT_RULES, { ...building!, roofs: roofs.roofs! });
    };
    const cut = work(0);
    const short = faceWork(cut);
    expect(short).not.toBeNull();
    // One reading a context, and none of it left for a context that knows the roofs, or the other way round.
    expect(faceWork(cut)).toBe(short);
    const whole = faceWork(work(MAX_LINT_PLAN_STEPS));
    expect(whole).not.toBe(short);
    expect(faceWork(work(MAX_LINT_PLAN_STEPS))).toBe(whole);
    expect(faceWork(work(0))).not.toBe(whole);
  });

  it("does not reuse a face reading when only the wing pass ran out of steps", () => {
    const { ir, levels, plan } = resolvePlan(WING_ATTIC);
    const work = (cut: boolean) => {
      const [ground, attic] = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove });
      const building = attic!.building!;
      const roofs = building.roofs!();
      if (!roofs || typeof roofs === "string") throw new Error("missing roof record");
      if (cut) building.planSteps!.left = 0;
      const ctx = buildLintContext(ground!.ir, DEFAULT_RULESET, LINT_RULES, building);
      const held = faceWork(ctx);
      expect(roofs.floor().stop).toBe(cut ? "plan-budget" : undefined);
      expect(faceWork(ctx)).toBe(held);
      return held;
    };
    const whole = work(false);
    expect(whole).not.toBeNull();
    expect(work(true)).not.toBe(whole);
    expect(work(false)).toBe(whole);
  });

  it("offer no fix whose check the total has no room for, and keep its warning", () => {
    const src = ringed("at (0,0) size 9000x7000");
    const past = (left: number) => {
      const { ir, levels: storeys, plan } = resolvePlan(src);
      const { building } = lintStoreys(ir!, storeys, DEFAULT_RULESET.tolMm, { plan, roofs: roofsAbove })[1]!;
      const skips: string[] = [];
      const ctx = buildLintContext(storeys[1]!.ir, DEFAULT_RULESET, LINT_RULES, building, (r) => skips.push(r));
      // The roofs are read already; `left` is for the rooms and for the fixes' check.
      building!.roofs!();
      building!.planSteps!.left = left;
      const found = roomPastRoofMetered(ctx, 0);
      return { fixes: found.map((d) => d.fixes?.length ?? 0), skips, spent: left - building!.planSteps!.left };
    };
    const { spent, fixes } = past(MAX_LINT_PLAN_STEPS);
    expect(fixes).toEqual([1]);
    expect(past(spent)).toEqual({ fixes: [1], skips: [], spent });
    expect(past(spent - 1)).toMatchObject({ fixes: [0], skips: [] });
  });
});

/** Six storeys: on 2 to 5 the stair rule asks for more than a storey's steps in one charge and is refused; 6 has two
 *  bedrooms with no wall between them. */
const refusedTower = (): string => {
  const shell = "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }";
  const x = (k: number) => (k % 2 ? 1000 : 2500);
  const hall = 'room id=h at (100,100) size 7800x7800 label "Landing" uses hall';
  const mid = (k: number) => `level ${k} { ${shell}
    ${hall}
    pins()
    stair id=s${k - 1} at (${x(k - 1)},3000) size 1000x3000 dir down
    void id=v at (${x(k - 1)},3000) size 1000x3000
    stair id=s${k} at (${x(k)},3000) size 1000x3000 dir up
  }`;
  return `plan "Tower" {
  units mm
  component pins() { for i in 0..135 { wall partition thickness 1 { (4000+i*15,300+i*10) (4000+i*15,3000+i*10) } } }
  level 1 { ${shell}
    ${hall}
    door at (6000,8000) width 1000 wall w
    stair id=s1 at (1000,3000) size 1000x3000 dir up
  }
  ${[2, 3, 4, 5].map(mid).join("\n  ")}
  level 6 { ${shell}
    void id=v at (${x(5)},3000) size 1000x3000
    stair id=s5 at (${x(5)},3000) size 1000x3000 dir down
    room id=a at (100,100) size 3900x7800 label "A" uses bedroom
    room id=b at (4000,100) size 3900x7800 label "B" uses bedroom
  }
}
`;
};

describe("reroll()'s stop at the first note past its room (RM9.181)", () => {
  // Keep one unbounded control across the three limits and the final re-read.
  // Each limit gets its own test so time spent on earlier runs cannot time out a later one.
  const tower = levels(6, () => rows(300));
  const count = () => countAnalysisSteps(() => lint(tower));
  let control: ReturnType<typeof count> | undefined;
  const original = () => (control ??= count());

  const checkLimit = async (limit: number) => {
    const whole = original();
    await yieldToEventLoop();
    const run = countAnalysisWithin(limit, () => lint(tower));
    expect(run.stopped).toBe(limit < whole.steps);
    expect(run.steps).toBeLessThanOrEqual(limit + MAX_EVAL_STEPS);
  };

  it("unwinds lint at the storey's meter", async () => {
    await settleWorkerRpc();
    await checkLimit(MAX_EVAL_STEPS / 2);
  }, 60_000);

  it("unwinds lint at the plan's total", () => checkLimit(MAX_LINT_PLAN_STEPS - 1), 30_000);

  it("runs the whole lint with exactly its counted steps", () => checkLimit(original().steps), 30_000);

  it("leaves the next unbounded lint's diagnostics and step count unchanged after a stop", async () => {
    await settleWorkerRpc();
    const whole = original();
    await yieldToEventLoop();
    // Exercise the unwind here too, even when this case runs alone or after the exact-limit run.
    const run = countAnalysisWithin(MAX_EVAL_STEPS / 2, () => lint(tower));
    expect(run.stopped).toBe(true);
    await yieldToEventLoop();
    expect(count()).toEqual(whole);
  }, 60_000);

  it("proves a loop on a plan past the total, and one step less of room stops in its lint()", async () => {
    await settleWorkerRpc();
    // The lowest storey also has one run of three columns, the one candidate.
    const run = [0, 1, 2].map((i) => `\n    column at (${i * 400}, -5000) size 100x100`).join("");
    const src = levels(4, (k) => `${rows(300)}${k === 0 ? run : ""}`);
    const fresh = (limit: number) => {
      resetRerollCache();
      return rerollWithin(src, {}, limit);
    };
    const whole = fresh(Number.POSITIVE_INFINITY);
    expect(whole).toMatchObject({ complete: true, proofs: 1 });
    expect(whole.suggestions).toHaveLength(1);
    await yieldToEventLoop();
    expect(fresh(whole.steps - 1)).toMatchObject({ suggestions: [], proofs: 0, complete: false, stoppedAt: "lint" });
    await yieldToEventLoop();
    // The stop leaves nothing behind: with the room, the whole answer.
    expect(rerollWithin(src, {}, whole.steps)).toEqual(whole);
  }, 120_000);
});

describe("work a meter refused", () => {
  it("is not paid by the plan: four storeys refused a grid leave the rest of the building judged", () => {
    const { diagnostics, coverage } = lintWithCoverage(refusedTower());
    expect(diagnostics.filter((d) => d.code === "W_BOUNDARY_NO_WALL").map((d) => d.level)).toEqual([6]);
    const skips = coverage!.families.flatMap((f) => f.skipped ?? []);
    expect(skips.find((s) => s.reason === "stair-budget")?.levels).toEqual([2, 3, 4, 5]);
    expect(skips.some((s) => s.reason === "plan-budget")).toBe(false);
  }, 30_000);
});

describe("which count stops a rule", () => {
  const spend = (n: number) => () => {
    for (let i = 0; i < n; i++) chargeSteps(1);
    return "done";
  };

  it("the plan's total when it has less left than the storey's meter, exact to the step", () => {
    const plan = { left: 100 };
    expect(meterStorey(plan, 0, spend(60))).toEqual({ value: "done", spent: 60 });
    expect(meterStorey(plan, 0, spend(40))).toEqual({ value: "done", spent: 40 });
    expect(plan.left).toBe(0);
    expect(meterStorey(plan, 0, spend(0))).toEqual({ value: "done", spent: 0 });
    const over = { left: 100 };
    const seen = countAnalysisSteps(() => meterStorey(over, 0, spend(101)));
    expect(seen).toEqual({ value: { stop: "plan-budget", spent: 100 }, steps: 100 });
    expect(over.left).toBe(0);
  });

  it("only what ran before a large charge is paid, and a charge past the storey's meter is the storey's", () => {
    const large = (n: number) => () => {
      chargeSteps(30);
      chargeSteps(n);
    };
    const plan = { left: 100 };
    expect(meterStorey(plan, 0, large(71)).stop).toBe("plan-budget");
    expect(plan.left).toBe(70);
    expect(meterStorey(plan, 0, large(MAX_EVAL_STEPS)).stop).toBe("budget");
    expect(plan.left).toBe(40);
    expect(meterStorey(plan, 0, large(10)).stop).toBeUndefined();
    expect(plan.left).toBe(0);
    // The analysis tally keeps counting a stopped run as all it had left (`reroll()` charges by it).
    const whole = { left: MAX_LINT_PLAN_STEPS };
    expect(countAnalysisSteps(() => meterStorey(whole, 0, large(MAX_EVAL_STEPS))).steps).toBe(MAX_EVAL_STEPS);
    expect(whole.left).toBe(MAX_LINT_PLAN_STEPS - 30);
  });

  it("the storey's meter when both have the same left, or there is no total", () => {
    expect(meterStorey({ left: 10 }, MAX_EVAL_STEPS - 10, spend(11))).toEqual({ stop: "budget", spent: 10 });
    expect(meterStorey(undefined, MAX_EVAL_STEPS - 10, spend(11))).toEqual({ stop: "budget", spent: 10 });
  });

  it("an allowance refuses what does not fit, takes nothing for it, and goes on", () => {
    const plan = { left: 100 };
    const a = storeyAllowance(plan);
    expect([a.take(60), a.take(41), a.take(40), a.take(MAX_EVAL_STEPS)]).toEqual([true, false, true, false]);
    expect([...a.refused]).toEqual(["plan-budget", "budget"]);
    expect(plan.left).toBe(0);
    expect([...storeyAllowance(undefined).refused]).toEqual([]);
  });
});
