/**
 * The drawing's meter (`src/draw-meter.ts`; card RM9.123 (c), RM-D227): what `compile()` does while it
 * draws and the drawing budget's estimate cannot see, counted before it is done, each count against a
 * cap of its own and refused as `E_DRAWING_LIMIT`. Counts, never time.
 *
 * Pinned: each cap is at least ten times the corpus's largest count; the meter counts exactly what
 * `compileWork()` reports, so a plan drawn to a cap passes and one count past it is refused (on
 * constructed inputs, from a meter started that close); `compile()` refuses a plan past a cap at its
 * header and draws nothing; an ordinary large plan stays under both; `describe()` and `lint()` are not
 * held by it.
 */

import { dirname } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { genPlan, OPENING_HEAVY } from "../bench/gen.js";
import { MAX_JOINERY_READS, MAX_TAG_TESTS, meterDraw } from "../src/draw-meter.js";
import { compile, describe, lint } from "../src/index.js";
import { resolveAll } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { compileWork } from "../src/pipeline.js";
import { BUILTIN_REGISTRY, BUILTIN_RUNTIME } from "../src/registry.js";
import { drawScene } from "../src/scene-build.js";
import { NULL_WORLD } from "../src/world.js";
import { corpusFiles } from "./helpers/corpus.js";
import { workCountPlans } from "./helpers/work-counts.js";
import { worldFor } from "./helpers/world.js";
import { readFileSync } from "node:fs";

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

/** The drawing of `src`'s one storey under a meter started at `start`: what it counted, and any crossing. */
const drawn = (src: string, start: readonly number[]) => {
  const ir = resolveAll(parse(src, BUILTIN_REGISTRY).plan!, BUILTIN_REGISTRY, NULL_WORLD).ir;
  return meterDraw(() => {
    drawScene(ir, {}, BUILTIN_RUNTIME, undefined);
  }, start);
};

const joinery = (src: string): number => {
  const w = compileWork(src);
  return w.joineryClassifyReads + w.joineryWindingReads;
};

suite("the drawing's meter (card RM9.123 (c))", () => {
  // Over every corpus `.arch` file and the work-count table's bench plans, the largest joinery count is
  // `bench:OPENING_HEAVY`'s 84,500 and the largest tag count `drafting-sheets.materials`' 3,145.
  it("each cap is at least ten times the corpus's largest count", () => {
    let most = 0;
    let tags = 0;
    for (const f of corpusFiles({ absolute: true })) {
      const w = compileWork(readFileSync(f, "utf8"), { world: worldFor(dirname(f)) });
      most = Math.max(most, w.joineryClassifyReads + w.joineryWindingReads);
      tags = Math.max(tags, w.openingTagTests);
    }
    for (const p of workCountPlans()) most = Math.max(most, joinery(p.src));
    expect(most, "no corpus plan joins walls").toBeGreaterThan(0);
    expect(tags, "no corpus plan tags an opening").toBeGreaterThan(0);
    expect(MAX_JOINERY_READS).toBeGreaterThanOrEqual(10 * most);
    expect(MAX_TAG_TESTS).toBeGreaterThanOrEqual(10 * tags);
  }, 120_000);

  // The pile of 16 counts 384,838 (105,106 reads and 279,732 winding tests); 150 stacked windows 450,900
  // tag tests. Each charge comes before its work, so the last one allowed is the cap itself.
  it("a drawing that counts exactly to a cap passes, and one count more is refused", () => {
    const walls = pile(16, 16);
    const x = joinery(walls);
    expect(drawn(walls, [0, 0]).used[0]).toBe(x);
    expect(drawn(walls, [MAX_JOINERY_READS - x, 0]).signal).toBeUndefined();
    expect(drawn(walls, [MAX_JOINERY_READS - x + 1, 0]).signal?.count).toBe(0);

    const tags = stacked(150);
    const t = compileWork(tags).openingTagTests;
    expect(t).toBeGreaterThan(0);
    expect(drawn(tags, [0, 0]).used[1]).toBe(t);
    expect(drawn(tags, [0, MAX_TAG_TESTS - t]).signal).toBeUndefined();
    expect(drawn(tags, [0, MAX_TAG_TESTS - t + 1]).signal?.count).toBe(1);
  }, 60_000);

  // Charged before the work, a crossing stops within one charge of the cap (measured 54 and 1 past it),
  // where charging a pass's count after it would stand millions past.
  it("a drawing past a cap stops within one charge of it", () => {
    for (const [src, k, cap] of [
      [pile(50, 50), 0, MAX_JOINERY_READS],
      [stacked(240), 1, MAX_TAG_TESTS],
    ] as const) {
      const r = drawn(src, [0, 0]);
      expect(r.signal?.count).toBe(k);
      expect(r.used[k]).toBeGreaterThan(cap);
      expect(r.used[k]).toBeLessThanOrEqual(cap + 1_000);
    }
  }, 60_000);

  // Constructed: 50 such walls of 50 points count 21 million (main took 3.5 s, the full 200 x 50 five
  // minutes); 240 windows at one place 2.0 million tag tests.
  it("compile() refuses a plan past a cap at its header, and draws and counts nothing", () => {
    for (const [src, what, cap] of [
      [pile(50, 50), "Joining the walls", MAX_JOINERY_READS],
      [stacked(240), "Placing the opening tags", MAX_TAG_TESTS],
    ] as const) {
      const r = compile(src, { noCache: true });
      const over = r.diagnostics.filter((d) => d.code === "E_DRAWING_LIMIT");
      expect(over).toHaveLength(1);
      expect(over[0]!.message).toContain(what);
      expect(over[0]!.message).toContain(String(cap));
      expect(over[0]!.span).toEqual(parse(src, BUILTIN_REGISTRY).plan!.headerSpan);
      expect(r.svg).toBe("");
      expect(r.scene).toBeUndefined();
      const w = compileWork(src);
      expect(w.joineryClassifyReads + w.joineryWindingReads + w.openingTagTests).toBe(0);
    }
  }, 120_000);

  // Four bench `OPENING_HEAVY` plans on a sheet (1,600 walls, 2,400 tagged openings, 4,000 elements of
  // the 5,000 allowed) count 338,000 and 265,625.
  it("an ordinary plan near the element cap stays under both caps", () => {
    const o = OPENING_HEAVY;
    const spec = {
      walls: o.walls * 4,
      rooms: o.rooms * 4,
      doors: o.doors * 4,
      windows: o.windows * 4,
      furniture: o.furniture * 4,
    };
    const src = genPlan(spec).replace("\n  units mm\n", "\n  units mm\n  paper A0 landscape\n  schedule openings\n");
    const w = compileWork(src);
    expect(w.openingTagTests, "no opening was tagged").toBeGreaterThan(0);
    expect(w.joineryClassifyReads + w.joineryWindingReads).toBeLessThan(MAX_JOINERY_READS / 2);
    expect(w.openingTagTests).toBeLessThan(MAX_TAG_TESTS / 2);
    expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "E_DRAWING_LIMIT")).toEqual([]);
  }, 120_000);

  it("describe() and lint() are not held by it", () => {
    const src = stacked(240);
    const summary = describe(src);
    expect(summary.ok).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("E_DRAWING_LIMIT");
    expect(lint(src).map((d) => d.code)).not.toContain("E_DRAWING_LIMIT");
  }, 60_000);
});
