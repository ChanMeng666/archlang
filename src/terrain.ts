/**
 * The checks of a site's `terrain { tri … }` (BW15.2, design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.1): the author's triangles are
 * taken as written, never re-triangulated, snapped or rounded, and refused when they do not form one
 * surface. Four checks, all exact: a point not written as three whole-mm literals in range
 * (`E_TERRAIN_POINT`, the parser's); a triangle whose corners are collinear
 * (`E_TERRAIN_DEGENERATE`); one `(x,y)` written with two `z` (`E_TERRAIN_VERTEX_CONFLICT`); two
 * triangles whose interiors overlap, or a corner inside another triangle's edge, a T-junction
 * (`E_TERRAIN_OVERLAP`).
 *
 * Exactness: every coordinate is an integer within ±2²⁵ mm, so `cross3` (orient2d) multiplies
 * differences within 2²⁶ and subtracts products within 2⁵², exact in a double (ADR 0020); nothing
 * here forms a larger product. Two triangles' interiors are disjoint exactly when an edge of one has
 * the whole other triangle on its closed outer side (the separating-axis theorem for two convex
 * polygons, whose Minkowski difference has edges parallel to theirs).
 *
 * Step meter (`src/expr.ts`), charged BEFORE anything is allocated: one step per triangle and
 * T·⌈log₂T⌉ for the sort by left edge, up front; then, as the sweep goes, one step per
 * `RING_READS_PER_STEP` pairs it reads (two triangles whose x-extents meet: one box read each) and
 * one per candidate pair (their boxes meet), before the exact test, as `polygonsOverlap` charges
 * one per pair. Each report costs `DIAGNOSTIC_STEPS`, charged before it is built. Triangles that all
 * overlap one another therefore end in `E_STEP_LIMIT` (at about 3,000), never in a hang.
 *
 * Order: for a valid terrain the order the lines and corners are written in changes nothing, the
 * charge included (every count above is of a set of triangles or pairs). With defects, what is
 * found does not depend on it either: the degenerate triangles, the positions written with two
 * heights, and every overlapping pair (each reported once, on the later-written line, naming the
 * earlier). What can move is which point a height conflict is spanned on and how many of them are
 * reported (each point whose `z` differs from the first-written one there), and with them the
 * `DIAGNOSTIC_STEPS` charged.
 */

import type { SiteTerrain, TerrainPoint, TerrainTri } from "./ast.js";
import type { Diagnostic } from "./diagnostics.js";
import { chargeSteps, DIAGNOSTIC_STEPS } from "./expr.js";
import { cross3, RING_READS_PER_STEP } from "./geometry/polygon.js";
import { MODEL_RANGE_MM } from "./num-format.js";

/** The steps charged before any work: one per triangle, and T·⌈log₂T⌉ for the sort. */
export function terrainUpfrontSteps(n: number): number {
  let log = 0;
  while (2 ** log < n) log++;
  return n + n * log;
}

/** Report each defect of the triangles (see the module header), in no particular order. Every
 *  overlapping pair is reported once, on its later-written triangle, naming the earlier one. */
export function checkTerrain(terrain: SiteTerrain, report: (d: Diagnostic) => void): void {
  const tris = terrain.tris;
  const n = tris.length;
  chargeSteps(terrainUpfrontSteps(n));
  // A report is charged before it is built, as every evaluator report is.
  const err = (d: { code: string; message: () => string; span: Diagnostic["span"] }): void => {
    chargeSteps(DIAGNOSTIC_STEPS);
    report({ severity: "error", code: d.code, message: d.message(), span: d.span });
  };

  // Collinear corners: no surface. Such a triangle takes no further part.
  const live: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, c] = tris[i]!.pts;
    if (cross3(a, b, c) === 0)
      err({
        code: "E_TERRAIN_DEGENERATE",
        message: () => "This `tri` has collinear corners: it is no surface",
        span: tris[i]!.span,
      });
    else live.push(i);
  }

  // One height per plan position, in source order: the later point is the one reported. The key
  // packs the two coordinates exactly: (2²⁶ + 1)² < 2⁵³.
  const side = 2 * MODEL_RANGE_MM + 1;
  const first = new Map<number, { z: number; line: number }>();
  for (const i of live) {
    for (const p of tris[i]!.pts) {
      const key = (p.x + MODEL_RANGE_MM) * side + (p.y + MODEL_RANGE_MM);
      const seen = first.get(key);
      if (seen === undefined) first.set(key, { z: p.z, line: tris[i]!.line });
      else if (seen.z !== p.z)
        err({
          code: "E_TERRAIN_VERTEX_CONFLICT",
          message: () => `This point's (x,y) has z ${seen.z} on line ${seen.line}: one position, one ground height`,
          span: p.span,
        });
    }
  }

  // The sweep: by left edge, each triangle against those whose right edge still reaches it.
  const box = new Float64Array(4 * n);
  for (const i of live) {
    const xs = tris[i]!.pts.map((p) => p.x);
    const ys = tris[i]!.pts.map((p) => p.y);
    box.set([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], 4 * i);
  }
  const order = live.sort((i, j) => box[4 * i]! - box[4 * j]! || i - j);
  const active: number[] = [];
  let visits = 0;
  for (const i of order) {
    let kept = 0;
    for (const j of active) {
      if (box[4 * j + 1]! < box[4 * i]!) continue;
      active[kept++] = j;
      if (visits++ % RING_READS_PER_STEP === 0) chargeSteps(1);
      if (box[4 * j + 3]! < box[4 * i + 2]! || box[4 * i + 3]! < box[4 * j + 2]!) continue;
      chargeSteps(1);
      const late = Math.max(i, j);
      const early = i + j - late;
      const a = tris[late]!;
      const b = tris[early]!;
      const tee = tJunction(a.pts, b.pts) || tJunction(b.pts, a.pts);
      if (tee || !(separates(a.pts, b.pts) || separates(b.pts, a.pts))) {
        err({
          code: "E_TERRAIN_OVERLAP",
          message: () =>
            tee
              ? `This \`tri\` and the one on line ${b.line} meet at a T-junction: a corner inside the other's edge`
              : `This \`tri\` overlaps the one on line ${b.line}: the ground would have two heights`,
          span: a.span,
        });
      }
    }
    active.length = kept;
    active.push(i);
  }
}

type Corners = TerrainTri["pts"];

/** Does an edge of `p` have every corner of `q` on its closed outer side? */
function separates(p: Corners, q: Corners): boolean {
  const s = cross3(p[0], p[1], p[2]) > 0 ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    const u = p[k]!;
    const v = p[(k + 1) % 3]!;
    if (s * cross3(u, v, q[0]) <= 0 && s * cross3(u, v, q[1]) <= 0 && s * cross3(u, v, q[2]) <= 0) return true;
  }
  return false;
}

/** Does a corner of `q` lie strictly inside an edge of `p`? */
function tJunction(p: Corners, q: Corners): boolean {
  for (let k = 0; k < 3; k++) {
    const u = p[k]!;
    const v = p[(k + 1) % 3]!;
    for (const w of q) if (cross3(u, v, w) === 0 && between(u, v, w)) return true;
  }
  return false;
}

/** Is `w`, on the line through `u` and `v`, strictly between them? */
function between(u: TerrainPoint, v: TerrainPoint, w: TerrainPoint): boolean {
  const [a, b, c] = u.x !== v.x ? [u.x, v.x, w.x] : [u.y, v.y, w.y];
  return Math.min(a, b) < c && c < Math.max(a, b);
}
