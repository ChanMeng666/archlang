/**
 * A roof plan of a Scene3D as data (card DS23, `docs/plans/drawing-set/design/roof-plan.md`): what is seen from
 * above of the roofs the plan declares. No style, no annotation and no drawing.
 *
 * Seen from above every declared roof plane is a plan polygon whose height is an affine function of the point, so
 * what hides what is a plan problem (§ 5). Compare planes of different roofs, authored wall tops against planes
 * and wall tops against built slabs and taller walls. Two planes of one roof only share edges. Heights are
 * absolute: the storey's elevation plus the plane's own `z`. A roof without planes (an outline) hides nothing and
 * nothing hides it.
 *
 * - A point strictly inside another surface's polygon (on its edge is not inside) is hidden where that surface
 *   stands more than {@link HIDE_UM} higher there.
 * - A shared stroke belongs to the higher fitted plane, with source order breaking exact ties. Visibility is
 *   separate. Opposite interiors both reach the line. On the same side, planes level along the edge are ordered
 *   by their rise into that side. Coincident planes remain visible even when they yield the stroke.
 * - A plane is seen where a stretch of its own edges is seen, or else where a line that bounds what covers it is
 *   seen inside it: a higher surface's edge, or the line along which a candidate passes up through it. A roof none
 *   of whose planes is seen is `hidden`.
 *
 * Every comparison that decides a line works on IEEE doubles made by `+ − × ÷` and `Math.sqrt` alone, which
 * ECMAScript rounds exactly, so every machine decides alike; `Math.atan` gives only the pitch's figure.
 *
 * The count (§ 8). One look is one elementary test: two boxes compared, a vertex taken into a box, a height or a
 * side, or a point or a segment placed against one edge of a ring (crossing it, lying on it, or the edge found that
 * a stretch lies along). Wall preparation and the intervals covered by higher walls and slabs are charged
 * separately to WallWork. Before clipping against roofs, `looksOf` charges for building the surfaces,
 * comparing every pair of boxes, then for each pair whose boxes meet each
 * segment's test against the other's rings ({@link sharedCost}, the cut points then each piece placed), the twin
 * search, the fallback a plane needs when none of its own edges or eaves is seen, each edge of the outer wall face
 * against the boxes near its ring and then against the rings its own box reaches and the wall-top lines it may lie
 * under, and the roofs' overlaps. A loop over what a counted step produced
 * (its pieces, sorted or merged) is that step's: no more pieces than the step's looks, the sort's comparisons not
 * counted. Outside the sum too: its own additions, one per candidate (each found by a counted box comparison), and
 * naming a hiding wall once, one set lookup per tested candidate. This is the geometry subtotal.
 * One filter runs between the boxes and the segments. A plain four-edge wall top whose box meets a single plane, of
 * a storey above, may be proved hidden ({@link coveredTop}). Each proof is charged its 29 looks before it runs,
 * whether it succeeds or not. A proved top is compared with nothing and leaves its plane's candidates; every other
 * top keeps its full price on top of the proof. {@link CountShares} says how much of the sum two kinds of input make.
 * The sheet reserves each label search from the remainder, including any second pass (draw.ts).
 *
 * A wall dormer's plane (`RoofPlane.dormer`) is one of its roof's: they share edges and are not compared. The valley
 * and the sides they share are drawn once. The main plane's declared line runs on under a dormer, so on a roof that
 * has one the line is taken only where it lies in the plane's own ring, one more segment test a plane.
 *
 * Every length is whole micrometres on the Scene3D's axes; heights are on its z (above the lowest storey's floor;
 * ±0 is the drawing's). A position comes from the shape (an edge's stretch, a declared line), never from a box.
 */
import { collectMesh, movedTops } from "../mesh/build.js";
import { MAX_VIEW_LOOKS } from "../section/draw.js";
import { RoofCuts } from "../mesh/roof.js";
import { houseStack } from "../mesh/stack.js";
import type {
  Level,
  Opening,
  Polygon,
  Pt,
  Roof,
  RoofDatumSource,
  RoofEdge,
  RoofWindow,
  Scene3D,
  Um,
  Wall,
} from "../scene3d/types.js";
import { roundUm, um } from "../units.js";
import {
  type Box,
  boxesMeet,
  boxOf,
  cutsOf,
  type Height,
  heightAt,
  heightOf,
  insideSpans,
  MIN_PIECE_UM,
  ON_EDGE_UM,
  onSegment,
  pointAt,
  rest,
  type Rounded,
  type Span,
  sideOf,
  signedArea2,
  unionOf,
} from "./geometry.js";
import { pushAll } from "../many.js";

/**
 * How much higher (µm) a surface must stand over a point strictly inside it to hide that point (§ 5): the margin
 * absorbs height rounding. It must not create a visible strip along a common line of equality.
 */
export const HIDE_UM = 1;
/**
 * Two roofs the core joins share their seams, whose corners each round to a micrometre on their own: on a turned house
 * the edge of one runs up to that far inside the other, all along the seam. No deeper than this is no overlap, µm.
 */
const SEAM_UM = 2;
/** Of two planes a rounded corner sets apart at a common eave, the higher is over the other within this of it, µm. */
const TIE_RUN_UM = 5;

/** One last digit of a printed level, in µm. */
const LEVEL_STEP_UM = 1000;

/** A non-level return shorter than one printed step cannot establish a near-horizontal run. */
function joinKind(a: Pt, b: Pt, za: Um, zb: Um): "ridge" | "hip" {
  if (za === zb) return "ridge";
  return lengthOf(a, b) >= LEVEL_STEP_UM && Math.abs(za - zb) <= LEVEL_STEP_UM ? "ridge" : "hip";
}

/** A roof: its storey (`Level.level`), its place among that storey's `roofs`, and its id (two storeys may share one). */
export interface RoofRef {
  level: number;
  roof: number;
  id: string;
}
/** A wall whose own `height` the plan writes: its storey and id. */
export interface WallRef {
  level: number;
  id: string;
}

/** What a visible stretch of a roof plane's edge is (§ 4): its outline (`eave`, `verge`, `high`, `wall`), a ridge or hip, or a valley between two roofs. */
export type RoofLineKind = "eave" | "verge" | "high" | "wall" | "ridge" | "hip" | "valley";

/** A visible stretch of a declared plane's edge (edge `edge` of plane `plane`), with its height at each end. */
export interface RoofLine {
  kind: RoofLineKind;
  roof: RoofRef;
  plane: number;
  edge: number;
  a: Pt;
  b: Pt;
  za: Um;
  zb: Um;
}

/** The fall of one visible plane (§ 4.3): its pitch, worked out from the plane, and where its arrow goes. */
export interface RoofFace {
  roof: RoofRef;
  plane: number;
  /** `atan(|∇z|)` in degrees, to one decimal. */
  pitch: number;
  /** `|∇z|`, the rise per unit of run. */
  slope: number;
  /** The uphill direction in plan, a unit vector; absent on a level plane. */
  up?: [number, number];
  /**
   * The arrow, pointing downhill. Its head is the middle of the longest stretch of the plane's eaves that is seen;
   * with none seen, the middle of the seen line the plane rises from over the widest front (the width across the
   * fall: its length times the cosine between the fall and the line's normal into the plane), a stretch of one of
   * the plane's own edges or of a line that bounds what covers it. Its tail is up the slope from the head by half
   * of `reach`, the plane's depth along that line that is seen. A drawing may shorten it from the tail; both ends
   * lie on the seen part of this plane.
   */
  arrow?: { head: Pt; tail: Pt; reach: Um };
  /** Why there is no arrow: a level plane, no seen line the plane rises from, or no depth seen past it. */
  noArrow?: "level" | "no-eaves-seen" | "no-depth-seen";
}

/**
 * A height to write (§ 4.4), on the Scene3D's z, at the middle of the longest stretch of its own line (a ridge, a
 * high side, the declared eaves line, a wall's top) beside which its plane, or the wall's top, is seen. A plane seen
 * with none of its eaves line seen gets no eaves level: the height belongs to that line.
 */
export interface LevelMark {
  kind: "ridge" | "eaves" | "high" | "wall-top";
  z: Um;
  at: Pt;
  roof?: RoofRef;
  plane?: number;
  wall?: WallRef;
  /** The eaves' `datum.source` (`wall-face`: the author's `eaves`, measured at the outer wall face). */
  source?: RoofDatumSource;
}

/**
 * A stretch of the building's outer wall face (§ 4.5): `under` a roof (dashed) where a roof's outline lies over the
 * building beside it (strictly inside the outline, or on it with the roof's inside on the building's side), or with
 * no roof written over it.
 */
export interface WallFaceLine {
  a: Pt;
  b: Pt;
  under: boolean;
}
/** A visible stretch of the top of a wall that stands through the roofs (§ 4.6). */
export interface WallTopLine {
  wall: WallRef;
  a: Pt;
  b: Pt;
  z: Um;
}
/** An edge of a roof that declares no planes: its outline, drawn whole. */
export interface OutlineLine {
  roof: RoofRef;
  edge: number;
  a: Pt;
  b: Pt;
}

/**
 * Two roofs with planes whose outlines overlap. `box` is the extent of the overlap, for a ledger's wording, never a
 * position. `above` says which stands more than {@link HIDE_UM} higher than the other somewhere they both cover: the
 * first, the second, each somewhere, or neither (level within it). It is read where each roof's edges lie strictly
 * inside the other or along its edge with both insides on one side: where one stands higher over a stretch of the
 * overlap, it does so at some such edge, since a plane's height is affine and the overlap is bounded by those edges.
 */
export interface RoofMeeting {
  roofs: [RoofRef, RoofRef];
  box: Box;
  above: "first" | "second" | "both" | "neither";
}

/** What hides some of a roof: another roof, or the top of a wall with its own height. */
export type Cover = { roof: RoofRef } | { wall: WallRef };

/** The uncut pane and what can cover it, retained for the sheet's clearance tests. */
interface OpenPane {
  ring: Pt[];
  roof: RoofRef;
  height: Height;
  box: Box;
  by: Hider[];
  cost: number;
}

/** Does any part of this stroke enter the visible interior of the pane? */
export function crossesPane(a: Pt, b: Pt, pane: OpenPane): boolean {
  const inside = insideSpans(a, b, pane.ring);
  if (!inside.length) return false;
  const za = heightAt(pane.height, ...a),
    zb = heightAt(pane.height, ...b);
  const blocked = rest(inside, 0);
  for (const h of pane.by) meet(against(a, b, h).inside, higherSpan(a, b, za, zb, h.height, HIDE_UM), blocked);
  return seenOf(a, b, unionOf(blocked)).length > 0;
}

export interface RoofPlan {
  /** Whole walls kept when a geometric difference was indeterminate. */
  unresolved?: WallRef[];
  panes: OpenPane[];
  lines: RoofLine[];
  /** Each visible stretch of a window outline, on its own plane. */
  windows: Array<{ id: string; roof: RoofRef; plane: number; a: Pt; b: Pt }>;
  hiddenWindows: Array<{ id: string; roof: RoofRef; plane: number }>;
  faces: RoofFace[];
  marks: LevelMark[];
  wallFaces: WallFaceLine[];
  wallTops: WallTopLine[];
  outlines: OutlineLine[];
  /** Roofs with planes of which nothing is seen, each with what hides it (never empty): roofs first, then walls. */
  hidden: Array<{ roof: RoofRef; by: Cover[] }>;
  meetings: RoofMeeting[];
  /** Roofs drawn as their outline: they declare no planes, or none with an area in plan. */
  outlineOnly: RoofRef[];
  /** Some of the outer wall face lies under no roof. */
  noRoofWritten: boolean;
  /** The geometry subtotal in looks (§ 8), excluding WallWork and label placement. */
  looks: number;
}
export interface InvalidJoin {
  invalidJoin: true;
  looks: number;
  message: string;
}
export interface RoofPlanTooLarge {
  tooLarge: true;
  /** The separate WallWork allowance ran out before the geometry subtotal was complete. */
  wallCuts?: true;
  looks: number;
  limit: number;
}

/**
 * How much of the count goes with two things an author can change, for a refusal's advice: the outer wall rings of
 * the storeys below the highest roof with planes, and the tops of walls with their own height (their own tests, their
 * proofs, and what the planes and wall faces pay for meeting them; what a window pays for a top is left out). Work
 * between the two belongs to both, so they are not parts of a whole. Filled as the count runs, up to where it stops.
 */
export interface CountShares {
  lowerFaces: number;
  wallTops: number;
}

/** A surface that can hide: a declared plane, or the top of a wall with its own height. */
interface Hider {
  /** Its place among the hiders: where two surfaces stand exactly level along a line they share, the first keeps it. */
  order: number;
  /** Its roof's place in `roofs` (planes), absent for a wall top. */
  roof?: number;
  plane?: number;
  wall?: WallRef;
  /** An open exterior wall has no hole ring. Its neighbours and storey outline bound the inside face. */
  exterior?: Pt[][];
  /** The thickness of the wall whose top it is. */
  thickness?: Um;
  /** This part stops against a solid slab, which hides the top even where there is no roof. */
  stopped?: boolean;
  /** A cut in an exterior wall, used only in the proof of roof coverage. */
  gap?: boolean;
  /** Roof-specific mask, independent of both the masonry and its slab returns. */
  opening?: { roofs: Set<number>; hider: Hider };
  /** Already covered by a slab or taller wall, indexed like the rings and edges. */
  buried?: Span[][][];
  extraPieces?: number;
  /** One wall solid without holes or openings. */
  simpleTop?: boolean;
  /** Outer ring first; a wall top's holes after it. */
  rings: Pt[][];
  /** For each ring, the side of its edges the surface lies on: `1` left of each edge's direction, `-1` right. */
  solid: Array<1 | -1>;
  height: Height;
  /** Its rings' box, a plane's with its declared line in it. */
  box: Box;
  /** For a plane: its heights at its ring's vertices, its edge words and its declared datum, heights absolute. */
  z?: Um[];
  edges?: RoofEdge[];
  windows?: RoofWindow[];
  datum?: { z: Um; line?: [Pt, Pt]; source: RoofDatumSource };
}

