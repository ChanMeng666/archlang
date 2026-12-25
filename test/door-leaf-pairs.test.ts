/**
 * Two door leaves written by hand as a pair are one doorway to the analysis (RM1.3c, RM-D137): one
 * access edge, one entrance, one threshold for the walk, read exactly as `door … double` of the same
 * span is. What is drawn, and the rules about one leaf, still see two doors.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { describe as describePlan, lint, planToJson } from "../src/index.js";
import { EXTERIOR_NODE, resolvePlan } from "../src/analyze.js";
import { doorSwing } from "../src/geometry.js";
import { isDoubleDoorPair } from "../src/geometry/swing-overlap.js";
import type { RDoor } from "../src/ir.js";
import { worldFor } from "./helpers/world.js";

const errors = (src: string): string[] =>
  lint(src)
    .filter((d) => d.severity === "error")
    .map((d) => d.message);

/** A hall and a room behind it, `front` and `inner` the doors into and between them. The exterior
 *  wall runs either way round and the whole plan can stand on its side. */
const plan = (front: string, inner: string, extra = ""): string => `plan "Pair" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
  wall id=mid partition thickness 100 { (0,4000) (10000,4000) }
  room id=hall at (0,0) size 10000x4000 label "Hall" uses hall
  room id=back at (0,4000) size 10000x4000 label "Living" uses living
  ${front}
  ${inner}
  ${extra}
}`;
const DOUBLE_FRONT = "door double id=f at (5000,0) width 2000 wall shell swing into hall";
const PAIR_FRONT = `door id=f at (4500,0) width 1000 wall shell hinge left swing into hall
  door id=f2 at (5500,0) width 1000 wall shell hinge right swing into hall`;
const DOUBLE_INNER = "door double id=n at (3000,4000) width 1800 wall mid swing into back";
const PAIR_INNER = `door id=n at (2550,4000) width 900 wall mid hinge left swing into back
  door id=n2 at (3450,4000) width 900 wall mid hinge right swing into back`;

/** `describe()`'s access and walk, with a pair's own field taken off. */
const walkFacts = (src: string) => {
  const s = describePlan(src);
  return {
    access: { ...s.access, edges: s.access.edges.map(({ leaves: _, ...e }) => e) },
    circulation: s.circulation,
    graph: s.input_graph,
    json: planToJson(src).json!.edges!,
  };
};

