/**
 * A roof over two storeys in 3D (card RM9.77's cross-storey part, issue #1731, ruling RM-D291). A gable
 * declared on the upper floor rises past the attic's floor, so the core carries it onto the attic
 * (`carriedRoofs`, card RM9.199) and the Scene3D says so (`Level.carried`); the 3D package works out no
 * plane of its own. The attic's walls follow the roof's underside by the rule a storey's own roof sets, a
 * wall with a written `height` stands through it, and the attic gets no flat roof of its own. Expected
 * heights are worked out here from the plan's own numbers (pitch, eaves, wall faces, storey height), never
 * read back from the mesh. The older core is `roof-storeys-older-core.test.ts`.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { carriedRoofs, describe as describePlan } from "@chanmeng666/archlang";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import {
  adaptPlan,
  buildMesh,
  buildScene3D,
  drawView,
  type Mesh3D,
  type MeshNode,
  type Scene3D,
  validateScene3D,
} from "../src/index.js";
import { collectMesh, roofsOver } from "../src/mesh/build.js";
import { where } from "../src/mesh/extrude.js";
import { checkNaming, checkShells, openEdges, readGlbNodes, signedVolume, writeGlb } from "../src/node.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";
import { orientations } from "./attic-plans.js";
import { boundaries, boundaryPlans, outlined, outlinedAttic, outlines, wrapped } from "./outline-plans.js";
import { PIN_GENERATOR, PIN_TOOL } from "./pins.js";

/** The path of a view with too many sloping parts to draw its pitched roofs (card RM9.452), taken where `on`. */
const fallback = vi.hoisted(() => ({ on: false, plain: false }));
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    withRoofs: (...a: Parameters<typeof real.withRoofs>) => (fallback.on ? undefined : real.withRoofs(...a)),
    withDetails: (...a: Parameters<typeof real.withDetails>) => (fallback.plain ? undefined : real.withDetails(...a)),
  };
});
afterEach(() => {
  fallback.on = false;
  fallback.plain = false;
});

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const roofed = (name: string): string => readFileSync(join(DIR, `${name}.arch`), "utf8");
/** Issue #1731's two-storey example, as posted. */
const ATTIC = roofed("gable-attic");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return { scene: r.scene, warnings: r.warnings, mesh: buildMesh(r.scene) };
}
const nodeOf = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key}`);
  return n;
};
/** A node's points as [plan x, plan y, z over `floor`] in mm. */
const pointsOf = (n: MeshNode, floor: number): number[][] =>
  n.shells.flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i) => [
      (s.positions[3 * i] as number) / 1000,
      (s.positions[3 * i + 2] as number) / 1000,
      (s.positions[3 * i + 1] as number) / 1000 - floor,
    ]),
  );
const span = (n: MeshNode, floor: number): [number, number] => {
  const zs = pointsOf(n, floor).map((p) => p[2] as number);
  return [Math.min(...zs), Math.max(...zs)];
};
/** A wall's top over `floor` on its outer face at plan x `x`: each corner's plan y and the highest z there. */
const topsOn = (n: MeshNode, floor: number, x: number): Array<[number, number]> => {
  const face = pointsOf(n, floor).filter((p) => p[0] === x);
  const ys = [...new Set(face.map((p) => p[1] as number))].sort((a, b) => a - b);
  return ys.map((y) => [y, Math.max(...face.filter((p) => p[1] === y).map((p) => p[2] as number))]);
};
const rules = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);
const elevationOf = (scene: Scene3D, level: number): number =>
  (scene.levels.find((l) => l.level === level)?.elevation ?? Number.NaN) / 1000;

// The plan's numbers: the upper floor's 400 mm ring on centrelines (0,0)…(9000,7000), its gable `ridge x pitch
// 37 eaves 1250` (the eaves height at the wall's outer face, y −200 and 7200), the attic floor 2570 mm above
// it. Under the 150 mm build-up the roof's underside over the attic floor, at y on the north slope:
const PITCH = tan(37);
const BUILDUP = 150;
const DROP = 2570;
const under = (y: number): number => 1250 + (y + 200) * PITCH - BUILDUP - DROP;
/** The ridge line, halfway between the outer faces; and where the underside meets the attic floor. */
const RIDGE_Y = 3500;
const ZERO_Y = (BUILDUP + DROP - 1250) / PITCH - 200;

