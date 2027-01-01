/** Wet-room corner sections against an independent polygon union, and bounded work at junctions. */

import { describe as suite, expect, it } from "vitest";
import { edgeWallCover } from "../src/analyze/edge-cover.js";
import type { Point } from "../src/ast.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { mergedLength } from "../src/geometry/rect.js";
import { compile, describe, lint } from "../src/index.js";
import { lintWork } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { perRoomRules } from "../src/lint/rules/per-room.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { resolvePlan } from "../src/resolve-full.js";
import { MITER_LIMIT } from "../src/scene.js";

const left = -6000;
const right = 4400;

/** Intersect each convex polygon with the scan line and sweep its entry/exit events.
 * Count the uncovered part directly, including a gap between two pieces. */
function openLength(y: number, polygons: Point[][]): number {
  const events: { x: number; delta: number }[] = [];
  for (const poly of polygons) {
    const hits: number[] = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      if (p.y === y) hits.push(p.x);
      if ((p.y < y && y < q.y) || (q.y < y && y < p.y)) hits.push(p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y));
    }
    const start = Math.max(
      left,
      hits.reduce((u, v) => Math.min(u, v), Infinity),
    );
    const end = Math.min(
      right,
      hits.reduce((u, v) => Math.max(u, v), -Infinity),
    );
    if (end > start) events.push({ x: start, delta: 1 }, { x: end, delta: -1 });
  }
  let depth = 0;
  let gap = 0;
  let at = left;
  for (const event of events.sort((a, b) => a.x - b.x)) {
    if (depth === 0) gap += event.x - at;
    depth += event.delta;
    at = event.x;
  }
  return gap + (right - at);
}

/** Two rectangles and the outside join. Construct the tip by intersecting
 * their offset sides, independently of the edge being measured. */
function solids(tip: Point, h: number, y: number): Point[][] {
  const length = Math.hypot(tip.x, tip.y);
  const sign = Math.sign(tip.y);
  // Translate the scan line to zero first. Construct the rotated corners
  // by half angle so even a tiny turn away from a flush face survives.
  const angle = Math.atan2(Math.abs(tip.y), Math.abs(tip.x));
  const drop = 2 * h * Math.sin(angle / 2) ** 2;
  const height = (side: number) => side * h - y - side * drop;
  const outside = -sign * Math.sign(tip.x);
  const p = { x: 0, y: -sign * h - y };
  const q = { x: (sign * h * tip.y) / length, y: height(outside) };
  const back = { x: -q.x, y: height(-outside) };
  const corner = { x: q.x + (tip.x * (p.y - q.y)) / tip.y, y: p.y };
  const join = [{ x: 0, y: -y }, p];
  if (Math.hypot(corner.x, h) <= MITER_LIMIT * h) join.push(corner);
  join.push(q);
  return [
    [
      { x: left, y: -h - y },
      { x: 0, y: -h - y },
      { x: 0, y: h - y },
      { x: left, y: h - y },
    ],
    [q, { x: tip.x + q.x, y: tip.y + q.y }, { x: tip.x + back.x, y: tip.y + back.y }, back],
    join,
  ];
}

