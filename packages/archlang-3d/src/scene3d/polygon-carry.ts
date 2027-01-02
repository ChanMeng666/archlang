/**
 * A `roof polygon` with planes over a storey above its own (card RM9.420). The core carries a `roof overhang` up
 * (`carriedRoofs`) and leaves a polygon out, because one may be a canopy and names no wall ring. Here, for the
 * preview alone, a polygon acts on a storey above when
 *
 * 1. it has planes: a flat outline never acts;
 * 2. its underside rises above that storey's floor over the room of 3, by the roof's own thickness at least: under
 *    less than that no room is left, and its walls would end at its floor;
 * 3. it covers a whole room there alone or with other qualifying polygons of its storey (RM9.465). A roof of the
 *    storey itself or one between takes precedence. A single cover keeps a porch or a dormer from joining it;
 * 4. every storey from its own up to the one below the room has a written `height`, as the core asks for a `roof
 *    overhang`: a default would be a guess about how far the roof lies below.
 *
 * It writes the record a roof carried by the core has (`Level.carried`), so the mesh, the joints between walls and the
 * sections read both alike. It shapes the rooms of 2 and 3 alone. Every other room it lies over is one of its
 * `outlinedRooms`, which keep their walls and their flat roof: one a nearer roof covers, one it only laps, as a porch
 * does the room behind it, and one it is too low over. Where two roofs side by side each lap the room the other
 * covers, the lower one alone gives way, so that the wall between them follows the higher.
 *
 * All the comparisons of one building share one `RoofCuts` allowance. If the heights or union of a joint cover
 * cost too much, reserve that area alone. If testing an omission costs too much, keep the cover already proved.
 * A refusal elsewhere aborts the carry for the building (`roof-polygon-carry-allowance`).
 * Where a narrow gap is all that keeps polygons from covering a room together, `polygon-gaps.ts` says so (RM9.505).
 */
import type { PlanNode, RRoof } from "@chanmeng666/archlang";
import { tidyRings, where } from "../mesh/extrude.js";
import { heightOf, ROOF_BUILDUP_MM, RoofCuts, roofField, valleysOf } from "../mesh/roof.js";
import { boxOf, cornersOf, crossingCount, cutUnder, planArea, rectilinear, type SlabSplit } from "../mesh/slab.js";
import { SlabCuts } from "../mesh/slab-cuts.js";
import { FLOOR_OVERLAP_MIN_UM2 } from "./overlap.js";
import { type PartlyCovered, tellGaps } from "./polygon-gaps.js";
import type { Assumption, CarriedRoof, Floor, Level, Polygon, Pt, Roof } from "./types.js";
import { contact, type Edged, edged, undrawnOf } from "./undrawn.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** What the parsed plan says that the resolved one keeps in underscore fields (ADR 0031). */
export interface WrittenRoofs {
  /** Whether the plan writes this roof as a `roof polygon`. */
  isPolygon: (r: RRoof) => boolean;
  /** Per storey, whether its `height` is written, on its `level` or on the plan. */
  heights: readonly boolean[];
}

const MM = 1000;
/** How far (µm) the underside must rise above the floor of a room for the roof to shape it. */
const RISE_MIN_UM = ROOF_BUILDUP_MM * MM;

const spanOf = (n: { span?: { start: number; end: number } }): string | undefined =>
  n.span && `${n.span.start}:${n.span.end}`;

/**
 * Which roofs the plan writes as polygons, by the span of the statement. Where two files of one plan give a `roof
 * polygon` and a `roof overhang` the same span, neither is taken for a polygon.
 */
export function writtenPolygons(plan: PlanNode | undefined): (r: RRoof) => boolean {
  const polygons = new Set<string>();
  const others = new Set<string>();
  const seen = new Set<object>();
  const work: unknown[] = [plan];
  while (work.length > 0) {
    const v = work.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    const n = v as { kind?: unknown; polygon?: unknown; span?: { start: number; end: number } };
    const key = n.kind === "roof" ? spanOf(n) : undefined;
    if (key !== undefined) (n.polygon !== undefined ? polygons : others).add(key);
    for (const x of v instanceof Map ? v.values() : Object.values(v)) work.push(x);
  }
  return (r) => {
    const key = spanOf(r);
    return key !== undefined && polygons.has(key) && !others.has(key);
  };
}

/** A storey's roof with its outline, one object for it so that `RoofCuts` measures it once. */
interface Standing {
  roof: Roof;
  index: number;
  outline: Polygon;
  corners: number;
}

const planeCorners = (r: Roof): number => (r.planes ?? []).reduce((n, p) => n + p.ring.length, 0);

/**
 * All these outlines already overlap the area (`shared`). Keep the bounded union for ordinary four-sided
 * rooms, including long rows of parallel strips. Its guard for openings can reject a seam that enters again.
 * For that case, other outlines, holes and lap strips, pay for all crossings and stretches before cutting, as in proud.ts.
 * A cut that cannot resolve returns `null`. A refused charge returns `undefined`, leaving earlier work on the meter.
 */
function cutArea(room: Polygon, parts: readonly Polygon[], cuts: RoofCuts): SlabSplit | null | undefined {
  if (parts.length > 1 && room.outer.length === 4 && !room.holes?.length) {
    const before = cuts.refused;
    const split = cuts.divide(room, parts);
    if (split) return split;
    // An earlier area's refusal must not suppress this area's fallback.
    if (cuts.refused !== before) return undefined;
  }
  if (!cuts.charge(parts.length + room.outer.length)) return undefined;
  const edges = cornersOf([room]) + cornersOf(parts);
  if (!cuts.charge(edges ** 2)) return undefined;
  const crossed = crossingCount(room, parts, Math.sqrt(cuts.left) / 2);
  if (!cuts.charge((edges + 2 * crossed) ** 2)) return undefined;
  const split = cutUnder(room, parts, "roof");
  return split?.clear.every((p) => tidyRings(p)) && split.under.every((p) => tidyRings(p)) ? split : null;
}

/** What a cut may close between two outlines (µm): it takes points this near a line as on it. */
const SEAM_UM = 2;

