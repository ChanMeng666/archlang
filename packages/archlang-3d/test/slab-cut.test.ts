/**
 * Cutting a wall along the slab above it (`partOf` in `src/mesh/build.ts`, `cutUnder` in `src/mesh/slab.ts`): its
 * work is indexed and has a limit, and neither changes what is built.
 */
import { describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, type Pt } from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { ringReader, SnapPoints } from "../src/mesh/plan-index.js";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";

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
  const r = adaptPlan(`plan "C" { units mm
    level 1 "G" height 2600 {
      wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      wall id=sn partition thickness 20 height 4000 { ${wall.join(" ")} }
    }
    level 2 "A" height 2400 { room id=attic polygon (0,6000) (0,100) ${room.join(" ")} }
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

  it("past the limit keeps its height whole, and the ledger says so", () => {
    let spent = 0;
    const charge = SlabCuts.prototype.charge;
    const spy = vi.spyOn(SlabCuts.prototype, "charge").mockImplementation(function (this: SlabCuts, n: number) {
      const paid = charge.call(this, n);
      if (paid) spent += n;
      return paid;
    });
    const mesh = combs(300, 110);
    spy.mockRestore();
    expect(spent).toBeLessThanOrEqual(MAX_SLAB_CUT_WORK);
    expect(refused(mesh)).toEqual(["sn"]);
    const heights = mesh.nodes
      .find((n) => n.id === "sn")
      ?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
    expect(new Set(heights)).toEqual(new Set([0, 4_000_000]));
  }, 60_000);
});
