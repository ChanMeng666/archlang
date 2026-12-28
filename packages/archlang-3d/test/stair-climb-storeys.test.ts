/**
 * A stair that climbs past a storey, read storey by storey (card RM9.576, review round 1).
 *
 * The climb is the core's (`stairClimbs`, written into `Stair.climb`): the mesh, the walk and the ground under
 * the building read it and work nothing out. Along it every tread asks the storey it stands in for the walls
 * beside it, the railing stands clear of every slab it passes, and a door on a landing is cut in the wall of
 * the storey its sill stands in and of the one over that.
 */
import { stairClimbs, resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, drawView, type MeshNode, validateScene3D } from "../src/index.js";
import { stairsOnGround } from "../src/mesh/site-ground.js";
import type { StoreyGround } from "../src/mesh/site-ground.js";
import { walkBuilding } from "../src/replay/walk.js";
import type { Level, Opening } from "../src/scene3d/types.js";
import { WORLD } from "./corpus.js";
import { inside } from "./probe.js";

const MM = 1000;
const STAIR = (dir: string, risers = [6, 6], clause = ""): string => `stair id=st dir ${dir} width 1000 ${clause}{
      flight at (8300,2000) size 1000x1300 risers ${risers[0]}
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1300 risers ${risers[1]}
    }`;
const SHELL = "wall id=n exterior thickness 300 { (7000,150) (11000,150) }\n    room id=r at (7000,300) size 4000x6000";
const VOID = "void id=v at (8300,300) size 2260x3000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st.landing swing inward";

/** Storeys of 2800 each: the stair on the first and the last, a well through those between; `extra[i]` is added to storey `i`. */
function building(
  storeys: number,
  extra: readonly string[] = [],
  risers?: number[],
  between = VOID,
  shells: Readonly<Record<number, string>> = {},
  placed = "",
): string {
  const bodies = Array.from({ length: storeys }, (_, i) => {
    const own = i === 0 ? STAIR("up", risers) : i === storeys - 1 ? STAIR("down", risers) : between;
    return `${shells[i] ?? SHELL}\n    ${own}\n    ${extra[i] ?? ""}`;
  });
  const heads = placed ? bodies.map((b, i) => `  component k${i}() {\n    ${b}\n  }`) : [];
  const levels = bodies.map(
    (b, i) => `  level ${i} height 2800 {\n    ${placed ? `place k${i}() as a at (20000,20000) ${placed}` : b}\n  }`,
  );
  return `plan "P" {\n  units mm\n${[...heads, ...levels].join("\n")}\n}\n`;
}
/** The shell with its wall `n` written another way. */
const shell = (wall: string): string =>
  SHELL.replace("wall id=n exterior thickness 300 { (7000,150) (11000,150) }", wall);
const ROOM = "room id=r at (7000,300) size 4000x6000";

function built(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(JSON.stringify(r.refusal));
  return { scene: r.scene, mesh: buildMesh(r.scene) };
}
type Box = [number, number, number, number, number, number];
/** A shell's box: plan x, height, plan y, low then high (µm). */
function boxOf(positions: ArrayLike<number>): Box {
  const b: Box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    b[k] = Math.min(b[k] as number, positions[i] as number);
    b[k + 3] = Math.max(b[k + 3] as number, positions[i] as number);
  }
  return b;
}
const boxes = (nodes: readonly MeshNode[]): Box[] => nodes.flatMap((n) => n.shells.map((s) => boxOf(s.positions)));
const side = (m: ReturnType<typeof buildMesh>, field: string): unknown =>
  m.assumptions.find((a) => a.rule === "stair-balustrade-side" && a.field === `side(${field})`)?.value;
const rails = (m: ReturnType<typeof buildMesh>): Box[] =>
  boxes(m.nodes.filter((n) => n.kind === "stair" && n.part === "rail"));