suite("a hand-written pair of leaves is one door to the analysis (RM1.3c)", () => {
  it("access, circulation and Plan JSON read it as the `double` door of the same span", () => {
    for (const [f, n] of [
      [PAIR_FRONT, DOUBLE_INNER],
      [DOUBLE_FRONT, PAIR_INNER],
      [PAIR_FRONT, PAIR_INNER],
    ] as const) {
      expect(errors(plan(f, n))).toEqual([]);
      expect(walkFacts(plan(f, n))).toEqual(walkFacts(plan(DOUBLE_FRONT, DOUBLE_INNER)));
    }
  });

  it("one edge names both leaves, the whole doorway and one leaf's clear width", () => {
    const { access, doors } = describePlan(plan(PAIR_FRONT, PAIR_INNER));
    expect(access.entrances).toEqual(["f"]);
    expect(access.mainEntrance).toBeUndefined();
    expect(access.edges.map((e) => [e.doorId, e.leaves, e.nominalWidth, e.estimatedClearWidth])).toEqual([
      ["f", ["f", "f2"], 2000, 940],
      ["n", ["n", "n2"], 1800, 840],
    ]);
    // The elements are still four doors.
    expect(doors.map((d) => d.id)).toEqual(["f", "f2", "n", "n2"]);
  });

  it("source order, not position, says which leaf comes first", () => {
    const swapped = PAIR_FRONT.split("\n").reverse().join("\n");
    expect(describePlan(plan(swapped, PAIR_INNER)).access.edges[0]!.leaves).toEqual(["f2", "f"]);
    expect(describePlan(plan(swapped, PAIR_INNER)).circulation).toMatchObject({
      rooms: describePlan(plan(PAIR_FRONT, PAIR_INNER)).circulation!.rooms.map(({ entranceId: _, ...r }) => r),
    });
  });

  it("unequal leaves make one doorway, passed through the wider leaf", () => {
    const src = plan(
      `door id=f at (4500,0) width 1000 wall shell hinge left
  door id=f2 at (5250,0) width 500 wall shell hinge right`,
      DOUBLE_INNER,
    );
    expect(errors(src)).toEqual([]);
    const e = describePlan(src).access.edges[0]!;
    expect([e.leaves, e.nominalWidth, e.estimatedClearWidth]).toEqual([["f", "f2"], 1500, 940]);
  });

  /** Doors on every kind of run, and whether two of them are the pair `isDoubleDoorPair` names. */
  const cases: Array<[name: string, wall: string, a: string, b: string, paired: boolean]> = [
    [
      "the textbook pair",
      "(0,0) (8000,0)",
      "at (3500,0) width 1000 hinge left",
      "at (4500,0) width 1000 hinge right",
      true,
    ],
    [
      "a wall drawn the other way",
      "(8000,0) (0,0)",
      "at (3500,0) width 1000 hinge right",
      "at (4500,0) width 1000 hinge left",
      true,
    ],
    [
      "an upright wall",
      "(0,0) (0,8000)",
      "at (0,3500) width 1000 hinge left",
      "at (0,4500) width 1000 hinge right",
      true,
    ],
    [
      "a slanted wall",
      "(0,0) (4000,3000)",
      "at (1600,1200) width 1000 hinge left",
      "at (2400,1800) width 1000 hinge right",
      true,
    ],
    [
      "leaves to opposite faces",
      "(0,0) (8000,0)",
      "at (3500,0) width 1000 hinge left swing in",
      "at (4500,0) width 1000 hinge right swing out",
      true,
    ],
    [
      "hinged on the shared jamb",
      "(0,0) (8000,0)",
      "at (3500,0) width 1000 hinge right",
      "at (4500,0) width 1000 hinge left",
      false,
    ],
    [
      "both hinged one way",
      "(0,0) (8000,0)",
      "at (3500,0) width 1000 hinge left",
      "at (4500,0) width 1000 hinge left",
      false,
    ],
    [
      "one millimetre apart",
      "(0,0) (8000,0)",
      "at (3500,0) width 1000 hinge left",
      "at (4501,0) width 1000 hinge right",
      false,
    ],
  ];
  it.each(cases)("%s: the pair is the one the swing rules exempt", (_n, wall, a, b, paired) => {
    const src = `plan "P" {\n  units mm\n  wall id=w exterior thickness 200 { ${wall} }\n  door id=a ${a} wall w\n  door id=b ${b} wall w\n}`;
    const doors = resolvePlan(src).ir!.elements.filter((e): e is RDoor => e.kind === "door");
    expect(doors).toHaveLength(2);
    expect(isDoubleDoorPair(doorSwing(doors[0]!)!, doorSwing(doors[1]!)!)).toBe(paired);
    expect(describePlan(src).access.edges.map((e) => e.leaves)).toEqual(paired ? [["a", "b"]] : [undefined, undefined]);
  });

  it("two pairs side by side are two doorways, and a sliding door or another wall's makes none", () => {
    const four = [2500, 3500, 4500, 5500]
      .map((x, i) => `door id=d${i} at (${x},0) width 1000 wall shell hinge ${i % 2 === 0 ? "left" : "right"}`)
      .join("\n  ");
    expect(describePlan(plan(four, DOUBLE_INNER)).access.edges.map((e) => e.leaves)).toEqual([
      ["d0", "d1"],
      ["d2", "d3"],
      undefined,
    ]);
    const slid = PAIR_FRONT.replace("door id=f2", "door pocket id=f2").replace(" hinge right swing into hall", "");
    expect(describePlan(plan(slid, DOUBLE_INNER)).access.edges.some((e) => e.leaves)).toBe(false);
  });

  it("leaves that join different spaces stay two edges", () => {
    const src = `plan "Split" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,4000) }
  room id=l at (0,0) size 4000x4000 label "Hall" uses hall
  room id=r at (4000,0) size 4000x4000 label "Shop"
  door id=a at (3500,0) width 1000 wall shell hinge left
  door id=b at (4500,0) width 1000 wall shell hinge right
}`;
    const edges = describePlan(src).access.edges;
    expect(edges.map((e) => [e.doorId, e.leaves])).toEqual([
      ["a", undefined],
      ["b", undefined],
    ]);
    expect(new Set(edges.flatMap((e) => e.between))).toEqual(new Set([EXTERIOR_NODE, "l", "r"]));
  });
});