interface RoofSlot {
  ref: RoofRef;
  roof: Roof;
  level: Level;
  windows: Map<number, RoofWindow[]>;
}

/** The side of its edges a ring's inside lies on: `1` left, `-1` right (the sign of its signed area). */
const insideOf = (ring: readonly Pt[]): 1 | -1 => (signedArea2(ring) > 0 ? 1 : -1);
const ringLength = (h: { rings: Pt[][] }): number => h.rings.reduce((s, r) => s + r.length, 0);
/**
 * What testing one segment against rings of `n` edges in all costs: `n` to find where it crosses them, and at most
 * `2n + 1` stretches, each placed against the `n` edges.
 */
export const segmentCost = (n: number): number => n + (2 * n + 1) * n;
/** The same where a stretch may also lie along an edge, found against the `n` edges once more. */
const sharedCost = (n: number): number => n + (2 * n + 1) * 2 * n;

function slotsOf(scene: Scene3D): RoofSlot[] {
  return scene.levels.flatMap((level) => {
    const slots = level.roofs.map((roof, i) => ({
      ref: { level: level.level, roof: i, id: roof.id },
      roof,
      level,
      windows: new Map<number, RoofWindow[]>(),
    }));
    if (level.roofWindows) {
      const byId = new Map(slots.map((s) => [s.roof.id, s.windows]));
      for (const w of level.roofWindows) {
        const planes = byId.get(w.roof);
        if (!planes) continue;
        const group = planes.get(w.plane) ?? [];
        group.push(w);
        planes.set(w.plane, group);
      }
    }
    return slots;
  });
}

/** Wall material at a single absolute height, shared with the sheet's clearance tests. */
export interface WallSurface {
  rings: Pt[][];
  h: Height;
}

/** Separate from the geometry and label subtotal. The mesh still applies its own internal limits. */
class WallWork extends RoofCuts {
  readonly slabs: Array<{ level: number; top: Um; mask: Mask }> = [];
  readonly unresolved: WallRef[] = [];
}
type Mask = Pick<Hider, "rings" | "box" | "solid" | "edges">;

/**
 * Read the builder's actual stops and successful roof openings. In particular a floor outline alone says
 * nothing about a stair void, a partial stop or a chimney that the roof could not be opened for. Like movedTops,
 * use the flat ground of the sheet. Build lazily, once, and index by storey as well as id.
 */
function builtWalls(scene: Scene3D, slots: readonly RoofSlot[], work: WallWork) {
  const { terrain: _, ...meta } = scene.meta;
  const collected = collectMesh({ ...scene, meta });
  const { mesh } = collected;
  // A slab hides even a short wall. Use the built solids, including accepted voids,
  // cutbacks and threshold slots, rather than extending the storey outline across them.
  const solids = collected.detailed?.solids ?? collected.sloped?.solids ?? collected.solids;
  if (!work.charge(solids.length)) return;
  for (const s of solids) {
    if (s.kind !== "slab" || s.level === scene.levels[0]?.level) continue;
    const rings = s.rings;
    if (!work.charge(rings.length)) return;
    for (const r of rings) if (!work.charge(2 * r.length)) return;
    const solid = rings.map((r, i) => (i === 0 ? insideOf(r) : (-insideOf(r) as 1 | -1)));
    work.slabs.push({ level: s.level, top: s.z1, mask: { rings, solid, box: boxOf(rings) } });
  }
  const stopped = new Map<string, { height: Um; under?: Polygon[] }>();
  const opened = new Map<string, Set<number>>();
  if (!work.charge(slots.length + mesh.assumptions.length)) return;
  const roofs = new Map(slots.map(({ ref }, k) => [`opening(L${ref.level})/${ref.id}`, k]));
  for (const { kind, id, field, rule, value } of mesh.assumptions) {
    if (kind === "wall") {
      if (rule === "stops-under-slab-above" && typeof value === "number")
        stopped.set(`${field}/${id}`, { height: um(value) });
      if (rule === "part-stops-under-slab-above") {
        // The ledger gives the stopped part of the whole footprint in mm. Reading individual
        // prisms instead would draw the seams between lintels and jambs, and even hidden sills.
        const { top, plan } = value as { top: number; plan: Pt[][][] };
        if (!work.charge(plan.length)) return;
        const under: Polygon[] = [];
        for (const piece of plan) {
          if (!work.charge(piece.length)) return;
          const rings: Pt[][] = [];
          for (const ring of piece) {
            if (!work.charge(ring.length)) return;
            rings.push(ring.map(([x, y]) => [um(x), um(y)]));
          }
          under.push({ outer: rings[0] as Pt[], holes: rings.slice(1) });
        }
        stopped.set(`${field}/${id}`, { height: um(top), under });
      }
    } else if (rule === "roof-opened-for-chimney") {
      const k = roofs.get(`${field}/${id}`);
      if (k === undefined) continue;
      const { level, wall } = value as { level: number; wall: string };
      const key = `top_mm(L${level})/${wall}`;
      const set = opened.get(key) ?? new Set<number>();
      opened.set(key, set.add(k));
    }
  }
  return { stopped, opened };
}

/** Remove only the stopped material or the openings that reach this particular top. */
function without(plan: Polygon[], remove: Polygon[], work: RoofCuts): Polygon[] | undefined {
  if (!remove.length) return plan;
  if (!work.charge(plan.length)) return;
  const parts: Polygon[] = [];
  for (const f of plan) {
    const clear = work.split(f, remove);
    if (!clear || !work.charge(clear.length)) return;
    pushAll(parts, clear);
  }
  return parts;
}

interface Band {
  pieces: Polygon[];
  height: Um;
  stopped?: boolean;
  /** Only for checking the continuity of the facade at the inside edge. Never ink or an occluder. */
  gap?: boolean;
}

/** Keep lintels, remove cuts reaching the top and retain the material below each sill at its own height. */
function bandsOf(
  w: Wall,
  height: Um,
  stop: { height: Um; under?: Polygon[] } | undefined,
  openings: ReadonlyMap<string, Opening> | undefined,
  work: RoofCuts,
): Band[] | undefined {
  if (!work.charge(stop?.under ? 2 : 1)) return;
  const bands: Band[] = [];
  const shift = height - w.height;
  const add = (plan: Polygon[], top: Um, stopped: boolean): boolean => {
    if (stopped && top <= 0) return true;
    const through: Polygon[] = [];
    if (openings) {
      if (!work.charge(w.cuts.length)) return false;
      for (const id of w.cuts) {
        const o = openings.get(id);
        // The wall on this floor is solid under a door that starts on a higher landing.
        if (!o || o.on?.unbuilt || o.on?.from || o.head + shift < top || o.sill + shift >= top) continue;
        const cut = { outer: o.cut };
        through.push(cut);
        // A partial stop cuts the sill at the same boundary as the wall.
        const gap = !stopped && w.category === "exterior";
        if (o.sill > 0 || gap) {
          if (!work.charge(2)) return false;
          let pieces = [cut];
          if (stop?.under) {
            const split = work.divide(cut, stop.under);
            if (!split) return false;
            pieces = stopped ? split.under : split.clear;
          }
          // Material hidden by a slab can still obstruct a lower roof.
          if (o.sill > 0) bands.push({ pieces, height: o.sill + shift, stopped });
          if (gap) bands.push({ pieces, height: top, gap: true });
        }
      }
    }
    const pieces =
      through.length && plan === w.footprint && through.length === w.cuts.length
        ? w.body
        : without(plan, through, work);
    if (!pieces) return false;
    bands.push({ pieces, height: top, stopped });
    return true;
  };
  if (stop?.under) {
    const free = without(w.footprint, stop.under, work);
    if (!free || !add(free, height, false) || !add(stop.under, stop.height, true)) return;
  } else if (!add(w.footprint, stop?.height ?? height, !!stop)) return;
  return bands;
}

/** A ledgered opening is the entire enclosure even when a house wall owns the missing side,
 * or a floor has split the masonry into parts ending at different heights. */
function openingOf(w: Wall, level: Level, work: RoofCuts) {
  const f = w.footprint[0];
  if (w.footprint.length === 1 && f?.holes?.length) return f.outer;
  return houseStack(w, level, work)?.plan.outer;
}

/** The same opening clips the plane, its fronts, its arrows and any panes on it. */
function maskFor(other: Hider, roof: number | undefined): Hider {
  const mask = other.opening;
  return mask && roof !== undefined && mask.roofs.has(roof) ? mask.hider : other;
}

function hidersOf(
  scene: Scene3D,
  slots: readonly RoofSlot[],
  work: WallWork,
  surfaces?: Map<Level, WallSurface[]>,
): Hider[] | undefined {
  const out: Hider[] = [];
  slots.forEach((s, k) => {
    (s.roof.planes ?? []).forEach((p, j) => {
      const z = p.z.map((v) => v + s.level.elevation);
      const height = heightOf(p.ring, z);
      if (!height) return;
      const line = p.datum?.line;
      // At most four endpoint tests per edge to put a datum on its own eave.
      if (line && !work.charge(4 * p.ring.length)) return;
      out.push({
        order: out.length,
        roof: k,
        plane: j,
        rings: [p.ring],
        solid: [insideOf(p.ring)],
        height,
        box: boxOf(line ? [p.ring, line] : [p.ring]),
        z,
        edges: p.edges,
        windows: s.windows.get(j),
        ...(p.datum ? { datum: { ...p.datum, z: p.datum.z + s.level.elevation } } : {}),
      });
    });
  });
  // WallWork pays for view-side indexing, differences and the extra visibility tests.
  // The builder keeps its own limits. The geometry subtotal charges the resulting surfaces.
  if (work.refused || !work.charge(scene.levels.length)) return;
  const moved = movedTops(scene);
  let built: ReturnType<typeof builtWalls>;
  for (const [i, level] of scene.levels.entries()) {
    const above = scene.levels[i + 1];
    let openings: Map<string, Opening> | undefined;
    if (!work.charge(level.walls.length)) return;
    const tops: WallSurface[] = [];
    surfaces?.set(level, tops);
    for (const w of level.walls) {
      if (!w.heightAuthored) continue;
      const height = moved.get(w) ?? w.height;
      const key = `top_mm(L${level.level})/${w.id}`;
      // A straight four-corner wall without a hole cannot enclose a flue. A U on a house can.
      const first = w.footprint[0];
      const stack =
        !w.cuts.length && (w.footprint.length > 1 || first?.holes?.length || (first?.outer.length ?? 0) > 4);
      if (above || stack) {
        built ??= builtWalls(scene, slots, work);
        if (!built) return;
      }
      const stop = built?.stopped.get(key);
      const roofs = built?.opened.get(key);
      const cut = roofs && openingOf(w, level, work);
      if (work.refused) return;
      if (!openings && w.cuts.length) {
        if (!work.charge(level.openings.length)) return;
        openings = new Map(level.openings.map((o) => [o.id, o]));
      }
      let bands = bandsOf(w, height, stop, openings, work);
      if (!bands) {
        if (work.refused || !work.charge(2)) return;
        work.unresolved.push({ level: level.level, id: w.id });
        bands = [{ pieces: w.footprint, height }];
      }
      let masked = false;
      for (const band of bands) {
        const { pieces } = band;
        if (!work.charge(pieces.length)) return;
        // Preserve separate marks for separate original footprints. Jambs left by a new
        // cut share one mark at this height.
        const group = pieces === w.footprint ? undefined : { level: level.level, id: w.id };
        for (const f of pieces) {
          if (!work.charge(1 + (f.holes?.length ?? 0))) return;
          const rings = [f.outer, ...(f.holes ?? [])];
          // Reserve the side and box scans of each new piece before visiting its vertices.
          for (const ring of rings) if (!work.charge(2 * ring.length)) return;
          const h = { gx: 0, gy: 0, c: level.elevation + band.height };
          if (!band.gap) tops.push({ rings, h });
          const part: Hider = {
            order: out.length,
            wall: group ?? { level: level.level, id: w.id },
            stopped: band.stopped,
            gap: band.gap,
            simpleTop: pieces.length === 1 && rings.length === 1 && w.cuts.length === 0,
            rings,
            exterior: w.category === "exterior" && rings.length === 1 ? level.footprint : undefined,
            thickness: w.thickness,
            // A hole's inside is the wall's outside: the wall lies on the other side of its edges.
            solid: rings.map((r, i) => (i === 0 ? insideOf(r) : (-insideOf(r) as 1 | -1))),
            height: h,
            box: boxOf(rings),
          };
          if (cut && roofs && !masked) {
            if (!work.charge(3 * cut.length + rings.length + ringLength(part))) return;
            const mask = {
              ...part,
              rings: [cut],
              solid: [insideOf(cut)],
              box: boxOf([cut]),
              height: { gx: 0, gy: 0, c: level.elevation + (stop && !stop.under ? stop.height : height) },
            };
            part.opening = { roofs, hider: mask };
            part.box = boxOf([...rings, cut]);
            masked = true;
          }
          out.push(part);
        }
      }
    }
  }
  return out;
}

