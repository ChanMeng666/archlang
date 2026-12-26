/** GridIndex; room-overlap grid ≡ O(n²) (T3.7); room-overlap listing cap; GridIndex extreme extents, `cellsSpanned`, `cellsFilled`, `overflows`, `rangeCells` and the fallback's `pay`; overlapIndex ≡ a full scan; costedOverlapIndex pays each walked cell (RM9.147) and prices its fallback (RM9.148). */

import { resolvePlan } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { compile } from "../src/index.js";
import {
  boxesMeet,
  cellsFilled,
  cellsSpanned,
  CELL_FILL_READS,
  CELL_WALK_READS,
  costedOverlapIndex,
  fillReads,
  GridIndex,
  MAX_CELLS_PER_BOX,
  overflows,
  overlapIndex,
} from "../src/geometry/grid-index.js";
import { buildLintContext } from "../src/lint/context.js";
import { boundaryNoWall } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP } from "../src/geometry/polygon.js";
import { MAX_OVERLAP_PAIRS_LISTED, type RRoom } from "../src/ir.js";
import { roomOverlapNamer } from "../src/naming.js";
import { classifyLabelUses } from "../src/vocabulary.js";
import { runs } from "./setup/fast-check.js";

/** The wording of a pair, from the one builder `checkRoomOverlaps` uses (since PS2.29 a message
 *  names rooms by what the plan knows of them, never by id). These tests are about WHICH pairs
 *  are listed and in what order; the rooms are `r0`, `r1`, … in source order. */
function pairText(src: string): (a: number, b: number) => string {
  const rooms = resolvePlan(src).ir!.elements.filter((e): e is RRoom => e.kind === "room");
  const text = roomOverlapNamer(rooms, (x) =>
    x.uses && x.uses.length > 0 ? x.uses : classifyLabelUses(x.label ?? x.id).uses,
  );
  return (a, b) => text(rooms[a]!, rooms[b]!);
}

describe("GridIndex", () => {
  it("returns items whose cells intersect the query box (deduped, deterministic)", () => {
    const g = new GridIndex<string>(100);
    g.insert({ minX: 0, minY: 0, maxX: 250, maxY: 50 }, "a"); // spans several cells
    g.insert({ minX: 1000, minY: 1000, maxX: 1050, maxY: 1050 }, "b"); // far away
    const near = g.queryBox({ minX: 10, minY: 10, maxX: 20, maxY: 20 });
    expect(near).toEqual(["a"]); // 'a' once (not duplicated across its cells), not 'b'
    expect(g.queryBox({ minX: 1010, minY: 1010, maxX: 1020, maxY: 1020 })).toEqual(["b"]);
  });

  it("a query box of half-size r contains every item within distance r of a point", () => {
    // Property: for a point p and an item box, if the item's nearest point to p is
    // within r, the query box [p±r] returns it (superset completeness).
    const g = new GridIndex<number>(37);
    const boxes = [
      { minX: 500, minY: 500, maxX: 520, maxY: 520 },
      { minX: -300, minY: 40, maxX: -280, maxY: 60 },
    ];
    boxes.forEach((b, i) => {
      g.insert(b, i);
    });
    const p = { x: 0, y: 0 };
    const r = 600;
    const got = new Set(g.queryBox({ minX: p.x - r, minY: p.y - r, maxX: p.x + r, maxY: p.y + r }));
    // box 0 nearest point (500,500) is ~707 away (> r) — may or may not appear;
    // box 1 nearest point (-280,40)..( -300 within x) is < 600 → must appear.
    expect(got.has(1)).toBe(true);
  });
});

/**
 * The grid-accelerated room-overlap check (T3.7) must emit the exact same set of
 * W_ROOM_OVERLAP warnings, in the same order, as the former O(n²) double loop.
 * We compile random room sets and compare against a brute-force reference.
 */
describe("room-overlap grid ≡ O(n²) (T3.7)", () => {
  const roomGen = fc.record({
    x: fc.integer({ min: 0, max: 4000 }),
    y: fc.integer({ min: 0, max: 4000 }),
    w: fc.integer({ min: 100, max: 2500 }),
    h: fc.integer({ min: 100, max: 2500 }),
  });

  it("produces identical overlap warnings (set + order)", () => {
    fc.assert(
      fc.property(fc.array(roomGen, { maxLength: 14 }), (rooms) => {
        // grid 1 ⇒ integer coords pass through snapping unchanged.
        const src =
          `plan "R" { units mm grid 1\n` +
          rooms.map((r, i) => `room id=r${i} at (${r.x},${r.y}) size ${r.w}x${r.h}`).join("\n") +
          `\n}`;
        const text = pairText(src);
        const { diagnostics } = compile(src, { noCache: true });
        const got = diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP").map((d) => d.message);

        // Brute-force reference, mirroring the former double loop exactly.
        const want: string[] = [];
        for (let a = 0; a < rooms.length; a++) {
          for (let b = a + 1; b < rooms.length; b++) {
            const r1 = rooms[a]!;
            const r2 = rooms[b]!;
            const ox = Math.max(0, Math.min(r1.x + r1.w, r2.x + r2.w) - Math.max(r1.x, r2.x));
            const oy = Math.max(0, Math.min(r1.y + r1.h, r2.y + r2.h) - Math.max(r1.y, r2.y));
            if (ox > 1 && oy > 1) want.push(text(a, b));
          }
        }
        expect(got).toEqual(want);
      }),
      { numRuns: runs(300) },
    );
  });
});

