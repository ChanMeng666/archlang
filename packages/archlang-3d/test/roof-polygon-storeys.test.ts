/**
 * A `roof polygon` with planes over a storey above its own, in 3D alone (card RM9.420). The core carries a `roof
 * overhang` up and leaves a polygon out (it may be a canopy); `scene3d/polygon-carry.ts` lets one act on a storey
 * when it covers a whole room alone or together with others. Heights are worked out from the plan's own numbers.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePlan } from "@chanmeng666/archlang";
import type { RRoof } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, buildScene3D, drawView, type Mesh3D, validateScene3D } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import * as proud from "../src/mesh/proud.js";
import { RoofCuts, roofField, roofsOver } from "../src/mesh/roof.js";
import * as slab from "../src/mesh/slab.js";
import { checkShells } from "../src/node.js";
import { carryPolygons, writtenPolygons } from "../src/scene3d/polygon-carry.js";
import type { Level } from "../src/scene3d/types.js";
import { sectionView } from "../src/section/view.js";
import { orientations } from "./attic-plans.js";
import { WORLD } from "./corpus.js";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const fixture = (name: string): string => readFileSync(join(DIR, `${name}.arch`), "utf8");
/** The reporter's plan: a 40° gable from y -650 to 7650, eaves 1300 there; the attic floor 2600 up, y 1500…5500. */
const ATTIC = fixture("polygon-attic");
const ROOF = "roof polygon (-650,-650) (9650,-650) (9650,7650) (-650,7650) ridge x pitch 40 eaves 1300";
const T40 = Math.tan((40 * Math.PI) / 180);
/** The roof's underside over the lower floor at y on its north slope, and at the ridge. */
const under = (y: number, eaves = 1300): number => eaves + (y + 650) * T40 - 150;
const PEAK = under(3500);
/** An attic wall or its flat roof where nothing acts: 2600 + 1900, and the slab on it. */
const FLAT: [number, number] = [4500, 4650];

/** `src` with each of `pairs` replaced; a text that is not there fails. */
function change(src: string, ...pairs: Array<[string, string]>): string {
  return pairs.reduce((s, [a, b]) => {
    expect(s).toContain(a);
    return s.replace(a, b);
  }, src);
}

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, storeys: r.storeys, mesh };
}
/** A node's points as [plan x, plan y, z] in mm; none when it is not built. */
const pointsOf = (m: Mesh3D, key: string): Array<[number, number, number]> =>
  (m.nodes.find((n) => n.key === key)?.shells ?? []).flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i): [number, number, number] => [
      (s.positions[3 * i] as number) / 1000,
      (s.positions[3 * i + 2] as number) / 1000,
      (s.positions[3 * i + 1] as number) / 1000,
    ]),
  );
const top = (m: Mesh3D, key: string): number => Math.max(...pointsOf(m, key).map((p) => p[2]));
const range = (m: Mesh3D, key: string, axis: 0 | 1 | 2): [number, number] => {
  const v = pointsOf(m, key).map((p) => p[axis]);
  return [Math.min(...v), Math.max(...v)];
};
const flatOver = (m: Mesh3D): boolean => m.nodes.some((n) => n.key === "L2/roof:roof");
const rows = (m: Mesh3D, rule: string) => m.assumptions.filter((a) => a.rule === rule).map((a) => [a.id, a.field]);
const READ = "roof-over-storey-above";
const UNREAD = "roof-over-storey-above-not-read";
const UNRESOLVED = "roof-polygon-carry-unresolved";

/** Refuse just the two-outline cut, including its general fallback. */
function unresolvedPair(src: string, seam: number) {
  const original = slab.cutUnder;
  const failed = new Set<string>();
  const cut = vi.spyOn(slab, "cutUnder").mockImplementation((area, roofs, mode) => {
    // The cut for undrawn floor can also have two outlines. Fail only this pair of roof halves.
    if (
      roofs.length === 2 &&
      (mode === "roof" || mode === "roof-opening") &&
      roofs.every((r) => r.outer.some(([x]) => x === seam * 1000))
    ) {
      failed.add(mode);
      return null;
    }
    return original(area, roofs, mode);
  });
  try {
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(failed).toEqual(new Set(["roof-opening", "roof"]));
    return r.scene;
  } finally {
    cut.mockRestore();
  }
}

