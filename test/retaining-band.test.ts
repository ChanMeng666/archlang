/**
 * The soil band of `wall … retaining left|right` (BW15.5, issue #1106; owner ruling RM-D205): on the
 * written side only, along that face, a band one wall thickness wide (half a thickness to 1.5
 * thicknesses off the centreline), filled with the `soil` pattern over its tint, one per wall edge,
 * straight or arc (design `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.4).
 *
 * Every expectation is derived here from the wall as written (the side by the drawn-direction rule
 * `test/retaining.test.ts` pins), never read off the compiler's band code, and every band is read
 * back from what each backend writes: the SVG's elements, the DXF's entities and the PDF's page ops.
 */

import { inflateSync } from "node:zlib";
import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { resolve } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { toScene } from "../src/scene-build.js";
import { resolvePlan } from "../src/analyze.js";
import { drawUnits } from "../src/draw-budget.js";
import { toDxf } from "../src/export/dxf.js";
import { toPdf } from "../src/export/pdf.js";
import { arcContainsRay, distPointToArc } from "../src/geometry/arc.js";
import { distPointToSegment, pointInPolygon } from "../src/geometry/polygon.js";
import { segmentsOfWall } from "../src/geometry.js";
import type { RWall } from "../src/ir.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { type DxfEntity, dxfEntities } from "./helpers/dxf.js";
import { pathExtentPoints } from "./helpers/glyph-extent.js";

type Point = { x: number; y: number };
type Side = "left" | "right";
const plan = (body: string): string => `plan "R" {\n  units mm\n${body}\n}\n`;
const sceneOf = (src: string): Scene => {
  const r = compile(src, { noCache: true });
  expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return r.scene!;
};
const wallsOf = (src: string): RWall[] => resolvePlan(src).ir!.walls;
/** The band's nodes: a plan here draws nothing else on the planting layer. */
const bandOf = (s: Scene): SceneNode[] => s.nodes.filter((n) => n.layerName === "L-PLNT");
const hatchesOf = (s: Scene) =>
  bandOf(s).flatMap((n) => (n.prim.t === "hatch" && n.prim.material === "soil" ? [n.prim.region[0]!] : []));

/** Walking from `a` to `b` on a page whose y points down, the right hand points along (−dy, dx). */
const rightNormal = (a: Point, b: Point): Point => {
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
};
const off = (p: Point, n: Point, side: Side, d: number): Point => {
  const k = side === "right" ? d : -d;
  return { x: p.x + n.x * k, y: p.y + n.y * k };
};
const near = (p: Point, q: Point): boolean => Math.abs(p.x - q.x) < 1e-6 && Math.abs(p.y - q.y) < 1e-6;
const sameSet = (got: Point[], want: Point[]): void => {
  expect(got.length, JSON.stringify(got)).toBe(want.length);
  for (const w of want)
    expect(
      got.some((g) => near(g, w)),
      `${JSON.stringify(w)} in ${JSON.stringify(got)}`,
    ).toBe(true);
};
const numbers = (s: string): number[] => (s.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
const pairs = (v: number[]): Point[] => v.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: v[i + 1]! }] : []));

/** The PDF page's content stream (inflated), where the drawing's ops are. */
function pdfOps(pdf: Uint8Array): string {
  const buf = Buffer.from(pdf);
  const s = buf.toString("latin1");
  const out: string[] = [];
  for (let i = s.indexOf("stream"); i >= 0; i = s.indexOf("stream", i + 1)) {
    if (s.startsWith("end", i - 3)) continue;
    let start = i + 6;
    if (s[start] === "\r") start++;
    if (s[start] === "\n") start++;
    const end = s.indexOf("endstream", start);
    if (end < 0) break;
    try {
      out.push(inflateSync(buf.subarray(start, end)).toString("latin1"));
    } catch {
      /* not a compressed stream */
    }
  }
  return out.find((t) => t.includes(" cm\n")) ?? "";
}
const pdfkitPresent = await import("pdfkit" as string).then(
  () => true,
  () => false,
);
if (!pdfkitPresent && process.env.CI) throw new Error("pdfkit is required in CI (optional dependency missing)");

/** The DXF's entities on the planting layer; a group's first value; a HATCH's boundary vertices (its
 *  elevation point, which carries a z, left out), the DXF's y axis turned back to the page's. */
