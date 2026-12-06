/** `dims auto walls` draws a walls chain along each facade: both faces of every wall that meets it, read off the facade's own outline. */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { resolve } from "../src/ir.js";
import { autoDimensions } from "../src/scene-build.js";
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
    // figure, and since every facade carries a chain, the number stands inside, on the floor.
    const free = BAR.replace(
      "  room id=a",
      "  wall id=p3 partition thickness 150 { (6000,500) (6000,2500) }\n  room id=a",
    );
    expect(figuresOf(free).map((dm) => dm.text)).toEqual(["150"]);
    expect(inside(free, "150")).toHaveLength(1);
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
    const src = `plan "N" {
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
}`;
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