/**
 * Resource caps: a pile of identical rooms is n(n-1)/2 overlapping pairs. The listing is
 * capped at MAX_OVERLAP_PAIRS_LISTED in the exact order the uncapped check used, and one
 * summary diagnostic counts the rest — memory stays O(n), never O(pairs).
 */
describe("room-overlap listing cap", () => {
  const stack = (n: number): string =>
    `plan "S" { units mm grid 1\n` +
    Array.from({ length: n }, (_, i) => `room id=r${i} at (0,0) size 2000x2000`).join("\n") +
    `\n}`;

  it("lists exactly K pairs in (a,b) order, then one correct summary", () => {
    const n = 150;
    const text = pairText(stack(n));
    const msgs = compile(stack(n), { noCache: true })
      .diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP")
      .map((d) => d.message);
    const total = (n * (n - 1)) / 2;
    expect(msgs).toHaveLength(MAX_OVERLAP_PAIRS_LISTED + 1);
    const want: string[] = [];
    for (let a = 0; a < n && want.length < MAX_OVERLAP_PAIRS_LISTED; a++) {
      for (let b = a + 1; b < n && want.length < MAX_OVERLAP_PAIRS_LISTED; b++) {
        want.push(text(a, b));
      }
    }
    expect(msgs.slice(0, MAX_OVERLAP_PAIRS_LISTED)).toEqual(want);
    expect(msgs[MAX_OVERLAP_PAIRS_LISTED]).toBe(
      `…and ${total - MAX_OVERLAP_PAIRS_LISTED} more room pairs overlap (first ${MAX_OVERLAP_PAIRS_LISTED} listed)`,
    );
  });

  it("emits no summary at or under the cap", () => {
    const msgs = compile(stack(20), { noCache: true })
      .diagnostics.filter((d) => d.code === "W_ROOM_OVERLAP")
      .map((d) => d.message);
    expect(msgs).toHaveLength(190);
    expect(msgs.some((m) => m.startsWith("…and"))).toBe(false);
  });
});

/** A box wider than MAX_CELLS_PER_BOX cells goes to the overflow list; a query wider than
 *  the populated cells is answered from the populated buckets — neither enumerates cells. */
