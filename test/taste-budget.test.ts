/**
 * The taste budget is a COUNT set by measurement (ADR 0032; design §2.4), the way the step
 * budget was (ADR 0022, second addendum §3): `TASTE_BUDGET` is at least 1,000 times the largest
 * charge one `taste()` call makes over the examples, the defect corpus and the taste corpus.
 * The charge is each criterion's declared cost, summed over the call, charged before the work;
 * a criterion that would overspend reports `taste-budget`.
 *
 * A charge bounds work only if each declared cost really is an upper bound on what its judge
 * does. Each judge counts its work (one unit per loop step) on a counter, and the second law
 * here holds the counted work at or under the declared cost on every corpus plan and on a
 * generated probe plan, counted, never timed.
 *
 * Measured on PS5.1b (eleven criteria): the largest call charged 6,163 units on
 * `examples/terrace-row.arch` (it was 1,559 there with PS5.1a's three). Re-measured with R20
 * (wet-room stacking, product-roadmap RM1.2b item 2): {@link MEASURED_MAX}, now on
 * `examples/hillside-villa.arch` (5,958 for the eleven, plus R20's 246 on its two storeys and four
 * baths and WCs); `terrace-row` charges 6,164 (R20 costs 1 on a plan of one storey). The budget did not
 * move: 6,500,000 is 1,047 times the new maximum. Re-measured with R38 (the entrance room,
 * product-roadmap RM9.20, as its red-team round 2 left it): {@link MEASURED_MAX} is 6,319, still on
 * `hillside-villa` (R38 costs 115 there: the rooms of both storeys twice, and on each storey with a way
 * in its rooms twice more, its edges three times and its opening probes, and the candidate path where
 * it is asked); `terrace-row` charges 6,289 and `library` 6,275. The budget did not move: 6,500,000 is
 * 1,028 times the new maximum. Re-measured with the CV11 examples edit (product-roadmap RM9.6: counters
 * added beside the hobs of 21 examples): {@link MEASURED_MAX} is 6,345, now on `terrace-row` (its four
 * units gain eight counters, +56); `hillside-villa` charges 6,335 and `library` 6,289. The budget did
 * not move: 6,500,000 is 1,024 times the new maximum. Re-measured with R39 (the bedroom hierarchy,
 * product-roadmap RM9.21): {@link MEASURED_MAX} is 6,486, still on `terrace-row` (R39 costs 141 there:
 * the rooms twice, and on its one storey of bedrooms the homes, walked over its inside edges, the names
 * and the scans of its bedrooms); `hillside-villa` charges 6,449 and `library` 6,318. The budget did
 * not move: 6,500,000 is 1,002 times the new maximum, so the next criterion's cost has almost no room
 * under the 1,000-times rule. If the corpus grows a plan that charges more,
 * this test names it: re-measure, and raise the budget only with the new measurement recorded here
 * and in `TASTE_BUDGET`'s doc comment.
 */

import { describe, expect, it } from "vitest";
import { taste, TASTE_BUDGET } from "../src/index.js";
import { tasteCharges, tasteWork } from "../src/taste/index.js";
import { TASTE_SOURCES, TASTE_WORLD } from "./helpers/taste-sources.js";

/** The largest per-call charge over the corpus when the budget was set. */
const MEASURED_MAX = { charge: 6486, file: "examples/terrace-row.arch" };

/** What room `i` of the probe is: a living room, a kitchen or a bedroom, in a fixed rotation. */
const probeUse = (i: number): string => (i % 4 === 0 ? "living" : i % 4 === 1 ? "kitchen" : "bedroom");

/**
 * A generated storey: a corridor along the south with `n` rooms off it, every fourth a living
 * room, the next a kitchen (with a sink and a stove) and the rest bedrooms (each with a bed), each
 * with a door to the corridor and a window to the north.
 */
function probePlan(n: number): string {
  const lines = [
    `plan "Probe" {`,
    "  units mm",
    "  grid 100",
    `  room id=r_c at (0,4000) size ${n * 3000}x1500 label "Corridor" uses circulation`,
  ];
  for (let i = 0; i < n; i++)
    lines.push(`  room id=r_${i} at (${i * 3000},0) size 3000x4000 label "Room ${i}" uses ${probeUse(i)}`);
  lines.push("  walls from rooms exterior 200 partition 100");
  lines.push("  door id=d_front on r_c.left at center width 900 swing into r_c");
  for (let i = 0; i < n; i++) {
    lines.push(`  door id=d_${i} between r_c and r_${i} at center width 900 swing into r_${i}`);
    lines.push(`  window id=w_${i} on r_${i}.top at center width 1200`);
    if (probeUse(i) === "kitchen") {
      lines.push(`  furniture kitchen_sink against r_${i}.left offset 600 in r_${i}`);
      lines.push(`  furniture stove against r_${i}.left offset 1500 in r_${i}`);
    } else if (probeUse(i) === "bedroom")
      lines.push(`  furniture bed in r_${i} anchor top flush size 1400x2000 label "Bed"`);
  }
  lines.push("}");
  return lines.join("\n");
}