describe("issue #1731: a gable on the upper floor is the attic's roof too", () => {
  const { scene, mesh, warnings } = built(ATTIC);
  const attic = (scene.levels[1]?.elevation ?? Number.NaN) / 1000;

  it("the Scene3D names the upper floor's gable on the attic, as the core carries it", () => {
    expect(scene.levels.map((l) => l.level)).toEqual([2, 3]);
    expect(scene.levels[0]).not.toHaveProperty("carried");
    // Lowered by the attic's elevation over the upper floor's (2570, the storey height; `slab` is not in it),
    // over the ring's centreline box.
    expect(scene.levels[1]?.carried).toEqual([
      { level: 2, roof: 0, drop: 2_570_000, box: [0, 0, 9_000_000, 7_000_000] },
    ]);
    expect(scene.levels[0]?.roofs[0]?.form).toBe("gable");
    expect(attic).toBe(DROP);
  });

  it("takes the attic's gable walls up the slope: nothing at the eaves side, the ridge's underside at the peak", () => {
    expect(under(RIDGE_Y)).toBeCloseTo(1318.15, 2);
    expect(ZERO_Y).toBeCloseTo(1750.76, 2);
    for (const [id, x] of [
      ["gw", -200],
      ["ge", 9200],
    ] as const) {
      const n = nodeOf(mesh, `L3/wall:${id}`);
      const face = pointsOf(n, attic).filter((p) => p[0] === x);
      const top = (y: number): number => Math.max(...face.filter((p) => p[1] === y).map((p) => p[2] as number));
      expect(span(n, attic)[1], id).toBeCloseTo(under(RIDGE_Y), 2);
      expect(top(RIDGE_Y), id).toBeCloseTo(under(RIDGE_Y), 2);
      // The wall is written from y 1552 to 5448; where the underside is below the floor nothing of it stands.
      const ys = face.map((p) => p[1] as number);
      expect(Math.min(...ys), id).toBeCloseTo(ZERO_Y, 2);
      expect(Math.max(...ys), id).toBeCloseTo(7000 - ZERO_Y, 2);
      expect(top(Math.min(...ys)), id).toBe(0);
    }
    // The attic window's jamb, 300 mm off the ridge: the wall is still over its 900 mm head.
    expect(
      Math.max(
        ...pointsOf(nodeOf(mesh, "L3/wall:gw"), attic)
          .filter((p) => p[1] === 3200)
          .map((p) => p[2] as number),
      ),
    ).toBeCloseTo(under(3200), 2);
    expect(rules(mesh, "top-follows-roof").filter((a) => a.field === "top_mm(L3)")).toEqual([
      {
        kind: "wall",
        id: "gw",
        field: "top_mm(L3)",
        value: { low: 0, high: 1318.15 },
        provenance: "derived",
        rule: "top-follows-roof",
      },
      {
        kind: "wall",
        id: "ge",
        field: "top_mm(L3)",
        value: { low: 0, high: 1318.15 },
        provenance: "derived",
        rule: "top-follows-roof",
      },
    ]);
  });

  it("stands the chimney through the roof at its written 2.10 m, ledgered and with no warning (RM-D291)", () => {
    expect(span(nodeOf(mesh, "L3/wall:ch3"), attic)).toEqual([0, 2100]);
    // The roof's underside is lowest over the chimney's south outer face, y 4800 + 60.
    const low = 1250 + (7200 - 4860) * PITCH - BUILDUP - DROP;
    const [row, ...more] = rules(mesh, "wall-through-roof");
    expect(more).toEqual([]);
    expect(row).toMatchObject({ kind: "wall", id: "ch3", field: "top_mm(L3)", provenance: "authored" });
    const value = row?.value as { top: number; roof_underside_low: number } | undefined;
    expect(value?.top).toBe(2100);
    expect(value?.roof_underside_low).toBeCloseTo(low, 2);
    expect(warnings).toEqual([]);
  });

  it("builds the roof once, on the upper floor, and no second, flat roof on the attic", () => {
    expect(
      mesh.nodes
        .filter((n) => n.kind === "roof")
        .map((n) => [n.key, n.hidden])
        .sort(),
    ).toEqual([
      ["L2/roof:roof_1:fascia", true],
      ["L2/roof:roof_1:plane-0", true],
      ["L2/roof:roof_1:plane-1", true],
      ["L2/roof:roof_1:verge", true],
    ]);
    expect(rules(mesh, "roof-default-footprint")).toEqual([]);
    expect(rules(mesh, "roof-flat-150")).toEqual([]);
  });

  it("ledgers the roof as read over the attic, and no longer as not read", () => {
    expect(rules(mesh, "roof-over-storey-above")).toEqual([
      {
        kind: "roof",
        id: "roof_1",
        field: "over(L3)",
        value: { level: 2, drop_mm: 2570, box_mm: [0, 0, 9000, 7000] },
        provenance: "derived",
        rule: "roof-over-storey-above",
      },
    ]);
    expect(rules(mesh, "roof-over-storey-above-not-read")).toEqual([]);
  });

  it("cuts the attic's slab and finish where the roof's top is below them, and says how much (RM9.380)", () => {
    // The slab is laid on the attic's whole footprint, y 1352…5648 at the gables' outer ends, where the roof's
    // top is below the attic floor: 1250 + (1352 + 200) tan 37° − 2570 = −150.48 mm. The slab ends where the roof
    // is 75 mm over it, in the middle of its thickness, at y 1651.23; the finish, 5 mm higher, at y 1657.86.
    expect(1250 + (1352 + 200) * PITCH - DROP).toBeCloseTo(-150.48, 2);
    const [slabEnd, floorEnd] = [1395 / PITCH - 200, 1400 / PITCH - 200];
    expect([slabEnd, floorEnd].map((v) => v.toFixed(2))).toEqual(["1651.23", "1657.86"]);
    // The four wall ends, 400 wide from y 1352, and the room between them, 8600 wide from y 1552.
    const area = 4 * 400 * (slabEnd - 1352) + 2 * 8600 * (slabEnd - 1552);
    const finish = 2 * 9000 * (floorEnd - 1552);
    const [slab, ...more] = rules(mesh, "slab-cut-under-carried-roof");
    expect(more).toEqual([]);
    expect(slab).toMatchObject({ kind: "slab", id: "slab", field: "cut(L3)", provenance: "derived" });
    expect(slab?.value).toMatchObject({ roofs: "L2/roof_1" });
    const cut = (a: typeof slab) => (a?.value as { area_mm2: number } | undefined)?.area_mm2 ?? Number.NaN;
    // Within half a micrometre, the mesh's grid, along each 9 m cut.
    expect(Math.abs(cut(slab) - area)).toBeLessThan(20);
    const [floor, ...rest] = rules(mesh, "floor-cut-under-carried-roof");
    expect(rest).toEqual([]);
    expect(floor).toMatchObject({ kind: "floor", id: "attic", field: "cut(L3)" });
    expect(Math.abs(cut(floor) - finish)).toBeLessThan(20);
    expect(rules(mesh, "slab-not-cut-under-carried-roof")).toEqual([]);
  });

  it("every solid is closed, outward and whole micrometres; the GLB names every node", async () => {
    for (const n of mesh.nodes)
      for (const s of n.shells) {
        expect(openEdges(s), n.key).toBe(0);
        expect(signedVolume(s), n.key).toBeGreaterThan(0);
        expect(s.positions.every(Number.isInteger), n.key).toBe(true);
      }
    const { levels, nodes } = await readGlbNodes(await writeGlb(mesh));
    expect(checkNaming(nodes, levels, mesh).failures).toEqual([]);
    expect(nodes.length).toBe(mesh.nodes.length);
  }, 60_000);
});

describe("a storey above a roof the core does not carry stands as it did", () => {
  it("with the upper floor's height left to its default, the attic keeps its walls and its flat roof", () => {
    // The core carries a roof only across written storey heights (a default is a guess about a real floor).
    const { scene, mesh } = built(
      ATTIC.replace(`level 2 "Upper floor" height 2570 slab 250`, `level 2 "Upper floor" slab 250`),
    );
    expect(scene.levels.some((l) => "carried" in l)).toBe(false);
    const attic = (scene.levels[1]?.elevation ?? Number.NaN) / 1000;
    expect(span(nodeOf(mesh, "L3/wall:gw"), attic)).toEqual([0, 1500]);
    expect(nodeOf(mesh, "L3/roof:roof").hidden).toBe(true);
    expect(rules(mesh, "roof-over-storey-above-not-read").map((a) => [a.id, a.field])).toEqual([
      ["roof_1", "over(L3)"],
    ]);
    expect(rules(mesh, "roof-over-storey-above")).toEqual([]);
  }, 60_000);

  it("an attic that writes a roof with no planes stands up through the roof below, as the core reads it", () => {
    // The core: a storey's own outline roof says that storey stands up through the roof below (`settledOver`,
    // `src/analyze/carried-roof.ts`). So the attic keeps its 1500 mm walls and its own flat slab, the roof below
    // stays not read over it, and nothing of it is cut: the mesh this plan had before the carried roof was read.
    const src = outlinedAttic(ATTIC);
    expect(src).toContain("roof polygon");
    const { scene, mesh } = built(src);
    expect(scene.levels.some((l) => "carried" in l)).toBe(false);
    const attic = elevationOf(scene, 3);
    expect(span(nodeOf(mesh, "L3/wall:gw"), attic)).toEqual([0, 1500]);
    expect(scene.levels[1]?.roofs.map((r) => [r.id, r.form, "planes" in r])).toEqual([["roof_1", "flat", false]]);
    expect(rules(mesh, "roof-over-storey-above-not-read").map((a) => [a.id, a.field])).toEqual([
      ["roof_1", "over(L3)"],
    ]);
    expect(rules(mesh, "roof-over-storey-above")).toEqual([]);
    // Neither cut nor failed to cut: nothing is carried here.
    expect(mesh.assumptions.filter((r) => /-cut-under-carried-roof$/.test(r.rule))).toEqual([]);
    // roof-storeys-older-core.test.ts compares the entire mesh with the older core's.
  }, 60_000);
});

