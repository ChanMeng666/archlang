/**
 * The drawing's meter (`src/draw-meter.ts`; card RM9.123 (c), RM-D227): what `compile()` does while it
 * draws and the drawing budget's estimate cannot see, charged before it is done, each storey against
 * caps of its own, and refused as `E_DRAWING_LIMIT`. Counts, never time.
 *
 * Pinned: each cap is at least ten times the largest count of the corpus this file re-reads (every
 * corpus `.arch` file, the work-count table's plans and the heaviest plans the tests build); a storey
 * drawn to a cap passes and one count past it is refused, for each count; a storey counts afresh, in
 * the plan view and the `--view` drawing; a crossing stops within one charge of the cap and names its
 * storey; ordinary large plans, multi-storey ones among them, stay under both caps; a nested drawing
 * leaves the outer meter as it found it; the joinery's split phase is charged before its cells are
 * filled and its pairs intersected (card RM9.130); `lint()`'s own drawing is held to the same caps
 * and skips its annotation rules past one, whether it draws the storey or the Scene memo hands it back;
 * `describe()` is not held by it. The room-label relocation (card RM9.152) is a fourth count, which
 * `lint()`'s own drawing is held to and `compile()` is never refused by: the corpus spends under a
 * tenth of its cap, a held drawing stops at it, and `lint()` skips its annotation rules past it, drawn
 * or handed back alike. Past it `compile()` stops relocating (card RM9.178): the labels not yet moved
 * stay at their default spot, in plot order, a label moving only once its turn is paid in full; the plan
 * draws with one `W_LABEL_LIMIT` a storey; a compile under the cap draws as before; and a Scene whose
 * relocation stopped is never offered to the memo.
 */

import { SHEET_RENDERERS } from "../src/sheet-renderers.js";
import { resolveAll, resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe as suite, expect, it, vi } from "vitest";
import { genPlan, OPENING_HEAVY } from "../bench/gen.js";
import {
  chargeDraw,
  chargeLabelSetup,
  drawStorey,
  FREE_LABEL_SETUP,
  labelSetupAsked,
  labelSteps,
  labelsStopped,
  MAX_JOINERY_SPLIT_WORK,
  MAX_JOINERY_SPLIT_WORK_TOTAL,
  MAX_JOINERY_WORK,
  MAX_JOINERY_WORK_TOTAL,
  MAX_LABEL_WORK,
  MAX_LABEL_WORK_TOTAL,
  MAX_TAG_TESTS,
  MAX_TAG_TESTS_TOTAL,
  meterDraw,
  storeyDrawn,
} from "../src/draw-meter.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { pointInPolygon, polygonCentroid, polygonLabelPoint } from "../src/geometry/polygon.js";
import * as band from "../src/geometry/band.js";
import { GridIndex } from "../src/geometry/grid-index.js";
import { clearCache, compile, describe, lint, lintWithCoverage } from "../src/index.js";
import { parse } from "../src/parser.js";
import { compileWork } from "./helpers/compile-work.js";
import { BUILTIN_REGISTRY, BUILTIN_RUNTIME } from "../src/registry.js";
import { drawScene } from "../src/scene-build.js";
import { sceneMemoStats } from "../src/scene-memo.js";
import { meteredScene } from "../src/scene-memo-read.js";
import type { World } from "../src/world.js";
import { NULL_WORLD } from "../src/world.js";
import { corpusFiles } from "./helpers/corpus.js";
import { workCountPlans } from "./helpers/work-counts.js";
import { worldFor } from "./helpers/world.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/** `n` zig-zag walls of `points` points, a millimetre apart and 100 mm thick: every band over every other. */
const pile = (n: number, points: number): string => {
  const lines = ['plan "Pile" {', "  units mm"];
  for (let k = 0; k < n; k++) {
    const pts = Array.from({ length: points }, (_, i) => `(${i},${k + (i % 2)})`);
    lines.push(`  wall partition thickness 100 { ${pts.join(" ")} }`);
  }
  lines.push("}");
  return lines.join("\n");
};

/** One wall traced through `n` points (zig-zagging here; any shape costs about the same): every probe winds the whole band, so the work grows as n². */
const zigzag = (n: number): string =>
  `  wall partition thickness 100 { ${Array.from({ length: n }, (_, i) => `(${i * 100},${(i % 2) * 10})`).join(" ")} }`;

/** The statements of a one-storey plan inside its braces, less the plan-wide settings a storey cannot hold. */
const body = (src: string): string =>
  src
    .slice(src.indexOf("{") + 1, src.lastIndexOf("}"))
    .split("\n")
    .filter((l) => !/^\s*(units|grid|paper|north|schedule) /.test(l))
    .join("\n");

/** A plan of the given storeys' bodies. */
const levels = (...bodies: string[]): string =>
  ['plan "Levels" {', "  units mm", ...bodies.map((b, k) => `  level ${k} {\n${b}\n  }`), "}"].join("\n");

/** `n` windows at one place on one wall, on a sheet that tags them: every tag tested against every other. */
const stacked = (n: number): string =>
  [
    'plan "Tags" {',
    "  units mm",
    "  paper A0 landscape",
    "  schedule openings",
    "  wall id=w exterior thickness 200 { (0,0) (20000,0) }",
    ...Array.from({ length: n }, () => "  window on w at 10000 width 900"),
    "}",
  ].join("\n");

/** Half of a 1 mm wall's thickness along each axis of a 45° run: how far the free ends below are written out. */
const OUT = 0.5 * Math.SQRT1_2;

/**
 * `n` parallel 1 mm walls on the diagonal, a metre apart, each a 1 mm step and then a 700 mm run (card
 * RM9.128): the step's and the ends' tiny boxes are most of the wall index's boxes, so their median sets
 * its cell at about 6.5 mm, and each run's two faces fill some 12,000 cells apiece. Before RM9.128 an
 * edge was charged a flat forty units whatever it filled: 1,000 of these walls took 5.6 s and 3.9 GB,
 * 2,000 ran out of a 4 GB heap.
 */
const kink = (n: number): string => {
  const lines = ['plan "Kink" {', "  units mm"];
  for (let k = 0; k < n; k++) {
    lines.push(
      `  wall partition thickness 1 { (${k * 1000 - OUT},${-OUT}) (${k * 1000 + 1},1) (${k * 1000 + 700 + OUT},${700 + OUT}) }`,
    );
  }
  lines.push("}");
  return lines.join("\n");
};

/**
 * `kink` with a 100 mm run (card RM9.130, from the #1593 review): the split index's cell is set by the
 * same tiny boxes, and each run's faces fill some 5,500 of its cells apiece. Before RM9.130 the split
 * phase charged nothing: 300 of these walls bucketed 3.3 million cells (0.85 s, 611 MB), 1,000 of them
 * 2.4 s and 1.7 GB, 3,000 ran out of a 4 GB heap.
 */
const kinkRun = (n: number): string => {
  const lines = ['plan "Kink" {', "  units mm"];
  for (let k = 0; k < n; k++) {
    lines.push(
      `  wall partition thickness 1 { (${k * 1000 - OUT},${-OUT}) (${k * 1000 + 1},1) (${k * 1000 + 100 + OUT},${100 + OUT}) }`,
    );
  }
  lines.push("}");
  return lines.join("\n");
};

/**
 * The #1598 review's shape (card RM9.130, fix round 1): `h` horizontal walls whose faces fill some
 * 15,000 cells of the split index apiece, 20 tiny walls that set its cell, and `m` long diagonal walls,
 * each face too large to bucket. A diagonal face's query spans more cells than the index has buckets, so
 * the index answers it from every populated bucket, reading and sorting their keys and visiting every
 * bucketed entry: before the walk was charged, 20 and 200 counted 523,170 units and took 15 s.
 */
const sparse = (h: number, m: number): string => {
  const lines = ['plan "Sparse" {', "  units mm"];
  for (let k = 0; k < h; k++) {
    const y = 15300 + 20 * k;
    lines.push(`  wall partition thickness 1 { (-0.5,${y}) (${y - 299.5},${y}) }`);
  }
  for (let k = 0; k < 20; k++) {
    lines.push(`  wall partition thickness 1 { (${-5000.5 - k * 10},-5000) (${-4998.5 - k * 10},-5000) }`);
  }
  for (let k = 0; k < m; k++)
    lines.push(`  wall partition thickness 1 { (${3 * k - OUT},${-OUT}) (${20000 + 3 * k + OUT},${20000 + OUT}) }`);
  lines.push("}");
  return lines.join("\n");
};

