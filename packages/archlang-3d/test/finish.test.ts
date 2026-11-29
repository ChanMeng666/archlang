/**
 * The mesh finish (card A2b), one block per item the card names: T0 parametric furniture (plan
 * §4.4), V-GEO-05 `W3D_FLOOR_OVERLAP` with its 0.5 mm lift, window parts kept inside their cut on a
 * curved host, wall bodies meeting their sills and lintels vertex to vertex, the slab as rooms ∪
 * wall outline less voids, and a demolished wall (B3a) drawn from `ir.drawn` as a ghost; and each
 * floor's finish by its room's `uses` (visual-assets V9), or by its author's `floor` word (card RM8.7).
 */
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  buildMesh,
  FINISH_PALETTE,
  FLOOR_FINISH_RULES,
  FLOOR_FINISHES,
  FLOOR_WORD_FINISH,
  floorFinish,
  groundColour,
  PALETTE,
  wordFinish,
  type Mesh3D,
  type MeshNode,
  type Pt,
  T0_FAMILIES,
  T0_MATERIALS,
  t0Shells,
} from "../src/index.js";
import { openEdges, signedVolume } from "../src/node.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { inside } from "./probe.js";

function built(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  const core = r.diagnostics.map((d) => d.code);
  return { scene: r.scene, mesh: buildMesh(r.scene), warnings: r.warnings, core };
}

const example = (name: string): string => EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
const corpus = [...EXAMPLES_LIST, ...Object.entries(STRESS_PLANS)].map(([n, s]) => ({ n, ...built(s) }));

/** Plan-space (x, z) of every vertex of a node's shells, and its height range. */
const verts = (nd: MeshNode) =>
  nd.shells.flatMap((s) =>
    Array.from({ length: s.positions.length / 3 }, (_, i) => [
      s.positions[3 * i] as number,
      s.positions[3 * i + 1] as number,
      s.positions[3 * i + 2] as number,
    ]),
  );

/** Even-odd, with points ON the ring counted inside (within 1 µm, the rounding of a clip). */
function inOrOn(p: Pt, r: readonly Pt[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i] as Pt;
    const b = r[j] as Pt;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    if (Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)) <= 1) return true;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < (dx * (p[1] - a[1])) / dy + a[0]) c = !c;
  }
  return c;
}

const plan = (body: string) =>
  `plan "t" { units mm grid 50 wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } ${body} }`;

