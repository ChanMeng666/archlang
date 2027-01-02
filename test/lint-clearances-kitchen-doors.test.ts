/**
 * Plan-soundness PS2.11e (the kitchen and door half) and PS2.46, PS2.54: `W_HOB_UNDER_WINDOW`,
 * `W_HOB_FRIDGE_GAP`, `W_LEAF_TOO_WIDE`, `W_DOORWAY_BLOCKED` read for a leaf-less opening, and the
 * one datum for a doorway's approach (the wall's face). What each fires on, what it must not fire
 * on, its boundaries and its words, and the first-contact audits' rows each one catches.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { type Diagnostic, describe as describePlan, ERROR_CATALOG, lint, repair, type World } from "../src/index.js";
import type { AccessEdge } from "../src/analyze.js";
import { rectOf } from "../src/analyze/size-rect.js";
import { doorLandingRect, openingBlock } from "../src/geometry/door-rects.js";
import type { RFurniture, ROpening } from "../src/ir.js";
import { clearancesClear, windowBands, windowCover } from "../src/lint/clearance-measure.js";
import { buildLintContext } from "../src/lint/context.js";
import { RULE_PROVENANCE } from "../src/lint/provenance.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const of = (src: string, code: string, opts: Parameters<typeof lint>[1] = {}): Diagnostic[] =>
  lint(src, opts).filter((d) => d.code === code);

const kitchen = (pieces: string, windows = "window id=w_k at (2000,0) width 1200 wall shell"): string => `plan "K" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r_k at (0,0) size 6000x4000 label "Kitchen" uses kitchen
  door id=d at (3000,4000) width 900 wall shell
  ${windows}
  ${pieces}
}`;

// ─── W_HOB_UNDER_WINDOW (PS2.46) ─────────────────────────────────────────────────────────

const HU = "W_HOB_UNDER_WINDOW";

suite("W_HOB_UNDER_WINDOW (PS2.46)", () => {
  it("a hob wholly under a window: the covered span, the window, and the move that clears it", () => {
    const ds = of(kitchen("furniture stove against wall shell segment 0 offset 2000 in r_k"), HU);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      "The stove in Kitchen stands under 600 mm of a 1200 mm window: a cooking surface under a window puts its curtain or blind over the flames, and the reach to open it across the burners.",
    );
    expect(ds[0]!.hints![0]).toContain('window "w_k"');
    expect(ds[0]!.hints![0]).toContain("slide it 900 mm along the wall");
    // The piece's id was assigned, so it is named by its kind and room, never quoted.
    expect(ds[0]!.hints![0]).toContain('The stove in "Kitchen"');
    expect(ds[0]!.fixes).toBeUndefined();
  });

  it("every cooking-surface word: `stove`, `hob`, `cooktop`", () => {
    for (const w of ["stove", "hob", "cooktop"])
      expect(of(kitchen(`furniture ${w} against wall shell segment 0 offset 2000 in r_k`), HU), w).toHaveLength(1);
  });

  it("an authored id is quoted in the hint", () => {
    const ds = of(kitchen("furniture id=hob1 hob against wall shell segment 0 offset 2000 in r_k"), HU);
    expect(ds[0]!.hints![0]).toMatch(/^"hob1" stands under/);
  });

  it("a window's assigned id is never quoted: it is named by its width", () => {
    const ds = of(
      kitchen(
        "furniture stove against wall shell segment 0 offset 2000 in r_k",
        "window at (2000,0) width 1200 wall shell",
      ),
      HU,
    );
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints![0]).toContain('stands under 600 mm of the 1200 mm window on wall "shell"');
    expect(ds[0]!.hints![0]).not.toMatch(/window_\d/);
  });

  it("a hob past the window's end, touching it, is clear (positive area only)", () => {
    // Window x 1400–2600; a hob centred at 2900 spans 2600–3200.
    expect(of(kitchen("furniture stove against wall shell segment 0 offset 2900 in r_k"), HU)).toEqual([]);
    expect(of(kitchen("furniture stove against wall shell segment 0 offset 2850 in r_k"), HU)).toHaveLength(1);
  });

  it("a high window (sill at or above 2100 mm) is not judged", () => {
    const high = "window id=w_k at (2000,0) width 1200 wall shell sill 2100 head 2400";
    expect(of(kitchen("furniture stove against wall shell segment 0 offset 2000 in r_k", high), HU)).toEqual([]);
  });

  it("a sink, a worktop or a fridge under the window is not this rule's", () => {
    for (const w of ["kitchen_sink", "counter"])
      expect(of(kitchen(`furniture ${w} against wall shell segment 0 offset 2000 in r_k`), HU), w).toEqual([]);
  });

  // PS2.64: a hob on the return wall, its corner in the band of the window on the wall beside it.
  // The stove backs onto the north wall; the window is on the east wall (body x 5900–6100, band
  // x 5700–6300 at 300 mm), y 300–1500.
  const returnWall = (offset: number): string =>
    kitchen(
      `furniture stove against wall shell segment 0 offset ${offset} in r_k`,
      "window id=w_e at (6000,900) width 1200 wall shell",
    );

  it("a hob on a return wall, 125 mm off the window wall's face, is beside the window (PS2.64)", () => {
    // Stove x 5175–5775, y 100–700: a 75 × 400 mm corner enters the band, 125 mm off the face.
    const src = returnWall(5475);
    const ctx = buildLintContext(resolvePlan(src, {}).ir!, DEFAULT_RULESET, LINT_RULES);
    const fr = { x: 5175, y: 100, w: 600, h: 600 };
    expect(windowBands(ctx.windows, 0).some((b) => windowCover(b, fr, DEFAULT_RULESET.fixtureWallTolMm))).toBe(true);
    expect(of(src, HU)).toEqual([]);
    // The placement check reads the same measure: where it stands is clear.
    expect(clearancesClear(ctx, fr, "stove", 0)).toBe(true);
  });

  it("a corner hob whose side stands against the window wall is under it (PS2.64)", () => {
    // Stove x 5300–5900, flush with the east wall's face, over y 300–700 of the window.
    const ds = of(returnWall(5600), HU);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain("stands under 400 mm of a 1200 mm window");
    const ctx = buildLintContext(resolvePlan(returnWall(5600), {}).ir!, DEFAULT_RULESET, LINT_RULES);
    expect(clearancesClear(ctx, { x: 5300, y: 100, w: 600, h: 600 }, "stove", 0)).toBe(false);
  });

  it("a café's kitchen is read as a dwelling's: the hazard is the hob's", () => {
    // An office and no bedroom or living room: the plan reads as non-residential (D6).
    const cafe = kitchen("furniture stove against wall shell segment 0 offset 2000 in r_k")
      .replace('size 6000x4000 label "Kitchen"', 'size 3000x4000 label "Kitchen"')
      .replace("uses kitchen\n", 'uses kitchen\n  room id=r_o at (3000,0) size 3000x4000 label "Office" uses office\n');
    expect(cafe).toContain('label "Office" uses office');
    expect(of(cafe, HU)).toHaveLength(1);
  });
});

// ─── W_HOB_FRIDGE_GAP (PS2.11e) ──────────────────────────────────────────────────────────

const HF = "W_HOB_FRIDGE_GAP";
const run = (stove: number, fridge: number, extra = ""): string =>
  kitchen(
    `furniture stove against wall shell segment 0 offset ${stove} in r_k\n  furniture fridge against wall shell segment 0 offset ${fridge} in r_k${extra}`,
    "window id=w_k at (5000,4000) width 1200 wall shell",
  );

suite("W_HOB_FRIDGE_GAP (PS2.11e)", () => {
  it("a fridge 100 mm beside the hob: the gap, the figure and the shortfall", () => {
    // Stove 1700–2300, fridge 2400–3000.
    const ds = of(run(2000, 2700), HF);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      "The stove in Kitchen stands 100 mm from the fridge beside it; a cooking surface needs 305 mm of worktop on each side before a tall unit (205 mm short).",
    );
    expect(ds[0]!.hints![0]).toContain("`hobLandingMm` is 305 mm");
    expect(ds[0]!.hints![0]).toContain("move one of them 205 mm further along the run");
  });

  it("abutting (0 mm) fires; 305 mm, the cited 12 in, is clear; either side", () => {
    expect(of(run(2000, 2600), HF)).toHaveLength(1);
    expect(of(run(2000, 2950), HF)).toEqual([]);
    expect(of(run(2000, 2900), HF)).toHaveLength(1);
    expect(of(run(2000, 1050), HF)).toEqual([]);
    expect(of(run(2000, 1100), HF)).toHaveLength(1);
    // The figure is the cited one in mm, not a grid module: off the grid, 305 clears and 304 does not.
    const fine = (fridge: number) => run(2000, fridge).replace("grid 50", "grid 1");
    expect(of(fine(2905), HF)).toEqual([]);
    expect(of(fine(2904), HF)).toHaveLength(1);
  });

  it("a fridge behind a partition, in the next room, is not beside the hob (lint and placement agree)", () => {
    // Kitchen x 0–2400, a 100 mm partition on x 2400 (body 2350–2450), a pantry beyond. The stove
    // spans 1700–2300; the fridge 2450–3050 stands 150 mm from it, through the wall.
    const src = `plan "K" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=w_p partition thickness 100 { (2400,0) (2400,4000) }
  room id=r_k at (0,0) size 2400x4000 label "Kitchen" uses kitchen
  room id=r_p at (2400,0) size 3600x4000 label "Pantry" uses storage
  door id=d at (1200,4000) width 900 wall shell
  door id=d2 at (2400,3000) width 800 wall w_p
  furniture stove against wall shell segment 0 offset 2000 in r_k
  furniture fridge against wall shell segment 0 offset 2750 in r_p
}`;
    expect(of(src, HF)).toEqual([]);
    const ctx = buildLintContext(resolvePlan(src, {}).ir!, DEFAULT_RULESET, LINT_RULES);
    // The placement check reads the same measure: the fridge where it stands is clear of the stove,
    // and so is the stove where it stands of the fridge.
    expect(clearancesClear(ctx, { x: 2450, y: 100, w: 600, h: 650 }, "fridge", 0)).toBe(true);
    expect(clearancesClear(ctx, { x: 1700, y: 100, w: 600, h: 600 }, "stove", 0)).toBe(true);
    // In the kitchen, 100 mm from the stove, the same fridge is refused.
    expect(clearancesClear(ctx, { x: 1000, y: 100, w: 600, h: 650 }, "fridge", 0)).toBe(false);
  });

  it("across an `open between` join there is no wall: a dining room's fridge 100 mm off the hob fires", () => {
    // Kitchen and dining as one open-plan space (walls from rooms, the shared edge left open). The
    // stove spans 1700–2300 on the north wall in the kitchen; the fridge 2400–3000 in the dining room.
    const plan = (join: string) => `plan "K" {
  units mm
  grid 50
  room id=r_k at (0,0) size 2400x4000 label "Kitchen" uses kitchen
  room id=r_d right-of r_k align top gap 0 size 3600x4000 label "Dining" uses dining
  walls from rooms exterior 200 partition 100 {
    ${join}
  }
  door on r_d.bottom at center width 900
  furniture stove against r_k.top offset 2000 in r_k
  furniture fridge against r_d.top offset 300 in r_d
}`;
    const open = of(plan("open between r_k and r_d"), HF);
    expect(open).toHaveLength(1);
    expect(open[0]!.message).toContain("from the fridge beside it");
    // The same rooms with their partition standing: the wall ends the measure.
    expect(of(plan("door between r_k and r_d at 2000 from start width 800"), HF)).toEqual([]);
  });

  it("a stub wall between them in one room ends the measure: the wall is nearer", () => {
    // A 100 mm nib on x 2400 (body 2350–2450) from the back wall; stove 1700–2300, fridge 2450–3050.
    const src = run(2000, 2750, "\n  wall id=w_nib partition thickness 100 { (2400,0) (2400,800) }");
    expect(of(src, HF)).toEqual([]);
    expect(of(run(2000, 2750), HF)).toHaveLength(1);
  });

  it("two tall units at the same gap: the one first in source order is named, either frame", () => {
    // A wardrobe and a bookcase 100 mm off each side of the stove.
    const pieces = (a: string, b: string) =>
      kitchen(
        `furniture stove against wall shell segment 0 offset 2000 in r_k
  furniture ${a} against wall shell segment 0 offset 2700 size 600x600 in r_k
  furniture ${b} against wall shell segment 0 offset 1300 size 600x600 in r_k`,
        "window id=w_k at (5000,4000) width 1200 wall shell",
      );
    expect(of(pieces("wardrobe", "bookcase"), HF)[0]!.message).toContain("from the wardrobe beside it");
    expect(of(pieces("bookcase", "wardrobe"), HF)[0]!.message).toContain("from the bookcase beside it");
  });

  it("any tall unit counts (a wardrobe or a bookcase), a low one does not", () => {
    const k = (piece: string): string =>
      kitchen(
        `furniture stove against wall shell segment 0 offset 2000 in r_k\n  furniture ${piece} against wall shell segment 0 offset 2650 size 600x600 in r_k`,
        "window id=w_k at (5000,4000) width 1200 wall shell",
      );
    expect(of(k("wardrobe"), HF)).toHaveLength(1);
    expect(of(k("bookcase"), HF)).toHaveLength(1);
    expect(of(k("counter"), HF)).toEqual([]);
    expect(of(k("dishwasher"), HF)).toEqual([]);
  });

  it("a fridge across the room, in front of the hob, is not beside it", () => {
    const src = kitchen(
      "furniture stove against wall shell segment 0 offset 2000 in r_k\n  furniture fridge at (1700,1300) size 600x650",
      "window id=w_k at (5000,4000) width 1200 wall shell",
    );
    expect(of(src, HF)).toEqual([]);
  });

  it("`hobLandingMm: null` turns it off", () => {
    expect(of(run(2000, 2600), HF, { ruleset: { hobLandingMm: null } })).toEqual([]);
  });
});

// ─── W_LEAF_TOO_WIDE (PS2.11e) ───────────────────────────────────────────────────────────

const LW = "W_LEAF_TOO_WIDE";
const hall = (door: string): string => `plan "H" {
  units mm
  grid 1
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r_hall at (0,0) size 8000x6000 label "Entrance Hall" uses entry
  ${door}
  window at (8000,3000) width 1200 wall shell
}`;

suite("W_LEAF_TOO_WIDE (PS2.11e)", () => {
  it("one hinged leaf over 1219 mm: the leaf, the figure, and a pair of leaves offered", () => {
    const ds = of(hall("door id=d_main on r_hall.bottom at center width 2400 swing inward"), LW);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      'The exterior door into "Entrance Hall" is one hinged leaf 2400 mm wide; a swinging leaf is at most 1219 mm (1181 mm over), wider than a door is made to hang and swing.',
    );
    expect(ds[0]!.hints![0]).toContain(
      'Make door "d_main" a pair of leaves, `door double … width 2400` (each leaf 1200 mm)',
    );
  });

  it("the quoted width is rounded DOWN to the plan's grid, so applying it clears the warning", () => {
    for (const grid of [50, 25, 10]) {
      const at = (door: string) => hall(door).replace("grid 1", `grid ${grid}`);
      const single = of(at("door id=d on r_hall.bottom at center width 2500 swing inward"), LW)[0]!.hints![0]!;
      const pairMax = Math.floor(2438 / grid) * grid;
      const leafMax = Math.floor(1219 / grid) * grid;
      expect(single, `grid ${grid}`).toContain(`narrow it to ${leafMax} mm or less`);
      expect(single, `grid ${grid}`).toContain(`narrow it to ${pairMax} mm or less too`);
      const pair = of(at("door id=d double on r_hall.bottom at center width 3000 swing inward"), LW)[0]!.hints![0]!;
      expect(pair).toContain(`Narrow door "d" to ${pairMax} mm or less (\`width ${pairMax}\`)`);
      // Each quoted width, applied, clears the warning on that grid.
      expect(of(at(`door on r_hall.bottom at center width ${leafMax} swing inward`), LW), `grid ${grid}`).toEqual([]);
      expect(
        of(at(`door double on r_hall.bottom at center width ${pairMax} swing inward`), LW),
        `grid ${grid}`,
      ).toEqual([]);
    }
  });

  it("the boundary: 1219 is clear, 1220 fires", () => {
    expect(of(hall("door on r_hall.bottom at center width 1219 swing inward"), LW)).toEqual([]);
    expect(of(hall("door on r_hall.bottom at center width 1220 swing inward"), LW)).toHaveLength(1);
  });

  it("a `double` door is judged leaf by leaf", () => {
    expect(of(hall("door double on r_hall.bottom at center width 2400 swing inward"), LW)).toEqual([]);
    const ds = of(hall("door id=d double on r_hall.bottom at center width 3000 swing inward"), LW);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain("a double door whose leaves are each 1500 mm wide");
    expect(ds[0]!.hints![0]).toContain('Narrow door "d" to 2438 mm or less');
  });

  it("a door with no swinging leaf is never judged", () => {
    for (const k of ["sliding", "pocket", "bifold", "barn"])
      expect(of(hall(`door ${k} on r_hall.bottom at center width 3000`), LW), k).toEqual([]);
  });

  it("the catalogue's cause dates the figure as the provenance table does (RM1.6c)", () => {
    const row = RULE_PROVENANCE.defaults.maxHingedLeafMm!;
    if (row.verification === "convention") throw new Error("the figure has a source");
    const { cause } = ERROR_CATALOG[LW]!;
    expect(cause).toContain(`${row.document}'s 48 in`);
    expect(cause).toContain(`in its ${row.edition} edition`);
    // Read second-hand, one edition only: the cause says so, and claims no range of editions.
    expect(row.verification).toBe("S-secondary");
    expect(cause).toContain("as a door-hardware reference quotes it");
    expect(row.note).toContain("the 2021 edition dropped the sentence; other editions not read");
    expect(cause).toContain("the 2021 edition dropped the sentence, and other editions were not read");
    expect(cause).not.toMatch(/earlier|later|1010/);
  });

  it("`maxHingedLeafMm: null` turns it off", () => {
    const src = hall("door on r_hall.bottom at center width 2400 swing inward");
    expect(of(src, LW, { ruleset: { maxHingedLeafMm: null } })).toEqual([]);
  });
});

// ─── W_DOORWAY_BLOCKED: leaf-less openings and the face datum (PS2.11e, PS2.54) ─────────

const DB = "W_DOORWAY_BLOCKED";
const pair = (connector: string, piece: string): string => `plan "O" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=w_mid partition thickness 100 { (5000,0) (5000,4000) }
  room id=r_study at (0,0) size 5000x4000 label "Study" uses office
  room id=r_entry at (5000,0) size 3000x4000 label "Entry" uses entry
  door id=d_entry at (6500,4000) width 900 wall shell
  ${connector}
  window at (2500,0) width 1500 wall shell
  ${piece}
}`;
const OPENING = "opening id=o_study at (5000,2000) width 1200 wall w_mid";

suite("W_DOORWAY_BLOCKED on a leaf-less opening (PS2.11e)", () => {
  it("a desk 50 mm off the study face: named by the rooms the opening joins, never an id", () => {
    const ds = of(pair(OPENING, "furniture desk at (4100,2200) size 800x1600 in r_study"), DB);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      'The opening between "Study" and "Entry" is blocked — the approach needs 300 mm clear on each side but "desk" leaves 50 mm (250 mm short).',
    );
    // RM9.553: a desk cut by 250 mm of its 800 would be no desk, so no line offers to shrink it.
    expect(ds[0]!.hints![1]).toContain("Or move the opening along its wall");
    expect(ds[0]!.hints!.join(" ")).not.toContain("shrink");
  });

  it("an authored piece id is the hint's handle", () => {
    const ds = of(pair(OPENING, "furniture id=dk desk at (4100,2200) size 800x1600 in r_study"), DB);
    expect(ds[0]!.hints![0]).toMatch(/^Move "dk" 250 mm clear/);
  });

  it("a counter across a cased opening is a servery hatch, not a blocker", () => {
    for (const w of ["counter", "worktop", "bar_counter"])
      expect(of(pair(OPENING, `furniture ${w} at (4350,1400) size 600x1200 in r_study`), DB), w).toEqual([]);
    expect(of(pair(OPENING, "furniture sideboard at (4350,1400) size 600x1200 in r_study"), DB)).toHaveLength(1);
  });

  it("a door's diagnostics come first, so an existing plan's door warnings keep their order", () => {
    const src = pair(
      `${OPENING}\n  door id=d2 at (5000,3500) width 700 wall w_mid`,
      "furniture desk at (4100,2200) size 800x1600 in r_study\n  furniture chest at (4600,3200) size 300x600 in r_study",
    );
    const ds = of(src, DB);
    expect(ds.map((d) => d.message.startsWith("Doorway is blocked"))).toEqual([true, false]);
  });
});

suite("W_DOORWAY_BLOCKED on an opening wider than a doorway (the ruling on PR #283)", () => {
  const wide = (width: number) => `opening id=o_study at (5000,2000) width ${width} wall w_mid`;

  it("an opening up to 1200 mm is judged as a door: any piece in its approach blocks it", () => {
    // Opening y 1400–2600; a chest over 100 mm of it still blocks a doorway-wide opening.
    expect(of(pair(wide(1200), "furniture chest at (4600,2500) size 300x600 in r_study"), DB)).toHaveLength(1);
  });

  it("wider, it is blocked only when the pieces leave under 1200 mm of it clear", () => {
    // Opening 1300, y 1350–2650. A chest over its last 100 mm leaves 1200 clear; over 150, 1150.
    expect(of(pair(wide(1300), "furniture chest at (4600,2550) size 300x600 in r_study"), DB)).toEqual([]);
    const ds = of(pair(wide(1300), "furniture chest at (4600,2500) size 300x600 in r_study"), DB);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      'The opening between "Study" and "Entry" is blocked — "chest" in its 300 mm approach leaves 1150 mm of its 1300 mm clear, under the 1200 mm a doorway needs (50 mm short).',
    );
  });

  it("the stretch is read across every piece in the approach, on both sides of the wall", () => {
    // Opening 3000, y 500–3500. A desk over 2200–3500 leaves 1700 clear; a chest on the entry
    // side over 1000–1600 then leaves 600 (500–1000) and 600 (1600–2200).
    const desk = "furniture desk at (4100,2200) size 800x1600 in r_study";
    expect(of(pair(wide(3000), desk), DB)).toEqual([]);
    const ds = of(pair(wide(3000), `${desk}\n  furniture chest at (5100,1000) size 300x600 in r_entry`), DB);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain(
      '"desk" and 1 other piece in its 300 mm approach leave 600 mm of its 3000 mm clear',
    );
  });

  it("the full shared edge `open between` derives is judged the same way: an open-plan join stays open", () => {
    // examples/relational.arch: the dining table 300 mm in from the living/kitchen join, its
    // 800 mm depth well inside the 3850 mm edge's approach, leaves 1550 mm of it to walk through.
    const src = readFileSync(join(ROOT, "examples/relational.arch"), "utf8");
    expect(src).toContain('furniture dining_table in kitchen anchor left inset 300 size 1400x800 label "Table"');
    const { ir } = resolvePlan(src, {});
    const join_ = ir!.elements.find((e) => e.kind === "opening" && e.width > 1200) as ROpening;
    const furniture = ir!.elements.filter((e): e is RFurniture => e.kind === "furniture");
    const block = openingBlock(join_, DEFAULT_RULESET.doorwayLandingMm, furniture.map(rectOf));
    expect(block).toMatchObject({ stretch: 1550, blocked: false });
    expect(block!.inside.map((i) => furniture[i]!.label)).toEqual(["Table"]);
    expect(of(src, DB)).toEqual([]);
  });
});

suite("W_DOORWAY_BLOCKED leaves a vehicle door out (PS2.65)", () => {
  // A garage door on the façade (face at y 100) with a car 100 mm in front of it, and a
  // pedestrian door into the hall (face at x 3450) with a chest 50 mm in front of it.
  const garage = (kind: string): string => `plan "G" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  wall id=w_mid partition thickness 100 { (3400,0) (3400,6000) }
  room id=r_gar at (0,0) size 3400x6000 label "Garage" uses garage
  room id=r_hall at (3400,0) size 2600x6000 label "Hall" uses hall
  door id=d_gar ${kind} at (1700,0) width 2400 wall shell
  door id=d_hall sliding at (3400,3000) width 900 wall w_mid
  furniture car at (750,200) size 1900x4500 label "Car" in r_gar
  furniture chest at (3500,2700) size 400x600 in r_hall
}`;

  it("the car in front of a garage door is silent; the chest in front of the pedestrian door still warns", () => {
    for (const profile of [undefined, "accessibility-advisory"]) {
      const ds = of(garage("garage"), DB, profile ? { profile } : {});
      expect(
        ds.map((d) => d.message),
        profile,
      ).toEqual([expect.stringContaining('"chest" leaves 50 mm')]);
    }
  });

  it("`repair` leaves the car where it stands and still clears the chest", () => {
    expect(repair(garage("garage")).changes.map((c) => c.category)).toEqual(["chest"]);
  });

  it("the same car in front of a pedestrian door of the same width blocks it: the kind is what is read", () => {
    const ds = of(garage("sliding"), DB);
    expect(ds.map((d) => d.message)).toEqual([
      expect.stringContaining('"Car" leaves 100 mm'),
      expect.stringContaining('"chest" leaves 50 mm'),
    ]);
  });

  it("the 2026-10-18 first-contact house's garage door and its car are silent under the a11y profile", () => {
    const src = readFileSync(join(ROOT, "test/plans/plan-soundness/audits/first-contact-plans/2-house.arch"), "utf8");
    expect(src).toContain("door id=d_garage garage on w_s at 1700 width 2400");
    expect(of(src, DB, { profile: "accessibility-advisory" })).toEqual([]);
  });
});

suite("a `double` door is passed through one leaf (ADA 2010 404.2.3)", () => {
  const withEntry = (door: string) =>
    pair(OPENING, "").replace("door id=d_entry at (6500,4000) width 900 wall shell", door);
  const codes = (door: string, opts: Parameters<typeof lint>[1] = {}) =>
    lint(withEntry(door), opts)
      .map((d) => d.code)
      .filter((c) => c === "W_DOOR_CLEARANCE" || c === "W_PATH_TOO_NARROW");

  it("`double width 1000` raises what a 500 mm door raises: the leaf is judged", () => {
    const pairOf = codes("door id=d_entry double at (6500,4000) width 1000 wall shell swing in");
    const single = codes("door id=d_entry at (6500,4000) width 500 wall shell swing in");
    expect(pairOf).toEqual(single);
    expect(pairOf).toEqual(["W_DOOR_CLEARANCE", "W_PATH_TOO_NARROW"]);
    const ds = lint(withEntry("door id=d_entry double at (6500,4000) width 1000 wall shell swing in"));
    const dc = ds.find((d) => d.code === "W_DOOR_CLEARANCE")!;
    expect(dc.message).toBe(
      "Door is a double door whose leaves are each 500 mm wide (under the 700 mm minimum nominal width): a person passes through one leaf.",
    );
    expect(dc.hints![0]).toBe("Widen it to at least 1400 mm, two 700 mm leaves.");
    // The path remedy widens the pair so each leaf passes: twice the passable single width.
    const path = ds.find((d) => d.code === "W_PATH_TOO_NARROW")!;
    expect(path.hints!.join(" ")).toContain('Widen door "d_entry" to `width 1550`');
  });

  it("1400 mm: two 700 mm leaves pass the door minimum, not the path's; 1550 passes both", () => {
    const door = "door id=d_entry double at (6500,4000) width 1400 wall shell swing in";
    // A 700 mm leaf is 640 mm clear (the 60 mm leaf-and-stop allowance), under the 700 mm path.
    expect(codes(door)).toEqual(["W_PATH_TOO_NARROW"]);
    expect(codes(door.replace("width 1400", "width 1550"))).toEqual([]);
    expect(codes(door, { profile: "accessibility-advisory" })).toContain("W_DOOR_CLEARANCE");
    expect(codes(door.replace("width 1400", "width 2000"), { profile: "accessibility-advisory" })).toEqual([]);
  });

  it("`W_SWING_OVER_STAIR` reads both leaves: a 1400 mm pair over the corpus flight fires, once", () => {
    const src = readFileSync(join(ROOT, "test/defect-corpus/stair-safety/swing-over-stair.arch"), "utf8");
    const hinged = "door id=d_en_corr at (4900,2600) width 700 wall w_land hinge near start swing into r_landing";
    expect(src).toContain(hinged);
    // The pair spans x 4200–5600; its east leaf, hung at 5600, sweeps the stair's head at x 4900+.
    const pair = src.replace(
      hinged,
      "door id=d_en_corr double at (4900,2600) width 1400 wall w_land swing into r_landing",
    );
    const ds = of(pair, "W_SWING_OVER_STAIR");
    expect(ds).toHaveLength(1);
    // A pair has a leaf on each jamb: only the swing-side remedy is offered.
    expect(ds[0]!.hints![0]).toContain("to the other side of its wall");
    expect(ds[0]!.hints![0]).not.toContain("other jamb");
    // Swung the other way, both leaves open into the ensuite, off the stair.
    expect(of(pair.replace("swing into r_landing", "swing into r_en"), "W_SWING_OVER_STAIR")).toEqual([]);
  });

  it("describe() reads the clear width off one leaf, the nominal width off the pair", () => {
    const src = pair(OPENING, "").replace(
      "door id=d_entry at (6500,4000) width 900 wall shell",
      "door id=d_entry double at (6500,4000) width 1400 wall shell swing in",
    );
    const edge = (describePlan(src) as { access: { edges: AccessEdge[] } }).access.edges.find(
      (e) => e.doorId === "d_entry",
    )!;
    expect(edge).toMatchObject({ nominalWidth: 1400, estimatedClearWidth: 640 });
  });
});

suite("one datum for a doorway's approach: the wall's face (PS2.54)", () => {
  it("`doorLandingRect` reaches the depth past each FACE, the wall's body between", () => {
    const host = { a: { x: 5000, y: 0 }, b: { x: 5000, y: 4000 }, thickness: 100 };
    expect(doorLandingRect({ at: { x: 5000, y: 2000 }, width: 900, host }, 300)).toEqual({
      x: 4650,
      y: 1550,
      w: 700,
      h: 900,
    });
  });

  it("a piece 250 mm off a 100 mm partition's face fires (it sat on the edge from the centreline)", () => {
    const door = "door id=d_s at (5000,2000) width 900 wall w_mid";
    // Desk east side at x 4700: 250 mm off the face (4950), 300 off the centreline.
    const ds = of(pair(door, "furniture desk at (3900,1800) size 800x1600 in r_study"), DB);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain("leaves 250 mm (50 mm short)");
    expect(of(pair(door, "furniture desk at (3850,1800) size 800x1600 in r_study"), DB)).toEqual([]);
  });

  it("`W_LEAF_ACROSS_DOORWAY` and `W_DOORWAY_BLOCKED` now share the datum: A1's geometry", () => {
    // A 100 mm partition; a leaf parked 250 mm in front of a doorway's face is in its approach.
    // (W_LEAF_ACROSS_DOORWAY always read the face; the furniture rule reads the same zone now.)
    const ds = of(
      pair("door id=d_s at (5000,2000) width 900 wall w_mid", "furniture cabinet at (4600,1600) size 100x800"),
      DB,
    );
    expect(ds).toHaveLength(1);
  });
});

// ─── The first-contact audits' rows ──────────────────────────────────────────────────────

const PLANS = "test/plans/plan-soundness/audits/first-contact-plans";
const worldAt = (dir: string): World => ({
  read: (p) => {
    try {
      return readFileSync(join(dir, p), "utf8");
    } catch {
      return null;
    }
  },
});
const codesOf = (path: string): string[] => {
  const file = join(ROOT, PLANS, path);
  return lint(readFileSync(file, "utf8"), { world: worldAt(dirname(file)) }).map((d) => d.code ?? "");
};

suite("the audits' rows each rule catches (the acceptance of PS2.11e, PS2.46)", () => {
  const ROWS: [string, string, string][] = [
    // A hob under a window (PS2.46).
    ["NA2 (its hob half)", "2026-10-24-rerun/1-apartment.arch", HU],
    ["NC8", "2026-10-24-rerun/4-cafe.arch", HU],
    ["RS3", "2026-10-25-rerun/3-studio.arch", HU],
    ["RC4 (its hob half)", "2026-10-25-rerun/4-cafe.arch", HU],
    ["OT6", "2026-10-26-rerun-armA/5-townhouse.arch", HU],
    ["CC4", "2026-10-26-rerun-armB/4-cafe.arch", HU],
    ["WH7 (its window half)", "2026-10-26-walls-first/2-house.arch", HU],
    // A hob beside a fridge (PS2.11e).
    ["NS2 (its hob half)", "2026-10-24-rerun/3-studio.arch", HF],
    ["NT7", "2026-10-24-rerun/5-townhouse.arch", HF],
    ["OH3 (its fridge half)", "2026-10-26-rerun-armA/2-house.arch", HF],
    ["WH7 (its fridge half)", "2026-10-26-walls-first/2-house.arch", HF],
    // Exactly 300 mm apart: inside the cited 305 mm (the figure was 300 until red-team round 1).
    ["WT5", "2026-10-26-walls-first/5-townhouse.arch", HF],
    // A piece in a leaf-less opening's approach (PS2.11e).
    ["T2", "5-townhouse.arch", DB],
    ["OS2", "2026-10-26-rerun-armA/3-studio.arch", DB],
    ["OT4 (its opening half)", "2026-10-26-rerun-armA/5-townhouse.arch", DB],
    // Door–door interference, still read from the face (PS2.54 kept the leaf rule's datum).
    ["A1", "1-apartment.arch", "W_LEAF_ACROSS_DOORWAY"],
    ["NH5", "2026-10-24-rerun/2-house.arch", "W_LEAF_ACROSS_DOORWAY"],
  ];
  it.each(ROWS)("%s (%s): %s", (_row, path, code) => {
    expect(codesOf(path)).toContain(code);
  });

  // The ruling on PR #283: an opening wider than a doorway is blocked only below 1200 mm clear.
  // NH2's sofa covers 950 mm of a 2400 mm join (1450 left) and CS3's fridge 325 mm of an 1800 mm
  // one (1475 left): each keeps a doorway's width, so neither is caught any more.
  // PS2.64: the stove backs onto the north wall, 125 mm off the east wall's face, a corner in the
  // band of the east window: beside it, not under it (row-6 audit Part 1).
  it("the 2026-10-18 apartment's return-wall stove (1-apartment.arch): no W_HOB_UNDER_WINDOW", () => {
    expect(codesOf("1-apartment.arch")).not.toContain(HU);
  });

  it.each([
    ["NH2 (its opening half)", "2026-10-24-rerun/2-house.arch"],
    ["CS3 (its opening half)", "2026-10-26-rerun-armB/3-studio.arch"],
  ])("%s (%s): no longer W_DOORWAY_BLOCKED, a doorway's width stays clear", (_row, path) => {
    expect(codesOf(path)).not.toContain(DB);
  });
});

// ─── W_EXIT_APPROACH_BLOCKED (PS2.69) ────────────────────────────────────────────────────

const EA = "W_EXIT_APPROACH_BLOCKED";
suite("W_EXIT_APPROACH_BLOCKED: furniture in the clear floor inside an exterior exit (PS2.69)", () => {
  // A 1200 mm exit on the façade, its inside face at y 3900; the sofa covers x 600–3000, so 600 mm
  // of the door's 2400–3600 span. `gap` is its near edge's distance from that face.
  const exit = (
    gap: number,
    door = "door id=d_main at (3000,4000) width 1200 wall shell swing outward",
    extra = "",
  ): string => `plan "E" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r_wait at (0,0) size 6000x4000 label "Waiting" uses entry
  ${door}
  window at (3000,0) width 1500 wall shell
  furniture id=f_sofa sofa at (600,${3900 - gap - 900}) size 2400x900 label "Sofa"
  ${extra}
}`;
  const A11Y = { profile: "accessibility-advisory" };

  it("a sofa 500 mm inside a 1200 mm exit, across 600 mm of it: the measured numbers, no id in the message", () => {
    const ds = of(exit(500), EA);
    expect(ds.map((d) => d.message)).toEqual([
      '"Sofa" stands 500 mm inside the exterior door into "Waiting" and leaves 600 mm of its 1200 mm width clear: a way out needs 914 mm of clear floor in front of it, the door\'s full width.',
    ]);
    expect(ds[0]!.hints![0]).toBe(
      'Move "f_sofa" 414 mm further from the wall, so it stands 914 mm clear of the doorway, or slide it along the wall clear of the door\'s span.',
    );
    expect(ds[0]!.hints!.join(" ")).toContain("R311.3");
    // Beyond the doorway landing: the sibling is silent.
    expect(of(exit(500), "W_DOORWAY_BLOCKED")).toEqual([]);
  });

  it("1300 mm inside: silent by default and on the a11y push side (1220), warns on its pull side (1525)", () => {
    expect(of(exit(1300), EA)).toEqual([]);
    expect(of(exit(1300), EA, A11Y)).toEqual([]);
    const pull = of(exit(1300, "door id=d_main at (3000,4000) width 1200 wall shell swing inward"), EA, A11Y);
    expect(pull.map((d) => d.message)).toEqual([expect.stringContaining("needs 1525 mm of clear floor")]);
    // A door with no leaf to read takes the larger.
    const sliding = of(exit(1300, "door id=d_main sliding at (3000,4000) width 1200 wall shell"), EA, A11Y);
    expect(sliding).toHaveLength(1);
    // The default reads one depth whichever way the door swings.
    expect(of(exit(1300, "door id=d_main at (3000,4000) width 1200 wall shell swing inward"), EA)).toEqual([]);
  });

  it("a piece inside the 300 mm doorway landing is W_DOORWAY_BLOCKED's, not this code's", () => {
    expect(of(exit(200), "W_DOORWAY_BLOCKED")).toHaveLength(1);
    expect(of(exit(200), EA)).toEqual([]);
  });

  it("a garage door and a door onto a balcony are not exits read here", () => {
    expect(
      of(
        exit(
          500,
          "door id=d_main garage at (3000,4000) width 1200 wall shell",
          "door id=d_front at (6000,2000) width 900 wall shell",
        ),
        EA,
      ),
    ).toEqual([]);
    const balcony = exit(
      500,
      "door id=d_main at (3000,4000) width 1200 wall shell swing outward",
      'door id=d_front at (6000,2000) width 900 wall shell\n  outdoor id=o_bal balcony at (2400,4100) size 1200x1200 label "Balcony" rail left right bottom',
    );
    expect(of(balcony, EA)).toEqual([]);
  });

  it("a rug is walked on; a door wider than a doorway keeps a way out while 1200 mm of it is clear", () => {
    expect(of(exit(500).replace("furniture id=f_sofa sofa", "furniture id=f_sofa rug"), EA)).toEqual([]);
    // A 2000 mm door over x 2000–4000: the sofa covers 1000 mm of it, leaving 1000 (under 1200)…
    const wide = of(exit(500, "door id=d_main sliding at (3000,4000) width 2000 wall shell"), EA);
    expect(wide.map((d) => d.message)).toEqual([expect.stringContaining("leaves 1000 mm of its 2000 mm width clear")]);
    // …and narrowed to cover 600 mm of it, 1400 mm stays clear: silent.
    expect(
      of(
        exit(500, "door id=d_main sliding at (3000,4000) width 2000 wall shell").replace(
          "size 2400x900",
          "size 2000x900",
        ),
        EA,
      ),
    ).toEqual([]);
  });

  it("`exitApproachMm: null` turns it off", () => {
    expect(of(exit(500), EA, { ruleset: { exitApproachMm: null } })).toEqual([]);
  });

  it("the row-6 clinic's waiting sofa warns; the defect corpus's clean twin is silent in every profile", () => {
    const clinic = readFileSync(
      join(ROOT, "test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-rerun-row6/6-clinic.arch"),
      "utf8",
    );
    // The 2400x900 L stands 500 mm off the wall's face, its back run 504 mm deep (0.56 x 900): 500 + 900 - 504.
    for (const opts of [{}, A11Y])
      expect(of(clinic, EA, opts).map((d) => d.message)).toEqual([
        expect.stringContaining(
          '"sofa_l" stands 896 mm inside the exterior door into "Waiting / Reception" and leaves 600 mm',
        ),
      ]);
    const twin = readFileSync(join(ROOT, "test/defect-corpus/clearances/exit-approach-blocked.clean.arch"), "utf8");
    for (const profile of [
      undefined,
      "residential-basic",
      "accessibility-advisory",
      "cn-residential-advisory",
      "uk-residential-advisory",
      "us-residential-advisory",
    ])
      expect(of(twin, EA, profile ? { profile } : {}), profile).toEqual([]);
  });
});

// ─── An island's drawn hob is a cooking surface ──────────────────────────────────────────

suite("an island's drawn hob plate is read as its cooking surface", () => {
  // A long island (2400 x 900, aspect 2.67) draws a 621 x 540 hob plate 305 mm from its left end and
  // 72 mm in from its back; mirrored, from its right end. A compact island draws a sink.
  const ISLAND_AT_WINDOW = "furniture id=isl island at (1400,100) size 2400x900";
  const FLOOR = "window id=w_k at (2000,0) width 1200 sill 0 wall shell";
  const ctxOf = (src: string) => buildLintContext(resolvePlan(src, {}).ir!, DEFAULT_RULESET, LINT_RULES);
  const hobsOf = (src: string) =>
    (describePlan(src, { facts: ["clearances"] }) as { clearances?: { hobs: unknown[] } }).clearances!.hobs;
  const shortIsland = (island: string, fridgeX: number): string =>
    kitchen(
      `furniture id=isl island ${island} in r_k\n  furniture id=fr fridge at (${fridgeX},1500) size 600x650 in r_k`,
    );

  it("W_HOB_UNDER_WINDOW: the plate under the window, the island against its wall, warns as the island's hob", () => {
    const ds = of(kitchen(`${ISLAND_AT_WINDOW} in r_k`), HU);
    expect(ds.map((d) => d.message)).toEqual([
      "The island's hob in Kitchen stands under 621 mm of a 1200 mm window: a cooking surface under a window puts its curtain or blind over the flames, and the reach to open it across the burners.",
    ]);
    // Plate x 1705–2326, the window 1400–2600: sliding the island 895 mm would put the plate
    // past the end, and 900 mm is the next step of the plan's 50 mm grid.
    expect(ds[0]!.hints![0]).toContain('"isl" stands under 621 mm of window "w_k"');
    expect(ds[0]!.hints![0]).toContain("slide it 900 mm along the wall past the window's end");
  });

  it("W_HOB_UNDER_WINDOW: the same island with its plate clear of the window is silent", () => {
    // Mirrored, the plate is at x 2874–3495, past the window's end.
    expect(of(kitchen(`${ISLAND_AT_WINDOW} mirror in r_k`), HU)).toEqual([]);
    // Turned 180, the plate is on the room side, 288 mm in from the face: out of the band.
    expect(of(kitchen(`${ISLAND_AT_WINDOW} rotate 180 in r_k`), HU)).toEqual([]);
    // A compact island draws a sink, not a hob.
    expect(of(kitchen("furniture island at (1400,100) size 1400x900 in r_k"), HU)).toEqual([]);
  });

  it("W_HOB_FRIDGE_GAP measures from the plate: a long island's landing keeps a fridge at its end clear", () => {
    // Fridge x 300–900, the island from 1000: 100 mm off the island, 405 mm off its plate.
    const long = kitchen(
      "furniture id=isl island at (1000,1500) size 2400x900 in r_k\n  furniture id=fr fridge at (300,1500) size 600x650 in r_k",
    );
    expect(of(long, HF)).toEqual([]);
    // A 900 x 450 island is too short to keep the landing: its plate stands 54 mm (6%) from its end.
    expect(of(shortIsland("at (1000,1500) size 900x450", 300), HF).map((d) => d.message)).toEqual([
      "The island's hob in Kitchen stands 154 mm from the fridge beside it; a cooking surface needs 305 mm of worktop on each side before a tall unit (151 mm short).",
    ]);
    // Off the island's other end the fridge is clear of the plate; mirrored, the plate is at that end.
    expect(of(shortIsland("at (1000,1500) size 900x450", 2000), HF)).toEqual([]);
    expect(of(shortIsland("at (1000,1500) size 900x450 mirror", 2000), HF)).toHaveLength(1);
    // Turned a quarter, the plate's sides are the island's ends on the plan's y axis.
    const turned = kitchen(
      "furniture id=isl island at (1000,1500) size 450x900 rotate 90 in r_k\n  furniture id=fr fridge at (1000,750) size 650x650 in r_k",
    );
    expect(of(turned, HF)).toHaveLength(1);
  });

  it("against a floor-length window both fire: the island's outline is a low unit, its plate is a hob", () => {
    // The island's outline covers all 1200 mm of the glass, its plate 621 mm: two spans, two defects.
    const under = kitchen(`${ISLAND_AT_WINDOW} in r_k`, FLOOR);
    expect(of(under, HU).map((d) => d.message)).toEqual([
      "The island's hob in Kitchen stands under 621 mm of a 1200 mm window: a cooking surface under a window puts its curtain or blind over the flames, and the reach to open it across the burners.",
    ]);
    const over = of(under, "W_FURNITURE_OVER_WINDOW");
    expect(over.map((d) => d.message)).toEqual([
      "The island in Kitchen stands against 1200 mm of a 1200 mm floor-length window, so the glass is not clear to the floor there.",
    ]);
    // The low unit's slide clears the outline (1200 mm), not just the plate (the hob rule's 900 mm).
    expect(over[0]!.hints![0]).toContain("slide it 1200 mm along the wall past the window's end");
    // Slid only the hob rule's 900 mm, the plate is clear and the outline still stands against 300 mm.
    const slid = kitchen(ISLAND_AT_WINDOW.replace("(1400,100)", "(2300,100)") + " in r_k", FLOOR);
    expect(of(slid, HU)).toEqual([]);
    expect(of(slid, "W_FURNITURE_OVER_WINDOW").map((d) => d.message)).toEqual([
      "The island in Kitchen stands against 300 mm of a 1200 mm floor-length window, so the glass is not clear to the floor there.",
    ]);
    // A 3600 mm island across a 3200 mm floor-length window: the outline covers it all, the plate 621 mm.
    const wide = kitchen(
      "furniture id=isl island at (1400,100) size 3600x900 in r_k",
      "window id=w_k at (3200,0) width 3200 sill 0 wall shell",
    );
    expect(of(wide, "W_FURNITURE_OVER_WINDOW").map((d) => d.message)).toEqual([
      "The island in Kitchen stands against 3200 mm of a 3200 mm floor-length window, so the glass is not clear to the floor there.",
    ]);
    expect(of(wide, HU).map((d) => d.message)).toEqual([
      "The island's hob in Kitchen stands under 621 mm of a 3200 mm window: a cooking surface under a window puts its curtain or blind over the flames, and the reach to open it across the burners.",
    ]);
    // Mirrored, the plate is clear of the glass: the low unit alone.
    const clear = kitchen(`${ISLAND_AT_WINDOW} mirror in r_k`, FLOOR);
    expect(of(clear, HU)).toEqual([]);
    expect(of(clear, "W_FURNITURE_OVER_WINDOW")).toHaveLength(1);
    // A stove's hob is its footprint: under a floor-length window it is the hob rule's alone, as before.
    const stove = kitchen("furniture id=st stove at (1700,100) size 600x600 in r_k", FLOOR);
    expect(of(stove, HU)).toHaveLength(1);
    expect(of(stove, "W_FURNITURE_OVER_WINDOW")).toEqual([]);
  });

  it("the hob facts list the island, every figure read on its plate", () => {
    expect(hobsOf(kitchen(`${ISLAND_AT_WINDOW} in r_k`))).toEqual([
      {
        id: "isl",
        category: "island",
        room: "r_k",
        windows: [
          { window: "w_k", window_width_mm: 1200, covered_mm: 621, across_mm: 128, off_face_mm: 0, under: true },
        ],
        tall_unit_gap: null,
      },
    ]);
    expect(hobsOf(shortIsland("at (1000,1500) size 900x450", 300))).toEqual([
      {
        id: "isl",
        category: "island",
        room: "r_k",
        windows: [],
        tall_unit_gap: { id: "fr", gap_mm: 154, need_mm: 305 },
      },
    ]);
    expect(hobsOf(kitchen("furniture island at (1400,100) size 1400x900 in r_k"))).toEqual([]);
  });

  it("the placement check reads the plate: an island whose plate would stand under a window, a fridge beside a plate", () => {
    const empty = ctxOf(kitchen(""));
    expect(clearancesClear(empty, { x: 1400, y: 100, w: 2400, h: 900 }, "island", 0)).toBe(false);
    expect(clearancesClear(empty, { x: 1400, y: 2000, w: 2400, h: 900 }, "island", 0)).toBe(true);
    const withIsland = ctxOf(kitchen("furniture id=isl island at (1000,1500) size 900x450 in r_k"));
    expect(clearancesClear(withIsland, { x: 300, y: 1500, w: 600, h: 650 }, "fridge", 0)).toBe(false);
    expect(clearancesClear(withIsland, { x: 2000, y: 1500, w: 600, h: 650 }, "fridge", 0)).toBe(true);
    const withFridge = ctxOf(kitchen("furniture id=fr fridge at (300,1500) size 600x650 in r_k"));
    expect(clearancesClear(withFridge, { x: 1000, y: 1500, w: 900, h: 450 }, "island", 0)).toBe(false);
    // A moved island keeps its mirror: its plate is then at the far end, clear of the window.
    const mirrored = ctxOf(kitchen(`${ISLAND_AT_WINDOW} mirror in r_k`));
    const self = mirrored.furniture.find((f) => f.id === "isl")!;
    expect(clearancesClear(mirrored, { x: 1400, y: 100, w: 2400, h: 900 }, "island", 0, self)).toBe(true);
    expect(clearancesClear(mirrored, { x: 1400, y: 100, w: 2400, h: 900 }, "island", 0)).toBe(false);
  });
});
