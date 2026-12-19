/**
 * The geometry of a section and an elevation (card DS13): the prisms the mesh builder keeps, and the band
 * envelope over them. The numbers T1 to T8 are the research's own
 * (`docs/plans/drawing-set/research/2026-11-02-section-elevation.md` §6). Expected places are worked out
 * here from each plan's own numbers or read off the mesh's triangles (`section-oracle.ts`), never from
 * the envelope.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type MeshNode, prism } from "../src/index.js";
import { type CollectedMesh, collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import type { Pt } from "../src/scene3d/types.js";
import type { Band, Look, View } from "../src/section/envelope.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";
import { check, FAULTS, unlikeItsShell } from "./section-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const COTTAGE = readFileSync(join(ROOFS, "gable-cottage.arch"), "utf8");
const WINDERS = readFileSync(join(REPO, "test", "stair-facts-fixtures", "haus_winders.arch"), "utf8");

const PLANS: ReadonlyArray<readonly [name: string, source: string]> = [
  ...EXAMPLES_LIST.map(([n, s]) => [n.replace(/\.arch$/, ""), s] as const),
  ...Object.entries(STRESS_PLANS),
  ["gable-cottage", COTTAGE],
  ["haus_winders", WINDERS],
];

function sceneOf(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
}
const kept = new Map<string, CollectedMesh>();
/** A plan's mesh and solids, built once for the whole file. */
function plan(name: string): CollectedMesh {
  let c = kept.get(name);
  if (!c) {
    const src = PLANS.find(([n]) => n === name)?.[1];
    if (src === undefined) throw new Error(`no plan ${name}`);
    c = collectMesh(sceneOf(src));
    kept.set(name, c);
  }
  return c;
}

const LOOKS: readonly Look[] = ["up", "down", "left", "right"];
/** The four elevations, and a section each way through the middle. */
function viewsOf(c: CollectedMesh): View[] {
  const points = c.solids.filter((s) => s.kind !== "outdoor" && s.kind !== "fence").flatMap((s) => s.rings.flat());
  const middle = (k: 0 | 1): number => {
    const v = points.map((p) => p[k]).sort((a, b) => a - b);
    return Math.round(((v[0] as number) + (v[v.length - 1] as number)) / 2);
  };
  return [
    ...LOOKS.map((look): View => ({ kind: "elevation", look })),
    { kind: "section", look: "up", at: middle(1) },
    { kind: "section", look: "right", at: middle(0) },
  ];
}
const names = PLANS.map(([n]) => n);

describe("the solids kept beside the mesh", () => {
  it("T8: leave the Mesh3D as it is, on every plan", () => {
    for (const [name, src] of PLANS)
      expect(JSON.stringify(plan(name).mesh) === JSON.stringify(buildMesh(sceneOf(src))), name).toBe(true);
  }, 60_000);

  it("T1: are the shells they stand for, or the shell is said to be left out", () => {
    for (const name of names) expect(unlikeItsShell(plan(name)), name).toEqual([]);
  }, 60_000);

  it("stop at one height in a wall under a sloped roof, its lintels with it", () => {
    const { solids, leftOut } = plan("gable-cottage");
    const tops = (key: string) => [...new Set(solids.filter((s) => s.key === key).map((s) => s.z1))];
    // The roof's underside is 2450 mm up at the eave walls' outer face (y = -150) and climbs tan 37° = 0.75355
    // a mm: 2676.066 at their inner face (y = 150), where `mid` ends, 4823.695 at the ridge (y = 3000). Its own
    // lowest top would put the lintel over `gable_end` (y from 2250) at 4258.530, `mid`'s door's at 3391.942.
    expect(tops("L1/wall:shell")).toEqual([2_450_000, 900_000]);
    expect(tops("L1/wall:mid")).toEqual([2_676_066]);
    expect(tops("L1/wall:ch")).toEqual([5_600_000]);
    expect(leftOut.filter((l) => l.why === "above-lowest-top").map((l) => [l.key, l.from, l.to])).toEqual([
      ["L1/wall:shell", 2_450_000, 4_823_695],
      ["L1/wall:mid", 2_676_066, 4_823_695],
    ]);
    expect(leftOut.some((l) => l.kind === "roof" && l.why === "not-collected")).toBe(true);
  });

  it("so a gable is drawn to its eaves; the inner wall `mid` and the chimney stand above", () => {
    const { bands } = sectionView(plan("gable-cottage"), { kind: "elevation", look: "right" });
    const at = (z: number) => bands.find((b) => b.z0 < z && z < b.z1)?.cells ?? [];
    const low = at(2_449_000);
    expect([low[0]?.u0, low[low.length - 1]?.u1]).toEqual([-150_000, 6_150_000]);
    expect(new Set(low.map((c) => c.key))).toEqual(new Set(["L1/wall:shell"]));
    expect(new Set(at(2_600_000).map((c) => c.key))).toEqual(new Set(["L1/wall:mid"]));
    for (const z of [3_000_000, 4_000_000, 5_000_000])
      expect(at(z).map((c) => [c.key, c.u0, c.u1])).toEqual([["L1/wall:ch", 3_340_000, 4_060_000]]);
  });
});

