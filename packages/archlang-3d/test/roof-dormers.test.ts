/**
 * Wall dormers in the 3D preview (card RM9.430): the clause `dormer` of `roof overhang … ridge x|y`. The figures are
 * issue #2067's own attic (planes that meet 1.33 m in and 2.83 m up, a front of 2.60 m), its plan drawn by hand as two
 * `roof polygon`s beside the clause, and heights worked out here from the written pitch and eaves. `checkShells` asks
 * only that each solid is closed, so {@link insideRoof} also asks that no wall, post or window stands in a roof.
 */
import { readFileSync } from "node:fs";
import { type RRoof, roofValleys } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { TURNS, turnedPlan } from "../../../test/helpers/turned-plan.js";
import { DORMER_CASES, dormerAtWing, dormerCase, turnDormers } from "../../../test/tables/dormer-at-wing-plans.js";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type Scene3D } from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { behindBoards, heightOf } from "../src/mesh/roof.js";
import { SlabCuts } from "../src/mesh/slab-cuts.js";
import { collectMesh } from "../src/mesh/build.js";
import { checkGlb, checkShells, writeGlb } from "../src/node.js";
import { drawRoofPlan } from "../src/roofplan/draw.js";
import { roofPlan } from "../src/roofplan/plan.js";
import { buildScene3D } from "../src/scene3d/build.js";
import { DormerAllowance, dormerWork, MAX_DORMER_WORK } from "../src/scene3d/dormers.js";
import { WORLD } from "./corpus.js";
import { inside } from "./probe.js";
import { checkDormerPreflight } from "../../../test/helpers/dormer-preflight.js";

checkDormerPreflight();

const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
const GABLE = "roof overhang 500 wall shell ridge x pitch 40 eaves 1720 ceiling 1500";
const DORMER = " dormer up 2000 6000 eaves 2600 pitch 10 ceiling 2400";
const WINDOW = "window id=w1 on shell at 4000 width 2000 sill 1000 head 2100";
/** #2067's shell, 300 mm walls on the centreline. */
const attic = (body: string, shell = "", more = ""): string => `plan "Attic" {
  units mm
  level 1 "Upper" height 2600 {
    wall id=shell exterior thickness 300 ${shell}{ (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=r polygon (0,0) (9000,0) (9000,7000) (0,7000)
    ${body}
  }
  ${more}
}`;
/** The author's plan of the same attic, the meeting line worked out by hand and rounded to the millimetre. */
const BY_HAND = `roof polygon (-650,-650) (2000,-650) (2000,1180) (6000,1180) (6000,-650) (9650,-650) (9650,7650) (-650,7650) edges eave verge verge verge eave verge eave verge pitch 40 eaves 1300
    roof polygon (2000,-650) (6000,-650) (6000,1180) (2000,1180) edges eave verge verge verge pitch 10 eaves 2512`;

