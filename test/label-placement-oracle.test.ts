/**
 * The label-relocation pass (`relocateLabels`, `src/label-placement.ts`) against the form it
 * replaced, kept here VERBATIM as the oracle and compared BIT FOR BIT (`docs/backlog.md`
 * M.19, M.15).
 *
 * The old pass summed every obstacle and every already-placed label for each of a group's 51
 * probes: O(G²) per storey in the labels, ~53 s for nine storeys of 4,760 rooms. The new one
 * asks a grid for the boxes a probe can touch and remembers, per probe of groups with the same
 * text box, anchor and ring, how far through the placed labels it has summed. Neither may move
 * a label: the sums must be the same floats, so the same terms are added in the same order (only
 * exact `+0` terms are skipped), and the same candidate wins.
 *
 * The real pass is wrapped (`vi.mock`) so every call the compiler makes is recorded with its
 * input; each recorded call is replayed through the oracle and every node compared, numbers
 * with `Object.is` (so `-0` is told from `0` and an ulp from none). The corpus and generated
 * degenerate plans (coincident, near-coincident and crowded rooms, polygons, circles, fixed
 * labels) are compiled; each block counts the groups that were searched and moved, the calls
 * long enough to reach the grid, and the groups that shared a signature with an earlier one.
 *
 * The oracle's only additions are the `tally` counters, which read and change nothing. Its one
 * edit: a text box is measured by the shared `textExtent` (`src/text-layout.ts`) rather than
 * `textWidth(value, size)` by `size`, because a room name may now be WRAPPED onto several lines before
 * the pass runs (`wrapLabels`). How big a label is is the pass's INPUT, not the search under
 * test, and for a one-line text the two measures are the same expression — so every call
 * without a wrapped name replays exactly as before, and the wrapped ones are counted
 * (`Reach.wrapped`) so the comparison is shown to cover them. A second edit (#367): a lattice point
 * further off the label's floor than its anchor stands is no candidate. That rule changes which
 * places are searched, in both forms alike; the sums this file compares are untouched by it. A
 * third edit: that width is read through `inkExtent` for each label rather than as one ratio of
 * the box, because the estimate behind it went per character. It too is input, not the search. A
 * fourth (card AL3w): a labelled area's own text is boxed at the wider of the estimate and its ink
 * (`symbolExtent`), the width the fit and the rule read it at against a symbol. How big a label is
 * stays the pass's input. A fifth (card AL3a): the groups take their turns in `plotOrder`, an order
 * read off the plan, rather than element order, and an authored label claims its box before the
 * first turn. Which group goes when, and which
 * labels are obstacles, are the pass's input; the sums under test are not. A sixth (card SR7.74b): a
 * ground surface's label also reads the `dims auto` chains' lines, and is tried in the cells they
 * leave. A seventh (card SR7.74k): a ground surface's own edge lines (`LabelGroup.edges`, the pass's
 * input) are read by the same line test, apart from the score, and a label they run through moves
 * to the best-scored place none runs through that is no more crowded, if there is one (`relieved`).
 * Both change which places are searched and chosen, in both forms alike; the sums are untouched.
 */

import { corpusFiles, walkFiles as walk } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import type { Point } from "../src/ast.js";
import { OUTDOOR_LAYERS } from "../src/elements/outdoor.js";
import { ROOF_LAYER } from "../src/elements/roof.js";
import { segmentRectangle, segmentsOfWall } from "../src/geometry.js";
import { arcTessellate } from "../src/geometry/arc.js";
import { pointInPolygon, polygonBounds, rectAreaOutside, rectInsidePolygon } from "../src/geometry/polygon.js";
import type { BBox } from "../src/geometry/rect.js";
import { overlap1d } from "../src/geometry/rect.js";
import { compile } from "../src/index.js";
import type { ResolvedPlan } from "../src/ir.js";
import type { CompileWork } from "../src/compile-work.js";
import {
  BoxSums,
  type ChainLines,
  CLEARANCE,
  COLLIDE_MIN,
  FRACTIONS,
  type LabelGroup,
  plotOrder,
  relocateLabels,
} from "../src/label-placement.js";
import { extractArchBlocks } from "../src/markdown.js";
import type { RenderSizes, SceneNode, ScenePrim } from "../src/scene.js";
import { inkExtent, symbolExtent, textExtent } from "../src/text-layout.js";
import type { World } from "../src/world.js";
import { NULL_WORLD } from "../src/world.js";
import { floorAt, runs } from "./setup/fast-check.js";

/** One call the compiler made: the input as it was handed in, and what the pass left. */
interface Call {
  before: SceneNode[];
  after: SceneNode[];
  groups: readonly LabelGroup[];
  ir: ResolvedPlan;
  sizes: RenderSizes;
  /** The `dims auto` chains `toScene` handed in (card SR7.74b), when it drew any. */
  chains: ChainLines | undefined;
}

const { calls } = vi.hoisted(() => ({ calls: [] as Call[] }));

vi.mock("../src/label-placement.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/label-placement.js")>();
  return {
    ...real,
    relocateLabels: (
      nodes: SceneNode[],
      groups: readonly LabelGroup[],
      ir: ResolvedPlan,
      sizes: RenderSizes,
      work?: CompileWork,
      chains?: ChainLines,
    ) => {
      // The pass REPLACES the nodes it moves and never edits one, so a shallow copy is the input.
      const before = nodes.slice();
      real.relocateLabels(nodes, groups, ir, sizes, work, chains);
      calls.push({ before, after: nodes.slice(), groups, ir, sizes, chains });
    },
  };
});

