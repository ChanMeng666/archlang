/**
 * A floor void's railing in 3D (card RM9.134, the residue of #1580 and #1586): the core draws a
 * railing on each railed edge of a `void … rail`, on the hole's side of the slab edge; the preview
 * reads those edges from the core (`RVoid.rail`, `RVoid.railEdges`, the void's own outline, never its
 * box) into the Scene3D (`Level.voidRails`) and builds the balcony's railing there, 1100 mm over the
 * floor finish, a post on every post tick the drawing has.
 */
import { readFileSync } from "node:fs";
import { compile, makeVirtualWorld } from "@chanmeng666/archlang";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import {
  adaptPlan,
  BALCONY_RAIL_HEIGHT_MM,
  BALCONY_RAIL_PALETTE,
  BALCONY_RAIL_PROFILE,
  buildMesh,
  FENCE_PALETTE,
  linearRgb,
  type MeshNode,
  prism,
  type Pt,
  validateScene3D,
  voidRailPieces,
} from "../src/index.js";
import { FLOOR_FINISH_MM } from "../src/mesh/build.js";
import { extentInBox } from "../src/mesh/outdoor.js";
import { bodyMaterialName, glbJson, openEdges, signedVolume, writeGlb } from "../src/node.js";
import { EXAMPLE_FILES, WORLD } from "./corpus.js";

/** The showcase plans import `lib/…` from their own folder. */
const SHOWCASE = makeVirtualWorld(
  Object.fromEntries(
    Object.entries(EXAMPLE_FILES)
      .filter(([k]) => k.startsWith("showcase/"))
      .map(([k, v]) => [k.slice("showcase/".length), v]),
  ),
);
const worldOf = (name: string) => (name.startsWith("showcase/") ? SHOWCASE : WORLD);

function built(name: string, src: string) {
  const r = adaptPlan(src, { world: worldOf(name) });
  if (!r.ok) throw new Error(`${name} refused: ${r.refusal.code}`);
  return { scene: r.scene, mesh: buildMesh(r.scene) };
}

/** Every shipped plan that rails a void (`void … rail` with an edge, not `rail none`). */
const RAILED = Object.entries(EXAMPLE_FILES).filter(
  ([k, s]) =>
    !k.includes("lib/") &&
    s.split("\n").some((line) => {
      const code = line.split("#")[0] ?? "";
      return code.trimStart().startsWith("void ") && / rail /.test(`${code} `) && !code.includes("rail none");
    }),
);

const RIVERSIDE = "showcase/riverside-house.arch";
const ys = (n: MeshNode): number[] => n.shells.flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
const MM = 1000;