/** The building's outer wall rings, every storey's, in storey order. */
const footprintsOf = (scene: Scene3D): Pt[][] => scene.levels.flatMap((l) => l.footprint);
/** The storey of each of those rings. */
const faceLevelsOf = (scene: Scene3D): number[] => scene.levels.flatMap((l) => l.footprint.map(() => l.level));

/** What one edge of a wall-face ring is tested against: other footprints, roofs' outlines, and wall tops (hider indices). */
interface FaceCandidates {
  others: number[];
  roofs: number[];
  tops: number[];
}

interface RisingJoin {
  h: Hider;
  a: Pt;
  b: Pt;
  rise: number;
}

interface WindowWork {
  box: Box;
  by: Hider[];
  pieces: number;
  cost: number;
  prior: WindowWork[];
  strokes: Array<{ a: Pt; b: Pt; span: Span }>;
}

interface Counted {
  windows: Map<RoofWindow, WindowWork>;
  rising: RisingJoin[];
  hiders: readonly Hider[];
  tops: Hider[];
  coveredTops: Set<number>;
  looks: number;
  shares: CountShares;
  cand: number[][];
  /** For each wall-face ring, what each of its edges can meet. */
  faceCand: FaceCandidates[][];
  faceBoxes: Box[];
  faceInside: Array<1 | -1>;
  roofInside: Array<1 | -1>;
  meet: Array<[number, number]>;
}

/** A non-degenerate four-sided ring whose edges alternate between the two axes. */
function rectangle(ring: Pt[]): boolean {
  const horizontal = ring[0]?.[1] === ring[1]?.[1];
  return ring.every(([x, y], i) => {
    const [u, v] = ring[(i + 1) % 4] as Pt;
    return horizontal === (i % 2 === 0) ? y === v && x !== u : x === u && y !== v;
  });
}

/**
 * Only one plane meets this top, so the wall cannot hide part of a second, lower roof. Strict inclusion in a
 * convex plane and the affine height gap at every corner prove coverage of the entire solid. Check the actual
 * plane ring (its box can include a datum line), and keep ties, seams and uncertain shapes on the ordinary path.
 */
function coveredTop(top: Hider, plane: Hider): boolean {
  const wall = top.rings[0] as Pt[];
  const ring = plane.rings[0] as Pt[];
  const above = top.height.c + HIDE_UM;
  return (
    rectangle(wall) &&
    rectangle(ring) &&
    (!plane.datum?.line || plane.datum.z > above) &&
    wall.every(([x, y]) => sideOf(ring, x, y) === 1 && heightAt(plane.height, x, y) > above)
  );
}

/**
 * The higher wall or slab can cover only part of an edge. Clip the original strokes,
 * so the cut does not introduce a second outline along the blocker. Keep roof tests
 * separate: a lower wall may still stand above a roof under the slab.
 */
function buryEdges(top: Hider, upper: Mask[], work: WallWork): boolean {
  if (!top.wall || top.stopped || top.gap) return true;
  if (!work.charge(work.slabs.length)) return false;
  for (const slab of work.slabs) {
    if (slab.level > top.wall.level && slab.top > top.height.c && boxesMeet(top.box, slab.mask.box))
      upper.push(slab.mask);
  }
  if (!upper.length) return true;
  const n = ringLength(top);
  if (!work.charge(n + top.rings.length)) return false;
  for (const mask of upper) {
    if (!work.charge(mask.rings.length) || !work.charge(n * sharedCost(ringLength(mask)))) return false;
  }
  let extra = 0;
  top.buried = top.rings.map((ring) =>
    ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length] as Pt;
      const spans: Span[] = [];
      for (const mask of upper) {
        const { inside, along } = against(a, b, mask);
        pushAll(spans, inside);
        for (const edge of along) spans.push(edge.span);
      }
      const blocked = unionOf(spans);
      // The wall-face search pays for the additional pieces each edge may contribute.
      extra = Math.max(extra, rest(blocked, 0).length - 1);
      return blocked;
    }),
  );
  top.extraPieces = extra;
  return true;
}

/**
 * What the roof plan costs (§ 8), before clipping against roofs (the module's head comment says what one look
 * is). When the surfaces and the boxes alone are past `limit`, it stops there and compares none.
 */
function looksOf(
  hiders: readonly Hider[],
  work: WallWork,
  faces: readonly Pt[][],
  faceLevels: readonly number[],
  slots: readonly RoofSlot[],
  limit: number,
): Counted {
  const tops = hiders.flatMap((h, i) => (h.wall ? [i] : []));
  const planed = slots.flatMap((s, k) => (s.roof.planes ? [k] : []));
  const [R, K] = [slots.length, planed.length];
  const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);
  // Building: a surface's height (two passes), box and sides, and a declared line into its box; every face ring's
  // and roof outline's box and side. Then every pair of boxes, once.
  const building = (hs: readonly Hider[], fs: readonly Pt[][]): number => {
    const [P, G, W] = [hs.length, fs.length, hs.filter((h) => h.wall).length];
    return (
      sum(hs.map((h) => 4 * ringLength(h) + 2)) +
      2 * sum(fs.map((r) => r.length)) +
      2 * sum(slots.map((s) => s.roof.ring.length)) +
      P * (P - 1) +
      G * (G - 1 + R + W) +
      (K * (K - 1)) / 2
    );
  };
  let looks = building(hiders, faces);
  const highest = planed.reduce((n, k) => Math.max(n, (slots[k] as RoofSlot).ref.level), -Infinity);
  const isLower = (i: number): boolean => (faceLevels[i] as number) < highest;
  const isTop = (j: number): boolean => (hiders[j] as Hider).wall !== undefined;
  const shares: CountShares = {
    lowerFaces:
      looks -
      building(
        hiders,
        faces.filter((_, i) => !isLower(i)),
      ),
    wallTops:
      looks -
      building(
        hiders.filter((h) => !h.wall),
        faces,
      ),
  };
  const out: Counted = {
    windows: new Map(),
    rising: [],
    hiders,
    tops: tops.map((i) => hiders[i] as Hider),
    coveredTops: new Set(),
    looks,
    shares,
    cand: [],
    faceCand: [],
    faceBoxes: [],
    faceInside: [],
    roofInside: [],
    meet: [],
  };
  if (looks > limit) return out;
  const { cand, faceCand, meet, coveredTops } = out;
  const faceBoxes = faces.map((r) => boxOf([r]));
  const roofBoxes = slots.map((s) => boxOf([s.roof.ring]));
  out.faceBoxes = faceBoxes;
  out.faceInside = faces.map(insideOf);
  out.roofInside = slots.map((s) => insideOf(s.roof.ring));
  /** `S[i]`: one segment of surface `i` tested against all its candidates. */
  const S: number[] = [];
  const outlineCost = sum(slots.map((slot) => (slot.roof.planes?.length ? 0 : sharedCost(slot.roof.ring.length))));
  for (const a of hiders) {
    // The ordered pair scan is prepaid by building(). A gap participates only in
    // testing the inner face, never in hiding a roof or a lower wall.
    const upper: Mask[] = [];
    const near: number[] = [];
    for (const b of hiders) {
      if (a === b || b.gap || !boxesMeet(a.box, b.box)) continue;
      if (a.wall && b.wall) {
        if (b.height.c > a.height.c) upper.push(b);
      } else if (a.roof !== b.roof) near.push(b.order);
    }
    cand.push(near);
    if (!buryEdges(a, upper, work)) return { ...out, looks: limit + 1 };
  }
  for (const i of tops) {
    const top = hiders[i] as Hider;
    const mine = cand[i] as number[];
    if (!top.simpleTop || top.rings[0]?.length !== 4 || mine.length !== 1) continue;
    const plane = hiders[mine[0] as number] as Hider;
    const level = (slots[plane.roof as number] as RoofSlot).ref.level;
    if (level <= (top.wall as WallRef).level || plane.rings[0]?.length !== 4 || plane.windows?.length) continue;
    // Two four-edge rectangle checks, a datum height, then four point-in-ring tests and fitted heights.
    const proof = 8 + 1 + 4 * (4 + 1);
    looks += proof;
    shares.wallTops += proof;
    if (looks > limit) return { ...out, looks };
    if (coveredTop(top, plane)) coveredTops.add(i);
  }
  // Drop only visibility comparisons. All footprints, wall-face cuts and neighbours of other tops remain.
  const candidateLength = (j: number) => {
    const other = hiders[j] as Hider;
    return Math.max(ringLength(other), other.opening?.hider.rings[0]?.length ?? 0);
  };
  cand.forEach((mine, i) => {
    const by = coveredTops.has(i) ? [] : mine.filter((j) => !coveredTops.has(j));
    cand[i] = by;
    S.push(sum(by.map((j) => sharedCost(candidateLength(j)))));
  });

  hiders.forEach((a, i) => {
    if (coveredTops.has(i)) return;
    const s = S[i] as number;
    const n = ringLength(a);
    if (a.wall) {
      const before = looks;
      looks += n * s;
      if (a.exterior) {
        // Each edge against the storey's outside, the other wall ends and any outline-only roofs.
        looks +=
          n *
          (outlineCost +
            sum(a.exterior.map((r) => sharedCost(r.length))) +
            sum(tops.map((j) => sharedCost(ringLength(hiders[j] as Hider)))));
      } else if (a.rings.length > 1) {
        // Outline-only roofs have no hider and need their own coverage cuts.
        looks += (n - (a.rings[0] as Pt[]).length) * outlineCost;
      }
      shares.wallTops += looks - before;
      return;
    }
    // Its edges, its declared line and its arrow, each against every candidate; the arrow against its own ring, with
    // the ring's box; each join against the edges of the roof's earlier planes.
    const roof = (slots[a.roof as number] as RoofSlot).roof;
    const earlier = sum((roof.planes ?? []).slice(0, a.plane).map((p) => p.ring.length));
    // Check the slope into each side of an edges join before suppressing its twin.
    if (roof.form === "edges") {
      looks += n;
      const ring = a.rings[0] as Pt[];
      const { gx, gy } = a.height;
      for (let e = 0; e < n; e++) {
        if (a.edges?.[e] !== "join") continue;
        const p = ring[e] as Pt;
        const q = ring[(e + 1) % n] as Pt;
        const rise = (a.solid[0] as number) * ((q[0] - p[0]) * gy - (q[1] - p[1]) * gx);
        if (rise > 0) {
          // Only an apparent rise needs a further ring scan. Reserve it before clipping.
          looks += n;
          out.rising.push({ h: a, a: p, b: q, rise });
        }
      }
    }
    // One fallback per plane or pane, using only the candidates for that ring.
    const inner = (m: number, lengths: number[], cost: number): number =>
      (sum(lengths) + lengths.length) * (segmentCost(m) + cost) + m;
    // A window only needs the host candidates meeting its own box. Pay for
    // building that box and filtering before testing edges or interior fronts.
    for (const w of a.windows ?? []) {
      const m = w.footprint.length;
      const candidates = cand[i] as number[];
      looks += m + candidates.length;
      const box = boxOf([w.footprint]);
      const by = candidates.map((j) => maskFor(hiders[j] as Hider, a.roof)).filter((h) => boxesMeet(box, h.box));
      const lengths = by.map(ringLength);
      const cost = sum(lengths.map(sharedCost));
      looks += m * (2 + cost + n) + inner(m, lengths, cost);
      const pieces = m * (1 + sum(lengths.map((len) => 2 * len + 1)));
      out.windows.set(w, { box, by, pieces, cost, prior: [], strokes: [] });
    }
    looks += segmentCost(n) + n + n * earlier;
    // The fallback: each candidate's edges, and the line where each candidate passes up through it, each against its
    // ring and against every other candidate; the ring's box once.
    if (hasDormer(roof)) looks += sharedCost(n);
    const compared = (by: readonly number[]): number => {
      const lengths = by.map(candidateLength);
      const cost = sum(lengths.map(sharedCost));
      return (n + 2) * cost + inner(n, lengths, cost);
    };
    const mine = cand[i] as number[];
    const cost = compared(mine);
    looks += cost;
    shares.wallTops += cost - compared(mine.filter((j) => !isTop(j)));
  });
  // The outer wall face: each edge finds which of its ring's near surfaces its own box reaches, then is cut by those
  // rings (footprints, roof outlines, wall tops), each stretch placed against them once more, and on an edge of each
  // of a wall top's rings against that edge's seen pieces: at most `Q`, one more than the stretches the top's
  // candidates can hide of one segment.
  const Q = hiders.map((h, w) =>
    h.wall
      ? 1 + (h.extraPieces ?? 0) + sum((cand[w] as number[]).map((j) => 2 * ringLength(hiders[j] as Hider) + 1))
      : 0,
  );
  const against = (others: readonly number[], roofs: readonly number[], by: readonly number[]): number => {
    const near =
      sum(others.map((j) => (faces[j] as Pt[]).length)) +
      sum(roofs.map((k) => (slots[k] as RoofSlot).roof.ring.length)) +
      sum(by.map((w) => ringLength(hiders[w] as Hider)));
    return sharedCost(near) + (2 * near + 1) * sum(by.map((w) => (Q[w] as number) * (hiders[w] as Hider).rings.length));
  };
  let filtered = 0;
  for (const [i, ring] of faces.entries()) {
    const box = faceBoxes[i] as Box;
    const others = faces.flatMap((_, j) => (j !== i && boxesMeet(box, faceBoxes[j] as Box) ? [j] : []));
    const roofs = slots.flatMap((_, k) => (boxesMeet(box, roofBoxes[k] as Box) ? [k] : []));
    const by = tops.filter((w) => boxesMeet(box, (hiders[w] as Hider).box));
    // Its two ends into an edge's box, then that box against each. This filter runs here, so it is charged and held
    // to the limit first; on its own, so that an ordinary refusal still says what the whole plan comes to.
    const filter = ring.length * (2 + others.length + roofs.length + by.length);
    looks += filter;
    filtered += filter;
    shares.wallTops += ring.length * by.length;
    shares.lowerFaces += isLower(i) ? filter : ring.length * others.filter(isLower).length;
    if (filtered > limit) return { ...out, looks };
    faceCand.push(
      ring.map((p, e) => {
        const [x0, y0, x1, y1] = boxOf([[p, ring[(e + 1) % ring.length] as Pt]]);
        // A point is on an edge within ON_EDGE_UM of it.
        const reach: Box = [x0 - ON_EDGE_UM, y0 - ON_EDGE_UM, x1 + ON_EDGE_UM, y1 + ON_EDGE_UM];
        const c: FaceCandidates = {
          others: others.filter((j) => boxesMeet(reach, faceBoxes[j] as Box)),
          roofs: roofs.filter((k) => boxesMeet(reach, roofBoxes[k] as Box)),
          tops: by.filter((w) => boxesMeet(reach, (hiders[w] as Hider).box)),
        };
        const cost = against(c.others, c.roofs, c.tops);
        looks += cost;
        shares.wallTops += cost - against(c.others, c.roofs, []);
        shares.lowerFaces += isLower(i)
          ? cost
          : cost -
            against(
              c.others.filter((j) => !isLower(j)),
              c.roofs,
              c.tops,
            );
        return c;
      }),
    );
  }
  for (let x = 0; x < planed.length; x++)
    for (let y = x + 1; y < planed.length; y++) {
      const [i, j] = [planed[x] as number, planed[y] as number];
      if (!boxesMeet(roofBoxes[i] as Box, roofBoxes[j] as Box)) continue;
      meet.push([i, j]);
      const [ri, rj] = [(slots[i] as RoofSlot).roof.ring, (slots[j] as RoofSlot).roof.ring];
      looks += ri.length * sharedCost(rj.length) + rj.length * sharedCost(ri.length);
    }
  // Sweep along the longer axis. Charge the active set before testing its boxes,
  // then reserve each possible earlier visible piece only for touching pairs.
  // The sweep order never decides which window owns a common stroke.
  const ordered = [...out.windows].map(([w, work], index) => ({ w, work, index }));
  let axis: 0 | 1 = 0;
  if (ordered.length) {
    looks += 2 * ordered.length;
    const [x0, y0, x1, y1] = boxOf(
      ordered.map(({ work }) => {
        const [x, y, u, v] = work.box;
        return [
          [x, y],
          [u, v],
        ];
      }),
    );
    if (y1 - y0 > x1 - x0) axis = 1;
  }
  const active = new Set<(typeof ordered)[number]>();
  for (const next of ordered.sort((a, b) => a.work.box[axis] - b.work.box[axis])) {
    if (active.size) {
      looks += active.size;
      if (looks > limit) return { ...out, looks };
    }
    for (const current of active) {
      if ((current.work.box[axis + 2] as number) < next.work.box[axis]) active.delete(current);
      else if (boxesMeet(current.work.box, next.work.box)) {
        const [first, last] = current.index < next.index ? [current, next] : [next, current];
        looks += first.work.pieces * last.w.footprint.length;
        last.work.prior.push(first.work);
      }
    }
    active.add(next);
  }
  out.looks = looks;
  return out;
}

