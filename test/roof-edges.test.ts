/**
 * A `polygon` roof's faces by edge (card RM9.140, `docs/plans/product-roadmap/design/roof-polygon-pitches.md`):
 * `roof polygon (x,y)… edges eave|verge|wall… pitch <deg> [eaves <mm>]`, exported as `RRoof.surfaces`,
 * `RRoof.edges` and `RRoof.hips`, the hips drawn dashed.
 *
 * What is held here, the design's acceptance tests in its order: the veranda of issue #1603 (three faces,
 * the apex 0.35 mm off the house corner and its hip, the wall lines' height, three hips drawn); the hip
 * roof on 8000 × 5000 (its ridge in closed form and from the faces); `edges eave verge eave verge` equal
 * to `ridge x`, ring for ring and `z` for `z`; each `E_ROOF_EDGES` refusal with its span; a placed
 * whole-file import under every D4 element, and the outline written mirrored with its words re-indexed;
 * the step charge before the work and a 200-point outline inside the budget. Then the claim the design
 * leaves to the implementation: on random admitted outlines the faces equal a wavefront simulation
 * written here (not the clip `src/` runs). The byte-identity law is `roof-edges-byte-identity.test.ts`.
 */

import { resolveAll } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  lint,
  makeVirtualWorld,
  resolvePlan,
  type RRoof,
  type RRoofSurface,
} from "../src/index.js";
import { makeFrame, tp } from "../src/frame.js";
import { canonicalHips } from "../src/elements/roof-edges.js";
import type { Point } from "../src/ast.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { parse } from "../src/parser.js";
import { link } from "../src/import.js";
import { NULL_WORLD } from "../src/world.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { RING_READS_PER_STEP, polygonArea } from "../src/geometry/polygon.js";
import { atDblDig } from "../src/num-format.js";

const plan = (body: string) => `plan "T" {\n  units mm\n${body}\n}\n`;

/** Issue #1603's veranda, as the design writes it. */
const VERANDA_RING =
  "(5020, 13140) (5020, 17140) (-1797, 17140) (-4140, 14797) (-4140, 12740) (-140, 12740) (-140, 13140)";
const VERANDA_LINE = `roof polygon ${VERANDA_RING} edges verge eave eave eave verge wall wall pitch 7 eaves 2500`;
const VERANDA = plan(`  ${VERANDA_LINE}`);
const HIP = plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave eave eave eave pitch 30 eaves 2700");

/** Every roof `resolvePlan` returns for `src`, every storey, in order, with no error. */
function roofsOf(src: string, world = makeVirtualWorld({})): RRoof[] {
  const r = resolvePlan(src, { world });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  const levels = r.levels.length > 0 ? r.levels.map((l) => l.ir.elements) : [r.ir!.elements];
  return levels.flat().filter((e): e is RRoof => e.kind === "roof");
}

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const text = (src: string, d: { span?: { start: number; end: number } }) => src.slice(d.span!.start, d.span!.end);
const tan = (deg: number) => atDblDig(Math.tan((deg * Math.PI) / 180));
const same = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
const zOf = (s: RRoofSurface, p: Point) => s.z[s.ring.findIndex((q) => same(p, q))];

/** The faces a source draws as `A-ROOF` lines (its hips), read off the Scene. */
const roofLines = (src: string) =>
  compile(src).scene!.nodes.filter((n) => n.layerName === "A-ROOF" && n.prim.t === "line").length;