suite("the rules that read a pair's one edge", () => {
  const NARROW = `door id=n at (2650,4000) width 700 wall mid hinge left swing into back
  door id=n2 at (3350,4000) width 700 wall mid hinge right swing into back`;
  const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");

  it("W_PATH_TOO_NARROW names the double door once, and following its hint silences it", () => {
    const src = plan(PAIR_FRONT, NARROW);
    const [d, ...rest] = narrow(src);
    expect(rest).toEqual([]);
    expect(d!.message).toContain('the double door between "Hall" and "Living" (one of its two leaves), 640 mm clear');
    const hint = d!.hints![0]!;
    const m =
      /Write the double door `n` and `n2` make as one `door \.\.\. double` with `width (\d+)` at \((\d+),(\d+)\)/.exec(
        hint,
      )!;
    expect(m, hint).not.toBeNull();
    const fixed = `door double id=n at (${m[2]},${m[3]}) width ${m[1]} wall mid swing into back`;
    expect(errors(plan(PAIR_FRONT, fixed))).toEqual([]);
    expect(narrow(plan(PAIR_FRONT, fixed))).toEqual([]);
  });

  it("a door after a pair still finds its own edge (W_CONNECTOR_AMBIGUOUS)", () => {
    const wall = "wall id=t partition thickness 100 { (7000,0) (7000,4000) }";
    const astride = "door id=astride at (7000,4000) width 900 wall mid";
    const split = plan(PAIR_FRONT, `${astride}`, wall).replace(
      'room id=hall at (0,0) size 10000x4000 label "Hall" uses hall',
      'room id=hall at (0,0) size 7000x4000 label "Hall" uses hall\n  room id=side at (7000,0) size 3000x4000 label "Study" uses office',
    );
    expect(describePlan(split).access.edges.map((e) => e.doorId)).toEqual(["f", "astride"]);
    expect(lint(split).filter((d) => d.code === "W_CONNECTOR_AMBIGUOUS")).toHaveLength(1);
  });

  it("a pair onto water is one door that leads nowhere, and the hint names both leaves", () => {
    const src = plan(PAIR_FRONT, DOUBLE_INNER, "outdoor id=pond water at (0,-4000) size 10000x4000");
    const d = lint(src).find((x) => x.code === "W_NO_ENTRANCE")!;
    expect(d.message).toContain("only door to the outside opens onto water");
    expect(d.hints![0]).toContain("`f` and `f2` open onto");
  });
});

suite("the one shipped example with a pair: museum-wings.arch", () => {
  const s = describePlan(readFileSync("examples/museum-wings.arch", "utf8"), { world: worldFor("examples") });
  it("its main doors are one entrance of three, and the lobby is still entered by one 940 mm leaf", () => {
    expect(s.access.entrances).toEqual(["west.exit", "east.exit", "d_main_w"]);
    expect(s.access.mainEntrance).toEqual({ door: null, basis: "tie", candidates: s.access.entrances });
    expect(s.access.edges.find((e) => e.leaves)).toMatchObject({
      doorId: "d_main_w",
      leaves: ["d_main_w", "d_main_e"],
      nominalWidth: 2000,
      estimatedClearWidth: 940,
    });
    // Entered through the middle of the pair, straight ahead.
    expect(s.circulation!.rooms.find((r) => r.roomId === "hall")).toMatchObject({
      walkDistanceMm: 5700,
      detourRatio: 1,
    });
  });
});
