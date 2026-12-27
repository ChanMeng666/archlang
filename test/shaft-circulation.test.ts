/**
 * Circulation on a storey reached only by a shaft (ADR 0008, `computeCirculation`'s
 * `arrivals`).
 *
 * A storey with no exterior door that a stair, lift or escalator reaches used to have NO
 * circulation facts — `computeCirculation` returned null on `!access.hasEntrance` — while
 * lint's reachability rule already walked it from the room the shaft lands in. So upstairs
 * `W_ROOM_UNREACHABLE` knew where the entrance was and `W_PATH_TOO_NARROW` /
 * `W_CIRCUITOUS_PATH` were silent. The arriving runs are now that storey's entrances: each
 * walk starts in the row of cells in front of the edge a person steps off at — the HEAD of
 * the flight they came by (`arrivalRuns`), never the foot of a flight continuing onward —
 * the doors are walked from the arrival rooms, and the model's `entranceId` is the run's id.
 *
 * Pinned here: the walk starts at the arriving flight's head (hand-derived on a one-room
 * storey; unmoved by the upper run's own direction; moved by the arriving flight's; a middle
 * storey whose flight climbs on; an escalator stepped off at one end only); several arriving
 * runs are a MIN over them; a landing with no door out gives `no_door_route` for the rest,
 * matching lint; the law "no arrivals ⇒ unchanged" over the corpus, with the exact set of
 * storeys the arrivals reach; equivariance under every element of D4; and repair's guard.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { exampleNames } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_TOL } from "../src/analyze.js";
import { buildDoorAccessGraph } from "../src/analyze/access-graph.js";
import { storeyGroundOf } from "../src/analyze/ground-walk.js";
import { buildingRoomReach, storeyGrounded } from "../src/analyze/storey-walk.js";
import { type CirculationModel, computeCirculation, walkedFromShafts } from "../src/analyze/circulation.js";
import { voidPieces } from "../src/elements/void.js";
import { compile, describe as describePlan, lint, repair } from "../src/index.js";
import type { RDoor, RFurniture, ROpening, RRoom, RVoid, ResolvedPlan } from "../src/ir.js";
import { verticalsOf } from "../src/vertical.js";
import { entryEdges } from "../src/vertical-entry.js";
import { type ArrivingRun, arrivalRuns } from "../src/vertical-links.js";
import type { World } from "../src/world.js";

/** A two-storey shell: a hall with the front door and a stair (`dir groundDir`), a living
 *  room; upstairs is `upper`, whose stair (same id `st`) is the only way in. Every coordinate
 *  is a multiple of the 100 mm nav cell. */
const building = (upper: string, groundDir: "up" | "down" = "up"): string => {
  const ground = `
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    room id=hall at (0,0) size 3000x6000 label "Hall" uses hall
    room id=living at (3000,0) size 5000x6000 label "Living" uses living
    door id=front on shell at 23000 width 1000 swing into hall
    door id=dl on hw at 3000 width 900 swing into living
    stair id=st at (200,1000) size 1000x3000 dir ${groundDir}`;
  return `plan "Shaft circulation" {
  units mm
  level 1 "Ground" {${ground}
  }
  level 2 "Upper" {${upper}
  }
}`;
};

/** One room upstairs, the stair in it: the walk is hand-derivable. */
const oneRoom = (dir: "up" | "down", groundDir: "up" | "down" = "up"): string =>
  building(
    `
    wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,6000) (0,6000) close }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    stair id=st at (200,1000) size 1000x3000 dir ${dir}`,
    groundDir,
  );

/** The arrivals `describe()` and lint read, for every storey of `src`. */
const arrivalsOf = (src: string) => {
  const { levels } = resolvePlan(src);
  const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
  const runs = arrivalRuns(
    inputs,
    (n) => storeyGrounded(inputs.find((x) => x.level === n)!.ir, DEFAULT_TOL),
    buildingRoomReach(inputs, DEFAULT_TOL),
  );
  return { levels, runs };
};

const level = (src: string, n: number) => {
  const s = describePlan(src);
  expect(s.ok).toBe(true);
  return s.levels!.find((l) => l.level === n)!;
};