const dxfBand = (s: Scene): DxfEntity[] => dxfEntities(toDxf(s)).filter((e) => e.layer === "L-PLNT");
const grp = (e: DxfEntity, code: number): string | undefined => e.body.find(([c]) => c === code)?.[1];
const dxfPoints = (e: DxfEntity): Point[] =>
  e.body.flatMap(([c, v], i) =>
    c === 10 && e.body[i + 2]?.[0] !== 30 ? [{ x: Number(v), y: -Number(e.body[i + 1]![1]) }] : [],
  );

const DIRECTIONS: Array<[string, Point, Point]> = [
  ["+x", { x: 0, y: 0 }, { x: 4000, y: 0 }],
  ["−x", { x: 4000, y: 0 }, { x: 0, y: 0 }],
  ["+y", { x: 0, y: 0 }, { x: 0, y: 4000 }],
  ["−y", { x: 0, y: 4000 }, { x: 0, y: 0 }],
];
const T = 200;

suite("a straight wall: one band, one thickness wide, on the written side only", () => {
  const cases = DIRECTIONS.flatMap(([name, a, b]) =>
    (["left", "right"] as Side[]).map((side) => ({ name, a, b, side })),
  );
  it.each(cases)("drawn $name, `retaining $side`", ({ a, b, side }) => {
    const src = plan(`  wall id=w garden thickness ${T} retaining ${side} { (${a.x},${a.y}) (${b.x},${b.y}) }`);
    const n = rightNormal(a, b);
    const want = [off(a, n, side, T / 2), off(b, n, side, T / 2), off(b, n, side, 1.5 * T), off(a, n, side, 1.5 * T)];
    const s = sceneOf(src);
    const band = bandOf(s);
    expect(band.map((x) => x.prim.t)).toEqual(["polygon", "hatch"]);
    const outline = band[0]!.prim as Extract<SceneNode["prim"], { t: "polygon" }>;
    const hatch = band[1]!.prim as Extract<SceneNode["prim"], { t: "hatch" }>;
    sameSet(outline.pts, want);
    sameSet(hatch.region[0]!, want);
    expect(hatch.region).toHaveLength(1);
    // Nothing on the other side: a point a thickness off the other face is in no band.
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const other = off(mid, n, side === "right" ? "left" : "right", T);
    const mine = off(mid, n, side, T);
    expect(pointInPolygon(other.x, other.y, outline.pts)).toBe(false);
    expect(pointInPolygon(mine.x, mine.y, outline.pts)).toBe(true);
  });
});

