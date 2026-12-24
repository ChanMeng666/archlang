import { describe, expect, it } from "vitest";
import { adaptPlan, walkBuilding, walkFloor, walkRoute } from "../src/index.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";

function levels(name: string) {
  const result = adaptPlan(EXAMPLE_FILES[`${name}.arch`]!, { world: WORLD });
  if (!result.ok) throw new Error(result.refusal.message);
  return result.scene.levels;
}

describe("eye-level navigation", () => {
  function search(...args: Parameters<typeof walkRoute>) {
    const job = walkRoute(...args);
    let result = job.next();
    while (!result.done) result = job.next();
    return result.value;
  }

  // SunboX's winder-door.arch (#2262). The two-wall run is deliberately open.
  const winderDoor = `plan "Door under the upper winders" {
  units mm
  level 1 "Ground floor" height 3200 {
    wall id=w exterior thickness 300 { (0,0) (0,5000) (5000,5000) }
    room id=hall at (0,0) size 5000x5000 label "Hall" uses circulation
    door id=front at (3050,5000) width 900
    stair id=s dir up width 1000 {
      flight at (1000,1300) size 1000x2550
      landing at (1000,3850) size 1000x1000 winders 3
      flight at (2000,3850) size 550x1000
      landing at (2550,3850) size 1000x1000 winders 3
      flight at (2550,2900) size 1000x950
    }
  }
}`;
  function hall(source = winderDoor) {
    const result = adaptPlan(source, { world: WORLD });
    if (!result.ok) throw new Error(result.refusal.message);
    return result.scene.levels[0]!;
  }

  it("walks from the side under the upper turn to the front door without boarding the stair", () => {
    const floor = walkFloor(hall());
    const start = floor.place(4100, 4650, 0, 0)!;
    const door = floor.place(3050, 4650, 0, 0)!;
    expect(door?.position).toEqual([3050, 1600, 4650]);
    expect(floor.overheadLandings).toHaveLength(1);
    expect(floor.move(start, 0, -1050)).toEqual(door);
    expect(floor.resume(door)).toEqual(door);
    expect(search([floor], start, door)).toEqual([start, door]);
    expect(floor.move(door, -250, 0).position[2]).toBeCloseTo(4900);
    expect(floor.place(1500, 4400, 0, 0)).toBeUndefined(); // lower turn
    expect(floor.place(1500, 1800, 0, 0)).toBeUndefined(); // low straight flight
  });

  it("keeps just the low winder and the visitor's radius around its sloping edge", () => {
    // At 3000 mm the fifteenth tread tops 2 m, but its underside does not. The next two clear it.
    const level = hall(winderDoor.replace("height 3200", "height 3000"));
    const floor = walkBuilding([level], 1100)[0]!;
    expect(floor.place(2800, 4650, 0, 0)).toBeUndefined();
    expect(floor.place(3100, 4650, 0, 0)).toBeUndefined(); // centre clear, disk overlaps
    const clear = floor.place(3300, 4650, 0, 0)!;
    expect(clear?.position).toEqual([3300, 1100, 4650]);
    expect(floor.move(clear, 0, -500).position[0]).toBeGreaterThan(3100);
    expect(floor.barriers).toContainEqual({ outer: level.stairs[0]!.landings![1]!.winders![0] });
    // The locator outlines the same full turn even where one wedge blocks the walk.
    expect(floor.overheadLandings).toEqual(walkFloor(hall()).overheadLandings);
  });

  it("uses the actual storey gap only on the floor below, even with just a down declaration", () => {
    const base = hall();
    const lower = { ...base, elevation: 4_000_000, storeyHeight: 2_600_000 };
    const upper = { ...base, level: 2, elevation: 7_200_000, stairs: [] };
    const down = { ...base.stairs[0]!, dir: "down" as const };
    for (const [low, high] of [
      walkBuilding([lower, upper]),
      walkBuilding([
        { ...lower, stairs: [] },
        { ...upper, stairs: [down] },
      ]),
    ]) {
      expect(low!.place(3050, 4650, 0, 0)?.position).toEqual([3050, 5600, 4650]);
      expect(high!.place(3050, 4650, 0, 0)).toBeUndefined();
      expect(high!.overheadLandings).toEqual([]);
    }
    expect(walkFloor(lower).place(3050, 4650, 0, 0)).toBeUndefined();
    const legacy = { ...base.stairs[0]!, flights: undefined, landings: undefined };
    expect(walkFloor({ ...base, stairs: [legacy] }).place(3050, 4650, 0, 0)).toBeUndefined();
  });

  it.each(["up", "down"] as const)("keeps both climbs on a middle floor with stacked %s stairs of one id", (dir) => {
    const base = hall();
    const outgoing = { ...base.stairs[0]!, dir };
    const incoming = { ...levels("turning-stair")[0]!.stairs[0]!, dir };
    const middle = (first: typeof incoming) =>
      walkBuilding([
        { ...base, stairs: dir === "up" ? [first] : [] },
        { ...base, level: 2, elevation: base.storeyHeight, stairs: [dir === "up" ? outgoing : first] },
        { ...base, level: 3, elevation: 2 * base.storeyHeight, stairs: dir === "up" ? [] : [outgoing] },
      ])[1]!;
    const floor = middle(incoming);
    expect(floor.place(3050, 4650, 0, 0)?.position).toEqual([3050, 4800, 4650]); // high outgoing turn
    expect(floor.place(1500, 4400, 0, 0)).toBeUndefined(); // low outgoing turn
    expect(floor.place(3130, 600, 0, 0)).toBeUndefined(); // incoming landing
    // No void. Even directly below a high turn, the arriving stair still guards its edge.
    const overlap = middle(outgoing);
    expect(overlap.place(3050, 4650, 0, 0)).toBeUndefined();
    const approach = overlap.place(4100, 4650, 0, 0)!;
    expect(overlap.move(approach, 0, -1050).position[0]).toBeGreaterThan(3550);
  });

  it("allows the walk under the ferry terminal's high core landing", () => {
    const ground = walkBuilding(levels("showcase/ferry-terminal"))[0]!;
    expect(ground.place(34250, 8600, 0, 0)?.position).toEqual([34250, 1600, 8600]);
  });

  it("admits exactly the required finished clearance under a level landing, but no less", () => {
    // Nine of twelve risers at 250 mm place the landing at 2250 mm, with a 250 mm slab.
    const level = hall(`plan "Level landing" {
      units mm
      height 3000
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=r at (0,0) size 6000x6000 label "Hall" uses circulation
      stair id=s dir up width 1000 {
        flight at (1000,2000) size 1000x2240
        landing at (1000,1000) size 1000x1000
        flight at (2000,1000) size 560x1000
      }
    }`);
    const at = (storeyHeight: number) => walkFloor({ ...level, storeyHeight }).place(1500, 1500, 0, 0);
    expect(at(level.storeyHeight - 1)).toBeUndefined();
    expect(at(level.storeyHeight)).toBeDefined();
    expect(at(level.storeyHeight + 1)).toBeDefined();
  });

  it("keeps seven low treads per eight-winder exit at the stair piece limit", () => {
    // Three risers to the turn, seven across it and one off it. At 230 mm per riser only
    // the last underside clears 2 m. Use the full piece budget after one wall and one room.
    const level = hall(`plan "Exit turn" {
      units mm
      height 2530
      wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=r at (0,0) size 6000x6000 label "Hall" uses circulation
      stair id=s dir up width 1000 {
        flight at (1000,2000) size 1000x560
        landing at (1000,1000) size 1000x1000 winders 8 turn right
      }
    }`);
    // At 285 mm per riser tread eight clears only 1995 mm. Using the stringer's
    // capped 250 mm depth instead would wrongly open it at 2030 mm.
    expect(walkFloor({ ...level, storeyHeight: 3_135_000 }).barriers).toHaveLength(1 + 6);
    const stairs = Array.from({ length: 2499 }, (_, i) => ({ ...level.stairs[0]!, id: `s${i}` }));
    const floor = walkFloor({ ...level, stairs });
    expect(floor.barriers).toHaveLength(stairs.length * (1 + 7));
    expect(floor.overheadLandings).toHaveLength(stairs.length);
    expect(floor.place(1500, 1500, 0, 0)).toBeUndefined();
    expect(floor.place(4000, 1500, 0, 0)).toBeDefined();
  }, 30_000);

  it("finds distant galleries through openings without cutting through walls", () => {
    const building = walkBuilding(levels("museum"));
    const floor = building[0]!;
    const goal = floor.stops.find((s) => s.room === "g3")!.pose;
    const path = search(building, floor.start!.pose, goal)!;
    expect(path.at(-1)).toEqual(goal);
    for (let i = 1; i < path.length; i++) expect(floor.clearPath(path[i - 1]!.position, path[i]!.position)).toBe(true);
  });
  it("can reach the entrance side of a divided room without moving an exact bookmark", () => {
    const building = walkBuilding(levels("furnished-flat"));
    const floor = building[0]!;
    const goal = floor.stops.find((s) => s.room === "r_bath")!.pose;
    const start = floor.start!.pose;
    expect(search(building, start, goal)).toBeUndefined();
    const path = search(building, start, goal, { allowRoomFallback: true })!;
    expect(floor.roomAt(path.at(-1)!.position)).toBe("r_bath");
    for (let i = 1; i < path.length; i++) expect(floor.clearPath(path[i - 1]!.position, path[i]!.position)).toBe(true);
  });

  it("routes through stacked stairs sharing an id, including from mid-flight, but never through a slab", () => {
    const plan = levels("townhouse");
    const building = walkBuilding(plan);
    const start = building[0]!.start!.pose;
    const end = building[2]!.start!.pose;
    const path = search(building, start, end)!;
    expect(path[0]).toEqual(start);
    expect(path.at(-1)).toEqual(end);
    expect([...new Set(path.flatMap((p) => (p.stair ? [p.stair.from] : [])))]).toEqual([1, 2]);
    const midway = path.find((p) => p.stair?.from === 2 && p.level === 3)!;
    expect(search(building, midway, start)?.at(-1)).toEqual(start);
    expect(search(building, start, midway)?.at(-1)).toEqual(midway);
    const lower = path.find((p) => p.stair?.from === 2)!;
    for (const [a, b] of [
      [lower, midway],
      [midway, lower],
    ] as const) {
      const segment = search(building, a, b)!;
      expect(segment[0]).toEqual(a);
      expect(segment.at(-1)).toEqual(b);
      expect(segment.every((p) => p.stair?.from === 2)).toBe(true);
    }
    const blocked = walkBuilding(plan.map((f) => ({ ...f, voids: [] })));
    expect(search(blocked, start, end)).toBeUndefined();
    expect(search(building, start, { ...end, position: [-1000, 7600, -1000] })).toBeUndefined();
  });

  it("finds a clear interior viewpoint in each room, including irregular rooms and upper floors", () => {
    for (const name of ["showcase/riverside-house", "gallery-l", "aquarium", "laneway-house"]) {
      for (const level of levels(name)) {
        const floor = walkFloor(level);
        expect(
          floor.stops.map((s) => s.room),
          name,
        ).toEqual(level.floors.map((f) => f.id));
        for (const { room, pose } of floor.stops) {
          const [x, y, z] = pose.position;
          expect(floor.roomAt(pose.position), name).toBe(room);
          expect(floor.place(x, z, pose.yaw, pose.pitch)).toEqual(pose);
          expect(y).toBe(level.elevation / 1000 + 1600);
        }
      }
    }
  });

  it("crosses a doorway and blocks the adjoining partition even in one long step", () => {
    const floor = walkFloor(levels("two-storey")[0]!);
    // From the hall, facing east into the living room, looking almost straight down.
    const door = floor.place(1500, 1800, Math.PI / 2, -1.45)!;
    expect(floor.roomAt(door.position)).toBe("hall");
    const across = floor.move(door, 3000, 0);
    expect(across.position).toEqual([4500, 1600, 1800]);
    expect(floor.roomAt(across.position)).toBe("living");
    const wall = floor.place(1500, 2750, Math.PI / 2, 0)!;
    const stopped = floor.move(wall, 3000, 0);
    expect(stopped.position[0]).toBeGreaterThan(1800);
    expect(stopped.position[0]).toBeLessThanOrEqual(2000);
    const sliding = floor.move(stopped, 500, 500);
    expect(sliding.position[0]).toBeLessThanOrEqual(2000);
    expect(sliding.position[2]).toBeCloseTo(3250);
  });

  it("keeps the visitor on the floor, out of windows, furniture and the stairwell", () => {
    const [lower, upper] = levels("two-storey").map(walkFloor);
    expect(lower!.place(-500, -500, 0, 0)).toBeUndefined();
    expect(lower!.place(5000, 0, 0, 0)).toBeUndefined(); // window
    expect(lower!.place(5100, 700, 0, 0)).toBeUndefined(); // sofa
    expect(lower!.place(600, 2400, 0, 0)).toBeUndefined(); // stair
    expect(upper!.place(600, 2400, 0, 0)).toBeUndefined(); // void
    expect(upper!.place(1500, 2400, 0, 0)?.position).toEqual([1500, 4300, 2400]);
    const living = walkFloor(levels("showcase/riverside-house")[1]!);
    expect(living.place(3000, 5000, 0, 0)).toBeUndefined(); // double height
  });

  it("uses the enclosed footprint for a plan without room annotations", () => {
    const shell = { ...levels("one-room")[0]!, floors: [] };
    const floor = walkFloor(shell);
    expect(floor.start?.room).toBeNull();
    expect(walkFloor({ ...shell, footprint: [] }).start).toBeUndefined();
  });
});

