/**
 * The walls' ground facts (BW15.3, issue #1106): `describe().heights.walls[]` gains `ground_at`,
 * `ground_max`, `embedment` and `ground_omitted` on a plan whose site writes a `terrain`, and
 * `W_TERRAIN_MISSES_PLAN` when no wall stands on it. Design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.3, § 4 and § 6.
 *
 * The acceptance case is the design's § 6 garage on the issue's survey
 * (`test/terrain-fixtures/slope-1106.arch`): its four heights are the design's, and the two the design
 * works by hand are worked here again from its triangles, in BigInt, independently of `src/`. Then the
 * design's other cases (the ridge, the wall off the survey, the survey in metres), the rounding, the
 * storeys' embedment, curved edges, the charge (before anything is allocated, and a worst case that
 * ends in `E_STEP_LIMIT`), and the `--select`/`--level` reads. Law 2 (nothing drawn or linted) and
 * law 4 (order changes nothing) for the sample are in `test/terrain.test.ts`; the step count in
 * `test/step-budget.test.ts`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import type { SiteTerrain, TerrainTri } from "../src/ast.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteBlock } from "../src/site-block.js";
import { PARALLEL_SIN } from "../src/opening-junctions.js";
import { alongside, GROUND_TEST_STEPS, interiorWalls, wallGrounds } from "../src/terrain.js";
import { runArch } from "./helpers/cli.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const SAMPLE = readFileSync(join(ROOT, "test/terrain-fixtures/slope-1106.arch"), "utf8");

type Row = {
  id: string;
  height: number;
  ground_at?: number[];
  ground_max?: number;
  embedment?: number;
  ground_omitted?: string;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const heightsOf = (src: string): any => (describe(src) as any).heights;
const rowsOf = (src: string): Row[] => heightsOf(src).walls;
const rowOf = (src: string, id: string): Row => rowsOf(src).find((r) => r.id === id)!;
const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const terrainOf = (src: string): SiteTerrain => siteBlock(parse(src, BUILTIN_REGISTRY).plan!)!.terrain!;

/** A single-storey plan: a site with the given `tri` lines, then `body`. */
const sited = (tris: string[], body: string): string =>
  `plan "P" {\n  units mm\n  site {\n    terrain {\n${tris.map((t) => `      tri ${t}`).join("\n")}\n    }\n  }\n${body}\n}\n`;

/** Design § 6's hand check, in BigInt from the triangle as § 6 prints it: the weights s_a, s_b, s_c,
 *  and the height n / d rounded half-to-even to 0.001 mm. */
const handCheck = (p: [number, number], tri: [number, number, number][]) => {
  const [a, b, c] = tri.map(([x, y, z]) => [BigInt(x), BigInt(y), BigInt(z)] as const);
  const [px, py] = [BigInt(p[0]), BigInt(p[1])];
  const s = (u: readonly bigint[], v: readonly bigint[]) =>
    (v[0]! - u[0]!) * (py - u[1]!) - (v[1]! - u[1]!) * (px - u[0]!);
  const w = [s(b!, c!), s(c!, a!), s(a!, b!)];
  const n = w[0]! * a![2]! + w[1]! * b![2]! + w[2]! * c![2]!;
  const d = w[0]! + w[1]! + w[2]!;
  const q = (n * 1000n) / d;
  const r = n * 1000n - q * d;
  const rounded = 2n * r > d || (2n * r === d && q % 2n !== 0n) ? q + 1n : q;
  return { weights: w, n, d, mm: Number(rounded) / 1000 };
};