describe("what a view leaves out is said", () => {
  const said = (name: string, rule: string) =>
    sectionView(plan(name), { kind: "elevation", look: "up" }).assumptions.filter((a) => a.rule === rule);

  it("the winder stair of haus_winders", () => {
    const stairs = plan("haus_winders").mesh.nodes.filter((n) => n.kind === "stair" && !n.part);
    expect(stairs.length).toBeGreaterThan(0);
    expect(said("haus_winders", "section-omits-stairs").map((a) => [a.id, a.field, a.value])).toEqual(
      stairs.map((n) => [n.id, `geometry(L${n.level})`, "omitted"]),
    );
  });

  it("a sloped roof, the tops under it, and furniture", () => {
    expect(said("gable-cottage", "section-omits-sloped-roof").length).toBe(1);
    expect(said("gable-cottage", "section-omits-top-under-slope").map((a) => [a.id, a.field, a.value])).toEqual([
      ["shell", "above_mm(L1)", { omitted: "the part under the roof's slope", from: 2450, to: 4823.695 }],
      ["mid", "above_mm(L1)", { omitted: "the part under the roof's slope", from: 2676.066, to: 4823.695 }],
    ]);
    const pieces = plan("laneway-house").mesh.nodes.filter((n) => n.kind === "furniture").length;
    expect(said("laneway-house", "section-omits-furniture").map((a) => a.value)).toEqual([{ omitted: pieces }]);
  });

  it("that what is left out hides nothing, and that glass is opaque", () => {
    expect(said("gable-cottage", "section-left-out-hides-nothing")).toHaveLength(1);
    expect(said("gable-cottage", "section-glass-opaque").map((a) => a.value)).toEqual(["opaque"]);
    const c = bare([{ id: "a", ring: boxed(0, 0, 1000, 500), z: [0, 1000] }]);
    expect(sectionView(c, { kind: "elevation", look: "up" }).assumptions.map((a) => a.rule)).toEqual([
      "section-smooth-angle-default",
    ]);
  });

  it("no shell of another kind is left out anywhere", () => {
    for (const name of names) expect(said(name, "section-omits-not-collected"), name).toEqual([]);
  }, 60_000);
});

