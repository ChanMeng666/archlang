/**
 * Wall joinery, phase 2: who owns each side of every edge group (`classify`), for
 * `joinWalls` (`./joinery.ts`, whose header gives the four phases).
 */

import type { Point } from "../ast.js";
import type { CompileWork } from "../compile-work.js";
import { chargeDraw } from "../draw-meter.js";
import { distPointToArc } from "./arc.js";
import { distPointToSegment } from "../geometry.js";
import { MITER_LIMIT } from "../scene.js";
import type { GridBox } from "./grid-index.js";
import { cellsFilled, cellsSpanned, GridIndex } from "./grid-index.js";
import { PackedCells } from "./packed-cells.js";
import { type Edge, SNAP_MM, edgeEnd, edgeLength, edgeStart, edgeTangentAt, loopBBox, loopWinding } from "./band.js";
import { perp } from "./intersect.js";
import type { EdgeGroup, JoineryCut, JoineryWall } from "./joinery.js";
import { CERTAIN, type Doubt, STEPPED_OVER, doubtAt } from "./joinery-settle.js";

/**
 * A conservative reach for the per-wall spatial prefilter, as a multiple of the wall's
 * half-thickness.
 *
 * Every point of a band lies within `MITER_LIMIT · h` of the band's own boundary: a face
 * is `h` from the centreline, a square cap `√2 · h` from the end vertex, and a mitred
 * corner at most `MITER_LIMIT · h` from the vertex it turns about (past which `band.ts`
 * bevels). A corner with a thicker wall (`corners.ts`) may reach further from the vertex, but its
 * points stay between the wall's own two faces, so still within `h` of one. `1 + MITER_LIMIT` is that bound with slack, so a wall rejected by the filter
 * PROVABLY does not contain the point and never needs a winding test.
 */
const REACH_FACTOR = 1 + MITER_LIMIT;

/** A single edge's bounding box (arc bulges included, closed form). */
export const edgeBBox = (e: Edge): GridBox => loopBBox([e]);

/* ---------------------------------------------------------------------------
 * Phase 2 — who owns each side
 *
 * The question is: for a sub-edge, which wall's material lies just off it on each side?
 *
 * **The offset is DERIVED from the geometry, never a constant.** An earlier version
 * stepped a fixed tenth of a millimetre; that is unsound wherever another boundary runs
 * closer than the step, because the step then lands past it and reports that band's
 * answer instead. It showed as an ODD vertex in the boundary graph — one sub-edge kept,
 * the one beside it dropped — and therefore as a chain that could not close. The offset
 * used here is
 *
 *     δ = min( nearest OTHER boundary / 2 , this edge's own span / 4 )
 *
 * so by construction nothing can be crossed on the way out, and the reading is the exact
 * limit value. The split phase is what makes the first term meaningful: after it, no
 * other boundary crosses this sub-edge's interior, so the distance from the midpoint to
 * every non-coincident edge is strictly positive.
 *
 * **Why not a purely analytic rule.** It is tempting to skip the offset entirely: the
 * split guarantees that every other band is either disjoint from the sub-edge (one
 * winding test at the midpoint answers both sides) or COINCIDENT with it (its material
 * side is then read off that edge's own direction, since `band.ts` orients every loop
 * material-on-`+perp`). That is sound for other bands, but it is NOT sound for the
 * sub-edge's OWN band, because a band may overlap itself — an acute corner between a bulging arc and a straight run
 * buries part of its own boundary inside its own solid, and there the true windings are
 * 2 and 1 rather than 1 and 0, so the edge must be dropped and the analytic rule keeps
 * it. (Nor can the winding be decomposed into "everything else, plus one for the
 * material side": ray casting is not local. Square loop, midpoint on the top edge — the
 * other three edges already contribute 1, so the decomposition reports 2 and 1 where the
 * truth is 1 and 0.) The offset asks the whole question at once and cannot disagree with
 * itself.
 *
 * The COINCIDENCE grouping is still what the phase is built on, for two reasons: it
 * deduplicates a face two walls share into one emitted edge, and it collapses N
 * coincident sub-edges into one pair of readings instead of N.
 * ------------------------------------------------------------------------- */

/**
 * A group's own reading (its offset, its two probes, the sorting and the allocation around them) and an
 * edge's place in the wall index, each in units of one read: about forty reads' time apiece, measured
 * over plans of every shape (`test/drawing-meter.test.ts`). An edge whose box occupies more cells of the
 * index than this is charged one unit per cell instead.
 */
const GROUP_WORK = 40;

/** How near an edge group's midpoint a band edge of `w` must come for `w` to be asked about its probes. */
export const reachOf = (w: JoineryWall): number => (w.thickness / 2) * REACH_FACTOR + SNAP_MM * 4;

