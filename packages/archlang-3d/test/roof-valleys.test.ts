/**
 * Where a wing's roof meets the main one, in the 3D preview (card RM9.314, issue #1731): the planes are the core's
 * joined ones (`roofValleys`), so the wing runs on to its two valleys, the main roof is open between them, and
 * walls, sections and the roof plan read the same planes. Every expected number is worked out here from the plan's
 * own figures. The last group reads a core without the export, by a mock that can be switched off.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type Scene3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { facing, heightAt, inside, type V3 } from "./probe.js";

const mode = vi.hoisted(() => ({ old: false }));
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    get roofValleys() {
      return mode.old ? undefined : core.roofValleys;
    },
  };
});

const tan = (d: number): number => Math.tan((d * Math.PI) / 180);
/** Issue #1731's example: a 37° house, y 4000 to 11000, and a 22° wing on its north, x 4000 to 9000, walls 400. */
const MAIN = "wall id=main exterior thickness 400 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }";
const WING = "wall id=wing exterior thickness 400 { (4000,0) (9000,0) (9000,4000) (4000,4000) close }";
const MAIN_ROOF = "roof overhang 400 wall main ridge x pitch 37 eaves 1250";
const WING_ROOF = "roof overhang 350 wall wing ridge y pitch 22 eaves 2600";
const DOOR = "door id=through at (6500,4000) wall main width 900 head 2100";
const plan = (...lines: string[]): string => `plan "House with a wing" {
  units mm
  height 2600
  ${lines.join("\n  ")}
}`;
const HOUSE = plan(
  MAIN,
  WING,
  "room id=hall at (0,4000) size 9000x7000",
  "room id=bed at (4000,0) size 5000x4000",
  DOOR,
  MAIN_ROOF,
  WING_ROOF,
);

const RIDGE_X = 6500;
/** Each roof's top face over a plan point, from the plan's numbers. */
const mainTop = (y: number): number => 1250 + (y - 3800) * tan(37);
const wingTop = (x: number): number => 2600 + (2700 - Math.abs(x - RIDGE_X)) * tan(22);
const WEST = 3800 - 350;
const EAST = 9200 + 350;
const FOOT = 3800 + (wingTop(WEST) - 1250) / tan(37);
const HEAD = 3800 + (wingTop(RIDGE_X) - 1250) / tan(37);

function built(src: string): { scene: Scene3D; mesh: Mesh3D } {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, mesh };
}
const shells = (m: Mesh3D, kind: string, part?: string) =>
  m.nodes.filter((n) => n.kind === kind && (!part || n.part === part)).flatMap((n) => n.shells);
/** The highest top face of `of` over a plan point (mm). */
const top = (of: ReturnType<typeof shells>, x: number, y: number): number =>
  Math.max(...of.flatMap((s) => facing(s, true).map((f) => heightAt(f, [x * 1000 + 0.3, y * 1000 + 0.7], true)))) /
  1000;
const at = (x: number, y: number, z: number): V3 => [x * 1000, z * 1000, y * 1000];
const range = (from: number, to: number, step: number): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const rules = (m: Mesh3D): string[] => m.assumptions.map((a) => a.rule);

