/**
 * The room a stair is boarded in and stepped off into is the room beyond that edge of the flight,
 * never the room over the flight's centre (product roadmap RM9.567). One reading for
 * `describe().verticals[].room`, the shaft graph's stops, the walk of a storey a stair arrives on, the
 * privacy depth and the hints; and the law that it turns and flips with the building.
 */
import { describe as suite, expect, it } from "vitest";
import { resolvePlan } from "../src/resolve-full.js";
import { DEFAULT_TOL } from "../src/analyze.js";
import { buildingRoomReach, storeyGrounded } from "../src/analyze/storey-walk.js";
import { compile, type Diagnostic, describe, lint } from "../src/index.js";
import { TREAD_GOING_MM } from "../src/elements/vertical-glyphs.js";
import { edgeRoomProbes, END_STEP_MM, verticalsOf } from "../src/vertical.js";
import { arrivalRuns, roomAtEdge, roomOfVertical } from "../src/vertical-links.js";
import { barriersOf, MAX_WALL_BAND_STEPS, NO_WALLS, wallBarriers } from "../src/wall-band.js";
import type { RRoom, RWall } from "../src/ir.js";
import { exampleNames } from "./helpers/corpus.js";
import { sha256 } from "./helpers/digest.js";
import { readFileSync } from "node:fs";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { type Building, FRAMES, placed } from "./helpers/shaft-equivariance-models.js";

const SHELL = (w: number, d: number): string =>
  `wall id=shell exterior thickness 200 { (0,0) (${w},0) (${w},${d}) (0,${d}) close }`;
const read = (src: string) => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return describe(src);
};
const of = (src: string, code: string): Diagnostic[] => lint(src).filter((d) => d.code === code);
const stops = (src: string) => read(src).vertical!.connections.map((c) => c.stops);

/** A bedroom built over the low end of the stair: the head, where a person steps off, is on the landing. */
const bedroomOverFoot = (partitionY = 2900): string => `plan "Bedroom over the foot of the stair" {
  units mm
  level 1 "Ground" height 2700 {
    ${SHELL(8000, 8000)}
    room id=liv at (0,0) size 8000x8000 label "Living" uses living
    window id=w on shell at 2000 width 2400
    door id=front on shell at 17500 width 1000
    stair id=s at (100,1300) size 1000x3400 dir up
  }
  level 2 "First" height 2600 {
    ${SHELL(8000, 8000)}
    wall id=p interior thickness 100 { (0,${partitionY}) (8000,${partitionY}) }
    room id=land at (0,0) size 8000x${partitionY} label "Landing" uses circulation
    room id=bed at (0,${partitionY}) size 8000x${8000 - partitionY} label "Bedroom" uses bedroom
    door id=d on p at 5000 width 800 swing into bed
    window id=w on shell at 19000 width 1500
    stair id=s at (100,1300) size 1000x3400 dir down
    void id=well at (100,1300) size 1000x1550
  }
}
`;

/** A closed cupboard under the upper part of the flight: the foot is in the living room. */
const CUPBOARD = `plan "Cupboard under the stair" {
  units mm
  level 1 "Ground" height 2700 {
    ${SHELL(8000, 8000)}
    wall id=c interior thickness 100 { (0,3200) (1150,3200) (1150,0) }
    room id=cup at (0,0) size 1150x3200 label "Under-stair void" uses storage
    room id=liv polygon (1150,0) (8000,0) (8000,8000) (0,8000) (0,3200) (1150,3200) label "Living" uses living
    window id=w on shell at 4000 width 2400
    door id=front on shell at 17500 width 1000
    stair id=s at (100,1300) size 1000x3400 dir up
  }
  level 2 "First" height 2600 {
    ${SHELL(8000, 8000)}
    room id=stu at (0,0) size 8000x8000 label "Studio" uses office
    window id=w on shell at 4000 width 1500
    stair id=s at (100,1300) size 1000x3400 dir down
    void id=well at (100,1300) size 1000x3400
  }
}
`;

/** Three storeys with a 500 mm pinch on the middle one; its stair is one id, or the flight down and the flight up under two. */
const pinch = (twoIds: boolean): string => {
  const at = "at (3000,2000) size 1000x3400";
  return `plan "Pinch on the first floor" {
  units mm
  level 1 "Ground" height 2800 {
    ${SHELL(9000, 8000)}
    room id=hall at (0,0) size 9000x8000 label "Hall" uses hall
    door id=f on shell at 18500 width 1000
    stair id=a ${at} dir up
  }
  level 2 "First" height 2800 {
    ${SHELL(9000, 8000)}
    wall id=p interior thickness 100 { (5500,0) (5500,8000) }
    room id=land at (0,0) size 5500x8000 label "Landing" uses circulation
    room id=bed at (5500,0) size 3500x8000 label "Bedroom" uses bedroom
    door id=d on p at 7200 width 800 swing into bed
    window id=w on shell at 7000 width 1500
    ${twoIds ? `stair id=a ${at} dir down\n    stair id=b ${at} dir up` : `stair id=a ${at} dir up`}
    void id=v ${at}
    furniture bookcase id=k1 at (100,6500) size 2900x400
    furniture bookcase id=k2 at (3620,6500) size 1830x400
  }
  level 3 "Second" height 2800 {
    ${SHELL(9000, 8000)}
    room id=top at (0,0) size 9000x8000 label "Attic" uses storage
    stair id=${twoIds ? "b" : "a"} ${at} dir down
    void id=v ${at}
  }
}
`;
};

/** A half-turn stair through three storeys. On the middle one it arrives on the landing and climbs on
 *  from the study, which has a door to the landing or none. */
const turning = (door: boolean): string => {
  const st = (dir: string): string => `stair id=s dir ${dir} width 900 {
      flight at (3000,3000) size 900x1960
      landing at (3000,2100) size 2000x900
      flight at (4100,3000) size 900x1960
    }`;
  return `plan "Turning stair, two rooms" {
  units mm
  level 1 "Ground" {
    ${SHELL(8000, 8000)}
    room id=west at (0,0) size 8000x8000 label "Living" uses living
    window id=w on shell at 2000 width 2400
    door id=front on shell at 17500 width 1000
    ${st("up")}
  }
  level 2 "First" {
    ${SHELL(8000, 8000)}
    wall id=p interior thickness 100 { (4000,3000) (4000,8000) }
    wall id=q interior thickness 100 { (0,3000) (4000,3000) }
    room id=west at (0,3000) size 4000x5000 label "Study" uses office
    room id=land polygon (0,0) (8000,0) (8000,8000) (4000,8000) (4000,3000) (0,3000) label "Landing" uses circulation
    ${door ? "door id=d on p at 4000 width 800 swing into west" : ""}
    window id=w on shell at 26000 width 1200
    void id=v at (3000,2100) size 2000x2860
    ${st("up")}
  }
  level 3 "Second" {
    ${SHELL(8000, 8000)}
    room id=top at (0,0) size 8000x8000 label "Attic room" uses office
    window id=w on shell at 2000 width 2400
    void id=v at (3000,2100) size 2000x2860
    ${st("down")}
  }
}
`;
};

