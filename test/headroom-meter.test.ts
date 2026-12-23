/**
 * The step meter of `describe --facts headroom` (card RM9.73, `src/analyze/headroom.ts`): every clip, edge
 * list, slab cut, slab sweep and line read of `src/geometry/slab-area.ts` is charged its count BEFORE it runs.
 *
 * The geometry module is wrapped to read the meter (`currentSteps`) as each call starts: the steps charged
 * since the previous call must cover what this call costs (its reads over `RING_READS_PER_STEP`, from its own
 * arguments). An adversarial room (a sawtooth ring of 12,000 vertices under the 6 m × 4 m gable) is refused
 * as `budget` before its slab sweep (cuts × edges) runs, and the rooms after it in source order on that storey
 * read `budget` too, while another storey, under its own meter, is measured as if alone; an honest-sized
 * sawtooth (1,500 vertices) is measured exactly.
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
    sideCover: (...a: Parameters<typeof real.sideCover>) => {
      log("sideCover", steps(2 * a[0].length));
      return real.sideCover(...a);
    },
  };
});

import { resolvePlan } from "../src/index.js";
import { measureHeadroom } from "../src/analyze/headroom.js";
import { headroomLayer, headroomWarningScope } from "../src/overlays/headroom.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import type { ResolvedPlan, RRoom } from "../src/ir.js";
import { GABLE_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
const IR = resolvePlan(GABLE).ir as ResolvedPlan;
const ROOM = IR.elements.find((e) => e.kind === "room") as RRoom;

/** A ring inside the inner faces whose top edge is a sawtooth of `n` teeth, 100 mm deep. */
function sawtooth(n: number) {
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push({ x: (6000 * i) / n, y: i % 2 ? 200 : 100 });
  return [...pts, { x: 6000, y: 4000 }, { x: 0, y: 4000 }];
}
/** The gable's storey with its one room replaced by `rooms`. */
const withRooms = (rooms: RRoom[]): ResolvedPlan => ({
  ...IR,
  elements: [...IR.elements.filter((e) => e.kind !== "room"), ...rooms],
});

/** Every geometry call came after charges that cover it: the steps since the previous call ≥ its own count. */
function chargedBefore(): void {
  let last = 0;
  for (const c of spy.calls) {
    expect(c.at - last, `${c.name} needs ${c.need}`).toBeGreaterThanOrEqual(c.need);
    last = c.at;
  }
}

suite("headroom — charged before it works", () => {
  it("the 6 m × 4 m gable: every kind of call runs, each after its own charge", () => {
    spy.calls = [];
    const [m] = measureHeadroom([IR])[0]!;
    expect(m!.bandsMm2).toEqual([4e6, 8e6, 12e6]);
    expect(new Set(spy.calls.map((c) => c.name))).toEqual(
      new Set(["clipToBox", "edgesOf", "slabBreaks", "slabAreas", "sideCover"]),
    );
    chargedBefore();
  });

  it("under a lower storey's roof (RM9.199): finding the roof, its valleys and the room's bands, each after its own charge", () => {
    for (const src of [GABLE_ATTIC, WING_ATTIC.replace("at (0,6200) size 11500x3940", "at (0,4400) size 11500x7540")]) {
      const storeys = resolvePlan(src).levels.map((l) => l.ir);
      const own = measureHeadroom([storeys[0]!]);
      spy.calls = [];
      const out = measureHeadroom(storeys);
      expect(out[0]).toEqual(own[0]);
      expect(out[1]!.map((r) => r.carried)).toEqual(["unlined"]);
      // Each storey's meter starts at 0.
      const second = spy.calls.findIndex((c, i) => i > 0 && c.at < spy.calls[i - 1]!.at);
      expect(second).toBeGreaterThan(0);
      for (const calls of [spy.calls.slice(0, second), spy.calls.slice(second)]) {
        spy.calls = calls;
        chargedBefore();
      }
    }
  });

  it("a 1,500-tooth sawtooth room is measured exactly, every call charged first", () => {
    spy.calls = [];
    const ring = sawtooth(1500);
    const [m] = measureHeadroom([withRooms([{ ...ROOM, poly: ring }])])[0]!;
    // 6000 × 4000 less the strip above the teeth: 6000 × 100 plus the teeth's half of the next 100 mm.
    expect(m!.bandsMm2!.reduce((a, b) => a + b, 0)).toBeCloseTo(23_100_000, -1);
    chargedBefore();
  });

  it("a 12,000-tooth sawtooth is refused as `budget` before its slab sweep runs, and the rooms after it too", () => {
    spy.calls = [];
    const small = { ...ROOM, id: "after" };
    const out = measureHeadroom([withRooms([{ ...ROOM, poly: sawtooth(12000) }, small])])[0]!;
    expect(out).toEqual([
      { id: "attic", omitted: "budget" },
      { id: "after", omitted: "budget" },
    ]);
    expect(spy.calls.map((c) => c.name)).not.toContain("slabAreas");
    chargedBefore();
  }, 30_000);

  it("drops the storey warning when the separate scan cannot afford to look for roof planes", () => {
    const ir = withRooms([{ ...ROOM, at: { x: 9000, y: 0 } }]);
    const rooms = measureHeadroom([ir])[0]!;
    expect(rooms).toEqual([{ id: "attic", omitted: "no-lining" }]);
    expect(headroomWarningScope(ir, rooms)).toBe("unmeasured");
    // The room has already cost a step. A sparse tail makes the element scan exceed the meter
    // without allocating millions of elements or spending the measurement's own budget.
    const elements = [...ir.elements];
    elements[MAX_EVAL_STEPS - 1] = ROOM;
    expect(headroomWarningScope({ ...ir, elements }, rooms)).toBeUndefined();
  }, 30_000);

  it("beside a measured room, the overlay keeps the budget reason and never guesses a missing lining", () => {
    const ir = withRooms([
      ROOM,
      { ...ROOM, id: "large", label: "Large", poly: sawtooth(12000) },
      { ...ROOM, id: "far", label: "Wing", at: { x: 9000, y: 0 } },
    ]);
    const { diagnostics } = headroomLayer([{ ir }], undefined);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]!.message).toMatch(/"Large".*step budget/);
    expect(diagnostics[0]!.hints![0]).toContain('omitted: "budget"');
  }, 30_000);

  it("each storey has its own meter: an earlier storey's budget leaves a later one's figures as they were", () => {
    const big = withRooms([{ ...ROOM, poly: sawtooth(12000) }]);
    const out = measureHeadroom([big, IR]);
    expect(out[0]!.map((r) => r.omitted)).toEqual(["budget"]);
    expect(out[1]).toEqual(measureHeadroom([IR])[0]);
    expect(out[1]![0]!.bandsMm2).toEqual([4e6, 8e6, 12e6]);
  }, 30_000);
});
