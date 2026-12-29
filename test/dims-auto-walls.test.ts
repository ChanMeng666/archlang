/** `dims auto walls` draws a walls chain along each facade: both faces of every wall that meets it, read off the facade's own outline. */

import { haus, inside, survey } from "./helpers/wall-survey.js";
import { noLine, thicknessLine } from "./helpers/thickness-line.js";
import { resolve } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { facadeAt, facadeProfile, measureExtent, sideGeoms, wallsMeetingFacade } from "../src/facade.js";
import { compile, describe as describePlan, lint, planJsonToArch, planToJson, toDxf } from "../src/index.js";
import { dxfRecords, dxfSection, groupOf } from "./helpers/dxf.js";
import { parse } from "../src/parser.js";
import { autoDimensions } from "../src/scene-drawn.js";
import { BUILTIN_RUNTIME } from "../src/registry.js";
import type { Scene } from "../src/scene.js";

/**
 * Card SR7.1: `dims auto walls` used to letter one thickness figure per distinct thickness and
 * nothing else, so a whole house came out with two short numbers on it. It now draws one walls
 * chain on each of the four facades, in the innermost slot: the outer corners and both faces of
 * every wall meeting that facade, so it reads each wall's thickness and the clear run between two
 * walls. A thickness figure is lettered only for a thickness no drawn chain states (the chains
 * already read the others), and since every facade with walls now carries a chain, it stands on
 * the floor side (card SR7.38).
 */

const scene = (src: string): Scene => {
  const out = compile(src, { noCache: true });
  expect(out.errors).toEqual([]);
  return out.scene as Scene;
};

/** The chain numbers on each facade, in order along it: the dims-layer texts outside the building's outer faces. */
function chains(s: Scene, outer: { minX: number; minY: number; maxX: number; maxY: number }) {
  const texts = s.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim] : []));
  const along = (pick: (t: (typeof texts)[number]) => boolean, key: "x" | "y") =>
    texts
      .filter(pick)
      .sort((a, b) => a.at[key] - b.at[key])
      .map((t) => t.value);
  return {
    bottom: along((t) => t.at.y > outer.maxY, "x"),
    top: along((t) => t.at.y < outer.minY, "x"),
    left: along((t) => t.at.x < outer.minX, "y"),
    right: along((t) => t.at.x > outer.maxX, "y"),
  };
}

it("reads the same top chain for measured faces and centrelines ending 30 mm short of the 660 mm wall", () => {
  const box = { minX: 0, minY: 0, maxX: 7520, maxY: 8000 };
  const horizontal = ["720", "6140", "660"];
  const vertical = ["720", "6560", "720"];
  expect(chains(scene(haus(survey(true))), box)).toEqual({
    top: horizontal,
    bottom: horizontal,
    left: vertical,
    right: vertical,
  });
  const seven = haus(survey(true) + inside(true));
  expect(compile(seven).diagnostics.map((d) => d.code)).not.toContain("W_WALL_FACE_OVERRUN");
  expect(chains(scene(seven), box)).toEqual({
    top: ["720", "3800", "210", "2130", "660"],
    bottom: horizontal,
    left: ["720", "1840", "200", "4520", "720"],
    right: vertical,
  });
  const old = survey(false)
    .replace("(7190,360) (7190,7640)", "(7190,330) (7190,7670)")
    .replace("(7190,360)", "(7160,360)")
    .replace("(7190,7640)", "(7160,7640)");
  expect(chains(scene(haus(old + inside(false))), box).top).toEqual(["720", "3800", "210", "2130", "660"]);
  expect(chains(scene(haus(old)), box).top).toEqual(horizontal);
});