describe("a storey reached only by a stair is walked from the landing", () => {
  it("measures the one room from the head of the flight climbed (hand-derived)", () => {
    // The ground flight is `dir up`, boarded at its foot (the bottom edge), so a person
    // arriving upstairs steps off at its HEAD, the footprint's top edge (y = 1000): the
    // seeds are the cells centred at y = 950, x = 250 … 1150. The room is
    // measured to the free cell nearest its centre (1500, 3000): the column x = 1450 lies
    // within the 300 mm body radius of the flight (x ≤ 1200), so the nearest free cells are
    // (1550, 2950) and (1550, 3050), and the walk reaches (1550, 2950) first — from (1150,
    // 950) four cells east along the open landing, then twenty south: 24 × 100 = 2400 mm.
    // The straight line is hypot(400, 2000) ≈ 2039.6, so the detour is 2400 / 2039.6 = 1.18.
    // The room the run stands in is entered across the run itself: 1000 mm, its width.
    const up = level(oneRoom("down"), 2);
    expect(up.access.hasEntrance).toBe(false);
    expect(up.circulation).toEqual({
      entranceId: "st",
      cellSizeMm: 100,
      bodyRadiusMm: 300,
      rooms: [{ roomId: "landing", walkDistanceMm: 2400, bottleneckClearWidthMm: 1000, detourRatio: 1.18 }],
      routes: [],
    } satisfies CirculationModel);
  });

  it("is not moved by the upper run's own direction: a flight climbing on is boarded elsewhere", () => {
    // Upstairs `dir up` puts that run's own tail (where you board it to climb on) on the
    // bottom edge — not where you arrive. The arrival is still the ground flight's head, and
    // its halo is lifted there too, so the walk is the same 2400 mm.
    expect(level(oneRoom("up"), 2).circulation).toEqual(level(oneRoom("down"), 2).circulation);
    expect(
      arrivalsOf(oneRoom("up"))
        .runs.get(2)
        ?.map((a) => [a.run.id, a.edges]),
    ).toEqual([["st", ["top"]]]);
  });

  it("follows the flight a person came by: a ground run boarded at its top is left at its bottom", () => {
    // A ground flight drawn `dir down` is boarded at its top edge, so its head is the bottom
    // edge (y = 4000) and the seeds are the cells centred at y = 4050: from (1150, 4050) four
    // cells east and ten north to (1550, 3050), 14 × 100 = 1400 mm, over a straight line of
    // hypot(400, 1000) ≈ 1077.0 (detour 1.30) — the walk moved because the landing moved.
    const up = level(oneRoom("down", "down"), 2);
    expect(up.circulation?.entranceId).toBe("st");
    expect(up.circulation?.rooms).toEqual([
      { roomId: "landing", walkDistanceMm: 1400, bottleneckClearWidthMm: 1000, detourRatio: 1.3 },
    ]);
  });

  it("a middle storey is walked from the head of the flight below, not the foot of the flight above", () => {
    // townhouse's shape: ground `dir up`, middle `dir up` (climbing on), top `dir down`. The
    // middle storey is reached from below, so its arrival is the ground flight's head (top);
    // the top storey is reached from the middle one, whose own run is boarded at its foot
    // (bottom), so it too arrives at the top edge.
    const storey = (dir: "up" | "down") => `
    wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,6000) (0,6000) close }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    stair id=st at (200,1000) size 1000x3000 dir ${dir}`;
    const src = `plan "Three storeys" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,6000) (0,6000) close }
    room id=hall at (0,0) size 3000x6000 label "Hall" uses hall
    door id=front on shell at 15000 width 1000 swing into hall
    stair id=st at (200,1000) size 1000x3000 dir up
  }
  level 2 "Middle" {${storey("up")}
  }
  level 3 "Top" {${storey("down")}
  }
}`;
    const { runs } = arrivalsOf(src);
    expect([...runs].map(([n, as]) => [n, as.map((a) => a.edges)])).toEqual([
      [2, [["top"]]],
      [3, [["top"]]],
    ]);
    // Both are the hand-derived 2400 mm walk of the first case, not the 1400 mm a seed at
    // the middle run's own foot would give.
    const want = level(oneRoom("down"), 2).circulation;
    expect(level(src, 2).circulation).toEqual(want);
    expect(level(src, 3).circulation).toEqual(want);
  });

  it("an escalator is stepped off at its arrival end only (hand-derived)", () => {
    // A 4000 × 8000 room, the escalator 1000 × 4000 at (1500, 1000) on both storeys, `dir up`
    // on the ground: boarded at its bottom, left at its top (y = 1000), seeds at y = 950,
    // x = 1550 … 2450. The room's centre (2000, 4000) lies on the escalator, whose halo covers
    // x 1200 … 2800, so the nearest free cells are (1150 | 2850, 3950 | 4050); the walk
    // reaches (1150, 3950) from (1550, 950) in 4 + 30 hops = 3400 mm, straight line
    // hypot(400, 3000) ≈ 3026.5, detour 1.12. Seeded at BOTH ends it would read 1400 mm
    // (from (1550, 5050) to (1150, 4050)) — the far end is where the flight passes the slab.
    const storey = (dir: "up" | "down", door: string) => `
    wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,8000) (0,8000) close }
    room id=hall at (0,0) size 4000x8000 label "Hall" uses hall circulation
    ${door}
    escalator id=esc at (1500,1000) size 1000x4000 dir ${dir}`;
    const src = `plan "Escalator" {
  units mm
  level 1 "Ground" {${storey("up", "door id=front on shell at 2000 width 1000 swing into hall")}
  }
  level 2 "Upper" {${storey("down", "")}
  }
}`;
    expect(
      arrivalsOf(src)
        .runs.get(2)
        ?.map((a) => a.edges),
    ).toEqual([["top"]]);
    expect(level(src, 2).circulation?.rooms).toEqual([
      { roomId: "hall", walkDistanceMm: 3400, bottleneckClearWidthMm: 1000, detourRatio: 1.12 },
    ]);
  });

  it("PINNED v1 limitation: a flight whose head lies against the shell seeds nothing", () => {
    // The arrival edge follows the drawn direction (docs/analysis.md): a ground flight at
    // y = 100 … 3100 drawn `dir up` is left at y = 100, whose landing row (y = 50) is the
    // shell wall's band, so no cell seeds and every room reads `unreachable`.
    const src = `plan "Head against the shell" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses hall
    door id=front on shell at 22000 width 1000 swing into hall
    stair id=st at (200,100) size 1000x3000 dir up
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (4000,0) (4000,6000) }
    room id=landing at (0,0) size 4000x6000 label "Landing" uses hall circulation
    room id=bed at (4000,0) size 4000x6000 label "Bedroom" uses bedroom
    door id=db on hw at 3000 width 900 swing into bed
    stair id=st at (200,100) size 1000x3000 dir down
  }
}`;
    const c = level(src, 2).circulation!;
    expect(c.rooms).toEqual([]);
    expect(c.unmeasured).toEqual([
      { roomId: "landing", reason: "unreachable" },
      { roomId: "bed", reason: "unreachable" },
    ]);
  });

  it("PINNED: a landing sealed by a void on a door-less storey reads `no_threshold`", () => {
    // The same "nothing seeds" outcome as the shell case, under a different existing reason:
    // this storey's only room has no doorway, so the grid carved no threshold for it.
    const src = `plan "Head at void" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses hall
    door id=front on shell at 22000 width 1000 swing into hall
    stair id=st at (2000,2000) size 1000x3000 dir up
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=landing at (0,0) size 8000x6000 label "Landing" uses hall circulation
    void id=gal at (1500,500) size 2000x1500
    stair id=st at (2000,2000) size 1000x3000 dir down
  }
}`;
    const c = level(src, 2).circulation!;
    expect(c.rooms).toEqual([]);
    expect(c.unmeasured).toEqual([{ roomId: "landing", reason: "no_threshold" }]);
  });

  it("two arriving stairs: every walk is the MIN over them, each room naming its own", () => {
    const src = `plan "Two stairs" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
    room id=hall at (0,0) size 12000x6000 label "Hall" uses hall
    door id=front on shell at 30000 width 1000 swing into hall
    stair id=sa at (200,1000) size 1000x3000 dir up
    stair id=sb at (10800,1000) size 1000x3000 dir up
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (6000,0) (6000,6000) }
    room id=west at (0,0) size 6000x6000 label "West" uses hall circulation
    room id=east at (6000,0) size 6000x6000 label "East" uses hall circulation
    door id=de on hw at 3000 width 900 swing into east
    stair id=sa at (200,1000) size 1000x3000 dir down
    stair id=sb at (10800,1000) size 1000x3000 dir down
  }
}`;
    const { levels, runs } = arrivalsOf(src);
    const ir = levels.find((l) => l.level === 2)!.ir;
    const both = runs.get(2)!;
    expect(both.map((a) => a.run.id)).toEqual(["sa", "sb"]);
    const all = circulationOf(ir, both)!;
    const only = both.map((a) => circulationOf(ir, [a])!);
    expect(all.entranceId).toBe("sa");
    expect(all.rooms.map((r) => [r.roomId, r.entranceId])).toEqual([
      ["west", "sa"],
      ["east", "sb"],
    ]);
    for (const r of all.rooms) {
      const each = only.map((m) => m.rooms.find((x) => x.roomId === r.roomId)!.walkDistanceMm);
      expect(r.walkDistanceMm, r.roomId).toBe(Math.min(...each));
    }
    expect(level(src, 2).circulation).toEqual(all);
  });

  it("lints the storey it now measures: a 700 mm door upstairs is W_PATH_TOO_NARROW on level 2", () => {
    const src = building(`
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    room id=box at (3000,0) size 5000x6000 label "Box room" uses storage
    door id=db on hw at 3000 width 700 swing into box
    stair id=st at (200,1000) size 1000x3000 dir down`);
    const narrow = lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    // A 700 mm door's modeled clear width is 640 mm (the 60 mm leaf allowance), and it is the
    // box room's only way in, so the message names it by the rooms it joins (in source order:
    // a storey walked from its shafts has no door hops from an entrance) and the hint by id.
    expect(narrow.map((d) => [d.level, d.message])).toEqual([
      [
        2,
        'The walk from the entrance to "Box room" squeezes to 640 mm (60 mm below the 700 mm minimum) — the bottleneck is the door between "Landing" and "Box room", 640 mm clear.',
      ],
    ]);
    expect(narrow[0]!.hints![0]).toMatch(/^Widen door "db" to `width \d+`/);
    expect(level(src, 2).circulation?.rooms.find((r) => r.roomId === "box")?.bottleneckClearWidthMm).toBe(640);
  });
});

