/**
 * The work-count golden (engineering-health EH1.6): per plan, the evaluator's steps, the drawing
 * budget's units and the resolved elements, the work counters of one `lint()` run (EH2.10) and of one drawing (EH2.14), as COUNTS. The budgets (`MAX_EVAL_STEPS`,
 * `MAX_DRAW_UNITS`) sit hundreds of times above every shipped plan, so an algorithmic regression of
 * several hundred times still passes them, and the bench job is time and noise. This table pins the
 * corpus's real work instead.
 *
 * Per row, each count may move by at most `max(recorded × _tolerance, _floor)` either way; the corpus
 * totals by at most `recorded × _totalTolerance`, so a creep just under the row tolerance on every
 * row still fails. A rise past the bound is an algorithmic regression; a drop past it is just as red,
 * because a silent drop can hide a pass that stopped running. A drop inside it is reported, not
 * failed. Every row must be a clean resolution with work in it. A legitimate move is explained and
 * the table re-taken with `npx tsx test/work-counts-gen.ts "<why>"`, never by hand
 * (`docs/testing.md` §3). The measurement is `test/helpers/work-counts.ts`, shared with the generator.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, describeLevel, resolvePlan } from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { stairUnderRoofFacts } from "../src/analyze/stair-headroom.js";
import { reduceRing, ringKey, symmetryFacts } from "../src/analyze/symmetry.js";
import { syntaxFacts } from "../src/analyze/syntax.js";
import { describeForLevel } from "../src/describe-full.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { runArch } from "./helpers/cli.js";
import { THREE_STAIRS } from "./tables/stair-under-roof-plans.js";
import { compileWork } from "./helpers/compile-work.js";
import {
  rowProblems,
  TABLE,
  type WorkCounts,
  type WorkCountsTable,
  workCountPlans,
  workCounts,
} from "./helpers/work-counts.js";

const table = JSON.parse(readFileSync(TABLE, "utf8")) as WorkCountsTable;
const plans = workCountPlans();
const RETAKE = 'with its reason: npx tsx test/work-counts-gen.ts "<why>"';

const COUNTS: readonly (keyof WorkCounts)[] = [
  "steps",
  "drawUnits",
  "elements",
  "leafDoorPairs",
  "boundaryRunTests",
  "navCells",
  "tableSeatTests",
  "stairVoidTests",
  "seatWallTests",
  "hobLandingTests",
  "inLineRunTests",
  "joinerySplitTests",
  "joineryClassifyReads",
  "joineryWindingReads",
  "openingTagTests",
  "labelRelocations",
  "labelChainReads",
];

/** Holds `actual` within `recorded ± slack`; a drop inside the slack is only reported. */
function within(name: string, count: string, actual: number, recorded: number, slack: number): void {
  expect(
    actual,
    `${name}: ${count} rose from ${recorded} to ${actual}, past ±${slack}: an algorithmic change to explain, then re-take the table ${RETAKE}`,
  ).toBeLessThanOrEqual(recorded + slack);
  expect(
    actual,
    `${name}: ${count} fell from ${recorded} to ${actual}, past ±${slack} (a pass may have stopped running): explain it, then re-take the table ${RETAKE}`,
  ).toBeGreaterThanOrEqual(recorded - slack);
  if (actual < recorded) console.info(`work-counts: ${name} ${count} fell from ${recorded} to ${actual}`);
}

suite("the table is the corpus", () => {
  it("has a header with a reason, the tolerances and the floor", () => {
    expect(table._reason.trim().length).toBeGreaterThan(0);
    expect(table._tolerance).toBe(0.1);
    expect(table._totalTolerance).toBe(0.03);
    expect(table._floor).toBe(8);
  });

  it("every plan has a row, and every row a plan", () => {
    const keys = new Set(plans.map((p) => p.key));
    const missing = [...keys].filter((k) => !(k in table.rows));
    const stale = Object.keys(table.rows).filter((k) => !keys.has(k));
    expect(missing, `plans with no row: add the row ${RETAKE}`).toEqual([]);
    expect(stale, `rows with no plan (stale): re-take the table ${RETAKE}`).toEqual([]);
    // Not vacuous: every example and the three bench plans.
    expect(plans.length).toBeGreaterThan(30);
  });
});