describe("T5: left is left", () => {
  // A 10 × 6 m room, walls 200 thick about their centrelines, one opening a side and each off its middle.
  const SRC = `plan "hand" { units mm grid 50
    wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,6000) (0,6000) close }
    room id=r at (0,0) size 10000x6000 label "R"
    opening id=top at (2000,0) wall shell width 1000
    opening id=bottom at (3500,6000) wall shell width 1000
    opening id=left at (0,1500) wall shell width 1000
    opening id=right at (10000,2500) wall shell width 1000
  }`;
  const c = collectMesh(sceneOf(SRC));
  /** The middle (mm) of the gap in the nearest wall's face at 1 m up: the opening's own, its casing the same each side. */
  const middleOf = (look: Look): number => {
    const { bands } = sectionView(c, { kind: "elevation", look });
    const cells = (bands.find((b) => b.z0 < 1e6 && b.z1 > 1e6)?.cells ?? []).filter((x) => x.cls === "structure");
    const face = Math.min(...cells.map((x) => x.d0));
    const at = cells.filter((x) => x.d0 === face && x.d1 === face);
    expect(at.length).toBe(2);
    return ((at[0] as { u1: number }).u1 + (at[1] as { u0: number }).u0) / 2000;
  };
  // From the bottom of the sheet right is +x; from the top, -x; from its left side right is +y (down the
  // sheet); from its right side, -y.
  it.each([
    ["up", 3500],
    ["down", -2000],
    ["right", 1500],
    ["left", -2500],
  ] as ReadonlyArray<[Look, number]>)("looking %s", (look, want) => {
    expect(middleOf(look)).toBe(want);
  });
});

interface Part {
  id: string;
  ring: Pt[];
  z: [number, number];
  /** `wall` when absent. */
  kind?: Solid["kind"];
}
/** The box between two corners of the sheet. */
function boxed(x0: number, y0: number, x1: number, y1: number): Pt[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}
/** Solids and the mesh they would be, for an envelope with nothing else in it. */
function bare(parts: readonly Part[]): CollectedMesh {
  const solids: Solid[] = parts.map(({ id, ring, z, kind = "wall" }) => ({
    key: `L0/${kind}:${id}`,
    level: 0,
    kind,
    id,
    rings: [ring],
    z0: z[0],
    z1: z[1],
  }));
  const nodes = parts.map(({ id, ring, z, kind = "wall" }, order): MeshNode => {
    const shell = prism({ outer: ring }, z[0], z[1]);
    if (!shell) throw new Error(id);
    return { key: `L0/${kind}:${id}`, level: 0, kind, id, stage: "walls", order, extras: {}, shells: [shell] };
  });
  return { mesh: { version: 0, kind: "mesh3d", name: "bare", assumptions: [], nodes }, solids, leftOut: [] };
}
/** Two wedges whose near faces cross half way along, at x = 4 m: `a` runs away up the sheet, `b` toward its foot. */
const CROSSED = bare([
  {
    id: "a",
    ring: [
      [0, 1_000_000],
      [8_000_000, -1_000_000],
      [8_000_000, -5_000_000],
      [0, -5_000_000],
    ],
    z: [0, 1_000_000],
  },
  {
    id: "b",
    ring: [
      [0, -1_000_000],
      [8_000_000, 1_000_000],
      [8_000_000, -4_000_000],
      [0, -4_000_000],
    ],
    z: [0, 1_000_000],
  },
]);