describe("a landing with no door into the rest of the storey", () => {
  const src = building(`
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    wall id=bw partition thickness 100 { (3000,3000) (8000,3000) }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    room id=bed at (3000,0) size 5000x3000 label "Bedroom" uses bedroom
    room id=bath at (3000,3000) size 5000x3000 label "Bath" uses bath
    door id=dbb on bw at 2500 width 800 swing into bath
    stair id=st at (200,1000) size 1000x3000 dir down`);

  it("measures the landing and gives every other room `no_door_route`", () => {
    const c = level(src, 2).circulation!;
    expect(c.entranceId).toBe("st");
    expect(c.rooms.map((r) => r.roomId)).toEqual(["landing"]);
    expect(c.unmeasured).toEqual([
      { roomId: "bed", reason: "no_door_route" },
      { roomId: "bath", reason: "no_door_route" },
    ]);
    expect(c.blocked).toBeUndefined();
  });

  it("agrees with lint's reachability rule, which walks the same storey from the same landing", () => {
    const unreachable = lint(src)
      .filter((d) => d.code === "W_ROOM_UNREACHABLE" && d.level === 2)
      .map((d) => d.message);
    expect(unreachable).toEqual([
      `Room "Bedroom" can't be reached from the entrance.`,
      `Room "Bath" can't be reached from the entrance.`,
    ]);
  });
});

// ---- arrival sides: a property of the building's connectivity ------------------------

