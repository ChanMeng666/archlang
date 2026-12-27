/**
 * Out of a door onto a terrace and back in (card RM9.584). Each case is walked from both sides of the one threshold,
 * step by step: a pose placed at the far end would prove nothing. What the visitor may stand on is what the mesh lays
 * at the storey's floor; the lower, the sloping and the unwritten is not walked, and no height is made up for it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MAX_SLAB_CUT_WORK, SlabCuts } from "../src/mesh/slab-cuts.js";
import { adaptPlan, buildMesh, walkBuilding, walkRoute } from "../src/index.js";
import type { WalkFloor, WalkPose } from "../src/replay/walk.js";
import { WORLD } from "./corpus.js";
import { TURNS, turnedPlan } from "../../../test/helpers/turned-plan.js";

const EYE = 1600;
/** A room 6 by 4 m, walls 200 thick: the south wall's outer face is at y 4200. A door 900 wide at x 3000 in it. */
const ROOM = `wall id=w exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
    room id=in at (0,0) size 6000x4000
    door id=d at (3000,4100) width 900 wall w`;
/** A terrace 6 by 3 m before it, from the wall's outer face to y 7200. */
const TERRACE = "outdoor id=t deck at (0,4200) size 6000x3000";
const ground = (outside: string, site = ""): string =>
  `plan "P" {\n  units mm\n  height 2600\n  ${site}\n  ${ROOM}\n  ${outside}\n}`;
/** The same on the upper storey, over a lower one as deep as both, or whose south wall ends at `deep`. */
const upper = (outside: string, placed = "", deep = 7300): string => {
  const body = `${ROOM}\n    ${outside}`;
  return `plan "P" {\n  units mm\n${placed ? `  component up() {\n    ${body}\n  }\n` : ""}  level 1 height 2800 slab 200 {
    wall id=w exterior thickness 200 { (-100,-100) (6100,-100) (6100,${deep}) (-100,${deep}) close }
    room id=low at (0,0) size 6000x${deep - 100}
  }
  level 2 height 2600 {
    ${placed ? `place up() as a at (0,0) ${placed}` : body}
  }\n}`;
};

function floorOf(src: string, level?: number, withMesh = true): WalkFloor {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  const floors = walkBuilding(r.scene.levels, EYE, withMesh ? buildMesh(r.scene) : undefined);
  const f = level === undefined ? floors[0] : floors.find((x) => x.level.level === level);
  if (!f) throw new Error("no such storey");
  return f;
}
type P = readonly [number, number];
const SAME = (p: P): P => p;
/** From `a` towards `b` in steps of 50 mm, as far as the walk goes; `map` turns the plan's points. */
function walk(f: WalkFloor, a: P, b: P, map: (p: P) => P = SAME): WalkPose {
  const [[x0, z0], [x1, z1]] = [map(a), map(b)];
  let pose = f.place(x0, z0, Math.atan2(x1 - x0, z0 - z1), 0);
  if (!pose) throw new Error(`nowhere to stand at ${a}`);
  const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 50);
  for (let k = 0; k < n; k++) {
    const next = f.move(pose, 50, 0);
    if (next === pose) break;
    // Never a jump, and never off the eye's height over the floor.
    expect(Math.hypot(next.position[0] - pose.position[0], next.position[2] - pose.position[2])).toBeLessThan(51);
    expect(next.position[1]).toBe(f.level.elevation / 1000 + EYE);
    pose = next;
  }
  return pose;
}
const INSIDE: P = [3000, 2000];
const OUTSIDE: P = [3000, 6000];
/** Both ways over the threshold. */
function throughDoor(f: WalkFloor, map: (p: P) => P = SAME): void {
  for (const [from, to] of [
    [INSIDE, OUTSIDE],
    [OUTSIDE, INSIDE],
  ] as const) {
    const [x, z] = map(to);
    const end = walk(f, from, to, map).position;
    expect(end[0]).toBeCloseTo(x, 6);
    expect(end[2]).toBeCloseTo(z, 6);
  }
}
/** Out of the door the walk ends at `y`, and nobody stands out there. */
function stopsAt(f: WalkFloor, y: number): void {
  const end = walk(f, INSIDE, OUTSIDE).position[2];
  expect(end).toBeLessThanOrEqual(y + 1e-6);
  expect(end).toBeGreaterThan(y - 76);
}