/** A sub-edge's owner on one side: the thickest wall whose material is there, or `null`. */
type Owner = JoineryWall | null;

/** Nonzero winding over a wall's whole band (its outer loop and any hole). */
function bandContains(w: JoineryWall, p: Point): boolean {
  let n = 0;
  for (const l of w.loops) n += loopWinding(l, p);
  return n !== 0;
}

/**
 * Owner priority: **thickest wins**, ties broken by the lower `index` - applied by
 * scanning a {@link byOwnership}-sorted candidate list and taking the first hit.
 *
 * That single rule is what makes a 100 mm partition drawn along the same centreline as a
 * 250 mm shell vanish into the shell instead of drawing two faces inside its poche - and
 * it is a rule about the WALLS, not about draw order, so it cannot be changed by
 * reordering statements.
 */
/** Thickest first, ties by index — the order a candidate list is scanned in. */
const byOwnership = (a: JoineryWall, b: JoineryWall): number => b.thickness - a.thickness || a.index - b.index;

/**
 * The walls a probe point may belong to, as {@link ownerAt} and {@link faceAt} ask them: `walls`
 * thickest-first ({@link byOwnership}), and `covers(i, p)`, whether `walls[i]` is one of the
 * walls NEAR the group's midpoint (some band edge of it within its reach) AND its band contains
 * `p`. Those are the two filters the classification always applied, one after the other: a wall
 * list built from the near walls, then a winding test. `covers` applies them lazily and in the
 * order that skips the most work (see `joinWalls`), and both are pure, so asking them in another
 * order cannot change an answer.
 */
interface Near {
  walls: readonly JoineryWall[];
  covers: (i: number, p: Point) => boolean;
}

/**
 * The wall a point belongs to, or `null` when it is in open air or inside an opening.
 * `near.walls` arrives thickest-first, so the FIRST band that covers the point is the
 * answer and the rest need no winding test — which matters, because the winding walk is
 * this layer's hottest loop.
 *
 * A cut wins over every wall: a doorway is a hole, and a hole is not owned. Whether ANY
 * cut contains the point is all that is asked of the cuts, so they are walked straight
 * out of the index's cells: a cut met in two cells is asked twice and answers the same,
 * and the order they come in cannot change an "any". (That walk used to go through
 * `queryBox`, which builds a `Set` and an array per probe only to de-duplicate them.)
 * Each cut edge wound is counted (`wind`) before it is wound.
 */
function ownerAt(p: Point, near: Near, cuts: GridIndex<JoineryCut>, wind: (n: number) => void): Owner {
  let inCut = false;
  cuts.forEach({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y }, (c) => {
    if (inCut) return;
    wind(c.loop.length);
    if (loopWinding(c.loop, p) !== 0) inCut = true;
  });
  if (inCut) return null;
  for (let i = 0; i < near.walls.length; i++) if (near.covers(i, p)) return near.walls[i]!;
  return null;
}

/**
 * One edge group, read on both sides: the owner, and (only for a split) that side's face; `d` is the
 * offset both sides were probed at.
 */
export interface Classified {
  edge: Edge;
  d: number;
  plus: Owner;
  minus: Owner;
  plusFace?: string;
  minusFace?: string;
  /** Whether another boundary runs so near that the reading may be wrong (`./joinery-settle.ts`). */
  doubt: Doubt;
}

/** Distance from a point to an edge — exact for both kinds, never sampled. */
const edgeDist = (p: Point, e: Edge): number =>
  e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, edgeStart(e), edgeEnd(e));

/**
 * A box every point that the classification measures or winds on some edges lies in, and the
 * largest coordinate magnitude in it (`mag`), which every test against it scales its rounding
 * allowance by ({@link slack}); `null` when a coordinate is not finite, and such a box never
 * prunes anything.
 *
 * An ARC counts as its whole circle plus its two ends: `distPointToArc` measures to a point of the
 * circle or to an end, and an interned end sits up to `SNAP_MM` off the circle, so the arc's own
 * extremes bound neither.
 */
interface Reach extends GridBox {
  mag: number;
}

/** The {@link Reach} of some edges. */
function reachBox(edges: readonly Edge[]): Reach | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  // `Math.min`/`Math.max`, not a comparison: they carry a NaN through, and a NaN box is `null`.
  const take = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const e of edges) {
    if (e.t === "line") {
      take(e.a.x, e.a.y);
      take(e.b.x, e.b.y);
      continue;
    }
    const { center: c, a, b } = e.arc;
    const r = Math.abs(e.arc.r);
    take(c.x - r, c.y - r);
    take(c.x + r, c.y + r);
    take(a.x, a.y);
    take(b.x, b.y);
  }
  if (!(Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(maxX) && Number.isFinite(maxY))) return null;
  return { minX, minY, maxX, maxY, mag: Math.max(-minX, -minY, maxX, maxY) };
}