describe("an outline settles whole rooms", () => {
  for (const [orientation, transform] of orientations) {
    const coords = (s: string) =>
      s.replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => "(" + transform(Number(x), Number(y)) + ")");
    const one = outlined(transform, outlines.one);

    it(`${orientation}, an unmeasured round room keeps both gables at storey height`, () => {
      const src = one.replace(/room id=a .* label/, coords("room id=a circle at (2000,3000) radius 1900 label"));
      const { scene, mesh } = built(src);
      expect(scene.levels[1]?.carried).toBeUndefined();
      for (const id of ["tw", "te"]) expect(span(nodeOf(mesh, "L2/wall:" + id), 2400)).toEqual([0, 2000]);
    }, 60_000);

    it(`${orientation}, a missing or exhausted verdict also vetoes a carry after a measured room`, () => {
      const r = adaptPlan(one.replace(/(room id=a .*)\s+(room id=b .*)/, "$2\n      $1"));
      if (!r.ok) throw new Error(r.refusal.message);
      const facts = describePlan(one, { facts: ["headroom"] }).levels?.[1]?.headroom;
      const b = facts?.rooms.find((room) => room.id === "b");
      if (!facts || !b) throw new Error("missing room facts");
      const carried = carriedRoofs(r.storeys.map((s) => s.ir));
      for (const omitted of [
        undefined,
        "budget",
        "out-of-range",
        "curved-wall",
        "overlapping-ceilings",
        "roof-not-carried",
        "no-lining",
      ] as const) {
        const rooms = omitted ? [b, { id: "a", omitted }] : [b];
        const scene = buildScene3D(r.storeys, {
          coreVersion: "unknown",
          carried,
          headroom: [undefined, { ...facts, rooms }],
        });
        expect(scene.levels[1]?.carried, omitted).toBeUndefined();
      }
    }, 60_000);

    const line = coords("roof polygon " + outlines.one);
    const middle = outlined(transform, outlines.one, true)
      .replace(line, "")
      .replace("wall id=fw", line + "\n      wall id=fw")
      .replace(
        "north up",
        "north up\n    section A " +
          coords("(2000,-1000)->(2000,7000) look ") +
          (orientation === "turned" ? "south" : "east"),
      );
    const along = ([x, y]: number[]) =>
      (orientation === "turned" ? y : orientation === "mirrored" ? -Number(x) : x) as number;

    for (const kind of boundaries) {
      it(`${orientation}, ${kind} in both wall directions and declaration orders`, () => {
        for (const plan of boundaryPlans(transform, kind)) {
          const { mesh } = built(plan);
          expect(checkShells(mesh).failures).toEqual([]);
          if (kind === "wide") {
            const roof = nodeOf(mesh, "L3/roof:roof");
            expect(span(roof, 4800)).toEqual([2000, 2150]);
            // The 20.2 × 5.2 m rectangle includes the standing wall caps.
            // Only the clear strip between A and the verge stays under the pitch.
            const areas = roof.shells.map((s) => Math.round(signedVolume(s) / 1e9 / 150));
            const a = 4000 * 5000;
            expect(areas).toEqual([a, 20200 * 5200 - (8400 - 4000) * 4800 - a]);
            for (const y of [600, 5400]) expect(pointsOf(roof, 4800)).toContainEqual([...transform(8400, y), 2150]);
            expect(rules(mesh, "roof-default-cut-unresolved")).toEqual([]);
            continue;
          }

          const wall = nodeOf(mesh, "L2/wall:slit");
          const volume = wall.shells.reduce((v, s) => v + signedVolume(s), 0) / 1e9;
          const pts = pointsOf(wall, 2400);
          const x = kind === "offset" ? 4005 : 4000;
          const change = kind.startsWith("change");
          // The wall runs from y 900 to 5100. At 45°, the ridge rises 3100
          // above the eaves, and the far end is 2100 from the ridge.
          const ridge = 3100 - 150;
          const end = ridge - 2100;
          const opening = kind === "door" ? 800 * 1900 : 0;
          // At the faces the change lies 400 mm before the ridge. The
          // wall must step there even without a bend in the roof.
          const divide = kind === "change at faces" ? 2600 : 3000;
          const rise = 3000 - divide;
          const slope = rise * (ridge - rise / 2) + (2100 * (ridge + end)) / 2;
          const profile = change ? (divide - 900) * 2000 + slope : 4200 * 2000 - opening;
          expect(Math.round(volume)).toBe(200 * profile);
          expect(wall.shells).toHaveLength(change ? 2 : kind === "door" ? 3 : 1);
          expect(rules(mesh, "wall-through-roof").filter((r) => r.id === "slit")).toEqual([]);
          for (const face of [x - 100, x + 100]) {
            expect(pts).toContainEqual([...transform(face, 900), 2000]);
            expect(pts).toContainEqual([...transform(face, 5100), change ? end : 2000]);
            if (change) {
              for (const z of [2000, ridge - rise]) expect(pts).toContainEqual([...transform(face, divide), z]);
            }
          }
        }
      }, 60_000);
    }

    it(`${orientation}, a lower outline leaves a flat roof over A alone, including its outside wall`, () => {
      const { mesh } = built(middle);
      const roof = nodeOf(mesh, "L3/roof:roof");
      expect(span(roof, 4800)).toEqual([2000, 2150]);
      expect(Math.max(...pointsOf(roof, 4800).map(along))).toBe(4000);
      // Room A plus the 200 × 5200 gable, less the 100 × 5000 shared strip, in mm².
      const area = roof.shells.reduce((v, shell) => v + signedVolume(shell), 0) / 1e9 / 150;
      expect(area).toBeCloseTo(4000 * 5000 + 200 * 5200 - 100 * 5000);
      expect(roof.shells).toHaveLength(2);
      for (const shell of roof.shells) expect(openEdges(shell)).toBe(0);
      const view = drawView(middle, { kind: "section" });
      if (!view.ok) throw new Error(view.refusal.message);
      expect(view.notes.some((n) => n.en.includes("flat roof is assumed"))).toBe(true);
      expect(view.assumptions.filter((a) => a.rule === "section-no-roof-written")).toEqual([]);
    }, 60_000);

    it(`${orientation}, without a top-storey default the section names the exposed room`, () => {
      const src =
        middle.slice(0, middle.lastIndexOf("}")) +
        coords('level 4 "Tower" height 2000 { wall id=t exterior thickness 200 { (7000,500) (7000,5500) } } }');
      const view = drawView(src, { kind: "section" });
      if (!view.ok) throw new Error(view.refusal.message);
      expect(
        view.assumptions.filter((a) => a.rule === "section-no-roof-written" && a.field === "roof(L3)"),
      ).toMatchObject([{ value: { none_over: ["a"] } }]);
    }, 60_000);

    it(`${orientation}, a small canopy cannot lower the remote sides of a wrapped wall`, () => {
      const canopy =
        coords("roof polygon (-1000,2000) (500,2000) (500,4000) (-1000,4000) ridge ") +
        (orientation === "turned" ? "x" : "y") +
        " pitch 30";
      const { mesh } = built(wrapped(transform).replace(line, canopy + "\n      " + line));
      const wall = nodeOf(mesh, "L2/wall:tw");
      const pts = pointsOf(wall, 2400);
      // The sheltered half reaches the junction on both faces of both runs.
      for (const y of [400, 600, 5400, 5600]) expect(pts).toContainEqual([...transform(4000, y), 2000]);
      expect(Math.max(...pts.filter((p) => along(p) === 8100).map((p) => Number(p[2])))).toBe(2950);
      for (const shell of wall.shells) expect(openEdges(shell)).toBe(0);
    }, 60_000);

    it(`${orientation}, the partition on the common edge has one flat top in either order`, () => {
      for (const reverse of [false, true]) {
        const run = reverse ? "(4000,5100) (4000,900)" : "(4000,900) (4000,5100)";
        const src = one.replace(/wall id=slit .*/, coords("wall id=slit partition thickness 200 { " + run + " }"));
        const { mesh } = built(reverse ? src.replace(/(room id=a .*)\s+(room id=b .*)/, "$2\n      $1") : src);
        const wall = nodeOf(mesh, "L2/wall:slit");
        expect(wall.shells).toHaveLength(1);
        expect([...new Set(pointsOf(wall, 2400).map((p) => p[2]))].sort()).toEqual([0, 2000]);
        for (const x of [3900, 4100])
          for (const y of [900, 5100]) expect(pointsOf(wall, 2400)).toContainEqual([...transform(x, y), 2000]);
      }
    }, 60_000);

    it(`${orientation}, rooms drawn to the inner faces still own their gables`, () => {
      const src = one
        .replace(/room id=a .* label/, coords("room id=a polygon (100,500) (4000,500) (4000,5500) (100,5500) label"))
        .replace(/room id=b .* label/, coords("room id=b polygon (4000,500) (7900,500) (7900,5500) (4000,5500) label"));
      const { mesh } = built(src);
      expect(span(nodeOf(mesh, "L2/wall:tw"), 2400)).toEqual([0, 2000]);
      expect(span(nodeOf(mesh, "L2/wall:te"), 2400)).toEqual([0, 2950]);
    }, 60_000);

    it.each([
      ["one", ["a"], 2000, 2950],
      ["wall", [], 2950, 2950],
      ["all", ["a", "b"], 2000, 2000],
      ["none", [], 2950, 2950],
    ] as const)(`${orientation}, %s`, (which, settled, west, east) => {
      const src = outlined(transform, outlines[which]);
      const rooms = describePlan(src, { facts: ["headroom"] }).levels?.[1]?.headroom?.rooms;
      expect(rooms?.filter((r) => r.omitted === "roof-outline").map((r) => r.id)).toEqual(settled);
      const { scene, mesh } = built(src);
      // The 45° pitch rises 3100 mm from the outer face to the ridge, less 150 mm of slab.
      expect(span(nodeOf(mesh, "L2/wall:tw"), 2400)).toEqual([0, west]);
      expect(span(nodeOf(mesh, "L2/wall:te"), 2400)).toEqual([0, east]);
      expect(span(nodeOf(mesh, "L2/column:post"), 2400)).toEqual([0, west]);
      // 0.5 mm of the partition laps room A. No upright fin along that edge.
      const partition = nodeOf(mesh, "L2/wall:slit");
      expect(span(partition, 2400)).toEqual([0, east]);
      expect(partition.shells).toHaveLength(1);
      expect(scene.levels[1]?.carried?.[0]?.outlinedRooms).toEqual(which === "one" ? ["a"] : undefined);
      expect(buildMesh(JSON.parse(JSON.stringify(scene)))).toEqual(mesh);
      for (const n of mesh.nodes)
        for (const shell of n.shells) {
          expect(openEdges(shell), n.key).toBe(0);
          expect(signedVolume(shell), n.key).toBeGreaterThan(0);
        }
    });

    for (const faces of [false, true]) {
      const outline = faces
        ? wrapped(transform)
            .replace(
              /room id=a .* label/,
              coords("room id=a polygon (100,600) (4000,600) (4000,5400) (100,5400) label"),
            )
            .replace(
              /room id=b .* label/,
              coords("room id=b polygon (4000,600) (7900,600) (7900,5400) (4000,5400) label"),
            )
        : wrapped(transform);
      const at = faces ? "inner faces" : "centrelines";
      it(`${orientation}, a sill above the carried roof stays on the protected wall at the ${at}`, () => {
        // Even past the high jamb, the 45° roof's top reaches only 500 + 400 + 150 + 40 + 100 = 1190.
        const { mesh } = built(
          outline.replace(/window id=west .*/, "window id=west on tw at 400 width 300 sill 1300 head 1900"),
        );
        expect(span(nodeOf(mesh, "L2/window:west:sill"), 2400)).toEqual([1300, 1330]);
        expect(nodeOf(mesh, "L2/window:west:board").shells).toHaveLength(1);
        expect(mesh.assumptions.filter((a) => a.id === "west" && a.rule.endsWith("-omitted"))).toEqual([]);
      });
      it(`${orientation}, the protected door keeps both casing faces at the ${at}`, () => {
        const { mesh } = built(outline.replace(/window id=west .*/, "door id=west on tw at 600 width 800 head 1900"));
        const casing = nodeOf(mesh, "L2/door:west:casing");
        expect(casing.shells.map((s) => Math.max(...s.positions.filter((_, k) => k % 3 === 1)) / 1000 - 2400)).toEqual([
          1900, 1900, 1970, 1900, 1900, 1970,
        ]);
      });
      if (!faces) continue;

      it(`${orientation}, the outside sill horn survives at a flush inside corner`, () => {
        const { mesh } = built(
          outline.replace(/window id=west .*/, "window id=west on tw at 250 width 300 sill 1300 head 1900"),
        );
        const sill = nodeOf(mesh, "L2/window:west:sill");
        expect(pointsOf(sill, 2400)).toContainEqual([...transform(-140, 560), 1330]);
        expect(pointsOf(sill, 2400)).toContainEqual([...transform(-140, 940), 1330]);
        expect(rules(mesh, "window-sill-horn-omitted").filter((a) => a.id === "west")).toEqual([]);
      });

      for (const partition of [false, true]) {
        const start = partition ? 1000 : 600;
        const wall = partition
          ? outline.replace(
              /room id=a .* label/,
              coords(
                "wall id=return partition thickness 200 { (100,900) (4000,900) }\n" +
                  "      room id=a polygon (100,1000) (4000,1000) (4000,5400) (100,5400) label",
              ),
            )
          : outline;
        it(`${orientation}, casing flush with ${partition ? "a partition" : "an inside corner"} keeps the outside leg and both heads`, () => {
          const { mesh } = built(
            wall.replace(/window id=west .*/, `door id=west on tw at ${start - 100} width 800 head 1900`),
          );
          const casing = nodeOf(mesh, "L2/door:west:casing");
          // The return physically blocks the inside start leg only. The outside leg and both bars stand.
          const tops = casing.shells.map((s) => Math.max(...s.positions.filter((_, k) => k % 3 === 1)) / 1000 - 2400);
          expect(tops.sort((a, b) => a - b)).toEqual([1900, 1900, 1900, 1970, 1970]);
          const points = pointsOf(casing, 2400);
          expect(points).toContainEqual([...transform(-120, start - 70), 1900]);
          expect(points).toContainEqual([...transform(-120, start - 70), 1970]);
          expect(points).toContainEqual([...transform(120, start), 1970]);
          expect(points).not.toContainEqual([...transform(120, start - 70), 1900]);
        });
      }
    }

    it(`${orientation}, a wrapped wall keeps the outline room's gable and window in elevation`, () => {
      const src = wrapped(transform)
        .replace("sill 400", "sill 800")
        .replace(/ {6}(wall id=slit|column id=post).*\n/g, "");
      const { scene, mesh } = built(src);
      const wall = pointsOf(nodeOf(mesh, "L2/wall:tw"), 2400);
      expect(wall).toContainEqual([...transform(-100, 2700), 2000]);
      expect(wall).toContainEqual([...transform(8100, 3000), 2950]);
      const glass = "L2/window:west:glass";
      expect(span(nodeOf(mesh, glass), 2400)).toEqual([800, 1400]);

      const c = collectMesh(scene);
      expect(c.mesh).toEqual(mesh);
      const top = (x: number, y: number) => {
        const p = transform(x * 1000, y * 1000);
        return Math.max(
          ...c.solids
            .filter((s) => s.key === "L2/wall:tw" && where(p, s.rings[0] ?? []) !== false)
            .map((s) => s.z1 / 1000 - 2400),
        );
      };
      // Both faces of the same run change at the room edge. At the outer eave
      // y = 400 the 45° underside stands 500 mm above the floor less 150 mm of slab.
      for (const y of [410, 590, 5410, 5590]) {
        expect(top(3990, y)).toBe(2000);
        expect(top(4010, y)).toBe(350);
      }
      expect(top(0, 1800)).toBe(2000);
      expect(top(0, 3000)).toBe(2000);
      expect(top(8000, 3000)).toBe(350);

      const look = orientation === "turned" ? "down" : orientation === "mirrored" ? "left" : "right";
      const view = sectionView(c, { kind: "elevation", look });
      const throughWindow = view.bands.find((b) => b.z0 < 3_500_000 && b.z1 > 3_500_000);
      expect(throughWindow?.cells.map((cell) => cell.key)).toContain(glass);
      expect(view.assumptions.filter((a) => a.rule === "section-omits-opening-under-slope")).toEqual([]);
      expect(view.assumptions.filter((a) => a.rule === "section-omits-top-under-slope" && a.id === "tw")).toMatchObject(
        [{ value: { omitted: "the part above", from: 2750, to: 5350 } }],
      );
    }, 60_000);

    it(`${orientation}, only the pitched end of the same wall loses its window and upper wall`, () => {
      const src = wrapped(transform)
        .replace("pitch 45", "pitch 30")
        .replace("room id=a", "window id=east on tw at 15500 width 600 sill 800 head 1400\n      room id=a");
      const { scene } = built(src);
      const c = collectMesh(scene);
      expect(c.solids.filter((s) => s.key.endsWith(":glass")).map((s) => s.id)).toEqual(["west"]);
      const { assumptions } = sectionView(c, { kind: "elevation", look: "up" });
      expect(assumptions.filter((a) => a.rule === "section-omits-opening-under-slope").map((a) => a.id)).toEqual([
        "east",
      ]);
      // This ridge is lower than the west wall. The omitted range ends at
      // the east ridge's underside, never at the west wall's 4400 mm.
      const ridge = 2400 + Math.round(3100 * tan(30) * 1000) / 1000 - 150;
      expect(assumptions.find((a) => a.id === "tw" && a.rule === "section-omits-top-under-slope")?.value).toMatchObject(
        {
          to: ridge,
        },
      );
    }, 60_000);

    it(`${orientation}, one wall wraps both rooms`, () => {
      const { mesh } = built(wrapped(transform));
      const wall = nodeOf(mesh, "L2/wall:tw");
      for (const [x, height] of [
        [-100, 2000],
        [8100, 2950],
      ] as const) {
        const [u, v] = transform(x, 0);
        const tops = pointsOf(wall, 2400)
          .filter(([a, b]) => (u === 0 ? b === v : a === u))
          .map((p) => p[2] as number);
        expect(Math.max(...tops)).toBe(height);
      }
      for (const shell of wall.shells) {
        expect(openEdges(shell)).toBe(0);
        expect(signedVolume(shell)).toBeGreaterThan(0);
      }
    });

    it(`${orientation}, dropping a canopy's last plane does not turn it into a blocking outline`, () => {
      const r = adaptPlan(outlined(transform, outlines.none + " ridge x pitch 30"));
      if (!r.ok) throw new Error(r.refusal.message);
      const storeys = structuredClone(r.storeys);
      const roof = storeys[1]?.ir.elements.find((e) => e.kind === "roof");
      if (roof?.kind !== "roof" || !roof.surfaces) throw new Error("missing canopy");
      for (const p of roof.surfaces) for (const q of p.ring) q.y *= 1e-8;
      const scene = buildScene3D(storeys, { coreVersion: "unknown", carried: carriedRoofs(storeys.map((s) => s.ir)) });
      const mesh = buildMesh(scene);
      expect(rules(mesh, "roof-plane-degenerate")).toMatchObject([{ value: 2 }]);
      expect(span(nodeOf(mesh, "L2/wall:te"), 2400)).toEqual([0, 2950]);
    });
  }
});

