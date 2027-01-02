/** furniture lint; furniture `in <room>` ownership; furniture `in <room>` ownership is measured by FOOTPRINT, not centre; furniture-vs-wall collision lint; furnitu… */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { lintCodes as codes } from "./helpers/diag.js";
import { describe, expect, it, vi } from "vitest";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import * as expr from "../src/expr.js";
import { buildLintContext } from "../src/lint/context.js";
import { MAX_SLIDES, blocksFrontAt, frontBlockers, pasteFixture, placementClear } from "../src/lint/fixture-paste.js";
import { furnClearance } from "../src/lint/rules/furniture.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { newLintWork } from "../src/lint/work.js";
import { lint, lintWithCoverage, compile, describe as describePlan, applyFixes, finish } from "../src/index.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { cutPlaneLayer, requiresWall } from "../src/fixtures-catalog-facts.js";
import { MAX_CLEARANCE_WALK_ROOMS } from "../src/lint/defining.js";
import { runArch } from "./helpers/cli.js";
import { format } from "../src/format.js";
import { arcBandIntrusion } from "../src/geometry/arc-band.js";
import { arcFromChord } from "../src/geometry/arc.js";

/**
 * Furniture professionalism lint: pieces that overlap each other
 * (`W_FURNITURE_OVERLAP`) and wall-requiring fixtures that float in the middle of a
 * room (`W_FIXTURE_FLOATING`). Advisory, deterministic, over the resolved IR.
 */

const room = (furniture: string) =>
  `plan "P" {
    units mm
    wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    room id=r at (0,0) size 4000x4000 label "Studio"
    ${furniture}
  }`;

describe("furniture lint", () => {
  it("flags two overlapping furniture pieces", () => {
    const c = codes(
      room(`furniture sofa at (300,300) size 2000x900\n    furniture table at (1000,500) size 1000x1000`),
    );
    expect(c).toContain("W_FURNITURE_OVERLAP");
  });

  it("does not flag furniture that merely sits apart", () => {
    const c = codes(room(`furniture sofa at (300,300) size 1500x900\n    furniture table at (2200,300) size 1000x600`));
    expect(c).not.toContain("W_FURNITURE_OVERLAP");
  });

  it("flags a wall-requiring fixture floating in the middle of the room", () => {
    const c = codes(room(`furniture wc at (1800,1800) size 400x700`));
    expect(c).toContain("W_FIXTURE_FLOATING");
  });

  it("does not flag a fixture placed against a wall", () => {
    const c = codes(room(`furniture wc at (100,100) size 400x700`));
    expect(c).not.toContain("W_FIXTURE_FLOATING");
  });

  it("does not flag free-standing furniture (a bed) for floating", () => {
    const c = codes(room(`furniture bed at (1700,1700) size 1500x2000`));
    expect(c).not.toContain("W_FIXTURE_FLOATING");
  });
});

// Two rooms side by side for the `in <room>` ownership checks.
const twoRoom = (furniture: string) =>
  `plan "P" {
    units mm
    wall exterior  thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
    wall partition thickness 100 { (4000,0) (4000,4000) }
    room id=living at (0,0)    size 4000x4000 label "Living"
    room id=bath   at (4000,0) size 4000x4000 label "Bath"
    ${furniture}
  }`;