describe("T0 parametric furniture (plan §4.4)", () => {
  const laneway = built(example("laneway-house.arch"));
  const pieces = laneway.mesh.nodes.filter((n) => n.kind === "furniture");

  it("builds laneway-house's fifteen pieces from thirteen T0 families, one node each", () => {
    // RM9.6 CV13 split (PR #996): the example source was edited, its table gains two chairs (12 -> 14
    // pieces), from V7's `chair` family. CV11-examples (was 14): a counter beside the stove, from the
    // `counter` family it already used (15 pieces, the same thirteen families).
    expect(pieces.length).toBe(15);
    const families = new Set(pieces.map((p) => String(p.extras.asset)));
    // The families card A2b built for laneway (V3 refined them), and V7's chair; the other families
    // V5–V7 add are ones laneway does not use.
    const v3 = ["bed", "sofa", "table", "rug", "wardrobe", "fridge", "counter", "kitchen_sink", "stove"];
    const lanewayFamilies = [...v3, "shower", "wc", "basin", "chair"];
    for (const f of lanewayFamilies) expect(T0_FAMILIES, f).toHaveProperty(f);
    expect([...families].sort()).toEqual(lanewayFamilies.map((f) => `t0:${f}`).sort());
    for (const p of pieces) if (p.extras.category !== "rug") expect(p.shells.length, p.id).toBeGreaterThan(1);
  });

  it("keeps every T0 part inside its plan footprint and on the floor, every shell closed (corpus)", () => {
    const bad: string[] = [];
    let t0 = 0;
    for (const { n, scene, mesh } of corpus) {
      for (const lv of scene.levels) {
        for (const f of lv.furniture) {
          const nd = mesh.nodes.find((x) => x.key === `L${lv.level}/furniture:${f.id}`);
          if (!nd || !String(nd.extras.asset).startsWith("t0:")) continue;
          t0++;
          const [cx, cy] = f.centre;
          const floor = lv.elevation + 5000;
          for (const [x, y, z] of verts(nd)) {
            const off =
              Math.abs((x as number) - cx) > f.size.w / 2 ||
              Math.abs((z as number) - cy) > f.size.d / 2 ||
              (y as number) < floor;
            if (off) {
              bad.push(`${n} ${f.id}`);
              break;
            }
          }
          for (const s of nd.shells) if (openEdges(s) !== 0 || !(signedVolume(s) > 0)) bad.push(`${n} ${f.id} shell`);
        }
      }
    }
    expect(t0).toBeGreaterThan(300);
    expect(bad).toEqual([]);
  });

  /** Plan (x, y) centre of the part of `nd` that reaches highest: a wc's tank, a bed's headboard. */
  const tallest = (nd: MeshNode): [number, number] => {
    const top = Math.max(...nd.shells.map((s) => Math.max(...s.positions.filter((_, i) => i % 3 === 1))));
    const s = nd.shells.find((sh) => Math.max(...sh.positions.filter((_, i) => i % 3 === 1)) === top);
    const xs = s?.positions.filter((_, i) => i % 3 === 0) ?? [];
    const zs = s?.positions.filter((_, i) => i % 3 === 2) ?? [];
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2];
  };
  const centre = (id: string): Pt => laneway.scene.levels[0]?.furniture.find((f) => f.id === id)?.centre ?? [0, 0];

  it("V-FUR-02: a piece's back is on its wall side (yaw = −rotate°, front +z)", () => {
    // wc_11 against the bath's bottom wall (rotate 180): its tank toward +y.
    expect(tallest(pieces.find((p) => p.id === "wc_11") as MeshNode)[1]).toBeGreaterThan(centre("wc_11")[1]);
    // bed_8 against the bedroom's right wall (rotate 90): its headboard toward +x.
    expect(tallest(pieces.find((p) => p.id === "bed_8") as MeshNode)[0]).toBeGreaterThan(centre("bed_8")[0]);
    // fridge_1 against the west wall (rotate 270): its doors (the front) toward +x, the body behind.
    const fridge = pieces.find((p) => p.id === "fridge_1") as MeshNode;
    const front = fridge.shells[1]?.positions.filter((_, i) => i % 3 === 0) ?? [];
    expect(Math.min(...front)).toBeGreaterThan(centre("fridge_1")[0]);
    // Unturned (rotate 0): the front faces plan +y, so the tank is toward −y.
    const m = built(plan('room id=r at (0,0) size 6000x4000 label "R" furniture wc at (1000,1000) size 400x700'));
    const wc = m.mesh.nodes.find((x) => x.kind === "furniture") as MeshNode;
    expect(tallest(wc)[1]).toBeLessThan(m.scene.levels[0]?.furniture[0]?.centre[1] ?? 0);
  });

  it("ledgers each T0 category's material slots once, as a family default (ADR 0030 decision 5)", () => {
    const entries = laneway.mesh.assumptions.filter((a) => a.rule === "furniture-material-default");
    const cats = laneway.scene.levels.flatMap((lv) => lv.furniture.map((f) => [f.category, f.asset] as const));
    expect(entries.map((a) => a.field).sort()).toEqual([...new Set(cats.map(([c]) => `material(${c})`))].sort());
    for (const [c, asset] of cats) {
      const e = entries.find((a) => a.field === `material(${c})`);
      expect(e, c).toMatchObject({ kind: "furniture", provenance: "default" });
      expect(e?.value, c).toEqual(T0_MATERIALS[asset.slice("t0:".length)]);
    }
    // Every slotted shell names a slot of its family's row.
    for (const p of pieces) {
      const row = T0_MATERIALS[String(p.extras.asset).slice("t0:".length)] ?? [];
      for (const s of p.shells) expect(row, p.id).toContain(s.slot);
    }
  });

  it("leaves a family without a generator a grey box", () => {
    // A word outside the catalogue (a desk was the example until card V5 built one).
    const m = built(plan('room id=r at (0,0) size 6000x4000 label "R" furniture lectern at (1000,1000) size 1200x600'));
    const desk = m.mesh.nodes.find((x) => x.kind === "furniture") as MeshNode;
    expect(desk.extras.asset).toBe("greybox");
    expect(desk.shells.length).toBe(1);
    // A grey box names no material slot (the kind's own colour) and ledgers none.
    expect(desk.shells[0]).not.toHaveProperty("slot");
    expect(m.mesh.assumptions.some((a) => a.rule === "furniture-material-default")).toBe(false);
  });

  // The core only turns furniture by quarter turns, but `buildMesh` reads a Scene3D, whose schema
  // takes any integer `yawDeg` (an exporter or a hand-made scene): that is the path this ledgers.
  // Red-team round 1, PR #459: small and thin pieces once built open shells (V-GEO-02 failed and
  // `build` exited 2) or dropped a hole silently.
  it("builds small and thin T0 pieces closed, drops no shell, and ledgers every hole it leaves out", () => {
    const small = (grid: number, f: string) =>
      `plan "t" { units mm grid ${grid} wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close } room id=r at (0,0) size 6000x4000 label "R" ${f} }`;
    for (const [grid, f] of [
      [10, "furniture kitchen_sink at (1000,1000) size 600x140"],
      [10, "furniture stove at (1000,1000) size 50x50"],
      [50, "furniture kitchen_sink at (1000,1000) size 600x150"],
      [50, "furniture table at (1000,1000) size 100x800"],
      [10, "furniture shower at (1000,1000) size 900x200"],
      [10, "furniture bed at (1000,1000) size 1600x100"],
      [10, "furniture rug at (1000,1000) size 50x2000"],
    ] as const) {
      const m = built(small(grid, f));
      const nd = m.mesh.nodes.find((x) => x.kind === "furniture") as MeshNode;
      expect(String(nd.extras.asset), f).toMatch(/^t0:/);
      for (const s of nd.shells) {
        expect(openEdges(s), f).toBe(0);
        expect(signedVolume(s), f).toBeGreaterThan(0);
      }
      const rules = m.mesh.assumptions.filter((a) => a.id === nd.id).map((a) => a.rule);
      expect(rules, f).not.toContain("shell-degenerate-or-touching-hole");
      const piece = m.scene.levels[0]?.furniture[0];
      if (!piece) throw new Error("no piece");
      const left = t0Shells(piece, 0)?.holesDropped ?? -1;
      const ledgered = m.mesh.assumptions.find((a) => a.id === nd.id && a.rule === "hole-degenerate")?.value ?? 0;
      expect(ledgered, f).toBe(left);
    }
  });

  it("ledgers a T0 piece at a turn that is not a quarter turn and builds it a grey box", () => {
    const m = built(plan('room id=r at (0,0) size 6000x4000 label "R" furniture bed at (1000,1000) size 1600x2000'));
    const lv = m.scene.levels[0];
    const bed = lv?.furniture[0];
    expect(bed?.asset).toBe("t0:bed");
    const scene = structuredClone(m.scene);
    const piece = scene.levels[0]?.furniture[0];
    if (!piece) throw new Error("no bed");
    piece.yawDeg = 45;
    const mesh = buildMesh(scene);
    const node = mesh.nodes.find((x) => x.kind === "furniture") as MeshNode;
    expect(node.extras.asset).toBe("greybox");
    expect(node.shells.length).toBe(1);
    expect(mesh.assumptions).toContainEqual(
      expect.objectContaining({
        kind: "furniture",
        id: piece.id,
        rule: "furniture-t0-not-quarter-turn",
        value: "greybox",
      }),
    );
    expect(m.mesh.assumptions.some((a) => a.rule === "furniture-t0-not-quarter-turn")).toBe(false);
  });
});