describe("the reporter's attic under a polygon", () => {
  it("cuts both gables to the planes, lays no flat roof and says which roof it read", () => {
    const { scene, mesh } = built(ATTIC);
    expect(scene.levels[1]?.carried).toEqual([
      { level: 1, roof: 0, drop: 2_600_000, box: [-650_000, -650_000, 9_650_000, 7_650_000], polygon: true },
    ]);
    expect(PEAK).toBeCloseTo(4632.26, 2);
    for (const id of ["west", "east"]) {
      expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
      const end = pointsOf(mesh, `L2/wall:${id}`).filter((p) => p[1] === 1350);
      expect(Math.max(...end.map((p) => p[2])), id).toBeCloseTo(under(1350), 2);
    }
    expect(flatOver(mesh)).toBe(false);
    expect(rows(mesh, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(rows(mesh, UNREAD)).toEqual([]);
  });

  it("gives what the same planes give as a `roof overhang`, in the mesh and in a section across the attic", () => {
    // 1720 at the outer wall face, 500 in from the outline's edge.
    const polygon = change(ATTIC, ["eaves 1300", "eaves 1300.45"]);
    const overhang = change(ATTIC, [ROOF, "roof overhang 500 ridge x pitch 40 eaves 1720"]);
    const [a, b] = [built(polygon).mesh, built(overhang).mesh];
    for (const key of ["L2/wall:west", "L2/wall:east"]) expect(Math.abs(top(a, key) - top(b, key))).toBeLessThan(0.01);
    expect(a.nodes.map((n) => n.key)).toEqual(b.nodes.map((n) => n.key));
    const notes = (src: string) => {
      const marked = change(src, ["units mm\n", "units mm\n  section A (4500,-1000)->(4500,8000) look west\n"]);
      const d = drawView(marked, { kind: "section", at: "A" }, { world: WORLD });
      if (!d.ok) throw new Error(d.refusal.message);
      return d.notes.map((n) => n.en);
    };
    expect(notes(polygon)).toEqual(notes(overhang));
    expect(notes(polygon).join(" ")).not.toContain("flat one is assumed");
  });

  it.each(orientations)("%s", (_, transform) => {
    const turned = transform(1, 0)[0] === 0;
    const at = (s: string) => s.replace(/\((-?\d+),(-?\d+)\)/g, (_m, x, y) => `(${transform(Number(x), Number(y))})`);
    const src = at(
      change(
        ATTIC,
        ["room id=attic at (0,1500) size 9000x4000", "room id=attic polygon (0,1500) (9000,1500) (9000,5500) (0,5500)"],
        ["room id=main at (0,0) size 9000x7000", "room id=main polygon (0,0) (9000,0) (9000,7000) (0,7000)"],
        ["ridge x", turned ? "ridge y" : "ridge x"],
      ),
    );
    const { mesh } = built(src);
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("leaves a wall with a height of its own standing through the roof", () => {
    const { mesh } = built(
      change(ATTIC, ["wall id=west exterior thickness 300", "wall id=west exterior thickness 300 height 2300"]),
    );
    expect(top(mesh, "L2/wall:west")).toBe(4900);
    expect(top(mesh, "L2/wall:east")).toBeCloseTo(PEAK, 2);
  });

  it("acts from its own thickness above the attic's floor on, and not a millimetre under", () => {
    // At 20° the ridge is 4150 in from the eaves line; the underside there is `rise` over the attic's floor.
    const eavesFor = (rise: number): string => (2600 + rise + 150 - 4150 * Math.tan(Math.PI / 9)).toFixed(3);
    const at = (rise: number) => built(change(ATTIC, ["pitch 40 eaves 1300", `pitch 20 eaves ${eavesFor(rise)}`]));
    expect(at(149).scene.levels[1]).not.toHaveProperty("carried");
    expect(top(at(149).mesh, "L2/wall:west")).toBe(FLAT[0]);
    expect(top(at(151).mesh, "L2/wall:west")).toBeCloseTo(2751, 1);
  });

  it("elevations draw it as they draw the same planes of a `roof overhang`, with no flat roof's edge", () => {
    const seen = (src: string) => {
      const c = collectMesh(built(src).scene);
      return (["up", "down", "left", "right"] as const).map(
        (look) => sectionView(c, { kind: "elevation", look }).lines,
      );
    };
    const polygon = seen(change(ATTIC, ["eaves 1300", "eaves 1300.45"]));
    const overhang = seen(change(ATTIC, [ROOF, "roof overhang 500 ridge x pitch 40 eaves 1720"]));
    const canopy = seen(change(ATTIC, [" ridge x pitch 40 eaves 1300", ""]));
    const flat = 4_650_000;
    polygon.forEach((lines, k) => {
      expect(lines.map((l) => l.kind)).toEqual(overhang[k]?.map((l) => l.kind));
      lines.forEach((l, n) => {
        const o = overhang[k]?.[n];
        // The two eaves differ by less than 10 µm.
        for (const at of ["u0", "u1", "z0", "z1"] as const) expect(Math.abs(l[at] - (o?.[at] ?? NaN))).toBeLessThan(10);
        expect(l.z1).not.toBe(flat);
      });
      expect(canopy[k]?.some((l) => l.z1 === flat)).toBe(true);
    });
  });

  it("on a plan turned 37°, a roof that ends on the room's edge leaves no strip of flat roof there", () => {
    const [c, s] = [Math.cos((37 * Math.PI) / 180), Math.sin((37 * Math.PI) / 180)];
    const src = change(
      ATTIC,
      ["(9650,-650) (9650,7650)", "(9000,-650) (9000,7650)"],
      ["room id=attic at (0,1500) size 9000x4000", "room id=attic polygon (0,1500) (9000,1500) (9000,5500) (0,5500)"],
      ["room id=main at (0,0) size 9000x7000", "room id=main polygon (0,0) (9000,0) (9000,7000) (0,7000)"],
      ["ridge x pitch 40", "edges eave verge eave verge pitch 40"],
    ).replace(
      /\((-?\d+),(-?\d+)\)/g,
      (_m, x, y) => `(${(Number(x) * c - Number(y) * s).toFixed(3)},${(Number(x) * s + Number(y) * c).toFixed(3)})`,
    );
    const { mesh } = built(src);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 1);
    expect(flatOver(mesh)).toBe(false);
  });

  it("takes an attic as wide as the house in to where the roof meets its floor", () => {
    const { mesh } = built(
      change(
        ATTIC,
        ["at (0,1500) size 9000x4000", "at (0,0) size 9000x7000"],
        ["(0,1500) (0,5500)", "(0,0) (0,7000)"],
        ["(9000,1500) (9000,5500)", "(9000,0) (9000,7000)"],
      ),
    );
    const foot = (2600 + 150 - 1300) / T40 - 650;
    const [from, to] = range(mesh, "L2/wall:west", 1);
    expect(from).toBeCloseTo(foot, 2);
    expect(to).toBeCloseTo(7000 - foot, 2);
  });
});

const PORCH = "roof polygon (-650,-2000) (9650,-2000) (9650,1700) (-650,1700) rise down pitch 20 eaves 2500";
/** Each stays as it was: the attic's gables at the storey height, and the reason why. */
const STILL: ReadonlyArray<readonly [name: string, src: string, unread: boolean, assumed: boolean]> = [
  ["a flat canopy", change(ATTIC, [" ridge x pitch 40 eaves 1300", ""]), false, true],
  ["a pitched porch 200 mm over the wall line", change(ATTIC, [ROOF, PORCH]), true, true],
  [
    "a polygon over half of the room",
    change(ATTIC, ["(9650,-650) (9650,7650)", "(4500,-650) (4500,7650)"]),
    true,
    true,
  ],
  [
    "a polygon 1 mm short of the room",
    change(ATTIC, ["(9650,-650) (9650,7650)", "(8999,-650) (8999,7650)"]),
    true,
    true,
  ],
  [
    "an attic with a flat outline of its own",
    change(ATTIC, ["room id=attic", "roof polygon (-200,1300) (9200,1300) (9200,5700) (-200,5700)\n    room id=attic"]),
    true,
    false,
  ],
];

describe("what does not act", () => {
  it.each(STILL)("%s", (_, src, unread, assumed) => {
    const { scene, mesh } = built(src);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBe(FLAT[0]);
    expect(rows(mesh, UNREAD).length > 0).toBe(unread);
    expect(flatOver(mesh)).toBe(assumed);
  });

  it("a polygon that ends exactly on the room's edge acts", () => {
    const { mesh } = built(change(ATTIC, ["(9650,-650) (9650,7650)", "(9000,-650) (9000,7650)"]));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
  });

  it("a storey height the plan does not write, on the `level` or on the plan", () => {
    const bare = change(ATTIC, ['"Upper floor" height 2600', '"Upper floor"']);
    const { scene, mesh } = built(bare);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(rows(mesh, UNREAD)).toEqual([["roof_1", "over(L2)"]]);
    expect(built(change(bare, ["units mm", "units mm\n  height 2600"])).scene.levels[1]?.carried).toHaveLength(1);
  });

  it("an attic with a pitched roof of its own keeps the model it has", () => {
    const own = change(ATTIC, ["room id=attic", `${ROOF.replace("eaves 1300", "eaves 100")}\n    room id=attic`]);
    const { scene, mesh } = built(own);
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(2600 + under(3500, 100), 2);
  });

  it("a `roof overhang` that the core refuses to carry is never taken for a polygon", () => {
    const { scene, mesh } = built(
      change(ATTIC, [ROOF, "roof overhang 500 wall shell edges eave eave eave eave pitch 40 eaves 1720"]),
    );
    expect(scene.levels[0]?.roofs[0]?.planes?.length).toBe(4);
    // It covers the whole attic room and rises above its floor: written as a polygon it would act.
    expect(scene.levels[1]).not.toHaveProperty("carried");
    expect(top(mesh, "L2/wall:west")).toBe(FLAT[0]);
    expect(flatOver(mesh)).toBe(true);
  });
});

describe("a wing and a terrace", () => {
  it("each roof acts inside its own outline: the wing's gable under its polygon, the main ones under the overhang", () => {
    const { scene, mesh } = built(fixture("polygon-wing"));
    expect(scene.levels[1]?.carried?.map((c) => [c.roof, c.polygon])).toEqual([
      [0, undefined],
      [1, true],
    ]);
    // Eaves 1500 at x 2350, 45°: 2650 to the ridge at x 5000.
    expect(top(mesh, "L2/wall:south")).toBeCloseTo(1500 + 2650 - 150, 2);
    // Eaves 1720 at the wall's outer face, y -150.
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`), id).toBeCloseTo(1720 + 3650 * T40 - 150, 2);
    expect(rows(mesh, UNREAD)).toEqual([]);
    expect(flatOver(mesh)).toBe(false);
  });

  it("cut back over a terrace, the gable stands under the roof, the parapet stays, and nothing roofs the terrace", () => {
    const { mesh } = built(fixture("polygon-terrace"));
    expect(top(mesh, "L2/wall:east")).toBeCloseTo(PEAK, 2);
    expect(top(mesh, "L2/wall:parapet")).toBe(3500);
    expect(flatOver(mesh)).toBe(false);
    // Joined to the gable, the parapet and the gable are one outline round the terrace.
    const joined = change(fixture("polygon-terrace"), [
      "(7300,0) (9000,0) (9000,7000) (7300,7000)",
      "(6500,1500) (9000,1500) (9000,5500) (6500,5500)",
    ]);
    expect(flatOver(built(joined).mesh)).toBe(false);
  });
});

describe("a roof over part of a storey", () => {
  const rooms = (walls: string): string =>
    change(
      ATTIC,
      ["(9650,-650) (9650,7650)", "(4500,-650) (4500,7650)"],
      [
        'room id=attic at (0,1500) size 9000x4000 label "Attic" uses storage',
        'room id=attic at (0,1500) size 4500x4000 label "A" uses storage\n    room id=beside at (4500,1500) size 4500x4000 label "B" uses storage',
      ],
      ["wall id=west exterior thickness 300 { (0,1500) (0,5500) }", walls],
    );

  it("acts on the room it covers, and the other keeps its walls and its flat roof", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (0,1500) (0,5500) }"));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
    expect(top(mesh, "L2/wall:east")).toBe(FLAT[0]);
    expect(range(mesh, "L2/roof:roof", 2)).toEqual(FLAT);
    expect(range(mesh, "L2/roof:roof", 0)).toEqual([4500, 9150]);
  });

  it("a wall mostly under it has both heights: the slope where covered, its storey's past the edge", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (0,2500) (7150,2500) }"));
    const points = pointsOf(mesh, "L2/wall:west");
    const capAt = (x: number, y: number): number =>
      Math.max(...points.filter((p) => p[0] === x && p[1] === y).map((p) => p[2]));
    for (const y of [2350, 2650]) {
      expect(capAt(-150, y), `covered, y ${y}`).toBeCloseTo(under(y), 2);
      expect(capAt(7150, y), `past it, y ${y}`).toBe(FLAT[0]);
    }
  });

  it("a wall with half or less of it under the roof keeps its height, and the ledger says it goes through", () => {
    const { mesh } = built(rooms("wall id=west exterior thickness 300 { (2000,2500) (9000,2500) }"));
    expect(range(mesh, "L2/wall:west", 2)).toEqual([2600, FLAT[0]]);
    expect(rows(mesh, "wall-through-roof")).toContainEqual(["west", "top_mm(L2)"]);
  });
});

/** The attic fixture's house with another roof and another storey above. */
const house = (roof: string, attic: string): string =>
  `${change(ATTIC, [ROOF, roof]).split("  level 2")[0]}  level 2 "Attic" height 1900 {\n${attic}\n  }\n}\n`;
const roofTo = (x0: number, x1: number, eaves = 1300): string =>
  `roof polygon (${x0},-650) (${x1},-650) (${x1},7650) (${x0},7650) ridge x pitch 40 eaves ${eaves}`;
/** Whether a flat slab lies over the plan point (mm). */
function slabAt(m: Mesh3D, x: number, y: number, key = "L2/roof:roof"): boolean {
  const n = m.nodes.find((o) => o.key === key);
  return (n?.shells ?? []).some(({ positions: p, indices }) => {
    for (let i = 0; i < indices.length; i += 3) {
      const t = [0, 1, 2].map((k) => {
        const v = 3 * (indices[i + k] as number);
        return [(p[v] as number) / 1000 - x, (p[v + 2] as number) / 1000 - y] as const;
      });
      const turn = t.map((a, k) => {
        const b = t[(k + 1) % 3] as readonly [number, number];
        return a[0] * b[1] - a[1] * b[0];
      });
      if (turn.some((c) => c !== 0) && (turn.every((c) => c >= 0) || turn.every((c) => c <= 0))) return true;
    }
    return false;
  });
}
const GABLES = `wall id=west exterior thickness 300 { (0,1500) (0,5500) }
    wall id=east exterior thickness 300 { (9000,1500) (9000,5500) }`;
const RING = "wall id=shell2 exterior thickness 300 { (0,1500) (9000,1500) (9000,5500) (0,5500) close }";
const STORE = 'room id=store at (0,1500) size 3000x4000 label "Store" uses storage';

describe("floor the plan draws no room for", () => {
  const landing = (extra: string) =>
    house(
      `${roofTo(-650, 4500)}\n${roofTo(4500, 9650)}`,
      `${RING}
    room id=store1 at (0,1500) size 3000x4000 label "Store 1" uses storage
    room id=store2 at (6000,1500) size 3000x4000 label "Store 2" uses storage
    ${extra}`,
    );
  const wc = 'room id=wc at (4000,3000) size 1000x1000 label "WC" uses storage';

  it.each([
    ["between two stores", "", 0],
    ["around the WC on the seam", wc, 1],
  ] as const)("joins two acting roofs over the undrawn landing %s", (_, extra, holes) => {
    const { scene, mesh } = built(landing(extra));
    const attic = scene.levels[1];
    expect(attic?.undrawn).toHaveLength(1);
    expect(attic?.undrawn?.[0]?.holes ?? []).toHaveLength(holes);
    expect(attic?.carried?.map((c) => c.outlinedAreas)).toEqual([undefined, undefined]);
    expect(rows(mesh, "roof-polygon-carry-allowance")).toEqual([]);
    expect(rows(mesh, READ)).toHaveLength(2);
    expect(top(mesh, "L2/wall:shell2")).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("leaves an unresolved landing alone without losing the roofs over the stores or blaming the allowance", () => {
    const original = slab.cutUnder;
    const cut = vi
      .spyOn(slab, "cutUnder")
      .mockImplementation((area, roofs, mode) =>
        area.holes?.length && roofs.length === 2 ? null : original(area, roofs, mode),
      );
    try {
      const r = adaptPlan(landing(wc), { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.scene.levels[1]?.carried?.map((c) => c.outlinedAreas)).toEqual([[0], [0]]);
      expect(r.scene.meta.assumptions.filter((a) => a.rule === UNRESOLVED)).toMatchObject([
        { field: "coverage(L2)", value: { undrawn: 0, step: "union" } },
      ]);
      expect(r.scene.meta.assumptions.some((a) => a.rule === "roof-polygon-carry-allowance")).toBe(false);
    } finally {
      cut.mockRestore();
    }
  });

  it.each([
    ["alone", ""],
    ["beside a second, uncovered room", 'room id=far at (6000,1500) size 3000x4000 label "Far" uses storage'],
  ])("keeps its flat roof %s", (_, more) => {
    const { mesh } = built(house(roofTo(-650, 3000), `${RING}\n${STORE}\n${more}`));
    expect(range(mesh, "L2/roof:roof", 2)).toEqual(FLAT);
    for (const x of [3200, 4500, 5900, 6100, 8800]) expect(slabAt(mesh, x, 3500), `x ${x}`).toBe(true);
    for (const x of [500, 1500, 2900]) expect(slabAt(mesh, x, 3500), `x ${x}`).toBe(false);
  });

  it("keeps the undrawn floor between opposite knee walls even when they are longer than the gables", () => {
    const knees = `wall id=north exterior thickness 300 height 900 { (0,1500) (9000,1500) }
    wall id=south exterior thickness 300 height 900 { (9000,5500) (0,5500) }`;
    const src = house(roofTo(-650, 3200), `${GABLES}\n${knees}\n${STORE}`);
    const { scene, mesh } = built(src);
    expect(scene.levels[1]?.carried?.[0]?.outlinedAreas).toEqual([0]);
    expect(slabAt(mesh, 7000, 3500)).toBe(true);
    expect(slabAt(mesh, 1500, 3500)).toBe(false);
    for (const id of ["north", "south"]) expect(top(mesh, `L2/wall:${id}`)).toBe(3500);
  });

  it.each([2, 20, 500])("knee walls %i mm out of parallel are still no parapet (RM9.493)", (off) => {
    const knees = `wall id=north exterior thickness 300 height 900 { (0,1500) (9000,${1500 + off}) }
    wall id=south exterior thickness 300 height 900 { (9000,5500) (0,5500) }`;
    const { mesh } = built(house(roofTo(-650, 3200), `${GABLES}\n${knees}\n${STORE}`));
    expect(slabAt(mesh, 7000, 3500)).toBe(true);
  });

  it.each([16_000, 20_000, 33_000])("leaves a pointed parapet open with its tip at x %i (RM9.499)", (x) => {
    // Two sides meeting at the tip, 2 atan(2000 / (x - 3000)), on both sides of 15 degrees.
    const walls = `wall id=gable exterior thickness 300 { (3000,1500) (3000,5500) }
      wall id=west exterior thickness 300 { (0,1500) (0,5500) }
      wall id=parapet exterior thickness 300 height 900 { (3000,1500) (${x},3500) (3000,5500) }`;
    const { scene, mesh } = built(house(roofTo(-650, 3650), `${walls}\n${STORE}`));
    expect(scene.levels[1]?.carried).toHaveLength(1);
    expect(flatOver(mesh)).toBe(false);
    expect(top(mesh, "L2/wall:parapet")).toBe(3500);
  });

  it("recognises an unlabelled terrace where the low parapet turns round the end", () => {
    const bare = fixture("polygon-terrace")
      .split("\n")
      .filter((line) => !line.includes("outdoor deck"))
      .join("\n");
    const joined = change(bare, [
      "(7300,0) (9000,0) (9000,7000) (7300,7000)",
      "(6500,1500) (9000,1500) (9000,5500) (6500,5500)",
    ]);
    for (const src of [bare, joined]) {
      const { mesh } = built(src);
      expect(top(mesh, "L2/wall:parapet")).toBe(3500);
      expect(flatOver(mesh)).toBe(false);
    }
  });

  it("keeps it over a low rail inside, and has none where lower walls close it off", () => {
    const rail = "wall id=rail partition thickness 100 height 900 { (5000,2500) (5000,4500) }";
    const inside = built(house(roofTo(-650, 3000), `${RING}\n${STORE}\n${rail}`)).mesh;
    for (const x of [4900, 5000, 5100]) expect(slabAt(inside, x, 3500), `x ${x}`).toBe(true);
    const parapet = `wall id=gable exterior thickness 300 { (3000,1500) (3000,5500) }
    wall id=west exterior thickness 300 { (0,1500) (0,5500) }
    wall id=parapet exterior thickness 300 height 900 { (3000,1500) (9000,1500) (9000,5500) (3000,5500) }`;
    const terrace = built(house(roofTo(-650, 3650), `${parapet}\n${STORE}`)).mesh;
    expect(top(terrace, "L2/wall:gable")).toBeCloseTo(PEAK, 2);
    expect(flatOver(terrace)).toBe(false);
  });
});

describe("walls beside floor the plan draws no room for", () => {
  it("a partition stands up to the flat roof over the landing, and on to the planes where they are higher", () => {
    const mid = "wall id=mid partition thickness 100 { (3000,1650) (3000,5350) }";
    const { scene, mesh } = built(house(roofTo(-650, 3200), `${RING}\n${STORE}\n${mid}`));
    expect(scene.levels[1]?.undrawn).toHaveLength(1);
    expect(scene.levels[1]?.carried?.[0]?.outlinedAreas).toEqual([0]);
    const at = (y: number) => Math.max(...pointsOf(mesh, "L2/wall:mid").flatMap((p) => (p[1] === y ? [p[2]] : [])));
    expect([at(1650), at(5350)]).toEqual([FLAT[0], FLAT[0]]);
    expect(at(3500)).toBeCloseTo(PEAK, 2);
    for (const x of [3100, 3300, 8000]) for (const y of [1700, 5300]) expect(slabAt(mesh, x, y)).toBe(true);
    expect(slabAt(mesh, 2000, 3500)).toBe(false);
  });

  const CUPBOARD = 'room id=cupboard at (0,200) size 2000x1300 label "Cupboard" uses storage';
  const FRONT = "wall id=front exterior thickness 300 { (0,1500) (9000,1500) }";
  const BACK = "wall id=back exterior thickness 300 { (0,5500) (9000,5500) }";
  /** A loft drawn to the walls' faces ends 300 short of the corner, as floor with no room does. */
  const FACES = 'room id=loft at (150,1650) size 8700x3700 label "Loft" uses storage';
  it.each([
    ["four walls", `${FRONT}\n${BACK}\n${GABLES}`, "front"],
    ["one closed run", RING, "shell2"],
    ["a thin front between thick gables", `${FRONT.replace("300", "100")}\n${BACK}\n${GABLES}`, "front"],
    ["a room drawn to the walls' faces", `${FACES}\n${FRONT}\n${BACK}\n${GABLES}`, "front"],
  ])("a porch over a cupboard leaves the loft behind its walls and its whole slab: %s", (_, walls, id) => {
    const { mesh } = built(house(PORCH, `${CUPBOARD}\n${walls}`));
    expect(new Set(pointsOf(mesh, `L2/wall:${id}`).map((p) => p[2]))).toEqual(new Set([2600, FLAT[0]]));
    for (const x of [1000, 8000]) for (const y of [1460, 1540, 1800]) expect(slabAt(mesh, x, y)).toBe(true);
  });

  it("floor the roof covers whole is shaped as a room is: no flat roof is left", () => {
    const { scene, mesh } = built(house(roofTo(-650, 9650), `${RING}\n${STORE}`));
    expect(scene.levels[1]?.undrawn).toHaveLength(1);
    expect(scene.levels[1]?.carried?.[0]?.outlinedAreas).toBeUndefined();
    expect(flatOver(mesh)).toBe(false);
  });

  it("a carry names only areas its level has", () => {
    const { scene } = built(house(roofTo(-650, 3200), `${RING}\n${STORE}`));
    const lv = scene.levels[1] as Level;
    const bad = { ...scene, levels: [scene.levels[0], { ...lv, undrawn: undefined }] };
    delete (bad.levels[1] as Partial<Level>).undrawn;
    expect(validateScene3D(bad).map((e) => e.path)).toEqual(["/levels/1/carried/0/outlinedAreas/0"]);
  });
});

describe("a room the roof only laps", () => {
  const CUPBOARD = 'room id=cupboard at (0,200) size 2000x1300 label "Cupboard" uses storage';
  const MAIN = 'room id=attic at (0,1500) size 9000x4000 label "Attic" uses storage';
  it.each([
    ["one wall between", `wall id=front exterior thickness 300 { (0,1500) (9000,1500) }\n${GABLES}`, "front"],
    ["the main room's walls one closed run", RING, "shell2"],
  ])("a porch over a cupboard leaves the main room its walls and its whole slab: %s", (_, walls, id) => {
    const { scene, mesh } = built(house(PORCH, `${CUPBOARD}\n${MAIN}\n${walls}`));
    expect(scene.levels[1]?.carried?.[0]?.outlinedRooms).toEqual(["attic"]);
    const tops = pointsOf(mesh, `L2/wall:${id}`).map((p) => p[2]);
    expect(new Set(tops)).toEqual(new Set([2600, FLAT[0]]));
    // Over the wall's outer and inner half and just inside the room: no strip is open.
    for (const x of [1000, 3000, 8000])
      for (const y of [1400, 1600, 1690, 1800]) expect(slabAt(mesh, x, y), `${x},${y}`).toBe(true);
  });

  const ROOMS = `room id=a at (0,1500) size 4500x4000 label "A" uses storage
    room id=b at (4500,1500) size 4500x4000 label "B" uses storage
    wall id=mid partition thickness 100 { (4500,1600) (4500,5400) }
    ${GABLES}`;

  it.each([
    ["low", 1300],
    ["steep enough to pass the storey's height over most of it", 2200],
  ])("the wall between two rooms closes both, up to the flat roof and up to the planes: %s", (_, eaves) => {
    const { mesh } = built(house(roofTo(-650, 4800, eaves), ROOMS));
    const mid = pointsOf(mesh, "L2/wall:mid");
    const at = (y: number) => Math.max(...mid.filter((p) => p[1] === y).map((p) => p[2]));
    expect(at(1600)).toBeCloseTo(Math.max(FLAT[0], under(1600, eaves)), 2);
    expect(at(3500)).toBeCloseTo(under(3500, eaves), 2);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(under(3500, eaves), 2);
    expect(top(mesh, "L2/wall:east")).toBe(FLAT[0]);
    for (const x of [4600, 4700, 6000, 8900]) expect(slabAt(mesh, x, 2000), `x ${x}`).toBe(true);
    expect(slabAt(mesh, 3000, 2000)).toBe(false);
  });

  it.each([
    ["alike", 1300, 1300],
    ["the first higher", 2200, 1300],
    ["the second higher", 1300, 2200],
  ])("two roofs side by side, each past the wall between: it follows the higher, %s", (_, first, second) => {
    const { mesh } = built(house(`${roofTo(-650, 5000, first)}\n    ${roofTo(4000, 9650, second)}`, ROOMS));
    const mid = pointsOf(mesh, "L2/wall:mid");
    const high = Math.max(first, second);
    for (const y of [1600, 3500])
      expect(Math.max(...mid.filter((p) => p[1] === y).map((p) => p[2])), `y ${y}`).toBeCloseTo(under(y, high), 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("cuts only the depth where the sloping roof enters the neighbouring flat slab", () => {
    // The slope is 150 mm thick, and the flat slab runs from 4500 to 4650. The roof top
    // crosses that solid between 4500 and 4800 mm. The bottom of the attic is at 2600.
    const { mesh } = built(house(roofTo(-650, 4800, 2200), ROOMS));
    const yAt = (z: number) => (z - 2200) / T40 - 650;
    for (const z of [4450, 4550, 4750, 4850]) {
      for (const y of [yAt(z), 7000 - yAt(z)]) {
        expect(slabAt(mesh, 4700, y), `lap at ${z}`).toBe(z < 4500 || z > 4800);
        expect(slabAt(mesh, 4900, y), `past the verge at ${z}`).toBe(true);
      }
    }
    expect(rows(mesh, "roof-default-cut-unresolved")).toEqual([]);
  });

  const besideOverhang = (first: boolean, end: number, eaves: number, rooms: string) => {
    const overhang = "roof overhang 500 wall shell ridge x pitch 40 eaves 1720";
    const polygon = roofTo(-650, end, eaves);
    const roofs = first ? [overhang, polygon] : [polygon, overhang];
    return change(
      house(roofs.join("\n"), rooms),
      ["(0,0) (9000,0) (9000,7000) (0,7000)", "(4500,0) (9000,0) (9000,7000) (4500,7000)"],
      ["at (0,0) size 9000x7000", "at (4500,0) size 4500x7000"],
    );
  };

  it.each([true, false])("closes the wall up to the higher neighbour with the overhang first: %s", (first) => {
    for (const eaves of [900, 2050]) {
      const { mesh } = built(besideOverhang(first, 4800, eaves, ROOMS));
      const ridge = Math.max(under(3500, eaves), 1720 + 3650 * T40 - 150);
      expect(top(mesh, "L2/wall:mid")).toBeCloseTo(ridge, 2);
      expect(top(mesh, "L2/wall:west")).toBeCloseTo(under(3500, eaves), 2);
      expect(top(mesh, "L2/wall:east")).toBeCloseTo(1720 + 3650 * T40 - 150, 2);
      expect(flatOver(mesh)).toBe(false);
    }
  });

  it.each([true, false])("keeps the overhang over undrawn floor, overhang first: %s", (first) => {
    const bare = change(ROOMS, ['room id=b at (4500,1500) size 4500x4000 label "B" uses storage', ""], [GABLES, RING]);
    for (const end of [4800, 4500]) {
      const { scene, mesh } = built(besideOverhang(first, end, 2050, bare));
      expect(scene.levels[1]?.undrawn).toHaveLength(1);
      expect(top(mesh, "L2/wall:mid")).toBeCloseTo(under(3500, 2050), 2);
      expect(flatOver(mesh)).toBe(false);
    }
  });

  it.each([true, false])("compares the overhang's lap at the polygon's verge, overhang first: %s", (first) => {
    for (const eaves of [900, 2050]) {
      const { scene, mesh } = built(besideOverhang(first, 4500, eaves, ROOMS));
      const overhang = 1720 + 3650 * T40 - 150;
      expect(scene.levels[1]?.carried?.find((c) => c.polygon)?.higherWith).toEqual([first ? 0 : 1]);
      expect(top(mesh, "L2/wall:mid")).toBeCloseTo(Math.max(under(3500, eaves), overhang), 2);
      expect(top(mesh, "L2/wall:west")).toBeCloseTo(under(3500, eaves), 2);
      expect(top(mesh, "L2/wall:east")).toBeCloseTo(overhang, 2);
    }
  });

  it.each([true, false])("compares an overhang that covers no whole room, overhang first: %s (RM9.493)", (first) => {
    // Room B runs 1500 past the overhang's wall, so the overhang shapes nothing: the wall between stood 750 mm short.
    const wide = change(ROOMS, ['size 4500x4000 label "B"', 'size 6000x4000 label "B"']).replaceAll(
      "(9000,",
      "(10500,",
    );
    for (const end of [4500, 4800])
      for (const eaves of [900, 2050]) {
        const { mesh } = built(besideOverhang(first, end, eaves, wide));
        const higher = Math.max(under(3500, eaves), 1720 + 3650 * T40 - 150);
        expect(top(mesh, "L2/wall:mid"), `${end} ${eaves}`).toBeCloseTo(higher, 2);
      }
  });

  it("compares a shorter roof ending exactly on the room line with the roof spanning both rooms (RM9.499)", () => {
    for (const end of [4499, 4500, 4501]) {
      const pair = [roofTo(-650, end), roofTo(-650, 9650, 2980)];
      for (const roofs of [pair, [...pair].reverse()]) {
        const { mesh } = built(house(roofs.join("\n"), ROOMS));
        for (const id of ["west", "mid", "east"])
          expect(top(mesh, `L2/wall:${id}`), `${id} ${end}`).toBeCloseTo(under(3500, 2980), 2);
      }
    }
  });

  it("a wall both roofs cover does not drop where their heights part (RM9.493)", () => {
    // The strip over B spans 1.67 m of height: at 2970 the two ranges still meet there, at 2980 they no longer do.
    for (const eaves of [1310, 2970, 2980, 3500])
      for (const flip of [false, true]) {
        const pair = [roofTo(-650, 4800), roofTo(-650, 9650, eaves)];
        const { mesh } = built(house((flip ? pair.reverse() : pair).join("\n"), ROOMS));
        for (const id of ["west", "mid", "east"])
          expect(top(mesh, `L2/wall:${id}`), `${id} ${eaves} ${flip}`).toBeCloseTo(under(3500, eaves), 2);
      }
  });

  it.each([
    [0, 1, 2],
    [1, 0, 2],
    [2, 1, 0],
  ])("bends where the second and third of three roofs cross over the first: order %i %i %i (RM9.493)", (...order) => {
    const slope = (x0: number, x1: number, rise: string, eaves: number) =>
      `roof polygon (${x0},-650) (${x1},-650) (${x1},7650) (${x0},7650) rise ${rise} pitch 30 eaves ${eaves}`;
    const three = [
      "roof polygon (-650,-650) (9650,-650) (9650,7650) (-650,7650) ridge x pitch 5 eaves 2700",
      slope(-650, 5000, "down", 2000),
      slope(4000, 9650, "up", 2600),
    ];
    const { mesh } = built(house(order.map((i) => three[i]).join("\n"), ROOMS));
    // Down: 2000 + (y + 650)·t; up: 2600 + (7650 - y)·t. Equal at y = 3500 + 300/t, 4546 under the slab there.
    const t = Math.tan(Math.PI / 6);
    const y = 3500 + 300 / t;
    const bend = pointsOf(mesh, "L2/wall:mid").filter((p) => Math.abs(p[1] - y) < 0.01 && p[2] > 2600);
    expect(bend.length).toBeGreaterThan(0);
    for (const p of bend) expect(p[2]).toBeCloseTo(2000 + (y + 650) * t - 150, 1);
  });

  it("tests only linked roof pairs for a crossing, even with many coincident alternatives (RM9.499)", () => {
    const roofs = Array.from({ length: 30 }, () => roofTo(-650, 9650, 2980));
    const r = adaptPlan(house([roofTo(-650, 4800), ...roofs].join("\n"), ROOMS), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    const level = r.scene.levels[1]!;
    // One link on the first roof. A cell with all 31 faces must not ask after all 465 pairs.
    const carried = level.carried!;
    carried[0]!.higherWith = [1];
    const over = roofsOver(level, r.scene.levels);
    const links = over[0]!.higherWith!;
    const asked = vi.spyOn(links, "has");
    try {
      const field = roofField(over)!;
      expect(field.underside(level.walls.find((w) => w.id === "west")!.body)).toBeDefined();
      expect(asked).toHaveBeenCalledWith(over[1]!.id);
      expect(asked.mock.calls.every(([id]) => id === over[1]!.id)).toBe(true);
    } finally {
      asked.mockRestore();
    }
  });

  it("changes slopes along a shared wall where perpendicular ridges trade height", () => {
    const across = roofTo(-650, 5000);
    const along = roofTo(4000, 9650, 3300).replaceAll("ridge x", "ridge y");
    for (const pair of [
      [across, along],
      [along, across],
    ]) {
      const { scene, mesh } = built(house(pair.join("\n"), ROOMS));
      const level = scene.levels[1] as Level;
      expect(level.carried?.[0]?.higherWith).toEqual([1]);
      const bad = structuredClone(scene);
      const record = bad.levels[1]?.carried?.[0];
      if (!record) throw new Error("missing carried roof");
      record.higherWith = [record.roof];
      expect(validateScene3D(bad).map((e) => e.path)).toEqual(["/levels/1/carried/0/higherWith/0"]);
      const mid = pointsOf(mesh, "L2/wall:mid").filter((p) => p[2] > 2600);
      expect(top(mesh, "L2/wall:mid")).toBeCloseTo(PEAK, 2);
      for (const x of [4450, 4550]) {
        const other = 3300 + (x - 4000) * T40 - 150;
        const changeAt = (other - 1300 + 150) / T40 - 650;
        const side = mid.filter(([u]) => u === x);
        for (const y of [1600, changeAt, 7000 - changeAt, 5400])
          expect(side.some(([, v, z]) => Math.abs(v - y) < 0.01 && Math.abs(z - other) < 0.01)).toBe(true);
      }
    }
  });

  it("the sheet says why part of the flat roof is assumed, in both languages", () => {
    const src = change(house(roofTo(-650, 4800), ROOMS), [
      "units mm\n",
      "units mm\n  section A (6000,-1000)->(6000,8000) look west\n",
    ]);
    const d = drawView(src, { kind: "section", at: "A" }, { world: WORLD });
    if (!d.ok) throw new Error(d.refusal.message);
    expect(d.notes).toContainEqual({
      zh: "下层的坡屋面没有盖住，或没有高出其楼面的顶层部分，按平屋面画。",
      en: "A flat roof is assumed over the parts of the top storey that the pitched roof from a storey below does not cover or does not rise above.",
    });
    expect(d.notes.map((n) => n.en).join(" ")).not.toContain("above a lower roof outline");
  });
});

// SunboX's attic-two-polygons.arch from #2065. The two verges meet at (6500,7039).
const TWO = `plan "One attic room under two roof polygons" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=shell exterior thickness 400 { (0,4000) (4000,4000) (4000,0) (9000,0) (9000,11000) (0,11000) close }
    room id=main at (0,4000) size 9000x7000 label "Main"
    room id=wing at (4000,0) size 5000x4000 label "Wing"
    door id=front on shell at 2000 width 1000
    opening id=o1 on shell at 6000 width 900
    roof polygon (-400,3600) (3600,3600) (3600,5404) (6500,7039) (9400,5404) (9400,11400) (-400,11400) edges eave verge verge verge verge eave verge pitch 37 eaves 1100
    roof polygon (3600,-400) (9400,-400) (9400,5404) (6500,7039) (3600,5404) edges verge eave verge verge eave pitch 22 eaves 2520
  }
  level 2 "Attic" height 1900 {
    wall id=gw exterior thickness 400 { (0,5400) (0,9600) }
    wall id=ge exterior thickness 400 { (9000,5400) (9000,9600) }
    room id=attic at (200,5400) size 8600x4200 label "Attic"
  }
}`;

describe("several roof polygons over one room (RM9.465)", () => {
  it("cuts both gables of the unsplit attic to the main roof and removes the assumed slab", () => {
    const { mesh } = built(TWO);
    // The main ridge is midway between the eaves at y 3600 and 11400.
    const peak = 1100 + 3900 * Math.tan((37 * Math.PI) / 180) - 150;
    for (const id of ["gw", "ge"]) expect(top(mesh, `L2/wall:${id}`)).toBeCloseTo(peak, 2);
    expect(flatOver(mesh)).toBe(false);
    expect(rows(mesh, READ)).toEqual([
      ["roof_1", "over(L2)"],
      ["roof_2", "over(L2)"],
    ]);
    expect(rows(mesh, UNREAD)).toEqual([]);
  });

  it("matches the same attic split along the two verges", () => {
    // On the eastern room edge the verge is at y = 5404 + 600 * 1635 / 2900, rounded to a micrometre.
    const split = change(TWO, [
      'at (200,5400) size 8600x4200 label "Attic"',
      `polygon (200,5400) (3600,5400) (3600,5404) (6500,7039) (8800,5742.276) (8800,9600) (200,9600) label "Attic"
    room id=bay polygon (3600,5400) (8800,5400) (8800,5742.276) (6500,7039) (3600,5404) label "Bay"`,
    ]);
    const one = built(TWO).mesh;
    const two = built(split).mesh;
    for (const key of ["L2/wall:gw", "L2/wall:ge"]) expect(top(one, key)).toBe(top(two, key));
    expect(flatOver(two)).toBe(false);
    expect(rows(one, READ)).toEqual(rows(two, READ));
  });

  it.each(orientations)("reads both polygons with the plan %s", (_, transform) => {
    const src = change(
      TWO,
      ["at (0,4000) size 9000x7000", "polygon (0,4000) (9000,4000) (9000,11000) (0,11000)"],
      ["at (4000,0) size 5000x4000", "polygon (4000,0) (9000,0) (9000,4000) (4000,4000)"],
      ["at (200,5400) size 8600x4200", "polygon (200,5400) (8800,5400) (8800,9600) (200,9600)"],
    ).replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${transform(Number(x), Number(y))})`);
    const { mesh } = built(src);
    for (const id of ["gw", "ge"]) expect(Math.round(top(mesh, `L2/wall:${id}`))).toBe(3889);
    expect(rows(mesh, READ)).toHaveLength(2);
    expect(flatOver(mesh)).toBe(false);
  });

  const underRoofs = (...roofs: string[]) => change(ATTIC, [ROOF, roofs.join("\n    ")]);
  const left = roofTo(-650, 4500);
  const right = roofTo(4500, 9650);

  it.each([
    [-2, true],
    [0, true],
    [0.025, true], // 4000 mm long, exactly 1 cm² uncovered.
    [0.026, false],
    [1, false],
  ])("a signed gap of %s mm along the room", (gap, carried) => {
    const { mesh } = built(underRoofs(left, roofTo(4500 + gap, 9650)));
    expect(rows(mesh, READ)).toHaveLength(carried ? 2 : 0);
    expect(rows(mesh, UNREAD)).toHaveLength(carried ? 0 : 2);
    expect(flatOver(mesh)).toBe(!carried);
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`)).toBeCloseTo(carried ? PEAK : FLAT[0], 2);
  });

  it("leaves the slab over a 2 by 200 mm hole even when overlaps more than make up its area", () => {
    const north = "roof polygon (4000,-650) (5000,-650) (5000,3400) (4000,3400) rise down pitch 40 eaves 1300";
    const south = "roof polygon (4000,3600) (5000,3600) (5000,7650) (4000,7650) rise up pitch 40 eaves 1300";
    const open = underRoofs(roofTo(-650, 4499), roofTo(4501, 9650), north, south);
    expect(rows(built(open).mesh, READ)).toEqual([]);
    // Only a closed wall footprint has an assumed slab at the middle of the room.
    const { mesh } = built(change(open, [GABLES, RING]));
    expect(rows(mesh, READ)).toEqual([]);
    expect(slabAt(mesh, 4500, 3500)).toBe(true);
  });

  it("needs three strips, including the one between the gables, even over a void", () => {
    const src = underRoofs(roofTo(-650, 3000), roofTo(3000, 6000), roofTo(6000, 9650));
    const withVoid = change(src, ["room id=attic", "void id=hole at (4200,1500) size 600x4000\n    room id=attic"]);
    const { mesh } = built(withVoid);
    expect(rows(mesh, READ)).toHaveLength(3);
    expect(flatOver(mesh)).toBe(false);
  });

  it("ignores a dormer inside one half and keeps the first of two identical halves", () => {
    const dormer = "roof polygon (-650,-650) (1500,-650) (1500,2500) (-650,2500) ridge y pitch 30 eaves 3000";
    const { scene, mesh } = built(underRoofs(dormer, left, right, left));
    expect(scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([1, 2]);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("retains a proven union when removing a part cannot be verified", () => {
    const scene = unresolvedPair(underRoofs(left, right, left), 4500);
    expect(scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([0, 1, 2]);
    expect(scene.meta.assumptions.filter((a) => a.rule === UNRESOLVED)).toMatchObject([
      { field: "coverage(L2)", value: { room: "attic", step: "removal" } },
    ]);
    expect(scene.meta.assumptions.some((a) => a.rule === "roof-polygon-carry-allowance")).toBe(false);
  });

  it("checks each part over the room at the height threshold, even with a higher peak outside", () => {
    // The underside rises 2000 mm from the eave to x 0. The last 650 mm are outside the room.
    const side = "roof polygon (-650,-650) (2000,-650) (2000,7650) (-650,7650)";
    const at = (suffix: string) => built(underRoofs(side + suffix, roofTo(2000, 9650))).mesh;
    expect(rows(at(" rise left pitch 45 eaves 900"), READ)).toHaveLength(2);
    expect(rows(at(" rise left pitch 45 eaves 899"), READ)).toEqual([]);
    expect(rows(at(""), READ)).toEqual([]);
  });

  const porchPlan = (...roofs: string[]) => {
    const porch = "roof polygon (-650,-2000) (1500,-2000) (1500,1700) (-650,1700) rise down pitch 20 eaves 1650";
    const cupboard = 'room id=cupboard at (0,200) size 1000x1300 label "C" uses storage';
    return change(underRoofs(porch, ...roofs), ["room id=attic", `${cupboard}\n    room id=attic`]);
  };

  it.each([true, false])("prefers a whole carried overhang to two partial polygons, overhang first: %s", (first) => {
    const overhang = "roof overhang 500 wall shell ridge x pitch 40 eaves 1720";
    const { scene, mesh } = built(first ? underRoofs(overhang, left, right) : underRoofs(left, right, overhang));
    expect(scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([first ? 0 : 2]);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(1720 + 3650 * T40 - 150, 2);
  });

  it("cuts the porch strip only once for both halves of the attic", () => {
    const cut = vi.spyOn(slab, "cutUnder");
    try {
      const r = adaptPlan(porchPlan(left, right), { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      const strips = cut.mock.calls.filter(
        ([room, roofs]) =>
          roofs.length === 1 &&
          roofs[0]?.outer.some(([, y]) => y === -2_000_000) &&
          slab.planArea([room]) === 9_000_000 * 4_000_000,
      );
      expect(strips).toHaveLength(1);
    } finally {
      cut.mockRestore();
    }
  });

  it("ignores the distant half when a lower porch laps the near half of a covered room", () => {
    const { mesh, scene } = built(porchPlan(left, right));
    expect(scene.levels[1]?.carried?.[0]?.outlinedRooms).toEqual(["attic"]);
    const end = (m: Mesh3D) =>
      Math.max(
        ...pointsOf(m, "L2/wall:west")
          .filter((p) => p[1] === 1350)
          .map((p) => p[2]),
      );
    expect(end(mesh)).toBeCloseTo(under(1350), 2);
    expect(end(mesh)).toBe(end(built(porchPlan(ROOF)).mesh));
  });

  it("follows a porch only along the lower half of a joint cover", () => {
    const cupboard = 'room id=cupboard at (0,200) size 2000x1300 label "Cupboard" uses storage';
    const room = 'room id=attic at (0,1500) size 9000x4000 label "Attic" uses storage';
    const wall = "wall id=front exterior thickness 300 { (0,1500) (9000,1500) }";
    const high = roofTo(4500, 9650, 2300);
    for (const order of [
      [PORCH, left, high],
      [high, left, PORCH],
    ]) {
      const { mesh } = built(house(order.join("\n"), [cupboard, room, wall].join("\n")));
      const front = pointsOf(mesh, "L2/wall:front");
      const at = (x: number, y: number) => Math.max(...front.filter(([u, v]) => u === x && v === y).map((p) => p[2]));
      for (const y of [1350, 1650]) {
        expect(at(-150, y)).toBeCloseTo(2500 + (y + 2000) * Math.tan(Math.PI / 9) - 150, 2);
        expect(at(9150, y)).toBeCloseTo(under(y, 2300), 2);
      }
    }
  });

  it("keeps a neighbouring room under its slab when both roofs only lap it", () => {
    const extra = 'room id=extra at (0,5500) size 9000x3000 label "Extra" uses storage';
    const { mesh, scene } = built(change(underRoofs(left, right), ["room id=attic", `${extra}\n    room id=attic`]));
    expect(scene.levels[1]?.carried?.map((c) => c.outlinedRooms)).toEqual([["extra"], ["extra"]]);
    expect(slabAt(mesh, 1500, 3500)).toBe(false);
    expect(slabAt(mesh, 1500, 6600)).toBe(true);
  });

  const north = "roof polygon (-650,-650) (9650,-650) (9650,3500) (-650,3500) rise down pitch 40 eaves 1300";
  const south = "roof polygon (-650,3500) (9650,3500) (9650,7650) (-650,7650) rise up pitch 40 eaves 1300";

  it("reads both rise planes of a gable over one room (RM9.448 item 5)", () => {
    const { mesh } = built(change(ATTIC, [ROOF, `${north}\n    ${south}`]));
    expect(rows(mesh, READ)).toHaveLength(2);
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`)).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("follows both rise planes where their seam crosses a concave room four times", () => {
    const notch = "polygon (0,1500) (4000,1500) (4000,4000) (5000,4000) (5000,1500) (9000,1500) (9000,5500) (0,5500)";
    const { mesh } = built(change(underRoofs(north, south), ["at (0,1500) size 9000x4000", notch]));
    expect(rows(mesh, "roof-polygon-carry-allowance")).toEqual([]);
    expect(rows(mesh, READ)).toHaveLength(2);
    for (const id of ["west", "east"]) expect(top(mesh, `L2/wall:${id}`)).toBeCloseTo(PEAK, 2);
    expect(flatOver(mesh)).toBe(false);
  });

  it("charges every re-entry along the seam before cutting a comb-shaped room", () => {
    // Each notch adds four edges and four crossings, two on each copy of the seam.
    const comb = (n: number) => {
      const teeth = Array.from({ length: n }, (_, i) => {
        const x = 50 + 60 * i;
        return `(${x},1500) (${x},4000) (${x + 25},4000) (${x + 25},1500)`;
      });
      const room = `polygon (0,1500) ${teeth.join(" ")} (9000,1500) (9000,5500) (0,5500)`;
      const src = change(underRoofs(north, south), ["at (0,1500) size 9000x4000", room]);
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      const refused = r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance");
      return [r.scene.levels[1]?.carried?.length, refused.length];
    };
    expect(comb(145)).toEqual([2, 0]);
    expect(comb(146)).toEqual([undefined, 1]);
  }, 30_000);

  it.each(["before", "after"])(
    "a dormer written %s the south slope only competes if it completes the cover",
    (when) => {
      const plan = (dormer: string) =>
        when === "before" ? underRoofs(north, dormer, south) : underRoofs(north, south, dormer);
      const small = "roof polygon (-650,-650) (1500,-650) (1500,2500) (-650,2500) ridge y pitch 30 eaves 3000";
      const inside = built(plan(small)).scene.levels[1];
      expect(inside?.carried?.map((c) => c.roof)).toEqual(when === "before" ? [0, 2] : [0, 1]);

      // Either the dormer or the south slope covers all the floor beyond the north slope.
      const end = "polygon (0,1500) (9000,1500) (9000,3200) (5500,3200) (5500,5500) (3500,5500) (3500,3200) (0,3200)";
      const wide = "roof polygon (3000,3200) (6000,3200) (6000,5600) (3000,5600) ridge y pitch 30 eaves 3000";
      const { scene, mesh } = built(change(plan(wide), ["at (0,1500) size 9000x4000", end]));
      const carried = scene.levels[1]?.carried;
      expect(carried?.map((c) => c.roof)).toEqual([0, 1]);
      expect(carried?.[1]?.box[0]).toBe(when === "before" ? 3_000_000 : -650_000);
      expect(flatOver(mesh)).toBe(false);
    },
  );
});

