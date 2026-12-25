/**
 * The work that grew with the square of a plan's size (card RM9.570): the vertex on a cap triangle's edge
 * (`splitTJunctions`), a hole's place among the others (`tidyRings`), the obstacles beside a piece of trim
 * (`storeyTrim`) and the floors that overlap (`floorOverlaps`). Each now reads what lies near through an index, and
 * each answers as the plain scan it replaced, kept here as the oracle.
 */
import earcut from "earcut";
import { describe, expect, it } from "vitest";
import { type Box, BoxTree } from "../src/mesh/box-tree.js";
import { edgePoints } from "../src/mesh/edge-points.js";
import { MAX_CAP_SPLIT_WORK, splitTJunctions, tidyRings, where } from "../src/mesh/extrude.js";
import { FLOOR_OVERLAP_MIN_UM2, floorOverlaps, overlapArea } from "../src/scene3d/overlap.js";
import type { Floor, Polygon, Pt } from "../src/scene3d/types.js";

/** mulberry32: a fixed sequence for a fixed seed. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const int = (r: () => number, n: number): number => Math.floor(r() * n);

/** The scan `splitTJunctions` made before the card: every vertex read for every edge. */
function plainOnEdge(flat: readonly number[], a: number, b: number, skip: number): number {
  const n = flat.length / 2;
  const x = (i: number): number => flat[2 * i] as number;
  const y = (i: number): number => flat[2 * i + 1] as number;
  const dx = x(b) - x(a);
  const dy = y(b) - y(a);
  const len = dx * dx + dy * dy;
  for (let p = 0; p < n; p++) {
    if (p === a || p === b || p === skip) continue;
    if (dx * (y(p) - y(a)) - dy * (x(p) - x(a)) !== 0) continue;
    const t = (x(p) - x(a)) * dx + (y(p) - y(a)) * dy;
    if (t > 0 && t < len) return p;
  }
  return -1;
}

/** `splitTJunctions` as it was before the card. */
function plainSplit(tris: readonly number[], flat: readonly number[]): number[] {
  const out: number[] = [];
  const work: Array<[number, number, number]> = [];
  for (let t = tris.length - 3; t >= 0; t -= 3)
    work.push([tris[t] as number, tris[t + 1] as number, tris[t + 2] as number]);
  while (work.length) {
    const [a, b, c] = work.pop() as [number, number, number];
    let split = false;
    for (const [u, v, w] of [
      [a, b, c],
      [b, c, a],
      [c, a, b],
    ] as const) {
      const p = plainOnEdge(flat, u, v, w);
      if (p >= 0) {
        work.push([p, v, w], [u, p, w]);
        split = true;
        break;
      }
    }
    if (!split) out.push(a, b, c);
  }
  return out;
}

/** Points of one of three kinds: on a small lattice (many in line, some repeated), far out, or between whole numbers. */
function points(r: () => number, n: number, kind: number): number[] {
  const flat: number[] = [];
  for (let i = 0; i < n; i++) {
    const [u, v] = [int(r, 13), int(r, 13)];
    if (kind === 0) flat.push(u, v);
    // A step of about 1e9: the differences reach 1.2e10 and their products 1.4e20, far past 2^53 (9.0e15), where
    // the scan's zero test is no longer exact; the index must round as it does.
    else if (kind === 1) flat.push(3e9 + u * 1_000_000_007, -2e9 + v * 999_999_937);
    else flat.push(u / 7 + 0.1, v / 3 - 0.7);
  }
  return flat;
}

