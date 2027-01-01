/**
 * `dims auto all` on a STEPPED facade: no opening may drop out of the chains without a diagnostic.
 *
 * Each facade's openings chain used to hang on ONE wall line, probed at the middle of the
 * rooms' bounding box. The reporter's bedroom has a south facade in two legs (y=5389 west,
 * y=5679 east) that straddle that point, so the probe found neither leg and the whole side
 * lost its openings, on both legs. Variant C, with the door moved onto the other leg, is
 * what shows the cause is the probe and not "the wrong leg".
 *
 * Pinned here: the three reported plans, the two shipped examples whose numbers the same
 * fallback had wrong, and `W_OPENING_NOT_DIMENSIONED` for what no chain can measure. Also the
 * same probe beside an arc-edged room: its bulge once moved the extent off every straight face, so
 * the overall ran from the room's arc apex to the opposite outer face.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, lint, makeVirtualWorld } from "../src/index.js";
import type { Scene } from "../src/scene.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const example = (name: string): string => readFileSync(join(__dirname, "..", "examples", name), "utf8");

const STEPPED_WALL = "(3615,190) (3615,5679) (2225,5679) (2225,5389) (190,5389)";
const STEPPED_ROOM = "(380,380) (3550,380) (3550,5614) (2290,5614) (2290,5324) (380,5324)";

/** The issue's reproduction, verbatim but for the title block. */
const bedroom = (wall: string, room: string, doorAt: number): string => `plan "Spike" {
  units mm
  grid 1
  paper A3 landscape
  north up
  dims auto all
  wall id=w_brick exterior thickness 380 material brick {
    (190,5389) (190,190) (3615,190)
  }
  wall id=w_block partition thickness 130 material poche {
    ${wall}
  }
  room id=bed1 polygon ${room}
    label "Bedroom #1" uses bedroom
  window id=win_bed1 on w_brick at 6974 width 2010 sill 680 head 2640
  door   id=door_bed1 on w_block at ${doorAt} width 880 hinge near start swing into bed1 head 2300
}
`;
const VARIANT_A = bedroom(STEPPED_WALL, STEPPED_ROOM, 6184);
const VARIANT_B = bedroom("(3615,190) (3615,5389) (190,5389)", "(380,380) (3550,380) (3550,5324) (380,5324)", 6094);
const VARIANT_C = bedroom(STEPPED_WALL, STEPPED_ROOM, 8194);

interface DimText {
  x: number;
  y: number;
  value: string;
  /** True for a vertical chain's number (drawn rotated). */
  vertical: boolean;
}

/** Every dimension number, by position. */
function allDimTexts(src: string): DimText[] {
  const { scene, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  const out: DimText[] = [];
  for (const n of (scene as Scene).nodes) {
    if (n.layer !== "dims" || n.prim.t !== "text") continue;
    out.push({ x: n.prim.at.x, y: n.prim.at.y, value: n.prim.value, vertical: !!n.prim.rotate });
  }
  return out;
}

/** Every horizontal dimension number, by position. */
const dimTexts = (src: string): DimText[] => allDimTexts(src).filter((t) => !t.vertical);

/** The chains below the building (y > `face`), innermost first, each read west to east. */
function southChains(src: string, face: number): string[][] {
  const rows = new Map<number, DimText[]>();
  for (const t of dimTexts(src)) {
    if (t.y <= face) continue;
    rows.set(t.y, [...(rows.get(t.y) ?? []), t]);
  }
  return [...rows.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, r]) => r.sort((a, b) => a.x - b.x).map((t) => t.value));
}

/** Every chain's value list, horizontal and vertical, ignoring where it sits. */
function allChains(src: string): string[][] {
  const rows = new Map<string, DimText[]>();
  for (const t of allDimTexts(src)) {
    const key = t.vertical ? `v${t.x}` : `h${t.y}`;
    rows.set(key, [...(rows.get(key) ?? []), t]);
  }
  return [...rows.values()].map((r) => r.sort((a, b) => (a.vertical ? a.y - b.y : a.x - b.x)).map((t) => t.value));
}

