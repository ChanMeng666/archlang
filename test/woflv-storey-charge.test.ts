/**
 * The storey scan of `describe --facts woflv` (card RM9.158, `storeyOf` in `src/analyze/woflv.ts`) charges
 * the step meter for every rectangle it allocates BEFORE it allocates it: a block stair's pieces
 * (`piecesOf`) and a void's parts (each copied by `rectOf`). It reads `flights` and `parts` only on a
 * block stair and a void: another element's fields of those names are not counted, so they can never
 * turn the charge into `NaN` and disarm the meter.
 *
 * `piecesOf` and `rectOf` are wrapped to note the meter (`currentSteps`) as each call starts, and the
 * storey's meter can be started part-spent (`withStepMeter`'s `used`, here `spy.preset`), so a small
 * budget is left. On the code before the card the pieces were charged nothing, so a 399-piece stair
 * reached `piecesOf` with the same count spent as a 3-piece one, and a budget that stops the large stair's
 * charge did not stop its allocation.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it, vi } from "vitest";

const spy = vi.hoisted(() => ({
  preset: 0,
  pieces: [] as { id: string; at: number }[],
  rects: [] as { arg: unknown; at: number }[],
}));
vi.mock("../src/expr.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/expr.js")>();
  return {
    ...real,
    withStepMeter: ((used: number, fn: () => unknown) =>
      real.withStepMeter(used + spy.preset, fn)) as typeof real.withStepMeter,
  };
});
vi.mock("../src/vertical.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/vertical.js")>();
  const { currentSteps } = await import("../src/expr.js");
  return {
    ...real,
    piecesOf: (v: Parameters<typeof real.piecesOf>[0]) => {
      spy.pieces.push({ id: v.id, at: currentSteps() });
      return real.piecesOf(v);
    },
  };
});
vi.mock("../src/analyze/size-rect.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/size-rect.js")>();
  const { currentSteps } = await import("../src/expr.js");
  return {
    ...real,
    rectOf: (e: Parameters<typeof real.rectOf>[0]) => {
      spy.rects.push({ arg: e, at: currentSteps() });
      return real.rectOf(e);
    },
  };
});

import { resolvePlan } from "../src/index.js";
import type { HeadroomMeasure } from "../src/analyze/headroom.js";
import { woflvFacts } from "../src/analyze/woflv.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import type { ResolvedElement, ResolvedPlan, RVoid } from "../src/ir.js";
import type { RBlockStair, RVertical } from "../src/vertical.js";

const GABLE = readFileSync("test/fixtures/roof-planes/gable-room.arch", "utf8").replace(/\r\n/g, "\n");
const IR = resolvePlan(GABLE).ir as ResolvedPlan;
const BANDS: HeadroomMeasure = { id: "attic", bandsMm2: [4e6, 8e6, 12e6], uncoveredMm2: 0, lines: [] };

/** A block stair of two flights and a landing (3 pieces), resolved from source. */
const BLOCK = (
  resolvePlan(
    GABLE.replace(
      "  roof",
      "  stair id=s dir up width 1000 {\n    flight at (3500,1000) size 1000x2900\n    landing at (3500,0) size 1000x1000\n    flight at (1500,0) size 2000x1000\n  }\n  roof",
    ),
  ).ir as ResolvedPlan
).elements.find((e) => e.kind === "stair") as RBlockStair;
/** `BLOCK` with `n` flights and `n - 1` landings: `2n - 1` pieces. */
const blockOf = (n: number): RBlockStair => ({
  ...BLOCK,
  flights: Array.from({ length: n }, (_, i) => BLOCK.flights[i % 2]!),
  landings: Array.from({ length: n - 1 }, () => BLOCK.landings[0]!),
});
/** A polygon void at the gable's corner whose parts are `n` copies of one rectangle. */
const voidOf = (n: number): RVoid =>
  ({
    kind: "void",
    id: "well",
    at: { x: 100, y: 100 },
    size: { w: 500, h: 500 },
    parts: Array.from({ length: n }, () => ({ at: { x: 100, y: 100 }, size: { w: 500, h: 500 } })),
  }) as RVoid;
const column = { kind: "column", id: "c0", at: { x: 2900, y: 1900 }, size: { w: 200, h: 200 } } as ResolvedElement;
const storey = (extra: ResolvedElement[]): ResolvedPlan => ({ ...IR, elements: [...IR.elements, ...extra] });

/** The steps spent when `piecesOf` first runs for stair `s` in the gable's storey, or `undefined` when it never does. */
function stepsAtPieces(stair: RVertical): number | undefined {
  spy.pieces = [];
  woflvFacts([storey([stair])], [[BANDS]]);
  return spy.pieces.find((p) => p.id === "s")?.at;
}

suite("woflv — the storey scan charges its rectangles before it allocates them", () => {
  it("a stair's pieces are charged before piecesOf runs: 399 pieces reach it later on the meter than 3", () => {
    spy.preset = 0;
    const small = stepsAtPieces(BLOCK)!;
    const large = stepsAtPieces(blockOf(200))!;
    // Everything else the storey charges before the scan is the same for both; half the pieces' reads
    // (two per piece) is the bound, so it holds with room to spare and fails on no charge at all.
    expect(large - small).toBeGreaterThanOrEqual(Math.floor((2 * (399 - 3)) / RING_READS_PER_STEP));
  });

  it("a budget the large stair's pieces would cross stops the scan before piecesOf allocates them", () => {
    spy.preset = 0;
    const small = stepsAtPieces(BLOCK)!;
    // Leave ten steps past what the small stair spends before its pieces are built.
    spy.preset = MAX_EVAL_STEPS - small - 10;
    try {
      expect(stepsAtPieces(BLOCK)).toBeDefined();
      spy.pieces = [];
      const [f] = woflvFacts([storey([blockOf(200)])], [[BANDS]]);
      expect(spy.pieces.filter((p) => p.id === "s")).toEqual([]);
      expect(f!.rooms[0]).toMatchObject({ withheld: "coverage", withheld_by: ["budget"] });
    } finally {
      spy.preset = 0;
    }
  });

  it("a void's parts are charged before the first of them is copied", () => {
    spy.preset = 0;
    const at = (n: number): number => {
      const v = voidOf(n);
      spy.rects = [];
      woflvFacts([storey([column, v])], [[BANDS]]);
      const parts = new Set<unknown>(v.parts);
      const first = spy.rects.find((r) => parts.has(r.arg));
      expect(first).toBeDefined();
      return first!.at;
    };
    expect(at(400) - at(1)).toBeGreaterThanOrEqual(Math.floor((2 * 399) / RING_READS_PER_STEP));
  });

  it("another element's `flights` or `parts` never disarms the meter: the budget still stops the stair", () => {
    spy.preset = 0;
    const small = stepsAtPieces(BLOCK)!;
    spy.preset = MAX_EVAL_STEPS - small - 10;
    try {
      // A plugin element may carry fields of these names that are no list: their `length` is undefined.
      for (const odd of [{ flights: 2 }, { parts: {} }]) {
        const gizmo = { kind: "gizmo", id: "g", at: { x: 0, y: 0 }, size: { w: 10, h: 10 }, ...odd };
        spy.pieces = [];
        const [f] = woflvFacts([storey([gizmo as unknown as ResolvedElement, blockOf(200)])], [[BANDS]]);
        expect(spy.pieces.filter((p) => p.id === "s")).toEqual([]);
        expect(f!.rooms[0]).toMatchObject({ withheld: "coverage", withheld_by: ["budget"] });
      }
    } finally {
      spy.preset = 0;
    }
  });
});