/** A 9 × 6 m shell of 300, a full-depth partition and a half-width one meeting the east wall only. */
const BAR = `plan "W" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto walls
  wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall id=p1 partition thickness 100 { (4000,0) (4000,6000) }
  wall id=p2 partition thickness 100 { (4000,3000) (9000,3000) }
  room id=a at (0,0) size 4000x6000 label "A" uses living
  room id=b at (4000,0) size 5000x3000 label "B" uses bedroom
  room id=c at (4000,3000) size 5000x3000 label "C" uses bedroom
}`;

/** An L: the east leg is 3 m deep, the west 6 m; a partition meets each facade of the recess differently. */
const ELL = `plan "L" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto walls
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,3000) (4000,3000) (4000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (2000,0) (2000,6000) }
  wall id=q partition thickness 100 { (4000,1500) (8000,1500) }
  room id=a at (0,0) size 2000x6000 label "A" uses living
  room id=b at (2000,0) size 2000x6000 label "B" uses bedroom
  room id=c at (4000,0) size 4000x1500 label "C" uses bedroom
  room id=d at (4000,1500) size 4000x1500 label "D" uses bedroom
}`;

/** Two rooms over two, walled from the rooms; the living room and the kitchen open into each other
 *  over the whole of their 9 m boundary, the longest 100 wall, which meets the south facade. */
const OPEN = `plan "O" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto walls
  room id=s at (0,0) size 7000x3200 label "Study" uses office
  room id=h at (7000,0) size 7400x3200 label "Hall" uses hall
  room id=l at (0,3200) size 6000x9000 label "Living" uses living
  room id=k at (6000,3200) size 8400x9000 label "Kitchen" uses kitchen
  walls from rooms exterior 300 partition 100 {
    open between l and k
  }
}`;