describe("a storey's own roof comes first, a carried one after it", () => {
  it("measured-living-room's renovation follows its own roof, not the existing state's carried 2750 mm lower", () => {
    // Both storeys write `roof overhang 400 wall … rise up pitch 37 eaves 1250` on the same 420 mm ring; the
    // core carries level 1's onto level 2 (drop 2750). Level 2's own roof rises from its eaves at the outer face
    // y 7540 + 210 = 7750 toward y −210, so its west wall's top over its own floor at y is
    // 1250 + (7750 − y) tan 37° − 150. The carried copy would put it 2750 mm lower, and nothing at the eaves.
    const src = readFileSync(join(REPO, "test/fixtures/roof-planes/measured-living-room.arch"), "utf8");
    const { scene, mesh } = built(src);
    expect(scene.levels[1]?.carried).toEqual([
      { level: 1, roof: 0, drop: 2_750_000, box: [0, 0, 4_485_000, 7_540_000] },
    ]);
    const own = (y: number): number => 1250 + (7750 - y) * PITCH - BUILDUP;
    const tops = topsOn(nodeOf(mesh, "L2/wall:ring2"), elevationOf(scene, 2), -210);
    expect(tops.map(([y]) => y)).toEqual([-210, 3975, 5625, 7750]);
    for (const [y, z] of tops) expect(z, `y ${y}`).toBeCloseTo(own(y), 2);
    expect(own(-210)).toBeCloseTo(7098.29, 2);
    expect(own(7750)).toBe(1100);
  }, 60_000);
});