suite("the #1106 garage (design § 6)", () => {
  it("raises nothing, and reports the design's four heights, its maximum and its embedment", () => {
    expect(diagnosticsOf(SAMPLE)).toEqual([]);
    const h = heightsOf(SAMPLE);
    expect([h.datum_absolute, h.datum_system, h.elevation]).toEqual([680960, "DHHN2016", 0]);
    expect(rowOf(SAMPLE, "w")).toEqual({
      id: "w",
      height: 3000,
      ground_at: [1036.398, 5455.323, 5361.187, 786.353],
      ground_max: 5455.323,
      embedment: 5455.323,
    });
    // The marker is its own key (BW15.4), not a key of the wall's row.
    expect((describe(SAMPLE) as { retaining?: unknown }).retaining).toEqual([{ id: "w", side: "right" }]);
  });

  it("the two corners the design works by hand come out of its triangles, in BigInt, as reported", () => {
    const sw = handCheck(
      [32000, 8000],
      [
        [31264, 8390, 592],
        [33805, 6899, 2123],
        [33576, 10269, 2058],
      ],
    );
    expect(sw.weights).toEqual([5830721n, 2284624n, 106386n]);
    expect([sw.n, sw.d]).toEqual([8520985972n, 8221731n]);
    const se = handCheck(
      [38000, 8000],
      [
        [37530, 4395, 5002],
        [40243, 6664, 7076],
        [37904, 8776, 5407],
      ],
    );
    expect(se.weights).toEqual([1612312n, 710800n, 8713935n]);
    expect([se.n, se.d]).toEqual([60210651969n, 11037047n]);
    // Those triangles are faces of the survey as written (corners in any order).
    const faces = new Set(
      terrainOf(SAMPLE).tris.map((t) =>
        t.pts
          .map((p) => `${p.x},${p.y},${p.z}`)
          .sort()
          .join(" "),
      ),
    );
    expect(faces.has(["31264,8390,592", "33805,6899,2123", "33576,10269,2058"].sort().join(" "))).toBe(true);
    expect(faces.has(["37530,4395,5002", "40243,6664,7076", "37904,8776,5407"].sort().join(" "))).toBe(true);
    expect(rowOf(SAMPLE, "w").ground_at!.slice(0, 2)).toEqual([sw.mm, se.mm]);
  });

  it("the edges cross 3, 2 and 4 of the survey's edges, every crossing lower than the south-east corner", () => {
    // Read independently of `src/`: each distinct face edge the wall's edge crosses properly, and the
    // ground there, interpolated along the face edge (a double is close enough to compare).
    const edges = new Map<string, [TerrainTri["pts"][0], TerrainTri["pts"][0]]>();
    for (const t of terrainOf(SAMPLE).tris)
      for (let k = 0; k < 3; k++) {
        const [u, v] = [t.pts[k]!, t.pts[(k + 1) % 3]!];
        const key = [u.x, u.y, v.x, v.y].join();
        if (!edges.has([v.x, v.y, u.x, u.y].join())) edges.set(key, [u, v]);
      }
    expect(edges.size).toBe(428);
    type P = { x: number; y: number };
    const cross = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const wall = [
      { x: 32000, y: 8000 },
      { x: 38000, y: 8000 },
      { x: 38000, y: 2000 },
      { x: 32000, y: 2000 },
    ];
    const crossings = [0, 1, 2].map((k) => {
      const [p, q] = [wall[k]!, wall[k + 1]!];
      const zs: number[] = [];
      for (const [u, v] of edges.values()) {
        const [d1, d2, d3, d4] = [cross(p, q, u), cross(p, q, v), cross(u, v, p), cross(u, v, q)];
        if (d1 * d2 < 0 && d3 * d4 < 0) zs.push(u.z + (d1 / (d1 - d2)) * (v.z - u.z));
        // No face corner lies on the wall's edge, so the proper crossings are all of them.
        expect(
          d1 === 0 &&
            Math.min(p.x, q.x) <= u.x &&
            u.x <= Math.max(p.x, q.x) &&
            Math.min(p.y, q.y) <= u.y &&
            u.y <= Math.max(p.y, q.y),
        ).toBe(false);
      }
      return zs;
    });
    expect(crossings.map((zs) => zs.length)).toEqual([3, 2, 4]);
    expect(Math.max(...crossings.flat())).toBeLessThan(5455.323);
    // The west wall `f` runs the garage's door side, from the north-west corner to the south-west
    // one: its ends are the garage wall's, and no crossing on it is higher than its higher end.
    const f = rowOf(SAMPLE, "f");
    expect(f.ground_at).toEqual([786.353, 1036.398]);
    const fz: number[] = [];
    for (const [u, v] of edges.values()) {
      const [p, q] = [wall[3]!, wall[0]!];
      const [d1, d2, d3, d4] = [cross(p, q, u), cross(p, q, v), cross(u, v, p), cross(u, v, q)];
      if (d1 * d2 < 0 && d3 * d4 < 0) fz.push(u.z + (d1 / (d1 - d2)) * (v.z - u.z));
    }
    expect(fz.length).toBeGreaterThan(0);
    expect(Math.max(...fz)).toBeLessThan(1036.398);
    expect([f.ground_max, f.embedment]).toEqual([1036.398, 1036.398]);
  });

  it("a wall ending in the survey's notch (22000, 11000) is `outside-terrain`, and says nothing else", () => {
    const src = SAMPLE.replace(
      "  wall id=f",
      "  wall id=o exterior thickness 200 { (22000, 11000) (24000, 11000) }\n  wall id=f",
    );
    expect(diagnosticsOf(src)).toEqual([]);
    expect(rowOf(src, "o")).toEqual({ id: "o", height: 3000, ground_omitted: "outside-terrain" });
    // The notch's point itself is off the survey, a garage corner on it (anti-vacuity): one point each.
    const touches = (x: number, y: number) =>
      wallGrounds(terrainOf(SAMPLE), [{ points: [{ x, y }], closed: false }])
        .values()
        .next().value!.touches;
    expect([touches(22000, 11000), touches(32000, 8000)]).toEqual([false, true]);
  });

  it("the survey in metres misses the plan: `W_TERRAIN_MISSES_PLAN` on the block, and no wall has a ground", () => {
    // The design's case is the same 271 faces not multiplied by 1000; those are decimals, which a
    // terrain refuses (`E_TERRAIN_POINT`, BW15.2), so the survey here is the garage's square in metres.
    const src = SAMPLE.replace(
      /terrain \{[^}]*\}/,
      "terrain {\n      tri (32, 2, 0) (38, 2, 0) (38, 8, 0)\n      tri (32, 2, 0) (38, 8, 0) (32, 8, 0)\n    }",
    );
    const ds = diagnosticsOf(src);
    expect(ds.map((d) => [d.code, d.severity])).toEqual([["W_TERRAIN_MISSES_PLAN", "warning"]]);
    expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end).startsWith("terrain {")).toBe(true);
    expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end).endsWith("}")).toBe(true);
    expect(rowsOf(src).map((r) => r.ground_omitted)).toEqual(["outside-terrain", "outside-terrain"]);
    // The y not turned: the survey lies under part of the garage, so the walls leave it, and that is
    // a row's `ground_omitted`, not the warning.
    const flipped = SAMPLE.replace(/\((\d+), (\d+), (-?\d+)\)/g, (_m, x, y, z) => `(${x}, ${21000 - Number(y)}, ${z})`);
    expect(diagnosticsOf(flipped)).toEqual([]);
    expect(rowsOf(flipped).map((r) => r.ground_omitted)).toEqual(["outside-terrain", "outside-terrain"]);
  });

  it("a plan that already has an error does not also warn that the terrain misses it", () => {
    // Wall a would stand on the survey but its point divides by zero; wall b is off it. The warning
    // would be the error's knock-on, so only the error is reported, on one storey or across two.
    const site = "  site {\n    terrain {\n      tri (0,0,0) (4000,0,0) (0,4000,0)\n    }\n  }\n";
    const a = (p: string) => `  wall id=a exterior thickness 100 { ${p} }`;
    const b = "  wall id=b exterior thickness 100 { (90000,100) (90200,100) }";
    const one = (p: string) => `plan "P" {\n  units mm\n${site}${a(p)}\n${b}\n}\n`;
    const two = (p: string) =>
      `plan "P" {\n  units mm\n${site}  level 1 {\n  ${a(p)}\n  }\n  level 2 {\n  ${b}\n  }\n}\n`;
    for (const plan of [one, two]) {
      expect(diagnosticsOf(plan("(1/0,100) (200,100)")).map((d) => d.code)).toEqual(["E_DIV_ZERO"]);
      // The controls: wall a off the survey too is the warning; on it, nothing.
      expect(diagnosticsOf(plan("(100000,100) (100200,100)")).map((d) => d.code)).toEqual(["W_TERRAIN_MISSES_PLAN"]);
      expect(diagnosticsOf(plan("(100,100) (200,100)"))).toEqual([]);
    }
  });

  it("a parse error that drops the wall on the survey withholds the warning too (RM9.112)", () => {
    // The missing comma is an `E_PARSE` that drops wall a before the resolver runs, so the resolver
    // sees only wall b, off the survey; the warning would be that error's knock-on. Every route that
    // reports diagnostics withholds it: `compile()`, and `resolvePlan()` under `describe`/`lint`.
    const site = "  site {\n    terrain {\n      tri (0,0,0) (4000,0,0) (0,4000,0)\n    }\n  }\n";
    const a = "  wall id=a exterior thickness 100 { (100,100) (200 100) }";
    const b = "  wall id=b exterior thickness 100 { (90000,100) (90200,100) }";
    const one = `plan "P" {\n  units mm\n${site}${a}\n${b}\n}\n`;
    const e = b.replace("id=b", "id=e");
    const two = `plan "P" {\n  units mm\n${site}  level 1 {\n  ${a}\n  ${b}\n  }\n  level 2 {\n  ${e}\n  }\n}\n`;
    for (const src of [one, two]) {
      expect(diagnosticsOf(src).map((d) => d.code)).toEqual(["E_PARSE"]);
      expect(resolvePlan(src).diagnostics.map((d) => d.code)).toEqual(["E_PARSE"]);
      // The control: with the comma, wall a stands on the survey and nothing is reported.
      expect(diagnosticsOf(src.replace("(200 100)", "(200,100)"))).toEqual([]);
    }
  });

  it("an import error withholds the warning too, and an error only compile() adds does not (RM9.124 (1))", () => {
    const site = "  site {\n    terrain {\n      tri (0,0,0) (4000,0,0) (0,4000,0)\n    }\n  }\n";
    const b = "  wall id=b exterior thickness 100 { (90000,100) (90200,100) }";
    const src = `plan "P" {\n  units mm\n${site}${b}\n}\n`;
    // An import that cannot be read may have brought the wall that stands on the survey.
    const imp = src.replace("  units mm\n", '  units mm\n  import "m.arch": s1\n');
    expect(diagnosticsOf(imp).map((d) => d.code)).toEqual(["E_IMPORT_NOT_FOUND"]);
    expect(resolvePlan(imp).diagnostics.map((d) => d.code)).toEqual(["E_IMPORT_NOT_FOUND"]);
    // The pen from the compile options is `compile()`'s own error: it drops no wall, so the warning,
    // which `resolvePlan()` (blind to it) reports as well, stays.
    const own = compile(src, { noCache: true, theme: { lineWeight: 1e12 } }).diagnostics.map((d) => d.code);
    expect(own).toEqual(["W_TERRAIN_MISSES_PLAN", "E_OUT_OF_RANGE"]);
    expect(resolvePlan(src).diagnostics.map((d) => d.code)).toEqual(["W_TERRAIN_MISSES_PLAN"]);
  });
});