describe("1. the veranda of issue #1603", () => {
  const [roof] = roofsOf(VERANDA);
  const s = roof!.surfaces!;
  // Where all three eaves are equally far: x + 4140 = 17140 − y = ((x − y) + 18937)/√2 = t.
  const t = 2343 / (2 - Math.SQRT2);
  const apex = { x: t - 4140, y: 17140 - t };

  it("three faces, one per eave, each standing on its eave at the eaves height", () => {
    expect(s.map((f) => [f.kind, f.source, f.datum.z])).toEqual([
      ["roof", "edge", 2500],
      ["roof", "edge", 2500],
      ["roof", "edge", 2500],
    ]);
    expect(s.map((f) => f.datum.line)).toEqual([
      [
        { x: -1797, y: 17140 },
        { x: 5020, y: 17140 },
      ],
      [
        { x: -4140, y: 14797 },
        { x: -1797, y: 17140 },
      ],
      [
        { x: -4140, y: 12740 },
        { x: -4140, y: 14797 },
      ],
    ]);
    expect(roof!.edges).toEqual(["verge", "eave", "eave", "eave", "verge", "wall", "wall"]);
  });

  it("the three faces meet 0.35 mm off the house corner, at 2991.1, and a 0.35 mm hip joins the two", () => {
    expect(apex.x).toBeCloseTo(-140.2488, 4);
    expect(apex.y).toBeCloseTo(13140.2488, 4);
    for (const f of s) {
      const i = f.ring.findIndex((p) => same(p, apex));
      expect(i).toBeGreaterThanOrEqual(0);
      expect(f.z[i]).toBeCloseTo(2500 + tan(7) * t, 6);
      expect(f.z[i]).toBeCloseTo(2991.1, 1);
    }
    const corner = { x: -140, y: 13140 };
    const hip = roof!.hips!.find(([a, b]) => (same(a, apex) && same(b, corner)) || (same(b, apex) && same(a, corner)));
    expect(hip).toBeDefined();
    expect(Math.hypot(apex.x - corner.x, apex.y - corner.y)).toBeCloseTo(0.3519, 4);
  });

  it("along both wall edges every face stands at 2500 + 4000 · tan 7° (2991.1), not the issue's 3000", () => {
    const wall = 2500 + 4000 * tan(7);
    expect(wall).toBeCloseTo(2991.14, 2);
    const onWalls = s.flatMap((f) =>
      f.ring.flatMap((p, i) => ((p.x === -140 && p.y <= 13140) || (p.y === 13140 && p.x >= -140) ? [f.z[i]!] : [])),
    );
    expect(onWalls.length).toBeGreaterThanOrEqual(4);
    for (const z of onWalls) expect(z).toBeCloseTo(wall, 9);
  });

  it("three hip segments, drawn dashed and thin on the roof layer, and the outline as before", () => {
    expect(roof!.hips!.length).toBe(3);
    expect(roofLines(VERANDA)).toBe(3);
    const lines = compile(VERANDA).scene!.nodes.filter((n) => n.layerName === "A-ROOF");
    expect(new Set(lines.map((n) => `${n.lineType}|${n.lineWeight}`))).toEqual(new Set(["dashed|thin"]));
  });
});

describe("2. a hip roof on 8000 × 5000", () => {
  const [roof] = roofsOf(HIP);
  const s = roof!.surfaces!;
  const ridgeZ = 2700 + tan(30) * 2500;

  it("four faces; the ridge 3000 long at eaves + s · 2500, in closed form and from the faces", () => {
    expect(s.length).toBe(4);
    // Closed form: the ridge runs between the two hip apexes, 2500 in from every eave.
    const closed: [Point, Point] = [
      { x: 2500, y: 2500 },
      { x: 5500, y: 2500 },
    ];
    expect(closed[1].x - closed[0].x).toBe(8000 - 5000);
    // From the faces: the two long faces share it, at the same height at both ends.
    const long = s.filter((f) => f.ridge);
    expect(long.length).toBe(2);
    for (const f of long) {
      expect(f.ridge).toEqual(closed);
      for (const p of f.ridge!) expect(zOf(f, p)).toBe(ridgeZ);
    }
    // The two hip ends are triangles whose apex is the ridge's end.
    const ends = s.filter((f) => !f.ridge);
    expect(ends.map((f) => f.ring.length)).toEqual([3, 3]);
    expect(Math.max(...s.flatMap((f) => f.z))).toBe(ridgeZ);
    // Four hips and the ridge.
    expect(roof!.hips!.length).toBe(5);
    expect(roofLines(HIP)).toBe(5);
  });
});

