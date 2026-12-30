/**
 * The storey joint (public-surfaces card X4 follow-up): a wall or column wholly under the slab of
 * the storey above stops at that slab's underside, so the two solids never overlap and never share
 * the 200 mm band of the slab's edge (where the coplanar faces fought in depth: a sliver along the
 * joint in the assembled view). Checked over the corpus: every stopped node tops out exactly at the
 * underside, is ledgered `stops-under-slab-above`, and sits on a storey with a storey above; a
 * one-storey plan, and the top storey of any plan, stops nothing; an opening whose head is past the
 * underside is cut there (`head-at-slab-above`). Two synthetic plans hold the containment: a wall
 * across a notch of the storey above, or under its void, keeps its height there.
 *
 * A wall only part of whose plan lies under that slab (card RM9.206) is cut along the slab's edge:
 * that part stops at the underside, the rest keeps its height, one row
 * (`part-stops-under-slab-above`) outlines the part, and no line of the wall's outline marks the cut
 * below the underside. No wall of the corpus shares any volume with the slab above it.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type MeshNode, type Shell, validateScene3D } from "../src/index.js";
import { prism } from "../src/mesh/extrude.js";
import { cutUnder, planArea } from "../src/mesh/slab.js";
import { checkShells, signedVolume } from "../src/node.js";
import { replayPayload } from "../src/replay/payload.js";
import { steppedTop, wallLines } from "../src/replay/wall-lines.js";
import { overlapArea } from "../src/scene3d/overlap.js";
import type { Polygon, Pt } from "../src/scene3d/types.js";
import { EXAMPLE_FILES, EXAMPLES_LIST, WORLD } from "./corpus.js";
import { inside, sharedVolumes } from "./probe.js";

const SLAB_UM = 200 * 1000;

const topOf = (n: MeshNode): number => {
  let max = -Infinity;
  for (const s of n.shells)
    for (let i = 1; i < s.positions.length; i += 3) max = Math.max(max, s.positions[i] as number);
  return max;
};

const corpus = EXAMPLES_LIST.map(([name, src]) => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) return undefined;
  return { name, scene: r.scene, mesh: buildMesh(r.scene) };
}).filter((c) => c !== undefined);

/** A plan's mesh, and the height its storey-1 wall `id` reaches. */
const built = (src: string, curveTolMm?: number) => {
  const r = adaptPlan(src, { curveTolMm });
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  const top = (id: string): number => {
    const n = mesh.nodes.find((x) => x.level === 1 && x.kind === "wall" && x.id === id);
    return n ? topOf(n) : Number.NaN;
  };
  return { mesh, top, scene: r.scene };
};