describe("a roof the core carries two storeys up", () => {
  // A 60° gable on level 1's 200 mm ring (0,0)…(8000,6000), eaves 2400 at the outer faces y −100 and 6100, the
  // ridge at y 3000; level 2 (2400 up, 2400 high) and level 3 (4800 up) have gable walls on x 0 and 8000 from
  // y 500 to 5500. The roof's top over level 1's floor, north slope: 2400 + (y + 100) tan 60°.
  const PLAN = `plan "A roof over three storeys" {
  units mm
  north up
  level 1 "Ground" height 2400 {
    wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses living
    roof overhang 300 wall g ridge x pitch 60 eaves 2400
  }
  level 2 "First" height 2400 {
    wall id=fw exterior thickness 200 { (0,500) (0,5500) }
    wall id=fe exterior thickness 200 { (8000,500) (8000,5500) }
    room id=loft at (0,500) size 8000x5000 label "Loft" uses storage
  }
  level 3 "Top" height 2000 {
    wall id=tw exterior thickness 200 { (0,500) (0,5500) }
    wall id=te exterior thickness 200 { (8000,500) (8000,5500) }
    room id=top at (0,500) size 8000x5000 label "Top" uses storage
  }
}
`;
  for (const [orientation, transform] of orientations) {
    it.each([
      ["one", ["over(L2)", "over(L3)"], []],
      ["wall", ["over(L2)", "over(L3)"], []],
      ["all", ["over(L2)"], ["over(L3)"]],
      ["none", ["over(L2)", "over(L3)"], []],
    ] as const)(`${orientation}, ledger for %s`, (which, read, missed) => {
      const { mesh } = built(outlined(transform, outlines[which], true));
      expect(rules(mesh, "roof-over-storey-above").map((a) => a.field)).toEqual(read);
      expect(rules(mesh, "roof-over-storey-above-not-read").map((a) => a.field)).toEqual(missed);
    });
  }

  it("reports every missed floor and skips a footprint entirely down at the eaves", () => {
    // A polygon acts across written heights alone (card RM9.420), so level 1 leaves its own to the default.
    const src = PLAN.replace("roof overhang 300 wall g", "roof polygon (0,0) (8000,0) (8000,6000) (0,6000)").replace(
      'level 1 "Ground" height 2400',
      'level 1 "Ground"',
    );
    const missed = (plan: string) => rules(built(plan).mesh, "roof-over-storey-above-not-read").map((a) => a.field);
    expect(missed(src)).toEqual(["over(L2)", "over(L3)"]);
    // At y 1100 the roof is still below level 3's floor, although its ridge is far above.
    const top = src.indexOf('level 3 "Top"');
    expect(
      missed(src.slice(0, top) + src.slice(top).replaceAll("5500", "1000").replace("8000x5000", "8000x500")),
    ).toEqual(["over(L2)"]);
  });

  const T60 = tan(60);
  const underOver = (drop: number) => (y: number) => 2400 + (y + 100) * T60 - BUILDUP - drop;

  it("carries it onto both storeys above, each lowered by its own elevation, and builds it once", () => {
    const { scene, mesh } = built(PLAN);
    expect(scene.levels.map((l) => l.carried)).toEqual([
      undefined,
      [{ level: 1, roof: 0, drop: 2_400_000, box: [0, 0, 8_000_000, 6_000_000] }],
      [{ level: 1, roof: 0, drop: 4_800_000, box: [0, 0, 8_000_000, 6_000_000] }],
    ]);
    expect(mesh.nodes.filter((n) => n.kind === "roof").map((n) => n.key)).toEqual([
      "L1/roof:roof_1:fascia",
      "L1/roof:roof_1:plane-0",
      "L1/roof:roof_1:plane-1",
      "L1/roof:roof_1:verge",
    ]);
    expect(rules(mesh, "roof-over-storey-above").map((a) => a.field)).toEqual(["over(L2)", "over(L3)"]);
    // Level 2's slab starts at y 400 and level 3's at 400 under slopes that meet the floors at (−100) and 1285.6:
    // only level 3's comes out of the roof.
    expect(rules(mesh, "slab-cut-under-carried-roof").map((a) => a.field)).toEqual(["cut(L3)"]);
  }, 60_000);

  it("level 2's gables follow the roof up to level 3's slab; level 3's to the ridge", () => {
    const { scene, mesh } = built(PLAN);
    // Level 2: the underside over its floor, (y + 100) tan 60° − 150, until it reaches the bottom of level 3's
    // 200 mm default slab at 2200, at y = 2350 / tan 60° − 100; at the wall's outer end, y 400, 716.03.
    const two = underOver(2400);
    const reach = 2350 / T60 - 100;
    expect(two(400)).toBeCloseTo(716.03, 2);
    expect(reach).toBeCloseTo(1256.77, 2);
    const fw = topsOn(nodeOf(mesh, "L2/wall:fw"), elevationOf(scene, 2), -100);
    const fwWant: Array<[number, number]> = [
      [400, two(400)],
      [reach, 2200],
      [3000, 2200],
      [6000 - reach, 2200],
      [5600, two(400)],
    ];
    expect(fw.length).toBe(fwWant.length);
    fwWant.forEach(([y, z], i) => {
      expect(fw[i]?.[0], `corner ${i}`).toBeCloseTo(y, 2);
      expect(fw[i]?.[1], `corner ${i}`).toBeCloseTo(z, 2);
    });
    // Level 3: (y + 100) tan 60° − 2550, zero at y = 2550 / tan 60° − 100 and the ridge's 2819.36 at y 3000.
    const three = underOver(4800);
    const zero = 2550 / T60 - 100;
    expect(zero).toBeCloseTo(1372.24, 2);
    expect(three(3000)).toBeCloseTo(2819.36, 2);
    const tw = topsOn(nodeOf(mesh, "L3/wall:tw"), elevationOf(scene, 3), -100);
    const twWant: Array<[number, number]> = [
      [zero, 0],
      [3000, three(3000)],
      [6000 - zero, 0],
    ];
    expect(tw.length).toBe(twWant.length);
    twWant.forEach(([y, z], i) => {
      expect(tw[i]?.[0], `corner ${i}`).toBeCloseTo(y, 2);
      expect(tw[i]?.[1], `corner ${i}`).toBeCloseTo(z, 2);
    });
  }, 60_000);
});

