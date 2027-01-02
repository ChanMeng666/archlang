/**
 * What the wall joinery's indices hold at their largest (card RM9.1065): counted, in cells, entries and
 * readers, never in bytes or time. The numbers are read off the indices `compile()`'s own drawing makes.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe as suite, expect, it, vi } from "vitest";
import { meterDraw } from "../src/draw-meter.js";
import { type GridBox, GridIndex } from "../src/geometry/grid-index.js";
import { type EdgeLoop, loopBBox } from "../src/geometry/band.js";
import { bandBBox, type JoineryCut, type JoineryWall } from "../src/geometry/joinery.js";
import { type Classified, classify } from "../src/geometry/joinery-classify.js";
import { PackedCells } from "../src/geometry/packed-cells.js";
import { compile } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY, BUILTIN_RUNTIME } from "../src/registry.js";
import { resolveAll } from "../src/resolve-full.js";
import { drawScene } from "../src/scene-build.js";
import { SHEET_RENDERERS } from "../src/sheet-renderers.js";
import { NULL_WORLD } from "../src/world.js";
import { wideCuts } from "./helpers/metering-plans.js";

/** Half of a 1 mm wall's thickness along each axis of a 45° run. */
const OUT = 0.5 * Math.SQRT1_2;

/** `n` diagonal 1 mm walls `step` apart, each a 1 mm piece that sets the cell and a run of `length` that fills thousands. */
const kinks = (n: number, step: number, length: number): string =>
  [
    'plan "Kinks" {',
    "  units mm",
    ...Array.from({ length: n }, (_, k) => {
      const end = k * step + length + OUT;
      return `  wall partition thickness 1 { (${k * step - OUT},${-OUT}) (${k * step + 1},1) (${end},${length + OUT}) }`;
    }),
    "}",
  ].join("\n");