suite("the ridge, the rounding and the gate", () => {
  const RIDGE = ["(0,0,1000) (4000,0,1000) (2000,2000,0)", "(0,0,1000) (4000,0,1000) (2000,-2000,0)"];

  it("a wall across a ridge: both ends at 500, the maximum 1000 on the ridge between them (design § 6)", () => {
    const src = sited(RIDGE, "  wall id=r exterior thickness 200 { (2000,-1000) (2000,1000) }");
    expect(diagnosticsOf(src)).toEqual([]);
    expect(rowOf(src, "r")).toEqual({
      id: "r",
      height: 3000,
      ground_at: [500, 500],
      ground_max: 1000,
      embedment: 1000,
    });
  });

  it("heights round half to even at 0.001 mm, in exact arithmetic, and never print -0", () => {
    // z = x / 8000 and z = -x / 8000: at x = 4, 12, 20 the exact heights are ±0.0005, ±0.0015, ±0.0025.
    const at = (z: number) => {
      const src = sited(
        [`(0,0,0) (8000,0,${z}) (0,8000,0)`],
        "  wall id=t exterior thickness 100 { (4,100) (12,100) (20,100) }",
      );
      return rowOf(src, "t");
    };
    expect(at(1).ground_at).toEqual([0, 0.002, 0.002]);
    expect(at(-1).ground_at).toEqual([0, -0.002, -0.002]);
    expect(Object.is(at(-1).ground_at![0], -0)).toBe(false);
    expect(JSON.stringify(at(-1))).toContain('"ground_at":[0,-0.002,-0.002]');
    // A point that is no whole mm is read exactly as the double it is: 1000.25 on z = 0.4·x + 0.2·y.
    const plane = ["(0,0,0) (10000,0,4000) (10000,10000,6000)", "(0,0,0) (10000,10000,6000) (0,10000,2000)"];
    const src = sited(plane, "  wall id=q exterior thickness 100 { (1000.25,5000) (7000.5,3000.125) }");
    expect(rowOf(src, "q").ground_at).toEqual([1400.1, 3400.225]);
  });

  it("the terrain alone opens the `heights` block; a plan with no wall reports no `W_TERRAIN_MISSES_PLAN`", () => {
    const src = sited(RIDGE, '  room id=a at (0,0) size 3000x3000 label "Yard" uses hall');
    expect(diagnosticsOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual({ storey_height: 3000, elevation: 0, walls: [] });
  });

  it("a refused or defective terrain is read by nothing: no ground key, no `W_TERRAIN_MISSES_PLAN`", () => {
    const wall = "  wall id=m exterior thickness 200 { (90000,90000) (91000,90000) }";
    const refused = sited([...RIDGE, "(0,0,1.5) (1,0,0) (0,1,0)"], wall);
    expect(diagnosticsOf(refused).map((d) => d.code)).toEqual(["E_TERRAIN_POINT"]);
    const overlapping = sited([...RIDGE, "(100,100,0) (3000,100,0) (100,1000,0)"], wall);
    expect(diagnosticsOf(overlapping).map((d) => d.code)).toEqual(["E_TERRAIN_OVERLAP"]);
    // A plan with an error describes no `heights` at all; nothing anywhere carries a ground key.
    for (const src of [refused, overlapping]) expect(JSON.stringify(describe(src))).not.toMatch(/ground_|embedment/);
    // Control: the sound terrain, with the same wall off it, does warn.
    expect(diagnosticsOf(sited(RIDGE, wall)).map((d) => d.code)).toEqual(["W_TERRAIN_MISSES_PLAN"]);
  });

  it("a closed wall that writes its first point again at its start or end, once or more, reports it once (RM9.112, RM9.124 (1))", () => {
    // On z = 0.4·x + 0.2·y the four corners stand at 600, 1400, 1600 and 800.
    const plane = ["(0,0,0) (10000,0,4000) (10000,10000,6000)", "(0,0,0) (10000,10000,6000) (0,10000,2000)"];
    const ring = "(1000,1000) (3000,1000) (3000,2000) (1000,2000)";
    for (const [lead, copies] of [
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
      [1, 0],
      [2, 0],
      [1, 2],
    ] as const) {
      const first = "(1000,1000) ";
      const src = sited(
        plane,
        `  wall id=c exterior thickness 200 { ${first.repeat(lead)}${ring}${" (1000,1000)".repeat(copies)} close }`,
      );
      expect(diagnosticsOf(src)).toEqual([]);
      expect(rowOf(src, "c")).toEqual({
        id: "c",
        height: 3000,
        ground_at: [600, 1400, 1600, 800],
        ground_max: 1600,
        embedment: 1600,
      });
    }
  });

  it("a demolished wall is reported as drawn, with its ground", () => {
    const src = sited(RIDGE, "  wall id=x exterior thickness 200 status demolish { (2000,-1000) (2000,1000) }");
    expect(rowOf(src, "x")).toMatchObject({ ground_at: [500, 500], ground_max: 1000 });
  });
});

suite("storeys, curved edges and the narrowed reads", () => {
  const PLANE = ["(0,0,0) (10000,0,4000) (10000,10000,6000)", "(0,0,0) (10000,10000,6000) (0,10000,2000)"];
  const TWO = (datum: string) => `plan "Two" {
  units mm
${datum}  site {
    street south
    terrain {
${PLANE.map((t) => `      tri ${t}`).join("\n")}
    }
  }
  level 1 {
    wall id=a exterior thickness 200 { (1000,1000) (9000,1000) (9000,9000) (1000,9000) close }
    room id=r at (1000,1000) size 8000x8000 label "Hall" uses hall
  }
  level 2 {
    wall id=b exterior thickness 200 { (1000,1000) (9000,1000) (9000,9000) (1000,9000) close }
    wall id=c exterior thickness 200 { (1000,1000) arc (9000,1000) radius 5000 cw }
    wall id=d exterior thickness 200 { (1000,1000) arc (9000,1000) radius 5000 }
    wall id=o exterior thickness 200 { (9000,9000) (12000,9000) }
    room id=s at (1000,1000) size 8000x8000 label "Hall" uses hall
  }
}
`;

  it("each storey's embedment is measured from its own elevation, the datum storey's included", () => {
    // z = 0.4·x + 0.2·y: the ring's corners 600, 3800, 5400, 2200 (a closed wall's first point once).
    const plain = (describe(TWO("")) as { levels: { heights: { elevation: number; walls: Row[] } }[] }).levels;
    expect(diagnosticsOf(TWO(""))).toEqual([]);
    expect(plain.map((l) => [l.heights.elevation, l.heights.walls[0]])).toEqual([
      [0, { id: "a", height: 3000, ground_at: [600, 3800, 5400, 2200], ground_max: 5400, embedment: 5400 }],
      [3000, { id: "b", height: 3000, ground_at: [600, 3800, 5400, 2200], ground_max: 5400, embedment: 2400 }],
    ]);
    const datum = (describe(TWO("  datum level 2\n")) as { levels: { heights: { elevation: number; walls: Row[] } }[] })
      .levels;
    expect(datum.map((l) => [l.heights.elevation, l.heights.walls[0]!.embedment])).toEqual([
      [-3000, 8400],
      [0, 5400],
    ]);
    // An upper storey above the ground: the embedment stops at 0.
    const high = TWO("").replace("level 1 {", "level 1 height 6000 {");
    expect((describe(high) as { levels: { heights: { walls: Row[] } }[] }).levels[1]!.heights.walls[0]!.embedment).toBe(
      0,
    );
  });

  it("a curved edge reports its points' ground and `arc`; one that bulges off the survey is `outside-terrain`", () => {
    const walls = (describe(TWO("")) as { levels: { heights: { walls: Row[] } }[] }).levels[1]!.heights.walls;
    // The default bulges down the page, to y = 3000, on the survey; `cw` bulges up, to y = -1000, off it,
    // though both its ends are on it.
    expect(walls.find((w) => w.id === "d")).toEqual({
      id: "d",
      height: 3000,
      ground_at: [600, 3800],
      ground_omitted: "arc",
    });
    expect(walls.find((w) => w.id === "c")).toEqual({ id: "c", height: 3000, ground_omitted: "outside-terrain" });
    expect(walls.find((w) => w.id === "o")).toEqual({ id: "o", height: 3000, ground_omitted: "outside-terrain" });
  });

  it("a closed wall that writes its first point again reports that point once", () => {
    // z = 0.4·x + 0.2·y: (1000,5000) is 1400, (9000,5000) 4600; (1000,1000) 600, (9000,1000) 3800,
    // (9000,9000) 5400. Both rings repeat their first point before `close`.
    const src = sited(
      PLANE,
      [
        "  wall id=k exterior thickness 200 { (1000,5000) arc (9000,5000) radius 4000 arc (1000,5000) radius 4000 close }",
        "  wall id=q exterior thickness 200 { (1000,1000) (9000,1000) (9000,9000) (1000,1000) close }",
      ].join("\n"),
    );
    expect(diagnosticsOf(src).map((d) => d.code)).toEqual([]);
    expect(rowOf(src, "k")).toEqual({ id: "k", height: 3000, ground_at: [1400, 4600], ground_omitted: "arc" });
    expect(rowOf(src, "q")).toMatchObject({ ground_at: [600, 3800, 5400], ground_max: 5400 });
  });

  it("`describe --json --select heights --level 2` reads that storey's ground facts", async () => {
    const run = await runArch(["describe", "-", "--json", "--select", "heights", "--level", "2"], { input: TWO("") });
    expect(run.status).toBe(0);
    const out = JSON.parse(run.stdout) as { heights: { elevation: number; walls: Row[] } };
    expect(out.heights.elevation).toBe(3000);
    expect(out.heights.walls.map((w) => [w.id, w.embedment ?? w.ground_omitted])).toEqual([
      ["b", 2400],
      ["c", "outside-terrain"],
      ["d", "arc"],
      ["o", "outside-terrain"],
    ]);
  });

  it("nothing is drawn or linted: SVG pages and lint() equal the plan without its terrain", () => {
    const src = TWO("");
    const t = terrainOf(src);
    const without =
      src.slice(0, t.span.start) + src.slice(t.span.start, t.span.end).replace(/[^\n]/g, " ") + src.slice(t.span.end);
    // Every storey's page; the `--view iso` drawing is one SVG of the building.
    const pages = (s: string, view?: "iso") => {
      const o = compile(s, { noCache: true, ...(view ? { view } : {}) });
      return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
    };
    // The site keeps its `street`, so the blanked source still declares a site and compiles.
    expect(diagnosticsOf(without)).toEqual([]);
    expect(pages(src)).toHaveLength(2);
    expect(pages(src)).toEqual(pages(without));
    expect(pages(src, "iso")).toEqual(pages(without, "iso"));
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(without)));
  });
});