describe("byte identity: a plan with no carried roof reads exactly what it read before", () => {
  const PLANS: ReadonlyArray<readonly [string, string]> = [
    ...EXAMPLES_LIST,
    ...Object.entries(STRESS_PLANS),
    ...(["gable-cottage", "veranda", "mono-canopy"] as const).map((n) => [n, roofed(n)] as const),
  ];
  it("no storey carries a roof, and the roofs over each storey are its own list, the same object", () => {
    let compared = 0;
    for (const [name, src] of PLANS) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      compared++;
      for (const lv of r.scene.levels) {
        expect("carried" in lv, name).toBe(false);
        expect(roofsOver(lv, r.scene.levels), name).toBe(lv.roofs);
      }
    }
    // A plan the adapter refuses carries nothing; a sweep that compares fewer plans than it once did fails here.
    expect(compared).toBeGreaterThanOrEqual(AT_LEAST);
  }, 60_000);
});
/** How many plans the sweep compared when it was written: all it held (38 examples, 11 stress plans, 3 roof fixtures). */
const AT_LEAST = 52;

describe("with its roof drawn the attic's section and elevation leave out nothing, or the slab's wedge alone", () => {
  it.each([
    { kind: "elevation", side: "left" },
    { kind: "section", at: "A" },
  ] as const)("$kind", (ask) => {
    const src = ATTIC.replace("  north up\n", "  north up\n  section A (4500,-1000)->(4500,8000) look east\n");
    const notes = (): string[] => {
      const d = drawView(src, ask, { world: WORLD });
      if (!d.ok) throw new Error(`refused: ${d.refusal.code}`);
      return d.notes.map((n) => n.en);
    };
    const WEDGE = "Not drawn: the sloping edge of the floor slab where it ends under a pitched roof (storeys: 1).";
    const want = [
      "Pitched roofs are drawn solid at an assumed thickness of 150 mm, measured upright.",
      "Doors, windows and openings cut short or left out under a pitched roof or the slab above: 1.",
      WEDGE,
      "The plan gives no ground level; it is taken as ±0.000.",
    ];
    // The slab's edge is drawn (card RM9.453), but where that is too much for the view.
    expect(notes()).toEqual(want.filter((n) => n !== WEDGE));
    fallback.plain = true;
    expect(notes()).toEqual(want);
  });
});