describe("GridIndex extreme extents", () => {
  it("indexes a 10^12-wide box without enumerating its cells, and still finds it", () => {
    const g = new GridIndex<string>(100);
    g.insert({ minX: 0, minY: 0, maxX: 1e12, maxY: 200 }, "wall");
    g.insert({ minX: 500, minY: 0, maxX: 600, maxY: 50 }, "near");
    expect(g.queryBox({ minX: 520, minY: 10, maxX: 530, maxY: 20 })).toEqual(["near", "wall"]);
    const seen: string[] = [];
    g.forEach({ minX: 5e11, minY: 0, maxX: 5e11 + 10, maxY: 10 }, (i) => seen.push(i));
    expect(seen).toEqual(["wall"]);
  });

  it("keeps a NaN or infinite box in the overflow list (every query returns it) and drops an inverted one", () => {
    // EH2.10 review: a box reaching to infinity (an `Infinity` ruleset depth) meets every query, so
    // dropping it lost a scan's answer. It is returned after the bucketed items; the caller's exact
    // test decides. A finite inverted box meets nothing and is still dropped.
    const g = new GridIndex<string>(100);
    g.insert({ minX: NaN, minY: 0, maxX: 10, maxY: 10 }, "nan");
    g.insert({ minX: 0, minY: 0, maxX: Infinity, maxY: 10 }, "inf");
    g.insert({ minX: 500, minY: 0, maxX: 10, maxY: 10 }, "inverted");
    g.insert({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, "ok");
    expect(g.queryBox({ minX: 0, minY: 0, maxX: 5, maxY: 5 })).toEqual(["ok", "nan", "inf"]);
    expect(g.queryBox({ minX: 9e5, minY: 9e5, maxX: 9e5 + 1, maxY: 9e5 + 1 })).toEqual(["nan", "inf"]);
    expect(g.queryBox({ minX: -1e12, minY: -1e12, maxX: 1e12, maxY: 1e12 })).toEqual(["ok", "nan", "inf"]);
    const seen: string[] = [];
    g.forEach({ minX: 9e5, minY: 9e5, maxX: 9e5 + 1, maxY: 9e5 + 1 }, (i) => seen.push(i));
    expect(seen).toEqual(["nan", "inf"]);
  });

  it("overlapIndex returns a non-finite box for every query, and every box for a non-finite query", () => {
    const query = overlapIndex([
      { minX: 0, minY: 0, maxX: 10, maxY: 10 },
      { minX: 0, minY: -Infinity, maxX: 10, maxY: Infinity },
      null,
      { minX: NaN, minY: 0, maxX: 10, maxY: 10 },
      { minX: 500, minY: 500, maxX: 510, maxY: 510 },
    ]);
    expect(query({ minX: 1e6, minY: 1e6, maxX: 1e6 + 1, maxY: 1e6 + 1 })).toEqual([1, 3]);
    expect(query({ minX: 2, minY: 2, maxX: 3, maxY: 3 })).toEqual([0, 1, 3]);
    expect(query({ minX: 0, minY: 0, maxX: Infinity, maxY: 1 })).toEqual([0, 1, 3, 4]);
    expect(query({ minX: NaN, minY: 0, maxX: 1, maxY: 1 })).toEqual([0, 1, 3, 4]);
  });

  it("a huge query box returns the populated buckets in the same order as a cell walk", () => {
    const a = new GridIndex<number>(10);
    const b = new GridIndex<number>(10);
    for (let i = 0; i < 6; i++) {
      const box = { minX: i * 30, minY: (5 - i) * 30, maxX: i * 30 + 5, maxY: (5 - i) * 30 + 5 };
      a.insert(box, i);
      b.insert(box, i);
    }
    const small = { minX: 0, minY: 0, maxX: 400, maxY: 400 };
    const huge = { minX: -1e12, minY: -1e12, maxX: 1e12, maxY: 1e12 };
    expect(a.queryBox(huge)).toEqual(b.queryBox(small));
  });

  // Card RM9.128: the cells an insert fills, known before it fills them. A point query visits an item once
  // per cell it was bucketed into, so walking every cell of the box counts them; an overflowed item is
  // visited once, from the overflow list, and counts as the cap.
  it("cellsSpanned is the cells insert buckets a box into, capped, and 0 for a dropped box", () => {
    const filled = (box: { minX: number; minY: number; maxX: number; maxY: number }, cell: number): number => {
      const g = new GridIndex<number>(cell);
      g.insert(box, 0);
      let n = 0;
      g.forEach(box, () => n++);
      return n;
    };
    for (const [box, cell] of [
      [{ minX: 0, minY: 0, maxX: 250, maxY: 50 }, 100],
      [{ minX: -0.5, minY: -0.5, maxX: 0.5, maxY: 0.5 }, 1],
      [{ minX: 0, minY: 0, maxX: 700, maxY: 700 }, 6.47],
      [{ minX: -1e3, minY: 3, maxX: 1e3, maxY: 3 }, 7],
    ] as const) {
      expect(cellsSpanned(box, cell), JSON.stringify(box)).toBe(filled(box, cell));
    }
    expect(cellsSpanned({ minX: 0, minY: 0, maxX: 700, maxY: 700 }, 6.47)).toBe(109 * 109);
    // Past the cap, and a box that cannot be bucketed: the overflow list, charged as the cap.
    expect(filled({ minX: 0, minY: 0, maxX: 1e12, maxY: 200 }, 100)).toBe(1);
    expect(cellsSpanned({ minX: 0, minY: 0, maxX: 1e12, maxY: 200 }, 100)).toBe(MAX_CELLS_PER_BOX);
    expect(cellsSpanned({ minX: Number.NaN, minY: 0, maxX: 10, maxY: 10 }, 100)).toBe(MAX_CELLS_PER_BOX);
    expect(cellsSpanned({ minX: 0, minY: 0, maxX: Infinity, maxY: 10 }, 100)).toBe(MAX_CELLS_PER_BOX);
    expect(cellsSpanned({ minX: 500, minY: 0, maxX: 10, maxY: 10 }, 100)).toBe(0);
    // Asked in `insert`'s order: an infinite extent overflows even when the box is also inverted, and a
    // one-cell box whose indices are past stepping (2^60) overflows however few cells it spans.
    for (const box of [
      { minX: 0, minY: 0, maxX: -Infinity, maxY: 10 },
      { minX: 2 ** 60, minY: 0, maxX: 2 ** 60, maxY: 10 },
    ]) {
      expect(cellsSpanned(box, 100), JSON.stringify(box)).toBe(MAX_CELLS_PER_BOX);
      const g = new GridIndex<string>(100);
      g.insert(box, "x");
      expect(g.queryBox({ minX: 5e5, minY: 5e5, maxX: 5e5 + 1, maxY: 5e5 + 1 }), JSON.stringify(box)).toEqual(["x"]);
    }
  });

  // Card RM9.130: what the joinery's split phase charges an insert. A bucketed box fills its cells, the
  // cap's worth included; a box past the cap or that cannot be bucketed is one overflow entry.
  it("cellsFilled is the cells insert fills: cellsSpanned when bucketed, one for an overflow entry", () => {
    const filled = (box: { minX: number; minY: number; maxX: number; maxY: number }, cell: number): number => {
      const g = new GridIndex<number>(cell);
      g.insert(box, 0);
      let n = 0;
      g.forEach(box, () => n++);
      return n;
    };
    for (const [box, cell] of [
      [{ minX: 0, minY: 0, maxX: 250, maxY: 50 }, 100],
      [{ minX: 0, minY: 0, maxX: 700, maxY: 700 }, 6.47],
      [{ minX: 0, minY: 0, maxX: 12_799, maxY: 12_799 }, 100],
    ] as const) {
      expect(cellsFilled(box, cell), JSON.stringify(box)).toBe(filled(box, cell));
      expect(cellsFilled(box, cell)).toBe(cellsSpanned(box, cell));
    }
    expect(cellsFilled({ minX: 0, minY: 0, maxX: 12_799, maxY: 12_799 }, 100)).toBe(MAX_CELLS_PER_BOX);
    for (const box of [
      { minX: 0, minY: 0, maxX: 12_799, maxY: 12_800 },
      { minX: 0, minY: 0, maxX: 1e12, maxY: 200 },
      { minX: Number.NaN, minY: 0, maxX: 10, maxY: 10 },
      { minX: 0, minY: 0, maxX: Infinity, maxY: 10 },
      { minX: 0, minY: 0, maxX: -Infinity, maxY: 10 },
      { minX: 2 ** 60, minY: 0, maxX: 2 ** 60, maxY: 10 },
    ]) {
      expect(cellsFilled(box, 100), JSON.stringify(box)).toBe(1);
    }
    expect(cellsFilled({ minX: 500, minY: 0, maxX: 10, maxY: 10 }, 100)).toBe(0);
  });

  // Card RM9.183: `rangeCells` counts 0 for a range inverted on one axis, so no column of it is looked up.
  it("a range inverted on one axis looks up no column, and still returns the overflow list", () => {
    const g = new GridIndex<number>(100);
    g.insert({ minX: 0, minY: 0, maxX: 5000, maxY: 50 }, 0);
    g.insert({ minX: 0, minY: 0, maxX: 1e12, maxY: 50 }, 1);
    const buckets = (g as unknown as { buckets: Map<number, unknown> }).buckets;
    let looked = 0;
    buckets.get = (k) => {
      looked++;
      return Map.prototype.get.call(buckets, k);
    };
    for (const q of [
      { minX: 0, minY: 500, maxX: 5000, maxY: 10 },
      { minX: 5000, minY: 0, maxX: 0, maxY: 10 },
    ]) {
      expect(g.takesFallback(q)).toBe(false);
      expect(g.rangeCells(q)).toBe(0);
      expect(g.queryBox(q)).toEqual([1]);
      const lists: (readonly number[])[] = [];
      g.forEachBucket(q, (b) => lists.push(b));
      expect(lists).toEqual([[1]]);
    }
    expect(looked).toBe(0);
    expect(g.queryBox({ minX: 0, minY: 0, maxX: 50, maxY: 50 })).toEqual([0, 1]);
    expect(looked).toBe(1);
  });

  // Card RM9.183: the unpriced fallback (the joinery's split) sorted every key again on every query, which
  // its count did not pay for. It sorts once, and again only the lists an insert added a key to.
  it("the unpriced fallback sorts its keys once, not once a query, and answers as before after an insert", () => {
    const g = new GridIndex<number>(100);
    const at = (x: number, y: number) => ({ minX: x * 100, minY: y * 100, maxX: x * 100 + 50, maxY: y * 100 + 50 });
    const cells = Array.from({ length: 60 }, (_, i) => [(i * 7) % 12, (i * 11) % 5] as const);
    for (const [i, [x, y]] of cells.entries()) g.insert(at(x, y), i);
    const all = { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 };
    expect(g.takesFallback(all)).toBe(true);
    const byCell = (cs: readonly (readonly [number, number])[]): number[] =>
      cs.map((_, i) => i).sort((a, b) => cs[a]![0] - cs[b]![0] || cs[a]![1] - cs[b]![1] || a - b);
    const sort = Array.prototype.sort;
    const run = (): { sorts: number; reads: number; items: number[] } => {
      const items: number[] = [];
      let sorts = 0;
      let reads = 0;
      Array.prototype.sort = function <T>(this: T[], cmp?: (a: T, b: T) => number) {
        sorts++;
        return sort.call(this, cmp) as T[];
      } as typeof Array.prototype.sort;
      try {
        g.forEach(
          all,
          (i) => items.push(i),
          (n) => (reads += n),
        );
      } finally {
        Array.prototype.sort = sort;
      }
      return { sorts, reads, items };
    };
    const first = run();
    expect(first.items).toEqual(byCell(cells));
    expect(first.sorts).toBe(1 + 12);
    // The 12 columns, their 60 rows and the 60 entries, on every query alike.
    expect(run()).toEqual({ sorts: 0, reads: 132, items: first.items });
    expect(first.reads).toBe(132);
    // A new row sorts its column alone; a new column, the columns and every column's rows again.
    g.insert(at(3, 9), 60);
    const more = [...cells, [3, 9] as const];
    expect(run()).toMatchObject({ sorts: 1, items: byCell(more) });
    g.insert(at(-2, 1), 61);
    expect(run()).toMatchObject({ sorts: 1 + 13, items: byCell([...more, [-2, 1] as const]) });
    expect(run().sorts).toBe(0);
  });

  // Card RM9.183: a later query read every column's key and every row's key in the columns it met. It
  // bisects the ordered keys, and reports the counts it always did.
  it("the unpriced fallback bisects its ordered keys", () => {
    const n = 4096;
    const g = new GridIndex<number>(100);
    const cell = (x: number, y: number) => ({ minX: x * 100, minY: y * 100, maxX: x * 100 + 50, maxY: y * 100 + 50 });
    for (let i = 0; i < n; i++) g.insert(cell(i, 0), i);
    for (let i = 1; i < n; i++) g.insert(cell(3000, i), n + i);
    // More rows than there are buckets, above the first 4,000: the fallback, over two columns.
    const q = { minX: 300_000, minY: 400_000, maxX: 300_150, maxY: 4_000_000 };
    expect(g.takesFallback(q)).toBe(true);
    const want = Array.from({ length: n - 4000 }, (_, k) => n + 4000 + k);
    expect(g.queryBox(q)).toEqual(want);
    // Count each key list's element reads through a proxy, the lists being in order by now.
    let read = 0;
    const counted = <T extends object>(list: T): T =>
      new Proxy(list, {
        get: (t, k) => {
          if (typeof k === "string" && /^\d+$/.test(k)) read++;
          return Reflect.get(t, k);
        },
      });
    const own = g as unknown as { order: { cx: number; rows: number[] }[] };
    const column = own.order.find((c) => c.cx === 3000)!;
    column.rows = counted(column.rows);
    own.order = counted(own.order);
    let reads = 0;
    const items: number[] = [];
    g.forEach(
      q,
      (i) => items.push(i),
      (r) => (reads += r),
    );
    expect(items).toEqual(want);
    // Two bisections of 4,096 keys (12 reads and one more), then the keys in range and the one past them.
    expect(read).toBeLessThanOrEqual(2 * 13 + 3 + 97);
    // The columns, the rows of the two in range, and the 96 entries: what it reported before.
    expect(reads).toBe(n + n + 1 + 96);
  });

  it("a range whose lower row is not a number has no row on the fallback, as in a scan", () => {
    const g = new GridIndex<number>(100);
    for (let i = 0; i < 5; i++) g.insert({ minX: 0, minY: i * 100, maxX: 50, maxY: i * 100 + 50 }, i);
    const q = { minX: 0, minY: Number.NaN, maxX: 1e9, maxY: 450 };
    expect(g.takesFallback(q)).toBe(true);
    expect(g.queryBox(q)).toEqual([]);
  });

  it("a box is paid a column once for each column it fills, and none on the overflow list", () => {
    expect(fillReads({ minX: 0, minY: 0, maxX: 450, maxY: 50 }, 100)).toBe(5 * CELL_FILL_READS + 5 * 36);
    expect(fillReads({ minX: 0, minY: 0, maxX: 50, maxY: 450 }, 100)).toBe(5 * CELL_FILL_READS + 36);
    expect(fillReads({ minX: 0, minY: 0, maxX: 1e12, maxY: 50 }, 100)).toBe(CELL_FILL_READS);
    expect(fillReads({ minX: 100, minY: 0, maxX: -1, maxY: 50 }, 100)).toBe(0);
    // A box left of zero fills the columns its floor says: -1 and 0.
    expect(fillReads({ minX: -50, minY: 0, maxX: 0, maxY: 50 }, 100)).toBe(2 * CELL_FILL_READS + 2 * 36);
  });

  // Card RM9.130 fix rounds 1 and 2: what a query walks, known before it walks, and which boxes overflow.
  it("rangeCells is the cells a query's range walks off the fallback; overflows is insert's verdict", () => {
    const g = new GridIndex<number>(100);
    g.insert({ minX: 0, minY: 0, maxX: 250, maxY: 50 }, 0); // 3 cells
    g.insert({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, 1); // 1 cell, shared
    g.insert({ minX: 0, minY: 0, maxX: 1e12, maxY: 50 }, 2); // overflow
    expect(g.overflowSize).toBe(1);
    const near = { minX: 0, minY: 0, maxX: 150, maxY: 150 };
    expect(g.takesFallback(near)).toBe(false);
    expect(g.rangeCells(near)).toBe(4);
    // A range past the buckets (3) plus 64 cells takes the fallback.
    expect(g.takesFallback({ minX: -10_000, minY: -10_000, maxX: 10_000, maxY: 10_000 })).toBe(true);
    expect(g.rangeCells({ minX: 500, minY: 0, maxX: 10, maxY: 10 })).toBe(0);
    for (const [box, over] of [
      [{ minX: 0, minY: 0, maxX: 250, maxY: 50 }, false],
      [{ minX: 0, minY: 0, maxX: 12_799, maxY: 12_799 }, false],
      [{ minX: 0, minY: 0, maxX: 12_799, maxY: 12_800 }, true],
      [{ minX: Number.NaN, minY: 0, maxX: 10, maxY: 10 }, true],
      [{ minX: 0, minY: 0, maxX: -Infinity, maxY: 10 }, true],
      [{ minX: 2 ** 60, minY: 0, maxX: 2 ** 60, maxY: 10 }, true],
      [{ minX: 500, minY: 0, maxX: 10, maxY: 10 }, false],
    ] as const) {
      expect(overflows(box, 100), JSON.stringify(box)).toBe(over);
      const h = new GridIndex<number>(100);
      h.insert(box, 0);
      expect(h.overflowSize, JSON.stringify(box)).toBe(over ? 1 : 0);
    }
  });

  // Card RM9.130 fix round 2: on the fallback, `pay` hears of each read before it is made: the column
  // count before the column keys, a column's row count before its rows, a bucket's length before its
  // items. A `pay` that throws ends the walk; off the fallback it is never called.
  it("forEach's pay is told each fallback read before it is made, and a throw stops the walk", () => {
    const g = new GridIndex<string>(100);
    g.insert({ minX: 0, minY: 0, maxX: 50, maxY: 150 }, "a"); // column 0, rows 0 and 1
    g.insert({ minX: 0, minY: 0, maxX: 50, maxY: 50 }, "b"); // column 0, row 0
    g.insert({ minX: 900, minY: 0, maxX: 950, maxY: 50 }, "c"); // column 9, row 0
    g.insert({ minX: 0, minY: 0, maxX: 1e12, maxY: 50 }, "o"); // overflow
    const far = { minX: -10_000, minY: -10_000, maxX: 10_000, maxY: 10_000 };
    expect(g.takesFallback(far)).toBe(true);
    const log: string[] = [];
    g.forEach(
      far,
      (item) => log.push(item),
      (n) => log.push(`pay ${n}`),
    );
    // The columns (2), column 0 (2 rows), column 9 (1 row); then each bucket before its items.
    expect(log).toEqual(["pay 2", "pay 2", "pay 1", "pay 2", "a", "b", "pay 1", "a", "pay 1", "c", "o"]);
    // A throw at the third report, column 9's row count: its rows are not read, nothing is visited.
    const seen: string[] = [];
    let calls = 0;
    expect(() =>
      g.forEach(
        far,
        (item) => seen.push(item),
        () => {
          if (++calls === 3) throw new Error("over");
        },
      ),
    ).toThrow("over");
    expect(seen).toEqual([]);
    // Off the fallback, never called.
    const near: string[] = [];
    g.forEach(
      { minX: 0, minY: 0, maxX: 150, maxY: 150 },
      (item) => near.push(item),
      () => near.push("pay"),
    );
    expect(near).toEqual(["a", "b", "a", "o"]);
  });
});

describe("overlapIndex ≡ a full scan (EH2.10: the lint rules' leaf and boundary queries)", () => {
  const box = fc
    .tuple(
      fc.integer({ min: -20_000, max: 20_000 }),
      fc.integer({ min: -20_000, max: 20_000 }),
      fc.integer({ min: 0, max: 6_000 }),
      fc.integer({ min: 0, max: 6_000 }),
    )
    .map(([x, y, w, h]) => ({ minX: x, minY: y, maxX: x + w, maxY: y + h }));
  it("returns exactly the meeting boxes' positions, ascending, nulls never", () => {
    fc.assert(
      fc.property(
        fc.array(fc.option(box, { nil: null }), { maxLength: 60 }),
        fc.array(box, { maxLength: 10 }),
        (bs, qs) => {
          const query = overlapIndex(bs);
          for (const q of qs) {
            const scan = bs.flatMap((b, i) => (b !== null && boxesMeet(b, q) ? [i] : []));
            expect(query(q)).toEqual(scan);
          }
        },
      ),
      { numRuns: runs(200) },
    );
  });

  it("a box touching the query at one edge or corner meets it (closed boxes)", () => {
    const query = overlapIndex([
      { minX: 0, minY: 0, maxX: 10, maxY: 10 },
      { minX: 10, minY: 10, maxX: 20, maxY: 20 },
      { minX: 10.5, minY: 0, maxX: 20, maxY: 5 },
    ]);
    expect(query({ minX: 10, minY: 10, maxX: 10, maxY: 10 })).toEqual([0, 1]);
  });
});

// Card RM9.147: a query's cell walk is paid CELL_WALK_READS a cell, as an insert's fill is paid
// CELL_FILL_READS, before the walk; it was one read a cell, about a twentieth of what it costs.
describe("costedOverlapIndex pays each cell a query walks", () => {
  it("charges the build, then rangeCells × CELL_WALK_READS before the first entry is visited", () => {
    const pays: number[] = [];
    const boxes = [
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      { minX: 0, minY: 0, maxX: 100, maxY: 100 },
      { minX: 1000, minY: 0, maxX: 1100, maxY: 100 },
    ];
    // Build at a 100 mm cell: 3 extents and their sort (3 + 3·2), a read a box to count its cells,
    // then the 4 + 4 + 4 cells the inserts fill and, asked for, their 2 + 2 + 2 columns at 36 reads a
    // column (RM9.183).
    costedOverlapIndex(boxes, (n) => pays.push(n), { columns: true });
    expect(pays).toEqual([9, 3, 12 * CELL_FILL_READS + 6 * 36]);
    pays.length = 0;
    const query = costedOverlapIndex(boxes, (n) => pays.push(n));
    expect(pays).toEqual([9, 3, 12 * CELL_FILL_READS]);
    pays.length = 0;
    // Columns 0 to 4 of row 0, off the fallback (8 buckets): 5 cells, then the empty overflow list,
    // one batch of 16 visits ahead of the first, and the two matches' filter and sort (2 + 2·1).
    expect(query({ minX: 0, minY: 0, maxX: 450, maxY: 50 })).toEqual([0, 1]);
    expect(pays).toEqual([5 * CELL_WALK_READS, 0, 16, 4]);
    expect(CELL_WALK_READS).toBe(18);
  });

  // Card RM9.148: on the fallback the costed index prices what it reads before it reads it: each column
  // key, the sort of the columns in range, each such column and its row keys, then the sort of its rows in
  // range and each of them. It paid one read a key and nothing for the sorts or the columns themselves.
  it("prices a fallback query's keys, sorts, columns and rows before each is read", () => {
    const pays: number[] = [];
    const query = costedOverlapIndex(
      [
        { minX: 0, minY: 0, maxX: 100, maxY: 100 },
        { minX: 0, minY: 0, maxX: 100, maxY: 100 },
        { minX: 1000, minY: 0, maxX: 1100, maxY: 100 },
      ],
      (n) => pays.push(n),
    );
    pays.length = 0;
    // Row 0 of columns 0 to 100: 101 cells, more than the 8 buckets and 64, so the fallback.
    expect(query({ minX: 0, minY: 0, maxX: 10_000, maxY: 50 })).toEqual([0, 1, 2]);
    // Priced at 3 reads a key and a comparison, 120 a column and 40 a row in range: the empty overflow
    // list; the 4 column keys (4·3) and their sort (4·2 comparisons, ·3); each column in range with its
    // 2 row keys (120 + 2·3), then its 1 row in range (40, no comparison); then each bucket's entries (a
    // batch of 16 ahead of the first) and the 3 matches' filter and sort (3 + 3·2).
    expect(pays).toEqual([0, 12, 24, 126, 40, 126, 40, 126, 40, 126, 40, 2, 16, 2, 1, 1, 9]);
  });
});

// Card RM9.183: only the enclosure rules' indexes and the room labels' pay for columns. The wall corners'
// index is on the evaluator's step meter; paying for columns there took this plan to about 5,349,000 steps,
// past `MAX_EVAL_STEPS`, so `compile()` refused what it draws at about 1,646,000.
describe("the wall corners' index pays for its cells alone (RM9.183)", () => {
  it("60 small corners beside 90 walls of 1,600 m compile", () => {
    const src = `plan "t" {
  units mm
  room at (0,-9000) size 3000x3000
  for k in 0..60 {
    wall partition thickness 100 { (k * 1000, -5000) (k * 1000 + 100, -5000) }
    wall partition thickness 200 { (k * 1000 + 100, -5000) (k * 1000 + 100, -4900) }
  }
  for k in 0..90 { wall partition thickness 100 { (0, k * 1000) (1600000, k * 1000) } }
}
`;
    expect(compile(src, { noCache: true }).diagnostics).toEqual([]);
  }, 30_000);
});

describe("W_BOUNDARY_NO_WALL storey whose queries walk many small cells (RM9.147)", () => {
  // Card RM9.147: a query's cell walk paid one read a cell, about a twentieth of what it costs. Tiny
  // walls set a 113 mm cell; 72 long walls fill 1,147,070 buckets in one-row columns; each of 120
  // 60 km rooms meets the next along a run whose query walks 530,974 cells, each a cache-missing
  // lookup. Paid one read a cell, the storey walked 50,973,504 cells (9.3 s measured) before the
  // budget; paid CELL_WALK_READS, it stops after 2,654,870 (0.4 s).
  it("a storey whose run queries walk many cells of a small cell stops within the budget, each cell paid before it is walked", () => {
    const src = `plan "r" {
  units mm
  for i in 0..80 { wall partition thickness 10 { (i * 113, -9000) (i * 113 + 1, -9000) } }
  for k in 0..72 { wall partition thickness 10 { (k * 900000 - 32400000, 0) (k * 900000 - 31500000, 0) } }
  for i in 0..120 { room at (-30000000, 1000 + i * 1000) size 60000000x1000 }
}
`;
    const { ir, levels } = resolvePlan(src);
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const skips: unknown[] = [];
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, (reason, _room, cap) =>
      skips.push({ reason, cap }),
    );
    let walked = 0;
    const forEach = GridIndex.prototype.forEach;
    // A hand-rolled wrapper, restored below, counts the cells each non-fallback walk visits.
    GridIndex.prototype.forEach = function (this: GridIndex<number>, b, v, pay) {
      if (!this.takesFallback(b)) walked += this.rangeCells(b);
      forEach.call(this, b, v, pay);
    };
    try {
      const { value, steps } = countAnalysisSteps(() => boundaryNoWall.check(ctx));
      expect(value.length).toBeGreaterThan(0);
      // The crossing is inside a run's wall-index query (its cell walk), so the cap is the index's (RM9.149).
      expect(skips).toEqual([{ reason: "enclosure-budget", cap: "wall-index" }]);
      expect(steps).toBe(MAX_EVAL_STEPS);
    } finally {
      GridIndex.prototype.forEach = forEach;
    }
    // Every cell walked was paid CELL_WALK_READS out of the storey's budget, so no more are walked than it buys.
    expect(walked).toBeGreaterThan(0);
    expect(walked).toBeLessThanOrEqual((MAX_EVAL_STEPS * RING_READS_PER_STEP) / CELL_WALK_READS);
  }, 120_000);

  // Card RM9.148: the same storey with 32 long walls instead of 72, 510,024 buckets in two-row columns,
  // fewer than a run's 530,974 cells, so each run's query takes the fallback: every column key read and
  // sorted, and each of the 255,012 columns in range read. Paid a read a key, the storey read 4,105,595
  // columns (16 such queries and part of a 17th; 2.5 s measured) before the budget; priced, 260,079
  // (0.4 s), stopping in the second query.
  it("a storey whose run queries take the fallback over many columns stops within the budget, each column paid before it is read", () => {
    const src = `plan "r" {
  units mm
  for i in 0..80 { wall partition thickness 10 { (i * 113, -9000) (i * 113 + 1, -9000) } }
  for k in 0..32 { wall partition thickness 10 { (k * 1800000 - 28800000, 0) (k * 1800000 - 27900000, 0) } }
  for i in 0..120 { room at (-30000000, 1000 + i * 1000) size 60000000x1000 }
}
`;
    const { ir, levels } = resolvePlan(src);
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const skips: unknown[] = [];
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, (reason, _room, cap) =>
      skips.push({ reason, cap }),
    );
    // Hand-rolled wrappers, restored below: a metered fallback query reads its column keys with one
    // `keys()` and each column in range with one more; count those past one a query.
    let queries = 0;
    let keyLists = 0;
    let inFallback = false;
    const forEach = GridIndex.prototype.forEach;
    const keys = Map.prototype.keys;
    GridIndex.prototype.forEach = function (this: GridIndex<number>, b, v, pay) {
      if (!pay || !this.takesFallback(b)) return forEach.call(this, b, v, pay);
      queries++;
      inFallback = true;
      try {
        forEach.call(this, b, v, pay);
      } finally {
        inFallback = false;
      }
    };
    Map.prototype.keys = function (this: Map<unknown, unknown>) {
      if (inFallback) keyLists++;
      return keys.call(this);
    };
    try {
      const { value, steps } = countAnalysisSteps(() => boundaryNoWall.check(ctx));
      expect(value.length).toBeGreaterThan(0);
      // Measured (RM9.149): the wall index spent 5,407,649 steps (its queries, the fallback's column reads) of
      // the 5,408,235 charged at the crossing, the pairs 586, so the cap is the index's.
      expect(skips).toEqual([{ reason: "enclosure-budget", cap: "wall-index" }]);
      expect(steps).toBe(MAX_EVAL_STEPS);
    } finally {
      GridIndex.prototype.forEach = forEach;
      Map.prototype.keys = keys;
    }
    // Every column read was paid 120 reads out of the storey's budget first, so no more are
    // read than it buys.
    const columns = keyLists - queries;
    expect(columns).toBeGreaterThan(0);
    expect(columns).toBeLessThanOrEqual((MAX_EVAL_STEPS * RING_READS_PER_STEP) / 120);
  }, 120_000);
});