suite("the room at a stair's end is the room beyond that edge", () => {
  it("probes just beyond the edge, then just inside it, then the centre", () => {
    const f = { at: { x: 100, y: 1300 }, size: { w: 1000, h: 3400 } };
    expect(edgeRoomProbes(f, "top")).toEqual({
      beyond: { x: 600, y: 1299 },
      inside: { x: 600, y: 1301 },
      step: { x: 600, y: 1580 },
      centre: { x: 600, y: 3000 },
    });
    expect(END_STEP_MM).toBe(TREAD_GOING_MM);
    expect(edgeRoomProbes(f, "right").beyond).toEqual({ x: 1101, y: 3000 });
    const room = (id: string, x: number, y: number, w: number, h: number) =>
      ({ kind: "room", id, at: { x, y }, size: { w, h } }) as unknown as RRoom;
    const over = room("over", 0, 1300, 2000, 3400); // exactly the flight's length
    const beyond = room("beyond", 0, 0, 2000, 1300);
    expect(roomAtEdge(f, "top", [over, beyond], NO_WALLS)).toBe("beyond");
    // No floor beyond the edge: the room on the flight's own side of it, then the one over the centre.
    expect(roomAtEdge(f, "top", [over], NO_WALLS)).toBe("over");
    expect(roomAtEdge(f, "top", [room("mid", 0, 2000, 2000, 2000)], NO_WALLS)).toBe("mid");
    expect(roomAtEdge(f, "top", [room("far", 5000, 5000, 100, 100)], NO_WALLS)).toBeNull();
  });

  it("does not look through a wall: a solid wall across the edge leaves the stair on its own side", () => {
    const f = { at: { x: 100, y: 1300 }, size: { w: 1000, h: 3400 } };
    const room = (id: string, y: number, h: number) =>
      ({ kind: "room", id, at: { x: 0, y }, size: { w: 2000, h } }) as unknown as RRoom;
    // Source order must not decide it: the far room is written first.
    const rooms = [room("beyond", 0, 1300), room("over", 1300, 3400)];
    const wall = {
      kind: "wall",
      id: "p",
      thickness: 100,
      closed: false,
      points: [
        { x: 0, y: 1300 },
        { x: 2000, y: 1300 },
      ],
    } as unknown as RWall;
    const host = { wallId: "p", index: 0 };
    const cut = (x: number, width: number) => ({ at: { x, y: 1300 }, width, host }) as never;
    expect(roomAtEdge(f, "top", rooms, { walls: [wall], connectors: [] })).toBe("over");
    // A door in that wall at the head: through it. Beside the head, or on another wall: not.
    expect(roomAtEdge(f, "top", rooms, { walls: [wall], connectors: [cut(600, 900)] })).toBe("beyond");
    expect(roomAtEdge(f, "top", rooms, { walls: [wall], connectors: [cut(1500, 900)] })).toBe("over");
    expect(
      roomAtEdge(f, "top", rooms, {
        walls: [wall],
        connectors: [{ at: { x: 600, y: 1300 }, width: 900, host: { wallId: "q", index: 0 } } as never],
      }),
    ).toBe("over");
    // A wall that stops short of the probe, or stands 60 mm beyond it, is not across the edge.
    const short = {
      ...wall,
      points: [
        { x: 0, y: 1300 },
        { x: 400, y: 1300 },
      ],
    } as unknown as RWall;
    expect(roomAtEdge(f, "top", rooms, { walls: [short], connectors: [] })).toBe("beyond");
    const far = {
      ...wall,
      points: [
        { x: 0, y: 1189 },
        { x: 2000, y: 1189 },
      ],
    } as unknown as RWall;
    expect(roomAtEdge(f, "top", rooms, { walls: [far], connectors: [] })).toBe("beyond");
  });

  it("a bedroom over the foot of the stair: a person arrives on the landing, not in the bedroom", () => {
    const src = bedroomOverFoot();
    expect(stops(src)).toEqual([
      [
        { level: 1, dir: "up", room: "liv" },
        { level: 2, dir: "down", room: "land" },
      ],
    ]);
    const s = read(src);
    expect(s.levels![1]!.verticals![0]!.room).toBe("land");
    // Depth is counted from the landing, and both rooms are walked.
    expect(s.levels![1]!.access.rooms.map((r) => [r.id, r.depthFromEntrance])).toEqual([
      ["land", 1],
      ["bed", 2],
    ]);
    expect(s.levels![1]!.circulation!.rooms.map((r) => r.roomId)).toEqual(["land", "bed"]);
    expect(s.levels![1]!.circulation!.unmeasured ?? []).toEqual([]);
    expect(of(src, "W_ROOM_VIA_PRIVATE")).toEqual([]);
    expect(lint(src)).toEqual([]);
  });

  it("reads that plan as it reads the one with the partition 200 mm on, where the centre was on the landing too", () => {
    const facts = (src: string) => {
      const s = read(src);
      return {
        stops: s.vertical!.connections.map((c) => c.stops),
        depth: s.levels![1]!.access.rooms.map((r) => [r.id, r.depthFromEntrance]),
        walked: s.levels![1]!.circulation!.rooms.map((r) => r.roomId),
        codes: lint(src).map((d) => d.code),
      };
    };
    expect(facts(bedroomOverFoot(2900))).toEqual(facts(bedroomOverFoot(3100)));
  });

  it("a closed cupboard under the flight does not cut off the floor above", () => {
    const s = read(CUPBOARD);
    expect(s.vertical!.reachable_levels).toEqual([1, 2]);
    expect(s.vertical!.connections[0]!.stops.map((x) => x.room)).toEqual(["liv", "stu"]);
    expect(of(CUPBOARD, "W_NO_ENTRANCE")).toEqual([]);
    expect(s.levels![1]!.circulation!.rooms.map((r) => r.roomId)).toEqual(["stu"]);
  });

  /** The cupboard grown to the foot of the stair: the whole flight is inside it, behind a wall with no door. */
  const SEALED = CUPBOARD.replace("size 1150x3200 label", "size 1150x4700 label")
    .replace("(0,3200) (1150,3200) (1150,0)", "(0,4700) (1150,4700) (1150,0)")
    .replace("(0,3200) (1150,3200) label", "(0,4700) (1150,4700) label");

  it("a stair wholly inside a closed cupboard is the cupboard's, though the living room is 1 mm past its foot", () => {
    const s = read(SEALED);
    expect(s.levels![0]!.verticals![0]!.room).toBe("cup");
    expect(s.vertical!.connections[0]!.stops[0]!.room).toBe("cup");
    expect(s.vertical!.reachable_levels).toEqual([1]);
    const [d] = of(SEALED, "W_NO_ENTRANCE");
    expect(d!.level).toBe(2);
    expect(d!.hints![0]).toContain("On level 1, stair `s` stands in room `cup`");
    // A door in the cupboard's wall at the foot (x 200 to 1000 of the foot's 100 to 1100) clears it: the
    // stair is then stepped onto through that door, from the living room.
    const opened = SEALED.replace("door id=front", "door id=c1 on c at 600 width 800\n    door id=front");
    expect(of(opened, "W_NO_ENTRANCE")).toEqual([]);
    expect(read(opened).vertical!.reachable_levels).toEqual([1, 2]);
    expect(read(opened).vertical!.connections[0]!.stops[0]!.room).toBe("liv");
    expect(read(opened).levels![0]!.verticals![0]!.room).toBe("liv");
  });

  /** A hall with the front door, and a store with no door behind a solid partition at the stair's foot. */
  const storeBehind = (door = ""): string => `plan "Store behind the foot" {
  units mm
  level 1 height 2700 {
    ${SHELL(8000, 8000)}
    wall id=p interior thickness 100 { (0,4000) (8000,4000) }
    room id=store at (0,4000) size 8000x4000 label "Store" uses storage
    room id=hall at (0,0) size 8000x4000 label "Hall" uses hall
    door id=front on shell at 2000 width 1000
    ${door}
    stair id=s at (3000,1000) size 1000x3000 dir up
  }
  level 2 height 2600 {
    ${SHELL(8000, 8000)}
    room id=up at (0,0) size 8000x8000 label "Studio" uses office
    stair id=s at (3000,1000) size 1000x3000 dir down
    void id=well at (3000,1000) size 1000x3000
  }
}
`;

  it("a stair whose foot is hard against a solid wall is not in the room behind that wall", () => {
    const src = storeBehind();
    expect(read(src).vertical!.connections[0]!.stops.map((x) => x.room)).toEqual(["hall", "up"]);
    expect(read(src).vertical!.reachable_levels).toEqual([1, 2]);
    expect(of(src, "W_NO_ENTRANCE")).toEqual([]);
    // With a door in that wall at the foot, the stair is stepped onto through it, from the store.
    const through = storeBehind("door id=d on p at 3500 width 900");
    expect(read(through).vertical!.connections[0]!.stops.map((x) => x.room)).toEqual(["store", "up"]);
    // A door in the same wall beside the foot does not open the foot.
    const beside = storeBehind("door id=d on p at 6000 width 900");
    expect(read(beside).vertical!.connections[0]!.stops.map((x) => x.room)).toEqual(["hall", "up"]);
  });

  it("the same at the head: a solid wall across it keeps the arrival on the stair's side", () => {
    const src = bedroomOverFoot(1300).replace("void id=well at (100,1300) size 1000x1550", "");
    // The partition is now on the head (y = 1300): the landing is behind it, the bedroom on this side.
    expect(stops(src)[0]![1]).toEqual({ level: 2, dir: "down", room: "bed" });
  });

  it("a stair that ends on winders is read at the last winder's back edge", () => {
    // One flight climbing north into a 1000 x 1000 landing of four winders that turns left: the
    // stair is stepped off across the landing's west edge (x = 3000). The rooms part at x = 3200,
    // so the landing's centre (3500) is over `b` and the floor past the edge is `a`.
    const st = (dir: string): string => `stair id=s dir ${dir} width 1000 {
      flight at (3000,4000) size 1000x2000
      landing at (3000,3000) size 1000x1000 winders 4 turn left
    }`;
    const src = `plan "Winders" {
  units mm
  level 1 height 2700 {
    ${SHELL(7000, 7000)}
    room id=g at (0,0) size 7000x7000 label "Hall" uses hall
    door id=front on shell at 2000 width 1000
    ${st("up")}
  }
  level 2 height 2700 {
    ${SHELL(7000, 7000)}
    room id=a at (0,0) size 3200x7000 label "Landing" uses circulation
    room id=b at (3200,0) size 3800x7000 label "Bedroom" uses bedroom
    ${st("down")}
  }
}
`;
    expect(stops(src)).toEqual([
      [
        { level: 1, dir: "up", room: "g" },
        { level: 2, dir: "down", room: "a" },
      ],
    ]);
    expect(read(src).levels![1]!.verticals![0]!.room).toBe("a");
    expect(read(src).levels![1]!.access.rooms.find((r) => r.id === "a")!.depthFromEntrance).toBe(1);
  });
});