describe("a degenerate hole is ledgered, never dropped silently", () => {
  it("records the hole a floor was built without, and nothing on the corpus", () => {
    const m = built(plan('room id=r at (0,0) size 6000x4000 label "R"'));
    const scene = structuredClone(m.scene);
    const floor = scene.levels[0]?.floors[0];
    if (!floor) throw new Error("no floor");
    // Three collinear points: no area, so the hole cuts nothing.
    floor.polygon.holes = [
      [
        [1000, 1000],
        [2000, 1000],
        [3000, 1000],
      ],
    ];
    const mesh = buildMesh(scene);
    expect(mesh.nodes.find((n) => n.key === "L1/floor:r")?.shells.length).toBe(1);
    expect(mesh.assumptions).toContainEqual(
      expect.objectContaining({ kind: "floor", id: "r", field: "holes_dropped", value: 1, rule: "hole-degenerate" }),
    );
    for (const c of corpus)
      expect(
        c.mesh.assumptions.filter((a) => a.rule === "hole-degenerate"),
        c.n,
      ).toEqual([]);
  });
});

describe("V-GEO-05: W3D_FLOOR_OVERLAP and the 0.5 mm lift (plan §4.2)", () => {
  const rooms =
    'room id=a at (0,0) size 3000x4000 label "A" room id=b at (2000,0) size 3000x4000 label "B" room id=c at (2500,1000) size 1000x1000 label "C"';

  it("reports each overlapping pair and lifts the later room one step above the highest it overlaps", () => {
    const m = built(plan(rooms));
    const w = m.warnings.filter((x) => x.code === "W3D_FLOOR_OVERLAP");
    expect(w.map((x) => (x.code === "W3D_FLOOR_OVERLAP" ? `${x.rooms.join(">")} ${x.areaMm2}` : ""))).toEqual([
      "a>b 4000000",
      "a>c 500000",
      "b>c 1000000",
    ]);
    const z0 = (id: string) =>
      Math.min(
        ...(m.mesh.nodes.find((x) => x.kind === "floor" && x.id === id)?.shells[0]?.positions ?? []).filter(
          (_, i) => i % 3 === 1,
        ),
      );
    expect([z0("a"), z0("b"), z0("c")]).toEqual([0, 500, 1000]);
    expect(m.mesh.assumptions.filter((x) => x.rule === "floor-overlap-lift").map((x) => [x.id, x.value])).toEqual([
      ["b", 0.5],
      ["c", 1],
    ]);
    // The core warns on the same plan.
    expect(m.core).toContain("W_ROOM_OVERLAP");
  });

  it("does not fire on rooms that only share an edge, nor anywhere in the corpus", () => {
    const m = built(plan('room id=a at (0,0) size 3000x4000 label "A" room id=b at (3000,0) size 3000x4000 label "B"'));
    expect(m.warnings).toEqual([]);
    expect(m.core).not.toContain("W_ROOM_OVERLAP");
    // Over the corpus and the stress plans it fires exactly where the core warns W_ROOM_OVERLAP: nowhere.
    const ours = corpus.filter((c) => c.warnings.some((w) => w.code === "W3D_FLOOR_OVERLAP")).map((c) => c.n);
    const core = corpus.filter((c) => c.core.includes("W_ROOM_OVERLAP")).map((c) => c.n);
    expect(ours).toEqual(core);
    expect(ours).toEqual([]);
  });
});

