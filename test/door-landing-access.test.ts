/**
 * A door on a stair landing as a way in (card RM9.479, design
 * `docs/plans/product-roadmap/design/door-on-stair-landing.md` §3.6): the room it opens into, what the
 * access graph says of it, and where a walk from it starts. Every distance is worked out by hand from
 * the 100 mm cells of the room's grid, which starts at the rooms' own corner.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { buildDoorAccessGraph, pointOutside } from "../src/analyze/access-graph.js";
import { doorFacesBalcony } from "../src/analyze/storey-walk.js";
import { computeCirculationOverlay } from "../src/analyze/circulation-overlay.js";
import type { RDoor, RFurniture, ROutdoor, RRoom } from "../src/ir.js";
import { verticalsOf } from "../src/vertical.js";

const WALLS = `wall id=n exterior thickness 300 { (3850,150) (11000,150) }
    wall id=o exterior thickness 300 { (11000,0) (11000,8000) }
    wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
    wall id=w exterior thickness 300 { (4000,8000) (4000,0) }`;
const STAIR = (dir = "up"): string => `stair id=st6 dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }`;
const DOOR = "door id=front at (9430,150) width 1010 wall n on st6.landing";
/** The hall takes the whole floor; or a store stands under the landing and the hall wraps round it. */
const HALL = "room id=kg at (4150,300) size 6700x7550";
const STORE = `room id=store at (8250,300) size 2600x1750
    room id=kg polygon (4150,300) (8250,300) (8250,2050) (10850,2050) (10850,7850) (4150,7850)
    wall id=p partition thickness 100 { (8250,300) (8250,2050) (10850,2050) }`;
const one = (...body: string[]): string => `plan "F" {\n  units mm\n  height 2350\n    ${body.join("\n    ")}\n}\n`;
const building = (rooms: string, extra = "", above = ""): string => `plan "P" {
  units mm
  datum level 0
  level -1 "KG" height 2350 {
    ${[WALLS, rooms, STAIR(), DOOR, extra].join("\n    ")}
  }
  level 0 "EG" height 2800 {
    ${[WALLS, HALL.replaceAll("id=kg", "id=eg"), STAIR("down"), "void id=v at (8300,300) size 2260x3260", above].join("\n    ")}
  }
}
`;
const read = (src: string) => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return describe(src);
};
const codes = (src: string): string[] => lint(src).map((d) => d.code!);