describe("the envelope on solids worked out by hand", () => {
  it("splits a cell where two faces cross", () => {
    const { bands, lines } = sectionView(CROSSED, { kind: "elevation", look: "up" });
    expect(bands).toHaveLength(1);
    expect(bands[0]?.cells.map((c) => [c.key, c.u0, c.u1, c.d0, c.d1])).toEqual([
      ["L0/wall:a", 0, 4_000_000, -1_000_000, 0],
      ["L0/wall:b", 4_000_000, 8_000_000, 0, -1_000_000],
    ]);
    // The corner between them is a line: they turn by far more than a curve's facets do.
    expect(lines.filter((l) => l.kind === "edge").map((l) => [l.u0, l.z0, l.u1, l.z1])).toEqual([
      [4_000_000, 0, 4_000_000, 1_000_000],
    ]);
  });

  // Four boxes and the plane at 2000 across them, each way along. `far` stands 3000 past it one way, `near`
  // 1500 past it the other; `before` and `after` each end on it, from its two sides.
  const ACROSS = bare([
    { id: "far", ring: boxed(1000, 5000, 2000, 6000), z: [0, 1000] },
    { id: "near", ring: boxed(3000, 0, 4000, 500), z: [0, 1000] },
    { id: "before", ring: boxed(5000, 1000, 6000, 2000), z: [0, 1000] },
    { id: "after", ring: boxed(7000, 2000, 8000, 3000), z: [0, 1000] },
  ]);
  const ALONG = bare([
    { id: "far", ring: boxed(5000, 1000, 6000, 2000), z: [0, 1000] },
    { id: "near", ring: boxed(0, 3000, 500, 4000), z: [0, 1000] },
    { id: "before", ring: boxed(1000, 5000, 2000, 6000), z: [0, 1000] },
    { id: "after", ring: boxed(2000, 7000, 3000, 8000), z: [0, 1000] },
  ]);
  /** What each look shows, left to right: the solid, its stretch, and its depth, or that it is cut. */
  const SHOWN: ReadonlyArray<[Look, CollectedMesh, Array<[string, number, number, number | "cut"]>]> = [
    // Looking up the sheet the viewer stands below the plane (y > 2000); right is +x.
    [
      "up",
      ACROSS,
      [
        ["near", 3000, 4000, 1500],
        ["before", 5000, 6000, 0],
        ["after", 7000, 8000, "cut"],
      ],
    ],
    // Looking down it, above (y < 2000); right is -x.
    [
      "down",
      ACROSS,
      [
        ["after", -8000, -7000, 0],
        ["before", -6000, -5000, "cut"],
        ["far", -2000, -1000, 3000],
      ],
    ],
    // Looking right, on its left (x < 2000); right is down the sheet, +y.
    [
      "right",
      ALONG,
      [
        ["far", 1000, 2000, 3000],
        ["before", 5000, 6000, "cut"],
        ["after", 7000, 8000, 0],
      ],
    ],
    // Looking left, on its right (x > 2000); right is up the sheet, -y.
    [
      "left",
      ALONG,
      [
        ["after", -8000, -7000, "cut"],
        ["before", -6000, -5000, 0],
        ["near", -4000, -3000, 1500],
      ],
    ],
  ];
  it.each(SHOWN)("a section looking %s keeps what is beyond the plane and cuts what ends on it", (look, c, want) => {
    const view: View = { kind: "section", look, at: 2000 };
    const { bands } = sectionView(c, view);
    expect(bands).toHaveLength(1);
    expect(bands[0]?.cells.map((x) => [x.key, x.u0, x.u1, x.cut ? "cut" : x.d0])).toEqual(
      want.map(([id, ...rest]) => [`L0/wall:${id}`, ...rest]),
    );
    expect(check(c, view, bands, 200).uniform.wrong).toEqual([]);
  });

  it("leaves no gap in a flat wall where three walls' ends are 2 and 1 µm apart", () => {
    const c = bare([
      { id: "below", ring: boxed(-1000, 0, 0, 500), z: [0, 100] },
      { id: "left", ring: boxed(-1000, 0, 2, 500), z: [100, 200] },
      { id: "right", ring: boxed(3, 0, 1000, 500), z: [100, 200] },
    ]);
    const { bands, lines } = sectionView(c, { kind: "elevation", look: "up" });
    expect(bands[1]?.cells.map((x) => [x.u0, x.u1])).toEqual([
      [-1000, 0],
      [0, 1000],
    ]);
    expect(lines.filter((l) => l.u0 === l.u1 && l.z0 === 100).map((l) => l.u0)).toEqual([1000]);
  });
});