/**
 * Whether `gap`, the area left by the sum of `parts`, is more than a cut could still find covered: the 1 cm² allowed and
 * a seam along every edge, each shared by two (card RM9.493). A sum can only rule a cover out, so it must not be the
 * stricter of the two.
 */
function short(gap: number, parts: readonly Polygon[]): boolean {
  if (gap <= FLOOR_OVERLAP_MIN_UM2) return false;
  const edges = parts.reduce(
    (n, { outer }) =>
      n +
      outer.reduce((m, [x, y], i) => m + Math.hypot(x - (outer.at(i - 1) as Pt)[0], y - (outer.at(i - 1) as Pt)[1]), 0),
    0,
  );
  return gap > FLOOR_OVERLAP_MIN_UM2 + (edges / 2) * SEAM_UM;
}

/** Whether `outlines` together cover the whole of `room`, but for 1 cm². A failed cut reserves it from roofs below. */
function covers(room: Polygon, outlines: readonly Polygon[], cuts: RoofCuts): boolean | null | undefined {
  const whole = planArea([room]);
  const parts: Polygon[] = [];
  let sum = 0;
  for (const o of outlines) {
    const area = cuts.shared(room, o);
    if (area === undefined) return undefined;
    if (whole - area <= FLOOR_OVERLAP_MIN_UM2) return true;
    if (area > FLOOR_OVERLAP_MIN_UM2) {
      parts.push(o);
      sum += area;
    }
  }
  return short(whole - sum, parts) ? false : together(room, parts, cuts);
}

/** Cut once against the union. Overlaps cannot pay for a gap elsewhere in the room. */
function together(room: Polygon, parts: readonly Polygon[], cuts: RoofCuts): boolean | null | undefined {
  if (parts.length < 2) return false;
  const split = cutArea(room, parts, cuts);
  return split ? planArea(split.clear) <= FLOOR_OVERLAP_MIN_UM2 : split;
}

const heightWork = (s: Standing, corners: number): number => (s.corners + corners) ** 2;

/** Underside over `room` (µm), `null` for no overlap, `undefined` past the allowance. */
function heightsOver(s: Standing, room: readonly Polygon[], corners: number, cuts: RoofCuts) {
  if (!cuts.charge(heightWork(s, corners))) return undefined;
  return roofField([s.roof])?.underside(room) ?? null;
}

/** A room, or an area of `Level.undrawn`. */
type Area = Pick<Floor, "polygon" | "id"> | { polygon: Polygon; index: number };
type Unresolved = (area: Area, step: "heights" | "union" | "removal" | "precedence" | "lap") => void;

/** `acting` with each of `pairs`, roofs of storey `from`, linked where they are not yet. */
function withLinks(acting: Found["acting"], from: number, pairs: readonly Pair[]): Found["acting"] {
  const links = new Map<number, Set<number>>();
  for (const a of acting) if (a.from === from) links.set(a.record.roof, new Set(a.record.higherWith));
  for (const [x, y] of pairs) if (!links.get(y)?.has(x)) links.get(x)?.add(y);
  return acting.map((a) => {
    const mine = a.from === from ? links.get(a.record.roof) : undefined;
    return mine?.size ? { from, record: { ...a.record, higherWith: [...mine] } } : a;
  });
}

/** The row of roofs whose heights are not compared: `over` names the storey, and the one that writes them if another. */
const notCompared = (over: string, value: Assumption["value"] = NOT_COMPARED): Assumption => ({
  kind: "roof",
  field: `shared_walls(${over})`,
  value,
  provenance: "derived",
  rule: "roof-heights-not-compared",
});
const NOT_COMPARED =
  "a wall under two of these roofs follows the one written first: comparing them takes more than the allowance";
/** The same of the polygons of one storey that cover a room together: `linked` are those compared for another room. */
const roomNotCompared = (linked: readonly string[]): Assumption["value"] => ({
  reason:
    "a wall under two `roof polygon`s that cover one room together follows the one written first: comparing them takes more than the allowance",
  ...(linked.length ? { compared: linked } : {}),
});

/** What acts on a storey, and the storey's undrawn floor. */
interface Found {
  acting: Array<{ from: number; record: CarriedRoof }>;
  undrawn: Polygon[];
  /** By the storey that writes them, the polygons that share a room here; no `pairs` past the allowance. */
  joined?: Array<{ from: number; pairs: Pair[] | undefined }>;
}

/** A polygon that acts on a storey: the areas it shapes, and those it lies over but does not. */
interface Acting {
  from: number;
  drop: number;
  standing: Standing;
  least: number;
  shapes: Set<Area>;
  laps: Area[];
  touches?: Area[];
  higherWith?: Set<number>;
  /** Rooms excluded by the core on an already carried overhang. It may win alone but never joins a polygon union. */
  overhang?: ReadonlySet<string>;
}

/** Neighbouring gables with the very same plane equations need no extra wall cuts.
 * Both plane walks fit in the two height charges above. */
function samePlanes(a: Roof, b: Roof): boolean {
  if (!a.planes || a.planes.length !== b.planes?.length) return false;
  return a.planes.every((p, i) => {
    const q = b.planes?.[i];
    if (!q) return false;
    const top = heightOf(p.ring, p.z);
    return q.ring.every((v, k) => Math.round(top(v)) === q.z[k]);
  });
}

/**
 * Whether `a` gives way in `room`, which it only laps. It does, but where `room` stands under another acting roof
 * and `a` is no lower than that one over the strip: no flat roof is there, and the wall between the two is `a`'s.
 */
