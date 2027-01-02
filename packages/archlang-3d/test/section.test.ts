/**
 * The geometry of a section and an elevation (card DS13): the prisms the mesh builder keeps, and the band
 * envelope over them. The numbers T1 to T8 are the research's own
 * (`docs/plans/drawing-set/research/2026-11-02-section-elevation.md` §6). Expected places are worked out
 * here from each plan's own numbers or read off the mesh's triangles (`section-oracle.ts`), never from
 * the envelope.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type MeshNode, prism } from "../src/index.js";
import { type CollectedMesh, collectMesh } from "../src/mesh/build.js";
import { type Solid, split } from "../src/mesh/solids.js";
import type { Pt } from "../src/scene3d/types.js";
import type { Band, Look, View } from "../src/section/envelope.js";
import { footHeight } from "../src/section/foot.js";
import { footedEnvelope } from "../src/section/sloped.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";
import { check, FAULTS, stairBodies, unlikeItsShell } from "./section-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const roofed = (name: string): string => readFileSync(join(ROOFS, `${name}.arch`), "utf8");
const COTTAGE = roofed("gable-cottage");
const WINDERS = readFileSync(join(REPO, "test", "stair-facts-fixtures", "haus_winders.arch"), "utf8");

const PLANS: ReadonlyArray<readonly [name: string, source: string]> = [
  ...EXAMPLES_LIST.map(([n, s]) => [n.replace(/\.arch$/, ""), s] as const),
  ...Object.entries(STRESS_PLANS),
  ["gable-cottage", COTTAGE],
  ["veranda", roofed("veranda")],
  ["mono-canopy", roofed("mono-canopy")],
  ["haus_winders", WINDERS],
];

function sceneOf(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
}
const kept = new Map<string, CollectedMesh>();
const scenes = new Map<string, ReturnType<typeof sceneOf>>();
/** A plan's Scene3D, built once for the whole file. */
function scene(name: string): ReturnType<typeof sceneOf> {
  let s = scenes.get(name);
  if (!s) {
    const src = PLANS.find(([n]) => n === name)?.[1];
    if (src === undefined) throw new Error(`no plan ${name}`);
    s = sceneOf(src);
    scenes.set(name, s);
  }
  return s;
}
/** A plan's mesh and solids, built once for the whole file. */
function plan(name: string): CollectedMesh {
  let c = kept.get(name);
  if (!c) {
    c = collectMesh(scene(name));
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

  const topsOf = (c: CollectedMesh, key: string): number[] => [
    ...new Set(c.solids.filter((s) => s.key === key).map((s) => s.z1)),
  ];
  const slopeRows = (c: CollectedMesh) =>
    c.leftOut.filter((l) => l.why === "under-slope").map((l) => [l.key, l.from, l.to]);

  it("stop at one height under one sloped roof, the gables and the inner wall alike", () => {
    const c = plan("gable-cottage");
    // The roof's underside is 2450 mm up at the eave walls' outer face (y = -150) and climbs tan 37° = 0.75355
    // a mm, to 4823.695 at the ridge (y = 3000). Its own lowest top, at y = 150 where `mid` ends, is 2676.066.
    expect(c.roofStops.map((r) => [r.level, r.at, r.inside])).toEqual([[1, 2_450_000, false]]);
    expect(topsOf(c, "L1/wall:shell")).toEqual([2_450_000, 900_000]);
    expect(topsOf(c, "L1/wall:mid")).toEqual([2_450_000]);
    expect(topsOf(c, "L1/wall:ch")).toEqual([5_600_000]);
    expect(slopeRows(c)).toEqual([
      ["L1/wall:shell", 2_450_000, 4_823_695],
      ["L1/wall:mid", 2_450_000, 4_823_695],
    ]);
    expect(c.leftOut.some((l) => l.kind === "roof" && l.why === "not-collected")).toBe(true);
  });

  it("so above the eaves stands the chimney alone, an inner wall under the ridge or not", () => {
    const ridge = COTTAGE.replace(
      "  wall id=ch ",
      "  wall id=under partition thickness 100 { (0,3000) (4500,3000) }\n  wall id=ch ",
    );
    expect(ridge).not.toBe(COTTAGE);
    for (const c of [plan("gable-cottage"), collectMesh(sceneOf(ridge))])
      for (const look of LOOKS) {
        const { bands } = sectionView(c, { kind: "elevation", look });
        const above = bands.filter((b) => b.z1 > 2_450_000).flatMap((b) => b.cells.map((x) => x.key));
        expect(new Set(above), look).toEqual(new Set(["L1/wall:ch"]));
      }
    // From the west, right is down the sheet: the house from y = -150 to 6150, the chimney from 3340 to 4060.
    const { bands } = sectionView(plan("gable-cottage"), { kind: "elevation", look: "right" });
    const at = (z: number) => bands.find((b) => b.z0 < z && z < b.z1)?.cells ?? [];
    const low = at(2_449_000);
    expect([low[0]?.u0, low[low.length - 1]?.u1]).toEqual([-150_000, 6_150_000]);
    for (const z of [2_451_000, 4_000_000, 5_599_000])
      expect(at(z).map((c) => [c.key, c.u0, c.u1])).toEqual([["L1/wall:ch", 3_340_000, 4_060_000]]);
    expect(topsOf(collectMesh(sceneOf(ridge)), "L1/wall:under")).toEqual([2_450_000]);
  });

  it("posts under a slope stop with it, the house beside them does not", () => {
    // Canopy: 150 thick under 2400 at its eave, where the posts' outer faces are. Veranda: 150 under 2500 at
    // an eave over the posts' centres; the outer faces, 60 mm past it, are tan 7° = 0.12278 a mm lower.
    for (const [name, level, stop] of [
      ["mono-canopy", 1, 2_250_000],
      ["veranda", 0, 2_342_633],
    ] as const) {
      const c = plan(name);
      expect(
        c.roofStops.map((r) => [r.level, r.at, r.inside]),
        name,
      ).toEqual([[level, stop, false]]);
      const posts = c.solids.filter((s) => s.kind === "column");
      expect(posts.length, name).toBe(name === "veranda" ? 5 : 2);
      expect(new Set(posts.map((s) => s.z1)), name).toEqual(new Set([stop]));
      const at = posts[0] as Solid;
      const mid = at.rings[0]?.reduce((t, p) => t + p[1] / 4, 0) as number;
      const { bands } = sectionView(c, { kind: "section", look: "up", at: mid });
      const cut = bands.filter((b) => b.cells.some((x) => x.cut && x.key === at.key));
      expect([cut[0]?.z0, cut[cut.length - 1]?.z1], name).toEqual([at.z0, stop]);
      expect(Math.max(...c.solids.filter((s) => s.kind === "wall").map((s) => s.z1)), name).toBeGreaterThan(stop);
    }
  });

  // Pitch 45°, so a roof climbs a mm a mm: its underside over a wall's outer face, 200 in from the eave line, is
  // the eaves plus 200 less the slab's 150.
  const TWO = `plan "Two gables" { units mm
  height 2600
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
  wall id=mid partition thickness 100 { (0,3000) (12000,3000) }
  room id=a at (0,0) size 12000x3000 label "A"
  room id=b at (0,3000) size 12000x3000 label "B"
  opening id=high at (3000,3000) wall mid width 900 head 2100
  opening id=low at (9000,3000) wall mid width 900 head 2100
  roof polygon (-300,-300) (6000,-300) (6000,6300) (-300,6300) ridge x pitch 45 eaves 2400
  roof polygon (6000,-300) (12300,-300) (12300,6300) (6000,6300) ridge x pitch 45 eaves 1900
}`;
  const RUN = `plan "Wall running out" { units mm
  height 2600
  wall id=shell exterior thickness 200 { (0,0) (5700,0) (5700,6000) (0,6000) close }
  wall id=run partition thickness 100 { (950,3000) (10050,3000) }
  room id=a at (0,0) size 5700x6000 label "A"
  opening id=in at (3000,3000) wall run width 900 head 2500
  opening id=out at (8000,3000) wall run width 900 head 2500
  roof polygon (-300,-300) (6000,-300) (6000,6300) (-300,6300) ridge x pitch 45 eaves 2400
}`;
  /** Every top of `key` and the stretch of x it is over, left to right, one entry a stretch. */
  const along = (c: CollectedMesh, key: string): Array<[top: number, x0: number, x1: number]> => {
    const all = c.solids
      .filter((s) => s.key === key)
      .map((s): [number, number, number] => {
        const xs = s.rings.flat().map((p) => p[0]);
        return [s.z1, Math.min(...xs), Math.max(...xs)];
      });
    return all.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
  };

  it("two roofs on one storey each stop what is under them: one wall is cut where they meet", () => {
    const c = collectMesh(sceneOf(TWO));
    // 2400 + 200 - 150 and 1900 + 200 - 150; the roofs meet at x = 6000.
    expect(c.roofStops.map((r) => r.at)).toEqual([2_450_000, 1_950_000]);
    expect(along(c, "L1/wall:shell")).toEqual([
      [2_450_000, -100_000, 6_000_000],
      [1_950_000, 6_000_000, 12_100_000],
    ]);
    // The inner wall stands under both ridges; its opening at 3000 keeps its lintel, the one at 9000 loses it.
    expect(along(c, "L1/wall:mid")).toEqual([
      [2_450_000, 100_000, 2_550_000],
      [2_450_000, 2_550_000, 3_450_000],
      [2_450_000, 3_450_000, 6_000_000],
      [1_950_000, 6_000_000, 8_550_000],
      [1_950_000, 9_450_000, 11_900_000],
    ]);
    const topOf = (id: string): number => Math.max(...c.solids.filter((s) => s.id === id).map((s) => s.z1));
    expect([topOf("high"), topOf("low")]).toEqual([2_150_000, 1_950_000]); // its casing's 50 over the head; cut
    expect(slopeRows(c).map(([key]) => key)).toEqual([
      "L1/wall:shell",
      "L1/wall:mid",
      "L1/opening:low:lining",
      "L1/opening:low:casing",
    ]);
  });

  it("a wall that runs out from under its roof keeps its own height past the edge, its openings too", () => {
    const c = collectMesh(sceneOf(RUN));
    expect(c.roofStops.map((r) => r.at)).toEqual([2_450_000]);
    expect(along(c, "L1/wall:run")).toEqual([
      [2_450_000, 950_000, 2_550_000],
      [2_450_000, 3_450_000, 5_600_000],
      [2_450_000, 5_800_000, 6_000_000],
      [2_600_000, 6_000_000, 7_550_000],
      [2_600_000, 7_550_000, 8_450_000],
      [2_600_000, 8_450_000, 10_050_000],
    ]);
    const topOf = (id: string): number => Math.max(...c.solids.filter((s) => s.id === id).map((s) => s.z1));
    expect([topOf("in"), topOf("out")]).toEqual([2_450_000, 2_550_000]);
  });

  it("a wall that cannot be cut stands under every roof over any of it, the lowest of which stops it", () => {
    const under = (a: number, b: number) => [{ outer: boxed(a, 0, b, 1_000_000) }];
    const wall = { outer: boxed(1_000_000, 0, 9_000_000, 100_000) };
    const roofs = [under(0, 4_000_000), under(4_000_000, 8_000_000)];
    expect(split(wall, roofs).map((p) => p.roofs)).toEqual([[0], [1], []]);
    expect(split(wall, roofs, () => null)).toEqual([{ poly: wall, roofs: [0, 1] }]);
  });

  /** A storey under a gable roof whose eaves are `eaves` over its floor, a window high in each gable. */
  const attic = (eaves: number): CollectedMesh =>
    collectMesh(
      sceneOf(`plan "Attic" { units mm
    level 0 "Ground" height 2600 {
      wall id=g exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=a at (0,0) size 8000x6000 label "A"
    }
    level 1 "Attic" height 2600 {
      wall id=w exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=b at (0,0) size 8000x6000 label "B"
      window id=low at (8000,3000) wall w width 1000 sill 300 head 1400
      window id=high at (0,3000) wall w width 1000 sill 1400 head 2000
      roof overhang 500 wall w ridge x pitch 45 eaves ${eaves}
    }
  }`),
    );
  const glazed = (c: CollectedMesh, id: string): Solid[] => c.solids.filter((s) => s.kind === "window" && s.id === id);

  it("a window across the one height is cut there, one above it is left out", () => {
    const c = attic(1500);
    // 1500 less the slab's 150 over a floor at 2600: inside the low window (300 to 1400), under the high one (1400 up).
    const stop = 3_950_000;
    expect(c.roofStops.map((r) => [r.level, r.at, r.inside])).toEqual([[1, stop, false]]);
    expect(Math.max(...glazed(c, "low").map((s) => s.z1))).toBe(stop);
    expect(glazed(c, "high")).toEqual([]);
    const rows = sectionView(c, { kind: "elevation", look: "left" }).assumptions;
    const windows = rows.filter((a) => a.rule === "section-omits-opening-under-slope");
    expect(windows.map((a) => [a.id, (a.value as { omitted: string }).omitted])).toEqual([
      ["low", "the part above"],
      ["high", "all of it"],
    ]);
  });

  it("an attic with no knee wall leaves nothing: no window hangs in the air", () => {
    const c = attic(100);
    expect(c.roofStops.map((r) => [r.level, r.at, r.inside])).toEqual([[1, 2_600_000, true]]);
    expect(c.solids.filter((s) => s.level === 1 && s.kind !== "slab" && s.kind !== "floor")).toEqual([]);
    const rows = sectionView(c, { kind: "elevation", look: "left" }).assumptions;
    const inside = rows.filter((a) => a.rule === "section-storey-inside-roof");
    expect(inside.map((a) => a.value)).toEqual([{ omitted: "what ends at the roof" }]);
  });
});

