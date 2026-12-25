/**
 * Outdoor surfaces, fences, posts and furniture on the ground the plan declares (card RM9.427, issue #2071;
 * `docs/plans/product-roadmap/design/outdoor-ground-3d.md`). One cellar house at the reporter's heights: the
 * scene's z starts at the cellar floor, the ground floor is at 2300 mm, so `ground -600` over `datum level 1`
 * is 1700 mm. Every case is that house with something added, or another ground.
 */
import { describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  buildMesh,
  drawView,
  GROUND_PLANE,
  type Level,
  type Mesh3D,
  type MeshNode,
  type Pt,
  type Scene3D,
  validateScene3D,
  viewMesh,
} from "../src/index.js";
import { where } from "../src/mesh/extrude.js";
import { onSurface, stairsOnGround, type StoreyGround } from "../src/mesh/site-ground.js";
import * as slab from "../src/mesh/slab.js";
import { openEdges, replayPayload, signedVolume, writeGlb } from "../src/node.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { NO_GROUND_GLBS, PIN_GENERATOR } from "./pins.js";

interface House {
  site?: string;
  datum?: string;
  cellar?: string;
  ground?: string;
  upper?: string;
  /** Plan points as they are written: a mirrored or a turned file. */
  map?: (x: number, y: number) => [number, number];
}

const same = (x: number, y: number): [number, number] => [x, y];
const poly = (map: NonNullable<House["map"]>, pts: Array<[number, number]>): string =>
  pts.map(([x, y]) => `(${map(x, y).join(",")})`).join(" ");
const box = (x: number, y: number, w: number, h: number): Array<[number, number]> => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

/** The same rectangle as `at … size …`: a balcony takes no polygon. */
const placed = (map: NonNullable<House["map"]>, x: number, y: number, w: number, h: number): string => {
  const [a, b] = [map(x, y), map(x + w, y + h)];
  return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
};

/** The drive lies outside the 9 m house and its 300 mm walls; the garden overlaps the drive. */
const house = ({
  site = "ground -600",
  datum = "datum level 1",
  cellar = "",
  ground = "",
  upper = "",
  map = same,
}: House) =>
  `plan "Slope" {
  units mm
  ${datum}
  level 0 "Cellar" height 2300 {
    wall id=c exterior thickness 300 { ${poly(map, box(0, 0, 9000, 9000))} close }
    room id=cellar polygon ${poly(map, box(0, 0, 9000, 9000))} label "Cellar"
    ${cellar}
  }
  level 1 "Ground floor" height 2600 {
    wall id=w exterior thickness 300 { ${poly(map, box(0, 0, 9000, 9000))} close }
    room id=main polygon ${poly(map, box(0, 0, 9000, 9000))} label "Main"
    outdoor paving id=drive polygon ${poly(map, box(9150, -1000, 4000, 10000))}
    outdoor lawn id=garden polygon ${poly(map, box(12000, -1000, 5000, 10000))}
    outdoor balcony id=bal ${placed(map, 2000, -1350, 3000, 1200)}
    outdoor deck id=dk polygon ${poly(map, box(-2150, 1000, 2000, 3000))}
    fence id=along picket { ${poly(map, [
      [17000, -1000],
      [17000, 9000],
    ])} }
    ${ground}
  }
  ${upper ? `level 2 "Upper" height 2600 {\n    ${upper}\n  }` : ""}
  ${site ? `site { ${site} }` : ""}
}
`;