/** Geometry subtotal (§ 8). The sheet charges label searches against what remains of the same limit. */
export function roofPlanLooks(scene: Scene3D, limit = MAX_VIEW_LOOKS): number {
  const slots = slotsOf(scene);
  const work = new WallWork();
  const hiders = hidersOf(scene, slots, work);
  // An exhausted wall budget leaves no edges to count. An unresolved cut keeps the whole wall.
  return hiders ? looksOf(hiders, work, footprintsOf(scene), faceLevelsOf(scene), slots, limit).looks : limit + 1;
}

/** A stretch of a segment along an edge of a surface, and the side of the segment the surface lies on there. */
interface Along {
  span: Span;
  solid: 1 | -1;
  /** The edge of the surface, where the two lie on one line only but for the rounding of their ends. */
  rounded?: readonly [Pt, Pt];
}

/**
 * The stretches of `a`→`b` strictly inside `h` (its rings a polygon with holes, outer first), and those that run
 * along one of its edges, each with the side of `a`→`b` that `h` lies on.
 */
function against(
  a: Pt,
  b: Pt,
  h: Mask,
  seams?: boolean,
  eavesOnly?: boolean,
): { inside: Span[]; along: Along[]; deep: Span[] } {
  const beside: Array<Rounded & { ring: number }> = [];
  const cuts = (r: Pt[], ring: number): number[] => {
    const rounded: Rounded[] = [];
    const ts = cutsOf(a, b, r, rounded);
    for (const x of rounded) beside.push({ ...x, ring });
    return ts;
  };
  const ts =
    h.rings.length === 1 ? cuts(h.rings[0] as Pt[], 0) : [...new Set(h.rings.flatMap(cuts))].sort((x, y) => x - y);
  beside.sort((x, y) => x.span[0] - y.span[0]);
  let next = 0;
  const inside: Span[] = [];
  const along: Along[] = [];
  const deep: Span[] = [];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  for (let k = 0; k + 1 < ts.length; k++) {
    const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
    const m = (t0 + t1) / 2;
    const [x, y] = [a[0] + m * dx, a[1] + m * dy];
    // Both ends of a rounded stretch are cuts, so a piece lies in one whole or not at all: one step on, no search.
    while (next < beside.length && (beside[next] as Rounded).span[1] <= t0) next++;
    const edge = (beside[next]?.span[0] ?? 1) <= t0 ? beside[next] : undefined;
    const sides = edge ? [] : h.rings.map((r) => sideOf(r, x, y));
    const on = edge ? edge.ring : sides.indexOf(0);
    if (on >= 0) {
      // The edge it lies along: its direction against this segment's, and its ring's side, give `h`'s side.
      const ring = h.rings[on] as Pt[];
      const e = edge
        ? edge.edge
        : ring.findIndex((c, i) => {
            const d = ring[(i + 1) % ring.length] as Pt;
            return onSegment(x, y, c[0], c[1], d[0], d[1]);
          });
      // A coincident high side, verge or wall is not another eave.
      if (eavesOnly && h.edges?.[e] !== "eave") continue;
      const c = ring[e] as Pt;
      const d = ring[(e + 1) % ring.length] as Pt;
      const same = (d[0] - c[0]) * dx + (d[1] - c[1]) * dy > 0;
      const solid = (same ? h.solid[on] : -(h.solid[on] as number)) as 1 | -1;
      const last = along[along.length - 1];
      if (last && last.span[1] === t0 && last.solid === solid && last.rounded?.[0] === (edge && c)) last.span[1] = t1;
      else along.push({ span: [t0, t1], solid, ...(edge ? { rounded: [c, d] as const } : {}) });
    } else if (sides[0] === 1 && sides.slice(1).every((s) => s === -1)) {
      const last = inside[inside.length - 1];
      if (last && last[1] === t0) last[1] = t1;
      else inside.push([t0, t1]);
      if (!seams || !h.rings.some((r) => nearRing(r, x, y))) deep.push([t0, t1]);
    }
  }
  return { inside, along, deep };
}

/** The stretches of `a`→`b` neither inside `h` nor along one of its edges. */
function outsideOf(a: Pt, b: Pt, h: Hider): Span[] {
  const { inside, along } = against(a, b, h);
  return rest(unionOf([...inside, ...along.map((x) => x.span)]), 0);
}

/** Whether a point lies within {@link SEAM_UM} of a ring's edges. */
const nearRing = (ring: readonly Pt[], x: number, y: number): boolean =>
  ring.some(([px, py], i) => {
    const [qx, qy] = ring[(i + 1) % ring.length] as Pt;
    const [ex, ey] = [qx - px, qy - py];
    const t = Math.max(0, Math.min(1, ((x - px) * ex + (y - py) * ey) / (ex * ex + ey * ey || 1)));
    const [ox, oy] = [x - px - t * ex, y - py - t * ey];
    return ox * ox + oy * oy <= SEAM_UM * SEAM_UM;
  });

/** Where along `a`→`b` the value going from `f0` (at `a`) to `f1` (at `b`) is above 0: one stretch or none. */
function positiveSpan(f0: number, f1: number): Span | undefined {
  if (f0 > 0 && f1 > 0) return [0, 1];
  if (f0 <= 0 && f1 <= 0) return undefined;
  const t = f0 / (f0 - f1);
  return f0 > 0 ? [0, t] : [t, 1];
}
/** Where along `a`→`b` (heights `za`, `zb`) surface `h` stands more than `by` higher: one stretch or none. */
const higherSpan = (a: Pt, b: Pt, za: number, zb: number, h: Height, by: number): Span | undefined =>
  positiveSpan(heightAt(h, a[0], a[1]) - za - by, heightAt(h, b[0], b[1]) - zb - by);
/** Where along `a`→`b` (heights `za`, `zb`) the line stands more than `by` above surface `h`. */
const lowerSpan = (a: Pt, b: Pt, za: number, zb: number, h: Height, by: number): Span | undefined =>
  positiveSpan(za - heightAt(h, a[0], a[1]) - by, zb - heightAt(h, b[0], b[1]) - by);

const meet = (spans: readonly Span[], up: Span | undefined, out: Span[]): boolean => {
  let any = false;
  if (!up) return any;
  for (const [t0, t1] of spans) {
    const [s0, s1] = [Math.max(t0, up[0]), Math.min(t1, up[1])];
    if (s1 > s0) {
      out.push([s0, s1]);
      any = true;
    }
  }
  return any;
};

/**
 * How far off level an edge may run, as a part of its plane's fall over the edge's length. A roof set at an angle has
 * corners in whole millimetres, so its high side is a little off; a short slanting edge is off by far more than this.
 */
const LEVEL_PART = 0.02;
/**
 * How far (µm, on plan) whole-millimetre corners can set a level edge's two ends apart up the slope: each of the two
 * distances from the eaves is out by up to 1.42 mm, 2.83 in all. Times the slope, it is the most their heights differ.
 */
const CORNER_RUN_UM = 3000;
/**
 * Whether the edge `a`→`b` is the high side of its plane: level as far as its corners' rounding or a printed step
 * allows, with the plane falling away from it inward (`side`, the side of the edge the plane lies on). The low edge of a
 * notch has the plane above it. No word of an `edges` roof says "high side"; this reads the edges written `verge` (card
 * RM9.967) and `wall` (card RM9.1007: a lean-to's, against the house). Scene3D and the mesh keep the written word, and
 * with it the verge board; here the line of a `verge` is called what `rise` calls it, a `wall`'s stays a wall's, and
 * both get the level. An edge wholly hidden gets none, whatever its word: a lean-to drawn to the centreline of a taller
 * wall ends inside that wall, and the height there is seen nowhere.
 */
function highSide(a: Pt, b: Pt, za: Um, zb: Um, { gx, gy }: Height, side: 1 | -1): boolean {
  const off = Math.abs(za - zb);
  const slope = Math.sqrt(gx * gx + gy * gy);
  if (off > Math.max(LEVEL_STEP_UM, slope * CORNER_RUN_UM) || off >= LEVEL_PART * slope * lengthOf(a, b)) return false;
  return side * (gy * (b[0] - a[0]) - gx * (b[1] - a[1])) < 0;
}

/** The parameter along `a`→`b` of a point on it. */
const paramOf = (a: Pt, b: Pt, p: Pt): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy);
};

/**
 * Where on stretch `span` of `a`→`b`, which surfaces `self` and `other` share, `other` is the higher: decided once
 * for the pair, whichever of them asks. Both fitted planes are read at the stretch's two ends, in plan order, the
 * surface written first minus the other (`d`); the first keeps the line where `d ≥ 0`, the other where `d < 0`, so
 * the two answers are complements. Where `d` changes sign the stretch is split at the point it is 0, rounded to a
 * whole micrometre.
 * Where the edges lie on one line only but for rounding, `rounded` is `other`'s edge ({@link roundedEdge}).
 */