describe("window parts inside their cut (a curved host)", () => {
  it("keeps every window part's plan outline in its opening's cut, corpus and stress plans", () => {
    const bad: string[] = [];
    let parts = 0;
    for (const { n, scene, mesh } of corpus) {
      for (const lv of scene.levels) {
        for (const o of lv.openings.filter((x) => x.kind === "window")) {
          // The frame and the glass; the trim (card RM8.6) is held by `test/trim.test.ts`, a sill and
          // a board running past the jambs and out of the wall by design.
          const own = (x: MeshNode) => x.part === "frame" || x.part === "glass";
          for (const nd of mesh.nodes.filter(
            (x) => x.level === lv.level && x.kind === "window" && x.id === o.id && own(x),
          )) {
            parts += nd.shells.length;
            if (verts(nd).some(([x, , z]) => !inOrOn([x as number, z as number], o.cut))) bad.push(`${n} ${nd.key}`);
          }
        }
      }
    }
    expect(parts).toBeGreaterThan(500);
    expect(bad).toEqual([]);
  });

  /** Plan ring of a prism shell: its bottom layer, in order. */
  const bottom = (s: { positions: number[] }): Pt[] => {
    const ys = s.positions.filter((_, i) => i % 3 === 1);
    const y0 = Math.min(...ys);
    const out: Pt[] = [];
    for (let i = 0; i < s.positions.length / 3; i++)
      if (s.positions[3 * i + 1] === y0) out.push([s.positions[3 * i] as number, s.positions[3 * i + 2] as number]);
    return out;
  };
  const segDist = (p: Pt, a: Pt, b: Pt): number => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  };
  const ringArea = (r: readonly Pt[]): number =>
    Math.abs(
      r.reduce((s, p, i) => s + p[0] * (r[(i + 1) % r.length] as Pt)[1] - (r[(i + 1) % r.length] as Pt)[0] * p[1], 0),
    ) / 2;
  /** The cut's two jamb faces, read off the ring alone: its four right-angle corners, and the two
   *  corner-to-corner edges that are single edges as long as the wall is thick. */
  function jambFaces(cut: readonly Pt[], thickness: number): Array<[Pt, Pt]> {
    const n = cut.length;
    const corner = cut.map((p, i) => {
      const a = cut[(i + n - 1) % n] as Pt;
      const b = cut[(i + 1) % n] as Pt;
      const u = [p[0] - a[0], p[1] - a[1]] as const;
      const v = [b[0] - p[0], b[1] - p[1]] as const;
      return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) > Math.PI / 4;
    });
    const faces: Array<[Pt, Pt]> = [];
    for (let i = 0; i < n; i++) {
      const [a, b] = [cut[i] as Pt, cut[(i + 1) % n] as Pt];
      if (corner[i] && corner[(i + 1) % n] && Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - thickness) < 10)
        faces.push([a, b]);
    }
    return faces;
  }
  const FRAME_W = 40_000;

  it("runs the glass and the frame from jamb face to jamb face on a curved host", () => {
    const hv = corpus.find((c) => c.n === "hillside-villa.arch") as (typeof corpus)[number];
    // A 3000 mm window on an r = 3000 mm arc: a chord pane would leave the wall altogether.
    const synth = built(
      'plan "s" { units mm grid 50 north up wall id=c exterior thickness 250 { (0,0) (6000,0) (6000,6000) arc (0,6000) radius 3000 ccw (0,0) close } window id=w1 on c at 15000 width 3000 }',
    );
    const cases = [
      { m: hv, id: "window_10" },
      { m: synth, id: "w1" },
    ];
    for (const { m, id } of cases) {
      const lv = m.scene.levels[0];
      const o = lv?.openings.find((x) => x.id === id);
      const host = lv?.walls.find((w) => w.id === o?.host);
      if (!o || !host) throw new Error(`no ${id}`);
      const faces = jambFaces(o.cut, host.thickness);
      expect(faces.length, id).toBe(2);
      const gap = (r: readonly Pt[], f: [Pt, Pt]): number => Math.min(...r.map((p) => segDist(p, f[0], f[1])));
      const glass = m.mesh.nodes.find((x) => x.key === `L1/window:${id}:glass`) as MeshNode;
      expect(glass.shells.length).toBe(1);
      const pane = bottom(glass.shells[0] as MeshNode["shells"][number]);
      for (const f of faces) expect(gap(pane, f), `${id} glass to a jamb face`).toBeLessThanOrEqual(FRAME_W);
      // Every frame member keeps a positive depth: each jamb member is a whole 40 × 60 mm section
      // against its own face, and the sill and head members run face to face.
      const frame = m.mesh.nodes.find((x) => x.key === `L1/window:${id}:frame`) as MeshNode;
      expect(frame.shells.length).toBe(4);
      const rings = frame.shells.map(bottom);
      for (const [k, r] of rings.entries()) {
        expect(signedVolume(frame.shells[k] as MeshNode["shells"][number])).toBeGreaterThan(0);
        expect(openEdges(frame.shells[k] as MeshNode["shells"][number])).toBe(0);
        if (k >= 2) for (const f of faces) expect(gap(r, f)).toBeLessThanOrEqual(1000);
      }
      const jambs = rings.slice(0, 2);
      for (const r of jambs) {
        expect(ringArea(r) / 1e6, `${id} jamb member section (mm²)`).toBeGreaterThan(0.9 * 40 * 60);
        expect(Math.min(...faces.map((f) => gap(r, f)))).toBeLessThanOrEqual(1000);
      }
    }
  });
});