function sceneOf(source: string): Scene3D {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code} ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
}
const meshOf = (h: House): Mesh3D => buildMesh(sceneOf(house(h)));
const nodeAt = (m: Mesh3D, key: string): MeshNode => {
  const n = m.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`no node ${key} among ${m.nodes.map((x) => x.key).join(" ")}`);
  return n;
};
const ysOf = (s: MeshNode["shells"][number]): number[] => s.positions.filter((_, i) => i % 3 === 1);
/** The [foot, top] of each shell of a node, mm, each once, ascending. */
const spans = (m: Mesh3D, key: string): Array<[number, number]> => {
  const all = nodeAt(m, key).shells.map((s): [number, number] => [
    Math.min(...ysOf(s)) / 1000,
    Math.max(...ysOf(s)) / 1000,
  ]);
  return [...new Map(all.map((p) => [p.join(), p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
const tops = (m: Mesh3D, key: string): number[] => [...new Set(spans(m, key).map((s) => s[1]))].sort((a, b) => a - b);
const foot = (m: Mesh3D, key: string): number => Math.min(...spans(m, key).map((s) => s[0]));
const top = (m: Mesh3D, key: string): number => Math.max(...spans(m, key).map((s) => s[1]));
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule);
/** The plan area of a node's shells whose top is at `z` mm, m². */
const areaAt = (m: Mesh3D, key: string, z: number): number =>
  nodeAt(m, key)
    .shells.filter((s) => Math.max(...ysOf(s)) === z * 1000)
    .reduce((sum, s) => sum + signedVolume(s) / ((Math.max(...ysOf(s)) - Math.min(...ysOf(s))) * 1e12), 0);

describe("the card's case: `ground -600` over a 2300 mm cellar", () => {
  const m = meshOf({});

  it("lays the surfaces that follow the ground at 1700 mm and stands the fence there", () => {
    expect(tops(m, "L1/outdoor:drive")).toEqual([1700]);
    // The garden overlaps the drive: one 0.5 mm step over it, on the ground as on the floor.
    expect(tops(m, "L1/outdoor:garden")).toEqual([1700.5]);
    expect(foot(m, "L1/fence:along")).toBe(1700);
    expect(top(m, "L1/fence:along")).toBe(2700);
  });

  it("leaves the balcony, its railing, the deck and the building where they are without `ground`", () => {
    const before = meshOf({ site: "" });
    const moved = new Set(["L1/outdoor:drive", "L1/outdoor:garden", "L1/fence:along"]);
    for (const n of before.nodes) if (!moved.has(n.key)) expect(nodeAt(m, n.key)).toEqual(n);
    expect(m.nodes.map((n) => n.key)).toEqual(before.nodes.map((n) => n.key));
    expect(tops(before, "L1/outdoor:drive")).toEqual([2300]);
    expect(foot(before, "L1/fence:along")).toBe(2300);
  });

  it("ledgers each element that moved, and the plane's height", () => {
    expect(rows(m, "outdoor-on-ground").map((a) => [a.id, a.value])).toEqual([
      ["drive", { top: 1700 }],
      ["garden", { top: 1700.5 }],
    ]);
    expect(rows(m, "fence-on-ground").map((a) => [a.id, a.value])).toEqual([["along", { foot: 1700 }]]);
    expect(rows(m, "ground-plane-viewer-only")[0]?.value).toMatchObject({ drawn: "viewer only", z_mm: 1700 });
  });
});

describe("which storeys are at the ground (`meta.groundLevels`)", () => {
  const at = (h: House) => sceneOf(house(h)).meta.groundLevels;

  it("is present only when the plan writes `ground`", () => {
    expect(at({ site: "" })).toBeUndefined();
    expect(at({})).toEqual([1]);
  });

  it("the nearest floor, with or without `datum level`; `datum level` reaches up to the garden's storey", () => {
    expect(at({ datum: "", site: "ground 1700" })).toEqual([1]);
    expect(at({ site: "ground 300" })).toEqual([1]);
    expect(at({ site: "ground -2300" })).toEqual([0, 1]);
    expect(at({ datum: "", site: "ground 0" })).toEqual([0]);
    // Half the cellar's height is 1150: at it the cellar is the nearer, over it the storey above.
    expect(at({ datum: "", site: "ground 1150" })).toEqual([0]);
    expect(at({ datum: "", site: "ground 1151" })).toEqual([1]);
  });

  it("a ground at the cellar door takes the garden down to it", () => {
    const m = meshOf({ site: "ground -2300" });
    expect(tops(m, "L1/outdoor:drive")).toEqual([0]);
    expect(foot(m, "L1/fence:along")).toBe(0);
  });

  it("a ground over the floor lifts the surfaces, and none of it is in the house", () => {
    const m = meshOf({ site: "ground 300", ground: `outdoor paving id=lot at (-4000,-4000) size 22000x16000` });
    expect(tops(m, "L1/outdoor:drive")).toEqual([2600]);
    const [inside, outside, ...more] = tops(m, "L1/outdoor:lot") as [number, number];
    expect(more).toEqual([]);
    expect(inside).toBeLessThan(2303);
    expect(outside).toBeGreaterThanOrEqual(2600);
    expect(areaAt(m, "L1/outdoor:lot", inside)).toBeCloseTo(9.3 * 9.3, 3);
    // Of a lawn nothing is left there (RM9.557).
    const lawn = meshOf({ site: "ground 300", ground: `outdoor lawn id=lot at (-4000,-4000) size 22000x16000` });
    expect(tops(lawn, "L1/outdoor:lot")).toHaveLength(1);
    expect(top(lawn, "L1/outdoor:lot")).toBeGreaterThanOrEqual(2600);
    // It is open over the deck and the balcony, which are lower.
    const open = 9.3 * 9.3 + 2 * 3 + 3 * 1.2;
    expect(areaAt(lawn, "L1/outdoor:lot", top(lawn, "L1/outdoor:lot"))).toBeCloseTo(22 * 16 - open, 3);
  });

  it("a sunken yard on the cellar storey and a terrace on the upper one stay", () => {
    const m = meshOf({
      cellar: "outdoor paving id=yard at (-6150,5000) size 6000x3000",
      upper: `wall id=u exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
        room id=up at (0,0) size 9000x6000 label "Up"
        outdoor paving id=terrace at (0,6150) size 9000x5000`,
    });
    expect(tops(m, "L0/outdoor:yard")).toEqual([0]);
    // 0.5 mm over the slab under it (card RM9.558).
    expect(tops(m, "L2/outdoor:terrace")).toEqual([4900.5]);
    expect(tops(m, "L1/outdoor:drive")).toEqual([1700]);
  });
});

describe("the part of a surface over the building stays at the floor", () => {
  it("one paving over the whole lot is cut at the walls' outer face", () => {
    const m = meshOf({ ground: "outdoor paving id=lot at (-4000,-4000) size 22000x16000" });
    const node = nodeAt(m, "L1/outdoor:lot");
    const [low, high] = tops(m, "L1/outdoor:lot") as [number, number];
    expect(low).toBeCloseTo(1701, 0);
    expect(areaAt(m, "L1/outdoor:lot", high)).toBeCloseTo(9.3 * 9.3, 3);
    expect(areaAt(m, "L1/outdoor:lot", low)).toBeCloseTo(22 * 16 - 9.3 * 9.3, 3);
    for (const s of node.shells) expect(openEdges(s)).toBe(0);
  });

  it("paving over a cellar wider than the house stays on that roof", () => {
    const m = buildMesh(
      sceneOf(`plan "Wide" {
  units mm
  datum level 1
  level 0 height 2300 {
    wall id=c exterior thickness 300 { (0,0) (12000,0) (12000,9000) (0,9000) close }
    room id=cellar at (0,0) size 12000x9000 label "Cellar"
  }
  level 1 height 2600 {
    wall id=w exterior thickness 300 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    room id=main at (0,0) size 9000x9000 label "Main"
    outdoor paving id=over at (9150,0) size 3000x9000
    outdoor paving id=across at (9150,-3000) size 6000x2000
    outdoor lawn id=both at (9150,3000) size 6000x2000
    fence id=f post { (10000,8000) (16000,8000) }
  }
  site { ground -600 }
}`),
    );
    // On the slab under it (card RM9.558) `over` lies 0.5 mm up, and `both`, which lies over it, as much again.
    expect(tops(m, "L1/outdoor:over")).toEqual([2300.5]);
    expect(tops(m, "L1/outdoor:across")).toEqual([1700]);
    expect(tops(m, "L1/outdoor:both")).toEqual([1700, 2301]);
    // The fence crosses the edge of the cellar's roof at x = 12150: its rail is cut there, in two.
    const rails = nodeAt(m, "L1/fence:f").shells.filter((s) => Math.max(...ysOf(s)) - Math.min(...ysOf(s)) === 60_000);
    const xs = rails.map((s) => s.positions.filter((_, i) => i % 3 === 0));
    expect(rails.map((s, k) => [Math.min(...ysOf(s)), Math.min(...xs[k]!), Math.max(...xs[k]!)])).toEqual([
      [3_340_000, 10_000_000, 12_150_000],
      [2_740_000, 12_150_000, 16_000_000],
    ]);
    expect(rows(m, "fence-on-ground")[0]?.value).toEqual({ foot: 1700, off_the_ground: 2300 });
    // Posts every 6000 / 3 = 2000 mm: x 10000 and 12000 on the roof, 14000 and 16000 on the ground.
    const posts = nodeAt(m, "L1/fence:f").shells.filter((s) => Math.max(...ysOf(s)) - Math.min(...ysOf(s)) > 1_000_000);
    expect(posts.map((s) => Math.min(...ysOf(s)) / 1000)).toEqual([2300, 2300, 1700, 1700]);
  });

  it("a courtyard's patio stays on the slab under it", () => {
    const court = (site: string) => `plan "Court" {
  units mm
  wall id=o exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
  wall id=i exterior thickness 200 { (3000,3000) (6000,3000) (6000,6000) (3000,6000) close }
  room id=n at (0,0) size 9000x3000 label "N"
  outdoor patio id=court at (3100,3100) size 2800x2800
  ${site}
}`;
    const [with_, without] = [court("site { ground -600 }"), court("")].map((x) => buildMesh(sceneOf(x)));
    expect(with_?.nodes).toEqual(without?.nodes);
    expect(tops(with_ as Mesh3D, "L1/outdoor:court")).toEqual([0.5]);
  });

  it("a fence on a deck's edge stays on the deck, a slanted one too", () => {
    const m = meshOf({
      ground: `outdoor deck id=slant polygon (-6000,6000) (-2999,7003) (-4001,9998) (-7001,8999)
    fence id=edge picket { (-2150,1000) (-2150,4000) }
    fence id=slope picket { (-6000,6000) (-2999,7003) }`,
    });
    for (const f of ["edge", "slope"]) {
      expect(foot(m, `L1/fence:${f}`)).toBe(2300);
      expect(rows(m, "fence-on-ground").some((a) => a.id === f)).toBe(false);
    }
  });
});

describe("a slab in several pieces", () => {
  // The walls end at 9150, the veranda's rooms begin there: the slab is two pieces that share an edge.
  const veranda = (map: NonNullable<House["map"]>, site = "site { ground -600 }"): string => `plan "Veranda" {
  units mm
  wall id=w exterior thickness 300 { ${poly(map, box(0, 0, 9000, 9000))} close }
  room id=main polygon ${poly(map, box(0, 0, 9000, 9000))} label "Main"
  room id=ver polygon ${poly(map, [
    [9150, 0],
    [12000, 0],
    [12000, 12000],
    [0, 12000],
    [0, 9150],
    [9150, 9150],
  ])} label "Veranda"
  column id=p ${placed(map, 11700, 9050, 200, 200)}
  column id=seam ${placed(map, 9050, 5000, 200, 200)}
  column id=edge ${placed(map, 11900, 3000, 200, 200)}
  furniture tree id=t ${placed(map, 8650, 6500, 1000, 1000)}
  fence id=along picket { ${poly(map, [
    [9150, 1000],
    [9150, 8000],
  ])} }
  fence id=off picket { ${poly(map, [
    [9150, 4000],
    [15000, 4000],
  ])} }
  ${site}
}`;
  // A 3-4-5 turn keeps every point on a whole millimetre, so the two pieces still meet along one line.
  const slanted = (x: number, y: number): [number, number] => [(4 * x - 3 * y) / 5, (3 * x + 4 * y) / 5];

  it("what stands on the seam between two pieces stays on the floor", () => {
    const m = buildMesh(sceneOf(veranda(same)));
    // A tree stands on the floor's 5 mm finish.
    const feet = ["column:p", "column:seam", "furniture:t", "fence:along"].map((k) => [k, foot(m, `L1/${k}`)]);
    expect(feet).toEqual([
      ["column:p", 0],
      ["column:seam", 0],
      ["furniture:t", 5],
      ["fence:along", 0],
    ]);
    // On the outer edge is beside it, and a run over the seam goes down only where the slab ends.
    expect(foot(m, "L1/column:edge")).toBe(-600);
    expect(foot(m, "L1/fence:off")).toBe(-600);
    expect(rows(m, "column-on-ground").map((a) => a.id)).toEqual(["edge"]);
    expect(rows(m, "fence-on-ground").map((a) => a.id)).toEqual(["off"]);
    const onFloor = nodeAt(m, "L1/fence:off").shells.filter((s) => Math.min(...ysOf(s)) === 0);
    // The last picket on the floor is within one pitch of the slab's edge.
    const last = Math.max(...onFloor.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0)));
    expect(last).toBeGreaterThan(11_800_000);
    expect(last).toBeLessThan(12_050_000);
  });

  it("on a slanted seam too", () => {
    const m = buildMesh(sceneOf(veranda(slanted).replace(/^ {2}(column|furniture) .*$/gm, "")));
    expect(foot(m, "L1/fence:along")).toBe(0);
    expect(foot(m, "L1/fence:off")).toBe(-600);
  });
});

describe("surfaces of two storeys at one ground", () => {
  const yard = "outdoor deck id=yard at (9150,0) size 4000x6000";

  it("a deck at the cellar's floor and the drive over it do not share a plane", () => {
    const m = meshOf({ site: "ground -2300", cellar: yard });
    expect(sceneOf(house({ site: "ground -2300", cellar: yard })).meta.groundLevels).toEqual([0, 1]);
    expect(tops(m, "L0/outdoor:yard")).toEqual([0]);
    expect(tops(m, "L1/outdoor:drive")).toEqual([0.5]);
    // The garden overlaps the drive, and clears both.
    expect(tops(m, "L1/outdoor:garden")).toEqual([1]);
    expect(rows(m, "outdoor-overlap-lift").map((a) => [a.id, a.value])).toEqual([
      ["drive", 0.5],
      ["garden", 1],
    ]);
  });

  it("two surfaces that both moved do not either", () => {
    const m = meshOf({ site: "ground -2000", cellar: "outdoor lawn id=yard at (9150,0) size 4000x6000" });
    expect(tops(m, "L0/outdoor:yard")).toEqual([300]);
    expect(tops(m, "L1/outdoor:drive")).toEqual([300.5]);
  });

  it("a yard they do not overlap lifts nothing", () => {
    const m = meshOf({ site: "ground -2300", cellar: "outdoor deck id=yard at (-6150,5000) size 6000x3000" });
    expect(tops(m, "L1/outdoor:drive")).toEqual([0]);
  });
});

describe("posts and furniture outdoors", () => {
  it("a post with nothing over it moves whole; one under a balcony keeps its top; one on a deck stays", () => {
    const extra = `column id=free at (14000,2000) size 200x200
    column id=porch at (9500,2000) size 200x200
    column id=ondeck at (-1500,2000) size 200x200
    column id=indoors at (4000,4000) size 200x200`;
    const upper = `wall id=u exterior thickness 300 { (0,0) (9000,0) (9000,6000) (0,6000) close }
      room id=up at (0,0) size 9000x6000 label "Up"
      outdoor balcony id=b2 at (9150,1000) size 1500x3000`;
    const m = meshOf({ ground: extra, upper });
    expect(spans(m, "L1/column:free")).toEqual([[1700, 4300]]);
    expect(spans(m, "L1/column:porch")).toEqual([[1700, 4900]]);
    expect(spans(m, "L1/column:ondeck")).toEqual([[2300, 4900]]);
    expect(foot(m, "L1/column:indoors")).toBe(2300);
    expect(rows(m, "column-on-ground").map((a) => a.id)).toEqual(["free", "porch"]);
    // Over the floor, a loaded post is not lifted off its foot: the ground buries it.
    expect(spans(meshOf({ ground: extra, upper, site: "ground 300" }), "L1/column:porch")).toEqual([[2300, 4900]]);
  });

  it("a post under the slope of a roof goes down to the ground and still ends at the roof", () => {
    const extra = `roof overhang 1500 ridge x pitch 30 eaves 2750
    column id=p at (9800,2000) size 200x200`;
    const [with_, without] = [meshOf({ ground: extra }), meshOf({ ground: extra, site: "" })];
    expect(foot(without, "L1/column:p")).toBe(2300);
    expect(foot(with_, "L1/column:p")).toBe(1700);
    expect(top(with_, "L1/column:p")).toBe(top(without, "L1/column:p"));
    for (const s of nodeAt(with_, "L1/column:p").shells) expect(openEdges(s)).toBe(0);
  });

  it("a tree moves whole; a piece on the deck, in a room or hung on a wall stays", () => {
    const extra = `furniture tree id=t at (14000,3000) size 2000x2000
    furniture chair id=onDeck at (-1500,2000) size 500x500
    furniture sofa id=inRoom at (2000,2000) size 2000x900`;
    const [with_, without] = [meshOf({ ground: extra }), meshOf({ ground: extra, site: "" })];
    const key = "L1/furniture:t";
    expect(nodeAt(with_, key).shells.map((s) => s.positions.map((v, i) => (i % 3 === 1 ? v + 600_000 : v)))).toEqual(
      nodeAt(without, key).shells.map((s) => s.positions),
    );
    for (const k of ["L1/furniture:onDeck", "L1/furniture:inRoom"])
      expect(nodeAt(with_, k)).toEqual(nodeAt(without, k));
    expect(rows(with_, "furniture-on-ground").map((a) => [a.id, a.value])).toEqual([["t", 1700]]);
  });
});

describe("what the ledger points at", () => {
  it("names the stair that arrives on a surface on the ground, and is silent once the landing is a deck", () => {
    const stair = (kind: string): House => ({
      cellar: "stair id=out at (-3500,6000) size 1000x2500 dir up",
      ground: `outdoor ${kind} id=landing at (-4000,3500) size 2000x2500\n    outdoor lawn id=back at (-6000,8500) size 5000x3000`,
    });
    const said = rows(meshOf(stair("paving")), "outdoor-on-ground-at-stair");
    const names = (r: typeof said) => r.map((a) => [a.id, (a.value as { end: string }).end]);
    // Which of the two the climb ends on is the core's: exactly one of them.
    expect(said).toHaveLength(1);
    const [arrives] = names(said)[0] as [string, string];
    expect(names(said)).toEqual([[arrives, "head"]]);
    const swapped = house(stair("paving")).replace(/outdoor \w+ id=(landing|back)/g, "outdoor deck id=$1");
    expect(rows(buildMesh(sceneOf(swapped)), "outdoor-on-ground-at-stair")).toEqual([]);
  });

  it("says how far a house without a cellar hangs over the ground, as its elevation does", () => {
    const plan = (ground: number) => `plan "One" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "R"
  outdoor paving id=p at (8100,1000) size 3000x3000
  site { ground ${ground} }
}`;
    const gap = (g: number) => rows(buildMesh(sceneOf(plan(g))), "slab-over-ground-gap").map((a) => [a.field, a.value]);
    expect(gap(-600)).toEqual([["ground_gap_mm(L1)", 400]]);
    expect(gap(-150)).toEqual([]);
    expect(rows(meshOf({}), "slab-over-ground-gap")).toEqual([]);
    const drawn = drawView(plan(-600), { kind: "elevation", side: "bottom" });
    if (!drawn.ok) throw new Error(drawn.refusal.code);
    expect(drawn.svg).toContain("400 mm");
  });
});

describe("where a climb starts and ends beside a surface on the ground (card RM9.471)", () => {
  const rect = ([x, y, w, h]: readonly [number, number, number, number]) => ({
    outer: box(x * 1000, y * 1000, w * 1000, h * 1000) as Pt[],
  });
  // A 1000 mm wide flight of 3000 at (0,0), with a surface flush with each of its two ends.
  it.each([
    ["bottom", [1000, 3000], [0, 3000, 1000, 900], [0, -900, 1000, 900]],
    ["top", [1000, 3000], [0, -900, 1000, 900], [0, 3000, 1000, 900]],
    ["right", [3000, 1000], [3000, 0, 900, 1000], [-900, 0, 900, 1000]],
    ["left", [3000, 1000], [-900, 0, 900, 1000], [3000, 0, 900, 1000]],
  ] as const)("the foot at the %s: each end names the surface it meets", (foot, [w, h], low, high) => {
    const flight = { at: [0, 0], size: { w: w * 1000, h: h * 1000 }, foot };
    const up = { id: "s", dir: "up", flights: [flight] };
    const parts = new Map([
      ["low", { clear: [rect(low)] }],
      ["high", { clear: [rect(high)] }],
    ]);
    const ground = { at: () => true, zAt: () => 7, parts } as unknown as StoreyGround;
    const storey = (...stairs: unknown[]) => ({ stairs }) as unknown as Level;
    const met = (lv: Level, below?: Level) =>
      stairsOnGround(ground, below ? [below, lv] : [lv], below ? 1 : 0).map((m) => [m.surface, m.stair, m.end, m.z]);
    expect(met(storey(up))).toEqual([["low", "s", "foot", 7]]);
    expect(met(storey(), storey(up))).toEqual([["high", "s", "head", 7]]);
    // Written from both storeys it is one stair, and one that starts further down is not this storey's.
    expect(met(storey({ ...up, dir: "down" }), storey(up))).toEqual([["high", "s", "head", 7]]);
    expect(met(storey(), storey({ ...up, dir: "down" }))).toEqual([]);
  });
});

describe("a mirrored and a turned file", () => {
  const extra = (map: NonNullable<House["map"]>) =>
    `outdoor paving id=lot polygon ${poly(map, box(-4000, -4000, 22000, 16000))}
    outdoor lawn id=grass polygon ${poly(map, box(-4000, -4000, 22000, 16000))}
    fence id=through picket { ${poly(map, [
      [-3000, 2000],
      [12000, 2000],
    ])} }`;
  const facts = (map: NonNullable<House["map"]>) => {
    const m = meshOf({ map, ground: extra(map) });
    return [
      "outdoor:lot",
      "outdoor:grass",
      "outdoor:drive",
      "outdoor:garden",
      "outdoor:dk",
      "outdoor:bal",
      "fence:through",
    ].map((k) => {
      const heights = tops(m, `L1/${k}`);
      return [k, heights, k.startsWith("fence") ? 0 : heights.map((z) => Math.round(areaAt(m, `L1/${k}`, z) * 1e3))];
    });
  };
  it("give the same heights over the same areas", () => {
    const plain = facts(same);
    expect(plain[0]?.[1]).toHaveLength(2);
    expect(plain[1]?.[1]).toHaveLength(1);
    expect(facts((x, y) => [-x, y])).toEqual(plain);
    expect(facts((x, y) => [-y, x])).toEqual(plain);
  });
});

describe("the viewer's plane under a declared ground", () => {
  const svg = '<svg viewBox="0 0 100 100"></svg>';
  const groundOf = (m: Mesh3D) => replayPayload(m, { title: "t", svg }).ground;
  type Area = NonNullable<NonNullable<ReturnType<typeof groundOf>>["area"]>;
  const triangles = (a: Area): Pt[][] =>
    Array.from({ length: a.indices.length / 3 }, (_, t) =>
      [0, 1, 2].map((k): Pt => {
        const v = a.indices[3 * t + k] as number;
        return [(a.positions[3 * v] as number) / 1000, (a.positions[3 * v + 2] as number) / 1000];
      }),
    );
  const cross = (a: Pt, b: Pt, c: Pt): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const covers = (a: Area, p: Pt): boolean =>
    triangles(a).some(([u, v, w]) => {
      const s = [cross(u!, v!, p), cross(v!, w!, p), cross(w!, u!, p)];
      return s.every((x) => x > 0) || s.every((x) => x < 0);
    });
  const area = (a: Area): number => triangles(a).reduce((s, [u, v, w]) => s + Math.abs(cross(u!, v!, w!)) / 2e6, 0);

  it("lies at the declared height, open over the cellar, facing up", () => {
    const g = groundOf(meshOf({}));
    expect(g?.y).toBe(1_700_000);
    const a = g?.area as Area;
    expect(covers(a, [4511, 4507])).toBe(false);
    expect(covers(a, [15011, 4507])).toBe(true);
    // Upward in plan x, up, plan y is clockwise in plan numbers.
    expect(triangles(a).every(([u, v, w]) => cross(u!, v!, w!) < 0)).toBe(true);
    const xs = a.positions.filter((_, i) => i % 3 === 0).map((v) => v / 1000);
    const zs = a.positions.filter((_, i) => i % 3 === 2).map((v) => v / 1000);
    const whole = ((Math.max(...xs) - Math.min(...xs)) * (Math.max(...zs) - Math.min(...zs))) / 1e6;
    expect(area(a)).toBeCloseTo(whole - 9.3 * 9.3, 2);
    expect(Math.max(...xs)).toBeGreaterThanOrEqual(17_000 + GROUND_PLANE.marginMm);
  });

  it("is open over a sunken yard beside the cellar and over the stair that leads out of it", () => {
    const m = meshOf({
      cellar: `outdoor paving id=yard at (-3150,5000) size 3000x3000
    stair id=out at (-4500,5000) size 1000x3000 dir up`,
    });
    const a = groundOf(m)?.area as Area;
    expect(covers(a, [-1611, 6507])).toBe(false);
    expect(covers(a, [-4011, 6507])).toBe(false);
    expect(covers(a, [-1611, 9507])).toBe(true);
  });

  it("has a ledger row where it cannot be opened, and none where it can (card RM9.471)", () => {
    const scene = sceneOf(house({}));
    const said = () => rows(buildMesh(scene), "ground-plane-cut-unresolved").length;
    expect(said()).toBe(0);
    const original = slab.cutUnder;
    const cut = vi.spyOn(slab, "cutUnder").mockImplementation((p, region, mode) => {
      // The plane alone reaches this far.
      return p.outer.some(([x]) => x < -5_000_000) ? null : original(p, region, mode);
    });
    try {
      expect(said()).toBe(1);
    } finally {
      cut.mockRestore();
    }
  });

  it("is whole where nothing is below it, is not in an upper storey's view, and is today's with no `ground`", () => {
    const one = `plan "One" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "R"
  site { ground -600 }
}`;
    expect(groundOf(buildMesh(sceneOf(one)))).toEqual({ y: -600_000 });
    expect(groundOf(viewMesh(meshOf({}), 2))).toBeUndefined();
    expect(groundOf(meshOf({ site: "" }))).toEqual({ y: 0 });
  });
});

describe("a plan that writes no `ground`", () => {
  const plans = [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)].flatMap(([name, source]) => {
    const r = adaptPlan(source, { world: WORLD });
    return r.ok ? [[name, r.scene] as const] : [];
  });

  it("carries none of this: no storey at the ground, no plane, no row", () => {
    expect(plans.length).toBeGreaterThan(30);
    for (const [name, scene] of plans) {
      expect(scene.meta.groundLevels, name).toBeUndefined();
      const m = buildMesh(scene);
      expect("ground" in m, name).toBe(false);
      expect(
        m.assumptions.filter((a) => /-on-ground|slab-over-ground|ground-cut/.test(a.rule)),
        name,
      ).toEqual([]);
    }
  }, 60_000);

  it("builds the GLBs `main` built before this card, byte for byte", async () => {
    const glbs: Record<string, string> = {};
    for (const [name, scene] of plans)
      glbs[name] = sha256(await writeGlb(buildMesh(scene), { generator: PIN_GENERATOR }));
    expect(glbs).toEqual(NO_GROUND_GLBS);
  }, 60_000);

  it("a ground at the floor itself builds the same nodes, and one 600 mm lower does not", () => {
    let moved = 0;
    for (const [name, scene] of plans) {
      const first = scene.levels[0]!;
      const on = (z: number): Scene3D => ({
        ...scene,
        meta: { ...scene.meta, groundZ: z, groundLevels: [first.level] },
      });
      const nodes = JSON.stringify(buildMesh(scene).nodes);
      expect(JSON.stringify(buildMesh(on(first.elevation)).nodes) === nodes, name).toBe(true);
      if (JSON.stringify(buildMesh(on(first.elevation - 600_000)).nodes) !== nodes) moved++;
    }
    // The examples with something outdoors on their lowest storey.
    expect(moved).toBeGreaterThanOrEqual(3);
  }, 60_000);
});

describe("points on a surface of many corners (card RM9.440)", () => {
  /** A deck with `n` teeth, 50 mm wide and 1 m long, along x, and turned by the 3-4-5 triangle. */
  const comb = (n: number, turned: boolean): Pt[] => {
    const ring: Pt[] = [[0, -2_000_000]];
    ring.push([n * 100_000, -2_000_000]);
    for (let i = n - 1; i >= 0; i--)
      for (const [x, y] of [
        [i * 100_000 + 100_000, -500_000],
        [i * 100_000 + 50_000, -500_000],
        [i * 100_000 + 50_000, 500_000],
        [i * 100_000, 500_000],
      ] as const)
        ring.push([x, y]);
    return turned ? ring.map(([x, y]) => [x * 0.8 - y * 0.6, x * 0.6 + y * 0.8].map(Math.round) as Pt) : ring;
  };

  /** Within 2 µm of a side: every side read. */
  const nearSide = (p: Pt, ring: readonly Pt[]): boolean =>
    ring.some((a, i) => {
      const b = ring[(i + 1) % ring.length] as Pt;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]) <= 2;
    });

  it("are answered as the outline's own test answers them, from the few sides beside each", () => {
    for (const turned of [false, true])
      for (const n of [3, 40, 1000]) {
        const ring = comb(n, turned);
        const on = onSurface(ring);
        const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
        const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        let read = 0;
        const asked = 1500;
        for (let i = 0; i < asked; i++) {
          // Over the whole box and past it, by two steps that never fall in with the teeth.
          const p: Pt = [
            Math.round(x0 - 1000 + ((i * 0.618034) % 1) * (x1 - x0 + 2000)),
            Math.round(y0 - 1000 + ((i * 0.754878) % 1) * (y1 - y0 + 2000)),
          ];
          expect(
            on(p, (sides) => {
              read += sides;
            }),
            `${n}, ${p}`,
          ).toBe(where(p, ring) !== false);
        }
        expect(read / asked).toBeLessThan(turned ? 60 : 20);
        // A corner written twice is a side of no length, and changes nothing; a point just off a side is as a plain
        // reading of every side has it.
        const doubled = onSurface(ring.flatMap((q) => [q, q]));
        for (const [i, a] of ring.entries()) {
          // Every corner of the small ones, one in 37 of the large, so that all four of a tooth are met.
          for (const [dx, dy] of n === 1000 && i % 37
            ? []
            : ([
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
                [5, 0],
                [-5, 0],
                [0, 5],
                [0, -5],
                [40, -40],
              ] as Pt[])) {
            const q: Pt = [a[0] + dx, a[1] + dy];
            const is = where(q, ring) === true || nearSide(q, ring);
            expect([on(q), doubled(q)], `${n}, ${q}`).toEqual([is, is]);
          }
          expect(doubled(a)).toBe(true);
          const b = ring[(i + 1) % ring.length] as Pt;
          expect(on(a)).toBe(true);
          expect(on([Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)])).toBe(true);
        }
      }
  }, 60_000);
});