function sharedEdge(self: Hider, other: Hider, a: Pt, b: Pt, [t0, t1]: Span, rounded?: readonly [Pt, Pt]) {
  if (rounded) return roundedEdge(self, other, [a, b], rounded, [t0, t1]);
  const [p, q] = [pointAt(a, b, t0), pointAt(a, b, t1)];
  const flip = p[0] > q[0] || (p[0] === q[0] && p[1] > q[1]);
  const [u, v] = flip ? [q, p] : [p, q];
  const [first, second] = self.order < other.order ? [self, other] : [other, self];
  const d = (r: Pt): number => heightAt(first.height, r[0], r[1]) - heightAt(second.height, r[0], r[1]);
  const [du, dv] = [d(u), d(v)];
  const [dp, dq] = flip ? [dv, du] : [du, dv];
  let firstKeeps: Span | undefined;
  if (dp >= 0 && dq >= 0) firstKeeps = [t0, t1];
  else if (dp < 0 && dq < 0) firstKeeps = undefined;
  else {
    // Intersect the supporting line with the equality line before rounding the split.
    // Use the larger run as divisor. The intercept uses the original endpoints, so
    // reversing a segment negates both numerator and denominator.
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const steep = Math.abs(dy) > Math.abs(dx);
    const m = steep ? dx / dy : dy / dx;
    const k = (a[1] * b[0] - a[0] * b[1]) / (steep ? -dy : dx);
    const gx = first.height.gx - second.height.gx,
      gy = first.height.gy - second.height.gy;
    const [g, h] = steep ? [gy, gx] : [gx, gy];
    const den = g + h * m;
    const run = den === 0 ? u[steep ? 1 : 0] : (second.height.c - first.height.c - h * k) / den;
    const rise = roundUm(m * run + k);
    const x: Pt = steep ? [rise, roundUm(run)] : [roundUm(run), rise];
    const tx = Math.min(t1, Math.max(t0, paramOf(a, b, x)));
    firstKeeps = dp >= 0 ? [t0, tx] : [tx, t1];
  }
  const level = Math.abs(dp) <= HIDE_UM && Math.abs(dq) <= HIDE_UM;
  return { level, won: other === first ? firstKeeps : lostOf(firstKeeps, [t0, t1]) };
}

/** What is left of a stretch for the second surface once the first keeps `kept` of it, from one end or not at all. */
const lostOf = (kept: Span | undefined, [t0, t1]: Span): Span | undefined =>
  !kept ? [t0, t1] : kept[0] > t0 ? [t0, kept[0]] : kept[1] < t1 ? [kept[1], t1] : undefined;

/**
 * The most rounding alone puts between the heights of two planes on a line they share, µm: {@link HIDE_UM}, and what
 * each slope makes of a corner that is off by half a micrometre an axis.
 */
const roundedGap = (g: Hider, h: Hider): number =>
  HIDE_UM + (Math.abs(g.height.gx) + Math.abs(g.height.gy) + Math.abs(h.height.gx) + Math.abs(h.height.gy)) / 2;

/**
 * {@link sharedEdge} for two edges of one oblique line that rounding set a hair apart. Read off its own edge a steep
 * plane is out by that hair times its slope, so each plane is read on its own edge, at the same two places: the ends
 * of the overlap, taken along the edge of the surface written first. Whoever asks reads the same four heights. A
 * difference no greater than rounding a corner can make on the two slopes is none, and the first keeps the line.
 */
function roundedEdge(self: Hider, other: Hider, own: readonly [Pt, Pt], its: readonly [Pt, Pt], [t0, t1]: Span) {
  const [first, second] = self.order < other.order ? [self, other] : [other, self];
  const [e, f] = first === self ? [own, its] : [its, own];
  const [ta, tb] = [paramOf(...e, f[0]), paramOf(...e, f[1])];
  const [from, to] = [Math.max(0, Math.min(ta, tb)), Math.min(1, Math.max(ta, tb))];
  const on = ([a, b]: readonly [Pt, Pt], t: number): Pt => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  const d = (t: number): number =>
    heightAt(first.height, ...on(e, t)) - heightAt(second.height, ...on(f, (t - ta) / (tb - ta)));
  const [du, dv] = [d(from), d(to)];
  const slack = roundedGap(first, second);
  const level = Math.abs(du) <= slack && Math.abs(dv) <= slack;
  let firstKeeps: Span | undefined;
  if (level || (du >= 0 && dv >= 0)) firstKeeps = [t0, t1];
  else if (du >= 0 || dv >= 0) {
    const [x, y] = on(e, from + ((to - from) * du) / (du - dv));
    const cut = Math.min(t1, Math.max(t0, paramOf(...own, [roundUm(x), roundUm(y)])));
    // The first keeps the end where it is higher, which is the asker's far end when the two edges run opposite ways.
    const along = first === self || tb > ta;
    firstKeeps = du >= 0 === along ? [t0, cut] : [cut, t1];
  }
  return { level, won: other === first ? firstKeeps : lostOf(firstKeeps, [t0, t1]) };
}

const coplanar = new WeakMap<Hider, WeakMap<Hider, boolean>>();

/**
 * Whether two surfaces stay within {@link HIDE_UM} of each other over all the plan they share, so that neither hides
 * the other (§ 5). Heights are whole micrometres, so one pitch fitted over two depths gives two slopes: the slopes
 * alone cannot say. The difference is affine, so its extremes lie at the corners of the shared part: a corner of
 * either ring in the other, or a point where two edges meet.
 *
 * Asked once a pair. Its 4mn + m + n tests for rings of m and n are within what `looksOf` reserved for the pair's own
 * edges: {@link sharedCost} allows 2n + 1 stretches a segment, and a ring of n vertices cuts one into n + 1 at most.
 */
function sameSurface(g: Hider, h: Hider): boolean {
  const known = coplanar.get(g)?.get(h);
  if (known !== undefined) return known;
  const near = (p: Pt): boolean => Math.abs(heightAt(g.height, ...p) - heightAt(h.height, ...p)) <= HIDE_UM;
  const within = (p: Pt, ring: Pt[]): boolean => sideOf(ring, p[0], p[1]) >= 0;
  const [outerG, outerH] = [g.rings[0] as Pt[], h.rings[0] as Pt[]];
  const same =
    g.rings.every((ring) =>
      ring.every((a, i) => {
        const b = ring[(i + 1) % ring.length] as Pt;
        if (within(a, outerH) && !near(a)) return false;
        return h.rings.every((r) =>
          cutsOf(a, b, r).every((t) => t <= 0 || t >= 1 || near([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])),
        );
      }),
    ) && h.rings.every((ring) => ring.every((p) => !within(p, outerG) || near(p)));
  for (const [x, y] of [
    [g, h],
    [h, g],
  ] as const) {
    const row = coplanar.get(x) ?? new WeakMap<Hider, boolean>();
    coplanar.set(x, row.set(y, same));
  }
  return same;
}

/**
 * Which of two planes level along a rounded edge stands higher beside it, on `side` of `a`→`b`: above 0 `h`, below 0
 * `self`, 0 where they are within {@link HIDE_UM}. Two roofs of one pitch have slopes that differ by rounding alone,
 * so the slopes cannot say: the heights are compared at one point, half as deep as the shallower of the two goes.
 * Level along the edge, the planes differ by the depth alone, so the place along it does not matter.
 */
function riseBeside(self: Hider, h: Hider, a: Pt, b: Pt, [t0, t1]: Span, side: -1 | 1): number {
  const len = lengthOf(a, b);
  const [nx, ny] = [(-side * (b[1] - a[1])) / len, (side * (b[0] - a[0])) / len];
  const reach = ({ rings }: Hider): number =>
    (rings[0] as Pt[]).reduce((far, [x, y]) => Math.max(far, (x - a[0]) * nx + (y - a[1]) * ny), 0);
  const deep = Math.min(reach(self), reach(h)) / 2;
  const t = (t0 + t1) / 2;
  const [x, y] = [a[0] + t * (b[0] - a[0]) + deep * nx, a[1] + t * (b[1] - a[1]) + deep * ny];
  const gap = heightAt(h.height, x, y) - heightAt(self.height, x, y);
  return Math.abs(gap) > HIDE_UM ? gap : 0;
}

/** What a test of one segment found: the stretches not drawn, those beside which the surface is not seen, and who. */
interface Looked {
  /** Hidden from drawing: strictly under a higher surface, or a line a higher surface shares and draws. */
  drawn: Span[];
  /** Hidden from sight on the side asked about: strictly under a higher surface, or beside one whose inside is there. */
  seen: Span[];
  /** The surfaces that hid it from sight. */
  hit: Hider[];
  /**
   * The surfaces it stands more than {@link HIDE_UM} above where both cover the plan (strictly inside the other, or
   * along its edge with both insides on the side asked about), and those that stand so over it.
   */
  over: Hider[];
  under: Hider[];
}

/**
 * Segment `a`→`b` of surface `self` (heights `za`, `zb` on it) against the candidates `by` (all but `skip`), seen
 * from `side`: `1` the surface lies left of it, `-1` right, `0` on both sides (a line inside the surface).
 */
function look(
  a: Pt,
  b: Pt,
  za: number,
  zb: number,
  self: Hider,
  side: -1 | 0 | 1,
  by: readonly Hider[],
  {
    skip,
    roofCover,
    equalEdges,
    joinedTo,
    datum,
  }: {
    datum?: boolean;
    skip?: Hider;
    roofCover?: Span[];
    equalEdges?: Map<Hider, boolean>;
    joinedTo?: ReadonlySet<number>;
  } = {},
): Looked {
  const r: Looked = { drawn: [], seen: [], hit: [], over: [], under: [] };
  for (const h of by) {
    if (h === skip) continue;
    const seams = joinedTo?.has(h.roof as number) === true;
    const { inside, along, deep } = against(a, b, h, seams, datum);
    // For an exterior parapet the building ends at the inside face. Reuse
    // the already charged ring cuts, independent of height and ink ownership.
    if (roofCover) {
      pushAll(roofCover, inside);
      for (const edge of along) if (edge.solid === -side) roofCover.push(edge.span);
    }
    const covered: Span[] = [];
    // A verge may start at a common eave and then run strictly inside a
    // wider roof. When it rises above the verge from a tied endpoint,
    // the margin must not leave an exposed stub there either, on an edge
    // or on a front tested against a third surface.
    const da = heightAt(h.height, ...a) - za;
    const db = heightAt(h.height, ...b) - zb;
    // On an oblique line rounding alone can part a corner from the common eave it stands on by more than the margin:
    // tied there too. The edge it stands on is rounded as well, which makes up to twice as much; that is a tie only
    // where the other plane is through this one just past the corner, not where two like slopes run on together: there
    // this one is seen beside the eave. One end is asked at most, and only of a piece inside, which needed no edge found.
    const soon = (Math.min(Math.abs(da), Math.abs(db)) / Math.abs(db - da)) * lengthOf(a, b) <= TIE_RUN_UM;
    const tie = (gap: number, [x, y]: Pt): boolean =>
      Math.abs(gap) <= HIDE_UM ||
      (inside.length > 0 &&
        a[0] !== b[0] &&
        a[1] !== b[1] &&
        Math.abs(gap) <= (soon ? 2 : 1) * roundedGap(self, h) &&
        h.rings.some((ring) => nearRing(ring, x, y)));
    const fromTie =
      !datum &&
      side !== 0 &&
      !self.wall &&
      (Math.abs(da) < Math.abs(db) ? db > HIDE_UM && tie(da, a) : da > HIDE_UM && tie(db, b)) &&
      !sameSurface(self, h);
    const higher: Span | undefined = fromTie ? [0, 1] : positiveSpan(da - HIDE_UM, db - HIDE_UM);
    meet(inside, higher, covered);
    // The tied corner and the edge it stands on are rounded apart, so the piece inside may begin a hair up the verge.
    if (fromTie && soon && covered.length > 0 && lengthOf(a, b) > 0) {
      const [end, hair] = [Math.abs(da) < Math.abs(db) ? 0 : 1, SEAM_UM / lengthOf(a, b)];
      const first = covered.find((s) => s[end] !== end && Math.abs((s[end] as number) - end) <= hair);
      const [x, y] = end === 0 ? a : b;
      // Off by more than the margin, the tie has asked this already.
      const asked = Math.min(Math.abs(da), Math.abs(db)) > HIDE_UM;
      if (first && (asked || h.rings.some((ring) => nearRing(ring, x, y))))
        covered.push(end === 0 ? [0, first[0]] : [first[1], 1]);
    }
    // Whether `h` stands above this line, or under it, where both cover the plan: `h` is added once, here.
    let isUnder = meet(deep, higher, []);
    let isOver = meet(deep, lowerSpan(a, b, za, zb, h.height, HIDE_UM), []);
    for (const { span, solid, rounded } of along) {
      // Both insides on one side: the two cover the plan together beside it, so which stands higher there counts.
      const both = side !== 0 && solid === side && !(seams && (span[1] - span[0]) * lengthOf(a, b) <= SEAM_UM);
      const { level, won: w } = sharedEdge(self, h, a, b, span, rounded);
      if (both) {
        // The uphill slope orders faces, but neither datum on a tied edge is lower.
        if (datum && level) continue;
        if (level && !sameSurface(self, h)) {
          // At a common eave the height on the line alone cannot say which surface is exposed.
          const rise = rounded
            ? riseBeside(self, h, a, b, span, side)
            : side * ((b[0] - a[0]) * (h.height.gy - self.height.gy) - (b[1] - a[1]) * (h.height.gx - self.height.gx));
          equalEdges?.set(h, !!rounded || equalEdges.get(h) === true);
          if (rise > 0) {
            r.seen.push(span);
            isUnder = true;
          } else if (rise < 0) isOver = true;
        } else if (!level) {
          // A verge running up from the tie has no visible strip at its foot.
          if (w && w[1] > w[0]) {
            r.seen.push(w);
            isUnder = true;
          }
          if (!w || w[0] > span[0] || w[1] < span[1]) isOver = true;
        }
      }
      if (!w || !(w[1] > w[0])) continue;
      r.drawn.push(w);
    }
    if (isUnder) r.under.push(h);
    if (isOver) r.over.push(h);
    pushAll(r.drawn, covered);
    pushAll(r.seen, covered);
    if (isUnder) r.hit.push(h);
  }
  r.drawn = unionOf(r.drawn);
  r.seen = unionOf(r.seen);
  return r;
}