function sceneOf(src: string): Scene3D {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
}
const nodeOf = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key}`);
  return n;
};
/** The highest point (mm) of a node's corners over the plan points `at` takes. */
function highest(n: MeshNode, at: (x: number, y: number) => boolean = () => true): number {
  let top = Number.NEGATIVE_INFINITY;
  for (const { positions: p } of n.shells)
    for (let i = 0; i < p.length; i += 3)
      if (at((p[i] as number) / 1000, (p[i + 2] as number) / 1000)) top = Math.max(top, (p[i + 1] as number) / 1000);
  return top;
}
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);

/**
 * The walls, posts and windows with a point more than 2 mm into the build-up of a roof, and by how much (mm). It
 * samples their faces, not their corners: a wall built as one solid across a dormer's side has every corner under a
 * roof and slopes through the main one between them.
 */
function insideRoof(scene: Scene3D, mesh: Mesh3D): Record<string, number> {
  const planes = scene.levels.flatMap((l) =>
    l.roofs.flatMap((r) => (r.planes ?? []).map((p) => ({ ring: p.ring, top: heightOf(p.ring, p.z) }))),
  );
  const out: Record<string, number> = {};
  for (const n of mesh.nodes) {
    if (!["wall", "column", "window"].includes(n.kind)) continue;
    for (const s of n.shells)
      for (let t = 0; t < s.indices.length; t += 3) {
        const corner = (k: number): number[] => {
          const i = 3 * (s.indices[t + k] as number);
          return s.positions.slice(i, i + 3);
        };
        const [a, b, c] = [corner(0), corner(1), corner(2)];
        for (let i = 1; i < 8; i++)
          for (let j = 1; j < 8 - i; j++) {
            const q = [0, 1, 2].map(
              (k) => ((a[k] as number) * i + (b[k] as number) * j + (c[k] as number) * (8 - i - j)) / 8,
            ) as [number, number, number];
            for (const { ring, top } of planes) {
              if (where([q[0], q[2]], ring) !== true) continue;
              const into = q[1] - (top([q[0], q[2]]) - 150_000);
              if (into > 2000 && into < 148_000) out[n.key] = Math.max(out[n.key] ?? 0, into / 1000);
            }
          }
      }
  }
  return out;
}
/** Every check a building with dormers passes. */
async function expectSound(scene: Scene3D, mesh: Mesh3D): Promise<void> {
  expect(insideRoof(scene, mesh)).toEqual({});
  expect(checkShells(mesh)).toMatchObject({ ok: true });
  const glb = await checkGlb(await writeGlb(mesh), mesh);
  expect(glb.filter((c) => !c.ok)).toEqual([]);
}

describe("issue #2067's attic", () => {
  const scene = sceneOf(attic(`${WINDOW}\n    ${GABLE}${DORMER}`));
  const mesh = buildMesh(scene);
  const planes = scene.levels[0]!.roofs[0]!.planes!;

  it("the dormer's roof is a plane after the main ones, and meets the main roof where the author worked out", () => {
    expect(planes.map((p) => p.dormer)).toEqual([undefined, undefined, true]);
    const [main, , dormer] = planes as [(typeof planes)[0], (typeof planes)[0], (typeof planes)[0]];
    // From the outer face, y = -150: 2600 + d tan 10° = 1720 + d tan 40°.
    const d = (2600 - 1720) / (tan(40) - tan(10));
    expect(d).toBeCloseTo(1327.8, 1); // "1328 mm in", "at 2834"
    const z = 2600 + d * tan(10);
    expect(z).toBeCloseTo(2834.1, 1);
    const valley = dormer.edges.indexOf("valley");
    expect([dormer.ring[valley], dormer.ring[valley + 1]]).toEqual([
      [6_000_000, Math.round((d - 150) * 1000)],
      [2_000_000, Math.round((d - 150) * 1000)],
    ]);
    expect(dormer.z[valley]).toBe(Math.round(z * 1000));
    // At the wall's outer face the two stand at the written heights, 2600 and 1720.
    expect(heightOf(dormer.ring, dormer.z)([4_000_000, -150_000])).toBeCloseTo(2_600_000, -1);
    expect(heightOf(main.ring, main.z)([1_000_000, -150_000])).toBeCloseTo(1_720_000, -1);
    expect(dormer.edges).toEqual(["eave", "verge", "valley", "verge"]);
    // The main plane is open under it: free sides out past the wall, cheeks in to the valley.
    expect(main.edges).toEqual([
      "eave",
      "verge",
      "cheek",
      "valley",
      "cheek",
      "verge",
      "eave",
      "verge",
      "join",
      "verge",
    ]);
    expect(rows(mesh, "roof-dormer-from-planes")).toMatchObject([
      { id: "roof_1", field: "dormer_1", value: { z_um: Math.round(z * 1000) } },
    ]);
  });

  it("the front goes up to the dormer's eaves, the wall beside it to the main ones, and the window stands whole", async () => {
    const front = (x: number, y: number) => y === -150 && x > 2000 && x < 6000;
    const shell = nodeOf(mesh, "L1/wall:shell");
    // 150 mm of roof build-up under each height.
    expect(highest(shell, front)).toBeCloseTo(2450, 1);
    expect(highest(shell, (x, y) => y === -150 && (x < 2000 || x > 6000))).toBeCloseTo(1570, 1);
    expect(highest(nodeOf(mesh, "L1/window:w1:frame"))).toBe(2100);
    await expectSound(scene, mesh);
    // Without the dormer the same window is under the main eaves.
    const bare = buildMesh(sceneOf(attic(`${WINDOW}\n    ${GABLE}`)));
    expect(highest(nodeOf(bare, "L1/window:w1:frame"))).toBeLessThan(1750);
  });

  it("each side is closed between the two roofs from the wall's face in, and open under the overhang", () => {
    // A board from the wall's outer face on; over the wall's own thickness the front ends behind it (card RM9.584).
    const front = nodeOf(mesh, "L1/wall:shell").shells;
    const boards = nodeOf(mesh, "L1/roof:roof_1:cheek").shells;
    const closed = (by: typeof boards, x: number, y: number, z: number) =>
      by.some((s) => inside(s, [x * 1000 + 0.3, z * 1000, y * 1000]));
    // Midway between the two undersides.
    const at = (y: number) => (1720 + (y + 150) * tan(40) + 2600 + (y + 150) * tan(10)) / 2 - 150;
    const xs = [1988, 2012, 5988, 6012];
    for (const y of [-100, 100, 200, 600, 1000])
      expect(xs.filter((x) => closed(boards, x, y, at(y)))).toEqual([2012, 5988]);
    for (const y of [-100, 100]) {
      expect(xs.filter((x) => closed(front, x, y, at(y)))).toEqual([]);
      expect([2026, 5974].filter((x) => closed(front, x, y, at(y)))).toEqual([2026, 5974]);
    }
    for (const y of [-600, -300, -200])
      expect(xs.filter((x) => closed([...boards, ...front], x, y, at(y)))).toEqual([]);
    expect(rows(mesh, "roof-cheek-board-default")).toHaveLength(1);
  });

  it("agrees with the author's own plan, drawn by hand as two roofs, to the millimetre it is rounded to", () => {
    const hand = buildMesh(sceneOf(attic(`${WINDOW}\n    ${BY_HAND}`)));
    for (const at of [
      (x: number, y: number) => y === -150 && x > 2000 && x < 6000,
      (x: number, y: number) => y === -150 && x < 2000,
      (x: number) => x === 9150,
      (_: number, y: number) => y === 7150,
    ])
      expect(
        Math.abs(highest(nodeOf(mesh, "L1/wall:shell"), at) - highest(nodeOf(hand, "L1/wall:shell"), at)),
      ).toBeLessThan(1);
    const top = (m: Mesh3D, roof: string) =>
      Math.max(...m.nodes.filter((n) => n.key.startsWith(`L1/roof:${roof}:plane`)).map((n) => highest(n)));
    expect(Math.abs(top(mesh, "roof_1") - top(hand, "roof_1"))).toBeLessThan(1);
    // By hand the sides stay open: the declared roofs do not say that they meet.
    expect(hand.nodes.some((n) => n.key.endsWith(":cheek"))).toBe(false);
  });

  it("sections and elevations give the dormer's front a height of its own", () => {
    const { roofStops } = collectMesh(scene);
    expect(roofStops.map((r) => [r.dormer, r.at, r.inside])).toEqual([
      [undefined, 1_570_000, false],
      [1, 2_450_000, false],
    ]);
  });
});

describe("where a dormer stands", () => {
  const THREE = `${GABLE}${DORMER} dormer up 7000 8500 eaves 2500 pitch 1 ceiling 2300 dormer down 1000 8000 eaves 3000 pitch 5`;
  it.each([
    ["at the corner of the house", attic(`${GABLE}${DORMER.replace("2000 6000", "0 3000")}`)],
    ["along the whole eave", attic(`${GABLE}${DORMER.replace("2000 6000", "0 9000")}`)],
    ["over a wall with a height of its own under both eaves", attic(`${GABLE}${DORMER}`, "height 1200 ")],
    ["over a wall with a height of its own between the two", attic(`${GABLE}${DORMER}`, "height 2000 ")],
    ["with no lining", attic(`${GABLE.replace(" ceiling 1500", "")} dormer up 2000 6000 eaves 2600 pitch 10`)],
    [
      "with walls on its side, across its valley and past its eaves",
      attic(`wall id=p partition thickness 100 { (2000,150) (2000,800) }
    wall id=q partition thickness 100 { (4000,-1000) (4000,3000) }
    wall id=s exterior thickness 200 { (1990,-600) (1990,-150) }
    ${GABLE}${DORMER}`),
    ],
    ["three of them, on both sides", attic(`${WINDOW}\n    ${THREE}`)],
    [
      "beside a wing that meets the main roof",
      attic(`wall id=wg exterior thickness 300 { (6000,7000) (9000,7000) (9000,10000) (6000,10000) close }
    ${GABLE} dormer down 1000 4000 eaves 2600 pitch 10
    roof overhang 500 wall wg ridge y pitch 40 eaves 1720`),
    ],
    [
      "under a storey above that the roof is carried onto",
      attic(
        `${GABLE.replace("1720 ceiling 1500", "1000 ceiling 800")} dormer up 2000 6000 eaves 1700 pitch 10 ceiling 1500`,
        "",
        `level 2 "Attic" { wall id=t exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=a at (0,0) size 9000x7000 }`,
      ),
    ],
  ])("%s: closed, and no wall in a roof", async (_, src) => {
    const scene = sceneOf(src);
    const mesh = buildMesh(scene);
    const count = src.match(/ dormer /g)!.length;
    expect(scene.levels[0]!.roofs[0]!.planes!.filter((p) => p.dormer)).toHaveLength(count);
    expect(rows(mesh, "roof-dormer-from-planes")).toHaveLength(count);
    await expectSound(scene, mesh);
  });

  it("turned and mirrored, it is the same building", () => {
    const facts = TURNS.map(([, turn]) => {
      const along = (v: number): number => {
        const [x, y] = turn(v, 0);
        return (turn(1, 0)[0] === 0 ? y : x) + 0;
      };
      const src = turnedPlan(attic(THREE), turn).replace(/dormer (\w+) (\d+) (\d+)/g, (_, side, from, to) => {
        const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
        return `dormer ${side} ${a} (${b})`;
      });
      const scene = sceneOf(src);
      const mesh = buildMesh(scene);
      expect(insideRoof(scene, mesh)).toEqual({});
      expect(checkShells(mesh).ok).toBe(true);
      const plan = roofPlan(scene);
      if (!("lines" in plan)) throw new Error("no roof plan");
      return {
        planes: scene.levels[0]!.roofs[0]!.planes!.map(
          (p) => `${p.dormer} ${[...p.edges].sort()} ${[...p.z].sort()}`,
        ).sort(),
        shells: mesh.nodes.map((n) => `${n.key.replace(/plane-\d/, "plane")} ${highest(n).toFixed(1)}`).sort(),
        lines: plan.lines
          .map((l) => `${l.kind} ${Math.round(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / 100)}`)
          .sort(),
        marks: plan.marks.map((m) => `${m.kind} ${m.z}`).sort(),
      };
    });
    for (const f of facts) expect(f).toEqual(facts[0]);
  });
});

describe("beside a dormer's side", () => {
  const built = (body: string) => buildMesh(sceneOf(attic(`${body}\n    ${GABLE}${DORMER}`)));

  it("a door's casing stands to its head and closes over it, the lining too", () => {
    // The jamb is at x 2100, 100 mm inside the dormer: what lies past the cut is under the dormer as well.
    const mesh = built("door id=d on shell at 2550 width 900");
    const inYard = built("door id=d on shell at 4000 width 900");
    for (const part of ["casing", "lining"]) {
      const [n, free] = [nodeOf(mesh, `L1/door:d:${part}`), nodeOf(inYard, `L1/door:d:${part}`)];
      expect(highest(n)).toBe(highest(free));
      expect(n.shells).toHaveLength(free.shells.length);
    }
    expect(highest(nodeOf(mesh, "L1/door:d:casing"))).toBeGreaterThan(2100);
  });

  it("a casing that reaches past the side ends under the main roof there", () => {
    const casing = nodeOf(built("door id=d on shell at 2460 width 900"), "L1/door:d:casing");
    expect(highest(casing, (x) => x < 2000)).toBeLessThan(1720);
    expect(highest(casing, (x) => x > 2500)).toBe(2100);
  });

  it("a window keeps the head of its reveal, and a horn left out names the roof, not a slab that is not there", () => {
    const low = built("window id=w on shell at 4000 width 3900 sill 1000 head 2100");
    expect(nodeOf(low, "L1/window:w:reveal").shells).toHaveLength(3);
    expect(rows(low, "window-sill-horn-omitted")).toEqual([]);
    const high = built("window id=w on shell at 4000 width 3900 sill 1600 head 2100");
    expect(rows(high, "window-sill-horn-omitted").map((a) => a.value)).toEqual([["start:roof", "end:roof"]]);
  });

  it("a side that ends on the line of a wing's eaves is closed over the wing's roof, whichever way it is turned", () => {
    const src = attic(`wall id=wg exterior thickness 300 { (6000,7000) (9000,7000) (9000,10000) (6000,10000) close }
    ${GABLE.replace(" ceiling 1500", "")} dormer down 1000 5350 eaves 3400 pitch 10
    roof overhang 500 wall wg ridge y pitch 40 eaves 2600`);
    for (const [name, turn] of TURNS) {
      const along = (v: number): number => turn(v, 0)[0] + turn(v, 0)[1] + 0;
      const turned = turnedPlan(src, turn).replace(/dormer (\w+) (\d+) (\d+)/, (_, side, from, to) => {
        const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
        return `dormer ${side} ${a} (${b})`;
      });
      const scene = sceneOf(turned);
      const mesh = buildMesh(scene);
      // Between the wing's eaves (2180 at x 5350) and the dormer's underside, in from the wall's inner face at y 6850.
      for (const y of [6620, 6700, 6840]) {
        const [px, py] = turn(5340, y);
        const boards = nodeOf(mesh, "L1/roof:roof_1:cheek").shells;
        expect(
          boards.some((s) => inside(s, [px * 1000, 2_800_000, py * 1000])),
          `${name}, y ${y}`,
        ).toBe(true);
      }
      expect(rows(mesh, "roof-cheek-board-default").map((a) => a.value)).toEqual([{ thickness_mm: 25 }]);
      expect(insideRoof(scene, mesh)).toEqual({});
      expect(checkShells(mesh).ok).toBe(true);
    }
  });

  it.each([
    ["deep eaves", 5350, 500, false],
    ["eaves of 400 mm", 5450, 400, false],
    ["eaves of 10 mm", 5840, 10, false],
    ["a wing at either side", 5350, 500, true],
  ])("no wall shows in the board on that line, whichever way it is turned: %s (card RM9.608)", (_, to, eaves, both) => {
    const from = both ? 9000 - to : 1000;
    const other = `wall id=wh exterior thickness 300 { (0,7000) (3000,7000) (3000,10000) (0,10000) close }
    roof overhang ${eaves} wall wh ridge y pitch 40 eaves 2600`;
    const src = attic(`wall id=wg exterior thickness 300 { (6000,7000) (9000,7000) (9000,10000) (6000,10000) close }
    ${GABLE.replace(" ceiling 1500", "")} dormer down ${from} ${to} eaves 3400 pitch 10
    roof overhang ${eaves} wall wg ridge y pitch 40 eaves 2600
    ${both ? other : ""}`);
    for (const [name, turn] of TURNS) {
      const along = (v: number): number => turn(v, 0)[0] + turn(v, 0)[1] + 0;
      const turned = turnedPlan(src, turn).replace(/dormer (\w+) (\d+) (\d+)/, (_all, side, u, v) => {
        const [a, b] = [along(Number(u)), along(Number(v))].sort((m, n) => m - n);
        return `dormer ${side} ${a} (${b})`;
      });
      const scene = sceneOf(turned);
      // Here the wing's plane is the lower one, and each strip names the roof whose plane goes on over the wall.
      const lv = scene.levels[0]!;
      const plans = lv.walls.map((w) => ({ id: w.id, plan: w.body, thickness: w.thickness, cuts: [] }));
      const strips = [...behindBoards(lv.roofs, plans, new SlabCuts()).values()].flat().filter((s) => s.dormer);
      expect(strips.filter((s) => s.roof !== lv.roofs[0]).length, name).toBe(both ? 2 : 1);
      for (const { roof, ring, under } of strips) {
        const mid = [0, 1].map((k) => ring.reduce((n, q) => n + q[k]!, 0) / ring.length) as [number, number];
        const own = roof.planes!.map((q) => heightOf(q.ring, q.z)(mid));
        expect(
          own.map((z) => Math.round(z - 150_000)),
          name,
        ).toContain(Math.round(under(mid)));
      }
      const mesh = buildMesh(scene);
      expect(checkShells(mesh).ok).toBe(true);
      const seen = (x: number, y: number, z: number): string => {
        const [px, py] = turn(x, y);
        const has = (n: MeshNode): boolean => n.shells.some((s) => inside(s, [px * 1000, z * 1000, py * 1000]));
        const wall = mesh.nodes.some((n) => n.kind === "wall" && has(n));
        return `${mesh.nodes.some((n) => n.part === "cheek" && has(n)) ? "board" : ""}${wall ? "wall" : ""}`;
      };
      // Over the wing's underside (2030 to 2442) and under the dormer's (3250 or more), through the main wall's 300 mm.
      for (const y of [6860, 7000, 7140])
        for (const z of [2500, 2800, 3200])
          for (const [side, k] of both
            ? ([
                [to, -1],
                [from, 1],
              ] as const)
            : ([[to, -1]] as const))
            expect(
              [-2, 2, 13, 23, 27, 60].map((d) => seen(side + k * d, y, z)),
              `${name}, ${y}, ${z}`,
            ).toEqual(["", "board", "board", "board", "wall", "wall"]);
    }
  });

  it("no board stands in a chimney's flue, and over a chimney that ends below the roof it goes on", () => {
    // Card RM9.440. The stack stands across the dormer's side at x 2000; the flue is what its walls leave.
    for (const side of ["up", "down"] as const)
      for (const [t, height] of [
        [100, 1900],
        [100, 2350],
        [60, 2400],
        [150, 6000],
      ] as const) {
        const y = (v: number) => (side === "up" ? v : 7000 - v);
        const ring = `(1750,${y(450)}) (2250,${y(450)}) (2250,${y(950)}) (1750,${y(950)})`;
        const mesh = buildMesh(
          sceneOf(
            attic(`wall id=ch partition thickness ${t} height ${height} { ${ring} close }
    ${GABLE}${DORMER.replace("up", side)}`),
          ),
        );
        const boards = nodeOf(mesh, "L1/roof:roof_1:cheek").shells;
        const at = (z: number) =>
          [1990, 2010].some((x) => boards.some((s) => inside(s, [x * 1000, z * 1000 + 3, y(700) * 1000])));
        // The two undersides over (2000, 700) are at 2160 and 2640 mm.
        for (let z = 1700; z < Math.min(height, 2700); z += 20) expect(at(z), `${side}, ${height}, ${z}`).toBe(false);
        if (height < 2600) expect(at(Math.max(height, 2300) + 60), `${side}, ${height}`).toBe(true);
        expect(checkShells(mesh).ok).toBe(true);
      }
  });

  it("a side on a wing's eaves line is closed up to the wing's roof where that is the higher", () => {
    // Card RM9.440. The two undersides cross on the way in for the first and the last.
    for (const t of [200, 300, 400])
      for (const [eaves, pitch, wing, slope] of [
        [2100, 10, 3000, 40],
        [2100, 10, 2600, 30],
        [2600, 30, 2900, 10],
      ] as const)
        for (const [name, turn] of TURNS) {
          const along = (v: number): number => turn(v, 0)[0] + turn(v, 0)[1] + 0;
          const side = 5500 - t / 2;
          const src = turnedPlan(
            attic(`wall id=wg exterior thickness ${t} { (6000,7000) (9000,7000) (9000,10000) (6000,10000) close }
    ${GABLE.replace(" ceiling 1500", "")} dormer down 1000 ${side} eaves ${eaves} pitch ${pitch}
    roof overhang 500 wall wg ridge y pitch ${slope} eaves ${wing}`).replace("thickness 300", `thickness ${t}`),
            turn,
          ).replace(/dormer (\w+) (\d+) (\d+)/, (_, way, from, to) => {
            const [a, b] = [along(Number(from)), along(Number(to))].sort((m, n) => m - n);
            return `dormer ${way} ${a} (${b})`;
          });
          const scene = sceneOf(src);
          const mesh = buildMesh(scene);
          const planes = scene.levels[0]!.roofs.flatMap((r) => r.planes ?? []);
          const under = (x: number, y: number): number => {
            const q = turn(x, y).map((v) => v * 1000) as [number, number];
            return (
              Math.max(...planes.filter((p) => where(q, p.ring) === true).map((p) => heightOf(p.ring, p.z)(q))) -
              150_000
            );
          };
          const solids = mesh.nodes.filter((n) => n.kind === "wall" || n.kind === "roof").flatMap((n) => n.shells);
          for (let y = 5500; y < 7000 - t / 2; y += 45) {
            const [lo, hi] = [under(side - 1, y), under(side + 1, y)].sort((a, b) => a - b) as [number, number];
            if (!(hi - lo > 30_000)) continue;
            for (const f of [0.1, 0.5, 0.9])
              expect(
                [side - 10, side + 10].some((x) => {
                  const [px, py] = turn(x, y);
                  return solids.some((s) => inside(s, [px * 1000, lo + (hi - lo) * f, py * 1000]));
                }),
                `${name}, ${t} thick, eaves ${eaves} and ${wing}, y ${y}, ${f}`,
              ).toBe(true);
          }
          expect(rows(mesh, "roof-cheek-board-default").map((a) => a.value)).toEqual([{ thickness_mm: 25 }]);
          expect(checkShells(mesh).ok).toBe(true);
        }
  }, 30_000);
});

describe("the roof plan", () => {
  it("draws the dormer's lines once each, and each eaves height on its own roof", () => {
    const plan = roofPlan(sceneOf(attic(`${GABLE}${DORMER}`)));
    if (!("lines" in plan)) throw new Error("no roof plan");
    const mm = (p: readonly number[]) => p.map((v) => Math.round((v as number) / 1000)).join();
    const drawn = plan.lines.map((l) => `${l.kind} ${[mm(l.a), mm(l.b)].sort().join(" ")}`);
    expect(new Set(drawn).size).toBe(drawn.length);
    expect(drawn.filter((l) => l.startsWith("valley"))).toEqual(["valley 2000,1178 6000,1178"]);
    expect(drawn.filter((l) => /verge .*(2000|6000),/.test(l)).sort()).toEqual([
      "verge 2000,-650 2000,1178",
      "verge 6000,-650 6000,1178",
    ]);
    const eaves = plan.marks.filter((m) => m.kind === "eaves").map((m) => [m.z, m.at[0] > 2e6 && m.at[0] < 6e6]);
    expect(eaves).toEqual([
      [1_720_000, false], // the middle of its line is under the dormer
      [1_720_000, true],
      [2_600_000, true],
    ]);
    expect(plan.faces.map((f) => f.pitch)).toEqual([40, 40, 10]);
  });

  it("no longer lists dormers as left out where it draws them", () => {
    const listed = (src: string) => {
      const sheet = drawRoofPlan(src, { world: WORLD });
      return JSON.stringify(sheet).includes('"dormers"');
    };
    expect(listed(attic(`${GABLE}${DORMER}`))).toBe(false);
    expect(listed(attic(GABLE))).toBe(true);
  });
});

describe("where no dormer is built", () => {
  const bare = buildMesh(sceneOf(attic(GABLE)));
  const src = attic(`${GABLE}${DORMER}`);

  it("a core that does not give the planes leaves the roof as declared, and the ledger says so", () => {
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const scene = buildScene3D(r.storeys, { coreVersion: r.scene.meta.tool.archlang });
    const mesh = buildMesh(scene);
    expect(rows(mesh, "roof-dormer-not-drawn")).toMatchObject([
      { kind: "roof", id: "roof_1", value: { omitted: 1, reason: "the core gives no planes for them" } },
    ]);
    expect(mesh.nodes.filter((n) => n.kind === "roof")).toEqual(bare.nodes.filter((n) => n.kind === "roof"));
  });

  it("past the budget a roof's dormers are left out together, main roof whole, and the count stops in time", () => {
    const many = Array.from(
      { length: 60 },
      (_, i) => ` dormer up ${100 + i * 140} ${200 + i * 140} eaves 2600 pitch 10`,
    );
    const walls = Array.from(
      { length: 20 },
      (_, i) => `wall id=p${i} partition thickness 100 { (${600 + i * 400},150) (${600 + i * 400},6000) }`,
    );
    const of = (dormers: string) => sceneOf(attic(`${walls.join("\n")}\n${GABLE}${dormers}`));
    const [scene, plain] = [of(many.join("")), of("")];
    const mesh = buildMesh(scene);
    expect(rows(mesh, "roof-dormer-not-drawn")).toMatchObject([
      { value: { omitted: 60, reason: "exceeds the geometry budget" } },
    ]);
    expect(rows(mesh, "roof-dormer-from-planes")).toEqual([]);
    expect(scene.levels[0]!.roofs[0]!.planes).toEqual(plain.levels[0]!.roofs[0]!.planes);
    expect(mesh.nodes).toEqual(buildMesh(plain).nodes);
  });

  it("an opening beside a dormer is counted with it, as far as its trim reaches", () => {
    // Card RM9.440: the cut ends `gap` mm short of the dormer's side at x 2000, and its casing up to 110 mm past that.
    const work = (gap: number) => {
      const level = sceneOf(attic(`${GABLE}${DORMER}\n door id=d on shell at ${1550 - gap} width 900`)).levels[0]!;
      return dormerWork(level.roofs[0]!, [level]);
    };
    expect(work(50)).toBe(work(-100));
    expect(work(100)).toBe(work(-100));
    expect(work(150)).toBeLessThan(work(-100));
  });

  it("walls marked demolished are counted, and so is a storey the roof rises past without being carried onto it", () => {
    const level = sceneOf(src).levels[0]!;
    const roof = level.roofs[0]!;
    const once = dormerWork(roof, [level]);
    expect(dormerWork(roof, [{ ...level, demolished: level.walls }])).toBeGreaterThan(once);
    expect(dormerWork(roof, [level], [level])).toBeGreaterThan(once);
    // 500 of them along a front with 20 dormers, each cut by every dormer.
    const gone = Array.from(
      { length: 500 },
      (_, i) => `wall id=x${i} partition thickness 5 status demolish { (500,${300 + i * 12}) (59500,${300 + i * 12}) }`,
    );
    const row = Array.from(
      { length: 20 },
      (_, i) => ` dormer up ${2000 + i * 2800} ${3000 + i * 2800} eaves 2600 pitch 10`,
    );
    const long = (walls: string[]) =>
      sceneOf(attic(`${walls.join("\n")}\n${GABLE}${row.join("")}`).replaceAll("9000", "60000")).levels[0]!.roofs[0]!;
    expect(long([]).planes!.filter((p) => p.dormer)).toHaveLength(20);
    expect(long(gone).planes!.filter((p) => p.dormer)).toHaveLength(0);
  }, 30_000);

  it("each storey a roof reaches is counted as carried onto or as past", () => {
    const refusal = vi.spyOn(DormerAllowance.prototype, "refusal");
    try {
      const upper = `level 2 "Attic" { wall id=t exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=a at (0,0) size 9000x7000 }`;
      const low = `${GABLE.replace("1720 ceiling 1500", "1000 ceiling 800")} dormer up 2000 6000 eaves 1700 pitch 10 ceiling 1500`;
      sceneOf(attic(low, "", upper));
      // This one's dormer rises through the floor above, and the core carries both roofs there.
      sceneOf(attic(`${GABLE}${DORMER}`, "", upper));
      expect(refusal.mock.calls.map(([, , , over, past]) => [over, past].map((ls) => ls!.map((l) => l.level)))).toEqual(
        [
          [[2], []],
          [[2], []],
        ],
      );
    } finally {
      refusal.mockRestore();
    }
  });

  it("all the roofs of a building share one budget, and reading the planes is paid from it too", () => {
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const level = r.scene.levels[0]!;
    const once = dormerWork(level.roofs[0]!, [level]);
    expect(once).toBeGreaterThan(0);
    expect(once).toBeLessThan(MAX_DORMER_WORK / 1000);
    const declared = r.storeys[0]!.ir.elements.find((e) => e.kind === "roof") as RRoof;
    const allowance = new DormerAllowance(() => []);
    const wide: RRoof = { ...declared, dormers: Array.from({ length: 500 }, () => declared.dormers![0]!) };
    // 500 dormers cost 80 M reads to tell apart: two such roofs fit, a third does not.
    expect([1, 2, 3].map(() => allowance.surfaces(wide) !== undefined)).toEqual([true, true, false]);
    expect(allowance.refusal(wide, level.roofs[0]!, level, [])).toBe("exceeds the geometry budget");
  });
});

/** Issue #2067's plan of an attic above a dormer (card RM9.463), as posted. */
describe("an attic whose floor a dormer rises through", () => {
  const SOURCE = readFileSync(new URL("./fixtures/roofs/dormer-attic.arch", import.meta.url), "utf8");
  /** The wall's top over the page's `y`, both ends of the building's gable at x 0. */
  const top = (mesh: Mesh3D, key: string, y: number): number =>
    highest(nodeOf(mesh, key), (_, v) => Math.abs(v - y) < 0.5);

  it("the gables end at the main roof's underside, with no flat roof over them", async () => {
    const scene = sceneOf(SOURCE);
    const mesh = buildMesh(scene);
    await expectSound(scene, mesh);
    const bare = buildMesh(sceneOf(SOURCE.replace(/ dormer up.*/, "")));
    for (const key of ["L2/wall:west", "L2/wall:east"]) {
      // The ridge, 3650 in from the outer face, less the build-up.
      expect(highest(nodeOf(mesh, key))).toBeCloseTo(1720 + tan(40) * 3650 - 150, 1);
      expect(nodeOf(mesh, key)).toEqual(nodeOf(bare, key));
    }
    expect(mesh.nodes.filter((n) => n.key.startsWith("L2/roof"))).toEqual([]);
    expect(rows(mesh, "roof-over-storey-above")).toHaveLength(1);
  });

  const upper = (walls: string) => `level 2 "Attic" height 1900 {
    room id=a at (0,0) size 9000x7000
    ${walls}
  }`;
  const wall = (id: string, x: number) => `wall id=${id} partition thickness 100 { (${x},0) (${x},7000) }`;

  it("a wall under the dormer ends at the dormer's roof there, one beside it at the main roof", async () => {
    const roof = GABLE.replace(" ceiling 1500", "");
    const scene = sceneOf(
      attic(`${roof} dormer up 2000 6000 eaves 2800 pitch 5`, "", upper(`${wall("in", 4000)}\n${wall("by", 1000)}`)),
    );
    const mesh = buildMesh(scene);
    await expectSound(scene, mesh);
    for (const key of ["L2/wall:in", "L2/wall:by"]) expect(highest(nodeOf(mesh, key))).toBeCloseTo(4632.7, 0);
    // Where the two roofs meet, 1436.9 in from the outer face, both walls are as high as at the back.
    expect(top(mesh, "L2/wall:in", 1286.914)).toBeCloseTo(1720 + tan(40) * 1436.914 - 150, 0);
    const low = (key: string, front: boolean) =>
      nodeOf(mesh, key).shells.flatMap(({ positions: p }) =>
        Array.from({ length: p.length / 3 }, (_, i) => (p[3 * i + 2] as number) / 1000).filter(
          (y) => y < 3500 === front,
        ),
      );
    // The dormer's underside, 2650 at the outer face, is 63 over the floor at the wall's centreline: the wall stands to its end,
    // half its thickness past that.
    expect(Math.min(...low("L2/wall:in", true))).toBeCloseTo(-50, 0);
    // The main roof's underside meets the floor (2600 - 1570) / tan 40° in from the outer face.
    expect(Math.min(...low("L2/wall:by", true))).toBeCloseTo(1030 / tan(40) - 150, 0);
    expect(Math.max(...low("L2/wall:in", false))).toBeCloseTo(7150 - 1030 / tan(40), 0);
  });

  it("agrees with the same house drawn by hand as `roof polygon`s, to the millimetre they are rounded to", () => {
    // The outlines run out 500 past the outer face: 1720 - tan 40° · 500 and 2800 - tan 5° · 500 up.
    const hand = SOURCE.replace(
      /roof overhang.*/,
      `roof polygon (-650,-650) (2000,-650) (2000,1287) (6000,1287) (6000,-650) (9650,-650) (9650,7650) (-650,7650) edges eave verge verge verge eave verge eave verge pitch 40 eaves 1300
    roof polygon (2000,-650) (6000,-650) (6000,1287) (2000,1287) edges eave verge verge verge pitch 5 eaves 2756`,
    );
    const [ours, theirs] = [SOURCE, hand].map((src) => buildMesh(sceneOf(src)));
    for (const key of ["L2/wall:west", "L2/wall:east"])
      for (const [y0, y1] of [
        [1300, 1400],
        [5600, 5700],
        [0, 7000],
      ] as const) {
        const at = (m: Mesh3D) => highest(nodeOf(m, key), (_, y) => y >= y0 && y <= y1);
        expect(Math.abs(at(ours!) - at(theirs!))).toBeLessThan(2);
      }
  });
});

describe("a dormer that ends under a wing's roof (card RM9.461)", () => {
  it("leaves the reported plan's door its height, and its valleys are the core's", async () => {
    const scene = sceneOf(dormerAtWing());
    const mesh = buildMesh(scene);
    await expectSound(scene, mesh);
    // The main plane read alone cut the door between the rooms to 1570.
    expect(highest(nodeOf(mesh, "L1/door:d3:casing"))).toBeGreaterThan(2100);
    const at = rows(mesh, "roof-valley-from-planes").map((a) => (a.value as { line_um: number[][] }).line_um);
    expect(at).toHaveLength(3);
    // The wing's ridge, 2800 + 2150 tan 22° up, ends where the main plane is as high.
    expect(at[0]![1]).toEqual([7_000_000, Math.round(1000 * (3850 + (1080 + 2150 * tan(22)) / tan(40)))]);
  });

  it.each(Object.entries(DORMER_CASES))(
    "%s: closed, and no wall stands in a roof, whichever way it is turned",
    (_, c) => {
      const area = (p: { ring: number[][] }): number =>
        Math.abs(
          p.ring.reduce((sum, [x, y], i) => {
            const [u, v] = p.ring[(i + 1) % p.ring.length] as number[];
            return sum + (x as number) * (v as number) - (u as number) * (y as number);
          }, 0),
        ) / 2e12;
      // The roof's own outline from above: the main one with each wing's part before it.
      const want = ((c.width + 1100) * 8100 + c.wings.reduce((n, w) => n + (w.x[1] - w.x[0] + 700) * 3800, 0)) / 1e6;
      for (const [name, turn] of TURNS) {
        const scene = sceneOf(turnDormers(turnedPlan(dormerCase(c), turn), turn));
        const mesh = buildMesh(scene);
        expect(insideRoof(scene, mesh), name).toEqual({});
        expect(checkShells(mesh).ok, name).toBe(true);
        const all = scene.levels[0]!.roofs.flatMap((r) => r.planes!);
        expect(
          all.reduce((n, p) => n + area(p), 0),
          name,
        ).toBeCloseTo(want, 3);
        expect(rows(mesh, "roof-dormer-not-drawn"), name).toEqual([]);
      }
    },
    30_000,
  );

  it("a dormer the wing's roof hides whole is not reported as left out, nor as built", () => {
    const hidden = dormerCase({
      ...DORMER_CASES["a narrow dormer inside a wing"]!,
      dormer: { from: 4200, to: 5400, eaves: 2500, pitch: 5 },
    });
    const [mesh, plain] = [hidden, hidden.replace(/ dormer up .*/, "")].map((s) => buildMesh(sceneOf(s))) as [
      Mesh3D,
      Mesh3D,
    ];
    expect(rows(mesh, "roof-dormer-not-drawn")).toEqual([]);
    expect(rows(mesh, "roof-dormer-from-planes")).toEqual([]);
    expect(rows(mesh, "roof-valley-from-planes")).toEqual(rows(plain, "roof-valley-from-planes"));
    expect(mesh.nodes).toEqual(plain.nodes);
  });

  it("where the main roof's dormers are past the budget, a wing written after it keeps its own", () => {
    const many = Array.from(
      { length: 60 },
      (_, i) => ` dormer up ${100 + i * 140} ${200 + i * 140} eaves 2800 pitch 5`,
    );
    // Each crosses under every dormer.
    const walls = [4600, 4900, 5200].map((y) => `wall id=p${y} partition thickness 100 { (150,${y}) (8850,${y}) }`);
    const mesh = buildMesh(
      sceneOf(`plan "Order" {
  units mm
  level 1 "Upper" height 2600 {
    wall id=main exterior thickness 300 { (0,4000) (9000,4000) (9000,11000) (0,11000) close }
    wall id=wing exterior thickness 300 { (3000,0) (7000,0) (7000,4000) (3000,4000) close }
    ${walls.join("\n    ")}
    room id=r polygon (3000,0) (7000,0) (7000,4000) (3000,4000)
    roof overhang 400 wall main ridge x pitch 40 eaves 1720${many.join("")}
    roof overhang 200 wall wing ridge y pitch 22 eaves 2800 dormer left 500 2500 eaves 3100 pitch 5
  }
}`),
    );
    expect(rows(mesh, "roof-dormer-not-drawn")).toMatchObject([
      { id: "roof_1", value: { omitted: 60, reason: "exceeds the geometry budget" } },
    ]);
    expect(rows(mesh, "roof-dormer-from-planes")).toMatchObject([{ id: "roof_2", field: "dormer_1" }]);
    expect(rows(mesh, "roof-valley-from-planes")).toEqual([]);
  }, 30_000);

  it("with an attic above whose floor the dormer rises through too, every wall ends under a roof", async () => {
    const mesh = buildMesh(
      sceneOf(
        dormerAtWing().replace(
          /\}\n$/,
          `  level 2 "Attic" height 1900 {
    room id=a at (0,4000) size 9000x7000
    wall id=in partition thickness 100 { (3000,4000) (3000,11000) }
  }
}
`,
        ),
      ),
    );
    expect(rows(mesh, "roof-valley-from-planes")).toHaveLength(3);
    // The ridge, 3650 in from the outer face, less the build-up; and at the front the wall stands under the dormer.
    const wall = nodeOf(mesh, "L2/wall:in");
    expect(highest(wall)).toBeCloseTo(1720 + tan(40) * 3650 - 150, 0);
    // 2800 at the outer face and 5° up, 950 in, less the build-up over the slope, is over the floor there.
    expect(highest(wall, (_, y) => y < 4100)).toBeGreaterThan(2600);
    expect(checkShells(mesh).ok).toBe(true);
  });

  it("where the dormers are left out, both roofs are built as declared and no valley is claimed", () => {
    const r = adaptPlan(dormerAtWing(), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const valleys = r.storeys.map((s) => roofValleys(s.ir));
    const mesh = buildMesh(buildScene3D(r.storeys, { coreVersion: r.scene.meta.tool.archlang, valleys }));
    expect(rows(mesh, "roof-dormer-not-drawn")).toHaveLength(1);
    expect(rows(mesh, "roof-valley-from-planes")).toEqual([]);
    const plain = adaptPlan(dormerAtWing().replace(/ dormer up 1000 4850 eaves 2800 pitch 5 ceiling 2400/, ""), {
      world: WORLD,
    });
    if (!plain.ok) throw new Error(plain.refusal.code);
    const bare = buildMesh(buildScene3D(plain.storeys, { coreVersion: r.scene.meta.tool.archlang }));
    expect(mesh.nodes.filter((n) => n.kind === "roof")).toEqual(bare.nodes.filter((n) => n.kind === "roof"));
  });
});
