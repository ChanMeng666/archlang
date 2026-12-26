/** `toDxf` files the walls from the join `compile()` made: no second split; the same bytes as joining again; a changed Scene is joined again; what is kept is bounded. */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCache, compile, lint, type Scene, toDxf } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { meterDraw } from "../src/draw-meter.js";
import {
  clearKeptJoins,
  KEPT_BYTES,
  type KeptJoin,
  keeping,
  keptBytes,
  keptFor,
  type Owned,
} from "../src/geometry/joinery-keep.js";
import { cellsFilled } from "../src/geometry/grid-index.js";
import { edgeBBox, pointCell, reachOf } from "../src/geometry/joinery-classify.js";
import type { JoineryWall } from "../src/geometry/joinery.js";
import { NEAR_WORK, nearAny } from "../src/geometry/joinery-recall.js";
import { sceneMemoStats } from "../src/scene-memo.js";
import { joinCounted } from "../src/wall-lowering.js";
import { classifyWallSet } from "../src/wall-classify.js";
import { corpusFiles } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";

afterEach(clearCache);

const OPTIONS = [{}, { roomAreas: true }, { loadBearingLayer: true }] as const;

/** Every storey's Scene, freshly compiled. */
function storeys(source: string, world?: ReturnType<typeof makeNodeWorld>): Scene[] {
  const r = compile(source, { noCache: true, ...(world ? { world } : {}) });
  return r.errors.length > 0 || !r.scene ? [] : (r.pages?.map((p) => p.scene) ?? [r.scene]);
}

/** A DXF, and the joinery units it took to write: classification, split. */
function counted(scene: Scene, options = {}): { dxf: string; classify: number; split: number } {
  let dxf = "";
  const { used, signal } = meterDraw(() => {
    dxf = toDxf(scene, options);
  });
  expect(signal).toBeUndefined();
  return { dxf, classify: used[0]!, split: used[2]! };
}

/** The file from the kept join, checked against the one joined again once nothing is kept. */
function law(scenes: readonly Scene[]): { classify: number; again: number }[] {
  const fresh: number[] = [];
  const first = scenes.map((s) => OPTIONS.map((o) => counted(s, o)));
  clearKeptJoins();
  scenes.forEach((s, i) => {
    OPTIONS.forEach((o, k) => {
      const again = counted(s, o);
      if (s.walls?.length) {
        expect(first[i]![k]!.split).toBe(0);
        expect(again.split).toBeGreaterThan(0);
      }
      expect(first[i]![k]!.dxf === again.dxf).toBe(true);
      if (k === 0) fresh.push(again.classify);
    });
  });
  return first.map((f, i) => ({ classify: f[0]!.classify, again: fresh[i]! }));
}

describe("over the corpus", () => {
  it("splits no wall again and writes the same bytes", { timeout: 120_000 }, async () => {
    let walled = 0;
    for (const file of corpusFiles()) {
      const scenes = storeys(readFileSync(file, "utf8"), makeNodeWorld(dirname(file)));
      law(scenes);
      walled += scenes.filter((s) => s.walls?.length).length;
      await yieldToEventLoop();
    }
    expect(walled).toBeGreaterThan(80);
  });
});

const PLANS: Record<string, string> = {
  "equal walls of two classes, crossing and meeting": `plan "p" {
    wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
    wall partition thickness 200 { (4000,0) (4000,6000) }
    wall partition thickness 200 { (0,3000) (9000,3000) }
  }`,
  "a remodel in three materials": `plan "p" {
    wall exterior thickness 200 material concrete { (0,0) (9000,0) (9000,6000) (0,6000) close }
    wall partition thickness 100 material brick status new { (4000,0) (4000,6000) }
    wall partition thickness 100 status new load_bearing { (4000,3000) (9000,3000) }
    wall partition thickness 100 status demolish { (2000,0) (2000,6000) }
    wall partition thickness 100 status demolish load_bearing { (0,2000) (2000,2000) }
  }`,
  "a demolished wall under a standing one": `plan "p" {
    wall exterior thickness 200 { (0,0) (9000,0) }
    wall exterior thickness 200 status demolish { (0,0) (9000,0) }
  }`,
  "curves, openings and an open end": `plan "p" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) arc (9000,6000) radius 3000 (0,6000) }
    wall id=v partition thickness 200 { (4000,0) (4000,6000) }
    door on v at 50% width 900
    window on w at 10% width 1200
  }`,
  "a courtyard with one more point on a side": `plan "p" {
    wall exterior thickness 200 { (0,0) (4500,0) (9000,0) (9000,9000) (0,9000) close }
    wall exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
  }`,
};