suite("wet-room wall sections", () => {
  it("matches the union through straight returns, mitres and bevels at different depths", () => {
    let seed = 9707;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    const extremes = [0.00001, 1, 45, 89.99, 90, 90.01, 135, 151, 152, 179, 179.99999];
    const lengths = [1, 30, 200, 3000, 1000000];
    for (let i = 0; i < 1200; i++) {
      const degrees = i % 2 ? extremes[i % extremes.length]! : 0.00001 + random() * 179.99998;
      const angle = (degrees * Math.PI) / 180;
      const length = lengths[i % lengths.length]!;
      const tip = {
        x: degrees === 90 ? 0 : length * Math.cos(angle),
        y: (random() < 0.5 ? -1 : 1) * length * Math.sin(angle),
      };
      const h = 25 + Math.floor(random() * 500);
      const y = [0, h, -h, (2 * random() - 1) * h][Math.floor(i / 2) % 4]!;
      const turn = { x: 0, y: 0 };
      const walls = [
        { a: { x: left, y: 0 }, b: turn, thickness: 2 * h },
        { a: turn, b: tip, thickness: 2 * h },
      ];
      const runs = edgeWallCover({ x: left, y }, { x: right, y }, walls, 200);
      const actual = right - left - mergedLength(runs);
      const expected = openLength(0, solids(tip, h, y));
      expect(actual, `case ${i}, ${degrees} degrees, length ${length}, h ${h}, y ${y}`).toBeCloseTo(expected, 6);
    }
  });

  it("matches independent sections of unjoined wall rectangles in both directions", () => {
    const a = { x: left, y: 0 };
    const b = { x: right, y: 0 };
    for (const degrees of [0.00001, 0.1, 24, 45, 89.999, 90, 120, 179.99999]) {
      const angle = (degrees * Math.PI) / 180;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const at = (t: number, side: number) => ({ x: t * dx - side * dy + 0.25, y: t * dy + side * dx });
      for (const length of [1, 30, 700, 1000000]) {
        const body = [at(-length, 120), at(50, 120), at(50, -120), at(-length, -120)];
        const expected = right - left - openLength(0, [body]);
        const p = at(-length, 0);
        const q = at(50, 0);
        for (const wall of [
          { a: p, b: q, thickness: 240 },
          { a: q, b: p, thickness: 240 },
        ]) {
          expect(mergedLength(edgeWallCover(a, b, [wall], 200, "axis"))).toBeCloseTo(expected, 6);
          expect(mergedLength(edgeWallCover(b, a, [wall], 200))).toBeCloseTo(expected, 6);
        }
      }
    }
  });

  it("distinguishes a crossing from a wall along a boundary or on its centreline", () => {
    const a = { x: 3000, y: 1500 };
    const b = { x: 5000, y: 1500 };
    const run = [{ a: { x: 4000, y: 0 }, b: { x: 4000, y: 3000 }, thickness: 100 }];
    expect(edgeWallCover(a, b, run, 200)).toEqual([[950, 1050]]);
    expect(edgeWallCover(a, b, run, 0, { halfGap: 0, slack: 50 })).toEqual([]);
    expect(edgeWallCover(a, b, run, 0, "centreline")).toEqual([]);
    expect(edgeWallCover(a, a, run, 200)).toEqual([]);
    expect(edgeWallCover(a, b, [], 200)).toEqual([]);
    const src = `plan "Opening" {
      room id=a at (0,0) size 4000x3000 uses bath
      room id=b at (4000,0) size 3000x3000
      walls from rooms exterior 200 partition 100 { open between a and b }
    }`;
    expect(compile(src).errors).toEqual([]);
    const { ir, levels } = resolvePlan(src);
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, [perRoomRules], storey.building);
    expect(ctx.wallSegs.filter((s) => s.openRun)).toHaveLength(1);
    expect(edgeWallCover(a, b, ctx.wallSegs, 200)).toEqual([]);
    expect(lint(src).filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")).toEqual([]);
  });

  it("clips the straight face at its intersection with an adjoining curved face in either direction", () => {
    const p = { x: 0, y: 0 };
    const q = { x: -3000, y: 3000 };
    const run = { a: { x: left, y: 0 }, b: p, thickness: 720 };
    for (const reverse of [false, true]) {
      const [a, b] = reverse ? ([q, p] as const) : ([p, q] as const);
      const arc = arcFromChord(a, b, 3000, reverse ? "ccw" : "cw", false)!;
      for (const y of [-360, -240, -1]) {
        const runs = edgeWallCover({ x: left, y }, { x: right, y }, [run, { a, b, arc, thickness: 720 }], 200);
        // The exposed outer face is the circle centred at (-3000,0), radius 3360.
        expect(mergedLength(runs)).toBeCloseTo(Math.sqrt(3360 ** 2 - y ** 2) - 3000 - left, 6);
      }
    }
  });

  it("uses the near inner face, or a bevel when that face cannot meet the straight one", () => {
    const p = { x: 0, y: 0 };
    const run = { a: { x: left, y: 0 }, b: p, thickness: 720 };
    for (const r of [3000, 500]) {
      const b = { x: r, y: r };
      const arc = arcFromChord(p, b, r, "ccw", false)!;
      for (const y of [-360, -240, -1]) {
        const runs = edgeWallCover({ x: left, y }, { x: right, y }, [run, { a: p, b, arc, thickness: 720 }], 200);
        // The 140 mm inner radius cannot reach y = -360. The two ends
        // join on the diagonal between (0,-360) and (360,0).
        const x = r === 500 ? 360 + y : r - Math.sqrt((r - 360) ** 2 - y ** 2);
        expect(mergedLength(runs)).toBeCloseTo(x - left, 6);
      }
    }
  });
});

suite("bounded work at wet-room junctions", () => {
  it("builds one wall-end index when a demolished run serves two or four baths", () => {
    for (const n of [2, 4]) {
      const src = `plan "Baths" {
        wall exterior thickness 200 { (0,0) (${4000 * n},0) (${4000 * n},4000) (0,4000) close }
        wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }
        ${n === 4 ? "wall partition thickness 100 { (8000,0) (8000,4000) }\nwall partition thickness 100 { (12000,0) (12000,4000) }" : ""}
        for i in 0..${n} { room at (i * 4000,0) size 4000x4000 uses bath }
      }`;
      expect(compile(src).errors).toEqual([]);
      expect(describe(src).rooms).toHaveLength(n);
      expect(describe(src).access?.edges.some((e) => e.doorId === "old")).toBe(true);
      expect(lint(src).filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")).toEqual([]);
      expect(lintWork(src).wetRoomIndexes).toBe(1);
    }
  });

  it("charges the whole junction before reading it and gives no verdict on a partial scan", () => {
    const src = `plan "Junction" {
      for i in 0..50 { wall partition thickness 100 { (0,0) (3000,0) } }
      room at (0,0) size 4000x3000 uses bath
    }`;
    const { ir, levels, diagnostics } = resolvePlan(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const read = (left: number) => {
      const skips: string[] = [];
      const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, [perRoomRules], storey.building, (reason) =>
        skips.push(reason),
      );
      const local = { ...ctx, building: { ...ctx.building, planSteps: { left } } };
      const gaps = perRoomRules.check(local).filter((d) => d.code === "W_ROOM_NOT_ENCLOSED");
      return { gaps, skips, reads: ctx.work.wetRoomReads };
    };
    const full = read(5000);
    expect(full.gaps).toHaveLength(1);
    expect(full.skips).toEqual([]);
    // Four scans, two ends per segment in the index, and 50 candidates at each of 50 ends.
    expect(full.reads).toBe(4 * 50 + 2 * 50 + 50 * 50);
    const cut = read(0);
    expect(cut.skips).toEqual(["plan-budget"]);
    expect(cut.gaps).toEqual([]);
    expect(cut.reads).toBe(1000);
  });
});