describe("a terrace level with the floor is walked onto and back", () => {
  it("over a room of the storey below", () => throughDoor(floorOf(upper(TERRACE), 2)));

  it.each<[string, (p: P) => P]>([
    ["mirror x", ([x, y]) => [-x, y]],
    ["mirror y", ([x, y]) => [x, -y]],
    ["rotate 90", ([x, y]) => [-y, x]],
    ["rotate 180", ([x, y]) => [-x, -y]],
  ])("placed with %s", (placed, map) => throughDoor(floorOf(upper(TERRACE, placed), 2), map));

  it("a balcony over nothing, as far as its railing on three sides", () => {
    const f = floorOf(upper("outdoor id=t balcony at (1000,4200) size 4000x1500 rail bottom left right", "", 4100), 2);
    // The rail's face is at most 60 mm in from the edge at y 5700, and the body is 150 mm round.
    const end = walk(f, INSIDE, [3000, 9000]).position[2];
    expect(end).toBeGreaterThan(5700 - 60 - 150 - 76);
    expect(end).toBeLessThan(5700 - 150 + 1);
    const side = walk(f, [3000, 5000], [9000, 5000]).position[0];
    expect(side).toBeLessThan(5000 - 150 + 1);
    expect(walk(f, [3000, 5000], INSIDE).position[2]).toBeCloseTo(2000, 6);
  });

  it("a fence across it, and one along its edge, stop the visitor", () => {
    const f = floorOf(upper(`${TERRACE}\n    fence id=g panel { (0,5500) (6000,5500) }`), 2);
    // Half its 50 mm and the body's 150.
    stopsAt(f, 5500 - 25 - 150);
    expect(walk(f, [3000, 6500], INSIDE).position[2]).toBeGreaterThanOrEqual(5500 + 175);
  });

  it("its edge ends it: no step goes past what is laid", () => {
    const f = floorOf(upper(TERRACE), 2);
    const end = walk(f, INSIDE, [3000, 9000]).position[2];
    expect(end).toBeLessThanOrEqual(7200);
    expect(end).toBeGreaterThan(7200 - 76);
    expect(f.place(3000, 7300, 0, 0)).toBeUndefined();
  });

  it("a hole in it stops the visitor, who goes round it", () => {
    // A stairwell in the deck, x 2000 to 4000 and y 5500 to 6100: the body keeps 150 mm off.
    const f = floorOf(upper(`${TERRACE}\n    void id=h at (2000,5500) size 2000x600`), 2);
    stopsAt(f, 5500 - 150);
    expect(walk(f, [3000, 6900], INSIDE).position[2]).toBeGreaterThanOrEqual(6100 + 150);
    expect(f.place(3000, 5800, 0, 0)).toBeUndefined();
    expect(walk(f, [1000, 5000], [1000, 6900]).position[2]).toBeCloseTo(6900, 6);
  });

  it("the way to a place out there, and back, goes through the door", () => {
    const f = floorOf(upper(TERRACE), 2);
    const [a, b] = [f.place(500, 3500, 0, 0), f.place(500, 5000, 0, 0)] as [WalkPose, WalkPose];
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as const) {
      const job = walkRoute([f], from, to);
      let step = job.next();
      while (!step.done) step = job.next();
      expect(step.value?.length).toBeGreaterThan(2);
      const at = (step.value ?? []).map((q) => q.position);
      // Where the way crosses the wall's middle line it is between the jambs, x 2550 to 3450.
      const k = at.findIndex((q, i) => i > 0 && q[2] > 4100 !== (at[i - 1] as typeof q)[2] > 4100);
      const [p, q] = [at[k - 1], at[k]] as [(typeof at)[0], (typeof at)[0]];
      const x = p[0] + ((q[0] - p[0]) * (4100 - p[2])) / (q[2] - p[2]);
      expect(x).toBeGreaterThan(2550);
      expect(x).toBeLessThan(3450);
    }
  });

  it("without the displayed mesh nothing tells where the terrace lies: the walk stays indoors, as before", () => {
    const f = floorOf(upper(TERRACE), 2, false);
    expect(f.place(...OUTSIDE, 0, 0)).toBeUndefined();
    stopsAt(f, 4200);
  });
});