describe("the vertex on an edge, through the index (card RM9.570)", () => {
  it("is the plain scan's for every pair of vertices, whole, far out or fractional", () => {
    const r = random(570);
    let asked = 0;
    let found = 0;
    for (let round = 0; round < 60; round++) {
      // Below 32 the vertices are read whole; above, through the tree.
      const n = round % 3 === 0 ? 3 + int(r, 29) : 32 + int(r, 170);
      const flat = points(r, n, round % 3 === 1 ? 1 : round % 5 === 2 ? 2 : 0);
      const onEdge = edgePoints(flat, () => true);
      for (let q = 0; q < 400; q++) {
        const [a, b, skip] = [int(r, n), int(r, n), int(r, n)];
        const want = plainOnEdge(flat, a, b, skip);
        expect(onEdge(a, b, skip), `round ${round}: ${a} ${b} ${skip}`).toBe(want);
        asked++;
        if (want >= 0) found++;
      }
    }
    // The comparison is not of two empty answers.
    expect(found).toBeGreaterThan(asked / 20);
    expect(asked - found).toBeGreaterThan(asked / 20);
  });

  it("stops, and says so, when it cannot pay", () => {
    const flat = points(random(1), 500, 0);
    let left = 0;
    const pay = (n: number): boolean => {
      if (n > left) return false;
      left -= n;
      return true;
    };
    // Not enough to file the vertices: every question is refused.
    left = 100;
    expect(edgePoints(flat, pay)(0, 1, 2)).toBeUndefined();
    // Enough to file them and for one question, then no more.
    left = 500 * 9 + 60;
    const onEdge = edgePoints(flat, pay);
    const answers = Array.from({ length: 40 }, (_, i) => onEdge(i, i + 100, i + 200));
    expect(answers[0]).not.toBeUndefined();
    expect(answers[39]).toBeUndefined();
    // Fewer than 32 vertices are read whole, a vertex a read.
    left = 20;
    const few = edgePoints(points(random(2), 20, 0), pay);
    expect(few(0, 1, 2)).not.toBeUndefined();
    expect(few(0, 1, 2)).toBeUndefined();
  });

  /** A ring of `n` corners round a circle, alternately on it and a little inside: no three in line. */
  const ring = (n: number): number[] => {
    const flat: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = (2 * Math.PI * i) / n;
      const rad = i % 2 ? 9_990_000 : 10_000_000;
      flat.push(Math.round(rad * Math.cos(t)), Math.round(rad * Math.sin(t)));
    }
    return flat;
  };

  it("reads a few hundred vertices an edge on an outline of 20,000 corners, not all of them", () => {
    const flat = ring(20_000);
    const tris = earcut(flat, [], 2);
    let reads = 0;
    const onEdge = edgePoints(flat, (n) => {
      reads += n;
      return true;
    });
    let edges = 0;
    for (let t = 0; t < tris.length; t += 3)
      for (const [u, v, w] of [
        [0, 1, 2],
        [1, 2, 0],
        [2, 0, 1],
      ] as const) {
        onEdge(tris[t + u] as number, tris[t + v] as number, tris[t + w] as number);
        edges++;
      }
    expect(edges).toBe(3 * 19_998);
    // Measured: 88 reads an edge. The plain scan reads all 20,000 for each.
    expect(reads / edges).toBeLessThan(300);
  }, 30_000);

  /** A strip `m` steps long and one wide, a corner at every step along both sides. */
  const strip = (m: number, turn: (x: number, y: number) => [number, number]): number[] => {
    const flat: number[] = [];
    for (let i = 0; i <= m; i++) flat.push(...turn(i * 1_000_000, 0));
    for (let i = m; i >= 0; i--) flat.push(...turn(i * 1_000_000, 1_000_000));
    return flat;
  };
  /** The reads splitting `flat`'s triangles pays for, counted as `splitTJunctions` goes, and whether it ends within its allowance. */
  const readsOf = (flat: number[]): { reads: number; built: boolean } => {
    const tris = earcut(flat, [], 2);
    let reads = 0;
    const onEdge = edgePoints(flat, (n) => {
      reads += n;
      return true;
    });
    const work: Array<[number, number, number]> = [];
    for (let t = tris.length - 3; t >= 0; t -= 3)
      work.push([tris[t] as number, tris[t + 1] as number, tris[t + 2] as number]);
    while (work.length) {
      const [a, b, c] = work.pop() as [number, number, number];
      for (const [u, v, w] of [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ] as const) {
        const p = onEdge(u, v, w) as number;
        if (p < 0) continue;
        work.push([p, v, w], [u, p, w]);
        break;
      }
    }
    // The same count is what the allowance is spent on: one more than it is refused, the count itself is not.
    const built = splitTJunctions(tris, flat) !== null;
    expect(built).toBe(reads <= MAX_CAP_SPLIT_WORK);
    return { reads, built };
  };

  it("reads a long thin outline along an axis near its edges only: 14 km by 1 m, 28,002 corners", () => {
    // Its rows of corners in line make earcut fan from one corner to thousands across the strip. With every box
    // divided across its longer side each fan edge passed through all of them: 1.0e9 reads, past the allowance.
    const { reads, built } = readsOf(strip(14_000, (x, y) => [x, y]));
    expect(built).toBe(true);
    // Measured: 5.3e6.
    expect(reads).toBeLessThan(2e7);
  }, 120_000);

  it("still reads a thin outline that runs at an angle corner for corner, within the allowance at what a plan can write", () => {
    // The exception the allowance's comment names: boxes along the axes do not tell the two sides of such a strip
    // apart. A room of 9,800 corners is the most the core's limit on written points admits. Measured: 1.37e8.
    const turned = (x: number, y: number): [number, number] => [(3 * x - 4 * y) / 5, (4 * x + 3 * y) / 5];
    const { reads, built } = readsOf(strip(4_899, turned));
    expect(built).toBe(true);
    expect(reads).toBeGreaterThan(1e8);
    expect(reads).toBeLessThan(MAX_CAP_SPLIT_WORK / 2);
  }, 120_000);

  it("splits the same triangles as before, in the same order", () => {
    const r = random(9570);
    let splits = 0;
    for (let round = 0; round < 40; round++) {
      // A rectangle with corners along its sides and holes in rows whose sides line up: earcut then runs
      // an edge over the side of a hole between two others.
      const [cols, rows] = [2 + int(r, 6), 1 + int(r, 4)];
      const [w, h] = [cols * 1000, rows * 1000];
      const outer: Pt[] = [];
      for (let i = 0; i < cols; i++) outer.push([i * 1000, 0]);
      for (let j = 0; j < rows; j++) outer.push([w, j * 1000]);
      for (let i = cols; i > 0; i--) outer.push([i * 1000, h]);
      for (let j = rows; j > 0; j--) outer.push([0, j * 1000]);
      const holes: Pt[][] = [];
      for (let i = 0; i < cols; i++)
        for (let j = 0; j < rows; j++)
          if (r() < 0.8) {
            const [x, y] = [i * 1000 + 200, j * 1000 + 200];
            holes.push([
              [x, y],
              [x, y + 600],
              [x + 600, y + 600],
              [x + 600, y],
            ]);
          }
      const flat: number[] = [];
      const starts: number[] = [];
      [outer, ...holes].forEach((ring, i) => {
        if (i > 0) starts.push(flat.length / 2);
        for (const p of ring) flat.push(p[0], p[1]);
      });
      const tris = earcut(flat, starts, 2);
      const want = plainSplit(tris, flat);
      expect(splitTJunctions(tris, flat), `round ${round}`).toEqual(want);
      splits += (want.length - tris.length) / 3;
    }
    // Some of the plans did need a split, with fewer than 32 corners and with more.
    expect(splits).toBeGreaterThan(20);
  });

  it("returns no triangles past its allowance, rather than some of them unsplit", () => {
    const flat = ring(2_000);
    const tris = earcut(flat, [], 2);
    expect(splitTJunctions(tris, flat, 100_000)).toBeNull();
    expect(splitTJunctions(tris, flat)).toEqual(tris);
    expect(MAX_CAP_SPLIT_WORK).toBe(400_000_000);
  });
});