describe("the attic plan's section and elevation say what they leave out of the attic", () => {
  // The rows a sheet gives about the attic (a field naming L3), as [rule, id, field]: the mesh's, then the view's.
  const ATTIC_ROWS = [
    ["roof-over-storey-above", "roof_1", "over(L3)"],
    ["slab-cut-under-carried-roof", "slab", "cut(L3)"],
    ["floor-cut-under-carried-roof", "attic", "cut(L3)"],
    ["top-follows-roof", "gw", "top_mm(L3)"],
    ["top-follows-roof", "ge", "top_mm(L3)"],
    ["wall-through-roof", "ch3", "top_mm(L3)"],
    ["section-one-height-under-roof", "roof_1", "walls_stop_mm(L3)"],
    ["section-storey-inside-roof", "roof_1", "storey(L3)"],
    // The wedges of the slab under the roof: their tops slope (RM9.380).
    ["section-omits-not-collected", "slab", "shape(L3)"],
    ["section-omits-top-under-slope", "gw", "above_mm(L3)"],
    ["section-omits-top-under-slope", "ge", "above_mm(L3)"],
    ["section-omits-opening-under-slope", "wa", "above_mm(L3)"],
  ];
  const NOTES = [
    "Not drawn: pitched roofs (1). Walls and posts cut short under one, and the doors and windows in them, are drawn only up to +1.100; they go up to the roof or to the floor above.",
    'Not drawn on the storey "Attic": walls, gables included, and posts that end at a pitched roof, and their doors and windows.',
    "Doors, windows and openings cut short or left out under a pitched roof or the slab above: 3.",
    "Not drawn: the sloping edge of the floor slab where it ends under a pitched roof (storeys: 1).",
    "The plan gives no ground level; it is taken as ±0.000.",
  ];
  // A section across the attic, perpendicular to the ridge, through the gable's profile.
  const MARKED = ATTIC.replace("  north up\n", "  north up\n  section A (4500,-1000)->(4500,8000) look east\n");

  it.each([
    ["the west elevation", ATTIC, { kind: "elevation", side: "left" }],
    ["section A across the attic", MARKED, { kind: "section", at: "A" }],
  ] as const)(
    "%s",
    (_, src, ask) => {
      fallback.on = true;
      expect(src).toContain(ask.kind === "section" ? "section A" : "north up");
      const d = drawView(src, ask, { world: WORLD });
      if (!d.ok) throw new Error(`refused: ${d.refusal.code}`);
      // The carried roof is over the attic: the sheet no longer says no roof is written over it.
      expect(d.assumptions.filter((a) => a.rule === "section-no-roof-written")).toEqual([]);
      expect(d.notes.map((n) => n.en)).toEqual(NOTES);
      expect(d.assumptions.filter((a) => a.field?.includes("(L3)")).map((a) => [a.rule, a.id, a.field])).toEqual(
        ATTIC_ROWS,
      );
      // One height for the attic's walls, its floor: what ends at the roof is left out, all of it, and named.
      expect(d.assumptions.find((a) => a.field === "walls_stop_mm(L3)")?.value).toBe(2570);
      expect(d.assumptions.find((a) => a.field === "storey(L3)")?.value).toEqual({ omitted: "what ends at the roof" });
      expect(
        d.assumptions
          .filter((a) => a.field === "above_mm(L3)")
          .map((a) => [a.id, (a.value as { omitted: string }).omitted]),
      ).toEqual([
        ["gw", "all of it"],
        ["ge", "all of it"],
        ["wa", "all of it"],
      ]);
    },
    60_000,
  );
});