describe("void railings (card RM9.134)", () => {
  it("the Scene3D carries each railed void's own outline and railed edges, and nothing for a plan without one", () => {
    const { scene } = built(RIVERSIDE, EXAMPLE_FILES[RIVERSIDE] as string);
    const [ground, upper] = scene.levels;
    expect(ground && "voidRails" in ground).toBe(false);
    // The ring as the core resolves it, snapped to the plan's grid (written (6130,150) … (3450,2830)),
    // edge n from point n to point n + 1; the rectangle as its top-left, top-right, bottom-right and
    // bottom-left corners (`rail top` is edge 0).
    expect(upper?.voidRails).toEqual([
      {
        id: "v_stair",
        source: expect.objectContaining({ kind: "void", id: "v_stair" }),
        ring: [
          [3_450_000, 150_000],
          [6_150_000, 150_000],
          [6_150_000, 1_150_000],
          [4_450_000, 1_150_000],
          [4_450_000, 2_850_000],
          [3_450_000, 2_850_000],
        ],
        edges: [1, 2, 3],
      },
      {
        id: "v_living",
        source: expect.objectContaining({ kind: "void", id: "v_living" }),
        ring: [
          [150_000, 3_900_000],
          [4_350_000, 3_900_000],
          [4_350_000, 7_850_000],
          [150_000, 7_850_000],
        ],
        edges: [0],
      },
    ]);
    const plain = built("laneway-house.arch", EXAMPLE_FILES["laneway-house.arch"] as string);
    expect(plain.scene.levels.some((lv) => "voidRails" in lv)).toBe(false);
    expect(plain.mesh.assumptions.some((a) => a.kind === "void")).toBe(false);
  });

  it("an unrailed void, and a void written `rail none`, carry no railing", () => {
    const src = (rail: string) => `plan "p" {
  units mm
  level 1 "Ground" height 3000 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=g at (0,0) size 8000x6000 uses living
  }
  level 2 "Upper" height 3000 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=u at (0,0) size 8000x6000 uses living
    void id=v at (2000,2000) size 2000x1500${rail}
  }
}`;
    for (const rail of ["", " rail none"]) {
      const { scene, mesh } = built("p", src(rail));
      expect(
        scene.levels.some((lv) => "voidRails" in lv),
        rail,
      ).toBe(false);
      expect(
        mesh.nodes.some((n) => n.key === "L2/fence:v:rail"),
        rail,
      ).toBe(false);
    }
    const { mesh } = built("p", src(" rail top left"));
    expect(mesh.nodes.find((n) => n.key === "L2/fence:v:rail")?.extras.edges).toBe("0 3");
  });

  it("builds the railing 1100 mm over the floor finish, closed, in the balcony railing's material, and ledgers it once", async () => {
    const { scene, mesh } = built(RIVERSIDE, EXAMPLE_FILES[RIVERSIDE] as string);
    const e = scene.levels[1]?.elevation as number;
    const rails = mesh.nodes.filter((n) => n.kind === "fence" && n.extras.style === "void");
    expect(rails.map((n) => n.key)).toEqual(["L2/fence:v_living:rail", "L2/fence:v_stair:rail"]);
    for (const n of rails) {
      expect(n.stage).toBe("walls");
      expect([Math.min(...ys(n)), Math.max(...ys(n))]).toEqual([
        e + FLOOR_FINISH_MM * MM,
        e + (FLOOR_FINISH_MM + BALCONY_RAIL_HEIGHT_MM) * MM,
      ]);
      for (const s of n.shells) {
        expect(openEdges(s)).toBe(0);
        expect(signedVolume(s)).toBeGreaterThan(0);
      }
      expect(n.extras.colour).toBe(BALCONY_RAIL_PALETTE.srgb);
      expect(n.extras.height_mm).toBe(BALCONY_RAIL_HEIGHT_MM);
      expect(bodyMaterialName(n)).toBe("fence:void");
    }
    expect(mesh.nodes.find((n) => n.key === "L2/fence:v_stair:rail")?.extras.edges).toBe("1 2 3");
    const rows = mesh.assumptions.filter((a) => a.kind === "void" && a.rule.endsWith("-default"));
    expect(rows).toEqual([
      {
        kind: "void",
        field: "rail_height_mm",
        value: BALCONY_RAIL_HEIGHT_MM,
        provenance: "default",
        rule: "void-rail-height-default",
      },
      {
        kind: "void",
        field: "rail_profile",
        value: {
          post_mm: BALCONY_RAIL_PROFILE.post,
          post_pitch_mm: 1200,
          rails_mm: BALCONY_RAIL_PROFILE.rails.map((r) => [...r]),
          pickets_mm: [...(BALCONY_RAIL_PROFILE.pickets ?? [])],
        },
        provenance: "default",
        rule: "void-rail-profile-default",
      },
      {
        kind: "void",
        field: "rail_colour",
        value: FENCE_PALETTE.post.srgb,
        provenance: "default",
        rule: "void-rail-colour-default",
      },
    ]);
    // The stair's balustrade climbs into the railing's room along edge 3 (flight 2's open side) toward
    // its head: that stretch is left to the stair below the top rail, and said so (card RM9.134).
    const trimmed = mesh.assumptions.filter((a) => a.rule === "void-rail-trimmed-at-stair");
    expect(trimmed.map((a) => [a.id, a.field, a.provenance])).toEqual([["v_stair", "rail_trimmed(3)", "derived"]]);
    const stretch = trimmed[0]?.value as {
      stair: string;
      from_mm: number;
      to_mm: number;
      omitted: string;
      top_rail: string;
    };
    expect(stretch.stair).toBe("st");
    expect(stretch.omitted).toBe("posts, balusters and lower rail");
    expect(stretch.top_rail).toBe("kept");
    // The flight ends at 1700. Its head newel, inside the opening of the slab above, stops 1 mm short of that, clear of
    // the stringer's end (card RM9.288, approved on PR #2349; was 1700).
    expect(stretch.to_mm).toBeGreaterThanOrEqual(1699);
    expect(stretch.from_mm).toBeGreaterThan(0);
    expect(stretch.from_mm).toBeLessThan(1700);
    const json = JSON.parse(glbJson(await writeGlb(mesh))) as {
      materials: Array<{
        name: string;
        pbrMetallicRoughness?: { baseColorFactor?: number[]; roughnessFactor?: number };
      }>;
    };
    const mat = json.materials.find((m) => m.name === "fence:void");
    expect(mat?.pbrMetallicRoughness?.baseColorFactor).toEqual([...linearRgb(BALCONY_RAIL_PALETTE.srgb), 1]);
    expect(mat?.pbrMetallicRoughness?.roughnessFactor).toBe(BALCONY_RAIL_PALETTE.roughness);
  });

  it("two railed edges share one post at a convex corner, at a reflex corner and straight on through", () => {
    // An L ring, clockwise on the page: edges 0 and 1 meet at a convex corner (3000,0), edges 2 and 3
    // at the reflex corner (1000,1000); edges 4 and 5 meet straight on at (0,2000).
    const ring: Pt[] = [
      [0, 0],
      [3_000_000, 0],
      [3_000_000, 1_000_000],
      [1_000_000, 1_000_000],
      [1_000_000, 3_000_000],
      [0, 3_000_000],
      [0, 2_000_000],
    ];
    const posts = (edges: number[]) =>
      voidRailPieces(ring, edges)
        .filter((p) => p.z[0] === 0 && p.z[1] === BALCONY_RAIL_HEIGHT_MM)
        .map((p) => {
          const xs = p.poly.outer.map((q) => q[0]);
          const zs = p.poly.outer.map((q) => q[1]);
          return `${(Math.min(...xs) + Math.max(...xs)) / 2},${(Math.min(...zs) + Math.max(...zs)) / 2}`;
        });
    const c = (BALCONY_RAIL_PROFILE.post * MM) / 2;
    // Each run half a post inside the hole: the convex corner's post inside both edges.
    expect(posts([0, 1])).toContain(`${3_000_000 - c},${c}`);
    expect(new Set(posts([0, 1])).size).toBe(posts([0, 1]).length);
    // At the reflex corner the two runs reach past it to meet: one post half a post out on both.
    expect(posts([2, 3])).toContain(`${1_000_000 - c},${1_000_000 - c}`);
    expect(posts([2, 3]).filter((p) => p === `${1_000_000 - c},${1_000_000 - c}`)).toHaveLength(1);
    // Straight on: the shared point is one post.
    expect(posts([5, 6]).filter((p) => p === `${c},${2_000_000}`)).toHaveLength(1);
    // The same ring wound the other way builds the same railing on the same side.
    const back = [...ring].reverse();
    const sorted = (a: string[]) => [...a].sort();
    // Reversed, edge n of the ring runs from point (k - 1 - n) to (k - 2 - n): edges 0 and 1 are 5 and 4.
    expect(
      sorted(
        voidRailPieces(back, [4, 5])
          .filter((p) => p.z[1] === BALCONY_RAIL_HEIGHT_MM && p.z[0] === 0)
          .map((p) => JSON.stringify([...p.poly.outer].sort())),
      ),
    ).toEqual(
      sorted(
        voidRailPieces(ring, [0, 1])
          .filter((p) => p.z[1] === BALCONY_RAIL_HEIGHT_MM && p.z[0] === 0)
          .map((p) => JSON.stringify([...p.poly.outer].sort())),
      ),
    );
  });

  it("an edge no longer than a post builds nothing, and its neighbours end clear of it (a 50 mm jog, `rail all`)", () => {
    const src = `plan "p" {
  units mm
  level 1 "Ground" height 3000 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=g at (0,0) size 8000x6000 uses living
  }
  level 2 "Upper" height 3000 {
    wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=u at (0,0) size 8000x6000 uses living
    void id=v polygon (2000,2000) (4000,2000) (4000,2050) (5000,2050) (5000,4000) (2000,4000) rail all
  }
}`;
    const { scene, mesh } = built("p", src);
    expect(scene.levels[1]?.voidRails?.[0]?.edges).toEqual([0, 1, 2, 3, 4, 5]);
    const rail = mesh.nodes.find((n) => n.key === "L2/fence:v:rail") as MeshNode;
    for (const s of rail.shells) {
      expect(openEdges(s)).toBe(0);
      expect(signedVolume(s)).toBeGreaterThan(0);
    }
    const c = BALCONY_RAIL_PROFILE.post / 2;
    const box = (s: MeshNode["shells"][number]) => {
      const at = (k: number) => s.positions.filter((_, i) => i % 3 === k);
      return [
        Math.min(...at(0)),
        Math.max(...at(0)),
        Math.min(...at(1)),
        Math.max(...at(1)),
        Math.min(...at(2)),
        Math.max(...at(2)),
      ];
    };
    const posts = rail.shells
      .map(box)
      .filter((b) => (b[3] as number) - (b[2] as number) === BALCONY_RAIL_HEIGHT_MM * MM);
    const centre = (b: number[]) =>
      `${((b[0] as number) + (b[1] as number)) / 2000},${((b[4] as number) + (b[5] as number)) / 2000}`;
    // Edge 0 ends half a post short of the jog, edge 2 starts half a post past it, and the 50 mm edge
    // between them (x 4000, y 2000…2050) stands no post of its own.
    expect(posts.map(centre)).toContain(`${4000 - c},${2000 + c}`);
    expect(posts.map(centre)).toContain(`${4000 + c},${2050 + c}`);
    expect(
      posts.filter((b) => (b[0] as number) < 4_000_000 && (b[1] as number) > 4_000_000 && (b[5] as number) < 2_200_000),
    ).toEqual([]);
    // No two posts overlap.
    for (const [i, p] of posts.entries())
      for (const q of posts.slice(i + 1)) {
        const dx = Math.min(p[1] as number, q[1] as number) - Math.max(p[0] as number, q[0] as number);
        const dz = Math.min(p[5] as number, q[5] as number) - Math.max(p[4] as number, q[4] as number);
        expect(dx > 0 && dz > 0, `${centre(p)} and ${centre(q)}`).toBe(false);
      }
  });

  it("finds where a solid meets a box from the solid's own faces", () => {
    const cube = prism(
      {
        outer: [
          [0, 0],
          [1000, 0],
          [1000, 1000],
          [0, 1000],
        ],
      },
      0,
      1000,
    ) as MeshNode["shells"][number];
    expect(extentInBox(cube, [500, 200, -10], [3000, 800, 300], 0)).toEqual([500, 1000]);
    expect(extentInBox(cube, [500, 200, -10], [3000, 800, 300], 2)).toEqual([0, 300]);
    // A box inside the solid: its corners, not the solid's faces.
    expect(extentInBox(cube, [100, 100, 100], [200, 200, 200], 0)).toEqual([100, 200]);
    expect(extentInBox(cube, [2000, 0, 0], [3000, 10, 10], 0)).toBeNull();
    // A ramp (its slope y = x, a wedge 1000 deep in z): a box over its high end meets the slope only
    // from x 800 on, where its bounding box would say from x 0.
    const ramp = {
      positions: [0, 0, 0, 1000, 0, 0, 1000, 1000, 0, 0, 0, 1000, 1000, 0, 1000, 1000, 1000, 1000],
      indices: [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 0, 3, 5, 0, 5, 2],
    };
    expect(openEdges(ramp as MeshNode["shells"][number])).toBe(0);
    expect(extentInBox(ramp, [-100, 800, 100], [1100, 900, 900], 0)).toEqual([800, 1000]);
    expect(extentInBox(ramp, [-100, 800, 100], [1100, 900, 900], 1)).toEqual([800, 900]);
    expect(extentInBox(ramp, [-100, 800, 100], [500, 900, 900], 0)).toBeNull();
  });

  it("over a stretch left to a stair the top rail runs on, broken only where a solid takes its own room", () => {
    const sq: Pt[] = [
      [0, 0],
      [2_000_000, 0],
      [2_000_000, 2_000_000],
      [0, 2_000_000],
    ];
    const H = BALCONY_RAIL_HEIGHT_MM;
    const [top, lower] = BALCONY_RAIL_PROFILE.rails as [
      readonly [number, number, number],
      readonly [number, number, number],
    ];
    const c = (BALCONY_RAIL_PROFILE.post / 2) * MM;
    // Edge 0 alone, a stair across 600…1400 mm of it; its top rail's room taken over 900…1100 mm,
    // or not at all.
    const build = (topTaken: boolean) =>
      voidRailPieces(sq, [0], BALCONY_RAIL_PROFILE, H, (band) => {
        if (band.edge !== 0) return [];
        if (!band.top) {
          expect(band.height).toEqual([0, H]);
          return [[600_000, 1_400_000]];
        }
        expect(band.height).toEqual([top[1], top[2]]);
        expect(band.inward).toEqual([c - (top[0] * MM) / 2, c + (top[0] * MM) / 2]);
        return topTaken ? [[900_000, 1_100_000]] : [];
      });
    const along = (p: { poly: { outer: readonly Pt[] } }) => {
      const xs = p.poly.outer.map((q) => q[0]);
      return [Math.min(...xs), Math.max(...xs)] as [number, number];
    };
    const kept = build(false);
    const tops = kept.filter((p) => p.z[0] === top[1] && p.z[1] === top[2]);
    // One top rail, the whole run (half a post in from each unrailed neighbour's corner).
    expect(tops.map(along)).toEqual([[c, 2_000_000 - c]]);
    // The lower rail, the posts and the balusters stand only in the pieces the stair leaves.
    for (const p of kept.filter((q) => !(q.z[0] === top[1] && q.z[1] === top[2]))) {
      const [x0, x1] = along(p);
      expect(x1 <= 600_000 || x0 >= 1_400_000, `${x0}…${x1} ${p.z}`).toBe(true);
    }
    expect(kept.filter((p) => p.z[0] === lower[1]).map(along)).toEqual([
      [c, 600_000 - c],
      [1_400_000 + c, 2_000_000 - c],
    ]);
    const broken = build(true);
    expect(broken.filter((p) => p.z[0] === top[1] && p.z[1] === top[2]).map(along)).toEqual([
      [c, 900_000],
      [1_100_000, 2_000_000 - c],
    ]);
    // Only the top rail differs.
    expect(broken.filter((p) => p.z[0] !== top[1])).toEqual(kept.filter((p) => p.z[0] !== top[1]));
  });

  it("no void railing stands in a stair's solids, across the corpus; each stretch left to a stair is ledgered", () => {
    let trims = 0;
    for (const [name, src] of RAILED) {
      const { mesh } = built(name, src);
      const stairs = mesh.nodes.filter((n) => n.kind === "stair").flatMap((n) => n.shells);
      for (const n of mesh.nodes.filter((x) => x.kind === "fence" && x.extras.style === "void")) {
        for (const piece of n.shells) {
          // Every piece of the railing is an upright box (a run along a horizontal or vertical edge).
          const at = (k: number) => piece.positions.filter((_, i) => i % 3 === k);
          const lo: [number, number, number] = [
            Math.min(...at(0)) + 500,
            Math.min(...at(1)) + 500,
            Math.min(...at(2)) + 500,
          ];
          const hi: [number, number, number] = [
            Math.max(...at(0)) - 500,
            Math.max(...at(1)) - 500,
            Math.max(...at(2)) - 500,
          ];
          for (const s of stairs) expect(extentInBox(s, lo, hi, 0), `${name} ${n.key}`).toBeNull();
        }
      }
      trims += mesh.assumptions.filter((a) => a.rule === "void-rail-trimmed-at-stair").length;
    }
    expect(trims).toBeGreaterThanOrEqual(5);
  }, 30_000);

  it("every railed edge has its top rail end to end, across the corpus (none is broken by a stair)", () => {
    const c = (BALCONY_RAIL_PROFILE.post / 2) * MM;
    const reach = (BALCONY_RAIL_PROFILE.rails[0]?.[1] ?? 0) * MM;
    let edgesSeen = 0;
    for (const [name, src] of RAILED) {
      const { scene, mesh } = built(name, src);
      for (const lv of scene.levels)
        for (const v of lv.voidRails ?? []) {
          const rail = mesh.nodes.find((n) => n.key === `L${lv.level}/fence:${v.id}:rail`) as MeshNode;
          const foot = lv.elevation + FLOOR_FINISH_MM * MM;
          const boxes = rail.shells.map((s) => {
            const at = (k: number) => s.positions.filter((_, i) => i % 3 === k);
            return {
              x: [Math.min(...at(0)), Math.max(...at(0))] as [number, number],
              y: Math.max(...at(1)),
              z: [Math.min(...at(2)), Math.max(...at(2))] as [number, number],
            };
          });
          for (const k of v.edges) {
            edgesSeen++;
            const a = v.ring[k] as Pt;
            const b = v.ring[(k + 1) % v.ring.length] as Pt;
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const ax = a[1] === b[1] ? "x" : "z";
            const dir = ax === "x" ? Math.sign(b[0] - a[0]) : Math.sign(b[1] - a[1]);
            const line = ax === "x" ? a[1] : a[0];
            // What reaches the top rail's height within two posts of the edge, as stretches along it.
            const cover = boxes
              .filter((q) => q.y >= foot + reach)
              .filter((q) => {
                const across = ax === "x" ? q.z : q.x;
                return across[1] >= line - 2 * c && across[0] <= line + 2 * c;
              })
              .map((q) => {
                const s = (ax === "x" ? q.x : q.z).map((t) => (t - (ax === "x" ? a[0] : a[1])) * dir);
                return [Math.min(...s), Math.max(...s)] as [number, number];
              })
              .sort((p, q) => p[0] - q[0]);
            let at = c;
            for (const [s0, s1] of cover) {
              if (s0 > at) break;
              at = Math.max(at, s1);
            }
            expect(
              at,
              `${name} ${v.id} edge ${k}: top rail stops at ${at / MM} mm of ${len / MM}`,
            ).toBeGreaterThanOrEqual(len - c);
          }
        }
    }
    expect(edgesSeen).toBeGreaterThanOrEqual(15);
  }, 60_000);

  it("stands a post within half a post of every post tick the core draws on a railed void edge, across the corpus", () => {
    expect(RAILED.length).toBeGreaterThanOrEqual(4);
    type P = readonly [number, number];
    const half = BALCONY_RAIL_PROFILE.post / 2;
    let edgesSeen = 0;
    for (const [name, src] of RAILED) {
      const c = compile(src, { world: worldOf(name) });
      const { scene, mesh } = built(name, src);
      expect(validateScene3D(scene), name).toEqual([]);
      scene.levels.forEach((lv, i) => {
        const drawn = c.pages?.[i]?.scene ?? c.scene;
        const ink = (drawn?.nodes ?? []).flatMap((nd) =>
          nd.layerName === "A-FLOR-HRAL" && nd.prim.t === "line"
            ? [[[nd.prim.a.x, nd.prim.a.y] as P, [nd.prim.b.x, nd.prim.b.y] as P] as const]
            : [],
        );
        for (const v of lv.voidRails ?? []) {
          const rail = mesh.nodes.find((n) => n.key === `L${lv.level}/fence:${v.id}:rail`) as MeshNode;
          expect(rail, `${name} ${v.id}`).toBeDefined();
          const foot = lv.elevation + FLOOR_FINISH_MM * MM;
          const centres = rail.shells
            .filter((s) => {
              const h = s.positions.filter((_, k) => k % 3 === 1);
              return Math.min(...h) === foot && Math.max(...h) === foot + BALCONY_RAIL_HEIGHT_MM * MM;
            })
            .map((s) => {
              const px = s.positions.filter((_, k) => k % 3 === 0);
              const pz = s.positions.filter((_, k) => k % 3 === 2);
              return [(Math.min(...px) + Math.max(...px)) / 2000, (Math.min(...pz) + Math.max(...pz)) / 2000] as P;
            });
          const ring = v.ring.map(([x, y]) => [x / MM, y / MM] as P);
          // The narrowest piece of the hole bounds the core's railing depth (a quarter of it).
          const narrowest = Math.min(
            ...lv.voids.filter((b) => b.source.id === v.id).flatMap((b) => [b.size.w / MM, b.size.h / MM]),
          );
          let area2 = 0;
          ring.forEach((p, k) => {
            const q = ring[(k + 1) % ring.length] as P;
            area2 += p[0] * q[1] - q[0] * p[1];
          });
          for (const k of v.edges) {
            edgesSeen++;
            const a = ring[k] as P;
            const b = ring[(k + 1) % ring.length] as P;
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            const u: P = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
            // The outward normal from the ring's winding; the hole is against it.
            const n: P = area2 > 0 ? [u[1], -u[0]] : [-u[1], u[0]];
            const along = (p: P): number => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
            const inward = (p: P): number => -((p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1]);
            // A post tick (`railRun`): a line from a point on the edge straight into the hole, no
            // longer than the railing's depth (a neighbouring edge's lines run a whole edge).
            const ticks = ink
              .filter(([p, q]) => {
                const t = along(p);
                const d = inward(q) - inward(p);
                return (
                  Math.abs(inward(p)) < 1e-6 &&
                  t > -1e-6 &&
                  t < len + 1e-6 &&
                  Math.abs(along(q) - t) < 1e-6 &&
                  d > 0 &&
                  d <= narrowest / 4 + 1e-6
                );
              })
              .map(([p]) => along(p))
              .sort((p, q) => p - q);
            const posts = centres
              .filter((p) => Math.abs(inward(p) - half) < 0.01)
              .map(along)
              .filter((t) => t > -half - 0.01 && t < len + half + 0.01)
              .sort((p, q) => p - q);
            const where = `${name} L${lv.level} ${v.id} edge ${k}`;
            expect(ticks.length, where).toBeGreaterThanOrEqual(3);
            // A stretch left to a stair's balustrade (ledgered) stands no post; a tick in it, or within
            // the post that ends the railing beside it, has none.
            const left = mesh.assumptions
              .filter(
                (a) => a.rule === "void-rail-trimmed-at-stair" && a.id === v.id && a.field === `rail_trimmed(${k})`,
              )
              .map((a) => a.value as { from_mm: number; to_mm: number });
            for (const p of posts)
              expect(
                left.some((g) => p > g.from_mm - half + 1e-3 && p < g.to_mm + half - 1e-3),
                `${where} post ${p}`,
              ).toBe(false);
            const free = ticks.filter((t) => !left.some((g) => t > g.from_mm - 3 * half && t < g.to_mm + 3 * half));
            if (left.length === 0) expect(posts.length, where).toBe(ticks.length);
            for (const t of free)
              expect(Math.min(...posts.map((p) => Math.abs(p - t))), `${where} tick at ${t}`).toBeLessThanOrEqual(
                half + 1e-3,
              );
          }
        }
      });
    }
    expect(edgesSeen).toBeGreaterThanOrEqual(15);
  }, 30_000);

  it("every railed plan's Scene3D passes the JSON Schema, which refuses a fractional edge or an unknown key", () => {
    const schema = JSON.parse(readFileSync(new URL("../src/scene3d/scene3d.schema.json", import.meta.url), "utf8"));
    const valid = new Ajv2020({ allErrors: true, strict: true }).compile(schema);
    for (const [name, src] of RAILED) {
      const sc = JSON.parse(JSON.stringify(built(name, src).scene));
      expect(valid(sc) ? [] : valid.errors, name).toEqual([]);
      const lv = sc.levels.find((l: { voidRails?: unknown[] }) => l.voidRails);
      const float = structuredClone(lv);
      float.voidRails[0].edges = [1.5];
      const extra = structuredClone(lv);
      extra.voidRails[0].colour = "red";
      for (const bad of [float, extra]) expect(valid({ ...sc, levels: [bad] }), name).toBe(false);
    }
  }, 60_000);

  it("the validator refuses a railed edge its ring does not have, or one named twice", () => {
    const { scene } = built(RIVERSIDE, EXAMPLE_FILES[RIVERSIDE] as string);
    const plant = (edges: number[]) => {
      const s = structuredClone(scene);
      (s.levels[1]?.voidRails?.[0] as { edges: number[] }).edges = edges;
      return validateScene3D(s);
    };
    expect(plant([1, 2, 3])).toEqual([]);
    expect(plant([1, 6]).map((x) => x.path)).toEqual(["/levels/1/voidRails/0/edges/1"]);
    expect(plant([2, 2]).map((x) => x.path)).toEqual(["/levels/1/voidRails/0/edges/1"]);
    expect(plant([]).length).toBeGreaterThan(0);
    expect(plant([1.5]).length).toBeGreaterThan(0);
  });
});
