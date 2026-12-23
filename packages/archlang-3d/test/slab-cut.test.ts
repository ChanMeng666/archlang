/**
 * Cutting a wall along the slab above it (`partOf` in `src/mesh/build.ts`, `cutUnder` in `src/mesh/slab.ts`): its
 * work is indexed and has a limit, and neither changes what is built.
 */
import { describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, type Pt } from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { ringReader, SnapPoints } from "../src/mesh/plan-index.js";
import { crossingCount } from "../src/mesh/slab.js";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";
import type { Polygon } from "../src/scene3d/types.js";

/** What `cutUnder` is really given: the corners of each cut's polygon and region. */
const given = vi.hoisted(() => ({ corners: [] as number[] }));
vi.mock("../src/mesh/slab.js", async (importOriginal) => {
  const slab = await importOriginal<typeof import("../src/mesh/slab.js")>();
  const corners = (p: Polygon): number => [p.outer, ...(p.holes ?? [])].reduce((n, r) => n + r.length, 0);
  return {
    ...slab,
    cutUnder: (...of: Parameters<typeof slab.cutUnder>) => {
      given.corners.push(of[1].reduce((n, p) => n + corners(p), corners(of[0])));
      return slab.cutUnder(...of);
    },
  };
});

/** A fixed sequence of numbers from 0 up to 1. */
function numbers(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647;
  };
}

describe("the index gives what the plain scan gives", () => {
  it("which side of a ring a point is on, on its corners, edges and level lines too", () => {
    const next = numbers(7);
    const at = (n: number): number => Math.floor(next() * n);
    const seen = new Set<boolean | null>();
    for (let k = 0; k < 60; k++) {
      const n = 3 + at(120);
      // Coarse coordinates, so that points fall on corners, on edges and level with both; some rings cross themselves.
      const span = [12, 60, 4000][k % 3] as number;
      const ring = Array.from({ length: n }, (): Pt => [at(span), k % 7 === 0 ? 5 : at(span)]);
      const reads = ringReader(ring);
      for (let q = 0; q < 200; q++) {
        const p: Pt = q % 4 === 0 ? (ring[at(n)] as Pt) : [at(span + 4) - 2 + (q % 2) / 2, at(span + 4) - 2];
        const want = where(p, ring);
        seen.add(want);
        expect(reads(p)).toBe(want);
      }
    }
    expect(seen).toEqual(new Set([true, false, null]));
  });

  it("the first point near another, and the points near an edge in their order", () => {
    const next = numbers(11);
    const at = (): Pt => [Math.floor(next() * 80) - 40, Math.floor(next() * 80) - 40];
    const start = Array.from({ length: 40 }, at);
    const points = new SnapPoints([...start], 2);
    const plain = [...start];
    for (let k = 0; k < 400; k++) {
      const p = at();
      const there = plain.find((q) => Math.abs(q[0] - p[0]) <= 2 && Math.abs(q[1] - p[1]) <= 2);
      if (!there) plain.push(p);
      expect(points.snap(p)).toBe(there ?? p);
      if (k % 5) continue;
      const [a, b] = [at(), at()];
      const inBox = (q: Pt): boolean =>
        [0, 1].every((i) => {
          const [u, v, w] = [a[i], b[i], q[i]] as [number, number, number];
          return w >= Math.min(u, v) - 6 && w <= Math.max(u, v) + 6;
        });
      expect(points.near(a, b, 6)).toEqual(plain.filter(inBox));
    }
  });
});

/** A room with `teeth` teeth over a storey with one wall folded `folds` times across them. */
function combs(teeth: number, folds: number): Mesh3D {
  const s = 9000 / teeth;
  const room = Array.from({ length: teeth }, (_, i) => {
    const [x, next, off] = [Math.round(i * s + s / 2), Math.round((i + 1) * s), i < teeth - 1 ? 7 : 0];
    return `(${x + 7},100) (${x},5000) (${next},5000) (${next + off},${i < teeth - 1 ? 100 : 6000})`;
  });
  const wall = Array.from({ length: folds }, (_, i) => {
    const [y, ends] = [300 + i * 60, i % 2 ? [8800, 300] : [300, 8800]];
    return `(${ends[0]},${y}) (${ends[1]},${y})`;
  });
  return build(
    `
      wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      wall id=sn partition thickness 20 height 4000 { ${wall.join(" ")} }
    `,
    `room id=attic polygon (0,6000) (0,100) ${room.join(" ")}`,
  );
}
function build(lower: string, upper: string): Mesh3D {
  const r = adaptPlan(`plan "C" { units mm
    level 1 "G" height 2600 {${lower}}
    level 2 "A" height 2400 { ${upper} }
  }`);
  if (!r.ok) throw new Error(r.refusal.message);
  return buildMesh(r.scene);
}
const refused = (m: Mesh3D): string[] =>
  m.assumptions.filter((a) => a.rule === "part-under-slab-above-not-cut").flatMap((a) => a.id ?? []);