describe("holes apart from each other and from the outline, through the index (card RM9.570)", () => {
  /** `holesApart` as it was before the card, over rings already tidied. */
  const plainApart = (outer: readonly Pt[], holes: readonly Pt[][]): boolean => {
    const strictlyIn = (ps: readonly Pt[], r: readonly Pt[]) => ps.every((p) => where(p, r) === true);
    const strictlyOut = (ps: readonly Pt[], r: readonly Pt[]) => ps.every((p) => where(p, r) === false);
    return holes.every(
      (h, i) =>
        strictlyIn(h, outer) &&
        strictlyOut(outer, h) &&
        holes.every((g, j) => j === i || (strictlyOut(h, g) && strictlyOut(g, h))),
    );
  };
  const box = (x: number, y: number, w: number, h: number): Pt[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];

  it("refuses the same polygons: a hole on the outline, in another, or sharing a corner or a side with one", () => {
    const r = random(4996);
    let apart = 0;
    let rounds = 0;
    for (; rounds < 400; rounds++) {
      // An L, so that a hole can lie in the outline's box and outside the outline.
      const outer: Pt[] = [
        [0, 0],
        [12, 0],
        [12, 6],
        [6, 6],
        [6, 12],
        [0, 12],
      ];
      const holes: Pt[][] = [];
      const count = rounds % 4 === 0 ? 30 + int(r, 30) : 1 + int(r, 4);
      for (let k = 0; k < count; k++) {
        // On a lattice of whole numbers, so that holes meet at corners and along sides often; small when many.
        const s = count > 4 ? 0.25 : 1;
        holes.push(
          box(int(r, 12) + (count > 4 ? int(r, 4) * 0.25 : 0), int(r, 12), s * (1 + int(r, 3)), s * (1 + int(r, 3))),
        );
      }
      const tidy = tidyRings({ outer, holes });
      // What `tidyRings` hands on: the outline counter-clockwise, the holes clockwise.
      const want = plainApart(
        outer,
        holes.map((h) => [...h].reverse()),
      );
      expect(tidy !== null, `round ${rounds}`).toBe(want);
      if (want) apart++;
    }
    expect(apart).toBeGreaterThan(20);
    expect(rounds - apart).toBeGreaterThan(20);
  });
  it("tells a touching pair among many holes in a large outline, where the points are read through the tree", () => {
    const r = random(2417);
    let touching = 0;
    let rounds = 0;
    for (; rounds < 60; rounds++) {
      // A rectangle with a corner every half step along its sides: 28 corners or more, so the tree is built.
      const [cols, rows] = [5 + int(r, 4), 2 + int(r, 3)];
      const outer: Pt[] = [];
      for (let i = 0; i < 2 * cols; i++) outer.push([i * 5, 0]);
      for (let j = 0; j < 2 * rows; j++) outer.push([cols * 10, j * 5]);
      for (let i = 2 * cols; i > 0; i--) outer.push([i * 5, rows * 10]);
      for (let j = 2 * rows; j > 0; j--) outer.push([0, j * 5]);
      expect(outer.length).toBeGreaterThanOrEqual(24);
      // One hole a cell, in rows and columns, all apart: 10 to 40 of them.
      const holes: Pt[][] = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) holes.push(box(i * 10 + 3, j * 10 + 3, 4, 4));
      expect(holes.length).toBeGreaterThanOrEqual(10);
      expect(holes.length).toBeLessThanOrEqual(40);
      // In half the rounds one of them is made to meet its neighbour: at a corner, along a side, or over it.
      const meet = rounds % 2 === 1;
      if (meet) {
        const [i, j] = [int(r, cols - 1), int(r, rows - 1)];
        const how = int(r, 3);
        // The hole at (i, j) is `holes[i * rows + j]`; its neighbours are a column on (+rows) and a row up (+1).
        if (how === 0) holes[i * rows + j] = box(i * 10 + 3, j * 10 + 3, 10, 10);
        else if (how === 1) holes[i * rows + j] = box(i * 10 + 3, j * 10 + 3, 10, 4);
        else holes[i * rows + j] = box(i * 10 + 3, j * 10 + 3, 12, 2);
      }
      const want = plainApart(
        outer,
        holes.map((h) => [...h].reverse()),
      );
      // Every hole is strictly inside the outline, so the answer is the holes' own, pair by pair.
      expect(want, `round ${rounds}`).toBe(!meet);
      expect(tidyRings({ outer, holes }) !== null, `round ${rounds}`).toBe(want);
      if (!want) touching++;
    }
    expect(touching).toBe(rounds / 2);
  });
});

