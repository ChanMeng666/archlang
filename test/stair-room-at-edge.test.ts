/**
 * The room a stair is boarded in and stepped off into is the room beyond that edge of the flight,
 * never the room over the flight's centre (product roadmap RM9.567). One reading for
 * `describe().verticals[].room`, the shaft graph's stops, the walk of a storey a stair arrives on, the
 * privacy depth and the hints; and the law that it turns and flips with the building.
 */
import { describe as suite, expect, it } from "vitest";
import { buildingRoomReach, DEFAULT_TOL, resolvePlan, storeyGrounded } from "../src/analyze.js";
import { compile, type Diagnostic, describe, lint } from "../src/index.js";
import { arrivalRuns, edgeRoomProbes, roomAtEdge, roomOfVertical, verticalsOf } from "../src/vertical.js";
import type { RRoom } from "../src/ir.js";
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
  it("probes just beyond the edge, then the edge, then the centre", () => {
    const f = { at: { x: 100, y: 1300 }, size: { w: 1000, h: 3400 } };
    expect(edgeRoomProbes(f, "top")).toEqual([
      { x: 600, y: 1299 },
      { x: 600, y: 1300 },
      { x: 600, y: 3000 },
    ]);
    expect(edgeRoomProbes(f, "right")[0]).toEqual({ x: 1101, y: 3000 });
    const room = (id: string, x: number, y: number, w: number, h: number) =>
      ({ kind: "room", id, at: { x, y }, size: { w, h } }) as unknown as RRoom;
    const over = room("over", 0, 1300, 2000, 3400); // exactly the flight's length
    const beyond = room("beyond", 0, 0, 2000, 1300);
    expect(roomAtEdge(f, "top", [over, beyond])).toBe("beyond");
    // No floor beyond the edge: the room the edge is on the boundary of, then the one over the centre.
    expect(roomAtEdge(f, "top", [over])).toBe("over");
    expect(roomAtEdge(f, "top", [room("mid", 0, 2000, 2000, 2000)])).toBe("mid");
    expect(roomAtEdge(f, "top", [room("far", 5000, 5000, 100, 100)])).toBeNull();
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

  it("names a stair by the room it is boarded in", () => {
    // The foot is hard against the partition, so the hint's stair is the living room's.
    const src = CUPBOARD.replace("size 1150x3200 label", "size 1150x4700 label")
      .replace("(0,3200) (1150,3200) (1150,0)", "(0,4700) (1150,4700) (1150,0)")
      .replace("(0,3200) (1150,3200) label", "(0,4700) (1150,4700) label");
    expect(read(src).levels![0]!.verticals![0]!.room).toBe("liv");
  });
});

suite("a straight flight's foot and head on a middle storey", () => {
  /** Three storeys, one straight stair. On the middle one a partition parts the head (north) from the foot. */
  const tower = (door: boolean): string => {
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
    wall id=p interior thickness 100 { (0,3500) (3000,3500) }
    wall id=q interior thickness 100 { (4000,3500) (9000,3500) }
    room id=north at (0,0) size 9000x3500 label "Gallery" uses circulation
    room id=south at (0,3500) size 9000x4500 label "Lobby" uses circulation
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

  it("a house entered at the top steps off a middle flight at its foot", () => {
    // Four storeys, the only door on the top one. Coming down onto level 2, the flight between 2
    // and 3 is level 2's own: stepped off at its foot (the bottom edge), not at the tail of the
    // flight level 3 draws on up.
    const at = "at (3000,2000) size 1000x3400";
    const storey = (n: number, dir: string, door: boolean): string => `  level ${n} height 2800 {
    ${SHELL(9000, 8000)}
    room id=r${n} at (0,0) size 9000x8000 label "Floor ${n}" uses hall
    ${door ? "door id=f on shell at 18500 width 1000" : ""}
    stair id=a ${at} dir ${dir}
  }`;
    const src = `plan "Entered at the top" {\n  units mm\n${[
      storey(1, "up", false),
      storey(2, "up", false),
      storey(3, "up", false),
      storey(4, "down", true),
    ].join("\n")}\n}\n`;
    const { levels } = resolvePlan(src);
    const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
    const runs = arrivalRuns(
      inputs,
      (n) => storeyGrounded(inputs.find((x) => x.level === n)!.ir, DEFAULT_TOL),
      buildingRoomReach(inputs, DEFAULT_TOL),
    );
    expect([1, 2, 3].map((n) => runs.get(n)?.map((a) => a.edges))).toEqual([[["bottom"]], [["bottom"]], [["bottom"]]]);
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
      if (roomOfVertical(st, rooms) !== centre?.id) parted++;
    }
    // The generator does reach the case the law is about.
    expect(parted).toBeGreaterThanOrEqual(5);
  }, 120_000);
});