describe("arrival sides come from the building with the storey taken out", () => {
  /** A 10 000 × 6000 one-room storey with the given body. */
  const storey = (name: string, body: string, door = "") => `
  level ${name} {
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,6000) (0,6000) close }
    room id=r${name.split(" ")[0]} at (0,0) size 10000x6000 label "R" uses hall circulation
    ${door}
    ${body}
  }`;
  const plan = (levels: string) => `plan "Sides" {\n  units mm\n${levels}\n}`;
  const front = "door id=front on shell at 26000 width 1000 swing into r1";

  it("two-id relay: the flight leaving a storey is not an arrival on it", () => {
    // `s1` joins levels 1–2, `s2` levels 2–3. Level 3 is reachable only through level 2, so
    // nobody arrives on level 2 by `s2`: it is boarded there. Level 2 is walked from `s1`'s
    // head alone, exactly as the one-id building (`st` on all three) walks it.
    const twoIds = plan(
      storey("1", "stair id=s1 at (200,1000) size 1000x3000 dir up", front) +
        storey(
          "2",
          "stair id=s1 at (200,1000) size 1000x3000 dir down\n    stair id=s2 at (8800,1000) size 1000x3000 dir up",
        ) +
        storey("3", "stair id=s2 at (8800,1000) size 1000x3000 dir down"),
    );
    const oneId = plan(
      storey("1", "stair id=s1 at (200,1000) size 1000x3000 dir up", front) +
        storey("2", "stair id=s1 at (200,1000) size 1000x3000 dir up") +
        storey("3", "stair id=s1 at (200,1000) size 1000x3000 dir down"),
    );
    const { runs } = arrivalsOf(twoIds);
    expect([...runs].map(([n, as]) => [n, as.map((a) => [a.run.id, a.edges])])).toEqual([
      [2, [["s1", ["top"]]]],
      [3, [["s2", ["top"]]]],
    ]);
    expect(level(twoIds, 2).circulation?.entranceId).toBe("s1");
    expect(level(twoIds, 2).circulation?.rooms).toEqual(level(oneId, 2).circulation?.rooms);
  });

  // Byte-identical buildings but for the order of two stair lines on the ground floor.
  const ground = (first: string, second: string) =>
    storey(
      "1",
      `stair id=${first} at ${first === "x" ? "(200,1000)" : "(8800,1000)"} size 1000x3000 dir up
    stair id=${second} at ${second === "x" ? "(200,1000)" : "(8800,1000)"} size 1000x3000 dir up`,
      front,
    );
  const ordered = (first: string, second: string) =>
    plan(
      ground(first, second) +
        storey("2", "stair id=x at (200,1000) size 1000x3000 dir up") +
        storey(
          "3",
          "stair id=x at (200,1000) size 1000x3000 dir down\n    stair id=y at (8800,1000) size 1000x3000 dir down",
        ),
    );

  it("declaration order moves nothing: the same building with two lines swapped measures the same", () => {
    const xy = ordered("x", "y");
    const yx = ordered("y", "x");
    for (const n of [1, 2, 3]) expect(level(yx, n).circulation, `level ${n}`).toEqual(level(xy, n).circulation);
    const codes = (src: string) => lint(src).map((d) => [d.level, d.code, d.message]);
    expect(codes(yx)).toEqual(codes(xy));
  });

  it("stops drawn along different axes take the fallback: a flight's length is never read as a doorway", () => {
    // The ground stair is portrait (900 × 2600, boarded at its bottom); the same id upstairs is
    // drawn landscape (2600 × 900). The head of the portrait flight is its TOP edge, which on
    // the landscape footprint would be a 2600 mm long side; the upper run's own entry edge
    // (its `dir down` tail, the left end, 900 mm) is used instead.
    const src = plan(
      storey("1", "stair id=st at (1000,1000) size 900x2600 dir up", front) +
        storey("2", "stair id=st at (1000,1000) size 2600x900 dir down"),
    );
    expect(
      arrivalsOf(src)
        .runs.get(2)
        ?.map((a) => [a.run.id, a.edges]),
    ).toEqual([["st", ["left"]]]);
    expect(level(src, 2).circulation?.rooms.map((r) => r.bottleneckClearWidthMm)).toEqual([900]);
  });

  it("a storey reachable from below AND above independently takes the documented fallback", () => {
    // Level 2's `x` is reached from level 1 below, and level 3 above is reachable without
    // level 2 (by `y` from the ground): both sides, so the run's own entry edge (its `dir up`
    // tail, the bottom) is used. Level 3 has two arrivals, each from below alone.
    const { runs } = arrivalsOf(ordered("x", "y"));
    expect(runs.get(2)?.map((a) => [a.run.id, a.edges])).toEqual([["x", ["bottom"]]]);
    expect(runs.get(3)?.map((a) => [a.run.id, a.edges])).toEqual([
      ["x", ["top"]],
      ["y", ["top"]],
    ]);
  });
});

// ---- the law: no arrivals ⇒ unchanged, over the corpus ------------------------------

const EXAMPLES = resolvePath("examples");
const FIXTURES = resolvePath("test/fixtures");

const corpus = (): Array<{ name: string; path: string; world: World }> => [
  ...exampleNames()
    .sort()
    .map((f) => ({ name: `examples/${f}`, path: join(EXAMPLES, f), world: worldFor(EXAMPLES) })),
  ...readdirSync(FIXTURES)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `test/fixtures/${f}`, path: join(FIXTURES, f), world: worldFor(FIXTURES) })),
];

/** `computeCirculation` on one resolved storey, exactly as `describe()` calls it. */
function circulationOf(
  ir: ResolvedPlan,
  arrivals?: readonly ArrivingRun[],
  /** `arrivals` are the storey's own, as `describe()` hands them: walk from them where they land. */
  own = false,
): CirculationModel | null {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const doors = ir.elements.filter((e): e is RDoor => e.kind === "door");
  const openings = ir.elements.filter((e): e is ROpening => e.kind === "opening");
  const furniture = ir.elements.filter((e): e is RFurniture => e.kind === "furniture");
  // A `void … polygon` as its rectangle pieces, as `describe()` hands them (not its box).
  const voids = ir.elements.filter((e): e is RVoid => e.kind === "void").flatMap(voidPieces);
  const graph = buildDoorAccessGraph(rooms, doors, DEFAULT_TOL, undefined, openings, [], storeyGroundOf(ir));
  const access = own && arrivals ? walkedFromShafts(graph, arrivals, rooms) : graph;
  const args = [
    rooms,
    ir.walls,
    doors,
    openings,
    furniture,
    access,
    DEFAULT_TOL,
    undefined,
    verticalsOf(ir),
    voids,
  ] as const;
  return arrivals === undefined ? computeCirculation(...args) : computeCirculation(...args, arrivals);
}