describe("each tread asks the storey it stands in (review 1)", () => {
  // The second flight climbs from the landing at 2800 to 5600: wholly in the storey of level 1. Its right
  // edge is x = 10560.
  const G = "wall id=g interior thickness 200 { (10660,300) (10660,3300) }";
  const railed = (m: ReturnType<typeof buildMesh>): boolean =>
    rails(m).some(([x0, y0, , x1]) => x0 > 10400 * MM && x1 < 10700 * MM && y0 > 2800 * MM);

  it("a wall of the storey the climb starts on is not beside the flight over it", () => {
    const { mesh } = built(building(3, [G]));
    expect(side(mesh, "flight 2, right")).toBe("open");
    expect(railed(mesh)).toBe(true);
  });

  it("a wall of the storey the flight stands in is", () => {
    const { mesh } = built(building(3, ["", G]));
    expect(side(mesh, "flight 2, right")).toBe("wall");
    expect(railed(mesh)).toBe(false);
  });

  it("and the first flight asks the storey it starts on alone", () => {
    const H = "wall id=h interior thickness 200 { (8200,2000) (8200,3300) }";
    expect(side(built(building(3, [H])).mesh, "flight 1, left")).toBe("wall");
    expect(side(built(building(3, ["", H])).mesh, "flight 1, left")).toBe("open");
  });

  it("a low wall of the storey between is beside the treads under its top only", () => {
    const { mesh } = built(building(3, ["", G.replace("thickness 200", "thickness 200 height 900")]));
    expect(side(mesh, "flight 2, right")).not.toBe("wall");
    expect(railed(mesh)).toBe(true);
  });
});

describe("the railing stands clear of every slab the climb passes and of the one it arrives at (review 2)", () => {
  /** The rail shells that stand in the slab of the storey `level`, past the well's edge at y = 3300. */
  const inSlab = (m: ReturnType<typeof buildMesh>, level: number): Box[] => {
    const [z0, z1] = [(level * 2800 - 200) * MM, level * 2800 * MM];
    return rails(m).filter(([, y0, p0, , y1, p1]) => p1 > 3300 * MM + 1 && p0 < 9000 * MM && y1 > z0 && y0 < z1);
  };

  it("the newel at the head stands inside the well of the storey it arrives on", () => {
    const { mesh } = built(building(3, ["", "", "void id=v2 at (8300,300) size 2260x3000"]));
    expect(inSlab(mesh, 2)).toEqual([]);
    expect(inSlab(mesh, 1)).toEqual([]);
  });

  it("and of each one over three storeys", () => {
    const well = "void id=v2 at (8300,300) size 2260x3000";
    const { mesh } = built(building(4, ["", "", "", well]));
    for (const level of [1, 2, 3]) expect(inSlab(mesh, level)).toEqual([]);
  });
});

