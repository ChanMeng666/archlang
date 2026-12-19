/**
 * The step meter of `describe --facts woflv` (card RM9.75, `src/analyze/woflv.ts`): each storey runs under
 * its own meter, and every clip, edge list, slab cut and slab sweep of `src/geometry/slab-area.ts` the
 * deduction test makes is charged its count BEFORE it runs.
 *
 * The geometry module is wrapped to read the meter (`currentSteps`) as each call starts, as
 * `test/headroom-meter.test.ts` does. A room traced through 100,000 points with 200 columns on its floor
 * spends the storey's budget in the deduction test: it and the room after it in source order are withheld
 * as `coverage` with `budget`, keeping the bands the headroom measurement gave them, while another storey,
 * under its own meter, reads as if alone.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it, vi } from "vitest";

const spy = vi.hoisted(() => ({
  calls: [] as { name: string; need: number; at: number }[],
}));
vi.mock("../src/geometry/slab-area.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/geometry/slab-area.js")>();
  const { currentSteps } = await import("../src/expr.js");
  const { RING_READS_PER_STEP } = await import("../src/geometry/polygon.js");
  const steps = (reads: number) => Math.ceil(reads / RING_READS_PER_STEP);
  const log = (name: string, need: number) => spy.calls.push({ name, need, at: currentSteps() });
  return {
    ...real,
    clipToBox: (...a: Parameters<typeof real.clipToBox>) => {
      log("clipToBox", steps(4 * (a[0].length + 4)));
      return real.clipToBox(...a);
    },
    edgesOf: (...a: Parameters<typeof real.edgesOf>) => {
      log("edgesOf", steps(a[0].length + a[1].reduce((n, c) => n + c.reduce((m, r) => m + r.length, 0), 0)));
      return real.edgesOf(...a);
    },
    slabBreaks: (...a: Parameters<typeof real.slabBreaks>) => {
      log("slabBreaks", steps(real.pairReads(a[0].length)));
      return real.slabBreaks(...a);
    },
    slabAreas: (...a: Parameters<typeof real.slabAreas>) => {
      log("slabAreas", steps(real.slabReads(a[2].length, a[0].length)));
      return real.slabAreas(...a);
    },
  };
});

import { resolvePlan } from "../src/index.js";
import type { HeadroomMeasure } from "../src/analyze/headroom.js";
import { woflvFacts } from "../src/analyze/woflv.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import type { ResolvedElement, ResolvedPlan, RRoom } from "../src/ir.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
const IR = resolvePlan(GABLE).ir as ResolvedPlan;
const ROOM = IR.elements.find((e) => e.kind === "room") as RRoom;
const BANDS: HeadroomMeasure = { id: "attic", bandsMm2: [4e6, 8e6, 12e6], uncoveredMm2: 0, lines: [] };

/** A ring inside the inner faces whose top edge is a sawtooth of `n` teeth, 100 mm deep. */
function sawtooth(n: number) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push({ x: (6000 * i) / n, y: i % 2 ? 200 : 100 });
  return [...pts, { x: 6000, y: 4000 }, { x: 0, y: 4000 }];
}
/**
 * `n` 80 mm columns standing on the gable room's floor: 0.0064 m² each, floor by the fact's one threshold
 * (`isFloorMm2`, 0.005 m²; card RM9.158), so each takes the slab test.
 */
const columns = (n: number): ResolvedElement[] =>
  Array.from(
    { length: n },
    (_, i) => ({ kind: "column", id: `c${i}`, at: { x: 100 + 25 * i, y: 2000 }, size: { w: 80, h: 80 } }) as never,
  );
/** The gable's storey with its one room replaced by `rooms`, and `extra` elements. */
const storey = (rooms: RRoom[], extra: ResolvedElement[] = []): ResolvedPlan => ({
  ...IR,
  elements: [...IR.elements.filter((e) => e.kind !== "room"), ...rooms, ...extra],
});

/** Every geometry call came after charges that cover it: the steps since the previous call ≥ its own count. */
function chargedBefore(): void {
  let last = 0;
  for (const c of spy.calls) {
    if (c.at < last) last = 0; // a new storey's meter
    expect(c.at - last, `${c.name} needs ${c.need}`).toBeGreaterThanOrEqual(c.need);
    last = c.at;
  }
}