suite("a straight flight's foot and head on a middle storey", () => {
  /** Three storeys, one straight stair. On the middle one a partition parts the head (north) from the foot. */
  const tower = (door: boolean, y = 3500, north = 'label "Gallery" uses circulation'): string => {
    const at = "at (3000,2000) size 1000x3400";
    return `plan "Head and foot apart" {
  units mm
  level 1 height 2800 {
    ${SHELL(9000, 8000)}
    room id=hall at (0,0) size 9000x8000 label "Hall" uses hall
    door id=f on shell at 18500 width 1000
    stair id=a ${at} dir up
  }
  level 2 height 2800 {
    ${SHELL(9000, 8000)}
    wall id=p interior thickness 100 { (0,${y}) (3000,${y}) }
    wall id=q interior thickness 100 { (4000,${y}) (9000,${y}) }
    room id=north at (0,0) size 9000x${y} ${north}
    room id=south at (0,${y}) size 9000x${8000 - y} label "Lobby" uses circulation
    ${door ? "door id=d on q at 2000 width 900 swing into south" : ""}
    stair id=a ${at} dir up
    void id=v ${at}
  }
  level 3 height 2800 {
    ${SHELL(9000, 8000)}
    room id=top at (0,0) size 9000x8000 label "Attic" uses storage
    stair id=a ${at} dir down
    void id=v ${at}
  }
}
`;
  };

  it("says where each end is, and rides the stair one flight at a time", () => {
    const [[, mid]] = stops(tower(true)) as [[unknown, unknown]];
    expect(mid).toEqual({ level: 2, dir: "up", room: "south", steps_off: { below: "north", above: "south" } });
    expect(read(tower(true)).vertical!.reachable_levels).toEqual([1, 2, 3]);
    // No door between the two: a person who steps off in the gallery cannot walk to the foot.
    expect(read(tower(false)).vertical!.reachable_levels).toEqual([1, 2]);
  });

  it("the trip back down is no arrival: the room at the foot is still reached through the bedroom", () => {
    // The head is in a bedroom, the foot in the lobby behind its door. Level 3 is reached only through
    // level 2, so coming back down the flight a person is in the lobby they already walked to.
    const src = tower(true, 4000, 'label "Bedroom" uses bedroom');
    const s = read(src);
    expect(s.vertical!.reachable_levels).toEqual([1, 2, 3]);
    expect(s.levels![1]!.access.rooms.map((r) => [r.id, r.depthFromEntrance, r.bottleneckClearWidth])).toEqual([
      ["north", 1, 1000],
      ["south", 2, 840],
    ]);
    expect(of(src, "W_ROOM_VIA_PRIVATE").map((d) => d.level)).toEqual([2]);
    expect(of(src, "W_ROOM_VIA_PRIVATE")[0]!.message).toContain('"Lobby" is reached only through "Bedroom"');
  });

  it("the same under two ids: the flight up is boarded in the lobby, which is no arrival", () => {
    // The stairwell written as the review wrote it: `a` down to level 1 and `b` up to level 3 on one
    // rectangle. `b` lands a person back in the lobby from level 3, which is reached only through
    // level 2: the lobby is still reached through the bedroom, as under one id.
    const at = "at (3000,2000) size 1000x3400";
    const one = tower(true, 4000, 'label "Bedroom" uses bedroom');
    const mid = `stair id=a ${at} dir up\n    void id=v ${at}\n  }\n  level 3`;
    const top = `stair id=a ${at} dir down\n    void id=v ${at}\n  }\n}`;
    expect(one.split(mid).length).toBe(2);
    expect(one.split(top).length).toBe(2);
    const two = one
      .replace(mid, `stair id=a ${at} dir down\n    stair id=b ${at} dir up\n    void id=v ${at}\n  }\n  level 3`)
      .replace(top, `stair id=b ${at} dir down\n    void id=v ${at}\n  }\n}`);
    expect(stops(two).map((c) => c.map((x) => x.room))).toEqual([
      ["hall", "north"],
      ["south", "top"],
    ]);
    expect(read(two).vertical!.reachable_levels).toEqual([1, 2, 3]);
    expect(read(two).levels![1]!.access.rooms.map((r) => [r.id, r.depthFromEntrance])).toEqual([
      ["north", 1],
      ["south", 2],
    ]);
    expect(of(two, "W_ROOM_VIA_PRIVATE").map((d) => [d.level, d.message])).toEqual(
      of(one, "W_ROOM_VIA_PRIVATE").map((d) => [d.level, d.message]),
    );
    expect(of(two, "W_ROOM_VIA_PRIVATE")).toHaveLength(1);
    // With a door from the ground on level 3 the lobby is an arrival of its own, under two ids too.
    const entered = two.replace(
      'label "Attic" uses storage',
      'label "Attic" uses storage\n    door id=f3 on shell at 18500 width 1000',
    );
    expect(of(entered, "W_ROOM_VIA_PRIVATE")).toEqual([]);
  });

  it("a storey reached from above too does arrive at the foot", () => {
    // The same floor with a door from the ground on level 3: now the lobby is an arrival of its own.
    const src = tower(true, 4000, 'label "Bedroom" uses bedroom').replace(
      'room id=top at (0,0) size 9000x8000 label "Attic" uses storage',
      'room id=top at (0,0) size 9000x8000 label "Attic" uses storage\n    door id=f3 on shell at 18500 width 1000',
    );
    const rooms = read(src).levels![1]!.access.rooms;
    expect(rooms.map((r) => [r.id, r.depthFromEntrance])).toEqual([
      ["north", 1],
      ["south", 1],
    ]);
    expect(of(src, "W_ROOM_VIA_PRIVATE")).toEqual([]);
  });

  it("points W_NO_ENTRANCE at the storey where the way breaks", () => {
    const [d] = of(tower(false), "W_NO_ENTRANCE");
    expect(d!.level).toBe(3);
    expect(d!.message).toBe(
      "Level 3 has no exterior door or opening of its own, and the stair that stops here stands in a room nobody can walk to on level 2.",
    );
    expect(d!.hints![0]).toContain("On level 2, stair `a` stands in room `south`");
    // Taking the hint (a door from the room with a way in) clears it.
    expect(of(tower(true), "W_NO_ENTRANCE")).toEqual([]);
  });

  it("does the same for a turning stair whose first and last flights stand in two rooms", () => {
    const [d] = of(turning(false), "W_NO_ENTRANCE");
    expect(d!.message).toContain("nobody can walk to on level 2.");
    expect(d!.hints![0]).toContain("On level 2, stair `s` stands in room `west`");
    expect(stops(turning(false))[0]![1]).toEqual({
      level: 2,
      dir: "up",
      room: "west",
      steps_off: { below: "land", above: "west" },
    });
    expect(of(turning(true), "W_NO_ENTRANCE")).toEqual([]);
    expect(read(turning(true)).vertical!.reachable_levels).toEqual([1, 2, 3]);
  });
});

