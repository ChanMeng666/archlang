/**
 * `compile()` notes the whole plan's cap on the room-label relocation once, at the first storey that met
 * it, as `W_LABEL_LIMIT` words it for the plan (card RM9.187; RM9.178, RM-D264/D265): the storeys before
 * it are not named, the storeys after it are not noted again, and the plan still draws.
 *
 * The plan's cap ({@link MAX_LABEL_WORK_TOTAL}) is past five storeys at a storey's own cap, so a real
 * input that meets it is six storeys packed full (742,112,000 reads, about 8 s when #1666 measured it).
 * Here the cap is met instead through the meter's own offset for the counts the storeys before a compile
 * have taken (`meterDraw`'s `total`, `src/draw-meter.ts`), which `compile()` leaves at 0: `vi.mock` hands
 * it one, for `compile()`'s drawing alone (the only call that passes no `total` and is not held), so the
 * plan of a few small storeys runs out where a plan of hundreds of millions of reads would. Nothing in
 * `src/` changes for it; the note's words and its `prior` are `compile()`'s own, `prior` including the offset.
 */

import { describe, expect, it, vi } from "vitest";
import { type LabelStop, MAX_LABEL_WORK, MAX_LABEL_WORK_TOTAL } from "../src/draw-meter.js";
import { compile } from "../src/index.js";

const { state } = vi.hoisted(() => ({
  state: { total: undefined as number | undefined, used: [] as number[], stops: [] as LabelStop[] },
}));

vi.mock("../src/draw-meter.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/draw-meter.js")>();
  return {
    ...real,
    meterDraw: (...args: Parameters<typeof real.meterDraw>) => {
      const [fn, start, total, hold] = args;
      // `compile()`'s drawing: no offsets and not held (`lint()`'s own drawing passes its run's `total`).
      const ours = start === undefined && total === undefined && !hold;
      const out = ours
        ? real.meterDraw(fn, undefined, state.total === undefined ? undefined : [0, 0, 0, state.total])
        : real.meterDraw(...args);
      if (ours) [state.used, state.stops] = [out.used, out.stops];
      return out;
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

/** `src` compiled with the plan's run starting at `total` reads; what its drawing counted to its stops. */
const run = (src: string, total?: number) => {
  state.total = total;
  try {
    const out = compile(src, { noCache: true });
    return {
      out,
      used: state.used[3]!,
      stops: state.stops,
      notes: out.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT"),
    };
  } finally {
    state.total = undefined;
  }
};

/** The note `compile()` gives the plan's cap, met at `level` after the storeys before it took `prior`. */
const wholeNote = (prior: number, level?: number) =>
  `Moving the room labels${level === undefined ? "" : ` of level ${level}`} clear of what is drawn takes the plan past ${MAX_LABEL_WORK_TOTAL} reads, the most one plan may take (the storeys before it took ${prior}); the labels not yet moved stay where they are drawn, as may those of the storeys after it. Draw fewer rooms or storeys`;

describe("W_LABEL_LIMIT for the whole plan, at the compile() layer (card RM9.187)", () => {
  // One storey's relocation, uncapped: 36 labels, each moved off its column (220,837 reads when measured).
  const x = run(plan()).used;
  const three = plan(3);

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