describe("`dims auto walls`: a walls chain on each facade", () => {
  it("ticks both faces of every wall that meets the facade, and only those", () => {
    const c = chains(scene(BAR), { minX: -150, minY: -150, maxX: 9150, maxY: 6150 });
    // p1 runs the full depth: it meets the north and south facades.
    expect(c.bottom).toEqual(["300", "3800", "100", "4800", "300"]);
    expect(c.top).toEqual(["300", "3800", "100", "4800", "300"]);
    // p2 starts at p1, so it meets the east facade and not the west one.
    expect(c.left).toEqual(["300", "5700", "300"]);
    expect(c.right).toEqual(["300", "2800", "100", "2800", "300"]);
  });

  it("follows an L-shaped building's faces, not its bounding box", () => {
    const c = chains(scene(ELL), { minX: -100, minY: -100, maxX: 8100, maxY: 6100 });
    // The south facade steps back at x 4000: the step wall and the east wall meet the recessed leg
    // (y 3000) and are ticked there; p meets the west leg (y 6000).
    expect(c.bottom).toEqual(["200", "1850", "100", "1850", "200", "3800", "200"]);
    // The east facade is the 3 m leg; the south wall of the west leg meets the outline at x 4000,
    // so the recess's clear run (3100 … 5900) is on the chain too.
    expect(c.right).toEqual(["200", "1350", "100", "1350", "200", "2800", "200"]);
  });

  it("letters no thickness figure a chain already states; one no chain states stands on the floor side", () => {
    const figuresOf = (src: string) => {
      const ir = resolve(parse(src).plan!).ir;
      return autoDimensions(ir, scene(src).sizes, BUILTIN_RUNTIME.registry).filter((dm) => dm.offset === 0);
    };
    const inside = (src: string, value: string) =>
      scene(src)
        .nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim] : []))
        .filter((t) => t.value === value && t.at.x > 0 && t.at.x < 9000 && t.at.y > 0 && t.at.y < 6000);
    // The chains read 300 at every corner and 100 across p1 and p2: no figure repeats either.
    expect(figuresOf(BAR)).toEqual([]);
    expect(inside(BAR, "300")).toEqual([]);
    expect(inside(BAR, "100")).toEqual([]);
    // A 150 wall standing free inside room B meets no facade, so no chain states it: it keeps its
    // figure where the line of words (card RM9.621) has no place, and since every facade carries a chain,
    // the number stands inside, on the floor.
    const free = BAR.replace(
      "  room id=a",
      "  wall id=p3 partition thickness 150 { (6000,500) (6000,2500) }\n  room id=a",
    );
    expect(figuresOf(free).map((dm) => dm.text)).toEqual(["150"]);
    expect(inside(noLine(free), "150")).toHaveLength(1);
    // With a place for the line, the thickness is on it and off the floor.
    expect(inside(free, "150")).toEqual([]);
    expect(thicknessLine(scene(free))).toEqual(["Wall thickness: exterior 300 · interior 100, 150"]);
    // `dims auto all` draws no walls chain, so every thickness keeps its figure there.
    expect(
      figuresOf(BAR.replace("dims auto walls", "dims auto all"))
        .map((dm) => dm.text)
        .sort(),
    ).toEqual(["100", "300"]);
  });

  it("draws no chain where no wall meets a facade (rooms with no walls)", () => {
    const s = scene(`plan "R" {\n  units mm\n  dims auto walls\n  room id=r at (0,0) size 4000x3000 label "R"\n}`);
    expect(s.nodes.filter((n) => n.layer === "dims")).toEqual([]);
  });

  it("draws nothing for a boundary `open between` removes whole: no chain tick, no thickness figure on it", () => {
    // The living/kitchen boundary is the longest 100 wall (9000) and meets the south facade, but
    // the clause voids its whole clear span: the drawing shows no wall there.
    const c = chains(scene(OPEN), { minX: -150, minY: -150, maxX: 14550, maxY: 12350 });
    expect(c.bottom).toEqual(["300", "14100", "300"]);
    // A `width` leaves wall standing on the run, so that boundary still meets the facade.
    const part = chains(scene(OPEN.replace("open between l and k", "open between l and k width 2000")), {
      minX: -150,
      minY: -150,
      maxX: 14550,
      maxY: 12350,
    });
    expect(part.bottom).toEqual(["300", "5800", "100", "8200", "300"]);
    // Under `all` the 100 figure is lettered on the longest DRAWN 100 wall, the hall/kitchen
    // boundary along y 3200, not across the removed one at x 6000.
    const src = OPEN.replace("dims auto walls", "dims auto all");
    const ir = resolve(parse(src).plan!).ir;
    const figures = autoDimensions(ir, scene(src).sizes, BUILTIN_RUNTIME.registry).filter((dm) => dm.offset === 0);
    const hundred = figures.find((dm) => dm.text === "100")!;
    expect(hundred.from.x).toBe(hundred.to.x);
    expect(hundred.from.x).not.toBe(6000);
    expect([hundred.from.y, hundred.to.y].sort((a, b) => a - b)).toEqual([3150, 3250]);
  });

  it("a figure pushed off its wall is never offered a boundary `open between` removes whole as the next run", () => {
    // The store's pinned name covers its one 100 wall (a|c), so the 100 figure is re-stationed
    // (card AL5) and finds no place. The only other 100 run is the living/dining boundary, which the
    // clause voids whole: it is no run of the drawing, so a|c is the only straight 100 wall, and the
    // warning says so. Offered as the next-longest run, the voided boundary would turn that into
    // "nor the next longest" (its own opening covers its whole span, so no figure would stand on it).
    const src = noLine(`plan "N" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto all
  room id=a at (0,0) size 4000x3000 label "Living"
  room id=b at (0,3000) size 4000x3000 label "Dining"
  room id=c at (4000,0) size 1200x600 label "Store cupboard" at (4300,300)
  walls from rooms exterior 300 partition 100 {
    open between a and b
  }
}`);
    const unplaced = lint(src).filter((d) => d.code === "W_DIM_THICKNESS_UNPLACED");
    expect(unplaced).toHaveLength(1);
    expect(unplaced[0]!.message).toContain(
      `the partition between "Living" and "Store cupboard", the only straight wall of that thickness, has no other place`,
    );
  });

  it("is drawing only: describe() and lint() read the plan the same with or without it", () => {
    const without = BAR.replace("  dims auto walls\n", "");
    expect(JSON.stringify(describePlan(BAR))).toBe(JSON.stringify(describePlan(without)));
    // The drafting rules that read the sheet may see the chains; no other rule moves.
    const codes = (src: string) =>
      lint(src)
        .filter((d) => d.code !== "W_ANNOTATION_OVERLAP" && d.code !== "W_DIM_THICKNESS_UNPLACED")
        .map((d) => `${d.code} ${d.message}`);
    expect(codes(BAR)).toEqual(codes(without));
  });
});