// TODO(EH3.4): differs from test/helpers/diag.ts in that it reads lint(), returns counts or a set.
const codes = (src: string): string[] => lint(src).flatMap((d) => (d.code ? [d.code] : []));

suite("dims auto all on a stepped facade (#109)", () => {
  // Outer face of the protruding leg: 5679 + 130/2.
  const FACE = 5744;

  it("chains the door on the protruding leg (variant A)", () => {
    expect(southChains(VARIANT_A, FACE)).toEqual([["2480", "880", "320"], ["1910", "1260"], ["3680"]]);
  });

  it("chains the door on the recessed leg too (variant C)", () => {
    expect(southChains(VARIANT_C, FACE)).toEqual([["760", "880", "2040"], ["1910", "1260"], ["3680"]]);
  });

  it("leaves the un-stepped control exactly as it was (variant B)", () => {
    // Its probe always found the wall; the south face is 5389 + 65.
    expect(southChains(VARIANT_B, 5454)).toEqual([["2280", "880", "520"], ["3170"], ["3680"]]);
  });

  it("hangs every chain outside the outermost leg, not off the rooms' bounding box", () => {
    // Every south number sits past the protruding leg's outer face, so no chain crosses it.
    for (const src of [VARIANT_A, VARIANT_C]) {
      const south = dimTexts(src).filter((t) => t.y > 5389 && t.x > 0 && t.x < 3615);
      expect(south.length).toBeGreaterThan(0);
      for (const t of south) expect(t.y).toBeGreaterThan(FACE);
    }
  });

  it("raises no W_OPENING_NOT_DIMENSIONED once the door is chained", () => {
    for (const src of [VARIANT_A, VARIANT_B, VARIANT_C]) expect(codes(src)).not.toContain("W_OPENING_NOT_DIMENSIONED");
  });
});

suite("the same fallback's shipped numbers", () => {
  it("terrace-row: the stepped top facade's overall height reads face to face", () => {
    const chains = allChains(example("terrace-row.arch"));
    expect(chains).toContainEqual(["9850"]);
    expect(chains).not.toContainEqual(["9725"]);
  });

  it("hexagon-pavilion: the overall width reaches the drawn mitred corners", () => {
    const chains = allChains(example("hexagon-pavilion.arch"));
    expect(chains).toContainEqual(["15375"]);
    expect(chains).not.toContainEqual(["15000"]);
  });
});

