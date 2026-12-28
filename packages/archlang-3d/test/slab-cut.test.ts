/**
 * Cutting a wall along the slab above it (`partOf` in `src/mesh/build.ts`, `cutUnder` in `src/mesh/slab.ts`): its
 * work is indexed and has a limit, and neither changes what is built.
 */
import { describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, type Pt } from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { area, facing } from "./probe.js";
import { BoxIndex, ringReader, SnapPoints } from "../src/mesh/plan-index.js";
import { RoofCuts } from "../src/mesh/roof.js";
import {
  crossingCount,
  MAX_SLAB_REGION_WORK,
  planArea,
  type Rect,
  rectMinus,
  rectPolygon,
  rectsOf,
  slabRegion,
} from "../src/mesh/slab.js";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";
import { withFlight } from "../src/scene3d/steps.js";
import type { Assumption, Floor, OutdoorSteps, Polygon } from "../src/scene3d/types.js";

/** What `cutUnder` is really given: the corners of each cut's polygon and region. */
const given = vi.hoisted(() => ({
  corners: [] as number[],
  cuts: [] as Array<{ least: number; paid: number; edges: number }>,
  paid: 0,
}));
vi.mock("../src/mesh/slab.js", async (importOriginal) => {
  const slab = await importOriginal<typeof import("../src/mesh/slab.js")>();
  const corners = (p: Polygon): number => [p.outer, ...(p.holes ?? [])].reduce((n, r) => n + r.length, 0);
  return {
    ...slab,
    cutUnder: (...of: Parameters<typeof slab.cutUnder>) => {
      const edges = of[1].reduce((n, p) => n + corners(p), corners(of[0]));
      given.corners.push(edges);
      if (of[2] === "roof" && given.paid)
        given.cuts.push({
          least: (edges + 2 * slab.crossingCount(of[0], of[1], Number.POSITIVE_INFINITY)) ** 2,
          paid: given.paid,
          edges,
        });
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
    expect(sha256(JSON.stringify(mesh))).toBe("bff256d760c5876d7df530d7fa0baeae1a143d6b11c0bab944a62d13fe8099ad"); // RM9.510: a free wall end stops on its last point (was d7bbf7f4).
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

  it("two edges whose boxes meet are charged in full, though they never cross (RM9.440)", () => {
    // Slanted teeth, the second set's between the first's: every edge's box meets nearly every other's.
    const comb = (off: number): Polygon => {
      const teeth = Array.from({ length: 60 }, (_, i): Pt[] => {
        const x = off + i * 20_000;
        return [
          [x, -1000],
          [x + 9e6, 9e6],
          [x + 9e6 + 4000, 9e6],
          [x + 4000, -1000],
        ];
      });
      return {
        outer: [...teeth.flat(), [off + 12e5, -1000], [off + 12e5, -5000 - off], [off - 1, -5000 - off]],
      };
    };
    const [own, theirs] = [comb(0), comb(8000)];
    const box = (r: Pt[]) =>
      r.map((p, k) => {
        const q = r[(k + 1) % r.length] as Pt;
        return [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])] as const;
      });
    const all = [...box(own.outer), ...box(theirs.outer)];
    let met = 0;
    all.forEach((a, i) => {
      for (let j = Math.max(i + 1, own.outer.length); j < all.length; j++) {
        const b = all[j] as (typeof all)[number];
        if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) met++;
      }
    });
    const { made, spent } = charged(() => new SlabCuts().cut(own, [theirs]));
    expect(made).not.toBeNull();
    expect(met).toBeGreaterThan(all.length ** 2 / 8);
    // Its share for the boxes alone, the whole of each pair read, and the stretches between the crossings.
    const stretches = all.length + 2 * crossingCount(own, [theirs], Number.POSITIVE_INFINITY);
    const read = stretches * (all.length + Math.ceil(Math.sqrt(stretches)));
    expect(spent).toBeGreaterThanOrEqual(all.length ** 2 / 8 + 8 * met + read);
    // With nothing left for them, the cut is refused before it is made.
    given.corners = [];
    const poor = new SlabCuts();
    poor.charge(MAX_SLAB_CUT_WORK - all.length ** 2);
    expect(poor.cut(own, [theirs])).toBeNull();
    expect(given.corners).toEqual([]);
  });

  it("pays before indexing the wall chords and shares the index only within their storey", () => {
    const wall = rectPolygon([0, 0, 200000, 6000000]);
    const slab = rectPolygon([40000, 0, 200000, 6000000]);
    const sample: Pt = [0, 0];
    const read = vi.spyOn(sample, "join");
    const samples = [sample];
    const poor = new SlabCuts(50);
    poor.charge(MAX_SLAB_CUT_WORK);
    expect(poor.cut(wall, [slab], "slab", samples)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    const cuts = new SlabCuts(50);
    expect(cuts.cut(wall, [slab], "slab", samples)?.clear).toHaveLength(0);
    expect(cuts.cut(wall, [slab], "slab", samples)?.clear).toHaveLength(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(cuts.cut(wall, [slab])?.clear).toHaveLength(1);
    expect(cuts.cut(wall, [slab], "slab", [[500000, 0]])?.clear).toHaveLength(1);
  }, 30_000);
});

/** A room with `n` square teeth, each `step` µm deeper than the one before, its left lower corner at `x`, `y`. */
const toothed = (n: number, x: number, y: number, step: number): Pt[] => [
  [x, y + 9e6],
  [x, y],
  ...Array.from({ length: n }, (_, i): Pt[] => {
    const [at, top] = [x + i * 30_000, y + 3e6 + i * step];
    return [
      [at + 15_000, y],
      [at + 15_000, top],
      [at + 30_000, top],
      [at + 30_000, i < n - 1 ? y : y + 9e6],
    ];
  }).flat(),
];
const floorsOf = (...rooms: Pt[][]) =>
  rooms.map((outer, i) => ({ id: `r${i}`, polygon: { outer }, source: {} as Floor["source"] }));

describe("the slab of a storey's rooms", () => {
  it("is what each rectangle taken from every other gives: rooms that overlap, touch and stand apart (RM9.440)", () => {
    const square: Pt[] = [
      [0, 0],
      [400_000, 0],
      [400_000, 5e6],
      [0, 5e6],
    ];
    const rooms = [
      toothed(30, 0, 0, 7000),
      toothed(30, 5000, 3000, 9000),
      square,
      toothed(8, 9e5, 0, 1e4),
      toothed(9, 5e7, 0, 7000),
    ];
    const ring = toothed(12, -2e5, -4e5, 5000);
    let taken: Rect[] = rectsOf(ring);
    const want = [{ outer: ring }];
    for (const room of rooms) {
      let pieces = rectsOf(room);
      for (const t of taken) pieces = pieces.flatMap((p) => rectMinus(p, t));
      taken = [...taken, ...pieces];
      want.push(...pieces.map((p) => rectPolygon(p) as { outer: Pt[] }));
    }
    expect(slabRegion([ring], floorsOf(...rooms), [])).toEqual(want);
  });

  it("takes seconds, not minutes, for two rooms with 300 teeth of different depths (RM9.440)", () => {
    const made = slabRegion([], floorsOf(toothed(300, 0, 0, 7000), toothed(300, 2e7, 0, 9000)), []);
    // Apart, so nothing is taken from either: a band for each depth, and in it what is left between the teeth.
    expect(made).toHaveLength(2 * rectsOf(toothed(300, 0, 0, 7000)).length);
  }, 30_000);

  it("reads what overlaps a piece, not all pieces again for each rectangle: a room over 300 teeth, and two (RM9.440)", () => {
    const comb = toothed(300, 0, 0, 7000);
    const square: Pt[] = [
      [0, 0],
      [9e6, 0],
      [9e6, 9e6],
      [0, 9e6],
    ];
    for (const over of [1, 2]) {
      const ledger: Assumption[] = [];
      const made = slabRegion([], floorsOf(comb, ...Array.from({ length: over }, () => square)), ledger);
      // Within the limit, and together they are the square once.
      expect(ledger).toEqual([]);
      expect(made.reduce((n, p) => n + planArea([p]), 0)).toBe(81e12);
    }
  }, 30_000);

  it("past the limit a room is added whole, with a row (RM9.440)", () => {
    // Each square lies half on the one before it, and is cut by all of them.
    const squares = Array.from({ length: 1500 }, (_, i): Pt[] => {
      const [x, y] = [i * 3000, i * 2000];
      return [
        [x, y],
        [x + 2e6, y],
        [x + 2e6, y + 3e6],
        [x, y + 3e6],
      ];
    });
    const ledger: Assumption[] = [];
    const made = slabRegion([], floorsOf(...squares), ledger);
    const value = "room not fitted to the slab, added whole: past the limit on the work";
    const rows = ledger.filter((a) => a.value === value);
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(ledger.map((a) => a.rule))).toEqual(new Set(["slab-room-unsplit"]));
    for (const { id } of rows.slice(0, 20))
      expect(made).toContainEqual({ outer: squares[Number((id as string).slice(1))] });
  }, 30_000);

  /** `n` triangles, 200 mm a side on a 300 mm grid, from `x` on. */
  const triangles = (n: number, x: number): Pt[][] =>
    Array.from({ length: n }, (_, i) => {
      const [at, y] = [x + 3e5 * (i % 40), 3e5 * Math.floor(i / 40)];
      return [
        [at, y],
        [at + 2e5, y],
        [at, y + 2e5],
      ];
    });

  it("a room that is not rectangular reads only what is near it: 2000 beside a room with 600 teeth (RM9.440)", () => {
    const ledger: Assumption[] = [];
    const comb = toothed(600, 0, 0, 3000);
    const made = slabRegion([], floorsOf(comb, ...triangles(2000, 1e8)), ledger);
    expect(ledger).toEqual([]);
    expect(made).toHaveLength(rectsOf(comb).length + 2000);
    // One that reaches into the teeth is still found to, and one a rectangle covers adds nothing.
    const [over, within] = [triangles(1, 1e5)[0], triangles(1, 1e5)[0]?.map(([x, y]): Pt => [x, y + 8e6])] as Pt[][];
    const near = slabRegion([], floorsOf(comb, ...triangles(100, 1e8), over as Pt[], within as Pt[]), ledger);
    expect(ledger.map((a) => a.id)).toEqual(["r101"]);
    expect(near).toHaveLength(rectsOf(comb).length + 101);
  }, 30_000);

  it("once the limit is spent, a room that is not rectangular reads nothing but itself (RM9.440)", () => {
    // Combs with slanted teeth, all over one another: each is read against every one before it.
    const combs = Array.from({ length: 300 }, (_, k) =>
      toothed(100, 0, 0, 7000).map(([x, y], i): Pt => [x + (i % 4 === 3 ? 100 + k : 0), y]),
    );
    const reads: number[] = [];
    const floors = floorsOf(...combs).map((f, k) => {
      const outer = new Proxy(f.polygon.outer, {
        get: (of, key, to) => {
          if (typeof key === "string" && /^\d+$/.test(key)) reads[k] = (reads[k] ?? 0) + 1;
          return Reflect.get(of, key, to);
        },
      });
      return { ...f, polygon: { outer } };
    });
    const ledger: Assumption[] = [];
    expect(slabRegion([], floors, ledger)).toHaveLength(300);
    const past = ledger.flatMap((a, i) => (`${a.value}`.endsWith("past the limit on the work") ? [i] : []));
    // Every one from the first that is refused, and there are enough on either side of it to tell.
    const first = 300 - past.length;
    expect([first > 10, past.length > 20]).toEqual([true, true]);
    expect(past.map((i) => ledger[i]?.id)).toEqual(past.map((_, i) => `r${first + i}`));
    const corners = combs[0]?.length as number;
    for (let k = first + 1; k < 300; k++) expect(reads[k], `${k}`).toBeLessThanOrEqual(3 * corners);
    expect(reads.reduce((n, r) => n + r, 0)).toBeLessThanOrEqual(MAX_SLAB_REGION_WORK);
  }, 30_000);

  it("the index gives what a plain scan gives, in its order, and pays for all it reads (RM9.440)", () => {
    let seed = 7;
    const next = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    let [paid, read] = [0, 0];
    const index = new BoxIndex<{ box: Rect; id: number }>((n) => {
      paid += n;
      return true;
    });
    const all: Array<{ box: Rect; id: number }> = [];
    for (let id = 0; id < 900; id++) {
      const [x, y, size] = [next(9000), next(9000), id % 50 === 0 ? 8000 : 300];
      const box: Rect = [x, y, x + 1 + next(size), y + 1 + next(size)];
      all.push({ box, id });
      index.add({
        id,
        get box() {
          read++;
          return box;
        },
      });
      const [a, b, w] = [next(9000), next(9000), next(1500) + 1];
      const want = all.filter(({ box: r }) => r[0] < a + w && a < r[2] && r[1] < b + w && b < r[3]);
      expect(index.near([a, b, a + w, b + w])?.map((i) => i.id)).toEqual(want.map((i) => i.id));
    }
    // Three reads for one paid at most: the bounds, the count of cells, the filing.
    expect(read).toBeLessThanOrEqual(3 * paid);
    expect(read).toBeLessThan((900 * 900) / 2);
    const poor = new BoxIndex<{ box: Rect; id: number }>(() => false);
    for (const item of all) poor.add(item);
    expect(poor.near([0, 0, 9000, 9000])).toBe(undefined);
  });
});