describe("what overlaps a box, through the tree (card RM9.570)", () => {
  const overlap = (a: Box, b: Box): boolean => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

  it("finds what a plain scan finds, in the order it came, as things are added", () => {
    const r = random(2400);
    for (let round = 0; round < 30; round++) {
      const tree = new BoxTree<{ box: Box; i: number }>();
      const all: Array<{ box: Box; i: number }> = [];
      const n = 1 + int(r, 400);
      for (let i = 0; i < n; i++) {
        // In a row, along a diagonal, or anywhere; now and then one as wide as the row.
        const [x, y] =
          round % 3 === 0 ? [int(r, 4000), 0] : round % 3 === 1 ? [i * 10, i * 10] : [int(r, 300), int(r, 300)];
        const wide = r() < 0.03;
        const item = { box: [x, y, x + (wide ? 4000 : int(r, 30)), y + int(r, 30)] as Box, i };
        tree.add(item);
        all.push(item);
        if (r() < 0.3) {
          const [qx, qy] = [int(r, 4000), round % 3 === 0 ? -5 : int(r, 4000)];
          const q: Box = [qx, qy, qx + int(r, 200), qy + int(r, 200)];
          expect(tree.near(q), `round ${round}, ${i}`).toEqual(all.filter((o) => overlap(o.box, q)));
        }
      }
      const whole: Box = [-1, -1, 9000, 9000];
      expect(tree.near(whole)).toEqual(all.filter((o) => overlap(o.box, whole)));
    }
  });
});

describe("floors that overlap, through the tree (card RM9.570)", () => {
  it("reports the pairs the plain scan of every pair reports, in its order", () => {
    const r = random(13);
    let pairs = 0;
    for (let round = 0; round < 25; round++) {
      const floors: Floor[] = [];
      const n = 2 + int(r, 60);
      for (let i = 0; i < n; i++) {
        const [x, y] = [int(r, 40) * 500_000, int(r, round % 2 ? 2 : 40) * 500_000];
        const [w, h] = [(1 + int(r, 4)) * 500_000, (1 + int(r, 4)) * 500_000];
        const polygon: Polygon = {
          outer: [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
          ],
        };
        floors.push({ id: `r${i}`, polygon } as Floor);
      }
      const want: string[] = [];
      for (let j = 1; j < floors.length; j++)
        for (let i = 0; i < j; i++) {
          const [a, b] = [floors[i] as Floor, floors[j] as Floor];
          const area = overlapArea(a.polygon, b.polygon);
          if (area > FLOOR_OVERLAP_MIN_UM2) want.push(`${a.id} ${b.id} ${Math.round(area / 1e6)}`);
        }
      expect(floorOverlaps(floors).map((o) => `${o.rooms[0]} ${o.rooms[1]} ${o.areaMm2}`)).toEqual(want);
      pairs += want.length;
    }
    expect(pairs).toBeGreaterThan(100);
  });
});