const ROOT = resolvePath(__dirname, "..");
const tally = { searched: 0, moved: 0, obstacles: 0, chainPlaces: 0, relieved: 0 };

/* ---------------------------------------------------------------------------
 * The oracle: the replaced pass, verbatim (from `/** Score weight` to the end of the file)
 * ------------------------------------------------------------------------- */

/** Score weight: the text box does not fit wholly on its own floor. */
const W_OUTSIDE = 100;
/** Score weight per unit of area-fraction buried in drawn geometry. */
const W_OBSTACLE = 250;
/** Score weight per unit of area-fraction buried in an already-placed room label. */
const W_PLACED = 10_000;
/** How far a candidate may be preferred away from the anchor (planscript's `·4`). */
const W_DISTANCE = 4;
/** Score weight per `dims auto` chain span run through one of the label's texts (card SR7.74b). */
const W_CHAIN = W_OBSTACLE;
/** The most gaps between chain lines, per axis, a label is tried in (card SR7.74b). */
const MAX_CHAIN_GAPS = 8;

/** The block `[lo, hi]` centred in each gap the lines leave along one axis within `[from, to]`, as a shift (card SR7.74b). */
function gapCentres(
  strokes: readonly BBox[],
  across: (b: BBox) => [number, number] | null,
  from: number,
  to: number,
  lo: number,
  hi: number,
): number[] {
  const cuts: [number, number][] = [];
  for (const b of strokes) {
    const c = across(b);
    if (c) cuts.push(c);
  }
  cuts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const out: number[] = [];
  let at = from;
  const gap = (end: number): void => {
    if (end - at > hi - lo && out.length < MAX_CHAIN_GAPS) out.push((at + end) / 2 - (lo + hi) / 2);
  };
  for (const [c0, c1] of cuts) {
    if (c0 > at) gap(Math.min(c0, to));
    if (c1 > at) at = c1;
    if (at >= to) return out;
  }
  gap(to);
  return out;
}