suite('interior walls report `ground_omitted: "interior"` (RM9.125, #1106)', () => {
  // One face of ground under the whole building, 1000 mm above ±0, so every wall on it has facts.
  const FLAT = [
    "(-10000,-10000,1000) (20000,-10000,1000) (20000,20000,1000)",
    "(-10000,-10000,1000) (20000,20000,1000) (-10000,20000,1000)",
  ];
  const FACTS = {
    height: 3000,
    ground_at: [1000, 1000],
    ground_max: 1000,
    embedment: 1000,
  };
  /** The shell, then `walls`, then three rooms drawn to the wall CENTRELINES: a and b west of
   *  x = 4000, split at y = 3000, c east of it. */
  const centreline = (walls: string): string =>
    sited(
      FLAT,
      [
        "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
        walls,
        '  room id=a at (0,0) size 4000x3000 label "A" uses storage',
        '  room id=b at (0,3000) size 4000x3000 label "B" uses storage',
        '  room id=c at (4000,0) size 4000x6000 label "C" uses storage',
      ].join("\n"),
    );

  it("a partition between rooms says only `interior`; the shell and a `retaining` partition keep their facts", () => {
    const src = centreline(
      [
        "  wall id=part interior thickness 100 { (4000,0) (4000,6000) }",
        "  wall id=half interior thickness 100 { (0,3000) (4000,3000) }",
        "  wall id=ret interior thickness 100 retaining left { (6000,0) (6000,6000) }",
      ].join("\n"),
    );
    expect(diagnosticsOf(src)).toEqual([]);
    expect(rowsOf(src)).toEqual([
      { id: "shell", ...FACTS, ground_at: [1000, 1000, 1000, 1000] },
      { id: "part", height: 3000, ground_omitted: "interior" },
      { id: "half", height: 3000, ground_omitted: "interior" },
      { id: "ret", ...FACTS },
    ]);
  });

  it("a wall partly on the outline, or partly out of the building, is not interior", () => {
    // The shell is open along the south side, y = 6000; `ell` closes its west half.
    const src = centreline(
      [
        // Runs on from the rooms' corner 3 m out of the building, its middle on the rooms' edge.
        "  wall id=out interior thickness 100 { (4000,3000) (4000,9000) }",
        // Its first edge between rooms, its second on the building's outline.
        "  wall id=ell interior thickness 100 { (4000,3000) (4000,6000) (0,6000) }",
        // Control: the same first edge alone is interior.
        "  wall id=in interior thickness 100 { (4000,3000) (4000,6000) }",
      ].join("\n"),
    ).replace("{ (0,0) (8000,0) (8000,6000) (0,6000) close }", "{ (0,6000) (0,0) (8000,0) (8000,6000) }");
    expect(rowsOf(src).map((r) => [r.id, r.ground_omitted ?? r.embedment])).toEqual([
      ["shell", 1000],
      ["out", 1000],
      ["ell", 1000],
      ["in", "interior"],
    ]);
    // Drawn over the closed shell's south side instead, `ell`'s second edge has only the shell's body
    // beyond it, and that body is parallel to it: the building's edge, not a room, so `ell` is still not
    // interior. (Was `interior` until review round 1 of RM9.125 counted only non-parallel bodies.)
    const over = centreline("  wall id=ell interior thickness 100 { (4000,3000) (4000,6000) (0,6000) }");
    expect(rowOf(over, "ell")).toEqual({ id: "ell", ...FACTS, ground_at: [1000, 1000, 1000] });
  });

  it("a parallel or demolished body never covers: a lining, a replaced wall, an outer leaf keep their facts", () => {
    // A thin lining on the shell's south line, one room inside: beyond its outer face lies only the
    // shell's body, which runs the same way.
    const lining = sited(
      FLAT,
      [
        "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
        "  wall id=lining interior thickness 100 { (0,0) (8000,0) }",
        '  room id=a at (0,0) size 8000x6000 label "A" uses storage',
      ].join("\n"),
    );
    expect(rowsOf(lining).map((r) => [r.id, r.ground_omitted ?? r.embedment])).toEqual([
      ["shell", 1000],
      ["lining", 1000],
    ]);
    // A renovation: the old 500 mm wall demolished, a new 240 mm one on its line. Beyond `new` lie the
    // demolished body (never a cover) and the ends of `rest` (crossing it, but only at the corners).
    const replaced = sited(
      FLAT,
      [
        "  wall id=old exterior thickness 500 status demolish { (0,0) (8000,0) }",
        "  wall id=new exterior thickness 240 status new { (0,0) (8000,0) }",
        "  wall id=rest exterior thickness 300 { (8000,0) (8000,6000) (0,6000) (0,0) }",
        '  room id=a at (0,0) size 8000x6000 label "A" uses storage',
      ].join("\n"),
    );
    expect(rowOf(replaced, "new")).toEqual({ id: "new", ...FACTS });
    expect(rowOf(replaced, "old")).toEqual({ id: "old", ...FACTS });
  });

  it("a lining a hair off its shell's line, or curved round the shell's centre, runs alongside it (RM9.126 (1)(2))", () => {
    // Whole-mm points put a lining on a slanted shell 0.27 mm off the shell's line, turned by
    // sin θ ≈ 1.06 × 10⁻⁴: over the shell's 7,280 mm its line moves 0.8 mm sideways, far under the
    // lining's 100 mm, so the shell's body runs alongside it and never covers its outer probe line.
    const slanted = sited(
      FLAT,
      [
        "  wall id=shell exterior thickness 300 { (0,0) (7000,2000) (7000,8000) (0,8000) close }",
        "  wall id=lining interior thickness 100 { (1000,286) (6000,1714) }",
        '  room id=a polygon (0,0) (7000,2000) (7000,8000) (0,8000) label "A" uses storage',
      ].join("\n"),
    );
    expect(rowsOf(slanted).map((r) => [r.id, r.ground_omitted ?? r.embedment])).toEqual([
      ["shell", 1000],
      ["lining", 1000],
    ]);
    // On the square shell: a lining that rises 1 mm over 8 m keeps its facts, as one drawn exactly on
    // the shell's line does.
    const square = (lining: string): string =>
      sited(
        FLAT,
        [
          "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
          `  wall id=lining interior thickness 100 { ${lining} }`,
          '  room id=a at (0,0) size 8000x6000 label "A" uses storage',
        ].join("\n"),
      );
    for (const lining of ["(0,0) (8000,1)", "(0,0) (8000,0)"])
      expect(rowOf(square(lining), "lining")).toEqual({ id: "lining", ...FACTS });
    // A curved lining against a round shell, both centred on (4000,4000): its outer probe arc lies
    // in the shell's body, its inner one on the round room drawn to its face. The shell runs
    // alongside it, so it is not interior: a curved wall wholly on the terrain, `arc`.
    const round = (lining: string): string =>
      sited(
        FLAT,
        [
          "  wall id=shell exterior thickness 300 { (0,4000) arc (8000,4000) radius 4000 arc (0,4000) radius 4000 }",
          `  wall id=lining interior thickness 100 { ${lining} }`,
          '  room id=a circle at (4000,4000) radius 3750 label "A" uses storage',
        ].join("\n"),
      );
    for (const turn of ["", " cw"])
      expect(rowsOf(round(`(200,4000) arc (7800,4000) radius 3800${turn}`)).map((r) => r.ground_omitted)).toEqual([
        "arc",
        "arc",
      ]);
  });

  it("a body turned more than 5° from a probed edge crosses it, however short both are (RM9.126 review round 1)", () => {
    // A 200 mm stub P, 300 mm thick, a room on its north side; a 300 mm nib Q drawn square to it from
    // its south face covers P's south probe line (y = 300, x 0–200). Both are shorter than the probe
    // distance, so the drift bound alone (250 × sin 90° < 300) read Q as alongside P and P lost its
    // `interior`; the angle bound counts Q. Drawn 350 mm long it passed the drift bound too.
    const P = {
      points: [
        { x: 0, y: 0 },
        { x: 200, y: 0 },
      ],
      closed: false,
      thickness: 300,
    };
    const nib = (end: number) => ({
      points: [
        { x: 100, y: 150 },
        { x: 100, y: end },
      ],
      closed: false,
      thickness: 300,
    });
    const north = [{ at: { x: -1000, y: -2000 }, size: { w: 3000, h: 1850 } }];
    for (const end of [400, 500]) expect([...interiorWalls([P, nib(end)], north)]).toEqual([P]);
    // The rule's cases, read directly: straight edges need both bounds, curved ones both of theirs.
    const arc = (x: number, r: number) => ({
      center: { x, y: 0 },
      r,
      a: { x: x + r, y: 0 },
      b: { x, y: r },
      sweep: Math.PI / 2,
      start: 0,
    });
    const sin1 = Math.sin(Math.PI / 180);
    const cases: [string, Parameters<typeof alongside>[0], Parameters<typeof alongside>[1], number, boolean][] = [
      ["a whole-mm lining on a slanted shell", { dir: { x: 7000, y: 2000 } }, { dir: { x: 5000, y: 1428 } }, 100, true],
      ["a 1 mm rise over 8 m", { dir: { x: 8000, y: 0 } }, { dir: { x: 8000, y: 1 } }, 100, true],
      ["a short square nib", { dir: { x: 0, y: 250 } }, { dir: { x: 200, y: 0 } }, 300, false],
      [
        "two short edges 6° apart",
        { dir: { x: 200, y: 200 * Math.tan(Math.PI / 30) } },
        { dir: { x: 200, y: 0 } },
        300,
        false,
      ],
      ["a 6 m partition crossed at 1°", { dir: { x: 6000, y: 6000 * sin1 } }, { dir: { x: 6000, y: 0 } }, 100, false],
      ["a curved lining round its shell's centre", { arc: arc(0, 4000) }, { arc: arc(0, 3800) }, 100, true],
      ["two 200 mm circles 40 mm apart, which cross", { arc: arc(40, 200) }, { arc: arc(0, 200) }, 100, false],
      ["two 200 mm circles on one centre", { arc: arc(0, 200) }, { arc: arc(0, 200) }, 100, true],
      ["a straight edge and a curved one", { dir: { x: 1, y: 0 } }, { arc: arc(0, 4000) }, 100, false],
    ];
    for (const [name, c, e, dist, want] of cases) expect(alongside(c, e, dist), name).toBe(want);
    expect(PARALLEL_SIN).toBe(Math.sin((5 * Math.PI) / 180));
  });

  it("a wall bent round a corner covers its own probe lines as the same route drawn as two walls does (RM9.126 (3))", () => {
    // Rooms drawn to the faces: `p` runs north to south between a and c, then turns east between c
    // and b; `w` closes a off from b. Near the turn, the east face's line of p's first edge runs
    // through its second edge's body, and the south face's line of the second edge through the first
    // edge's body: covered, as the other wall's body covers it when the route is two walls.
    const layout = (p: string): string =>
      sited(
        FLAT,
        [
          "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
          p,
          "  wall id=w interior thickness 100 { (0,3000) (4000,3000) }",
          '  room id=a at (150,150) size 3800x2800 label "A" uses storage',
          '  room id=b at (150,3050) size 7700x2800 label "B" uses storage',
          '  room id=c at (4050,150) size 3800x2800 label "C" uses storage',
        ].join("\n"),
      );
    const bent = layout("  wall id=p interior thickness 100 { (4000,0) (4000,3000) (8000,3000) }");
    const two = layout(
      "  wall id=p interior thickness 100 { (4000,0) (4000,3000) }\n  wall id=q interior thickness 100 { (4000,3000) (8000,3000) }",
    );
    expect(diagnosticsOf(bent)).toEqual([]);
    const verdicts = (src: string) => rowsOf(src).map((r) => [r.id, r.ground_omitted ?? r.embedment]);
    expect(verdicts(two)).toEqual([
      ["shell", 1000],
      ["p", "interior"],
      ["q", "interior"],
      ["w", "interior"],
    ]);
    expect(verdicts(bent)).toEqual([
      ["shell", 1000],
      ["p", "interior"],
      ["w", "interior"],
    ]);
    // Its own edges cover only where they cross: the closed shell, whose edges meet at its corners,
    // stays exterior, and a bent wall run out of the building still is not interior.
    const out = layout("  wall id=p interior thickness 100 { (4000,0) (4000,3000) (9000,3000) }");
    expect(rowOf(out, "p")).toEqual({ id: "p", ...FACTS, ground_at: [1000, 1000, 1000] });
  });

  it("a demolished wall never covers: a partition between four rooms is interior only while the wall across it stands (RM9.126 (5))", () => {
    // Four rooms drawn to the faces; the partition's probe lines cross the cross wall's body between
    // the north and south rooms. Demolished, that body is no cover, and the lines cross a strip that
    // is neither floor nor wall.
    const four = (status: string): string =>
      sited(
        FLAT,
        [
          "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
          "  wall id=part interior thickness 100 { (4000,0) (4000,6000) }",
          `  wall id=cross interior thickness 100${status} { (0,3000) (8000,3000) }`,
          '  room id=a at (150,150) size 3800x2800 label "A" uses storage',
          '  room id=b at (150,3050) size 3800x2800 label "B" uses storage',
          '  room id=c at (4050,150) size 3800x2800 label "C" uses storage',
          '  room id=d at (4050,3050) size 3800x2800 label "D" uses storage',
        ].join("\n"),
      );
    expect(rowOf(four(""), "part")).toEqual({ id: "part", height: 3000, ground_omitted: "interior" });
    expect(rowOf(four(" status demolish"), "part")).toEqual({ id: "part", ...FACTS });
  });

  it("rooms drawn to the walls' inner faces: a wall's body between two rooms counts as inside", () => {
    // The rooms stop at the faces, so a partition's probe line crosses the shell's body at its ends
    // and the cross wall's body at its middle; both are inside the building.
    const src = sited(
      FLAT,
      [
        "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
        "  wall id=part interior thickness 100 { (4000,0) (4000,6000) }",
        "  wall id=cross interior thickness 100 { (0,3000) (4000,3000) }",
        "  wall id=bow interior thickness 100 { (5000,1000) arc (7000,1000) radius 1500 }",
        "  wall id=bulge interior thickness 100 { (6000,5000) arc (6000,7000) radius 1200 }",
        '  room id=a at (150,150) size 3800x2800 label "A" uses storage',
        '  room id=b at (150,3050) size 3800x2800 label "B" uses storage',
        '  room id=c at (4050,150) size 3800x5700 label "C" uses storage',
      ].join("\n"),
    );
    expect(diagnosticsOf(src)).toEqual([]);
    expect(rowsOf(src).map((r) => [r.id, r.ground_omitted ?? r.embedment])).toEqual([
      ["shell", 1000],
      ["part", "interior"],
      ["cross", "interior"],
      // A curved edge inside room c is interior; one that bulges out through the shell is not (its
      // ground stays `arc`).
      ["bow", "interior"],
      ["bulge", "arc"],
    ]);
    // Without the cross wall, rooms a and b leave a gap between them that is neither floor nor wall:
    // the partition's west probe line crosses it, so the partition is not interior.
    const gap = src.replace("  wall id=cross interior thickness 100 { (0,3000) (4000,3000) }\n", "");
    expect(rowOf(gap, "part")).toEqual({ id: "part", ...FACTS });
  });

  it("interior is decided by the rooms alone: off the terrain it is still `interior`, and the miss warning still reads it", () => {
    // A terrain under the west half only: the east room's partition leaves it, yet stands between rooms.
    const west = [
      "(-1000,-1000,500) (4500,-1000,500) (-1000,7000,500)",
      "(4500,-1000,500) (4500,7000,500) (-1000,7000,500)",
    ];
    const body = [
      "  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }",
      "  wall id=east interior thickness 100 { (6000,0) (6000,6000) }",
      "  wall id=mid interior thickness 100 { (4000,0) (4000,6000) }",
      '  room id=a at (0,0) size 4000x6000 label "A" uses storage',
      '  room id=c at (4000,0) size 2000x6000 label "C" uses storage',
      '  room id=d at (6000,0) size 2000x6000 label "D" uses storage',
    ].join("\n");
    const src = sited(west, body);
    expect(diagnosticsOf(src)).toEqual([]);
    expect(rowsOf(src).map((r) => [r.id, r.ground_omitted ?? r.embedment])).toEqual([
      ["shell", "outside-terrain"],
      ["east", "interior"],
      ["mid", "interior"],
    ]);
    // Only an interior wall's point, (4000,0), stands on this survey: it still counts for
    // `W_TERRAIN_MISSES_PLAN`, which asks whether any wall point lies on the terrain, so nothing is
    // warned (control: moved off it, the warning is back).
    const under = sited(["(3500,-500,0) (4500,-500,0) (4000,500,0)"], body);
    expect(rowsOf(under).map((r) => r.ground_omitted)).toEqual(["outside-terrain", "interior", "interior"]);
    expect(diagnosticsOf(under)).toEqual([]);
    const away = sited(["(13500,-500,0) (14500,-500,0) (14000,500,0)"], body);
    expect(diagnosticsOf(away).map((d) => d.code)).toEqual(["W_TERRAIN_MISSES_PLAN"]);
  });

  it("a storey with no room has no interior wall", () => {
    const bare = sited(FLAT, "  wall id=p interior thickness 100 { (4000,0) (4000,6000) }");
    expect(rowOf(bare, "p")).toEqual({ id: "p", ...FACTS });
  });

  /** Two walls inside one 4 × 4 m room, crossing at its middle. */
  const ROOM = [{ at: { x: 0, y: 0 }, size: { w: 4000, h: 4000 } }];
  const P = {
    points: [
      { x: 1000, y: 2000 },
      { x: 3000, y: 2000 },
    ],
    closed: false,
    thickness: 100,
  };
  const Q = {
    points: [
      { x: 2000, y: 1000 },
      { x: 2000, y: 3000 },
    ],
    closed: false,
    thickness: 100,
  };

  it("the charge is the documented count, reached exactly: one step less is `E_STEP_LIMIT`", () => {
    // P alone: two covers (the room's ring, P's body), v = 8 points: ⌈2·8 / 14⌉ = 2 to build them. The
    // grid is ⌈√2⌉ = 2 cells a side over the room's box; the room is listed in 4 cells, P's body
    // (x 1000–3000, y 1950–2050) in 4, and the summed-area table has 3 × 3 entries:
    // ⌈(2·2 + 8 + 2·2 + 9) / 14⌉ = 2. Each probe line (y = 2100, then 1900, x 1000–3000) meets 2 cells
    // holding 4 entries, more than the 2 covers, so it reads the covers in turn (⌈min(6, 2) / 14⌉ = 1);
    // its one cover is the room (P's own body is never one), 4 points read (1); it crosses no edge, one
    // piece (⌈2·4 / 14⌉ = 1): 3 a line. 2 + 2 + 2 × 3 = 10.
    // With Q: 3 covers, v = 12: 2 to build; Q's body is listed in 4 cells too: ⌈(6 + 12 + 4 + 9) / 14⌉
    // = 3. Each line meets 2 cells holding 6 entries (⌈min(8, 3) / 14⌉ = 1); its covers are the room and
    // the other wall's body, which crosses it (8 points, 1); it crosses that body twice (x or y = 1950,
    // 2050): sort 2 × ⌈log₂ 2⌉ = 2, three pieces 3 × ⌈16 / 14⌉ = 6: 10 a line. 2 + 3 + 4 × 10 = 45 (44
    // until RM9.126 added the table's 9 entries to the grid's charge).
    for (const [walls, need] of [
      [[P], 10],
      [[P, Q], 45],
    ] as const) {
      const fits = withStepMeter(MAX_EVAL_STEPS - need, () => interiorWalls(walls, ROOM));
      expect("value" in fits && [...fits.value]).toEqual([...walls]);
      expect(fits.used).toBe(MAX_EVAL_STEPS);
      const short = withStepMeter(MAX_EVAL_STEPS - need + 1, () => interiorWalls(walls, ROOM));
      expect("signal" in short).toBe(true);
    }
    // The probe stops at the first line off the floors: P moved half out of the room (x 3000–5000) is
    // read for its first line only (its `+normal` face, y = 2100). Build 2; the grid spans x 0–5000:
    // the room in 4 cells, the body in 2, the table 9: ⌈(4 + 6 + 4 + 9) / 14⌉ = 2 (1 until RM9.126).
    // The line meets 1 cell holding 2 entries (⌈min(3, 2) / 14⌉ = 1), reads the room (1), is cut once at
    // the room's edge x = 4000 (sorting one cut costs 1 × ⌈log₂ 1⌉ = 0), two pieces 2 × 1, the second
    // off the floor.
    const out = {
      ...P,
      points: [
        { x: 3000, y: 2000 },
        { x: 5000, y: 2000 },
      ],
    };
    const run = withStepMeter(0, () => interiorWalls([out], ROOM));
    expect("value" in run && run.value.size).toBe(0);
    expect(run.used).toBe(2 + 2 + (1 + 1 + 0 + 2 * 1));
    // No room, no wall, or only a `retaining` wall or one with no length to probe: nothing is charged
    // and nothing is interior (so a terrain under rooms alone costs what its check costs).
    const none = { value: new Set(), used: 0 };
    expect(withStepMeter(0, () => interiorWalls([P, Q], []))).toEqual(none);
    expect(withStepMeter(0, () => interiorWalls([], ROOM))).toEqual(none);
    expect(withStepMeter(0, () => interiorWalls([{ ...P, retaining: "left" }], ROOM))).toEqual(none);
    const dot = { ...P, points: [P.points[0]!, P.points[0]!] };
    expect(withStepMeter(0, () => interiorWalls([dot], ROOM))).toEqual(none);
  });

  it("a scatter of small rooms takes the grid walk: the documented count, reached exactly (RM9.126 review round 1)", () => {
    // 3 × 3 rooms of 1 × 1 m on a 2 m pitch, each with a 500 mm wall across its middle (x 250–750,
    // y 500 in the room's frame, 100 mm thick). v = 9 × 4 + 9 × 4 = 72 points: ⌈2·72 / 14⌉ = 11 to
    // build. C = 18 covers; the covers' boxes span x and y 0–5000, so G = ⌈√18⌉ = 5 cells of 1000 mm a
    // side. A room at 0, 2000 or 4000 meets cells 0–1, 2–3 or 4 along each axis (its far edge, 1000 or
    // 3000, is a cell's near edge; 5000 is clamped into cell 4): (2 + 2 + 1)² = 25 listings. A body
    // (x 200–800 and y 450–550 in its room's frame, square-capped) meets one cell: 9. With the table's
    // 6 × 6 entries: ⌈(2·18 + 34 + 25 + 36) / 14⌉ = 10. Each probe line (y 400 or 600 in its room's
    // frame, x 250–750) meets one cell holding 2 entries, the room and the wall's own body: W = 3 ≤ 18,
    // so it walks the grid (⌈3 / 14⌉ = 1); its one cover is the room, 4 points (1); it crosses no edge,
    // one piece (⌈2·4 / 14⌉ = 1): 3 a line, 18 lines. 11 + 10 + 18 × 3 = 75.
    const rooms: { at: { x: number; y: number }; size: { w: number; h: number } }[] = [];
    const walls: (typeof P)[] = [];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        rooms.push({ at: { x: i * 2000, y: j * 2000 }, size: { w: 1000, h: 1000 } });
        walls.push({
          points: [
            { x: i * 2000 + 250, y: j * 2000 + 500 },
            { x: i * 2000 + 750, y: j * 2000 + 500 },
          ],
          closed: false,
          thickness: 100,
        });
      }
    const fits = withStepMeter(MAX_EVAL_STEPS - 75, () => interiorWalls(walls, rooms));
    expect("value" in fits && fits.value.size).toBe(9);
    expect(fits.used).toBe(MAX_EVAL_STEPS);
    expect("signal" in withStepMeter(MAX_EVAL_STEPS - 74, () => interiorWalls(walls, rooms))).toBe(true);
  });

  it("a line whose box meets crowded cells reads every cover once instead: long parallel diagonals stay linear (RM9.126 (4))", () => {
    // `n` parallel 100 m diagonals, 100 mm apart, in one room that holds them all. Each body's box
    // spans nearly the whole grid, so a line's grid walk would read about n² listings; the line reads
    // the n + 1 covers in turn instead. Before RM9.126 the walk was charged as it ran: 200 took 239 k
    // steps, 400 1.29 M, and 800 stopped at `E_STEP_LIMIT`.
    const room = [{ at: { x: -10000, y: -10000 }, size: { w: 200000, h: 200000 } }];
    const diagonals = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        points: [
          { x: i * 100, y: 0 },
          { x: i * 100 + 70711, y: 70711 },
        ],
        closed: false,
        thickness: 50,
      }));
    const used = (n: number): number => {
      const run = withStepMeter(0, () => interiorWalls(diagonals(n), room));
      expect("value" in run && run.value.size).toBe(n);
      return run.used;
    };
    const [u200, u400, u800] = [used(200), used(400), used(800)];
    // The grid's listings grow as n² (each box in every cell), the lines as n × (n + 1) / 14: about four
    // times the steps for twice the walls, and 800 walls take about 2 % of the budget.
    expect(u400).toBeLessThan(4.5 * u200);
    expect(u800).toBeLessThan(4.5 * u400);
    expect(u800 * 40).toBeLessThan(MAX_EVAL_STEPS);
  });

  it("a worst case ends in ONE `E_STEP_LIMIT`, on the terrain block; fewer walls fit", () => {
    // `n` columns of rooms with `n` walls running across all of them and one between each pair: every
    // long probe line meets every column, and is cut at every body it crosses, so the work grows with
    // walls × crossings × the points near each line. (A row of rooms with short partitions no longer
    // reaches the budget: each line reads only the covers in the grid cells its box meets.)
    const grid = (n: number): string =>
      sited(
        FLAT,
        `  for i in 0..${n} {\n    room at (i * 1000, 0) size 1000x${n * 100} label "R" uses storage\n    wall interior thickness 50 { (0, i * 100 + 50) (${n * 1000}, i * 100 + 50) }\n    wall interior thickness 50 { (i * 1000, 0) (i * 1000, ${n * 100}) }\n  }`,
      );
    // Measured on a desktop machine: 100 columns stop in 0.7 s; 60 fit, 4.56 M steps of terrain and
    // walls resolved in 0.9 s (about 200 ns a step).
    const big = grid(100);
    const ds = diagnosticsOf(big);
    expect(ds.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(big.slice(ds[0]!.span!.start, ds[0]!.span!.end).startsWith("terrain {")).toBe(true);
    expect(diagnosticsOf(grid(40)).map((d) => d.code)).toEqual([]);
  }, 30_000);
});