suite("no plan's work moved past its bound", () => {
  const measured = new Map<string, WorkCounts>();
  for (const p of plans) {
    it(p.key, () => {
      const row = table.rows[p.key];
      expect(row, `${p.key} has no row: add it ${RETAKE}`).toBeDefined();
      const m = workCounts(p.src, p.world);
      expect(rowProblems(m), `${p.key} cannot be a row`).toEqual([]);
      measured.set(p.key, m.counts);
      for (const c of COUNTS)
        within(p.key, c, m.counts[c], row![c], Math.max(row![c] * table._tolerance, table._floor));
    }, 60_000);
  }

  it("nor did the corpus totals", () => {
    for (const p of plans) if (!measured.has(p.key)) measured.set(p.key, workCounts(p.src, p.world).counts);
    for (const c of COUNTS) {
      const actual = [...measured.values()].reduce((n, w) => n + w[c], 0);
      const recorded = Object.values(table.rows).reduce((n, w) => n + w[c], 0);
      expect(recorded).toBeGreaterThan(0);
      within("the corpus total", c, actual, recorded, recorded * table._totalTolerance);
    }
  }, 120_000);
});

suite("the joinery's split scan stays below all pairs, and linear where nothing meets", () => {
  // N straight walls meeting at one junction (a star): every band reaches the centre, so the scan
  // is inherently quadratic there, but the grid index must still hand it fewer pairs than every
  // pair of the universe's 4N band edges, C(4N, 2) = 8N² - 2N. Measured 4,715 at N = 32 (about
  // 4.6 N²; 4,627 before the scan's query grew by SNAP_MM, RM8.1d); the bound 5 N² = 5,120 sits
  // under the all-pairs 8,128, so a scan that slips back to testing every pair turns this red.
  // Counts, never time.
  it("N walls at one junction: joinerySplitTests <= 5 N²", () => {
    const n = 32;
    const lines = ['plan "Star" {', "  units mm"];
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n;
      const x = Math.round(5000 * Math.cos(a));
      const y = Math.round(5000 * Math.sin(a));
      lines.push(`  wall partition thickness 100 { (0,0) (${x},${y}) }`);
    }
    lines.push("}");
    const work = compileWork(lines.join("\n"));
    expect(work.joinerySplitTests, "the scan measured nothing").toBeGreaterThan(0);
    expect(work.joinerySplitTests).toBeLessThanOrEqual(5 * n * n);
    expect(5 * n * n).toBeLessThan(8 * n * n - 2 * n);
  });

  // N parallel walls that touch nothing: no edge meets another wall's, so an effective index hands
  // the scan a linear number of pairs, not merely fewer than all of them. Measured 2,162 at N = 64
  // (about 34 N); the bound 50 N = 3,200 leaves headroom and sits far under the all-pairs
  // C(4N, 2) = 32,640.
  it("N parallel walls apart: joinerySplitTests <= 50 N", () => {
    const n = 64;
    const lines = ['plan "Rows" {', "  units mm"];
    for (let k = 0; k < n; k++) lines.push(`  wall partition thickness 100 { (0,${k * 1000}) (5000,${k * 1000}) }`);
    lines.push("}");
    const work = compileWork(lines.join("\n"));
    expect(work.joinerySplitTests, "the scan measured nothing").toBeGreaterThan(0);
    expect(work.joinerySplitTests).toBeLessThanOrEqual(50 * n);
  });

  // The scan's worst ordinary case since its query box grew by SNAP_MM (RM8.1d): an N x N grid of
  // short walls butting end to end, every cap on a cell line (1000 mm cells), so each query also
  // reaches the neighbouring cells' edges. That is a constant factor per wall, not a power: measured
  // 23,309 at N = 20 (400 walls, 1,600 band edges; 5,420 before the growth), and the bound
  // 100 per wall = 40,000 sits two orders under the all-pairs C(1600, 2) = 1,279,200, so a scan that
  // turns quadratic on aligned geometry turns this red.
  it("an N x N grid of butting walls on cell lines: joinerySplitTests <= 100 N²", () => {
    const n = 20;
    const lines = ['plan "Grid" {', "  units mm"];
    for (let k = n - 1; k >= 0; k--)
      for (let m = n - 1; m >= 0; m--)
        lines.push(
          `  wall partition thickness 100 { (${m * 1000 + 50},${k * 1000 + 50}) (${m * 1000 + 950},${k * 1000 + 50}) }`,
        );
    lines.push("}");
    const work = compileWork(lines.join("\n"));
    expect(work.joinerySplitTests, "the scan measured nothing").toBeGreaterThan(0);
    expect(work.joinerySplitTests).toBeLessThanOrEqual(100 * n * n);
    expect(100 * n * n).toBeLessThan((4 * n * n * (4 * n * n - 1)) / 2);
  });
});