describe("a wall under the slab above", () => {
  it("is cut as it was before the index and the limit: a room with 100 teeth, a wall folded 10 times", () => {
    const mesh = combs(100, 10);
    expect(refused(mesh)).toEqual([]);
    expect(sha256(JSON.stringify(mesh))).toBe("d7bbf7f4999a2a1dd6d555b14afcce0723f94513a34367516ae2490348aeafc3");
  }, 60_000);

  /** `run`, and what it was charged. */
  function charged<T>(run: () => T): { made: T; spent: number } {
    let spent = 0;
    const charge = SlabCuts.prototype.charge;
    const spy = vi.spyOn(SlabCuts.prototype, "charge").mockImplementation(function (this: SlabCuts, n: number) {
      const paid = charge.call(this, n);
      if (paid) spent += n;
      return paid;
    });
    given.corners = [];
    try {
      return { made: run(), spent };
    } finally {
      spy.mockRestore();
    }
  }
  /** Every edge given to a cut is read against every other, eight pairs for one step. */
  const pairs = (): number => given.corners.reduce((n, c) => n + c ** 2 / 8, 0);

  it("past the limit keeps its height whole, and the ledger says that the limit is why", () => {
    const { made: mesh, spent } = charged(() => combs(300, 110));
    expect(pairs()).toBeLessThanOrEqual(spent);
    expect(spent).toBeLessThanOrEqual(MAX_SLAB_CUT_WORK);
    expect(refused(mesh)).toEqual(["sn"]);
    expect(mesh.assumptions.find((a) => a.rule === "part-under-slab-above-not-cut")?.value).toBe(
      "not cut at the slab above: past the limit on the work",
    );
    const heights = mesh.nodes
      .find((n) => n.id === "sn")
      ?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
    expect(new Set(heights)).toEqual(new Set([0, 4_000_000]));
  }, 60_000);

  it("is cut along the slab near it alone, and all that is read is charged (RM9.439)", () => {
    // A room with 60 teeth, no two as deep, over 60 short walls that each cross its lower edge.
    const teeth = Array.from({ length: 60 }, (_, i) => {
      const [x, y] = [i * 100, 3000 + 7 * i];
      return `(${x + 50},0) (${x + 50},${y}) (${x + 100},${y}) (${x + 100},${i < 59 ? 0 : 9000})`;
    });
    const walls = Array.from(
      { length: 60 },
      (_, i) => `wall id=w${i} partition thickness 40 height 4000 { (${i * 100 + 25},-300) (${i * 100 + 25},300) }`,
    );
    const { made, spent } = charged(() =>
      build(
        `${walls.join("\n")}\n room id=g at (0,0) size 6000x9000`,
        `room id=u polygon (0,9000) (0,0) ${teeth.join(" ")}`,
      ),
    );
    expect(refused(made)).toEqual([]);
    expect(made.assumptions.filter((a) => a.rule === "part-stops-under-slab-above")).toHaveLength(60);
    expect(Math.max(...given.corners)).toBeLessThan(40);
    expect(pairs()).toBeLessThanOrEqual(spent);
  });

  it("with nothing left, walls and columns keep their height and each has its row", () => {
    const spy = vi.spyOn(SlabCuts.prototype, "charge").mockImplementation(function (this: SlabCuts) {
      this.refused++;
      return false;
    });
    given.corners = [];
    const mesh = build(
      `wall id=w partition thickness 100 height 4000 { (1000,1000) (1000,5000) }
       column id=c at (3000,1000) size 300x300
       room id=g at (0,0) size 6000x9000`,
      "room id=u at (0,0) size 6000x3000",
    );
    spy.mockRestore();
    expect(given.corners).toEqual([]);
    const rows = mesh.assumptions.filter((a) => a.rule === "part-under-slab-above-not-cut");
    expect(rows.map((a) => [a.kind, a.id])).toEqual(
      expect.arrayContaining([
        ["wall", "w"],
        ["column", "c"],
      ]),
    );
    for (const a of rows) expect(a.value).toBe("not cut at the slab above: past the limit on the work");
  });

  it("corners on one line count, a half each: there every edge along it is split", () => {
    const box = (x0: number, y0: number, x1: number, y1: number): Polygon => ({
      outer: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
    });
    const [own, far] = [box(0, 0, 1000, 1000), Number.POSITIVE_INFINITY];
    // Two corners of `own` on the lower edge of each.
    expect(crossingCount(own, [box(-500, 0, 1500, 2000)], far)).toBe(1);
    // The same again, and the lower edges of the two on one line: each has none of its own corners inside the other.
    expect(crossingCount(own, [box(-500, 0, 1500, 2000), box(-500, 0, 1500, 3000)], far)).toBeGreaterThanOrEqual(2);
    expect(crossingCount(own, [box(-500, 500, 1500, 2000)], far)).toBe(2);
    expect(crossingCount(own, [box(-500, 1500, 1500, 2000)], far)).toBe(0);
  });
});