describe("what does not lie at the floor is not walked, and nothing is made up for it", () => {
  // The wall's outer face, where the floor ends.
  const DOOR = 4200;
  const PATIO = "outdoor id=t patio at (0,4200) size 6000x3000";
  const refused = (src: string): void => {
    const f = floorOf(src);
    stopsAt(f, DOOR);
    expect(f.place(...OUTSIDE, 0, 0)).toBeUndefined();
  };

  it("a patio with no `site` is drawn at the floor, and walked", () => throughDoor(floorOf(ground(PATIO))));
  it("a patio on a ground 400 mm lower", () => refused(ground(PATIO, "site { ground -400 }")));
  it("a deck there stays at the floor, and is walked", () =>
    throughDoor(floorOf(ground(TERRACE, "site { ground -400 }"))));
  it("a patio on a ground at the floor", () => throughDoor(floorOf(ground(PATIO, "site { ground 0 }"))));
  it("a patio on a slope", () =>
    refused(
      ground(
        PATIO,
        "site { terrain { tri (-9000,-9000,-300) (15000,-9000,-300) (15000,15000,-1500) tri (-9000,-9000,-300) (15000,15000,-1500) (-9000,15000,-1500) } }",
      ),
    ));
  it("water before the door", () => refused(ground(PATIO.replace("patio", "water"))));
  it("water over a part of the terrace, and a deck over the water", () => {
    const pond = "outdoor id=p water at (0,5000) size 6000x1000";
    stopsAt(floorOf(ground(`${PATIO}\n  ${pond}`)), 5000);
    throughDoor(floorOf(ground(`${PATIO}\n  ${pond}\n  outdoor id=b deck at (2000,4900) size 2000x1200`)));
  });

  // The locator puts every ring in a single nonzero-fill path. Count its
  // crossings, independently of the mesh's point and height queries.
  const windingAt = (f: WalkFloor, [x, y]: P) => {
    let winding = 0;
    for (const ring of f.outdoorFaces?.() ?? []) {
      let [a, b] = ring[ring.length - 1]!;
      for (const [u, v] of ring) {
        if (b > y * 1000 !== v > y * 1000 && a + ((u - a) * (y * 1000 - b)) / (v - b) > x * 1000)
          winding += v > b ? 1 : -1;
        [a, b] = [u, v];
      }
    }
    return winding;
  };
  const painted = (f: WalkFloor, p: P) => windingAt(f, p) !== 0;
  const pool = "outdoor id=p water at (0,5000) size 6000x1000";
  const bridge = "outdoor id=b deck at (2000,4900) size 2000x1200";
  it.each<[string, (p: P) => P]>([
    ["", SAME],
    ["rotate 90", ([x, y]) => [-y, x]],
    ["mirror x", ([x, y]) => [-x, y]],
  ])("the locator cuts a pool out of the terrace but keeps the bridge (%s)", (turn, map) => {
    const surfaces = `${PATIO}\n    ${pool}\n    ${bridge}`;
    const f = turn ? floorOf(upper(surfaces, turn), 2) : floorOf(ground(surfaces));
    expect([4600, 5300, 6600].map((y) => painted(f, map([1100, y])))).toEqual([true, false, true]);
    expect(painted(f, map([4900, 5300]))).toBe(false);
    expect(painted(f, map([2800, 5300]))).toBe(true);
    // Just before the water, both the clipped patio and the uncut bridge cover the point.
    expect(Math.abs(windingAt(f, map([2800, 4950])))).toBe(2);
    expect(f.outdoorOmission?.()).toBeUndefined();
  });

  it("clips lazily once, even if the first map is incomplete", () => {
    for (const refused of [false, true]) {
      const f = floorOf(ground(`${PATIO}\n  ${pool}`));
      const charge = vi.spyOn(SlabCuts.prototype, "charge");
      try {
        if (refused) charge.mockReturnValueOnce(false);
        const first = [...f.outdoorFaces!()];
        expect(charge).toHaveBeenCalled();
        charge.mockClear();
        expect([...f.outdoorFaces!()]).toEqual(first);
        expect(painted(f, [1100, 5300])).toBe(false);
        expect(painted(f, [1100, 6600])).toBe(!refused);
        expect(f.outdoorOmission!()).toEqual(
          refused ? { left: 0, right: 6000000, near: 4200000, far: 7200000 } : undefined,
        );
        expect(charge).not.toHaveBeenCalled();
      } finally {
        charge.mockRestore();
      }
    }
  });

  it("reports a missing split and still clips the next dry face", () => {
    const f = floorOf(ground(`${PATIO}\n  ${pool}\n  ${bridge}`));
    const cut = vi.spyOn(SlabCuts.prototype, "cut").mockReturnValueOnce(null);
    try {
      expect(f.outdoorOmission!()).toEqual({ left: 0, right: 6000000, near: 4200000, far: 7200000 });
      expect(cut.mock.calls.length).toBeGreaterThan(1);
      expect(painted(f, [1100, 5300])).toBe(false);
      expect(painted(f, [4900, 5300])).toBe(false);
      expect(painted(f, [2800, 5300])).toBe(true);
    } finally {
      cut.mockRestore();
    }
  });

  it("keeps the resolved part and full bounds when the second cut runs out of work", () => {
    const f = floorOf(ground(`${PATIO}\n  ${pool}`));
    const original = SlabCuts.prototype.cut;
    const cut = vi
      .spyOn(SlabCuts.prototype, "cut")
      .mockImplementationOnce(original)
      .mockImplementationOnce(function (this: SlabCuts) {
        this.charge(MAX_SLAB_CUT_WORK);
        return null;
      });
    try {
      const first = [...f.outdoorFaces!()];
      expect(first.length).toBeGreaterThan(0);
      expect(f.outdoorOmission!()).toEqual({ left: 0, right: 6000000, near: 4200000, far: 7200000 });
      expect(painted(f, [1100, 5300])).toBe(false);
      expect([...f.outdoorFaces!()]).toEqual(first);
      expect(cut).toHaveBeenCalledTimes(2);
    } finally {
      cut.mockRestore();
    }
  });

  it("the locator keeps a patio above water and leaves a hole for a pool inside one face", () => {
    const pond = "outdoor id=p water at (600,5400) size 600x600";
    expect(painted(floorOf(ground(`${pond}\n  ${PATIO}`)), [850, 5700])).toBe(true);
    const f = floorOf(ground(`${PATIO}\n  ${pond}`));
    expect(painted(f, [850, 5700])).toBe(false);
    expect(painted(f, [599, 5700])).toBe(true);
    expect(painted(f, [1201, 5700])).toBe(true);
  });

  it("where the mesh tops cross, only water above the terrace hides it", () => {
    const r = adaptPlan(ground(`${PATIO}\n  ${pool}`), { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    const mesh = buildMesh(r.scene);
    // Tilt the water through the terrace, from 3 mm below it to 3 mm above.
    for (const { positions: p } of mesh.nodes.find((n) => n.kind === "outdoor" && n.id === "p")!.shells)
      for (let i = 0; i < p.length; i += 3) p[i + 1] = p[i + 1]! + p[i]! / 1000 - 3500;
    const f = walkBuilding(r.scene.levels, EYE, mesh)[0]!;
    expect(painted(f, [2999, 5300])).toBe(true);
    expect(painted(f, [3001, 5300])).toBe(false);
  });

  const landing = (steps: string): string => `outdoor id=t paving at (2000,4200) size 2000x1200 steps ${steps}`;
  it("steps down: onto the landing as far as the first tread, and back", () => {
    const f = floorOf(ground(landing("down bottom risers 3 going 300 drop 450")));
    stopsAt(f, 5400);
    expect(walk(f, [3000, 5000], INSIDE).position[2]).toBeCloseTo(2000, 6);
  });
  it("steps up from it: as far as the first tread too", () => {
    stopsAt(floorOf(ground(landing("up bottom risers 3 going 300 drop 450"))), 5400);
  });
  it("steps up out of a patio: nobody goes through the treads at the floor's level", () => {
    const f = floorOf(
      ground(`outdoor id=p patio at (0,4200) size 6000x3000\n  ${landing("up bottom risers 3 going 300 drop 450")}`),
    );
    // Two treads of 300 stand on the patio, y 5400 to 6000, x 2000 to 4000.
    stopsAt(f, 5400);
    expect(f.place(3000, 5850, 0, 0)).toBeUndefined();
    expect(walk(f, [3000, 6900], INSIDE).position[2]).toBeGreaterThan(6000);
    expect(walk(f, [1000, 5000], [1000, 6900]).position[2]).toBeCloseTo(6900, 6);
  });
  it("steps with no height written: drawn flat, walked as far as they start", () => {
    const src = ground(landing("down bottom risers 3 going 300"));
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    expect(buildMesh(r.scene).assumptions.filter((a) => a.rule === "outdoor-steps-flat")).toHaveLength(1);
    stopsAt(floorOf(src), 5400);
  });
});

describe("a yard within the walls, where the slab's outline goes on", () => {
  /** Four walls 10 by 10 m, a room along the north and a yard, y 4100 to 9900, behind its south wall. */
  const yard = (outside: string, site = ""): string => `plan "P" {
  units mm
  height 2600
  ${site}
  wall id=o exterior thickness 200 { (-100,-100) (10100,-100) (10100,10100) (-100,10100) close }
  wall id=w exterior thickness 200 { (-100,4100) (10100,4100) }
  room id=in at (0,0) size 10000x4000
  door id=d at (3000,4100) width 900 wall w
  outdoor id=t patio at (0,4200) size 10000x5800
  ${outside}
}`;
  const pool = "outdoor id=p water at (2000,6000) size 2000x1000";

  const SLOPE =
    "site { terrain { tri (-9000,-9000,-300) (15000,-9000,-300) (15000,15000,-1500) tri (-9000,-9000,-300) (15000,15000,-1500) (-9000,15000,-1500) } }";
  it.each([
    ["no ground written", ""],
    ["a ground 400 mm lower", "site { ground -400 }"],
    ["a ground that slopes", SLOPE],
  ])("water stops the visitor, from either side: %s", (_, site) => {
    const src = yard(pool, site);
    const f = floorOf(src);
    expect(walk(f, INSIDE, [3000, 9000]).position[2]).toBeLessThan(6000);
    expect(walk(f, INSIDE, [3000, 9000]).position[2]).toBeGreaterThan(6000 - 76);
    expect(walk(f, [3000, 9000], INSIDE).position[2]).toBeGreaterThan(7000);
    expect(walk(f, [1000, 5000], [1000, 9000]).position[2]).toBeCloseTo(9000, 6);
    // The visitor is at the storey's floor there because the preview lays the yard at it, whatever the ground: the
    // patio half a millimetre over the floor and the pool half over the patio, not 400 mm down.
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    const mesh = buildMesh(r.scene);
    const top = (id: string): number =>
      Math.max(
        ...mesh.nodes
          .filter((n) => n.kind === "outdoor" && n.id === id)
          .flatMap((n) => n.shells.flatMap((s) => s.positions.filter((_v, i) => i % 3 === 1))),
      );
    expect([top("t"), top("p")]).toEqual([500, 1000]);
  });
  /**
   * How far south (y, mm) the visitor comes from `from` towards `to`, in each of the eight turns of `source`. Its rooms
   * and surfaces are written by their corners first: a turn moves the points a plan writes, not a `size`.
   */
  const souths = (source: string, from: P, to: P, level?: number): Array<[turned: string, y: number]> => {
    const src = source.replace(/ at \((-?\d+),(-?\d+)\) size (\d+)x(\d+)/g, (_, ...m) => {
      const [x, y, w, h] = m.slice(0, 4).map(Number) as [number, number, number, number];
      return ` polygon (${x},${y}) (${x + w},${y}) (${x + w},${y + h}) (${x},${y + h})`;
    });
    return TURNS.map(([turned, turn]) => {
      const [ox, oy] = turn(0, 0);
      const [sx, sy] = turn(0, 1);
      const [x, , z] = walk(floorOf(turnedPlan(src, turn), level), from, to, ([p, q]) => turn(p, q)).position;
      return [turned, (x - ox) * (sx - ox) + (z - oy) * (sy - oy)];
    });
  };
  const STREAM = "outdoor id=r water at (-3000,6000) size 16000x1000";
  const FAR: P = [3000, 9000];
  const stopped = (source: string, shore: number, level?: number): void => {
    for (const [turned, y] of souths(source, INSIDE, FAR, level)) {
      expect(y, turned).toBeLessThanOrEqual(shore + 1e-6);
      expect(y, turned).toBeGreaterThan(shore - 300);
    }
  };
  const crossed = (source: string, level?: number): void => {
    for (const [turned, y] of souths(source, INSIDE, FAR, level)) expect(y, turned).toBeCloseTo(FAR[1], 6);
  };

  it.each([
    ["a stream that runs on past both walls", STREAM, 6000],
    ["a pool that runs out under the south wall", "outdoor id=p water at (2000,6000) size 2000x5000", 6000],
    ["a lake under all of it", "outdoor id=l water at (-5000,-5000) size 20000x20000", 4200],
  ])("water of the site is open water in the yard too: %s (card RM9.608)", (_, water, shore) => {
    stopped(yard(water), shore);
    if (water === STREAM)
      for (const [turned, y] of souths(yard(water), FAR, INSIDE)) expect(y, turned).toBeGreaterThanOrEqual(7000 - 1e-6);
  });

  describe("no surface marks the yard: what is built over the water decides (card RM9.608)", () => {
    const bare = (outside: string): string =>
      yard(outside).replace("outdoor id=t patio at (0,4200) size 10000x5800", "");
    /** The same under a second storey whose walls and room end at `deep`. */
    const under = (source: string, deep: number): string => {
      const at = source.indexOf("wall id=o");
      return `plan "P" {
  units mm
  level 1 height 2600 {
  ${source.slice(at, source.lastIndexOf("}"))}
  }
  level 2 height 2600 {
  wall id=u exterior thickness 200 { (-100,-100) (10100,-100) (10100,${deep + 100}) (-100,${deep + 100}) close }
  room id=u1 at (0,0) size 10000x${deep}
  }
}`;
    };
    const roof = (deep: number): string =>
      `roof polygon (0,0) (10000,0) (10000,${deep}) (0,${deep}) edges verge verge eave verge pitch 10 eaves 2600`;

    it("a storey above that stops short of the water leaves it open, and one over it all does not", () => {
      stopped(under(bare(STREAM), 4000), 6000, 1);
      crossed(under(bare(STREAM), 10000), 1);
    });
    it("a written roof that stops short of the water leaves it open, and one over it all does not", () => {
      // Over half the outline or more: the flat roof is laid over the rooms alone.
      stopped(bare(`${STREAM}\n  ${roof(5600)}`), 6000);
      crossed(bare(`${STREAM}\n  ${roof(10000)}`));
    });
    it("the assumed flat roof is over it: walked, with a room drawn, and with none and a pool under half the floor", () => {
      crossed(bare(STREAM));
      crossed(bare("outdoor id=p water at (2000,6000) size 4000x2000").replace(/ {2}room id=in .*\n/, ""));
    });
    it("the yard's own pool stops the visitor under a storey or a written roof too", () => {
      stopped(under(yard(pool), 10000), 6000, 1);
      stopped(yard(`${pool}\n  ${roof(10000)}`), 6000);
    });
  });

  it("a deck over it is walked", () => {
    const f = floorOf(yard(`${pool}\n  outdoor id=b deck at (2500,5900) size 1000x1200`));
    expect(walk(f, INSIDE, [3000, 9000]).position[2]).toBeCloseTo(9000, 6);
  });
  it("so does a fence, with no surface under it too", () => {
    const fence = "fence id=g panel { (0,7000) (10000,7000) }";
    const without = (src: string): string => src.replace(/ {2}outdoor id=t.*\n/, "");
    for (const src of [yard(fence), without(yard(fence))]) {
      const f = floorOf(src);
      const end = walk(f, INSIDE, [3000, 9000]).position[2];
      expect(end).toBeLessThanOrEqual(7000 - 175 + 1e-6);
      expect(end).toBeGreaterThan(7000 - 175 - 76);
    }
  });
  it("the pool in the courtyard of an example is not crossed", () => {
    const f = floorOf(readFileSync(new URL("../../../examples/showcase/courtyard-home.arch", import.meta.url), "utf8"));
    // The pool is x 4500 to 7000, y 6800 to 7800; the patio is north of it.
    expect(f.place(5750, 7300, 0, 0)).toBeUndefined();
    expect(walk(f, [5750, 6000], [5750, 7700]).position[2]).toBeLessThanOrEqual(6800);
  });
});

describe("water of the site, which a house stands over, is no pool in its corridor (card RM9.608)", () => {
  /** Two rooms with a corridor that is no `room` between them, y 4000 to 5500, and a door from each onto it. */
  const house = (water: string, storey = "", rooms = true): string => {
    const body = `wall id=o exterior thickness 200 { (-100,-100) (10100,-100) (10100,8100) (-100,8100) close }
  wall id=a partition thickness 100 { (0,3950) (10000,3950) }
  wall id=b partition thickness 100 { (0,5550) (10000,5550) }
  door id=d1 at (3000,3950) width 900 wall a
  door id=d2 at (3000,5550) width 900 wall b
  ${rooms ? "room id=n at (0,0) size 10000x3900\n  room id=s at (0,5600) size 10000x2400" : ""}
  ${water}`;
    return storey
      ? `plan "P" {\n  units mm\n  level 1 height 2600 {\n  ${body}\n  }\n  level 2 height 2600 {\n  ${storey}\n  }\n}`
      : `plan "P" {\n  units mm\n  height 2600\n  ${body}\n}`;
  };
  const [N, S]: [P, P] = [
    [3000, 2000],
    [3000, 7000],
  ];
  const crossed = (f: WalkFloor, map: (p: P) => P = SAME): void => {
    for (const [a, b] of [
      [N, S],
      [S, N],
    ] as const) {
      const [x, z] = map(b);
      const end = walk(f, a, b, map).position;
      expect([end[0], end[2]].map(Math.round)).toEqual([x, z]);
    }
  };
  const LAKE = "outdoor id=lake water at (-5000,-5000) size 20000x20000";

  it.each([
    ["a lake under all of it", LAKE],
    ["a stream that comes in through a wall", "outdoor id=r water at (-3000,4200) size 9000x1200"],
    ["water for the most part under the rooms", "outdoor id=r water at (2000,3000) size 2500x4200"],
    [
      "a lake as a polygon with a corner more on a side",
      "outdoor id=l water polygon (-5000,-5000) (2000,-5000) (15000,-5000) (15000,15000) (-5000,15000)",
    ],
  ])("%s: the corridor is walked across", (_, water) => {
    crossed(floorOf(house(water)));
    // The walk's reading is the roof's: nothing here is open to the sky.
    const r = adaptPlan(house(water), { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    expect(buildMesh(r.scene).assumptions.filter((a) => a.rule === "roof-open-to-sky")).toEqual([]);
  });

  it("with a storey above, and with no room drawn at all", () => {
    const up = "wall id=o exterior thickness 200 { (-100,-100) (10100,-100) (10100,8100) (-100,8100) close }";
    crossed(floorOf(house(LAKE, `${up}\n  room id=u at (0,0) size 10000x8000`), 1));
    crossed(floorOf(house(LAKE, "", false)));
  });

  it("the corridor of a house is walked over the lake that stops the visitor in its yard", () => {
    const src = house(`outdoor id=t patio at (0,8200) size 10000x3800\n  ${LAKE}`)
      .replace(
        "(10100,8100) (-100,8100) close }",
        "(10100,12100) (-100,12100) close }\n  wall id=c exterior thickness 200 { (-100,8100) (10100,8100) }",
      )
      .replace("  door id=d2", "  door id=d3 at (3000,8100) width 900 wall c\n  door id=d2");
    const f = floorOf(src);
    crossed(f);
    const end = walk(f, N, [3000, 11000]).position[2];
    expect(end).toBeLessThanOrEqual(8200);
    expect(end).toBeGreaterThan(8200 - 300);
  });

  it.each([
    ["a pool of its own", "outdoor id=p water at (2000,4200) size 2000x1200"],
    ["a pool of its own, in the lake", `${LAKE}\n  outdoor id=p water at (2000,4200) size 2000x1200`],
    ["one wall to wall", "outdoor id=p water at (0,4000) size 10000x1500"],
  ])("%s still stops the visitor", (_, water) => {
    const end = walk(floorOf(house(water)), N, S).position[2];
    expect(end).toBeLessThanOrEqual(4200);
    expect(end).toBeGreaterThan(3900);
  });
});

describe("a stair under what is laid outside on the storey above", () => {
  /** A straight stair, x 1000 to 2000, that climbs north from y 8000 to 4400 under the upper storey's terrace. */
  const climbed = (outside: string): WalkPose => {
    const stair = "stair id=st at (1000,4400) size 1000x3600 dir up";
    const src = upper(outside, "", 8700).replace("size 6000x8600", `size 6000x8600\n    ${stair}`);
    const f = floorOf(src, 1);
    let pose = f.entrances[0]?.pose as WalkPose;
    for (let k = 0; k < 120; k++) {
      const way = f.guide(pose, true);
      pose = f.move(way ? { ...pose, yaw: way.yaw } : pose, 60, 0);
    }
    return pose;
  };
  it.each(["deck", "water"])("a %s with no `void` is a floor: the eye stops under its slab", (surface) => {
    const end = climbed(`outdoor id=t ${surface} at (0,4200) size 6000x4500`);
    expect(end.stair).toBeDefined();
    // The slab over the lower storey is 200 thick: its underside is at 2600.
    expect(end.position[1]).toBeLessThan(2600);
    expect(end.position[1]).toBeGreaterThan(2600 - 60);
  });
  it("with one, the visitor comes out on the deck", () => {
    const end = climbed("outdoor id=t deck at (0,4200) size 6000x4500\n    void id=v at (1000,4400) size 1000x3600");
    expect([end.stair, end.level, end.position[1]]).toEqual([undefined, 2, 2800 + EYE]);
  });
});