/** Bounding box of a point set (empty → null). */
function bboxOfPoints(pts: readonly Point[]): BBox | null {
  if (pts.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** The rect grown by `d` on every side. */
function inflate(b: BBox, d: number): BBox {
  return { x: b.x - d, y: b.y - d, w: b.w + 2 * d, h: b.h + 2 * d };
}

/** The smallest rect containing both. */
function unionBBox(a: BBox, b: BBox): BBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** The rect translated by (dx, dy). */
function shiftBBox(b: BBox, dx: number, dy: number): BBox {
  return { x: b.x + dx, y: b.y + dy, w: b.w, h: b.h };
}

/** Overlapping area of two axis-aligned rects (mm²; 0 when disjoint). */
function overlapArea(a: BBox, b: BBox): number {
  return overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) * overlap1d(a.y, a.y + a.h, b.y, b.y + b.h);
}

/**
 * Axis-aligned extent of one drawn primitive — what a label has to stay off — or `null`
 * for a primitive this pass deliberately does not treat as an obstacle.
 *
 * **A `line` is not an obstacle.** It encloses no area, so the area-overlap metric this
 * pass is built on cannot say anything true about one: all it can offer is the line's
 * bounding box, which for a diagonal is enormously bigger than the ink (the aquarium's
 * `R12000` leader boxes 8.5 × 8.5 m of empty cafe floor). Nothing is lost by declining,
 * because every line in a drawing is either backed by an area obstacle that IS measured
 * — a wall face by its wall band, a door leaf by its swing arc, a window pane by its
 * host wall — or is a hairline annotation (a dimension line, an axis datum) a room name
 * may legitimately cross.
 *
 * A `region`/`hatch` is the unioned wall solid, whose bounding box is the whole
 * building; those are never asked about here (the caller substitutes per-segment wall
 * rectangles instead). An `arc` is bounded by its endpoints, its centre and its
 * midpoint, which is exactly a door swing's quarter-disc box. Rotated text is boxed by
 * the exact axis-aligned extent of the turned rectangle.
 */
function primBBox(prim: ScenePrim): BBox | null {
  switch (prim.t) {
    case "polygon":
      return bboxOfPoints(prim.pts);
    case "line":
      return null;
    case "region":
      return bboxOfPoints(prim.loops.flat());
    // A `path` is either the unioned wall solid — never asked about here, the caller
    // substitutes per-segment wall rectangles — or a fixture glyph's curved outline (a WC
    // bowl, a cushion, a tree canopy), which IS an obstacle like any furniture polygon.
    // Boxed by its vertices plus each arc's MIDPOINT, so a bulge between two vertices is
    // not lost.
    case "path": {
      const pts: Point[] = [];
      for (const lp of prim.loops) {
        let from = lp.start;
        pts.push(from);
        for (const e of lp.edges) {
          pts.push(e.to);
          if (e.t === "arc") {
            const mx = from.x + e.to.x - 2 * e.center.x;
            const my = from.y + e.to.y - 2 * e.center.y;
            const len = Math.hypot(mx, my);
            if (len > 0) pts.push({ x: e.center.x + (mx / len) * e.r, y: e.center.y + (my / len) * e.r });
          }
          from = e.to;
        }
      }
      return bboxOfPoints(pts);
    }
    case "hatch":
      return bboxOfPoints(prim.region.flat());
    case "circle":
      return { x: prim.center.x - prim.r, y: prim.center.y - prim.r, w: 2 * prim.r, h: 2 * prim.r };
    case "arc": {
      const ax = prim.start.x - prim.center.x;
      const ay = prim.start.y - prim.center.y;
      const bx = prim.end.x - prim.center.x;
      const by = prim.end.y - prim.center.y;
      const mx = ax + bx;
      const my = ay + by;
      const len = Math.hypot(mx, my);
      const mid: Point =
        len === 0 ? prim.start : { x: prim.center.x + (mx / len) * prim.r, y: prim.center.y + (my / len) * prim.r };
      return bboxOfPoints([prim.start, prim.end, prim.center, mid]);
    }
    case "text": {
      const { w, h } = textExtent(prim);
      const rot = ((prim.rotate ?? 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rot));
      const s = Math.abs(Math.sin(rot));
      const bw = w * c + h * s;
      const bh = w * s + h * c;
      return { x: prim.at.x - bw / 2, y: prim.at.y - bh / 2, w: bw, h: bh };
    }
  }
}

/** Fraction of `rect`'s own area buried in any of `boxes` (summed, so a doubly-covered
 *  patch counts twice — exactly what makes a crowded spot score worse than a busy one). */
function buried(rect: BBox, boxes: readonly BBox[]): number {
  const area = rect.w * rect.h;
  if (!(area > 0)) return 0;
  let sum = 0;
  for (const b of boxes) sum += overlapArea(rect, b);
  return sum / area;
}

/** How badly a text box at `rect` is crowded: what it is buried in, weighted. Drawn
 *  geometry is bad; another room's already-placed name is 40× worse, because two names
 *  on top of each other is the one failure a reader cannot decode. */
function crowding(rect: BBox, obstacles: readonly BBox[], placed: readonly BBox[]): number {
  return W_OBSTACLE * buried(rect, obstacles) + W_PLACED * buried(rect, placed);
}

/**
 * Move each labelled area's name + area text off whatever is drawn under it.
 *
 * Mutates `nodes` in place (replacing, never editing, the text nodes it moves), which is
 * safe: every node in the list was freshly built by this `toScene` call. Groups are
 * visited in `plotOrder` (card AL3a) and each placed label becomes an obstacle for the next, so two
 * labels can never be relocated onto each other — and an `outdoor` surface takes its turn
 * among the rooms rather than after them, which is what keeps a plan with no ground on
 * exactly the group list, and therefore exactly the bytes, it would have without ground.
 */
function relocateLabelsBefore(
  nodes: SceneNode[],
  groups: readonly LabelGroup[],
  ir: ResolvedPlan,
  sizes: RenderSizes,
  chains?: ChainLines,
): void {
  if (groups.length === 0) return;
  const clear = sizes.roomFont * CLEARANCE;

  // Nodes a room contributed are not obstacles to their own room; the label text is
  // tracked as a sequentially-placed rect below, and the floor fill is what the label
  // sits ON.
  const own = new Set<number>();
  for (const g of groups) for (let i = g.from; i < g.to; i++) own.add(i);

  const obstacles: BBox[] = [];
  // Walls come from the IR, per segment. The lowered wall nodes are a UNIONED region
  // whose bounding box is the entire building — true, useless, and it would make every
  // label in the plan read as colliding.
  for (const w of ir.walls) {
    for (const s of segmentsOfWall(w)) {
      // A CURVED edge is banded along its own tessellation rather than boxed whole: one
      // box round a quarter arc would claim the entire square it turns through, most of
      // which is the room the label is trying to sit in.
      const run = s.arc ? arcTessellate(s.arc) : [s.a, s.b];
      for (let k = 0; k + 1 < run.length; k++) {
        const b = bboxOfPoints(segmentRectangle(run[k]!, run[k + 1]!, s.thickness));
        if (b) obstacles.push(inflate(b, clear));
      }
    }
  }
  // Everything else that is already drawn: furniture and its labels, door leaves and
  // swings, window panes, opening covers, stair/elevator symbols, axis bubbles and —
  // the reason this pass runs where it does — the `dims auto` numbers. `floor` is what
  // a label sits on, and the wall passes were handled above.
  for (let i = 0; i < nodes.length; i++) {
    if (own.has(i)) continue;
    const n = nodes[i]!;
    if (n.layer === "floor" || n.layer === "wallFill" || n.layer === "wallFace") continue;
    // A roof outline is the same trap as the unioned wall region above: its bounding box
    // is the whole building plus the eaves, so treating it as an obstacle would bury every
    // label in the plan at once and set the relocation pass loose on all of them. It is
    // also nothing a label collides WITH — an overhang is drawn above the plane the names
    // are written on.
    if (n.layerName === ROOF_LAYER) continue;
    // The same argument, for the same reason, for the ground. A `fence` node's
    // bounding box is its whole run — often the entire site — and a balcony's rail ticks
    // sit outside the building; neither is something a room name can collide with, and
    // treating either as an obstacle would set the relocation pass loose on every label
    // in the plan. The surfaces themselves ride the `floor` pass and are already skipped
    // above; this catches the rails and the fences, which ride `furniture`.
    //
    // Note what is NOT skipped: an `outdoor` LABEL, which rides `labels` like a room's.
    // Two names printed on top of each other is exactly the collision this pass exists
    // for, so a room label does move off a terrace's name.
    if (n.layer !== "labels" && n.layerName !== undefined && OUTDOOR_LAYERS.includes(n.layerName)) continue;
    const b = primBBox(n.prim);
    if (b) obstacles.push(inflate(b, clear));
  }

  tally.obstacles = obstacles.length;
  const placed: BBox[] = [];
  /** A group's texts and the box they draw, the wider of the estimate and the ink (card AL3w). */
  const boxOf = (g: LabelGroup): { texts: number[]; rect: BBox | null } => {
    const texts: number[] = [];
    for (let i = g.from; i < g.to; i++) {
      const n = nodes[i]!;
      if (n.layer === "labels" && n.prim.t === "text") texts.push(i);
    }
    let rect: BBox | null = null;
    for (const i of texts) {
      const prim = nodes[i]!.prim;
      let b = primBBox(prim);
      if (b && prim.t === "text" && prim.rotate === undefined) {
        const w = symbolExtent(prim).w;
        if (w > b.w) b = { x: b.x + (b.w - w) / 2, y: b.y, w, h: b.h };
      }
      if (b) rect = rect ? unionBBox(rect, b) : b;
    }
    return { texts, rect };
  };
  const order = plotOrder(nodes, groups);
  // Card AL3a: an authored label stands where it is drawn from the first turn.
  for (const g of order) {
    const { rect } = boxOf(g);
    if (g.fixed && rect) placed.push(rect);
  }
  for (const g of order) {
    const { texts, rect: rect0 } = boxOf(g);
    if (texts.length === 0 || !rect0) continue;

    // An explicit `label "…" at (x,y)` is the author's decision and is never overruled —
    // it is also the anchor `W_ROOM_LABEL_OUTSIDE` reports on, so moving it would make
    // that diagnostic describe a position nothing is drawn at. (`outdoor` has no such
    // clause, so its groups are never `fixed`; the field is the room's.) Placed above.
    if (g.fixed) continue;

    // Sixth edit (card SR7.74b): a surface's label also moves off a chain's line, read by the
    // compiler's own line test (`chains.through`, the pass's input), and each place pays for the
    // chains through its texts.
    const lines = g.offChains ? chains : undefined;
    const through = (reader: ChainLines, dx: number, dy: number): number => {
      let n = 0;
      for (const i of texts) {
        const prim = nodes[i]!.prim;
        if (prim.t !== "text") continue;
        n += reader.through(dx === 0 && dy === 0 ? prim : { ...prim, at: { x: prim.at.x + dx, y: prim.at.y + dy } });
      }
      return n;
    };
    const crossed = (dx: number, dy: number): number => through(lines!, dx, dy);
    // Seventh edit (card SR7.74k): a surface's own edge lines (`g.edges`, the pass's input) are read
    // by the same line test, apart from the score; a label clear of all else that they run through
    // is not searched, only given the relief below.
    const edges = g.edges;
    const onEdges = (dx: number, dy: number): number => through(edges!, dx, dy);
    const searched = !(
      buried(rect0, obstacles) + buried(rect0, placed) <= COLLIDE_MIN &&
      (!lines || crossed(0, 0) === 0)
    );
    if (!searched && (!edges || onEdges(0, 0) === 0)) {
      placed.push(rect0);
      continue;
    }

    if (searched) tally.searched++;
    const { ring, anchor } = g;
    const bb = polygonBounds(ring);
    const diag = Math.max(1, Math.hypot(bb.w, bb.h));
    let lastCrossed = 0;
    let lastClear = false;
    let lastCrowd = 0;
    const score = (p: Point, preference: number): number => {
      const rect = shiftBBox(rect0, p.x - anchor.x, p.y - anchor.y);
      const outside = rectInsidePolygon(rect, ring) ? 0 : W_OUTSIDE;
      const s = preference + outside + crowding(rect, obstacles, placed);
      lastCrowd = outside + crowding(rect, obstacles, placed);
      if (!lines) return s;
      lastCrossed = crossed(p.x - anchor.x, p.y - anchor.y);
      lastClear = lastCrossed === 0 && buried(rect, obstacles) + buried(rect, placed) <= COLLIDE_MIN;
      lastCrowd += W_CHAIN * lastCrossed;
      return s + W_CHAIN * lastCrossed;
    };

    // The incumbent is candidate zero and carries preference 0, so it wins every tie.
    let best = anchor;
    let bestScore = score(anchor, 0);
    const anchorCrossed = lastCrossed;
    let bestCrossed = lastCrossed;
    let bestClear = lastClear;
    let bestCrowd = lastCrowd;
    let inkW = 0;
    for (const i of texts) {
      const prim = nodes[i]!.prim;
      if (prim.t === "text") inkW = Math.max(inkW, inkExtent(prim).w);
    }
    const inkAt = (b: BBox): BBox => ({ x: b.x + (b.w - inkW) / 2, y: b.y, w: inkW, h: b.h });
    const offLimit = rectAreaOutside(inkAt(rect0), ring) + inkAt(rect0).w * inkAt(rect0).h * 1e-9;
    const candidate = (p: Point): boolean =>
      pointInPolygon(p.x, p.y, ring) &&
      !(rectAreaOutside(inkAt(shiftBBox(rect0, p.x - anchor.x, p.y - anchor.y)), ring) > offLimit);
    /** The cells the spans leave across `bb`, by the plain scan (the pass asks its grid). */
    const cells = (spans: readonly { line: BBox; strokes: readonly BBox[] }[]): Point[] => {
      const strokes = spans.flatMap((s) => s.strokes);
      const inBand = (band: BBox): BBox[] => [
        ...obstacles.filter((b) => overlapArea(band, b) > 0),
        ...placed.filter((b) => overlapArea(band, b) > 0),
        ...strokes,
      ];
      const places: Point[] = [];
      const lineBoxes = spans.map((s) => s.line);
      for (const dy of gapCentres(
        lineBoxes,
        (b) => (b.w >= b.h ? [b.y, b.y + b.h] : null),
        bb.y,
        bb.y + bb.h,
        rect0.y,
        rect0.y + rect0.h,
      )) {
        const band: BBox = { x: bb.x, y: rect0.y + dy, w: bb.w, h: rect0.h };
        const along = (b: BBox): [number, number] | null =>
          b.y < band.y + band.h && b.y + b.h > band.y ? [b.x, b.x + b.w] : null;
        for (const dx of gapCentres(inBand(band), along, bb.x, bb.x + bb.w, rect0.x, rect0.x + rect0.w))
          places.push({ x: anchor.x + dx, y: anchor.y + dy });
      }
      for (const dx of gapCentres(
        lineBoxes,
        (b) => (b.h > b.w ? [b.x, b.x + b.w] : null),
        bb.x,
        bb.x + bb.w,
        rect0.x,
        rect0.x + rect0.w,
      )) {
        const band: BBox = { x: rect0.x + dx, y: bb.y, w: rect0.w, h: bb.h };
        const down = (b: BBox): [number, number] | null =>
          b.x < band.x + band.w && b.x + b.w > band.x ? [b.y, b.y + b.h] : null;
        for (const dy of gapCentres(inBand(band), down, bb.y, bb.y + bb.h, rect0.y, rect0.y + rect0.h))
          places.push({ x: anchor.x + dx, y: anchor.y + dy });
      }
      return places;
    };
    if (searched)
      for (const fy of FRACTIONS) {
        for (const fx of FRACTIONS) {
          const p: Point = { x: bb.x + bb.w * fx, y: bb.y + bb.h * fy };
          let w = 0;
          for (const i of texts) {
            const prim = nodes[i]!.prim;
            if (prim.t === "text") w = Math.max(w, inkExtent(prim).w);
          }
          const inkOf = (b: BBox): BBox => ({ x: b.x + (b.w - w) / 2, y: b.y, w, h: b.h });
          const start = inkOf(rect0);
          const limit = rectAreaOutside(start, ring) + start.w * start.h * 1e-9;
          const shifted = shiftBBox(rect0, p.x - anchor.x, p.y - anchor.y);
          if (!pointInPolygon(p.x, p.y, ring) || rectAreaOutside(inkOf(shifted), ring) > limit) continue;
          const s = score(p, 1 + (Math.hypot(p.x - anchor.x, p.y - anchor.y) / diag) * W_DISTANCE);
          if (s < bestScore) {
            bestScore = s;
            best = p;
            bestCrossed = lastCrossed;
            bestClear = lastClear;
            bestCrowd = lastCrowd;
          }
        }
      }
    // Sixth edit, continued: a label a chain runs through, at its anchor or at the best place, with
    // no clear place yet, is tried in each cell the chains leave: centred in each run, along each gap
    // between two chains, that no obstacle, placed label or chain stroke stands in. The boxes in a
    // band are found by the plain scan here (the pass asks its grid).
    if (lines && (anchorCrossed > 0 || bestCrossed > 0) && !bestClear) {
      let w = 0;
      for (const i of texts) {
        const prim = nodes[i]!.prim;
        if (prim.t === "text") w = Math.max(w, inkExtent(prim).w);
      }
      const inkOf = (b: BBox): BBox => ({ x: b.x + (b.w - w) / 2, y: b.y, w, h: b.h });
      const start = inkOf(rect0);
      const limit = rectAreaOutside(start, ring) + start.w * start.h * 1e-9;
      const spans = lines.near(bb);
      const strokes = spans.flatMap((s) => s.strokes);
      const inBand = (band: BBox): BBox[] => [
        ...obstacles.filter((b) => overlapArea(band, b) > 0),
        ...placed.filter((b) => overlapArea(band, b) > 0),
        ...strokes,
      ];
      const places: Point[] = [];
      const lineBoxes = spans.map((s) => s.line);
      const rows = gapCentres(
        lineBoxes,
        (b) => (b.w >= b.h ? [b.y, b.y + b.h] : null),
        bb.y,
        bb.y + bb.h,
        rect0.y,
        rect0.y + rect0.h,
      );
      for (const dy of rows) {
        const band: BBox = { x: bb.x, y: rect0.y + dy, w: bb.w, h: rect0.h };
        const along = (b: BBox): [number, number] | null =>
          b.y < band.y + band.h && b.y + b.h > band.y ? [b.x, b.x + b.w] : null;
        for (const dx of gapCentres(inBand(band), along, bb.x, bb.x + bb.w, rect0.x, rect0.x + rect0.w))
          places.push({ x: anchor.x + dx, y: anchor.y + dy });
      }
      const columns = gapCentres(
        lineBoxes,
        (b) => (b.h > b.w ? [b.x, b.x + b.w] : null),
        bb.x,
        bb.x + bb.w,
        rect0.x,
        rect0.x + rect0.w,
      );
      for (const dx of columns) {
        const band: BBox = { x: rect0.x + dx, y: bb.y, w: rect0.w, h: bb.h };
        const down = (b: BBox): [number, number] | null =>
          b.x < band.x + band.w && b.x + b.w > band.x ? [b.y, b.y + b.h] : null;
        for (const dy of gapCentres(inBand(band), down, bb.y, bb.y + bb.h, rect0.y, rect0.y + rect0.h))
          places.push({ x: anchor.x + dx, y: anchor.y + dy });
      }
      for (const p of places) {
        const shifted = shiftBBox(rect0, p.x - anchor.x, p.y - anchor.y);
        if (!pointInPolygon(p.x, p.y, ring) || rectAreaOutside(inkOf(shifted), ring) > limit) continue;
        tally.chainPlaces++;
        const s = score(p, 1 + (Math.hypot(p.x - anchor.x, p.y - anchor.y) / diag) * W_DISTANCE);
        if (s < bestScore) {
          bestScore = s;
          best = p;
          bestCrowd = lastCrowd;
        }
      }
    }
    // Seventh edit, continued: where the search left it (or where it is drawn), a label its own edge
    // lines run through moves to the best-scored place, of the incumbent, the lattice and the cells
    // the chains and its own lines leave, that none of its lines runs through and that is no more
    // crowded (its score but the distance preference no higher); with none, it stays.
    if (edges && onEdges(best.x - anchor.x, best.y - anchor.y) > 0) {
      tally.relieved++;
      const limit = bestCrowd;
      let relief: Point | null = null;
      let reliefScore = Infinity;
      const places: { p: Point; preference: number }[] = [{ p: anchor, preference: 0 }];
      for (const fy of FRACTIONS)
        for (const fx of FRACTIONS) {
          const p: Point = { x: bb.x + bb.w * fx, y: bb.y + bb.h * fy };
          if (candidate(p))
            places.push({ p, preference: 1 + (Math.hypot(p.x - anchor.x, p.y - anchor.y) / diag) * W_DISTANCE });
        }
      for (const p of cells([...(lines ? lines.near(bb) : []), ...edges.near(bb)]))
        if (candidate(p))
          places.push({ p, preference: 1 + (Math.hypot(p.x - anchor.x, p.y - anchor.y) / diag) * W_DISTANCE });
      for (const { p, preference } of places) {
        const s = score(p, preference);
        if (lastCrowd <= limit && s < reliefScore && onEdges(p.x - anchor.x, p.y - anchor.y) === 0) {
          relief = p;
          reliefScore = s;
        }
      }
      if (relief) best = relief;
    }

    const dx = best.x - anchor.x;
    const dy = best.y - anchor.y;
    if (dx !== 0 || dy !== 0) {
      tally.moved++;
      for (const i of texts) {
        const n = nodes[i]!;
        if (n.prim.t !== "text") continue;
        nodes[i] = { ...n, prim: { ...n.prim, at: { x: n.prim.at.x + dx, y: n.prim.at.y + dy } } };
      }
    }
    placed.push(shiftBBox(rect0, dx, dy));
  }
}

/* ---------------------------------------------------------------------------
 * Harness
 * ------------------------------------------------------------------------- */

/** Deep equality with `Object.is` at the leaves; the first path that differs, or null. */
function differs(a: unknown, b: unknown, path = ""): string | null {
  if (typeof a === "number" || typeof b === "number")
    return Object.is(a, b) ? null : `${path}: ${String(a)} vs ${String(b)}`;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object")
    return a === b ? null : `${path}: ${String(a)} vs ${String(b)}`;
  const ka = Object.keys(a as object).sort();
  const kb = Object.keys(b as object).sort();
  if (ka.join() !== kb.join()) return `${path}: keys ${ka.join()} vs ${kb.join()}`;
  for (const k of ka) {
    const d = differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
}

/** What the replayed calls reached. */
interface Reach {
  calls: number;
  searched: number;
  moved: number;
  /** Calls with more obstacles or labels than the pass walks directly, so the grid answered. */
  gridCalls: number;
  /** Calls with more labels than that, so the placed labels' grid answered too. */
  placedGridCalls: number;
  /** Searched groups whose signature an earlier searched group of the same call had. */
  repeats: number;
  /** Groups whose name reached the pass wrapped onto several lines. */
  wrapped: number;
  /** Places tried in a gap between chains (card SR7.74b). */
  chainPlaces: number;
  /** Groups given the relief from their own edge lines (card SR7.74k). */
  relieved: number;
}

/** Replay every recorded call through the oracle; fail on the first node that differs. */
function replay(label: string): Reach {
  const reach: Reach = {
    calls: 0,
    searched: 0,
    moved: 0,
    gridCalls: 0,
    placedGridCalls: 0,
    repeats: 0,
    wrapped: 0,
    chainPlaces: 0,
    relieved: 0,
  };
  for (const c of calls.splice(0)) {
    const s0 = tally.searched;
    const m0 = tally.moved;
    const k0 = tally.chainPlaces;
    const v0 = tally.relieved;
    const mine = c.before.slice();
    relocateLabelsBefore(mine, c.groups, c.ir, c.sizes, c.chains);
    expect(mine.length, label).toBe(c.after.length);
    for (let i = 0; i < mine.length; i++) {
      if (mine[i] === c.after[i]) continue;
      expect(differs(c.after[i], mine[i], `${label} node ${i}`), label).toBeNull();
    }
    reach.calls++;
    reach.searched += tally.searched - s0;
    reach.moved += tally.moved - m0;
    reach.chainPlaces += tally.chainPlaces - k0;
    reach.relieved += tally.relieved - v0;
    // `DIRECT_TAIL` (32) boxes or fewer are walked without the grid.
    if (tally.obstacles > 32 || c.groups.length > 33) reach.gridCalls++;
    if (c.groups.length > 33) reach.placedGridCalls++;
    for (const g of c.groups) {
      for (let i = g.from; i < g.to; i++) {
        const p = c.before[i]!.prim;
        if (p.t === "text" && p.block) reach.wrapped++;
      }
    }
    const seen = new Set<string>();
    for (const g of c.groups) {
      const key = JSON.stringify([g.anchor, g.ring, g.to - g.from]);
      if (seen.has(key)) reach.repeats++;
      seen.add(key);
    }
  }
  return reach;
}

function corpus(): { name: string; src: string; world: World }[] {
  const out: { name: string; src: string; world: World }[] = [];
  for (const p of corpusFiles({ absolute: true }))
    out.push({ name: p, src: readFileSync(p, "utf8"), world: worldFor(dirname(p)) });
  const md = [
    ...walk(join(ROOT, "docs"), (f) => f.endsWith(".md")),
    ...readdirSync(ROOT)
      .filter((f) => f.endsWith(".md"))
      .map((f) => join(ROOT, f)),
  ];
  for (const p of md)
    for (const b of extractArchBlocks(readFileSync(p, "utf8")))
      out.push({ name: `${p}#${b.index}`, src: b.source, world: NULL_WORLD });
  return out;
}

const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;

describe("relocateLabels: the indexed pass against the full scan", () => {
  it("every storey of the corpus: every node the same, bit for bit", () => {
    let plans = 0;
    for (const c of corpus()) {
      compile(c.src, { noCache: true, world: c.world });
      plans++;
    }
    const r = replay("corpus");
    // Not vacuous: the corpus relocates labels, and some storeys are long enough for the grid.
    expect(plans).toBeGreaterThan(250);
    expect(r.calls).toBeGreaterThan(0);
    expect(r.moved).toBeGreaterThan(20);
    expect(r.gridCalls).toBeGreaterThan(0);
    expect(r.wrapped).toBeGreaterThan(0);
  }, 300_000);

  it("balconies under `dims auto` chains: the chain gaps are searched, every node the same (card SR7.74b)", () => {
    // Two first-contact apartments whose balcony's label no lattice place clears, so the gaps
    // between the chains yield places (two and six), and the agent-UX plan, whose chains stand
    // closer than its balcony's label is wide: its gaps are searched and yield none.
    for (const f of [
      "test/plans/plan-soundness/audits/first-contact-plans/1-apartment.arch",
      "test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-rerun-row6/1-apartment.arch",
      "test/finish-fixtures/agent-ux-prefinish.arch",
    ])
      compile(readFileSync(join(ROOT, f), "utf8"), { noCache: true });
    const r = replay("balconies");
    expect(r.searched).toBeGreaterThan(1);
    expect(r.chainPlaces).toBeGreaterThan(0);
    expect(r.moved).toBeGreaterThan(1);
    // Card SR7.74k: the search leaves the first apartment's area figure and the agent-UX plan's
    // name on their balcony's own railing, so both are given the relief.
    expect(r.relieved).toBeGreaterThan(1);
  });

  const degenerate: Record<string, string> = {
    "300 coincident rooms": plan(`  for i in 0..300 { room at (0,0) size 4000x3000 label "Room" }`),
    "200 near-coincident rooms": plan(`  for i in 0..200 { room at (i*7, i*3) size 4000x3000 label "R{i}" }`),
    "a crowded lattice (labels wider than rooms)": plan(
      `  for i in 0..14 { for j in 0..14 { room at (i*1200, j*1200) size 1200x1200 label "Room" } }`,
    ),
    "coincident L-shapes and circles": plan(
      `  for i in 0..80 { room polygon (0,0) (4000,0) (4000,1500) (2000,1500) (2000,3000) (0,3000) label "L" }\n` +
        `  for i in 0..80 { room circle at (2000,2000) radius 1500 label "C" }`,
    ),
    "fixed labels among moving ones": plan(
      `  for i in 0..120 { room at (0,0) size 4000x3000 label "Fixed" at (2000,1500) }\n` +
        `  for i in 0..120 { room at (0,0) size 4000x3000 label "Free" }`,
    ),
    "rooms piled on walls and furniture": plan(
      `  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }\n` +
        `  wall partition thickness 100 { (2000,0) (2000,3000) }\n` +
        `  for i in 0..150 { room at (0,0) size 4000x3000 label "Living" }\n` +
        `  furniture bed at (1000,1000) size 1600x2000\n  furniture sofa at (2400,400) size 1400x800`,
    ),
    // Names too wide for their rooms on one line, wrapped before the pass sees them: narrow
    // walled rooms, piled, with fixed ones among them and furniture to be moved off.
    "wrapped names among walls and furniture": plan(
      `  wall exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }\n` +
        `  for i in 1..6 { wall partition thickness 200 { (i*2000,0) (i*2000,6000) } }\n` +
        `  for i in 0..6 { for k in 0..12 { room at (i*2000,0) size 2000x6000 label "Bedroom {i} Suite" } }\n` +
        `  for i in 0..6 { for k in 0..6 { room at (i*2000,0) size 2000x6000 label "Sleeping {k}" at (i*2000+1000,2000) } }\n` +
        `  for i in 0..6 { furniture bed at (i*2000+300,2400) size 1400x2000 }`,
    ),
    "two storeys of the same pile": plan(
      `  level 1 { for i in 0..120 { room at (0,0) size 4000x3000 label "Room" } }\n` +
        `  level 2 { for i in 0..120 { room at (i, 0) size 4000x3000 label "Room" } }`,
    ),
  };
  for (const [name, src] of Object.entries(degenerate)) {
    it(`${name}: every node the same, bit for bit`, () => {
      const res = compile(src, { noCache: true });
      expect(
        res.diagnostics.filter((d) => d.severity === "error"),
        name,
      ).toEqual([]);
      const r = replay(name);
      expect(r.calls).toBeGreaterThan(0);
      expect(r.searched, name).toBeGreaterThan(30);
      expect(r.moved, name).toBeGreaterThan(30);
      expect(r.gridCalls, name).toBeGreaterThan(0);
      if (name.startsWith("wrapped")) expect(r.wrapped, name).toBeGreaterThan(30);
    }, 300_000);
  }

  it("a pile of identical rooms reaches the remembered sums (same signature, searched)", () => {
    compile(plan(`  for i in 0..200 { room at (0,0) size 4000x3000 label "Room" }`), { noCache: true });
    const r = replay("identical");
    expect(r.repeats).toBeGreaterThan(150);
    expect(r.searched).toBeGreaterThan(150);
  }, 300_000);
  it("synthetic: boxes the grid cannot hold (huge, NaN) and labels at the threshold", () => {
    // No compiled plan reaches these: `checkNumberDomain` drops a non-finite or out-of-range
    // element first. The pass is called directly so the plain-loop fallbacks run anyway.
    const text = (x: number, y: number, value = "Room"): SceneNode => ({
      layer: "labels",
      prim: { t: "text", at: { x, y }, value, size: 250, anchor: "middle", baseline: "central" },
      paint: {},
    });
    const box = (x: number, y: number, w: number, h: number): SceneNode => ({
      layer: "furniture",
      prim: {
        t: "polygon",
        pts: [
          { x, y },
          { x: x + w, y },
          { x: x + w, y: y + h },
          { x, y: y + h },
        ],
      },
      paint: {},
    });
    const ring: Point[] = [
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
      { x: 4000, y: 3000 },
      { x: 0, y: 3000 },
    ];
    // A NaN obstacle makes every sum NaN (no candidate is then strictly better), so it gets a
    // call of its own; the first call moves labels past huge boxes the grid cannot hold.
    for (const poisoned of [false, true]) {
      const odd = [1e301, -1e301, Number.NaN, 2e300, -0, 1 + 2 ** -52];
      const nodes: SceneNode[] = [];
      for (let k = 0; k < 60; k++) nodes.push(box(k % 7 === 0 ? 1e301 * (k % 2 ? 1 : -1) : 1000 + k, 1200, 800, 600));
      nodes.push(box(1e301, 1e301, 1e301, 1e301), box(-1e301, 0, 1e301, 10));
      if (poisoned) nodes.push(box(Number.NaN, Number.NaN, 10, 10));
      const groups: LabelGroup[] = [];
      for (let k = 0; k < 80; k++) {
        // The odd anchors come last: a NaN label, once placed, makes every later sum NaN.
        const x = k >= 60 ? odd[k % odd.length]! : k % 5 === 0 ? 2000 + 2 ** -40 : 2000;
        const from = nodes.length;
        nodes.push(text(x, 1500), text(x, 1800, "12.0 m²"));
        groups.push({ ring, anchor: { x, y: 1500 }, fixed: k % 9 === 0, from, to: nodes.length });
      }
      const ir = { walls: [] } as unknown as ResolvedPlan;
      const sizes = { roomFont: 250 } as RenderSizes;
      relocateLabels(nodes, groups, ir, sizes);
      const r = replay(`synthetic${poisoned ? " (NaN)" : ""}`);
      expect(r.searched).toBeGreaterThan(30);
      if (!poisoned) expect(r.moved).toBeGreaterThan(10);
    }
  });
});

describe("BoxSums against the plain loop", () => {
  // The relocations above compare decisions; this compares the sums under them, where adding
  // the same terms in another order is already a different float.
  it("property: the same float as summing every box in order, from any start", () => {
    // Ordinary values mostly; a rare NaN (which makes the rest of a sum NaN) or 1e301 (which
    // the grid cannot hold) keeps the fallbacks in play.
    const v = fc.oneof(
      { weight: 20, arbitrary: fc.constantFrom(-0, 0, 0.1, 0.3, 1, 7.7, 500.25, 1e3 + 0.1, 2e3, -1e3) },
      { weight: 1, arbitrary: fc.constantFrom(1e301, -1e301, Number.NaN) },
    );
    const ext = fc.constantFrom(0, 0.3, 1, 333.3, 1234.5, 3000, 3000, 3000, -5);
    const box = fc.tuple(v, v, ext, ext).map(([x, y, w, h]) => ({ x, y, w, h }));
    let nonzero = 0;
    fc.assert(
      fc.property(
        fc.array(box, { maxLength: 120, size: "max" }),
        fc.array(fc.tuple(box, fc.nat(), fc.constantFrom(0, 0.5, 1e9)), { maxLength: 20, size: "max" }),
        fc.constantFrom(100, 1000, 5000),
        (boxes, queries, cell) => {
          const sums = new BoxSums(cell);
          for (const b of boxes) sums.push(b);
          for (const [rect, start, base] of queries) {
            const from = boxes.length === 0 ? 0 : start % (boxes.length + 1);
            let plain = base;
            for (let i = from; i < boxes.length; i++) plain += overlapArea(rect, boxes[i]!);
            const got = sums.sum(rect, from, base);
            expect(Object.is(got, plain), `${got} vs ${plain}`).toBe(true);
            // A tail longer than the 32 the pass walks directly is answered by the grid.
            if (got !== base && !Number.isNaN(got) && boxes.length - from > 32) nonzero++;
          }
        },
      ),
      { numRuns: runs(1000), seed: 1519 },
    );
    expect(nonzero).toBeGreaterThan(floorAt(250));
  });
});