const draw = (src: string): void => {
  const res = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD);
  const m = meterDraw(() => {
    drawScene(res.ir, {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
  });
  expect(m.signal).toBeUndefined();
};

interface Held {
  /** Buckets that are arrays of their own, under a map's key. */
  arrays: number;
  /** Entries held, over every cell. */
  entries: number;
}

/** What an index holds, in either form of its buckets. */
function heldBy(index: GridIndex<unknown>): Held {
  const own = index as unknown as { buckets: Map<number, Map<number, unknown[]>>; packed?: { held: number } };
  const held = { arrays: 0, entries: own.packed?.held ?? 0 };
  for (const col of own.buckets.values())
    for (const b of col.values()) {
      held.arrays++;
      held.entries += b.length;
    }
  return held;
}

/** The indices `src`'s drawing fills from the functions named, and what each holds once it is drawn. */
function indices(src: string, from: string): Held[] {
  const met = new Map<GridIndex<unknown>, boolean>();
  const insert = GridIndex.prototype.insert;
  vi.spyOn(GridIndex.prototype, "insert").mockImplementation(function (this: GridIndex<unknown>, b, i) {
    if (!met.has(this)) met.set(this, new Error().stack!.includes(from));
    insert.call(this, b, i);
  });
  draw(src);
  return [...met].filter(([, ours]) => ours).map(([index]) => heldBy(index));
}

afterEach(() => {
  vi.restoreAllMocks();
});

suite("the joinery's indices hold numbers, and only the cells they ask about (card RM9.1065)", () => {
  it("the classification's wall index holds the cells the edges are read in, not every cell they fill", () => {
    // 20 walls of 7 m: their long faces fill 490,000 cells, and some 140 edges are read in a few each.
    const held = indices(kinks(20, 1000, 700), "joinery-classify");
    expect(held).toHaveLength(1);
    expect(held[0]!.arrays).toBe(0);
    expect(held[0]!.entries).toBeGreaterThan(100);
    expect(held[0]!.entries).toBeLessThan(1_000);
  });

  it("the classification's cut index too", () => {
    // 20 wide cuts fill 15,851 cells each (317,020); 166 edge groups read at most four cells apiece.
    const held = indices(wideCuts(20), "joinery-classify");
    const cuts = held.reduce((n, h) => n + h.entries, 0);
    expect(held.every((h) => h.arrays === 0)).toBe(true);
    expect(cuts).toBeGreaterThan(100);
    expect(cuts).toBeLessThan(30_000);
  });

  it("the split's index, which is asked about every cell, holds no array a cell", () => {
    const held = indices(kinks(20, 1000, 100), "splitAll");
    expect(held).toHaveLength(1);
    expect(held[0]!.arrays).toBe(0);
    expect(held[0]!.entries).toBeGreaterThan(200_000);
  });

  it("one crowded cell's reader is used up before the next is made", () => {
    // Zig-zag walls over one another: every cell holds more entries than a scan reads twice.
    const pile = Array.from({ length: 12 }, (_, k) => {
      const pts = Array.from({ length: 30 }, (_, i) => `(${i * 40},${k + (i % 2)})`);
      return `  wall partition thickness 100 { ${pts.join(" ")} }`;
    });
    const forEach = GridIndex.prototype.forEach;
    const order: GridIndex<unknown>[] = [];
    vi.spyOn(GridIndex.prototype, "forEach").mockImplementation(function (this: GridIndex<unknown>, b, v, pay) {
      // A reader asks a box with an extent; the scans ask a point.
      if (b.maxX > b.minX && order.at(-1) !== this && new Error().stack!.includes("joinery-classify")) order.push(this);
      forEach.call(this, b, v, pay);
    });
    draw(['plan "Pile" {', "  units mm", ...pile, "}"].join("\n"));
    expect(new Set(order).size).toBeGreaterThan(5);
    // Each reader's queries come together: none is asked again once another was.
    expect(order).toHaveLength(new Set(order).size);
  });
});

/** Every {@link PackedCells} that was asked for a cell while `run` ran. */
function askedDuring(run: () => void): PackedCells[] {
  const met = new Set<PackedCells>();
  const ask = PackedCells.prototype.ask;
  vi.spyOn(PackedCells.prototype, "ask").mockImplementation(function (this: PackedCells, cx, cy) {
    met.add(this);
    ask.call(this, cx, cy);
  });
  run();
  return [...met];
}

suite("the classification asks for every cell it reads (card RM9.1065)", () => {
  const ring = (x0: number, y0: number, x1: number, y1: number): EdgeLoop => {
    const p = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    return p.map((a, i) => ({ t: "line", a, b: p[(i + 1) % 4]! }));
  };
  const cut = (index: number, ...at: [number, number, number, number]): JoineryCut => {
    const loop = ring(...at);
    return { index, loop, bbox: loopBBox(loop) };
  };

  it("a probe that lands in the cut cell beside its midpoint's", () => {
    const loops = [ring(0, -1000, 1000, 1000)];
    const wall: JoineryWall = { index: 0, id: "w", thickness: 100, group: "g", loops, bbox: bandBBox(loops) };
    // Three 100 mm cuts and the one beside the midpoint: the cells are 100 mm. That one ends 0.01 mm short
    // of the cell line, so the next cell, which the midpoint is in, does not hold it.
    const far = [0, 1, 2].map((k) => cut(k + 1, 300 + 200 * k, 500, 400 + 200 * k, 600));
    const sides = [
      { beside: cut(0, 120, 20, 199.99, 80), from: { x: 200, y: 30 }, to: { x: 200, y: 70 } },
      { beside: cut(0, 20, 120, 80, 199.99), from: { x: 30, y: 200 }, to: { x: 70, y: 200 } },
    ];
    for (const { beside, from, to } of sides) {
      const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
      let read: Classified[] = [];
      const cells = askedDuring(() => {
        read = classify([{ rep: { t: "line", a: from, b: to }, mid }], [wall], [beside, ...far], undefined, undefined);
      });
      // In the opening on one side, in the wall on the other.
      expect([read[0]!.plus, read[0]!.minus].filter((o) => o === null)).toHaveLength(1);
      expect(cells).toHaveLength(2);
      expect(cells.map((c) => c.missed)).toEqual([false, false]);
    }
  });

  it("no cell is read that was not asked for, over a few examples and hostile plans", () => {
    let indices = 0;
    for (const file of ["courtyard-house", "bungalow", "garden-house", "hillside-villa", "aquarium", "library"]) {
      const src = readFileSync(new URL(`../examples/${file}.arch`, import.meta.url), "utf8");
      const cells = askedDuring(() => {
        compile(src, { noCache: true });
      });
      expect(cells.filter((c) => c.missed)).toEqual([]);
      indices += cells.length;
      vi.restoreAllMocks();
    }
    for (const src of [kinks(5, 3, 300), wideCuts(5)]) {
      const cells = askedDuring(() => draw(src));
      expect(cells.filter((c) => c.missed)).toEqual([]);
      indices += cells.length;
      vi.restoreAllMocks();
    }
    expect(indices).toBeGreaterThan(12);
  });
});

suite("a packed index answers what the maps do", () => {
  /** A deterministic stream in [0, 1). */
  const stream = (seed: number) => (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed / 2 ** 32;
  };
  const box = (x: number, y: number, w: number, h: number): GridBox => ({ minX: x, minY: y, maxX: x + w, maxY: y + h });
  const ODD: GridBox[] = [
    box(0, 0, -5, 3),
    box(0, 0, 3, -50),
    box(Number.NaN, 0, 1, 1),
    box(0, 0, Number.POSITIVE_INFINITY, 1),
    box(-1e6, 0, 2e6, 2e6),
    box(1e18, 0, 1, 1),
    box(-0, -0, 0, 0),
  ];
  const some = (rnd: () => number, n: number): GridBox[] =>
    Array.from({ length: n }, () => {
      const thin = rnd();
      const w = rnd() * (thin < 0.3 ? 900 : 30);
      return box(rnd() * 1000 - 500, rnd() * 1000 - 500, w, rnd() * (thin > 0.7 ? 900 : 30));
    });
  const reads = (index: GridIndex<number>, q: GridBox) => {
    const pay: number[] = [];
    const items: number[] = [];
    index.forEach(
      q,
      (i) => items.push(i),
      (n) => pay.push(n),
    );
    return { pay, items, range: index.rangeCells(q), fallback: index.takesFallback(q) };
  };

  it("for every query: the same buckets, order, fallback and reads told to `pay`", () => {
    let fallbacks = 0;
    let visited = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rnd = stream(seed);
      const maps = new GridIndex<number>(10);
      const packed = new GridIndex<number>(10, undefined, new PackedCells());
      const boxes = [...some(rnd, seed * 2), ...(seed % 2 ? ODD : [])];
      boxes.forEach((b, i) => {
        maps.insert(b, i);
        packed.insert(b, i);
      });
      for (const q of [...some(rnd, 30), ...ODD, box(-1e5, -1e5, 2e5, 2e5)]) {
        if (Number.isNaN(q.minX)) continue; // a midpoint that is no number: the maps' fallback reads whole rows
        const was = reads(maps, q);
        expect(reads(packed, q)).toEqual(was);
        if (was.fallback) fallbacks++;
        visited += was.items.length;
        // The later entries, each bucket backwards.
        if (was.fallback) continue;
        const after = Math.floor(boxes.length / 2);
        const buckets: number[][] = [];
        maps.forEachBucket(q, (b) => buckets.push([...b]));
        const later: number[] = [];
        let told = 0;
        packed.forEachLater(
          q,
          after,
          (i) => later.push(i),
          () => told++,
        );
        const back = buckets.map((b) => b.filter((i) => i > after).reverse());
        expect(later).toEqual(back.flat());
        expect(told).toBe(buckets.reduce((n, b) => n + Math.min(b.length, b.filter((i) => i > after).length + 1), 0));
      }
      // An insert after a question is met by the next one.
      maps.insert(box(0, 0, 25, 25), 999);
      packed.insert(box(0, 0, 25, 25), 999);
      expect(reads(packed, box(0, 0, 5, 5))).toEqual(reads(maps, box(0, 0, 5, 5)));
    }
    expect(fallbacks).toBeGreaterThan(100);
    expect(visited).toBeGreaterThan(1_000);
  });

  it("holding only the cells asked for, a point in one of them meets the same entries", () => {
    const rnd = stream(7);
    const cells = new PackedCells();
    const maps = new GridIndex<number>(10);
    const packed = new GridIndex<number>(10, undefined, cells);
    some(rnd, 200).forEach((b, i) => {
      maps.insert(b, i);
      packed.insert(b, i);
    });
    const points = Array.from({ length: 300 }, () => box(rnd() * 1000 - 500, rnd() * 1000 - 500, 0, 0));
    for (const p of points) cells.ask(Math.floor(p.minX / 10), Math.floor(p.minY / 10));
    let met = 0;
    for (const p of points) {
      expect(packed.queryBox(p)).toEqual(maps.queryBox(p));
      met += maps.queryBox(p).length;
    }
    expect(met).toBeGreaterThan(200);
    expect(cells.size).toBeLessThanOrEqual(300);
    expect(heldBy(packed).entries).toBeLessThan(heldBy(maps).entries / 10);
    expect(cells.missed).toBe(false);
  });

  it("a question about a cell nobody asked for is answered in full, and says so", () => {
    const at = (x: number, y: number): GridBox => box(x, y, 0, 0);
    for (const q of [at(25, 5), box(5, 5, 20, 0), box(5, 5, 0, 20)]) {
      const cells = new PackedCells();
      const packed = new GridIndex<number>(10, undefined, cells);
      cells.ask(0, 0);
      packed.insert(box(0, 0, 29, 29), 7);
      expect(packed.queryBox(at(5, 5))).toEqual([7]);
      expect([cells.held, cells.missed]).toEqual([1, false]);
      expect(packed.queryBox(q)).toEqual([7]);
      expect([cells.held, cells.missed]).toEqual([9, true]);
      cells.ask(0, 0);
      expect(packed.queryBox(at(15, 15))).toEqual([7]);
    }
  });

  it("has no bucket lists to hand over, and says so rather than handing over none", () => {
    const packed = new GridIndex<number>(10, undefined, new PackedCells());
    packed.insert(box(0, 0, 5, 5), 0);
    expect(() => packed.forEachBucket(box(0, 0, 5, 5), () => {})).toThrow("no bucket lists");
  });
});
