/**
 * Mesh3D (card A2): one deterministic triangulation, checked against the plan it came from
 * (archlang-3d plan §8.1): V-GEO-02/10 every shell closed with positive volume; V-GEO-07 each wall
 * exactly its height; V-GEO-01 each floor's area equal to the room's; V-GEO-04 every opening's
 * centre clear of the walls and its lintel/sill solid (V-GEO-11 with it: a probe through every
 * opening meets no wall, so each cut opened every piece it covers); V-DET-01 the same bytes on every run, pinned
 * for laneway-house so CI's Node legs compare across versions; V-GEO-12 the mixed-height warning on
 * s11 only; V-FUR-01 furniture over its floor.
 */
import { describeLevel, describe as describePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "../../../test/helpers/byte-rows.js";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, type Mesh3D, partShell, prism, type Shell, t0LocalParts } from "../src/index.js";
import { overlapArea, overlapTest, overlapWith } from "../src/scene3d/overlap.js";
import { openEdges, signedVolume as volume } from "../src/node.js";
import { EXAMPLES_LIST, STRESS_PLANS, WORLD } from "./corpus.js";
import { inside, type V3 } from "./probe.js";

function adapted(source: string) {
  const r = adaptPlan(source, { world: WORLD });
  if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
  return r;
}

/**
 * A wall's built height (µm): its resolved height, or, where it stops under the slab of the storey
 * above (`stops-under-slab-above`, the storey joint; `storey-joint.test.ts` checks the stop), the
 * height the ledger gives.
 */
function builtHeight(mesh: Mesh3D, level: number, id: string, height: number): number {
  const a = mesh.assumptions.find(
    (x) => x.rule === "stops-under-slab-above" && x.kind === "wall" && x.id === id && x.field === `top_mm(L${level})`,
  );
  return a ? (a.value as number) * 1000 : height;
}

const digest = (m: Mesh3D | (Shell | null)[]): string => sha256(JSON.stringify(m));

const corpus = EXAMPLES_LIST.map(([n, s]) => {
  const r = adapted(s);
  return { n, r, mesh: buildMesh(r.scene) };
});

/**
 * A demolished partition butting the shell where a window is cut (red-team round 1): untrimmed, its
 * ghost ran half a thickness past the shell's centreline and stood in the window. V-GEO-04 probes it.
 */
const GHOST_IN_OPENING = `plan "g" { units mm grid 50
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=x1 partition thickness 100 status demolish { (3000,0) (3000,6000) }
  room id=r at (0,0) size 8000x6000 label "R"
  window id=win on shell at 3000 width 1800
}`;
const ghostProbe = (() => {
  const r = adapted(GHOST_IN_OPENING);
  return { n: "ghost-in-opening", r, mesh: buildMesh(r.scene) };
})();