describe("past the limit, each wall and column has one row (RM9.440)", () => {
  const LOWER = `wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    wall id=old partition thickness 120 status demolish { (500,2500) (7500,2500) }
    column id=c at (3400,1000) size 300x300
    room id=g at (0,0) size 8000x5000
    roof overhang 400 wall shell ridge x pitch 35 eaves 3400`;
  const LOFT = `room id=loft at (0,0) size 3500x5000
    wall id=lw exterior thickness 200 { (3500,0) (0,0) (0,5000) (3500,5000) }`;
  const rows = (m: Mesh3D): string[] =>
    m.assumptions
      .filter((a) => /^part-under-(slab|storey)-above-not-cut$/.test(a.rule ?? ""))
      .map((a) => `${a.kind}:${a.id} ${a.value}`)
      .sort();
  const heights = (m: Mesh3D, id: string): number =>
    Math.max(
      ...m.nodes
        .filter((n) => n.id === id)
        .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1))),
    ) / 1000;
  /** `run` with `refuse` standing in for a method of the allowance. */
  const refusing = (method: "charge" | "shared" | "cut", when: (n: number) => boolean, value: unknown): Mesh3D => {
    let n = 0;
    const real = SlabCuts.prototype[method] as (...a: unknown[]) => unknown;
    const spy = vi.spyOn(SlabCuts.prototype, method as "charge").mockImplementation(function (this: SlabCuts, ...a) {
      if (!when(n++)) return real.apply(this, a) as boolean;
      this.refused++;
      return value as boolean;
    });
    try {
      return build(LOWER, LOFT);
    } finally {
      spy.mockRestore();
    }
  };

  it("with nothing left at all: the demolished wall and the column too, whatever refused them first", () => {
    const m = refusing("charge", () => true, false);
    expect(rows(m)).toEqual([
      "column:c not cut at the slab above: past the limit on the work",
      "wall:old not cut at the storey above: past the limit on the work",
      "wall:shell not cut at the slab above: past the limit on the work",
    ]);
    for (const id of ["shell", "old", "c"]) expect(heights(m, id), id).toBe(2600);
  });

  it("nothing left at any one step (`followOf`, `overWall`, `clearOf`): as cut, or kept with its row", () => {
    const free = build(LOWER, LOFT);
    expect(rows(free)).toEqual([]);
    for (const id of ["shell", "old", "c"]) expect(heights(free, id), id).toBeGreaterThan(3200);
    let calls = 0;
    const count = (n: number): boolean => {
      calls = n + 1;
      return false;
    };
    refusing("charge", count, false);
    const seen = new Set<string>();
    // Every seventh step from which on nothing is left.
    for (let from = 0; from < calls; from += 7) {
      const m = refusing("charge", (n) => n >= from, false);
      const said = rows(m);
      expect(new Set(said.map((r) => r.split(" ")[0])).size, `${from}`).toBe(said.length);
      for (const id of ["shell", "old", "c"])
        if (heights(m, id) <= 2600)
          expect(
            said.some((r) => r.includes(`:${id} `)),
            `${from} ${id}`,
          ).toBe(true);
      for (const r of said) seen.add(r.replace(/^\S+ /, ""));
    }
    expect(seen).toEqual(
      new Set([
        "not cut at the slab above: past the limit on the work",
        "not cut at the storey above: past the limit on the work",
      ]),
    );
  }, 30_000);
});

