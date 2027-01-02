/**
 * `compile()` notes the whole plan's cap on the room-label relocation once, at the first storey that met
 * it, as `W_LABEL_LIMIT` words it for the plan (card RM9.187; RM9.178, RM-D264/D265): the storeys before
 * it are not named, the storeys after it are not noted again, and the plan still draws.
 *
 * The plan's cap ({@link MAX_LABEL_WORK_TOTAL}) is past five storeys at a storey's own cap, so a real
 * input that meets it is six storeys packed full (742,112,000 reads, about 8 s when #1666 measured it).
 * Here the cap is met instead through the meter's own offset for the counts the storeys before a compile
 * have taken (`meterDraw`'s `total`, `src/draw-meter.ts`), which `compile()` leaves at 0: `vi.mock` hands
 * it one, for `compile()`'s drawing alone (the outermost call that passes no offsets and is not held;
 * each compile is checked to make exactly one), so the plan of a few small storeys runs out where a plan
 * of hundreds of millions of reads would. A storey's own cap is met the same way, through each storey's
 * starting count (`start`). Nothing in `src/` changes for it; the note's words and its `prior` are
 * `compile()`'s own, `prior` including the offset.
 */

import { beforeAll, describe, expect, it, vi } from "vitest";
import { type LabelStop, MAX_LABEL_WORK, MAX_LABEL_WORK_TOTAL } from "../src/draw-meter.js";
import { compile } from "../src/index.js";

const { state } = vi.hoisted(() => ({
  state: {
    start: undefined as number | undefined,
    total: undefined as number | undefined,
    depth: 0,
    calls: 0,
    used: [] as number[],
    stops: [] as LabelStop[],
  },
}));

vi.mock("../src/draw-meter.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/draw-meter.js")>();
  return {
    ...real,
    meterDraw: (...args: Parameters<typeof real.meterDraw>) => {
      const [fn, start, total, hold] = args;
      // `compile()`'s drawing: no offsets and not held (`lint()`'s own drawing passes its run's `total`),
      // and the outermost such call (a nested compile, a plugin's, draws under its own meter).
      const ours = state.depth === 0 && start === undefined && total === undefined && !hold;
      if (!ours) return real.meterDraw(...args);
      state.calls++;
      state.depth++;
      try {
        const at = (n?: number) => (n === undefined ? undefined : [0, 0, 0, n]);
        const out = real.meterDraw(fn, at(state.start), at(state.total));
        [state.used, state.stops] = [out.used, out.stops];
        return out;
      } finally {
        state.depth--;
      }
    },
  };
});

/** `n` × `n` rooms each with a column under its label, so every label is moved off it (`pillars`, `test/drawing-meter.test.ts`). */
const pillars = (n: number): string =>
  `    for i in 0..${n} {\n      for j in 0..${n} {\n        room at (i * 4000, j * 3000) size 4000x3000 label "Living"\n        column at (i * 4000 + 1500, j * 3000 + 1000) size 1000x1000\n      }\n    }`;

/** A plan of `n` storeys, each `pillars(6)`; with `n` undefined, that one storey with no `level`. */
const plan = (n?: number): string =>
  n === undefined
    ? `plan "Pillars" {\n  units mm\n${pillars(6)}\n}\n`
    : `plan "Pillars" {\n  units mm\n${Array.from({ length: n }, (_, k) => `  level ${k} {\n${pillars(6)}\n  }`).join("\n")}\n}\n`;

/**
 * `src` compiled with the plan's run starting at `total` reads and each storey at `start`; what its
 * drawing counted to its stops.
 */
const run = (src: string, total?: number, start?: number) => {
  Object.assign(state, { start, total, depth: 0, calls: 0, used: [], stops: [] });
  try {
    const out = compile(src, { noCache: true });
    // The offsets reached `compile()`'s drawing, and only it.
    expect(state.calls).toBe(1);
    return {
      out,
      used: state.used[3]!,
      stops: state.stops,
      notes: out.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT"),
    };
  } finally {
    state.start = state.total = undefined;
  }
};

/** The note `compile()` gives the plan's cap, met at `level` after the storeys before it took `prior`. */
const wholeNote = (prior: number, level?: number) =>
  `Moving the room labels${level === undefined ? "" : ` of level ${level}`} clear of what is drawn takes the plan past ${MAX_LABEL_WORK_TOTAL} reads, the most one plan may take (the storeys before it took ${prior}); the labels not yet moved stay where they are drawn, as may those of the storeys after it; a polygon's label not yet placed stands at its centroid, and a piece's that does not fit there is left out. Draw fewer rooms, labelled polygons or storeys, or give the polygons fewer vertices`;