describe("wall ends that meet short of the centreline (RM9.693, #2607)", () => {
  const walls = (gap = 30) => `
  wall id=n exterior thickness 720 { (360,360) (${7190 - gap},360) }
  wall id=e exterior thickness 660 { (7190,330) (7190,7670) }
  wall id=s exterior thickness 720 { (360,7640) (${7190 - gap},7640) }
  wall id=w exterior thickness 720 { (360,360) (360,7640) }`;
  const plan = (body: string) => `plan "Corners" {
  units mm
  grid 0
  paper A3 landscape
  scale 1:100
  dims auto walls
  ${body}
}`;
  const outer = { minX: 0, minY: 0, maxX: 7520, maxY: 8000 };
  const across = ["720", "6140", "660"];
  const down = ["720", "6560", "720"];
  const expected = { top: across, bottom: across, left: down, right: down };
  const placed = (at: string, body = walls()) =>
    scene(plan(`component bay() { ${body}\n  }\n  place bay() as a at ${at}`));
  const turned = { ...outer, maxX: 8000, maxY: 7520 };
  const back = ["660", "6140", "720"];

  it("reads the same four chains as the aligned corners, without a separate 660 figure", () => {
    const aligned = walls(0).replace("(7190,330) (7190,7670)", "(7190,360) (7190,7640)");
    expect(chains(scene(plan(aligned)), outer)).toEqual(expected);
    const s = scene(plan(walls()));
    expect(chains(s, outer)).toEqual(expected);
    expect(s.nodes.filter((n) => n.layer === "dims" && n.prim.t === "text" && n.prim.value === "660")).toHaveLength(2);
  });

  it("requires the written endpoint to reach the inner face even when the drawn cap projects farther", () => {
    for (const gap of [1, 330, 330.01, 331, 690]) {
      const c = chains(scene(plan(walls(gap))), outer);
      const spans = gap <= 330 ? across : ["720", "6800"];
      expect(c.top, `gap ${gap}`).toEqual(spans);
      expect(c.bottom, `gap ${gap}`).toEqual(spans);
    }
  });

  for (const [name, body, east] of [
    [
      "a partition",
      `${walls()}\n  wall partition thickness 100 { (4680,4000) (7190,4000) }`,
      ["720", "3230", "100", "3230", "720"],
    ],
    ["the opposite wall", walls().replace("(7160,7640)", "(7190,7640)"), down],
  ] as const) {
    it(`finds the short run on all four sides when ${name} spans the corner centreline`, () => {
      expect(chains(scene(plan(body)), outer)).toEqual({ ...expected, right: east });
      expect(chains(placed("(8000,0) rotate 90", body), turned)).toEqual({
        top: down,
        bottom: east,
        left: across,
        right: across,
      });
      expect(chains(placed("(7520,8000) rotate 180", body), outer)).toEqual({
        top: back,
        bottom: back,
        left: east,
        right: down,
      });
      expect(chains(placed("(0,7520) rotate 270", body), turned)).toEqual({
        top: east,
        bottom: down,
        left: back,
        right: back,
      });
    });
  }

  it("keeps contact at the inner face after a 0.1 mm translation", () => {
    // 4100.1 - 4000.1 rounds just above the 100 mm half-width.
    for (const d of [0, 0.1]) {
      const src = plan(`
  wall exterior thickness 200 { (${d},${d}) (${4000 + d},${d}) }
  wall exterior thickness 200 { (${4100 + d},${d}) (${4100 + d},${4000 + d}) }
  wall exterior thickness 200 { (${d},${4000 + d}) (${4000 + d},${4000 + d}) }
  wall exterior thickness 200 { (${d},${d}) (${d},${4000 + d}) }`);
      const c = chains(scene(src), { minX: d - 100, minY: d - 100, maxX: 4200 + d, maxY: 4100 + d });
      expect(c.top).toEqual(["200", "3900", "200"]);
      expect(c.bottom).toEqual(["200", "3900", "200"]);
    }
  });

  it("splits the 2790 run after a partition into 2130 clear and 660 of wall", () => {
    const src = plan(`${walls()}
  wall partition thickness 100 { (4680,360) (4680,4000) }
  opening at (2500,360) width 900 wall n`);
    const c = chains(scene(src), outer);
    expect(c.top).toEqual(["720", "3910", "100", "2130", "660"]);
    expect(c.bottom).toEqual(across);
  });

  it("turns and reflects both short corners with the component", () => {
    expect(chains(placed("(7520,0) mirror x"), outer)).toEqual({ ...expected, top: back, bottom: back });
    for (const [at, run] of [
      ["(8000,0) rotate 90", across],
      ["(8000,7520) rotate 90 mirror x", back],
    ] as const) {
      expect(chains(placed(at), turned)).toEqual({ top: down, bottom: down, left: run, right: run });
    }
  });

  it("reads the recessed leg even when the opposite wall ends closer", () => {
    const ell = plan(`
  wall exterior thickness 200 { (7970,0) (0,0) (0,6000) (4000,6000) (4000,3000) (7960,3000) }
  wall exterior thickness 200 { (8000,0) (8000,3000) }`);
    const c = chains(scene(ell), { minX: -100, minY: -100, maxX: 8100, maxY: 6100 });
    expect(c.top).toEqual(["200", "7800", "200"]);
    expect(c.bottom).toEqual(["200", "3800", "200", "3800", "200"]);
  });

  it("keeps the short corners of an enclosed courtyard off all four outer chains", () => {
    const src = plan(`
  wall exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  wall exterior thickness 200 { (2030,2000) (5970,2000) }
  wall exterior thickness 200 { (6000,2030) (6000,5970) }
  wall exterior thickness 200 { (5970,6000) (2030,6000) }
  wall exterior thickness 200 { (2000,5970) (2000,2030) }`);
    const run = ["200", "7800", "200"];
    expect(chains(scene(src), { minX: -100, minY: -100, maxX: 8100, maxY: 8100 })).toEqual({
      top: run,
      bottom: run,
      left: run,
      right: run,
    });
  });

  it("requires contact across the partition end and preserves straight and curved outlines at its centre", () => {
    const meets = (run: string, y = 100) => {
      const src = plan(`wall exterior thickness 200 { ${run} }
  wall partition thickness 100 { (4000,${y}) (4000,3000) }`);
      scene(src);
      const ir = resolve(parse(src).plan!).ir;
      return wallsMeetingFacade(ir.walls, sideGeoms(ir, measureExtent(ir)!).top).some((w) => w.v === 4000);
    };
    const short = "(0,0) (3970,0)";
    expect(meets(short)).toBe(true);
    expect(meets(short, 4100.1 - 4000.1)).toBe(true);
    expect(meets(short, 100.01)).toBe(false);
    expect(meets(short, 101)).toBe(false);
    expect(meets("(0,0) (3949,0)")).toBe(false);
    // Keep an existing contact at x=4000. An inner short run cannot override the outline either.
    expect(meets("(0,-1000) (3970,-1000) (3970,0) (8000,0)")).toBe(true);
    expect(meets(`${short} (3970,-1000) (8000,-1000)`)).toBe(false);
    expect(meets(`${short} arc (7970,0) radius 2000`)).toBe(false);
    // Extending this almost vertical run to x=4000 puts its line at y=100, far past its end.
    expect(meets("(3969,-3000) (3970,-2900)")).toBe(false);
  });

  it("exports the north chain's actual DXF endpoints and rebuilds the chain from Plan JSON", () => {
    const src = plan(walls());
    const north = dxfRecords(dxfSection(toDxf(scene(src)), "ENTITIES"))
      .filter((r) => r.type === "DIMENSION" && Number(groupOf(r, 21)) > 0)
      .map((r) => [Number(groupOf(r, 14)), Number(groupOf(r, 13))]);
    expect(north).toEqual([
      [0, 720],
      [720, 6860],
      [6860, 7520],
    ]);
    const { json } = planToJson(src);
    expect(json?.dims_auto).toBe("walls");
    expect(json?.dims).toBeUndefined();
    expect(chains(scene(planJsonToArch(json!).source!), outer)).toEqual(expected);
  });

  it("keeps the overall lengths and separate thickness figures under all", () => {
    const src = plan(walls()).replace("dims auto walls", "dims auto all");
    const { json } = planToJson(src);
    expect(json?.dims_auto).toBe("all");
    for (const input of [src, planJsonToArch(json!).source!]) {
      const values = scene(input).nodes.flatMap((n) =>
        n.layer === "dims" && n.prim.t === "text" ? [n.prim.value] : [],
      );
      expect(values.sort()).toEqual(["660", "720", "7520", "8000"]);
    }
  });
});