describe("the hard cases", () => {
  for (const [name, source] of Object.entries(PLANS)) {
    it(name, () => {
      const scenes = storeys(source);
      expect(scenes).toHaveLength(1);
      expect(scenes[0]!.walls!.length).toBeGreaterThan(0);
      law(scenes);
    });
  }

  it("classifies again only where walls of two classes tie", () => {
    const tied = law(storeys(PLANS["equal walls of two classes, crossing and meeting"]!));
    const plain = law(storeys(PLANS["a courtyard with one more point on a side"]!));
    // One group read alone is charged 40 units (`GROUP_WORK`): laying the bands takes the few there are.
    expect(tied[0]!.classify).toBeGreaterThan(400);
    expect(plain[0]!.classify).toBeLessThan(40);
  });
});

describe("equal walls of two classes, turned and mirrored", () => {
  // The junctions go to the exterior class however the plan lies, so each class keeps its area.
  const LINES: [string, [number, number][]][] = [
    [
      "exterior",
      [
        [0, 0],
        [9000, 0],
        [9000, 6000],
        [0, 6000],
      ],
    ],
    [
      "partition",
      [
        [4000, 0],
        [4000, 6000],
      ],
    ],
    [
      "partition",
      [
        [0, 3000],
        [9000, 3000],
      ],
    ],
  ];
  const plan = (move: (x: number, y: number) => [number, number]) =>
    `plan "p" {\n${LINES.map(([c, ps]) => `wall ${c} thickness 200 { ${ps.map(([x, y]) => `(${move(x, y).join(",")})`).join(" ")}${ps.length > 2 ? " close" : ""} }`).join("\n")}\n}`;
  const areas = (source: string): number[] => {
    const scene = storeys(source)[0]!;
    const split = classifyWallSet(scene.walls!, (w) => w.category!, ["exterior", "partition"], keptFor(scene))!;
    const area = (ps: readonly { x: number; y: number }[]) =>
      ps.reduce((a, p, i) => a + (p.x * ps[(i + 1) % ps.length]!.y - ps[(i + 1) % ps.length]!.x * p.y) / 2, 0);
    return split.fills[0]!.byClass.map((c) => Math.abs(c.region.reduce((a, r) => a + area(r), 0)));
  };
  // By hand: a 9000 x 6000 ring of 200 mm walls; the partitions between its inner faces, less their crossing.
  const RING = 9200 * 6200 - 8800 * 5800;
  const INNER = (5800 + 8800) * 200 - 200 * 200;
  const MOVES: Record<string, (x: number, y: number) => [number, number]> = {
    "as written": (x, y) => [x, y],
    mirrored: (x, y) => [-x, y],
    "turned a quarter": (x, y) => [-y, x],
    // 3-4-5, so the corners stay whole numbers.
    "turned off the axes": (x, y) => [(4 * x - 3 * y) / 5, (3 * x + 4 * y) / 5],
  };
  for (const [name, move] of Object.entries(MOVES)) {
    it(name, () => {
      const [exterior, partition] = areas(plan(move));
      expect(exterior).toBeCloseTo(RING, 0);
      expect(partition).toBeCloseTo(INNER, 0);
      law(storeys(plan(move)));
    });
  }
});