describe("more roofs than one", () => {
  const HIGH = ROOF.replace("eaves 1300", "eaves 1800");
  it.each([
    ["the lower", `${ROOF}\n    ${HIGH}`, 1300],
    ["the higher", `${HIGH}\n    ${ROOF}`, 1800],
  ])("of two polygons over one room the first written gives the wall tops: %s", (_, roofs, eaves) => {
    const { mesh } = built(change(ATTIC, [ROOF, roofs]));
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(under(3500, eaves), 2);
    expect(rows(mesh, READ)).toHaveLength(2);
  });

  it("a dormer's polygon over part of a room stays unread beside the main one", () => {
    const dormer = "roof polygon (-650,-650) (1500,-650) (1500,2500) (-650,2500) ridge y pitch 30 eaves 3000";
    const { mesh } = built(change(ATTIC, [ROOF, `${ROOF}\n    ${dormer}`]));
    expect(rows(mesh, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(rows(mesh, UNREAD)).toEqual([["roof_2", "over(L2)"]]);
    expect(top(mesh, "L2/wall:west")).toBeCloseTo(PEAK, 2);
  });

  /** A 60° gable on level 1, eaves 2400 at y 0, over two storeys of gables at x 0 and 8000. */
  const storeys = (two = "", three = ""): string => `plan "Three storeys" {
  units mm
  height 2400
  level 1 "Ground" {
    wall id=g exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses living
    roof polygon (-100,0) (8100,0) (8100,6000) (-100,6000) ridge x pitch 60 eaves 2400
  }
  level 2 "First" {
    ${two}
    wall id=fw exterior thickness 200 { (0,500) (0,5500) }
    room id=loft at (0,500) size 8000x5000 label "Loft" uses storage
  }
  level 3 "Top" height 2300 {
    ${three}
    wall id=tw exterior thickness 200 { (0,500) (0,5500) }
    wall id=te exterior thickness 200 { (8000,500) (8000,5500) }
    room id=a at (0,500) size 4000x5000 label "A" uses storage
    room id=b at (4000,500) size 4000x5000 label "B" uses storage
  }
}`;
  const T60 = Math.tan(Math.PI / 3);

  it("a lap under a higher roof of another storey alone links nothing, and the scene is valid", () => {
    // On the top storey the ground's roof laps B at 2646, over the first storey's own at 942: no roof of one storey meets.
    const { scene } = built(
      storeys("roof polygon (4000,0) (8100,0) (8100,6000) (4000,6000) ridge x pitch 20 eaves 2400"),
    );
    expect(scene.levels[2]?.carried?.map((c) => c.level).sort()).toEqual([1, 2]);
    for (const c of scene.levels.flatMap((l) => l.carried ?? [])) expect(c).not.toHaveProperty("higherWith");
  });

  it("acts on both storeys above it, each lowered by its own elevation", () => {
    const { scene, mesh } = built(storeys());
    expect(scene.levels.map((l) => l.carried?.map((c) => c.drop))).toEqual([undefined, [2_400_000], [4_800_000]]);
    expect(top(mesh, "L3/wall:tw")).toBeCloseTo(2400 + 3000 * T60 - 150, 2);
    expect(rows(mesh, READ).map((r) => r[1])).toEqual(["over(L2)", "over(L3)"]);
  });

  it("joins polygons of one nearer storey only, never across storeys", () => {
    const west = "roof polygon (-100,0) (4000,0) (4000,6000) (-100,6000) ridge x pitch 60 eaves 2400";
    const east = "roof polygon (4000,0) (8100,0) (8100,6000) (4000,6000) ridge x pitch 60 eaves 2400";
    const one = (roofs: string) =>
      change(storeys(roofs), [
        'size 4000x5000 label "A" uses storage\n    room id=b at (4000,500) size 4000x5000 label "B"',
        'size 8000x5000 label "A"',
      ]);
    const near = built(one(`${west}\n    ${east}`)).scene;
    expect(near.levels[2]?.carried?.map((c) => [c.level, c.roof])).toEqual([
      [2, 0],
      [2, 1],
    ]);
    const apart = change(one(east), [west.replaceAll("4000", "8100"), west]);
    expect(built(apart).scene.levels[2]?.carried).toBeUndefined();
  });

  it("reserves an unresolved nearer cover from below without reserving the neighbouring room", () => {
    const near = `roof polygon (0,500) (2000,500) (2000,5500) (0,5500)
    roof polygon (2000,500) (4000,500) (4000,5500) (2000,5500)`;
    const src = storeys("", near);
    const scene = unresolvedPair(src, 2000);
    expect(scene.levels[2]?.carried?.map((c) => [c.level, c.outlinedRooms])).toEqual([[1, ["a"]]]);
    const mesh = buildMesh(scene);
    expect(mesh.assumptions.filter((a) => a.rule === UNRESOLVED)).toMatchObject([
      { field: "coverage(L3)", value: { room: "a", step: "precedence" } },
    ]);
    expect(rows(mesh, "roof-polygon-carry-allowance")).toEqual([]);
    expect(rows(built(src).mesh, UNRESOLVED)).toEqual([]);
  });

  it("the nearer storey's polygon takes the rooms it covers", () => {
    const near = "roof polygon (-100,0) (8100,0) (8100,6000) (-100,6000) ridge x pitch 45 eaves 2400";
    const { scene, mesh } = built(storeys(near));
    expect(scene.levels[2]?.carried?.map((c) => c.level)).toEqual([2]);
    expect(top(mesh, "L3/wall:tw")).toBeCloseTo(4800 + 3000 - 150, 2);
  });

  it("an outline of its own shelters one room; the other stays under the polygon", () => {
    const { scene, mesh } = built(storeys("", "roof polygon (-100,400) (4000,400) (4000,5600) (-100,5600)"));
    expect(scene.levels[2]?.carried?.[0]?.outlinedRooms).toEqual(["a"]);
    expect(top(mesh, "L3/wall:tw")).toBe(4800 + 2300);
    expect(top(mesh, "L3/wall:te")).toBeCloseTo(2400 + 3000 * T60 - 150, 2);
  });

  it("keeps the walls and the slab of a room it covers but is too low over, while it shapes another", () => {
    const src = change(
      storeys(),
      ["{ (0,500) (0,5500) }\n    wall id=te", "{ (0,500) (0,1000) }\n    wall id=te"],
      ["room id=a at (0,500) size 4000x5000", "room id=a at (0,500) size 4000x500"],
    );
    const { scene, mesh } = built(src);
    expect(scene.levels[2]?.carried?.[0]?.outlinedRooms).toEqual(["a"]);
    expect(range(mesh, "L3/wall:tw", 2)).toEqual([4800, 7100]);
    expect(slabAt(mesh, 2000, 750, "L3/roof:roof")).toBe(true);
    expect(top(mesh, "L3/wall:te")).toBeCloseTo(2400 + 3000 * T60 - 150, 2);
  });

  it("stops at the storey whose height is not written, though the one below writes its own", () => {
    const src = change(storeys(), ["  height 2400\n", ""], ['level 1 "Ground"', 'level 1 "Ground" height 2400']);
    const { scene, mesh } = built(src);
    expect(scene.levels.map((l) => l.carried?.length)).toEqual([undefined, 1, undefined]);
    expect(rows(mesh, UNREAD)).toEqual([["roof_1", "over(L3)"]]);
  });

  it("does not act on a room it covers only where it is under that floor", () => {
    // At y 1000 the underside is at 3982, under the third floor's 4800, although the ridge is far above it.
    const src = storeys()
      .replaceAll("4000x5000", "4000x500")
      .replace(/(id=t[we] .*)5500/g, "$11000");
    const { scene } = built(src);
    expect(scene.levels.map((l) => l.carried?.length)).toEqual([undefined, 1, undefined]);
  });
});

describe("on a sloping terrain", () => {
  /** Falls 2 m across the plan, from 200 below the floor at y -4000; a lawn and a fence lie beside the house. */
  const TERRAIN = `site {
    terrain {
      tri (-4000,-4000,-200) (14000,-4000,-200) (14000,12000,-2200)
      tri (-4000,-4000,-200) (14000,12000,-2200) (-4000,12000,-2200)
    }
  }
`;
  const YARD = `outdoor lawn id=yard polygon (9150,-4000) (14000,-4000) (14000,12000) (9150,12000)
    fence id=edge picket { (13000,-3000) (13000,11000) }
    room id=main`;
  const yard = change(ATTIC, ["room id=main", YARD]);
  const onSlope = (src: string): string => src.replace(/\}\s*$/, `  ${TERRAIN}}\n`);
  const outdoors = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "outdoor" || n.kind === "fence");
  const building = (m: Mesh3D) => m.nodes.filter((n) => n.kind !== "outdoor" && n.kind !== "fence");

  it("the roof shapes the attic, the yard follows the ground, and neither moves the other", () => {
    const both = built(onSlope(yard)).mesh;
    const roofAlone = built(yard).mesh;
    const groundAlone = built(onSlope(change(yard, [" ridge x pitch 40 eaves 1300", ""]))).mesh;
    for (const id of ["west", "east"]) expect(top(both, `L2/wall:${id}`), id).toBeCloseTo(PEAK, 2);
    expect(flatOver(both)).toBe(false);
    expect(rows(both, READ)).toEqual([["roof_1", "over(L2)"]]);
    expect(building(both)).toEqual(building(roofAlone));
    expect(
      outdoors(both)
        .map((n) => n.key)
        .sort(),
    ).toEqual(["L1/fence:edge", "L1/outdoor:terrain:ground", "L1/outdoor:yard"]);
    expect(outdoors(both)).toEqual(outdoors(groundAlone));
    // Each half does something: the yard lies elsewhere without the terrain, the attic stands taller with a canopy.
    expect(outdoors(both)).not.toEqual(outdoors(roofAlone));
    expect(top(groundAlone, "L2/wall:west")).toBe(FLAT[0]);
    const [low, high] = range(both, "L1/outdoor:yard", 2);
    expect(high).toBeCloseTo(-200, 0);
    expect(low).toBeLessThan(-2100);
  });
});