describe("issue #1731's example, by hand", () => {
  const { scene, mesh } = built(HOUSE);
  const [main, wing] = scene.levels[0]!.roofs as [Scene3D["levels"][0]["roofs"][0], Scene3D["levels"][0]["roofs"][0]];

  it("the reporter's figures: the ridge to about y 7039, the valleys' feet at about y 5404", () => {
    expect(HEAD).toBeCloseTo(7039.14, 2);
    expect(FOOT).toBeCloseTo(5403.85, 2);
    const ys = wing.planes!.flatMap((p) =>
      p.ring.filter((_, i) => p.edges[i] === "valley" || p.edges.at(i - 1) === "valley"),
    );
    for (const [x, y] of ys) {
      const want = x === RIDGE_X * 1000 ? HEAD : FOOT;
      expect(Math.abs(y - want * 1000), `${x},${y}`).toBeLessThanOrEqual(1);
    }
    expect(new Set(ys.map(String)).size).toBe(3);
  });

  it("names every edge: two valleys on each roof, the main roof's two cheeks, the wing's eaves run on", () => {
    const words = (r: typeof main) => r.planes!.map((p) => [...p.edges].sort().join(" "));
    expect(words(main)).toEqual(["cheek cheek eave eave join valley valley verge verge", "eave join verge verge"]);
    expect(words(wing)).toEqual(["eave join valley verge", "eave join valley verge"]);
    expect(
      scene.meta.assumptions.filter((a) => a.rule === "roof-valley-from-planes").map((a) => [a.id, a.field]),
    ).toEqual([
      [wing.id, "valley_1"],
      [wing.id, "valley_2"],
    ]);
    expect(mesh.assumptions.find((a) => a.rule === "roof-cheek-board-default")).toMatchObject({
      id: main.id,
      value: { thickness_mm: 25 },
    });
  });

  it("the roof over every place of the junction is the higher of the two planes, and there is one everywhere", () => {
    const roof = shells(mesh, "roof");
    for (const x of range(-333, 9333, 271))
      for (const y of range(3901, 7450, 163)) {
        const both = x > WEST && x < EAST ? Math.max(mainTop(y), wingTop(x)) : mainTop(y);
        const z = top(roof, x, y);
        expect(Math.abs(z - both), `${x},${y}: ${z}, by hand ${both}`).toBeLessThan(0.02);
      }
  });

  it("nothing is open under the wing's eaves: the board closes the main roof's end up to the wing's slab", () => {
    // 10 mm inside each eaves line, from the main slab's top there to the wing slab's underside.
    const solid = [...shells(mesh, "roof"), ...shells(mesh, "wall")];
    let looked = 0;
    for (const x of [WEST + 10, EAST - 10])
      for (const y of range(3410, Math.floor(FOOT) - 20, 97))
        for (const z of range(mainTop(y) + 1, wingTop(x) - 151, 61)) {
          looked++;
          expect(
            solid.some((s) => inside(s, at(x, y, z))),
            `${x},${y},${z}`,
          ).toBe(true);
        }
    expect(looked).toBeGreaterThan(300);
  });

  it("no board stands in a wall: the wall reaches the wing's slab itself", () => {
    const [boards, walls] = [shells(mesh, "roof", "cheek"), shells(mesh, "wall")];
    expect(boards.length).toBeGreaterThan(0);
    for (const y of [3810, 4000, 4190]) {
      const p = at(WEST + 12, y, wingTop(WEST) - 200);
      expect(boards.some((s) => inside(s, p))).toBe(false);
      expect(walls.some((s) => inside(s, p))).toBe(true);
    }
  });

  it("the walls at the junction follow the wing, and the door between the two keeps its head", () => {
    const walls = shells(mesh, "wall");
    // The shared wall, clear of the door: today's main roof alone would stop it at 1250 + 200 · tan 37° − 150.
    for (const x of [4500, 5400, 7600, 8500]) expect(top(walls, x, 4000)).toBeCloseTo(wingTop(x) - 150, 1);
    expect(top(walls, 1500, 4000)).toBeCloseTo(mainTop(4000) - 150, 1);
    // The lintel over the door starts at its head.
    expect(walls.some((s) => inside(s, at(RIDGE_X, 4000, 2050)))).toBe(false);
    expect(walls.some((s) => inside(s, at(RIDGE_X, 4000, 2150)))).toBe(true);
  });
});