describe("the storey joint", () => {
  it("stops a wall or column under the slab above at its underside, and nothing else", () => {
    let stopped = 0;
    for (const { name, scene, mesh } of corpus) {
      const levels = scene.levels.map((l) => l.level);
      const entries = mesh.assumptions.filter((a) => a.rule === "stops-under-slab-above");
      if (levels.length === 1) expect(entries, name).toEqual([]);
      for (const a of entries) {
        // The storey is in the field (`top_mm(L<n>)`): an id may stand on several storeys.
        const level = Number(/^top_mm\(L(-?\d+)\)$/.exec(a.field)?.[1]);
        const nodes = mesh.nodes.filter(
          (n) => n.kind === a.kind && n.id === a.id && n.level === level && n.part === undefined,
        );
        expect(nodes.length, `${name} ${a.kind}:${a.id} on L${level}`).toBe(1);
        const i = levels.indexOf(level);
        const above = scene.levels[i + 1];
        expect(above, `${name} ${a.id}: a storey above L${level}`).toBeDefined();
        const underside = (above?.elevation ?? 0) - SLAB_UM;
        for (const n of nodes) expect(topOf(n), `${name} ${a.kind}:${a.id}`).toBe(underside);
        expect(a.value, `${name} ${a.id}`).toBe((underside - (scene.levels[i]?.elevation ?? 0)) / 1000);
        stopped++;
      }
      // The top storey stops nothing.
      const top = levels.at(-1);
      expect(
        entries.filter((a) => a.field === `top_mm(L${top})`),
        name,
      ).toEqual([]);
    }
    expect(stopped).toBeGreaterThan(0);
  });

  it("cuts an opening of a stopped wall at the underside when its head reaches past it (the slab is its lintel)", () => {
    let cut = 0;
    for (const { name, scene, mesh } of corpus) {
      for (const a of mesh.assumptions.filter((x) => x.rule === "head-at-slab-above")) {
        const level = Number(/^head_mm\(L(-?\d+)\)$/.exec(a.field)?.[1]);
        const lv = scene.levels.find((l) => l.level === level);
        const o = lv?.openings.find((x) => x.id === a.id);
        expect(o, `${name} ${a.id}`).toBeDefined();
        // Its host is stopped, and the opening's head was past the underside the entry names.
        const host = mesh.assumptions.find(
          (x) => x.rule === "stops-under-slab-above" && x.id === o?.host && x.field === `top_mm(L${level})`,
        );
        expect(host?.value, `${name} ${a.id}'s host ${o?.host}`).toBe(a.value);
        expect((o?.head ?? 0) / 1000, `${name} ${a.id}`).toBeGreaterThan(a.value as number);
        cut++;
      }
    }
    expect(cut).toBeGreaterThan(0);
  });

  it("two-storey: every storey-1 wall stops at storey 2's slab, 2500 mm up", () => {
    const c = corpus.find((x) => x.name === "two-storey.arch");
    expect(c).toBeDefined();
    const walls = c?.mesh.nodes.filter((n) => n.kind === "wall" && n.level === 1) ?? [];
    expect(walls.map((n) => n.id).sort()).toEqual(["hall_w", "kitchen_w", "shell"]);
    for (const n of walls) expect(topOf(n), n.id).toBe(2_500_000);
  });

  it("turning-stair: both storey-1 walls stop at storey 2's slab, 2550 mm up", () => {
    const c = corpus.find((x) => x.name === "turning-stair.arch");
    const stops = c?.mesh.assumptions.filter((a) => a.rule === "stops-under-slab-above") ?? [];
    expect(stops.map((a) => `${a.kind}:${a.id}@${a.field}=${a.value}`)).toEqual([
      "wall:exterior@top_mm(L1)=2550",
      "wall:hall|living@top_mm(L1)=2550",
    ]);
  });

  // The whole footprint must lie under slab, never just its corners (review of PR #519, M1): each
  // plan has a control wall wholly under slab (`under`, stopped) and one whose ends are under slab
  // but whose middle is not (`across`, kept at its height). A corner test stopped both.
  const ground = (extra: string, across: string) => `
    level 1 "Ground" {
      wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      wall id=under partition thickness 100 { (1000,1000) (7000,1000) }
      wall id=across partition thickness 100 { ${across} }
      room id=hall at (0,0) size 8000x6000 label "Hall"
      ${extra}
    }`;

  it("keeps a wall across a notch of the storey above at its height (the upper storey a U)", () => {
    const { top } = built(`plan "notch" { units mm grid 50 height 2700
      ${ground("", "(1000,5000) (7000,5000)")}
      level 2 "Upper" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (6000,6000) (6000,2000) (2000,2000) (2000,6000) (0,6000) close }
        room id=a at (0,0) size 8000x2000 label "A"
        room id=b at (0,2000) size 2000x4000 label "B"
        room id=c at (6000,2000) size 2000x4000 label "C"
      }
    }`);
    expect(top("under")).toBe(2_500_000);
    expect(top("across")).toBe(2_700_000);
    // The ground storey's shell runs under the notch along its north side: it keeps its height there.
    expect(top("shell")).toBe(2_700_000);
  });

  it("keeps a wall under a void of the storey above at its height, its corners outside the void", () => {
    const { mesh, top } = built(`plan "void" { units mm grid 50 height 2700
      ${ground("window id=tall on shell at 4000 width 1200 sill 300 head 2600", "(1000,3000) (7000,3000)")}
      level 2 "Upper" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=top at (0,0) size 8000x6000 label "Top"
        void id=well at (3000,2500) size 2000x1000
      }
    }`);
    expect(top("under")).toBe(2_500_000);
    expect(top("across")).toBe(2_700_000);
    // m1: the shell is wholly under slab although its window's head (2600) is past the underside
    // (2500): the wall stops there all the same, and the window with it, ledgered.
    expect(top("shell")).toBe(2_500_000);
    const win = mesh.nodes.find((n) => n.kind === "window" && n.id === "tall" && n.part === "frame");
    expect(win && topOf(win)).toBe(2_500_000);
    expect(
      mesh.assumptions.filter((a) => a.rule === "head-at-slab-above").map((a) => `${a.kind}:${a.id}=${a.value}`),
    ).toEqual(["window:tall=2500"]);
  });
});

/** A node's level faces at height `y` as plan triangles. */
const levelFaces = (shells: readonly Shell[], y: number): Polygon[] =>
  shells.flatMap((s) => {
    const at = (i: number): [number, number, number] => [
      s.positions[3 * i] as number,
      s.positions[3 * i + 1] as number,
      s.positions[3 * i + 2] as number,
    ];
    const out: Polygon[] = [];
    for (let t = 0; t < s.indices.length; t += 3) {
      const tri = [0, 1, 2].map((k) => at(s.indices[t + k] as number));
      if (tri.every((p) => p[1] === y)) out.push({ outer: tri.map((p): Pt => [p[0], p[2]]) });
    }
    return out;
  });

/**
 * The volume (cm³) each standing wall shares with the slab above it, off the mesh's own faces. Every
 * wall piece here is a prism (no plan of the corpus puts a pitched roof under a storey), so a shell's
 * top faces over the slab's, times how far it stands into the slab, is that volume.
 */
function sharedWithSlabAbove(mesh: Mesh3D): Map<string, number> {
  const out = new Map<string, number>();
  const levels = [...new Set(mesh.nodes.map((n) => n.level))];
  levels.slice(0, -1).forEach((level, i) => {
    const slab = mesh.nodes.find((n) => n.level === levels[i + 1] && n.kind === "slab");
    if (!slab) return;
    const ys = slab.shells.flatMap((s) => s.positions.filter((_, k) => k % 3 === 1));
    const [under, top] = [Math.min(...ys), Math.max(...ys)];
    const over = levelFaces(slab.shells, top);
    for (const w of mesh.nodes.filter((n) => n.level === level && n.kind === "wall" && n.part === undefined)) {
      let v = 0;
      for (const s of w.shells) {
        const high = Math.min(top, Math.max(...s.positions.filter((_, k) => k % 3 === 1)));
        if (high <= under) continue;
        for (const f of levelFaces([s], high)) for (const g of over) v += overlapArea(f, g) * (high - under);
      }
      out.set(w.key, v / 1e12);
    }
  });
  return out;
}

const PART = "part-stops-under-slab-above";