describe("wall bodies meet their sills and lintels vertex to vertex (no T-junction)", () => {
  /** Vertices of `b` lying strictly inside an edge of `a` (an edge ending mid-edge of a neighbour). */
  function tJunctions(a: MeshNode["shells"], b: MeshNode["shells"]): number {
    const pts = b.flatMap((s) =>
      Array.from({ length: s.positions.length / 3 }, (_, i) => s.positions.slice(3 * i, 3 * i + 3)),
    );
    let n = 0;
    for (const s of a) {
      for (let t = 0; t < s.indices.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const p = s.positions.slice(3 * (s.indices[t + k] as number), 3 * (s.indices[t + k] as number) + 3);
          const q = s.positions.slice(
            3 * (s.indices[t + ((k + 1) % 3)] as number),
            3 * (s.indices[t + ((k + 1) % 3)] as number) + 3,
          );
          const d = [0, 1, 2].map((j) => (q[j] as number) - (p[j] as number));
          for (const v of pts) {
            const w = [0, 1, 2].map((j) => (v[j] as number) - (p[j] as number));
            const cross = [
              (d[1] as number) * (w[2] as number) - (d[2] as number) * (w[1] as number),
              (d[2] as number) * (w[0] as number) - (d[0] as number) * (w[2] as number),
              (d[0] as number) * (w[1] as number) - (d[1] as number) * (w[0] as number),
            ];
            if (cross.some((c) => c !== 0)) continue;
            const along = d.reduce((s2, x, j) => s2 + x * (w[j] as number), 0);
            const len2 = d.reduce((s2, x) => s2 + x * x, 0);
            if (along > 0 && along < len2) n++;
          }
        }
      }
    }
    return n;
  }

  it("on every wall with a sill or lintel in the corpus (each pair of shells, both ways)", () => {
    const bad: string[] = [];
    let walls = 0;
    for (const { n, scene, mesh } of corpus.filter((c) => !c.n.startsWith("s"))) {
      for (const lv of scene.levels) {
        for (const w of lv.walls) {
          const nd = mesh.nodes.find((x) => x.key === `L${lv.level}/wall:${w.id}`);
          if (!nd || nd.shells.length <= w.body.length) continue;
          walls++;
          const body = nd.shells.slice(0, w.body.length);
          const cuts = nd.shells.slice(w.body.length);
          const tj = tJunctions(body, cuts) + tJunctions(cuts, body);
          if (tj > 0) bad.push(`${n} ${w.id}: ${tj}`);
        }
      }
    }
    expect(walls).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  }, 60_000);
});