suite("a door on a stair landing is a way in by the stair", () => {
  it("enters the basement, and the floor above up the rest of the stair", () => {
    const src = building(HALL);
    const s = read(src);
    const [kg, eg] = s.levels!;
    expect(kg!.access).toEqual({
      entrances: ["front"],
      hasEntrance: true,
      edges: [
        {
          doorId: "front",
          kind: "door",
          between: ["exterior", "kg"],
          nominalWidth: 1010,
          estimatedClearWidth: 950,
          hostCategory: "exterior",
          hostWallId: "n",
          exterior: true,
          ambiguous: false,
          on: { stair: "st6", landing: 1 },
        },
      ],
      rooms: [{ id: "kg", depthFromEntrance: 1, reachable: true, bottleneckClearWidth: 950 }],
    });
    expect(eg!.access.hasEntrance).toBe(false);
    expect(eg!.access.rooms[0]).toMatchObject({ id: "eg", depthFromEntrance: 1, reachable: true });
    expect(s.vertical!.reachable_levels).toEqual([-1, 0]);
    expect(codes(src)).not.toContain("W_NO_ENTRANCE");
  });

  // The hall is 7550 deep, so its 75 rows of cells start 25 in from y 300. The foot is the edge y 3300 of the
  // first flight, x 8300 to 9300: the row of cells centred on y 3375, from x 8300 on. The hall's middle is
  // (7500, 4075), a cell's own centre.
  it("a walk starts at the foot of the stair: 800 across and 700 down", () => {
    const [kg, eg] = read(building(HALL)).levels!;
    expect(kg!.circulation!.rooms).toEqual([
      { roomId: "kg", walkDistanceMm: 1500, bottleneckClearWidthMm: 950, detourRatio: 1.41 },
    ]);
    // The floor above starts at the head of the second flight, as on any stair, in the row
    // centred on y 3575: 2100 and 500.
    expect(eg!.circulation!.rooms[0]).toMatchObject({ roomId: "eg", walkDistanceMm: 2600 });
  });

  it("a store under the landing is not what it opens into", () => {
    const src = building(STORE);
    const s = read(src).levels![0]!;
    expect(s.doors[0]!.between).toEqual(["exterior", "kg"]);
    expect(s.doors[0]).not.toHaveProperty("straddles");
    expect(s.access.rooms.map((r) => [r.id, r.reachable])).toEqual([
      ["store", false],
      ["kg", true],
    ]);
    expect(s.circulation!.unmeasured).toEqual([{ roomId: "store", reason: "no_door_route" }]);
    expect(codes(src)).not.toContain("W_NO_ENTRANCE");
    // So `lint` finds no way into the store, and one into the hall, whose edges have no door.
    const flat = one(WALLS, STORE, STAIR(), DOOR);
    const shut = lint(flat).filter((d) => ["W_ROOM_DISCONNECTED", "W_ROOM_UNREACHABLE"].includes(d.code!));
    expect(shut.map((d) => [d.code, d.message])).toEqual([
      ["W_ROOM_DISCONNECTED", "The store has no door or opening — it can't be entered."],
    ]);
    expect(shut[0]!.hints).toContain("`front` on its wall stands on a stair landing above it, so it does not lead in.");
    // A door of its own is a way in; the hall is still entered by the stair.
    const own = flat.replaceAll(DOOR, `${DOOR}\n    door at (9500,2050) width 800 wall p`);
    expect(codes(own)).not.toContain("W_ROOM_DISCONNECTED");
    // The same door on the floor does open into the store.
    const floor = read(src.replaceAll(" on st6.landing", "")).levels![0]!;
    expect(floor.doors[0]!.between).toEqual(["exterior", "store"]);
    expect(floor.access.edges[0]).not.toHaveProperty("on");
  });

  it("a partition under the landing is not in the doorway", () => {
    const split = STORE.replaceAll(
      "room id=store at (8250,300) size 2600x1750",
      "room id=a at (8250,300) size 1180x1750\n    room id=b at (9430,300) size 1420x1750",
    );
    const [door] = read(one(WALLS, split, STAIR(), DOOR)).doors;
    expect(door!.between).toEqual(["exterior", "kg"]);
    expect(door).not.toHaveProperty("straddles");
  });

  it("reads the same turned, mirrored and placed", () => {
    const facts = (how: string) => {
      const body = [WALLS, STORE, STAIR(), DOOR].join("\n    ");
      const s = read(
        `plan "C" {\n  units mm\n  height 2350\n  component core() {\n    ${body}\n  }\n  place core() as a at (20000,20000)${how}\n}\n`,
      );
      return { edges: s.access.edges, rooms: s.access.rooms, walks: s.circulation };
    };
    const plain = facts("");
    expect(plain.edges[0]).toMatchObject({ between: ["exterior", "a.kg"], on: { stair: "a.st6", landing: 1 } });
    expect(plain.walks!.rooms).toHaveLength(1);
    for (const how of [
      " rotate 90",
      " rotate 180",
      " rotate 270",
      " mirror x",
      " mirror y",
      " rotate 90 mirror x",
      " rotate 270 mirror y",
    ])
      expect(facts(how), how).toEqual(plain);
  });

  it("is no wider than the flight: a 1300 door above a 1000 flight", () => {
    const s = read(one(WALLS, HALL, STAIR(), DOOR.replaceAll("1010", "1300")));
    expect(s.access.edges[0]).toMatchObject({ nominalWidth: 1300, estimatedClearWidth: 1000 });
    expect(s.circulation!.rooms[0]!.bottleneckClearWidthMm).toBe(1000);
  });

  it("from either of two landings, the same walk from the same foot", () => {
    const stair = `stair id=st6 dir up width 1000 {
      flight at (0,2000) size 1000x1400
      landing at (0,1000) size 1000x1000
      flight at (1000,1000) size 1400x1000
      landing at (2400,1000) size 1000x1000
      flight at (2400,2000) size 1000x1400
    }`;
    const at = (n: number, x: number) => {
      const door = `door id=d at (${x},900) width 900 on st6.landing ${n}`;
      const s = read(
        one("room id=r at (0,1000) size 6000x6000", "wall exterior thickness 200 { (0,900) (6000,900) }", stair, door),
      );
      expect(s.access.edges[0]!.on).toEqual({ stair: "st6", landing: n });
      return s.circulation!.rooms;
    };
    // Foot: y 3400, x 0 to 1000, so the row centred on y 3450, its nearest cell on x 950. The room's
    // middle (3000,4000) is a corner of four cells, the nearest centred on (2950,3950).
    expect(at(1, 500)[0]).toMatchObject({ walkDistanceMm: 2500 });
    expect(at(2, 2900)).toEqual(at(1, 500));
  });

  it("beside a door on the floor: two ways in, each with its own start", () => {
    const s = read(one(WALLS, HALL, STAIR(), DOOR, "door id=garden at (6000,8000) width 900 wall s"));
    expect(s.access.entrances).toEqual(["front", "garden"]);
    expect(s.access.mainEntrance).toMatchObject({ basis: "tie", candidates: ["front", "garden"] });
    expect(s.circulation!.rooms[0]).toMatchObject({ entranceId: "front", walkDistanceMm: 1500 });
  });

  it("a garden door above is not the front door of a floor the landing's stair reaches", () => {
    const garden = "door id=g1 at (6000,8000) width 900 wall s\n    door id=g2 at (8000,8000) width 900 wall s";
    const eg = read(building(HALL, "", garden)).levels![1]!;
    expect(eg.access.mainEntrance).toMatchObject({ door: null, basis: "upper-storey" });
  });
});