it("a slab cut under a carried roof is paid for with the corners that lie on one line, before it is made (RM9.440)", () => {
  const charge = RoofCuts.prototype.charge;
  const spy = vi.spyOn(RoofCuts.prototype, "charge").mockImplementation(function (this: RoofCuts, n: number) {
    given.paid = n;
    return charge.call(this, n);
  });
  given.cuts = [];
  try {
    build(
      `wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
       room id=living at (0,0) size 9000x7000
       roof overhang 400 wall main ridge x pitch 37 eaves 1250`,
      `wall id=a exterior thickness 200 { (0,1000) (9000,1000) (9000,6000) (0,6000) close }
       room id=attic at (0,1000) size 9000x5000`,
    );
  } finally {
    spy.mockRestore();
    given.paid = 0;
  }
  expect(given.cuts.some(({ least, edges }) => least > edges ** 2)).toBe(true);
  for (const { least, paid } of given.cuts) expect(paid).toBeGreaterThanOrEqual(least);
});

describe("a ring longer than an engine's argument limit (RM9.523)", () => {
  it("has its reach with steps read without a RangeError", () => {
    const n = 300_000;
    const outer = Array.from({ length: n }, (_, i): Pt => [i, i % 2]);
    const steps = { side: "bottom", risers: 2, run: 300 } as OutdoorSteps;
    expect(withFlight({ outer }, steps).outer).toEqual([
      [0, 0],
      [n - 1, 0],
      [n - 1, 301],
      [0, 301],
    ]);
  });
});