describe("the slab: rooms ∪ wall outline, less voids (plan §4.2)", () => {
  const slabOf = (m: Mesh3D) => m.nodes.find((x) => x.kind === "slab") as MeshNode;
  const under = (m: Mesh3D, x: number, y: number) =>
    slabOf(m).shells.some((s) => inside(s, [x * 1000, -100_000, y * 1000]));

  it("puts a slab under a room outside every wall, exactly (no overlapping solid)", () => {
    const { mesh: m } = built(
      plan('room id=r at (0,0) size 6000x4000 label "In" room id=t at (6000,1000) size 2000x2000 label "Terrace"'),
    );
    expect(under(m, 7000, 2000)).toBe(true);
    expect(under(m, 7000, 500)).toBe(false);
    // Volume = (outline + terrace) × 200 mm: the pieces tile, nothing counted twice.
    const vol = slabOf(m).shells.reduce((s, sh) => s + signedVolume(sh), 0);
    expect(vol / 200_000 / 1e6).toBeCloseTo(6200 * 4200 + 1900 * 2000, 0);
    for (const s of slabOf(m).shells) expect(openEdges(s)).toBe(0);
  });

  it("adds a non-rectilinear room apart from the walls whole, and cuts a void from it", () => {
    const { mesh: m } = built(
      plan('room id=t polygon (7000,0) (9000,0) (8000,2000) label "T" void id=v at (7800,500) size 400x400'),
    );
    expect(under(m, 8000, 1500)).toBe(true);
    expect(under(m, 8000, 700)).toBe(false);
  });

  it("ledgers a room added whole over an earlier room's slab, in either order", () => {
    // A triangle over a terrace that lies outside the walls: neither is under the outline, and the
    // two overlap (1.5 m²), so whichever comes second is added whole and says so.
    const terrace = 'room id=t at (6000,1000) size 2000x2000 label "Terrace" ';
    const tri = 'room id=tri polygon (7000,0) (9000,0) (8000,2000) label "T" ';
    const unsplit = (body: string): Array<string | undefined> =>
      built(plan(body))
        .mesh.assumptions.filter((a) => a.rule === "slab-room-unsplit")
        .map((a) => a.id);
    expect(unsplit(terrace + tri)).toEqual(["tri"]);
    expect(unsplit(tri + terrace)).toEqual(["t"]);
    // Apart from each other, nothing is ledgered.
    expect(unsplit('room id=tri polygon (7000,3000) (9000,3000) (8000,5000) label "T" ' + terrace)).toEqual([]);
  });

  it("changes nothing where the outline already covers every room (the corpus)", () => {
    const rules = corpus.flatMap((c) =>
      c.mesh.assumptions.filter((a) => a.rule === "slab-room-unsplit").map(() => c.n),
    );
    expect(rules).toEqual([]);
  });
});

