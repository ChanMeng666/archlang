/**
 * Three readings the access graph's other readers had wrong (RM1.3e): Plan JSON's door onto water,
 * the main entrance of a storey only a DOWN escalator joins to the one below, and the exterior-door
 * hint of `W_ROOM_VIA_PRIVATE` on a storey with no ground outside it.
 */
import { describe, expect, it } from "vitest";
import { checkGraph, describe as describePlan, lint, planToJson } from "../src/index.js";

const SHELL = "wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }";

describe("Plan JSON: a door onto water joins nothing, as in describe().access (RM1.3e)", () => {
  const plan = (ground: string): string => `plan "Pond" {
  units mm
  ${SHELL}
  wall id=p1 partition thickness 100 { (3000,0) (3000,4000) }
  room id=hall at (0,0) size 3000x4000 label "Hall" uses hall
  room id=living at (3000,0) size 6000x4000 label "Living" uses living
  door id=front at (1500,0) width 1000 wall shell
  door id=inner at (3000,2000) width 900 wall p1
  door id=pond at (6000,4000) width 900 wall shell
  ${ground}
}`;
  const WATER = "outdoor id=w water at (3000,4000) size 6000x3000";
  const edges = (src: string) => planToJson(src).json!.edges!.map((e) => [e.from, e.to, e.type]);
  const FRONT = ["exterior", "hall", "front"];
  const INNER = ["hall", "living", "interior"];
  const GARDEN = ["exterior", "living", "front"];

  it("the pond door is no way in, and the graph between rooms is unchanged", () => {
    expect(edges(plan(WATER))).toEqual([FRONT, INNER]);
    expect(describePlan(plan(WATER)).access.entrances).toEqual(["front"]);
    expect(planToJson(plan(WATER)).json!.input_graph).toEqual({ hall: ["living"], living: ["hall"] });
    expect(checkGraph(plan(WATER), { Hall: ["Living"] }).ok).toBe(true);
  });

  it("no ground, a lawn, or a deck drawn over the water keeps it a way in", () => {
    for (const g of [
      "",
      "outdoor id=l lawn at (3000,4000) size 6000x3000",
      `${WATER}\n  outdoor id=d deck at (5000,4000) size 2000x3000`,
    ])
      expect(edges(plan(g)), g).toEqual([FRONT, INNER, GARDEN]);
  });
});

describe("a storey is entered from below only the way its shaft carries (RM1.3e)", () => {
  /** Both storeys have a door from the ground (a hillside); the upper one has a second, into a utility
   *  room, so it has a main entrance to name. */
  const plan = (run: string, l1: string, l2: string): string => `plan "Hillside" {
  units mm
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=hall1 at (0,0) size 10000x8000 label "Hall" uses hall
    door id=front1 at (3000,0) width 1000 wall shell
    ${run} id=e at (3000,2000) size 1200x4000${l1}
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=hw partition thickness 100 { (6000,0) (6000,8000) }
    room id=hall2 at (0,0) size 6000x8000 label "Hall" uses hall
    room id=util at (6000,0) size 4000x8000 label "Utility" uses utility
    door id=d_in at (6000,4000) width 900 wall hw
    outdoor id=g1 paving at (-3000,0) size 3000x8000
    outdoor id=g2 paving at (10000,0) size 3000x8000
    door id=front2 at (0,4000) width 1000 wall shell
    door id=back2 at (10000,4000) width 1000 wall shell
    ${run} id=e at (3000,2000) size 1200x4000${l2}
  }
}`;
  const main = (src: string) => describePlan(src).levels![1]!.access.mainEntrance;
  const NAMED = { door: "front2", basis: "entry-room", candidates: ["front2"] };
  const UPPER = { door: null, basis: "upper-storey", candidates: [] };

  it("a down escalator does not make the storey above it an upper storey", () => {
    expect(main(plan("escalator", " dir down", " dir down"))).toEqual(NAMED);
    // lint() asks the same question: its coverage stops declining for want of a main entrance.
    const codes = (s: string) => lint(s).map((d) => d.code);
    expect(codes(plan("escalator", " dir down", " dir down"))).toEqual(codes(plan("escalator", " dir up", " dir up")));
  });

  it("an up escalator, one that does not say, a stair and a lift do", () => {
    expect(main(plan("escalator", " dir up", " dir up"))).toEqual(UPPER);
    expect(main(plan("escalator", " dir up", " dir down"))).toEqual(UPPER);
    expect(main(plan("stair", " dir up", " dir down"))).toEqual(UPPER);
    expect(main(plan("elevator", "", ""))).toEqual(UPPER);
  });
});

describe("W_ROOM_VIA_PRIVATE offers a door from outside only where there is ground (RM1.3e)", () => {
  const rooms = (first: string): string => `
    ${SHELL}
    wall id=p1 partition thickness 100 { (3000,0) (3000,4000) }
    wall id=p2 partition thickness 100 { (6000,0) (6000,4000) }
    room id=hall at (0,0) size 3000x4000 label "Hall" uses hall
    room id=bed at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
    room id=study at (6000,0) size 3000x4000 label "Study" uses office
    door id=d_bed at (3000,2000) width 900 wall p1
    door id=d_study at (6000,2000) width 900 wall p2
    ${first}`;
  const hints = (src: string, level?: number): string[] =>
    lint(src).find((d) => d.code === "W_ROOM_VIA_PRIVATE" && d.level === level)!.hints!;
  const FROM_OUTSIDE = /a door from outside at least 1000 mm wide there.*reaches it at depth 1\./;

  it("on the ground floor the study's exterior wall is offered", () => {
    const src = `plan "Ground" {\n  units mm${rooms("door id=front at (1500,0) width 1000 wall shell")}\n}`;
    expect(hints(src).some((h) => FROM_OUTSIDE.test(h))).toBe(true);
  });

  it("on a storey only a stair reaches it is not, and the hint does not deny the exterior wall", () => {
    const stair = "stair id=st at (200,300) size 1000x3000";
    const src = `plan "Upstairs" {
  units mm
  level 1 {
    ${SHELL}
    room id=hall at (0,0) size 9000x4000 label "Hall" uses hall
    door id=front at (4500,0) width 1000 wall shell
    ${stair} dir up
  }
  level 2 {${rooms(`${stair} dir down`)}
  }
}`;
    const hs = hints(src, 2);
    expect(hs.some((h) => FROM_OUTSIDE.test(h))).toBe(false);
    expect(hs.join("\n")).not.toMatch(/no exterior wall/);
    expect(hs[0]).toMatch(/so no new door between rooms can fix this: move partitions/);
  });
});