describe("law: a storey no shaft arrives on measures exactly as before", () => {
  it("over every example and fixture storey: [] ≡ omitted; a front door ignores arrivals; describe() reads the reach", () => {
    const reached: string[] = [];
    for (const { name, path, world } of corpus()) {
      const src = readFileSync(path, "utf8");
      const { ir, levels } = resolvePlan(src, { world });
      if (!ir) continue;
      const storeys = levels.length > 0 ? levels : [{ level: 0, ir }];
      const inputs = storeys.map((l) => ({ level: l.level, ir: l.ir }));
      const runs =
        levels.length > 0
          ? arrivalRuns(
              inputs,
              (n) => storeyGrounded(inputs.find((x) => x.level === n)!.ir, DEFAULT_TOL),
              buildingRoomReach(inputs, DEFAULT_TOL),
            )
          : new Map<number, ArrivingRun[]>();
      const summary = describePlan(src, { world });
      for (const st of storeys) {
        const without = JSON.stringify(circulationOf(st.ir));
        // An empty arrival list is the pre-existing call, byte for byte.
        expect(JSON.stringify(circulationOf(st.ir, [])), `${name} L${st.level}`).toBe(without);
        // A storey with a front door walks from it, whatever shafts land there.
        const hasEntrance = buildDoorAccessGraph(
          st.ir.elements.filter((e): e is RRoom => e.kind === "room"),
          st.ir.elements.filter((e): e is RDoor => e.kind === "door"),
          DEFAULT_TOL,
          undefined,
          st.ir.elements.filter((e): e is ROpening => e.kind === "opening"),
          [],
          storeyGroundOf(st.ir),
        ).hasEntrance;
        if (hasEntrance)
          expect(
            JSON.stringify(
              circulationOf(
                st.ir,
                verticalsOf(st.ir).map((run) => ({
                  run,
                  edges: entryEdges(run),
                  flight: run,
                  room: null,
                  from: { below: true, above: false },
                })),
              ),
            ),
            `${name} L${st.level}`,
          ).toBe(without);
        // describe() is that call with the storey's own arrivals; only where some arrive and
        // the storey has no front door may it differ from the call without them. Its arrivals
        // exist only where no door from the ground is, so a storey whose exterior doors all open
        // onto balconies is walked from its shafts (`walkedFromShafts`, PS0.3).
        const arrivals = runs.get(st.level) ?? [];
        const got =
          levels.length > 0 ? summary.levels!.find((l) => l.level === st.level)!.circulation : summary.circulation;
        expect(JSON.stringify(got), `${name} L${st.level}`).toBe(JSON.stringify(circulationOf(st.ir, arrivals, true)));
        if (JSON.stringify(got) !== without) reached.push(`${name} L${st.level}`);
      }
    }
    // The storeys the change reaches — every one was null before (no front door), but for
    // `garden-house`'s upper storey, which its balcony door walked until PS0.3.
    expect(reached).toEqual([
      "examples/garden-house.arch L2",
      "examples/hillside-villa.arch L2",
      "examples/townhouse.arch L2",
      "examples/townhouse.arch L3",
      "examples/turning-stair.arch L2",
      "examples/two-storey.arch L2",
      // PS2.77's fixture: `two-storey`'s building on another sheet, so its first floor likewise.
      "test/fixtures/storeys-eaves-overflow.arch L2",
    ]);
  }, 120_000);
});

// ---- equivariance: the same building under every element of D4 ----------------------

describe("equivariance: a shaft-reached storey measures the same however the building is placed", () => {
  // Both storeys are components placed with the SAME frame, so the stair keeps its id
  // (`b.st`) across them and stays one shaft; the stair's entry edge crosses `place` as its
  // `_tail`. Furniture upstairs makes the plan asymmetric, so a wrong landing would show.
  const components = `
  component ground() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    room id=hall at (0,0) size 3000x6000 label "Hall" uses hall
    room id=living at (3000,0) size 5000x6000 label "Living" uses living
    door id=front on shell at 23000 width 1000 swing into hall
    door id=dl on hw at 3000 width 900 swing into living
    stair id=st at (200,1000) size 1000x3000 dir up
  }
  component upper() {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    wall id=bw partition thickness 100 { (3000,3000) (8000,3000) }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    room id=bed at (3000,0) size 5000x3000 label "Bedroom" uses bedroom
    room id=bath at (3000,3000) size 5000x3000 label "Bath" uses bath
    door id=db on hw at 1500 width 900 swing into bed
    door id=dba on hw at 4500 width 800 swing into bath
    furniture bed at (5000,300) size 1600x2000 in bed
    furniture wc at (7200,5000) size 400x700 in bath
    stair id=st at (200,1000) size 1000x3000 dir down
  }`;
  const placed = (frame: string): string =>
    `plan "Placed" {
  units mm
  ${components}
  level 1 "Ground" {
    place ground() as b at (20000,20000) ${frame}
  }
  level 2 "Upper" {
    place upper() as b at (20000,20000) ${frame}
  }
}`;
  const FRAMES = [
    "",
    "rotate 90",
    "rotate 180",
    "rotate 270",
    "mirror x",
    "mirror y",
    "rotate 90 mirror x",
    "rotate 90 mirror y",
  ];

  it("every frame measures the identity's numbers, and the identity is a real measurement", () => {
    const id = level(placed(""), 2).circulation;
    expect(id?.entranceId).toBe("b.st");
    expect(id?.rooms.map((r) => r.roomId)).toEqual(["b.landing", "b.bed", "b.bath"]);
    for (const f of FRAMES) expect(level(placed(f), 2).circulation, f || "identity").toEqual(id);
  });
});

// ---- repair's circulation guard reads the same arrivals ------------------------------