/** The wall outline's segments of every storey-1 wall below `y`, clipped there, as the preview draws them. */
function linesBelow(mesh: Mesh3D, y: number): string[] {
  const nodes = mesh.nodes
    .filter((n) => n.level === 1 && (n.kind === "wall" || n.kind === "column"))
    .map((n) => {
      const positions: number[] = [];
      const indices: number[] = [];
      for (const s of n.shells) {
        const base = positions.length / 3;
        positions.push(...s.positions);
        indices.push(...s.indices.map((k) => k + base));
      }
      return { key: n.key, kind: n.kind, ...(n.part ? { part: n.part } : {}), positions, indices };
    });
  const out: string[] = [];
  for (const l of wallLines(nodes))
    for (let k = 0; l && k < l.length; k += 6) {
      const [a, b] = [l.slice(k, k + 3), l.slice(k + 3, k + 6)] as [number[], number[]];
      if (Math.min(a[1] as number, b[1] as number) >= y) continue;
      out.push([a, b].map((p) => `${p[0]},${Math.min(p[1] as number, y)},${p[2]}`).join(" "));
    }
  return out.sort();
}

describe("a wall partly under the slab above (card RM9.206)", () => {
  const meshOf = (name: string) => {
    const c = corpus.find((x) => x.name === name);
    if (!c) throw new Error(name);
    return c;
  };
  const shellOf = (m: Mesh3D): MeshNode => m.nodes.find((n) => n.key === "L1/wall:shell") as MeshNode;

  it("no wall of any example shares volume with the slab above, and two of them are cut for it", () => {
    let walls = 0;
    const cut: string[] = [];
    for (const [name, src] of Object.entries(EXAMPLE_FILES)) {
      const r = adaptPlan(src, { world: WORLD });
      if (!r.ok) continue;
      const mesh = buildMesh(r.scene);
      for (const [key, v] of sharedWithSlabAbove(mesh)) {
        walls++;
        expect(v, `${name} ${key}`).toBe(0);
      }
      cut.push(...mesh.assumptions.filter((a) => a.rule === PART).map((a) => `${name} ${a.kind}:${a.id} ${a.field}`));
    }
    expect(walls).toBeGreaterThan(50);
    expect(cut.sort()).toEqual([
      "garden-house.arch wall:shell top_mm(L1)",
      "hillside-villa.arch wall:shell top_mm(L1)",
    ]);
  }, 60_000);

  it("garden-house: the shell stops under the upper storey and keeps its height round the garage", () => {
    const { mesh } = meshOf("garden-house.arch");
    const shell = shellOf(mesh);
    const at = (x: number, z: number, y: number): boolean =>
      shell.shells.some((s) => inside(s, [x * 1000, y * 1000, z * 1000]));
    // Either side of the slab's edge, x = 14150, in the north wall; and the garage's far wall.
    for (const [x, z, high] of [
      [14100, 4500, 2800],
      [14200, 4500, 3000],
      [14100, 10500, 2800],
      [14200, 10500, 3000],
      [19500, 8000, 3000],
      [2500, 12000, 2800],
    ] as const) {
      expect([at(x, z, high - 1), at(x, z, high + 1)], `${x},${z}`).toEqual([true, false]);
    }
    expect(shell.extras).toMatchObject({ height_mm: 3000, top_under_slab_mm: 2800 });
    expect(checkShells(mesh).failures).toEqual([]);
    // One row, and the outline of the part that was shortened.
    expect(mesh.assumptions.filter((a) => a.rule === PART)).toEqual([
      {
        kind: "wall",
        id: "shell",
        field: "top_mm(L1)",
        value: {
          top: 2800,
          plan: [
            [
              [
                [14150, 10650],
                [14150, 13650],
                [2350, 13650],
                [2350, 4350],
                [14150, 4350],
                [14150, 4650],
                [2650, 4650],
                [2650, 13350],
                [13850, 13350],
                [13850, 10350],
                [14150, 10350],
              ],
            ],
          ],
        },
        provenance: "derived",
        rule: PART,
      },
    ]);
  });

  it("the cut draws no line below the underside: the outline there is the one of the storey on its own", () => {
    const points = (l: string): number[][] => l.split(" ").map((p) => p.split(",").map(Number));
    const upright = (ls: string[]): string[] =>
      ls.filter((l) => points(l)[0]?.[0] === points(l)[1]?.[0] && points(l)[0]?.[2] === points(l)[1]?.[2]);
    const length = (ls: string[]): number =>
      ls.reduce((s, l) => {
        const [a, b] = points(l) as [number[], number[]];
        return s + Math.hypot(...a.map((x, k) => x - (b[k] as number)));
      }, 0);
    for (const name of ["garden-house.arch", "hillside-villa.arch"]) {
      const { scene, mesh } = meshOf(name);
      // Just under the underside, 2800: with no storey above nothing is cut or stopped.
      const alone = buildMesh({ ...scene, levels: scene.levels.slice(0, 1) });
      expect(alone.assumptions.some((a) => a.rule === PART)).toBe(false);
      const lines = linesBelow(mesh, 2_799_000);
      const before = linesBelow(alone, 2_799_000);
      // No upright line is added. A cut across a slanted chord (the villa's bay) draws that chord's foot
      // in two pieces that meet, so the whole length is the same to a rounding.
      expect(upright(lines).length, name).toBeGreaterThan(20);
      expect(upright(lines), name).toEqual(upright(before));
      expect(Math.abs(length(lines) - length(before)), name).toBeLessThan(10);
      if (name === "garden-house.arch") expect(lines).toEqual(before);
    }
  });

  it("the viewer draws the shortened part's top as a cut top, all of it and nothing else", () => {
    for (const { name, scene, mesh } of corpus) {
      const { nodes } = replayPayload(mesh, { title: name, svg: '<svg viewBox="0 0 1 1"></svg>' });
      const marked = nodes.filter((n) => n.cutTop !== undefined);
      const cut = name === "garden-house.arch" || name === "hillside-villa.arch";
      expect(
        marked.map((n) => [n.key, n.cutTop]),
        name,
      ).toEqual(cut ? [["L1/wall:shell", 2_800_000]] : []);
      for (const n of marked) {
        const isTop = steppedTop(n);
        const tops: Polygon[] = [];
        for (let i = 0; i < n.indices.length; i += 3) {
          const tri = n.indices.slice(i, i + 3);
          if (isTop?.(tri))
            tops.push({ outer: tri.map((v): Pt => [n.positions[3 * v] as number, n.positions[3 * v + 2] as number]) });
        }
        const plan = [
          ...(scene.levels[0]?.walls.find((w) => w.id === "shell")?.body ?? []),
          ...(scene.levels[0]?.openings ?? []).filter((o) => o.host === "shell").map((o) => ({ outer: o.cut })),
        ];
        const slab = scene.levels[1]?.footprint.map((outer) => ({ outer })) ?? [];
        const under = plan.reduce((s, p) => s + slab.reduce((a, r) => a + overlapArea(p, r), 0), 0);
        // In mm²: the part's whole plan, its openings' lintels with it.
        expect(Math.abs(planArea(tops) - under) / 1e6, name).toBeLessThan(1);
      }
    }
  });

  it("the two parts and the openings between them fill the wall's plan, and meet vertex to vertex", () => {
    const { scene, mesh } = meshOf("hillside-villa.arch");
    const shell = shellOf(mesh);
    const wall = scene.levels[0]?.walls.find((w) => w.id === "shell");
    const alone = buildMesh({ ...scene, levels: scene.levels.slice(0, 1) });
    const volume = (n: MeshNode): number => n.shells.reduce((s, x) => s + signedVolume(x), 0) / 1e12;
    const above = scene.levels[1]?.footprint.map((outer) => ({ outer })) ?? [];
    const cuts = (scene.levels[0]?.openings ?? []).filter((o) => o.host === "shell").map((o) => ({ outer: o.cut }));
    const plan = [...(wall?.body ?? []), ...cuts];
    const under = plan.reduce((s, p) => s + above.reduce((a, r) => a + overlapArea(p, r), 0), 0);
    // What the cut took off is the slab's own 200 mm over the part under it, and nothing else.
    expect(volume(shellOf(alone)) - volume(shell)).toBeCloseTo((under * 200_000) / 1e12, 0);
    const corners = (keep: (top: number) => boolean): Set<string> =>
      new Set(
        shell.shells
          .filter((s) => keep(Math.max(...s.positions.filter((_, k) => k % 3 === 1))))
          .flatMap((s) =>
            s.positions.flatMap((y, k) => (k % 3 === 1 ? [[s.positions[k - 1], y, s.positions[k + 1]].join()] : [])),
          ),
      );
    const [low, high] = [corners((t) => t === 2_800_000), corners((t) => t === 3_000_000)];
    const shared = [...low].filter((k) => k.split(",")[1] === "2800000" && high.has(k));
    // The bay's wall crosses the slab's edge, y = 10350, twice: two corners each time, at the underside.
    expect(shared.map((k) => k.split(",")[2])).toEqual(["10350000", "10350000", "10350000", "10350000"]);
  });

  /** A 12 × 6 m ground storey 2700 high, the storey above over its western 6 m (to x = 6100). */
  const wing = (openings: string, more = ""): string => `plan "Wing" { units mm grid 10 height 2700
    level 1 "Ground" {
      wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
      room id=hall at (0,0) size 12000x6000 label "Hall"
      ${openings}
    }
    level 2 "Upper" {
      wall id=up exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      room id=top at (0,0) size 6000x6000 label "Top"
      ${more}
    }
  }`;

  it("cuts a head at the underside when any of its opening lies under the slab, and leaves the others", () => {
    const { mesh, top } = built(
      wing(`window id=west on shell at 3000 width 1200 sill 300 head 2600
      window id=astride on shell at 6100 width 1200 sill 300 head 2600
      window id=east on shell at 9000 width 1200 sill 300 head 2600`),
    );
    expect(top("shell")).toBe(2_700_000);
    const frame = (id: string): number => {
      const n = mesh.nodes.find((x) => x.kind === "window" && x.id === id && x.part === "frame");
      return n ? topOf(n) : Number.NaN;
    };
    expect(["west", "astride", "east"].map(frame)).toEqual([2_500_000, 2_500_000, 2_600_000]);
    expect(
      mesh.assumptions.filter((a) => a.rule === "head-at-slab-above").map((a) => `${a.kind}:${a.id}=${a.value}`),
    ).toEqual(["window:west=2500", "window:astride=2500"]);
    expect(checkShells(mesh).failures).toEqual([]);
    expect([...sharedWithSlabAbove(mesh)]).toEqual([["L1/wall:shell", 0]]);
    // Over the window astride the slab's edge the wall closes from the cut head up, clear of the slab.
    const shell = mesh.nodes.find((n) => n.key === "L1/wall:shell");
    const solid = (x: number, y: number): boolean => !!shell?.shells.some((s) => inside(s, [x * 1000, y * 1000, 0]));
    expect([solid(6050, 2550), solid(6150, 2550), solid(6150, 2450), solid(6150, 250)]).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it("a wall under the edge of a void above stops beside the void and keeps its height under it", () => {
    const { mesh } = built(
      wing(
        "wall id=mid partition thickness 100 { (1000,3000) (5000,3000) }",
        "void id=well at (2000,2000) size 2000x2000",
      ),
    );
    const mid = mesh.nodes.find((n) => n.key === "L1/wall:mid");
    const solid = (x: number, y: number): boolean =>
      !!mid?.shells.some((s) => inside(s, [x * 1000, y * 1000, 3_000_000]));
    expect([1500, 3000, 4500].map((x) => [solid(x, 2450), solid(x, 2650)])).toEqual([
      [true, false],
      [true, true],
      [true, false],
    ]);
    expect(mesh.assumptions.filter((a) => a.rule === PART).map((a) => a.id)).toEqual(["shell", "mid"]);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  const partsOf = (mesh: Mesh3D, id: string): MeshNode[] => mesh.nodes.filter((n) => n.level === 1 && n.id === id);
  const wallSolids = (mesh: Mesh3D): MeshNode => {
    const n = mesh.nodes.find((x) => x.key === "L1/wall:shell");
    if (!n) throw new Error("no shell");
    return n;
  };
  /** The wall solids' heights `[foot, top]`, mm, that stand over the plan point `x`, `y` (mm). */
  const standing = (mesh: Mesh3D, x: number, y: number): number[][] =>
    wallSolids(mesh)
      .shells.filter((s) => {
        const ys = s.positions.filter((_, k) => k % 3 === 1);
        return inside(s, [x * 1000, (Math.min(...ys) + Math.max(...ys)) / 2, y * 1000]);
      })
      .map((s) => {
        const ys = s.positions.filter((_, k) => k % 3 === 1);
        return [Math.min(...ys) / 1000, Math.max(...ys) / 1000];
      })
      .sort((a, b) => (a[0] as number) - (b[0] as number));

  it("no two solids of one wall share any volume, in any example", () => {
    let walls = 0;
    for (const { name, mesh } of corpus)
      for (const n of mesh.nodes.filter((x) => x.kind === "wall")) {
        walls++;
        expect(sharedVolumes(n.shells), `${name} ${n.key}`).toEqual([]);
      }
    expect(walls).toBeGreaterThan(100);
    // The check sees what it is for: a sill run 50 mm up into its lintel, each of them closed. 600 × 200 × 50 mm.
    const plan: Polygon = {
      outer: [
        [0, 0],
        [600_000, 0],
        [600_000, 200_000],
        [0, 200_000],
      ],
    };
    const solids = [prism(plan, 0, 2_550_000), prism(plan, 2_500_000, 2_700_000)].filter((s) => s !== null);
    expect(sharedVolumes(solids).map(Math.round)).toEqual([6000]);
    expect(sharedVolumes([solids[0] as Shell, prism(plan, 2_550_000, 2_700_000) as Shell])).toEqual([]);
  });

  // x = 6100 is the slab edge. The high window starts at 6099 or 6097.
  it.each([
    [6699, 2550, 2650],
    [6699, 2300, 2650],
    [6697, 2300, 2500],
  ] as const)("checks the high window at %i mm, sill %i mm", (at, sill, top) => {
    const { mesh } = built(
      wing(`window id=high on shell at ${at} width 1200 sill ${sill} head 2650`).replace("grid 10", "grid 1"),
    );
    const frame = partsOf(mesh, "high").find((n) => n.part === "frame");
    expect(frame && topOf(frame), `${at} ${sill}`).toBe(top * 1000);
    if (sill === 2550) {
      const parts = partsOf(mesh, "high").map((n) => n.part);
      expect(parts).toContain("board");
      expect(parts).toContain("sill");
    }
    expect(sharedVolumes(wallSolids(mesh).shells)).toEqual([]);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  // The slab ends at the inside face. Only the trim projects under it.
  const beside = (op: string) =>
    built(
      wing(op)
        .replaceAll("6000,0", "6000,200")
        .replace("(0,0) (6000,200)", "(0,200) (6000,200)")
        .replace("top at (0,0) size 6000x6000", "top at (0,200) size 6000x5800"),
    ).mesh;
  it("measures each casing face against the slab", () => {
    const mesh = beside("door id=d on shell at 3000 width 1000 head 2600");
    const casing = partsOf(mesh, "d").find((n) => n.part === "casing")!;
    expect(casing.shells.map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1))).sort()).toEqual([
      2500000, 2500000, 2600000, 2600000, 2670000,
    ]);
  });

  it("checks the main span of each sill against the slab", () => {
    const high = beside("window id=w on shell at 3000 width 1000 sill 2490 head 2650");
    expect(partsOf(high, "w").map((n) => n.part)).toContain("sill");
    expect(partsOf(high, "w").map((n) => n.part)).not.toContain("board");
    expect(high.assumptions.find((a) => a.rule === "window-board-omitted")?.value).toBe("clash slab above");
  });

  it("finds an overlap confined to the high corner of a sloping solid", () => {
    const square = {
      outer: [
        [0, 0],
        [1000000, 0],
        [1000000, 1000000],
        [0, 1000000],
      ] as Pt[],
    };
    const slope = prism(square, 0, 1000000)!;
    slope.positions = slope.positions.map((h, i, ps) => (i % 3 === 1 && h ? h + ps[i - 1]! + ps[i + 1]! : h));
    // At x + y > 1.8 m the overlap is a right tetrahedron with 200 mm legs.
    const lid = prism(square, 2800000, 3100000)!;
    expect(sharedVolumes([slope, lid])[0]).toBeCloseTo(200 ** 3 / 6 / 1000, 5);
    expect(sharedVolumes([slope, prism(square, 3000000, 3100000)!])).toEqual([]);
  });

  it("leaves out a window with no room between its sill and the underside, and the wall is solid there", () => {
    const west = (upTo: number, sill: number): string =>
      wing(`window id=clere on shell at 6100 width 1200 sill ${sill} head 2650`)
        .replaceAll("6000,", `${upTo},`)
        .replace("size 6000x6000", `size ${upTo}x6000`);
    // Astride the slab's edge, x = 6100, and wholly under the slab: one rule.
    for (const [upTo, east] of [
      [6000, 2700],
      [12000, 2500],
    ] as const) {
      const { mesh } = built(west(upTo, 2550));
      expect(partsOf(mesh, "clere")).toEqual([]);
      expect([standing(mesh, 6000, 0), standing(mesh, 6400, 0)], `${upTo}`).toEqual([[[0, 2500]], [[0, east]]]);
      expect(mesh.assumptions.filter((a) => a.id === "clere")).toEqual([
        {
          kind: "window",
          id: "clere",
          field: "geometry(L1)",
          value: { omitted: "no room over the sill", sill_mm: 2550, top_mm: 2500 },
          provenance: "derived",
          rule: "opening-omitted-at-slab-above",
        },
      ]);
      expect(sharedVolumes(wallSolids(mesh).shells)).toEqual([]);
      expect(checkShells(mesh).failures).toEqual([]);
      // Nothing marks where it was: the outline is the one of the plan that has no such window.
      const none = built(wing("").replaceAll("6000,", `${upTo},`).replace("size 6000x6000", `size ${upTo}x6000`));
      expect(linesBelow(mesh, 2_499_000)).toEqual(linesBelow(none.mesh, 2_499_000));
    }
    // A sill flush with the slab leaves no window. At 80 mm the two rails shrink to 39.5 mm each.
    expect(partsOf(built(west(6000, 2500)).mesh, "clere")).toEqual([]);
    const narrow = built(west(6000, 2420)).mesh;
    expect(partsOf(narrow, "clere").find((n) => n.part === "glass")?.shells).toHaveLength(1);
    expect(narrow.assumptions.filter((a) => a.rule === "window-rails-reduced").map((a) => a.value)).toEqual([39.5]);
    const { mesh } = built(west(6000, 2410));
    const frame = partsOf(mesh, "clere").find((n) => n.part === "frame");
    expect(frame && topOf(frame)).toBe(2_500_000);
    expect([standing(mesh, 6000, 0), standing(mesh, 6400, 0)]).toEqual([
      [[0, 2410]],
      [
        [0, 2410],
        [2500, 2700],
      ],
    ]);
  });

  it("trims a tall doorway by the slab only where its trim reaches it", () => {
    // The slab's edge is x = 6100, its underside 2500; a 200 mm wall's casing is 70 mm wide, its lining 20.
    const of = (at: number) => {
      const { mesh } = built(wing(`door id=tall on shell at ${at} width 1000 head 2600`));
      const parts = partsOf(mesh, "tall");
      const row = (field: string) => mesh.assumptions.find((a) => a.id === "tall" && a.field === field)?.value;
      const slab = mesh.nodes.find((n) => n.level === 2 && n.kind === "slab")?.shells ?? [];
      expect(parts.flatMap((n) => n.shells.flatMap((s) => slab.flatMap((x) => sharedVolumes([s, x]))))).toEqual([]);
      expect(sharedVolumes(wallSolids(mesh).shells)).toEqual([]);
      expect(checkShells(mesh).failures).toEqual([]);
      return {
        tops: parts.map((n) => [n.part ?? "leaf", topOf(n) / 1000]),
        lining: row("lining_mm"),
        casing: row("casing_mm"),
      };
    };
    const lining = (head: boolean) => ({ thickness: 20, slot: 40, head });
    const casing = (head: boolean, legs?: number[]) => ({ width: 70, proud: 20, head, ...(legs ? { legs } : {}) });
    // Its cut from 6200 and its casing from 6130: clear, all of it.
    expect(of(6700)).toEqual({
      tops: [
        ["leaf", 2600],
        ["casing", 2670],
        ["lining", 2600],
      ],
      lining: lining(true),
      casing: casing(true),
    });
    // Its cut from 6140, its casing from 6070: that leg stops, and no head piece runs over it.
    expect(of(6640)).toEqual({
      tops: [
        ["leaf", 2600],
        ["casing", 2600],
        ["lining", 2600],
      ],
      lining: lining(true),
      casing: casing(false, [2500, 2600]),
    });
    // Its cut from 5600: the whole doorway is 2500 high.
    expect(of(6100)).toEqual({
      tops: [
        ["leaf", 2500],
        ["casing", 2500],
        ["lining", 2500],
      ],
      lining: lining(false),
      casing: casing(false),
    });
  });

  // The upper slab starts at y = 100 − bite, all along the 200 mm partition.
  it.each([1, 2, 3, 40])("keeps the actual %i mm bite across a straight wall at every tolerance", (bite) => {
    const src = `plan "Partition" { units mm grid 1 height 2700
      level 1 "Ground" {
        wall id=shell partition thickness 200 { (0,0) (12000,0) }
        window id=high on shell at 6000 width 1200 sill 2300 head 2650
      }
      level 2 "Upper" { room id=r at (-500,${100 - bite}) size 13000x6000 }
    }`;
    for (const tol of [2, 50]) {
      const { mesh } = built(src, tol);
      expect(standing(mesh, 3000, 100 - bite / 2)).toEqual([[0, 2500]]);
      expect(standing(mesh, 3000, 99 - bite)).toEqual([[0, 2700]]);
      const frame = partsOf(mesh, "high").find((n) => n.part === "frame")!;
      expect(topOf(frame)).toBe(bite <= 2 ? 2650000 : 2500000);
    }
  });

  it.each([6, 40])("keeps a straight %i mm strip clear even at a coarser chord tolerance", (width) => {
    // A strip is a separate clear piece only if the slab covers the far end too.
    const src = wing("")
      .replace("grid 10", "grid 1")
      .replace("(0,0) (6000,0) (6000,6000)", `(0,${width}) (12000,${width}) (12000,6000)`);
    const high = (tol: number) =>
      wallSolids(built(src, tol).mesh).shells.some((s) => inside(s, [3000000, 2600000, -97000]));
    expect(high(2)).toBe(true);
    expect(high(10)).toBe(true);
    expect(high(50)).toBe(true);
    expect(built(src, 50).scene.levels[0]?.wallArcPoints).toBeUndefined();
    const mixed = src.replace("(12000,6000) (0,6000) close", "(12000,6000) arc (0,6000) radius 6500 cw close");
    const { scene, mesh } = built(mixed, 50);
    expect(scene.levels[0]?.wallArcPoints?.length).toBeGreaterThan(0);
    expect(wallSolids(mesh).shells.some((s) => inside(s, [3000000, 2600000, -97000]))).toBe(true);
  });

  it.each([10, 30])("no chips of a curved wall go up beside the storey above at %i mm tolerance (RM9.502)", (tol) => {
    // The low roof takes the slab away there, so the wall is cut at the upper storey alone. Its chords start elsewhere.
    const shell = (id: string) =>
      `wall id=${id} exterior thickness 300 { (0,0) (20000,0) (20000,8000) arc (12000,16000) radius 8000 cw (0,16000) close }`;
    const { mesh } = built(
      `plan "Curve" { units mm
      level 0 "G" height 2800 { ${shell("low")} room id=r at (150,150) size 11000x15000
        window id=a on low at 45% width 1200
        roof polygon (-500,-500) (20500,-500) (20500,16500) (-500,16500) ridge x pitch 30 eaves 1000 }
      level 1 "U" height 2800 { ${shell("up")} room id=q at (150,150) size 11000x15000
        window id=b on up at 50% width 1200 } }`,
      tol,
    );
    // Wider than the tolerance on the plan: the area over half the outline of its foot.
    for (const s of mesh.nodes.filter((n) => n.kind === "wall" && n.level === 0).flatMap((n) => n.shells)) {
      const foot = Math.min(...s.positions.filter((_, i) => i % 3 === 1));
      const xs: Array<[number, number]> = [];
      for (let i = 0; i < s.positions.length; i += 3)
        if (s.positions[i + 1] === foot) xs.push([s.positions[i] as number, s.positions[i + 2] as number]);
      const [x, y] = [0, 1].map((k) => Math.max(...xs.map((p) => p[k]!)) - Math.min(...xs.map((p) => p[k]!)));
      expect(Math.max(x!, y!)).toBeGreaterThan(500_000);
    }
  });

  it.each([5, 20])("paving drawn to a curved wall's true face leaves no chips past it at %i mm (RM9.502)", (tol) => {
    const face = Array.from({ length: 111 }, (_, i) => {
      const t = ((i - 10) * Math.PI) / 180;
      return `(${Math.round(12_000 + 8150 * Math.cos(t))},${Math.round(8000 + 8150 * Math.sin(t))})`;
    });
    const src = (paving: string) => `plan "Curve" { units mm
      site { ground -150 }
      level 0 "G" height 2800 {
        wall id=shell exterior thickness 300 { (0,0) (20000,0) (20000,8000) arc (12000,16000) radius 8000 cw (0,16000) close }
        room id=r at (150,150) size 11000x15000
        window id=a on shell at 45% width 1200
        outdoor paving id=p polygon ${paving} } }`;
    const shells = (paving: string) =>
      built(src(paving), tol)
        .mesh.nodes.filter((n) => n.id === "p")
        .flatMap((n) => n.shells);
    const high = (s: { positions: readonly number[] }) => Math.max(...s.positions.filter((_, i) => i % 3 === 1));
    expect(shells(`(5000,5000) ${face.join(" ")}`).map(high)).toEqual([500]);
    // A straight strip as narrow as that beside a straight wall is what the plan writes.
    const strip = shells("(2000,-153) (9000,-153) (9000,3000) (2000,3000)").map(high);
    expect(strip.sort((a, b) => a - b)).toEqual([-150_000, 500]);
  });

  it.each([2, 10])("stops the same arc under its slab at %i mm tolerance", (tol) => {
    // The south side bows out on a 6500 mm radius about (6000, 3500); the storey above has the arc's first
    // 9000 mm, so each storey's chords start elsewhere and cross all along it.
    const { mesh, scene } = built(
      `plan "Bow" { units mm height 2700
      level 1 "Ground" {
        wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) arc (0,6000) radius 6500 cw close }
        room id=hall at (200,200) size 11000x3000 label "Hall"
        window id=bow on shell at 28000 width 1200 sill 900 head 2600
      }
      level 2 "Upper" {
        wall id=up exterior thickness 200 { (0,0) (9000,0) (9000,9266.281) arc (0,6000) radius 6500 cw close }
      }
    }`,
      tol,
    );
    expect(validateScene3D(scene)).toEqual([]);
    expect(buildMesh(JSON.parse(JSON.stringify(scene)))).toEqual(mesh);
    expect(mesh.assumptions.filter((a) => a.rule.endsWith("slab-above")).map((a) => `${a.id} ${a.rule}`)).toEqual([
      "shell part-stops-under-slab-above",
      "bow head-at-slab-above",
    ]);
    const shell = wallSolids(mesh);
    const full = shell.shells.filter((s) => Math.max(...s.positions.filter((_, k) => k % 3 === 1)) === 2_700_000);
    // One solid keeps its height, all of it east of the slab's edge, x = 9100; the window's sill is one solid.
    expect(full.map((s) => Math.round(Math.min(...s.positions.filter((_, k) => k % 3 === 0)) / 1000))).toEqual([9100]);
    expect(shell.shells.filter((s) => Math.max(...s.positions.filter((_, k) => k % 3 === 1)) === 900_000)).toHaveLength(
      1,
    );
    expect(Math.max(...partsOf(mesh, "bow").map(topOf))).toBe(2_500_000);
    expect(sharedVolumes(shell.shells)).toEqual([]);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  it("straight, slanted and curved walls cut anywhere share no volume with themselves or the slab", () => {
    const walls = [
      ["(0,0) (12000,0) (12000,6000) (0,6000)", (x: number) => `(0,0) (${x},0) (${x},6000) (0,6000)`],
      [
        "(0,0) (12000,1234) (12000,7234) (0,6000)",
        (x: number) => {
          const y = Number(((x * 1234) / 12000).toFixed(3));
          return `(0,0) (${x},${y}) (${x},${y + 6000}) (0,6000)`;
        },
      ],
      [
        "(0,0) (12000,0) (12000,6000) arc (0,6000) radius 6500 cw",
        (x: number) =>
          `(0,0) (${x},0) (${x},${(3500 + Math.sqrt(6500 ** 2 - (x - 6000) ** 2)).toFixed(3)}) arc (0,6000) radius 6500 cw`,
      ],
    ] as const;
    let cut = 0;
    for (const [ground, upper] of walls)
      for (const x of [3001, 5377, 8848])
        for (const [sill, head] of [
          [0, 2600],
          [900, 2500],
          [2450, 2700],
          [2550, 2600],
        ] as const) {
          const src = `plan "Cut" { units mm height 2700
            level 1 "Ground" {
              wall id=shell exterior thickness 200 { ${ground} close }
              window id=a on shell at 2932 width 900 sill ${sill} head ${head}
              ${x === 3001 ? "" : `window id=b on shell at ${x} width 600 sill ${sill} head ${head}`}
              window id=c on shell at 26000 width 1200 sill ${sill} head ${head}
            }
            level 2 "Upper" { wall id=up exterior thickness 200 { ${upper(x)} close } }
          }`;
          const { mesh } = built(src);
          if (mesh.assumptions.some((a) => a.rule === PART)) cut++;
          expect(sharedVolumes(wallSolids(mesh).shells), src).toEqual([]);
          // A micrometre of rounding along a 12 m edge, 200 mm high, is 2.4 cm³.
          for (const [key, v] of sharedWithSlabAbove(mesh)) expect(v, `${key} ${src}`).toBeLessThan(5);
          expect(checkShells(mesh).failures, src).toEqual([]);
        }
    expect(cut).toBe(36);
  });
});

describe("cutUnder", () => {
  const ring = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  /** A wall 10 m long and 200 mm thick. */
  const strip: Polygon = { outer: ring(0, 0, 10_000_000, 200_000) };

  it("leaves no point where two polygons of the region meet, and none on a line run on past its outline", () => {
    const s = cutUnder(strip, [
      { outer: ring(-500, -500, 2_000_000, 300_000) },
      { outer: ring(2_000_000, -500, 4_000_000, 300_000) },
    ]);
    expect(s?.under.map((p) => p.outer.length)).toEqual([4]);
    expect(s?.clear.map((p) => p.outer.length)).toEqual([4]);
    expect([planArea(s?.under ?? []), planArea(s?.clear ?? [])]).toEqual([8e11, 12e11]);
  });

  it("an edge within 2 µm of the plan's own cuts no sliver off it", () => {
    for (const d of [-2, -1, 0, 1, 2]) {
      const s = cutUnder(strip, [{ outer: ring(-500, d, 4_000_000, 200_000 - d) }]);
      expect([s?.under.length, s?.clear.length], `${d}`).toEqual([1, 1]);
      // The two triangles lose or gain at most 2 µm times 6 m clear and 4 m under.
      expect(cutUnder(strip, [{ outer: ring(-500, d, 4_000_000, 200_000 - d) }], "roof")).toEqual(s);
      expect(Math.abs(planArea(s?.clear ?? []) - 12e11), `${d}`).toBeLessThanOrEqual(12e6);
      expect(Math.abs(planArea(s?.under ?? []) - 8e11), `${d}`).toBeLessThanOrEqual(8e6);
    }
  });

  it("a gap of any width is cut one way, and one no wider than the curve tolerance is no strip", () => {
    for (const [d, clear] of [
      [1, 0],
      [3, 0],
      [4, 0],
      [5, 0],
      [100, 0],
      [1900, 0],
      [3000, 2],
      [50_000, 2],
    ] as const) {
      const s = cutUnder(strip, [{ outer: ring(-500, d, 10_000_500, 200_000 - d) }]);
      expect([s?.under.length, s?.clear.length], `${d}`).toEqual([1, clear]);
      expect(s?.under[0]?.outer.length, `${d}`).toBe(4);
    }
  });

  it("leaves no point on a slanted wall where two polygons of the region meet", () => {
    const wall: Polygon = {
      outer: [
        [0, 0],
        [10_000_000, 3_000_000],
        [10_000_000, 3_200_000],
        [0, 200_000],
      ],
    };
    // The joint crosses the wall at y = 1500000.3 and 1700000.3: neither rounded point is on the line.
    const s = cutUnder(wall, [
      { outer: ring(-500, -500, 5_000_001, 9_000_000) },
      { outer: ring(5_000_001, -500, 20_000_000, 9_000_000) },
    ]);
    expect(s).toEqual({ under: [wall], clear: [] });
  });

  it("a hole of the region wholly inside the plan is clear, and the part under the slab goes round it", () => {
    const big: Polygon = { outer: ring(0, 0, 10_000_000, 10_000_000) };
    const s = cutUnder(big, [
      {
        outer: ring(-500, -500, 20_000_000, 20_000_000),
        holes: [ring(4_000_000, 4_000_000, 6_000_000, 6_000_000)],
      },
    ]);
    expect(s?.under.map((p) => p.holes?.length)).toEqual([1]);
    expect([planArea(s?.under ?? []), planArea(s?.clear ?? [])]).toEqual([96e12, 4e12]);
  });
});