suite("a door on a stair landing: what it does not do", () => {
  const PARTITION = WALLS.replaceAll("id=n exterior", "id=n partition");
  const NEXT = "room id=nb at (4150,-4000) size 6700x4000";
  const ROUND = "wall id=m exterior thickness 300 { (4000,150) (4000,-4150) (11000,-4150) (11000,150) }";

  it("from the landing into the room behind the wall: joined, and no walk is measured through it", () => {
    const back = "door id=back at (6000,8000) width 900 wall s";
    const s = read(one(PARTITION, ROUND, STORE, NEXT, STAIR(), DOOR, back));
    expect(s.access.edges[0]).toMatchObject({ between: ["kg", "nb"], exterior: false, on: { landing: 1 } });
    expect(s.access.rooms.find((r) => r.id === "nb")).toMatchObject({ reachable: true, depthFromEntrance: 2 });
    expect(s.circulation!.unmeasured).toContainEqual({ roomId: "nb", reason: "no_threshold" });
  });

  it("onto water it is no way in, and a stair that climbs from no room leads into none", () => {
    const wet = read(one(WALLS, HALL, STAIR(), DOOR, "outdoor water at (6000,-4000) size 5000x3990"));
    expect(wet.access).toMatchObject({ hasEntrance: false, edges: [{ between: ["", "kg"], onto: "water" }] });
    const lost = read(one(WALLS, "room id=x at (4150,300) size 4000x7550", STAIR(), DOOR));
    expect(lost.access).toMatchObject({ hasEntrance: false, edges: [{ between: ["exterior", ""] }] });
  });

  // The hall stops at y 2050: the foot of the stair is in it, and no room is drawn under the landing.
  const BARE = "room id=kg at (4150,2050) size 6700x5800";

  it("the side away from the landing is outside, with no room drawn under it", () => {
    const wet = "outdoor water at (6000,-4000) size 5000x3990";
    for (const how of ["", " rotate 90", " rotate 180", " mirror x", " mirror y"]) {
      const body = [WALLS, BARE, STAIR(), DOOR, wet].join("\n    ");
      const s = read(
        `plan "C" {\n  units mm\n  height 2350\n  component core() {\n    ${body}\n  }\n  place core() as a at (20000,20000)${how}\n}\n`,
      );
      expect(s.access, how).toMatchObject({ hasEntrance: false, edges: [{ between: ["", "a.kg"], onto: "water" }] });
    }
    // Water drawn on the landing's own side is not what the door opens onto.
    const inner = read(one(WALLS, BARE, STAIR(), DOOR, "outdoor water at (6000,310) size 4500x1600"));
    expect(inner.access).toMatchObject({ hasEntrance: true, edges: [{ between: ["exterior", "kg"] }] });

    const parts = (...body: string[]) => {
      const els = resolvePlan(one(...body)).ir!.elements;
      const of = <T>(kind: string): T[] => els.filter((e) => e.kind === kind) as T[];
      return { door: of<RDoor>("door")[0]!, rooms: of<RRoom>("room"), outdoors: of<ROutdoor>("outdoor") };
    };
    const balcony = "outdoor balcony at (6000,-4000) size 5000x3990";
    for (const room of [BARE, HALL]) {
      const { door, rooms, outdoors } = parts(WALLS, room, STAIR(), DOOR, balcony);
      expect(doorFacesBalcony(door, rooms, outdoors)).toBe(true);
      expect(pointOutside(door, rooms)).toEqual({ x: 9430, y: -150 });
    }
    // A room behind the wall: the door does not lead outside, whatever is under the landing.
    const inside = parts(PARTITION, BARE, NEXT.replaceAll("6700x4000", "6700x4290"), STAIR(), DOOR);
    expect(pointOutside(inside.door, inside.rooms)).toBeNull();
  });

  it("is the street door by the side away from the landing", () => {
    const main = (room: string) =>
      read(one("site { street north }", WALLS, room, STAIR(), DOOR, "door id=garden at (6000,8000) width 900 wall s"))
        .access.mainEntrance;
    expect(main(HALL)).toMatchObject({ door: "front", basis: "street" });
    expect(main(BARE)).toEqual(main(HALL));
  });

  it("where the flight is the limit, the stair is what `lint` says to widen", () => {
    const flight = (w: number) =>
      STAIR().replaceAll("width 1000", `width ${w}`).replaceAll("(8300,2000) size 1000", `(8300,2000) size ${w}`);
    const narrow = (stair: string, door = DOOR) =>
      lint(one(WALLS, HALL, stair, door), { ruleset: { minPathClearWidthMm: 900 } }).filter(
        (d) => d.code === "W_PATH_TOO_NARROW",
      );
    const [w] = narrow(flight(800));
    expect(w!.message).toContain("squeezes to 800 mm");
    expect(w!.message).toContain("the bottleneck is the stair to the door from outside into");
    expect(w!.hints!.slice(0, 2)).toEqual([
      "Write `width 900` on stair `st6` (now 800) on every storey it stands on, with each flight, and each landing where a flight meets it, at least 900 mm across: the way in from its landing is no wider than its flights.",
      "With it widened the walk clears the 900 mm minimum.",
    ]);
    expect(w!.hints!.join(" ")).not.toContain("door/opening");
    expect(w!.hints!.join(" ")).not.toContain('door "front"');
    // The edit the hint quotes clears it; the flight's size alone changes nothing, the clause alone is refused.
    const written = flight(800);
    const clause = (s: string) => s.replaceAll("width 800", "width 900");
    const size = (s: string) => s.replaceAll("size 800x1300", "size 900x1300");
    expect(narrow(size(clause(written)))).toEqual([]);
    expect(narrow(size(written))[0]!.hints).toEqual(w!.hints);
    const refused = compile(one(WALLS, HALL, clause(written), DOOR), { noCache: true }).diagnostics;
    expect(refused.map((d) => d.code)).toContain("E_STAIR_WIDTH");
    // Both too narrow: both are named, and either one alone does not clear it.
    const small = DOOR.replaceAll("1010", "800");
    const both = narrow(flight(800), small)[0]!.hints!;
    expect(both[0]).toContain("Write `width 900` on stair `st6`");
    expect(both[1]).toBe('Widen door "front" to `width 960` (now 800).');
    expect(narrow(flight(900), small)[0]!.hints![0]).toContain("which lets the walk clear");
    expect(narrow(flight(900), DOOR.replaceAll("1010", "960"))).toEqual([]);
  });

  it("a piece at the foot closes the walk; one under the landing does not", () => {
    const walk = (piece: string) => read(one(WALLS, HALL, STAIR(), DOOR, piece)).circulation!;
    expect(walk("furniture shelf at (8310,310) size 2200x400").rooms[0]!.walkDistanceMm).toBe(1500);
    const shut = walk("furniture sofa at (8000,3310) size 1500x900");
    expect(shut.rooms).toEqual([]);
    expect(shut.blocked!.map((b) => b.roomId)).toEqual(["kg"]);
    // `W_ROOM_NO_CLEAR_PATH` says it too, in a rectangle and a polygon: nobody stands on the flight.
    const L = "room id=kg polygon (4150,300) (10850,300) (10850,7850) (6000,7850) (6000,5000) (4150,5000)";
    for (const room of [HALL, L]) {
      const at = (piece: string) => codes(one(WALLS, room, STAIR(), DOOR, piece));
      expect(at("furniture sofa at (8000,3310) size 1500x900")).toContain("W_ROOM_NO_CLEAR_PATH");
      expect(at("furniture sofa at (8000,4500) size 1500x900")).not.toContain("W_ROOM_NO_CLEAR_PATH");
    }
    // A stairwell drawn tight round its flight has no floor past the foot, and is not called blocked.
    // Nor is one the flight runs out past: there is no floor to start from.
    const past = "room id=kg at (4150,300) size 6700x2600";
    expect(codes(one(WALLS, past, STAIR(), DOOR))).not.toContain("W_ROOM_NO_CLEAR_PATH");
    const tight = "room id=kg at (8250,300) size 2360x3000";
    expect(codes(one(WALLS, tight, STAIR(), DOOR))).not.toContain("W_ROOM_NO_CLEAR_PATH");
  });

  it("the floor a person reaches is counted from the foot of the stair", () => {
    // An L-shaped hall, a shelf along the wall under the landing: on the floor the door is shut by it.
    const hall =
      "room id=kg polygon (4150,300) (10850,300) (10850,7850) (6000,7850) (6000,5000) (4150,5000)\n    furniture shelf at (8310,300) size 2230x400";
    const src = one(WALLS, hall, STAIR(), DOOR);
    const clear = (text: string) => {
      const els = resolvePlan(text).ir!.elements;
      const of = <T>(kind: string): T[] => els.filter((e) => e.kind === kind) as T[];
      return computeRoomClearances(of<RRoom>("room"), of<RFurniture>("furniture"), of<RDoor>("door"), [], [], 1)[0]!;
    };
    expect(clear(src).reachableClearAreaM2).toBe(clear(src).totalClearAreaM2);
    expect(clear(src.replaceAll(" on st6.landing", "")).reachableClearAreaM2).toBe(0);
    expect(codes(src)).not.toContain("W_ROOM_NO_CLEAR_PATH");
  });

  it("the drawn walk starts where the measured one does", () => {
    const { ir } = resolvePlan(one(WALLS, HALL, STAIR(), DOOR));
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    const doors = ir!.elements.filter((e): e is RDoor => e.kind === "door");
    const access = buildDoorAccessGraph(rooms, doors, 1);
    const o = computeCirculationOverlay(rooms, ir!.walls, doors, [], [], access, 1, undefined, verticalsOf(ir!))!;
    expect(o.entranceAt).toEqual({ x: 8800, y: 3300 });
    expect(o.rooms[0]!.path[0]).toEqual({ x: 8300, y: 3375 });
  });
});