suite("woflv — charged before it works", () => {
  it("a column on a 2,000-tooth room's floor: the clip runs after its own charge, which no earlier charge covers", () => {
    spy.calls = [];
    // The room's clip needs 574 steps; everything charged before it (the scan, the wall bands, the ring)
    // comes to fewer, so a clip run uncharged would fail `chargedBefore`.
    const [f] = woflvFacts([storey([{ ...ROOM, poly: sawtooth(2000) }], columns(1))], [[BANDS]]);
    expect(f!.rooms[0]).toMatchObject({ withheld: "deduction", withheld_by: ["c0"] });
    // The shell's band (a ring with a hole) reaches the column's box, so the slab test runs too.
    expect(new Set(spy.calls.map((c) => c.name))).toEqual(new Set(["clipToBox", "edgesOf", "slabBreaks", "slabAreas"]));
    chargedBefore();
  });

  it("a stair in a void: the slab test runs, each call after its own charge", () => {
    spy.calls = [];
    const src = GABLE.replace(
      "  roof",
      "  stair id=s at (2000,1000) size 1000x2500 dir up\n  void id=well at (2000,1000) size 1000x2500\n  roof",
    );
    const ir = resolvePlan(src).ir as ResolvedPlan;
    const [f] = woflvFacts([ir], [[BANDS]]);
    expect(f!.rooms[0]!.counted_m2).toBe(16);
    expect(new Set(spy.calls.map((c) => c.name))).toEqual(new Set(["clipToBox", "edgesOf", "slabBreaks", "slabAreas"]));
    chargedBefore();
  });

  it("the strips past a carried roof's line are charged before they are built, the cutters they join with them", () => {
    const n = 1000;
    const strips = Array.from({ length: n }, (_, i) => [90000 + i, 90000, 90001 + i, 90001]);
    const firstCall = (m: HeadroomMeasure): number => {
      spy.calls = [];
      const [f] = woflvFacts([storey([ROOM], columns(1))], [[m]]);
      expect(f!.rooms[0]).toMatchObject({ withheld: "deduction", withheld_by: ["c0"] });
      return spy.calls[0]!.at;
    };
    const under = [{ strips }] as unknown as NonNullable<HeadroomMeasure["under"]>;
    expect(firstCall({ ...BANDS, under }) - firstCall(BANDS)).toBeGreaterThanOrEqual(
      Math.floor((5 * n) / RING_READS_PER_STEP),
    );
  });

  it("past the budget the room and every later one are withheld as `budget`, keeping their bands", () => {
    spy.calls = [];
    const big = { ...ROOM, poly: sawtooth(100000) };
    const after = { ...ROOM, id: "after", at: { ...ROOM.at, x: ROOM.at.x + 20000 } };
    const [f] = woflvFacts([storey([big, after], columns(200))], [[BANDS, { ...BANDS, id: "after" }]]);
    const bands = { from_2_m2: 12, from_1_to_2_m2: 8, under_1_m2: 4 };
    expect(f!.rooms).toEqual([
      { id: "attic", bands, withheld: "coverage", withheld_by: ["budget"] },
      { id: "after", bands, withheld: "coverage", withheld_by: ["budget"] },
    ]);
    expect(f!.totals).toEqual({ from_2_m2: 24, from_1_to_2_m2: 16, under_1_m2: 8 });
    expect(f!.withheld_rooms).toEqual(["attic", "after"]);
    chargedBefore();
  }, 30_000);

  it("each storey has its own meter: an earlier storey's budget leaves a later one's figures as they were", () => {
    const big = storey([{ ...ROOM, poly: sawtooth(100000) }], columns(200));
    const out = woflvFacts([big, IR], [[BANDS], [BANDS]]);
    expect(out[0]!.rooms[0]!.withheld_by).toEqual(["budget"]);
    expect(out[1]).toEqual(woflvFacts([IR], [[BANDS]])[0]);
    expect(out[1]!.rooms[0]!.counted_m2).toBe(16);
  }, 30_000);
});