/**
 * The rounding allowance of a test of `p` against the box `b` at distance `r`: {@link ULPS} of every
 * magnitude the tested computation works with, so it is the same few ulps at any location, never a
 * fixed length. Each value a prune stands in for is within a few ulps of those magnitudes of the
 * exact value it is compared with:
 *
 *  - `distPointToSegment` measures to `a + t·(b − a)`, `t` clamped to [0, 1]: a point in the edge's
 *    box up to about 4 ulps of `mag`, and the distance (two differences and a `hypot`) is within 3
 *    ulps of the exact one;
 *  - `distPointToArc` is `| |p − c| − r |` (the distance to a point of the circle, in the box) or the
 *    distance to an end (in the box), within about 4 ulps of `|p| + mag`;
 *  - a ray crossing (`rayCrossingLine`, `rayCrossingArc`) compares `p.y` with the ends (a line's are
 *    the box's own coordinates, an arc piece's are `c + r · (cos, sin)`, in the box up to about 3 ulps
 *    of `mag`), and its abscissa is `a.x + t·(b.x − a.x)` for `t` in [0, 1] or `c.x ± √(r² − dy²)`,
 *    whose root is at most `|r|`, so never right of the box by more than about 6 ulps of `mag`.
 *
 * `r` is in the sum because the comparison it ends in (`d < 2 · cap`, `d > reach`) rounds at its
 * scale. 64 ulps is ten times what the list adds up to.
 */
const slack = (b: Reach, p: Point, r: number): number => ULPS * (b.mag + Math.abs(p.x) + Math.abs(p.y) + r);

/** The relative rounding allowance {@link slack} works in. */
const ULPS = 64 * Number.EPSILON;

/**
 * PROVABLY every edge in `b` measures more than `r` from `p`: some axis gap to the box exceeds `r`
 * plus the {@link slack}, and an edge's measured points lie inside its box. False whenever anything
 * is NaN, so a NaN is read.
 */
function far(b: Reach | null, p: Point, r: number): boolean {
  if (b === null) return false;
  const s = r + slack(b, p, r);
  return b.minX - p.x > s || p.x - b.maxX > s || b.minY - p.y > s || p.y - b.maxY > s;
}

/**
 * PROVABLY a winding test of `p` against the loops in `b` counts 0 (`loopWinding`, which casts a
 * `+x` ray): `p` lies above or below every edge, so no edge straddles the ray's line, or right of
 * every edge, so no crossing lies on the ray ({@link slack} gives the margins). Left of the box is
 * NOT read: the crossings there cancel only as a whole loop, and a skipped near-tangent arc crossing
 * could break that.
 */
function cannotWind(b: Reach | null, p: Point): boolean {
  if (b === null) return false;
  const s = slack(b, p, 0);
  return p.y < b.minY - s || p.y > b.maxY + s || p.x > b.maxX + s;
}

/**
 * Cell size for the fine index behind `dmin` ({@link classify}): {@link pointCell}'s, or `floor` when
 * that is larger, doubled until the boxes occupy at most {@link FINE_CELLS_PER_BOX} cells each on
 * average, counted as `GridIndex.insert` buckets them. The queries are points, so the finest cell is
 * best, but a band's tiny bevel pieces can make the median so small that each long face lands in
 * thousands of cells; the cap keeps building the index linear in the edges. Each doubling is one pass
 * over the boxes, and the doubling ends at the latest once the largest box spans two cells a side.
 */
function fineCell(boxes: readonly GridBox[], floor: number): number {
  let cell = Math.max(pointCell(boxes), floor);
  for (;;) {
    let total = 0;
    for (const b of boxes) total += cellsSpanned(b, cell);
    if (!(total > FINE_CELLS_PER_BOX * boxes.length)) return cell;
    cell *= 2;
  }
}

/** The average cells per box {@link fineCell} allows. */
const FINE_CELLS_PER_BOX = 8;

/**
 * The entries a group's full scan must read in a wall-index cell before {@link classify} builds a reader
 * for the cell's later groups: below that, measuring every entry for every group costs less than
 * building one.
 */
const CROWDED = 32;