describe("a demolished wall (B3a), from ir.drawn", () => {
  const remodel = built(example("remodel.arch"));
  const ghosts = remodel.mesh.nodes.filter((n) => n.part === "demolish");

  it("is a ghost node per demolished wall, status demolish, never a standing wall", () => {
    expect(ghosts.map((g) => g.key)).toEqual(["L1/wall:x_dining:demolish", "L1/wall:x_kitchen:demolish"]);
    for (const g of ghosts) {
      expect(g.kind).toBe("wall");
      expect(g.extras.status).toBe("demolish");
      for (const s of g.shells) expect([openEdges(s), signedVolume(s) > 0]).toEqual([0, true]);
    }
    const lv = remodel.scene.levels[0];
    expect(lv?.walls.map((w) => w.id)).not.toContain("x_kitchen");
    expect(lv?.demolished?.map((w) => [w.id, w.cuts.length])).toEqual([
      ["x_kitchen", 0],
      ["x_dining", 0],
    ]);
  });

  it("leaves the standing walls' ownership (H1) as the plan after the demolition", () => {
    // The same plan with the demolished walls deleted: its standing walls are byte-identical.
    const without = example("remodel.arch")
      .split("\n")
      .filter((l) => !l.includes("status demolish"))
      .join("\n");
    expect(JSON.stringify(built(without).scene.levels[0]?.walls.map((w) => [w.id, w.footprint, w.body]))).toBe(
      JSON.stringify(remodel.scene.levels[0]?.walls.map((w) => [w.id, w.footprint, w.body])),
    );
  });

  it("trims a ghost to the standing walls: it stops at their faces, never in their openings", () => {
    const probe = (t: number) =>
      built(`plan "g" { units mm grid 50
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        wall id=x1 partition thickness ${t} status demolish { (3000,0) (3000,6000) }
        room id=r at (0,0) size 8000x6000 label "R"
        window id=win on shell at 3000 width 1800 }`);
    const m = probe(100);
    // From the shell's inner face to its inner face (y 100…5900 mm), not half a thickness past its centreline.
    expect(m.scene.levels[0]?.demolished?.map((w) => w.footprint)).toEqual([
      [
        {
          outer: [
            [2950000, 100000],
            [3050000, 100000],
            [3050000, 5900000],
            [2950000, 5900000],
          ],
        },
      ],
    ]);
    const ghost = m.mesh.nodes.find((x) => x.part === "demolish") as MeshNode;
    expect(ghost.shells.some((s) => inside(s, [3000000, 1000000, 0]))).toBe(false);
    expect(m.mesh.assumptions.filter((a) => a.rule === "wall-demolish-overlap")).toEqual([]);
    // A ghost thicker than the shell keeps the corner the joinery gives it: measured and ledgered.
    expect(
      probe(300)
        .mesh.assumptions.filter((a) => a.rule === "wall-demolish-overlap")
        .map((a) => [a.id, a.value]),
    ).toEqual([["x1", "ghost overlaps a thinner standing wall by 120000 mm²"]]);
  });

  it("adds nothing to a plan that demolishes nothing (no `demolished` key)", () => {
    for (const { n, scene } of corpus.filter((c) => c.n !== "remodel.arch"))
      for (const lv of scene.levels) expect("demolished" in lv, n).toBe(false);
  });
});

describe("floor finish by room use (visual-assets V9)", () => {
  it("tiles a wet room whatever else it is, boards a lived-in one, tiles a lone kitchen, else neutral", () => {
    expect(floorFinish(["bath"])).toBe("tile");
    expect(floorFinish(["utility", "wc"])).toBe("tile");
    expect(floorFinish(["living", "bath"])).toBe("tile");
    expect(floorFinish(["living", "kitchen"])).toBe("timber");
    expect(floorFinish(["hall", "entry", "circulation"])).toBe("timber");
    expect(floorFinish(["kitchen"])).toBe("tile");
    expect(floorFinish(["entry"])).toBe("tile");
    expect(floorFinish(["garage"])).toBe("neutral");
    expect(floorFinish(["storage"])).toBe("neutral");
    expect(floorFinish([])).toBe("neutral");
    expect(floorFinish(undefined)).toBe("neutral");
    // Every finish a rule names is a palette finish, and every finish has a colour.
    for (const [f] of FLOOR_FINISH_RULES) expect(FLOOR_FINISHES).toContain(f);
    expect(Object.keys(FINISH_PALETTE).sort()).toEqual([...FLOOR_FINISHES].sort());
    expect(new Set(Object.values(FINISH_PALETTE).map((m) => m.srgb)).size).toBe(FLOOR_FINISHES.length);
  });

  it("lays every floor of the corpus in its uses' finish, in extras and once in the ledger (ADR 0030 d5)", () => {
    let floors = 0;
    for (const { n, scene, mesh } of corpus) {
      const entries = mesh.assumptions.filter((a) => a.rule === "floor-finish-default");
      for (const lv of scene.levels) {
        for (const f of lv.floors) {
          // The corpus writes no `floor` clause, so every floor here is laid by its uses (card RM8.7).
          expect(f.pattern, `${n} ${f.id}`).toBeUndefined();
          const want = floorFinish(f.uses);
          const nodes = mesh.nodes.filter((x) => x.kind === "floor" && x.id === f.id && x.level === lv.level);
          for (const nd of nodes) expect(nd.extras.finish, `${n} ${nd.key}`).toBe(want);
          const mine = entries.filter((a) => a.id === f.id && a.value === want);
          expect(mine.length, `${n} ${f.id}`).toBeGreaterThanOrEqual(1);
          expect(mine[0], `${n} ${f.id}`).toMatchObject({ kind: "floor", field: "finish", provenance: "default" });
          floors++;
        }
      }
      // One entry per floor of the scene, no more.
      expect(entries.length, n).toBe(scene.levels.reduce((k, lv) => k + lv.floors.length, 0));
    }
    expect(floors).toBeGreaterThan(50);
  });

  it("reads the flagship's rooms as an architect would floor them", () => {
    const m = built(example("furnished-flat.arch")).mesh;
    const finish = Object.fromEntries(m.nodes.filter((x) => x.kind === "floor").map((x) => [x.id, x.extras.finish]));
    // Each from the room's `uses` in the source; `r_util` declares none, so it keeps the neutral finish.
    expect(finish).toEqual({
      r_live: "timber",
      r_kitchen: "tile",
      r_util: "neutral",
      r_hall: "timber",
      r_bed1: "timber",
      r_bed2: "timber",
      r_bath: "tile",
    });
  });
});