describe("what a view leaves out is said", () => {
  const said = (name: string, rule: string) =>
    sectionView(plan(name), { kind: "elevation", look: "up" }).assumptions.filter((a) => a.rule === rule);

  it("the winder stair of haus_winders is drawn, none of it left out, on the waist it assumes where it shows", () => {
    // Card DS15: each climb is drawn as its own solids (`stairParts`): 10 treads, 4 winders and 2 treads, all
    // carrying a foot that names their node. None is left out, so no row says so; the elevation from the south
    // shows none of it (it stands inside), the section through the middle across x does.
    const c = plan("haus_winders");
    const stairs = c.mesh.nodes.filter((n) => n.kind === "stair" && !n.part);
    expect(stairs.length).toBe(3);
    for (const n of stairs) {
      const parts = c.solids.filter((s) => s.key === n.key);
      expect(parts.length, n.key).toBe(16);
      expect(parts.every((s) => s.kind === "stair" && s.foot?.stair === n.key)).toBe(true);
      expect(parts.filter((s) => s.foot?.kind === "fan").length).toBe(4);
    }
    expect(c.leftOut.filter((l) => l.kind === "stair")).toEqual([]);
    expect(said("haus_winders", "section-omits-stairs")).toEqual([]);
    expect(said("haus_winders", "section-stair-waist-default")).toEqual([]);
    const across = viewsOf(c).find((v) => v.kind === "section" && v.look === "right") as View;
    expect(
      sectionView(c, across)
        .assumptions.filter((a) => a.rule === "section-stair-waist-default")
        .map((a) => [a.kind, a.field, a.value]),
    ).toEqual([["stair", "waist_mm", 150]]);
  }, 60_000);

  it("a sloped roof, the tops under it, and furniture", () => {
    expect(said("gable-cottage", "section-omits-sloped-roof").length).toBe(1);
    expect(said("gable-cottage", "section-omits-top-under-slope").map((a) => [a.id, a.field, a.value])).toEqual([
      ["shell", "above_mm(L1)", { omitted: "the part above", from: 2450, to: 4823.695 }],
      ["mid", "above_mm(L1)", { omitted: "the part above", from: 2450, to: 4823.695 }],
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
  return {
    mesh: { version: 0, kind: "mesh3d", name: "bare", assumptions: [], nodes },
    solids,
    leftOut: [],
    roofStops: [],
  };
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
  it.each(["laneway-house", "hillside-villa", "aquarium", "s5-door-on-arc", "haus_winders"])(
    "%s",
    (name) => {
      const c = plan(name);
      // Every ring turned to start elsewhere and run the other way, and the solids back to front, odd ones first.
      const turned = c.solids.map((s) => ({ ...s, rings: s.rings.map((r) => [...r.slice(1), r[0] as Pt].reverse()) }));
      const dealt = [...turned.filter((_, i) => i % 2 === 1), ...turned.filter((_, i) => i % 2 === 0)].reverse();
      for (const v of viewsOf(c)) {
        const [a, b] = [sectionView(c, v), sectionView({ ...c, solids: dealt }, v)];
        expect(JSON.stringify(a.bands) === JSON.stringify(b.bands), `${v.kind} ${v.look} bands`).toBe(true);
        expect(JSON.stringify(a.lines) === JSON.stringify(b.lines), `${v.kind} ${v.look} lines`).toBe(true);
      }
    },
    60_000,
  );
});

/**
 * The points T3 passes over beside a stair's sloping side (`Report.nearSlope`), by plan and view: as measured, and
 * never more. The section across haus_winders' middle cuts its stairs' fans, whose bands split a micrometre or two
 * thick where their corners pass one another.
 */
const NEAR_SLOPE: Readonly<Record<string, number>> = { "haus_winders 5": 4 };
/**
 * The points T3 does not ask about between two readings of a winder's fan (`Report.between`, § 9.3: there the
 * drawing's side is straight, the fan's is not), by plan and view: as measured, and never more. The check aims 8 by 8
 * points over each fan's body. Only a point within 35 mm vertically of the visible fan surface can pass.
 * In every view except the middle section looking right, a wall hides the fans.
 */
const BETWEEN: Readonly<Record<string, number>> = { "haus_winders 5": 95 };

describe("T3: rays through the mesh's triangles, and the check's own stairs, see what the cells say", () => {
  it.each(names)(
    "%s",
    (name) => {
      const c = plan(name);
      viewsOf(c).forEach((v, i) => {
        const { uniform, aimed } = check(c, v, sectionView(c, v).bands, 120, i + 1, scene(name));
        expect(uniform.samples, `${v.kind} ${v.look}`).toBeGreaterThan(0);
        expect([...uniform.wrong, ...aimed.wrong]).toEqual([]);
        // No point of this corpus falls on a cell's edge: a check that began to pass points over would say so. Beside
        // a stair's soffit, where a band a foot moves may be split a micrometre thick, a point may fall within the
        // rounding of a sloping side; those are counted apart, and few.
        const near = uniform.nearSlope + aimed.nearSlope;
        expect(uniform.skipped + aimed.skipped - near, `${v.kind} ${v.look} skipped`).toBe(0);
        expect(near, `${v.kind} ${v.look} beside a slope`).toBeLessThanOrEqual(NEAR_SLOPE[`${name} ${i}`] ?? 0);
        const between = uniform.between + aimed.between;
        expect(between, `${v.kind} ${v.look} between fan readings`).toBeLessThanOrEqual(BETWEEN[`${name} ${i}`] ?? 0);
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

describe("§ 9.3 on haus_winders: how far the drawn soffit of a winder is from its fan", () => {
  // Measured upright, at 9 points along every side of a cut stair cell that moves within its band (a ring's side cut
  // by the plane stands upright and does not move), against the fan's own height there (`footHeight`). The worst
  // planes run along the joint of the first winder and the flight below it, x = 3895 mm, the line every fan's side
  // turns from: measured 34.109 mm on a plane 37 µm past it (on the joint itself the plane is the side). 25 mm off it
  // the worst is 9.326 mm. Bounds a little above those, from above only (§ 9.3 adds no readings).
  const worst = (at: number): number => {
    const c = plan("haus_winders");
    const raw = footedEnvelope(c.solids, { kind: "section", look: "right", at });
    let most = 0;
    let measured = 0;
    for (const b of raw.bands) {
      if (!b.top) continue;
      b.pieces.forEach((p, i) => {
        const q = (b.top as typeof b.pieces)[i] as (typeof b.pieces)[number];
        const s = raw.solids[p.solid]?.s as Solid;
        if (p.face !== null || s.kind !== "stair" || s.foot?.kind !== "fan") return;
        for (const [u0, u1] of [
          [p.u0, q.u0],
          [p.u1, q.u1],
        ] as const) {
          if (u0 === u1) continue;
          for (let k = 0; k <= 8; k++) {
            const [z, u] = [b.z0 + ((b.z1 - b.z0) * k) / 8, u0 + ((u1 - u0) * k) / 8];
            // Looking right, `u` is y on the plane x = at.
            const pt: Pt = [at, u];
            if (!inRing(s.rings[0] as Pt[], pt)) continue;
            const h = footHeight(s.foot, pt);
            if (h >= s.z0 && h <= s.z1) {
              measured++;
              most = Math.max(most, Math.abs(z - h) / 1000);
            }
          }
        }
      });
    }
    expect(measured, `x = ${at} µm`).toBeGreaterThan(0);
    return most;
  };
  it("on the joint of the first winder and the flight below, and 25 mm off it", () => {
    expect(worst(3_895_037)).toBeLessThan(34.5);
    expect(worst(3_920_037)).toBeLessThan(9.5);
  });
});

/** Whether `p` is inside `ring` (even-odd). */
function inRing(ring: readonly Pt[], [x, y]: Pt): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i] as Pt, ring[j] as Pt];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

describe("a winder stair on thirds of a millimetre, both ways round", () => {
  // At x = 10000/3 a flight's head is round(at) + round(size) = 6666666 µm while its landing starts at
  // round(2 × 10000/3) = 6666667: a side found by comparing the two for equality is found nowhere. The fans read
  // their sides off the ring's order (`stairParts`) and the check off the treads' own levels, so neither compares.
  const thirds = (stair: string) => `plan "Thirds" { units mm
  let A = 10000 / 3
  level 0 "G" height 3000 {
    wall id=w exterior thickness 200 { (0,0) (14000,0) (14000,9000) (0,9000) close }
    room id=r at (0,0) size 14000x9000 label "R"
    ${stair}
  }
  level 1 "U" height 3000 {
    wall id=u exterior thickness 200 { (0,0) (14000,0) (14000,9000) (0,9000) close }
    room id=b at (0,0) size 14000x9000 label "B"
  }
}`;
  // Each section row gives the fraction across the landing and the measured upper counts
  // of points passed over between readings, looking up and looking right respectively.
  const CASES = [
    // Its first flight's foot on its left (x = A), its second's on its top: east, then a quarter turn.
    {
      feet: "left, top",
      source: `stair id=s dir up width 1000 {
      flight at (A, A) size A x 1000
      landing at (2 * A, A) size 1000x1000 winders 3
      flight at (2 * A, A + 1000) size 1000 x A
    }`,
      sections: [
        [0.2, 28, 23],
        [0.5, 44, 31],
        [0.8, 80, 39],
      ],
    },
    // Reflect the first turn across a horizontal line: east, then north.
    {
      feet: "left, bottom",
      source: `stair id=s dir up width 1000 {
      flight at (A, 2 * A) size A x 1000
      landing at (2 * A, 2 * A) size 1000x1000 winders 3
      flight at (2 * A, A) size 1000 x A
    }`,
      sections: [
        [0.2, 38, 23],
        [0.5, 25, 31],
        [0.8, 22, 39],
      ],
    },
    // The first case turned round: its first flight's foot on its right, its second's on its bottom.
    {
      feet: "right, bottom",
      source: `stair id=s dir up width 1000 {
      flight at (2 * A + 1000, 2 * A) size A x 1000
      landing at (2 * A, 2 * A) size 1000x1000 winders 3
      flight at (2 * A, A) size 1000 x A
    }`,
      sections: [
        [0.2, 38, 83],
        [0.5, 25, 63],
        [0.8, 22, 40],
      ],
    },
  ] as const;
  it("finds the inside corner even when the opposite corner comes first in the rings", () => {
    const s = sceneOf(thirds(CASES[0].source.replace("winders 3", "winders 2")));
    const { mesh } = collectMesh(s);
    const landing = s.levels[0]?.stairs[0]?.landings?.[0];
    if (!landing?.winders) throw new Error("missing winders");
    // East then south: the bottom left touches both flights. Start each ring at
    // the other end of the shared diagonal. Also try one undivided tread in Scene3D.
    const [a, b] = landing.winders as [Pt[], Pt[]];
    const corner = () =>
      stairBodies(s, mesh, { kind: "elevation", look: "right" }).flatMap(({ fan }) =>
        fan?.foot.kind === "fan" ? [fan.foot.apex] : [],
      );
    landing.winders = [[...a].reverse(), [...b.slice(1), b[0] as Pt]];
    // Looking right, (u, depth) = (y, x).
    const inside = [4_333_333, 6_666_667];
    expect(corner()).toEqual([inside, inside]);
    landing.winders = [
      [
        [7_666_667, 3_333_333],
        [7_666_667, 4_333_333],
        [6_666_667, 4_333_333],
        [6_666_667, 3_333_333],
      ],
    ];
    expect(corner()).toEqual([inside]);
  });

  it.each(CASES)(
    "feet $feet: drawn, the check agrees, its soffit climbs without a break",
    ({ feet, source, sections }) => {
      const s = sceneOf(thirds(source));
      const c = collectMesh(s);
      const stair = s.levels[0]?.stairs[0];
      expect(stair?.flights?.map((f) => f.foot)).toEqual(feet.split(", "));
      const parts = c.solids.filter((x) => x.kind === "stair");
      // 12 + 12 treads (round(3333.333 / 280)) and 3 winders, none left out.
      expect(parts).toHaveLength(27);
      expect(c.leftOut.filter((l) => l.kind === "stair")).toEqual([]);
      // Along the going every part's soffit starts where the one before ends, and climbs: the first flight's (on
      // each of its treads), the three fans, the second flight's.
      const feet0 = parts.map((p) => p.foot as NonNullable<Solid["foot"]>);
      const runs = feet0.filter((f, i) => i === 0 || f !== feet0[i - 1]);
      expect(runs.map((f) => f.kind)).toEqual(["plane", "fan", "fan", "fan", "plane"]);
      runs.forEach((f, i) => {
        expect(f.z1).toBeGreaterThan(f.z0);
        if (i > 0) expect(f.z0).toBe((runs[i - 1] as typeof f).z1);
      });
      // Each fan turns on from the side the one before turned to.
      const fans = runs.filter((f) => f.kind === "fan");
      fans.forEach((f, i) => {
        if (i > 0 && f.kind === "fan" && fans[i - 1]?.kind === "fan") expect(f.from).toEqual(fans[i - 1]?.to);
      });
      const landing = stair?.landings?.[0]?.at as Pt;
      const views: [View, number][] = [
        [{ kind: "elevation", look: "up" }, 0],
        [{ kind: "elevation", look: "left" }, 0],
      ];
      for (const [t, up, right] of sections) {
        views.push(
          [{ kind: "section", look: "up", at: Math.round(landing[1] + 1_000_000 * t) + 37 }, up],
          [{ kind: "section", look: "right", at: Math.round(landing[0] + 1_000_000 * t) + 37 }, right],
        );
      }
      for (const [v, limit] of views) {
        const got = check(c, v, sectionView(c, v).bands, 200, 1, s);
        const label = JSON.stringify(v);
        expect(got.uniform.samples, label).toBeGreaterThanOrEqual(200);
        expect(got.aimed.samples, label).toBeGreaterThanOrEqual(295);
        expect(got.uniform.between + got.aimed.between, label).toBeLessThanOrEqual(limit);
        expect([...got.uniform.wrong, ...got.aimed.wrong], `${v.kind} ${v.look}`).toEqual([]);
      }
    },
    60_000,
  );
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
  it("the stair lost, which the check builds for itself from the plan's flights", () => {
    // The section across the middle cuts the one stair (y 1000..4250 at x 100..1000): its solids gone, the check's own
    // closed flights, read from the Scene3D and not from those solids, are hit where no cell is.
    const fewer = { ...c, solids: c.solids.filter((s) => s.kind !== "stair") };
    expect(c.solids.some((s) => s.kind === "stair")).toBe(true);
    const lost = check(c, SECTION, sectionView(fewer, SECTION).bands, 400, 1, scene("two-storey"));
    expect(lost.uniform.wrong.length).toBeGreaterThan(0);
    expect(check(c, SECTION, sectionView(c, SECTION).bands, 400, 1, scene("two-storey")).uniform.wrong).toEqual([]);
  });
  it("a crossing missed, which only the aimed rays are sure to find", () => {
    const bands = FAULTS.crossingMissed(sectionView(CROSSED, ELEVATION).bands);
    expect(check(CROSSED, ELEVATION, bands, 0).aimed.wrong.length).toBeGreaterThan(0);
  });
});

/**
 * T7: the six views of each plan, bands and lines, as one SHA-256, taken on Windows with Node 26. CI's Node 22
 * shards compare it on Linux in every PR; its `Windows tests` shards, in a train, on `main` and nightly. A
 * row moves with the plan's source, its mesh or the envelope, and only with the reason in the commit. Stairs drawn
 * (card DS15) moved garden-house, haus_winders, hillside-villa and two-storey, each in the one section its stair
 * shows in, and in no elevation.
 * RM9.609 (coordinator's approval on #2477): aquarium moves. Its round wall and the walls that end in it are cut at the
 * same points (`wallOwnership`).
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  // RM9.630: parallel jambs on curved doorways (was 924e6fd6).
  ["aquarium", "7550d1270092e96acfcdfc87600bb07c291c311b70675f80a309d6dbdd209d49"],
  ["gable-cottage", "8d402cd37bada8670d8c434d3dd7c4e21187f4b788940b4bb3c15e50e65cbb36"],
  ["garden-house", "fcf7a3860c25eebb4a4c8d0fc5d187d3b2d1469509c82d8e1ec9b7bf711640c3"],
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 0bcf3e08).
  ["haus_winders", "452277913e2e4759b409969561c8e547c7831eeaafaee06bfa8e075ce87542b5"],
  ["hillside-villa", "d9219d9e4527ed0968333fd54b0305d52c097c32d1ac0bbb435f2f0f77ec80ca"],
  ["laneway-house", "32098aa8847ef5eec5b724cfecb29d69e0e077746709a3cf56c607a4ecd4393a"],
  // RM9.630: parallel jambs on curved doorways (was 279b89fd).
  ["s5-door-on-arc", "236099ec65827b22895cf2b153c4ae8cdda933d0e94046661aa866d34b5bf0ce"],
  ["mono-canopy", "26b29545c8c4739f1c94abf0d7251847d3b6ec39e80c134be9c0d29fea0ccc2f"],
  ["two-storey", "2178e5eb07c7984f165d9566083436a2d2095865247b4cbedd0ed0215626696a"],
  ["veranda", "77a553e0a1d68d277b5b21070cb6de100f2ec0fef56a50920111c8c3c8e75dab"],
];
describe("T7: one digest on every machine", () => {
  it.each(PINS)(
    "%s",
    (name, want) => {
      const c = plan(name);
      const parts: string[] = [];
      for (const v of viewsOf(c)) {
        const { bands, lines } = sectionView(c, v);
        parts.push(JSON.stringify([bands, lines]));
      }
      expect(sha256(parts.join(""))).toBe(want);
    },
    60_000,
  );
});