suite("the joinery's classification reads stay local (card RM9.123)", () => {
  /** N = 16 zig-zag walls of 16 points, a millimetre apart and 100 mm thick, at `o` on both axes. */
  const pile = (o: number): string => {
    const lines = ['plan "Pile" {', "  units mm"];
    for (let k = 0; k < 16; k++) {
      const points = Array.from({ length: 16 }, (_, i) => `(${o + i},${o + k + (i % 2)})`);
      lines.push(`  wall partition thickness 100 { ${points.join(" ")} }`);
    }
    lines.push("}");
    return lines.join("\n");
  };

  // Every band covers every other (the shape that took 150 s at 200 walls of 50 points): every group's
  // midpoint sits in a cell holding all 16 walls' band edges. The full scan read every one of them for
  // every group, 507,904 reads; the classification measured 105,106 (the first group's scan of a crowded
  // cell, one read per entry to build the cell's reader, then for each later group its fine query, the
  // edges the query hands over and again the ones it measures), so the bound 120,000 turns red on a slip
  // back to the full scan, on a reader rebuilt for every group (610,962) and on a fine query that
  // measures every edge it is handed (177,268). Its probes walked 279,732 walls and edges (393,492 when
  // every near wall was wound, before the box test that skips a band which cannot hold the probe); the
  // bound 320,000 holds that test. Counts, never time.
  it("N overlapping zig-zags: joineryClassifyReads <= 120,000 and joineryWindingReads <= 320,000 at N = 16", () => {
    // Drawn whole, so the bounds read real counts: a refused drawing counts nothing (`src/draw-meter.ts`).
    expect(compile(pile(0), { noCache: true }).diagnostics.map((d) => d.code)).not.toContain("E_DRAWING_LIMIT");
    const work = compileWork(pile(0));
    expect(work.joineryClassifyReads, "the classification read nothing").toBeGreaterThan(0);
    expect(work.joineryWindingReads, "no probe was wound").toBeGreaterThan(0);
    expect(work.joineryClassifyReads).toBeLessThanOrEqual(120_000);
    expect(work.joineryWindingReads).toBeLessThanOrEqual(320_000);
  });

  // The same pile 10 km and 32.9 km off the origin, inside `MODEL_RANGE_MM`. A prune is proven with a
  // rounding allowance of a few ulps of the coordinates, never a fixed fraction of them, so the reads do
  // not grow with the distance: measured 102,267 and 105,059 reads (279,252 winds each) against 105,106
  // and 279,732 at the origin. Each stays within 5% of the origin's: the cells fall differently against
  // a translated plan, but a fraction-of-the-coordinate allowance (a millionth is 33 mm out there) made
  // every query walk hundreds of cells and read the pile hundreds of times over.
  it("the pile far from the origin reads what it reads at the origin", () => {
    const home = compileWork(pile(0));
    for (const o of [1e7, 3.29e7]) {
      const far = compileWork(pile(o));
      expect(far.joineryClassifyReads, `at ${o}: reads`).toBeGreaterThan(home.joineryClassifyReads * 0.95);
      expect(far.joineryClassifyReads, `at ${o}: reads`).toBeLessThan(home.joineryClassifyReads * 1.05);
      expect(far.joineryWindingReads, `at ${o}: winds`).toBeGreaterThan(home.joineryWindingReads * 0.95);
      expect(far.joineryWindingReads, `at ${o}: winds`).toBeLessThan(home.joineryWindingReads * 1.05);
    }
  });

  // 24 thin zig-zags 5 mm apart along one diagonal: each band's box holds the other walls' probes, while
  // its edges stay far out of reach, so a probe's winding first asks whether the wall is near at all.
  // Measured 69,696 reads. Each of the box tests that keeps that question cheap is pinned by the bound
  // 72,000: measuring every edge of the wall in the cell read 83,810, skipping the test on the union of
  // the wall's edges in the cell 77,530, and measuring every edge a fine query hands over 79,324.
  it("thin diagonals: joineryClassifyReads <= 72,000 (the near-wall box tests)", () => {
    const lines = ['plan "Diagonals" {', "  units mm"];
    for (let k = 0; k < 24; k++) {
      const points = Array.from({ length: 16 }, (_, i) => `(${i * 40 + (i % 2) * 2},${i * 40 + k * 5})`);
      lines.push(`  wall partition thickness 0.5 { ${points.join(" ")} }`);
    }
    lines.push("}");
    const work = compileWork(lines.join("\n"));
    expect(work.joineryClassifyReads, "the classification read nothing").toBeGreaterThan(0);
    expect(work.joineryClassifyReads).toBeLessThanOrEqual(72_000);
  });

  // The opening cuts are counted too: each cut asked and each cut edge measured, and each cut edge a
  // probe's winding walks. Measured 10 reads and 40 windings for the bare wall, 175 and 400 with five
  // windows.
  it("a wall's openings add to both counts", () => {
    const plan = (windows: number): string =>
      [
        'plan "Cuts" {',
        "  units mm",
        "  wall id=w exterior thickness 300 { (0,0) (10000,0) }",
        ...Array.from({ length: windows }, (_, k) => `  window on w at ${(k + 1) * 1600} width 900`),
        "}",
      ].join("\n");
    const bare = compileWork(plan(0));
    const cut = compileWork(plan(5));
    expect(bare.joineryClassifyReads).toBeGreaterThan(0);
    expect(cut.joineryClassifyReads).toBeGreaterThan(bare.joineryClassifyReads);
    expect(cut.joineryWindingReads).toBeGreaterThan(bare.joineryWindingReads);
  });
});