describe("floor finish by the author's `floor` word (card RM8.7)", () => {
  /** One room, living and bathroom both named, and the `floor` clause or none. */
  const plan = (floor: string): string =>
    `plan "F" {\n  units mm\n  room id=a at (0,0) size 4000x3000 uses living${floor}\n  room id=b at (4000,0) size 2000x3000 uses bath\n  walls from rooms exterior 200 partition 100\n}\n`;
  const floorOf = (m: Mesh3D, id: string) => m.nodes.find((x) => x.kind === "floor" && x.id === id)!;
  const ledgered = (m: Mesh3D, id: string) =>
    m.assumptions.filter((a) => a.rule === "floor-finish-default" && a.id === id);

  it("lays a `floor timber` room in timber, and the same plan without it back in its uses' default", () => {
    // `bath` would tile the room by `uses`; `floor timber` is what the author wrote, so it wins.
    const bath = (floor: string) =>
      `plan "F" {\n  units mm\n  room id=a at (0,0) size 3000x3000 uses bath${floor}\n  walls from rooms exterior 200 partition 100\n}\n`;
    const authored = built(bath(" floor timber"));
    const plain = built(bath(""));
    expect(authored.scene.levels[0]!.floors[0]!.pattern).toBe("timber");
    expect(floorOf(authored.mesh, "a").extras.finish).toBe("timber");
    expect(ledgered(authored.mesh, "a")).toEqual([]);
    expect("pattern" in plain.scene.levels[0]!.floors[0]!).toBe(false);
    expect(floorOf(plain.mesh, "a").extras.finish).toBe("tile");
    expect(ledgered(plain.mesh, "a")).toHaveLength(1);
  });

  it("lays every word the core accepts in its own finish, and leaves an unwritten room to the default", () => {
    for (const [word, finish] of Object.entries(FLOOR_WORD_FINISH)) {
      const m = built(plan(` floor ${word}`)).mesh;
      expect(floorOf(m, "a").extras.finish, word).toBe(finish);
      expect(ledgered(m, "a"), word).toEqual([]);
      // The room beside it wrote no `floor`: its finish is still its uses', and still ledgered.
      expect(floorOf(m, "b").extras.finish, word).toBe("tile");
      expect(ledgered(m, "b"), word).toHaveLength(1);
    }
  });

  it("gives each authored finish the colour the design names, every one apart from the others", () => {
    expect(Object.values(FLOOR_WORD_FINISH).every((f) => (FLOOR_FINISHES as readonly string[]).includes(f))).toBe(true);
    expect(FINISH_PALETTE.carpeting).toBe(PALETTE.wool);
    expect(FINISH_PALETTE.stone).toBe(PALETTE.stone);
    expect(FINISH_PALETTE.deck).toBe(PALETTE.wood);
    // Paving is the colour an `outdoor paving` is built in, written out so the viewer's bundle reads no
    // core value: held here to the arithmetic that builds the outdoor surface.
    expect(FINISH_PALETTE.paving.srgb).toBe(groundColour("paving"));
    // The first three finishes keep their place, so a GLB's `floor:<finish>` materials keep theirs.
    expect(FLOOR_FINISHES.slice(0, 3)).toEqual(["timber", "tile", "neutral"]);
  });

  it("a word this package does not know (a hand-made Scene3D) falls back to the default", () => {
    expect(wordFinish("marble")).toBeUndefined();
    expect(wordFinish("toString")).toBeUndefined();
    expect(wordFinish(undefined)).toBeUndefined();
    // A `storage` room's default is `neutral`, a finish no word lays, so the fallback reads apart
    // from an authored finish. The control: a known word on the same room lays its own finish.
    const store = `plan "F" {\n  units mm\n  room id=a at (0,0) size 3000x3000 uses storage\n  walls from rooms exterior 200 partition 100\n}\n`;
    const { scene } = built(store);
    scene.levels[0]!.floors[0]!.pattern = "marble";
    const m = buildMesh(scene);
    expect(floorOf(m, "a").extras.finish).toBe("neutral");
    expect(ledgered(m, "a")).toEqual([expect.objectContaining({ value: "neutral", provenance: "default" })]);
    scene.levels[0]!.floors[0]!.pattern = "stone";
    const known = buildMesh(scene);
    expect(floorOf(known, "a").extras.finish).toBe("stone");
    expect(ledgered(known, "a")).toEqual([]);
  });
});