suite("the arrival edge is an end of the flight between the two stops, whichever of them draws it", () => {
  const arrivalEdges = (dirs: readonly string[], doorOn: number): Array<string[][] | undefined> => {
    const at = "at (3000,2000) size 1000x3400";
    const src = `plan "Dirs" {\n  units mm\n${dirs
      .map(
        (dir, i) => `  level ${i + 1} height 2800 {
    ${SHELL(9000, 8000)}
    room id=r${i + 1} at (0,0) size 9000x8000 label "Floor ${i + 1}" uses hall
    ${i + 1 === doorOn ? "door id=f on shell at 18500 width 1000" : ""}
    stair id=a ${at} dir ${dir}
  }`,
      )
      .join("\n")}\n}\n`;
    const { levels } = resolvePlan(src);
    const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
    const runs = arrivalRuns(
      inputs,
      (n) => storeyGrounded(inputs.find((x) => x.level === n)!.ir, DEFAULT_TOL),
      buildingRoomReach(inputs, DEFAULT_TOL),
    );
    return dirs.map((_, i) => runs.get(i + 1)?.map((a) => a.edges));
  };

  it("from below, past a stop drawn `dir down`: its tail is that flight's head", () => {
    // Level 2 draws `dir down`: the flight down to level 1, whose head is its tail (the top edge).
    // The flight on up is drawn by level 3 alone, `dir down` from its own tail (the top edge), and
    // level 3 is arrived on there, not at the bottom edge opposite level 2's tail.
    expect(arrivalEdges(["up", "down", "down"], 1)).toEqual([undefined, [["top"]], [["top"]]]);
    // A ground stop drawn `dir down` has no flight below it to draw: it is boarded at its tail and
    // left at the other end, as before (`test/shaft-circulation.test.ts` pins the 1400 mm walk).
    expect(arrivalEdges(["down", "down"], 1)).toEqual([undefined, [["bottom"]]]);
    // The ordinary drawing is unchanged.
    expect(arrivalEdges(["up", "up", "down"], 1)).toEqual([undefined, [["top"]], [["top"]]]);
  });

  it("from above, past a stop that climbs on again: its tail is that flight's foot", () => {
    expect(arrivalEdges(["up", "up", "up", "down"], 4)).toEqual([[["bottom"]], [["bottom"]], [["bottom"]], undefined]);
  });
});