suite("the label placer's line reads stay local (card SR7.74i)", () => {
  // N rooms in a row on a fixed sheet, a labelled balcony hung under each, `dims auto all`: the
  // chains below the facade run across every balcony, so each balcony's label is read against them
  // at every place it tries, and against its own outline and railings. The spans are kept in a grid,
  // so a read visits only the spans near the text: measured 6,028 reads at N = 64 (about 94 N; 82 N
  // at N = 4, 128 N at N = 8). Read without the grid, every span for every text at every place, the
  // same plan counts 124,640 (11,552 at N = 16), so the bound 150 N = 9,600 turns red on a placer
  // that slips back to the full scan. Counts, never time.
  it("N balconies under the chains: labelChainReads <= 150 N", () => {
    const n = 64;
    const lines = ['plan "Balconies" {', "  units mm", "  paper A0 landscape", "  scale 1:100", "  dims auto all"];
    for (let k = 0; k < n; k++) lines.push(`  room id=r${k} at (${k * 3000},0) size 3000x4000 label "Room ${k}"`);
    lines.push("  walls from rooms exterior 200 partition 100");
    for (let k = 0; k < n; k++)
      lines.push(`  outdoor balcony at (${k * 3000 + 300},4100) size 2400x1200 label "Balcony ${k}"`);
    lines.push("}");
    const work = compileWork(lines.join("\n"));
    expect(work.labelChainReads, "the placer read no line").toBeGreaterThan(0);
    expect(work.labelRelocations, "no balcony's label was searched").toBeGreaterThan(n);
    expect(work.labelChainReads).toBeLessThanOrEqual(150 * n);
  });
});