describe("the search for a tie is counted", () => {
  // Card RM9.589, review 1: a cell sized from the one short wall gave the 500 long ones 16 million cells.
  const long = (n: number, step: number, length: number) =>
    `for i in 0..${n} { wall exterior thickness 100 { (0,i*${step}) (${length},i*${step}) } }`;
  const TIES: Record<string, string> = {
    "one short wall among 500 long ones": `plan "p" { ${long(500, 2000, 4_000_000)}
      wall exterior thickness 100 { (0,-5000) (200,-5000) }
      wall partition thickness 100 { (0,-300000) (200000,-300000) (200000,-100000) (0,-100000) close }
    }`,
    "a dense partition grid across long exterior walls": `plan "p" { ${long(100, 400, 400_000)}
      for i in 0..100 { wall partition thickness 100 { (i*400,-1000) (i*400,41000) } }
    }`,
  };
  for (const [name, source] of Object.entries(TIES)) {
    it(name, { timeout: 60_000 }, () => {
      const [work] = law(storeys(source));
      expect(work!.classify).toBeLessThanOrEqual(work!.again + NEAR_WORK);
    });
  }

  /** Every wall of a plan as the joinery is handed it, and those of the exterior class. */
  const bands = (source: string): { all: readonly JoineryWall[]; some: JoineryWall[] } => {
    const scene = storeys(source)[0]!;
    let all: readonly JoineryWall[] = [];
    const take = (work: () => Owned[], walls: readonly JoineryWall[]) => {
      all = walls;
      return work();
    };
    joinCounted(scene.walls!, ["x"], undefined, undefined, () => "x", undefined, take);
    return { all, some: all.filter((w) => scene.walls![w.index]!.category === "exterior") };
  };
  const units = (fn: () => void): number => meterDraw(fn).used[0]!;

  it("cell by cell, from the cell size of every wall", { timeout: 30_000 }, () => {
    const { all, some } = bands(TIES["one short wall among 500 long ones"]!);
    const boxes = (walls: readonly JoineryWall[]) =>
      walls.flatMap((w) =>
        w.loops.flat().map((e) => {
          const b = edgeBBox(e);
          const g = reachOf(w);
          return { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
        }),
      );
    const size = pointCell(boxes(all));
    const cells = boxes(some).reduce((n, b) => n + cellsFilled(b, size), 0);
    expect(cells).toBeGreaterThan(some.length);
    expect(units(() => void nearAny(some, all))).toBe(cells);
  });

  it("box by box as it is asked, up to the cap, and is near everything past it", () => {
    // 300 walls over one another: a point beside them reads every box of its cell.
    const { all } = bands(`plan "p" { for i in 0..300 { wall exterior thickness 100 { (0,0) (100000,0) } } }`);
    const beside = { x: 50_000, y: 100_000 };
    const on = { x: 50_000, y: 0 };
    const near = nearAny(all, all);
    expect(near(on)).toBe(true);
    expect(near(beside)).toBe(false);
    const once = units(() => void near(on));
    expect(all).toHaveLength(300);
    // The two long faces of each.
    expect(once).toBeGreaterThanOrEqual(600);
    const fresh = { near: nearAny(all, all) };
    const used = units(() => {
      fresh.near = nearAny(all, all);
      for (let i = 0; i < (2 * NEAR_WORK) / once; i++) fresh.near(on);
    });
    expect(used).toBeLessThanOrEqual(NEAR_WORK);
    expect(used).toBeGreaterThan(NEAR_WORK - 2 * once);
    expect(fresh.near(beside)).toBe(true);
  });

  it("and saves most of the classification where the ties are few", { timeout: 60_000 }, () => {
    const [work] = law(
      storeys(`plan "p" { ${long(40, 5000, 195_000)}
        for i in 0..40 { wall partition thickness 100 { (i*5000,0) (i*5000,195000) } } }`),
    );
    expect(work!.classify).toBeLessThan(work!.again);
  });
});

describe("a Scene a caller changed", () => {
  const source = PLANS["equal walls of two classes, crossing and meeting"]!;
  const CHANGES: Record<string, (s: Scene) => Scene> = {
    "a wall's point moved": (s) => {
      (s.walls![1]!.points[0] as { x: number }).x += 500;
      return s;
    },
    "a wall made thicker": (s) => {
      (s.walls![1] as { thickness: number }).thickness = 300;
      return s;
    },
    "a wall taken out": (s) => {
      s.walls = s.walls!.slice(1);
      return s;
    },
    "a wall put in another class": (s) => {
      (s.walls![1] as { category: string }).category = "exterior";
      return s;
    },
    "a wall of another material": (s) => {
      (s.walls![1] as { material: string }).material = "brick";
      return s;
    },
    "a wall made new": (s) => {
      (s.walls![1] as { status: string }).status = "new";
      return s;
    },
    "a wall demolished": (s) => {
      (s.walls![1] as { status: string }).status = "demolish";
      return s;
    },
    "a wall marked load_bearing": (s) => {
      (s.walls![1] as { loadBearing: boolean }).loadBearing = true;
      return s;
    },
    "a drawn point moved": (s) => {
      for (const n of s.nodes) if (n.prim.t === "hatch") (n.prim.region[0]![0] as { x: number }).x += 500;
      return s;
    },
    "a spread": (s) => ({ ...s }),
    "a structured clone": (s) => structuredClone(s),
  };
  for (const [name, change] of Object.entries(CHANGES)) {
    it(`${name}: the file of a Scene with nothing kept`, () => {
      const scene = change(storeys(source)[0]!);
      const files = OPTIONS.map((o) => toDxf(scene, o));
      clearKeptJoins();
      expect(OPTIONS.map((o) => toDxf(scene, o))).toEqual(files);
    });
  }

  it("the kept join is no part of the Scene as data", () => {
    const scene = storeys(source)[0]!;
    const before = JSON.stringify(scene);
    clearKeptJoins();
    expect(JSON.stringify(scene)).toBe(before);
    expect(storeys(source)[0]).toEqual(scene);
  });
});

describe("what is kept is bounded", () => {
  const grid = `plan "p" {
    for i in 0..60 {
      wall exterior thickness 100 { (0,i*1000) (59000,i*1000) }
      wall exterior thickness 100 { (i*1000,0) (i*1000,59000) }
    }
  }`;
  // One wall and many edges: a join's fixed cost carries the weight in one, its edges in the other. Many walls
  // that merge into a few edges, where the walls' own numbers carry it, follow by hand: each takes long to join.
  const CROWDS: Record<string, [n: number, source: (i: number) => string]> = {
    "one wall": [9000, (i) => `plan "p" { wall exterior thickness 100 { (${i},0) (100000,0) } }`],
    "a grid": [16, (i) => grid.replace("(0,i*1000)", `(${-i},i*1000)`)],
  };
  for (const [name, [n, source]] of Object.entries(CROWDS)) {
    it(`by bytes, over many compiles of ${name}`, { timeout: 120_000 }, async () => {
      clearCache();
      const oldest = storeys(source(0))[0]!;
      const one = keptBytes();
      const dxf = toDxf(oldest);
      const [join] = keptFor(oldest);
      // What it is weighed as is at least what its arrays hold.
      const held = (j: typeof join) => [j!.inputs, j!.ends, j!.sides, j!.arcs].reduce((a, v) => a + v.byteLength, 0);
      expect(one).toBeGreaterThanOrEqual(held(join));
      expect(n * one).toBeGreaterThan(KEPT_BYTES);
      // The Scenes are held, so none of it can go but by the cap.
      const scenes = [oldest];
      for (let i = 1; i < n; i++) {
        scenes.push(...storeys(source(i)));
        expect(keptBytes()).toBeLessThanOrEqual(KEPT_BYTES);
        if (i % 50 === 0) await yieldToEventLoop();
      }
      const all = scenes.flatMap((s) => keptFor(s)).reduce((a, j) => a + held(j), 0);
      expect(all).toBeLessThanOrEqual(KEPT_BYTES);
      expect(all).toBeGreaterThan(0);
      // The first one's join is gone by now: it is made again, with the same file.
      const again = counted(oldest);
      expect(again.split).toBeGreaterThan(0);
      expect(again.dxf === dxf).toBe(true);
      expect(counted(scenes.at(-1)!).split).toBe(0);
      clearCache();
      expect(keptBytes()).toBe(0);
    });
  }

  it("by bytes, over many joins of 402 coincident walls", () => {
    const COINCIDENT = `plan "p" { for i in 0..402 { wall exterior thickness 100 { (0,0) (100000,0) } } }`;
    clearCache();
    const scene = storeys(COINCIDENT)[0]!;
    const [join] = keptFor(scene);
    // A few edges, and the numbers of 402 walls: a weight by edges alone read next to nothing here.
    expect(join!.inputs.byteLength).toBeGreaterThan(10 * join!.ends.byteLength);
    expect(keptBytes()).toBeGreaterThan(join!.inputs.byteLength);
    // The same walls and edges, handed to what keeps them once for each compile of a long run.
    const held: KeptJoin[] = [];
    joinCounted(
      scene.walls!,
      ["x"],
      undefined,
      undefined,
      () => "x",
      undefined,
      (work, walls, cuts, fuse) => {
        const owned = work();
        for (let i = 0; i < 1000; i++) keeping(held)(() => owned, walls, cuts, fuse);
        return owned;
      },
    );
    expect(held).toHaveLength(1000);
    const bytes = held.reduce((a, j) => a + j.inputs.byteLength + j.ends.byteLength + j.sides.byteLength, 0);
    expect(bytes).toBeGreaterThan(KEPT_BYTES / 2);
    expect(bytes).toBeLessThanOrEqual(KEPT_BYTES);
  }, 60_000);

  it("and lint() keeps none of its own drawing", () => {
    clearCache();
    // A labelled room, whose label `annotation-overlap` reads off a drawing `lint()` makes.
    lint(`plan "p" {
      wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      room id=r at (0,0) size 4000x3000 label "Study"
    }`);
    expect(sceneMemoStats().size).toBe(1);
    expect(keptBytes()).toBe(0);
  });
});

describe("a host with no WeakRef", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("compiles, keeps nothing and writes the same file", () => {
    const source = PLANS["a remodel in three materials"]!;
    const files = (): string[] => storeys(source).flatMap((s) => OPTIONS.map((o) => toDxf(s, o)));
    const expected = files();
    clearCache();
    vi.stubGlobal("WeakRef", undefined);
    const got = files();
    expect(keptBytes()).toBe(0);
    expect(counted(storeys(source)[0]!).split).toBeGreaterThan(0);
    expect(got).toEqual(expected);
    expect(got).toHaveLength(OPTIONS.length);
  });
});
