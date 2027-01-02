/**
 * The soil band of `wall … retaining left|right` (BW15.5; design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.4): on the written side only, a band
 * one wall thickness wide along that face, from half a thickness to 1.5 thicknesses off the
 * centreline, one per wall edge (straight or arc). It draws as an `outdoor soil` does: the soil tint
 * with an outline, then the `soil` pattern over it, on that surface's CAD layer (`L-PLNT`), so the
 * label passes skip it like any ground. Its position and width come only from the wall and the side
 * the author wrote; nothing comes from terrain, and it has no legend row.
 *
 * Joins, where two edges meet at an angle (an arc's tangent there standing for its direction):
 * - on the INSIDE of the turn (the next edge heads into the written side), both bands stop on the
 *   points as far from the two edges: at half a thickness off both, and at 1.5 thicknesses off both
 *   (the mitre, between two straight edges), however sharp the corner. A band therefore never reaches
 *   past the point where its neighbour is the nearer edge, so it never lies on that neighbour's earth-
 *   free side. A straight band its two cuts close off short of the outer offset ends in a point; one
 *   closed off before the inner offset draws nothing. Where an arc's offsets do not meet at a corner
 *   (both of its bands), or a cut empties an arc band's outer offset (that band), the band is cut ray
 *   by ray instead (`byRays`): on each normal of its edge (radial on an arc), from half a thickness
 *   out to where a neighbouring edge is as near, at most 1.5 thicknesses. It too ends on the points
 *   as far from both edges, its outer edge coming down to the inner one where the corner allows no
 *   more, and draws nothing where no stretch of its edge keeps a ray. Its other end is cut the same
 *   way, so beside an outside mitre it ends square;
 * - on the OUTSIDE, two straight edges share the mitre within `MITER_LIMIT`, however short the edges;
 *   past it, or where an arc meets the corner, each end is cut square to its edge (radially on an
 *   arc), leaving the corner's notch open rather than reaching round it.
 * A free end is cut square. Where two edges meet tangent every cut is that same square one. A
 * `status demolish` wall holds no soil and draws no band (RM-D210); `describe()` still echoes its side.
 * A band cut ray by ray follows an arc by points close enough that no chord between them sags more
 * than a sixteenth of half a thickness; any other arc band's fill ring by the shared tessellation's,
 * or on a long, flat arc by enough that no chord sags more than half a thickness, up to 4096 chords
 * an arc; past that (radius over about 1.7 million thicknesses on a full circle) the fill may sag past
 * the centreline (RM9.115).
 *
 * Known limits (RM9.115, pinned in `test/retaining-band.test.ts`): a corner's cut reads only the two
 * edges that meet there, each as if it ran on past its far end. So past an edge shorter than the
 * band is wide the next edge is not read, and the band before it can reach onto that edge's earth-
 * free side; and a wall that crosses itself has no one earth side where it crosses, each edge's band
 * keeping to its own. Also pinned there (RM9.116): a band cut ray by ray draws only its first
 * unbroken run, however short, where the wall's own edges touch; where two edges' bodies overlap, its
 * points nearer their own edge can lie on the other's earth-free side; a turn into the earth just
 * short of a return closes both bands off (the mitre stands h·cot(φ/2) back), while an exact return
 * draws both, cut square; and an arc band's fill ring, by chords, can differ from its true-arc
 * outline by up to h.
 *
 * Its rays' distance tests are charged to the step meter (`src/expr.ts`), one step each, before each
 * is read, and so is each extra point of a long arc's fill ring (16 steps), at the wall: the range check every resolution runs reads a wall's bounds, so `describe()`
 * and `lint()` do this work too. A wall's bands are computed once (a pure memo, keyed by the wall
 * object) and charged once; every later read is free. Each resolution builds its own wall objects
 * and its range check reads them first, so the computation, and its charge, always falls in the
 * resolution that made the wall, and what a resolution spends never depends on an earlier compile.
 */

import type { Point } from "../ast.js";
import type { RWall } from "../ir.js";
import type { RenderCtx } from "../registry.js";
import type { PathLoop, SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { CompileWork } from "../compile-work.js";
import { currentStepSite, elementSite, stepSite } from "../expr.js";
import { patternId } from "../hatches.js";
import { bandsOf } from "./soil-band-cuts.js";
import { groundTintUnder, PLANTING_LAYER } from "./outdoor.js";

/** One edge's band: its ring (an arc's tessellated, for the pattern), its true outline on an arc, and
 *  the points its ink reaches (an arc's closed-form extremes). */
export interface SoilBand {
  ring: Point[];
  path?: PathLoop;
  extent: Point[];
}

/** Each wall's bands and the distance tests they took. */
const BANDS = new WeakMap<RWall, [SoilBand[], number]>();

/** Does a wall hold soil: marked `retaining`, and not `status demolish` (RM-D210)? */
export const holdsSoil = (w: RWall): boolean => w.retaining !== undefined && w.status !== "demolish";

/** Every band a wall's `retaining` side draws, in edge order; none without the marker. `work` counts
 *  the tests of the wall's one computation. */
export function soilBands(w: RWall, work?: CompileWork): SoilBand[] {
  if (!holdsSoil(w) || !(w.thickness > 0)) return [];
  let m = BANDS.get(w);
  if (!m) {
    const site = currentStepSite();
    elementSite(w);
    m = bandsOf(w, w.retaining === "right" ? 1 : -1);
    stepSite(site?.span, site?.file, site?.frame);
    BANDS.set(w, m);
  }
  if (work) work.soilBandTests += m[1];
  return m[0];
}

/** A wall's soil band as drawn: per edge, the tinted outline, then the `soil` pattern over it. */
export function soilBandNodes(w: RWall, ctx: RenderCtx, work?: CompileWork): SceneNode[] {
  const { theme, sizes } = ctx;
  const paint = {
    fill: groundTintUnder(theme, "soil") ?? theme.paving,
    stroke: theme.outdoorStroke,
    width: weightWidth("extraThin", sizes),
  };
  return soilBands(w, work).flatMap((b): SceneNode[] => [
    {
      layer: "floor",
      layerName: PLANTING_LAYER,
      prim: b.path ? { t: "path", loops: [b.path] } : { t: "polygon", pts: b.ring },
      lineWeight: "extraThin",
      paint: { ...paint },
    },
    {
      layer: "floor",
      layerName: PLANTING_LAYER,
      prim: { t: "hatch", region: [b.ring], material: "soil", scale: 1, angle: 0 },
      paint: { fill: `url(#${patternId("soil")})`, fillRule: "nonzero" },
    },
  ]);
}