suite("W_OPENING_NOT_DIMENSIONED", () => {
  const angled = (mode: string, extra = ""): string => `plan "A" {
  units mm
  dims auto ${mode}
  wall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (2000,6000) (0,4000) close }
  window id=win on w1 at 12000 width 1200
  ${extra}
}
`;

  it("reports an opening on an angled exterior wall", () => {
    const d = lint(angled("all")).filter((x) => x.code === "W_OPENING_NOT_DIMENSIONED");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).not.toContain('"win"');
    expect(d[0]!.message).toMatch(/^The window on the exterior wall from/);
    expect(d[0]!.hints![0]).toContain('"win"');
    expect(d[0]!.message).toContain("angled");
    expect(d[0]!.message).toContain("is not on any automatic dimension chain");
    expect(d[0]!.message).not.toContain("dims auto");
    expect(d[0]!.span).toBeDefined();
  });

  it("is silent unless the plan asks for openings chains", () => {
    for (const mode of ["rooms", "overall", "walls"])
      expect(codes(angled(mode))).not.toContain("W_OPENING_NOT_DIMENSIONED");
  });

  it("never reports a door joining two rooms, even on an exterior wall", () => {
    // A wing added west of the shell: the door on the shell's west wall is between rooms.
    const src = `plan "W" {
  units mm
  dims auto all
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  wall id=wing exterior thickness 200 { (0,0) (-3000,0) (-3000,3000) (0,3000) }
  room id=main at (0,0) size 4000x3000 label "Main"
  room id=annex at (-3000,0) size 3000x3000 label "Annex"
  door id=link on shell at 12500 width 900 swing into main
  door id=front on shell at 2000 width 900 swing into main
}
`;
    expect(codes(src)).not.toContain("W_OPENING_NOT_DIMENSIONED");
  });

  it("stands down once a hand-written dim measures the opening", () => {
    // Jamb to jamb along the angled wall, drawn on the opening itself.
    const dimmed = angled("all", 'dim (4748,4626)->(3674,5163) offset 0 text "1200"');
    expect(codes(dimmed)).not.toContain("W_OPENING_NOT_DIMENSIONED");
    // A dim somewhere else on the plan does not count.
    expect(codes(angled("all", "dim (0,0)->(6000,0) offset -600"))).toContain("W_OPENING_NOT_DIMENSIONED");
  });

  /** The opening ids the rule reports on a source: read from the HINT, which names the element by
   *  its id (the message names it by the rooms it joins or the wall it stands on, PS2.29). */
  const hit = (src: string): string[] =>
    lint(src)
      .filter((d) => d.code === "W_OPENING_NOT_DIMENSIONED")
      .map((d) => d.hints![0]!.match(/jamb of "([^"]+)"/)![1]!);
  /** An example with its hand-written `dim` lines removed. */
  const undimmed = (name: string): string =>
    example(name)
      .split("\n")
      .filter((l) => !/^\s*dim\s/.test(l))
      .join("\n");

  it("finds the shipped examples' real gaps, which they now dimension by hand", () => {
    // The two windows on aquarium's curved facade and gallery-l's door on its angled face
    // are the only openings in the shipped examples that no chain can measure...
    expect(hit(undimmed("aquarium.arch"))).toEqual(["w_arc1", "w_arc2"]);
    expect(hit(undimmed("gallery-l.arch"))).toEqual(["entry"]);
    // ...and the examples as shipped carry the hand dims that close them.
    expect(hit(example("aquarium.arch"))).toEqual([]);
    expect(hit(example("gallery-l.arch"))).toEqual([]);
    // Doors between a shell and a wing added outboard of it are connections, not facade
    // openings: the category `exterior` alone must not trip the rule.
    expect(hit(example("hillside-villa.arch"))).toEqual([]);
    expect(hit(example("museum-wings.arch"))).toEqual([]);
  }, 30_000);
});

/** The figures of every chain `dims auto` draws, sorted, each tagged `h` (read along x) or `v`. */
const figures = (src: string): string[] =>
  allDimTexts(src)
    .map((t) => `${t.vertical ? "v" : "h"}${t.value}`)
    .sort();
const floorUnassigned = (name: string): string => readFileSync(join(__dirname, "floor-unassigned", name), "utf8");