describe("repair guards the walks of a storey reached only by a stair", () => {
  // `test/repair-circulation.test.ts`'s GUARDED plan moved upstairs: no front door, the
  // stair is the way in. Before the guard read the arrivals it was inactive here (no
  // entrance), and the naive wrong-room fix parked the wardrobe over the bedroom doorway.
  const src = `plan "Guard upstairs" {
  units mm
  grid 100
  level 1 "Ground" {
    wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }
    room id=hall at (0,0) size 5000x5000 label "Hall" uses hall
    door id=entry at (2500,0) width 900 wall exterior hinge left swing in
    stair id=st at (200,200) size 900x2000 dir up
  }
  level 2 "Upper" {
    wall exterior thickness 200 { (0,0) (5000,0) (5000,5000) (0,5000) close }
    wall partition thickness 100 { (0,3000) (5000,3000) }
    room id=living at (0,0)    size 5000x3000 label "Living" uses living
    room id=bed    at (0,3000) size 2000x2000 label "Bedroom" uses bedroom
    door id=mid   at (1100,3000) width 900 wall partition hinge left swing in
    furniture wardrobe at (3800,200) size 1000x800 label "Wardrobe" in bed
    stair id=st at (200,200) size 900x2000 dir up
  }
}`;

  it("declines the move that would pinch the walk to the bedroom, and reports it", () => {
    const up = level(src, 2).circulation;
    expect(up?.entranceId).toBe("st");
    expect(up?.rooms.find((r) => r.roomId === "bed")?.bottleneckClearWidthMm).toBeGreaterThanOrEqual(700);
    expect(lint(src).some((d) => d.code === "W_FIXTURE_WRONG_ROOM" && d.level === 2)).toBe(true);
    const r = repair(src);
    expect(r.changes).toEqual([]);
    const note = r.unresolved.find((u) => u.id === "wardrobe#1");
    expect(note?.level).toBe(2);
    expect(note?.reason).toMatch(/pinch the walk to "Bedroom" below 700 mm/);
  });
});

// ---- RM1.3b: balconies apart, the overlay walked from the stair, escalators one way ----

/**
 * Upstairs (reached only by stair `st`, and with `s2` by a second stair): a landing, bedroom A
 * off it with a door onto balcony A (north), and a study with no door to either, whose only door
 * opens onto a balcony. `onto` says which: its own balcony B (south), or one balcony along the
 * whole south front that the landing opens onto too.
 */
const balconies = (onto: "own" | "shared", s2: boolean): string => {
  const second = (dir: string) => (s2 ? `\n    stair id=s2 at (6800,3500) size 1000x2400 dir ${dir}` : "");
  return `plan "Balconies" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    room id=hall at (0,0) size 3000x6000 label "Hall" uses hall
    room id=living at (3000,0) size 5000x6000 label "Living" uses living
    door id=front on shell at 23000 width 1000 swing into hall
    door id=dl on hw at 3000 width 900 swing into living
    stair id=st at (200,1000) size 1000x3000 dir up${second("up")}
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    wall id=hw partition thickness 100 { (3000,0) (3000,6000) }
    wall id=hm partition thickness 100 { (3000,3000) (8000,3000) }
    room id=landing at (0,0) size 3000x6000 label "Landing" uses hall circulation
    room id=beda at (3000,0) size 5000x3000 label "Bedroom A" uses bedroom
    room id=y at (3000,3000) size 5000x3000 label "Study" uses office
    door id=da on hw at 1500 width 900 swing into beda
    outdoor id=balA balcony at (3000,-1500) size 5000x1500
    door id=dba on shell at 5500 width 900 swing into beda
    ${
      onto === "own"
        ? "outdoor id=balB balcony at (3000,6000) size 5000x1500"
        : "outdoor id=balB balcony at (0,6000) size 8000x1500\n    door id=dlb on shell at 20500 width 900 swing into landing"
    }
    door id=dy on shell at 16500 width 900 swing into y
    stair id=st at (200,1000) size 1000x3000 dir down${second("down")}
  }
}`;
};

describe("a storey reached by stair: each balcony is its own way through (RM1.3b)", () => {
  const rooms = (src: string) =>
    Object.fromEntries(level(src, 2).access.rooms.map((r) => [r.id, [r.reachable, r.depthFromEntrance]]));

  it("a room opening only onto its own balcony is not reached through another balcony", () => {
    const src = balconies("own", false);
    // Before RM1.3b one exterior node joined balcony A and balcony B: the study read
    // reachable at depth 4 (landing, bedroom A, "exterior", study) and lint said nothing.
    expect(rooms(src)).toEqual({ landing: [true, 1], beda: [true, 2], y: [false, null] });
    const l2 = lint(src).filter((d) => d.level === 2 && d.code === "W_ROOM_UNREACHABLE");
    expect(l2.map((d) => d.message)).toEqual(['Room "Study" can\'t be reached from the entrance.']);
  });

  it("two doors onto one balcony still join: it is walked across", () => {
    expect(rooms(balconies("shared", false))).toEqual({ landing: [true, 1], beda: [true, 2], y: [true, 3] });
  });

  it("depth with two stairs and two balconies: each arrival room is depth 1", () => {
    const src = balconies("own", true);
    expect(rooms(src)).toEqual({ landing: [true, 1], beda: [true, 2], y: [true, 1] });
    const bottleneck = Object.fromEntries(level(src, 2).access.rooms.map((r) => [r.id, r.bottleneckClearWidth]));
    expect(bottleneck).toEqual({ landing: 1000, beda: 840, y: 1000 });
    expect(lint(src).filter((d) => d.level === 2 && d.code === "W_ROOM_UNREACHABLE")).toEqual([]);
    // Both stairs are arrivals upstairs, and the walk starts at each.
    expect(level(src, 2).circulation?.rooms.map((r) => [r.roomId, r.entranceId])).toEqual([
      ["landing", "st"],
      ["beda", "st"],
      ["y", "s2"],
    ]);
  });
});

describe("the circulation overlay walks a shaft-reached storey from its runs, as describe() does (M.4)", () => {
  // Every corpus storey walked from a shaft: the overlay's drawn pinch labels are the facts'
  // bottlenecks, room for room. Before, `garden-house` L2 drew the walks from its balcony door and
  // `hillside-villa` L2 (no exterior door) drew nothing.
  for (const name of ["garden-house", "hillside-villa", "townhouse", "two-storey"]) {
    it(`examples/${name}.arch: every storey's overlay labels equal its circulation facts`, () => {
      const src = readFileSync(resolvePath(`examples/${name}.arch`), "utf8");
      const withOverlay = compile(src, { noCache: true, overlays: ["circulation"] });
      const plain = compile(src, { noCache: true });
      const s = describePlan(src);
      s.levels!.forEach((lv, i) => {
        const before = plain.pages![i]!.scene.nodes.length;
        const drawn = withOverlay.pages![i]!.scene.nodes.slice(before).filter((n) => n.layer === "annotations");
        const labels = drawn.flatMap((n) => (n.prim.t === "text" ? [Number(n.prim.value)] : []));
        const facts = (lv.circulation?.rooms ?? []).map((r) => r.bottleneckClearWidthMm);
        expect(
          [...labels].sort((a, b) => a - b),
          `${name} L${lv.level}`,
        ).toEqual([...facts].sort((a, b) => a - b));
        expect(labels.length, `${name} L${lv.level}`).toBeGreaterThan(0);
      });
    });
  }
});