suite("`W_DATUM_LOWEST_STOREY`: a terrain or datum measured from a basement (RM9.125, #1106)", () => {
  const house = (head: string, site: string, lowest = "-1"): string => `plan "H" {
  units mm
${head}  site {
    street south
${site}
  }
  level ${lowest} "Keller" height 2350 { room id=k at (0,0) size 4000x3000 label "Store" uses storage }
  level 0 "EG" height 2660 { room id=g at (0,0) size 4000x3000 label "Living" uses living }
}
`;
  const TERRAIN = "    terrain {\n      tri (-1000,-1000,-300) (9000,-1000,-300) (-1000,9000,-300)\n    }";
  const DATUM = '    datum 680960 "DHHN2016"';

  it("fires on the `terrain` keyword, or on the `datum` without one, naming the storey and the fix", () => {
    for (const [site, word, what] of [
      [TERRAIN, "terrain", "this `terrain`'s heights are"],
      [DATUM, "datum", "this `datum` is"],
      [`${DATUM}\n${TERRAIN}`, "terrain", "this `terrain`'s heights are"],
    ] as const) {
      const src = house("", site);
      const ds = diagnosticsOf(src);
      expect(ds.map((d) => [d.code, d.severity, src.slice(d.span!.start, d.span!.end)])).toEqual([
        ["W_DATUM_LOWEST_STOREY", "warning", word],
      ]);
      expect(ds[0]!.message).toBe(
        `With no \`datum level\`, ±0 is the floor of the lowest storey, level -1: ${what} measured from it`,
      );
      expect(ds[0]!.hints).toEqual(["Write `datum level 0` to measure from the ground floor instead"]);
      // The hint is the fix: pasted, the warning is gone.
      expect(diagnosticsOf(house("  datum level 0\n", site))).toEqual([]);
    }
  });

  it("does not fire with `datum level`, with no storey below 0, or with no terrain or datum", () => {
    expect(diagnosticsOf(house("  datum level -1\n", TERRAIN))).toEqual([]);
    expect(diagnosticsOf(house("", TERRAIN, "1").replace('level 0 "EG"', 'level 2 "EG"'))).toEqual([]);
    expect(diagnosticsOf(house("", "    ground -450"))).toEqual([]);
    // A single storey has no level number at all.
    expect(
      diagnosticsOf(
        sited(["(0,0,0) (4000,0,0) (0,3000,0)"], '  room id=a at (0,0) size 4000x3000 label "A" uses storage'),
      ),
    ).toEqual([]);
  });

  it("names the least storey at or above 0 in its hint; says nothing when every storey is below 0", () => {
    const noZero = house("", TERRAIN).replace('level 0 "EG"', 'level 1 "EG"');
    expect(diagnosticsOf(noZero)[0]!.hints).toEqual(["Write `datum level 1` to measure from level 1's floor instead"]);
    // Every storey below ground: `datum level` could only name one of them, so there is nothing to fix
    // (review round 1 of RM9.125; the hint used to name the highest, a no-op).
    for (const site of [TERRAIN, DATUM]) {
      const allBelow = house("", site, "-2").replace('level 0 "EG"', 'level -1 "EG"');
      expect(diagnosticsOf(allBelow)).toEqual([]);
    }
  });

  it("draws, describes and lints nothing new: only the diagnostics gain it", () => {
    // `datum level -1` names the storey that is ±0 already, so it changes nothing but the warning; the
    // source without it keeps the line as spaces, so every offset is the same.
    const named = house("  datum level -1\n", TERRAIN);
    const src = house(`${" ".repeat("  datum level -1".length)}\n`, TERRAIN);
    expect(resolvePlan(src).diagnostics.map((d) => d.code)).toEqual(["W_DATUM_LOWEST_STOREY"]);
    expect(resolvePlan(named).diagnostics).toEqual([]);
    const pages = (s: string) => compile(s, { noCache: true }).pages!.map((p) => p.svg);
    expect(pages(src)).toEqual(pages(named));
    // `describe()` carries the plan's diagnostics: there, and only there, is the warning.
    const summary = describe(src) as { diagnostics: { code?: string }[] };
    expect(summary.diagnostics.map((d) => d.code)).toEqual(["W_DATUM_LOWEST_STOREY"]);
    expect(JSON.stringify({ ...summary, diagnostics: [] })).toBe(JSON.stringify(describe(named)));
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(named)));
  });
});