/**
 * The #1598 round-2 review's shape: 40 identical 32 m walls, bucketed; 20 tiny walls that set the split
 * index's cell (2 mm); and 20 collinear 40 m walls, each face too large to bucket, whose queries do not
 * take the fallback (their range has fewer cells than the index has buckets) but walk a range their
 * insert never paid for.
 */
const stackOverflow = (): string => {
  const lines = ['plan "StackOverflow" {', "  units mm"];
  for (let k = 0; k < 40; k++) lines.push("  wall partition thickness 1 { (-0.5,0) (32000.5,0) }");
  for (let k = 0; k < 20; k++) {
    lines.push(`  wall partition thickness 1 { (${-5000.5 - k * 10},-5000) (${-4998.5 - k * 10},-5000) }`);
  }
  for (let k = 0; k < 20; k++) lines.push(`  wall partition thickness 1 { (${-0.5 - k},0) (${40000.5 - k},0) }`);
  lines.push("}");
  return lines.join("\n");
};

/**
 * A large site, the #1598 round-2 review's: an octagonal boundary wall 120 m across its corners, a
 * curved garden wall of 400 points, a 25 by 25 grid of 4 m bays drawn as separate walls, and 100
 * diagonal 80 m garden walls; 1,409 walls. The diagonals' queries take the split index's fallback.
 */
const site = (): string => {
  const r = (v: number) => Math.round(v);
  const lines = ['plan "Site" {', "  units mm"];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 + Math.PI / 8;
    const b = ((k + 1) * Math.PI) / 4 + Math.PI / 8;
    lines.push(
      `  wall exterior thickness 300 { (${r(120_000 * Math.cos(a))},${r(120_000 * Math.sin(a))}) (${r(120_000 * Math.cos(b))},${r(120_000 * Math.sin(b))}) }`,
    );
  }
  const pts: string[] = [];
  for (let k = 0; k < 400; k++) {
    const t = (k / 400) * 1.2;
    pts.push(`(${r(-60000 + 50000 * Math.cos(t))},${r(-60000 + 50000 * Math.sin(t))})`);
  }
  lines.push(`  wall partition thickness 200 { ${pts.join(" ")} }`);
  for (let i = 0; i <= 25; i++) {
    for (let j = 0; j < 25; j++) {
      lines.push(`  wall partition thickness 100 { (${i * 4000},${j * 4000}) (${i * 4000},${(j + 1) * 4000}) }`);
      lines.push(`  wall partition thickness 100 { (${j * 4000},${i * 4000}) (${(j + 1) * 4000},${i * 4000}) }`);
    }
  }
  for (let k = 0; k < 100; k++) {
    lines.push(`  wall partition thickness 150 { (${-80000 + 3000 * k},-70000) (${-23000 + 3000 * k},-13000) }`);
  }
  lines.push("}");
  return lines.join("\n");
};

/** {@link stacked} with a room behind the wall, so `lint()`'s annotation rules draw the storey. */
const stackedRoom = (n: number): string =>
  stacked(n).replace("  window", "  room id=r at (0,0) size 20000x5000 uses living\n  window");

/** Two storeys of {@link stackedRoom}'s wall, room and `windows` stacked windows. */
const roomLevels = (windows: number): string =>
  [
    'plan "Tags" {',
    "  units mm",
    "  paper A0 landscape",
    "  schedule openings",
    ...[0, 1].map((k) => `  level ${k} {\n${body(stackedRoom(windows))}\n  }`),
    "}",
  ].join("\n");

/** As `test/opening-host-on-edge.test.ts` builds it: a living room `bays` × 6 m long, a bedroom hung under each bay. */
const comb = (bays: number): string =>
  [
    'plan "t" {',
    "  units mm",
    `  room id=liv at (0,0) size ${6000 * bays}x4000 uses living`,
    ...Array.from(
      { length: bays },
      (_, k) => `  room id=r${k} at (${6000 * k + 3000},-3000) size 3000x3000 uses bedroom`,
    ),
    "  walls from rooms exterior 300 partition 100",
    ...Array.from(
      { length: bays },
      (_, k) => `  window id=w${k} on liv.top at ${6000 * k + 1500} from start width 1200`,
    ),
    "  door id=e on liv.left at center width 1000 swing into liv",
    "}",
  ].join("\n");

/** As `test/window-opening-fix-charge.test.ts` builds it: 300 looped off-wall windows, the corpus's most joinery. */
const offWall300 = (): string =>
  [
    'plan "P" {',
    "  units mm",
    "  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }",
    "  for i in 0..300 { window at (3000 + i, 3000) width 900 }",
    "}",
  ].join("\n");

/** As `test/sheet-annotations.test.ts` builds it: 900 windows on a 6 m wall, tagged on an A3 sheet. */
const crowded900 = (): string =>
  [
    'plan "Crowded" {',
    "  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }",
    "  room id=r at (0,0) size 6000x3000",
    "  paper A3 landscape",
    ...Array.from({ length: 900 }, (_, i) => `  window on w at ${Math.floor(((i + 0.5) * 6000) / 900)} width 10`),
    "  schedule openings sizes",
    "}",
  ].join("\n");

/** As `test/drawing-budget.test.ts` builds it: the red team's 24-storey tower, 200 flats a floor, the corpus's most joinery over a whole plan. */
const tower24 = (): string => {
  const unit = `  component flat(x, y, n) {
    room at (x, y) size 4000x5000 label "Flat {n}"
    wall interior thickness 100 { (x, y) (x + 4000, y) }
    door at (x + 2000, y) width 900
  }\n`;
  const floor =
    "    for i in 0..20 {\n      for j in 0..10 {\n        flat(i * 4000, j * 5000, i * 10 + j)\n      }\n    }\n" +
    "    for i in 0..21 { column at (i * 4000 - 150, -2000) size 300x300 }";
  return `plan "P" {\n  units mm\n${unit}${Array.from({ length: 24 }, (_, k) => `  level ${k} {\n${floor}\n  }`).join("\n")}\n}\n`;
};

/** `n` storeys of `windows` windows at one place on one wall, on a sheet that tags them. */
const tagLevels = (n: number, windows: number): string =>
  [
    'plan "Tags" {',
    "  units mm",
    "  paper A0 landscape",
    "  schedule openings",
    ...Array.from({ length: n }, (_, k) => `  level ${k} {\n${body(stacked(windows))}\n  }`),
    "}",
  ].join("\n");