suite("read back from the SVG, the DXF and the PDF: the same segments and the soil fill", () => {
  const SRC = plan(`  wall id=w garden thickness ${T} retaining right { (0,0) (4000,0) }`);
  const RING = [
    { x: 0, y: 100 },
    { x: 4000, y: 100 },
    { x: 4000, y: 300 },
    { x: 0, y: 300 },
  ];

  it("SVG: the tinted outline and the soil pattern over it, in their own layer group", () => {
    const r = compile(SRC, { noCache: true });
    const theme = r.scene!.theme;
    const lines = r.svg.split("\n");
    const at = lines.indexOf(`<g id="L-PLNT" inkscape:groupmode="layer" inkscape:label="L-PLNT">`);
    expect(at).toBeGreaterThan(0);
    const [poly, path, close] = lines.slice(at + 1, at + 4) as [string, string, string];
    expect(close).toBe("</g>");
    expect(poly).toMatch(/^<polygon points="[^"]+" fill="([^"]+)" stroke="([^"]+)"/);
    expect(poly).toContain(`fill="${theme.paving}" stroke="${theme.outdoorStroke}"`);
    sameSet(pairs(numbers(poly.slice(0, poly.indexOf('" fill')))), RING);
    expect(path).toContain('fill="url(#hatch-soil)"');
    sameSet(pairs(numbers(path.slice(0, path.indexOf('" fill')))), RING);
    // The pattern is defined, so the fill resolves.
    expect(lines[1]).toContain('<pattern id="hatch-soil"');
  });

  it("DXF: the outline's four LINEs and a HATCH of the soil pattern, on the planting layer", () => {
    const s = sceneOf(SRC);
    const ents = dxfBand(s);
    const lines = ents.filter((e) => e.type === "LINE");
    expect(lines).toHaveLength(4);
    const ends = lines.flatMap((e) => [
      { x: Number(grp(e, 10)), y: -Number(grp(e, 20)) },
      { x: Number(grp(e, 11)), y: -Number(grp(e, 21)) },
    ]);
    for (const p of ends)
      expect(
        RING.some((q) => near(p, q)),
        JSON.stringify(p),
      ).toBe(true);
    const hatches = ents.filter((e) => e.type === "HATCH");
    expect(hatches).toHaveLength(1);
    sameSet(dxfPoints(hatches[0]!), RING);
    // The pattern is the one an `outdoor soil` surface writes: the same material, by the same table.
    const ground = sceneOf(plan("  outdoor soil at (0,0) size 2000x2000"));
    const groundHatch = dxfBand(ground).find((e) => e.type === "HATCH")!;
    expect(grp(hatches[0]!, 2)).toBe(grp(groundHatch, 2));
  });

  it.skipIf(!pdfkitPresent)("PDF: the same ring, filled with the soil tint and stroked; no poché over it", async () => {
    const s = sceneOf(SRC);
    const ops = pdfOps(await toPdf(s));
    const ring = "0 100 m\n4000 100 l\n4000 300 l\n0 300 l\nh\n";
    // Drawn once: the outline fills and strokes it (`B`); the pattern has no flat stand-in over the tint.
    expect(ops.split(ring)).toHaveLength(2);
    const after = ops.slice(ops.indexOf(ring) + ring.length, ops.indexOf("\nB\n", ops.indexOf(ring)));
    const rgb = (hex: string) => [1, 3, 5].map((i) => String(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
    expect(after).toContain(`${rgb(s.theme.paving)} scn`);
    expect(after).toContain(`${rgb(s.theme.outdoorStroke)} SCN`);
  });
});

suite("a closed wall: a band on every edge, mitred where two edges meet", () => {
  const RING = "(0,0) (6000,0) (6000,4000) (0,4000)";
  it.each(["left", "right"] as Side[])("`retaining %s` on a ring drawn clockwise on the page", (side) => {
    const src = plan(`  wall id=s exterior thickness 300 retaining ${side} { ${RING} close }`);
    const bands = hatchesOf(sceneOf(src));
    expect(bands).toHaveLength(4);
    const pts = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    // Right is inside on every edge of a clockwise ring; left is outside.
    const k = side === "right" ? 1 : -1;
    const corner = (p: Point, d: number): Point => ({
      x: p.x + (p.x === 0 ? k * d : -k * d),
      y: p.y + (p.y === 0 ? k * d : -k * d),
    });
    for (let i = 0; i < 4; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % 4]!;
      sameSet(bands[i]!, [corner(a, 150), corner(b, 150), corner(b, 450), corner(a, 450)]);
      // The next edge's band starts where this one ends: the two share the corner's mitre.
      expect(bands[(i + 1) % 4]!.some((p) => near(p, corner(b, 450)))).toBe(true);
    }
  });

  it("an outside joint too sharp to mitre is cut square on both edges", () => {
    // A hairpin turning ~170°: its mitre would stand ~11.5 offsets from the vertex (MITER_LIMIT is 4).
    const src = plan("  wall id=w garden thickness 200 retaining left { (0,0) (6000,0) (0,1050) }");
    const [first, second] = hatchesOf(sceneOf(src)) as [Point[], Point[]];
    sameSet(first, [
      { x: 0, y: -100 },
      { x: 6000, y: -100 },
      { x: 6000, y: -300 },
      { x: 0, y: -300 },
    ]);
    const n = rightNormal({ x: 6000, y: 0 }, { x: 0, y: 1050 });
    expect(second.some((p) => near(p, off({ x: 6000, y: 0 }, n, "left", 300)))).toBe(true);
  });
});

/**
 * Corners (review SF1): a band never crosses onto the side of a neighbouring edge that earth is not
 * on. Two readings, both stated here from the wall as written:
 * - ANY EDGE: no band point stands on an edge's earth-free side within that edge's reach, that is,
 *   where its foot falls on the edge (or, on an arc, its radial within the sweep) and it lies within
 *   1.5 thicknesses of the centreline. That holds at every INSIDE corner, where the earth is the
 *   corner's wedge.
 * - NEAREST EDGE: every band point stands on the earth side of the edge it is nearest to (either edge
 *   where the two tie, at the vertex). That holds at every corner. At an OUTSIDE corner sharper than
 *   90° the earth wraps round the corner, and a band point just past the vertex is on one edge's
 *   earth side and the other's earth-free side, within its reach, by design: at 60°, the point
 *   100 mm off the second edge, 200 mm along it, is 223 mm off the first edge's earth-free side.
 * Points are read densely: along every edge of each band's ring (an arc's vertices are on the true
 * arc), and, on a straight band, on every chord between two corners, which covers the whole convex
 * piece.
 */
suite("corners: no band crosses onto a neighbour's earth-free side", () => {
  const T = 200;
  const H = T / 2;
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const r3 = (v: number): number => Math.round(v * 1000) / 1000;
  const V = { x: 4000, y: 0 };
  /** The second edge's direction at the vertex: `theta` between the two edges, turning down the page. */
  const second = (theta: number): Point => ({ x: -Math.cos(rad(theta)), y: Math.sin(rad(theta)) });
  /** Points along a ring's edges and, for a convex ring, its chords. */
  const samples = (ring: Point[], chords: boolean): Point[] => {
    const out: Point[] = [];
    const seg = (a: Point, b: Point) => {
      for (let j = 0; j <= 40; j++) out.push({ x: a.x + ((b.x - a.x) * j) / 40, y: a.y + ((b.y - a.y) * j) / 40 });
    };
    for (let i = 0; i < ring.length; i++) seg(ring[i]!, ring[(i + 1) % ring.length]!);
    if (chords) for (const a of ring) for (const b of ring) seg(a, b);
    return out;
  };
  /** The signed distance off an edge's centreline, + on the earth side; undefined beyond its foot. */
  const earthward = (w: RWall, g: ReturnType<typeof segmentsOfWall>[number], p: Point): number | undefined => {
    if (g.arc) {
      if (!arcContainsRay(g.arc, p)) return undefined;
      // Earth away from the centre: right of a clockwise arc is outward.
      const away = g.arc.sweep >= 0 === (w.retaining === "left") ? 1 : -1;
      return away * (Math.hypot(p.x - g.arc.center.x, p.y - g.arc.center.y) - g.arc.r);
    }
    const l = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y);
    const t = ((p.x - g.a.x) * (g.b.x - g.a.x) + (p.y - g.a.y) * (g.b.y - g.a.y)) / l;
    if (t < 0 || t > l) return undefined;
    const n = rightNormal(g.a, g.b);
    const d = (p.x - g.a.x) * n.x + (p.y - g.a.y) * n.y;
    return w.retaining === "right" ? d : -d;
  };
  const anyEdgeCrossings = (w: RWall, rings: Point[][], arcBand: boolean[]): string[] => {
    const segs = segmentsOfWall(w);
    return rings.flatMap((ring, bi) =>
      samples(ring, !arcBand[bi]).flatMap((p) =>
        segs.flatMap((g, ei) => {
          const d = earthward(w, g, p);
          return d !== undefined && d < -1e-6 && d >= -3 * H
            ? [`band ${bi} at ${JSON.stringify(p)}: ${d} off edge ${ei}`]
            : [];
        }),
      ),
    );
  };
  const nearestCrossings = (w: RWall, rings: Point[][], arcBand: boolean[]): string[] => {
    const segs = segmentsOfWall(w);
    return rings.flatMap((ring, bi) =>
      samples(ring, !arcBand[bi]).flatMap((p) => {
        const dist = segs.map((g) => (g.arc ? distPointToArc(p, g.arc) : distPointToSegment(p, g.a, g.b)));
        const min = Math.min(...dist);
        const ok = segs.some((g, ei) => {
          if (dist[ei]! > min + 1e-6) return false;
          if (g.arc) {
            const away = g.arc.sweep >= 0 === (w.retaining === "left") ? 1 : -1;
            return away * (Math.hypot(p.x - g.arc.center.x, p.y - g.arc.center.y) - g.arc.r) >= -1e-6;
          }
          const n = rightNormal(g.a, g.b);
          const d = (p.x - g.a.x) * n.x + (p.y - g.a.y) * n.y;
          return (w.retaining === "right" ? d : -d) >= -1e-6;
        });
        return ok ? [] : [`band ${bi} at ${JSON.stringify(p)}`];
      }),
    );
  };
  /** The drawn band rings (hatch regions) and which are an arc's. */
  const drawn = (src: string) => {
    const s = sceneOf(src);
    const outlines = bandOf(s).filter((n) => n.prim.t !== "hatch");
    return { rings: hatchesOf(s), arcBand: outlines.map((n) => n.prim.t === "path") };
  };

  // Inside: `retaining right` (the turn heads down the page, into the right side); outside: left.
  const CORNERS = [90, 60, 30, 10].flatMap((theta) =>
    (["right", "left"] as Side[]).map((side) => ({ theta, side, where: side === "right" ? "inside" : "outside" })),
  );

  it.each(CORNERS)("two straight edges at $theta°, $where", ({ theta, side, where }) => {
    for (const len of [4000, 500]) {
      const d = second(theta);
      const end = { x: r3(V.x + len * d.x), y: r3(V.y + len * d.y) };
      const src = plan(`  wall id=w garden thickness ${T} retaining ${side} { (0,0) (4000,0) (${end.x},${end.y}) }`);
      const w = wallsOf(src)[0]!;
      const { rings, arcBand } = drawn(src);
      // Both draw, but for a short edge in a sharp inside corner, which the corner closes off: at 10°
      // its band would start 300/tan(5°) ≈ 3.4 m along a 500 mm edge.
      expect(rings).toHaveLength(where === "inside" && theta === 10 && len === 500 ? 1 : 2);
      if (where === "inside") expect(anyEdgeCrossings(w, rings, arcBand)).toEqual([]);
      expect(nearestCrossings(w, rings, arcBand)).toEqual([]);
    }
  });

  it.each(CORNERS)(
    "a straight edge into an arc at $theta°, $where, and the same wall walked back",
    ({ theta, side, where }) => {
      const d = second(theta);
      const R = 3000;
      // Curving towards the first edge (`cw`: the centre on the right of travel) or away from it; a
      // curve towards it turns less than the corner, or the wall would cross itself.
      for (const dir of ["cw", "ccw"] as const) {
        const sweep = rad(dir === "cw" ? Math.min(40, theta / 2) : 40);
        const cs = dir === "cw" ? 1 : -1;
        const n = { x: -d.y * cs, y: d.x * cs };
        const c = { x: V.x + n.x * R, y: V.y + n.y * R };
        const a0 = Math.atan2(V.y - c.y, V.x - c.x) + cs * sweep;
        const end = { x: r3(c.x + R * Math.cos(a0)), y: r3(c.y + R * Math.sin(a0)) };
        const back = side === "right" ? "left" : "right";
        for (const src of [
          plan(
            `  wall id=w garden thickness ${T} retaining ${side} { (0,0) (4000,0) arc (${end.x},${end.y}) radius ${R} ${dir} }`,
          ),
          plan(
            `  wall id=w garden thickness ${T} retaining ${back} { (${end.x},${end.y}) arc (4000,0) radius ${R} ${dir === "cw" ? "ccw" : "cw"} (0,0) }`,
          ),
        ]) {
          const w = wallsOf(src)[0]!;
          expect(segmentsOfWall(w).filter((g) => g.arc)).toHaveLength(1);
          const { rings, arcBand } = drawn(src);
          // An arc curling into a sharp inside corner whose 1.5-thickness offset never meets the straight
          // edge's (at 30° the offset circle, r 2700, stands 2898 from that offset line) leaves no point
          // as far from both: neither band at that corner draws.
          expect(rings).toHaveLength(where === "inside" && dir === "cw" && theta <= 30 ? 0 : 2);
          if (where === "inside") expect(anyEdgeCrossings(w, rings, arcBand)).toEqual([]);
          expect(nearestCrossings(w, rings, arcBand)).toEqual([]);
        }
      }
    },
  );

  it("the review's two repros: each band stops on the corner's bisector", () => {
    // A ~10° inside corner: the first band ends where its offsets meet the second edge's.
    const a = wallsOf(plan("  wall id=w exterior thickness 200 retaining right { (0,0) (4000,0) (0,700) }"))[0]!;
    const [r1, r2] = hatchesOf(
      sceneOf(plan("  wall id=w exterior thickness 200 retaining right { (0,0) (4000,0) (0,700) }")),
    ) as [Point[], Point[]];
    // The bisector's points at 100 and 300 off both edges, stated from the wall: V + k·(n1 + n2)/(1 + d1·d2).
    const [p, q] = [a.points[1]!, a.points[2]!];
    const d2 = { x: (q.x - p.x) / Math.hypot(q.x - p.x, q.y - p.y), y: (q.y - p.y) / Math.hypot(q.x - p.x, q.y - p.y) };
    const n1 = { x: 0, y: 1 };
    const n2 = rightNormal(p, q);
    const m = { x: (n1.x + n2.x) / (1 + d2.x), y: (n1.y + n2.y) / (1 + d2.x) };
    const at = (k: number): Point => ({ x: p.x + m.x * k, y: p.y + m.y * k });
    sameSet(r1, [{ x: 0, y: 100 }, at(100), at(300), { x: 0, y: 300 }]);
    expect(r2.some((v) => near(v, at(100))) && r2.some((v) => near(v, at(300)))).toBe(true);
    // A 60° corner, 300 thick: no point of either band past the other edge's face.
    const src = plan("  wall id=w exterior thickness 300 retaining right { (0,3000) (4000,3000) (3500,3866) }");
    const w = wallsOf(src)[0]!;
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(anyEdgeCrossings(w, rings, arcBand)).toEqual([]);
  });

  it("an outside corner mitres within the limit however short the edge (review NIT5)", () => {
    // 90°, outside, a 250 mm edge: the mitre stands 450 along each edge, more than the short edge,
    // and is still drawn (an outside mitre lengthens a band; it cannot close one off).
    const src = plan("  wall id=w garden thickness 300 retaining left { (0,0) (4000,0) (4000,250) }");
    const [first, second] = hatchesOf(sceneOf(src)) as [Point[], Point[]];
    expect(first.some((v) => near(v, { x: 4450, y: -450 }))).toBe(true);
    expect(second.some((v) => near(v, { x: 4450, y: -450 }))).toBe(true);
    expect(second.some((v) => near(v, { x: 4450, y: 250 }))).toBe(true);
  });
});