describe("the hips are canonical: the same roof from any start point and either winding", () => {
  const RECT: Point[] = [
    { x: 0, y: 0 },
    { x: 8000, y: 0 },
    { x: 8000, y: 5000 },
    { x: 0, y: 5000 },
  ];
  const VERANDA_PTS = [...VERANDA_RING.matchAll(/\((-?\d+), (-?\d+)\)/g)].map((m) => ({
    x: Number(m[1]),
    y: Number(m[2]),
  }));
  const VERANDA_WORDS = ["verge", "eave", "eave", "eave", "verge", "wall", "wall"];
  /** The outline from point `k` on, reversed if asked; edge i keeps its word (reversed, edge i runs back along old edge n − 2 − i). */
  const written = (pts: Point[], words: string[], k: number, reverse: boolean) => {
    const n = pts.length;
    const p = reverse ? [...pts].reverse() : pts;
    const w = reverse ? p.map((_, i) => words[(2 * n - 2 - i) % n]!) : words;
    const rot = <T>(a: T[]) => [...a.slice(k), ...a.slice(0, k)];
    const ring = rot(p)
      .map((q) => `(${q.x},${q.y})`)
      .join(" ");
    return plan(`  roof polygon ${ring} edges ${rot(w).join(" ")} pitch 30 eaves 2700`);
  };
  /** The A-ROOF hip lines in the order the plan draws them. */
  const hipLines = (src: string) =>
    compile(src)
      .scene!.nodes.filter((n) => n.layerName === "A-ROOF" && n.prim.t === "line")
      .map((n) => n.prim);

  it.each([
    ["the 8000 × 5000 hip roof", RECT, ["eave", "eave", "eave", "eave"]],
    ["the veranda", VERANDA_PTS, VERANDA_WORDS],
  ])("%s: the same hips in the same order, and the same hip lines drawn", (_what, pts, words) => {
    const base = written(pts, words, 0, false);
    const hips = roofsOf(base)[0]!.hips!;
    expect(hips).toEqual(canonicalHips(hips));
    for (const p of hips) expect(p[0].x < p[1].x || (p[0].x === p[1].x && p[0].y <= p[1].y)).toBe(true);
    for (const reverse of [false, true]) {
      for (let k = 0; k < pts.length; k++) {
        const src = written(pts, words, k, reverse);
        const why = `from point ${k}${reverse ? ", reversed" : ""}`;
        expect(roofsOf(src)[0]!.hips, why).toEqual(hips);
        expect(hipLines(src), why).toEqual(hipLines(base));
      }
    }
  });

  it("the hip roof written from (8000,0), either way round, gives the same SVG as from (0,0)", () => {
    // The dashed outline lists its points as written, as every `roof polygon` does with or without
    // `edges` (the byte-identity law holds it); everything else, the hip lines with it, is the same.
    const svg = (src: string) => compile(src).svg!.replace(/<polygon points="[^"]*" fill="none"/, "<polygon");
    for (const ring of ["(8000,0) (8000,5000) (0,5000) (0,0)", "(8000,0) (0,0) (0,5000) (8000,5000)"]) {
      const src = plan(`  roof polygon ${ring} edges eave eave eave eave pitch 30 eaves 2700`);
      expect(roofsOf(src)[0]!.hips, ring).toEqual(roofsOf(HIP)[0]!.hips);
      expect(svg(src), ring).toBe(svg(HIP));
      expect(svg(src)).toContain("<line");
    }
  });
});

describe("a notched outline: the clip's zero-area spike is no second piece", () => {
  // Each clip runs a face out along a clip line into the notch and straight back; that fold has no area
  // and was read as a split face (E_ROOF_EDGES) until tidy() took it out.
  it.each([
    [
      "a notch cut into a wall side, eaves on the other three",
      "roof polygon (0,0) (3000,0) (3000,1500) (5000,1500) (5000,0) (8000,0) (8000,5000) (0,5000) edges wall wall wall wall wall eave eave eave pitch 30 eaves 2700",
      [5, 6, 7],
      37_000_000,
    ],
    [
      "a U open between two verges",
      "roof polygon (0,0) (10000,0) (10000,10000) (7000,10000) (7000,4000) (3000,4000) (3000,10000) (0,10000) edges eave eave verge wall wall wall verge eave pitch 30",
      [0, 1, 7],
      76_000_000,
    ],
  ])("%s: one face per eave, tiling the outline", (_, line, eaves, area) => {
    const [roof] = roofsOf(plan(`  ${line}`));
    const s = roof!.surfaces!;
    expect(s.length).toBe(eaves.length);
    const total = s.reduce((a, f) => a + polygonArea(f.ring), 0);
    expect(total / area).toBeCloseTo(1, 9);
  });
});