describe("walking between storeys", () => {
  it("slows at obstacles and stairs and can change eye height in mid-flight", () => {
    const building = levels("two-storey");
    const low = walkBuilding(building)[0]!;
    const open = low.place(4500, 1800, 0, 0)!;
    const nearWall = low.move(low.place(1500, 2750, Math.PI / 2, 0)!, 1000, 0);
    const midway = low.move(low.entrances[0]!.pose, 1800, 0);
    expect(midway.stair).toBeDefined();
    expect(low.pace(nearWall)).toBeLessThan(low.pace(open));
    expect(low.pace(midway)).toBeLessThan(low.pace(open));
    const seated = walkBuilding(building, 1100)[0]!.resume(midway)!;
    const [x, y, z] = midway.position;
    expect(seated.position).toEqual([x, expect.closeTo(y - 500), z]);
    expect(seated.stair).toEqual(midway.stair);
    expect(seated.yaw).toBe(midway.yaw);
  });

  it("climbs smoothly in either direction, keeping the look angle and the same position on restore", () => {
    const building = levels("two-storey");
    const [low, high] = walkBuilding(building);
    const start = low!.place(550, 4700, 0, 0.7)!;
    let p = start;
    for (let i = 1; i <= 83; i++) {
      const previous = p.position[1];
      p = low!.move(p, 50, 0);
      expect(p.position[1] - previous).toBeGreaterThanOrEqual(0);
      expect(p.position[1] - previous).toBeLessThan(45);
      expect(p.position[2]).toBe(4700 - i * 50);
      if (i === 40) {
        expect(p.stair).toEqual({ id: "stair", from: 1, to: 2 });
        expect(p.position[1]).toBeGreaterThan(2800);
        expect(walkBuilding(building)[0]!.resume(p)).toEqual(p);
        expect(low!.move(p, -2000, 0).position[1]).toBe(1600);
      }
    }
    expect(p).toEqual({ ...start, level: 2, position: [550, 4300, 550] });
    const back = high!.move(p, -4150, 0);
    expect(back.level).toBe(1);
    expect(back.position[2]).toBeCloseTo(4700);
    expect(back.position[1]).toBe(1600);
  });

  it("keeps the landing flat, climbs winders through the corner and turns back on a dog-leg", () => {
    const routes = [
      {
        name: "turning-stair",
        x: 3130,
        z: 3140,
        moves: [
          [2540, 0],
          [0, -2530],
        ],
        height: 4350,
      },
      {
        name: "showcase/riverside-house",
        x: 6750,
        z: 650,
        moves: [
          [0, -2800],
          [-2600, 0],
        ],
        height: 4600,
      },
      {
        name: "showcase/library-pavilion",
        x: 15450,
        z: 14150,
        moves: [
          [0, 3700],
          [1500, 0],
          [0, -3700],
        ],
        height: 5100,
      },
    ] as const;
    for (const { name, x, z, moves, height } of routes) {
      const [low, high] = walkBuilding(levels(name));
      let p = low!.place(x, z, 0, 0)!;
      for (const [a, b] of moves) {
        p = low!.move(p, a, b);
        if (!p.stair) continue;
        const h = p.position[1];
        if (name === "showcase/riverside-house") {
          expect(h).toBeCloseTo(3100);
          expect(low!.move(p, -300, 0).position[1]).toBeGreaterThan(h);
          expect(low!.move(p, 0, 300).position[1]).toBeLessThan(h);
        } else expect(low!.move(p, 0, 200).position[1]).toBe(h);
      }
      expect(p.stair, name).toBeUndefined();
      expect(p.position[1], name).toBe(height);
      for (const [a, b] of [...moves].reverse()) p = high!.move(p, -a, -b);
      expect(p.position[1]).toBe(1600);
      expect(p.position[0]).toBeCloseTo(x);
      expect(p.position[2]).toBeCloseTo(z);
    }
  });

  it("does not board at the side, fall off a flight or climb through an uncut slab", () => {
    const building = levels("two-storey");
    const [low, high] = walkBuilding(building);
    for (const f of [low!, high!]) {
      const beside = f.place(1700, 2600, 0, 0)!;
      const stopped = f.move(beside, 0, -1500);
      expect(stopped.position[0]).toBeGreaterThanOrEqual(1150);
      expect(stopped.stair).toBeUndefined();
    }
    const base = low!.entrances[0]!.pose;
    const midway = low!.move(base, 2400, 0);
    const side = low!.move(midway, 0, 1500);
    expect(side.position[0]).toBeLessThanOrEqual(850);
    expect(side.position[1]).toBe(midway.position[1]);
    for (const [slab, ceiling] of [
      [undefined, 2500],
      [500_000, 2200],
      [100_000, 2600],
    ] as const) {
      const covered = walkBuilding([building[0]!, { ...building[1]!, slab, voids: [] }]);
      const y = covered[0]!.move(base, 4500, 0).position[1];
      expect(y).toBeLessThan(ceiling);
      expect(y).toBeGreaterThan(ceiling - 100);
    }
  });

  it("distinguishes stacked climbs with the same id and permits stairs over lower partitions", () => {
    const floors = walkBuilding(levels("townhouse"));
    const middle = floors[1]!;
    expect(middle.entrances.map((e) => e.target).sort()).toEqual([1, 3]);
    for (const { target, pose } of middle.entrances) {
      const end = middle.move(pose, 4400, 0);
      expect(end.stair).toBeUndefined();
      expect(end.level).toBe(target);
      expect(end.position[1]).toBe(target === 3 ? 7600 : 1600);
    }
    const [row, upper] = walkBuilding(levels("showcase/row-houses"));
    expect(upper!.entrances).toHaveLength(5);
    const turn = row!.move(row!.entrances[0]!.pose, 2200, 0);
    expect(row!.move(turn, 0, -2200).position[1]).toBe(4300);
  });
});