/**
 * Phase 2 itself: each edge group's two readings (see the phase header), and a face for each when
 * `faces` is given. `walls` and `cuts` come sorted by `index`.
 *
 * ## What a group reads, and what it may skip (card RM9.123)
 *
 * A group reads two things off the wall index's CELL that holds its midpoint (`wallIndex`, whose
 * boxes are each band edge's box grown by the wall's reach): the walls NEAR the midpoint (a band
 * edge of the wall within its reach, the candidates a probe may belong to), and `dmin`, the nearest
 * boundary at least `SNAP_MM` away, of which only `min(cap, dmin / 2)` is ever used. The full scan
 * measures every entry of the cell for both, and most groups still take it: a cell holds a few edges.
 * But it is sub-edges x band-edges where bands overlap (a cell of 200 overlapping walls handed each
 * group all of their 20,000 edges), so once a group's scan has read {@link CROWDED} entries, every later
 * group in that cell reads it through a reader built once for the cell ({@link Crowd}), which asks each
 * question only where it can matter, every skip PROVEN not to change the answer:
 *
 *  - `dmin` changes the result only through an edge nearer than `2 · cap`, so it measures only the
 *    cell's entries whose own {@link reachBox} comes within that, found through a fine index over the
 *    cell's own entries (so the set it could read is still the cell's), and the cuts whose box comes
 *    that near. Its queries walk at most four cells, wherever the plan sits.
 *  - A probe asks the cell's walls in the same order (thickest first), and a wall can be its owner only
 *    if its band contains the probe ({@link cannotWind} rules most out with no read) and it is near the
 *    midpoint: asked once per group and wall, reading the wall's entries in the cell only until one is
 *    within reach, and skipping the entries (and whole walls) whose box is beyond it.
 *
 * So the walls a probe could pick and the offset it is read at are the ones the full scan produced,
 * and the output is byte-identical (`test/joinery-classify-oracle.test.ts` holds this against the full
 * scan, through each group's offset `d`). The work is counted (`src/compile-work.ts`): into
 * `work.joineryClassifyReads` each entry a scan measures, each cut it asks and each cut edge it measures;
 * for a crowded cell's reader, each entry of the cell once when it is built, each fine query, each edge
 * the fine index or a near-test hands over, each cut asked, and once more each edge or cut edge measured,
 * so a box test that stops pruning shows. Into
 * `work.joineryWindingReads` each wall asked about a probe and each edge a winding test walks (`ownerAt`
 * adds the cut edges it winds).
 *
 * Two walls that share an `index` share a slot, and the full scan kept the first one met; reading
 * lazily cannot tell which that was, so such an input (no caller makes one) always takes the full scan.
 */