describe("the fold test holds wherever the notch's corner lies, not only at power-of-two clip fractions", () => {
  // The notch's far corner (x,1500) swept along the wall side: the clips cross the notch's sides at
  // parameters like 1500 / 2300 (x = 5300) that are no power-of-two fractions, so a spike tip lands a
  // rounding off its line. From x = 3500 up to (not at) 4000 the left eave's face (x < 4000 and
  // x < 5000 − y) behind the notch reaches only y < 5000 − x ≤ 1500, the notch's depth: a real second
  // piece (at 3500 the two touch in a point), still refused. At 4000 that piece has no width, a spike
  // with no area, and is dropped.
  const xs = [...Array.from({ length: 48 }, (_, i) => 3100 + 100 * i), 3333, 4001, 4123, 5300, 5301, 6777, 7999];
  it.each(xs)("notch corner at (%i,1500)", (x) => {
    const line =
      `roof polygon (0,0) (3000,0) (3000,1500) (${x},1500) (${x},0) (8000,0) (8000,5000) (0,5000) ` +
      "edges wall wall wall wall wall eave eave eave pitch 30 eaves 2700";
    const src = plan(`  ${line}`);
    if (x >= 3500 && x < 4000) {
      expect(errors(src).map((d) => d.message)).toEqual(['Roof "roof_1" splits the face of eave 7 into pieces']);
      return;
    }
    expect(errors(src)).toEqual([]);
    const s = roofsOf(src)[0]!.surfaces!;
    expect(s.length).toBe(3);
    const area = 8000 * 5000 - (x - 3000) * 1500;
    expect(s.reduce((a, f) => a + polygonArea(f.ring), 0) / area).toBeCloseTo(1, 9);
  });

  // A grid over the notch's corners and depth found these: an exact zero-cross-product fold test keeps
  // the spike tip a rounding off its line, and the face was refused as two pieces. One piece each.
  it.each([
    [4070, 2333],
    [4070, 3100],
    [4381, 3100],
  ])("a notch (3000..%i) × %i deep: one face per eave, tiling the outline", (x, dep) => {
    const line =
      `roof polygon (0,0) (3000,0) (3000,${dep}) (${x},${dep}) (${x},0) (8000,0) (8000,5000) (0,5000) ` +
      "edges wall wall wall wall wall eave eave eave pitch 30 eaves 2700";
    const src = plan(`  ${line}`);
    expect(errors(src)).toEqual([]);
    const s = roofsOf(src)[0]!.surfaces!;
    expect(s.length).toBe(3);
    const area = 8000 * 5000 - (x - 3000) * dep;
    expect(s.reduce((a, f) => a + polygonArea(f.ring), 0) / area).toBeCloseTo(1, 9);
  });
});

describe("3. a rectangle by its edges is the rectangle's gable", () => {
  it.each([
    ["edges eave verge eave verge", "ridge x"],
    ["edges verge eave verge eave", "ridge y"],
  ])("`%s` gives `%s`'s planes, ring for ring and z for z", (edges, ridge) => {
    // The same planes; `edges` lists them by eave in written order, `ridge` from the lesser coordinate.
    const at = (clause: string) =>
      roofsOf(plan(`  roof polygon (-500,-500) (8500,-500) (8500,5500) (-500,5500) ${clause} pitch 35 eaves 2400`))[0]!
        .surfaces!.slice()
        .sort((a, b) => a.datum.line![0].x - b.datum.line![0].x || a.datum.line![0].y - b.datum.line![0].y);
    expect(at(edges)).toEqual(at(ridge));
  });

  it("a single eave between two verges and a wall is the mono-pitch rising away from it", () => {
    const at = (clause: string) =>
      roofsOf(plan(`  roof polygon (0,0) (6000,0) (6000,3000) (0,3000) ${clause} pitch 12 eaves 2200`))[0]!.surfaces;
    expect(at("edges verge verge eave verge")).toEqual(at("rise up"));
  });
});