suite("an arc wall: the band is concentric, its outline true arcs", () => {
  const SRC = (side: Side) =>
    plan(`  wall id=w garden thickness ${T} retaining ${side} { (0,0) arc (4000,0) radius 2500 }`);

  it.each(["left", "right"] as Side[])("`retaining %s`", (side) => {
    const w = wallsOf(SRC(side))[0]!;
    const arc = w.arcs![0]!;
    const c = arc.center;
    // Whether the written side faces the centre, read off the chord: the side the centre lies on.
    const n = rightNormal({ x: 0, y: 0 }, { x: 4000, y: 0 });
    const centreSide: Side = c.x * n.x + c.y * n.y > 0 ? "right" : "left";
    const sign = side === centreSide ? -1 : 1;
    const radii = [arc.r + sign * (T / 2), arc.r + sign * 1.5 * T].sort((p, q) => p - q);
    const s = sceneOf(SRC(side));
    const band = bandOf(s);
    expect(band.map((x) => x.prim.t)).toEqual(["path", "hatch"]);
    const path = band[0]!.prim as Extract<SceneNode["prim"], { t: "path" }>;
    const arcs = path.loops[0]!.edges.flatMap((e) => (e.t === "arc" ? [e] : []));
    expect(arcs.length).toBeGreaterThanOrEqual(2);
    for (const e of arcs) {
      expect(near(e.center, c)).toBe(true);
      expect(radii.some((r) => Math.abs(r - e.r) < 1e-9)).toBe(true);
    }
    // The pattern's ring lies between the two radii.
    const ring = (band[1]!.prim as Extract<SceneNode["prim"], { t: "hatch" }>).region[0]!;
    for (const p of ring) {
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      expect(d).toBeGreaterThan(radii[0]! - 1e-6);
      expect(d).toBeLessThan(radii[1]! + 1e-6);
    }
    // SVG: the outline's `A` commands carry the two radii.
    const svg = compile(SRC(side), { noCache: true }).svg;
    const d = svg.split("\n").find((l) => l.startsWith("<path") && l.includes(`stroke="${s.theme.outdoorStroke}"`))!;
    const svgRadii = [...d.matchAll(/A (-?[\d.]+) /g)].map((m) => Number(m[1]));
    expect(svgRadii.length).toBe(arcs.length);
    for (const r of svgRadii) expect(radii.some((q) => Math.abs(q - r) < 0.01)).toBe(true);
    // DXF: native ARCs of the two radii, the two radial LINEs, and the HATCH.
    const ents = dxfBand(s);
    const dxfArcs = ents.filter((e) => e.type === "ARC");
    expect(dxfArcs.length).toBe(arcs.length);
    for (const e of dxfArcs) expect(radii.some((q) => Math.abs(q - Number(grp(e, 40))) < 0.01)).toBe(true);
    expect(ents.filter((e) => e.type === "LINE")).toHaveLength(2);
    expect(ents.filter((e) => e.type === "HATCH")).toHaveLength(1);
  });

  it.skipIf(!pdfkitPresent)("PDF: the band path starts on the inner arc and curves", async () => {
    const s = sceneOf(SRC("left"));
    const path = bandOf(s)[0]!.prim as Extract<SceneNode["prim"], { t: "path" }>;
    const ops = pdfOps(await toPdf(s));
    const { x, y } = path.loops[0]!.start;
    const start = ops.indexOf(`${Number(x.toFixed(6))} ${Number(y.toFixed(6))} m\n`);
    expect(start).toBeGreaterThan(0);
    const body = ops.slice(start, ops.indexOf("\nB\n", start));
    expect(body).toMatch(/ c\n/);
  });
});

