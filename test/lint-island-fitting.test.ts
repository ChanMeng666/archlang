/**
 * Showcase card SR7.35: an `island` draws a hob (a long island) or a sink (a compact one) into its
 * top, and `W_ROOM_MISSING_DEFINING` credits the one it draws, read off the drawing's own
 * predicate (`islandFitting`), so a lint-clean island kitchen need not draw a second hob or sink.
 *
 * Each credit is shown beside the same kitchen with the island's other fitting, so a test cannot
 * pass because the rule never ran.
 */
import { describe as suite, expect, it } from "vitest";
import { type Diagnostic, finish, lint, resolvePlan } from "../src/index.js";
import { drawnFittings, symbolFrame } from "../src/elements/fixture-families.js";
import { furniture } from "../src/elements/furniture.js";
import { drawnHobPlate } from "../src/elements/furniture-frame.js";
import { glyphCtx } from "../src/elements/glyph-lib.js";
import { drawIsland, islandFitting, islandHobPlate } from "../src/elements/glyphs-kitchen.js";
import { servedByPiece } from "../src/furnish-table.js";
import type { RFurniture } from "../src/ir.js";
import { hobRect } from "../src/lint/clearance-measure.js";
import type { RenderCtx } from "../src/registry.js";
import { renderSizes } from "../src/sheet.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { pathExtentPoints } from "./helpers/glyph-extent.js";

const CODE = "W_ROOM_MISSING_DEFINING";
const of = (src: string): Diagnostic[] => lint(src).filter((d) => d.code === CODE);
const kitchen = (...pieces: string[]): string =>
  `plan "k" {
  units mm
  room id=k at (0,0) size 5000x4000 label "Kitchen" uses kitchen
  walls from rooms exterior 200 partition 100
  door on k.bottom at 2500 from start width 900 swing inward
  window on k.right width 1400
  furniture counter against k.top offset 1800 size 600x600
${pieces.map((p) => `  ${p}`).join("\n")}
}
`;
const SINK = "furniture kitchen_sink against k.top offset 1000 size 800x600";
const STOVE = "furniture stove against k.top offset 2500 size 600x600";
/** 1800 x 900: aspect 2, a long island, which draws a hob. */
const LONG = "furniture island at (1600,1800) size 1800x900 in k";
/** 1400 x 900: aspect 1.56, a compact island, which draws a sink. */
const COMPACT = "furniture island at (1600,1800) size 1400x900 in k";

suite("W_ROOM_MISSING_DEFINING credits the fitting an island draws", () => {
  it("a long island's hob is the kitchen's hob: a wall-run sink and the island are clean", () => {
    expect(of(kitchen(SINK, LONG))).toEqual([]);
    // The compact island draws a sink, not a hob: the hob is still missing.
    const [d] = of(kitchen(SINK, COMPACT));
    expect(d!.message).toContain("no stove");
  });

  it("a compact island's sink is the kitchen's sink: a wall-run hob and the island are clean", () => {
    expect(of(kitchen(STOVE, COMPACT))).toEqual([]);
    const [d] = of(kitchen(STOVE, LONG));
    expect(d!.message).toContain("no kitchen sink");
  });

  it("reads the symbol's frame, so a turned island draws and is credited by its turned aspect", () => {
    // 900 x 1800 written, turned a quarter: drawn 1800 along and 900 deep, a long island.
    expect(of(kitchen(SINK, "furniture island at (1600,1500) size 900x1800 rotate 90 in k"))).toEqual([]);
    // The same footprint unturned is drawn 900 along and 1800 deep: a compact one, its sink.
    expect(of(kitchen(SINK, "furniture island at (1600,1500) size 900x1800 in k"))[0]!.message).toContain("no stove");
  });

  it("the credit is the drawing's own predicate: a hob is drawn exactly when the lint credits one", () => {
    const sizes = {
      refDim: 1,
      wallStroke: 1,
      thin: 1,
      roomFont: 1,
      areaFont: 1,
      dimFont: 1,
      furnFont: 1,
      margin: 1,
      hatchGap: 1,
    };
    // Around the 1.8 aspect the two drawings differ in their node count (11 with a hob, 6 with a sink).
    for (const w of [1000, 1440, 1610, 1619, 1620, 1621, 1800, 2400]) {
      const r = { x: 0, y: 0, w, h: 900 };
      const nodes = drawIsland(r, glyphCtx(DEFAULT_THEME, sizes)).length;
      expect(nodes === 11, `${w}x900`).toBe(islandFitting(r) === "stove");
      expect(drawnFittings("island", r)).toEqual([islandFitting(r)]);
    }
    expect(islandFitting({ w: 1620, h: 900 })).toBe("stove");
    expect(islandFitting({ w: 1619, h: 900 })).toBe("kitchen_sink");
    // Nothing else is credited a fitting it does not draw.
    expect(drawnFittings("counter", { w: 2400, h: 600 })).toEqual([]);
  });

  it("finish reads the same pieces: a long island's hob leaves the kitchen unreported", () => {
    // `finish` tops up only empty rooms and names a partly furnished one with what it lacks; it reads
    // a held piece through `servedByPiece`, as the lint does.
    const notes = (src: string) => finish(src, { only: "furnish" }).unresolved.map((n) => n.reason);
    expect(notes(kitchen(SINK, LONG))).toEqual([]);
    expect(notes(kitchen(SINK, COMPACT))).toEqual([
      '"k" holds furniture but not every piece its use requires — kitchen: `stove` missing; finish fills only empty rooms',
    ]);
    const ir = resolvePlan(kitchen(SINK, LONG)).ir!;
    const island = ir.elements.find((e): e is RFurniture => e.kind === "furniture" && e.category === "island")!;
    expect(symbolFrame(island)).toEqual({ w: 1800, h: 900 });
    expect(servedByPiece(island)).toEqual(["island", "stove"]);
  });
});