describe("4. E_ROOF_EDGES, at the `edges` clause", () => {
  const cases: [string, string, RegExp][] = [
    [
      "an L whose reflex eave corner is a valley",
      "roof polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,5000) (0,5000) edges eave eave eave eave eave eave pitch 30",
      /turns inward at point 3, between eaves 2 and 3: that corner is a valley/,
    ],
    [
      "a word count that differs from the point count",
      "roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave eave eave pitch 30",
      /has 3 edge words for 4 points/,
    ],
    ["no `eave`", "roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges verge wall verge wall pitch 30", /no `eave`/],
    [
      "an eave behind another eave's line",
      "roof polygon (0,0) (8000,0) (8000,5000) (5000,5000) (5000,6000) (3000,6000) (3000,5000) (0,5000) edges eave verge eave verge eave verge eave verge pitch 30",
      /eave 4 partly behind the line of eave 2/,
    ],
    [
      "an eave running straight on into a wall",
      "roof polygon (0,0) (4000,0) (8000,0) (8000,5000) (0,5000) edges eave wall eave eave eave pitch 30",
      /runs eave 0 straight on into wall 1 at point 1/,
    ],
    [
      "an outline that doubles back on itself",
      "roof polygon (0,0) (8000,0) (8000,5000) (2000,5000) (4000,5000) (0,5000) edges eave eave eave eave eave eave pitch 30",
      /doubles back on itself at point 3/,
    ],
    [
      "a spike along a wall, wall on wall (no eave at the corner)",
      "roof polygon (0,0) (8000,0) (8000,5000) (2000,5000) (4000,5000) (0,5000) edges eave eave wall wall wall wall pitch 30",
      /doubles back on itself at point 3/,
    ],
    [
      "an edge of no length",
      "roof polygon (0,0) (8000,0) (8000,0) (8000,5000) (0,5000) edges eave eave eave eave eave pitch 30",
      /point 1 repeats point 2/,
    ],
    [
      "a face in two pieces (two eaves on one line, a wall notch between them)",
      "roof polygon (0,0) (3000,0) (3000,8000) (7000,8000) (7000,0) (10000,0) (10000,10000) (0,10000) edges eave wall wall wall eave verge eave verge pitch 30",
      /splits the face of eave 0 into pieces/,
    ],
  ];
  it.each(cases)("refuses %s", (_what, line, message) => {
    const src = plan(`  ${line}`);
    const [d, ...rest] = errors(src);
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_ROOF_EDGES");
    expect(d!.message).toMatch(message);
    expect(text(src, d!)).toMatch(/^edges( (eave|verge|wall))+$/);
  });

  it("the other refusals point at their own clause", () => {
    for (const [line, code, clause] of [
      [`roof polygon ${VERANDA_RING} edges verge eave eave eave verge wall wall pitch 0`, "E_ROOF_PITCH", "0"],
      [`roof polygon ${VERANDA_RING} edges verge eave eave eave verge wall wall pitch 90`, "E_ROOF_PITCH", "90"],
      [
        `roof polygon ${VERANDA_RING} edges verge eave eave eave verge wall wall pitch 7 eaves 0-5`,
        "E_HEIGHT_RANGE",
        "eaves 0-5",
      ],
      [
        `roof polygon ${VERANDA_RING} edges verge eave eave eave verge wall wall pitch 7 eaves 2500 ceiling 800`,
        "E_ROOF_CEILING",
        "ceiling 800",
      ],
      // A face rising past 100 m: 80 km of hip at 45 degrees.
      [
        "roof polygon (0,0) (8000000,0) (8000000,5000000) (0,5000000) edges eave eave eave eave pitch 45",
        "E_HEIGHT_RANGE",
        "45",
      ],
    ] as const) {
      const src = plan(`  ${line}`);
      const [d, ...rest] = errors(src);
      expect(rest, line).toEqual([]);
      expect(d!.code, line).toBe(code);
      expect(text(src, d!), line).toBe(clause);
    }
  });

  it("parse errors: words off the list, `edges` with `ridge`, conflicting planes after `overhang`, the clause split over lines", () => {
    const box = "  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n";
    for (const [src, message] of [
      [plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave vrge eave verge pitch 30"), /comes `pitch/],
      [plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges pitch 30"), /one word per outline point/],
      [
        plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave verge eave verge pitch 30 ridge x"),
        /not both/,
      ],
      [plan(`${box}  roof overhang 600 edges eave eave eave eave pitch 30 ridge x`), /not both/],
      [
        plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave verge\n  eave verge pitch 30"),
        /comes `pitch/,
      ],
    ] as const) {
      const [d] = errors(src);
      expect(d!.code, src).toBe("E_PARSE");
      expect(d!.message, src).toMatch(message);
    }
    const [typo] = errors(
      plan("  roof polygon (0,0) (8000,0) (8000,5000) (0,5000) edges eave vrge eave verge pitch 30"),
    );
    expect(JSON.stringify(typo)).toContain("verge");
  });
});

/** `g` applied to a face, vertex by vertex (heights are invariant), the ring put back in its order: clockwise
 *  on the page (positive shoelace, y down), least y then least x first. Written here, not taken from `src/`. */
function carry(f: ReturnType<typeof makeFrame>, s: RRoofSurface): RRoofSurface {
  const pts = (ps: Point[]) => ps.map((p) => tp(f, p));
  let pairs = pts(s.ring).map((p, i) => ({ p, z: s.z[i]! }));
  const area2 = pairs.reduce((a, { p }, i) => {
    const q = pairs[(i + 1) % pairs.length]!.p;
    return a + (p.x * q.y - q.x * p.y);
  }, 0);
  if (area2 < 0) pairs = pairs.reverse();
  const first = pairs.reduce((b, c, i) => {
    const q = pairs[b]!.p;
    return c.p.y < q.y || (c.p.y === q.y && c.p.x < q.x) ? i : b;
  }, 0);
  pairs = [...pairs.slice(first), ...pairs.slice(0, first)];
  return {
    ...s,
    ring: pairs.map((c) => c.p),
    z: pairs.map((c) => c.z),
    datum: s.datum.line ? { ...s.datum, line: pts(s.datum.line) as [Point, Point] } : s.datum,
    ...(s.ridge ? { ridge: pts(s.ridge) as [Point, Point] } : {}),
  };
}

describe("5. the frame carries the faces, the words and the hips", () => {
  it.each([
    ["the veranda", VERANDA],
    ["the hip roof", HIP],
  ])("%s on a placed whole-file import, every D4 element: g · P0", (_what, mod) => {
    const world = makeVirtualWorld({ "m.arch": mod });
    const placed = (at: string, extra: string) =>
      roofsOf(`plan "W" {\n  units mm\n  import "m.arch" as m\n  place m() as g at ${at}${extra}\n}\n`, world);
    const [p0] = placed("(0, 0)", "");
    for (const rotate of [0, 90, 180, 270] as const) {
      for (const mirror of [undefined, "x", "y"] as const) {
        const f = makeFrame({
          origin: { x: 1300, y: -700 },
          rotate,
          ...(mirror ? { mirror } : {}),
          prefix: "g",
          component: "m",
        });
        const extra = `${rotate ? ` rotate ${rotate}` : ""}${mirror ? ` mirror ${mirror}` : ""}`;
        const [gp] = placed("(1300, -700)", extra);
        const why = `rotate ${rotate} mirror ${mirror}`;
        expect(gp!.surfaces, why).toEqual(p0!.surfaces!.map((s) => carry(f, s)));
        // The hips ride through and are put back in their canonical order.
        expect(gp!.hips, why).toEqual(canonicalHips(p0!.hips!.map(([a, b]) => [tp(f, a), tp(f, b)])));
        // The ring keeps its written order through the frame, so edge i keeps its word.
        expect(gp!.ring, why).toEqual(p0!.ring.map((p) => tp(f, p)));
        expect(gp!.edges, why).toEqual(p0!.edges);
      }
    }
  });

  it("the veranda written mirrored, its points reversed and its words re-indexed, has the mirrored faces", () => {
    const pts = [...VERANDA_RING.matchAll(/\((-?\d+), (-?\d+)\)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
    const words = ["verge", "eave", "eave", "eave", "verge", "wall", "wall"];
    const n = pts.length;
    // Mirrored in x, the winding reverses; reversing the points restores it, and edge i of the new ring is
    // old edge n − 2 − i (mod n), from old point n − 1 − i back to old point n − 2 − i.
    const mp = pts.map((p) => ({ x: -p.x, y: p.y })).reverse();
    const mw = mp.map((_, i) => words[(((n - 2 - i) % n) + n) % n]!);
    const src = plan(
      `  roof polygon ${mp.map((p) => `(${p.x}, ${p.y})`).join(" ")} edges ${mw.join(" ")} pitch 7 eaves 2500`,
    );
    const [mirrored] = roofsOf(src);
    const f = makeFrame({ origin: { x: 0, y: 0 }, rotate: 0, mirror: "x", prefix: "g", component: "m" });
    const want = roofsOf(VERANDA)[0]!.surfaces!.map((s) => carry(f, s));
    // A face is known by its eave, whichever way round its datum line was carried.
    const key = (line: Point[]) => {
      const [a, b] = [...line].sort((p, q) => p.x - q.x || p.y - q.y);
      return `${a!.x},${a!.y},${b!.x},${b!.y}`;
    };
    expect(mirrored!.surfaces!.length).toBe(3);
    for (const g of mirrored!.surfaces!) {
      const e = want.find((x) => key(x.datum.line!) === key(g.datum.line!))!;
      expect(e, key(g.datum.line!)).toBeDefined();
      expect(g.ring.length).toBe(e.ring.length);
      g.ring.forEach((p, i) => {
        expect(p.x).toBeCloseTo(e.ring[i]!.x, 6);
        expect(p.y).toBeCloseTo(e.ring[i]!.y, 6);
        expect(g.z[i]).toBeCloseTo(e.z[i]!, 6);
      });
    }
  });
});

/** Every evaluation step the whole resolution of `src` spends. */
function stepsOf(src: string): number {
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  const linked = link(ast!, NULL_WORLD, BUILTIN_REGISTRY);
  return evaluationSteps(resolveAll(linked.plan, BUILTIN_REGISTRY, NULL_WORLD));
}

/** A regular `n`-gon of radius `r`, its points rounded to whole mm (convex at these sizes). */
const ngon = (n: number, r: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * i) / n;
    return `(${Math.round(r * Math.cos(a))}, ${Math.round(r * Math.sin(a))})`;
  }).join(" ");

describe("6. the step meter", () => {
  it("charges ceil(E · (E − 1) · n / RING_READS_PER_STEP) before it clips", () => {
    const base = plan(`  roof polygon ${ngon(40, 40000)}`);
    const withEdges = plan(`  roof polygon ${ngon(40, 40000)} edges ${"eave ".repeat(40)}pitch 20`);
    expect(stepsOf(withEdges) - stepsOf(base)).toBeGreaterThanOrEqual(Math.ceil((40 * 39 * 40) / RING_READS_PER_STEP));
  });

  it("an honest 200-point outline compiles inside the budget, with 200 faces", () => {
    const src = plan(`  roof polygon ${ngon(200, 50000)} edges ${"eave ".repeat(200)}pitch 30`);
    expect(errors(src)).toEqual([]);
    expect(stepsOf(src)).toBeLessThan(MAX_EVAL_STEPS);
    expect(roofsOf(src)[0]!.surfaces!.length).toBe(200);
  });

  it("an outline whose charge is past the budget stops at E_STEP_LIMIT, before the work", () => {
    const src = plan(`  roof polygon ${ngon(700, 300000)} edges ${"eave ".repeat(700)}pitch 10`);
    expect(Math.ceil((700 * 699 * 700) / RING_READS_PER_STEP)).toBeGreaterThan(MAX_EVAL_STEPS);
    expect(errors(src).map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
  }, 30_000);

  it("a long zig-zag along a wall, walls only, stops at one diagnostic: no walk of its spike tips", () => {
    const zig: string[] = [];
    for (let i = 0; zig.length < 3000; i++) zig.push(`(${110 + 2 * i},5000)`, `(${7880 - 2 * i},5000)`);
    const points = 3 + zig.length + 1;
    const src = plan(
      `  roof polygon (0,0) (8000,0) (8000,5000) ${zig.join(" ")} (0,5000) edges eave ${"wall ".repeat(points - 1)}pitch 30`,
    );
    const found = errors(src);
    expect(found).toHaveLength(1);
    expect(["E_ROOF_EDGES", "E_STEP_LIMIT"]).toContain(found[0]!.code);
  });
});

describe("7. the faces draw only their hips, and fmt keeps the clause", () => {
  /** `src` with its `edges` clause blanked to spaces of the same length: the bare outline, every offset kept. */
  const blanked = (src: string) => src.replace(/ edges [^\n#]*/g, (m) => " ".repeat(m.length));

  it("describe() and lint() read the same with or without `edges`", () => {
    for (const src of [VERANDA, HIP]) {
      expect(blanked(src)).not.toBe(src);
      expect(JSON.stringify(describePlan(src))).toBe(JSON.stringify(describePlan(blanked(src))));
      expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(blanked(src))));
      expect(roofLines(blanked(src))).toBe(0);
    }
  });

  it("`arch fmt` prints the clause back, and the formatted plan resolves to the same faces", () => {
    for (const src of [VERANDA, HIP]) {
      const out = format(src);
      expect(out).toMatch(/ edges (eave|verge|wall)( (eave|verge|wall))* pitch \d+/);
      expect(format(out)).toBe(out);
      const facts = (r: RRoof) => [r.ring, r.edges, r.surfaces, r.hips];
      expect(facts(roofsOf(out)[0]!)).toEqual(facts(roofsOf(src)[0]!));
    }
  });

  it("the new words stay names: `edges`, `eave` and `verge` as ids and bindings parse as before", () => {
    const src = plan(
      '  let edges = 2\n  let eave = 3\n  room id=verge at (0,0) size 3000x3000 label "V" uses living\n' +
        "  roof polygon (0,0) (3000,0) (3000,3000) (0,3000)\n  edges = eave",
    );
    expect(errors(src)).toEqual([]);
  });
});

/**
 * An independent oracle for the faces: the weighted straight skeleton of a CONVEX outline, run as a
 * wavefront (every eave's line moving inward at unit speed, every verge and wall still) from edge event to
 * edge event, no clipping. On a convex outline every event is an edge shrinking to nothing. It returns each
 * eave's swept area (∫ length dt, exact on each linear stretch) and the time its face closes (its top).
 */
function wavefront(ring: Point[], eave: boolean[]): { area: number[]; top: number[] } {
  const n = ring.length;
  const s = ring.reduce((a, p, i) => a + (p.x * ring[(i + 1) % n]!.y - ring[(i + 1) % n]!.x * p.y), 0) > 0 ? 1 : -1;
  // Edge i: inward unit normal (nx, ny) and nx·p + ny·q = c + w·t at time t; direction (ux, uy).
  const E = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / len, (b.y - a.y) / len];
    const [nx, ny] = [-s * uy, s * ux];
    return { nx, ny, c: nx * a.x + ny * a.y, w: eave[i] ? 1 : 0, ux, uy };
  });
  const meet = (i: number, j: number, t: number): Point => {
    const [a, b] = [E[i]!, E[j]!];
    const det = a.nx * b.ny - a.ny * b.nx;
    const [ca, cb] = [a.c + a.w * t, b.c + b.w * t];
    return { x: (ca * b.ny - cb * a.ny) / det, y: (a.nx * cb - b.nx * ca) / det };
  };
  const area = ring.map(() => 0);
  const top = ring.map(() => 0);
  let live = ring.map((_, i) => i);
  let t = 0;
  const lengthAt = (k: number, tt: number) => {
    const m = live.length;
    const i = live.indexOf(k);
    const [p, q] = [meet(live[(i - 1 + m) % m]!, k, tt), meet(k, live[(i + 1) % m]!, tt)];
    return (q.x - p.x) * E[k]!.ux + (q.y - p.y) * E[k]!.uy;
  };
  for (let guard = 0; guard < 4 * n && live.length >= 3; guard++) {
    // Each edge's length is linear in t between events: where does it reach 0?
    let next = Number.POSITIVE_INFINITY;
    const when = new Map<number, number>();
    for (const k of live) {
      const [l0, l1] = [lengthAt(k, t), lengthAt(k, t + 1)];
      if (l1 < l0 - 1e-12) {
        const tk = t + l0 / (l0 - l1);
        when.set(k, tk);
        next = Math.min(next, tk);
      }
    }
    if (!Number.isFinite(next)) break;
    for (const k of live) if (E[k]!.w) area[k]! += ((lengthAt(k, t) + lengthAt(k, next)) / 2) * (next - t);
    const gone = live.filter((k) => Math.abs(when.get(k) ?? Number.POSITIVE_INFINITY) - next <= 1e-7 * (1 + next));
    for (const k of gone) top[k] = next;
    t = next;
    live = live.filter((k) => !gone.includes(k));
    // Two neighbours now parallel (a ridge reached): the roof is closed.
    const m = live.length;
    if (
      live.some((k, i) => {
        const j = live[(i + 1) % m]!;
        return Math.abs(E[k]!.nx * E[j]!.ny - E[k]!.ny * E[j]!.nx) < 1e-12;
      })
    )
      break;
  }
  for (const k of live) top[k] = t;
  return { area, top };
}

/** mulberry32: a seeded generator, so a failing outline is the same on every run. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

describe("the claim: on random admitted outlines the faces are the straight skeleton's", () => {
  it("120 convex outlines (3 to 12 points, words at random): each eave's face area and top match the wavefront", () => {
    const rand = rng(1603);
    let compared = 0;
    for (let trial = 0; trial < 120; trial++) {
      const n = 3 + Math.floor(rand() * 10);
      // Angles at least 0.25 rad apart on an ellipse: convex after whole-mm rounding at this size.
      const angles: number[] = [];
      while (angles.length < n) {
        const a = rand() * 2 * Math.PI;
        if (angles.every((b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) > 0.25)) angles.push(a);
      }
      angles.sort((a, b) => a - b);
      const [rx, ry] = [6000 + rand() * 14000, 6000 + rand() * 14000];
      const ring = angles.map((a) => ({ x: Math.round(rx * Math.cos(a)), y: Math.round(ry * Math.sin(a)) }));
      const words = ring.map(() => (rand() < 0.7 ? "eave" : rand() < 0.5 ? "verge" : "wall"));
      if (!words.includes("eave")) words[0] = "eave";
      const src = plan(
        `  roof polygon ${ring.map((p) => `(${p.x}, ${p.y})`).join(" ")} edges ${words.join(" ")} pitch 25 eaves 2000`,
      );
      const [roof] = roofsOf(src);
      const oracle = wavefront(
        ring,
        words.map((w) => w === "eave"),
      );
      const s = tan(25);
      for (let k = 0; k < n; k++) {
        if (words[k] !== "eave") continue;
        const [a, b] = [ring[k]!, ring[(k + 1) % n]!];
        const [lo, hi] = a.x < b.x || (a.x === b.x && a.y < b.y) ? [a, b] : [b, a];
        const face = roof!.surfaces!.find((f) => same(f.datum.line![0], lo) && same(f.datum.line![1], hi))!;
        const why = `trial ${trial}, eave ${k}: ${src}`;
        expect(face, why).toBeDefined();
        expect(polygonArea(face.ring) / oracle.area[k]!, why).toBeCloseTo(1, 6);
        const dTop = (Math.max(...face.z) - 2000) / s;
        expect(Math.abs(dTop - oracle.top[k]!) / Math.max(1, oracle.top[k]!), why).toBeLessThan(1e-6);
        compared++;
      }
      // The faces tile the outline.
      const total = roof!.surfaces!.reduce((a, f) => a + polygonArea(f.ring), 0);
      expect(total / polygonArea(ring)).toBeCloseTo(1, 6);
    }
    expect(compared).toBeGreaterThan(400);
  });
});