suite("the charge (design § 3.1): counted before anything is allocated, and bounded", () => {
  const W = {
    points: [
      { x: 32000, y: 8000 },
      { x: 38000, y: 8000 },
      { x: 38000, y: 2000 },
      { x: 32000, y: 2000 },
    ],
    closed: false,
  };
  const F = {
    points: [
      { x: 32000, y: 2000 },
      { x: 32000, y: 8000 },
    ],
    closed: false,
  };

  /** The charge `wallGrounds` documents, counted here by brute force: a step per face for its box;
   *  per query (each point, each straight edge) ⌈T / 14⌉ and GROUND_TEST_STEPS per face whose box meets
   *  the query's; per edge k·⌈log₂ k⌉ for the k faces the edge meets (exact in doubles: whole mm). */
  const documented = (terrain: SiteTerrain, walls: { points: { x: number; y: number }[] }[]): number => {
    type P = { x: number; y: number };
    const T = terrain.tris.length;
    const boxes = terrain.tris.map((t) => {
      const xs = t.pts.map((p) => p.x);
      const ys = t.pts.map((p) => p.y);
      return [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
    });
    const hits = (x0: number, x1: number, y0: number, y1: number) =>
      boxes.filter((b) => b[0] <= x1 && x0 <= b[1] && b[2] <= y1 && y0 <= b[3]).length;
    const cross = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    const dot = (a: P, b: P, c: P) => (b.x - a.x) * (c.x - a.x) + (b.y - a.y) * (c.y - a.y);
    // A segment meets a closed triangle unless one of these axes separates them strictly.
    const meets = (p: P, q: P, t: TerrainTri) => {
      const [a, b, c] = t.pts;
      const s = Math.sign(cross(a, b, c));
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const)
        if (s * cross(u, v, p) < 0 && s * cross(u, v, q) < 0) return false;
      const side = t.pts.map((x) => Math.sign(cross(p, q, x)));
      if (side.every((x) => x > 0) || side.every((x) => x < 0)) return false;
      const along = t.pts.map((x) => dot(p, q, x));
      const len = dot(p, q, q);
      return !(along.every((x) => x < 0) || along.every((x) => x > len));
    };
    const sortSteps = (k: number) => k * Math.ceil(Math.log2(Math.max(k, 1)));
    let steps = T;
    const read = Math.ceil(T / 14);
    for (const w of walls) {
      for (const p of w.points) steps += read + GROUND_TEST_STEPS * hits(p.x, p.x, p.y, p.y);
      for (let k = 0; k + 1 < w.points.length; k++) {
        const [p, q] = [w.points[k]!, w.points[k + 1]!];
        steps +=
          read +
          GROUND_TEST_STEPS * hits(Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y));
        steps += sortSteps(terrain.tris.filter((t) => meets(p, q, t)).length);
      }
    }
    return steps;
  };

  it("the garage's two walls cost exactly the documented count: 1,228 steps", () => {
    const terrain = terrainOf(SAMPLE);
    const need = documented(terrain, [W, F]);
    // 271 for the boxes; 10 queries × ⌈271 / 14⌉ = 200; 43 boxes met × 16 = 688; sorting the runs 69.
    expect(need).toBe(1228);
    const fits = withStepMeter(MAX_EVAL_STEPS - need, () => wallGrounds(terrain, [W, F]));
    expect("value" in fits && fits.used).toBe(MAX_EVAL_STEPS);
    const short = withStepMeter(MAX_EVAL_STEPS - need + 1, () => wallGrounds(terrain, [W, F]));
    expect("signal" in short).toBe(true);
  });

  it("a meter that cannot pay for the boxes stops before a single face is read", () => {
    const t = terrainOf(SAMPLE);
    let reads = 0;
    const tris = new Proxy(t.tris, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) reads++;
        return Reflect.get(target, key, receiver) as TerrainTri;
      },
    });
    const run = withStepMeter(MAX_EVAL_STEPS - 270, () => wallGrounds({ ...t, tris }, [W]));
    expect("signal" in run).toBe(true);
    expect(reads).toBe(0);
    // Control: paid for, every face is read.
    withStepMeter(0, () => wallGrounds({ ...t, tris }, [W]));
    expect(reads).toBeGreaterThanOrEqual(271);
  });

  /** 40 × 40 squares of 500 mm, two faces each (3,200), and `n` long parallel diagonal walls, each
   *  edge's box meeting most of the faces. */
  const heavy = (n: number): string => {
    const p = (a: number, b: number) => `(${a * 500},${b * 500},${(a * 37 + b * 53) % 900})`;
    const tris: string[] = [];
    for (let i = 0; i < 40; i++)
      for (let j = 0; j < 40; j++)
        tris.push(`${p(i, j)} ${p(i + 1, j)} ${p(i + 1, j + 1)}`, `${p(i, j)} ${p(i + 1, j + 1)} ${p(i, j + 1)}`);
    return sited(
      tris,
      `  for i in 0..${n} {\n    wall exterior thickness 50 { (100 + i * 10, 100) (19900, 19900 - i * 10) }\n  }`,
    );
  };

  it("a worst case ends in ONE `E_STEP_LIMIT`, on the terrain block; fewer walls fit", () => {
    const big = heavy(200);
    const ds = diagnosticsOf(big);
    expect(ds.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(big.slice(ds[0]!.span!.start, ds[0]!.span!.end).startsWith("terrain {")).toBe(true);
    expect(diagnosticsOf(heavy(60))).toEqual([]);
  }, 30_000);
});