suite("walking off a landing stair (RM9.492)", () => {
  it.each(["", "rotate 90", "mirror y"])("finds clear floor beside a tight foot, %s", (how) => {
    const tight = HALL.replaceAll("7550", "3000");
    const plan = (extra: string) =>
      one(
        `component entry() {\n    ${[WALLS, tight, STAIR(), DOOR, extra].join("\n    ")}\n  }`,
        `place entry() as a at (12000,12000) ${how}`,
      );
    const walk = (extra = "") => read(plan(extra)).circulation!;
    expect(walk().rooms[0]).toMatchObject({ roomId: "a.kg", bottleneckClearWidthMm: 950 });
    expect(walk().rooms[0]!.walkDistanceMm).toBeGreaterThan(0);
    const snug = plan("").replaceAll("(4150,300) size 6700x3000", "(8250,300) size 2360x3000");
    expect(read(snug).circulation!.rooms[0]).toMatchObject({ roomId: "a.kg", walkDistanceMm: 0 });
    expect(walk("wall id=end partition thickness 100 { (8000,3300) (9600,3300) }").rooms).toEqual([]);
    expect(walk("furniture sofa at (8000,3310) size 1500x900").rooms).toEqual([]);
    expect(read(plan("").replaceAll("6700x3000", "6700x2600")).circulation!.rooms).toEqual([]);
  });

  it.each([400, 401, 500])("reads the room against the far face of a %i mm wall", (width) => {
    const y = 300 - width / 2;
    const wall = WALLS.replaceAll("id=n exterior thickness 300", `id=n exterior thickness ${width}`).replaceAll(
      ",150)",
      `,${y})`,
    );
    const door = DOOR.replaceAll(",150)", `,${y})`);
    const far = `room id=nb at (4150,${300 - width - 4000}) size 6700x4000`;
    const front = one(wall, HALL, STAIR(), door);
    expect(read(front).access.entrances).toEqual(["front"]);
    const inner = one(wall, HALL, far, STAIR(), door);
    const s = read(inner);
    expect(s.doors[0]!.between).toEqual(["kg", "nb"]);
    expect(s.access).toMatchObject({ entrances: [], edges: [{ exterior: false, between: ["kg", "nb"] }] });
    expect(codes(inner)).toContain("W_NO_ENTRANCE");
  });
});