function givesWay(
  a: Acting,
  room: Area,
  shapers: readonly Acting[],
  cuts: RoofCuts,
  unresolved: Unresolved,
): boolean | undefined {
  if (!shapers.length) return true;
  const split = cutArea(room.polygon, [a.standing.outline], cuts);
  if (split === undefined) return undefined;
  if (split === null) unresolved(room, "lap");
  if (!split?.under.length) return true;
  const corners = cornersOf(split.under);
  const own = heightsOver(a.standing, split.under, corners, cuts);
  if (own === undefined) return undefined;
  if (own === null) return true;
  const peers: number[] = [];
  let wins = false;
  let compare = false;
  let differ = false;
  for (const b of shapers) {
    const other = heightsOver(b.standing, split.under, corners, cuts);
    if (other === undefined) return undefined;
    // A joint cover can include a distant slope. It has no height to compare over this strip.
    if (other === null) continue;
    const [x, y] = [own.high - a.drop, other.high - b.drop];
    const first = a.from > b.from || (a.from === b.from && a.standing.index < b.standing.index);
    if (a.overhang) {
      // The core already carries the overhang. Record this symmetric comparison on the
      // polygon, leaving the core's room exclusions and the original carry untouched.
      if (!b.overhang && a.from === b.from && !samePlanes(a.standing.roof, b.standing.roof)) {
        b.higherWith ??= new Set();
        b.higherWith.add(a.standing.index);
      }
      continue;
    }
    if (a.from === b.from) {
      peers.push(b.standing.index);
      const alike = samePlanes(a.standing.roof, b.standing.roof);
      if (!alike) differ = true;
      // Neither height range clears the other. Resolve the order on the wall cells.
      if (x > other.low - b.drop && y > own.low - a.drop && !alike) {
        wins = true;
        compare = true;
        continue;
      }
    }
    if (x > y || (x === y && first)) {
      wins = true;
      // A lower roof written first would otherwise keep the entire wall.
      if (!first) compare = true;
    } else compare = true;
  }
  // Giving way here, it may still share a wall elsewhere: the higher has that one too, or the wall drops by all that is
  // between the two as soon as their heights part (card RM9.493).
  if (compare && peers.length && (wins || differ)) {
    a.higherWith ??= new Set();
    for (const index of peers) a.higherWith.add(index);
  }
  return !wins;
}

/** At an exact room boundary there is no lap to measure. The shorter roof and a
 * roof spanning both rooms still compete over the room they shape together.
 * Two alternatives over precisely the same rooms retain declaration order. */
function atBoundary(a: Acting, area: Area, others: readonly Acting[], cuts: RoofCuts): boolean {
  if (!others.length || a.overhang) return true;
  const outline = a.standing.outline;
  if (
    !cuts.charge(1 + (area.polygon.holes?.length ?? 0)) ||
    !cuts.charge(outline.outer.length + cornersOf([area.polygon]))
  )
    return false;
  const length = contact(edged(outline), [edged(area.polygon)], cuts, SEAM_UM);
  if (length === undefined) return false;
  if (length <= SEAM_UM || !a.shapes.size) return true;
  if (!cuts.charge(others.length)) return false;
  for (const b of others) {
    if (a.from !== b.from || b.higherWith?.has(a.standing.index)) continue;
    if (!cuts.charge(a.shapes.size)) return false;
    if (![...a.shapes].some((f) => b.shapes.has(f))) continue;
    if (!cuts.charge(a.standing.corners + b.standing.corners)) return false;
    if (samePlanes(a.standing.roof, b.standing.roof)) continue;
    a.higherWith ??= new Set();
    a.higherWith.add(b.standing.index);
  }
  return true;
}

/** Every two of `standing` whose boxes meet with some area, by a sweep along x; `undefined` past the allowance. */
function meeting(standing: readonly Standing[], cuts: RoofCuts): Array<[Standing, Standing]> | undefined {
  const byX = standing.map((s) => ({ s, box: boxOf(s.outline.outer) })).sort((a, b) => a.box[0] - b.box[0]);
  const out: Array<[Standing, Standing]> = [];
  for (const [i, { s, box }] of byX.entries())
    for (let k = i + 1; k < byX.length; k++) {
      if (!cuts.charge(1)) return undefined;
      const o = byX[k]!;
      if (o.box[0] >= box[2]) break;
      if (o.box[1] < box[3] && box[1] < o.box[3]) out.push([s, o.s]);
    }
  return out;
}

/** Two roofs of one storey, by their indices there, the lower first. */
type Pair = readonly [number, number];

/**
 * The roofs of one storey that each lie over a part of one area and over each other: a house and its wing drawn as one
 * room share a wall there as two rooms do (card RM9.969). A roof over the whole of the area is not one of them, so
 * alternatives over the same rooms keep their order. `over`: whether a roof may act on an area. `undefined` past the
 * allowance.
 */