describe("the lines, worked out by hand", () => {
  const UP: View = { kind: "elevation", look: "up" };
  const told = (c: CollectedMesh, v: View = UP) =>
    sectionView(c, v).lines.map((l) => [l.kind, l.cls, l.u0, l.z0, l.u1, l.z1, l.d0]);

  it("none between flush solids of one class", () => {
    const c = bare([
      { id: "a", ring: boxed(0, 0, 1000, 500), z: [0, 1000] },
      { id: "b", ring: boxed(1000, 0, 2000, 500), z: [0, 1000] },
      { id: "c", ring: boxed(0, 0, 1000, 500), z: [1000, 2000] },
    ]);
    expect(told(c)).toEqual([
      ["outline", "structure", 0, 0, 2000, 0, -500],
      ["outline", "structure", 0, 0, 0, 2000, -500],
      ["outline", "structure", 2000, 0, 2000, 1000, -500],
      ["outline", "structure", 1000, 1000, 2000, 1000, -500],
      ["outline", "structure", 1000, 1000, 1000, 2000, -500],
      ["outline", "structure", 0, 2000, 1000, 2000, -500],
    ]);
  });

  // A door in the plane of the wall beside it, both 1 m tall, their faces at y = 500.
  const LEAF = bare([
    { id: "a", ring: boxed(0, 0, 1000, 500), z: [0, 1000] },
    { id: "leaf", kind: "door", ring: boxed(1000, 0, 2000, 500), z: [0, 1000] },
  ]);
  it("one, the lesser class's, where the class changes in one surface", () => {
    expect(told(LEAF)).toEqual([
      ["outline", "structure", 0, 0, 1000, 0, -500],
      ["outline", "structure", 0, 0, 0, 1000, -500],
      ["outline", "structure", 0, 1000, 1000, 1000, -500],
      ["outline", "secondary", 1000, 0, 2000, 0, -500],
      ["outline", "secondary", 2000, 0, 2000, 1000, -500],
      ["outline", "secondary", 1000, 1000, 2000, 1000, -500],
      ["edge", "secondary", 1000, 0, 1000, 1000, -500],
    ]);
  });
  it("`cut` ones round each class the plane cuts, the first class's between two", () => {
    expect(told(LEAF, { kind: "section", look: "up", at: 250 })).toEqual([
      ["cut", "structure", 0, 0, 1000, 0, 0],
      ["cut", "structure", 0, 0, 0, 1000, 0],
      ["cut", "structure", 1000, 0, 1000, 1000, 0],
      ["cut", "structure", 0, 1000, 1000, 1000, 0],
      ["cut", "secondary", 1000, 0, 2000, 0, 0],
      ["cut", "secondary", 2000, 0, 2000, 1000, 0],
      ["cut", "secondary", 1000, 1000, 2000, 1000, 0],
    ]);
  });

  // A front that runs level for 100 mm, then falls back by `by` over the next 100: it turns by atan(by / 100 mm).
  const bent = (by: number): Pt[] => [
    [0, 0],
    [100_000, 0],
    [200_000, -by],
    [200_000, -100_000],
    [0, -100_000],
  ];
  const corners = (c: CollectedMesh) => told(c).filter((l) => l[0] === "edge");
  it("none between two facets of one solid that turn by less than 12°, one from there on", () => {
    const one = (by: number) => corners(bare([{ id: "a", ring: bent(by), z: [0, 1000] }]));
    expect(one(20_000)).toEqual([]); // 11.31°
    expect(one(21_200)).toEqual([]); // 11.97°
    expect(one(21_300)).toEqual([["edge", "structure", 100_000, 0, 100_000, 1000, 0]]); // 12.02°
  });
  it("one between two solids that turn by as little as a degree, none by a quarter of one", () => {
    const two = (by: number) =>
      corners(
        bare([
          { id: "a", ring: boxed(0, -100_000, 100_000, 0), z: [0, 1000] },
          { id: "b", ring: [...bent(by).slice(1, 4), [100_000, -100_000]], z: [0, 1000] },
        ]),
      );
    expect(two(500)).toEqual([]); // 0.29°
    expect(two(1750)).toEqual([["edge", "structure", 100_000, 0, 100_000, 1000, 0]]); // 1.00°
  });

  it("a curved wall's top is one line that keeps its nearest depth, not its ends' alone", () => {
    // Five facets, the middle one nearest; each turns from the last by under 6°.
    const ring: Pt[] = [
      [0, -30_000],
      [100_000, -10_000],
      [200_000, 0],
      [300_000, 0],
      [400_000, -10_000],
      [500_000, -30_000],
      [500_000, -90_000],
      [0, -90_000],
    ];
    const top = sectionView(bare([{ id: "a", ring, z: [0, 1000] }]), UP).lines.filter((l) => l.z0 === 1000);
    expect(top.map((l) => [l.u0, l.u1, l.d0, l.d1, l.near])).toEqual([[0, 500_000, 30_000, 30_000, 0]]);
  });

  it("a level line passes to the other storey's face where that one comes nearer", () => {
    // The wedges of CROSSED, one on top of the other, the upper one a door: in no band do they cross.
    const [a, b] = CROSSED.solids.map((s) => s.rings[0] as Pt[]);
    const c = bare([
      { id: "a", ring: a as Pt[], z: [0, 1000] },
      { id: "b", kind: "door", ring: b as Pt[], z: [1000, 2000] },
    ]);
    const between = sectionView(c, UP).lines.filter((l) => l.z0 === 1000 && l.z1 === 1000);
    expect(between.map((l) => [l.cls, l.u0, l.u1, l.d0, l.d1, l.near])).toEqual([
      ["structure", 0, 4_000_000, -1_000_000, 0, -1_000_000],
      ["secondary", 4_000_000, 8_000_000, 0, -1_000_000, -1_000_000],
    ]);
  });
});

