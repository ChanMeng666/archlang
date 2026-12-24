/**
 * Where declared roofs meet, end and stop short (card RM9.77): two roofs over one wall, a wall that runs
 * on past its roof, a roof lower than the storey, a storey above, and a verge that runs on from a wall
 * edge. Each expected height is worked out from the plan's own pitch and eaves; the plain shapes are in
 * `roof.test.ts`. Every mesh here also goes through glTF-Validator.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { RRoof } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { roofOfView } from "../src/cli/run.js";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type MeshOptions } from "../src/index.js";
import { checkGlb, checkShells, signedVolume, writeGlb } from "../src/node.js";
import { buildScene3D } from "../src/scene3d/build.js";
import { roofOf } from "../src/scene3d/roof.js";
import type { Assumption } from "../src/scene3d/types.js";
import { orientations } from "./attic-plans.js";
import { REPO, WORLD } from "./corpus.js";
import { inside, sharedVolumes } from "./probe.js";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function meshOf(src: string, opts: MeshOptions = {}): Mesh3D {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return buildMesh(r.scene, opts);
}
const nodeOf = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key}`);
  return n;
};
/** The highest point of a node over each of its plan points: [x, y, z], mm. */
function topsOf(n: MeshNode): Array<[number, number, number]> {
  const top = new Map<string, number>();
  for (const s of n.shells)
    for (let i = 0; i < s.positions.length; i += 3) {
      const k = `${s.positions[i]},${s.positions[i + 2]}`;
      top.set(k, Math.max(top.get(k) ?? Number.NEGATIVE_INFINITY, s.positions[i + 1] as number));
    }
  return [...top].map(([k, z]) => {
    const [x, y] = k.split(",").map(Number) as [number, number];
    return [x / 1000, y / 1000, z / 1000];
  });
}
/** Every top of `n` is one of the heights `at` allows over its place. */
function expectTops(n: MeshNode, at: (x: number, y: number) => number[]): void {
  const off = topsOf(n).filter(([x, y, z]) => !at(x, y).some((h) => Math.abs(h - z) < 0.02));
  expect(off, n.key).toEqual([]);
}
const highest = (n: MeshNode): number => Math.max(...topsOf(n).map((p) => p[2]));
const rules = (m: Mesh3D, rule: string): Assumption[] => m.assumptions.filter((a) => a.rule === rule);
const roofKeys = (m: Mesh3D): string[] => m.nodes.filter((n) => n.kind === "roof").map((n) => n.key);

/** An 8 × 6 m house, 200 mm walls on the centreline, storeys 2600 mm high. */
const house = (more: string): string => `plan "House" {
  units mm
  height 2600
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=hall at (0,0) size 8000x6000 label "Hall" uses living
  door id=front on shell at 2000 width 900
  ${more}
}`;
const MID = "wall id=mid partition thickness 100 { (0,3000) (8000,3000) }";
/** Two mono roofs, one over each half, that meet at their high sides over x = 4000. */
const MEETING = house(`roof polygon (-500,-500) (4000,-500) (4000,6500) (-500,6500) rise right pitch 30 eaves 2600
  roof polygon (4000,-500) (8500,-500) (8500,6500) (4000,6500) rise left pitch 30 eaves 2600`);
/**
 * {@link MEETING} turned by `deg`, its outer eaves `past` mm outside the wall's centreline: at 99.99 they
 * pass a hundredth of a millimetre inside the 100 mm half-wall, so they cut the walls' corners to slivers.
 * The points are worked out here, so away from a quarter turn no edge of it lies along an axis.
 */
