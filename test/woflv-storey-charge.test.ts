/**
 * The storey scan of `describe --facts woflv` (card RM9.158, `storeyOf` in `src/analyze/woflv.ts`) charges
 * the step meter for every rectangle it allocates BEFORE it allocates it: a stair's pieces (`piecesOf`,
 * counted first by `pieceCount`) and a void's parts.
 *
 * `piecesOf` and the wall-band read are wrapped to note the meter (`currentSteps`) as each call starts,
 * and the storey's meter can be started part-spent (`withStepMeter`'s `used`, here `spy.preset`), so a
 * small budget is left. On the code before the card the pieces were charged nothing, so a 399-piece stair
 * reached `piecesOf` with the same count spent as a 3-piece one, and a budget that stops the large stair's
 * charge did not stop its allocation.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it, vi } from "vitest";

const spy = vi.hoisted(() => ({
  preset: 0,
  pieces: [] as { id: string; at: number }[],
  bands: [] as number[],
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
vi.mock("../src/analyze/net-area-memo.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/analyze/net-area-memo.js")>();
  const { currentSteps } = await import("../src/expr.js");
  return {
    ...real,
    storeyNetAreaBands: (...a: Parameters<typeof real.storeyNetAreaBands>) => {
      spy.bands.push(currentSteps());
      return real.storeyNetAreaBands(...a);
    },
  };
});

import { resolvePlan } from "../src/index.js";
import type { HeadroomMeasure } from "../src/analyze/headroom.js";
import { woflvFacts } from "../src/analyze/woflv.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import type { ResolvedElement, ResolvedPlan, RVoid } from "../src/ir.js";
import { isBlockStair, pieceCount, piecesOf, type RBlockStair, type RVertical } from "../src/vertical.js";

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
const STRAIGHT = (
  resolvePlan(GABLE.replace("  roof", "  stair id=s at (2000,1000) size 1000x2500 dir up\n  roof")).ir as ResolvedPlan
).elements.find((e) => e.kind === "stair") as RVertical;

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
  it("pieceCount is the length of piecesOf, read without building it", () => {
    const odd = { ...BLOCK, landings: [BLOCK.landings[0]!, BLOCK.landings[0]!, BLOCK.landings[0]!] };
    const bare = { ...BLOCK, landings: [] };
    for (const v of [STRAIGHT, BLOCK, blockOf(7), odd, bare] as RVertical[]) {
      expect(pieceCount(v)).toBe(piecesOf(v).length);
    }
    expect(isBlockStair(BLOCK) && pieceCount(BLOCK)).toBe(3);
    expect(pieceCount(blockOf(200))).toBe(399);
  });

  it("a stair's pieces are charged before piecesOf runs: 399 pieces reach it later on the meter than 3", () => {
    spy.preset = 0;
    const small = stepsAtPieces(BLOCK)!;
    const large = stepsAtPieces(blockOf(200))!;
    // Everything else the storey charges before the scan is the same for both.
    expect(large - small).toBeGreaterThanOrEqual(Math.floor((4 * (399 - 3)) / RING_READS_PER_STEP));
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

  it("a void's parts are charged in the scan, before the wall bands are read", () => {
    spy.preset = 0;
    const at = (n: number): number => {
      spy.bands = [];
      woflvFacts([storey([column, voidOf(n)])], [[BANDS]]);
      expect(spy.bands).toHaveLength(1);
      return spy.bands[0]!;
    };
    expect(at(400) - at(1)).toBeGreaterThanOrEqual(Math.floor((4 * 399) / RING_READS_PER_STEP));
  });
});