const lengthOf = (a: Pt, b: Pt): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  return Math.sqrt(dx * dx + dy * dy);
};

/** The stretches of `a`→`b` left, as parameters, each at least {@link MIN_PIECE_UM} long. */
function seenOf(a: Pt, b: Pt, hidden: readonly Span[]): Span[] {
  const len = lengthOf(a, b);
  return len > 0 ? rest(hidden, MIN_PIECE_UM / len) : [];
}

// Prefer the lower midpoint on a tie, then north, then west.
// Compare positions independently of the order of candidates.
function earlier(a: Pt, b: Pt, h?: Height): boolean {
  const uphill = h ? (a[0] - b[0]) * h.gx + (a[1] - b[1]) * h.gy : 0;
  return uphill < 0 || (uphill === 0 && (a[1] < b[1] || (a[1] === b[1] && a[0] < b[0])));
}

/** The longest stretch's length and its middle, in whole micrometres; `undefined` when there is none. */
function longestOf(a: Pt, b: Pt, seen: readonly Span[]): { at: Pt; len: number } | undefined {
  let best: { at: Pt; len: number } | undefined;
  for (const [t0, t1] of seen) {
    const at = pointAt(a, b, (t0 + t1) / 2);
    const len = lengthOf(pointAt(a, b, t0), pointAt(a, b, t1));
    if (!best || len > best.len || (len === best.len && earlier(at, best.at))) best = { at, len };
  }
  return best;
}
const middleOfLongest = (a: Pt, b: Pt, seen: readonly Span[]): Pt | undefined => longestOf(a, b, seen)?.at;

/** One high side of a plane, over however many edges it is written in, and the level it gets. */
interface HighRun {
  z: Um;
  len: number;
  mark?: LevelMark;
}
/**
 * The high side each edge of a plane belongs to ({@link highSide}, or the word `high`), `undefined` for the others. Two
 * that share a corner lie on one level line, so they are one side: a point in the middle of it, with or without a change
 * of word there, adds no second level. The ring's last edge runs on into its first.
 */
function highRuns(ring: readonly Pt[], z: readonly Um[], words: readonly RoofEdge[], height: Height, side: 1 | -1) {
  const n = ring.length;
  const runs: Array<HighRun | undefined> = [];
  for (let e = 0; e < n; e++) {
    const [za, zb] = [z[e] as number, z[(e + 1) % n] as number];
    const word = words[e];
    const high =
      word === "high" ||
      ((word === "verge" || word === "wall") && highSide(ring[e] as Pt, ring[(e + 1) % n] as Pt, za, zb, height, side));
    const run = high ? (runs[e - 1] ?? { z: za, len: 0 }) : undefined;
    if (run) run.z = Math.max(run.z, za, zb);
    runs.push(run);
  }
  const [first, last] = [runs[0], runs[n - 1]];
  if (first && last && first !== last) {
    first.z = Math.max(first.z, last.z);
    for (let e = n - 1; runs[e] === last; e--) runs[e] = first;
  }
  return runs;
}

const zAlong = (za: number, zb: number, t: number): Um => (t === 0 ? za : t === 1 ? zb : roundUm(za + t * (zb - za)));

/** The degrees of a slope, to one decimal. */
const pitchOf = (slope: number): number => Math.round(((Math.atan(slope) * 180) / Math.PI) * 10) / 10;

/** A seen stretch that bounds what is seen of a plane, with the side of `a`→`b` the plane is seen on. */
interface Front {
  a: Pt;
  b: Pt;
  span: Span;
  side: 1 | -1;
}

/**
 * The lines a plane none of whose own edges (or eaves) is seen may be seen beside, each tested at the plane's own
 * height against the other candidates: the stretches of a candidate's edges strictly inside the plane where the
 * candidate stands higher (the plane is seen on its far side), and, strictly inside the candidate too, the line
 * along which the candidate passes up through the plane, {@link HIDE_UM} above it (seen on the side it is lower).
 * `equalEdges` holds the candidates level with the plane along an edge they share, `true` where rounding parts it.
 */
function frontsInside(
  h: Hider,
  by: readonly Hider[],
  hits: Set<Hider>,
  equalEdges: ReadonlyMap<Hider, boolean>,
): Front[] {
  const ring = h.rings[0] as Pt[];
  const at = (p: Pt): number => heightAt(h.height, p[0], p[1]);
  const out: Front[] = [];
  const keep = (a: Pt, b: Pt, side: 1 | -1, where: readonly Span[], c: Hider): void => {
    const r = look(a, b, at(a), at(b), h, side, by, { skip: c });
    for (const x of r.hit) hits.add(x);
    for (const span of seenOf(a, b, unionOf([...rest(unionOf(where), 0), ...r.seen]))) out.push({ a, b, span, side });
  };
  for (const c of by) {
    c.rings.forEach((r, ri) => {
      r.forEach((p, e) => {
        const q = r[(e + 1) % r.length] as Pt;
        const pieces: Span[] = [];
        if (!meet(insideSpans(p, q, ring, []), higherSpan(p, q, at(p), at(q), c.height, HIDE_UM), pieces)) return;
        keep(p, q, -(c.solid[ri] as number) as 1 | -1, pieces, c);
      });
    });
  }
  const [x0, y0, x1, y1] = boxOf([ring]);
  const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
  const half = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) + 1;
  for (const c of by) {
    // c − h − margin = A·x + B·y + K, zero on the line; the plane is seen left of the direction (−B, A).
    const [A, B] = [c.height.gx - h.height.gx, c.height.gy - h.height.gy];
    if (A === 0 && B === 0) continue;
    // Two planes meet in one line. Where that is an edge parted by rounding, a line worked out inside is its ghost.
    if (equalEdges.get(c)) continue;
    // A crossing already on a shared boundary must not reappear just inside it.
    const K = c.height.c - h.height.c - (equalEdges.has(c) ? 0 : HIDE_UM);
    const n2 = A * A + B * B;
    const f = (A * mx + B * my + K) / n2;
    const foot: Pt = [mx - f * A, my - f * B];
    const [ux, uy] = [-B / Math.sqrt(n2), A / Math.sqrt(n2)];
    const a: Pt = [foot[0] - ux * half, foot[1] - uy * half];
    const b: Pt = [foot[0] + ux * half, foot[1] + uy * half];
    // Only where it bounds what the candidate covers: strictly inside the plane and the candidate both.
    const pieces: Span[] = [];
    const mine = insideSpans(a, b, ring);
    for (const span of against(a, b, c).inside) meet(mine, span, pieces);
    if (pieces.length > 0) keep(a, b, 1, pieces, c);
  }
  return out;
}

/** The arrow's head where no eaves are seen: the middle of the front the plane rises from over the widest width. */
function headOf(fronts: readonly Front[], h: Hider): Pt | undefined {
  const { gx, gy } = h.height;
  let best: { at: Pt; w: number } | undefined;
  for (const f of fronts) {
    const [dx, dy] = [f.b[0] - f.a[0], f.b[1] - f.a[1]];
    // The length times the cosine between the uphill direction and the front's normal into the plane, unscaled.
    const w = (f.span[1] - f.span[0]) * f.side * (gy * dx - gx * dy);
    if (w <= 0) continue;
    // Keep the exact start for clipping. A sub-grid displacement across an
    // oblique front may take many micrometres along the fall to recover.
    const t = (f.span[0] + f.span[1]) / 2;
    const at: Pt = [f.a[0] + dx * t, f.a[1] + dy * t];
    if (!best || w > best.w || (w === best.w && earlier(at, best.at, h.height))) best = { at, w };
  }
  return best?.at;
}

/**
 * The roof plan of `scene`, or a refusal before clipping for too much work or invalid join data. `shares`, when
 * given, is filled with what the count's two named kinds of input came to, drawn or refused.
 */