/**
 * A storey at the element cap (`MAX_ELEMENTS`, 5,000 per storey): `n` bedrooms in a 50-wide grid,
 * nothing else. R15's pairs (B²) and R14's all-pairs walk cannot be afforded, so both are skipped
 * as `taste-budget` before they run.
 */
function capPlan(n: number): string {
  const lines = [`plan "Cap" {`, "  units mm", "  grid 100"];
  for (let i = 0; i < n; i++)
    lines.push(
      `  room id=r_${i} at (${(i % 50) * 3000},${Math.floor(i / 50) * 3000}) size 3000x3000 label "Bedroom ${i}" uses bedroom`,
    );
  lines.push("}");
  return lines.join("\n");
}

/**
 * Two storeys of `n` wet rooms in a row, each storey the same: every other room a rectangle and
 * the rest an L-shaped polygon (its box's north-east quarter cut away), so R20 reads both of its
 * tests: the rectangle test, and the convex-piece test, with each L ear-clipped into triangles.
 */
function stackPlan(n: number): string {
  const storey = (level: number): string[] => {
    const lines = [`  level ${level} "Storey ${level}" {`];
    for (let i = 0; i < n; i++) {
      const x = i * 3000;
      lines.push(
        i % 2 === 0
          ? `    room id=r_${i} at (${x},0) size 3000x3000 label "Bath ${i}" uses bath`
          : `    room id=r_${i} polygon (${x},0) (${x + 1500},0) (${x + 1500},1500) (${x + 3000},1500) (${x + 3000},3000) (${x},3000) label "WC ${i}" uses wc`,
      );
    }
    lines.push("  }");
    return lines;
  };
  return [`plan "Stack" {`, "  units mm", "  grid 100", ...storey(1), ...storey(2), "}"].join("\n");
}

describe("TASTE_BUDGET", () => {
  it("is at least 1,000 times the largest charge of any corpus plan, and the measurement still holds", () => {
    let max = 0;
    let file = "";
    for (const { name, src } of TASTE_SOURCES) {
      const charge = tasteCharges(src, { world: TASTE_WORLD }).reduce((a, b) => a + b, 0);
      if (charge > max) {
        max = charge;
        file = name;
      }
    }
    console.log(
      `taste budget: largest corpus charge ${max} (${file}); budget ${TASTE_BUDGET} = ${TASTE_BUDGET / max}×`,
    );
    expect(
      max,
      `${file} charges more than the measured maximum (${MEASURED_MAX.file}): re-measure`,
    ).toBeLessThanOrEqual(MEASURED_MAX.charge);
    expect(TASTE_BUDGET).toBeGreaterThanOrEqual(1000 * MEASURED_MAX.charge);
  }, 300_000);
});