describe("which roofs are polygons, and what the comparisons cost", () => {
  it("a span that a polygon and an overhang share names neither", () => {
    const { plan } = resolvePlan(ATTIC);
    const { storeys } = built(ATTIC);
    const roof = storeys[0]?.ir.elements.find((e): e is RRoof => e.kind === "roof") as RRoof;
    expect(writtenPolygons(plan ?? undefined)(roof)).toBe(true);
    const other = { kind: "roof", overhang: {}, span: roof.span };
    expect(writtenPolygons({ ...plan, body: [...(plan?.body ?? []), other] } as never)(roof)).toBe(false);
    expect(writtenPolygons(undefined)(roof)).toBe(false);
  });

  it("nothing acts in a scene built without what the parsed plan says", () => {
    const { storeys } = built(ATTIC);
    expect(buildScene3D(storeys, { coreVersion: "unknown" }).levels[1]).not.toHaveProperty("carried");
  });

  const corridorPlan = (width: number, mono = false, hallFirst = false, count = 100) => {
    const strips = Array.from({ length: count }, (_, i) => {
      const strip = roofTo(width * i, width * (i + 1));
      return mono ? strip.replaceAll("ridge x", "rise down") : strip;
    });
    const teeth = Array.from({ length: 68 }, (_, i) => {
      const x = 4000 + 60 * i;
      return `(${x},1500) (${x},2500) (${x + 25},2500) (${x + 25},1500)`;
    });
    const corridor = `room id=hall polygon (0,1500) ${teeth.join(" ")} (9000,1500) (9000,5500) (0,5500) label "Hall"`;
    const store = 'room id=store at (10000,1500) size 3000x4000 label "Store" uses storage';
    const rooms = hallFirst ? [corridor, store] : [store, corridor];
    return house([roofTo(9500, 13500), ...strips].join("\n"), rooms.join("\n"));
  };

  it("rejects a short area sum before measuring 100 gables over a 276-corner corridor", () => {
    // The strips only reach x 3000. Charging 100 × (276 + 8)² loses the separate store too.
    const r = adaptPlan(corridorPlan(30), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([0]);
    expect(r.scene.meta.assumptions.some((a) => a.rule === "roof-polygon-carry-allowance")).toBe(false);
  }, 30_000);

  it("proves the rise of all 100 gables across the full corridor at their interior ridge ends", () => {
    const r = adaptPlan(corridorPlan(90), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual(Array.from({ length: 101 }, (_, i) => i));
    expect(r.scene.meta.assumptions.filter((a) => a.rule.startsWith("roof-polygon-carry"))).toEqual([]);
  }, 30_000);

  it("pays for the corridor union once and keeps the store when even one cut would cost too much", () => {
    const once = adaptPlan(corridorPlan(60, false, false, 150), { world: WORLD });
    const past = adaptPlan(corridorPlan(45, false, true, 200), { world: WORLD });
    if (!once.ok || !past.ok) throw new Error("expected both corridor plans to resolve");
    expect(once.scene.levels[1]?.carried).toHaveLength(151);
    expect(past.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([0]);
    expect(past.scene.meta.assumptions.filter((a) => a.rule.startsWith("roof-polygon-carry"))).toMatchObject([
      { rule: UNRESOLVED, field: "coverage(L2)", value: { room: "hall", step: "union" } },
    ]);
  }, 30_000);

  it("reserves just the hall when 90 mono-pitch strips fit the height allowance but their union does not", () => {
    const r = adaptPlan(corridorPlan(100, true, false, 90), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([0]);
    expect(r.scene.meta.assumptions.filter((a) => a.rule.startsWith("roof-polygon-carry"))).toMatchObject([
      { rule: UNRESOLVED, field: "coverage(L2)", value: { room: "hall", step: "union" } },
    ]);
  }, 30_000);

  it.each(["duplicate", "dormer"])(
    "keeps the proved cover and the store when testing removal of a %s would exceed the allowance",
    (kind) => {
      const last = roofTo(8940, 9000);
      const extra =
        kind === "duplicate"
          ? last
          : "roof polygon (100,2500) (800,2500) (800,3300) (100,3300) ridge x pitch 35 eaves 3200";
      const src = change(corridorPlan(60, false, false, 150), [last, `${last}\n    ${extra}`]);
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual(Array.from({ length: 152 }, (_, i) => i));
      expect(r.scene.meta.assumptions.filter((a) => a.rule.startsWith("roof-polygon-carry"))).toMatchObject([
        { rule: UNRESOLVED, field: "coverage(L2)", value: { room: "hall", step: "removal" } },
      ]);
    },
    30_000,
  );

  it.each([true, false])(
    "reserves only the corridor if heights cannot be paid, hall first: %s",
    (first) => {
      const r = adaptPlan(corridorPlan(90, true, first), { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      expect(r.scene.levels[1]?.carried?.map((c) => c.roof)).toEqual([0]);
      expect(r.scene.meta.assumptions.filter((a) => a.rule.startsWith("roof-polygon-carry"))).toMatchObject([
        { rule: UNRESOLVED, field: "coverage(L2)", value: { room: "hall", step: "heights" } },
      ]);
    },
    30_000,
  );

  it("either carries every strip over a room or refuses the whole group at the cut allowance", () => {
    const strips = (n: number) => {
      const roofs = Array.from({ length: n }, (_, i) => {
        const x = i * 200;
        return `roof polygon (${x},0) (${x + 200},0) (${x + 200},7000) (${x},7000) rise down pitch 20 eaves 3000`;
      });
      const src = `plan "Strips" {
  units mm
  level 1 height 2600 {
    wall id=w exterior thickness 200 { (0,0) (0,7000) }
    ${roofs.join("\n    ")}
  }
  level 2 height 1900 {
    room id=attic at (0,1500) size ${n * 200}x4000 label "Attic"
  }
}`;
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      const refused = r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance");
      return [r.scene.levels[1]?.carried?.length, refused.length];
    };
    // 20 + 101n for overlap and height, 17n to settle, and two cuts of n + 4 + (4n + 4)².
    expect(strips(497)).toEqual([497, 0]);
    expect(strips(498)).toEqual([undefined, 1]);
  }, 30_000);

  it("stops at its allowance, leaving the polygons unread", () => {
    const square = (x: number, side: number): Array<[number, number]> => [
      [x, 0],
      [x + side, 0],
      [x + side, side],
      [x, side],
    ];
    /** `n` narrow roofs, each over a strip of every room, then one over all: more comparisons than the allowance. */
    const run = (n: number): readonly [boolean, Array<number | undefined>] => {
      const plane = (ring: Array<[number, number]>) => ({
        id: "r",
        planes: [{ ring, z: [9e6, 9e6, 9e6, 9e6], edges: ["eave", "verge", "eave", "verge"] }],
        ring,
      });
      const roofs = [...Array.from({ length: n }, (_, i) => plane(square(i * 1000, 5e5))), plane(square(-1e6, 1e7))];
      const floors = Array.from({ length: n }, (_, i) => ({ id: `f${i}`, polygon: { outer: square(i, 3e6) } }));
      // The first storey above has one room, told at once; the second takes all the comparisons.
      const levels = [
        { level: 1, elevation: 0, roofs, floors: [] },
        { level: 2, elevation: 2e6, roofs: [], floors: [{ id: "one", polygon: { outer: square(0, 3e6) } }] },
        { level: 3, elevation: 4e6, roofs: [], floors },
      ].map((lv) => ({ ...lv, walls: [], openings: [], outdoor: [], footprint: [] })) as unknown as Level[];
      const standing = [roofs.map(() => ({ kind: "roof" }) as RRoof), [], []];
      const told = carryPolygons(levels, standing, { isPolygon: () => true, heights: [true, true, true] }, () => {});
      return [told, levels.map((l) => l.carried?.length)];
    };
    expect(run(10)).toEqual([true, [undefined, 1, 1]]);
    expect(run(1000)).toEqual([false, [undefined, undefined, undefined]]);
  }, 60_000);

  it("past the allowance the ledger says that none of them acts", () => {
    const n = 700;
    const across = (f: (i: number) => string): string => Array.from({ length: n }, (_, i) => f(i)).join("\n");
    const src = house(
      `${roofTo(-650, n * 100 + 650)}\n${across((i) => roofTo(-650, n * 100 + 650, 3000).replaceAll("7650)", `${3000 + i})`))}`,
      `${GABLES}\n${across((i) => `room id=r${i} at (${i * 100},1500) size 100x4000 label "R" uses storage`)}`,
    );
    const says = (plan: string) => {
      const r = adaptPlan(plan, { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      const said = r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance");
      return [r.scene.levels[1]?.carried?.length, said.length];
    };
    expect(says(src)).toEqual([undefined, 1]);
    expect(says(ATTIC)).toEqual([1, 0]);
  }, 60_000);

  /** `roofs` one inside the other over `pairs` of rooms, one of each pair past them all, a partition at every edge. */
  const nested = (roofs: number, pairs: number): string => {
    const list = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("\n");
    const w = pairs * 2000;
    const north = (y: number) => `(-650,${y}) (${w + 650},${y}) (${w + 650},7000) (-650,7000)`;
    return house(
      list(roofs, (i) => `roof polygon ${north(1000 + 10 * i)} ridge x pitch 60 eaves 3000`),
      list(pairs, (i) => {
        const x = 2000 * i;
        const wall = (at: number) => `wall id=p${at} partition thickness 100 { (${at},3200) (${at},6800) }`;
        return `room id=a${i} at (${x},3200) size 1000x3600 label "A" uses storage
    room id=b${i} at (${x + 1000},0) size 1000x8000 label "B" uses storage
    roof polygon (${x + 1000},0) (${x + 2000},0) (${x + 2000},8000) (${x + 1000},8000)
    ${wall(x + 1000)}\n${wall(x + 2000)}`;
      }),
    );
  };

  it("under many roofs a wall beside a lapped room is cut by those alone that shape it", () => {
    const points = (roofs: number) => {
      const { scene, mesh } = built(nested(roofs, 3));
      expect(scene.levels[1]?.carried).toHaveLength(roofs);
      return pointsOf(mesh, "L2/wall:p1000");
    };
    // The widest, written first, is the highest everywhere: the others leave no line on the wall.
    expect(points(40)).toEqual(points(1));
  });

  // The nested verges cross the partition without lapping either neighbouring room.
  // Only the lower gable links the covers, here or over two rooms away from this partition.
  const verges = (m: number, link: "here" | "away" | "none") => {
    const roofs = [
      ...Array.from({ length: m }, (_, i) => roofTo(-650, 4451 + i, 1900)),
      ...Array.from({ length: m }, (_, i) => roofTo(4549 - i, 9650, 1800)),
    ];
    let rooms = `room id=a at (0,1500) size 4450x4000 label "A" uses storage
    room id=b at (4550,1500) size 4450x4000 label "B" uses storage
    wall id=mid partition thickness 100 { (4500,1650) (4500,5350) }`;
    if (link === "here") roofs.unshift(roofTo(-650, 4800));
    if (link === "away") {
      roofs.unshift(roofTo(11000, 15800), roofTo(15500, 20500, 1800));
      rooms += `
    room id=c at (11000,1500) size 4500x4000 label "C" uses storage
    room id=d at (15500,1500) size 4500x4000 label "D" uses storage`;
    }
    const r = adaptPlan(house(roofs.join("\n"), rooms), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    const refused = r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance");
    return [r.scene.levels[1]?.carried?.length, refused.length];
  };

  it("keeps 275 adjoining gables on a continuous wall within the allowance (RM9.499)", () => {
    const n = 275;
    const row = (at: (x: number, i: number) => string) =>
      Array.from({ length: n }, (_, i) => at(3000 * i, i)).join("\n");
    const src = house(
      row((x, i) => roofTo(x - 200, x + 3200, 1300 + (i % 2) * 100)),
      `wall id=long exterior thickness 200 { (0,1500) (${n * 3000},1500) }\n${row(
        (x, i) => `room id=a${i} at (${x},1500) size 3000x4000`,
      )}`,
    );
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance")).toEqual([]);
    expect(r.scene.levels[1]?.carried).toHaveLength(n);
  }, 30_000);

  it("counts every cover in both wall factors where the lower roof laps the far room", () => {
    expect(verges(58, "here")).toEqual([117, 0]);
    expect(verges(59, "here")).toEqual([undefined, 1]);
  }, 30_000);

  it("counts the same wall scans when another pair enables height comparisons elsewhere", () => {
    expect(verges(98, "away")).toEqual([198, 0]);
    expect(verges(99, "away")).toEqual([undefined, 1]);
    expect(verges(99, "none")).toEqual([198, 0]);
  }, 30_000);

  it("past the allowance for the walls beside lapped rooms none of them acts, and the ledger says so", () => {
    const [k, n] = [30, 200];
    const w = k * 3000;
    const cells = (f: (x: number, y: number, i: number) => string) =>
      Array.from({ length: k * k }, (_, i) => f((i % k) * 3000, Math.floor(i / k) * 3000, i)).join("\n");
    const over = (x: number, y: number, i: number) =>
      i < n
        ? `roof polygon (${x - 200},${y - 200}) (${x + 3200},${y - 200}) (${x + 3200},${y + 3200}) (${x - 200},${y + 3200}) ridge x pitch 40 eaves 3600`
        : "";
    const r = adaptPlan(
      house(
        cells(over),
        `wall id=t exterior thickness 300 { (0,0) (${w},0) (${w},${w}) (0,${w}) close }
    ${cells((x, y, i) => `room id=r${i} at (${x},${y}) size 3000x3000 label "R" uses storage`)}`,
      ),
      { world: WORLD },
    );
    if (!r.ok) throw new Error(r.refusal.message);
    expect(r.scene.levels[1]?.carried).toBeUndefined();
    expect(r.scene.levels[1]?.undrawn).toBeUndefined();
    expect(r.scene.meta.assumptions.filter((a) => a.rule === "roof-polygon-carry-allowance")).toHaveLength(1);
  }, 60_000);

  it("a thousand partitions that end under the verge are each roofed, within the allowance", () => {
    const n = 1000;
    const width = (n + 1) * 600;
    const partitions = Array.from(
      { length: n },
      (_, i) => `wall id=p${i} partition thickness 100 { (${(i + 1) * 600},1500) (${(i + 1) * 600},3500) }`,
    );
    const { mesh } = built(
      house(
        `roof polygon (-650,-650) (${width + 650},-650) (${width + 650},1700) (-650,1700) rise down pitch 40 eaves 3000`,
        `room id=c at (0,0) size ${width}x1500 label "C" uses storage
    room id=u at (0,1500) size ${width}x4000 label "U" uses storage
    ${partitions.join("\n")}`,
      ),
    );
    expect(rows(mesh, "roof-default-cut-unresolved")).toEqual([]);
    for (const x of [600, 300_000, 599_900]) expect(slabAt(mesh, x + 10, 1600), `x ${x}`).toBe(true);
  }, 60_000);
});

describe("sums and rows beside a carried polygon (RM9.493)", () => {
  /** A 60 m attic under two slopes that meet at x 3500, the second starting `gap` mm further. */
  const long = (gap: number) => `plan "Seam" { units mm
    level 1 "Ground" height 2600 {
      room id=main at (0,0) size 7000x60000
      roof polygon (-650,-650) (3500,-650) (3500,60650) (-650,60650) rise right pitch 40 eaves 1300
      roof polygon (${3500 + gap},-650) (7650,-650) (7650,60650) (${3500 + gap},60650) rise left pitch 40 eaves 1300
    }
    level 2 "Attic" height 1900 {
      room id=attic at (1500,0) size 4000x60000
      wall id=north exterior thickness 300 { (1500,0) (5500,0) }
    }
  }`;

  it("a seam the cut closes is no gap in the sum: 2 µm along 60 m, not 3", () => {
    expect(flatOver(built(long(0.002)).mesh)).toBe(false);
    expect(flatOver(built(long(0.003)).mesh)).toBe(true);
  });

  it("past the allowance only the row that none of them acts is left", () => {
    const src = house(
      `${roofTo(-650, 4500)}\n${roofTo(4500, 9650)}`,
      `${RING}\nroom id=all polygon (0,1500) (9000,1500) (9000,5500) (4500,5400) (0,5500) label "All" uses storage`,
    );
    const original = slab.cutUnder;
    let failed = false;
    const cut = vi.spyOn(slab, "cutUnder").mockImplementation((area, roofs, mode) => {
      if (area.outer.length !== 5) return original(area, roofs, mode);
      failed = true;
      return null;
    });
    const charge = RoofCuts.prototype.charge;
    const spent = vi.spyOn(RoofCuts.prototype, "charge").mockImplementation(function (this: RoofCuts, n: number) {
      return !failed && charge.call(this, n);
    });
    try {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.message);
      expect(failed).toBe(true);
      const said = r.scene.meta.assumptions.filter((x) => x.rule.startsWith("roof-polygon-carry"));
      expect(said.map((x) => x.rule)).toEqual(["roof-polygon-carry-allowance"]);
    } finally {
      cut.mockRestore();
      spent.mockRestore();
    }
  });

  it("a slope whose crossing with the slab is not cut leaves nothing out, and the row says so", () => {
    const src = house(
      roofTo(-650, 4800, 2200),
      `room id=a at (0,1500) size 4500x4000 label "A" uses storage
    room id=b at (4500,1500) size 4500x4000 label "B" uses storage
    ${GABLES}`,
    );
    const bands = vi.spyOn(proud, "planeBands").mockReturnValue(null as never);
    try {
      const mesh = built(src).mesh;
      const said = mesh.assumptions.filter((a) => a.rule === "roof-default-cut-unresolved");
      expect(new Set(said.map((a) => a.field))).toEqual(new Set(["uncut_mm2"]));
    } finally {
      bands.mockRestore();
    }
  });
});