export function roofPlan(
  scene: Scene3D,
  limit = MAX_VIEW_LOOKS,
  shares?: CountShares,
  surfaces?: Map<Level, WallSurface[]>,
): RoofPlan | RoofPlanTooLarge | InvalidJoin {
  const slots = slotsOf(scene);
  const work = new WallWork();
  const hiders = hidersOf(scene, slots, work, surfaces);
  if (!hiders) return { tooLarge: true, wallCuts: true, looks: limit + 1, limit };
  const faces = footprintsOf(scene);
  const counted = looksOf(hiders, work, faces, faceLevelsOf(scene), slots, limit);
  if (work.refused) return { tooLarge: true, wallCuts: true, looks: limit + 1, limit };
  if (shares) Object.assign(shares, counted.shares);
  if (counted.looks > limit) return { tooLarge: true, looks: counted.looks, limit };
  // Check both incident planes, even if the join will be hidden or its twin suppressed.
  for (const { h, a, b, rise } of counted.rising) {
    const length = lengthOf(a, b);
    let perimeter = 0;
    let twice = 0;
    let last = h.rings[0]?.at(-1) as Pt;
    for (const p of h.rings[0] as Pt[]) {
      perimeter += lengthOf(last, p);
      twice += (last[0] - a[0]) * (p[1] - a[1]) - (last[1] - a[1]) * (p[0] - a[0]);
      last = p;
    }
    // How steeply rounding alone can make the plane rise away from the join, to first order.
    // On a 1 µm grid x, y and z each round by at most ½ µm, so a vertex leaves its true plane by at most
    // off = (1 + |gx| + |gy|)/2. Two causes then tilt the fall away from the join:
    //   - the fitted gradient: the ring's normal moves by at most off · perimeter, and its z is the area;
    //   - the join's direction: its ends move by at most √½ µm each, which turns it by √2 / length.
    const { gx, gy } = h.height;
    const off = (1 + Math.abs(gx) + Math.abs(gy)) / 2;
    const tilt = (2 * off * perimeter) / Math.abs(twice) + Math.sqrt(2 * (gx * gx + gy * gy)) / length;
    if (rise / length <= tilt) continue;
    const slot = slots[h.roof as number] as RoofSlot;
    return {
      invalidJoin: true,
      looks: counted.looks,
      message: `Invalid roof data for ${slot.ref.id} on level ${slot.ref.level}: plane ${h.plane} rises away from a join (valley).`,
    };
  }
  const { cand, meet: meeting } = counted;
  const joined = joinedRoofs(hiders, slots);

  const lines: RoofLine[] = [];
  const windows: RoofPlan["windows"] = [];
  const panes: OpenPane[] = [];
  const hiddenWindows: RoofPlan["hiddenWindows"] = [];
  const roofFaces: RoofFace[] = [];
  const marks: LevelMark[] = [];
  const wallTops: WallTopLine[] = [];
  // Pieces of one cut at the same height share a mark on the longest visible stretch.
  const topMarks = new Map<WallRef, { mark: LevelMark; len: number }>();
  /** `topPieces[i][ring][edge]`: the seen pieces of that edge of wall top `i`. */
  const topPieces = hiders.map((h) => h.rings.map((r) => r.map((): Array<[Pt, Pt]> => [])));
  /** `hits[k]`: what hid some of roof `k` from sight. */
  const hits = slots.map(() => new Set<Hider>());
  /** `above[i]` holds `j` when roof `i` stands more than {@link HIDE_UM} above roof `j` somewhere they both cover. */
  const above = slots.map(() => new Set<number>());
  const seenAny = slots.map(() => false);
  const planed = slots.map(() => false);
  const enclosed = new Set<number>();
  /** Separate exterior walls whose own edges ask for no roof, and the walls each meets. */
  const unmet = new Map<number, Set<number>>();
  const outlinesWithoutPlanes = slots.flatMap((slot, k) =>
    slot.roof.planes?.length ? [] : [{ ring: slot.roof.ring, inside: counted.roofInside[k] as 1 | -1 }],
  );

  hiders.forEach((h, i) => {
    if (h.stopped || counted.coveredTops.has(i)) return;
    const by = (cand[i] as number[]).map((j) => maskFor(hiders[j] as Hider, h.roof));
    if (h.wall) {
      // A wall's top: each of its rings' edges, level at its top.
      const z = h.height.c;
      let roofed = h.rings.length > 1 || !!h.exterior;
      // Whether any of a separate wall's edges meets a roof, and the other wall tops they meet.
      let meetsRoof = !h.exterior;
      const walls = new Set<number>();
      let best: { at: Pt; len: number } | undefined;
      h.rings.forEach((ring, ri) => {
        ring.forEach((a, e) => {
          const b = ring[(e + 1) % ring.length] as Pt;
          const cover: Span[] | undefined = (ri || h.exterior) && roofed ? [] : undefined;
          const side = h.solid[ri] as 1 | -1;
          const drawn = look(a, b, z, z, h, side, by, { roofCover: cover }).drawn;
          const buried = h.buried?.[ri]?.[e];
          const seen = seenOf(a, b, buried?.length ? unionOf([...drawn, ...buried]) : drawn);
          if (cover) {
            if (cover.length) meetsRoof = true;
            if (h.exterior) {
              // Ignore the outward face and the joints between individual wall solids.
              // What remains must meet a roof all the way along, just like a closed parapet's hole.
              for (const outer of h.exterior) {
                const { along } = against(a, b, { ...h, rings: [outer], solid: [side] });
                for (const edge of along) cover.push(edge.span);
              }
              for (const other of counted.tops) {
                if (other === h || other.wall?.level !== h.wall?.level) continue;
                const { inside, along } = against(a, b, other);
                const joint = [...inside, ...along.filter((edge) => edge.solid === -side).map((edge) => edge.span)];
                if (joint.length) walls.add(other.order);
                pushAll(cover, joint);
              }
            }
            for (const outline of outlinesWithoutPlanes) {
              const spans = against(a, b, { ...h, rings: [outline.ring], solid: [outline.inside] });
              const under = [...spans.inside, ...spans.along.filter((x) => x.solid === -side).map((x) => x.span)];
              if (under.length) meetsRoof = true;
              pushAll(cover, under);
            }
            if (seenOf(a, b, unionOf(cover)).length) roofed = false;
          }
          if (h.gap) return;
          for (const [t0, t1] of seen) {
            const piece: [Pt, Pt] = [pointAt(a, b, t0), pointAt(a, b, t1)];
            wallTops.push({ wall: h.wall as WallRef, a: piece[0], b: piece[1], z });
            topPieces[i]?.[ri]?.[e]?.push(piece);
            const len = (t1 - t0) * lengthOf(a, b);
            if (!best || len > best.len) best = { at: pointAt(a, b, (t0 + t1) / 2), len };
          }
        });
      });
      if (roofed) {
        enclosed.add(i);
        if (!meetsRoof) unmet.set(i, walls);
      }
      if (best) {
        const prev = topMarks.get(h.wall);
        if (!prev) {
          const mark: LevelMark = { kind: "wall-top", z, at: best.at, wall: h.wall };
          marks.push(mark);
          topMarks.set(h.wall, { mark, len: best.len });
        } else if (best.len > prev.len) {
          prev.len = best.len;
          prev.mark.at = best.at;
        }
      }
      return;
    }
    const k = h.roof as number;
    planed[k] = true;
    const slot = slots[k] as RoofSlot;
    const ring = h.rings[0] as Pt[];
    const z = h.z as Um[];
    const words = h.edges as RoofEdge[];
    const side = h.solid[0] as 1 | -1;
    const record = (r: Looked): void => {
      for (const x of r.hit) hits[k]?.add(x);
      for (const x of r.under) if (x.roof !== undefined) above[x.roof]?.add(k);
      for (const x of r.over) if (x.roof !== undefined) above[k]?.add(x.roof);
    };
    // A window is a set of lines inside its plane. It never hides another
    // surface, supplies an eave or changes which roofs meet.
    for (const w of h.windows ?? []) {
      const { by, prior, box, strokes, cost } = counted.windows.get(w) as WindowWork;
      const ref = { id: w.id, roof: slot.ref, plane: w.plane };
      const inside = insideOf(w.footprint);
      const equalEdges = new Map<Hider, boolean>();
      let open = false;
      w.footprint.forEach((a, e) => {
        const b = w.footprint[(e + 1) % w.footprint.length] as Pt;
        const r = look(a, b, heightAt(h.height, ...a), heightAt(h.height, ...b), h, inside, by, { equalEdges });
        if (seenOf(a, b, r.seen).length > 0) open = true;
        // Retain the uncovered part of a shared side even on a partial overlap.
        // Do this after deciding visibility: losing a stroke cannot hide a pane.
        const dx = b[0] - a[0],
          dy = b[1] - a[1];
        const subtract = (c: Pt, d: Pt, t0 = 0, t1 = 1) => {
          const u = paramOf(a, b, c),
            v = paramOf(a, b, d);
          const p = u + (v - u) * t0,
            q = u + (v - u) * t1;
          const start = Math.max(0, Math.min(p, q)),
            end = Math.min(1, Math.max(p, q));
          if (end <= start) return;
          // Check only the overlap, never the extrapolated ends. On a turned
          // line each projected corner rounds independently by half a grid
          // step per axis. Two interpolated points can differ by one step.
          const offset = (t: number) => {
            const s = (t - u) / (v - u);
            return (c[0] - a[0] + s * (d[0] - c[0])) * dy - (c[1] - a[1] + s * (d[1] - c[1])) * dx;
          };
          const rounding = dx && dy ? Math.abs(dx) + Math.abs(dy) : 0;
          if (Math.abs(offset(start)) <= rounding && Math.abs(offset(end)) <= rounding) r.drawn.push([start, end]);
        };
        for (const span of seenOf(a, b, r.drawn)) strokes.push({ a, b, span });
        ring.forEach((c, j) => {
          subtract(c, ring[(j + 1) % ring.length] as Pt);
        });
        for (const earlier of prior)
          for (const previous of earlier.strokes) subtract(previous.a, previous.b, ...previous.span);
        for (const [t0, t1] of seenOf(a, b, unionOf(r.drawn)))
          windows.push({ ...ref, a: pointAt(a, b, t0), b: pointAt(a, b, t1) });
      });
      // Another surface can draw the whole outline, or cover it, and leave the window open to the sky: a kerb round it.
      const pane: Hider = { ...h, rings: [w.footprint], solid: [inside] };
      if (!open && frontsInside(pane, by, new Set(), equalEdges).length === 0) hiddenWindows.push(ref);
      else
        panes.push({
          ring: w.footprint,
          roof: slot.ref,
          height: h.height,
          box,
          by,
          cost: segmentCost(w.footprint.length) + 2 + cost,
        });
    }
    const equalEdges = new Map<Hider, boolean>();
    let planeSeen = false;
    let datumSide: -1 | 0 | 1 = 0;
    let eaves: { at: Pt; len: number } | undefined;
    const fronts: Front[] = [];
    const highs = highRuns(ring, z, words, h.height, side);
    ring.forEach((a, e) => {
      const b = ring[(e + 1) % ring.length] as Pt;
      const [za, zb] = [z[e] as number, z[(e + 1) % ring.length] as number];
      const r = look(a, b, za, zb, h, side, by, { equalEdges, joinedTo: joined.get(k) });
      record(r);
      const seen = seenOf(a, b, r.seen);
      const drawn = seenOf(a, b, r.drawn);
      if (seen.length > 0) planeSeen = true;
      for (const span of seen) fronts.push({ a, b, span, side });
      const word = words[e] as RoofEdge;
      if (word === "eave") {
        // Only a datum on the edge has an inside. A wall-face datum set back from
        // the edge by an overhang remains an interior line, visible from either side.
        if (h.datum?.line) {
          const [p, q] = h.datum.line;
          // An edges roof may preserve several collinear eaves for one datum.
          if (
            (onSegment(p[0], p[1], a[0], a[1], b[0], b[1]) && onSegment(q[0], q[1], a[0], a[1], b[0], b[1])) ||
            (onSegment(a[0], a[1], p[0], p[1], q[0], q[1]) && onSegment(b[0], b[1], p[0], p[1], q[0], q[1]))
          )
            datumSide = (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) > 0 ? side : side === 1 ? -1 : 1;
        }
        for (const [t0, t1] of seen) {
          const len = lengthOf(pointAt(a, b, t0), pointAt(a, b, t1));
          const at = pointAt(a, b, (t0 + t1) / 2);
          if (!eaves || len > eaves.len || (len === eaves.len && earlier(at, eaves.at))) eaves = { at, len };
        }
      }
      // An edge two planes share is drawn once, from the first of them.
      if ((word === "join" || word === "valley") && twinBefore(slot.roof, h.plane as number, a, b)) return;
      // The main roof stops there under the wing's eaves, or a dormer's side, whose line it is.
      if (word === "cheek" || besideDormer(ring, words, e)) return;
      const high = highs[e];
      const kind: RoofLineKind = word === "join" ? joinKind(a, b, za, zb) : high && word === "verge" ? "high" : word;
      for (const [t0, t1] of drawn)
        lines.push({
          kind,
          roof: slot.ref,
          plane: h.plane as number,
          edge: e,
          a: pointAt(a, b, t0),
          b: pointAt(a, b, t1),
          za: zAlong(za, zb, t0),
          zb: zAlong(za, zb, t1),
        });
      const best = kind === "ridge" || high ? longestOf(a, b, seen) : undefined;
      if (!best) return;
      const mark: LevelMark = {
        kind: high ? "high" : "ridge",
        z: high ? high.z : Math.max(za, zb),
        at: best.at,
        roof: slot.ref,
        plane: h.plane as number,
      };
      if (!high?.mark) marks.push(mark);
      if (!high) return;
      // Once for the whole side, on the longest stretch of it that is seen.
      if (!high.mark) high.mark = mark;
      else if (best.len > high.len || (best.len === high.len && earlier(best.at, high.mark.at))) high.mark.at = best.at;
      else return;
      high.len = best.len;
    });
    if (!planeSeen || !eaves) {
      const more = frontsInside(h, by, hits[k] as Set<Hider>, equalEdges);
      if (more.length > 0) planeSeen = true;
      pushAll(fronts, more);
    }
    if (!planeSeen) return;
    seenAny[k] = true;
    // The eaves' height where the plan states it, at the middle of the longest stretch of its line that is seen.
    const d = h.datum;
    if (d?.line) {
      const [a, b] = d.line;
      const covered = look(a, b, d.z, d.z, h, datumSide, by, { datum: true }).seen;
      const past = hasDormer(slot.roof) ? outsideOf(a, b, h) : [];
      const at = middleOfLongest(a, b, seenOf(a, b, past.length ? unionOf([...covered, ...past]) : covered));
      if (at) marks.push({ kind: "eaves", z: d.z, at, roof: slot.ref, plane: h.plane as number, source: d.source });
    }
    roofFaces.push(faceOf(h, slot.ref, eaves?.at ?? headOf(fronts, h), by));
  });

  for (const i of withoutRoof(unmet, hiders)) enclosed.delete(i);

  const order = (x: Hider, y: Hider): number => x.order - y.order;
  const hidden = slots.flatMap((s, k) => {
    if (!planed[k] || seenAny[k]) return [];
    const found = [...(hits[k] as Set<Hider>)].sort(order);
    const roofs = [...new Set(found.flatMap((x) => (x.roof === undefined ? [] : [x.roof])))].sort((x, y) => x - y);
    // A wall with several footprints is several hiders: named once, where it first hid something.
    const named = new Set<string>();
    const walls = found.flatMap((x) => {
      if (!x.wall) return [];
      const key = `${x.wall.level}\u0000${x.wall.id}`;
      if (named.has(key)) return [];
      named.add(key);
      return [x.wall];
    });
    const by: Cover[] = [
      ...roofs.map((j) => ({ roof: (slots[j] as RoofSlot).ref })),
      ...walls.map((wall) => ({ wall })),
    ];
    return [{ roof: s.ref, by }];
  });
  const meetings = meeting.flatMap(([i, j]): RoofMeeting[] => {
    // Two roofs that meet in valleys do not overlap, whatever their declared outlines do.
    if (joined.get(i)?.has(j) && !above[i]?.has(j) && !above[j]?.has(i)) return [];
    const box = overlapBox(
      (slots[i] as RoofSlot).roof.ring,
      counted.roofInside[i] as 1 | -1,
      (slots[j] as RoofSlot).roof.ring,
      counted.roofInside[j] as 1 | -1,
    );
    if (!box) return [];
    const [iOver, jOver] = [above[i]?.has(j) ?? false, above[j]?.has(i) ?? false];
    const which = iOver && jOver ? "both" : iOver ? "first" : jOver ? "second" : "neither";
    return [{ roofs: [(slots[i] as RoofSlot).ref, (slots[j] as RoofSlot).ref], box, above: which }];
  });
  const outlines: OutlineLine[] = [];
  const outlineOnly: RoofRef[] = [];
  slots.forEach((s, k) => {
    if (planed[k]) return;
    outlineOnly.push(s.ref);
    s.roof.ring.forEach((a, e) => {
      outlines.push({ roof: s.ref, edge: e, a, b: s.roof.ring[(e + 1) % s.roof.ring.length] as Pt });
    });
  });
  const { wallFaces, noRoofWritten } = wallFacesOf(faces, counted, slots, topPieces, enclosed);
  return {
    ...(work.unresolved.length ? { unresolved: work.unresolved } : {}),
    lines,
    windows,
    panes,
    hiddenWindows,
    faces: roofFaces,
    marks,
    wallFaces,
    wallTops,
    outlines,
    hidden,
    meetings,
    outlineOnly,
    noRoofWritten,
    looks: counted.looks,
  };
}

/**
 * Of the walls that meet no roof, the groups joined, through one another, to no wall outside the list, where a group
 * turns or two of its walls meet at an angle. Separate walls that do not close (three round a yard) have the
 * building's outline on both faces, so nothing in their edges asks for a roof, and nothing says they have one. A wall
 * behind another, or beside one a roof reaches, is that wall's to answer. A straight wall encloses nothing.
 */
function withoutRoof(unmet: ReadonlyMap<number, ReadonlySet<number>>, hiders: readonly Hider[]): number[] {
  // A joint may show from one side only.
  const joined = new Map([...unmet.keys()].map((i) => [i, new Set<number>()] as const));
  const answered = new Set<number>();
  for (const [i, walls] of unmet)
    for (const j of walls) {
      if (joined.has(j)) {
        joined.get(i)?.add(j);
        joined.get(j)?.add(i);
      } else answered.add(i);
    }
  const out: number[] = [];
  const done = new Set<number>();
  for (const i of unmet.keys()) {
    if (done.has(i)) continue;
    const group = new Set([i]);
    for (const j of group) {
      done.add(j);
      for (const k of joined.get(j) ?? []) group.add(k);
    }
    const walls = [...group];
    if (!walls.some((j) => answered.has(j)) && turns(walls.map((j) => hiders[j] as Hider))) pushAll(out, walls);
  }
  return out;
}