describe("each criterion's declared cost bounds the work its judge counts", () => {
  it("on every corpus plan", () => {
    const over: string[] = [];
    let judged = 0;
    for (const { name, src } of TASTE_SOURCES) {
      for (const w of tasteWork(src, { world: TASTE_WORLD })) {
        judged++;
        if (w.work > w.cost) over.push(`${name} ${w.id}: work ${w.work} > cost ${w.cost}`);
      }
    }
    expect(judged).toBeGreaterThan(400);
    expect(over).toEqual([]);
  }, 300_000);

  it("on a generated 40-room storey, where every criterion does real work", () => {
    const src = probePlan(40);
    const rows = tasteWork(src);
    expect(rows.map((r) => r.id)).toEqual([
      "R3",
      "R6",
      "R7",
      "R9",
      "R11",
      "R12",
      "R14",
      "R15",
      "R16",
      "R17",
      "R18",
      "R20",
      "R38",
      "R39",
    ]);
    for (const r of rows) {
      // R20 compares storeys: on one it does nothing and costs 1 (its own probe is below).
      if (r.id === "R20") {
        expect([r.work, r.cost]).toEqual([0, 1]);
        continue;
      }
      expect(r.work, r.id).toBeGreaterThan(40);
      expect(r.work, `${r.id}: work ${r.work} > cost ${r.cost}`).toBeLessThanOrEqual(r.cost);
    }
    // Evidence is collected up to eight entries and counted past that: 40 habitable rooms.
    const r7 = taste(src).criteria.find((c) => c.id === "R7")!;
    expect(r7.evidence).toHaveLength(8);
    expect(r7.evidence_more).toBe(32);
  }, 120_000);

  it("keeps work bounded for a row of bedrooms with a window in each", () => {
    const src = `plan "Bedrooms" {
      wall id=x exterior thickness 450 { (0,0) (420000,0) }
      for i in 0..140 {
        room at (i * 3000,0) size 3000x3000 uses bedroom
        window on x at 1500 + i * 3000 width 1200
      }
    }`;
    const report = taste(src);
    expect(report.ok).toBe(true);
    expect(report.coverage.rooms).toBe(140);
    expect(report.criteria.filter((c) => c.reason === "taste-budget").map((c) => c.id)).toEqual([]);
    expect(report.criteria.find((c) => c.id === "R12")).toMatchObject({ score: 0.5, measured: { num: 1, den: 1 } });
    const row = tasteWork(src).find((c) => c.id === "R12")!;
    expect(row.work).toBeLessThanOrEqual(row.cost);
  });

  it("bounds R12 work for both edge contacts and wall normals", () => {
    // The third room is in the index query but outside both face paths. An extra
    // vertex there changes the edge scan without changing either face reading.
    const pane = (thickness: number, vertex = "") => {
      const src = `plan "Contact" {
        room id=a polygon (0,0) (3000,0) (3000,3000) (0,3000) uses bedroom
        room id=b polygon (3000,0) (3500,0) (3500,3000) (3000,3000) uses hall
        room id=c polygon (3600,0) (6000,0) (6000,3000) (3600,3000) ${vertex} uses hall
        wall id=p partition thickness ${thickness} { (3000,0) (3000,3000) }
        window on p at center width 1200
      }`;
      const row = tasteWork(src).find((c) => c.id === "R12")!;
      expect(row.work).toBeLessThanOrEqual(row.cost);
      return row;
    };
    const plain = pane(100);
    const extra = pane(100, "(3600,1500)");
    expect(extra.work).toBeGreaterThan(plain.work);
    // A thicker wall also asks for the first floor along each normal.
    const thick = pane(450);
    expect(thick.work).toBeGreaterThan(plain.work);
    expect(thick.cost).toBeGreaterThan(plain.cost);
  });

  it("bounds R12 work for a window between concentric rooms", () => {
    // The floors meet the two faces of the curved wall at radii 3750 and 4250.
    const src = `plan "Concentric rooms" {
      grid 0
      room id=bed circle at (6000,6000) radius 3750 uses bedroom
      room id=gallery polygon (1750,6000) arc (10250,6000) radius 4250 cw (12000,6000) arc (0,6000) radius 6000 ccw uses hall
      wall id=w partition thickness 500 { (2000,6000) arc (10000,6000) radius 4000 cw }
      window on w at center width 1200
    }`;
    expect(taste(src).criteria.find((c) => c.id === "R12")).toMatchObject({
      score: 0,
      evidence: [{ ids: [], fact: "no habitable window faces outside" }],
    });
    const row = tasteWork(src).find((c) => c.id === "R12")!;
    expect(row.work).toBeGreaterThan(0);
    expect(row.work).toBeLessThanOrEqual(row.cost);
  });

  it("on a generated pair of storeys of 40 wet rooms each, where R20 does real work", () => {
    const src = stackPlan(40);
    const r20 = tasteWork(src).find((r) => r.id === "R20")!;
    expect(r20.work).toBeGreaterThan(40 * 40);
    expect(r20.work, `R20: work ${r20.work} > cost ${r20.cost}`).toBeLessThanOrEqual(r20.cost);
    // Every room stands on its twin below: the rectangles by the rectangle test, the Ls by the
    // convex-piece test on their ear-clipped triangles.
    expect(taste(src).criteria.find((c) => c.id === "R20")!.measured).toEqual({ num: 80, den: 80 });
  }, 120_000);
});

describe("a 5,000-room storey (the element cap) is bounded by the count, not the clock", () => {
  it("charges each criterion before it runs and skips the ones it cannot afford as taste-budget", () => {
    const src = capPlan(5000);
    const charges = tasteCharges(src);
    const t = taste(src);
    expect(t.ok).toBe(true);
    expect(t.coverage.rooms).toBe(5000);
    const over = t.criteria.filter((c) => c.reason === "taste-budget").map((c) => c.id);
    // R14 walks all pairs (V·(V + E)) and R15 compares all bedroom pairs (B²): both over budget.
    expect(over).toEqual(["R14", "R15"]);
    for (const c of t.criteria) {
      const charge = charges[t.criteria.indexOf(c)]!;
      if (c.reason === "taste-budget") expect(charge, c.id).toBeGreaterThan(TASTE_BUDGET);
    }
    expect(t.coverage.skipped.filter((s) => s.reason === "taste-budget").map((s) => s.criterion)).toEqual(over);
    // Every criterion that ran did no more work than it was charged.
    for (const w of tasteWork(src).filter((w) => !over.includes(w.id)))
      expect(w.work, `${w.id}: work ${w.work} > cost ${w.cost}`).toBeLessThanOrEqual(w.cost);
  }, 300_000);
});