suite("the hob plate the kitchen rules measure is the plate the island draws", () => {
  /** The extent of the hob plate (the island's third node, the first after the worktop and the
   *  overhang line) as `furniture.render` draws it: in the frame, mirrored, then turned. */
  const drawnPlate = (f: RFurniture) => {
    const sizes = renderSizes(undefined, 20000, 20000, 1);
    const bounds = { minX: 0, minY: 0, maxX: 20000, maxY: 20000 };
    const nodes = furniture.render(f, { theme: DEFAULT_THEME, sizes, bounds, fmt: String } as RenderCtx);
    const prim = nodes[2]!.prim;
    if (prim.t !== "path") throw new Error(`node 2 is a ${prim.t}, not the plate`);
    const pts = pathExtentPoints(prim);
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  };
  const island = (w: number, h: number, rotate: number, mirror: boolean): RFurniture =>
    ({
      kind: "furniture",
      id: "isl",
      category: "island",
      at: { x: 1000, y: 2000 },
      size: { w, h },
      ...(rotate === 0 ? {} : { rotate }),
      ...(mirror ? { _mirror: true } : {}),
    }) as RFurniture;

  it("at every footprint, turn and mirror: the plan box the lint reads is the drawn plate's", () => {
    let read = 0;
    for (const [w, h] of [
      [1800, 900],
      [2400, 1000],
      [900, 450],
      [3600, 1000],
      [6000, 1200],
    ] as const)
      for (const rotate of [0, 90, 180, 270])
        for (const mirror of [false, true]) {
          // A quarter-turned piece is written with its sides swapped, as the plans write it.
          const turned = rotate === 90 || rotate === 270;
          const f = island(turned ? h : w, turned ? w : h, rotate, mirror);
          const lint = drawnHobPlate(f)!;
          const drawn = drawnPlate(f);
          for (const k of ["x", "y", "w", "h"] as const)
            expect(lint[k], `${w}x${h} r${rotate} m${mirror} ${k}`).toBeCloseTo(drawn[k], 6);
          expect(hobRect(f)).toEqual(lint);
          read++;
        }
    expect(read).toBe(40);
  });

  it("the plate is the frame's own: inside the footprint, a pan landing from the end, none on a compact island", () => {
    // 0.6 of the depth deep, 1.15 times that long, 8% of the depth in from the back, 305 mm from the end.
    expect(islandHobPlate({ x: 0, y: 0, w: 2400, h: 900 })).toEqual({ x: 305, y: 72, w: 621, h: 540 });
    expect(islandHobPlate({ x: 0, y: 0, w: 1400, h: 900 })).toBeNull();
    expect(drawnHobPlate(island(1400, 900, 0, false))).toBeNull();
    expect(hobRect(island(1400, 900, 0, false))).toBeNull();
    // Mirrored, the plate stands the same landing from the other end.
    expect(drawnHobPlate(island(2400, 900, 0, true))).toEqual({ x: 1000 + 2400 - 305 - 621, y: 2072, w: 621, h: 540 });
    // A stove's hob is its whole footprint; a piece that draws no hob does not cook.
    const stove = { ...island(600, 600, 0, false), category: "stove" } as RFurniture;
    expect(hobRect(stove)).toEqual({ x: 1000, y: 2000, w: 600, h: 600 });
    expect(hobRect({ ...stove, category: "counter" })).toBeNull();
  });
});
