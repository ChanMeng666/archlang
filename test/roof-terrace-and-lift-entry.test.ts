/**
 * How a person coming up from below gets onto a storey (product roadmap RM9.532): a door onto a deck on
 * the roof of a storey below is no way in, and a lift car is stepped out of on a side with floor in front.
 */
import { describe as suite, expect, it } from "vitest";
import { MAX_ROOF_DECK_STEPS } from "../src/analyze.js";
import { compile, describe, lint, lintWithCoverage } from "../src/index.js";
import { liftSides } from "../src/lift-sides.js";

const codes = (src: string): string[] => lint(src).map((d) => d.code!);
const walks = (src: string, level = 2): Array<[string, number]> =>
  describe(src)
    .levels!.find((l) => l.level === level)!
    .circulation!.rooms.map((r) => [r.roomId, r.walkDistanceMm]);
const unreached = (src: string): string[] =>
  describe(src).levels!.flatMap((l) => l.access.rooms.filter((r) => !r.reachable).map((r) => r.id));

const shell = (d: number): string =>
  `    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,${d}) (0,${d}) close }\n`;
const DECK = 'outdoor deck id=roof at (4000,8150) size 6000x2850 label "Roof terrace"';
/** A house whose upper bedroom has a door over the roof of the deeper ground floor, with `extra` upstairs. */
const terrace = (extra: string, partition = "door on p1 at 1500 width 900 swing into bed"): string => `plan "T" {
  units mm
  height 2800
  level 1 "Ground" {
${shell(11000)}    room id=hall at (0,0) size 10000x11000 label "Hall" uses hall
    door on hall.left at 7000 from start width 1000 swing into hall
    stair id=st at (1500,2400) size 1000x3400 dir up
  }
  level 2 "First" {
${shell(8000)}    wall id=p1 partition thickness 100 { (4000,0) (4000,8000) }
    room id=land at (0,0) size 4000x8000 label "Landing" uses circulation
    room id=bed at (4000,0) size 6000x8000 label "Bedroom" uses bedroom
    ${partition}
    window on bed.right at center width 1500
    door id=t on bed.bottom at center width 900 swing into bed
    stair id=st at (1500,2400) size 1000x3400 dir down
    void id=v at (1500,2400) size 1000x3400
    ${extra}
  }
}
`;

suite("a door onto a roof terrace is no way in (RM9.532)", () => {
  it("leaves no warning once the deck its own hint asks for is drawn, and moves no walk", () => {
    expect(codes(terrace(""))).toEqual(["W_EXTERIOR_DOOR_ONTO_ROOF"]);
    expect(codes(terrace(DECK))).toEqual([]);
    expect(walks(terrace(DECK))).toEqual(walks(terrace("")));
    expect(describe(terrace(DECK)).levels![1]!.access.hasEntrance).toBe(true);
  });

  it("reads a deck joined to the ground as the ground, as before", () => {
    const ground = [
      'outdoor paving at (4000,8150) size 6000x2850 label "Garden"',
      `${DECK}\n    outdoor lawn at (4000,11000) size 6000x3000`,
      // Through a second deck.
      `${DECK}\n    outdoor deck at (4000,11000) size 6000x1000\n    outdoor lawn at (4000,12000) size 6000x3000`,
      `${DECK} steps down bottom risers 3 going 300`,
    ];
    for (const g of ground) {
      expect(
        compile(terrace(g)).diagnostics.filter((d) => d.severity === "error"),
        g,
      ).toEqual([]);
      expect(codes(terrace(g)), g).toContain("W_ENTRANCE_INTO_PRIVATE");
    }
    // A corner alone joins nothing, and a planting bed stands on a terrace too.
    for (const g of [
      `${DECK}\n    outdoor lawn at (10000,11000) size 3000x3000`,
      `${DECK}\n    outdoor planting at (4000,10000) size 6000x1000`,
    ])
      expect(codes(terrace(g)), g).not.toContain("W_ENTRANCE_INTO_PRIVATE");
  });

  it("keeps a room reached only across the terrace reachable", () => {
    // The bedroom's one other door is taken away; the landing has a door onto the same deck.
    const wide = 'outdoor deck id=roof at (0,8150) size 10000x2850 label "Roof terrace"';
    const landDoor = "door id=t2 on land.bottom at center width 900 swing into land";
    expect(unreached(terrace(`${wide}\n    ${landDoor}`, ""))).toEqual([]);
    expect(codes(terrace(`${wide}\n    ${landDoor}`, ""))).not.toContain("W_ROOM_UNREACHABLE");
    // Two decks apart are two places.
    const apart = `outdoor deck at (4500,8150) size 5500x2850\n    outdoor deck at (0,8150) size 3500x2850\n    ${landDoor}`;
    expect(unreached(terrace(apart, ""))).toEqual(["bed"]);
  });

  it("reads the doors onto one deck alike where part of it stands past the roof", () => {
    // The ground floor is 6000 wide where the deck is 10000: the bedroom's door is past its edge.
    const src = terrace(
      "outdoor deck id=roof at (0,8150) size 10000x2850\n    door id=t2 on land.bottom at center width 900 swing into land",
    )
      .replace(
        shell(11000),
        "    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (6000,8000) (6000,11000) (0,11000) close }\n",
      )
      .replace(
        "room id=hall at (0,0) size 10000x11000",
        "room id=hall polygon (0,0) (10000,0) (10000,8000) (6000,8000) (6000,11000) (0,11000)",
      );
    expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(codes(src)).not.toContain("W_ENTRANCE_INTO_PRIVATE");
    expect(unreached(src)).toEqual([]);
  });

  it("keeps a deck door that is the storey's only arrival a way in", () => {
    const src = terrace(DECK)
      .replace(/ {4}stair id=st .*\n/g, "")
      .replace(/ {4}void .*\n/, "");
    expect(codes(src)).not.toContain("W_NO_ENTRANCE");
    expect(unreached(src)).toEqual([]);
  });

  it("stops at its counted work, where a deck is ground again", { timeout: 30_000 }, () => {
    // 2 100 decks apart: more pairs than the count allows, none touching the terrace.
    const many = Array.from(
      { length: 2100 },
      (_, i) => `outdoor deck at (${20000 + (i % 100) * 300},${Math.floor(i / 100) * 300}) size 200x200`,
    );
    expect((many.length * many.length) / 2).toBeGreaterThan(MAX_ROOF_DECK_STEPS);
    const src = terrace([DECK, ...many].join("\n    "));
    expect(describe(src).levels![1]!.access.rooms.find((r) => r.id === "bed")!.depthFromEntrance).toBe(1);
  });
});