describe("a ground over the floor is open over what stays at the floor (card RM9.471)", () => {
  const deck = "outdoor deck id=terrace at (-6000,-6000) size 4000x3000";
  const lawn = "outdoor lawn id=lot at (-8000,-8000) size 8000x7000";
  /** Whether a node has a shell with its top over `z` mm that covers the point. */
  const over = (m: Mesh3D, key: string, z: number, p: Pt): boolean =>
    nodeAt(m, key).shells.some((s) => {
      if (Math.max(...ysOf(s)) <= z * 1000) return false;
      const at = (i: number): Pt => [s.positions[3 * i] as number, s.positions[3 * i + 2] as number];
      for (let i = 0; i < s.indices.length; i += 3)
        if (where([p[0] * 1000, p[1] * 1000], s.indices.slice(i, i + 3).map(at)) === true) return true;
      return false;
    });

  for (const [order, ground] of [
    ["before", `${lawn}\n${deck}`],
    ["after", `${deck}\n${lawn}`],
  ] as const)
    it(`a lawn written ${order} a deck does not cover it`, () => {
      const m = meshOf({ site: "ground 300", ground });
      expect(tops(m, "L1/outdoor:terrace")[0]).toBeGreaterThanOrEqual(2300);
      expect(over(m, "L1/outdoor:lot", 2400, [-4011, -4507])).toBe(false);
      expect(over(m, "L1/outdoor:lot", 2400, [-7011, -4507])).toBe(true);
      expect(areaAt(m, "L1/outdoor:lot", 2600)).toBeCloseTo(8 * 7 - 4 * 3, 6);
      expect(tops(m, "L1/outdoor:lot")).toHaveLength(1);
    });

  it("at the floor's own height, or under it, nothing is opened", () => {
    for (const site of ["ground 0", "ground -300"]) {
      const m = meshOf({ site, ground: `${lawn}\n${deck}` });
      expect(nodeAt(m, "L1/outdoor:lot").shells).toHaveLength(1);
    }
  });

  it("is open over a balcony, and over a lower storey's yard that is not at the ground", () => {
    const m = meshOf({
      site: "ground 300",
      cellar: "outdoor paving id=yard at (-6000,-6000) size 4000x3000",
      ground: `${lawn}\noutdoor lawn id=front at (1000,-3000) size 5000x2850`,
    });
    expect(over(m, "L1/outdoor:lot", 0, [-4011, -4507])).toBe(false);
    expect(areaAt(m, "L1/outdoor:front", 2600)).toBeCloseTo(5 * 2.85 - 3 * 1.2, 6);
  });

  it("a lawn wholly under a deck goes back to the floor", () => {
    const m = meshOf({
      site: "ground 300",
      ground:
        "outdoor lawn id=lot at (-5500,-5500) size 1000x1000\noutdoor deck id=terrace at (-6000,-6000) size 4000x3000",
    });
    expect(tops(m, "L1/outdoor:lot")).toEqual([2300]);
  });
});