/** The note `compile()` gives a storey's own cap, met at `level`. */
const storeyNote = (level: number) =>
  `Moving the room labels of level ${level} clear of what is drawn takes more than ${MAX_LABEL_WORK} reads, the most one storey may take; the labels not yet moved stay where they are drawn; a polygon's label not yet placed stands at its centroid, and a piece's that does not fit there is left out. Draw fewer rooms or labelled polygons on the storey, give the polygons fewer vertices, or split the storey`;

describe("W_LABEL_LIMIT for the whole plan, at the compile() layer (card RM9.187)", () => {
  const three = plan(3);
  // One storey's relocation, uncapped: 36 labels, each moved off its column (220,837 reads when measured).
  let x = 0;
  beforeAll(() => {
    x = run(plan()).used;
  });

  it("each storey counts the same, and a plan under the caps draws with no note", () => {
    expect(x).toBeGreaterThan(100_000);
    expect(x).toBeLessThan(MAX_LABEL_WORK);
    const free = run(three);
    expect(free.used).toBe(3 * x);
    expect(free.notes).toEqual([]);
    expect(free.out.errors).toEqual([]);
    expect(free.out.pages).toHaveLength(3);
  });

  it("the plan's cap met at a storey is noted once there, worded for the plan, and the plan draws", () => {
    // The run has all but one storey and a half left: level 0 relocates whole, level 1 stops halfway at
    // the plan's cap, and level 2 stops at its first read, the plan's cap met already.
    const total = MAX_LABEL_WORK_TOTAL - x - Math.floor(x / 2);
    const { out, used, stops, notes } = run(three, total);
    expect(used).toBeGreaterThan(x);
    expect(used).toBeLessThanOrEqual(x + Math.floor(x / 2));
    // Both later storeys met the plan's cap; the note is given at the first alone.
    expect(stops.map((s) => [s.level, s.whole])).toEqual([
      [1, true],
      [2, true],
    ]);
    expect(stops[0]!.prior).toBe(total + x);
    expect(out.errors).toEqual([]);
    expect(out.pages).toHaveLength(3);
    expect(out.pages!.every((p) => p.svg.length > 0)).toBe(true);
    expect(notes).toEqual([
      {
        severity: "warning",
        message: wholeNote(total + x, 1),
        code: "W_LABEL_LIMIT",
        span: out.ast!.headerSpan,
        level: 1,
      },
    ]);
  });

  it("the run's cap is exact: a plan that ends on it has no note, one read more notes the last storey", () => {
    const at = run(three, MAX_LABEL_WORK_TOTAL - 3 * x);
    expect([at.used, at.notes]).toEqual([3 * x, []]);
    const past = run(three, MAX_LABEL_WORK_TOTAL - 3 * x + 1);
    expect(past.notes.map((d) => [d.level, d.message])).toEqual([[2, wholeNote(MAX_LABEL_WORK_TOTAL - x + 1, 2)]]);
  });

  // A storey that meets its own cap is noted for itself, and the plan's cap met at a later storey of the
  // same compile is noted too, once: each storey starts half a storey's reads below its own cap, so
  // level 0 stops at that cap; the run has a storey's half and quarter left, so level 1 stops at the plan's.
  it("a storey's own cap and the plan's, met in one compile, are each noted", () => {
    const start = MAX_LABEL_WORK - Math.floor(x / 2);
    const total = MAX_LABEL_WORK_TOTAL - Math.floor(x / 2) - Math.floor(x / 4);
    const { out, stops, notes } = run(three, total, start);
    expect(stops.map((s) => [s.level, s.whole])).toEqual([
      [0, false],
      [1, true],
      [2, true],
    ]);
    // Level 1's `prior` is the run's offset and what level 0 read before its own cap stopped it.
    expect(stops[1]!.prior).toBeGreaterThan(total);
    expect(stops[1]!.prior).toBeLessThanOrEqual(total + Math.floor(x / 2));
    expect(out.errors).toEqual([]);
    expect(out.pages).toHaveLength(3);
    expect(notes.map((d) => [d.level, d.message])).toEqual([
      [0, storeyNote(0)],
      [1, wholeNote(stops[1]!.prior, 1)],
    ]);
  });

  it("a plan of one storey that meets the plan's cap is noted for the plan, naming no storey", () => {
    const total = MAX_LABEL_WORK_TOTAL - Math.floor(x / 2);
    const { out, notes } = run(plan(), total);
    expect(out.errors).toEqual([]);
    expect(out.svg.length).toBeGreaterThan(0);
    expect(notes).toEqual([
      { severity: "warning", message: wholeNote(total), code: "W_LABEL_LIMIT", span: out.ast!.headerSpan },
    ]);
  });
});