export function classify(
  groups: readonly EdgeGroup[],
  walls: readonly JoineryWall[],
  cuts: readonly JoineryCut[],
  faces: readonly string[] | undefined,
  work: CompileWork | undefined,
  fuse = SNAP_MM,
): Classified[] {
  let reads = 0;
  let winds = 0;
  // The work is charged to the drawing's meter before it is done (`src/draw-meter.ts`), in units of one
  // read: a wound edge is an eighth of one, a group's own reading ({@link GROUP_WORK}) forty, and an
  // indexed edge forty or, where its box fills more of the index's cells, one per cell (charged below,
  // before the index is built), so the charge tracks the time whatever the plan's shape.
  const tick = (n: number): void => {
    reads += n;
    chargeDraw(0, n);
  };
  const wind = (n: number): void => {
    winds += n;
    chargeDraw(0, (n + 7) >> 3);
  };
  const bandSize = (w: JoineryWall): number => w.loops.reduce((n, l) => n + l.length, 0);
  chargeDraw(0, GROUP_WORK * walls.reduce((n, w) => n + bandSize(w), 0));
  // Spatial index over each wall's BAND EDGES, so the containment question reaches only
  // the walls actually near the point. Indexing the wall's whole bbox instead is what
  // made this the hot loop: a closed ring's band bbox is the WHOLE BUILDING, so every
  // midpoint wound every wall in the plan.
  const edgeBoxes: GridBox[] = [];
  const entries: Array<{ wall: JoineryWall; edge: Edge; reach: number; slot: number }> = [];
  // One SLOT per distinct wall `index`, so a group can de-duplicate candidate walls by
  // index with a stamp array instead of a `Set` per group. Keyed by the index VALUE, as the
  // `Set` was, so two walls that shared an index would still collapse to the first one met.
  const slotOf = new Map<number, number>();
  for (const w of walls) {
    // Grown by the offset ceiling too: a wall that covers the PROBE must be a
    // candidate, and the probe sits up to `SNAP_MM * 4` off the midpoint queried.
    const g = reachOf(w);
    let slot = slotOf.get(w.index);
    if (slot === undefined) {
      slot = slotOf.size;
      slotOf.set(w.index, slot);
    }
    for (const l of w.loops) {
      for (const e of l) {
        const b = edgeBBox(e);
        const box = { minX: b.minX - g, minY: b.minY - g, maxX: b.maxX + g, maxY: b.maxY + g };
        edgeBoxes.push(box);
        entries.push({ wall: w, edge: e, reach: g, slot });
      }
    }
  }
  // Sized by `pointCell`, because the queries here are single POINTS: a fine cell keeps
  // the candidate list per probe short, and the distance test that follows is what stops
  // a winding walk. Coarsening it to `spanCell` was measured and is 50% slower overall.
  const wallCells = new PackedCells();
  const wallIndex = new GridIndex<number>(pointCell(edgeBoxes), undefined, wallCells);
  // An edge counts in every cell its box occupies, and the median box sets the cell, so one long edge among
  // short ones can occupy thousands. Its place is charged by those cells, held or not (only the cells asked
  // for below are), one unit each, with the {@link GROUP_WORK} charged above as the floor that already
  // prices an ordinary edge's few: before any cell is filled (card RM9.128).
  let cells = 0;
  for (const b of edgeBoxes) cells += Math.max(cellsSpanned(b, wallIndex.cellSize) - GROUP_WORK, 0);
  chargeDraw(0, cells);
  const cutCellsHeld = new PackedCells();
  const cutIndex = new GridIndex<JoineryCut>(pointCell(cuts.map((c) => c.bbox)), undefined, cutCellsHeld);
  // A cut counts in every cell its box occupies too, and the median cut sets the cell: a wide opening
  // among many narrow ones can occupy thousands (900 of them 14 million). Charged as an edge's place is, one unit a cell past a floor, before any cell is
  // filled. The floor is {@link GROUP_WORK} for each edge of the cut's loop, which is what reading
  // those edges as groups is charged below: it prices an ordinary cut's few cells, and no cut of the
  // corpus fills more than 70, so no plan of it counts more than it did. A cut too large to bucket is
  // one entry, which every scan that reads it pays for (card RM9.135).
  let cutCells = 0;
  for (const c of cuts) {
    cutCells += Math.max(cellsFilled(c.bbox, cutIndex.cellSize) - GROUP_WORK * c.loop.length, 0);
  }
  chargeDraw(0, cutCells);
  // Each group's own reading, before anything is held for one.
  for (let gi = 0; gi < groups.length; gi++) chargeDraw(0, GROUP_WORK);
  // The groups are known, so the indices hold only the cells they ask about (card RM9.1065): the walls' at
  // the midpoint; the cuts' there and at both probes, which lie within the offset's ceiling of it. Where a
  // cut cell is no wider than that, the cells would be many: every cell the cuts fill is held instead. A question
  // about a cell not listed here is answered in full all the same, and shows in `PackedCells.missed`.
  const size = wallIndex.cellSize;
  const cutSize = cutIndex.cellSize;
  // Twice the ceiling {@link capOf} gives, and the rounding of the sum anywhere in the plan.
  let most = 0;
  for (const { mid } of groups) most = Math.max(most, Math.abs(mid.x) + Math.abs(mid.y));
  const probe = 8 * SNAP_MM + ULPS * most;
  const askCuts = cuts.length > 0 && cutSize > 2 * probe;
  for (const { mid } of groups) {
    const { x, y } = mid;
    // `Math.floor(v / cellSize)` is the index's own cell rule, so this is the cell the scan reads.
    wallCells.ask(Math.floor(x / size), Math.floor(y / size));
    if (!askCuts) continue;
    // A box narrower than a cell: its corners' cells are all it meets.
    for (const px of [x - probe, x + probe])
      for (const py of [y - probe, y + probe]) cutCellsHeld.ask(Math.floor(px / cutSize), Math.floor(py / cutSize));
  }
  for (let i = 0; i < entries.length; i++) wallIndex.insert(edgeBoxes[i]!, i);
  for (const c of cuts) cutIndex.insert(c.bbox, c);

  const pointBox = (p: Point): GridBox => ({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });

  // The most doubt a boundary met so far leaves the group being read in. An edge too short for its reader
  // to look that far round it always is in the most, so both readers say the same of it.
  let doubt: Doubt = CERTAIN;
  const atFirst = (cap: number): Doubt => (cap < SNAP_MM ? STEPPED_OVER : CERTAIN);
  const doubted = (d: number): void => {
    if (doubtAt(d) > doubt) doubt = doubtAt(d);
  };
  /** Group `gi`'s readings, given its offset ceiling, its `dmin` and its candidate walls. */
  const readGroup = (gi: number, cap: number, dmin: number, near: Near): Classified => {
    const g = groups[gi]!;
    // A floor keeps a pathologically close neighbour from collapsing the step to zero.
    const d = Math.max(Math.min(cap, dmin / 2), 1e-9);
    const n = perp(edgeTangentAt(g.rep, g.mid));
    const read = (sign: 1 | -1): Owner => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return ownerAt(p, near, cutIndex, wind);
    };
    const plus = read(1);
    const minus = read(-1);
    if (!faces) return { edge: g.rep, d, plus, minus, doubt };
    // A split also asks which FACE the solid on each side belongs to (`faceAt`), at the
    // very probe point the owner was read at.
    const face = (sign: 1 | -1, owner: Owner): string | undefined => {
      const p = { x: g.mid.x + sign * n.x * d, y: g.mid.y + sign * n.y * d };
      return faceAt(p, owner, near, faces);
    };
    return { edge: g.rep, d, plus, minus, plusFace: face(1, plus), minusFace: face(-1, minus), doubt };
  };

  /**
   * The ceiling is deliberately SMALL - four times the interner's own fusing distance,
   * or a quarter of the edge if that is smaller. It does not need to be the largest
   * safe step, only a safe one, and a large ceiling makes the search box large too.
   */
  const capOf = (g: EdgeGroup): number => {
    let cap = Math.min(edgeLength(g.rep) / 4, SNAP_MM * 4);
    if (g.rep.t === "arc") cap = Math.min(cap, g.rep.arc.r / 4);
    return cap;
  };

  const out = new Array<Classified>(groups.length);
  const seen = new Int32Array(slotOf.size).fill(-1);
  // No cell is found crowded when two walls share an index (see above).
  const distinct = slotOf.size === walls.length;
  let shared: ReturnType<typeof share> | undefined;
  let made = 0;
  // The groups are read a cell at a time, in their own order within it, so that one crowded cell's reader is
  // held at once: a group's reading does not depend on any other's. `first[k]` is the first group of the
  // `k`th cell held and `next[gi]` the one after `gi` in its cell; a midpoint that is no number has a cell
  // to itself, after the others.
  const first = new Int32Array(wallCells.size + 1).fill(-1);
  const next = new Int32Array(groups.length).fill(-1);
  for (let gi = groups.length - 1; gi >= 0; gi--) {
    const { x, y } = groups[gi]!.mid;
    const k = wallCells.at(Math.floor(x / size), Math.floor(y / size));
    const cell = k < 0 ? first.length - 1 : k;
    next[gi] = first[cell]!;
    first[cell] = gi;
  }
  first.forEach((head, cell) => {
    let crowd: Crowd | undefined;
    for (let gi = head; gi >= 0; gi = next[gi]!) crowd = readAt(gi, cell === first.length - 1 ? undefined : crowd);
  });
  if (work) {
    work.joineryClassifyReads += reads;
    work.joineryWindingReads += winds;
  }
  return out;

  /** Group `gi` read, through its cell's reader when it has one; answers the reader for the cell's next group. */
  function readAt(gi: number, crowd: Crowd | undefined): Crowd | undefined {
    const g = groups[gi]!;
    const mid = g.mid;
    const cap = capOf(g);
    if (crowd) {
      out[gi] = crowd(gi, mid, cap);
      return crowd;
    }
    // The full scan of the cell: every entry measured, for `dmin` and for the walls near.
    const near: JoineryWall[] = [];
    let dmin = Number.POSITIVE_INFINITY;
    doubt = atFirst(cap);
    let n = 0;
    wallIndex.forEach(pointBox(mid), (i) => {
      const en = entries[i]!;
      n++;
      tick(1);
      const d = edgeDist(mid, en.edge);
      if (d >= fuse && d < dmin) dmin = d;
      doubted(d);
      if (d > en.reach || seen[en.slot] === gi) return;
      seen[en.slot] = gi;
      near.push(en.wall);
    });
    cutIndex.forEach(pointBox(mid), (c) => {
      tick(1 + c.loop.length);
      for (const e of c.loop) {
        const d = edgeDist(mid, e);
        if (d >= fuse && d < dmin) dmin = d;
        doubted(d);
      }
    });
    near.sort(byOwnership);
    const covers = (i: number, p: Point): boolean => {
      wind(1 + bandSize(near[i]!));
      return bandContains(near[i]!, p);
    };
    out[gi] = readGroup(gi, cap, dmin, { walls: near, covers });
    if (!distinct || n < CROWDED) return undefined;
    // The cell's entries once more, in the scan's order, for the cell's reader.
    const ids: number[] = [];
    wallIndex.forEach(pointBox(mid), (i) => {
      ids.push(i);
    });
    return crowded(ids, Math.floor(mid.x / size), Math.floor(mid.y / size));
  }

  /**
   * The reader of a crowded cell, from the entries the scan read there (`ids`, in its order): what
   * every later group in the cell reads instead (see above). Built once per cell, and counted: one read
   * per entry of the cell, a bounded fraction of what the build does with it.
   */
  function crowded(ids: readonly number[], cx: number, cy: number): Crowd {
    // The build reads each of the cell's entries a bounded number of times: one read each.
    tick(ids.length);
    shared ??= share();
    const s = shared;
    const tag = ++made;
    let slots: number[] = [];
    const lists: number[][] = [];
    for (const i of ids) {
      const w = entries[i]!.slot;
      if (s.slotIn[w] !== tag) {
        s.slotIn[w] = tag;
        s.slotPos[w] = lists.length;
        slots.push(w);
        lists.push([]);
      }
      lists[s.slotPos[w]!]!.push(i);
    }
    // Thickest first, the order the scan sorted its candidates into; each wall with its entries.
    slots = slots.sort((a, b) => byOwnership(walls[a]!, walls[b]!));
    const listOf = slots.map((w) => lists[s.slotPos[w]!]!);
    const unions: (Reach | null | undefined)[] = [];
    const boxes = ids.map(s.ownOf);
    // The cell's own fine index for `dmin`, each entry by its own box (a non-finite one is in every
    // query's answer). A group's query is its midpoint grown by `wide`: `2 · cap` plus twice the
    // largest {@link slack} an entry here can add, so it holds every entry {@link far} keeps (`NaN` when
    // a number is not finite: the group measures the cell whole). The index's cell is at least four
    // times the widest query a midpoint in this cell can make (`cap` is at most `4 · SNAP_MM`), so a
    // query walks at most four cells, and at least 2^-40 of the largest magnitude, so no cell index nears
    // where `GridIndex` stops stepping.
    let mag = 0;
    for (const b of boxes) mag = Math.max(mag, b?.mag ?? 0);
    const wide = (p: Point, r: number): number => {
      const m = Math.abs(p.x) + Math.abs(p.y);
      const w = r + 2 * ULPS * (mag + m + r);
      return m + w < Number.POSITIVE_INFINITY ? w : Number.NaN;
    };
    const far0 = (Math.abs(cx) + 1) * size;
    const far1 = (Math.abs(cy) + 1) * size;
    const top = Math.max(mag, far0, far1);
    const span = wide({ x: far0, y: far1 }, 8 * SNAP_MM);
    const fine = new GridIndex<number>(
      span >= 0
        ? fineCell(
            boxes.filter((b): b is Reach => b !== null),
            Math.max(4 * span, top * 2 ** -40),
          )
        : 1,
      undefined,
      new PackedCells(),
    );
    if (span >= 0)
      boxes.forEach((b, k) => {
        fine.insert(b ?? { minX: Number.NaN, minY: Number.NaN, maxX: Number.NaN, maxY: Number.NaN }, ids[k]!);
      });
    // The group being read: its number, midpoint, `2 · cap`, and the nearest boundary so far.
    let q = -1;
    let mid: Point = { x: 0, y: 0 };
    let r = 0;
    let dmin = 0;
    const visit = (i: number): void => {
      tick(1);
      if (s.seen[i] === q) return;
      s.seen[i] = q;
      if (far(s.ownOf(i), mid, r)) return;
      tick(1);
      const d = edgeDist(mid, entries[i]!.edge);
      if (d >= fuse && d < dmin) dmin = d;
      doubted(d);
    };
    const covers = (k: number, p: Point): boolean => {
      wind(1);
      const w = slots[k]!;
      if (cannotWind(s.bandBoxes[w]!, p)) return false;
      if (s.known[w] !== q) {
        s.known[w] = q;
        s.isNear[w] = 0;
        const list = listOf[k]!;
        const reach = entries[list[0]!]!.reach;
        let box = unions[k];
        if (box === undefined) {
          box = reachBox(list.map((i) => entries[i]!.edge));
          unions[k] = box;
        }
        if (!far(box, mid, reach)) {
          for (const i of list) {
            tick(1);
            if (far(s.ownOf(i), mid, reach)) continue;
            tick(1);
            if (!(edgeDist(mid, entries[i]!.edge) > reach)) {
              s.isNear[w] = 1;
              break;
            }
          }
        }
      }
      if (s.isNear[w] === 0) return false;
      wind(s.bandSizes[w]!);
      return bandContains(walls[w]!, p);
    };
    const near: Near = { walls: slots.map((w) => walls[w]!), covers };
    return (gi, p, cap) => {
      q = gi;
      mid = p;
      r = 2 * cap;
      dmin = Number.POSITIVE_INFINITY;
      doubt = atFirst(cap);
      const w = wide(mid, r);
      if (span >= 0 && w >= 0) {
        // One read for the query itself.
        tick(1);
        fine.forEach({ minX: mid.x - w, minY: mid.y - w, maxX: mid.x + w, maxY: mid.y + w }, visit);
      } else for (const i of ids) visit(i);
      cutIndex.forEach(pointBox(mid), (c) => {
        tick(1);
        if (far(s.cutReach.get(c)!, mid, r)) return;
        tick(c.loop.length);
        for (const e of c.loop) {
          const d = edgeDist(mid, e);
          if (d >= fuse && d < dmin) dmin = d;
          doubted(d);
        }
      });
      return readGroup(gi, cap, dmin, near);
    };
  }

  /** What every crowded cell shares, built with the first: indices are distinct there, so slot `w` is `walls[w]`. */
  function share() {
    const own: (Reach | null | undefined)[] = new Array(entries.length);
    return {
      /** An entry's own box, built when first asked for. */
      ownOf: (i: number): Reach | null => {
        let b = own[i];
        if (b === undefined) {
          b = reachBox([entries[i]!.edge]);
          own[i] = b;
        }
        return b;
      },
      bandBoxes: walls.map((w) => reachBox(w.loops.flat())),
      bandSizes: walls.map(bandSize),
      cutReach: new Map(cuts.map((c) => [c, reachBox(c.loop)])),
      // `slotIn[w]`: the crowded cell (counted from 1) `slotPos[w]` was last set for.
      slotIn: new Int32Array(walls.length),
      slotPos: new Int32Array(walls.length),
      // `known[w] === q` once group `q` has asked whether wall `w` is near; `isNear[w]` is the answer.
      known: new Int32Array(walls.length).fill(-1),
      isNear: new Uint8Array(walls.length),
      // `seen[i] === q` once group `q`'s fine query has met entry `i`: a second cell repeats it.
      seen: new Int32Array(entries.length).fill(-1),
    };
  }
}