suite("the flight up and the flight down of one stairwell under two ids", () => {
  it("walks the middle storey as it does under one id, and reports the same pinch", () => {
    const narrow = (src: string) => of(src, "W_PATH_TOO_NARROW").map((d) => [d.level, d.message]);
    expect(narrow(pinch(false))).toEqual([
      [
        2,
        'The walk from the entrance to "Bedroom" squeezes to 500 mm and stops there — no way in is wider, so no route reaches the room (200 mm below the 700 mm minimum).',
      ],
    ]);
    expect(narrow(pinch(true))).toEqual(narrow(pinch(false)));
    const walk = (src: string) => read(src).levels![1]!.circulation;
    expect(walk(pinch(true))).toEqual(walk(pinch(false)));
    expect(walk(pinch(true))).not.toBeNull();
  });

  it("does not depend on which of the two is written first, where each arrives", () => {
    // A door from the ground on level 3 as well: `a` arrives on level 2 from below, at the head,
    // and `b` from above, at the foot. Each must open its own edge on both obstacles.
    const both = pinch(true).replace(
      'room id=top at (0,0) size 9000x8000 label "Attic" uses storage',
      'room id=top at (0,0) size 9000x8000 label "Attic" uses storage\n    door id=f3 on shell at 18500 width 1000',
    );
    const at = "at (3000,2000) size 1000x3400";
    const swapped = both.replace(
      `stair id=a ${at} dir down\n    stair id=b ${at} dir up`,
      `stair id=b ${at} dir up\n    stair id=a ${at} dir down`,
    );
    expect(swapped).not.toBe(both);
    // All of the walk but the storey's `entranceId`, which names the first way in as written.
    const walk = (src: string) => ({ ...read(src).levels![1]!.circulation!, entranceId: undefined });
    expect(walk(swapped)).toEqual(walk(both));
    expect(walk(both).rooms.find((r) => r.roomId === "land")!.walkDistanceMm).toBe(1800);
    expect(walk(both).rooms.map((r) => r.roomId)).toContain("land");
    const codes = (src: string) => lint(src).map((d) => `${d.level}:${d.code}`);
    expect(codes(swapped)).toEqual(codes(both));
  });

  it("opens the head only for a run on the very rectangle of the flight that arrives", () => {
    // The second stair 100 mm off: another obstacle, whose halo still seals the head.
    const off = pinch(true).replace(
      "stair id=b at (3000,2000) size 1000x3400 dir up",
      "stair id=b at (3000,1900) size 1000x3400 dir up",
    );
    expect(read(off).levels![1]!.circulation?.rooms ?? []).toEqual([]);
  });
});