const meetingTurned = (deg: number, past: number): string => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  const p = (x: number, y: number): string =>
    `(${(20000 + x * c - y * s).toFixed(3)},${(20000 + x * s + y * c).toFixed(3)})`;
  const ring = `${p(0, 0)} ${p(8000, 0)} ${p(8000, 6000)} ${p(0, 6000)}`;
  const [left, right] = [-past, 8000 + past];
  return `plan "Turned" {
  units mm
  height 2600
  wall id=shell exterior thickness 200 { ${ring} close }
  room id=hall polygon ${ring} label "Hall" uses living
  door id=front on shell at 2000 width 900
  roof polygon ${p(left, -500)} ${p(4000, -500)} ${p(4000, 6500)} ${p(left, 6500)} edges verge wall verge eave pitch 30 eaves 2600
  roof polygon ${p(4000, -500)} ${p(right, -500)} ${p(right, 6500)} ${p(4000, 6500)} edges verge eave verge wall pitch 30 eaves 2600
}`;
};
/** {@link MEETING} with its outer eaves at x = -99.99 and 8099.99. */
const SHARP = MEETING.replaceAll("(-500,", "(-99.99,").replaceAll("(8500,", "(8099.99,");
/** An L-shaped house: a gable along x over its long arm, and one along y that ends against it at y = 4500. */
const ELL = `plan "Ell" {
  units mm
  height 2600
  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4000) (4000,4000) (4000,8000) (0,8000) close }
  room id=hall polygon (0,0) (9000,0) (9000,4000) (4000,4000) (4000,8000) (0,8000) label "Hall" uses living
  door id=front on shell at 2000 width 900
  roof polygon (-500,-500) (9500,-500) (9500,4500) (-500,4500) ridge x pitch 30 eaves 2500
  roof polygon (-500,4500) (4500,4500) (4500,8500) (-500,8500) ridge y pitch 30 eaves 2500
}`;
/** Two storeys; the roof is written on the lower one. */
const storeys = (upper: string): string => `plan "Storeys" {
  units mm
  level 0 "Ground" height 2600 {
    wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=a at (0,0) size 8000x6000 label "A" uses living
    door id=d on g at 2000 width 900
    roof overhang 500 wall g ridge x pitch 40
  }
  level 1 "Upper" height 2600 {
    wall id=u exterior thickness 200 { ${upper} close }
    room id=b polygon ${upper} label "B" uses bedroom
    door id=e on u at 1000 width 900
  }
}`;
/** A lean-to whose top edge is part wall, part verge, beside a hut. */
const leanTo = (ring: string, edges: string): string => `plan "Lean-to" {
  units mm
  wall id=shell exterior thickness 200 { (0,-4000) (6000,-4000) (6000,-100) (0,-100) close }
  room id=hut at (0,-4000) size 6000x3900 label "Hut" uses living
  door id=front on shell at 2000 width 900
  roof polygon ${ring} edges ${edges} pitch 10 eaves 2400
}`;
const WALL_IN_THE_MIDDLE = leanTo(
  "(0,0) (1000,0) (5000,0) (6000,0) (6000,2000) (0,2000)",
  "verge wall verge verge eave verge",
);

describe("glTF-Validator accepts every roof shape", () => {
  for (const [name, src] of [
    ...["gable-cottage", "veranda", "mono-canopy"].map(
      (f) => [f, readFileSync(join(FIXTURES, `${f}.arch`), "utf8")] as const,
    ),
    ["two roofs that meet", MEETING],
    ["an L-shaped house", ELL],
    ["a verge on from a wall", WALL_IN_THE_MIDDLE],
    ["a roof over a storey with part of another above it", storeys("(0,0) (4000,0) (4000,6000) (0,6000)")],
    ["eaves that cut the wall's corners to slivers", SHARP],
    ...[23, 67, 90, 137, 211].flatMap((deg) =>
      [99.99, 99.998].map(
        (past) => [`the same turned ${deg} degrees, eaves ${past} out`, meetingTurned(deg, past)] as const,
      ),
    ),
  ] as const)
    it(name, async () => {
      const mesh = meshOf(src);
      const checks = [checkShells(mesh), ...(await checkGlb(await writeGlb(mesh), mesh))];
      expect(checks.filter((c) => !c.ok)).toEqual([]);
      expect(checks.map((c) => c.id)).toEqual(["V-GEO-02", "V-GLTF-01", "V-GLTF-02"]);
    });
});

describe("a wall under two roofs", () => {
  it("follows each over its own part, to the peak where they meet", () => {
    const shell = nodeOf(meshOf(MEETING), "L1/wall:shell");
    expectTops(shell, (x) => [2450 + Math.min(x + 500, 8500 - x) * tan(30)]);
    expect(highest(shell)).toBeCloseTo(2450 + 4500 * tan(30), 2);
  });

  it("reaches the same peak when an eave cuts the wall's corners to slivers, turned or not", () => {
    const peak = 2450 + 4099.99 * tan(30);
    for (const src of [SHARP, ...[23, 67, 211].map((deg) => meetingTurned(deg, 99.99))])
      expect(highest(nodeOf(meshOf(src), "L1/wall:shell"))).toBeCloseTo(peak, 2);
  });

  it("an L-shaped house: each arm follows its own gable, with a step where one ends against the other", () => {
    expectTops(nodeOf(meshOf(ELL), "L1/wall:shell"), (x, y) => [
      ...(y <= 4500 ? [2350 + Math.min(y + 500, 4500 - y) * tan(30)] : []),
      ...(y >= 4500 ? [2350 + Math.min(x + 500, 4500 - x) * tan(30)] : []),
    ]);
  });

  it("counts a place under two roofs once: two over the same 45 % are no cover, of a wall or of the house", () => {
    const half = "roof polygon (-500,-500) (3500,-500) (3500,6500) (-500,6500) rise right pitch 10 eaves 2400";
    const mesh = meshOf(house(`${MID}\n${half}\n${half}`));
    expect(rules(mesh, "top-follows-roof")).toEqual([]);
    expect(highest(nodeOf(mesh, "L1/wall:mid"))).toBe(2600);
    expect(rules(mesh, "roof-default-footprint")).toHaveLength(1);
  });
});