describe("an escalator carries one way when both its stops say so (M.4)", () => {
  const storey = (ground: boolean, upDir: string, dnDir: string) => `
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
    room id=hall at (0,0) size 8000x8000 label "Hall" uses hall circulation
    ${ground ? "door id=front on shell at 4000 width 1000 swing into hall" : ""}
    escalator id=e_up at (1500,2000) size 1000x4000 dir ${upDir}
    escalator id=e_dn at (5500,2000) size 1000x4000 dir ${dnDir}`;
  const pair = (l1: [string, string], l2: [string, string]) => `plan "Escalator pair" {
  units mm
  level 1 "Ground" {${storey(true, ...l1)}
  }
  level 2 "Upper" {${storey(false, ...l2)}
  }
}`;
  const arriving = (src: string) => (arrivalsOf(src).runs.get(2) ?? []).map((a) => [a.run.id, a.edges]);

  it("drawn as escalators (UP at both ends of the up car, DN at both of the down): only the up car arrives", () => {
    // Before M.4's fix both cars seeded the upper storey: e_dn at its bottom end.
    const src = pair(["up", "down"], ["up", "down"]);
    expect(arriving(src)).toEqual([["e_up", ["top"]]]);
    expect(level(src, 2).circulation?.entranceId).toBe("e_up");
    expect(level(src, 2).circulation?.rooms[0]).not.toHaveProperty("entranceId");
  });

  it("drawn as stairs are (up below, down above) the direction is not said, and both cars arrive as before", () => {
    expect(arriving(pair(["up", "up"], ["down", "down"]))).toEqual([
      ["e_up", ["top"]],
      ["e_dn", ["top"]],
    ]);
  });

  // RM1.3b review: a storey that only a DOWN escalator joins to the floor below is not reached, and
  // describe(), the building's reachable levels and lint all say so.
  const DOWN_ONLY = `plan "Down escalator only" {
  units mm
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=hall at (0,0) size 10000x8000 label "Hall" uses hall entry
    door id=front on shell at 3000 width 1200
    escalator id=e at (3000,2000) size 1200x4000 dir down
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=hw partition thickness 100 { (6000,0) (6000,8000) }
    room id=gal at (0,0) size 6000x8000 label "Gallery" uses hall circulation
    room id=office at (6000,0) size 4000x8000 label "Office" uses office
    door id=d_off on hw at 4000 width 1000 swing into office
    escalator id=e at (3000,2000) size 1200x4000 dir down
  }
}`;

  it("a storey only a down escalator reaches is unreachable in describe(), the vertical report and lint alike", () => {
    const s = describePlan(DOWN_ONLY);
    expect(s.vertical?.reachable_levels).toEqual([1]);
    expect(s.levels![1]!.access.rooms.map((r) => r.reachable)).toEqual([false, false]);
    expect(s.levels![1]!.circulation).toBeNull();
    const up = lint(DOWN_ONLY).filter((d) => d.level === 2 && d.code === "W_NO_ENTRANCE");
    expect(up.map((d) => d.message)).toEqual([
      "Level 2 has no exterior door or opening of its own, and the escalator that stops here only carries people away from it: both its stops write `dir down`.",
    ]);
    // Drawn as an up escalator (UP at both stops) the storey is reached, by it.
    const upward = DOWN_ONLY.replaceAll("dir down", "dir up");
    expect(describePlan(upward).vertical?.reachable_levels).toEqual([1, 2]);
    expect(lint(upward).filter((d) => d.code === "W_NO_ENTRANCE")).toEqual([]);
  });
});

describe("balconies that touch are one way through (RM1.3b review)", () => {
  it("a balcony wrapping the corner, drawn as two, still joins the rooms that open onto it", () => {
    // Bedroom A opens onto `balA` (north), the study onto `balC` (east); the two share an edge.
    const src = balconies("own", false)
      .replace(
        "outdoor id=balB balcony at (3000,6000) size 5000x1500",
        "outdoor id=balC balcony at (8000,-1500) size 1500x7500",
      )
      .replace(
        "door id=dy on shell at 16500 width 900 swing into y",
        "door id=dy on shell at 12500 width 900 swing into y",
      );
    expect(level(src, 2).access.rooms.map((r) => [r.id, r.reachable])).toEqual([
      ["landing", true],
      ["beda", true],
      ["y", true],
    ]);
    expect(lint(src).filter((d) => d.level === 2 && d.code === "W_ROOM_UNREACHABLE")).toEqual([]);
  });
});

// ---- a walk whose way onto the storey is the narrow part ------------------------------