suite("describe opt-in work (RM9.497)", () => {
  it("takes the same least rotation as all starts, including ties, prefixes and reversed rings", () => {
    const points = [
      { x: -1, y: 2 },
      { x: -1, y: 20 },
      { x: 0, y: 0 },
    ];
    for (let code = 0; code < 3 ** 6; code++) {
      const ring = Array.from({ length: 6 }, (_, i) => points[Math.floor(code / 3 ** i) % 3]!);
      const words = ring.map((p) => `${p.x},${p.y}`);
      const all = [words, [...words].reverse()].flatMap((seq) =>
        seq.map((_, i) => seq.slice(i).concat(seq.slice(0, i)).join(" ")),
      );
      expect(ringKey(ring)).toBe(all.sort()[0]);
    }
  });

  it("keeps the first removable vertex rule at the seam, on backtracks and down to three vertices", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 0, y: 1 },
    ];
    for (let code = 0; code < 4 ** 6; code++) {
      const ring = Array.from({ length: 6 }, (_, i) => points[(code >> (2 * i)) & 3]!);
      // Object identity is coordinate equality in this four-point alphabet.
      const expected = ring.filter((p, i) => p !== ring[(i + 1) % ring.length]);
      while (expected.length > 3) {
        const j = expected.findIndex((b, i, r) => {
          const a = r[(i + r.length - 1) % r.length]!;
          const c = r[(i + 1) % r.length]!;
          return (b.x - a.x) * (c.y - b.y) === (b.y - a.y) * (c.x - b.x);
        });
        if (j < 0) break;
        expected.splice(j, 1);
      }
      expect(reduceRing(ring)).toEqual(expected);
    }
  });

  it("charges linear work for a long collinear suffix and a 3,003-corner sawtooth, only once with level", () => {
    const teeth = Array.from({ length: 3001 }, (_, i) => ({ x: 10000 + 10 * i, y: 1000 + 100 * (i % 2) }));
    const flat = Array.from({ length: 3001 }, (_, i) => ({ x: 40000 - 10 * i, y: 5000 }));
    const reduced = withStepMeter(0, () => reduceRing([...teeth, ...flat]));
    const corners = [...teeth, flat[0]!, flat[3000]!];
    expect("value" in reduced && reduced.value).toEqual(corners);
    expect(reduced.used).toBeGreaterThan(teeth.length);
    expect(reduced.used).toBeLessThanOrEqual(10 * (teeth.length + flat.length));
    const polygon = corners.map((p) => `(${p.x},${p.y})`).join(" ");
    const src = `plan "Review" { level 1 { room id=r polygon ${polygon} } }`;
    const ir = resolvePlan(src).ir!;
    const once = withStepMeter(0, () => symmetryFacts(ir));
    expect(once.used).toBeGreaterThan(16 * corners.length);
    expect(once.used).toBeLessThan(160 * corners.length);
    const base = countAnalysisSteps(() => describe(src)).steps;
    const { value, steps } = countAnalysisSteps(() => describe(src, { facts: ["symmetry"] }));
    expect(value.ok).toBe(true);
    expect(value.symmetry?.layers.rooms).toMatchObject({ group: "D1", axis: "x" });
    expect(value.levels![0]!.symmetry).toEqual(value.symmetry);
    expect(steps - base).toBe(once.used);
  }, 30_000);

  const entranceRow = (n: number) => `
    wall id=s exterior thickness 200 { (0,0) (${4000 * n},0) }
    for i in 0..${n} {
      room at (i*4000,0) size 3000x3000
      door at (i*4000+1500,0) width 900 wall s
    }`;

  it("charges every reachable search, accepts the last step and refuses the next", () => {
    const cost = (n: number) => {
      const { access } = describe(`plan "Doors" { ${entranceRow(n)} }`);
      const run = withStepMeter(0, () => syntaxFacts(access));
      expect("value" in run && run.value.k).toBe(n + 1);
      expect(run.used).toBeGreaterThan(n * n);
      expect(withStepMeter(MAX_EVAL_STEPS - run.used, () => syntaxFacts(access))).toHaveProperty("value");
      expect(withStepMeter(MAX_EVAL_STEPS - run.used + 1, () => syntaxFacts(access))).toHaveProperty("signal");
      return run.used;
    };
    const small = cost(20);
    expect(cost(40)).toBeGreaterThan(3 * small);
  }, 30_000);

  it("omits the exhausted fact explicitly, keeping the other analysis and the CLI verdict", async () => {
    const input = `plan "Doors" { ${entranceRow(1150)} }`;
    const r = await runArch(["describe", "-", "--json", "--facts", "syntax,symmetry", "--select", "syntax,symmetry"], {
      input,
    });
    expect(r.status).toBe(0);
    const s = JSON.parse(r.stdout);
    expect(s.ok).toBe(true);
    expect(s.syntax).toEqual({ omitted: "budget", k: 0, cycleRank: 0, rooms: [] });
    expect(s.symmetry.layers.rooms).not.toBeNull();
  }, 30_000);

  it("charges both reflected classes but still finds the alternating mirror run", () => {
    // Reflecting either parallelogram about x or y gives the other up to translation.
    const pairs = 800;
    const ir = resolvePlan(`plan "Mirrors" {
      for i in 0..${pairs} {
        room polygon (i*8000,0) (i*8000+2000,0) (i*8000+3000,3000) (i*8000+1000,3000)
        room polygon (i*8000+7000,0) (i*8000+5000,0) (i*8000+4000,3000) (i*8000+6000,3000)
      }
    }`).ir!;
    const run = withStepMeter(0, () => symmetryFacts(ir));
    expect(run.used).toBeGreaterThan(2 * ir.elements.length * pairs);
    expect("value" in run && run.value.repeats).toContainEqual(
      expect.objectContaining({ kind: "mirror", axis: "x", count: 2 * pairs }),
    );
  }, 30_000);

  it("shares the symmetry budget across levels but --level can read either floor on its own", async () => {
    // Self-mirrors repeat by translation. Scanning all room pairs would exhaust even the first floor.
    const row = "for i in 0..3500 { room at (i*4000,0) size 3000x3000 }";
    const input = `plan "Two" { level 0 { ${row} } level 9 { ${row} } }`;
    const opts = { facts: ["symmetry"] } as const;
    const base = countAnalysisSteps(() => describe(input)).steps;
    const { value, steps } = countAnalysisSteps(() => describe(input, opts));
    expect(value.ok).toBe(true);
    expect(value.symmetry?.layers.rooms).not.toBeNull();
    expect(value.symmetry?.repeats).toMatchObject([{ kind: "translate", count: 3500 }]);
    expect(value.levels![1]!.symmetry?.omitted).toBe("budget");
    expect(steps - base).toBe(MAX_EVAL_STEPS);
    const r = await runArch(
      ["describe", "-", "--level", "9", "--facts", "symmetry", "--json", "--select", "symmetry"],
      { input },
    );
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).symmetry).toEqual(value.symmetry);
    const text = await runArch(["describe", "-", "--facts", "symmetry"], { input });
    expect(text.stdout).toContain("symmetry on level 9: omitted (step budget)");
  }, 30_000);

  it("carries the stair meter across storeys and identifies the unread arrivals", () => {
    const level = (i: number) => `level ${i} height 2700 { stair id=s at (0,0) size 1000x3000 dir up }`;
    const storeys = resolvePlan(`plan "Tower" { ${level(1)} ${level(2)} ${level(3)} }`).levels.map((l) => l.ir);
    const all = countAnalysisSteps(() => stairUnderRoofFacts(storeys));
    const first = countAnalysisSteps(() => stairUnderRoofFacts(storeys, 0, 1));
    const second = countAnalysisSteps(() => stairUnderRoofFacts(storeys, 0, 2));
    expect(first.steps).toBeGreaterThan(0);
    expect(second.steps).toBeGreaterThan(0);
    expect(all.steps).toBe(first.steps + second.steps);
    const exact = MAX_EVAL_STEPS - all.steps;
    expect(stairUnderRoofFacts(storeys, exact)).toEqual(all.value);
    const short = stairUnderRoofFacts(storeys, exact + 1);
    expect(short[1]!.size).toBe(0);
    expect([...short[2]!.values()]).toEqual([{ under_roof: { omitted: "budget" } }]);
  }, 30_000);

  it("skips unselected analyses but preserves carried roofs, local keeps, building totals and byte order", () => {
    const src = THREE_STAIRS.replace("room id=attic", "keep fixed attic.left at 0\n    room id=attic");
    const opts = { facts: ["symmetry", "syntax", "depends", "stairs", "quantities"] } as const;
    const whole = countAnalysisSteps(() => describe(src, opts));
    const selected = countAnalysisSteps(() => describeForLevel(src, opts, 3));
    expect(whole.value.ok).toBe(true);
    const nodes: number = whole.value.syntax!.k;
    const rank: number = whole.value.syntax!.cycleRank;
    expect(nodes).toBeGreaterThan(0);
    expect(rank).toBeGreaterThanOrEqual(0);
    const lowest = whole.value.levels![0]!;
    expect(whole.value.symmetry!.layers).not.toBe(lowest.symmetry!.layers);
    expect(whole.value.syntax!.rooms).not.toBe(lowest.syntax!.rooms);
    expect(whole.value.stairs![0]).not.toBe(lowest.stairs![0]);
    expect(selected.steps).toBeLessThan(whole.steps);
    const [lower, attic] = selected.value.levels!;
    for (const k of ["symmetry", "syntax", "depends", "stairs"] as const) {
      expect(lower![k]).toBeUndefined();
      expect(attic![k]).toBeDefined();
    }
    expect(attic!.stairs![0]!.under_roof).toBeDefined();
    expect(attic!.depends!.keeps).toHaveLength(1);
    expect(JSON.stringify(describeLevel(selected.value, 3))).toBe(JSON.stringify(describeLevel(whole.value, 3)));
  });

  it("accounts for the quadratic dependency list without truncating it", () => {
    const n = 12;
    const s = describe(
      `plan "Cuts" {
      for i in 0..${n} {
        room at (i*2000,0) size 2000x2000
        wall exterior thickness 200 { (i*2000+400,0) (i*2000+800,0) }
      }
      walls from rooms exterior 200 partition 100
    }`,
      { facts: ["depends"] },
    );
    const ring = s.depends!.derived_walls.filter((w) => w.name.startsWith("exterior"));
    expect(ring).toHaveLength(n);
    // Every piece follows all rooms and every wall that cut the outer ring.
    expect(ring.reduce((sum, w) => sum + w.on.length, 0)).toBe(2 * n * n);
  });
});