/** How far (µm) points of one line written in whole millimetres can stand off it: half a millimetre an axis, twice. */
const WRITTEN_UM = 1500;

/** Whether walls joined together turn: one is broader than it is thick, or two do not run the same way. */
function turns(walls: readonly Hider[]): boolean {
  let way: Pt | undefined;
  for (const h of walls) {
    const ring = h.rings[0] as Pt[];
    const thick = h.thickness as number;
    const furthest = (from: Pt): Pt => ring.reduce((p, q) => (lengthOf(from, q) > lengthOf(from, p) ? q : p));
    const p = furthest(ring[0] as Pt);
    const q = furthest(p);
    const far = lengthOf(p, q);
    // A stub no longer than it is thick has no direction of its own.
    if (far * far <= 2 * thick * thick + WRITTEN_UM * thick) continue;
    // Its two furthest corners stand on one face, or across the thickness from each other, either way.
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const sin = thick / far;
    const cos = Math.sqrt(1 - sin * sin);
    let narrow = Number.POSITIVE_INFINITY;
    let mine: Pt = [dx, dy];
    for (const [c, s] of [
      [1, 0],
      [cos, sin],
      [cos, -sin],
    ] as const) {
      const [ux, uy] = [dx * c - dy * s, dx * s + dy * c];
      const across = ring.map(([x, y]) => (ux * (y - p[1]) - uy * (x - p[0])) / far);
      const broad = across.reduce((m, v) => Math.max(m, v)) - across.reduce((m, v) => Math.min(m, v));
      if (broad < narrow) [narrow, mine] = [broad, [ux, uy]];
    }
    if (narrow > thick + WRITTEN_UM) return true;
    // How far the joint of two walls end to end stands off the line between their other ends.
    if (!way) way = mine;
    else if (Math.abs(way[0] * mine[1] - way[1] * mine[0]) / (lengthOf([0, 0], way) + far) > WRITTEN_UM) return true;
  }
  return false;
}

/** The roofs each roof meets in a valley of its storey. A pair is found by one lookup per valley edge. */
function joinedRoofs(hiders: readonly Hider[], slots: readonly RoofSlot[]): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  const valleyOf = new Map<string, number>();
  const add = (i: number, j: number): void => void out.set(i, (out.get(i) ?? new Set()).add(j));
  for (const h of hiders)
    h.edges?.forEach((word, e) => {
      if (word !== "valley") return;
      const ring = h.rings[0] as Pt[];
      const roof = h.roof as number;
      const { level } = (slots[roof] as RoofSlot).ref;
      const key = `${level} ${[ring[e], ring[(e + 1) % ring.length]].map(String).sort().join(" ")}`;
      const other = valleyOf.get(key);
      if (other === undefined) valleyOf.set(key, roof);
      else if (other !== roof) {
        add(other, roof);
        add(roof, other);
      }
    });
  return out;
}

/** Whether a wall dormer stands on the roof (card RM9.430). */
const hasDormer = (roof: Roof): boolean => roof.planes?.some((p) => p.dormer) === true;

/** Whether edge `e` of a main plane is its free side under a dormer's eaves: a verge that runs on into a cheek. */
function besideDormer(ring: readonly Pt[], words: readonly RoofEdge[], e: number): boolean {
  if (words[e] !== "verge") return false;
  const n = ring.length;
  const way = (k: number): Pt => {
    const [p, q] = [ring[k % n] as Pt, ring[(k + 1) % n] as Pt];
    return [q[0] - p[0], q[1] - p[1]];
  };
  const [x, y] = way(e);
  return [e + 1, e + n - 1].some((k) => {
    if (words[k % n] !== "cheek") return false;
    const [u, v] = way(k);
    // Each corner is rounded on its own, so on a turned house the two run a hair apart.
    return x * u + y * v > 0 && Math.abs(x * v - y * u) <= 0.05 * (x * u + y * v);
  });
}

/** Whether an earlier plane of the roof has the edge `a`–`b` too (either way round). */
function twinBefore(roof: Roof, plane: number, a: Pt, b: Pt): boolean {
  const same = (p: Pt, q: Pt): boolean => p[0] === q[0] && p[1] === q[1];
  return (roof.planes ?? []).slice(0, plane).some((p) =>
    p.ring.some((c, i) => {
      const d = p.ring[(i + 1) % p.ring.length] as Pt;
      return (same(c, a) && same(d, b)) || (same(c, b) && same(d, a));
    }),
  );
}

/** A plane's pitch, worked out from the plane, and its arrow up the slope from `head`. */
function faceOf(h: Hider, roof: RoofRef, head: Pt | undefined, by: readonly Hider[]): RoofFace {
  const { gx, gy } = h.height;
  const slope = Math.sqrt(gx * gx + gy * gy);
  const face: RoofFace = { roof, plane: h.plane as number, pitch: pitchOf(slope), slope };
  if (slope === 0) return { ...face, noArrow: "level" };
  const up: [number, number] = [gx / slope, gy / slope];
  face.up = up;
  if (!head) return { ...face, noArrow: "no-eaves-seen" };
  // Up the slope from the head, as far as the plane goes before it first leaves it, and as far as that is seen.
  const ring = h.rings[0] as Pt[];
  const [x0, y0, x1, y1] = boxOf([ring]);
  const far = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0)) + 1;
  const end: Pt = [roundUm(head[0] + up[0] * far), roundUm(head[1] + up[1] * far)];
  const first = insideSpans(head, end, ring)[0];
  if (!first || first[0] * far > MIN_PIECE_UM) return { ...face, noArrow: "no-depth-seen" };
  const out = pointAt(head, end, first[1]);
  const zOf = (p: Pt): number => heightAt(h.height, p[0], p[1]);
  const seen = seenOf(head, out, look(head, out, zOf(head), zOf(out), h, 0, by).seen)[0];
  // A rounded eave can start just inside the cover.
  if (!seen || seen[0] * lengthOf(head, out) > MIN_PIECE_UM) return { ...face, noArrow: "no-depth-seen" };
  const reach = roundUm(seen[1] * lengthOf(head, out));
  return {
    ...face,
    arrow: { head: [roundUm(head[0]), roundUm(head[1])], tail: pointAt(head, out, seen[1] / 2), reach },
  };
}

/**
 * Whether stretch `m` of edge `p`→`q` (of a ring whose inside lies on side `inside` of its edges) lies along an edge
 * of `other` (inside on side `otherInside`), and whether the two insides are then on the same side of it.
 */
function sharedSide(
  p: Pt,
  q: Pt,
  inside: 1 | -1,
  other: readonly Pt[],
  otherInside: 1 | -1,
  m: [number, number],
): "same" | "opposite" | "none" {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  for (let i = 0; i < other.length; i++) {
    const c = other[i] as Pt;
    const d = other[(i + 1) % other.length] as Pt;
    const [ex, ey] = [d[0] - c[0], d[1] - c[1]];
    if (dx * ey - dy * ex !== 0) continue;
    if (!onSegment(m[0], m[1], c[0], c[1], d[0], d[1])) continue;
    return (dx * ex + dy * ey) * inside * otherInside > 0 ? "same" : "opposite";
  }
  return "none";
}

/**
 * The building's outer wall face (§ 4.5): the outer edge of every storey's wall rings taken together. A stretch of a
 * ring inside another is left out; one it shares with another is drawn once, by the first, or not at all where
 * their insides are on its two sides. A stretch under a seen line of a wall's top is that top's. It is `under` a
 * roof where it lies strictly inside any roof's outline, planes or not, or on one with the roof's inside on the
 * building's side.
 */
function wallFacesOf(
  faces: readonly Pt[][],
  counted: Counted,
  slots: readonly RoofSlot[],
  topPieces: ReadonlyArray<ReadonlyArray<ReadonlyArray<ReadonlyArray<[Pt, Pt]>>>>,
  enclosed: ReadonlySet<number>,
): { wallFaces: WallFaceLine[]; noRoofWritten: boolean } {
  let noRoofWritten = false;
  const out: WallFaceLine[] = [];
  faces.forEach((ring, i) => {
    const inside = counted.faceInside[i] as 1 | -1;
    ring.forEach((p, e) => {
      const q = ring[(e + 1) % ring.length] as Pt;
      const c = counted.faceCand[i]?.[e] as FaceCandidates;
      const tops = c.tops.map((w) => counted.hiders[w] as Hider);
      // The two ends come first: an edge that meets nothing is still one stretch.
      const ts = [
        ...new Set([
          0,
          1,
          ...[
            ...c.others.map((j) => faces[j] as Pt[]),
            ...c.roofs.map((k) => (slots[k] as RoofSlot).roof.ring),
            ...tops.flatMap((w) => w.rings),
          ].flatMap((r) => cutsOf(p, q, r)),
        ]),
      ].sort((x, y) => x - y);
      const len = lengthOf(p, q);
      let open: { t0: number; t1: number; under: boolean; roofedGap: boolean } | undefined;
      const close = (): void => {
        if (open && (open.t1 - open.t0) * len >= MIN_PIECE_UM) {
          if (!open.under && !open.roofedGap) noRoofWritten = true;
          out.push({ a: pointAt(p, q, open.t0), b: pointAt(p, q, open.t1), under: open.under });
        }
        open = undefined;
      };
      for (let k = 0; k + 1 < ts.length; k++) {
        const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
        const tm = (t0 + t1) / 2;
        const m: [number, number] = [p[0] + tm * (q[0] - p[0]), p[1] + tm * (q[1] - p[1])];
        const kept = c.others.every((j) => {
          const other = faces[j] as Pt[];
          const side = sideOf(other, m[0], m[1]);
          if (side === 1) return false;
          if (side === -1) return true;
          const shared = sharedSide(p, q, inside, other, counted.faceInside[j] as 1 | -1, m);
          return shared === "none" || (shared === "same" && j > i);
        });
        if (!kept) {
          close();
          continue;
        }
        // On a wall top's edge, the stretches under its seen pieces are the top's.
        const covered: Span[] = [];
        let roofedInside = false;
        let roofedGap = false;
        c.tops.forEach((w, n) => {
          (tops[n] as Hider).rings.forEach((r, ri) => {
            if (sideOf(r, m[0], m[1]) !== 0) return;
            // Meeting the inner face closes the building. Only the roof outline at
            // the outer face determines whether the line through the gap is dashed.
            if (tops[n]?.gap && enclosed.has(w)) roofedGap = true;
            const at = r.findIndex((u, x) => {
              const v = r[(x + 1) % r.length] as Pt;
              return onSegment(m[0], m[1], u[0], u[1], v[0], v[1]);
            });
            for (const [a, b] of topPieces[w]?.[ri]?.[at] ?? []) {
              const [s0, s1] = [paramOf(p, q, a), paramOf(p, q, b)].sort((x, y) => x - y) as Span;
              if (Math.min(s1, t1) > Math.max(s0, t0)) {
                covered.push([Math.max(s0, t0), Math.min(s1, t1)]);
                if (enclosed.has(w)) roofedInside = true;
              }
            }
          });
        });
        const parts: Span[] = [];
        let from = t0;
        for (const [s0, s1] of unionOf(covered)) {
          if (s0 > from) parts.push([from, s0]);
          from = Math.max(from, s1);
        }
        if (t1 > from) parts.push([from, t1]);
        const under = c.roofs.some((k2) => {
          const r = (slots[k2] as RoofSlot).roof.ring;
          const side = sideOf(r, m[0], m[1]);
          return (
            side === 1 || (side === 0 && sharedSide(p, q, inside, r, counted.roofInside[k2] as 1 | -1, m) === "same")
          );
        });
        if (!under && !roofedInside && !roofedGap && (t1 - t0) * len >= MIN_PIECE_UM) noRoofWritten = true;
        // An uninterrupted overhang keeps one dash run, even at a hidden jamb.
        for (const [s0, s1] of parts)
          if (open && open.under === under && (under || open.roofedGap === roofedGap) && open.t1 === s0) open.t1 = s1;
          else {
            close();
            open = { t0: s0, t1: s1, under, roofedGap };
          }
        if (parts[parts.length - 1]?.[1] !== t1) close();
      }
      close();
    });
  });
  return { wallFaces: out, noRoofWritten };
}

/** The extent of where two outlines overlap (their insides share area), or `undefined` when they do not. */
function overlapBox(a: readonly Pt[], aInside: 1 | -1, b: readonly Pt[], bInside: 1 | -1): Box | undefined {
  const points: Pt[] = [];
  let shares = false;
  for (const [ring, inside, other, otherInside] of [
    [a, aInside, b, bInside],
    [b, bInside, a, aInside],
  ] as const)
    ring.forEach((p, e) => {
      const q = ring[(e + 1) % ring.length] as Pt;
      const ts = cutsOf(p, q, other);
      for (let k = 0; k + 1 < ts.length; k++) {
        const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
        const tm = (t0 + t1) / 2;
        const m: [number, number] = [p[0] + tm * (q[0] - p[0]), p[1] + tm * (q[1] - p[1])];
        const side = sideOf(other, m[0], m[1]);
        // Inside the other, or along its edge with both insides on one side: the two share area there.
        if (side === 1 || (side === 0 && sharedSide(p, q, inside, other, otherInside, m) === "same")) {
          shares = true;
          points.push(pointAt(p, q, t0), pointAt(p, q, t1));
        }
      }
    });
  return shares ? boxOf([points]) : undefined;
}
