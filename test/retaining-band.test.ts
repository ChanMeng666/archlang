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

import { resolve, resolveAll, resolvePlan } from "../src/resolve-full.js";
import { inflateSync } from "node:zlib";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, registerElement } from "../src/index.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import { link } from "../src/import.js";
import { NULL_WORLD } from "../src/world.js";
import { soilBands } from "../src/elements/wall-soil-band.js";
import { parse } from "../src/parser.js";
import { toScene } from "../src/scene-plain.js";
import { drawUnits } from "../src/draw-budget.js";
import { compileWork } from "./helpers/compile-work.js";
import { toDxf } from "../src/export/dxf.js";
import { toPdf } from "../src/export/pdf.js";
import { arcContainsRay, arcOffset, arcSteps, arcTessellate, distPointToArc } from "../src/geometry/arc.js";
import { distPointToSegment, pointInPolygon } from "../src/geometry/polygon.js";
import { segmentsOfWall } from "../src/geometry.js";
import type { RWall } from "../src/ir.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { type DxfEntity, dxfEntities } from "./helpers/dxf.js";
import { arcEdgeSweep, pathExtentPoints } from "./helpers/glyph-extent.js";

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
    // Drawn twice: the outline fills and strokes it (`B`), then the soil pattern is painted through
    // it as a clip (card RM9.114 (2): a ground surface's PDF draws the SVG's pattern). No flat
    // stand-in covers the tint.
    expect(ops.split(ring)).toHaveLength(3);
    // The colours are set after the paint before, and nothing stands between the ring and its own (RM9.914).
    const at = ops.indexOf(ring);
    expect(ops.slice(at + ring.length)).toMatch(/^B\n/);
    const before = ops.slice(Math.max(...["f", "S", "B"].map((p) => ops.lastIndexOf(`\n${p}\n`, at - 2))), at);
    const rgb = (hex: string) => [1, 3, 5].map((i) => String(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
    expect(before).toContain(`${rgb(s.theme.paving)} scn`);
    expect(before).toContain(`${rgb(s.theme.outdoorStroke)} SCN`);
    const clip = ops.indexOf(ring, ops.indexOf(ring) + ring.length) + ring.length;
    expect(ops.slice(clip)).toMatch(/^W n\n/);
    const painted = ops.slice(clip, ops.indexOf("\nQ\n", clip));
    expect(painted).toMatch(/ \/P\d+ scn\n[-\d. ]+ re\nf$/);
    expect(painted).not.toContain(`${rgb(s.theme.pocheBase)} scn`);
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
 * arc), and on a 41 × 41 grid over the ring's box, every grid point inside the ring. A band cut ray
 * by ray (RM9.113) need not be convex, so the grid, not the chords between corners, covers its inside.
 */
suite("corners: no band crosses onto a neighbour's earth-free side", () => {
  const T = 200;
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const r3 = (v: number): number => Math.round(v * 1000) / 1000;
  const V = { x: 4000, y: 0 };
  /** The second edge's direction at the vertex: `theta` between the two edges, turning down the page. */
  const second = (theta: number): Point => ({ x: -Math.cos(rad(theta)), y: Math.sin(rad(theta)) });
  /**
   * Points along a ring's edges (41 on each, or one every `step` mm), and every point of a 41 × 41
   * grid over its box that is inside it.
   */
  const samples = (ring: Point[], step = 0): Point[] => {
    const out: Point[] = [];
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
      const k = step > 0 ? Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step)) : 40;
      for (let j = 0; j <= k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k });
    }
    const xs = ring.map((p) => p.x);
    const ys = ring.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let i = 0; i <= 40; i++)
      for (let j = 0; j <= 40; j++) {
        const p = { x: x0 + ((x1 - x0) * i) / 40, y: y0 + ((y1 - y0) * j) / 40 };
        if (pointInPolygon(p.x, p.y, ring)) out.push(p);
      }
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
  const anyEdgeCrossings = (w: RWall, rings: Point[][], step = 0): string[] => {
    const segs = segmentsOfWall(w);
    return rings.flatMap((ring, bi) =>
      samples(ring, step).flatMap((p) =>
        segs.flatMap((g, ei) => {
          const d = earthward(w, g, p);
          return d !== undefined && d < -1e-6 && d >= -1.5 * w.thickness
            ? [`band ${bi} at ${JSON.stringify(p)}: ${d} off edge ${ei}`]
            : [];
        }),
      ),
    );
  };
  const nearestCrossings = (w: RWall, rings: Point[][], step = 0): string[] => {
    const segs = segmentsOfWall(w);
    return rings.flatMap((ring, bi) =>
      samples(ring, step).flatMap((p) => {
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
      const { rings } = drawn(src);
      // Both draw, but for a short edge in a sharp inside corner, which the corner closes off: at 10°
      // its band would start 300/tan(5°) ≈ 3.4 m along a 500 mm edge.
      expect(rings).toHaveLength(where === "inside" && theta === 10 && len === 500 ? 1 : 2);
      if (where === "inside") expect(anyEdgeCrossings(w, rings)).toEqual([]);
      expect(nearestCrossings(w, rings)).toEqual([]);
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
          // edge's (at 30° the offset circle, r 2700, stands 2898 from that offset line) is cut ray by ray
          // (RM9.113): both bands still draw. At 10° the 5° arc's earth wedge is never 200 wide (its circle
          // dips R(1 − cos 10°) ≈ 46 below the first edge), so every point of its band is inside the first
          // wall or on that wall's earth-free side: the arc's band draws nothing, the straight one draws.
          const closed = where === "inside" && dir === "cw" && theta === 10;
          expect(rings).toHaveLength(closed ? 1 : 2);
          if (closed) expect(arcBand).toEqual([false]);
          if (where === "inside") expect(anyEdgeCrossings(w, rings)).toEqual([]);
          expect(nearestCrossings(w, rings)).toEqual([]);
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
    const { rings } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(anyEdgeCrossings(w, rings)).toEqual([]);
  });

  /** `(0,0) (4000,0)`, then a `cw` arc of radius `R` sweeping `sweep`° from the corner at `theta`°. */
  const lineArc = (t: number, R: number, theta: number, sweep: number): string => {
    const d = second(theta);
    const c = { x: V.x - d.y * R, y: V.y + d.x * R };
    const a0 = Math.atan2(V.y - c.y, V.x - c.x) + rad(sweep);
    const end = `(${r3(c.x + R * Math.cos(a0))},${r3(c.y + R * Math.sin(a0))})`;
    return plan(`  wall id=w garden thickness ${t} retaining right { (0,0) (4000,0) arc ${end} radius ${R} cw }`);
  };

  it("an arc corner whose 1.5-thickness offsets never meet: both bands end on the point as far from both (RM9.113)", () => {
    // The card's repro, which drew no band at all: the arc's circle dips only 402 below the first edge.
    const src = plan(
      "  wall id=w garden thickness 300 retaining right { (0,0) (4000,0) arc (2761,391) radius 3000 cw }",
    );
    const w = wallsOf(src)[0]!;
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(arcBand).toEqual([false, false]);
    expect(anyEdgeCrossings(w, rings)).toEqual([]);
    expect(nearestCrossings(w, rings)).toEqual([]);
    // The straight band keeps its whole width at its free end, and both bands end where the two inner
    // offsets cross (150 off the first edge and 150 inside the arc), the crossing nearer the corner.
    const arc = segmentsOfWall(w)[1]!.arc!;
    const { center: c, r } = arc;
    const ph = { x: c.x + Math.sqrt((r - 150) ** 2 - (150 - c.y) ** 2), y: 150 };
    const close = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-3;
    expect(rings[0]!.some((p) => near(p, { x: 0, y: 150 })) && rings[0]!.some((p) => near(p, { x: 0, y: 450 }))).toBe(
      true,
    );
    for (const ring of rings)
      expect(
        ring.some((p) => close(p, ph)),
        JSON.stringify(ph),
      ).toBe(true);
  });

  it.each<[number, number, number]>([
    [3000, 30, 2],
    [3000, 45, 2],
    [3000, 45.6, 2],
    [3000, 46, 2],
    [3000, 60, 2],
    [1500, 45, 2],
    [1500, 45.6, 2],
    [1500, 46, 2],
    [1500, 60, 2],
    // The arc's circle dips R(1 − cos 30°) ≈ 201 below the first edge, less than a thickness: no point
    // of the arc's band is outside the first wall and on its earth side, so only the straight one draws.
    [1500, 30, 1],
  ])("either side of the threshold: R %i, %f°, 300 thick, a 25° arc draws %i bands", (R, theta, count) => {
    const src = lineArc(300, R, theta, 25);
    const w = wallsOf(src)[0]!;
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(count);
    if (count === 1) expect(arcBand).toEqual([false]);
    expect(anyEdgeCrossings(w, rings)).toEqual([]);
    expect(nearestCrossings(w, rings)).toEqual([]);
  });

  /** A `d1` arc of radius `R1` sweeping `s1`° into the corner (4000,0), heading +x there; then a `d2`
   *  arc of `R2` sweeping `s2`° from it at `theta`°. */
  const arcArc = (R1: number, s1: number, d1: string, theta: number, R2: number, s2: number, d2: string): string => {
    const k1 = d1 === "cw" ? 1 : -1;
    const c1 = { x: V.x, y: V.y + k1 * R1 };
    const a1 = Math.atan2(V.y - c1.y, V.x - c1.x) - k1 * rad(s1);
    const start = `(${r3(c1.x + R1 * Math.cos(a1))},${r3(c1.y + R1 * Math.sin(a1))})`;
    const d = second(theta);
    const k2 = d2 === "cw" ? 1 : -1;
    const c2 = { x: V.x - d.y * k2 * R2, y: V.y + d.x * k2 * R2 };
    const a2 = Math.atan2(V.y - c2.y, V.x - c2.x) + k2 * rad(s2);
    const end = `(${r3(c2.x + R2 * Math.cos(a2))},${r3(c2.y + R2 * Math.sin(a2))})`;
    return plan(
      `  wall id=w garden thickness 300 retaining right { ${start} arc (4000,0) radius ${R1} ${d1} arc ${end} radius ${R2} ${d2} }`,
    );
  };

  it.each<[number, string, number, string]>([
    [40000, "cw", 3000, "ccw"],
    [40000, "ccw", 3000, "ccw"],
    [3000, "ccw", 40000, "cw"],
    [3000, "ccw", 40000, "ccw"],
    [40000, "cw", 40000, "ccw"],
    [40000, "ccw", 40000, "cw"],
  ])("two arcs at a 4.8° inside corner: R %i %s into R %i %s, both draw", (R1, d1, R2, d2) => {
    const sweep = (R: number) => Math.min(30, (8000 / R) * (180 / Math.PI));
    const src = arcArc(R1, sweep(R1), d1, 4.8, R2, sweep(R2), d2);
    const w = wallsOf(src)[0]!;
    expect(segmentsOfWall(w).filter((g) => g.arc)).toHaveLength(2);
    const { rings } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(anyEdgeCrossings(w, rings)).toEqual([]);
    expect(nearestCrossings(w, rings)).toEqual([]);
  });

  it("an arc band a cut closes off short of its outer offset ends in a point, as a straight one does (RM9.113 (2))", () => {
    // A 349 mm arc between two inside corners (turning 60° and 30°): both cuts meet, but the outer
    // offset's two cuts cross. It used to draw nothing; its straight chord drew a triangle.
    const pts = (mid: string) =>
      plan(`  wall id=w garden thickness 300 retaining right { (0,0) (4000,0) ${mid} (3626.389,3270.383) }`);
    const src = pts("arc (4147.334,315.96) radius 2000 cw");
    const w = wallsOf(src)[0]!;
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(3);
    expect(arcBand).toEqual([false, false, false]);
    expect(anyEdgeCrossings(w, rings)).toEqual([]);
    expect(nearestCrossings(w, rings)).toEqual([]);
    // Every point of the arc's band is between its inner offset and its outer one, short of the outer.
    const { center: c, r } = segmentsOfWall(w)[1]!.arc!;
    const depth = rings[1]!.map((p) => r - Math.hypot(p.x - c.x, p.y - c.y));
    expect(Math.min(...depth)).toBeGreaterThan(150 - 1e-6);
    expect(Math.max(...depth)).toBeLessThan(450 - 1);
    // The chord's band, drawn the closed-form way, is a triangle.
    const chord = hatchesOf(sceneOf(pts("(4147.334,315.96)")));
    expect(chord).toHaveLength(3);
    expect(chord[1]).toHaveLength(3);
  });

  // Long, flat arcs, the outline sampled every 4 mm (RM9.113 review): a chord across 7.5° of a 100 m
  // arc sags 214 mm, past the centreline of a 200 wall, so a band cut ray by ray keeps a point often
  // enough that no chord sags more than h/16. `any`: every corner inside, so the any-edge check holds
  // too; a hairpin, or a closed ring with an outside corner, holds the nearest-edge one only.
  it.each<[string, string, number, boolean]>([
    [
      "the review's R 100 m repro",
      "thickness 200 retaining right { (-13364.818,-1519.225) arc (4000,0) radius 100000 ccw arc (3517.037,129.41) radius 500 cw }",
      1,
      true,
    ],
    [
      "R 50 m into a straight edge at 4°",
      "thickness 100 retaining right { (0,0) (4000,0) arc (-360.444,114.182) radius 50000 cw }",
      2,
      true,
    ],
    [
      "R 100 m into a straight edge at 3°",
      "thickness 200 retaining right { (0,0) (4000,0) arc (-2978.836,121.816) radius 100000 cw }",
      1,
      true,
    ],
    [
      "a hairpin from R 50 m into R 500",
      "thickness 100 retaining right { (-4682.409,-759.612) arc (4000,0) radius 50000 ccw arc (3745.936,-49.385) radius 500 cw }",
      2,
      false,
    ],
    [
      "the review's closed R 800 / R 25 m ring",
      "thickness 500 retaining left { (3861.081,-1587.846) arc (4000,0) radius 800 ccw arc (3436.008,546.546) radius 25000 cw close }",
      3,
      false,
    ],
  ])("%s: no point of the drawn outline crosses its wall", (_name, wall, count, any) => {
    const src = plan(`  wall id=w garden ${wall}`);
    const w = wallsOf(src)[0]!;
    const { rings } = drawn(src);
    expect(rings).toHaveLength(count);
    expect(nearestCrossings(w, rings, 4)).toEqual([]);
    if (any) expect(anyEdgeCrossings(w, rings, 4)).toEqual([]);
  });

  it("the rays are counted as drawing work, and a plan whose corners all meet counts none", () => {
    const work = (wall: string): number => compileWork(plan(`  wall id=w garden ${wall}`)).soilBandTests;
    expect(work("thickness 300 retaining right { (0,0) (4000,0) arc (2761,391) radius 3000 cw }")).toBeGreaterThan(0);
    expect(work("thickness 300 retaining right { (0,0) (4000,0) arc (2761,391) radius 3000 cw }")).toBeLessThan(5000);
    expect(work("thickness 200 retaining left { (0,0) (4000,0) arc (8000,0) radius 2500 (8000,3000) }")).toBe(0);
    expect(work("thickness 200 { (0,0) (4000,0) arc (2761,391) radius 3000 cw }")).toBe(0);
  });

  // The review's worst case (RM9.113 follow-up): a 20 m edge and a 1 km-radius arc folded back 95 mm
  // under it, 10 thick, so the rays of both bands are cut along their whole length at h/2 apart, up to
  // the 4,096-ray cap.
  const WORST = (k: number): string => {
    const y = (v: number): number => Math.round((v + 500 * k) * 1000) / 1000;
    return `  wall id=w${k} garden thickness 10 retaining right { (-16000,${y(0)}) (4000,${y(0)}) arc (-15999.44,${y(-95.278)}) radius 1000000 cw }`;
  };
  /** The steps a source's whole resolution spends (`test/step-budget.test.ts`'s reading). */
  const stepsOf = (src: string): number =>
    evaluationSteps(
      resolveAll(link(parse(src).plan!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD),
    );

  it("the rays are charged to the step meter, a step a test, and a wall's bands are computed once", () => {
    const one = plan(WORST(0));
    const tests = compileWork(one).soilBandTests;
    // The ceiling a wall's tests are held to: this worst case found, with room for nothing more.
    expect(tests).toBeGreaterThan(100_000);
    expect(tests).toBeLessThanOrEqual(150_000);
    // Charged once in the resolution (the range check reads the wall's bounds), one step a test.
    expect(stepsOf(one) - stepsOf(one.replace(" retaining right", ""))).toBe(tests);
    // A `paper` plan reads the bands a second time under the same meter, for the sheet's extent:
    // that read is the memo's, and charges nothing.
    const paper = plan(`  paper A1 landscape\n${WORST(0)}`);
    expect(stepsOf(paper) - stepsOf(paper.replace(" retaining right", ""))).toBe(tests);
    // The drawing counts that one computation per wall; every later read is the same bands.
    expect(compileWork(plan(`${WORST(0)}\n${WORST(1)}`)).soilBandTests).toBe(2 * tests);
    const w = wallsOf(one)[0]!;
    expect(soilBands(w)).toBe(soilBands(w));
  });

  it("a plan of many such walls stops at the step budget, at the wall that crossed it, in describe() too", () => {
    const n = 40;
    const src = plan(Array.from({ length: n }, (_, k) => WORST(k)).join("\n"));
    const tests = compileWork(plan(WORST(0))).soilBandTests;
    const base = stepsOf(src.replaceAll(" retaining right", ""));
    const k = Math.floor((MAX_EVAL_STEPS - base) / tests);
    expect(k).toBeLessThan(n);
    expect(describe(src).ok).toBe(false);
    const errs = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    expect(src.slice(errs[0]!.span!.start)).toMatch(new RegExp(`^wall id=w${k} `));
    // A plan's own wall names no instance.
    expect(errs[0]!.instance).toBeUndefined();
    expect(errs[0]!.relatedSpans).toBeUndefined();
  }, 30_000);

  it("a component's wall that crosses it names the placed instance and points at its `place` (RM9.116)", () => {
    const walls = Array.from({ length: 20 }, (_, k) => WORST(k)).join("\n");
    const src = plan(
      `  component bank() {\n${walls}\n  }\n  component yard() {\n    place bank() as inner at (0,0)\n  }\n` +
        "  place yard() as a at (0,0)\n  place yard() as b at (0,20000)",
    );
    const errs = compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
    expect(errs.map((d) => d.code)).toEqual(["E_STEP_LIMIT"]);
    const [e] = errs;
    expect(src.slice(e!.span!.start)).toMatch(/^wall id=w\d+ garden/);
    expect([e!.instance, e!.component]).toEqual(["b.inner", "bank"]);
    expect(e!.relatedSpans?.map((r) => [r.message, src.slice(r.span.start, r.span.end)])).toEqual([
      ['in instance "b.inner" placed here', "place bank() as inner at (0,0)"],
    ]);
  }, 30_000);

  // RM9.122 (2): an instance reads its descendants' walls as copies carried into its own frame
  // (`descendantView`), and its own walls in the component's frame before they are carried to the
  // plan's. A plugin element that measures the walls it stands among (each wall's `bounds()`, which
  // reads the soil band) crosses the budget on such a copy, never on the plan's: the report named no
  // instance there. It names the instance whose body holds the wall, as the plan's copy does.
  it("a crossing on a descendant's copy, or on a component's wall in its own frame, names the instance", () => {
    const column = BUILTIN_DEFS.find((d) => d.kind === "column")!;
    const wallDef = BUILTIN_DEFS.find((d) => d.kind === "wall")!;
    /** Set while the surveyor reads the walls; a crossing there leaves it set (the read never ends). */
    let surveying = false;
    const surveyor = registerElement({
      ...column,
      resolve(node, ctx) {
        surveying = true;
        for (const w of ctx.walls) wallDef.bounds(w);
        surveying = false;
        return column.resolve(node, ctx);
      },
    });
    const walls = Array.from({ length: 45 }, (_, k) => WORST(k)).join("\n");
    const col = "    column id=c at (0,-3000) size 300x300";
    for (const where of ["yard", "bank"]) {
      const src = plan(
        `  component bank() {\n${walls}\n${where === "bank" ? col : ""}\n  }\n` +
          `  component yard() {\n    place bank() as inner at (0,0)\n${where === "yard" ? col : ""}\n  }\n` +
          "  place yard() as a at (0,0)",
      );
      surveying = false;
      const errs = compile(src, { plugins: [surveyor], noCache: true }).diagnostics.filter(
        (d) => d.severity === "error",
      );
      expect(
        errs.map((d) => d.code),
        where,
      ).toEqual(["E_STEP_LIMIT"]);
      const [e] = errs;
      // Non-vacuity: the budget ran out while the surveyor read the walls of its own frame (a
      // descendant's copies in `yard`, the originals in `bank`), before any wall reached the plan.
      expect(surveying, where).toBe(true);
      expect(src.slice(e!.span!.start), where).toMatch(/^wall id=w\d+ garden/);
      expect([e!.instance, e!.component], where).toEqual(["a.inner", "bank"]);
      expect(
        e!.relatedSpans?.map((r) => [r.message, src.slice(r.span.start, r.span.end)]),
        where,
      ).toEqual([['in instance "a.inner" placed here', "place bank() as inner at (0,0)"]]);
    }
  }, 30_000);

  it("no NaN or Infinity at a tangent, near-tangent, collinear or reversing joint", () => {
    const shapes = [
      "(0,0) (4000,0) arc (5500,401.924) radius 3000 cw",
      "(0,0) (4000,0) (8000,0)",
      "(0,0) (4000,0) (1000,0)",
    ];
    for (const side of ["right", "left"] as Side[]) {
      const srcs = [
        ...shapes.map((p) => plan(`  wall id=w garden thickness 300 retaining ${side} { ${p} }`)),
        ...[179.99, 180.01, 0.01, 0.5].map((theta) => lineArc(300, 3000, theta, 25).replace("right {", `${side} {`)),
      ];
      for (const src of srcs) {
        const r = compile(src, { noCache: true });
        expect(r.svg, src).not.toMatch(/NaN|Infinity/);
        for (const ring of hatchesOf(r.scene!))
          for (const p of ring) expect(Number.isFinite(p.x) && Number.isFinite(p.y), src).toBe(true);
      }
    }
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

  // Known limits, pinned (RM9.115, the RM9.113 review's N1 and N2; the language reference's Retaining
  // section): a corner's cut reads only the two edges that meet there. N1: a wall that crosses itself
  // has no one earth side where it crosses; each edge's band keeps to its own side, so near the
  // crossing one lies on the other edge's earth-free side. N2: past an edge shorter than the band is
  // wide the next edge is not read, so the band before it can reach onto that edge's earth-free side.
  // Each crossing point counted here lies outside every edge's body. A fix turns these red: flip them.
  it.each<[string, string, number[]]>([
    ["N1, a wall that crosses itself", "(0,0) (4000,0) (4000,3000) (2000,3000) (2000,-2000)", [0, 1, 2, 3]],
    // The 60 mm edge's own band is closed off by its corners; the other two draw.
    ["N2, a 60 mm edge, then a turn back", "(0,0) (4000,0) (4051.962,-30) (2051.962,3434.102)", [0, 2]],
  ])("%s: a band on an earth-free side (a known limit)", (_name, pts, edges) => {
    const src = plan(`  wall id=w garden thickness ${T} retaining right { ${pts} }`);
    const w = wallsOf(src)[0]!;
    const segs = segmentsOfWall(w);
    const { rings } = drawn(src);
    // Every band on its own edge's earth side.
    expect(rings).toHaveLength(edges.length);
    rings.forEach((ring, i) => {
      for (const p of samples(ring, 10)) expect(earthward(w, segs[edges[i]!]!, p) ?? 0).toBeGreaterThanOrEqual(-1e-6);
    });
    const outside = (s: string): boolean => {
      const p = JSON.parse(s.slice(s.indexOf("{"))) as Point;
      return segs.every((g) => distPointToSegment(p, g.a, g.b) >= T / 2);
    };
    expect(nearestCrossings(w, rings, 10).filter(outside).length).toBeGreaterThan(0);
  });

  // More known limits, pinned (RM9.116; the language reference's Retaining section). Each pins the
  // behaviour as it is: a rule that changes it turns the test red, and the test flips with the rule.
  const area = (r: Point[]): number =>
    Math.abs(r.reduce((s, p, i) => s + p.x * r[(i + 1) % r.length]!.y - r[(i + 1) % r.length]!.x * p.y, 0)) / 2;

  it("a wall whose own edges touch: a ray-cut band draws only its first unbroken stretch, however short (a known limit)", () => {
    // A chord from a point 20° round a 14 m circle to the circle at 0°, then an arc of 200° round the
    // circle, back through that first point: the wall touches itself there. The 170° corner is cut ray
    // by ray. In the sliver between chord and arc the arc's band keeps a short stretch; the chord's end
    // on the arc breaks it; past that point the chord is far, so ~44 m of rays keep their whole width,
    // and none of it draws. A rule that draws every stretch, or the longest, turns this red: flip it.
    const src = plan(
      `  wall id=w garden thickness ${T} retaining right { (13155.697,4788.282) (14000,0) arc (-13155.697,-4788.282) radius 14000 cw major }`,
    );
    const w = wallsOf(src)[0]!;
    const [chord, g] = segmentsOfWall(w) as [
      ReturnType<typeof segmentsOfWall>[number],
      ReturnType<typeof segmentsOfWall>[number],
    ];
    const arc = g.arc!;
    expect(Math.abs(Math.abs(arc.sweep) - Math.PI * (200 / 180))).toBeLessThan(1e-6);
    expect(Math.abs(Math.hypot(chord.a.x - arc.center.x, chord.a.y - arc.center.y) - arc.r)).toBeLessThan(0.01);
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(arcBand).toEqual([false, false]);
    // Both drawn pieces together are under 0.01 m² (measured: 0.0006 and 0.0037).
    expect(area(rings[0]!) + area(rings[1]!)).toBeLessThan(10_000);
    // From 25° to 200° round the arc (42.8 m of its centreline), the point a thickness in from it lies
    // on its earth side, more than 1.5 thicknesses from the chord, and in no drawn band.
    for (let j = 0; j <= 100; j++) {
      const th = arc.start + arc.sweep * ((25 + (175 * j) / 100) / 200);
      const p = { x: arc.center.x + (arc.r - T) * Math.cos(th), y: arc.center.y + (arc.r - T) * Math.sin(th) };
      expect(earthward(w, g, p)).toBeCloseTo(T, 6);
      expect(distPointToSegment(p, chord.a, chord.b)).toBeGreaterThan(1.5 * T);
      expect(rings.some((r) => pointInPolygon(p.x, p.y, r))).toBe(false);
    }
  });

  it("two edges whose bodies overlap: a ray-cut band can lie on the other edge's earth-free side (a known limit)", () => {
    // An arc back from a sharp inside corner that ends 20 mm off the first edge's centreline, inside its
    // body, never crossing it. Each band keeps to the points nearer its own edge, but the first edge's
    // band reaches more than half a thickness onto the arc's earth-free side, outside both bodies. A rule
    // that keeps every band off every edge's earth-free side turns this red: flip it.
    const src = plan(
      `  wall id=w garden thickness ${T} retaining right { (0,0) (4000,0) arc (3000,20) radius 600 cw }`,
    );
    const w = wallsOf(src)[0]!;
    const arc = segmentsOfWall(w)[1]!.arc!;
    for (let j = 0; j <= 1000; j++)
      expect(arc.center.y + arc.r * Math.sin(arc.start + (arc.sweep * j) / 1000)).toBeGreaterThan(-1e-6);
    const { rings, arcBand } = drawn(src);
    expect(rings).toHaveLength(2);
    expect(arcBand).toEqual([false, false]);
    expect(nearestCrossings(w, rings, 2)).toEqual([]);
    const onArc = anyEdgeCrossings(w, rings, 2).filter((s) => s.startsWith("band 0") && s.endsWith("off edge 1"));
    expect(onArc.length).toBeGreaterThan(0);
    const deepest = Math.max(...onArc.map((s) => -Number(s.slice(s.indexOf("}: ") + 3, s.indexOf(" off edge")))));
    // Measured 221 mm off the arc's centreline.
    expect(deepest).toBeGreaterThan(T);
    expect(deepest).toBeLessThanOrEqual(1.5 * T);
  });

  it("a turn into the earth just short of a return draws no band; an exact return draws both (a known limit)", () => {
    const at = (end: string) =>
      drawn(plan(`  wall id=w garden thickness ${T} retaining right { (0,0) (4000,0) ${end} }`)).rings;
    // 10 mm off the return, the edges meet at φ = atan(10/3000): the mitre stands h·cot(φ/2) back
    // along each, 60 m, past both far ends, so both bands are closed off.
    const phi = Math.atan2(10, 3000);
    expect(T / 2 / Math.tan(phi / 2)).toBeGreaterThan(4000);
    expect(at("(1000,10)")).toEqual([]);
    // Exactly back: each edge cut square, the returning band on the first edge's earth-free side.
    const exact = at("(1000,0)");
    expect(exact).toHaveLength(2);
    sameSet(exact[1]!, [
      { x: 4000, y: -100 },
      { x: 1000, y: -100 },
      { x: 1000, y: -300 },
      { x: 4000, y: -300 },
    ]);
    // 10 mm the other way, out of the earth (past the mitre limit): both bands, cut square.
    expect(at("(1000,-10)")).toHaveLength(2);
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

  // A long, flat arc's fill ring (RM9.115). The shared tessellation's 7.5° chords sag r(1 − cos 3.75°):
  // on a band away from the centre the inner offset's chords passed the wall's centreline, 114.3 mm
  // at R 100 m and thickness 200, 57.2 mm at R 50 m and thickness 100. Read every 4 mm, the ring stays
  // on the earth side of the centreline, and no chord sags more than half a thickness, so it reaches at
  // most that past the outline's outer arc (where the band faces the centre, its chords bow toward it);
  // the true outline stays between half a thickness and 1.5, whichever side and direction.
  const FLAT = [100_000, 50_000].flatMap((R) =>
    (["left", "right"] as Side[]).flatMap((side) => ["cw", "ccw"].map((dir) => ({ R, t: R / 500, side, dir }))),
  );
  const flatSrc = (R: number, t: number, side: Side, dir: string): string =>
    plan(`  wall id=w garden thickness ${t} retaining ${side} { (0,0) arc (${R},0) radius ${R} ${dir} }`);
  /** Off the arc's centreline, + on the earth side (away from the centre where the side faces out). */
  const depthOf = (w: RWall) => {
    const a = w.arcs![0]!;
    const away = a.sweep >= 0 === (w.retaining === "left") ? 1 : -1;
    return (p: Point): number => away * (Math.hypot(p.x - a.center.x, p.y - a.center.y) - a.r);
  };
  const every4 = (a: Point, b: Point): Point[] => {
    const k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    return Array.from({ length: k + 1 }, (_, j) => ({
      x: a.x + ((b.x - a.x) * j) / k,
      y: a.y + ((b.y - a.y) * j) / k,
    }));
  };

  it.each(FLAT)("R $R, thickness $t, `retaining $side`, drawn $dir: no point of the fill crosses its wall", (c) => {
    const src = flatSrc(c.R, c.t, c.side, c.dir);
    const w = wallsOf(src)[0]!;
    const depth = depthOf(w);
    const band = bandOf(sceneOf(src));
    expect(band.map((n) => n.prim.t)).toEqual(["path", "hatch"]);
    const ring = (band[1]!.prim as Extract<SceneNode["prim"], { t: "hatch" }>).region[0]!;
    const fill = ring.flatMap((p, i) => every4(p, ring[(i + 1) % ring.length]!)).map(depth);
    expect(Math.min(...fill)).toBeGreaterThanOrEqual(-1e-6);
    expect(Math.max(...fill)).toBeLessThanOrEqual(2 * c.t + 1e-6);
    // The true outline: its arcs read every 4 mm of their length, its radial ends every 4 mm.
    const path = band[0]!.prim as Extract<SceneNode["prim"], { t: "path" }>;
    const outline: Point[] = [];
    let from = path.loops[0]!.start;
    for (const e of path.loops[0]!.edges) {
      if (e.t === "line") outline.push(...every4(from, e.to));
      else {
        const a0 = Math.atan2(from.y - e.center.y, from.x - e.center.x);
        const d = arcEdgeSweep(from, e);
        const k = Math.ceil((Math.abs(d) * e.r) / 4);
        for (let j = 0; j <= k; j++)
          outline.push({
            x: e.center.x + e.r * Math.cos(a0 + (d * j) / k),
            y: e.center.y + e.r * Math.sin(a0 + (d * j) / k),
          });
      }
      from = e.to;
    }
    const ink = outline.map(depth);
    expect(Math.min(...ink)).toBeGreaterThanOrEqual(c.t / 2 - 1e-6);
    expect(Math.max(...ink)).toBeLessThanOrEqual(1.5 * c.t + 1e-6);
  });

  it("the fill's chords and the outline's true arcs differ by up to half a thickness (a known limit)", () => {
    // RM9.116, pinned as it is. R 100 m, thickness 200, 60°: 12 chords of 5°, each sagging
    // r(1 − cos 2.5°) ≈ 95 mm toward the centre. Facing the centre, the fill passes the outline's outer
    // arc and leaves a strip inside its inner arc; facing away, it stops short of the outer arc and
    // reaches into the wall (never past its centreline). A fill that follows the outline turns this red.
    for (const [dir, toward] of [
      ["cw", true],
      ["ccw", false],
    ] as const) {
      const src = flatSrc(100_000, 200, "right", dir);
      const depth = depthOf(wallsOf(src)[0]!);
      const ring = hatchesOf(sceneOf(src))[0]!;
      /** The depth of the midpoint of each chord whose two ends lie on the offset `k`. */
      const mids = (k: number): number[] =>
        ring.flatMap((p, i) => {
          const q = ring[(i + 1) % ring.length]!;
          return Math.abs(depth(p) - k) < 1e-3 && Math.abs(depth(q) - k) < 1e-3
            ? [depth({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 })]
            : [];
        });
      const [outer, inner] = [mids(300), mids(100)];
      expect(outer.length).toBeGreaterThan(0);
      expect(inner.length).toBeGreaterThan(0);
      for (const [v, k] of [
        [outer, 300],
        [inner, 100],
      ] as const) {
        for (const m of v) expect(Math.abs(m - k)).toBeLessThanOrEqual(100 + 1e-6);
        if (toward) expect(Math.min(...v)).toBeGreaterThan(k + 90);
        else expect(Math.max(...v)).toBeLessThan(k - 90);
      }
    }
  });

  it("an arc of ordinary radius keeps the shared tessellation, point for point", () => {
    for (const [R, t, chord] of [
      [2500, 200, 4000],
      [3000, 300, 4000],
      [12_000, 200, 12_000],
      [40_000, 200, 12_000],
      [1000, 1200, 2000],
    ] as const)
      for (const side of ["left", "right"] as Side[])
        for (const dir of ["cw", "ccw"]) {
          const src = plan(
            `  wall id=w garden thickness ${t} retaining ${side} { (0,0) arc (${chord},0) radius ${R} ${dir} }`,
          );
          const w = wallsOf(src)[0]!;
          const a = w.arcs![0]!;
          const away = a.sweep >= 0 === (side === "left") ? 1 : -1;
          const want = [
            ...arcTessellate(arcOffset(a, (away * t) / 2)),
            ...arcTessellate(arcOffset(a, Math.max((away * 3 * t) / 2, -a.r))).reverse(),
          ];
          expect(hatchesOf(sceneOf(src)), src).toEqual([want]);
        }
    // A flat one takes more points than that, and pays for each it adds.
    const flat = flatSrc(100_000, 200, "right", "cw");
    const [ring] = hatchesOf(sceneOf(flat)) as [Point[]];
    const a = wallsOf(flat)[0]!.arcs![0]!;
    const shared = 2 * (arcSteps(a) + 1);
    expect(ring.length).toBeGreaterThan(shared);
    const stepsOf = (src: string): number =>
      evaluationSteps(
        resolveAll(link(parse(src).plan!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD),
      );
    expect(stepsOf(flat) - stepsOf(flat.replace(" retaining right", ""))).toBe(16 * (ring.length - shared));
    const ordinary = plan("  wall id=w garden thickness 200 retaining right { (0,0) arc (4000,0) radius 2500 }");
    expect(stepsOf(ordinary) - stepsOf(ordinary.replace(" retaining right", ""))).toBe(0);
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

  it("a demolished wall draws no band, and `describe()` still lists its side (RM-D210)", () => {
    const src = plan(
      [
        "  wall id=d garden thickness 300 status demolish retaining right { (0,0) (4000,0) }",
        "  wall id=e garden thickness 300 status existing retaining right { (0,3000) (4000,3000) }",
        "  wall id=n garden thickness 300 status new retaining left { (0,6000) (4000,6000) }",
      ].join("\n"),
    );
    const bands = hatchesOf(sceneOf(src));
    expect(bands).toHaveLength(2);
    sameSet(bands[0]!, [
      { x: 0, y: 3150 },
      { x: 4000, y: 3150 },
      { x: 4000, y: 3450 },
      { x: 0, y: 3450 },
    ]);
    sameSet(bands[1]!, [
      { x: 0, y: 5850 },
      { x: 4000, y: 5850 },
      { x: 4000, y: 5550 },
      { x: 0, y: 5550 },
    ]);
    expect((describe(src) as unknown as { retaining: unknown }).retaining).toEqual([
      { id: "d", side: "right" },
      { id: "e", side: "right" },
      { id: "n", side: "left" },
    ]);
    // Its extent stops at its face, and a plan whose only marked wall is demolished draws as unmarked.
    const d = resolvePlan(src).ir!.drawn!.walls.find((w) => w.id === "d")!;
    expect(
      Math.max(
        ...BUILTIN_REGISTRY.byKind
          .get("wall")!
          .bounds(d)
          .map((p) => p.y),
      ),
    ).toBe(150);
    // Nor does it count a band toward the drawing budget or the range check (RM9.115, review N3).
    const wallDef = BUILTIN_REGISTRY.byKind.get("wall")!;
    const bare = resolvePlan(src.replace("status demolish retaining right", "status demolish")).ir!.drawn!.walls;
    const unmarked = bare.find((w) => w.id === "d")!;
    expect(wallDef.drawCost!(d)).toBe(2);
    expect(wallDef.drawCost!(d)).toBe(wallDef.drawCost!(unmarked));
    expect(wallDef.measures!(d)).toEqual(wallDef.measures!(unmarked));
    const only = "  wall id=d garden thickness 300 status demolish retaining right { (0,0) (4000,0) }";
    const svg = compile(plan(only), { noCache: true }).svg;
    expect(svg).toBe(compile(plan(only.replace(" retaining right", " ".repeat(16))), { noCache: true }).svg);
    expect(svg).not.toContain("hatch-soil");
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
    // Bands cut ray by ray (RM9.113): an arc corner whose outer offsets never meet, two arcs at 4.8°,
    // and an arc band its corners close off short of the outer offset.
    "  wall id=w garden thickness 300 retaining right { (0,0) (4000,0) arc (2761,391) radius 3000 cw }",
    "  wall id=w garden thickness 300 retaining right { (-3946.773,797.337) arc (4000,0) radius 40000 cw arc (2538.893,526.031) radius 3000 ccw }",
    "  wall id=w garden thickness 300 retaining right { (0,0) (4000,0) arc (4147.334,315.96) radius 2000 cw (3626.389,3270.383) }",
    "  wall id=w garden thickness 200 retaining right { (-13364.818,-1519.225) arc (4000,0) radius 100000 ccw arc (3517.037,129.41) radius 500 cw }",
    // A long, flat arc whose fill ring takes more points than the shared tessellation (RM9.115).
    "  wall id=w garden thickness 200 retaining right { (0,0) arc (100000,0) radius 100000 }",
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
    // And it counts each point of every fill ring the band draws, so a long arc's extra points are
    // held to the drawing budget too (RM9.115).
    const ringPoints = hatchesOf(s).reduce((n, r) => n + r.length, 0);
    expect(drawUnits(w, BUILTIN_REGISTRY) - b.length).toBeGreaterThanOrEqual(rendered.length + ringPoints);
    expect(rendered.filter((n) => n.layerName === "L-PLNT")).toEqual(bandOf(s));
  });

  it("a straight band's extent reaches exactly 1.5 thicknesses off the centreline", () => {
    const w = wallsOf(plan(SHAPES[0]!))[0]!;
    expect(Math.max(...def.bounds(w).map((p) => p.y))).toBe(300);
    expect(Math.min(...def.bounds(w).map((p) => p.y))).toBe(-100);
  });
});