suite("dims auto overall beside an arc-edged room: a bulge past a straight facade never ends a chain", () => {
  // A bulge past a side the room's straight edges run along is a room line, not an outer face: the
  // overall chain stays on that facade's outer face, whether a wall stands on the arc or not, and
  // the arc gets its R leader. A side no straight edge runs along is bounded by the curve itself.
  const ROOM =
    '  room id=r polygon (0,0) (2000,0) arc (4000,0) radius 1500 cw (6000,0) (6000,4000) (0,4000) label "Living"';
  const SHELL_ON_ARC =
    "  wall id=shell exterior thickness 200 { (0,0) (2000,0) arc (4000,0) radius 1500 cw (6000,0) (6000,4000) (0,4000) close }";
  const SHELL_STRAIGHT = "  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
  const overall = (...body: string[]): string =>
    ['plan "A" {', "  units mm", "  dims auto overall", ...body, "}"].join("\n");

  it("prints the Bay Bungalow's overall figures exactly as the plan with a rectangular living room", () => {
    const arc = floorUnassigned("bay-bungalow-arc-living.arch");
    const rect = floorUnassigned("bay-bungalow.arch");
    // Outer face -125 to outer face 12125, never the room's arc apex (y -733.81) to 12125; the
    // bay's R leader and the round snug's diameter beside them.
    expect(figures(arc)).toEqual(["h12650", "hφ2400", "v12250", "vR1900"]);
    expect(allChains(arc)).toEqual(allChains(rect));
  });

  it("measures outer face to outer face when a wall stands on the room's arc", () => {
    expect(figures(overall(SHELL_ON_ARC, ROOM))).toEqual(["h6200", "v4200", "vR1500"]);
  });

  it("never lets the bulge extend the overall when no wall stands on the arc", () => {
    // The room's floor reaches 381.97 mm past the shell's straight north face; the overall still
    // reads that face (-100) to the south one (4100), and the curve keeps its own R leader.
    expect(figures(overall(SHELL_STRAIGHT, ROOM))).toEqual(["h6200", "v4200", "vR1500"]);
    // With no wall at all, the chain runs corner to corner of the room's written vertices.
    expect(figures(overall(ROOM))).toEqual(["h6000", "v4000", "vR1500"]);
  });

  const swap = (f: string): string => (f[0] === "h" ? `v${f.slice(1)}` : `h${f.slice(1)}`);
  for (const [name, body] of [
    ["a wall on the arc", [SHELL_ON_ARC, ROOM]],
    ["no wall on the arc", [SHELL_STRAIGHT, ROOM]],
  ] as const) {
    const placed = (xf: string): string =>
      overall("  component c() {", ...body.map((l) => `  ${l}`), "  }", `  place c() as g at (20000,20000)${xf}`);
    for (const rot of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x"]) {
        it(`${name}, rotate ${rot}${mirror}: the same overall figures (D4), read across by a quarter turn`, () => {
          const want = ["h6200", "v4200", "vR1500"].map((f) => (rot % 180 === 0 ? f : swap(f))).sort();
          expect(figures(placed(`${rot ? ` rotate ${rot}` : ""}${mirror}`))).toEqual(want);
        });
      }
  }

  // A side no straight edge of the room runs along (an apse's round end, a stadium's two, a half
  // disc's or a lens's curved sides) is bounded by the room's true extent, bulge included, as every
  // plan measured it before: there the curve is the building's edge, and a written vertex would
  // understate it. These figures are 1.68.1's; only the bay family above moved.
  const APSE = "(0,0) (6000,0) arc (6000,4000) radius 2000 cw (0,4000)";
  const APSE_SHELL = `  wall id=shell exterior thickness 200 { ${APSE} close }`;
  const APSE_ROOM = `  room id=r polygon ${APSE} uses living`;
  const STADIUM = "(0,0) (4000,0) arc (4000,2000) radius 1000 cw (0,2000) arc (0,0) radius 1000 cw";
  const all = (...body: string[]): string => ['plan "A" {', "  units mm", "  dims auto all", ...body, "}"].join("\n");

  it("an apse: its round end is the curve's extent, with a wall on the ring and without", () => {
    // The straight west, north and south facades end the chains at their outer faces (-100, -100,
    // 4100); the round east end at the room's apex, x 8000.
    expect(figures(overall(APSE_SHELL, APSE_ROOM))).toEqual(["h8100", "hR2000", "v4200"]);
    expect(figures(overall(APSE_ROOM))).toEqual(["h8000", "hR2000", "v4000"]);
  });

  it("an apse with openings: the openings chain's end span reaches the apex too", () => {
    const src = all(
      APSE_SHELL,
      APSE_ROOM,
      "  window id=w1 on shell at 5200 width 1200",
      "  window id=w2 on shell at 3000 width 1200",
      "  door id=d1 on shell at 8000 width 900",
    );
    expect(figures(src)).toEqual([
      "h1000",
      "h1200",
      "h1200",
      "h2200",
      "h2500",
      "h6000",
      "h6000",
      "h8100",
      "h8100",
      "hR2000",
      // The shell's own 200, off the room's floor (card RM9.621).
      "hWall thickness: exterior 200",
      "v4000",
      "v4200",
    ]);
  });

  it("a stadium: both round ends are the curves' extent", () => {
    const shell = `  wall id=shell exterior thickness 200 { ${STADIUM} close }`;
    const room = `  room id=r polygon ${STADIUM} uses living`;
    expect(figures(overall(shell, room))).toEqual(["h6000", "hR1000", "hR1000", "v2200"]);
    expect(figures(overall(room))).toEqual(["h6000", "hR1000", "hR1000", "v2000"]);
  });

  it("a half disc, on two vertices or three collinear ones, and a lens: a degenerate axis reads the curve", () => {
    // Written vertices all on y 0 leave no corner box across y: the chain reads the bulge, never 0.
    const half = "(0,0) (4000,0) arc (0,0) radius 2000 cw";
    const half3 = "(0,0) (2000,0) (4000,0) arc (0,0) radius 2000 cw";
    const lens = "(0,0) arc (4000,0) radius 2000 cw arc (0,0) radius 2000 cw";
    expect(figures(overall(`  room id=r polygon ${half} uses living`))).toEqual(["h4000", "v2000", "vR2000"]);
    expect(figures(overall(`  room id=r polygon ${half3} uses living`))).toEqual(["h4000", "v2000", "vR2000"]);
    expect(figures(overall(`  room id=r polygon ${lens} uses living`))).toEqual(["h4000", "v4000", "vR2000"]);
    // With a 200 mm shell on the ring, the vertical reads the bulge to the straight face (2100), never 200.
    const walled = all(
      `  room id=r polygon ${half3} uses living`,
      "  wall id=shell exterior thickness 200 { (0,0) (4000,0) arc (0,0) radius 2000 cw }",
    );
    expect(figures(walled)).toEqual(["h2000", "h2000", "h4000", "v200", "v2100", "vR2000"]);
  });

  const placedApse = (xf: string): string =>
    overall("  component c() {", `  ${APSE_SHELL}`, `  ${APSE_ROOM}`, "  }", `  place c() as g at (20000,20000)${xf}`);
  for (const rot of [0, 90, 180, 270])
    for (const mirror of ["", " mirror x"]) {
      it(`an apse, rotate ${rot}${mirror}: the same overall figures (D4), read across by a quarter turn`, () => {
        const want = ["h8100", "hR2000", "v4200"].map((f) => (rot % 180 === 0 ? f : swap(f))).sort();
        expect(figures(placedApse(`${rot ? ` rotate ${rot}` : ""}${mirror}`))).toEqual(want);
      });
    }
});