suite("a mirrored placement: the band mirrors with the wall, the soil on the same face", () => {
  const SRC = plan(
    [
      "  component bank() {",
      "    wall id=w garden thickness 200 retaining right { (0,0) (4000,0) }",
      '    room id=soil at (0,0) size 4000x2000 label "Soil" uses storage',
      "  }",
      "  place bank() as plain at (0,0)",
      "  place bank() as mx at (10000,0) mirror x",
      "  place bank() as my at (20000,10000) mirror y",
    ].join("\n"),
  );

  it("each instance's band lies over its own soil room, never on the other side of its wall", () => {
    const s = sceneOf(SRC);
    const rooms = resolvePlan(SRC).ir!.elements.filter((e) => e.kind === "room") as Array<{
      id: string;
      at: Point;
      size: { w: number; h: number };
    }>;
    const bands = hatchesOf(s);
    expect(bands).toHaveLength(3);
    const walls = wallsOf(SRC);
    walls.forEach((w, i) => {
      const room = rooms.find((r) => r.id === w.id.replace(/\.w$/, ".soil"))!;
      const ring = [
        room.at,
        { x: room.at.x + room.size.w, y: room.at.y },
        { x: room.at.x + room.size.w, y: room.at.y + room.size.h },
        { x: room.at.x, y: room.at.y + room.size.h },
      ];
      const mid = { x: (w.points[0]!.x + w.points[1]!.x) / 2, y: (w.points[0]!.y + w.points[1]!.y) / 2 };
      const n = rightNormal(w.points[0]!, w.points[1]!);
      const inBand = off(mid, n, w.retaining!, T);
      expect(pointInPolygon(inBand.x, inBand.y, bands[i]!), w.id).toBe(true);
      expect(pointInPolygon(inBand.x, inBand.y, ring), w.id).toBe(true);
      const across = off(mid, n, w.retaining === "left" ? "right" : "left", T);
      expect(pointInPolygon(across.x, across.y, bands[i]!), w.id).toBe(false);
    });
  });

  it("DXF: the mirrored instances' HATCH rings are the plain one's, reflected", () => {
    const hatches = dxfBand(sceneOf(SRC))
      .filter((e) => e.type === "HATCH")
      .map(dxfPoints);
    expect(hatches).toHaveLength(3);
    const [plain, mx, my] = hatches as [Point[], Point[], Point[]];
    sameSet(
      mx,
      plain.map((p) => ({ x: 10000 - p.x, y: p.y })),
    );
    sameSet(
      my,
      plain.map((p) => ({ x: 20000 + p.x, y: 10000 - p.y })),
    );
  });
});