describe("from behind", () => {
  /** The stretches where anything is seen at height `z`, the view turned about when `back`. */
  const covered = (bands: readonly Band[], z: number, back: boolean): Array<[number, number]> => {
    const cells = bands.find((b) => b.z0 < z && z < b.z1)?.cells ?? [];
    const spans = cells.map(({ u0, u1 }): [number, number] => (back ? [-u1, -u0] : [u0, u1]));
    const out: Array<[number, number]> = [];
    for (const [a, b] of back ? spans.reverse() : spans) {
      const last = out[out.length - 1];
      if (last && a - last[1] <= NEAR) last[1] = b;
      else out.push([a, b]);
    }
    return out.filter(([a, b]) => b - a > NEAR);
  };
  /** A breakpoint is the first of a run of marks, so from behind it may be the last of them (µm). */
  const NEAR = 4;
  it("every plan covers the same stretches, mirrored, at every height", () => {
    for (const name of names)
      for (const [look, behind] of [
        ["up", "down"],
        ["right", "left"],
      ] as const) {
        const [front, back] = [look, behind].map((l) => sectionView(plan(name), { kind: "elevation", look: l }).bands);
        const tops = [front, back].flatMap((bs) => (bs as Band[]).flatMap((b) => [b.z0, b.z1]));
        const zs = [...new Set(tops)].sort((a, b) => a - b);
        for (let i = 0; i + 1 < zs.length; i++) {
          const z = ((zs[i] as number) + (zs[i + 1] as number)) / 2;
          const [f, b] = [covered(front as Band[], z, false), covered(back as Band[], z, true)];
          const same = f.length === b.length && f.flat().every((u, k) => Math.abs(u - (b.flat()[k] as number)) <= NEAR);
          if (!same) expect(b, `${name} ${look} at ${z}`).toEqual(f);
        }
      }
  }, 60_000);
});

describe("T2: the solids' order changes nothing", () => {
  it.each(["laneway-house", "hillside-villa", "aquarium", "s5-door-on-arc", "haus_winders"])("%s", (name) => {
    const c = plan(name);
    // Every ring turned to start elsewhere and run the other way, and the solids back to front, odd ones first.
    const turned = c.solids.map((s) => ({ ...s, rings: s.rings.map((r) => [...r.slice(1), r[0] as Pt].reverse()) }));
    const dealt = [...turned.filter((_, i) => i % 2 === 1), ...turned.filter((_, i) => i % 2 === 0)].reverse();
    for (const v of viewsOf(c)) {
      const [a, b] = [sectionView(c, v), sectionView({ ...c, solids: dealt }, v)];
      expect(JSON.stringify(a.bands) === JSON.stringify(b.bands), `${v.kind} ${v.look} bands`).toBe(true);
      expect(JSON.stringify(a.lines) === JSON.stringify(b.lines), `${v.kind} ${v.look} lines`).toBe(true);
    }
  });
});