/** Every storey of `src` drawn under ONE meter, as `compile()` draws them, whose whole-compile counts start at `total`. */
const whole = (src: string, total: readonly number[] = [0, 0]) => {
  const res = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD);
  return meterDraw(
    () => {
      for (const l of res.levels) {
        drawStorey(l.level);
        drawScene(l.ir, {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
      }
    },
    [0, 0],
    total,
  );
};

/** The most label setup one storey {@link measureStoreys} drew asked for, its free reads among them. */
const askedMost = { setup: 0 };
/** Each storey of `src` drawn as `compile()` draws it, under a meter started at `start`: what each counted. */
function* measureStoreys(src: string, start: readonly number[] = [0, 0], world: World = NULL_WORLD) {
  const res = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, world);
  for (const ir of res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir]) {
    yield meterDraw(() => {
      drawScene(ir, {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
      askedMost.setup = Math.max(askedMost.setup, labelSetupAsked());
    }, start);
  }
}
const storeys = (...args: Parameters<typeof measureStoreys>) => [...measureStoreys(...args)];
const most = (src: string, k: 0 | 1 | 2, world?: World): number =>
  Math.max(...storeys(src, [0, 0], world).map((m) => m.used[k]!));

const refusals = (src: string, opts: object = {}) =>
  compile(src, { noCache: true, ...opts }).diagnostics.filter((d) => d.code === "E_DRAWING_LIMIT");

suite("the drawing's meter (card RM9.123 (c))", () => {
  // Measured over the whole corpus, the tests' own plans included, the largest storey counts 2,458,404
  // units of joinery (`offWall300` above) and 295,996 tag tests (the 900 crowded windows above,
  // reissued at A4 1:5; 207,590 on the A3 sheet this builds). This re-reads every corpus `.arch` file,
  // the work-count table's plans and both of those plans, so a charge that grows past a tenth of a cap
  // shows here.
  //
  // The whole-compile caps (card RM9.129) hold the same rule over every storey's counts summed: the
  // largest is `tower24` above, 24 storeys of 145,590 units, 3,494,160. Each is at least its storey's
  // cap too, so a one-storey plan is never refused by the whole compile's cap before its own.
  //
  // The split's caps (card RM9.130) likewise: the largest storey is `offWall300` again, 337,396 units,
  // and no plan's storeys sum past it, so the whole cap is the storey's own.
  it("each cap is at least ten times the largest count of the corpus", async () => {
    let joinery = 0;
    let tags = 0;
    let split = 0;
    let joineryTotal = 0;
    let tagsTotal = 0;
    let splitTotal = 0;
    let labels = 0;
    let labelsTotal = 0;
    askedMost.setup = 0;
    const take = (ms: { used: number[] }[]): void => {
      labels = Math.max(labels, ...ms.map((m) => m.used[3]!));
      labelsTotal = Math.max(
        labelsTotal,
        ms.reduce((n, m) => n + m.used[3]!, 0),
      );
      joinery = Math.max(joinery, ...ms.map((m) => m.used[0]!));
      tags = Math.max(tags, ...ms.map((m) => m.used[1]!));
      split = Math.max(split, ...ms.map((m) => m.used[2]!));
      splitTotal = Math.max(
        splitTotal,
        ms.reduce((n, m) => n + m.used[2]!, 0),
      );
      joineryTotal = Math.max(
        joineryTotal,
        ms.reduce((n, m) => n + m.used[0]!, 0),
      );
      tagsTotal = Math.max(
        tagsTotal,
        ms.reduce((n, m) => n + m.used[1]!, 0),
      );
    };
    for (const f of corpusFiles({ absolute: true })) {
      take(storeys(readFileSync(f, "utf8"), [0, 0], worldFor(dirname(f))));
      await yieldToEventLoop();
    }
    for (const p of workCountPlans()) {
      take(storeys(p.src, [0, 0], p.world));
      await yieldToEventLoop();
    }
    expect(joinery, "no corpus plan joins walls").toBeGreaterThan(0);
    expect(tags, "no corpus plan tags an opening").toBeGreaterThan(0);
    for (const src of [comb(200), offWall300(), crowded900(), tower24()]) {
      take(storeys(src));
      await yieldToEventLoop();
    }
    expect(joinery).toBeGreaterThanOrEqual(2_458_404);
    expect(tags).toBeGreaterThan(200_000);
    expect(joineryTotal).toBeGreaterThanOrEqual(3_494_160);
    expect(split).toBeGreaterThanOrEqual(337_396);
    expect(MAX_JOINERY_SPLIT_WORK).toBeGreaterThanOrEqual(10 * split);
    expect(MAX_JOINERY_SPLIT_WORK_TOTAL).toBeGreaterThanOrEqual(Math.max(10 * splitTotal, MAX_JOINERY_SPLIT_WORK));
    expect(MAX_JOINERY_WORK).toBeGreaterThanOrEqual(10 * joinery);
    expect(MAX_TAG_TESTS).toBeGreaterThanOrEqual(10 * tags);
    expect(MAX_JOINERY_WORK_TOTAL).toBeGreaterThanOrEqual(Math.max(10 * joineryTotal, MAX_JOINERY_WORK));
    expect(MAX_TAG_TESTS_TOTAL).toBeGreaterThanOrEqual(Math.max(10 * tagsTotal, MAX_TAG_TESTS));
    // The room-label relocation (card RM9.152): the largest storey is `comb(200)`'s, 14,561,282 reads
    // when measured (`tower24`'s 3,046,512, `test/fixtures/chain30.arch` the corpus file's 541,284), and
    // `tower24`'s 24 storeys sum to 73,088,840, the largest whole plan.
    expect(labels, "no corpus plan relocates a label").toBeGreaterThan(100_000);
    expect(MAX_LABEL_WORK).toBeGreaterThanOrEqual(10 * labels);
    // The setup's free reads (card RM9.184) keep the same margin, so no corpus plan's count moves with it.
    expect(askedMost.setup).toBeGreaterThan(0);
    expect(FREE_LABEL_SETUP).toBeGreaterThanOrEqual(10 * askedMost.setup);
    expect(MAX_LABEL_WORK_TOTAL).toBeGreaterThanOrEqual(Math.max(10 * labelsTotal, MAX_LABEL_WORK));
  }, 120_000);

  // The pile counts 210,666 units (105,106 reads, 279,732 wound edges) and 338,776 of the split; 150 stacked windows 450,900 tag tests. Each charge comes before its
  // work, so the last one allowed is the cap itself.
  it("a storey that counts exactly to a cap passes, and one count more is refused", () => {
    const walls = pile(16, 16);
    const [x] = storeys(walls);
    // Every read and an eighth of every wound edge is charged, besides the forties.
    const w = compileWork(walls);
    expect(x!.used[0]).toBeGreaterThanOrEqual(w.joineryClassifyReads + w.joineryWindingReads / 8);
    expect(storeys(walls, [MAX_JOINERY_WORK - x!.used[0]!, 0])[0]!.signal).toBeUndefined();
    expect(storeys(walls, [MAX_JOINERY_WORK - x!.used[0]! + 1, 0])[0]!.signal?.count).toBe(0);
    // The split's count on the same pile (card RM9.130), held to its own cap the same way.
    expect(x!.used[2]).toBe(338_776);
    expect(storeys(walls, [0, 0, MAX_JOINERY_SPLIT_WORK - x!.used[2]!])[0]!.signal).toBeUndefined();
    expect(storeys(walls, [0, 0, MAX_JOINERY_SPLIT_WORK - x!.used[2]! + 1])[0]!.signal?.count).toBe(2);

    const tags = stacked(150);
    const [t] = storeys(tags);
    expect(t!.used[1]).toBeGreaterThan(0);
    expect(t!.used[1]).toBe(compileWork(tags).openingTagTests);
    expect(storeys(tags, [0, MAX_TAG_TESTS - t!.used[1]!])[0]!.signal).toBeUndefined();
    expect(storeys(tags, [0, MAX_TAG_TESTS - t!.used[1]! + 1])[0]!.signal?.count).toBe(1);
  }, 60_000);

  // Charged before the work, a crossing stops within one charge of the cap; charging a pass's count
  // after it would stand a whole pass past it.
  it("a storey past a cap stops within one charge of it", () => {
    for (const [src, k, cap] of [
      [pile(16, 16), 0, MAX_JOINERY_WORK],
      [stacked(150), 1, MAX_TAG_TESTS],
    ] as const) {
      const whole = storeys(src)[0]!.used[k]!;
      const start = [0, 0];
      start[k] = cap - Math.floor(whole / 2);
      const r = storeys(src, start)[0]!;
      expect(r.signal?.count).toBe(k);
      expect(r.used[k]).toBeGreaterThan(Math.floor(whole / 2));
      expect(r.used[k]).toBeLessThanOrEqual(Math.floor(whole / 2) + 1_000);
    }
  }, 60_000);

  // One zig-zag wall of 3,500 points counts about 13 million units, of 5,000 points 26 million: two
  // storeys of the first pass, as each storey counts afresh, and the second is refused, naming its storey.
  it("each storey counts against its own caps, and a crossing names its storey", async () => {
    await settleWorkerRpc();
    const each = most(levels(zigzag(3500)), 0);
    expect(2 * each).toBeGreaterThan(MAX_JOINERY_WORK);
    expect(each).toBeLessThan(MAX_JOINERY_WORK);
    await yieldToEventLoop();
    expect(refusals(levels(zigzag(3500), zigzag(3500)))).toEqual([]);

    await yieldToEventLoop();
    const src = levels(zigzag(10), zigzag(5000));
    const over = refusals(src);
    expect(over).toHaveLength(1);
    expect(over[0]!.level).toBe(1);
    expect(over[0]!.message).toBe(
      `Joining the walls of level 1 takes more than ${MAX_JOINERY_WORK} units of work, the most one storey may take; split the storey, draw fewer walls over one another or fewer openings tens of metres wide, or draw a long curved wall as an \`arc\` or with fewer points`,
    );
    expect(over[0]!.span).toEqual(parse(src, BUILTIN_REGISTRY).plan!.headerSpan);
  }, 120_000);

  // Card RM9.129: the storeys' counts are also summed against the whole compile's caps, so storeys × cap
  // no longer bounds a compile. Two piles count 421,332 units and two storeys of 150 stacked windows
  // 901,800 tag tests; a whole-compile offset brings each to its cap, as `start` does a storey's.
  it("the storeys' counts summed are held to the whole compile's caps, before the work", () => {
    for (const [src, k, cap] of [
      [levels(body(pile(16, 16)), body(pile(16, 16))), 0, MAX_JOINERY_WORK_TOTAL],
      [tagLevels(2, 150), 1, MAX_TAG_TESTS_TOTAL],
    ] as const) {
      const all = whole(src);
      expect(all.signal).toBeUndefined();
      expect(all.used[k]).toBe(storeys(src).reduce((n, m) => n + m.used[k]!, 0));
      const at = [0, 0];
      at[k] = cap - all.used[k]!;
      expect(whole(src, at).signal).toBeUndefined();
      at[k]! += 1;
      expect(whole(src, at).signal).toMatchObject({
        count: k,
        level: 1,
        whole: true,
        prior: at[k]! + storeys(src)[0]!.used[k]!,
      });
    }
  }, 60_000);

  // Two storeys of 240 stacked windows test 2,016,857 tags each, under a storey's cap and past the whole
  // compile's together; three of the zig-zag storeys above (12,979,546 units each) likewise. The refusal
  // names the storey being drawn when the plan ran out, and what the storeys before it took.
  it("compile() refuses storeys that each fit when together they cross a whole-compile cap: the tags", async () => {
    await settleWorkerRpc();
    const tags = tagLevels(2, 240);
    const tagged = storeys(tags).map((m) => m.used[1]!);
    expect(Math.max(...tagged)).toBeLessThan(MAX_TAG_TESTS);
    await yieldToEventLoop();
    const t = refusals(tags);
    expect(t.map((d) => d.message)).toEqual([
      `Placing the opening tags of level 1 takes the plan past ${MAX_TAG_TESTS_TOTAL} tests, the most one plan may take (the storeys before it took ${tagged[0]}); draw fewer storeys, or split this one or draw fewer tagged openings over one another in it`,
    ]);
    expect(t[0]!.level).toBe(1);
    expect(t[0]!.span).toEqual(parse(tags, BUILTIN_REGISTRY).plan!.headerSpan);
  }, 120_000);

  // Apart from the tags, and a test a view: in one, the three took 114 s under the nightly's coverage.
  it.for([
    ["the plan", {}],
    ["the axonometric", { view: "iso" }],
  ] as const)(
    "compile() refuses storeys that each fit when together they cross a whole-compile cap: the walls of %s",
    { timeout: 120_000 },
    async ([view, opts], { annotate }) => {
      await settleWorkerRpc();
      const walls = levels(zigzag(3500), zigzag(3500), zigzag(3500));
      const joined: number[] = [];
      for (const m of measureStoreys(walls)) {
        joined.push(m.used[0]!);
        await yieldToEventLoop();
      }
      // The single compile can itself take over 30 s under coverage. Flush pending worker updates first.
      await annotate(`Compiling all three zigzag storeys for ${view}`);
      const w = refusals(walls, opts);
      expect(w.map((d) => d.level)).toEqual([2]);
      expect(w[0]!.message).toBe(
        `Joining the walls of level 2 takes the plan past ${MAX_JOINERY_WORK_TOTAL} units of work, the most one plan may take (the storeys before it took ${joined[0]! + joined[1]!}); draw fewer storeys, or split this one or draw fewer walls over one another or fewer openings tens of metres wide in it`,
      );
    },
  );

  // A storey past its own cap is named whatever the storeys before it hold (the review's repro): with
  // nothing tagged below, 300 stacked windows on level 1 meet the storey's cap; with two windows tagged
  // on level 0, the plan's total is met first, a little earlier. Which cap is met can depend on the
  // storeys before; the storey named and the code never do.
  it("a storey past its own cap is named, whatever the storeys before it count", () => {
    const plan = (below: number): string =>
      [
        'plan "Tags" {',
        "  units mm",
        "  paper A0 landscape",
        "  schedule openings",
        ...[below, 300].map(
          (n, k) =>
            `  level ${k} {\n  wall id=w${k} exterior thickness 200 { (0,0) (20000,0) }\n${Array.from({ length: n }, () => `  window on w${k} at 10000 width 900`).join("\n")}\n  }`,
        ),
        "}",
      ].join("\n");
    const bare = refusals(plan(0));
    expect(bare.map((d) => [d.code, d.level])).toEqual([["E_DRAWING_LIMIT", 1]]);
    expect(bare[0]!.message).toContain("the most one storey may take");
    const tagged = refusals(plan(2));
    expect(tagged.map((d) => [d.code, d.level])).toEqual([["E_DRAWING_LIMIT", 1]]);
    expect(tagged[0]!.message).toContain("the most one plan may take");
  }, 60_000);

  // A charge that crosses the storey's cap and the plan's at once is the storey's: here the plan has 3
  // left and the storey 5, so 4 more cross only the plan's, and 10 more both.
  it("a charge past both caps at once is the storey's", () => {
    const charge = (n: number) =>
      meterDraw(() => chargeDraw(0, n), [MAX_JOINERY_WORK - 5, 0], [MAX_JOINERY_WORK_TOTAL - 3, 0]).signal;
    expect(charge(2)).toBeUndefined();
    expect(charge(4)).toMatchObject({ count: 0, whole: true, prior: MAX_JOINERY_WORK_TOTAL - 3 });
    expect(charge(10)).toMatchObject({ count: 0, whole: false });
  });

  // The caps are pinned here, so a change to any of them turns this red, and the prose quotes them.
  it("the six caps are the ones the language reference states", () => {
    expect([
      MAX_JOINERY_WORK,
      MAX_TAG_TESTS,
      MAX_JOINERY_WORK_TOTAL,
      MAX_TAG_TESTS_TOTAL,
      MAX_JOINERY_SPLIT_WORK,
      MAX_JOINERY_SPLIT_WORK_TOTAL,
    ]).toEqual([24_585_000, 2_960_000, 34_942_000, 2_960_000, 3_374_000, 3_374_000]);
    const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const prose = readFileSync("docs/language-reference.md", "utf8").split(/\s+/).join(" ");
    expect(prose).toContain(`at most ${grouped(MAX_JOINERY_WORK)} units a storey`);
    expect(prose).toContain(`most ${grouped(MAX_TAG_TESTS)} tests a storey`);
    expect(prose).toContain(`where they cross, at most ${grouped(MAX_JOINERY_SPLIT_WORK)} units a storey`);
    expect(prose).toContain(
      `at most ${grouped(MAX_JOINERY_WORK_TOTAL)} units, ${grouped(MAX_TAG_TESTS_TOTAL)} tests and ${grouped(MAX_JOINERY_SPLIT_WORK_TOTAL)} units a plan`,
    );
    // The room-label relocation's caps, which only `lint()`'s drawing is held to (card RM9.152).
    expect([MAX_LABEL_WORK, MAX_LABEL_WORK_TOTAL]).toEqual([147_002_000, 742_112_000]);
    expect(prose).toContain(
      `relocation, at most ${grouped(MAX_LABEL_WORK)} reads a storey and ${grouped(MAX_LABEL_WORK_TOTAL)} a run`,
    );
  });

  it("compile() refuses a storey past a cap at the plan header, in the plan and in the view, and draws and counts nothing", async () => {
    await settleWorkerRpc();
    const tags = stacked(300);
    const t = compile(tags, { noCache: true });
    await yieldToEventLoop();
    expect(refusals(tags).map((d) => d.message)).toEqual([
      `Placing the opening tags takes more than ${MAX_TAG_TESTS} tests, the most one storey may take; split the storey, or draw fewer tagged openings over one another`,
    ]);
    expect(t.svg).toBe("");
    expect(t.scene).toBeUndefined();

    await yieldToEventLoop();
    const walls = `plan "Zigzag" {\n  units mm\n${zigzag(5000)}\n}`;
    expect(refusals(walls, { view: "iso" }).map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
  }, 120_000);

  // Eleven storeys of a bench plan (1,600 walls on each) count 310,100 units each; four of them on one
  // sheet 1,240,400 units and 265,625 tag tests.
  it("ordinary large plans stay under both caps, multi-storey ones among them", () => {
    const tower = levels(...Array.from({ length: 11 }, () => body(genPlan(OPENING_HEAVY))));
    expect(refusals(tower)).toEqual([]);
    const o = OPENING_HEAVY;
    const spec = {
      walls: o.walls * 4,
      rooms: o.rooms * 4,
      doors: o.doors * 4,
      windows: o.windows * 4,
      furniture: o.furniture * 4,
    };
    const sheet = genPlan(spec).replace("\n  units mm\n", "\n  units mm\n  paper A0 landscape\n  schedule openings\n");
    const [m] = storeys(sheet);
    expect(m!.used[1], "no opening was tagged").toBeGreaterThan(0);
    expect(m!.used[0]).toBeLessThan(MAX_JOINERY_WORK / 10);
    expect(m!.used[1]).toBeLessThan(MAX_TAG_TESTS / 10);
    expect(refusals(sheet)).toEqual([]);
    expect(refusals(comb(200))).toEqual([]);
    expect(refusals(crowded900())).toEqual([]);
  }, 120_000);

  // Card RM9.128: an edge's place in the wall index is charged by the cells its box fills where that is
  // more than the forty an ordinary edge's place costs, before the index fills any. One `kink` wall has
  // six band edges (240 units at forty) and counts 24,634 units, where the flat forty counted 514.
  it("an edge's place in the wall index is charged by the cells it fills, before any is filled", () => {
    expect(most(kink(1), 0)).toBe(24_634);
    expect(most(kink(20), 0)).toBe(492_080);
    // The wall index's inserts (made from `classify`, `src/geometry/joinery-classify.ts`) in one storey.
    const indexed = (start: number) => {
      let inserts = 0;
      const insert = GridIndex.prototype.insert;
      const spy = vi.spyOn(GridIndex.prototype, "insert").mockImplementation(function (this: GridIndex<unknown>, b, i) {
        if (new Error().stack?.includes("joinery-classify")) inserts++;
        insert.call(this, b, i);
      });
      try {
        return { signal: storeys(kink(1), [start, 0])[0]!.signal?.count, inserts };
      } finally {
        spy.mockRestore();
      }
    };
    expect(indexed(0)).toEqual({ signal: undefined, inserts: 6 });
    // Started 300 short of the cap, the edges' forties (240) pass and the cells cross it: nothing is indexed.
    expect(indexed(MAX_JOINERY_WORK - 300)).toEqual({ signal: 0, inserts: 0 });
    // 1,100 of them are refused at the plan header, before the index is built. Since card RM9.130 (fix
    // round 1) the split phase, which runs first, charges every query's visits to the walls' long faces,
    // which are too large to bucket there, and meets its own cap first from about 1,013 walls (the
    // classification refuses from 1,000, as before; 997 compile).
    expect(refusals(kink(1100)).map((d) => d.message)).toEqual([
      `Cutting the walls where they cross takes more than ${MAX_JOINERY_SPLIT_WORK} units of work, the most one storey may take; split the storey, or draw fewer walls over or across one another`,
    ]);
  }, 60_000);

  // A `compile()` inside a drawing (a plugin's) counts under a meter of its own, and the drawing's meter
  // goes on where it stood: three counts short of the cap, five more cross it.
  it("a nested drawing leaves the outer meter as it found it", () => {
    const r = meterDraw(() => {
      compile(pile(4, 4), { noCache: true });
      chargeDraw(0, 5);
    }, [MAX_JOINERY_WORK - 3, 0]);
    expect(r.signal?.count).toBe(0);
    // The whole compile's count too: three short of its cap, five more cross it.
    const w = meterDraw(
      () => {
        compile(pile(4, 4), { noCache: true });
        chargeDraw(0, 5);
      },
      [0, 0],
      [MAX_JOINERY_WORK_TOTAL - 3, 0],
    );
    expect(w.signal).toMatchObject({ count: 0, whole: true });
  });

  it("describe() is not held by it, and lint() never reports E_DRAWING_LIMIT", () => {
    const src = stacked(300);
    const summary = describe(src);
    expect(summary.ok).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("E_DRAWING_LIMIT");
    expect(lint(src).map((d) => d.code)).not.toContain("E_DRAWING_LIMIT");
  }, 60_000);
});

/** The annotation family's `annotation-budget` skips in a lint run's coverage. */
const annotationSkips = (coverage: ReturnType<typeof lintWithCoverage>["coverage"]) =>
  (coverage?.families ?? []).flatMap((f) => (f.skipped ?? []).filter((s) => s.reason === "annotation-budget"));

suite("the joinery's split phase and lint()'s own drawing (card RM9.130)", () => {
  // The split index buckets every band and cut edge, and the crossing scan tests each pair it hands
  // over: one unit a cell filled, an eighth a pair's box test, one a pair intersected. One `kinkRun` wall
  // counts 10,982 units, 20 of them 221,705, 303 of them 3,366,507 and 304 more than the cap.
  it("is charged by the cells its index fills and the pairs it intersects, before either", () => {
    expect(most(kinkRun(1), 2)).toBe(10_982);
    expect(most(kinkRun(20), 2)).toBe(221_705);
    expect(compileWork(kinkRun(20)).joinerySplitTests).toBeGreaterThan(0);
    // The split index's inserts (made from `splitAll`, `src/geometry/joinery.ts`) in one storey.
    const indexed = (start: number) => {
      let inserts = 0;
      const insert = GridIndex.prototype.insert;
      const spy = vi.spyOn(GridIndex.prototype, "insert").mockImplementation(function (this: GridIndex<unknown>, b, i) {
        if (new Error().stack?.includes("splitAll")) inserts++;
        insert.call(this, b, i);
      });
      try {
        return { signal: storeys(kinkRun(1), [0, 0, start])[0]!.signal?.count, inserts };
      } finally {
        spy.mockRestore();
      }
    };
    expect(indexed(0)).toEqual({ signal: undefined, inserts: 6 });
    // Started 100 short of the cap, the cells cross it: nothing is indexed.
    expect(indexed(MAX_JOINERY_SPLIT_WORK - 100)).toEqual({ signal: 2, inserts: 0 });
    expect(refusals(kinkRun(303))).toEqual([]);
    expect(refusals(kinkRun(304)).map((d) => d.message)).toEqual([
      `Cutting the walls where they cross takes more than ${MAX_JOINERY_SPLIT_WORK} units of work, the most one storey may take; split the storey, or draw fewer walls over or across one another`,
    ]);
  }, 60_000);

  // The #1578 review's pile: 1,000 zig-zag walls of 50 points took 25 s and 1 GB in the split phase
  // before the classification refused it. Its pairs cross the split's cap long before.
  it("a pile of walls is refused before its crossings are cut in", () => {
    // Closed, so that no end of theirs is looked up (`geometry/free-ends.ts`): that search meets the step limit first.
    const src = pile(1000, 50).replaceAll(" }", " close }");
    const over = refusals(src);
    expect(over.map((d) => d.message)).toEqual([
      `Cutting the walls where they cross takes more than ${MAX_JOINERY_SPLIT_WORK} units of work, the most one storey may take; split the storey, or draw fewer walls over or across one another`,
    ]);
  }, 60_000);

  // Fix rounds 1 and 2 (the #1598 reviews): a query's walk past its own cells is charged, an eighth a
  // read rounded up per query, each part before the read it pays for. On the fallback that is the
  // index's column count, each column's row count and each bucket's length, as `forEach` reports them.
  it("a query's walk over the index's fallback is charged as it reads, before each read", () => {
    expect(most(sparse(20, 4), 2)).toBe(920_700);
    // Every fallback query of the split: its reads, as `pay` reports them, and whether the meter had
    // been charged for all reads so far (and the overflow list) whenever a bucket's item was visited.
    const queries: { reads: number; behind: number }[] = [];
    const forEach = GridIndex.prototype.forEach;
    const spy = vi.spyOn(GridIndex.prototype, "forEach").mockImplementation(function (
      this: GridIndex<number>,
      b,
      v,
      pay,
    ) {
      if (!new Error().stack?.includes("splitAll") || !this.takesFallback(b)) return forEach.call(this, b, v, pay);
      expect(pay).toBeTypeOf("function");
      const q = { reads: this.overflowSize, behind: 0 };
      queries.push(q);
      const start = storeyDrawn()![2]! - Math.ceil(this.overflowSize / 8);
      forEach.call(
        this,
        b,
        (item) => {
          if (storeyDrawn()![2]! - start < Math.ceil(q.reads / 8)) q.behind++;
          v(item);
        },
        (n) => {
          q.reads += n;
          pay!(n);
        },
      );
    });
    try {
      storeys(sparse(20, 4));
    } finally {
      spy.mockRestore();
    }
    expect(queries).toHaveLength(8);
    // A whole fallback walk here reads some 600,000 keys and entries, and none is read unpaid.
    for (const q of queries) {
      expect(q.behind).toBe(0);
      expect(q.reads).toBeGreaterThan(600_000);
    }
    expect(refusals(sparse(20, 200)).map((d) => d.message)).toEqual([
      `Cutting the walls where they cross takes more than ${MAX_JOINERY_SPLIT_WORK} units of work, the most one storey may take; split the storey, or draw fewer walls over or across one another`,
    ]);
  }, 60_000);

  // Fix round 2: an edge on the overflow list whose query does not take the fallback is charged its
  // range's cells, which its insert never paid for (1,400,825; without that charge 1,300,780).
  it("an overflow edge's walk of its own range is charged", () => {
    expect(most(stackOverflow(), 2)).toBe(1_400_825);
  }, 60_000);

  // Fix round 2: the fallback is charged what it reads, not the whole index each time. Charged the whole
  // index per query (round 1), this site was refused; it compiles in some 0.4 s on main.
  // 935,602 before the corners of its outer ring, eight walls at 135°, were mitred (RM9.424), and 935,509
  // before a wall's free end stopped on its last point (RM9.510).
  it("a large site whose garden walls take the index's fallback compiles", () => {
    expect(most(site(), 2)).toBe(932_015);
    expect(refusals(site())).toEqual([]);
  }, 60_000);

  // One wall's band counts 15 units. Its four adjacent pairs each cross at an exact
  // endpoint of the first edge, so each makes one exactEnd check and no interner lookup.
  // Starting one unit later must stop the last pair before it reaches that check.
  it("a pair is charged before it is intersected", () => {
    const one = 'plan "One" {\n  units mm\n  wall partition thickness 100 { (0,0) (1000,0) }\n}';
    const total = most(one, 2);
    expect(total).toBe(15);
    const interned = (start: number) => {
      let n = 0;
      const edgeStart = band.edgeStart;
      const spy = vi.spyOn(band, "edgeStart").mockImplementation((e) => {
        if (new Error().stack?.includes("exactEnd")) n++;
        return edgeStart(e);
      });
      try {
        return { signal: storeys(one, [0, 0, start])[0]!.signal?.count, n };
      } finally {
        spy.mockRestore();
      }
    };
    expect(interned(MAX_JOINERY_SPLIT_WORK - total)).toEqual({ signal: undefined, n: 4 });
    expect(interned(MAX_JOINERY_SPLIT_WORK - total + 1)).toEqual({ signal: 2, n: 3 });
  });

  // `lint()` draws a storey for its annotation rules. 300 stacked windows are past the tags' cap: lint does
  // not draw them, files the rules' `annotation-budget` skip, and reports no error; 150 are drawn.
  it("lint() holds its own drawing to the caps, and skips its annotation rules past one", () => {
    clearCache();
    const over = lintWithCoverage(stackedRoom(300));
    expect(annotationSkips(over.coverage)).toHaveLength(1);
    expect(over.diagnostics.map((d) => d.code)).not.toContain("E_DRAWING_LIMIT");
    expect(annotationSkips(lintWithCoverage(stackedRoom(150)).coverage)).toEqual([]);
  }, 120_000);

  // Two storeys of 240 stacked windows: each under a storey's cap, the second past the plan's. A run
  // that draws both itself, and a run handed the first by the Scene memo (from `compile()`, which keeps
  // the counts it drew it with), skip the second storey alike.
  it("lint() sums its storeys against the plan's caps, whether it draws a storey or the memo hands it back", async () => {
    await settleWorkerRpc();
    const src = roomLevels(240);
    clearCache();
    const drawn = lintWithCoverage(src);
    expect(annotationSkips(drawn.coverage).map((s) => s.levels)).toEqual([[1]]);
    clearCache();
    await yieldToEventLoop();
    // Any annotated lint asks the memo for annotated Scenes, so the compile below offers what it draws.
    lint(stackedRoom(1));
    expect(refusals(src, { annotate: true, noCache: false }).map((d) => d.level)).toEqual([1]);
    const before = sceneMemoStats().hits;
    await yieldToEventLoop();
    const handed = lintWithCoverage(src);
    expect(sceneMemoStats().hits).toBeGreaterThan(before);
    expect(handed).toEqual(drawn);
  }, 120_000);
});

/**
 * `cols` × `rows` rooms 15 mm square on a 20 mm pitch, each named "Living room with a long name": every
 * label is buried in its neighbours, so each is searched, and each place's sums read the labels placed
 * before it.
 */
const crowd = (cols: number, rows: number): string =>
  `plan "Crowd" {\n  units mm\n  for i in 0..${cols} {\n    for j in 0..${rows} {\n      room at (i * 20, j * 20) size 15x15 label "Living room with a long name"\n    }\n  }\n}\n`;

/** `src` with the card's three stores 5 m off the crowd, which widen the label grid's cells. */
const withStores = (src: string): string =>
  `${src.slice(0, -2)}${[0, 1200, 2400].map((x) => `  room at (${x},-5000) size 1000x1000 label "Store"\n`).join("")}}\n`;

suite("the room-label relocation on the drawing's meter (card RM9.152)", () => {
  const ir = (src: string) => resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD).ir;
  /** The storey of `src` drawn once, its relocation count starting at `start`, held to the cap or not. */
  const draw = (src: string, start: number, hold: boolean) =>
    meterDraw(
      () => {
        drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
      },
      [0, 0, 0, start],
      undefined,
      hold,
    );

  it("compile() is never refused by it; a held drawing passes at the cap and stops one read past it", () => {
    const src = crowd(10, 10);
    const x = draw(src, 0, true).used[3]!;
    // Every one of the hundred labels searched, its own place read once: with the trigger's read apart
    // from the incumbent's it is 541,091 (card RM9.183).
    expect(x).toBe(532_178);
    expect(draw(src, MAX_LABEL_WORK - x, true).signal).toBeUndefined();
    expect(draw(src, MAX_LABEL_WORK - x + 1, true).signal).toMatchObject({ count: 3, whole: false });
    // Not held (`compile()`'s drawing): never refused; at the cap it stops before its first read, and
    // counts nothing it did not do.
    const free = draw(src, MAX_LABEL_WORK, false);
    expect(free.signal).toBeUndefined();
    expect(free.stops).toEqual([{ whole: false, prior: 0 }]);
    expect(free.used[3]).toBe(0);
    expect(draw(src, MAX_LABEL_WORK - x, false)).toMatchObject({ stops: [], used: [0, 0, 0, x] });
    expect(refusals(src)).toEqual([]);
    // What a compile counted is noted for `reroll()`, in steps.
    expect(countAnalysisSteps(() => compile(src, { noCache: true })).steps).toBe(labelSteps(x));
  }, 60_000);

  it("a plan whose labels are clear counts only their setup", () => {
    const src =
      'plan "A" {\n  units mm\n  room at (0,0) size 4000x3000 label "Living"\n  room at (4000,0) size 4000x3000 label "Bed"\n}\n';
    // 323 reads when measured: the nodes and texts read to set up, and each label's trigger.
    const x = draw(src, 0, true).used[3]!;
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(1_000);
  });

  // Card RM9.184: the walls' bands, the boxes' mean extents and the index of a surface's own lines. A
  // storey's first FREE_LABEL_SETUP reads of them count nothing, so an ordinary plan counts as it did;
  // here the free reads are spent before the drawing starts, so every one of them shows.
  it("the relocation's setup counts past the storey's free reads, and a stop there leaves the labels drawn", () => {
    const ground = `plan "G" {
  units mm
  wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room at (0,0) size 8000x6000 label "Living"
  outdoor deck at (0,6000) size 8000x3000 label "Deck"
}
`;
    const spent = (src: string, before: number, start = 0) => {
      let texts: string[] = [];
      const m = meterDraw(() => {
        chargeLabelSetup(before);
        const { nodes } = drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
        texts = nodes.flatMap((n) => (n.layer === "labels" ? [JSON.stringify(n.prim)] : []));
      }, [0, 0, 0, start]);
      return { m, texts };
    };
    const free = spent(ground, 0);
    const paid = spent(ground, FREE_LABEL_SETUP);
    expect(free.m.used[3]).toBe(draw(ground, 0, false).used[3]);
    expect(paid.texts).toEqual(free.texts);
    // Four walls' pieces at 80, their four points at 20, and the deck's four edges at 60, at the least.
    expect(paid.m.used[3]! - free.m.used[3]!).toBeGreaterThanOrEqual(4 * 80 + 4 * 20 + 4 * 60);
    // The cap met inside the setup: the relocation stops, nothing escapes it, the labels are drawn.
    const stopped = spent(ground, FREE_LABEL_SETUP, MAX_LABEL_WORK - 50);
    expect(stopped.m.stops).toEqual([{ whole: false, prior: 0 }]);
    expect(stopped.texts).toHaveLength(free.texts.length);
    // Each storey has its own free reads.
    const again = meterDraw(() => {
      chargeLabelSetup(FREE_LABEL_SETUP);
      drawStorey(1);
      chargeLabelSetup(FREE_LABEL_SETUP);
      expect(storeyDrawn()![3]).toBe(0);
      chargeLabelSetup(7);
      expect(storeyDrawn()![3]).toBe(7);
    });
    expect(again.used[3]).toBe(7);
  });

  // A label on a ring that bends round its own centroid stands at a point searched for, charged as setup
  // is. Past the cap it stands at the centroid, in the element and in the
  // relocation alike.
  it("the search for a label's point is charged once a storey, and past the cap the label stands at the centroid", async () => {
    await settleWorkerRpc();
    const c = "(0,0) (9000,0) (9000,1000) (1000,1000) (1000,8000) (9000,8000) (9000,9000) (0,9000)";
    for (const el of [`room polygon ${c} label "Bent"`, `outdoor deck polygon ${c} label "Bent"`]) {
      const src = `plan "B" {\n  units mm\n  ${el}\n}\n`;
      const at = (before: number, start: number) => {
        let p: unknown;
        let asked = 0;
        const m = meterDraw(() => {
          chargeLabelSetup(before);
          const scene = drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
          for (const n of scene.nodes) if (n.prim.t === "text" && n.prim.value === "Bent") p = n.prim.at;
          asked = labelSetupAsked() - before;
        }, [0, 0, 0, start]);
        return { m, asked, ...(p as { x: number; y: number }) };
      };
      const plain = at(0, 0);
      expect(plain.asked, el).toBeGreaterThan(3_000);
      expect(plain.asked, el).toBeLessThan(40_000);
      const ring = [...c.matchAll(/\((\d+),(\d+)\)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
      let searched = 0;
      const point = polygonLabelPoint(ring, (n) => {
        searched += n;
      });
      // Once, though the element and the relocation both ask; the rest is the walls', boxes' and lines'.
      expect(plain.asked - searched, el).toBeLessThan(searched);
      expect(plain.x, el).toBe(point.x);
      const past = at(FREE_LABEL_SETUP, MAX_LABEL_WORK - 100);
      expect(past.m.signal, el).toBeUndefined();
      expect(past.m.stops, el).toEqual([{ whole: false, prior: 0 }]);
      // A surface's label stays there. A room's, off its floor, is then put back on it by `fitLabels`,
      // on a count of its own.
      if (el.startsWith("outdoor")) expect(past.x, el).toBe(polygonCentroid(ring).x);
      else expect(pointInPolygon(past.x, past.y, ring), el).toBe(true);
      expect(past.x, el).not.toBe(point.x);
    }
    // Through `compile()`: many such rings past the cap, drawn and said once.
    await yieldToEventLoop();
    const bent = Array.from({ length: 64 }, (_, k) => {
      const t = 0.15 + ((k < 32 ? k : 63 - k) * 4.7) / 31;
      const r = k < 32 ? 500 : 420;
      return [Math.round(500 + r * Math.cos(t)), Math.round(500 + r * Math.sin(t))] as const;
    });
    const row = bent.map(([x, y]) => `(i * 1200 + ${x},${y})`).join(" ");
    const many = `plan "M" {\n  units mm\n  for i in 0..1600 { outdoor deck polygon ${row} label "D" }\n}\n`;
    const out = compile(many, { noCache: true });
    expect(out.errors).toEqual([]);
    expect(out.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT")).toHaveLength(1);
    expect(out.svg).not.toMatch(/NaN|Infinity/);
    expect(out.svg.match(/>D</g)).toHaveLength(1600);
    // Pieces of furniture, all in one place so the lettering fits their arms: a piece's label that does
    // not fit at the centroid is left out, so only the pieces placed before the cap carry theirs.
    await yieldToEventLoop();
    const pieces = (n: number): string =>
      `plan "M" {\n  units mm\n  for i in 0..${n} { furniture sculpture polygon ${bent.map(([x, y]) => `(${x},${y})`).join(" ")} label "D" }\n}\n`;
    const few = compile(pieces(3), { noCache: true });
    expect(few.svg.match(/>D</g)).toHaveLength(3);
    const left = compile(pieces(1600), { noCache: true });
    expect(left.errors).toEqual([]);
    const notes = left.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT");
    expect(notes).toHaveLength(1);
    expect(notes[0]!.message).toContain("a piece's that does not fit there is left out");
    const drawn = left.svg.match(/>D</g)!.length;
    expect(drawn).toBeGreaterThan(0);
    expect(drawn).toBeLessThan(1600);
  }, 60_000);

  // A room with no name draws its area figure alone, which `fitLabels` does not place: past the cap it
  // stays at the centroid, off a floor that bends round it.
  it("past the cap a nameless bent room's area figure stands at the centroid", () => {
    const src = `plan "N" {\n  units mm\n  room polygon (0,0) (9000,0) (9000,1000) (1000,1000) (1000,8000) (9000,8000) (9000,9000) (0,9000)\n}\n`;
    let x = 0;
    meterDraw(() => {
      chargeLabelSetup(FREE_LABEL_SETUP);
      const { nodes } = drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
      for (const n of nodes) if (n.layer === "labels" && n.prim.t === "text") x = n.prim.at.x;
    }, [0, 0, 0, MAX_LABEL_WORK - 100]);
    expect(x).toBe(3380);
  });

  // The 2,000 labelled rooms the card measured, three stores 5 m off widening the grid's cells:
  // `compile()` relocates them all (about 470,000,000 reads, 4 to 5 s on one machine); `lint()` stops
  // at the cap (about 1.5 s of it) and skips its annotation rules, so it reports no
  // `W_ANNOTATION_OVERLAP`, where a smaller crowd it draws whole reports some.
  it("lint() stops at the cap and skips its annotation rules", async () => {
    await settleWorkerRpc();
    const card = withStores(crowd(40, 50));
    clearCache();
    const over = lintWithCoverage(card);
    expect(annotationSkips(over.coverage)).toHaveLength(1);
    expect(over.diagnostics.map((d) => d.code)).not.toContain("W_ANNOTATION_OVERLAP");
    expect(over.diagnostics.map((d) => d.code)).not.toContain("E_DRAWING_LIMIT");
    await yieldToEventLoop();
    // What it counted is noted, to the cap, so `reroll()` charges it: the cap's steps and no more.
    clearCache();
    expect(countAnalysisSteps(() => lint(card)).steps).toBeGreaterThanOrEqual(labelSteps(MAX_LABEL_WORK));
    const under = lintWithCoverage(crowd(10, 10));
    expect(annotationSkips(under.coverage)).toEqual([]);
    expect(under.diagnostics.map((d) => d.code)).toContain("W_ANNOTATION_OVERLAP");
  }, 120_000);

  // The card's input (RM9.178): `compile()` relocated all of it (about 470,000,000 reads, 4 to 6 s on
  // one machine); now it stops at a storey's cap (about 2 s), draws the plan with the labels it had not
  // moved where they are drawn, and notes it once at the plan header. The steps it notes for
  // `reroll()` are the reads it made, at most the cap's. Its 2,000 rooms of 15 mm also raise 500
  // `W_LENGTH_IN_METRES`, so the note is kept past the diagnostic cap, as a limit's is.
  it("compile() stops relocating past a storey's cap, draws, and notes it", () => {
    const card = withStores(crowd(40, 50));
    const { value: out, steps } = countAnalysisSteps(() => compile(card, { noCache: true }));
    expect(steps).toBeLessThanOrEqual(labelSteps(MAX_LABEL_WORK));
    expect(steps).toBeGreaterThan(labelSteps(MAX_LABEL_WORK / 2));
    expect(out.errors).toEqual([]);
    expect(out.svg.length).toBeGreaterThan(0);
    const notes = out.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT");
    expect(notes).toEqual([
      {
        severity: "warning",
        message: `Moving the room labels clear of what is drawn takes more than ${MAX_LABEL_WORK} reads, the most one storey may take; the labels not yet moved stay where they are drawn; a polygon's label not yet placed stands at its centroid, and a piece's that does not fit there is left out. Draw fewer rooms or labelled polygons on the storey, give the polygons fewer vertices, or split the storey`,
        code: "W_LABEL_LIMIT",
        span: out.ast!.headerSpan,
      },
    ]);
    expect(out.diagnostics.at(-1)!.code).toBe("W_DIAGNOSTIC_LIMIT");
    // On a storey, the note names it, and only the storey that stopped.
    const two = compile(levels('    room at (0,0) size 4000x3000 label "Hall"', body(card)), { noCache: true });
    expect(two.errors).toEqual([]);
    expect(two.pages).toHaveLength(2);
    expect(
      two.diagnostics.filter((d) => d.code === "W_LABEL_LIMIT").map((d) => [d.level, d.message.slice(0, 40)]),
    ).toEqual([[1, "Moving the room labels of level 1 clear "]]);
  }, 120_000);

  /** `n` × `n` rooms each with a column under its label, so every label is moved off it. */
  const pillars = (n: number, columns = true): string =>
    `plan "Pillars" {\n  units mm\n  for i in 0..${n} {\n    for j in 0..${n} {\n      room at (i * 4000, j * 3000) size 4000x3000 label "Living"\n${columns ? "      column at (i * 4000 + 1500, j * 3000 + 1000) size 1000x1000\n" : ""}    }\n  }\n}\n`;
  /** The label texts of `src`'s storey drawn by `compile()`'s rule, its count starting at `start` (or its run's at `total`). */
  const texts = (src: string, start: number, total = 0) => {
    let nodes: readonly { layer: string; prim: { t: string } }[] = [];
    let stopped = false;
    const m = meterDraw(
      () => {
        nodes = drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS).nodes;
        stopped = labelsStopped();
      },
      [0, 0, 0, start],
      [0, 0, 0, total],
    );
    const out = nodes.flatMap((n) => (n.layer === "labels" && n.prim.t === "text" ? [JSON.stringify(n.prim)] : []));
    return { m, stopped, texts: out };
  };

  // 36 rooms, each label over a column: every label moves (220,837 reads when measured). Past a cap
  // injected through the count's starting offset, the labels whose turns came first, in plot order,
  // move as they do uncapped, and every later one stands at its default spot: where it stands drawn
  // without the column, where nothing moves it.
  it("past the cap, the labels not yet moved stand at their default spot, in plot order", () => {
    const src = pillars(6);
    const full = texts(src, 0);
    const x = full.m.used[3]!;
    expect(full.m.stops).toEqual([]);
    const plain = texts(pillars(6, false), 0).texts;
    expect(plain).toHaveLength(72);
    // Every label moves when uncapped.
    expect(full.texts.filter((t, i) => t === plain[i])).toEqual([]);
    // At the cap before its first read: every label at its default spot, the storey marked stopped.
    const none = texts(src, MAX_LABEL_WORK);
    expect(none.texts).toEqual(plain);
    expect([none.stopped, none.m.stops]).toEqual([true, [{ whole: false, prior: 0 }]]);
    // Exactly at the cap: as uncapped, not stopped.
    expect(texts(src, MAX_LABEL_WORK - x)).toMatchObject({ stopped: false, texts: full.texts, m: { stops: [] } });
    // Groups in plot order; which of them moved.
    const rooms = (t: string[]) => Array.from({ length: t.length / 2 }, (_, g) => t.slice(2 * g, 2 * g + 2).join());
    for (const left of [1, Math.floor(x / 2)]) {
      const part = texts(src, MAX_LABEL_WORK - x + left);
      expect(part.m.stops).toEqual([{ whole: false, prior: 0 }]);
      const fullRooms = rooms(full.texts);
      const plainRooms = rooms(plain);
      const moved = rooms(part.texts).map((r, g) => (r === fullRooms[g] ? 1 : r === plainRooms[g] ? 0 : -1));
      expect(moved).not.toContain(-1);
      // The rooms are written column by column; their labels take turns by the anchor's y, then x.
      const turn = (g: number): number => (g % 6) * 6 + Math.floor(g / 6);
      const byTurn = moved.map((_, t) => moved.findIndex((__, g) => turn(g) === t)).map((g) => moved[g]!);
      const k = byTurn.indexOf(0);
      expect(byTurn.slice(k)).not.toContain(1);
      // One read short of the uncapped count: only the last label's turn is unpaid, so only it stays.
      if (left === 1) expect(k).toBe(35);
      else expect(k).toBeGreaterThan(5);
    }
    // The whole compile's cap stops it the same way, named as the plan's.
    const run = texts(src, 0, MAX_LABEL_WORK_TOTAL - Math.floor(x / 2));
    expect(run.m.stops).toEqual([{ whole: true, prior: MAX_LABEL_WORK_TOTAL - Math.floor(x / 2) }]);
    expect(run.texts).not.toEqual(full.texts);
    expect(run.texts).not.toEqual(plain);
  }, 60_000);

  // A storey whose relocation stopped is never offered to the memo, so `lint()` draws it itself under
  // its own rule and reaches the verdict it reaches with the memo empty.
  it("a Scene whose relocation stopped is never handed to lint()", async () => {
    await settleWorkerRpc();
    const card = withStores(crowd(40, 50));
    clearCache();
    const alone = lintWithCoverage(card);
    clearCache();
    await yieldToEventLoop();
    // Any annotated lint asks the memo for annotated Scenes, so the compile below would offer what it draws.
    lint(stackedRoom(1));
    const before = sceneMemoStats().size;
    expect(compile(card, { annotate: true, noCache: false }).diagnostics.map((d) => d.code)).toContain("W_LABEL_LIMIT");
    expect(sceneMemoStats().size).toBe(before);
    await yieldToEventLoop();
    const hits = sceneMemoStats().hits;
    expect(lintWithCoverage(card)).toEqual(alone);
    expect(sceneMemoStats().hits).toBe(hits);
    // Under the cap, the compile's Scene is offered as before.
    lint(stackedRoom(1));
    const under = sceneMemoStats().size;
    compile(pillars(6), { annotate: true, noCache: false });
    expect(sceneMemoStats().size).toBe(under + 1);
  }, 120_000);

  // A held drawing whose run has counted all but `x` of the run's cap passes, and one read more stops it,
  // naming the run's cap; whether `lint()` draws the storey or the Scene memo hands back the one
  // `compile()` drew (which counts the relocation and is not refused by it), the verdict is the same.
  it("a run's storeys are held to the run's cap, whether the storey is drawn or the memo hands it back", () => {
    const src = crowd(10, 10);
    const x = draw(src, 0, true).used[3]!;
    const atRun = (left: number) =>
      meterDraw(
        () => {
          drawScene(ir(src), {}, BUILTIN_RUNTIME, undefined, SHEET_RENDERERS);
        },
        undefined,
        [0, 0, 0, MAX_LABEL_WORK_TOTAL - left],
        true,
      ).signal;
    expect(atRun(x)).toBeUndefined();
    expect(atRun(x - 1)).toMatchObject({ count: 3, whole: true });
    /** Whether `lint()`'s drawing of the storey, its run having counted all but `left` of the cap, is read. */
    const fits = (left: number): boolean =>
      meteredScene(resolvePlan(src).ir!, { annotate: true }, BUILTIN_RUNTIME, [
        0,
        0,
        0,
        MAX_LABEL_WORK_TOTAL - left,
      ]) !== null;
    // Drawn: the memo emptied before each, so neither is handed back.
    const drawn = [x, x - 1].map((left) => {
      clearCache();
      return fits(left);
    });
    expect(drawn).toEqual([true, false]);
    clearCache();
    // Any annotated lint asks the memo for annotated Scenes, so the compile below offers what it draws.
    lint(stackedRoom(1));
    expect(refusals(src, { annotate: true, noCache: false })).toEqual([]);
    const before = sceneMemoStats().hits;
    expect([x, x - 1].map(fits)).toEqual(drawn);
    expect(sceneMemoStats().hits).toBe(before + 1);
  }, 120_000);
});