suite("what the band is not", () => {
  const WALL = "  wall id=w garden thickness 200 retaining right { (0,0) (4000,0) }";

  it("no legend row: the legend lists what it lists without the marker", () => {
    const body = (mark: string) =>
      plan(`  wall id=w garden thickness 200${mark} { (0,0) (4000,0) }\n  room id=r at (0,0) size 4000x3000\n  legend`);
    // The words only: the band widens the drawing, so the table stands elsewhere on the page.
    const text = (s: Scene) =>
      s.nodes.flatMap((n) => (n.layer === "annotations" && n.prim.t === "text" ? [n.prim.value] : []));
    const marked = sceneOf(body(" retaining left"));
    const plain = sceneOf(body(" ".repeat(" retaining left".length)));
    expect(text(marked)).toEqual(text(plain));
    expect(text(plain).length).toBeGreaterThan(1);
    // The scene still defines the pattern its band fills with.
    expect(marked.hatches.map((h) => h.material).sort()).toEqual(
      [...plain.hatches.map((h) => h.material), "soil"].sort(),
    );
  });

  it("nothing from terrain: a surveyed site leaves the band where the wall and the side put it", () => {
    const terrain = "  site { terrain { tri (-5000,-5000,0) (9000,-5000,2000) (-5000,9000,-800) } }";
    const without = compile(plan(WALL), { noCache: true }).svg;
    const withTerrain = compile(plan(`${terrain}\n${WALL}`), { noCache: true }).svg;
    expect(withTerrain).toBe(without);
  });

  it("a wall without the marker, or whose marker was refused, draws no band", () => {
    expect(bandOf(sceneOf(plan("  wall id=w garden thickness 200 { (0,0) (4000,0) }")))).toEqual([]);
    const pair = plan(
      "  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 4000x3000\n  wall id=p partition thickness 100 retaining left between a and b",
    );
    expect(compile(pair, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_RETAINING_SIDE");
    // `compile()` draws nothing past an error, so the refused wall is drawn the way the scene builder
    // takes it, past the gate: its marker set nothing, and it draws no band.
    const ir = resolve(parse(pair).plan!).ir;
    expect(ir.walls.map((w) => w.retaining)).toEqual([undefined]);
    expect(ir.walls).toHaveLength(1);
    expect(bandOf(toScene(ir))).toEqual([]);
  });
});

suite("the drawing budget and the extent cover the band", () => {
  const SHAPES = [
    "  wall id=w garden thickness 200 retaining right { (0,0) (4000,0) }",
    "  wall id=w garden thickness 200 retaining left { (0,0) (4000,0) }",
    "  wall id=w exterior thickness 300 retaining left { (0,0) (6000,0) (6000,4000) (0,4000) close }",
    "  wall id=w exterior thickness 300 retaining right { (0,0) (6000,0) (6000,4000) (0,4000) close }",
    "  wall id=w garden thickness 200 retaining left { (0,0) arc (4000,0) radius 2500 }",
    "  wall id=w garden thickness 200 retaining right { (0,0) arc (4000,0) radius 2500 (4000,3000) }",
    "  wall id=w garden thickness 1200 retaining right { (0,0) arc (2000,0) radius 1000 }",
    "  wall id=w garden thickness 200 retaining left { (0,0) (6000,0) (0,1050) }",
  ];
  const def = BUILTIN_REGISTRY.byKind.get("wall")!;

  it.each(SHAPES)("%s", (shape) => {
    const src = plan(shape);
    const w = wallsOf(src)[0]!;
    const s = sceneOf(src);
    const ink: Point[] = bandOf(s).flatMap((n) => {
      const p = n.prim;
      if (p.t === "polygon") return p.pts;
      if (p.t === "hatch") return p.region.flat();
      if (p.t === "path") return pathExtentPoints(p);
      throw new Error(`unexpected ${p.t}`);
    });
    expect(ink.length).toBeGreaterThan(0);
    const b = def.bounds(w);
    const xs = b.map((p) => p.x);
    const ys = b.map((p) => p.y);
    for (const p of ink) {
      expect(p.x).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-9);
      expect(p.x).toBeLessThanOrEqual(Math.max(...xs) + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(Math.min(...ys) - 1e-9);
      expect(p.y).toBeLessThanOrEqual(Math.max(...ys) + 1e-9);
    }
    // Every node the wall's own `render` draws (its poché, face and band) is within its estimate.
    const rendered = def.render(w, { theme: s.theme, sizes: s.sizes, bounds: s.bounds, fmt: String } as never);
    expect(drawUnits(w, BUILTIN_REGISTRY) - b.length).toBeGreaterThanOrEqual(rendered.length);
    expect(rendered.filter((n) => n.layerName === "L-PLNT")).toEqual(bandOf(s));
  });

  it("a straight band's extent reaches exactly 1.5 thicknesses off the centreline", () => {
    const w = wallsOf(plan(SHAPES[0]!))[0]!;
    expect(Math.max(...def.bounds(w).map((p) => p.y))).toBe(300);
    expect(Math.min(...def.bounds(w).map((p) => p.y))).toBe(-100);
  });
});