function joinedParts(
  group: readonly Acting[],
  areas: readonly Area[],
  over: (a: Acting, f: Area) => boolean,
  cuts: RoofCuts,
): Pair[] | undefined {
  if (group.length < 2) return [];
  const pairs = new Map<string, Pair>();
  for (const f of areas) {
    const whole = planArea([f.polygon]);
    const parts: Standing[] = [];
    for (const a of group) {
      if (!over(a, f)) continue;
      const area = cuts.shared(f.polygon, a.standing.outline);
      if (area === undefined) return undefined;
      if (area > FLOOR_OVERLAP_MIN_UM2 && whole - area > FLOOR_OVERLAP_MIN_UM2) parts.push(a.standing);
    }
    const near = meeting(parts, cuts);
    if (!near) return undefined;
    for (const [x, y] of near) {
      const pair: Pair = x.index < y.index ? [x.index, y.index] : [y.index, x.index];
      if (pairs.has(pair.join())) continue;
      const lap = cuts.shared(x.outline, y.outline);
      if (lap === undefined || !cuts.charge(x.corners + y.corners)) return undefined;
      if (lap > FLOOR_OVERLAP_MIN_UM2 && !samePlanes(x.roof, y.roof)) pairs.set(pair.join(), pair);
    }
  }
  return [...pairs.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

const NONE: Found = { acting: [], undrawn: [] };

interface Part {
  actor: Acting;
  area: number;
}

/** A gable's ridge end strictly inside the room proves the required rise. A point on
 * the boundary or outside it proves nothing. Leave holes and other forms to the full cut. */
function highCorner(a: Acting, room: Polygon): boolean {
  return (a.standing.roof.planes ?? []).some((p) => {
    const height = heightOf(p.ring, p.z);
    return p.ring.some((v) => Math.round(height(v)) - ROOF_BUILDUP_MM * MM >= a.least && where(v, room.outer) === true);
  });
}

/**
 * A dormer or a porch wholly over the other roofs must not shape the room. Drop dispensable parts last-written
 * first, so coincident alternatives cannot both drop out. The sum only rules out an omission. A cut proves it.
 */
function shapeTogether(
  f: Area,
  whole: number,
  parts: readonly Part[],
  cuts: RoofCuts,
  unresolved: Unresolved,
  reserved: Set<Area>,
): boolean {
  const room = [f.polygon];
  const corners = cornersOf(room);
  // Try a linear witness where cutting a many-sided room per gable would dominate.
  // Preflight the remaining batch before spending any of it on full height cuts.
  const proved = new Set<Part>();
  let work = 0;
  for (const part of parts) {
    const s = part.actor.standing;
    if (s.roof.form === "gable" && !f.polygon.holes?.length && corners > s.corners) {
      const probe = s.corners * (corners + 1);
      if (probe <= cuts.left && cuts.charge(probe) && highCorner(part.actor, f.polygon)) {
        proved.add(part);
        continue;
      }
    }
    work += heightWork(s, corners);
  }
  if (work > cuts.left) {
    reserved.add(f);
    unresolved(f, "heights");
    return true;
  }
  const rising: Part[] = [];
  let sum = 0;
  for (const part of parts) {
    if (!proved.has(part)) {
      const a = part.actor;
      const range = heightsOver(a.standing, room, corners, cuts);
      if (range === undefined) return false;
      if (!range || range.high < a.least) continue;
    }
    rising.push(part);
    sum += part.area;
  }
  const outlines = rising.map(({ actor }) => actor.standing.outline);
  if (short(whole - sum, outlines)) return true;
  const over = together(f.polygon, outlines, cuts);
  if (over === false) return true;
  // Never retry an unaffordable union during precedence. As before, reuse a corner proof there too.
  if (over === undefined || proved.size > 0) reserved.add(f);
  if (over !== true) {
    unresolved(f, "union");
    return true;
  }
  for (let i = rising.length - 1; i >= 0 && rising.length > 2; i--) {
    const part = rising[i] as Part;
    if (short(whole - (sum - part.area), outlines)) continue;
    const rest = cuts.charge(outlines.length)
      ? together(
          f.polygon,
          outlines.filter((_, k) => k !== i),
          cuts,
        )
      : undefined;
    if (rest === undefined) {
      // The remaining parts still cover the area. Do not pay for that union again in settle.
      reserved.add(f);
      unresolved(f, "removal");
      break;
    }
    // A geometric failure can be specific to this omission. Keep this part and try the next.
    if (rest === null) unresolved(f, "removal");
    if (rest) {
      rising.splice(i, 1);
      outlines.splice(i, 1);
      sum -= part.area;
    }
  }
  for (const { actor } of rising) actor.shapes.add(f);
  return true;
}

/**
 * Shape each open area with the polygons of one storey, in declaration order. Test partial covers only where no
 * polygon qualifies alone. Each part has to rise over this area, even if its ridge is higher somewhere else.
 * The candidate lists are bounded by the charged room/outline pairs.
 */
function shape(
  group: readonly Acting[],
  open: readonly Area[],
  cuts: RoofCuts,
  unresolved: Unresolved,
  reserved: Set<Area>,
  partly: PartlyCovered[],
): boolean {
  if (!group.length) return true;
  for (const f of open) {
    const whole = planArea([f.polygon]);
    const parts: Part[] = [];
    let sum = 0;
    let covered = false;
    for (const a of group) {
      if (a.overhang && "id" in f && a.overhang.has(f.id)) continue;
      const area = cuts.shared(f.polygon, a.standing.outline);
      if (area === undefined) return false;
      if (whole - area > FLOOR_OVERLAP_MIN_UM2) {
        if (!a.overhang && !covered && area > FLOOR_OVERLAP_MIN_UM2) {
          parts.push({ actor: a, area });
          sum += area;
        }
        continue;
      }
      // Keep the original outer-ring charge when a single polygon covers the room.
      const range = heightsOver(a.standing, [f.polygon], f.polygon.outer.length, cuts);
      if (range === undefined) return false;
      if (range && range.high >= a.least) {
        a.shapes.add(f);
        covered = true;
      }
    }
    if (covered || !parts.length) continue;
    // Even without overlaps these parts cannot cover the room. Avoid a height cut per part.
    if (
      parts.length > 1 &&
      !short(
        whole - sum,
        parts.map(({ actor }) => actor.standing.outline),
      )
    ) {
      if (!shapeTogether(f, whole, parts, cuts, unresolved, reserved)) return false;
      if (reserved.has(f) || parts.some(({ actor }) => actor.shapes.has(f))) continue;
    }
    partly.push({
      area: f,
      from: group[0]!.from,
      parts: parts.map(({ actor: { standing: s, least }, area }) => ({
        roof: s.roof,
        outline: s.outline,
        corners: s.corners,
        least,
        area,
      })),
    });
  }
  return true;
}

/** Take into `a.laps` those of `areas` it lies over but does not shape; `false` past the allowance. */
function lap(a: Acting, areas: readonly Area[], cuts: RoofCuts): boolean {
  for (const f of areas) {
    if (a.shapes.has(f) || (a.overhang && "id" in f && a.overhang.has(f.id))) continue;
    const area = cuts.shared(f.polygon, a.standing.outline);
    if (area === undefined) return false;
    if (area > FLOOR_OVERLAP_MIN_UM2) a.laps.push(f);
    else if (!a.overhang && cuts.touches(f.polygon, a.standing.outline, SEAM_UM)) {
      a.touches ??= [];
      a.touches.push(f);
    }
  }
  return true;
}

/**
 * What following the planes beside the rooms they only lap may take, over all storeys (`Rooms.keep`, `mesh/roof.ts`).
 * A count, so the verdict is the same everywhere; the slowest plan measured meshes in 6 s at 580 million.
 */
export const MAX_KEEP_WORK = 1_000_000_000;

/**
 * For a row of roofs rising along the same axis, the cuts are a grid. The planes' equations
 * depend on just one coordinate, so a row of repeated profiles adds no more crosswise lines.
 * A triangle can leave at most one convex cell in each grid rectangle. Keep the general bound
 * for overlapping stacks, oblique edges and mixed slope directions.
 */
function gridCells(
  piece: Polygon,
  roofs: readonly Roof[],
  rooms: readonly Polygon[],
  lines: number,
  pairs: number,
): number {
  const general = (lines + pairs) ** 2;
  if (piece.holes?.length || piece.outer.length !== 4 || !rectilinear(piece.outer)) return general;
  const [x0, y0, x1, y1] = boxOf(piece.outer);
  const along = x1 - x0 >= y1 - y0 ? 0 : 1;
  // Choose the direction of rise from the first edge with a change in height.
  // It need not be perpendicular to the row. Check every plane against it below.
  const first = roofs[0]?.planes?.[0];
  if (first?.ring.length !== 4) return general;
  const origin = first.ring[0] as Pt;
  const rise = first.ring[first.z[0] === first.z[1] ? 3 : 1] as Pt;
  const axis = origin[0] === rise[0] ? 1 : 0;
  const other = axis === 0 ? 1 : 0;
  let start = -Infinity;
  let end = Infinity;
  const positions = new Set<number>();
  const levels = new Set<number>();
  const profiles = new Set<string>();
  for (const roof of roofs) {
    const box = boxOf(roof.ring);
    start = Math.max(start, box[along]);
    end = Math.min(end, box[along + 2] as number);
    for (const { ring, z } of roof.planes ?? []) {
      if (ring.length !== 4 || !rectilinear(ring)) return general;
      const heights = new Map<number, number>();
      for (const [i, p] of ring.entries()) {
        if (heights.has(p[axis]) && heights.get(p[axis]) !== z[i]) return general;
        heights.set(p[axis], z[i] as number);
        levels.add(p[axis]);
        positions.add(p[other]);
      }
      profiles.add([...heights].sort(([a], [b]) => a - b).join("/"));
    }
  }
  if (start <= end) return general;
  for (const p of rooms) {
    if (!rectilinear(p.outer)) return general;
    for (const v of p.outer) {
      positions.add(v[other]);
      levels.add(v[axis]);
    }
  }
  // Each profile can meet the storey top, foot and cap once, and each other profile once.
  const n = profiles.size;
  const transverse = levels.size + 3 * n + Math.min(pairs, (n * (n - 1)) / 2);
  return Math.min(general, 2 * (positions.size + 1) * (transverse + 1));
}

/** The work {@link MAX_KEEP_WORK} counts: a piece of wall is cut by the roofs and rooms at it, and each cut asks both. */
function keepWork(lv: Level, { acting, undrawn }: Found, roofs: ReadonlyMap<number, readonly Roof[]>): number {
  const read = (p: Polygon) => ({ polygon: p, corners: p.outer.length, box: edged(p).box });
  // One comparison enables ranking across the storey. Every cover at a piece then
  // contributes both edges and candidates, even when the linked pair is elsewhere.
  const ranked = acting.some(({ record }) => record.higherWith);
  const lapping = ranked ? acting : acting.filter(({ record }) => record.outlinedRooms || record.outlinedAreas);
  if (!lapping.length) return 0;
  // Group the unshifted equations only when the planes have the same drop.
  const common =
    !lv.carried?.length && !lv.roofs.length && acting.every(({ record }) => record.drop === acting[0]?.record.drop);
  const cover = (roof: Roof, lines = 0) => ({
    roof,
    box: edged({ outer: roof.ring }).box,
    corners: planeCorners(roof),
    lines,
  });
  // A cell can see a link from the other end even when its author is outside the piece.
  const incident = new Map<Roof, number>();
  const over = lapping.map(({ record }) => {
    const source = roofs.get(record.level) as readonly Roof[];
    const roof = source[record.roof] as Roof;
    // At most one new line per pair of planes. The wall can cross these lines as well as the original edges.
    let lines = 0;
    for (const k of record.higherWith ?? []) {
      const peer = source[k] as Roof;
      lines += (roof.planes?.length ?? 0) * (peer.planes?.length ?? 0);
      incident.set(roof, (incident.get(roof) ?? 0) + 1);
      incident.set(peer, (incident.get(peer) ?? 0) + 1);
    }
    return cover(roof, lines);
  });
  if (ranked) {
    for (const roof of lv.roofs) if (roof.planes) over.push(cover(roof));
    for (const record of lv.carried ?? []) {
      const roof = roofs.get(record.level)?.[record.roof];
      if (roof?.planes) over.push(cover(roof));
    }
  }
  const rooms = [...lv.floors.map((f) => f.polygon), ...undrawn].map(read);
  const pieces = [
    ...lv.walls.flatMap((w) => [...w.footprint, ...w.body]),
    ...lv.openings.map((o): Polygon => ({ outer: o.cut })),
  ];
  // Indexing each link in both directions is linear in the paid list of plane pairs.
  let work = over.length + rooms.length + over.reduce((n, c) => n + c.lines, 0);
  for (const p of pieces) {
    const { box } = edged(p);
    const at = (o: { box: Edged["box"] }): boolean =>
      o.box[0] <= box[2] && box[0] <= o.box[2] && o.box[1] <= box[3] && box[1] <= o.box[3];
    work += over.length + rooms.length + p.outer.length;
    if (work > MAX_KEEP_WORK) return work;
    const [mine, near] = [over.filter(at), rooms.filter(at)];
    const lines = [...mine, ...near].reduce((n, o) => n + o.corners, 0);
    const extra = mine.reduce((n, o) => n + o.lines, 0);
    work += lines * mine.length * (1 + near.length);
    if (ranked && mine.length) {
      // Charge the inspection before walking the rings, even if it cannot use the grid.
      work += lines + mine.length + near.length + mine.reduce((n, o) => n + o.roof.ring.length, 0);
      if (work > MAX_KEEP_WORK) return work;
      const cells = common
        ? gridCells(
            p,
            mine.map((m) => m.roof),
            near.map((r) => r.polygon),
            lines,
            extra,
          )
        : (lines + extra) ** 2;
      const links = mine.reduce((n, o) => n + (incident.get(o.roof) ?? 0), 0);
      work += cells * (Math.max(extra, links) + mine.length);
    }
    if (work > MAX_KEEP_WORK) break;
  }
  return work;
}

/** The polygons that act on `levels[onto]`, nearest storey's first; `undefined` past the allowance. */
function actingOn(
  levels: readonly Level[],
  onto: number,
  standing: readonly (readonly Standing[])[],
  polygons: readonly (readonly Standing[])[],
  written: WrittenRoofs,
  cuts: RoofCuts,
  ledger: Assumption[],
  partly: PartlyCovered[],
  joins: RoofCuts,
): Found | undefined {
  const lv = levels[onto] as Level;
  // A roof can still act elsewhere on this level. Its per-roof ledger row cannot name a missed area.
  const reported = new Set<Area>();
  const reserved = new Set<Area>();
  const unresolved: Unresolved = (area, step) => {
    if (reported.has(area)) return;
    reported.add(area);
    ledger.push({
      kind: "roof",
      field: `coverage(L${lv.level})`,
      value: "id" in area ? { room: area.id, step } : { undrawn: area.index, step },
      provenance: "derived",
      rule: "roof-polygon-carry-unresolved",
    });
  };
  const groups = new Map<number, Acting[]>();
  /** Those of `areas` that the roofs of storey `j` leave uncovered; `undefined` when that cannot be told. */
  const uncovered = <T extends Area>(areas: readonly T[], j: number): T[] | undefined => {
    const outlines = (standing[j] as readonly Standing[]).map((s) => s.outline);
    if (!outlines.length) return [...areas];
    const rest: T[] = [];
    for (const f of areas) {
      // A joint cover already settled or reserved on this storey keeps lower roofs out.
      if (reserved.has(f)) continue;
      const covered = covers(f.polygon, outlines, cuts);
      if (covered === undefined) return undefined;
      if (covered === null) unresolved(f, "precedence");
      if (covered === false) rest.push(f);
    }
    return rest;
  };
  /** The rooms no roof nearer than the storey read covers. */
  let open: Floor[] = [...lv.floors];
  /** Take the rooms the roofs of storey `j` cover out of `open`; `false` when that cannot be told. */
  const settle = (j: number): boolean => {
    const rest = uncovered(open, j);
    if (rest) open = rest;
    return rest !== undefined;
  };
  // Nothing below can act: no storey under this one, across written heights, has a polygon that reaches it.
  let lowest = onto;
  for (let j = onto - 1; j >= 0 && written.heights[j]; j--) if (polygons[j]?.length) lowest = j;
  if (lowest === onto) return NONE;
  if (!settle(onto)) return undefined;
  if (!cuts.charge(lv.carried?.length ?? 0)) return undefined;
  const carried = new Map<number, CarriedRoof[]>();
  for (const record of lv.carried ?? []) {
    if (record.polygon) continue;
    const group = carried.get(record.level);
    if (group) group.push(record);
    else carried.set(record.level, [record]);
  }
  for (let j = onto - 1; j >= lowest && open.length > 0; j--) {
    const drop = lv.elevation - (levels[j] as Level).elevation;
    const candidates: Acting[] = [];
    for (const s of polygons[j] as readonly Standing[]) {
      const least = drop + RISE_MIN_UM;
      if (maxOf((s.roof.planes ?? []).flatMap((p) => p.z)) - ROOF_BUILDUP_MM * MM < least) continue;
      candidates.push({ from: j, drop, standing: s, least, shapes: new Set(), laps: [] });
    }
    if (candidates.length) {
      for (const record of carried.get((levels[j] as Level).level) ?? []) {
        const s = standing[j]?.[record.roof];
        if (!s?.roof.planes) continue;
        if (!cuts.charge(1 + (record.outlinedRooms?.length ?? 0))) return undefined;
        candidates.push({
          from: j,
          drop,
          standing: s,
          least: drop + RISE_MIN_UM,
          shapes: new Set(),
          laps: [],
          overhang: new Set(record.outlinedRooms),
        });
      }
    }
    if (!shape(candidates, open, cuts, unresolved, reserved, partly)) return undefined;
    // An overhang may shape only the undrawn floor, which is found after the rooms.
    const active = candidates.filter((a) => a.overhang || a.shapes.size);
    if (active.some((a) => !a.overhang)) groups.set(j, active);
    if (!settle(j)) return undefined;
  }
  if (!groups.size) return NONE;
  // A room makes a polygon act. Floor with no room is then read by the same rules, area by area.
  const undrawn = undrawnOf(lv, new SlabCuts())?.map((polygon, index): Area => ({ polygon, index }));
  if (!undrawn) return undefined;
  let bare = undrawn;
  let settled = onto + 1;
  for (const [from, group] of groups) {
    while (settled > from + 1) {
      const rest = uncovered(bare, --settled);
      if (!rest) return undefined;
      bare = rest;
    }
    if (!shape(group, bare, cuts, unresolved, reserved, partly)) return undefined;
    for (const a of group) {
      // An overhang stands over the storey whether it shapes an area or not (card RM9.493).
      if (!a.overhang && !a.shapes.size) continue;
      if (!lap(a, lv.floors, cuts) || !lap(a, undrawn, cuts)) return undefined;
    }
  }
  const acting = [...groups.values()].flat();
  // Only visit roofs that shape this area in givesWay. Each entry and each visit pays for a height.
  const shapers = new Map<Area, Acting[]>();
  for (const a of acting) {
    for (const f of a.shapes) {
      const list = shapers.get(f);
      if (list) list.push(a);
      else shapers.set(f, [a]);
    }
  }
  // Resolve laps from either side before serialising any polygon's peers. An overhang
  // can cross the centre of a wall even when the neighbouring polygon ends exactly there.
  for (const a of acting) {
    if (!a.overhang) continue;
    for (const f of a.laps) if (givesWay(a, f, shapers.get(f) ?? [], cuts, unresolved) === undefined) return undefined;
  }
  // Several polygons over one room: a wall under two of them follows the higher as well.
  const joined = [...groups].map(([from, group]) => {
    const own = group.filter((a) => !a.overhang && a.shapes.size);
    return { from, pairs: joinedParts(own, [...shapers.keys()], (a, f) => a.shapes.has(f), joins) };
  });
  const out: Found["acting"] = [];
  for (const a of acting) {
    if (a.overhang) continue;
    for (const f of a.touches ?? []) if (!atBoundary(a, f, shapers.get(f) ?? [], cuts)) return undefined;
    const outlinedRooms: string[] = [];
    const outlinedAreas: number[] = [];
    for (const f of a.laps) {
      const way = givesWay(a, f, shapers.get(f) ?? [], cuts, unresolved);
      if (way === undefined) return undefined;
      if (!way) continue;
      if ("id" in f) outlinedRooms.push(f.id);
      else outlinedAreas.push(f.index);
    }
    const xs = a.standing.outline.outer.map((p) => p[0]);
    const ys = a.standing.outline.outer.map((p) => p[1]);
    out.push({
      from: a.from,
      record: {
        level: (levels[a.from] as Level).level,
        roof: a.standing.index,
        drop: a.drop,
        box: [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)],
        polygon: true,
        ...(a.higherWith ? { higherWith: [...a.higherWith] } : {}),
        ...(outlinedRooms.length ? { outlinedRooms } : {}),
        ...(outlinedAreas.length ? { outlinedAreas } : {}),
      },
    });
  }
  return { acting: out, undrawn: undrawn.map((u) => u.polygon), joined };
}

/**
 * Add to `levels` the polygons that act on a storey above their own, in the order of `Level.carried`: the nearest
 * storey's first, then as written, whichever form a roof has. `each` is told of every record added, with the indices
 * of the storey that writes the roof and of the one it acts on. `standing` has each storey's roofs, as `Level.roofs`.
 * `false` when the comparisons take more than the allowance: `levels` is then as it was given.
 */
export function carryPolygons(
  levels: readonly Level[],
  standing: readonly (readonly RRoof[])[],
  written: WrittenRoofs,
  each: (record: CarriedRoof, roof: RRoof, from: number, onto: number) => void,
  ledger: Assumption[] = [],
): boolean {
  const roofs = levels.map((lv) =>
    lv.roofs.map(
      (roof, index): Standing => ({ roof, index, outline: { outer: roof.ring }, corners: planeCorners(roof) }),
    ),
  );
  const polygons = roofs.map((rs, i) =>
    rs.filter((s) => s.roof.planes && written.isPolygon((standing[i] as readonly RRoof[])[s.index] as RRoof)),
  );
  if (!polygons.some((ps) => ps.length > 0)) return true;
  const cuts = new RoofCuts();
  /** For polygons that share a room, apart: what it does not reach to keeps the order, and the carry stands. */
  const joins = new RoofCuts();
  const found: Found[] = [];
  // Said only of polygons that act: past the allowance none does, and one row says that.
  const unresolved: Assumption[] = [];
  const plain = new Map(levels.map((lv) => [lv.level, lv.roofs]));
  /** Per storey, what polygons lie over, one or several together, and leave partly open. */
  const partly: PartlyCovered[][] = levels.map(() => []);
  let keep = 0;
  for (const onto of levels.keys()) {
    const on = actingOn(levels, onto, roofs, polygons, written, cuts, unresolved, partly[onto]!, joins);
    // A part of them would leave the model half cut, by an order the author does not see.
    if (!on) return false;
    const lv = levels[onto] as Level;
    let work = keepWork(lv, on, plain);
    keep += work;
    if (keep > MAX_KEEP_WORK) return false;
    for (const { from, pairs } of on.joined ?? []) {
      if (pairs?.length === 0) continue;
      const linked = pairs && { ...on, acting: withLinks(on.acting, from, pairs) };
      // `work` has the links of the storeys before this one, so that they are charged once.
      const more = linked ? keepWork(lv, linked, plain) - work : Infinity;
      if (linked && keep + more <= MAX_KEEP_WORK) {
        keep += more;
        work += more;
        on.acting = linked.acting;
        continue;
      }
      const source = levels[from] as Level;
      const idOf = (k: number): string => (source.roofs[k] as Roof).id;
      const compared = on.acting.flatMap((a) =>
        a.from === from ? (a.record.higherWith ?? []).map((k) => [a.record.roof, k].sort((x, y) => x - y)) : [],
      );
      unresolved.push(
        notCompared(
          `L${lv.level}, from L${source.level}`,
          roomNotCompared([...new Set(compared.map((pair) => pair.map(idOf).join(" and ")))]),
        ),
      );
    }
    found.push(on);
  }
  pushAll(ledger, unresolved);
  const looking = new RoofCuts();
  // Every storey is asked, so that each one not looked at in full has its own row.
  for (const [onto, areas] of partly.entries())
    tellGaps(levels[onto] as Level, levels, areas, looking, cutArea, ledger);
  found.forEach(({ acting, undrawn }, onto) => {
    if (!acting.length) return;
    const lv = levels[onto] as Level;
    if (undrawn.length) lv.undrawn = undrawn;
    lv.carried = [...(lv.carried ?? []), ...acting.map((a) => a.record)].sort(
      (a, b) => b.level - a.level || a.roof - b.roof,
    );
    for (const { from, record } of acting)
      each(record, (standing[from] as readonly RRoof[])[record.roof] as RRoof, from, onto);
  });
  return true;
}

/** Those of `standing` whose box meets another's with some area; `undefined` past the allowance. */
function lapping(standing: readonly Standing[], cuts: RoofCuts): Standing[] | undefined {
  const pairs = meeting(standing, cuts);
  if (!pairs) return undefined;
  const met = new Set(pairs.flat());
  return standing.filter((s) => met.has(s));
}

/**
 * Which of `group`, the pitched roofs of one storey that lie over `lv`, share a wall there, by the rules the polygons of
 * a storey below are compared by: one of two laps, or ends at, an area the other shapes, or each covers a part of one
 * area. Two over the whole of the same rooms are not compared, nor are two joined at a valley. `undefined` past the allowance.
 */
function sharing(
  lv: Level,
  group: readonly Acting[],
  isPolygon: (s: Standing) => boolean,
  cuts: RoofCuts,
): Map<number, number[]> | undefined {
  const undrawn = undrawnOf(lv, new SlabCuts());
  if (!undrawn) return undefined;
  const areas: Area[] = [...lv.floors, ...undrawn.map((polygon, index) => ({ polygon, index }))];
  // An area whose cover cannot be told has no roof to compare with, as on a storey above.
  const unresolved = (): void => {};
  if (!shape(group, areas, cuts, unresolved, new Set(), [])) return undefined;
  // A `roof overhang` stands over its walls whether it covers a whole room or not (card RM9.493).
  const acting = group.filter((a) => a.shapes.size || !isPolygon(a.standing));
  const shapers = new Map<Area, Acting[]>();
  for (const a of acting) for (const f of a.shapes) shapers.set(f, [...(shapers.get(f) ?? []), a]);
  const open = (a: Acting, f: Area): boolean => !("id" in f && a.overhang?.has(f.id));
  const joined = joinedParts(group, areas, open, cuts);
  if (!joined) return undefined;
  const byIndex = new Map(group.map((a) => [a.standing.index, a]));
  for (const [x, y] of joined) {
    const a = byIndex.get(x) as Acting;
    a.higherWith ??= new Set();
    a.higherWith.add(y);
  }
  // Both are compared alike from here on.
  for (const a of acting) {
    delete a.overhang;
    if (!lap(a, areas, cuts)) return undefined;
  }
  for (const a of acting) {
    for (const f of a.touches ?? []) if (!atBoundary(a, f, shapers.get(f) ?? [], cuts)) return undefined;
    for (const f of a.laps) if (givesWay(a, f, shapers.get(f) ?? [], cuts, unresolved) === undefined) return undefined;
  }
  const seams = new Map(group.map((a) => [a.standing.index, new Set(valleysOf(a.standing.roof))]));
  const links = new Map<number, number[]>();
  for (const a of group) {
    const i = a.standing.index;
    const mine = [...(a.higherWith ?? [])].filter(
      (k) => !links.get(k)?.includes(i) && ![...(seams.get(k) ?? [])].some((key) => seams.get(i)?.has(key)),
    );
    if (mine.length)
      links.set(
        i,
        mine.sort((x, y) => x - y),
      );
  }
  return links;
}

/**
 * Write which pitched roofs trade height along the walls they share (card RM9.969): on their own storey, where the
 * carry above says nothing, and where the core carries two `roof overhang`s of one storey onto a storey above. Each of
 * these is compared alone; one that takes more than the allowance keeps the order the roofs are written in and has a row
 * of its own, so that a row never speaks of a wall that does follow the higher.
 */
export function shareWalls(
  levels: readonly Level[],
  standing: readonly (readonly RRoof[])[],
  written: WrittenRoofs | undefined,
  ledger: Assumption[],
): void {
  const cuts = new RoofCuts();
  let keep = 0;
  const plain = new Map(levels.map((lv) => [lv.level, lv.roofs]));
  /** The links between `roofs` of storey `from` over `lv`, each with the rooms an outline keeps it out of. */
  const compare = (
    lv: Level,
    from: number,
    roofs: ReadonlyArray<{ index: number; outlined?: readonly string[] }>,
    drop: number,
    least: number,
  ): Map<number, number[]> | undefined => {
    const source = levels[from] as Level;
    const all = roofs.flatMap(({ index }): Standing[] => {
      const roof = source.roofs[index];
      return roof?.planes ? [{ roof, index, outline: { outer: roof.ring }, corners: planeCorners(roof) }] : [];
    });
    if (all.length < 2) return new Map();
    const near = lapping(all, cuts);
    if (!near) return undefined;
    if (!near.length) return new Map();
    const out = new Map(roofs.map((r) => [r.index, r.outlined]));
    const group = near.map((s): Acting => {
      const overhang = new Set(out.get(s.index));
      return { from, drop, standing: s, least, shapes: new Set(), laps: [], ...(overhang.size ? { overhang } : {}) };
    });
    const isPolygon = (s: Standing): boolean =>
      !written || written.isPolygon((standing[from] as readonly RRoof[])[s.index] as RRoof);
    const links = sharing(lv, group, isPolygon, cuts);
    if (!links?.size) return links;
    const records = near.map((s) => ({
      from,
      record: {
        level: source.level,
        roof: s.index,
        drop,
        box: boxOf(s.roof.ring),
        ...(links.has(s.index) ? { higherWith: links.get(s.index) as number[] } : {}),
      },
    }));
    const { carried: _, ...alone } = lv;
    keep += keepWork({ ...alone, roofs: [] }, { acting: records, undrawn: [] }, plain);
    return keep > MAX_KEEP_WORK ? undefined : links;
  };
  for (const [i, lv] of levels.entries()) {
    const own = compare(
      lv,
      i,
      lv.roofs.map((_, index) => ({ index })),
      0,
      -Infinity,
    );
    if (!own) ledger.push(notCompared(`L${lv.level}`));
    for (const [k, peers] of own ?? []) (lv.roofs[k] as Roof).sharesWith = peers.map((p) => (lv.roofs[p] as Roof).id);
    for (const level of new Set((lv.carried ?? []).filter((c) => !c.polygon).map((c) => c.level))) {
      const records = (lv.carried ?? []).filter((c) => !c.polygon && c.level === level);
      const from = levels.findIndex((l) => l.level === level);
      const { drop } = records[0] as CarriedRoof;
      const links = compare(
        lv,
        from,
        records.map((c) => ({ index: c.roof, ...(c.outlinedRooms ? { outlined: c.outlinedRooms } : {}) })),
        drop,
        drop + RISE_MIN_UM,
      );
      if (!links) ledger.push(notCompared(`L${lv.level}, from L${level}`));
      for (const c of records) {
        const peers = links?.get(c.roof);
        if (peers) c.higherWith = peers;
      }
    }
  }
}