/** The storeys of the card's lift plan with the car at `at`, `extra` drawn upstairs. */
const lift = (at: string, extra = ""): string => `plan "L" {
  units mm
  height 3000
  level 1 "Ground" {
${shell(8000)}    room id=hall at (0,0) size 10000x8000 label "Hall" uses hall
    door on hall.left at 4000 from start width 1000 swing into hall
    elevator id=lift at ${at} size 1500x1500
  }
  level 2 "First" {
${shell(8000)}    wall id=p partition thickness 100 { (6000,0) (6000,8000) }
    room id=land at (0,0) size 6000x8000 label "Landing" uses circulation
    room id=bed at (6000,0) size 4000x8000 label "Bedroom" uses bedroom
    door on p at 4000 width 650 swing into bed
    window on bed.right at center width 1500
    elevator id=lift at ${at} size 1500x1500
    ${extra}
  }
}
`;
const skips = (src: string): string[] =>
  lintWithCoverage(src).coverage!.families.flatMap((f) => (f.skipped ?? []).map((k) => `${f.family}:${k.reason}`));
/** Walls round the car against the bottom wall, 50 mm off it. */
const SHAFT =
  "wall id=nb partition thickness 100 { (2450,6300) (4050,6300) (4050,8000) }\n    wall id=nl partition thickness 100 { (2450,6300) (2450,8000) }";

suite("a lift is stepped out of where there is floor (RM9.532)", () => {
  it("walks the storey the same from a car against the bottom wall as from its mirror image", () => {
    const [bottom, top] = [lift("(2500,6350)"), lift("(2500,150)")];
    expect(codes(bottom)).toEqual(["W_DOOR_CLEARANCE", "W_PATH_TOO_NARROW"]);
    expect(codes(bottom)).toEqual(codes(top));
    expect(walks(bottom)).toEqual(walks(top));
  });

  it("goes through the doorway of the car's own shaft, on whichever side it is cut", () => {
    const ahead = lift("(2500,6350)", `${SHAFT}\n    opening at (3250,6300) width 1000 wall nb`);
    const side = lift("(2500,6350)", `${SHAFT}\n    opening at (4050,7100) width 1000 wall nb`);
    for (const src of [ahead, side]) {
      expect(codes(src)).toContain("W_PATH_TOO_NARROW");
      expect(skips(src)).not.toContain("circulation:arrival-no-floor");
    }
  });

  it("says so in the coverage report where no side has floor", () => {
    const src = lift("(2500,6350)", SHAFT);
    expect(codes(src)).not.toContain("W_PATH_TOO_NARROW");
    expect(skips(src)).toContain("circulation:arrival-no-floor");
    expect(skips(lift("(2500,6350)"))).not.toContain("circulation:arrival-no-floor");
  });

  const rect = { x: 1000, y: 1000, w: 1500, h: 1500 };
  const car = [{ id: "l", rect, tail: "bottom" as const }];
  const room = { kind: "room", id: "r", at: { x: 0, y: 0 }, size: { w: 6000, h: 6000 } } as never;
  const block = (x: number, y: number, w: number, h: number) => ({ at: { x, y }, size: { w, h } });
  const sides = (...voids: ReturnType<typeof block>[]) =>
    liftSides(car, { rooms: [room], walls: [], connectors: [], voids, runs: [] }).get("l");
  const [below, above, left, right] = [
    block(1000, 2500, 1500, 500),
    block(1000, 500, 1500, 500),
    block(500, 1000, 500, 1500),
    block(2500, 1000, 500, 1500),
  ];

  it("asks its own side, then the opposite one, then both flanks", () => {
    expect(sides()).toEqual({ edges: ["bottom"] });
    expect(sides(below)).toEqual({ edges: ["top"] });
    expect(sides(below, above)).toEqual({ edges: ["right", "left"] });
    expect(sides(below, above, left)).toEqual({ edges: ["right"] });
    expect(sides(below, above, left, right)).toEqual({ edges: ["bottom"], sealed: true });
  });

  it("needs the floor a body deep and a body wide", () => {
    expect(sides(block(0, 3100, 6000, 100))).toEqual({ edges: ["bottom"] }); // 600 mm of floor
    expect(sides(block(0, 3099, 6000, 100))).toEqual({ edges: ["top"] });
    expect(sides(block(1000, 2500, 750, 500))).toEqual({ edges: ["bottom"] }); // 750 mm of width, read every 187.5
    expect(sides(block(1000, 2500, 950, 500))).toEqual({ edges: ["top"] });
  });

  it("keeps the conventional side past its counted work", () => {
    const around = { rooms: [room], walls: [], connectors: [], voids: [below], runs: [] };
    expect(liftSides(car, around, 71).get("l")).toEqual({ edges: ["bottom"] });
    expect(liftSides(car, around, 72).get("l")).toEqual({ edges: ["top"] });
  });
});