/** A crowded cell's reader: group `gi`'s readings, given its midpoint and offset ceiling. */
type Crowd = (gi: number, mid: Point, cap: number) => Classified;

/**
 * The face of the solid at probe point `p`, whose owner is `owner` (`null`: open air).
 *
 * The owner's own face, unless the point is a TIE: another wall of the SAME thickness and
 * the SAME group also covers it. Then the face listed first in `faces` wins — so a caller
 * that lists its exterior class first gives every equal-thickness junction square to the
 * envelope, whatever the statement order or the category's spelling. The tie is only ever
 * re-decided inside one group, so it cannot move a group's fill (which is all the drawing
 * reads): it re-files geometry, never redraws it. Precondition: every wall's face is listed
 * (`classifyWallSet` checks it).
 */
function faceAt(p: Point, owner: Owner, near: Near, faces: readonly string[]): string | undefined {
  if (owner === null) return undefined;
  const rank = (w: JoineryWall): number => faces.indexOf(w.face ?? "");
  let best = owner;
  let bestRank = rank(owner);
  for (let i = 0; i < near.walls.length; i++) {
    const w = near.walls[i]!;
    if (w === owner || w.thickness !== owner.thickness || w.group !== owner.group) continue;
    const r = rank(w);
    if (r < bestRank && near.covers(i, p)) {
      best = w;
      bestRank = r;
    }
  }
  return best.face ?? "";
}

/**
 * Cell size for a POINT-query index (the wall and cut lookups behind `ownerAt`), from
 * the median box.
 *
 * Not the median LONGER extent, which is the obvious choice and is wrong for a point
 * query: a wall band is a long thin sliver (a 4.2 m run is 200 x 4200), so sizing cells
 * by the longer side gives cells metres across and drops a whole row of walls into one
 * bucket — every probe then winds every one of them.
 *
 * `max(shorter, longer / 8)` gives a cell on the scale of the geometry's own THICKNESS,
 * so a probe's cell holds only the walls actually near it. The `/ 8` floor keeps a
 * zero-thickness sliver from collapsing the cell to nothing.
 */
export function pointCell(boxes: readonly GridBox[]): number {
  if (boxes.length === 0) return 1;
  const ext = boxes
    .map((b) => {
      const w = b.maxX - b.minX;
      const h = b.maxY - b.minY;
      return Math.max(Math.min(w, h), Math.max(w, h) / 8);
    })
    .sort((a, b) => a - b);
  const m = ext[Math.floor(ext.length / 2)]!;
  return m > 0 ? m : 1;
}