/**
 * Card SR7.1n: a drum inside the shell, a full circle of two arcs, and a full-height partition at
 * x 4000, where the drum's along-span (x 3900 … 8100, its band) covers it: the line x 4000 crosses the
 * drum's band only between y 3860 and 5140, far behind the north and south facades. The facade
 * profile once declined at any position a curve's span covered, wherever across the curve stood, so
 * the partition was on no chain and its thickness was lettered on its own.
 */
const DRUM = `plan "D" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto walls
  wall id=shell exterior thickness 300 { (0,0) (12000,0) (12000,9000) (0,9000) close }
  wall id=drum partition thickness 200 { (8000,4500) arc (4000,4500) radius 2000 arc (8000,4500) radius 2000 }
  wall id=p partition thickness 100 { (4000,0) (4000,9000) }
}`;

/** The control: a bay curving out of the north facade, and a partition meeting the bay at x 6000. */
const BAY = `plan "B" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto walls
  wall id=shell exterior thickness 300 { (0,0) (4000,0) arc (8000,0) radius 2000 (12000,0) (12000,9000) (0,9000) close }
  wall id=p partition thickness 100 { (6000,-2000) (6000,9000) }
}`;

describe("a walls chain reads a partition where a curve's span covers it but the curve stands behind (card SR7.1n)", () => {
  it("puts the partition under the drum's span on the north and south chains, and letters no 100 of its own", () => {
    const s = scene(DRUM);
    const c = chains(s, { minX: -150, minY: -150, maxX: 12150, maxY: 9150 });
    expect(c.bottom).toEqual(["300", "3800", "100", "7800", "300"]);
    expect(c.top).toEqual(["300", "3800", "100", "7800", "300"]);
    expect(c.left).toEqual(["300", "8700", "300"]);
    expect(c.right).toEqual(["300", "8700", "300"]);
    // The chains state the 100: no thickness figure stands inside the building.
    const inside = s.nodes.filter(
      (n) =>
        n.layer === "dims" &&
        n.prim.t === "text" &&
        n.prim.at.x > 0 &&
        n.prim.at.x < 12000 &&
        n.prim.at.y > 0 &&
        n.prim.at.y < 9000,
    );
    expect(inside).toEqual([]);
  });

  it("reads which facade a curve stands in front of from its shape, on each side on its own", () => {
    const c = chains(scene(BAY), { minX: -150, minY: -2150, maxX: 12150, maxY: 9150 });
    // North: the bay IS the facade at x 6000, a curve, so the partition meeting it is on no chain.
    expect(c.top).toEqual(["300", "11700", "300"]);
    // South: the bay stands about 11 m behind the south wall at x 6000, so the partition meets that wall.
    expect(c.bottom).toEqual(["300", "5800", "100", "5800", "300"]);
    // West and east: the north wall's runs at y 0 meet the two side walls, though the bay's span
    // (y -2150 … 150) covers y 0: the bay stands nearly 4 m inside each of them there.
    expect(c.left).toEqual(["1850", "300", "8700", "300"]);
    expect(c.right).toEqual(["1850", "300", "8700", "300"]);
  });

  it("is drawing only: describe() and lint() read the drum plan the same with or without the chains", () => {
    const without = DRUM.replace("  dims auto walls\n", "");
    expect(JSON.stringify(describePlan(DRUM))).toBe(JSON.stringify(describePlan(without)));
    // The drafting rules that read the sheet may see the chains; no other rule moves.
    const codes = (src: string) =>
      lint(src)
        .filter((d) => d.code !== "W_ANNOTATION_OVERLAP" && d.code !== "W_DIM_THICKNESS_UNPLACED")
        .map((d) => `${d.code} ${d.message}`);
    expect(codes(DRUM)).toEqual(codes(without));
  });

  it("a straight wall that runs on past a curve's end is no facade in front of the curve", () => {
    // A rounded south-east corner (centre (10000,7000), radius 2000) and a partition at y 8000 that
    // runs to x 11950, past the corner's outer face (x 11903 at y 8000). At x 11940 the corner's band
    // reaches y 7927 and the partition's face stands at y 8050, but the partition runs into the curve
    // and on through it: the curve is the outline there, and the facade declines, as without the stub.
    const STUB = `plan "S" {
  units mm
  wall id=shell exterior thickness 300 { (0,0) (12000,0) (12000,7000) arc (10000,9000) radius 2000 (0,9000) close }
  wall id=p partition thickness 100 { (0,8000) (11950,8000) }
}`;
    const profile = facadeProfile(resolve(parse(STUB).plan!).ir.walls, "h");
    for (const v of [11800, 11900, 11940]) expect(facadeAt(profile, 1, v), `${v}`).toBeNull();
  });

  it("puts an opening under an inner curve's span on its facade's openings chain", () => {
    // A notched north facade (the notch from x 5000 to 7000) and a drum inside: the window at x 2000
    // stands under the drum's span (x 400 … 4600), the drum far behind the facade there.
    const notched = (drum: boolean) => `plan "N" {
  units mm
  paper A3 landscape
  scale 1:100
  dims auto
  wall id=shell exterior thickness 300 { (0,0) (5000,0) (5000,2000) (7000,2000) (7000,0) (12000,0) (12000,9000) (0,9000) close }
  ${drum ? "wall id=drum partition thickness 200 { (4500,4500) arc (500,4500) radius 2000 arc (4500,4500) radius 2000 }" : ""}
  window at (2000,0) width 1200 wall shell
  window at (9500,0) width 1200 wall shell
}`;
    const north = (src: string) =>
      scene(src).nodes.flatMap((n) =>
        n.layer === "dims" && n.prim.t === "text" && n.prim.at.y < -300
          ? [`${n.prim.value}@${Math.round(n.prim.at.x)}`]
          : [],
      );
    expect(north(notched(true))).toEqual(north(notched(false)));
    expect(north(notched(true))).toContain("1200@2000");
  });
});