describe("furniture `in <room>` ownership", () => {
  it("flags a fixture whose centre is outside its declared room", () => {
    const c = lint(twoRoom(`furniture wc at (200,200) size 400x700 in bath`)).map((d) => d.code ?? "");
    expect(c).toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("does not flag a fixture that sits inside its declared room", () => {
    const c = lint(twoRoom(`furniture wc at (4200,200) size 400x700 in bath`)).map((d) => d.code ?? "");
    expect(c).not.toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("errors when `in` names a room that does not exist", () => {
    const { diagnostics } = compile(twoRoom(`furniture wc at (4200,200) size 400x700 in nosuchroom`), {
      noCache: true,
    });
    expect(diagnostics.some((d) => d.code === "E_FURN_ROOM")).toBe(true);
  });

  it("surfaces the owning room in describe() and round-trips through the formatter", () => {
    const src = twoRoom(`furniture wc at (4200,200) size 400x700 in bath`);
    expect(describePlan(src).furniture[0]!.room).toBe("bath");
    expect(format(src)).toContain("size 400x700 in bath");
  });
});

/**
 * `W_FIXTURE_WRONG_ROOM` used to ask only where the fixture's CENTRE was, so a piece
 * could have three quarters of its footprint in three other rooms and still pass by
 * putting its centre 50 mm inside the one it declares. The rule now measures the
 * footprint. A corner is what makes the centre test so weak: crossing both the x and
 * the y edge leaves at most `0.5 × 0.5` of the area inside while the centre stays in.
 */
describe("furniture `in <room>` ownership is measured by FOOTPRINT, not centre", () => {
  const quad = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior  thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
      wall partition thickness 100 { (4000,0) (4000,8000) }
      wall partition thickness 100 { (0,4000) (8000,4000) }
      room id=nw at (0,0)       size 4000x4000 label "NW"
      room id=ne at (4000,0)    size 4000x4000 label "NE"
      room id=sw at (0,4000)    size 4000x4000 label "SW"
      room id=se at (4000,4000) size 4000x4000 label "SE"
      ${furn}
    }`;

  it("flags a bed with 72% of its footprint in three OTHER rooms", () => {
    // 1500×2000 at (3300,3050): centre (4050,4050) is 50 mm inside `se` on both axes,
    // which is exactly what the old centre test rewarded. 800/1500 of its width and
    // 1050/2000 of its height are inside — 28% of the area, so 72% is elsewhere.
    const src = quad(`furniture bed at (3300,3050) size 1500x2000 in se`);
    expect(lint(src).map((d) => d.code)).toContain("W_FIXTURE_WRONG_ROOM");
    // Non-vacuity: the fixture's CENTRE is what the old rule looked at, and it has not
    // moved. A 100×100 piece sharing that exact centre is wholly inside `se` and stays
    // quiet — so the verdict above comes from the footprint and nothing else.
    const sameCentre = quad(`furniture stool at (4000,4000) size 100x100 in se`);
    expect(lint(sameCentre).map((d) => d.code)).not.toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("leaves a bed wholly inside its declared room alone", () => {
    const c = lint(quad(`furniture bed at (4200,4200) size 1500x2000 in se`)).map((d) => d.code);
    expect(c).not.toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("leaves a fixture sitting ON the room boundary alone (the slack)", () => {
    // Corner-anchored at the room rectangle's own edge: the footprint touches the
    // boundary line, which is a wall CENTRELINE, so a piece drawn flush to the room
    // rect legitimately shares it.
    const c = lint(quad(`furniture wc at (4000,4000) size 400x700 in se`)).map((d) => d.code);
    expect(c).not.toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("leaves a `flush` room-anchored fixture alone (the resolver's own placement)", () => {
    const c = lint(quad(`furniture counter in se anchor top-left flush size 600x1200`)).map((d) => d.code);
    expect(c).not.toContain("W_FIXTURE_WRONG_ROOM");
  });
});

describe("furniture-vs-wall collision lint", () => {
  // Two rooms split by a partition at x=4000.
  const split = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior  thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
      wall partition thickness 100 { (4000,0) (4000,4000) }
      room id=a at (0,0)    size 4000x4000 label "A"
      room id=b at (4000,0) size 4000x4000 label "B"
      ${furn}
    }`;

  it("flags furniture drawn straddling a wall", () => {
    // Sofa crosses the x=4000 partition (x 3500→4500).
    const c = codes(split(`furniture sofa at (3500,1000) size 1000x900`));
    expect(c).toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("does not flag furniture flush against the wall face", () => {
    // Counter backs onto the partition's left face (x ends at 3950, the wall face).
    const c = codes(split(`furniture sofa at (2950,1000) size 1000x900`));
    expect(c).not.toContain("W_FURNITURE_WALL_COLLISION");
  });
});

/**
 * The same rule on a wall that is not axis-aligned. `wallIntrusionDepth` used to open
 * with `if (horiz === vert) return 0` — a silent skip that made the whole rule blind to
 * every diagonal wall in the language, so a sofa drawn straight through one linted
 * clean. The measurement is now taken in the WALL's own frame (its direction and its
 * normal), which is exactly the orthogonal arithmetic when the wall happens to be
 * orthogonal.
 */
describe("furniture-vs-wall collision on an ANGLED wall", () => {
  // One 300 mm wall on the 45° diagonal. Its centreline is y = x; its faces are
  // 150 mm either side of it, i.e. 212.13 mm apart measured on a coordinate axis.
  const diagonal = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior thickness 300 { (0,0) (10000,10000) }
      room id=r at (0,0) size 10000x10000 label "R"
      ${furn}
    }`;

  it("flags a piece drawn straight through the wall", () => {
    // 1000×900 centred on (5000,5000) — a point ON the wall's own centreline.
    const c = codes(diagonal(`furniture sofa at (4500,4550) size 1000x900`));
    expect(c).toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("does not flag a piece sitting against the wall's face", () => {
    // Nearest corner is (1000,1215) — 152 mm off the centreline on the wall's normal,
    // i.e. just clear of the 150 mm face. Nothing of the footprint is in the solid.
    const c = codes(diagonal(`furniture sofa at (0,1215) size 1000x900`));
    expect(c).not.toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("does not flag a piece the wall's RUN never reaches", () => {
    // On the line y = x extended, but past the segment's end — the along-wall overlap
    // is what keeps a wall from colliding with furniture it does not run past.
    const c = codes(
      `plan "P" {
        units mm
        wall exterior thickness 300 { (0,0) (3000,3000) }
        room id=r at (0,0) size 10000x10000 label "R"
        furniture sofa at (7500,7550) size 1000x900
      }`,
    );
    expect(c).not.toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("subtracts an opening on the angled wall, so a piece in the doorway is not a collision", () => {
    // Same straddling piece as the first case, but the wall is voided by a 2000 mm
    // door centred exactly where it sits: there is no solid there to penetrate.
    const c = codes(
      `plan "P" {
        units mm
        wall exterior thickness 300 { (0,0) (10000,10000) }
        room id=r at (0,0) size 10000x10000 label "R"
        door at (5000,5000) width 2000 wall exterior hinge left swing in
        furniture sofa at (4500,4550) size 1000x900
      }`,
    );
    expect(c).not.toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("still measures an orthogonal wall exactly as before (the frame is the identity there)", () => {
    // The horizontal/vertical cases above and below this block are the real pin; this
    // one guards the reverse-direction segment, whose frame flips both axes.
    const backwards = `plan "P" {
      units mm
      wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
      wall partition thickness 100 { (4000,4000) (4000,0) }
      room id=a at (0,0)    size 4000x4000 label "A"
      room id=b at (4000,0) size 4000x4000 label "B"
      furniture sofa at (3500,1000) size 1000x900
    }`;
    expect(codes(backwards)).toContain("W_FURNITURE_WALL_COLLISION");
  });
});

/**
 * A CURVED WALL IS MEASURED, NOT SKIPPED — and measured in the coordinates it has.
 *
 * Two wrong answers were available here and both are pinned against. A curved segment
 * carries its CHORD in `a`/`b`, so measuring that flags furniture near a straight line
 * the wall is not on and misses the wall itself; declining outright (what this replaced)
 * is silent on a piece drawn straight through a curved wall, which is the false negative
 * this project ranks worst.
 *
 * The right answer is polar: intersect the piece's radial extent, restricted to the arc's
 * angular sweep, with the band `R ± thickness/2` (`src/geometry/arc-band.ts`). It is
 * closed form — the arc's tessellated band is a drawing artifact whose facet count is a
 * rendering decision, so a measurement that read it would be wrong by construction.
 */
describe("furniture-vs-wall collision measures an ARC in polar coordinates", () => {
  // A drum: two semicircles about (5000,5000) at R 3000, walls 300 thick, so the solid
  // band is exactly [2850, 3150] from the centre. The upper arc runs (8000,5000) →
  // (2000,5000); the CHORD of both is the horizontal line y = 5000, through the middle
  // of the open floor.
  const drum = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior thickness 300 {
        (2000,5000)
        arc (8000,5000) radius 3000
        arc (2000,5000) radius 3000
        close
      }
      room id=r circle at (5000,5000) radius 2850 label "Drum"
      ${furn}
    }`;

  it("flags a piece straddling the curved wall's true band", () => {
    // Centred on (5000,2000) — the top of the circle, dead on the arc's centreline.
    expect(codes(drum(`furniture sofa at (4500,1550) size 1000x900`))).toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("does not flag a piece on the arc's CHORD (the pre-decline false positive)", () => {
    // The chord runs (2000,5000)→(8000,5000); this piece straddles that line and is
    // nowhere near the wall. Measuring the chord would have called it a collision.
    expect(codes(drum(`furniture sofa at (4500,4550) size 1000x900`))).not.toContain("W_FURNITURE_WALL_COLLISION");
  });

  /**
   * The depth is a real measurement, not a boolean dressed up as one — asserted in closed
   * form against numbers derived from the geometry rather than read back off the rule.
   * The band is [2850, 3150] exactly, so every figure below is exact in binary.
   */
  describe("the measured radial depth", () => {
    const upper = arcFromChord({ x: 8000, y: 5000 }, { x: 2000, y: 5000 }, 3000, "ccw", false)!;

    it("solves to the drum's own circle", () => {
      expect(upper.center).toEqual({ x: 5000, y: 5000 });
      expect(upper.r).toBe(3000);
    });

    it("reads the FULL thickness for a piece straddling the whole band", () => {
      // y 1550…2450 spans radii 2550…3486, which swallows [2850, 3150] whole.
      const hit = arcBandIntrusion({ x: 4500, y: 1550, w: 1000, h: 900 }, upper, 300);
      expect(hit?.depth).toBe(300);
    });

    it("reads the shortfall for a piece that only breaks the outer face", () => {
      // y 1000…1900: the nearest point of the rect is 3100 from the centre, 50 mm inside
      // the outer face at 3150. Not the thickness, not a boolean — 50.
      const hit = arcBandIntrusion({ x: 4500, y: 1000, w: 1000, h: 900 }, upper, 300);
      expect(hit?.depth).toBe(50);
    });

    it("reads NOTHING for a piece flush against the outer face", () => {
      // y 1000…1850: the nearest point is exactly 3150 — on the face, not in the solid.
      expect(arcBandIntrusion({ x: 4500, y: 1000, w: 1000, h: 850 }, upper, 300)).toBeNull();
    });

    it("reads nothing on the chord, where the radii are nowhere near the band", () => {
      // The rect contains the centre, so it reaches radii 0…673 — the band starts at 2850.
      expect(arcBandIntrusion({ x: 4500, y: 4550, w: 1000, h: 900 }, upper, 300)).toBeNull();
    });
  });

  /**
   * THE SWEEP IS HONOURED. A quarter-arc from (5000,2000) to (8000,5000) about the same
   * centre covers only the top-RIGHT quadrant of the circle. A piece in the top-LEFT
   * quadrant crosses the same radii — the band is the same distance from the centre all
   * the way round — and is not on this wall at all. The pair is the point: identical
   * geometry, mirrored about the centre, opposite verdicts.
   */
  describe("restricted to the arc's angular sweep", () => {
    const quarter = (furn: string) =>
      `plan "P" {
        units mm
        wall id=bow exterior thickness 300 {
          (5000,2000)
          arc (8000,5000) radius 3000 cw
        }
        ${furn}
      }`;

    it("flags the piece INSIDE the sweep", () => {
      // Centred at 45° round from the top — (7121,2879), on the wall's centreline.
      expect(codes(quarter(`furniture sofa at (6621,2429) size 1000x900`))).toContain("W_FURNITURE_WALL_COLLISION");
    });

    it("does not flag its mirror image OUTSIDE the sweep", () => {
      // (2879,2879) — the same distance from the centre, on the quadrant the wall
      // does not occupy. Its radial extent crosses the band; the wall is not there.
      expect(codes(quarter(`furniture sofa at (2379,2429) size 1000x900`))).not.toContain("W_FURNITURE_WALL_COLLISION");
    });

    it("subtracts an opening hosted on the curve, measured along the ARC", () => {
      // The same flagged piece, with a window centred where it sits. 1600 mm of arc is
      // enough to void the ~1325 mm of run the piece covers; 1200 mm is not, and the
      // sliver of solid left over still counts — the same all-or-nothing rule a straight
      // run applies, on arc length instead of distance along a chord.
      const withWindow = (w: number) =>
        `plan "P" {
          units mm
          wall id=bow exterior thickness 300 {
            (5000,2000)
            arc (8000,5000) radius 3000 cw
          }
          window at (7121,2879) width ${w} wall exterior
          furniture sofa at (6621,2429) size 1000x900
        }`;
      expect(codes(withWindow(1200))).toContain("W_FURNITURE_WALL_COLLISION");
      expect(codes(withWindow(1600))).not.toContain("W_FURNITURE_WALL_COLLISION");
    });
  });
});

describe("doorway-blocked lint", () => {
  const room = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
      room id=r at (0,0) size 4000x4000 label "R"
      door at (1000,4000) width 900 wall exterior hinge left swing in
      window at (3000,0) width 1200 wall exterior
      ${furn}
    }`;

  it("flags furniture parked in the door's clear approach", () => {
    const c = codes(room(`furniture wc at (700,3600) size 700x400`));
    expect(c).toContain("W_DOORWAY_BLOCKED");
  });

  it("leaves a clear doorway alone", () => {
    const c = codes(room(`furniture wc at (3500,3500) size 400x700`));
    expect(c).not.toContain("W_DOORWAY_BLOCKED");
  });
});

describe("room circulation (clear-path) lint", () => {
  it("flags a room whose door reaches only a sealed-off sliver of floor", () => {
    // A full-width barrier seals a thin strip at the door from the open room above.
    // ~22 m² of free floor exists, but the door can reach < 1 m² of it.
    const src = `plan "P" {
      units mm
      wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "R"
      door at (1000,4000) width 900 wall exterior hinge left swing in
      furniture barrier at (0,3600) size 6000x300
    }`;
    expect(codes(src)).toContain("W_ROOM_NO_CLEAR_PATH");
  });

  it("does not flag a normally-furnished room", () => {
    const src = `plan "P" {
      units mm
      wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      room id=r at (0,0) size 6000x4000 label "R"
      door at (1000,4000) width 900 wall exterior hinge left swing in
      furniture sofa at (300,300) size 2000x900
      furniture bed  at (3500,300) size 1500x2000
    }`;
    expect(codes(src)).not.toContain("W_ROOM_NO_CLEAR_PATH");
  });
});

describe("fixture front-clearance lint", () => {
  const kitchen = (furn: string) =>
    `plan "P" {
      units mm
      wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
      room id=k at (0,0) size 4000x4000 label "Kitchen" uses kitchen
      furniture stove at (200,100) size 600x600
      ${furn}
    }`;

  it("flags a free-standing piece parked in the fixture's use-space", () => {
    // Stove front faces south (y 700→1250); the sofa sits right there.
    const c = lint(kitchen(`furniture sofa at (200,800) size 1500x900`)).map((d) => d.code ?? "");
    expect(c).toContain("W_FURN_CLEARANCE");
  });

  it("does not flag furniture clear of the use-space", () => {
    const c = lint(kitchen(`furniture sofa at (200,2000) size 1500x900`)).map((d) => d.code ?? "");
    expect(c).not.toContain("W_FURN_CLEARANCE");
  });

  it("ignores another fixture in front (compact runs are fine)", () => {
    // A counter directly south of the stove is a normal kitchen run, not a blockage.
    const c = lint(kitchen(`furniture counter at (200,800) size 600x600`)).map((d) => d.code ?? "");
    expect(c).not.toContain("W_FURN_CLEARANCE");
  });
});

describe("appliances in front of sinks, basins and WCs (RM9.376)", () => {
  const front = (src: string) => {
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return lint(src).filter((d) => d.code === "W_FURN_CLEARANCE" || d.code === "W_FURN_CLEAR_FRONT");
  };
  const plan = (body: string) => `plan "Front" { units mm
    grid 1
    ${body}
  }`;

  const gridRoom = (pieces: string) => room(pieces).replace("units mm", "units mm\n    grid 1");

  it("ignores rounding noise and 1 mm of sideways overlap between adjacent units", () => {
    const butted = gridRoom(`furniture fridge against r.top offset 400.1
      furniture kitchen_sink against r.top offset 1100.1`);
    const adjacent = (x: number) =>
      gridRoom(`furniture fridge at (100,100) size 600x650
        furniture kitchen_sink at (${x},100) size 800x600`);
    for (const src of [butted, adjacent(699)]) {
      expect(front(src)).toEqual([]);
      expect(codes(src)).not.toContain("W_FURNITURE_OVERLAP");
    }
  });

  it("ignores dust in depth and keeps the reported gap and deficit consistent at 549.5 mm", () => {
    const gap = (offset: number) =>
      gridRoom(`furniture kitchen_sink at (100,100) size 800x600
        furniture fridge against r.left offset ${offset} size 600x650`);
    expect(front(gap(1549.9999995))).toEqual([]);
    const ds = front(gap(1549.5));
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain('needs 550 mm of clear space in front but "fridge" leaves 549 mm (1 mm short)');
    expect(ds[0]!.hints?.[0]).toContain('Move "fridge" 1 mm');
  });

  for (const [kind, appliance, depth] of [
    ["kitchen_sink", "dishwasher", 550],
    ["wc", "washer", 450],
  ] as const) {
    // The face runs from x 1000 to 1400 at y 700 before any transform.
    const fixture = `furniture ${kind} at (1000,100) size 400x600`;
    const other = (gap: number, x = 1000) => `furniture ${appliance} at (${x},${700 + gap}) size 600x600 rotate 180`;
    const pair = (gap: number, x?: number) => plan(`${fixture}\n    ${other(gap, x)}`);
    const warning = (gap: number) => ({
      code: "W_FURN_CLEARANCE",
      severity: "warning",
      message: `Fixture "${kind}" needs ${depth} mm of clear space in front but "${appliance}" leaves ${gap} mm (${depth - gap} mm short).`,
    });

    it(`${kind}: counts a 2 × 1 mm corner but neither edge contact nor overlapping use-spaces alone`, () => {
      expect(front(pair(300))).toMatchObject([warning(300)]);
      expect(front(pair(depth - 1))).toMatchObject([warning(depth - 1)]);
      expect(front(pair(depth))).toEqual([]);
      expect(front(pair(300, 1400))).toEqual([]);
      expect(front(pair(depth - 1, 1399))).toEqual([]);
      expect(front(pair(depth - 1, 1398))).toMatchObject([warning(depth - 1)]);
      expect(front(room(`${fixture}\n    furniture ${appliance} at (1400,100) size 600x600`))).toEqual([]);
      expect(front(pair(600))).toEqual([]); // Both use-spaces reach into the gap.
    });

    it(`${kind}: measures the resolved face after each turn and reflection`, () => {
      for (const turn of [0, 90, 180, 270]) {
        for (const mirror of ["", " mirror x", " mirror y"]) {
          const rotated = (piece: string) =>
            plan(`component pair() {
            ${fixture}
            ${piece}
          }
          place pair() as p at (3000,3000) rotate ${turn}${mirror}`);
          const src = rotated(other(300));
          expect(front(src), src).toMatchObject([warning(300)]);
          expect(front(rotated(other(depth - 1, 1398)))).toMatchObject([warning(depth - 1)]);
          expect(front(rotated(other(300, 1399)))).toEqual([]);
        }
      }
    });

    it(`${kind}: keeps storeys separate and ignores rugs and overheads but still counts a TV`, () => {
      expect(front(plan(`level 1 { ${fixture} }\n    level 2 { ${other(300)} }`))).toEqual([]);
      for (const category of ["rug", "mirror", "wall_cabinet"]) {
        expect(front(plan(`${fixture}\n    furniture ${category} at (1000,800) size 600x100`))).toEqual([]);
      }
      expect(front(plan(`${fixture}\n    furniture tv at (1000,800) size 600x100`))).toMatchObject([
        { code: "W_FURN_CLEARANCE", message: expect.stringContaining('"tv" leaves 100 mm') },
      ]);
    });

    it(`${kind}: selects the closest footprint once and breaks ties independently of source order`, () => {
      const chair = "furniture chair at (800,1000) size 400x400";
      for (const gap of [200, 300, 400]) {
        const pieces = [chair, other(gap, 1200)];
        for (const order of [pieces, [...pieces].reverse()]) {
          const ds = front(plan([fixture, ...order].join("\n    ")));
          expect(ds).toHaveLength(1);
          expect(ds[0]!.message).toContain(gap < 300 ? `"${appliance}" leaves 200 mm` : '"chair" leaves 300 mm');
        }
      }
    });

    it(`${kind}: only a declaration at or above the catalogue depth replaces its check`, () => {
      const warnings = (mm: number) =>
        front(plan(`${fixture} clear front ${mm}\n    ${other(300)}`))
          .map((d) => d.code)
          .sort();
      expect(warnings(100)).toEqual(["W_FURN_CLEARANCE"]);
      expect(warnings(350)).toEqual(["W_FURN_CLEARANCE", "W_FURN_CLEAR_FRONT"]);
      expect(warnings(depth)).toEqual(["W_FURN_CLEAR_FRONT"]);
      expect(warnings(depth + 50)).toEqual(["W_FURN_CLEAR_FRONT"]);
    });
  }

  // The west-facing sink in 2-house starts at x 8350. The fridge crosses 50 mm of its front.
  const fridgePair = (x: number, extra = "") => {
    const src = plan(`furniture kitchen_sink at (8350,800) size 600x800 rotate 90
      furniture fridge at (${x},150) size 700x700
      ${extra}`);
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP" || d.code === "W_FURN_CLEARANCE");
  };

  it("reports a collision once and still checks other obstructions at the same sink", () => {
    const overlap = { code: "W_FURNITURE_OVERLAP", message: 'Furniture "fridge" overlaps "kitchen_sink".' };
    expect(fridgePair(8250)).toMatchObject([overlap]);
    expect(fridgePair(8250, "furniture washer at (7550,1000) size 600x600")).toMatchObject([
      overlap,
      { code: "W_FURN_CLEARANCE", message: expect.stringContaining('"washer" leaves 200 mm') },
    ]);
  });

  it("reports the clearance when the fridge moves off the sink but leaves only 100 mm", () => {
    expect(fridgePair(7550)).toMatchObject([
      {
        code: "W_FURN_CLEARANCE",
        message:
          'Fixture "kitchen_sink" needs 550 mm of clear space in front but "fridge" leaves 100 mm (450 mm short).',
      },
    ]);
  });

  it("classifies every wall-backed body in the catalogue as an appliance or an exemption", () => {
    const appliances: string[] = [];
    const exempt: string[] = [];
    for (const category of CATALOG_CATEGORIES) {
      if (!requiresWall(category) || cutPlaneLayer(category) !== "body") continue;
      // 350 mm: inside the catalogue depth, but room for a person (RM9.438).
      const ds = front(
        plan(`furniture kitchen_sink at (1000,100) size 800x600
        furniture ${category} at (1000,1050) size 600x600 rotate 180`),
      );
      (ds.length ? appliances : exempt).push(category);
    }
    expect(appliances.sort()).toEqual([
      "cooktop",
      "dishwasher",
      "dryer",
      "fridge",
      "hob",
      "refrigerator",
      "stove",
      "washer",
      "washing_machine",
    ]);
    expect(exempt.sort()).toEqual([
      "basin",
      "bath",
      "bathtub",
      "bidet",
      "boiler",
      "counter",
      "kitchen_sink",
      "laundry_sink",
      "laundry_tub",
      "lavatory",
      "shower",
      "sink",
      "squat_toilet",
      "squat_wc",
      "toilet",
      "tub",
      "urinal",
      "water_heater",
      "wc",
      "worktop",
    ]);
  });

  it("uses the fixture's catalogue depth for wall-backed appliances and their aliases", () => {
    for (const [kind, blocker, depth] of [
      ["sink", "washing_machine", 550],
      ["basin", "fridge", 450],
      ["lavatory", "refrigerator", 450],
      ["toilet", "dryer", 450],
      ["basin", "stove", 450],
      ["sink", "hob", 550],
      ["wc", "cooktop", 450],
    ] as const) {
      const ds = front(
        plan(`furniture ${kind} at (1000,100) size 400x600
        furniture ${blocker} at (1000,1000) size 600x600`),
      );
      expect(ds).toHaveLength(1);
      expect(ds[0]!.message).toContain(`needs ${depth} mm of clear space in front but "${blocker}" leaves 300 mm`);
    }
  });

  it("keeps compact kitchen runs and neighbouring sanitary fixtures exempt", () => {
    for (const [kind, neighbour] of [
      ["sink", "counter"],
      ["kitchen_sink", "worktop"],
      ["sink", "upper_cabinet"],
      ["lavatory", "shower"],
      ["toilet", "basin"],
      ["basin", "wc"],
      ["basin", "urinal"],
      ["stove", "dishwasher"],
    ] as const) {
      const src = plan(`furniture ${kind} at (1000,100) size 400x600
        furniture ${neighbour} at (1000,1050) size 600x600 rotate 180`);
      expect(front(src), src).toEqual([]);
    }
  });

  it("keeps the existing overlap tolerance for a free-standing chair", () => {
    const withChair = (x: number) =>
      plan(`furniture sink at (1000,100) size 800x600
        furniture chair at (${x},1000) size 400x400`);
    expect(front(withChair(1799))).toEqual([]);
    expect(front(withChair(1798))).toMatchObject([{ code: "W_FURN_CLEARANCE" }]);
    const collision = plan(`furniture kitchen_sink at (100,100) size 800x600
      furniture chair at (100,600) size 400x400`);
    expect(codes(collision)).toContain("W_FURNITURE_OVERLAP");
    expect(front(collision)).toEqual([]);
  });

  it("keeps a sink drawn into a compact island part of one footprint", () => {
    expect(front(room("furniture island at (1000,1000) size 1200x900"))).toEqual([]);
  });

  it("finds a stove between two worktops when the single stove anchors are blocked", () => {
    const src = readFileSync("eval/goldens/compact-studio.arch", "utf8");
    const before = lint(src);
    const missing = before.find((d) => d.code === "W_ROOM_MISSING_DEFINING");
    const run = [...(missing?.hints?.[0] ?? "").matchAll(/`(furniture (\w+) [^`]+)`/g)];
    expect(run.map((m) => m[2])).toEqual(["counter", "stove", "counter"]);
    const pasted = `${src.slice(0, src.lastIndexOf("}"))}${run.map((m) => m[1]).join("\n")}\n}`;
    expect(front(pasted)).toEqual([]);
    expect(lint(pasted).map((d) => d.message)).toEqual(before.filter((d) => d !== missing).map((d) => d.message));
  });

  it("explains an unverified stove run without pointing to a missing hint-budget note", () => {
    const src = readFileSync("eval/goldens/compact-studio.arch", "utf8");
    // The first verification charges the walk for both the original plan and the proposed run.
    const rooms = Array.from(
      { length: Math.floor(MAX_CLEARANCE_WALK_ROOMS / 2) + 1 },
      (_, i) =>
        `room id=extra_${i} at (${5500 + (i % 6) * 1000},${Math.floor(i / 6) * 1000}) size 1000x1000 label "Storage" uses storage`,
    );
    const { diagnostics, coverage } = lintWithCoverage(`${src.slice(0, src.lastIndexOf("}"))}${rooms.join("\n")}\n}`);
    const hint = diagnostics.find((d) => d.code === "W_ROOM_MISSING_DEFINING")?.hints?.[0];
    expect(hint).toContain("limit for checking stove placements between worktops");
    expect(hint).not.toContain("hint-budget");
    expect(coverage!.families.flatMap((f) => f.skipped ?? []).map((s) => s.reason)).not.toContain("hint-budget");
  });

  it("offers a basin clear of the washer and keeps authored pieces in place", () => {
    const src = `plan "Hand basin" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,1550) (0,1550) close }
  room id=r at (0,0) size 4000x1550 label "Bathroom" uses bath
  furniture id=pan wc against r.bottom offset 900
  furniture washer against r.bottom offset 2000
  furniture shower in r anchor bottom-right flush size 900x900
}`;
    // The top-centre candidate would leave only 300 mm in front of the basin.
    const blocked = `${src.slice(0, -1)}  furniture basin in r anchor top flush size 600x450\n}`;
    expect(front(blocked)).toMatchObject([{ code: "W_FURN_CLEARANCE" }]);
    const hints = lint(src).find((d) => d.code === "W_ROOM_MISSING_DEFINING")?.hints;
    const paste = /`(furniture basin [^`]+)`/.exec(hints?.join(" ") ?? "")?.[1];
    expect(paste).toBeDefined();
    expect(front(`${src.slice(0, -1)}  ${paste}\n}`)).toEqual([]);
    expect(finish(src, { only: "furnish" }).source).toBe(src);
  });

  it("rechecks a furnished bathroom with both a WC and a basin", () => {
    const empty = room("door on shell at 2000 width 800 swing in")
      .replace("wall exterior", "wall id=shell exterior")
      .replace('label "Studio"', 'label "Bathroom" uses bath');
    const { source } = finish(empty, { only: "furnish" });
    expect(source).toContain("furniture wc ");
    expect(source).toContain("furniture basin ");
    expect(front(source)).toEqual([]);
  });
});

describe("sanitary fixtures and worktops nobody can get past (RM9.438)", () => {
  const front = (src: string, ruleset = {}) => {
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return lint(src, { ruleset }).filter((d) => d.code === "W_FURN_CLEARANCE");
  };
  const plan = (body: string) => `plan "Front" { units mm
    grid 1
    ${body}
  }`;
  // The face of each measured fixture runs from x 1000 to 1400 at y 700; its middle is x 1200.
  const sink = "furniture kitchen_sink at (1000,100) size 400x600";
  const basin = "furniture basin at (1000,100) size 400x600";
  const wc = "furniture wc at (1000,100) size 400x600";
  const at = (kind: string, x: number, gap: number) =>
    `furniture ${kind} at (${x},${700 + gap}) size 600x600 rotate 180`;

  it("reports every fixed piece, by any of its names, and nothing that may hang on the wall", () => {
    const fires: string[] = [];
    const quiet: string[] = [];
    for (const category of CATALOG_CATEGORIES) {
      if (!requiresWall(category) || cutPlaneLayer(category) !== "body") continue;
      (front(plan(`${sink}\n    ${at(category, 1000, 300)}`)).length > 0 ? fires : quiet).push(category);
    }
    expect(quiet.sort()).toEqual(["boiler", "water_heater"]);
    expect(fires).toEqual(
      expect.arrayContaining(["counter", "worktop", "toilet", "lavatory", "bath", "tub", "laundry_tub", "urinal"]),
    );
  });

  it("keeps the catalogue depth in the message and leaves cabinets and overheads as they were", () => {
    expect(front(plan(`${sink}\n    ${at("counter", 1000, 0)}`))).toMatchObject([
      {
        severity: "warning",
        message:
          'Fixture "kitchen_sink" needs 550 mm of clear space in front but "counter" leaves 0 mm (550 mm short).',
      },
    ]);
    // A tall cabinet is free-standing to the catalogue: it counts at any depth, as before.
    expect(front(plan(`${sink}\n    ${at("tall_cabinet", 1000, 400)}`))).toHaveLength(1);
    expect(front(plan(`${sink}\n    ${at("wall_cabinet", 1000, 0)}`))).toEqual([]);
  });

  it("starts below a body's depth, exactly", () => {
    for (const f of [sink, basin, wc]) {
      expect(front(plan(`${f}\n    ${at("shower", 1000, 329)}`))).toHaveLength(1);
      expect(front(plan(`${f}\n    ${at("shower", 1000, 330)}`))).toEqual([]);
    }
    const near = plan(`${basin}\n    ${at("shower", 1000, 200)}`);
    expect(front(near, { frontBodyDepthMm: 200 })).toEqual([]);
    expect(front(near, { frontBodyDepthMm: null })).toEqual([]);
    // The appliances keep the full depth whatever this number is.
    expect(front(plan(`${basin}\n    ${at("washer", 1000, 400)}`), { frontBodyDepthMm: null })).toHaveLength(1);
  });

  it("counts the pan's centreline itself at a WC, and only past the middle at a sink or basin", () => {
    // The edge on the middle, one mm past it and one mm short of it, from each side.
    const hits = (f: string) =>
      [1199, 1200, 1201, 599, 600, 601].map((x) => front(plan(`${f}\n    ${at("urinal", x, 100)}`)).length);
    expect(hits(wc)).toEqual([1, 1, 0, 0, 1, 1]);
    expect(hits(wc.replace("wc", "squat_wc"))).toEqual([1, 1, 0, 0, 1, 1]);
    expect(hits(basin)).toEqual([1, 0, 0, 0, 0, 1]);
    expect(hits(sink)).toEqual([1, 0, 0, 0, 0, 1]);
  });

  it("reads the same after every turn and reflection", () => {
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x", " mirror y"]) {
        const placed = (f: string, other: string) =>
          plan(`component pair() {
            ${f}
            ${other}
          }
          place pair() as p at (3000,3000) rotate ${turn}${mirror}`);
        const label = `${turn}${mirror}`;
        expect(front(placed(basin, at("shower", 1000, 300))), label).toHaveLength(1);
        expect(front(placed(wc, at("urinal", 1200, 150))), label).toHaveLength(1);
        expect(front(placed(basin, at("urinal", 1200, 150))), label).toEqual([]);
        expect(front(placed(wc, at("shower", 1000, 330))), label).toEqual([]);
      }
  });

  it("does not look through a wall, and keeps storeys apart", () => {
    const across = (wall: string) => plan(`${wall}\n    ${wc}\n    ${at("shower", 1000, 300)}`);
    // An open run, not closed into a room, still stands between the two.
    expect(front(across("wall id=w partition thickness 100 { (800,850) (1600,850) }"))).toEqual([]);
    // One that stops short of the middle does not.
    expect(front(across("wall id=w partition thickness 100 { (800,850) (1100,850) }"))).toHaveLength(1);
    // One behind the shower is not between them.
    expect(front(across("wall id=w partition thickness 100 { (800,1650) (1600,1650) }"))).toHaveLength(1);
    // A curved one in the strip is not measured: no warning, and the coverage says so.
    const curved = across("wall id=w partition thickness 100 { (800,850) arc (1600,850) radius 2000 }");
    expect(front(curved)).toEqual([]);
    expect(JSON.stringify(lintWithCoverage(curved).coverage)).toContain('"curved-front-wall"');
    expect(JSON.stringify(lintWithCoverage(across("")).coverage)).not.toContain('"curved-front-wall"');
    // A doorway in the wall leaves the two in separate spaces all the same.
    expect(
      front(across("wall id=w partition thickness 100 { (400,850) (2000,850) }\n    door id=d on w at 800 width 800")),
    ).toEqual([]);
    expect(front(plan(`level 1 { ${wc} }\n    level 2 { ${at("basin", 1000, 100)} }`))).toEqual([]);
  });

  it("leaves a run never turned to its wall to W_FIXTURE_BACK_TO_ROOM", () => {
    const run = (turn: string) =>
      room(`furniture kitchen_sink at (100,100) size 600x600
      furniture counter at (100,800) size 600x600${turn}`);
    expect(front(run(""))).toEqual([]);
    expect(codes(run(""))).toContain("W_FIXTURE_BACK_TO_ROOM");
    // Turned to the wall, the worktop leaves the corner sink no front.
    expect(front(run(" rotate 270"))).toMatchObject([{ message: expect.stringContaining('"counter" leaves 100 mm') }]);
  });

  it("says nothing of a basin that is itself turned the wrong way", () => {
    const pair = (turn: string) =>
      room(`furniture basin at (100,1200) size 450x600${turn}
      furniture shower at (100,1900) size 900x900`);
    expect(front(pair(""))).toEqual([]);
    expect(codes(pair(""))).toContain("W_FIXTURE_BACK_TO_ROOM");
    expect(front(pair(" rotate 270"))).toEqual([]);
    // At no wall, or with its back on one, the turn is the author's and the front is measured.
    expect(front(pair("").replace("(100,1200)", "(1000,1200)").replace("(100,1900)", "(1000,1900)"))).toHaveLength(1);
  });

  it("reads units that touch as one obstruction", () => {
    const pair = (f: string, gapBetween: number, second = 200) =>
      front(
        plan(`${f}
      furniture counter id=a at (600,900) size 600x600 rotate 180
      furniture counter id=b at (${1200 + gapBetween},${700 + second}) size 600x600 rotate 180`),
      );
    expect(pair(sink, 0)).toMatchObject([{ message: expect.stringContaining('"counter" leaves 200 mm') }]);
    expect(pair(basin, 1)).toHaveLength(1);
    expect(pair(sink, 2)).toEqual([]); // a gap at the middle: each still stands to one side
    expect(pair(sink, 0, 330)).toEqual([]); // the second leaves a body's depth
    // Two that touch away from the middle do not reach it.
    expect(
      front(
        plan(`${sink}
      furniture counter at (0,900) size 600x600 rotate 180
      furniture counter at (600,900) size 600x600 rotate 180`),
      ),
    ).toEqual([]);
  });

  it("refuses a suggested position that closes a front with what already stands there", () => {
    const clear = (body: string) => {
      const { ir } = resolvePlan(plan(body));
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
      return placementClear(ctx, { x: 1200, y: 900, w: 600, h: 600 }, "counter", 180);
    };
    expect(clear(sink)).toBe(true);
    expect(clear(`${sink}\n    furniture counter at (600,900) size 600x600 rotate 180`)).toBe(false);
    // Proposed the other way round, the sink reads the two worktops the same.
    const { ir } = resolvePlan(
      plan(`furniture counter at (600,900) size 600x600 rotate 180
      furniture counter at (1200,900) size 600x600 rotate 180`),
    );
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, []);
    expect(placementClear(ctx, { x: 1000, y: 100, w: 400, h: 600 }, "kitchen_sink", 0)).toBe(false);
  });

  it("judges a proposed piece as the finished plan would, whatever stands there and whichever moves", () => {
    // A fixed sequence: spans on a 1 mm lattice round the middle, x 1200, so seams and tolerances occur.
    let seed = 7;
    const next = (n: number) => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const spots = [-601, -600, -599, -300, -2, -1, 0, 1, 2, 300, 599, 600, 601];
    const seen = { clear: 0, refused: 0 };
    for (let t = 0; t < 400; t++) {
      const piece = () => ({
        x: 1200 + spots[next(spots.length)]!,
        w: [1, 300, 600][next(3)]!,
        y: 750 + next(4) * 100,
      });
      const standing = Array.from({ length: next(5) }, piece);
      const moved = piece();
      const fixture = next(2) === 0 ? wc : sink;
      const put = (p: ReturnType<typeof piece>) => `furniture counter at (${p.x},${p.y}) size ${p.w}x600 rotate 180`;
      const { ir } = resolvePlan(plan([fixture, ...standing.map(put), put(moved)].join("\n")));
      const all = buildLintContext(ir!, DEFAULT_RULESET, []);
      const self = all.furniture.at(-1)!;
      // Read below placementClear, which refuses worktops that overlap one another first.
      const [front] = all.furniture;
      const clear = 450;
      const blocks = frontBlockers(all, front!, clear, all.furniture.slice(1)).includes(self);
      expect(blocksFrontAt(all, front!, clear, self, self), JSON.stringify({ standing, moved, fixture })).toBe(blocks);
      seen[blocks ? "refused" : "clear"]++;
    }
    expect(Math.min(seen.clear, seen.refused)).toBeGreaterThan(50);
  });

  it("measures a front once, however many positions are then tried", () => {
    // Fronts that all face the same worktop, and a shower tried 100 mm ahead of them, off the middle.
    const reads = (fronts: number, tries: number): number => {
      const src = plan(`${Array.from({ length: fronts }, () => sink).join("\n")}
        furniture counter at (600,900) size 500x600 rotate 180`);
      const ctx = buildLintContext(resolvePlan(src).ir!, DEFAULT_RULESET, []);
      let count = 0;
      for (const f of ctx.furniture) {
        const at = f.at;
        Object.defineProperty(f, "at", {
          get: () => {
            count++;
            return at;
          },
        });
      }
      for (let i = 0; i < tries; i++)
        expect(placementClear(ctx, { x: 1201, y: 800, w: 300 + i, h: 300 }, "shower", 0)).toBe(true);
      return count;
    };
    // Each further try costs the same, and that cost follows the fronts.
    const more = (fronts: number) => reads(fronts, 20) - reads(fronts, 10);
    expect(reads(20, 30) - reads(20, 20)).toBe(more(20));
    expect(more(40)).toBeLessThanOrEqual(2 * more(20));
    // The first try of all measures each front against each piece once.
    expect(reads(20, 1)).toBeLessThanOrEqual(8 * 21 * 21);
  });

  it("measures a counted number of slid positions in one run, and starts again in the next", () => {
    // Rooms ringed by basins that face the walls: every place for a bath or shower blocks one.
    const D = 6000;
    const rooms = (n: number) => {
      const out: string[] = [];
      const pieces: string[] = [];
      for (let i = 0; i < n; i++) {
        const X = i * D;
        out.push(`room id=b${i} at (${X},0) size ${D}x${D} label "Bath ${i}" uses bath`);
        const put = (x: number, y: number, size: string, turn: number) =>
          pieces.push(`furniture basin at (${X + x},${y}) size ${size} rotate ${turn}`);
        for (let o = 1800; o <= 3900; o += 300) {
          put(1000, o, "450x300", 90);
          put(D - 1450, o, "450x300", 270);
        }
        for (let o = 100; o <= 5500; o += 300) {
          put(o, 1000, "300x450", 180);
          put(o, D - 1450, "300x450", 0);
        }
      }
      return `plan "Ring" { units mm\n${out.join("\n")}\nwalls from rooms exterior 200 partition 100\n${pieces.join("\n")}\n}`;
    };
    const slides = (src: string) => {
      const { ir } = resolvePlan(src);
      const skips: string[] = [];
      const work = newLintWork();
      const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES, undefined, (reason) => skips.push(reason), work);
      let passes = 0;
      // One read of the storey's openings per placement measured, and nothing else reads them here.
      const openings = ctx.openings;
      Object.defineProperty(ctx, "openings", {
        enumerable: true,
        get: () => {
          passes++;
          return openings;
        },
      });
      const failures = ctx.rooms.map((r) => pasteFixture(ctx, r, "shower", 900, 900));
      return { passes, failures, skips };
    };
    const one = slides(rooms(1));
    expect(one.failures).toEqual([{ failure: "no-room" }]);
    const many = slides(rooms(12));
    expect(many.failures.at(-1)).toEqual({ failure: "unverified" });
    expect(many.skips).toEqual(["hint-budget"]);
    // The anchored positions are a fixed number per room; the slides past them are capped.
    expect(many.passes).toBeLessThanOrEqual(12 * 24 + MAX_SLIDES);
    // The count belongs to the run: a second one says exactly what the first did.
    const src = rooms(4);
    expect(JSON.stringify(lintWithCoverage(src).coverage)).toContain('"hint-budget"');
    expect(lintWithCoverage(src)).toEqual(lintWithCoverage(src));
    expect(
      lint(rooms(1))
        .flatMap((d) => d.hints ?? [])
        .join("\n"),
    ).not.toContain("hint-budget");
  });

  it("walks the walls once per piece, however many pieces crowd one front", () => {
    // Every WC has every shower 200 mm ahead, so each of the n² pairs reaches the wall question.
    const reads = (n: number, m: number, blocker = "shower"): number => {
      let count = 0;
      const wallSegs = Array.from({ length: m }, (_, i) => ({
        a: { x: 5000 + i, y: 0 },
        b: { x: 5000 + i, y: 1000 },
        thickness: 1,
        get arc() {
          count++;
          return undefined;
        },
      }));
      const piece = (category: string, y: number) => ({
        id: category,
        category,
        at: { x: 0, y },
        size: { w: 400, h: 600 },
      });
      const furniture = Array.from({ length: n }, () => [piece("wc", 0), piece(blocker, 800)]).flat();
      const rules = { frontBodyDepthMm: 330, fixtureWallTolMm: 300, frontClearanceByCategoryMm: {} };
      const storey = { furniture, columns: [], wallSegs, rules, ir: { walls: [] }, building: {}, at: () => ({}) };
      const ds = furnClearance.check(storey as never);
      expect(ds).toHaveLength(n);
      return count;
    };
    const one = reads(10, 10);
    expect(one).toBeGreaterThan(0);
    expect(reads(20, 10)).toBe(2 * one);
    expect(reads(20, 20)).toBe(4 * one);
    // A worktop has a back, so its own edges are read as well: once each, too.
    const counters = reads(10, 10, "counter");
    expect(reads(20, 10, "counter")).toBe(2 * counters);
    expect(reads(20, 20, "counter")).toBe(4 * counters);
  });

  it("is silent once the hint's move is made", () => {
    const [d] = front(plan(`${basin}\n    ${at("wc", 1000, 200)}`));
    const by = Number(/Move "wc" (\d+) mm/.exec(d!.hints![0]!)![1]);
    expect(by).toBe(250);
    expect(front(plan(`${basin}\n    ${at("wc", 1000, 200 + by)}`))).toEqual([]);
  });

  it("names the nearest piece, and leaves a collision to its own warning", () => {
    const pair = plan(`${basin}\n    ${at("shower", 1000, 200)}\n    furniture chair at (1000,800) size 400x90`);
    expect(front(pair)).toMatchObject([{ message: expect.stringContaining('"chair" leaves 100 mm') }]);
    const through = plan(`${basin}\n    ${at("shower", 1000, -50)}`);
    expect(codes(through)).toContain("W_FURNITURE_OVERLAP");
    expect(front(through)).toEqual([]);
  });

  it("stays quiet on the compact layouts of the examples and reports none of the shipped plans", () => {
    const edited = ["cafe-bakery", "city-apartment", "courtyard-home", "renovation"].map((f) => `showcase/${f}`);
    const compact = ["showcase/library-pavilion", "showcase/studio-office"];
    for (const f of [...compact, ...edited, "garden-loft", "tiny-house", "two-storey"])
      expect(front(readFileSync(`examples/${f}.arch`, "utf8")), f).toEqual([]);
  }, 60000);

  it("moves a suggested shower along its wall instead of putting it in front of the basin", () => {
    const src = readFileSync("test/recovery-corpus/two-storey.arch", "utf8");
    const before = lint(src);
    const hint = before.find((d) => d.code === "W_ROOM_MISSING_DEFINING" && d.message.includes('"Bath"'))!.hints![0]!;
    const stmt = /`(furniture shower [^`]+)`/.exec(hint)![1]!;
    expect(stmt).toContain("against bath.right offset");
    const line = "    furniture basin in bath anchor bottom-right flush size 600x450";
    expect(src).toContain(line);
    const pasted = src.replace(line, `${line}\n    ${stmt}`);
    expect(compile(pasted).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const known = before.map((d) => d.message);
    expect(lint(pasted).filter((d) => !known.includes(d.message))).toEqual([]);
    // The anchored position it replaces does block the basin.
    const old = src.replace(line, `${line}\n    furniture shower in bath anchor right flush size 900x900`);
    expect(front(old)).toMatchObject([{ message: expect.stringContaining('"shower" leaves 200 mm') }]);
  });
});

describe("W_UNKNOWN_FURNITURE offers the nearest kind as a fix (U.3)", () => {
  const FIXTURE = "test/silent-accepts/unknown-furniture.arch";
  const unknown = (src: string) =>
    compile(src, { noCache: true }).diagnostics.filter((d) => d.code === "W_UNKNOWN_FURNITURE");

  // The fix rewrites the kind word alone (AF2; it re-printed the whole statement), so even a
  // statement not written canonically (`(500,500)`) keeps every other byte.
  it("rewrites only the kind word, and never auto-applies it", () => {
    const src = room(`furniture grand_pianno at (500,500) size 1500x1500
    furniture WC at (3000, 500) size 400x700`);
    const fixes = unknown(src).map((d) =>
      d.fixes!.map((f) => ({
        a: f.applicability,
        edits: f.edits.map((e) => [src.slice(e.span.start, e.span.end), e.newText]),
      })),
    );
    expect(fixes).toEqual([
      [
        {
          a: "maybe-incorrect",
          edits: [["grand_pianno", "grand_piano"]],
        },
      ],
      [
        {
          a: "maybe-incorrect",
          edits: [["WC", "wc"]],
        },
      ],
    ]);
  });

  it("applied at the maybe-incorrect tier (the --unsafe path) it compiles clean of the warning", () => {
    const src = room(`furniture grand_pianno at (500, 500) size 1500x1500
    furniture WC at (3000, 3000) size 400x700`);
    const suggestions = unknown(src).flatMap((d) => d.fixes ?? []);
    expect(applyFixes(src, suggestions).applied).toEqual([]);
    const out = applyFixes(src, suggestions, { maxApplicability: "maybe-incorrect" });
    expect(out.applied).toHaveLength(2);
    const after = compile(out.output, { noCache: true });
    expect(after.diagnostics.filter((d) => d.severity === "error" || d.code === "W_UNKNOWN_FURNITURE")).toEqual([]);
  });

  // A looped piece builds its fix once for its shared parse node (charged to the step meter),
  // not once per iteration (#848 review round 2).
  it("a looped piece shares one fix across its iterations", () => {
    const src = room(`for i in 0..3 {
      furniture grand_pianno at (500 + i * 100, 500) size 300x300
    }`);
    const ds = unknown(src);
    expect(ds).toHaveLength(3);
    expect(ds[1]!.fixes).toBe(ds[0]!.fixes);
    expect(ds[2]!.fixes).toBe(ds[0]!.fixes);
  });

  it("plain `arch fix` leaves the piece alone; `--unsafe` writes the kind", async () => {
    const plain = JSON.parse((await runArch(["fix", FIXTURE, "--dry-run", "--json"])).stdout) as {
      applied: unknown[];
      unresolved: string[];
    };
    expect(plain.applied).toEqual([]);
    expect(plain.unresolved).toContain("W_UNKNOWN_FURNITURE");
    const unsafe = JSON.parse((await runArch(["fix", FIXTURE, "--dry-run", "--unsafe", "--json"])).stdout) as {
      diff: string;
    };
    // Only the kind word is rewritten: the fixture's `(500,500)` keeps its bytes (AF2).
    expect(unsafe.diff).toContain("+  furniture grand_piano at (500,500) size 1500x1500 in main");
    expect(unsafe.diff).toContain("+  furniture wc at (3000,500) size 400x700 in main");
  }, 60000);

  it("`arch validate --strict --json` carries the fix (U.3 gate)", async () => {
    const r = await runArch(["validate", FIXTURE, "--strict", "--json"]);
    const j = JSON.parse(r.stdout) as { diagnostics: { code: string; fixes?: { edits: { newText: string }[] }[] }[] };
    const texts = j.diagnostics
      .filter((d) => d.code === "W_UNKNOWN_FURNITURE")
      .map((d) => d.fixes?.[0]?.edits[0]?.newText);
    expect(texts).toEqual(["grand_piano", "wc"]);
  }, 60000);
});

describe("bounded fixture searches (RM9.449)", () => {
  // Count real footprint reads inside the rule, excluding resolution and unrelated pair warnings.
  function measured(name: string, source: string) {
    const { ir } = resolvePlan(source);
    expect(ir).toBeDefined();
    const ctx = buildLintContext(ir!, DEFAULT_RULESET, LINT_RULES);
    let reads = 0;
    for (const f of ctx.furniture) {
      const at = f.at;
      Object.defineProperty(f, "at", {
        get() {
          reads++;
          return at;
        },
      });
    }
    // Observe the real rule-local meter. The advice pass starts where detection
    // left off, so its final count already includes detection.
    const meter = vi.spyOn(expr, "withStepMeter");
    try {
      const run = countAnalysisSteps(() => LINT_RULES.find((r) => r.name === name)!.check(ctx));
      expect(run.steps).toBe(0); // reroll()'s separate analysis tally
      const last = meter.mock.results.at(-1);
      if (last?.type !== "return") throw new Error("Missing fixture step meter");
      const steps = Math.min(last.value.used, expr.MAX_EVAL_STEPS);
      return { reads, findings: run.value, steps, exhausted: "signal" in last.value };
    } finally {
      meter.mockRestore();
    }
  }

  const sides = (n: number, spacing: number) =>
    measured(
      "wc-side-clearance",
      `plan "Pans" { units mm
        for i in 0..${n} { furniture wc at (i * ${spacing},100) size 400x700 }
      }`,
    );

  it("reads only local footprints on a sparse storey", () => {
    const small = sides(100, 1500);
    const large = sides(200, 1500);
    expect(small.findings).toEqual([]);
    expect(large.findings).toEqual([]);
    expect(small.reads).toBeGreaterThan(0);
    expect(large.reads).toBeLessThanOrEqual(2 * small.reads);
    expect(large.reads).toBeLessThan(200 * 10);
  });

  it("keeps source order on ties and looks beyond the nominal strip on the opposite side", () => {
    const pan = (y: number) => `furniture toilet at (300,${y}) size 700x400 rotate 90 mirror`;
    const pieces = `furniture bin id=first at (750,700) size 100x200
      furniture bin id=second at (350,700) size 100x200`;
    const src = (gap: number) => `plan "Sides" { units mm
      level 1 {
        ${pan(1000)}
        ${pieces}
        furniture bin id=far at (450,${1400 + gap}) size 100x200
      }
      level 2 { ${pan(1000)} }
    }`;
    const warnings = (gap: number) => lint(src(gap)).filter((d) => d.code === "W_WC_SIDE_CLEARANCE");
    expect(warnings(299)).toMatchObject([{ level: 1, hints: [expect.stringContaining('from "first" to "far"')] }]);
    expect(warnings(300)[0]?.hints?.[0]).toContain("slide it 100 mm");
    expect(lint(src(300).replaceAll(pan(1000), pan(1100))).filter((d) => d.code === "W_WC_SIDE_CLEARANCE")).toEqual([]);
  });

  // As in #2182, all the showers hit an open partition. Each extra obstacle contributes
  // two offsets. Every offset used to run a full placement check even after one passed.
  const offsets = (n: number, offset: number) => `plan "Offsets" { units mm
    wall id=w exterior thickness 200 { (0,0) (60000,0) }
    wall id=stub partition thickness 100 { (55000,0) (55000,600) }
    room id=r at (0,0) size 60000x3000 label "R"
    for i in 0..${n} { furniture wc at (1000,600) size 48000x450 rotate 180 in r }
    for i in 0..${n} { furniture shower at (1200 + i * 240,100) size 20x300 in r }
    for i in 0..${n} { furniture shower against wall w offset ${offset} size 200x300 in r }
  }`;

  it("stops at the first clear offset in distance order, lower first on a tie", () => {
    const collisions = (n: number) => measured("furniture-wall-collision", offsets(n, 55000));
    const small = collisions(20);
    const large = collisions(40);
    expect(small.findings).toHaveLength(20);
    expect(large.findings).toHaveLength(40);
    for (const d of large.findings) expect(d.hints?.[0]).toContain("`offset 54800` clears it");
    expect(small.reads).toBeGreaterThan(0);
    expect(large.reads).toBeLessThanOrEqual(4 * small.reads);
    expect(measured("furniture-wall-collision", offsets(40, 54800)).findings).toEqual([]);
  });

  it("does not try every farther offset even for a single collision", () => {
    const { findings, reads } = measured(
      "furniture-wall-collision",
      `plan "One hit" { units mm
        wall id=w exterior thickness 200 { (0,0) (60000,0) }
        wall id=stub partition thickness 100 { (55000,0) (55000,600) }
        room id=r at (0,0) size 60000x3000 label "R"
        for i in 0..200 { furniture shower at (1200 + i * 240,100) size 20x300 in r }
        furniture shower against wall w offset 55000 size 200x300 in r
      }`,
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.hints?.[0]).toContain("offset 54850");
    // The hit scan, index and sweep read the footprints. All 400 offsets from
    // the thin showers are farther away than the first passing wall candidate.
    expect(reads).toBeLessThan(200 * 8);
  });

  it("retains a distant blocker at the other end of a long pan when checking the nearest offset", () => {
    const source = (bin: boolean, offset: number) => `plan "Other end" { units mm
      wall id=w exterior thickness 200 { (0,0) (7000,0) }
      wall id=stub partition thickness 100 { (3500,0) (3500,600) }
      room id=r at (0,0) size 7000x4000 label "R"
      furniture wc at (2750,100) size 400x3000 in r
      ${bin ? "furniture bin at (3200,2800) size 100x200 in r" : ""}
      furniture shower against wall w offset ${offset} size 200x200 in r
    }`;
    const collisions = (bin: boolean, offset: number) =>
      measured("furniture-wall-collision", source(bin, offset)).findings;
    // At 3350 the shower leaves 100 mm beside the pan. It only clears the check
    // if the bin, over two metres away, already stands closer (50 mm).
    expect(collisions(true, 3500)[0]?.hints?.[0]).toContain("offset 3350");
    expect(collisions(false, 3500)[0]?.hints?.[0]).toContain("offset 3650");
    expect(collisions(true, 3350)).toEqual([]);
    expect(collisions(false, 3650)).toEqual([]);
  });

  it("measures the solid between two cuts in an open wall", () => {
    const source = `plan "Open wall" { units mm
      wall id=w partition thickness 100 { (1500,0) (1500,5000) }
      opening at (1500,1000) width 1200 wall w
      opening at (1500,3300) width 1200 wall w
      furniture wc at (1000,500) size 400x700
      furniture wc at (1000,1750) size 400x700
      furniture wc at (1000,2900) size 400x700
    }`;
    const { findings } = measured("wc-side-clearance", source);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.span?.start).toBe(source.indexOf("furniture wc at (1000,1750)"));
    expect(findings[0]?.message).toContain("250 mm from a partition wall");
  });

  it("keeps a full storey of coincident clear pans linear", () => {
    const { findings, reads } = sides(5000, 0);
    expect(findings).toEqual([]);
    expect(reads).toBeLessThan(5000 * 12);
  }, 30_000);

  it("refuses a dense WC search before reading every pair", () => {
    const { findings, reads } = sides(2000, 0.01);
    expect(findings).toMatchObject([{ severity: "error", code: "E_STEP_LIMIT", span: expect.anything() }]);
    expect(reads).toBeLessThan(2000 * 2000);
  }, 30_000);

  it("keeps the ten desk collisions and exact offsets on a floor of 100 offices", () => {
    const offices = Array.from({ length: 100 }, (_, i) => {
      const x = 4000 * Math.floor(i / 4);
      const y = 7000 * (i % 4);
      const office = `wall id=w${i} partition thickness 100 { (${x},${y}) (${x + 4000},${y}) (${x + 4000},${y + 5000}) (${x},${y + 5000}) close }
        room id=r${i} at (${x},${y}) size 4000x5000 label "Office ${i}"
        door id=d${i} at (${x + 2000},${y + 5000}) width 900 wall w${i}`;
      if (i >= 10) return office;
      return `${office}
        furniture desk id=k${i} against wall w${i} segment 0 offset 3700 side left size 1400x700
        furniture wc id=t${i} at (${x + 300},${y + 4000}) size 400x700`;
    });
    const source = `plan "Offices" { units mm\n${offices.join("\n")}\n}`;
    // Even with the ten side checks, pay less than a scan of every door per wall segment.
    const sides = measured("wc-side-clearance", source);
    expect(sides.findings).toEqual([]);
    expect(sides.steps).toBeGreaterThan(0);
    expect(sides.steps).toBeLessThan(400 * 100);
    const { findings, steps } = measured("furniture-wall-collision", source);
    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThan(expr.MAX_EVAL_STEPS);
    expect(findings).toMatchObject(
      Array.from({ length: 10 }, (_, i) => ({
        code: "W_FURNITURE_WALL_COLLISION",
        severity: "warning",
        span: { start: source.indexOf(`furniture desk id=k${i} `) },
        message: `Furniture "desk" penetrates the partition wall at x ${4000 * (1 + Math.floor(i / 4))} — 100 mm into its 100 mm thickness.`,
        hints: [
          `\`offset\` is the distance along "w${i}" to the piece's CENTRE, not its edge: at 3700 this 1400 mm piece spans 3000–4400 along it, through wall "w${i}". \`offset 3250\` clears it.`,
        ],
      })),
    );
    expect(measured("furniture-wall-collision", source.replaceAll("offset 3700", "offset 3250")).findings).toEqual([]);
  }, 30_000);

  it("retains every short side when the far-side slide checks spend the remaining steps", () => {
    const source = `plan "Slides" { units mm
        for i in 0..1100 {
          wall partition thickness 100 { (1550 + i * 2500,0) (1550 + i * 2500,2000000) }
        }
        for i in 0..1000 { furniture wc at (1000,100 + i * 2000) size 400x700 }
      }`;
    const { findings, steps, exhausted } = measured("wc-side-clearance", source);
    expect(exhausted).toBe(true);
    expect(steps).toBe(expr.MAX_EVAL_STEPS);
    expect(measured("furniture-wall-collision", source).steps).toBe(1000 * (1 + 1100));
    expect(findings).toHaveLength(1000);
    expect(findings.every((d) => d.code === "W_WC_SIDE_CLEARANCE" && d.severity === "warning")).toBe(true);
    expect(findings[0]?.hints?.[0]).toContain("slide it 100 mm");
    expect(findings[999]?.hints).toEqual(['Move "wc_1000" to a wider run with clearance on both sides.']);
    expect(findings[999]?.message).toBe(findings[0]?.message);
  }, 30_000);

  it("bounds distinct trials and keeps every collision when a skew wall blocks the whole run", () => {
    const { findings, reads, steps, exhausted } = measured(
      "furniture-wall-collision",
      `plan "Search" { units mm
        wall id=w exterior thickness 200 { (0,0) (1300000,0) }
        wall id=stub partition thickness 2400 { (0,150) (1300000,1450) }
        room id=r at (0,0) size 1300000x3000 label "R"
        for i in 0..4997 { furniture shower against wall w offset 1000 + i * 250 size 200x300 in r }
      }`,
    );
    expect(exhausted).toBe(true);
    expect(steps).toBe(expr.MAX_EVAL_STEPS);
    expect(findings).toHaveLength(4997);
    const complete = findings.every(
      (d) => d.code === "W_FURNITURE_WALL_COLLISION" && d.severity === "warning" && d.span,
    );
    expect(complete).toBe(true);
    expect(findings[0]?.hints?.[0]).toContain('no position along "w"');
    expect(findings[4996]?.hints?.[0]).toContain('Move or resize it so it clears wall "stub"');
    expect(findings[4996]?.hints?.[0]).not.toMatch(/offset \d|no position/);
    expect(reads).toBeLessThan(4997 * 4997);
  }, 30_000);
});

it("pastes the suggested WC unchanged on a polygon wall with a half-grid face", () => {
  const plan = (piece = "") => `plan "Bath" {
    grid 25.4
    wall exterior thickness 228.6 { (0,0) (3073.4,0) }
    room id=b polygon (0,0) (3073.4,0) (3073.4,2997.2) (0,2997.2) uses bath
    ${piece}
  }`;
  const ctx = buildLintContext(resolvePlan(plan()).ir!, DEFAULT_RULESET, []);
  // A 121-tick run minus a 16-tick WC starts at 52.5 ticks. The wall face is at 4.5.
  const paste = pasteFixture(ctx, ctx.rooms[0]!, "wc", 406.4, 711.2);
  if ("failure" in paste) throw new Error(paste.failure);
  expect(paste.stmt).toBe("furniture wc at (1346.2,127) size 406.4x711.2 in b");
  const placed = resolvePlan(plan(paste.stmt));
  expect(placed.diagnostics).toEqual([]);
  expect(placed.ir!.elements.find((e) => e.kind === "furniture")).toMatchObject({
    at: { x: 53 * 25.4, y: 5 * 25.4 },
  });
});