describe("Mesh3D on the shipped corpus", () => {
  it("builds every example (37)", () => {
    expect(corpus.length).toBe(38); // 36 since S2 added examples/turning-stair.arch; 37 since P4 added examples/knob-flat.arch; 38 since RM8.5 added examples/courtyard-family.arch
    expect(corpus.every((c) => c.mesh.nodes.length > 0)).toBe(true);
  });

  it("V-GEO-02/10: every shell is closed and points out (positive volume)", () => {
    const bad: string[] = [];
    let shells = 0;
    for (const { n, mesh } of corpus) {
      for (const nd of mesh.nodes) {
        for (const s of nd.shells) {
          shells++;
          if (openEdges(s) !== 0 || !(volume(s) > 0)) bad.push(`${n} ${nd.key}`);
        }
      }
    }
    expect(bad).toEqual([]);
    expect(shells).toBeGreaterThan(3000);
  });

  it("puts every coordinate on a whole micrometre", () => {
    for (const { n, mesh } of corpus) {
      const off = mesh.nodes.flatMap((nd) => nd.shells.flatMap((s) => s.positions)).filter((x) => !Number.isInteger(x));
      expect(off.length, n).toBe(0);
    }
  });

  it("orders nodes canonically: level, kind, id, part; keys unique", () => {
    for (const { n, mesh } of corpus) {
      const keys = mesh.nodes.map((nd) => nd.key);
      expect(new Set(keys).size, n).toBe(keys.length);
      // Checked pairwise against the key's own fields, not by re-sorting with the builder's comparator.
      for (let i = 1; i < mesh.nodes.length; i++) {
        const [a, b] = [mesh.nodes[i - 1], mesh.nodes[i]] as [Mesh3D["nodes"][number], Mesh3D["nodes"][number]];
        const t = (x: typeof a): string[] => [String(x.level).padStart(4, "0"), x.kind, x.id, x.part ?? ""];
        const [ta, tb] = [t(a), t(b)];
        const k = ta.findIndex((v, j) => v !== tb[j]);
        expect(k >= 0 && (ta[k] as string) < (tb[k] as string), `${n}: ${a.key} before ${b.key}`).toBe(true);
      }
    }
  });

  it("V-GEO-07: each wall stands exactly its resolved height above its storey (or stops under the slab above)", () => {
    for (const { n, r, mesh } of corpus) {
      for (const lv of r.scene.levels) {
        for (const w of lv.walls) {
          const nd = mesh.nodes.find((x) => x.key === `L${lv.level}/wall:${w.id}`);
          if (w.body.length === 0) continue;
          const ys = nd?.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)) ?? [];
          const h = builtHeight(mesh, lv.level, w.id, w.height);
          expect([Math.min(...ys), Math.max(...ys)], `${n} ${w.id}`).toEqual([lv.elevation, lv.elevation + h]);
        }
      }
    }
  });

  it("V-GEO-01: each storey's floors match its rooms' describe() area (±0.02 m², plus ε × perimeter on a curve)", () => {
    const off: string[] = [];
    let compared = 0;
    for (const { n, r, mesh } of corpus) {
      const src = EXAMPLES_LIST.find(([k]) => k === n)?.[1] ?? "";
      const summary = describePlan(src, { world: WORLD });
      for (const lv of r.scene.levels) {
        const rooms = r.scene.levels.length > 1 ? describeLevel(summary, lv.level).rooms : summary.rooms;
        const voids = lv.voids.length > 0;
        for (const room of rooms) {
          const nd = mesh.nodes.find((x) => x.kind === "floor" && x.id === room.id && x.level === lv.level);
          if (!nd || voids) continue; // a storey with a void: the floor is the room less the void (tested below)
          const m2 = nd.shells.reduce((sum, sh) => {
            const ys = sh.positions.filter((_, i) => i % 3 === 1);
            return sum + volume(sh) / (Math.max(...ys) - Math.min(...ys)) / 1e12;
          }, 0);
          // An inscribed polygon whose chords sag at most ε loses at most ε × perimeter (plan §8.1's
          // "arc rooms need their own bound"); a straight-sided room keeps the spike's 0.02 m².
          const ring = lv.floors.find((f) => f.id === room.id)?.polygon.outer ?? [];
          const perim = ring.reduce((sum, p, i) => {
            const q = ring[(i + 1) % ring.length] ?? p;
            return sum + Math.hypot(q[0] - p[0], q[1] - p[1]);
          }, 0);
          const bound = 0.02 + (ring.length > 24 ? (2 * perim) / 1e9 : 0);
          compared++;
          if (Math.abs(m2 - room.area_m2) > bound)
            off.push(`${n} L${lv.level} ${room.id}: ${m2.toFixed(3)} vs ${room.area_m2}`);
        }
      }
    }
    expect(compared).toBeGreaterThan(200);
    expect(off).toEqual([]);
  }, 30_000);

  it("V-GEO-04: every opening's centre is clear of every wall, and its lintel or sill is solid", () => {
    const blocked: string[] = [];
    const notSolid: string[] = [];
    let probes = 0;
    for (const { n, r, mesh } of [...corpus, ghostProbe]) {
      for (const lv of r.scene.levels) {
        // A demolished wall's ghost holds no lintel, but it must not stand in an opening either: it is
        // trimmed to the standing walls (red-team round 1), so it counts for `blocked`.
        const all = mesh.nodes.filter((x) => x.level === lv.level && x.kind === "wall");
        const walls = all.filter((x) => x.part !== "demolish");
        const solidAt = (p: V3): boolean => walls.some((w) => w.shells.some((s) => inside(s, p)));
        const anyAt = (p: V3): boolean => all.some((w) => w.shells.some((s) => inside(s, p)));
        for (const o of lv.openings) {
          const host = lv.walls.find((w) => w.id === o.host);
          if (!host) continue;
          const [x, z] = o.centre;
          probes++;
          const height = builtHeight(mesh, lv.level, host.id, host.height);
          const mid = lv.elevation + Math.round((o.sill + Math.min(o.head, height)) / 2);
          if (anyAt([x, mid, z])) blocked.push(`${n} ${o.id}`);
          if (o.head < height - 50_000) {
            const y = lv.elevation + Math.round((o.head + height) / 2);
            if (!solidAt([x, y, z])) notSolid.push(`${n} ${o.id} lintel`);
          }
          if (o.sill > 50_000 && !solidAt([x, lv.elevation + Math.round(o.sill / 2), z]))
            notSolid.push(`${n} ${o.id} sill`);
        }
      }
    }
    expect(probes).toBeGreaterThan(500);
    expect(blocked).toEqual([]);
    expect(notSolid).toEqual([]);
  });

  it("builds a double door's two leaves, from the core's doorLeaves", () => {
    const aq = corpus.find((c) => c.n === "aquarium.arch");
    const d = aq?.mesh.nodes.find((x) => x.kind === "door" && x.id === "d_main");
    expect(d?.extras.door_kind).toBe("double");
    expect(d?.shells.length).toBe(2);
  });

  it("hides the roof by default", () => {
    const roofs = corpus.flatMap((c) => c.mesh.nodes.filter((x) => x.kind === "roof"));
    expect(roofs.length).toBeGreaterThan(0);
    expect(roofs.every((x) => x.hidden === true)).toBe(true);
  });

  it("lays every flat roof of the corpus on the tallest wall, or ledgers where else it lies (RM9.417)", () => {
    const at: string[] = [];
    let told = 0;
    for (const { n, r, mesh } of corpus)
      for (const x of mesh.nodes.filter((m) => m.kind === "roof" && m.extras.form === "flat")) {
        const lv = r.scene.levels.find((l) => l.level === x.level)!;
        const low = Math.min(...x.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1)));
        const row = mesh.assumptions.find(
          (a) => a.rule === "roof-flat-height" && a.id === x.id && a.field === `bottom_mm(L${x.level})`,
        );
        if (row) told++;
        const own = (row?.value as { bottom: number } | undefined)?.bottom;
        const want = own === undefined ? Math.max(...lv.walls.map((w) => w.height)) : own * 1000;
        if (low - lv.elevation !== want) at.push(`${n} ${x.key}: ${low - lv.elevation}, not ${want}`);
      }
    expect(at).toEqual([]);
    // No shipped plan has a wall taller than what carries its flat roof.
    expect(told).toBe(0);
  });

  it("V-FUR-01: every piece declared in a room stands over a floor of its storey", () => {
    const outside: string[] = [];
    let inRoom = 0;
    for (const { n, r, mesh } of corpus) {
      for (const f of mesh.nodes.filter((x) => x.kind === "furniture")) {
        // Every part of the piece (a T0 piece is several; their box is the footprint).
        const all = f.shells.flatMap((s) => s.positions);
        const xs = all.filter((_, i) => i % 3 === 0);
        const zs = all.filter((_, i) => i % 3 === 2);
        // Probed half-way through the storey's 5 mm floor finish, under the piece's plan centre:
        // read off the storey, not the piece, so a wall-hung piece (whose lowest point is its own
        // underside) is probed at its floor too.
        const elevation = r.scene.levels.find((lv) => lv.level === f.level)?.elevation ?? Number.NaN;
        const c: V3 = [
          (Math.min(...xs) + Math.max(...xs)) / 2,
          elevation + 2500,
          (Math.min(...zs) + Math.max(...zs)) / 2,
        ];
        const floors = mesh.nodes.filter((x) => x.kind === "floor" && x.level === f.level);
        const over = floors.some((fl) => fl.shells.some((sh) => inside(sh, c)));
        if (f.extras.room !== undefined) inRoom++;
        // A piece over no floor must be one the plan put in no room (garden pieces on the site).
        if (!over && f.extras.room !== undefined) outside.push(`${n} ${f.id}`);
      }
    }
    expect(inRoom).toBeGreaterThan(300);
    expect(outside).toEqual([]);
  });

  it("drops no shell anywhere in the corpus (a refused shell would be in the ledger)", () => {
    const dropped = corpus.flatMap((c) =>
      c.mesh.assumptions
        .filter((a) => a.rule === "shell-degenerate-or-touching-hole")
        .map((a) => `${c.n} ${a.kind}:${a.id}`),
    );
    expect(dropped).toEqual([]);
  });

  it("cuts a real gallery void out of the slab and the floor (two-storey, hillside-villa)", () => {
    let checked = 0;
    for (const { n, r, mesh } of corpus.filter((c) => c.n === "two-storey.arch" || c.n === "hillside-villa.arch")) {
      for (const lv of r.scene.levels) {
        for (const v of lv.voids) {
          const p: V3 = [v.at[0] + v.size.w / 2, lv.elevation - 100_000, v.at[1] + v.size.h / 2];
          const slab = mesh.nodes.find((x) => x.key === `L${lv.level}/slab:slab`);
          expect(
            slab?.shells.some((s) => inside(s, p)),
            `${n} L${lv.level} slab under ${v.id}`,
          ).toBe(false);
          const q: V3 = [p[0], lv.elevation + 2500, p[2]];
          const floors = mesh.nodes.filter((x) => x.kind === "floor" && x.level === lv.level);
          expect(
            floors.some((f) => f.shells.some((s) => inside(s, q))),
            `${n} floor over ${v.id}`,
          ).toBe(false);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(2);
  });

  it("records every default it adds in the ledger", () => {
    const rules = new Set(corpus.flatMap((c) => c.mesh.assumptions.map((a) => a.rule)));
    for (const r of [
      "slab-default-200",
      "door-pose-closed",
      "floor-finish-5",
      "floor-finish-default",
      "window-frame-40x60",
      // Cards V5 and V6 built every family `FURNITURE_HEIGHT_MM` names, so on the corpus a piece is
      // a T0 height or a grey box's default. `furniture-height-family` is left to a listed family's
      // T0 piece built as a grey box at a turn that is not a quarter turn (`finish.test.ts`), which
      // no `.arch` plan can write. A handed piece whose reflection is unknown is a grey box too
      // (`furniture-handed-mirror-unknown`); no handed family is listed, so it takes the default.
      "furniture-height-t0",
      "furniture-height-greybox",
      "furniture-mount-default",
      "furniture-material-default",
      // The site (card RM8.3): garden-house has every outdoor kind and two fence styles.
      "outdoor-thickness-default",
      "outdoor-colour-theme",
      "outdoor-colour-3d",
      "outdoor-rail-height-default",
      "outdoor-rail-profile-default",
      "outdoor-rail-colour-default",
      "fence-height-default",
      "fence-profile-default",
      "fence-colour-default",
      "ground-plane-viewer-only",
    ]) {
      expect(rules.has(r), r).toBe(true);
    }
  });
});

describe("voids and holes (PR #328 review round 1)", () => {
  const plan = (body: string) =>
    buildMesh(
      adapted(
        `plan "v" { units mm grid 50 wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close } ${body} }`,
      ).scene,
    );
  const floorsOf = (m: Mesh3D) => m.nodes.filter((x) => x.kind === "floor");
  const area = (m: Mesh3D, id: string): number =>
    floorsOf(m)
      .filter((x) => x.id === id)
      .flatMap((x) => x.shells)
      .reduce((s, sh) => s + volume(sh) / (5 * 1000) / 1e12, 0);

  it("cuts a void flush with a wall and one on a corner exactly, every shell closed", () => {
    const m = plan(
      'room id=a at (0,0) size 4000x4000 label "A" void id=v1 at (0,2500) size 1000x1000 void id=v2 at (0,0) size 500x500',
    );
    for (const f of floorsOf(m)) for (const sh of f.shells) expect(openEdges(sh)).toBe(0);
    expect(area(m, "a")).toBeCloseTo(16 - 1 - 0.25, 6);
  });

  it("cuts a void straddling two rooms out of both", () => {
    const m = plan(
      'room id=a at (0,0) size 4000x4000 label "A" room id=b at (4000,0) size 4000x4000 label "B" void id=v at (3000,1000) size 2000x1000',
    );
    expect(area(m, "a")).toBeCloseTo(16 - 1, 6);
    expect(area(m, "b")).toBeCloseTo(16 - 1, 6);
  });

  it("refuses a prism whose hole touches its outer ring or another hole, instead of an open shell", () => {
    const outer: Array<[number, number]> = [
      [0, 0],
      [4000, 0],
      [4000, 4000],
      [0, 4000],
    ];
    const sq = (x: number, y: number, w: number): Array<[number, number]> => [
      [x, y],
      [x + w, y],
      [x + w, y + w],
      [x, y + w],
    ];
    expect(prism({ outer, holes: [sq(0, 1000, 1000)] }, 0, 10)).toBeNull(); // shares an edge
    expect(prism({ outer, holes: [sq(1000, 1000, 1000), sq(2000, 1000, 1000)] }, 0, 10)).toBeNull(); // holes touch
    const ok = prism({ outer, holes: [sq(1000, 1000, 1000)] }, 0, 10);
    expect(ok && openEdges(ok)).toBe(0);
  });

  it("V-GEO-02: holes in a row on a non-rectangular outline stay closed (no T-junction in the cap)", () => {
    // An L-shaped footprint (a house with an annex) and three flue voids side by side, their sides
    // collinear: earcut ran one cap edge across the middle hole's side (12 open edges before).
    const mm = (pts: number[][]): Array<[number, number]> =>
      pts.map(([a, b]) => [(a as number) * 1000, (b as number) * 1000]);
    const outer = mm([
      [-140, 13140],
      [-140, 150],
      [-1740, 150],
      [-1740, -8640],
      [7760, -8640],
      [7760, -140],
      [9050, -140],
      [9050, 13140],
    ]);
    const flue = (x: number) =>
      mm([
        [x, 6165],
        [x + 160, 6165],
        [x + 160, 6325],
        [x, 6325],
      ]);
    const s = prism({ outer, holes: [flue(2465), flue(2865), flue(3265)] }, 0, 200_000);
    expect(s).not.toBeNull();
    expect(s && openEdges(s)).toBe(0);
    expect(s && volume(s)).toBeGreaterThan(0);
  });
});

describe("Mesh3D determinism and budget", () => {
  const laneway = EXAMPLES_LIST.find(([n]) => n === "laneway-house.arch")?.[1] ?? "";

  it("V-DET-01: three builds, one SHA-256; pinned so CI's Node legs compare across versions", () => {
    const hashes = [0, 1, 2].map(() => digest(buildMesh(adapted(laneway).scene)));
    expect(new Set(hashes).size).toBe(1);
    expect(hashes[0]).toBe(LANEWAY_MESH_SHA256);
  });

  it("preserves the original loft shells byte for byte at 1800 × 1200 mm", () => {
    // Before RM8.11 (7c788a503), only lofted parts, including their triangle order and material.
    const pins = {
      bean_bag: "cf32ccdd3a0022def5f0c60caa6a956b3eaa4971a220e2c65ccbae5f99bf4434",
      plant: "ce0f30e85f384296058104f1ef24e5e4cc0cd6036f188ba01b166171ae0e0040",
      tree: "b43c4ce6f1326124dfffaee590efdcc9b953ab45d6fcfccaefbf227f7fe16f1e",
      shrub: "c55e29f4c639c92bebd92039e900cdc690a9c0a22fd936ca5a6dd32d9a1d6384",
      gazebo: "530aaf37dd370b72518108133be195facdf85407d21b1abbcc5ed4176c539c47",
      bamboo: "775e02ce8f573dd463e6f9e9475f30d512556b62a984d246d82faa5171996112",
      potted_tree: "d2826be8484aaaff90b5c233a831dc7a2aa9f3044d006b40906537de6f9d58c7",
    };
    const rows: ByteRow[] = [];
    for (const [name, hash] of Object.entries(pins)) {
      const shells = (t0LocalParts(name, 1800, 1200) ?? []).filter((p) => p.loft).map((p) => partShell(p));
      rows.push([name, hash, digest(shells)]);
    }
    expectByteRows(rows);
  });

  it("keeps the stove's shells byte for byte, its oven with them", () => {
    // At f62f98624, before `hob` and `cooktop` left the stove's model (card RM9.886).
    const pins = [
      [300, 600, "a03fcdf4ed54f5b80befee23c03540a341c622809b1cbe6201d31d00419bb1a6"],
      [600, 600, "3f527597e548feea6e96cbd66bb1010feec47a79d3233ebef35b3be88d360d34"],
      [760, 635, "0bda902f6628747948149a7c5e7a84e971b8e4d4976784b6438392e1b19dee2b"],
      [1200, 600, "540acd9771ae4a69fccdcff2f77cd8591dd4c128a29f49a1838d71c6cc904cd4"],
    ] as const;
    expectByteRows(
      pins.map(([w, d, hash]): ByteRow => {
        const shells = (t0LocalParts("stove", w, d) ?? []).map((p) => partShell(p));
        return [`stove ${w} × ${d}`, hash, digest(shells)];
      }),
    );
  });

  it("builds a single storey within 2 s", () => {
    const t = performance.now();
    buildMesh(adapted(laneway).scene);
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it("V-GEO-12: the mixed-height warning fires on s11 only", () => {
    const fired = [...EXAMPLES_LIST.map(([n, s]) => [n, s] as const), ...Object.entries(STRESS_PLANS)].flatMap(
      ([n, s]) =>
        adapted(s).warnings.flatMap((w) =>
          w.code === "W3D_MIXED_HEIGHT_JOINT" ? [`${n}: ${w.owner.id}>${w.notched.id}`] : [],
        ),
    );
    expect(fired).toEqual(["s11-mixed-thick-low: lowthick>tall"]);
  }, 60_000);
});

/**
 * RM9.316 on 2a1f0a0b4. Previous SHA-256
 * 307d78c1522bd93d116b61cb55d919941984e2ef54fd33d428914a382954cef4
 * New SHA-256
 * 5dd84e1430e71d0c44a81a33a572474e8e59d96705b12cf4a26e9a187f84dc32
 * Only the stretchers of chair_13 and chair_14 move inwards under
 * the tapered legs. Restoring both shell arrays recovers the main Mesh3D.
 *
 * laneway-house's Mesh3D, SHA-256 of its JSON. Taken on Windows / Node 24 at the commit that adds
 * this test; CI's Node 18/20/22 and Windows legs must reproduce it. It moves only with a deliberate
 * change to the adapter or the mesh stage (or a core change to the plan's geometry), recorded in
 * the PR that moves it.
 *
 * Moved by card A2b (was 7d05de61…): the twelve pieces are T0 parametric furniture instead of grey
 * boxes (their shells and `extras.asset`), and the five walls with openings split their bodies'
 * vertical edges at each sill and head (more vertices, the same solid); no other node changed.
 *
 * Moved by visual-assets cards V1–V3 (was 92c99f93…): the twelve T0 pieces are rebuilt from the
 * refined generators (rounded and sideways parts, more detail) and each shell carries its material
 * slot (`Shell.slot`), and the ledger gains one `furniture-material-default` entry per T0 category.
 * Every other node and every other ledger entry is byte-identical (the Mesh3D with its furniture
 * nodes and furniture ledger entries removed hashes to bed284ba… before and after).
 *
 * Moved by visual-assets cards V5/V6, red-team round 1 S3 on PR #461 (was b2f9b86c…): the stove's
 * oven door is an `appliance` part with a dark `screen` window (the core's `stove` material is
 * `appliance`, V-D2), so its node gains a shell and `material(stove)` gains `appliance`. Nothing
 * else moved: with that one stove edit undone, the rest of the round (V5/V6 families, mounts,
 * door caps, ledger rules laneway never fires) hashes to b2f9b86c… exactly.
 *
 * Moved by visual-assets card V9 (was 0867ddc0…): each floor is laid in the finish its `uses` give
 * it (`floorFinish`, `materials.ts`), so each floor node gains `extras.finish` and the ledger one
 * `floor-finish-default` entry per floor (laneway: r_live timber, r_bath tile, r_bed timber). No
 * shell moved: with those three extras and three entries removed, the Mesh3D hashes to 0867ddc0…
 * exactly.
 *
 * Moved by card X3 (was 602c89c6…) with the ledger alone: stairs are built now, so the one row
 * `{ kind: "stair", rule: "m1-omits-stairs-outdoor-fences" }` narrows to two rows, kinds `outdoor`
 * and `fence`, rule `m1-omits-outdoor-fences`. Laneway has no stair: no node moved, and with that
 * one row put back in place of the two, the Mesh3D hashes to 602c89c6… exactly. Its GLB (which
 * carries no ledger) is unchanged (`LANEWAY_GLB_SHA256`, `test/pins.ts`).
 *
 * Moved by product-roadmap card RM8.3 (was 334b7949…) with the ledger alone: outdoor surfaces and
 * fences are built now, so the two `m1-omits-outdoor-fences` rows go, and in their place one row
 * says the viewer draws a ground plane no node holds (`ground-plane-viewer-only`, `GROUND_PLANE`:
 * the storey it stands at, its margin and its light and dark colours; review R1 added the level and
 * the dark colour, 20d3bc3e… → 944930c9…).
 * A site's own defaults are ledgered only where a plan has a surface or a fence; laneway has
 * neither, so no node moved: with that one row replaced by the two old ones, the Mesh3D hashes to
 * 334b7949… exactly (as every one of the 45 corpus plans without a site does to its old hash). Its
 * GLB (no ledger) and its event table are unchanged.
 *
 * Moved by product-roadmap card RM8.6 (was 944930c9…): the doors and windows gain their trim
 * (`src/mesh/openings.ts`; design `visual-language.md` §2.1–§2.2): 20 nodes, each door's `lining`
 * and `casing` (4 doors) and each window's `reveal`, `sill` and `board` (4 windows), and 24 ledger
 * rows (`door-lining-default` and `door-casing-default` per door; `window-inside-probe`,
 * `window-reveal-lining`, `window-sill-exterior` and `window-board-interior` per window). With those
 * 20 nodes and 24 rows taken out, the Mesh3D hashes to 944930c9… exactly: no leaf, frame, pane,
 * wall or other node moved. Laneway has no stair and no tree (the card's loft moves nothing here).
 * Review m1 (ac7c5b22… → 25483efd…) adds the trim's colours to the ledger, once per Mesh3D: five
 * `trim-material-default` rows (a door's lining and casing, a window's reveal, sill and board). With
 * the 20 nodes and those 29 rows taken out, the Mesh3D still hashes to 944930c9… exactly; its GLB
 * (no ledger) and its event table did not move with the review.
 *
 * Moved by product-roadmap card RM8.8 (was 25483efd…) with the ledger alone: one row says the viewer
 * draws soft contact shadows no node holds (`contact-shadows-viewer-only`, `CONTACT_SHADOW`: each
 * band's width rule, the stair's thickness, the light and dark alphas; design `visual-language.md`
 * §1.2). No node moved: with that row taken out, the Mesh3D hashes to 25483efd… exactly. Its GLB
 * (no ledger) is unchanged (`LANEWAY_GLB_SHA256` 73182a46…, `test/pins.ts`) and so is its event table.
 *
 * Moved by RM9.6 CV13 split (PR #996, ruling RM-D73): the example source was edited, laneway-house gains
 * two chairs at its table (`chair_13`, `chair_14`) (was 0c2d1825…): two nodes (`L1/furniture:chair_13`, `L1/furniture:chair_14`)
 * and two ledger rows (`height_mm(chair)` 880, `furniture-height-t0`; `material(chair)`,
 * `furniture-material-default`); its table is named `t_dining` (was the auto id `table_6`), so the
 * chairs can face it. With those two nodes and two rows taken out and the table's id put back, the
 * Mesh3D hashes to 0c2d1825… exactly: no other node or row moved. Its GLB and its event table move with the two nodes.
 *
 * Moved by RM9.6 CV11-examples (was 781b9bc7…): the example source was edited so the stove has a
 * worktop abutting each side (NKBA guideline 17): `stove_2` moves 200 mm along the west run,
 * `kitchen_sink_3` 100 mm, and a 400 mm counter is added between them, written last (`counter_15`).
 * Three furniture nodes (`L1/furniture:counter_15` new, `L1/furniture:stove_2` and
 * `L1/furniture:kitchen_sink_3` moved); no ledger row moved (a counter is already ledgered). With
 * those three nodes put back as they were (the new one dropped), the Mesh3D hashes to 781b9bc7…
 * exactly. Its GLB and its event table move with the three nodes.
 *
 * Moved by the removal of the contact shadows (owner request 2026-12-02, was 2e34a20c…) with the
 * ledger alone: the viewer no longer draws them, so the `contact-shadows-viewer-only` row (card
 * RM8.8) goes. No node moved: with that one row taken out of the old Mesh3D, it hashes to 23fc3112…
 * exactly (as every one of the 49 corpus and stress plans does to its old Mesh3D without the row).
 * Its GLB (no ledger) and its event table are unchanged.
 *
 * RM8.12 (was 23fc3112…): only the bed, sofa, two chairs, table and wardrobe shells move.
 * The upholstery, taper, bevel and cornice bring the triangle count from 8,100 to 8,396.
 * Replacing those six shell arrays with 57d0d7d69's restores the old hash.
 * Round 1 (was 151ea15c…): restore the 120 mm pillows and seat the four tapered feet
 * inside the wide sofa arms. Only bed_8 and sofa_7 change from 2bab91f9f, still 8,396 triangles.
 * RM8.13 (was 2ba58c78…): the WC, basin and shower change contour. Both counters,
 * the sink and the stove gain bevelled stone fronts. Restoring those seven shell
 * arrays from f100a6fd5 reproduces the old mesh (8,396 triangles, now 8,700).
 */
const LANEWAY_MESH_SHA256 = "5dd84e1430e71d0c44a81a33a572474e8e59d96705b12cf4a26e9a187f84dc32";

describe("floor overlap area and separation (RM9.644)", () => {
  const plan = (rooms: string) =>
    adapted(`plan "Rooms" {
    wall exterior thickness 100 { (0,0) (4000,0) }
    ${rooms}
  }`);
  function finish(mesh: Mesh3D, id: string, base: number, area: number) {
    const floor = mesh.nodes.find((n) => n.key === `L1/floor:${id}`);
    if (!floor) throw new Error(`missing floor ${id}`);
    const ys = floor.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
    expect(new Set(ys)).toEqual(new Set([base, base + 5000]));
    expect(floor.shells.reduce((sum, s) => sum + volume(s), 0) / 5000 / 1e6).toBeCloseTo(area, 4);
  }

  it("compares the integer intersection with 1 cm² before rounding the warning", () => {
    const shared = overlapWith();
    const over = overlapTest();
    for (const [x, area, lift] of [
      [1990.001, 99_990_000, 0],
      [1990, 100_000_000, 0],
      [1989.999, 100_010_000, 500],
    ] as const) {
      const r = plan(`room id=a at (0,0) size 2000x2550
        room id=b at (${x},2540) size 3000x2000`);
      const [a, b] = r.scene.levels[0]!.floors.map((f) => f.polygon);
      expect(overlapArea(a!, b!)).toBe(area);
      expect(shared(b!, a!)).toBe(area);
      expect(over(a!, b!)).toBe(lift > 0);
      expect(r.warnings.map((w) => w.message)).toEqual(
        lift
          ? [
              "Rooms a and b overlap by 100 mm²; b's floor is lifted 0.5 mm above a's so the two never draw in the same plane.",
            ]
          : [],
      );
      const mesh = buildMesh(r.scene);
      finish(mesh, "a", 0, 5_100_000);
      finish(mesh, "b", lift, 6_000_000);
      expect(mesh.assumptions.filter((a) => a.rule === "floor-overlap-lift").map((a) => [a.id, a.value])).toEqual(
        lift ? [["b", 0.5]] : [],
      );
    }
  });

  it("accepts a straight extra vertex but respects holes and notches", () => {
    const box = {
      outer: [
        [0, 0],
        [50, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ] as Array<[number, number]>,
    };
    expect(overlapArea(box, box)).toBe(10000);
    expect(
      overlapArea(box, {
        ...box,
        holes: [
          [
            [20, 20],
            [80, 20],
            [80, 80],
            [20, 80],
          ],
        ],
      }),
    ).toBe(6400);
    expect(
      overlapArea(box, {
        outer: [
          [0, 0],
          [100, 0],
          [100, 50],
          [50, 50],
          [50, 100],
          [0, 100],
        ],
      }),
    ).toBe(7500);
  });

  it("reports the built difference for each pair of a three-way stack", () => {
    const r = plan(`room id=a at (0,0) size 2000x2000
      room id=b at (1000,0) size 2000x2000
      room id=c at (1500,0) size 2000x2000`);
    const mesh = buildMesh(r.scene);
    for (const [id, base] of [
      ["a", 0],
      ["b", 500],
      ["c", 1000],
    ] as const)
      finish(mesh, id, base, 4_000_000);
    expect(mesh.assumptions.filter((a) => a.rule === "floor-overlap-lift").map((a) => [a.id, a.value])).toEqual([
      ["b", 0.5],
      ["c", 1],
    ]);
    expect(r.warnings.map((w) => w.message)).toEqual([
      "Rooms a and b overlap by 2000000 mm²; b's floor is lifted 0.5 mm above a's so the two never draw in the same plane.",
      "Rooms a and c overlap by 1000000 mm²; c's floor is lifted 1 mm above a's so the two never draw in the same plane.",
      "Rooms b and c overlap by 3000000 mm²; c's floor is lifted 0.5 mm above b's so the two never draw in the same plane.",
    ]);
  });
});

describe("window rails in short cuts (RM9.644)", () => {
  it("leaves visible glass, including with an inside face and projecting trim", () => {
    for (const room of ["", "room id=r at (0,0) size 3000x2400"]) {
      for (const [height, rail] of [
        [20, 9.5],
        [39, 19],
        [40, 19.5],
        [80, 39.5],
        [81, 40],
        [1200, 40],
      ] as const) {
        const { scene } = adapted(`plan "W" {
          wall id=w exterior thickness 100 { (0,0) (3000,0) }
          ${room}
          window id=x on w at 1500 width 600 sill 900 head ${900 + height}
        }`);
        const mesh = buildMesh(scene);
        const parts = mesh.nodes.filter((n) => n.kind === "window");
        const bounds = (s: Shell) => {
          const y = s.positions.filter((_, i) => i % 3 === 1).map((v) => v / 1000 - 900);
          return [Math.min(...y), Math.max(...y)];
        };
        for (const s of parts.flatMap((n) => n.shells)) {
          const [from, to] = bounds(s);
          expect(from).toBeGreaterThanOrEqual(0);
          expect(to).toBeLessThanOrEqual(height);
        }
        const glass = parts.find((n) => n.key === "L1/window:x:glass");
        expect(glass?.shells.map(bounds)).toEqual([[0, height]]);
        expect(volume(glass!.shells[0]!) / 1e9).toBeCloseTo(600 * height * 16, 3);
        const frame = parts.find((n) => n.key === "L1/window:x:frame");
        expect(frame?.shells.map(bounds)).toEqual([
          [0, height],
          [0, height],
          [0, rail],
          [height - rail, height],
        ]);
        expect(frame?.shells.some((s) => inside(s, [1500000, 900000 + height * 500, 0]))).toBe(false);
        expect(mesh.assumptions.filter((a) => a.rule === "window-rails-reduced").map((a) => [a.id, a.value])).toEqual(
          rail < 40 ? [["x", rail]] : [],
        );
        expect(mesh.assumptions.filter((a) => a.rule === "window-trim-omitted").map((a) => a.id)).toEqual(
          room && rail < 20 ? ["x"] : [],
        );
        if (room && height >= 80) expect(parts.map((n) => n.part)).toContain("sill");
      }
    }
  });
});