suite("a door on a stair landing joins the room at the flight's foot", () => {
  it("not the room over the first flight's centre", () => {
    const src = `plan "F" {
  units mm
  height 2350
  wall id=n exterior thickness 300 { (3850,150) (11000,150) }
  wall id=o exterior thickness 300 { (11000,0) (11000,8000) }
  wall id=s exterior thickness 300 { (11150,8000) (3850,8000) }
  wall id=w exterior thickness 300 { (4000,8000) (4000,0) }
  room id=over at (4150,300) size 6700x2700
  room id=kg at (4150,3000) size 6700x4850
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  door id=front at (9430,150) width 1010 wall n on st6.landing
}
`;
    // The first flight spans y 2000 to 3300, its centre over `over`; its foot is in `kg`.
    const s = read(src);
    expect(s.verticals![0]!.room).toBe("kg");
    expect(s.access.edges.find((e) => e.doorId === "front")!.between).toEqual(["exterior", "kg"]);
    // A solid partition hard against the foot (y = 3300, the rooms parted there): the stair, and the
    // door on its landing, are on the flight's side of it. A door in that partition at the foot undoes it.
    const walled = src
      .replace("size 6700x2700", "size 6700x3000")
      .replace("room id=kg at (4150,3000) size 6700x4850", "room id=kg at (4150,3300) size 6700x4550")
      .replace("stair id=st6", "wall id=p interior thickness 100 { (4150,3300) (10850,3300) }\n  stair id=st6");
    const joins = (x: string) => read(x).access.edges.find((e) => e.doorId === "front")!.between;
    expect(read(walled).verticals![0]!.room).toBe("over");
    expect(joins(walled)).toEqual(["exterior", "over"]);
    const cut = walled.replace("door id=front", "door id=d on p at 4650 width 900\n  door id=front");
    expect(read(cut).verticals![0]!.room).toBe("kg");
    expect(joins(cut)).toEqual(["exterior", "kg"]);

    // A demolished wall stands across nothing: with the partition marked `status demolish` the foot is open.
    const gone = walled.replace(
      "wall id=p interior thickness 100 {",
      "wall id=p interior thickness 100 status demolish {",
    );
    expect(gone).not.toBe(walled);
    expect(read(gone).verticals![0]!.room).toBe("kg");
    expect(joins(gone)).toEqual(["exterior", "kg"]);
    // A new wall on the demolished one's line is solid again; a door with no host written, which the
    // hosting rule gives the demolished wall, is re-hosted on the new one and opens the foot.
    const rebuilt = gone.replace(
      "stair id=st6",
      "wall id=p2 interior thickness 100 status new { (4150,3300) (10850,3300) }\n  stair id=st6",
    );
    expect(read(rebuilt).verticals![0]!.room).toBe("over");
    expect(joins(rebuilt)).toEqual(["exterior", "over"]);
    const reopened = rebuilt.replace("door id=front", "door id=d at (8800,3300) width 900\n  door id=front");
    expect(compile(reopened, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(read(reopened).verticals![0]!.room).toBe("kg");
    expect(joins(reopened)).toEqual(["exterior", "kg"]);
  });
});

/** A small deterministic generator (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A random two-storey building on a 100 mm lattice: a shell, a door on the ground storey, one stair
 * (portrait, landscape or a quarter turn) anywhere inside, and upstairs a partition across the floor
 * at a random line, which may cross the stair, touch an end of it or miss it, with a door in it.
 */
function randomBuilding(seed: number): Building {
  const r = rng(seed);
  const pick = (lo: number, hi: number): number => lo + 100 * Math.floor((r() * (hi - lo)) / 100 + 0.5);
  const W = 8000;
  const D = 8000;
  const shape = Math.floor(r() * 3);
  const x = pick(1000, 4500);
  const y = pick(1000, 4500);
  const run = pick(2000, 3000);
  const stair = (dir: string): string =>
    shape === 0
      ? `stair id=st at (${x},${y}) size 1000x${run} dir ${dir}`
      : shape === 1
        ? `stair id=st at (${x},${y}) size ${run}x1000 dir ${dir}`
        : `stair id=st dir ${dir} width 1000 {
      flight at (${x},${y + 1000}) size 1000x${run - 1000}
      landing at (${x},${y}) size 1000x1000
      flight at (${x + 1000},${y}) size ${run - 1000}x1000
    }`;
  const across = r() < 0.5;
  // Near the stair more often than not, so the partition crosses it or touches an end of it.
  const line = pick(Math.max(1500, (across ? y : x) - 500), Math.min(6500, (across ? y : x) + run + 500));
  const doorAt = pick(600, 7400);
  const [a, b] = across
    ? [`at (0,0) size ${W}x${line}`, `at (0,${line}) size ${W}x${D - line}`]
    : [`at (0,0) size ${line}x${D}`, `at (${line},0) size ${W - line}x${D}`];
  const partition = across ? `(0,${line}) (${W},${line})` : `(${line},0) (${line},${D})`;
  const ground = `
    ${SHELL(W, D)}
    room id=g at (0,0) size ${W}x${D} label "Hall" uses hall
    door id=f on shell at ${pick(500, 7500)} width 900
    ${stair("up")}`;
  const upper = `
    ${SHELL(W, D)}
    wall id=p partition thickness 100 { ${partition} }
    room id=a ${a} label "Landing" uses circulation
    room id=b ${b} label "Bedroom" uses bedroom
    door id=d on p at ${doorAt} width 800
    ${stair("down")}`;
  return { name: `Random ${seed}`, storeys: [ground, upper] };
}

suite("the room at a stair's end turns and flips with the building", () => {
  /** What must not move: every room named for the stair, the access depths, the rooms walked, and the findings. */
  const facts = (src: string) => {
    const s = describe(src);
    return {
      ok: s.ok,
      connections: s.vertical?.connections,
      reachable: s.vertical?.reachable_levels,
      rooms: s.levels!.map((l) => (l.verticals ?? []).map((v) => [v.id, v.room])),
      depth: s.levels!.map((l) => l.access.rooms.map((x) => [x.id, x.depthFromEntrance, x.bottleneckClearWidth])),
      walked: s.levels!.map((l) => l.circulation?.rooms.map((x) => x.roomId).sort() ?? null),
      unmeasured: s.levels!.map((l) => (l.circulation?.unmeasured ?? []).map((u) => `${u.roomId}:${u.reason}`).sort()),
      codes: lint(src)
        .map((d) => `${d.level}:${d.code}`)
        .sort(),
    };
  };

  it("the same facts under all eight frames, over 40 random two-storey buildings", async () => {
    await settleWorkerRpc();
    let parted = 0;
    for (let seed = 1; seed <= 40; seed++) {
      await yieldToEventLoop();
      const b = randomBuilding(seed);
      const id = facts(placed(b, FRAMES[0]));
      expect(id.ok, b.name).toBe(true);
      for (const frame of FRAMES.slice(1)) expect(facts(placed(b, frame)), `${b.name}${frame}`).toEqual(id);
      // How many of them the rule decides: the room at the head is not the room over the centre.
      const { levels } = resolvePlan(placed(b, FRAMES[0]));
      const up = levels[1]!.ir;
      const st = verticalsOf(up)[0]!;
      const rooms = up.elements.filter((e): e is RRoom => e.kind === "room");
      const centre = rooms.find(
        (q) =>
          st.at.x + st.size.w / 2 >= q.at.x &&
          st.at.x + st.size.w / 2 <= q.at.x + q.size.w &&
          st.at.y + st.size.h / 2 >= q.at.y &&
          st.at.y + st.size.h / 2 <= q.at.y + q.size.h,
      );
      if (roomOfVertical(st, rooms, barriersOf(up)) !== centre?.id) parted++;
    }
    // The generator does reach the case the law is about.
    expect(parted).toBeGreaterThanOrEqual(5);
  }, 120_000);
});

suite("the walls of a storey are asked once, and by count", () => {
  /** `n` stairs side by side on level 2, each with its head on a solid partition (y = 1300). */
  const many = (n: number): string => {
    const stairs = (dir: string) =>
      Array.from({ length: n }, (_, i) => `stair id=s${i} at (${100 + i * 1100},1300) size 1000x3000 dir ${dir}`).join(
        "\n    ",
      );
    const w = 200 + n * 1100;
    return `plan "Many" {
  units mm
  level 1 height 2700 {
    ${SHELL(w, 6000)}
    room id=g at (0,0) size ${w}x6000 label "Hall" uses hall
    door id=front on shell at 600 width 1000
    ${stairs("up")}
  }
  level 2 height 2700 {
    ${SHELL(w, 6000)}
    wall id=p interior thickness 100 { (0,1300) (${w},1300) }
    room id=land at (0,0) size ${w}x1300 label "Landing" uses circulation
    room id=bed at (0,1300) size ${w}x4700 label "Bedroom" uses bedroom
    ${stairs("down")}
  }
}
`;
  };
  const upper = (n: number) => {
    const { levels } = resolvePlan(many(n));
    const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
    return { inputs, ir: inputs[1]!.ir };
  };

  it("a flight run into a wall, or out past it by less than a tread, is boarded on its own side of it", () => {
    // The wall is 100 thick on y 4500, between a living room and a corridor: its band is 4450 to 4550.
    const rooms = (foot: number, door = ""): string | null | undefined =>
      read(`plan "Run into the wall" {
  units mm
  ${SHELL(6000, 6000)}
  wall id=mid partition thickness 100 { (0,4500) (6000,4500) }
  room id=liv at (0,0) size 6000x4500 uses living
  room id=corr at (0,4500) size 6000x1500 uses circulation
  ${door}
  stair id=st at (500,${foot - 3000}) size 1000x3000 dir up
}`).verticals![0]!.room;
    // The last of these pokes out past it by less than a tread.
    for (const foot of [4400, 4450, 4460, 4500, 4520, 4550, 4600, 4720]) expect(rooms(foot), `${foot}`).toBe("liv");
    // With a whole step past the wall the foot is on the corridor's floor, and so it is through a doorway.
    expect(rooms(4840)).toBe("corr");
    for (const foot of [4500, 4550, 4600])
      expect(rooms(foot, "opening id=o at (1000,4500) width 1200 wall mid"), `${foot}`).toBe("corr");
  });

  /** The cupboard under the stair, with a corridor across the hall from the foot: a wall `thick` wide on y 4700,
   *  and the flight's foot at `foot`. The flight's centre is over the cupboard, which nobody boards it from. */
  const cupboardAnd = (foot: number, thick = 100, wall = "(0,4700) (8000,4700)"): Building => {
    const st = (dir: string) => `stair id=s at (100,${foot - 3400}) size 1000x3400 dir ${dir}`;
    return {
      name: "Cupboard and corridor",
      storeys: [
        `
    ${SHELL(8000, 8000)}
    wall id=c interior thickness 100 { (0,3100) (1150,3100) (1150,0) }
    wall id=m partition thickness ${thick} { ${wall} }
    room id=cup at (0,0) size 1150x3100 label "Under-stair void" uses storage
    room id=liv polygon (1150,0) (8000,0) (8000,4700) (0,4700) (0,3100) (1150,3100) label "Living" uses living
    room id=corr at (0,4700) size 8000x3300 label "Corridor" uses circulation
    door id=dm on m at 5000 width 900
    door id=front on shell at 11000 width 1000
    ${st("up")}`,
        `
    ${SHELL(8000, 8000)}
    room id=stu at (0,0) size 8000x8000 label "Studio" uses office
    ${st("down")}`,
      ],
    };
  };

  it("a flight run into a wall is in the room hard by the wall, not the one over its centre, in every frame", {
    timeout: 60_000,
  }, () => {
    // Hard against the near face, in the band, on the centre line, on the far face, and out past it.
    for (const foot of [4650, 4660, 4700, 4750, 4800, 4920])
      for (const frame of FRAMES) {
        const d = read(placed(cupboardAnd(foot), frame));
        expect(d.levels![0]!.verticals![0]!.room, `${foot}${frame}`).toBe("g.liv");
      }
    // A wall thicker than a step, whose near face is further in than the last step reaches.
    for (const frame of FRAMES)
      expect(read(placed(cupboardAnd(4850, 400), frame)).levels![0]!.verticals![0]!.room, frame).toBe("g.liv");
    // Across at a slant, or curved: the floor hard by its face along the middle of the flight.
    for (const wall of [
      "(0,4600) (8000,5400)",
      "(0,4700) arc (8000,4700) radius 40000 cw",
      "(0,4600) arc (8000,4600) radius 40000 ccw",
    ])
      for (const frame of FRAMES)
        expect(
          read(placed(cupboardAnd(4760, 100, wall), frame)).levels![0]!.verticals![0]!.room,
          `${wall}${frame}`,
        ).toBe("g.liv");
    // The cupboard stays shut, and the house keeps its way up: neither warning is raised for it.
    const src = placed(cupboardAnd(4700), "");
    expect(of(src, "W_NO_ENTRANCE")).toEqual([]);
    expect(of(src, "W_ROOM_UNREACHABLE").filter((x) => !x.message.includes("Under-stair void"))).toEqual([]);
  });

  /** A landing at the head and a bedroom behind it on the upper storey, the head `past` mm out beyond the wall
   *  between them (negative: short of it), a cupboard over the middle of the flight. */
  const headPast = (past: number): Building => {
    const head = 2950 - past;
    const st = (dir: string) => `stair id=s at (100,${head}) size 1000x3400 dir ${dir}`;
    return {
      name: "Head past a wall",
      storeys: [
        `
    ${SHELL(8000, 8000)}
    room id=liv at (0,0) size 8000x8000 label "Living" uses living
    door id=front on shell at 17500 width 1000
    ${st("up")}`,
        `
    ${SHELL(8000, 8000)}
    wall id=p partition thickness 100 { (0,3000) (8000,3000) }
    wall id=c partition thickness 100 { (0,3800) (1150,3800) (1150,6000) (0,6000) }
    room id=bed at (0,0) size 8000x3000 label "Bedroom" uses bedroom
    room id=cup at (0,3800) size 1150x2200 label "Cupboard" uses storage
    room id=land polygon (0,3000) (8000,3000) (8000,8000) (0,8000) (0,6000) (1150,6000) (1150,3800) (0,3800) label "Landing" uses circulation
    door id=d on p at 5000 width 800 swing into bed
    ${st("down")}`,
      ],
    };
  };

  it("the head of a flight is read the same way", { timeout: 60_000 }, () => {
    for (const past of [-100, -50, 0, 60, 150])
      for (const frame of FRAMES) {
        const d = read(placed(headPast(past), frame));
        expect(d.levels![1]!.verticals![0]!.room, `${past}${frame}`).toBe("g.land");
        expect(
          d.vertical!.connections[0]!.stops.map((s) => s.room),
          `${past}${frame}`,
        ).toEqual(["g.liv", "g.land"]);
      }
  });

  it("known limit: a head hard against a wall, or out past it, is stepped off by the access graph and not by the walk", () => {
    const upper = (past: number) => {
      const s = read(placed(headPast(past), "")).levels![1]!;
      return {
        reached: s.access.rooms.filter((r) => r.reachable).map((r) => r.id),
        walked: s.circulation?.rooms.map((r) => r.roomId),
        unmeasured: s.circulation?.unmeasured?.filter((u) => u.roomId !== "g.cup"),
      };
    };
    // Floor in front of the head: both agree.
    expect(upper(-300)).toEqual({ reached: ["g.bed", "g.land"], walked: ["g.bed", "g.land"], unmeasured: [] });
    // None: nobody steps forward off it, so the walk has no start and says of each room that it is not measured.
    for (const past of [0, 60, 150])
      expect(upper(past), `${past}`).toEqual({
        reached: ["g.bed", "g.land"],
        walked: [],
        unmeasured: [
          { roomId: "g.bed", reason: "unreachable" },
          { roomId: "g.land", reason: "unreachable" },
        ],
      });
  });

  it("charges every wall segment once a stair edge, and nothing for an edge asked again", () => {
    for (const n of [1, 4, 9]) {
      const { inputs, ir } = upper(n);
      const meter = barriersOf(ir).meter!;
      // Level 2 has the shell's four segments and the partition's one. Each stair is asked at one
      // edge, its head: 5 segments a stair.
      const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
      for (const v of verticalsOf(ir)) expect(roomOfVertical(v, rooms, barriersOf(ir))).toBe("bed");
      expect(meter.read).toBe(5 * n);
      // The shaft graph, the arrivals and a second reading of every stair ask the same edges.
      const reach = buildingRoomReach(inputs, DEFAULT_TOL);
      const grounded = (lv: number) => storeyGrounded(inputs.find((x) => x.level === lv)!.ir, DEFAULT_TOL);
      expect(
        arrivalRuns(inputs, grounded, reach)
          .get(2)!
          .map((a) => a.room),
      ).toEqual(Array(n).fill("bed"));
      for (const v of verticalsOf(ir)) roomOfVertical(v, rooms, barriersOf(ir));
      expect(meter.read).toBe(5 * n);
    }
  });

  it("past the cap a storey reads no wall, whoever asks first", () => {
    const { ir } = upper(4);
    const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
    // 5 segments, 4 stairs of one piece, 4 edges each: 80 is the most that can be asked.
    const within = wallBarriers(ir, 80);
    const over = wallBarriers(ir, 79);
    expect(within.walls).toHaveLength(2);
    expect(over.walls).toHaveLength(0);
    for (const v of verticalsOf(ir)) {
      expect(roomOfVertical(v, rooms, within)).toBe("bed");
      expect(roomOfVertical(v, rooms, over)).toBe("land");
    }
    expect(within.meter!.read).toBe(20);
    expect(over.meter!.read).toBe(0);
    expect(MAX_WALL_BAND_STEPS).toBe(4_000_000);
  });

  it("a lint of the storey reads each stair's room once, however many rooms ask", () => {
    // Every room of level 2 asks whether it holds a stair (the privacy rules): the count does not grow
    // with the rooms, and `describe()` after it asks nothing new.
    // (A plan resolves once a source, so the storey `lint` read is this one.)
    const src = many(6);
    lint(src);
    describe(src);
    expect(barriersOf(resolvePlan(src).levels[1]!.ir).meter!.read).toBe(5 * 6);
  });
});

suite("a stair with both its ends in one room is read as it was", () => {
  /**
   * SHA-256 of the SVG, `describe()` and `lint()` of every example that draws a stair on a `level`:
   * in each of them every stair is stepped onto and off in the room over its flight's centre, so
   * reading the room at the edge moves nothing. Taken with this test's own digest on the tree before
   * the card (main with the RM9.532 branch merged, without RM9.567), and equal on the tree with it.
   */
  const digest = (src: string): string =>
    sha256([compile(src, { noCache: true }).svg, JSON.stringify(describe(src)), JSON.stringify(lint(src))].join(" "));
  const PINNED: ReadonlyArray<[string, string]> = [
    // RM9.667: round deducted stamps once (was e01686a5).
    // RM9.949 (was 15134134): a sliding door is read by its one moving panel, or the example door changed.
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 15134134).
    ["garden-house.arch", "b273894004a4ffeed09dc3c84db1aa20ab640c7f198a96423426eb3fd7e833bd"], // RM9.735: pool fence over lawn (was 542e5e5b).
    // RM9.936 (RM-D487, was fbdde8f5): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    // RM9.949 (was 61d123b3): a sliding door is read by its one moving panel, or the example door changed.
    // RM9.820 (was 61d123b3): overall size rounded to 0.01 mm.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 4a746c16).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was fbdde8f5).
    ["hillside-villa.arch", "ed060ac080c8dae9b7dad672b402b91ebfbcafd5838f219a9652ab6c7a53e535"], // RM9.1013: a `sofa_l` is checked by the L it draws (was 6ee9328f). RM9.621: the wall-thickness figures leave the floor for one line of words (was 4a4cc11a)
    // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 8e4277dc)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0cfb237d).
    ["townhouse.arch", "a3ba324f0b8a82f7285c361d380677da3bf1aee4727bb57b6fa8c06ee33574ca"], // RM9.949 (was 0cfb237d)
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 8a7dbb75).
    ["turning-stair.arch", "f274d15416813b7c81c63bf0405edc6b23cdaf38a402cab48d8a9f4dbe27982f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 9c4345e2). RM9.516: a default sill is marked `sill_default` (was 4e85972b)
    ["two-storey.arch", "f000161f29cf41e5b45d49e07e0a7c43e44cdcf75ddcf1f18fc93ce44f960b35"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 676ef234). RM9.516: a default sill is marked `sill_default` (was 3f2be5c3)
  ];

  it("covers every example with a stair on a level", () => {
    const want = exampleNames()
      .filter((n) => {
        const src = readFileSync(`examples/${n}`, "utf8");
        return /^\s*level /m.test(src) && /^\s*stair /m.test(src);
      })
      .sort();
    expect(PINNED.map(([name]) => name).sort()).toEqual(want);
  });

  for (const [name, want] of PINNED)
    it(`${name}: byte-identical`, () => {
      expect(digest(readFileSync(`examples/${name}`, "utf8"))).toBe(want);
    });
});