describe("a door on a landing over its own storey is cut where it stands (review 3)", () => {
  const door = (m: ReturnType<typeof buildMesh>): Box | undefined => {
    const all = boxes(m.nodes.filter((n) => n.kind === "door" && n.id === "front" && !n.part));
    if (!all.length) return undefined;
    return all.reduce((a, b) => [
      Math.min(a[0], b[0]),
      Math.min(a[1], b[1]),
      Math.min(a[2], b[2]),
      Math.max(a[3], b[3]),
      Math.max(a[4], b[4]),
      Math.max(a[5], b[5]),
    ]);
  };
  const slot = (lv: Level): Opening | undefined => lv.openings.find((o) => o.id === "front#above");
  /** Whether the wall `n` of the storey `level` is solid at the doorway, at `z` over the building's datum. */
  const solidAt = (m: ReturnType<typeof buildMesh>, level: number, z: number): boolean =>
    boxes(m.nodes.filter((n) => n.kind === "wall" && n.id === "n" && n.level === level)).some(
      ([x0, y0, , x1, y1]) => x0 < 9400 * MM && x1 > 9460 * MM && y0 < z * MM && y1 > z * MM,
    );

  it("sill 4200, head 6300 over four storeys: cut in two walls, the leaf to its head", () => {
    const { scene, mesh } = built(building(4, [DOOR]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([4200 * MM, 6300 * MM, 1]);
    expect(slot(scene.levels[1] as Level)).toMatchObject({ sill: 1400 * MM, head: 2800 * MM });
    expect(slot(scene.levels[2] as Level)).toMatchObject({ sill: 0, head: 700 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([4200 * MM, 6300 * MM]);
    // Its own wall is whole under it; the walls over it are wall under the sill and over the head, open between.
    expect(solidAt(mesh, 0, 1400)).toBe(true);
    expect(solidAt(mesh, 1, 2800 + 700)).toBe(true);
    expect(solidAt(mesh, 1, 2800 + 2000)).toBe(false);
    expect(solidAt(mesh, 2, 5600 + 300)).toBe(false);
    expect(solidAt(mesh, 2, 5600 + 1500)).toBe(true);
    expect(mesh.assumptions.filter((a) => a.id === "front" && /head_mm/.test(a.field))).toEqual([]);
  });

  it("sill 6300, head 8400: cut in the wall two storeys up, and built", () => {
    const { scene, mesh } = built(building(4, [DOOR], [9, 3]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([6300 * MM, 8400 * MM, 2]);
    expect(slot(scene.levels[1] as Level)).toBeUndefined();
    expect(slot(scene.levels[2] as Level)).toMatchObject({ sill: 700 * MM, head: 2800 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([6300 * MM, 8400 * MM]);
    expect(solidAt(mesh, 1, 2800 + 1400)).toBe(true);
    expect(solidAt(mesh, 2, 5600 + 1500)).toBe(false);
  });

  it("the landing at a floor: the doorway starts in that storey's wall, from its floor", () => {
    const { scene, mesh } = built(building(4, [DOOR], [4, 8]));
    const o = scene.levels[0]?.openings.find((x) => x.id === "front");
    expect([o?.sill, o?.head, o?.on?.from]).toEqual([2800 * MM, 4900 * MM, 1]);
    expect(slot(scene.levels[1] as Level)).toMatchObject({ sill: 0, head: 2100 * MM });
    const box = door(mesh);
    expect([box?.[1], box?.[4]]).toEqual([2800 * MM, 4900 * MM]);
  });
});

describe("the doorway in the storey of the landing is opened by a landing door's own checks, or not built (review round 2)", () => {
  type Built = ReturnType<typeof built>;
  const doorOf = ({ scene }: Built) => scene.levels[0]?.openings.find((x) => x.id === "front");
  const leaf = ({ mesh }: Built): [number, number] | undefined => {
    const all = boxes(mesh.nodes.filter((n) => n.kind === "door" && n.id === "front" && !n.part));
    return all.length ? [Math.min(...all.map((b) => b[1])) / MM, Math.max(...all.map((b) => b[4])) / MM] : undefined;
  };
  const row = ({ mesh }: Built) =>
    mesh.assumptions.filter((a) => a.id === "front" && a.rule === "landing-door-stops-at-storey-top");
  const cutsAbove = ({ scene }: Built): Array<[number, number, number]> =>
    scene.levels.flatMap((lv) =>
      lv.openings
        .filter((o) => o.id === "front#above")
        .map((o): [number, number, number] => [lv.level, o.sill / MM, o.head / MM]),
    );
  /** Whether some wall of the storey `level` is solid across the doorway, at `z` over the building's datum. */
  const solidAt = ({ mesh }: Built, level: number, z: number): boolean =>
    boxes(mesh.nodes.filter((n) => n.kind === "wall" && n.level === level)).some(
      ([x0, y0, p0, x1, y1, p1]) =>
        x0 < 9400 * MM && x1 > 9460 * MM && p0 < 290 * MM && p1 > 10 * MM && y0 < z * MM && y1 > z * MM,
    );
  /** Nothing of the door is built: no leaf, no frame, no cut anywhere, one row that says why. */
  const unbuilt = (b: Built, why: RegExp): void => {
    expect(doorOf(b)?.on).toEqual({ stair: "st", landing: 1, unbuilt: true });
    expect(leaf(b)).toBeUndefined();
    expect(cutsAbove(b)).toEqual([]);
    expect(b.scene.levels.flatMap((lv) => lv.walls.flatMap((w) => w.cuts.filter((c) => c.includes("#above"))))).toEqual(
      [],
    );
    const rows = row(b);
    expect(rows).toHaveLength(1);
    const value = (rows[0]?.value ?? {}) as { reason?: string };
    expect(Object.keys(value)).toContain("not_built");
    expect(value.reason).toMatch(why);
    // No slab is opened for it, and no leaf swings: a threshold slot is cut only for a door with a top.
    expect(b.mesh.blockedLandings).toBeUndefined();
    expect(doorOf(b)?.on?.top).toBeUndefined();
  };

  it("A: its own wall stands past the storey over it: cut in that wall, as a landing door always was", () => {
    const tall = shell("wall id=n exterior thickness 300 height 5600 { (7000,150) (11000,150) }");
    // The storey over it has no wall there.
    const b = built(building(3, [DOOR], [6, 6], VOID, { 0: tall, 1: ROOM }));
    expect([doorOf(b)?.sill, doorOf(b)?.head]).toEqual([2800 * MM, 4900 * MM]);
    expect(doorOf(b)?.on?.unbuilt).toBeUndefined();
    expect(doorOf(b)?.on?.from).toBeUndefined();
    expect(row(b)).toEqual([]);
    expect(leaf(b)).toEqual([2800, 4900]);
    expect(solidAt(b, 0, 1400)).toBe(true);
    expect(solidAt(b, 0, 2800 + 1000)).toBe(false);
    expect(solidAt(b, 0, 5300)).toBe(true);
  });

  it("A: and the wall of the storey over it that stands in the doorway is cut too", () => {
    const tall = shell("wall id=n exterior thickness 300 height 5600 { (7000,150) (11000,150) }");
    const b = built(building(3, [DOOR], [6, 6], VOID, { 0: tall }));
    // The landing is at the floor of the storey over the door's own: the doorway starts there, from the floor.
    expect(cutsAbove(b)).toEqual([[1, 0, 2100]]);
    expect(leaf(b)).toEqual([2800, 4900]);
    expect(solidAt(b, 1, 2800 + 1000)).toBe(false);
    expect(solidAt(b, 1, 2800 + 2400)).toBe(true);
  });

  it("B: a roof over the storey the doorway ends in lowers its head, however far down the door is written", () => {
    const roof = "roof overhang 500 wall n ridge x pitch 30 eaves 400";
    const ring = `wall id=n exterior thickness 300 { (7000,150) (11000,150) (11000,6450) (7000,6450) close }\n    ${ROOM}`;
    const b = built(building(3, [DOOR, "", roof], [9, 3], VOID, { 2: ring }));
    const on = doorOf(b)?.on;
    expect(on?.from).toBe(1);
    // Sill 4200, head 6300: the eaves are 400 over the floor at 5600.
    expect(on?.top).toBeLessThan(6300 * MM);
    expect(on?.top).toBeGreaterThan(5600 * MM);
    expect(leaf(b)?.[1]).toBeLessThanOrEqual((on?.top as number) / MM + 90);
    expect(leaf(b)?.[1]).toBeLessThan(6300);
  });

  it.each([
    ["height 2000", "head 1000"],
    ["height 900", "head 1000"],
    ["height 900", ""],
  ])(
    "C: a wall there of %s under a door with %s reaches neither its head nor the storey above: not built",
    (height, head) => {
      const lowWall = shell(`wall id=n exterior thickness 300 ${height} { (7000,150) (11000,150) }`);
      const b = built(building(3, [`${DOOR} ${head}`], [9, 3], VOID, { 1: lowWall }));
      expect(doorOf(b)?.sill).toBe(4200 * MM);
      unbuilt(b, /in the storey of level 1: the wall there is (2000|900) mm tall/);
      expect(solidAt(b, 1, 2800 + 500)).toBe(true);
    },
  );

  it("C: a wall there that reaches the head is cut, though it stops under the storey above", () => {
    const lowWall = shell("wall id=n exterior thickness 300 height 2500 { (7000,150) (11000,150) }");
    const b = built(building(3, [`${DOOR} head 1000`], [9, 3], VOID, { 1: lowWall }));
    expect(cutsAbove(b)).toEqual([[1, 1400, 2400]]);
    expect(leaf(b)).toEqual([4200, 5200]);
  });

  it("D: the storey over it refuses its cut: the cut under it is taken back, and nothing is built", () => {
    const b = built(building(4, [DOOR, "", "window id=w at (9430,150) width 900 wall n"]));
    unbuilt(b, /in the storey of level 1: opening above: window w/);
    expect(b.scene.levels[1]?.walls.find((w) => w.id === "n")?.cuts).toEqual([]);
    expect(solidAt(b, 1, 2800 + 2000)).toBe(true);
    // The slab over it is the slab of the same building without the door.
    const slab = (x: Built) =>
      JSON.stringify(x.mesh.nodes.filter((n) => n.kind === "slab" && n.level === 2).map((n) => n.shells));
    expect(slab(b)).toBe(slab(built(building(4, ["", "", "window id=w at (9430,150) width 900 wall n"]))));
  });

  it("E: two walls there, a facing and a lining, where the door's own wall is one: not built", () => {
    const two = `wall id=face exterior thickness 200 { (7000,100) (11000,100) }\n    wall id=lin interior thickness 100 { (7000,250) (11000,250) }\n    ${ROOM}`;
    unbuilt(
      built(building(4, [DOOR], undefined, VOID, { 1: two })),
      /in the storey of level 1: another wall crosses the landing threshold/,
    );
  });

  it("a wall there of another thickness: the one leaf and frame are fitted to the door's own wall, so not built", () => {
    const thin = shell("wall id=n exterior thickness 200 { (7000,100) (11000,100) }");
    unbuilt(built(building(4, [DOOR], undefined, VOID, { 1: thin })), /not of the thickness and on the line/);
  });

  it("a door not built is its own line on the sheet of a view, apart from one drawn low (5)", () => {
    const r = drawView(
      building(4, [DOOR], undefined, VOID, { 1: ROOM }),
      { kind: "elevation", side: "top" },
      { world: WORLD },
    );
    if (!r.ok) throw new Error(JSON.stringify(r.refusal));
    const said = r.notes.map((n) => n.en).filter((n) => n.includes("stair landing"));
    expect(said).toEqual([
      "Doors on a stair landing over their own storey, not drawn because no doorway could be opened there: 1.",
    ]);
  });

  it("the scene says only storeys it has: `on.from` from 1, within the scene; `climb.to` a storey over its own (6)", () => {
    const { scene } = built(building(4, [DOOR]));
    const bent = (change: (s: typeof scene) => void): string[] => {
      const copy = JSON.parse(JSON.stringify(scene)) as typeof scene;
      change(copy);
      return validateScene3D(copy).map((x) => x.path);
    };
    const door = (s: typeof scene) => s.levels[0]?.openings.find((o) => o.id === "front")?.on as { from?: number };
    const stair = (s: typeof scene) => s.levels[0]?.stairs.find((x) => x.id === "st")?.climb as { to: number };
    expect(bent(() => {})).toEqual([]);
    const at = scene.levels[0]?.openings.findIndex((o) => o.id === "front");
    for (const from of [0, -1, 4, 9])
      expect(bent((s) => Object.assign(door(s), { from }))).toEqual([`/levels/0/openings/${at}/on/from`]);
    for (const to of [0, -1, 7])
      expect(bent((s) => Object.assign(stair(s), { to }))).toEqual(["/levels/0/stairs/0/climb/to"]);
  });

  it("no wall there at all: not built", () => {
    unbuilt(built(building(4, [DOOR], undefined, VOID, { 1: ROOM })), /in the storey of level 1: /);
  });

  it.each(["rotate 90", "rotate 180", "mirror x", "mirror y"])(
    "placed with %s: cut in the two walls, the leaf to its head",
    (how) => {
      const b = built(building(4, [DOOR], undefined, VOID, {}, how));
      const door = b.scene.levels[0]?.openings.find((x) => x.id.endsWith("front"));
      expect([door?.sill, door?.head, door?.on?.from, door?.on?.top]).toEqual([4200 * MM, 6300 * MM, 1, 8200 * MM]);
      const cuts = b.scene.levels.flatMap((lv) =>
        lv.openings.filter((o) => o.id.endsWith("front#above")).map((o) => [lv.level, o.sill / MM, o.head / MM]),
      );
      expect(cuts).toEqual([
        [1, 1400, 2800],
        [2, 0, 700],
      ]);
      const all = boxes(b.mesh.nodes.filter((n) => n.kind === "door" && n.id.endsWith("front") && !n.part));
      expect([Math.min(...all.map((x) => x[1])) / MM, Math.max(...all.map((x) => x[4])) / MM]).toEqual([4200, 6300]);
    },
  );
});

describe("the walk pairs the climbs the mesh builds (review 4)", () => {
  it("one climb over the storey between, walked from the lowest floor to the highest", () => {
    const { scene, mesh } = built(building(3, ["", "", VOID]));
    const floors = walkBuilding(scene.levels, 1600, mesh);
    const ground = floors[0]!;
    // Before the foot of the first flight, facing up it (the landing is at the top of the page).
    let pose = ground.place(8800, 3700, 0, 0)!;
    expect(pose).toBeDefined();
    const eyes: number[] = [];
    const climbs = new Set<string>();
    const go = (forward: number, right: number): void => {
      for (let k = 0; k < 30; k++) {
        pose = ground.move(pose, forward / 30, right / 30);
        eyes.push(pose.position[1]);
        if (pose.stair) climbs.add(JSON.stringify(pose.stair));
      }
    };
    go(2500, 0);
    go(0, 1260);
    go(-2500, 0);
    // One climb, named from the storey it starts on to the one it arrives on; the eye rises through the
    // storey between, which draws no stair, and ends at the eye height of the last.
    expect([...climbs]).toEqual([JSON.stringify({ id: "st", from: 0, to: 2 })]);
    expect(pose.level).toBe(2);
    expect(Math.max(...eyes)).toBeCloseTo(5600 + 1600, 3);
    expect(eyes.every((e, k) => k === 0 || e >= (eyes[k - 1] as number) - 1e-9)).toBe(true);
    // Half way up the second flight the eye is where the mesh's treads are: over 2800, under 5600.
    expect(eyes.some((e) => e > 2800 + 1600 + 500 && e < 5600 + 1600 - 500)).toBe(true);
  });
});

describe("the climb is the core's (m2)", () => {
  it("a lift of the same id between: the core stops there, and so does the mesh", () => {
    const src = building(3, [], undefined, "elevator id=st at (8300,300) size 2260x3000");
    const storeys = resolvePlan(src, { world: WORLD }).levels;
    expect(stairClimbs(storeys).map((m) => [...m])).toEqual([[], [], []]);
    const { scene, mesh } = built(src);
    expect(scene.levels.flatMap((lv) => lv.stairs.map((s) => s.climb))).toEqual([undefined, undefined]);
    expect(mesh.assumptions.filter((a) => a.rule === "stair-rise-past-storey")).toEqual([]);
    const tops = mesh.nodes
      .filter((n) => n.kind === "stair" && !n.part)
      .map((n) => Math.max(...boxes([n]).map((b) => b[4])) / MM);
    // Two climbs of one storey each, as before the card.
    expect(tops).toHaveLength(2);
    expect(tops[0]).toBeGreaterThan(2000);
    expect(tops[0]).toBeLessThanOrEqual(2805);
    expect(tops[1]).toBeGreaterThan(4800);
    expect(tops[1]).toBeLessThanOrEqual(5605);
  });

  it("the fact is written into the Scene3D, and the mesh reads it", () => {
    const src = building(3);
    expect(stairClimbs(resolvePlan(src, { world: WORLD }).levels).map((m) => [...m])).toEqual([
      [["st", { to: 2, rise: 5600 }]],
      [],
      [],
    ]);
    const { scene } = built(src);
    expect(scene.levels[0]?.stairs[0]?.climb).toEqual({ to: 2, rise: 5600 * MM });
    // Without the fact a stair climbs to the next storey: nothing here works a climb out.
    const bare = JSON.parse(JSON.stringify(scene)) as typeof scene;
    for (const lv of bare.levels) for (const st of lv.stairs) delete st.climb;
    const mesh = buildMesh(bare);
    expect(mesh.assumptions.filter((a) => a.rule === "stair-rise-past-storey")).toEqual([]);
    expect(mesh.nodes.filter((n) => n.kind === "stair" && !n.part)).toHaveLength(2);
  });
});

describe("small readings along the climb", () => {
  it("a `rail` clause on the stop the climb arrives at is not read, and the ledger says so (m4)", () => {
    const src = building(3).replace("dir down width 1000 ", "dir down width 1000 rail left ");
    const rows = built(src).mesh.assumptions.filter((a) => a.rule === "stair-rail-on-upper-stop");
    expect(rows.map((a) => [a.id, a.field, a.value])).toEqual([["st", "rail(L2)", "not-read"]]);
  });

  it("the ground names no foot or head on a storey the climb passes (m5)", () => {
    const { scene } = built(building(3));
    const parts = new Map([
      [
        "yard",
        {
          clear: [
            {
              outer: [
                [0, 0],
                [20000 * MM, 0],
                [20000 * MM, 20000 * MM],
                [0, 20000 * MM],
              ],
            },
          ],
        },
      ],
    ]);
    const ground = { at: () => true, zAt: () => 0, parts } as unknown as StoreyGround;
    const met = (at: number) => stairsOnGround(ground, scene.levels, at).map((m) => m.end);
    expect(met(0)).toEqual(["foot"]);
    expect(met(1)).toEqual([]);
    expect(met(2)).toEqual(["head"]);
  });
});

describe("a storey the climb passes that lies on the ground (RM9.576 over RM9.557)", () => {
  // A cellar's stair outdoors, up past the ground floor. The garden wall beside it carries the storey above, so it
  // keeps its top and its gate goes down to the ground, 800 mm under the floor.
  const src = `plan "P" {
  units mm
  site { ground -800 }
  datum level 0
  level -1 height 2800 {
    wall id=n exterior thickness 300 { (0,0) (5000,0) (5000,8000) (0,8000) close }
    room id=r at (0,0) size 5000x8000
    stair id=st dir up width 1000 {
      flight at (8300,2000) size 1000x3600 risers 14
      landing at (8300,900) size 2260x1100
      flight at (9560,2000) size 1000x3600 risers 14
    }
  }
  level 0 height 2800 {
    wall id=h exterior thickness 300 { (0,0) (5000,0) (5000,8000) (0,8000) close }
    room id=r at (0,0) size 5000x8000
    void id=v at (8300,900) size 2260x4700
    wall id=g garden thickness 200 { (10660,600) (10660,7000) }
    door id=gate at (10660,3800) width 900 wall g
  }
  level 1 height 2800 {
    wall id=n exterior thickness 300 { (0,0) (14000,0) (14000,8000) (0,8000) close }
    room id=r at (0,0) size 14000x8000
    stair id=st dir down width 1000 {
      flight at (8300,2000) size 1000x3600 risers 14
      landing at (8300,900) size 2260x1100
      flight at (9560,2000) size 1000x3600 risers 14
    }
  }
}`;

  it("a gate beside the climb is read where it is built", () => {
    const rows = built(src).mesh.assumptions.filter((a) => a.rule === "stair-side-beside-opening");
    // The middle tread is 1405 over the ground floor, over the gate's head at 1300: the wall is beside it there.
    expect(rows.map((a) => [a.field, a.value])).toEqual([
      ["beside(gate, flight 2, right)", { sill: -800, head: 1300, tread: 1405, read_as: "wall" }],
    ]);
  });
});

describe("the wall under a doorway that starts in a storey over it stops under the slab there (card RM9.666)", () => {
  /** How many walls and slabs are solid at the doorway's middle, every 50 mm from the floor up to `top` mm. */
  const counts = (src: string, top: number): number[] => {
    const { scene, mesh } = built(src);
    const o = scene.levels[0]?.openings.find((x) => x.id.endsWith("front")) as Opening;
    const shells = mesh.nodes.filter((n) => n.kind === "wall" || n.kind === "slab").flatMap((n) => n.shells);
    return Array.from({ length: top / 50 }, (_, k) => 25 + 50 * k).map(
      (z) => shells.filter((s) => inside(s, [o.centre[0] + 11, z * MM, o.centre[1] + 7])).length,
    );
  };
  // By hand: under the sill the wall is whole, and each slab it passes lies between two storeys' walls. One solid
  // everywhere, none twice, none missing. The slab was in the wall of the storey under it: 2 from 2600 to 2800.
  const cases: Array<[string, string, number]> = [
    ["the landing at the floor", building(4, [DOOR], [4, 8]), 2800],
    ["the landing over the floor", building(4, [DOOR]), 4200],
    ["two storeys up", building(4, [DOOR], [9, 3]), 6300],
    ["a thicker slab", building(4, [DOOR], [4, 8]).replaceAll("height 2800 {", "height 2800 slab 330 {"), 2800],
    ["a thin one", building(4, [DOOR], [4, 8]).replaceAll("height 2800 {", "height 2800 slab 90 {"), 2800],
    ["no slab over the wall", building(4, [DOOR], [4, 8], "void id=v at (8300,0) size 2260x3300"), 2800],
  ];
  it.each(cases)("%s: one solid at every height under the sill", (_, src, sill) => {
    const seen = counts(src, sill);
    expect(seen).toHaveLength(sill / 50);
    expect(
      seen.every((n) => n === 1),
      seen.join(""),
    ).toBe(true);
  });
  it.each(["rotate 90", "rotate 180", "mirror x", "mirror y"])("placed with %s", (placed) => {
    const seen = counts(building(4, [DOOR], [4, 8], VOID, {}, placed), 2800);
    expect(
      seen.every((n) => n === 1),
      seen.join(""),
    ).toBe(true);
  });
});