suite("shallow steps in the measured facade (RM9.706)", () => {
  const step = `plan "Step" {
  wall exterior thickness 600 { (0,0) (4000,0) }
  wall exterior thickness 320 { (4000,0) (4000,-450) }
  wall exterior thickness 400 { (4000,-450) (6000,-450) }
  wall exterior thickness 500 { (6000,-450) (6000,4000) }
  wall exterior thickness 300 { (6000,4000) (0,4000) }
  wall exterior thickness 350 { (0,4000) (0,0) }
  room polygon (0,0) (4000,0) (4000,-450) (6000,-450) (6000,4000) (0,4000)
  dims auto all
}`;

  // The short north run reaches -650. The longer run stops at -300.
  // West to east is -175 to 6250, north to south is -650 to 4150.
  for (const [mode, expected] of [
    ["overall", ["4800"]],
    ["rooms", ["450", "4000"]],
    ["all", ["450", "4000", "4800"]],
    ["walls", ["350", "50", "550", "3550", "300"]],
  ] as const) {
    it(`keeps the full west chain for dims auto ${mode}`, () => {
      const texts = allDimTexts(step.replace("auto all", `auto ${mode}`));
      expect(texts.filter((t) => t.vertical && t.x < -175).map((t) => t.value)).toEqual(expected);
      if (mode === "overall") expect(texts.filter((t) => !t.vertical).map((t) => t.value)).toEqual(["6425"]);
    });
  }

  const body = step.slice(step.indexOf("  wall"), step.indexOf("  dims"));
  const placed = (walls: string, transform: string, mode = "overall") => `plan "Placed" {
    dims auto ${mode}
    component shell() {
      ${walls}
    }
    place shell() as a at (20000,20000) ${transform}
  }`;

  it("reads the same faces in all eight frames and with the walls drawn backwards", () => {
    const reversed = body.replaceAll(/\{ (\([^)]*\)) (\([^)]*\)) \}/g, "{ $2 $1 }");
    expect(reversed).toContain("{ (6000,-450) (4000,-450) }");
    for (const rotation of [0, 90, 180, 270]) {
      const expected = rotation % 180 === 0 ? ["h6425", "v4800"] : ["h4800", "v6425"];
      for (const mirror of ["", " mirror x"]) {
        for (const walls of [body, reversed])
          expect(figures(placed(walls, `rotate ${rotation}${mirror}`))).toEqual(expected);
      }
    }
  });

  const ring = (points: string, room = true): string => `plan "Outline" {
    dims auto overall
    wall exterior thickness 200 { ${points} close }
    ${room ? `room polygon ${points}` : ""}
  }`;

  it("includes a projecting bay in the middle, either end or both ends, with and without rooms", () => {
    for (const north of [
      "(0,0) (3500,0) (3500,-150) (5000,-150) (5000,0) (6000,0)",
      "(0,-150) (900,-150) (900,0) (6000,0)",
      "(0,0) (4000,0) (4000,-150) (5200,-150) (6000,-150)",
      "(0,-150) (900,-150) (900,0) (4000,0) (4000,-120) (6000,-120)",
    ]) {
      for (const room of [true, false])
        expect(figures(ring(`${north} (6000,4000) (0,4000)`, room))).toEqual(["h6200", "v4350"]);
    }
  });

  it("keeps the outline of a deep L, a U and a turned rectangle", () => {
    expect(figures(ring("(0,0) (4000,0) (4000,-1500) (6000,-1500) (6000,4000) (0,4000)"))).toEqual(["h6200", "v5700"]);
    const u = "(0,-1700) (900,-1700) (900,0) (4000,0) (4000,-1200) (6000,-1200) (6000,4000) (0,4000)";
    expect(figures(ring(u))).toEqual(["h6200", "v5900"]);
    // A 6200 by 4200 outside rectangle with direction (0.8, 0.6).
    expect(figures(ring("(0,0) (4800,3600) (2400,6800) (-2400,3200)"))).toEqual(["h7480", "v7080"]);
  });

  // The room vertices on the short run's inner face snap to the grid.
  // Before translation the outer faces are at 1000 - thickness/2 and 5100.
  for (const [grid, dy, thickness, snapped, height] of [
    [1, 0, 125, 1063, "4162.5"],
    [1, -6100, 125, -5037, "4162.5"],
    [50, 0, 150, 1100, "4175"],
  ] as const) {
    it(`keeps the projecting face when the room snaps to grid ${grid} at y offset ${dy}`, () => {
      const inner = 1000 + dy + thickness / 2;
      const src = `plan "Snapped step" {
        grid ${grid}
        dims auto overall
        wall exterior thickness 300 { (1000,${1200 + dy}) (5000,${1200 + dy}) }
        wall exterior thickness 200 { (5000,${1200 + dy}) (5000,${1000 + dy}) }
        wall exterior thickness ${thickness} { (5000,${1000 + dy}) (7000,${1000 + dy}) }
        wall exterior thickness 200 { (7000,${1000 + dy}) (7000,${5000 + dy}) (1000,${5000 + dy}) (1000,${1200 + dy}) }
        room polygon (1100,${1350 + dy}) (5100,${1350 + dy}) (5100,${inner}) (6900,${inner}) (6900,${4900 + dy}) (1100,${4900 + dy})
      }`;
      const expected = ["h6200", `v${height}`];
      expect(figures(src)).toEqual(expected);
      // Either fix for W_GRID_SNAPPED should keep the same outside dimensions.
      const snaps = (plan: string) => compile(plan).diagnostics.filter((d) => d.code === "W_GRID_SNAPPED");
      expect(snaps(src)).toHaveLength(2);
      for (const fixed of [src.replaceAll(`,${inner})`, `,${snapped})`), src.replace(`grid ${grid}`, "grid 0.5")]) {
        expect(snaps(fixed)).toEqual([]);
        expect(figures(fixed)).toEqual(expected);
      }
    });
  }

  it("requires contact along the edge, excluding a gap and a corner alone after translation", () => {
    const offset = (y: number, start: number): string => `plan "Contact" {
      grid 0.001
      dims auto overall
      room at (0,12000.1) size 6000x4000
      wall exterior thickness 200 { (0,12000.1) (6000,12000.1) (6000,16000.1) (0,16000.1) close }
      wall exterior thickness 300.2 { (${start},${y}) (7000,${y}) }
    }`;
    // The inner face at 12000.1 meets the room. Outer faces are 11699.9 and 16100.1.
    expect(figures(offset(11850, 4000))).toEqual(["h6200", "v4400.2"]);
    // On a fine grid the minimum allowance covers half a millimetre, but not ten.
    expect(figures(offset(11849.5, 4000))).toEqual(["h6200", "v4400.7"]);
    expect(figures(offset(11840, 4000))).toEqual(["h6200", "v4200"]);
    expect(figures(offset(11850, 6000))).toEqual(["h6200", "v4200"]);
    expect(figures(offset(10000, 4000))).toEqual(["h6200", "v4200"]);
  });

  it("keeps the farther face of a thicker recessed run and both jambs of a window on the return", () => {
    expect(figures(step.replaceAll("-450", "-50").replace("auto all", "auto overall"))).toEqual(["h6425", "v4450"]);
    const walls = body
      .replaceAll("-450", "-600")
      .replace("thickness 400", "thickness 150")
      .replace("wall exterior thickness 500", "wall id=e exterior thickness 200");
    const src = placed(`${walls}  window id=w on e at 400 width 320`, "", "all");
    // From -675 to the jambs at -360 and -40, then to 4150.
    expect(allChains(src)).toContainEqual(["315", "320", "4190"]);
    expect(codes(src)).not.toContain("W_OPENING_NOT_DIMENSIONED");
  });

  it("still leaves a courtyard window to the two hand dimensions suggested by lint", () => {
    const outside = body.slice(0, body.indexOf("  room"));
    for (const [court, transform, reverse] of [
      ["(1200,1200) (4800,1200) (4800,2800) (1200,2800)", "rotate 90", false],
      ["(4800,1200) (1200,1200) (1200,2800) (4800,2800)", "mirror x", true],
    ] as const) {
      for (const x of [2800, 3000]) {
        const walls = `${outside}
          wall id=court exterior thickness 200 { ${court} close }
          window id=w on court at ${reverse ? 4800 - x : x - 1200} width 800`;
        const before = placed(walls, transform, "all");
        expect(compile(before).errors).toEqual([]);
        const warning = lint(before).find((d) => d.code === "W_OPENING_NOT_DIMENSIONED");
        expect(warning?.hints?.[0]).toContain("from the nearest corner to each jamb");
        const dims = `dim (1200,1200)->(${x - 400},1200) offset -500
          dim (4800,1200)->(${x + 400},1200) offset 500`;
        const after = placed(`${walls}\n${dims}`, transform, "all");
        expect(compile(after).errors).toEqual([]);
        expect(codes(after)).not.toContain("W_OPENING_NOT_DIMENSIONED");
      }
    }
  });

  it("measures each storey's imported instances independently", () => {
    const world = makeVirtualWorld({ "step.arch": `plan "Library" {\n component unit() {\n${body} }\n}` });
    const src = `plan "Storeys" {
      import "step.arch": unit
      dims auto overall
      level 1 { place unit() as a at (0,0) }
      level 2 { place unit() as b at (10000,0) rotate 90 mirror x }
    }`;
    const out = compile(src, { world, noCache: true });
    expect(out.errors).toEqual([]);
    expect(
      out.pages?.map((p) =>
        p.scene.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : [])),
      ),
    ).toEqual([
      ["6425", "4800"],
      ["4800", "6425"],
    ]);
  });
});