describe("the same junction, written otherwise", () => {
  it.each([
    ["the wing written first", HOUSE.replace(`${MAIN_ROOF}\n  ${WING_ROOF}`, `${WING_ROOF}\n  ${MAIN_ROOF}`)],
    [
      "the main ring the other way round",
      HOUSE.replace("(0,4000) (9000,4000) (9000,11000) (0,11000)", "(0,11000) (9000,11000) (9000,4000) (0,4000)"),
    ],
  ])("%s", (_, src) => {
    expect(src).not.toBe(HOUSE);
    const { mesh } = built(src);
    const roof = shells(mesh, "roof");
    for (const [x, y] of [
      [3500, 5000],
      [4200, 5600],
      [6500, 6900],
      [6500, 7200],
      [9400, 5000],
      [2000, 5000],
    ] as const) {
      const want = x > WEST && x < EAST ? Math.max(mainTop(y), wingTop(x)) : mainTop(y);
      expect(top(roof, x, y)).toBeCloseTo(want, 1);
    }
    for (const x of [WEST + 10, EAST - 10])
      expect(shells(mesh, "roof", "cheek").some((s) => inside(s, at(x, 4600, wingTop(x) - 200)))).toBe(true);
  });

  it("a chimney through the main roof opens the slab and leaves the boards", () => {
    const stack =
      "wall id=stack partition thickness 100 height 6000 { (1500,6000) (2100,6000) (2100,6600) (1500,6600) close }";
    const { mesh } = built(HOUSE.replace(DOOR, `${DOOR}\n  ${stack}`));
    expect(rules(mesh)).toContain("roof-opened-for-chimney");
    expect(top(shells(mesh, "roof"), 1800, 6300)).toBe(-Infinity);
    expect(shells(mesh, "roof", "cheek")).toEqual(shells(built(HOUSE).mesh, "roof", "cheek"));
  });
});

