/**
 * Out of a door onto a terrace and back in (card RM9.584). Each case is walked from both sides of the one threshold,
 * step by step: a pose placed at the far end would prove nothing. What the visitor may stand on is what the mesh lays
 * at the storey's floor; the lower, the sloping and the unwritten is not walked, and no height is made up for it.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, walkBuilding, walkRoute } from "../src/index.js";
import type { WalkFloor, WalkPose } from "../src/replay/walk.js";
import { WORLD } from "./corpus.js";

const EYE = 1600;
/** A room 6 by 4 m, walls 200 thick: the south wall's outer face is at y 4200. A door 900 wide at x 3000 in it. */
const ROOM = `wall id=w exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }
    room id=in at (0,0) size 6000x4000
    door id=d at (3000,4100) width 900 wall w`;
/** A terrace 6 by 3 m before it, from the wall's outer face to y 7200. */
const TERRACE = "outdoor id=t deck at (0,4200) size 6000x3000";
const ground = (outside: string, site = ""): string =>
  `plan "P" {\n  units mm\n  height 2600\n  ${site}\n  ${ROOM}\n  ${outside}\n}`;
/** The same on the upper storey, over a lower one as deep as both. */
const upper = (outside: string, placed = ""): string => {
  const body = `${ROOM}\n    ${outside}`;
  return `plan "P" {\n  units mm\n${placed ? `  component up() {\n    ${body}\n  }\n` : ""}  level 1 height 2800 slab 200 {
    wall id=w exterior thickness 200 { (-100,-100) (6100,-100) (6100,7300) (-100,7300) close }
    room id=low at (0,0) size 6000x7200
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
    const f = floorOf(upper("outdoor id=t balcony at (1000,4200) size 4000x1500 rail bottom left right"), 2);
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

  it("a hole and its edge end it: no step goes past what is laid", () => {
    const f = floorOf(upper(TERRACE), 2);
    expect(walk(f, INSIDE, [3000, 9000]).position[2]).toBeLessThanOrEqual(7300);
    expect(f.place(3000, 7600, 0, 0)).toBeUndefined();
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

  const landing = (steps: string): string => `outdoor id=t paving at (2000,4200) size 2000x1200 steps ${steps}`;
  it("steps down: onto the landing as far as the first tread, and back", () => {
    const f = floorOf(ground(landing("down bottom risers 3 going 300 drop 450")));
    stopsAt(f, 5400);
    expect(walk(f, [3000, 5000], INSIDE).position[2]).toBeCloseTo(2000, 6);
  });
  it("steps up from it: as far as the first tread too", () => {
    stopsAt(floorOf(ground(landing("up bottom risers 3 going 300 drop 450"))), 5400);
  });
  it("steps with no height written: drawn flat, walked as far as they start", () => {
    const src = ground(landing("down bottom risers 3 going 300"));
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    expect(buildMesh(r.scene).assumptions.filter((a) => a.rule === "outdoor-steps-flat")).toHaveLength(1);
    stopsAt(floorOf(src), 5400);
  });
});
