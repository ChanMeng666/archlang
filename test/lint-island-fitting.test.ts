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
import { drawnFittings, symbolFrame } from "../src/elements/fixtures-glyphs.js";
import { glyphCtx } from "../src/elements/glyph-lib.js";
import { drawIsland, islandFitting } from "../src/elements/glyphs-kitchen.js";
import { servedByPiece } from "../src/furnish-table.js";
import type { RFurniture } from "../src/ir.js";
import { DEFAULT_THEME } from "../src/theme.js";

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