describe("the first review's cases", () => {
  const roofAndWalls = (m: Mesh3D) => [...shells(m, "roof"), ...shells(m, "wall")];

  it("a main wall that ends lower than the wing leaves no hole: the board stands on it", () => {
    const low = (height: number) =>
      built(HOUSE.replace(DOOR, "").replace("thickness 400 { (0,4000)", `thickness 400 height ${height} { (0,4000)`))
        .mesh;
    const under = wingTop(WEST) - 150;
    expect(under).toBeCloseTo(2308.59, 2);
    const mesh = low(1250);
    for (const y of [3810, 4000, 4190])
      for (const z of range(Math.max(1250, mainTop(y) - 150) + 3, under - 3, 47))
        expect(
          roofAndWalls(mesh).some((s) => inside(s, at(WEST + 12, y, z))),
          `${y},${z}`,
        ).toBe(true);
    // A wall that ends part of the way up carries the board on its own top; one past the slab needs none.
    const boards = (h: number) => shells(low(h), "roof", "cheek");
    expect(boards(2000).some((s) => inside(s, at(WEST + 12, 4000, 1990)))).toBe(false);
    expect(boards(2000).some((s) => inside(s, at(WEST + 12, 4000, 2010)))).toBe(true);
    expect(boards(2400).some((s) => inside(s, at(WEST + 12, 4000, 2290)))).toBe(false);
  });

  it("an attic wall stops at the main roof where the wing is not carried up with it", () => {
    const attic = (wing: string) => `plan "House" {
  units mm
  level 2 "Upper" height 2570 slab 250 {
    wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }
    wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
    room id=rest at (0,4400) size 11500x7540
    room id=bed at (5900,0) size 5600x4400
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 350 wall wing ${wing} pitch 20 eaves 2550
  }
  level 3 "Attic" height 2100 slab 220 {
    wall id=part partition thickness 100 { (8700,6200) (8700,10140) }
    room id=attic at (0,6200) size 11500x3940
  }
}`;
    const { scene, mesh } = built(attic("edges eave eave verge eave"));
    const carried = scene.levels[1]!.carried!;
    expect(carried.map((c) => [c.roof, c.planes?.length])).toEqual([[0, 2]]);
    expect(carried[0]!.planes!.flatMap((p) => p.edges)).not.toContain("valley");
    const over = (y: number): number => 1250 + (y - 4190) * tan(37) - 150;
    const wall = shells(mesh, "wall").filter((s) => s === mesh.nodes.find((n) => n.id === "part")?.shells[0]);
    expect(wall).toHaveLength(1);
    for (const y of range(6220, 7300, 97)) {
      expect(top(wall, 8700, y), String(y)).toBeCloseTo(Math.max(2570, over(y)), 0);
      expect(top(wall, 8700, y)).toBeLessThan(top(shells(mesh, "roof"), 8700, y));
    }
    // Carried together, both are read as joined, and nothing is written twice.
    expect(built(attic("ridge y")).scene.levels[1]!.carried!.map((c) => c.planes)).toEqual([undefined, undefined]);
  });

  it("a roof window that crosses the wing's eaves line is left out and named, one clear of it stays", () => {
    const sky = (x: number, y: number) =>
      built(HOUSE.replace(/\}$/, `  roof_window id=sky at (${x},${y}) width 600 length 800 roof roof_1\n}`));
    const rows = (s: Scene3D) => s.meta.assumptions.filter((a) => a.rule === "roof-window-under-wing-omitted");
    // The line is at x 3450: 3100 to 3700 crosses it, 2700 to 3300 does not, 4400 to 5000 lies under the wing.
    for (const [x, y] of [
      [3400, 4700],
      [4700, 4700],
    ] as const) {
      const { scene } = sky(x, y);
      expect(scene.levels[0]!.roofWindows).toBeUndefined();
      expect(rows(scene).map((a) => (a.value as { window: string }).window)).toEqual(["sky"]);
    }
    const clear = sky(3000, 4700).scene;
    expect(clear.levels[0]!.roofWindows).toHaveLength(1);
    expect(rows(clear)).toEqual([]);
  });

  it("a strip narrower than a board beside the wing goes without one, and the rest keeps its boards", () => {
    // The wing's eaves line at x 9200 + 380, the main verge at 9600: 20 mm between them.
    const { mesh } = built(HOUSE.replace("overhang 350", "overhang 380"));
    expect(rules(mesh)).not.toContain("roof-plane-too-small-to-board");
    expect(mesh.assumptions.find((a) => a.rule === "roof-strip-too-narrow-to-board")).toMatchObject({ value: 1 });
    const eave = at(1000, 3412, 1250 - 400 * tan(37) - 60);
    expect(shells(mesh, "roof", "fascia").some((s) => inside(s, eave))).toBe(true);
    const roof = shells(mesh, "roof");
    for (const y of range(3410, 7300, 211)) expect(top(roof, 9590, y)).toBeCloseTo(mainTop(y), 1);
  });
});

describe("what is left as it was", () => {
  const old = (src: string) => {
    mode.old = true;
    try {
      return built(src);
    } finally {
      mode.old = false;
    }
  };
  it("a core without `roofValleys` leaves each roof as the plan declares it", () => {
    const { scene, mesh } = old(HOUSE);
    const [main, wing] = scene.levels[0]!.roofs;
    expect(Math.max(...wing!.planes!.flatMap((p) => p.ring.map(([, y]) => y)))).toBe(4550 * 1000);
    expect([...main!.planes!, ...wing!.planes!].flatMap((p) => p.edges)).not.toContain("valley");
    expect(rules(mesh).filter((r) => /valley|cheek/.test(r))).toEqual([]);
  });
  it("a plan without a wing, and one whose wing is as high as the house, build the same mesh either way", () => {
    const alone = plan(MAIN, "room id=hall at (0,4000) size 9000x7000", MAIN_ROOF);
    const high = HOUSE.replace("eaves 2600", "eaves 3400");
    // 3400 + 2700 · tan 22° = 4490.9 against the main ridge's 1250 + 3700 · tan 37° = 4038.2.
    expect(high).not.toBe(HOUSE);
    for (const src of [alone, high]) expect(built(src)).toEqual(old(src));
    expect(built(HOUSE)).not.toEqual(old(HOUSE));
  });
});