describe("positive area of a skipped void cut (RM9.644)", () => {
  it("reports a through-cut and full coverage, never just a shared side or corner", () => {
    const ring = [
      [0, 0],
      [4000, 0],
      [4000, 2000],
      [2000, 2000],
      [2000, 4000],
      [0, 4000],
    ] as const;
    for (const turn of [false, true]) {
      const wall = ring.map(([x, y]) => (turn ? `(${4000 - y},${x})` : `(${x},${y})`)).join(" ");
      for (const [x, y, w, h, skipped] of [
        [500, -500, 1000, 5000, true],
        [500, -1100, 1000, 1000, false],
        [-1100, -1100, 1000, 1000, false],
        [2100, 2100, 2000, 2000, false], // both sides of the re-entrant corner
        [-100, -100, 4200, 4200, true],
      ] as const) {
        const at = turn ? `(${4000 - y - h},${x}) size ${h}x${w}` : `(${x},${y}) size ${w}x${h}`;
        const mesh = build(
          "wall exterior thickness 200 { (0,0) (4000,0) }",
          `wall exterior thickness 200 { ${wall} close }
           void id=v at ${at}`,
        );
        const slab = mesh.nodes.find((n) => n.key === "L2/slab:slab");
        const faces = slab?.shells.flatMap((s) => facing(s, true));
        expect(faces?.reduce((sum, f) => sum + area(f.plan), 0)).toBe(13_640_000 * 1e6);
        expect(mesh.assumptions.filter((a) => a.rule === "void-not-cut-non-rect")).toEqual(
          skipped
            ? [
                {
                  kind: "void",
                  id: "v",
                  field: "cut",
                  value: "slab",
                  provenance: "default",
                  rule: "void-not-cut-non-rect",
                },
              ]
            : [],
        );
      }
    }
  });
});
