/**
 * Where a wing's roof meets the main one, in the 3D preview (card RM9.314, issue #1731): the planes are the core's
 * joined ones (`roofValleys`), so the wing runs on to its two valleys, the main roof is open between them, and
 * walls, sections and the roof plan read the same planes. Every expected number is worked out here from the plan's
 * own figures. The last group reads a core without the export, by a mock that can be switched off.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  buildMesh,
  drawView,
  type Mesh3D,
  type RoofEdge,
  type Scene3D,
  validateScene3D,
} from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { boardsOf, cheekBoards, heightOf, type StoreyOver } from "../src/mesh/roof.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { checkShells } from "../src/node.js";
import { facing, heightAt, inside, type V3 } from "./probe.js";
import { measureRoof } from "./roof-opening-probe.js";

/**
 * A dormer's sides, a slab's sloping edge and roof windows are drawn (card RM9.453), and a view with too many sloping
 * parts for that is drawn without them and says so. `plain.on` takes that path for a small plan.
 */
const plain = vi.hoisted(() => ({ on: false }));
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    withDetails: (of: Parameters<typeof real.withDetails>[0]) => (plain.on ? undefined : real.withDetails(of)),
  };
});
afterEach(() => {
  plain.on = false;
});

const mode = vi.hoisted(() => ({ old: false, declaredWindows: false }));
afterEach(() => {
  mode.declaredWindows = false;
});
/** The cut to refuse, counted from 0, how many were asked for, and the most corners of a polygon that was cut. */
const cuts = vi.hoisted(() => ({ refuse: -1, asked: 0, corners: 0 }));
vi.mock("../src/mesh/slab.js", async (importOriginal) => {
  const slab = await importOriginal<typeof import("../src/mesh/slab.js")>();
  return {
    ...slab,
    cutUnder: (...of: Parameters<typeof slab.cutUnder>) => {
      cuts.corners = Math.max(cuts.corners, of[0].outer.length);
      return cuts.asked++ === cuts.refuse ? null : slab.cutUnder(...of);
    },
  };
});
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    resolvePlan(...args: Parameters<typeof core.resolvePlan>) {
      if (!mode.declaredWindows) return core.resolvePlan(...args);
      // Before RM9.749 the core fitted the window to the declared face.
      // Resolve it on the main roof alone, then give the adapter both roofs
      // with that exact window. Leave the real join, mesh and drawings in use.
      const house = core.resolvePlan(HOUSE);
      const single = core.resolvePlan(args[0].replace(WING_ROOF, ""));
      const window = single.ir?.elements.find((e) => e.kind === "roof_window");
      if (!house.ir || !window?.footprint.length) throw new Error("expected a window on the declared main face");
      return { ...house, ir: { ...house.ir, elements: [...house.ir.elements, window] } };
    },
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

  it("the board goes on over the wall, which reaches the wing's slab just behind it and never stands in it (card RM9.558)", () => {
    const [boards, walls] = [shells(mesh, "roof", "cheek"), shells(mesh, "wall")];
    expect(boards.length).toBeGreaterThan(0);
    for (const y of [3810, 4000, 4190]) {
      const inBoard = at(WEST + 12, y, wingTop(WEST) - 200);
      expect(boards.some((s) => inside(s, inBoard))).toBe(true);
      expect(walls.some((s) => inside(s, inBoard))).toBe(false);
      const behind = at(WEST + 38, y, wingTop(WEST) - 200);
      expect(boards.some((s) => inside(s, behind))).toBe(false);
      expect(walls.some((s) => inside(s, behind))).toBe(true);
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

  it("over a low main wall the house is closed from the board to the wing's own wall", () => {
    // The wing's outer wall face is at x 3800 (and 9200); its eaves run 350 past it, over the open air.
    // The house is wider here than the reporter's: its front wall runs on past the wing on both sides.
    const wide = "{ (0,4000) (13000,4000) (13000,11000) (0,11000) close }";
    const house = (height: number, more = "") =>
      built(HOUSE.replace(DOOR, more).replace(MAIN, `wall id=main exterior thickness 400 height ${height} ${wide}`))
        .mesh;
    const reach = (mesh: Mesh3D, height: number): void => {
      const solids = roofAndWalls(mesh);
      for (const x of [...range(3480, 3799, 53), ...range(9205, 9520, 53)])
        for (const z of range(height + 5, wingTop(x) - 153, 61))
          expect(
            range(3805, 4195, 65).some((y) => solids.some((s) => inside(s, at(x, y, z)))),
            `${x},${z}`,
          ).toBe(true);
    };
    for (const height of [1250, 2000]) reach(house(height), height);
    const low = house(1250);
    const boards = shells(low, "roof", "cheek");
    // Nothing in the opening between house and wing, nothing outside the wall, nothing in the wing's slab.
    for (const [x, y, z] of [
      [6500, 4000, 1500],
      [4300, 4000, 1500],
      [3600, 3790, 1500],
      [3600, 4210, 1500],
      [3600, 4000, wingTop(3600) - 140],
    ] as const)
      expect(
        boards.some((s) => inside(s, at(x, y, z))),
        `${x},${y},${z}`,
      ).toBe(false);
    // Turned, the wing written first, its line under a metre long: its ends are rounded, and still the wall is found.
    const turned = built(
      plan(
        "wall id=wing exterior thickness 216 { (5411.2,-941.6) (8376.8,1282.6) (5976.8,4482.6) (3011.2,2258.4) close }",
        "wall id=main exterior thickness 303 height 1109 { (0,0) (8410.4,6307.8) (4470.2,11561.4) (-3940.2,5253.6) close }",
        "roof overhang 294 wall wing edges verge eave verge eave pitch 39 eaves 1741",
        "roof overhang 269 wall main edges eave verge eave verge pitch 41 eaves 1352",
      ),
    ).mesh;
    expect(turned.assumptions.find((r) => r.rule === "roof-cheek-board-default")?.value).toEqual({ thickness_mm: 25 });
    // A partition that meets the wall there from inside stops at its centreline: the outer half still closes.
    reach(house(1250, "wall id=part partition thickness 100 height 1250 { (3650,4000) (3650,6000) }"), 1250);
  });

  it("any number of wings with a cheek shorter than a board keep the rest of the main roof boarded", () => {
    // The wing's eaves stand 10·tan 37° over the main ones where the two lines cross, so each cheek is 10 mm long.
    const eaves = 1250 - 400 * tan(37) + 350 * tan(22) + 10 * tan(37);
    const house = (n: number) => {
      const width = 9000 * n;
      const wings = Array.from({ length: n }, (_, k) => {
        const x = 9000 * k;
        return `wall id=w${k} exterior thickness 400 { (${x + 2000},0) (${x + 7000},0) (${x + 7000},4000) (${x + 2000},4000) close }
  roof overhang 350 wall w${k} ridge y pitch 22 eaves ${eaves.toFixed(3)}`;
      });
      return plan(
        `wall id=main exterior thickness 400 { (0,4000) (${width},4000) (${width},11000) (0,11000) close }`,
        MAIN_ROOF,
        ...wings,
      );
    };
    for (const n of [1, 2, 4]) {
      const { mesh } = built(house(n));
      const value = (rule: string) => mesh.assumptions.find((a) => a.rule === rule)?.value;
      expect(value("roof-plane-too-small-to-board"), String(n)).toBeUndefined();
      expect(value("roof-strip-too-narrow-to-board"), String(n)).toBe(n + 1);
      const fascia = shells(mesh, "roof", "fascia");
      expect(fascia.some((s) => inside(s, at(4500, 11587, 1250 - 400 * tan(37) - 60)))).toBe(true);
    }
  });

  it("the edges to leave bare are found in a fixed number of passes, however many wings there are", () => {
    // A comb: per wing a cheek 10 mm long on each side, then its two valleys.
    const comb = (n: number) => {
      const ring: [number, number][] = [];
      const edges: RoofEdge[] = [];
      const add = (x: number, y: number, word: RoofEdge) => {
        ring.push([x * 1000, y * 1000]);
        edges.push(word);
      };
      add(0, 0, "eave");
      for (let k = 0; k < n; k++) {
        add(9000 * k + 2000, 0, "cheek");
        add(9000 * k + 2000, 10, "valley");
        add(9000 * k + 4500, 1500, "valley");
        add(9000 * k + 7000, 10, "cheek");
        add(9000 * k + 7000, 0, "eave");
      }
      add(9000 * n, 0, "verge");
      add(9000 * n, 4000, "join");
      add(0, 4000, "verge");
      let reads = 0;
      const counted = new Proxy(ring, {
        get(t, key, self) {
          if (typeof key === "string" && /^\d+$/.test(key)) reads++;
          return Reflect.get(t, key, self);
        },
      });
      const { edges: inner, bare } = boardsOf({ ring: counted, z: ring.map((q) => q[1]), edges });
      expect(inner).toBeDefined();
      expect(bare.size).toBe(n + 1);
      return reads / ring.length ** 2;
    };
    // At most three passes, each reading the ring at most twice for each of its edges' two ends.
    for (const n of [3, 30, 200]) expect(comb(n), String(n)).toBeLessThan(3 * 5);
  }, 30_000);

  it("over a low main wall it is closed at the house's own corner too, and up to the valley", () => {
    // Card RM9.440. The house starts between the wing's eaves line and the wing's wall, or its valley ends in the wall.
    const TILT = 36.86989764584402;
    for (const [x0, half, eaves, pitch] of [
      [3700, 200, 2600, 22],
      [3700, 100, 2600, 22],
      [3700, 200, 1500, 22],
      [0, 200, 1450, 40],
      [3600, 100, 1450, 40],
    ] as const)
      for (const height of [1250, 1800])
        for (const [turn, mirror] of [
          [0, 1],
          [0, -1],
          [TILT, 1],
        ] as const) {
          const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
          const p = (x: number, y: number) => [mirror * x * c - y * s, mirror * x * s + y * c] as const;
          const ring = (...of: Array<[number, number]>) =>
            of.map(([x, y]) => `(${p(x, y).map((v) => +v.toFixed(1))})`).join(" ");
          const { scene, mesh } = built(
            plan(
              `wall id=main exterior thickness ${2 * half} height ${height} { ${ring([x0, 4000], [13000, 4000], [13000, 11000], [x0, 11000])} close }`,
              `wall id=wing exterior thickness ${2 * half} { ${ring([4000, 0], [9000, 0], [9000, 4000], [4000, 4000])} close }`,
              "roof overhang 400 wall main edges eave verge eave verge pitch 37 eaves 1250",
              `roof overhang 350 wall wing edges verge eave verge eave pitch ${pitch} eaves ${eaves}`,
            ),
          );
          const planes = scene.levels[0]!.roofs.flatMap((r) => r.planes ?? []);
          expect(planes.flatMap((q) => q.edges).filter((w) => w === "valley")).toHaveLength(4);
          const solids = roofAndWalls(mesh);
          const under = (x: number, y: number): number =>
            Math.max(
              ...planes
                .filter((q) => where(p(x, y).map((v) => v * 1000) as [number, number], q.ring) === true)
                .map((q) => heightOf(q.ring, q.z)(p(x, y).map((v) => v * 1000) as [number, number]) / 1000 - 150),
            );
          const [out, west] = [4000 - half, Math.max(4000 - half - 320, x0 - half + 5)];
          for (const x of [...range(west, out - 5, 53), ...range(9000 + half + 5, 9000 + half + 320, 53)])
            for (const z of range(height + 5, under(x, out + 4) - 5, 37))
              expect(
                range(out + 4, 3995 + half, half / 8).some((y) => solids.some((q) => inside(q, at(...p(x, y), z)))),
                `${[x0, half, eaves, height, turn, mirror]}: ${x},${z}`,
              ).toBe(true);
        }
  });

  it("no board under a wing's eaves stands in the flue of a chimney of the storey above", () => {
    // Card RM9.440. The stack stands across the wing's eaves line at x 5340.
    for (const [t, height] of [
      [100, 3000],
      [140, 3000],
      [100, 2600],
    ] as const)
      for (const mirror of [1, -1]) {
        const p = (...of: Array<[number, number]>) => of.map(([x, y]) => `(${mirror * x},${y})`).join(" ");
        const { mesh } = built(`plan "House" { units mm
          level 2 "Upper" height 2570 slab 250 {
            wall id=main exterior thickness 420 { ${p([0, 4400], [11500, 4400], [11500, 11940], [0, 11940])} close }
            wall id=wing exterior thickness 420 { ${p([5900, 0], [11500, 0], [11500, 4400], [5900, 4400])} close }
            room id=rest at (${mirror > 0 ? 0 : -11500},4400) size 11500x7540
            room id=bed at (${mirror > 0 ? 5900 : -11500},0) size 5600x4400
            roof overhang 400 wall main ridge x pitch 37 eaves 1250
            roof overhang 350 wall wing ridge y pitch 10 eaves 3400
          }
          level 3 "Attic" height 2100 slab 220 {
            wall id=ch partition thickness ${t} height ${height} { ${p([5090, 6250], [5590, 6250], [5590, 6750], [5090, 6750])} close }
            room id=attic at (${mirror > 0 ? 0 : -11500},6200) size 11500x3940
          }
        }`);
        const boards = mesh.nodes.filter((n) => n.part === "cheek").flatMap((n) => n.shells);
        expect(boards.length).toBeGreaterThan(0);
        for (const x of [5328, 5352])
          for (const z of range(2620, 2570 + height, 40))
            expect(
              boards.some((q) => inside(q, at(mirror * x, 6500, z))),
              `${t}, ${height}, ${mirror}: ${x}, ${z}`,
            ).toBe(false);
      }
  });

  it("a chimney of an attic the wing is not carried up to opens the roof that is built there", () => {
    const attic = (wing: string, x: number, y: number, height: number, t: number) => `plan "House" {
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
    wall id=ch partition thickness ${t} height ${height} { (${x - 250},${y - 250}) (${x + 250},${y - 250}) (${x + 250},${y + 250}) (${x - 250},${y + 250}) close }
    room id=attic at (0,6200) size 11500x3940
  }
}`;
    const slabs = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof").map((n) => [n.key, n.shells]);
    const named = (m: Mesh3D) => m.assumptions.filter((a) => /^roof-(opened|chimney)/.test(a.rule)).map((a) => a.id);
    // Under the wing's slopes, on its valleys, and clear of it.
    for (const [x, y, roofs] of [
      [8700, 6400, ["roof_2"]],
      [7000, 5600, ["roof_2"]],
      [7000, 6300, ["roof_1", "roof_2"]],
      [10400, 6300, ["roof_1", "roof_2"]],
      [3000, 7000, ["roof_1"]],
    ] as const)
      for (const [height, t] of [
        [3300, 100],
        [5000, 160],
      ] as const) {
        const { mesh } = built(attic("edges eave eave verge eave", x, y, height, t));
        const carried = built(attic("ridge y", x, y, height, t)).mesh;
        expect(named(mesh), `${x},${y}`).toEqual(named(carried));
        expect(named(mesh), `${x},${y}`).toEqual(roofs);
        const roof = measureRoof(mesh);
        for (const [dx, dy] of [
          [0, 0],
          [240, 240],
          [-240, -240],
        ] as const)
          expect(roof.hit(x + dx, y + dy), `${x + dx},${y + dy}`).toBeUndefined();
        if (roofs.length === 1 && x === 3000) expect(slabs(mesh).length).toBe(slabs(carried).length);
      }
  });

  it("where one of two wings is carried up, the attic reads the main roof open under that one only", () => {
    const attic = `plan "House" {
  units mm
  level 2 "Upper" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,4400) (16000,4400) (16000,11940) (0,11940) close }
    wall id=up exterior thickness 400 { (1000,0) (6600,0) (6600,4400) (1000,4400) close }
    wall id=low exterior thickness 400 { (9400,0) (15000,0) (15000,4400) (9400,4400) close }
    room id=rest at (0,4400) size 16000x7540
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
    roof overhang 350 wall up ridge y pitch 20 eaves 2550
    roof overhang 350 wall low edges eave eave verge eave pitch 20 eaves 2550
  }
  level 3 "Attic" height 2100 slab 220 {
    wall id=p1 partition thickness 100 { (3800,6200) (3800,10140) }
    wall id=p2 partition thickness 100 { (12200,6200) (12200,10140) }
    room id=attic at (0,6200) size 16000x3940
  }
}`;
    const { scene, mesh } = built(attic);
    const main = scene.levels[1]!.carried!.find((c) => c.roof === 0)!;
    expect(scene.levels[1]!.carried!.map((c) => c.roof)).toEqual([0, 1]);
    // Two valleys left of the four, and the front face still reaches its eave where the other wing stands.
    expect(main.planes!.flatMap((p) => p.edges).filter((w) => w === "valley")).toHaveLength(2);
    const wall = (id: string) => mesh.nodes.filter((n) => n.id === id).flatMap((n) => n.shells);
    // Up to the wing's ridge under the one that is carried, to the main roof under the other.
    const ridge = 2550 + (2800 + 200) * tan(20) - 150;
    const over = (y: number): number => 1250 + (y - 4200) * tan(37) - 150;
    expect(top(wall("p1"), 3800, 6300)).toBeCloseTo(ridge, 0);
    expect(top(wall("p2"), 12200, 6300)).toBeCloseTo(Math.max(2570, over(6300)), 0);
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

  const windowAt = (x: number, y: number) =>
    HOUSE.replace(/\}$/, `  roof_window id=sky at (${x},${y}) width 600 length 800 roof roof_1\n}`);

  it("refuses a covered window at resolution and still builds a clear one", () => {
    for (const x of [3400, 4700])
      expect(adaptPlan(windowAt(x, 4700))).toMatchObject({
        ok: false,
        refusal: { code: "E3D_PLAN_ERRORS", diagnostics: [{ code: "E_ROOF_WINDOW_FACE" }] },
      });
    expect(built(windowAt(3000, 4700)).scene.levels[0]!.roofWindows).toHaveLength(1);
  });

  it("with a declared-face core a window across the wing is left out and named, one clear of it stays", () => {
    mode.declaredWindows = true;
    const sky = (x: number, y: number) => built(windowAt(x, y));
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
    // The one left out is counted on an elevation's sheet, the other drawn (card RM9.453); where the view draws no roof
    // window at all, both are counted alike (card RM9.451).
    const said = (x: number): boolean => {
      const d = drawView(windowAt(x, 4700), { kind: "elevation", side: "left" });
      return d.ok && d.notes.map((n) => n.en).includes("Not drawn: roof windows (1).");
    };
    expect([3400, 3000].map(said)).toEqual([true, false]);
    plain.on = true;
    expect([3400, 3000].map(said)).toEqual([true, true]);
  }, 60_000);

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

describe("the boards over a low main wall, by themselves", () => {
  /** The junction with a main wall 1250 high, its front from x 0 to 13000 and `teeth` notches in its back past x 10000. */
  const junction = (teeth: number) => {
    const lv = built(HOUSE.replace(DOOR, "")).scene.levels[0]!;
    const [main, wing] = lv.roofs as [Scene3D["levels"][0]["roofs"][0], Scene3D["levels"][0]["roofs"][0]];
    const comb = Array.from({ length: teeth }, (_, k) => {
      const [x, w] = [13000 - (3000 * k) / teeth, 3000 / teeth / 4];
      return [x, x - w, x - w, x - 2 * w].map((q, i) => [Math.round(q * 1000), i === 1 || i === 2 ? 4100e3 : 4200e3]);
    }).flat() as Array<[number, number]>;
    const front: Array<[number, number]> = [
      [0, 4200e3],
      [0, 3800e3],
      [13000e3, 3800e3],
    ];
    const walls = [
      { id: "main", plan: [{ outer: [...front, ...comb] }], top: 1250e3 },
      { id: "wing", plan: lv.walls.find((w) => w.id === "wing")!.footprint },
    ];
    return (above?: StoreyOver, allowance?: SlabCuts) =>
      cheekBoards(main, [wing], walls, 0, above, allowance ?? new SlabCuts());
  };

  it("never cut the main wall itself, whose corners can be any number: its square would be paid per cheek", () => {
    for (const teeth of [1, 400]) {
      cuts.corners = 0;
      const { shells: made, left } = junction(teeth)();
      expect(left).toBe(0);
      // The wall's line is closed beside both boards: x 3600 and 9400, over the wall and under the wing.
      for (const x of [3600, 9400])
        expect(
          made.some((s) => inside(s, at(x, 4000, 1500))),
          String(x),
        ).toBe(true);
      // A board's strip, or what an earlier cut left of one.
      expect(cuts.corners, `${teeth} teeth`).toBeLessThan(10);
    }
  });

  it("take their cuts from the build's allowance, and count as left open past it", () => {
    const spent = new SlabCuts();
    while (spent.charge(1_000_000));
    while (spent.charge(1));
    const run = junction(1);
    cuts.asked = 0;
    // Both of them: x 3600 and 9400.
    expect(run(undefined, spent).left).toBe(2);
    expect(cuts.asked).toBe(0);
  });

  it("count as left open when a cut is refused, whichever it is", () => {
    // A storey above from y 3900 on, its slab at 1500 to 1700, one wall up to the roof and one that ends at 2000.
    const box = (x0: number, y0: number, x1: number, y1: number) => ({
      outer: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) => [x! * 1000, y! * 1000] as [number, number]),
    });
    const above: StoreyOver = {
      slab: [box(0, 3900, 13000, 11000)],
      bottom: 1500e3,
      top: 1700e3,
      walls: [{ plan: [box(0, 3900, 13000, 4000)] }, { plan: [box(0, 4000, 13000, 4050)], top: 2000e3 }],
    };
    const run = junction(1);
    cuts.asked = 0;
    expect(run(above).left).toBe(0);
    const n = cuts.asked;
    expect(n).toBeGreaterThan(10);
    try {
      for (let k = 0; k < n; k++) {
        [cuts.asked, cuts.refuse] = [0, k];
        expect(run(above).left, `cut ${k}`).toBe(1);
      }
    } finally {
      cuts.refuse = -1;
    }
  });
});

describe("a dormer's side the mesh left open", () => {
  it("is said on the sheet, which draws the boards that were built", () => {
    const source = readFileSync(new URL("./fixtures/roofs/dormer-attic.arch", import.meta.url), "utf8");
    const NOTE = "Not drawn in full: the boards that close the sides of a dormer or of a wing's eaves (roofs: 1).";
    /** The sheet with cut `k` refused: how many sides are left open, and what it says of boards. */
    const run = (k: number): { open: number; said: string[] } => {
      [cuts.asked, cuts.refuse] = [0, k];
      const d = drawView(source, { kind: "elevation", side: "left" });
      if (!d.ok) throw new Error(d.refusal.message);
      const row = d.assumptions.find((a) => a.rule === "roof-cheek-board-default");
      return {
        open: (row?.value as { left_open?: number } | undefined)?.left_open ?? 0,
        said: d.notes.map((n) => n.en).filter((n) => n.includes("boards")),
      };
    };
    try {
      expect(run(-1)).toEqual({ open: 0, said: [] });
      const n = cuts.asked;
      let refused = 0;
      for (let k = 0; k < n; k++) {
        const { open, said } = run(k);
        expect(said, `cut ${k}`).toEqual(open > 0 ? [NOTE] : []);
        if (open > 0) refused++;
      }
      expect(refused).toBeGreaterThan(1);
      // Drawn without what is round the roofs, the sheet says that none of the boards is there, and not both.
      plain.on = true;
      expect(run(n - 1).said).toEqual([
        "Not drawn: the boards that close the sides of a dormer or of a wing's eaves (roofs: 1).",
      ]);
    } finally {
      cuts.refuse = -1;
    }
  }, 30_000);
});

describe("with a storey above, a roof window and a flat roof beside it", () => {
  /** The nodes with a solid at a point (mm), as `level/kind:part`. */
  const solidAt = (m: Mesh3D, x: number, y: number, z: number): string[] =>
    m.nodes
      .filter((n) => ["wall", "roof", "slab"].includes(n.kind) && n.shells.some((s) => inside(s, at(x, y, z))))
      .map((n) => `L${n.level}/${n.kind}${n.part ? `:${n.part}` : ""}`);

  it("the closed line over a low main wall stops at the slab above and leaves its walls their place", () => {
    // The main wall, y -180 to 180, is 1728 high; the wing's eaves line is at x 3648 - 83.5 - 460 = 3104.5 and its own
    // wall begins at 3564.5. The loft's slab lies at 2500 to 2700 from y 65 on, its wall over it from y 65 to 265.
    const { mesh } = built(`plan "Loft across the eaves line" {
  units mm
  level 1 "Ground" height 2700 {
    wall id=main exterior thickness 360 height 1728 { (0,0) (9359,0) (9359,8689) (0,8689) close }
    wall id=wing exterior thickness 167 { (3648,-4000) (7820,-4000) (7820,0) (3648,0) close }
    room id=a at (0,0) size 9359x8689
    room id=b at (3648,-4000) size 4172x4000
    roof overhang 160 wall main ridge x pitch 45 eaves 2349
    roof overhang 460 wall wing ridge y pitch 31 eaves 3532
  }
  level 2 "Loft" height 2300 {
    room id=loft at (999,165) size 6299x2657
    wall id=lw exterior thickness 200 { (999,165) (7298,165) (7298,2822) (999,2822) close }
  }
}`);
    for (const x of range(3131, 3551, 60)) {
      // Over y 100 the main roof's underside is 2349 + 280 - 150 = 2479, and the wing's is over 3100 all along.
      for (const [z, by] of [
        [2490, "L1/roof:cheek"],
        [2600, "L2/slab"],
        [2800, "L2/wall"],
        [3090, "L2/wall"],
      ] as const)
        expect(solidAt(mesh, x, 100, z), `${x}, ${z}`).toEqual([by]);
      for (const z of [2490, 2600, 2800, 3090])
        expect(solidAt(mesh, x, 40, z), `${x}, ${z}`).toEqual(["L1/roof:cheek"]);
    }
  });

  it("the loft's floor, the valley and a window over it: the floor ends under the roof and leaves the window alone", () => {
    // The loft's floor is at 2600, its slab 200 thick, over the west half of the junction. A window in the main roof
    // beside the wing's eaves line (x 3450), and one in the wing's own west slope.
    const src = (sky: string) => `plan "Loft over the valley" {
  units mm
  level 1 "Ground" height 2600 {
    ${[MAIN, WING, MAIN_ROOF, WING_ROOF].join("\n    ")}
    room id=hall at (0,4000) size 9000x7000
    room id=bed at (4000,0) size 5000x4000
    ${sky}
  }
  level 2 "Loft" height 2200 {
    room id=loft at (500,4600) size 6000x4400
    wall id=lw exterior thickness 200 { (500,4600) (6500,4600) (6500,9000) (500,9000) close }
  }
}`;
    const skies = [
      "roof_window id=sky1 at (2700,5400) width 600 length 800 roof roof_1",
      "roof_window id=sky2 at (5000,3300) width 600 length 800 roof roof_2",
    ];
    const { scene, mesh } = built(src(skies.join("\n    ")));
    expect(scene.levels[0]!.roofWindows).toHaveLength(2);
    expect(rules(mesh)).toContain("slab-cut-under-carried-roof");
    const upper = (kind: string) => mesh.nodes.filter((n) => n.level === 2 && n.kind === kind).flatMap((n) => n.shells);
    const [slab, floor, roof] = [upper("slab"), upper("floor"), shells(mesh, "roof")];
    let [cut, kept] = [0, 0];
    for (const x of range(437, 6563, 61))
      for (const y of range(4537, 9063, 61)) {
        // The joined roof's top by hand: the higher of the two planes, the wing's as far as its own eaves line.
        const over = Math.max(Math.min(mainTop(y), mainTop(15000 - y)), x > WEST ? wingTop(x) : 0);
        const [s, f] = [top(slab, x, y), top(floor, x, y)];
        if (over > 2676) {
          kept++;
          expect(s, `slab ${x},${y}`).toBeCloseTo(2600, 3);
        } else {
          cut++;
          // A wedge as high as the roof's underside, or nothing; never the finish.
          expect(s, `slab ${x},${y}`).toBeLessThan(over - 149);
          expect(f, `floor ${x},${y}`).toBe(-Infinity);
        }
        // No solid of the slab in the roof, its windows' frames and panes included, but in the lower half of its thickness.
        for (const z of [over - 74, over - 10])
          if (z > 2400 && slab.some((q) => inside(q, at(x, y, z)))) expect.fail(`slab in the roof at ${x},${y},${z}`);
      }
    expect(Math.min(cut, kept)).toBeGreaterThan(300);
    expect(shells(mesh, "roof", "glass").length).toBe(2);
    // The windows change their roof alone: the loft's slab and floor are as without them.
    const bare = built(src("")).mesh;
    const loft = (m: Mesh3D) => m.nodes.filter((n) => n.level === 2 && (n.kind === "slab" || n.kind === "floor"));
    expect(loft(mesh)).toEqual(loft(bare));
    expect(roof.length).toBeGreaterThan(shells(bare, "roof").length);
  }, 60_000);

  it("an attic wall that runs out in the valley's corner is a closed solid", () => {
    // `built` checks every shell.
    const { mesh } = built(`plan "Loft beside the valley" {
  units mm
  level 1 "Ground" height 2700 {
    wall id=main exterior thickness 106 { (0,0) (12747,0) (12747,8638) (0,8638) close }
    wall id=wing exterior thickness 256 { (3707,-4000) (8854,-4000) (8854,0) (3707,0) close }
    room id=a at (0,0) size 12747x8638
    room id=b at (3707,-4000) size 5147x4000
    roof overhang 370 wall main ridge x pitch 48 eaves 1200
    roof overhang 487 wall wing ridge y pitch 18 eaves 2219
  }
  level 2 "Loft" height 2300 {
    room id=loft at (530,935) size 4993x3185
    wall id=lw exterior thickness 200 { (530,935) (5523,935) (5523,4120) (530,4120) close }
  }
}`);
    expect(mesh.nodes.some((n) => n.level === 2 && n.id === "lw")).toBe(true);
  });

  it("walls past a loft reach the joined roofs, a window opens the wing, and a garage keeps its flat roof", () => {
    const ground = (sky: string) => `plan "House, wing, loft and garage" {
  units mm
  level 1 "Ground" height 2600 {
    ${[MAIN, WING, MAIN_ROOF, WING_ROOF].join("\n    ")}
    room id=hall at (0,4000) size 9000x7000
    room id=bed at (4000,0) size 5000x4000
    wall id=garage exterior thickness 200 height 2100 { (10000,0) (13000,0) (13000,3000) (10000,3000) close }
    roof overhang 100 wall garage
    ${sky}
  }
  level 2 "Loft" height 2200 {
    room id=loft at (1200,6000) size 2300x3000
    wall id=lw exterior thickness 200 { (1200,6000) (3500,6000) (3500,9000) (1200,9000) close }
  }
}`;
    const { mesh } = built(ground("roof_window id=sky at (5200,3600) width 600 length 800 roof roof_2"));
    const [walls, roof] = [shells(mesh, "wall"), shells(mesh, "roof")];
    // The gable of the wing's wall, y -200 to 200, and the main's west gable up to its ridge: no loft over them.
    for (const x of range(3830, 9170, 178)) expect(top(walls, x, 0)).toBeCloseTo(wingTop(x) - 150, 1);
    for (const y of range(3830, 7480, 146)) expect(top(walls, 0, y)).toBeCloseTo(mainTop(y) - 150, 1);
    // The whole wing keeps its roof to the valley but for the pane and its frame, which fill the hole.
    const without = shells(built(ground("")).mesh, "roof");
    for (const x of range(4850, 5550, 47))
      for (const y of range(3150, 4050, 53)) expect(top(roof, x, y), `${x},${y}`).toBeCloseTo(top(without, x, y), 0);
    expect(shells(mesh, "roof", "glass").length).toBeGreaterThan(0);
    // The garage's slab lies on its own wall.
    expect(top(roof, 11500, 1500)).toBe(2250);
    expect(mesh.assumptions.some((a) => a.rule === "roof-cheek-board-default" && a.id === "roof_1")).toBe(true);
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