describe("a storey whose roofs declare no planes", () => {
  it("builds just those, however little they cover", () => {
    const mesh = meshOf(house("roof polygon (1000,6100) (3000,6100) (3000,7600) (1000,7600)"));
    expect(roofKeys(mesh)).toEqual(["L1/roof:roof_1"]);
    expect(rules(mesh, "roof-default-footprint")).toEqual([]);
    expect(rules(mesh, "roof-flat-150")).toHaveLength(1);
  });
});

describe("boards where a verge runs on from a wall edge", () => {
  for (const [name, src, area] of [
    ["a wall between two verges", WALL_IN_THE_MIDDLE, 6000 * 2000],
    [
      "written the other way round",
      leanTo("(0,0) (0,2000) (6000,2000) (6000,0) (5000,0) (1000,0)", "verge eave verge verge wall verge"),
      6000 * 2000,
    ],
    [
      "a verge at one end",
      leanTo("(0,0) (4000,0) (6000,0) (6000,2000) (0,2000)", "wall verge verge eave verge"),
      6000 * 2000,
    ],
    ["mirrored", leanTo("(0,0) (2000,0) (6000,0) (6000,2000) (0,2000)", "verge wall verge eave verge"), 6000 * 2000],
  ] as const)
    it(`${name}: the slab and its boards fill the outline`, () => {
      const mesh = meshOf(src);
      const roof = mesh.nodes.filter((n) => n.key.startsWith("L1/roof:roof_1:"));
      const volume = roof.flatMap((n) => n.shells).reduce((v, s) => v + signedVolume(s), 0) / 1e9;
      expect(volume / 150).toBeCloseTo(area, 0);
      expect(rules(mesh, "roof-plane-too-small-to-board")).toEqual([]);
    });
});