describe("W_PATH_TOO_NARROW on a storey reached only by runs narrower than the minimum (RM1.3b)", () => {
  // `garden-house`'s 800 mm flight against the accessibility profile's 900 mm. Which reading holds
  // (the card's two): the rule rightly names NO door, since with the flight at 800 mm no door
  // widening clears any room upstairs (at 1100 mm the doors ARE named, below); and the old hint,
  // "widen the tightest door", was wrong for the landing, which has no door on its way at all.
  const src = readFileSync(resolvePath("examples/garden-house.arch"), "utf8");
  const upstairs = (s: string) =>
    lint(s, { profile: "accessibility-advisory" }).filter((d) => d.code === "W_PATH_TOO_NARROW" && d.level === 2);

  it("the landing's hint is the stair's, quoting the size that clears it, and no door's", () => {
    const landing = upstairs(src).find((d) => d.message.startsWith('The walk from the entrance to "Landing"'))!;
    // The stair is named THE bottleneck only once a re-measure with it widened clears the walk, and
    // the run's count of re-measures (MAX_ATTRIBUTION_MEASURES) is spent on the ground floor's doors
    // here: unproved, the message names nothing, and the furniture is the other thing it can be.
    expect(landing.message).toBe(
      'The walk from the entrance to "Landing" squeezes to 800 mm (100 mm below the 900 mm minimum).',
    );
    expect(landing.hints![1]).toBe("Or move the furniture pinching the route so 900 mm of clear width survives.");
    expect(landing.hints![0]).toBe(
      "Widen stair `st` (now 800 mm; `size 900x3200` on every storey it stands on) to at least 900 mm across the edge a person steps off at: no door on the way can clear the walk while the way onto this storey is narrower than the minimum.",
    );
    expect(landing.hints!.join(" ")).not.toMatch(/tightest door/);
  });

  it("a room behind a door as well says both must widen", () => {
    const study = upstairs(src).find((d) => d.message.startsWith('The walk from the entrance to "Study"'))!;
    expect(study.message).not.toMatch(/stair/);
    expect(study.hints![0]).toBe("Widen the tightest door/opening on the way to at least 900 mm.");
    expect(study.hints![1]).toMatch(/^And widen stair `st` \(now 800 mm; `size 900x3200`/);
  });

  it("pasting the size clears the landing, and the doors are then named", () => {
    const wider = src.replaceAll("size 800x3200", "size 900x3200");
    const ds = upstairs(wider);
    expect(ds.some((d) => d.message.startsWith('The walk from the entrance to "Landing"'))).toBe(false);
    expect(ds.find((d) => d.message.startsWith('The walk from the entrance to "Study"'))!.hints![0]).toMatch(
      /^Widen door "d_study2" to `width \d+`/,
    );
    expect(ds.every((d) => !d.hints!.some((h) => h.includes("stair `st`")))).toBe(true);
  });

  it("a flight already wide enough leaves every warning as it was: the doors are named", () => {
    const wide = upstairs(src.replaceAll("size 800x3200", "size 1100x3200"));
    expect(wide.find((d) => d.message.startsWith('The walk from the entrance to "Study"'))!.message).toMatch(
      /the bottleneck is the door between "Landing" and "Study", 740 mm clear\.$/,
    );
  });
});

describe("a stair's written `width` is the width the walk arrives at, and the clause its hint quotes (RM1.3b)", () => {
  const plan = (clauses: (dir: string) => string) => `plan "Written width" {
  units mm
  level 1 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses hall entry
    door id=front on shell at 3000 width 1200
    stair id=st at (200,1000) ${clauses("up")}
  }
  level 2 {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=landing at (0,0) size 8000x6000 label "Landing" uses hall circulation
    stair id=st at (200,1000) ${clauses("down")}
  }
}`;
  const upstairs = (src: string) =>
    lint(src, { profile: "accessibility-advisory" }).filter((d) => d.code === "W_PATH_TOO_NARROW" && d.level === 2);
  const cases = [
    { written: "size 800x3000 dir %s width 700", reads: 700, quote: "size 900x3000 width 900" },
    { written: "size 1000x3000 dir %s width 800", reads: 800, quote: "width 900" },
  ];
  for (const { written, reads, quote } of cases) {
    it(`\`${written.replace("%s", "up")}\`: the landing reads ${reads} and the hint quotes \`${quote}\``, () => {
      const src = plan((dir) => written.replace("%s", dir));
      const up = describePlan(src).levels!.find((l) => l.level === 2)!;
      expect(up.circulation?.rooms[0]?.bottleneckClearWidthMm).toBe(reads);
      expect(up.access.rooms[0]?.bottleneckClearWidth).toBe(reads);
      const [d] = upstairs(src);
      // Re-measured with the stair widened, the walk clears: the stair is named as the bottleneck.
      expect(d!.message).toMatch(/ — the bottleneck is the stair it is reached by, \d+ mm wide\.$/);
      expect(d!.hints![0]).toContain(`(now ${reads} mm; \`${quote}\` on every storey it stands on)`);
      // Pasting the quoted clause on both storeys clears the walk.
      const [, size, width] = /^(?:size (\d+x\d+) )?width (\d+)$/.exec(quote)!;
      const pasted = plan((dir) => {
        const w = written.replace("%s", dir).replace(/width \d+/, `width ${width}`);
        return size ? w.replace(/size \d+x\d+/, `size ${size}`) : w;
      });
      expect(upstairs(pasted)).toEqual([]);
    });
  }
});

describe("exact shaft boundaries (RM9.645)", () => {
  it.each(["stair", "escalator"])("accepts exactly half the %s and equal lift coordinates", (kind) => {
    for (const [offset, sign] of [
      [0, 1],
      [10000000, 1],
      [0, -1],
    ] as const) {
      const at = (x: number) => offset + sign * x;
      for (const delta of [-0.001, 0, 0.001]) {
        // Integer tenths: 6456 - 2226 = 4230, half of 8460. Move a micron each way.
        const src = `plan "Shafts" {
  level -1 {
    elevator id=e at (${offset} + ${sign} * (100.1 + 200.2),0) size 1000x1000
    ${kind} id=s at (${at(222.6)},2000) size 846x3000 dir up
  }
  level 1 {
    elevator id=e at (${at(300.3 + delta)},0) size 1000x1000
    ${kind} id=s at (${at(645.6 + delta)},2000) size 846x3000 dir down
  }
}`;
        expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        const hits = lint(src).filter((d) => d.code === "W_SHAFT_FOOTPRINT_MISMATCH");
        expect(hits.map((d) => d.message.split(" ")[1])).toEqual(
          delta === 0 ? [] : delta < 0 ? ["elevator"] : ["elevator", kind],
        );
      }
    }
  });
});
