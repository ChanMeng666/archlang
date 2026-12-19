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
import type { Look, View } from "../src/section/envelope.js";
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

  it("stop at the lowest top of what stands under a sloped roof, and say from where", () => {
    const { solids, leftOut, mesh } = plan("gable-cottage");
    const sloped = leftOut.filter((l) => l.why === "above-lowest-top");
    expect(sloped.length).toBeGreaterThan(0);
    for (const l of sloped) {
      const node = mesh.nodes.find((n) => n.key === l.key) as MeshNode;
      const ys = node.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
      expect(l.to).toBe(Math.max(...ys));
      expect(Math.min(...solids.filter((s) => s.key === l.key).map((s) => s.z1))).toBeLessThanOrEqual(l.from as number);
    }
    expect(leftOut.some((l) => l.kind === "roof" && l.why === "not-a-prism")).toBe(true);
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
    expect(said("gable-cottage", "section-omits-top-under-slope").length).toBeGreaterThan(0);
    const pieces = plan("laneway-house").mesh.nodes.filter((n) => n.kind === "furniture").length;
    expect(said("laneway-house", "section-omits-furniture").map((a) => a.value)).toEqual([{ omitted: pieces }]);
  });

  it("no shell of another kind is left out anywhere", () => {
    for (const name of names) expect(said(name, "section-omits-non-prism"), name).toEqual([]);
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

/** Solids and the mesh they would be, for an envelope with nothing else in it. */
function bare(parts: ReadonlyArray<{ id: string; ring: Pt[]; z: [number, number] }>): CollectedMesh {
  const solids: Solid[] = parts.map(({ id, ring, z }) => ({
    key: `L0/wall:${id}`,
    level: 0,
    kind: "wall",
    id,
    rings: [ring],
    z0: z[0],
    z1: z[1],
  }));
  const nodes = parts.map(({ id, ring, z }, order): MeshNode => {
    const shell = prism({ outer: ring }, z[0], z[1]);
    if (!shell) throw new Error(id);
    return { key: `L0/wall:${id}`, level: 0, kind: "wall", id, stage: "walls", order, extras: {}, shells: [shell] };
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

  it("cuts what ends on the plane from in front, and sees what begins on it", () => {
    const box = (id: string, x0: number, y0: number, y1: number) => ({
      id,
      ring: [
        [x0, y0],
        [x0 + 1000, y0],
        [x0 + 1000, y1],
        [x0, y1],
      ] as Pt[],
      z: [0, 1000] as [number, number],
    });
    // Looking up from y = 0: `near` stands from y = 0 to 1000, on the viewer's side; `far` from -1000 to 0.
    const c = bare([box("near", 0, 0, 1000), box("far", 5000, -1000, 0)]);
    const { bands } = sectionView(c, { kind: "section", look: "up", at: 0 });
    expect(bands[0]?.cells.map((x) => [x.key, x.cut, x.u0, x.u1, x.d0])).toEqual([
      ["L0/wall:near", true, 0, 1000, 0],
      ["L0/wall:far", false, 5000, 6000, 0],
    ]);
  });

  it("draws no line between flush solids of one class", () => {
    const box = (id: string, x0: number, z: [number, number]) => ({
      id,
      ring: [
        [x0, 0],
        [x0 + 1000, 0],
        [x0 + 1000, 500],
        [x0, 500],
      ] as Pt[],
      z,
    });
    const c = bare([box("a", 0, [0, 1000]), box("b", 1000, [0, 1000]), box("c", 0, [1000, 2000])]);
    const { lines } = sectionView(c, { kind: "elevation", look: "up" });
    expect(lines.map((l) => [l.kind, l.u0, l.z0, l.u1, l.z1])).toEqual([
      ["outline", 0, 0, 2000, 0],
      ["outline", 0, 0, 0, 2000],
      ["outline", 2000, 0, 2000, 1000],
      ["outline", 1000, 1000, 2000, 1000],
      ["outline", 1000, 1000, 1000, 2000],
      ["outline", 0, 2000, 1000, 2000],
    ]);
  });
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
 * T7: the six views of each plan, bands and lines, as one SHA-256. CI's Linux and Windows legs both run
 * this, so they compare the arithmetic across machines. Taken on Windows, Node 26. A row moves with the
 * plan's source, its mesh or the envelope, and only with the reason in the commit.
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  ["aquarium", "4d95eafdd4e8b62fb86beea51c2813a59c8fd0a6c41e72d615d52458bcdfe1df"],
  ["gable-cottage", "f95b72f7fd8fe337b1409dc535afde5e484b18411a36c14eaa741a8dd8f726d9"],
  ["garden-house", "6926b54410a59e17edec95080bc97debb3ecdce1cbdc0fca575c4c571e85781c"],
  ["haus_winders", "dc8049c005381c253c9adf5d3ec40a0783f781ae61144664bf1f62922eb75c5e"],
  ["hillside-villa", "1ad4ba4e78facc5b416edf7e9b50881df075fdaaf915ed630b9d1de1f17a1e5c"],
  ["laneway-house", "b33084693bc70c14bfec7f45c3f9e7ac88604b3e3d32a0049e983769cfc225ae"],
  ["s5-door-on-arc", "c403c8f4fc9607e8d10b30821b374dfa31dd7f4fefc9f2cc692411c81c41623a"],
  ["two-storey", "8b874bb5ed2f15c70cec2f94b1384c5e2cda7f81339fb3b029f265909bf009a3"],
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