describe("T3: rays through the mesh's triangles see what the cells say", () => {
  it.each(names)(
    "%s",
    (name) => {
      const c = plan(name);
      viewsOf(c).forEach((v, i) => {
        const { uniform, aimed } = check(c, v, sectionView(c, v).bands, 120, i + 1);
        expect(uniform.samples, `${v.kind} ${v.look}`).toBeGreaterThan(0);
        expect([...uniform.wrong, ...aimed.wrong]).toEqual([]);
      });
    },
    60_000,
  );

  it("and beside two faces that cross", () => {
    const v: View = { kind: "elevation", look: "up" };
    const got = check(CROSSED, v, sectionView(CROSSED, v).bands, 200);
    expect(got.crossings).toBe(1);
    expect(got.aimed.samples).toBeGreaterThan(0);
    expect([...got.uniform.wrong, ...got.aimed.wrong]).toEqual([]);
  });
});

describe("T4: the rays find each planted fault", () => {
  const c = plan("two-storey");
  const ELEVATION: View = { kind: "elevation", look: "up" };
  const SECTION = viewsOf(c).find((v) => v.kind === "section") as View;
  const found = (v: View, bands: Parameters<typeof check>[2]): number => check(c, v, bands, 400).uniform.wrong.length;

  it("a solid in fifty lost", () => {
    const fewer = { ...c, solids: c.solids.filter((_, i) => i % 50 !== 0) };
    expect(found(ELEVATION, sectionView(fewer, ELEVATION).bands)).toBeGreaterThan(0);
  });
  it("the farthest face instead of the nearest", () => {
    const behind = sectionView(c, { kind: "elevation", look: "down" }).bands;
    expect(found(ELEVATION, FAULTS.farthest(behind))).toBeGreaterThan(0);
  });
  it("the plane's crossings paired one off", () => {
    expect(found(SECTION, FAULTS.pairedOffByOne(sectionView(c, SECTION).bands))).toBeGreaterThan(0);
  });
  it("the view mirrored", () => {
    expect(found(ELEVATION, FAULTS.mirrored(sectionView(c, ELEVATION).bands))).toBeGreaterThan(0);
  });
  it("a crossing missed, which only the aimed rays are sure to find", () => {
    const bands = FAULTS.crossingMissed(sectionView(CROSSED, ELEVATION).bands);
    expect(check(CROSSED, ELEVATION, bands, 0).aimed.wrong.length).toBeGreaterThan(0);
  });
});

/**
 * T7: the six views of each plan, bands and lines, as one SHA-256, taken on Windows with Node 26. CI's Node 22
 * shards compare it on Linux in every PR; its `Windows tests` shards, in a train, on `main` and nightly. A
 * row moves with the plan's source, its mesh or the envelope, and only with the reason in the commit.
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  ["aquarium", "421b6a5f7589ca5de44d2007805a1d019a700579eb54024ae906406c06c5244d"],
  ["gable-cottage", "49bb72789ec1d7ad015c139aa1035c8ee8515402a532387e23dce700bb8c4531"],
  ["garden-house", "80a7748639e004edb5663991b23d00e10dcef966b99fe6b49ffc69e2830cd110"],
  ["haus_winders", "f9d880102d7522633c529ad75892aee5d5b3a6f6e9e66a81a8bc6908dbea7681"],
  ["hillside-villa", "9f5e5a1007ddd706f51c78fb24da1c442891adecf5ab58d072fb7ea65c0f42e6"],
  ["laneway-house", "32098aa8847ef5eec5b724cfecb29d69e0e077746709a3cf56c607a4ecd4393a"],
  ["s5-door-on-arc", "279b89fde4f80dfa0a720ab83c0205f1859ffb848a8cad7ade8488fff9cb8c36"],
  ["two-storey", "1c98d74267a015ccacbf545cb5d9a23d00e800a0c0fc937eed52b83ce734333f"],
];
describe("T7: one digest on every machine", () => {
  it.each(PINS)("%s", (name, want) => {
    const c = plan(name);
    const h = createHash("sha256");
    for (const v of viewsOf(c)) {
      const { bands, lines } = sectionView(c, v);
      h.update(JSON.stringify([bands, lines]));
    }
    expect(h.digest("hex")).toBe(want);
  });
});