/**
 * The attic plan's Scene3D JSON (its `meta.tool` versions fixed, `PIN_TOOL`), Mesh3D, GLB (fixed generator) and
 * its six views (the four elevations and a section each way through the middle, bands and lines, as
 * `section.test.ts` T7 hashes them), each as one SHA-256, taken on Windows with Node 26. A row moves with the
 * plan, the Scene3D, the mesh or the envelope, and only with the reason in the commit; never with a version.
 *
 * `scene` was 362a7e784b756f3fd41c15ee4e544f7885b9cbd54506ff7cfddd26adac313541. It moved when each roof plane gained
 * the optional `datum` field (card DS23, first step; owner ruling RM-D340): the attic plan's two planes each carry
 * `{ z: 1250000, line: <the outer wall face>, source: "wall-face" }`. With `datum` deleted from every plane the
 * Scene3D hashes to the old value again; `mesh`, `glb` and `views` did not move.
 *
 * RM8.14: `glb` was 32b2116e44780e938a0fcd06b9e70946c8970b105337f2b674f6d631689991c8.
 * Crease vertices, NORMAL, shared accessors and the wall, timber and neutral floor colours change
 * the attic GLB. It has no furniture. The same mesh with the 71772438c writer and palette and the
 * fixed generator gives the old digest. Scene, mesh and the six views are unchanged.
 * RM8.14 review 1 (was b00292c0e43493d19fc1cc4d84bf5e5016d4daf5236351a67eb0415b72e415b7):
 * the wall and timber colours change. Area weighting moves seven sloped wall normals by
 * one grid step per affected component. Positions and indices are identical to round 1.
 *
 * `mesh` was efbdd4ba57594f70231b50abc18277b66f5ce5ff712033b8b813994e01051985 and `glb` was
 * 32b2116e44780e938a0fcd06b9e70946c8970b105337f2b674f6d631689991c8. Both moved when the chimney `ch3`, which
 * stands through the carried roof, opened its south slope (card RM9.312; owner rulings RM-D345 and RM-D353):
 * `mesh` by the opening and its ledger row, `glb` by the slope's triangles. `scene` and `views` did not move.
 *
 * RM8.14 and RM9.312 together: `glb` was 752c8069f96bdc16c52895d558e1b45637500b783edf5d39aae86baffbce4e08 with
 * RM8.14 alone and e2cae10a282808cafe5d32f03a544ea502e6e64afe14ec1b32a5fc33373af5b6 with RM9.312 alone.
 * That value was the opened slope written by the RM8.14 writer and palette, on RM9.312's `mesh`.
 *
 * RM9.380: `mesh` was 09760b89…, `glb` 2f270de6… and `views` e218b519…. The attic's slab no longer stands up to
 * 149.6 mm out of the carried roof at its four corners, nor its finish up to 4.8 mm along both eaves; both end in
 * the middle of the roof's thickness: two nodes and three ledger rows of the mesh, and the slab's corners in the
 * views. The walls below stop at the slab that is laid, so `main` is split where it now ends, y 1458.806 and
 * 5541.194, not at the attic wall's ends, y 1352 and 5648; its volume is the same. `scene` did not move.
 *
 * RM9.291 (#2344): the 20 mm casing projection at 37° lowers the outer legs by 15.071 mm.
 * Only the four casing tops and their ledger entry change the mesh, GLB and views. Restoring
 * them recovers the original scene + mesh digest in roof-polygon-identity.test.ts.
 */
const PINS: ReadonlyArray<readonly [what: string, sha256: string]> = [
  ["scene", "ba03b66454b821bda062afc3b968bf98a4eaeb22550b8169dc837386b5688c3d"],
  ["mesh", "7ccca3993ac12d6f1592c845221418951fd38799724ffbae98d2a3b2bee6ec40"],
  ["glb", "81eeb1b10906b7ddd8bb1d89f47084b2d56dc371db1d19e9e4ecc57a94e986c0"],
  ["views", "5e1e44829711966af3627a823c4dc1fb4840a7f89ca7ec690a29c33c266e94e4"],
];
describe("the attic plan: one digest per output on every machine, whatever the versions", () => {
  const { scene } = built(ATTIC);
  // The same Scene3D as another version of the package and of the core would write it.
  const bumped: Scene3D = { ...scene, meta: { ...scene.meta, tool: { archlang3d: "9.9.9", archlang: "9.9.9" } } };
  const of = async (what: string, sc: Scene3D): Promise<string> => {
    if (what === "scene") return sha256(JSON.stringify({ ...sc, meta: { ...sc.meta, tool: PIN_TOOL } }));
    const mesh = buildMesh(sc);
    if (what === "mesh") return sha256(JSON.stringify(mesh));
    if (what === "glb") return sha256(await writeGlb(mesh, { generator: PIN_GENERATOR }));
    const c = collectMesh(sc);
    const points = c.solids.filter((s) => s.kind !== "outdoor" && s.kind !== "fence").flatMap((s) => s.rings.flat());
    const middle = (k: 0 | 1): number => {
      const v = points.map((p) => p[k] as number).sort((a, b) => a - b);
      return Math.round(((v[0] as number) + (v[v.length - 1] as number)) / 2);
    };
    const parts: string[] = [];
    for (const v of [
      ...(["up", "down", "left", "right"] as const).map((look) => ({ kind: "elevation" as const, look })),
      { kind: "section" as const, look: "up" as const, at: middle(1) },
      { kind: "section" as const, look: "right" as const, at: middle(0) },
    ]) {
      const { bands, lines } = sectionView(c, v);
      parts.push(JSON.stringify([bands, lines]));
    }
    return sha256(parts.join(""));
  };
  it.each(PINS)(
    "%s",
    async (what, want) => {
      expect(await of(what, scene)).toBe(want);
      expect(await of(what, bumped)).toBe(want);
    },
    60_000,
  );
});
