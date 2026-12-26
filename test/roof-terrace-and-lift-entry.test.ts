/**
 * How a person coming up from below gets onto a storey (product roadmap RM9.532): a door onto a deck on
 * the roof of a storey below is no way in, and a lift car is stepped out of on a side with floor in front.
 */
import { describe as suite, expect, it } from "vitest";
import { buildDoorAccessGraph } from "../src/analyze/access-graph.js";
import { MAX_ROOF_DECK_STEPS } from "../src/analyze/storey-walk.js";
import { computeCirculationOverlay } from "../src/analyze/circulation-overlay.js";
import { compile, describe, lint, lintWithCoverage } from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { liftSides } from "../src/lift-sides.js";
import type { RVertical } from "../src/vertical.js";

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

  it("reads a deck as ground, for every door onto it, where one of them stands past the storey below", () => {
    // A house on a slope: the garage below is 6000 wide, the terrace runs on past it to the ground.
    const hill = (x: number, deck = "outdoor deck at (0,8150) size 10000x2000"): string => `plan "H" {
  units mm
  height 2800
  level 1 "Garage" {
    wall id=g exterior thickness 300 { (0,0) (6000,0) (6000,11000) (0,11000) close }
    room id=gar at (0,0) size 6000x11000 label "Garage" uses garage
    door garage on gar.left at center width 2400
    stair id=st at (1500,2400) size 1000x3400 dir up
  }
  level 2 "House" {
${shell(8000)}    room id=hall at (0,0) size 10000x8000 label "Hall" uses hall
    door id=front at (${x},8000) width 1000 wall shell
    door id=side at (2000,8000) width 900 wall shell
    stair id=st at (1500,2400) size 1000x3400 dir down
    void id=v at (1500,2400) size 1000x3400
    ${deck}
  }
}
`;
    const ways = (src: string): unknown => describe(src).levels![1]!.access.mainEntrance?.candidates;
    expect(compile(hill(7000)).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ways(hill(7000))).toEqual(["front", "side"]);
    // Both over the garage: neither is.
    expect(ways(hill(5000))).toEqual([]);
    // The one past it onto a deck of its own: the other deck stays a roof.
    const apart = "outdoor deck at (0,8150) size 5000x2000\n    outdoor deck at (6300,8150) size 3700x2000";
    expect(ways(hill(7000, apart))).toEqual(["front"]);
    expect(codes(hill(7000))).not.toContain("W_EXTERIOR_DOOR_ONTO_ROOF");
  });

  it("starts no walk from it on a storey with a door from the ground too", () => {
    const src = (extra: string): string =>
      terrace(`door id=f on land.left at 1200 from start width 1000 swing into land\n    ${extra}`);
    const starts = (s: string): string[] =>
      describe(s).levels![1]!.circulation!.rooms.map(
        (r) => r.entranceId ?? describe(s).levels![1]!.circulation!.entranceId,
      );
    expect(starts(src(DECK))).toEqual(["f", "f"]);
    // The walks are those of the storey whose bedroom has no door to the terrace.
    const shut = src("").replace(/ {4}door id=t on .*\n/, "");
    expect(walks(src(DECK))).toEqual(walks(shut));
    expect(walks(src(""))).toEqual(walks(shut));
    expect(codes(src(DECK))).not.toContain("W_ENTRANCE_INTO_PRIVATE");
    // The drawn walks too (without the deck, which sets the sheet's scale).
    const drawn = (s: string): string => {
      const page = (o?: { overlays: ["circulation"] }) => compile(s, o).pages![1]!.scene.nodes;
      return JSON.stringify(page({ overlays: ["circulation"] }).slice(page().length));
    };
    expect(drawn(shut).length).toBeGreaterThan(100);
    expect(drawn(src(""))).toBe(drawn(shut));
  });

  it("is the way in to a flat over a shop that an outside stair comes up to", () => {
    // The flat stands back from the shop's front; `terr` is on the shop's roof.
    const flat = (at: string, upstairs = "", shop = ""): string => `plan "F" {
  units mm
  height 2800
  level 1 "Shop" {
${shell(11000)}    room id=shop at (0,0) size 10000x11000 label "Shop"
    door id=street on shop.left at 7000 from start width 1000 swing into shop
    stair id=st at ${at} size 1000x3400 dir up
    ${shop}
  }
  level 2 "Flat" {
${shell(8000)}    room id=liv at (0,0) size 10000x8000 label "Living" uses living
    door id=own on liv.bottom at center width 1000 swing into liv
    outdoor deck id=terr at (0,8150) size 10000x2850
    stair id=st at ${at} size 1000x3400 dir down
    ${upstairs}
  }
}
`;
    const liv = (src: string) => describe(src).levels![1]!.access.rooms.find((r) => r.id === "liv")!;
    const inside = "stair id=in at (1500,2400) size 1000x3400";
    // Beside the shop with its head on the deck, then flush against the deck's edge.
    for (const at of ["(9400,9500)", "(10000,7600)"]) {
      const on = flat(at).replace(/room id=shop at \(0,0\) size 10000x11000/, "room id=shop at (0,0) size 9000x9000");
      expect(
        compile(on).diagnostics.filter((d) => d.severity === "error"),
        at,
      ).toEqual([]);
      const both = flat(at, `${inside} dir down\n    void at (1500,2400) size 1000x3400`, `${inside} dir up`).replace(
        /room id=shop at \(0,0\) size 10000x11000/,
        "room id=shop at (0,0) size 9000x9000",
      );
      for (const src of [on, both]) {
        expect(codes(src), at).not.toContain("W_ROOM_UNREACHABLE");
        expect(codes(src), at).not.toContain("W_NO_ENTRANCE");
        expect(liv(src), at).toMatchObject({ reachable: true, depthFromEntrance: 1 });
      }
    }
    // Off the deck, in no room: it lands nobody in the flat, so the flat's one door keeps its role.
    const off = flat("(12000,1000)");
    expect(codes(off)).not.toContain("W_ROOM_UNREACHABLE");
    expect(liv(off).reachable).toBe(true);
    // With a stair indoors too, the flat is reached by that one and the terrace door is no way in.
    const two = flat("(12000,1000)", `${inside} dir down\n    void at (1500,2400) size 1000x3400`, `${inside} dir up`);
    expect(codes(two)).not.toContain("W_ROOM_UNREACHABLE");
    expect(liv(two).reachable).toBe(true);
    expect(describe(two).levels![1]!.circulation!.rooms.map((r) => r.entranceId ?? "in")).toEqual(["in"]);
  });

  it("agrees with lint and the walk on a room with a balcony door and a roof-deck door", () => {
    const BALCONY =
      "outdoor balcony id=bal at (10150,1000) size 1500x3000\n    door id=b on bed.right at 2000 from start width 900 swing into bed";
    const front = "door id=f on land.left at 1200 from start width 1000 swing into land";
    const noWindow = (s: string): string => s.replace(/ {4}window on bed.right .*\n/, "");
    // A door from the ground on the landing; the bedroom has its two outside doors and no other.
    const own = noWindow(terrace(`${DECK}\n    ${front}\n    ${BALCONY}`, ""));
    // No door from the ground: the landing and the bedroom join over one balcony, and the bedroom has the deck too.
    const wrap = noWindow(
      terrace(
        `${DECK}\n    outdoor balcony id=bal at (0,-1650) size 10000x1500\n    door id=b on bed.top at 2000 from start width 900 swing into bed\n    door id=b2 on land.top at 2000 from start width 900 swing into land`,
        "",
      ),
    );
    for (const src of [own, wrap]) {
      expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      const said = lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE").length;
      expect(unreached(src)).toHaveLength(said);
      expect(unreached(src)).toEqual([]);
    }
    // The terrace door changes neither answer.
    for (const src of [own, wrap]) {
      const shut = src.replace(/ {4}door id=t on .*\n/, "");
      const access = (s: string) => describe(s).levels![1]!.access.rooms;
      expect(access(src)).toEqual(access(shut));
    }
  });

  it("is never the main entrance, nor a candidate for it", () => {
    // No stair from below: the storey is named an entrance of its own.
    const src = terrace(`door id=f on land.left at 1200 from start width 1000 swing into land\n    ${DECK}`)
      .replace(/ {4}stair id=st .*\n/g, "")
      .replace(/ {4}void .*\n/, "")
      .replace('label "Bedroom" uses bedroom', 'label "Living" uses living');
    expect(describe(src).levels![1]!.access.mainEntrance).toMatchObject({
      door: "f",
      basis: "entry-room",
      candidates: ["f"],
    });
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

  it("starts from both flanks where the shaft is open on both", () => {
    const both = `${SHAFT}\n    opening at (4050,7100) width 1000 wall nb\n    opening at (2450,7100) width 1000 wall nl`;
    const one = `${SHAFT}\n    opening at (4050,7100) width 1000 wall nb`;
    const [near, far] = [walks(lift("(2500,6350)", both)), walks(lift("(2500,6350)", one))];
    // The bedroom is on the right: the way to it is the same. The landing is reached sooner by the left one.
    expect(near.find(([id]) => id === "bed")).toEqual(far.find(([id]) => id === "bed"));
    expect(near.find(([id]) => id === "land")![1]).toBeLessThan(far.find(([id]) => id === "land")![1]);
    expect(skips(lift("(2500,6350)", both))).not.toContain("circulation:arrival-no-floor");
  });

  it("anchors the drawn walk in the middle of a car open on both flanks, so a mirrored plan mirrors it", () => {
    const at = (x: number): unknown => {
      const room = { kind: "room", id: "r", at: { x: 0, y: 0 }, size: { w: 8000, h: 6000 } } as unknown as RRoom;
      const run = { kind: "elevator", id: "e", at: { x, y: 2000 }, size: { w: 1500, h: 1500 } } as unknown as RVertical;
      const arrivals = [
        {
          run,
          flight: run,
          edges: ["right" as const, "left" as const],
          room: "r",
          from: { below: true, above: false },
        },
      ];
      const access = buildDoorAccessGraph([room], [], 1);
      return computeCirculationOverlay([room], [], [], [], [], access, 1, undefined, [run], [], arrivals)!.entranceAt;
    };
    expect(at(1000)).toEqual({ x: 1750, y: 2750 });
    expect(at(5500)).toEqual({ x: 6250, y: 2750 }); // 8000 - 1750
  });

  it("measures a doorway in the shaft by its own two ends", () => {
    for (const [at, width, open] of [
      [3340, 900, true],
      [3340, 800, true],
      [3250, 700, true],
      [3250, 600, true],
      [3250, 598, false],
    ] as const) {
      const src = lift("(2500,6350)", `${SHAFT}\n    opening at (${at},6300) width ${width} wall nb`);
      expect(skips(src).includes("circulation:arrival-no-floor"), `${at} ${width}`).toBe(!open);
    }
  });

  it("opens only onto the lift's own room, where the walk starts", () => {
    // No wall between the two rooms; the lift stands in the lower one, against its bottom wall.
    const src = `plan "O" {
  units mm
  height 3000
  level 1 {
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=hall at (0,0) size 6000x6000 label "Hall" uses hall
    door on hall.left at 2000 from start width 1000
    elevator id=e at (4000,4000) size 1500x1500
  }
  level 2 {
    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
    room id=land at (0,0) size 6000x4000 label "Landing" uses circulation
    room id=sit at (0,4000) size 6000x2000 label "Sitting" uses living
    elevator id=e at (4000,4000) size 1500x1500
  }
}
`;
    expect(skips(src)).not.toContain("circulation:arrival-no-floor");
    expect(walks(src).map(([id]) => id)).toEqual(["sit"]);
  });

  it("turns with the plan", () => {
    const storey = (name: string, door: string): string => `  component ${name}() {
    wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=p partition thickness 100 { (5000,0) (5000,6000) }
    room id=land at (0,0) size 5000x6000 label "Landing"
    room id=b at (5000,0) size 3000x6000 label "Study"
    door at (5000,3000) width 900 wall p
    elevator id=e at (2000,4350) size 1500x1500
    ${door}
  }
`;
    const placed = (turn: string): string => `plan "R" {
  units mm
  height 3000
${storey("g", "door id=front at (0,1500) width 1000 wall s")}${storey("c", "")}
  level 1 { place g() as k at (0,0) ${turn} }
  level 2 { place c() as k at (0,0) ${turn} }
}
`;
    const turned = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
    const all = turned.map((x) => {
      const src = placed(x);
      expect(
        compile(src).diagnostics.filter((d) => d.severity === "error"),
        x,
      ).toEqual([]);
      return walks(src);
    });
    expect(all[0]).toHaveLength(2);
    for (const [i, w] of all.entries()) expect(w, turned[i]).toEqual(all[0]);
  });

  it("walks every upper storey of a lift from the side with floor", () => {
    const two = lift("(2500,6350)");
    const three = two.replace(
      /\}\n$/,
      `${two.slice(two.indexOf('  level 2 "First"'), -2).replace('level 2 "First"', 'level 3 "Second"')}}\n`,
    );
    expect(walks(three, 2)).toEqual(walks(two));
    expect(walks(three, 3)).toEqual(walks(two));
  });

  const rect = { x: 1000, y: 1000, w: 1500, h: 1500 };
  const car = [{ id: "l", rect, tail: "bottom" as const, room: "r" }];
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
    expect(sides()).toEqual(["bottom"]);
    expect(sides(below)).toEqual(["top"]);
    expect(sides(below, above)).toEqual(["right", "left"]);
    expect(sides(below, above, left)).toEqual(["right"]);
    expect(sides(below, above, left, right)).toEqual(["bottom"]);
  });

  it("needs the floor a body deep and a body wide", () => {
    expect(sides(block(0, 3100, 6000, 100))).toEqual(["bottom"]); // 600 mm of floor
    expect(sides(block(0, 3099, 6000, 100))).toEqual(["top"]);
    expect(sides(block(1000, 2500, 750, 500))).toEqual(["bottom"]); // 750 mm of width
    expect(sides(block(1000, 2500, 900, 500))).toEqual(["bottom"]); // 600
    expect(sides(block(1000, 2500, 901, 500))).toEqual(["top"]);
  });

  it("keeps the conventional side past its counted work", () => {
    const around = { rooms: [room], walls: [], connectors: [], voids: [below], runs: [] };
    // 30 gaps are 31 ways out, each reading the room and the void (3 with itself); the storey's 2 things are read once a side.
    const least = Array.from({ length: 2000 }, (_, i) => i).find(
      (n) => liftSides(car, around, n).get("l")![0] === "top",
    )!;
    expect(least).toBeGreaterThan(60);
    expect(least).toBeLessThan(200);
    for (const n of [0, 1, least - 1]) expect(liftSides(car, around, n).get("l")).toEqual(["bottom"]);
    // One lift past the count and none is turned.
    const cars = [0, 1].map((k) => ({ ...car[0]!, id: `l${k}` }));
    expect([...liftSides(cars, around, 2 * least - 1).values()]).toEqual([["bottom"], ["bottom"]]);
    expect([...liftSides(cars, around, 2 * least).values()]).toEqual([["top"], ["top"]]);
  });
});