describe("where a roof and what stands under it disagree", () => {
  for (const [name, turn] of orientations)
    it(`fits both faces of the 70 mm casing on the 45° gable, ${name}`, () => {
      const ridge = name === "turned" ? "x" : "y";
      const src = house(`roof overhang 500 wall shell ridge ${ridge} pitch 45 eaves 600`)
        .replace("at (0,0) size 8000x6000", "polygon (0,0) (8000,0) (8000,6000) (0,6000)")
        .replaceAll(/\((\d+),(\d+)\)/g, (_, x, y) => `(${turn(Number(x), Number(y))})`);
      const casing = nodeOf(meshOf(src), "L1/door:front:casing");
      // Jambs at 2000 ± 450. At 45° the underside rises 1 mm per mm from x = −100.
      // Low leg: 600 − 150 + (1550 − 70 + 100) = 2030. High leg: min(2100, 600 − 150 + 2450 + 100) = 2100.
      const tops = topsOf(casing);
      expect(casing.shells).toHaveLength(4);
      expect(tops).toHaveLength(16);
      for (const y of [-120, -100, 100, 120]) {
        for (const x of [1480, 1550]) expect(tops).toContainEqual([...turn(x, y), 2030]);
        for (const x of [2450, 2520]) expect(tops).toContainEqual([...turn(x, y), 2100]);
      }
    });

  it("names the mono roof over just the downhill sill horn", () => {
    const mesh = meshOf(
      house(`window id=w on shell at 950 width 900 sill 1800 head 2300
      roof polygon (-100,-500) (8500,-500) (8500,6500) (-100,6500) rise right pitch 60 eaves 1000`),
    );
    expect(rules(mesh, "window-sill-horn-omitted").map((a) => a.value)).toEqual([["start:roof"]]);
    expect(nodeOf(mesh, "L1/window:w:sill").shells).toHaveLength(1);
  });

  it("eaves below the storey: the walls come down to it, and the heads under them too", () => {
    const mesh = meshOf(
      house(`window id=south on shell at 18000 width 1200 sill 900 head 2200
  roof overhang 500 wall shell ridge x pitch 30 eaves 2200`),
    );
    const shell = nodeOf(mesh, "L1/wall:shell");
    // The eaves height is the roof's top at the outer face; the wall stops 150 mm under it.
    expectTops(shell, (_, y) => [2050 + Math.min(y + 100, 6100 - y) * tan(30)]);
    expect(Math.min(...topsOf(shell).map((p) => p[2]))).toBe(2050);
    expect(rules(mesh, "head-at-roof").map((a) => [a.kind, a.id, a.value])).toEqual([
      ["door", "front", 2050],
      ["window", "south", 2050],
    ]);
  });

  it("a window with no room between its sill and the roof is left out, and the wall is solid there", () => {
    const mesh = meshOf(
      house(`window id=high on shell at 25000 width 1200 sill 2500 head 2590
  roof polygon (-500,-500) (8500,-500) (8500,6500) (-500,6500) rise right pitch 10 eaves 2600`),
    );
    expect(mesh.nodes.filter((n) => n.id === "high")).toEqual([]);
    // In the west wall, its lowest top over the window at the outer face, x = -100.
    const rows = mesh.assumptions.filter((a) => a.id === "high");
    expect(rows).toMatchObject([{ field: "geometry(L1)", value: { sill_mm: 2500 }, rule: "opening-omitted-at-roof" }]);
    const { top_mm } = (rows[0] as Assumption).value as { top_mm: number };
    expect(Math.abs(top_mm - (2450 + 400 * tan(10)))).toBeLessThan(0.02);
    const shell = nodeOf(mesh, "L1/wall:shell");
    expect(shell.shells.some((s) => inside(s, [0, 2_450_000, 3_000_000]))).toBe(true);
    expect(sharedVolumes(shell.shells)).toEqual([]);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  it("a wall that runs on past the roof's edge goes back to its own height there", () => {
    const mesh = meshOf(
      house(`${MID}
  roof polygon (-500,-500) (6000,-500) (6000,6500) (-500,6500) rise right pitch 10 eaves 2600`),
    );
    expectTops(nodeOf(mesh, "L1/wall:mid"), (x) => [x <= 6000 ? 2450 + (x + 500) * tan(10) : 2600]);
    expect(topsOf(nodeOf(mesh, "L1/wall:mid")).some((p) => p[0] > 6000 && p[2] === 2600)).toBe(true);
  });

  it("under a whole storey the walls stop at its slab, and that storey is cut to the roof the core carries onto it", () => {
    const mesh = meshOf(storeys("(0,0) (8000,0) (8000,6000) (0,6000)"));
    expect(highest(nodeOf(mesh, "L0/wall:g"))).toBe(2400);
    expect(rules(mesh, "stops-under-slab-above").map((a) => a.id)).toContain("g");
    // Both heights written, so the core carries the gable onto the upper storey (card RM9.77, after RM9.199): its
    // walls follow the underside, and their highest point, over its floor at 2600, is the ridge's underside,
    // 2600 + 3100 tan 40° less the 150 mm build-up.
    expect(rules(mesh, "roof-over-storey-above")).toMatchObject([{ id: "roof_1", field: "over(L1)" }]);
    expect(rules(mesh, "roof-over-storey-above-not-read")).toEqual([]);
    expect(highest(nodeOf(mesh, "L1/wall:u")) - 2600).toBeCloseTo(2600 + 3100 * tan(40) - 150 - 2600, 2);
  });

  it("under a part of a storey the slab stops the wall there, and the rest of it goes up to the roof", () => {
    const mesh = meshOf(storeys("(0,0) (4000,0) (4000,6000) (0,6000)"));
    // The upper storey's slab, [2400, 2600], ends at its wall's outer face, x = 4100 (card RM9.206). Past it
    // the wall is clear of that storey: it used to stop at its own 2600 there, short of the roof (card RM9.418).
    const roof = (y: number) => 2450 + Math.min(y + 100, 6100 - y) * tan(40);
    expectTops(nodeOf(mesh, "L0/wall:g"), (x, y) => [x < 4100 ? Math.min(2400, roof(y)) : roof(y)]);
    expect(highest(nodeOf(mesh, "L0/wall:g"))).toBeCloseTo(roof(3000), 2);
    expect(topsOf(nodeOf(mesh, "L0/wall:g")).filter((p) => p[0] < 4100 && p[2] === 2400).length).toBeGreaterThan(0);
    expect(rules(mesh, "part-stops-under-slab-above")).toMatchObject([{ kind: "wall", id: "g", value: { top: 2400 } }]);
  });

  it("a lining under the roof is not shown, and the ledger says so", () => {
    const src = readFileSync(join(REPO, "test/fixtures/roof-planes/gable-room.arch"), "utf8");
    const mesh = meshOf(src);
    expect(rules(mesh, "roof-lining-not-shown")).toMatchObject([{ kind: "roof", field: "ceiling" }]);
    expect(roofKeys(mesh).filter((k) => k.includes(":plane-"))).toHaveLength(2);
  });

  it("a dropped first plane leaves the windows on the two retained slopes", () => {
    const r = adaptPlan(readFileSync(join(FIXTURES, "window-gable.arch"), "utf8"), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    const storeys = structuredClone(r.storeys);
    const roof = storeys[0]?.ir.elements.find((e) => e.kind === "roof");
    const planes = roof?.kind === "roof" ? roof.surfaces : undefined;
    const first = planes?.[0];
    if (!planes || !first) throw new Error("missing gable");
    planes.unshift({ ...first, ring: first.ring.map((p) => ({ ...p, y: p.y * 1e-8 })) });
    const scene = buildScene3D(storeys, { coreVersion: r.scene.meta.tool.archlang });
    expect(scene.meta.assumptions).toContainEqual(expect.objectContaining({ rule: "roof-plane-degenerate", value: 1 }));
    const level = scene.levels[0];
    expect(level?.roofs[0]?.planes).toHaveLength(2);
    expect(level?.roofWindows).toMatchObject([
      { id: "northLight", plane: 0 },
      { id: "southLight", plane: 1 },
    ]);
    expect(level?.roofWindows).toEqual(r.scene.levels[0]?.roofWindows);
  }, 30_000);

  it("a plane that rounds to a line is left out, ledgered, and the rest is built", () => {
    const r = adaptPlan(readFileSync(join(FIXTURES, "mono-canopy.arch"), "utf8"), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const plane = (y: number) => ({
      kind: "roof",
      ring: [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y },
        { x: 0, y },
      ],
      z: [2500, 2500, 2400, 2400],
      source: "eaves",
      datum: { z: 2400 },
    });
    const of = (...ys: number[]) => {
      const ledger: Assumption[] = [];
      const roof = { id: "r", ring: plane(1000).ring, surfaces: ys.map(plane) } as unknown as RRoof;
      return { built: roofOf(roof, r.scene.levels[0]?.roofs[0]?.source as never, ledger), ledger };
    };
    const some = of(1000, 0.0001);
    expect(some.built.planes).toHaveLength(1);
    expect(some.ledger).toMatchObject([{ rule: "roof-plane-degenerate", value: 1 }]);
    const none = of(0.0001);
    expect(none.built.form).toBe("flat");
    expect(none.ledger.map((a) => a.rule)).toEqual(["roof-plane-degenerate", "roof-default-flat"]);
  });
});

describe("--roof on a view with no roof", () => {
  const mesh = meshOf(`plan "Two" {
  units mm
  level 0 "Ground" height 2600 {
    wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=a at (0,0) size 8000x6000 label "A" uses living
  }
  level 1 "Upper" height 2600 {
    wall id=u exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=b at (0,0) size 8000x6000 label "B" uses bedroom
  }
}`);

  it("a lower storey on its own says it has none; the whole house and its top storey show theirs", () => {
    expect(roofOfView(mesh, 1, true)).toBe("none");
    expect(roofOfView(mesh, 1, false)).toBe("none");
    expect(roofOfView(mesh, 2, true)).toBe("shown");
    expect(roofOfView(mesh, "all", true)).toBe("shown");
    expect(roofOfView(mesh, "all", false)).toBe("hidden");
  });

  it("a scene that builds no roof ledgers none as shown", () => {
    const r = adaptPlan(house(""), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const shown = buildMesh(r.scene, { roofShown: true });
    expect(roofKeys(shown)).toEqual(["L1/roof:roof"]);
    expect(rules(shown, "roof-view-shown")).toHaveLength(1);
    // Every plan with a wall gets a roof, so the footprint is taken away here.
    const bare = { ...r.scene, levels: r.scene.levels.map((l) => ({ ...l, footprint: [] })) };
    const none = buildMesh(bare, { roofShown: true });
    expect(roofKeys(none)).toEqual([]);
    expect(rules(none, "roof-view-shown")).toEqual([]);
  });
});
