/**
 * The flat roof assumed over what a carried `roof polygon` leaves of the top storey (card RM9.420). A polygon acts on
 * that storey inside its own outline alone (`scene3d/polygon-carry.ts`), so what lies beside it keeps the slab it has
 * without the polygon. Area by area settles it, never the share of the storey's outline that `flatRoofPlan` reads:
 * that outline is filled, and a terrace within its parapet has no roof. Laid are
 *
 * - each room that no roof covers, whole where a roof only laps it;
 * - by the same rule the floor the plan draws no `room` for (`Level.undrawn`, `scene3d/undrawn.ts`);
 * - the walls that reach the storey's height, outside the planes.
 *
 * All of it shares one `SlabCuts` allowance. A refused cut omits the piece. A refused width check
 * keeps the already cut piece untrimmed. The ledger distinguishes the two.
 */
import type { Assumption, Level, Polygon, Pt, Wall } from "../scene3d/types.js";
import { type Contact, contact, type Edged, edged } from "../scene3d/undrawn.js";
import { passes, tidyRings } from "./extrude.js";
import { assumedHeight, wideParts } from "./flat-roof.js";
import { planeBands } from "./proud.js";
import {
  coversRoom,
  type Overhead,
  OVERLAP_MIN_UM2,
  ROOF_BUILDUP_MM,
  roofField,
  thinStrip,
  type WallPart,
} from "./roof.js";
import { BoxIndex } from "./plan-index.js";
import { boxOf, planArea } from "./slab.js";
import { SlabCuts } from "./slab-cuts.js";

const MM = 1000;

/** The ledger's value for the slab laid here: the sheet's note says why it is there. */
export const BESIDE_ROOF = "parts beside a carried roof polygon and exposed wall footprint";

/** The same for rooms that the planes over part of a storey leave open (card RM9.471). */
export const BESIDE_PARTIAL_ROOF = "rooms mostly outside declared planes and exposed wall footprint";

export interface BesideRoof {
  /** The areas to lay, before the roofs over them are cut out. */
  gaps: Polygon[];
  cuts: SlabCuts;
  /** Laid for {@link besidePlanes}: only the walls along these areas carry the slab, as far as they run along them. */
  partial?: true;
}

/** The storey's rooms, and the floor its walls hold that the plan draws no `room` for: one rule for both. */
const areasOf = (lv: Level): Polygon[] => [...lv.floors.map((f) => f.polygon), ...(lv.undrawn ?? [])];
const ringOf = (r: { ring: Pt[] }): Polygon => ({ outer: r.ring });

/** The areas of `lv` that keep a flat roof beside `roofs`, one of them a carried polygon; `undefined` when none does. */
export function besideRoof(lv: Level, roofs: readonly Overhead[]): BesideRoof | undefined {
  const cuts = new SlabCuts();
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  const gaps: Polygon[] = [];
  for (const polygon of areasOf(lv)) {
    const cover = roofs.filter((r) => coversRoom(r, polygon)).map((r) => outlines.get(r) as Polygon);
    // One roof alone mostly covers it: the union is asked only after that.
    if (cover.some((c) => cuts.covers(polygon.outer, [c])) || cuts.covers(polygon.outer, cover)) continue;
    // The same 1 cm² a polygon may miss a room by and still act on it: a corner rounded on a turned plan.
    const left = cuts.cut(polygon, cover, "roof");
    if (!left || planArea(left.clear) > OVERLAP_MIN_UM2) gaps.push(polygon);
  }

  return gaps.length ? { gaps, cuts } : undefined;
}

/**
 * The rooms of `lv` that keep a flat roof beside planes that no carried polygon is one of: those `screened` from a
 * roof carried up, and each room of which `roofs` cover less than `least`. A share, as for the storey as a whole: a
 * main roof that ends inside a room leaves no strip to roof there, and a neighbour's eaves over a room are no roof
 * for it. `undefined` when no room is so little covered, or when the allowance does not reach to tell: that, and a
 * room whose cut does not resolve, which counts as covered, is ledgered.
 */
export function besidePlanes(
  lv: Level,
  roofs: readonly Overhead[],
  screened: readonly Polygon[],
  least: number,
  ledger: Assumption[],
): BesideRoof | undefined {
  const told = (value: Record<string, unknown>): undefined => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "rooms_beside",
      value,
      provenance: "derived",
      rule: "roof-beside-rooms-unresolved",
    });
  };
  const spent = () => told({ reason: "exceeds the geometry budget" });
  const unresolved: string[] = [];
  const cuts = new SlabCuts();
  const outlines = roofs.map(ringOf);
  const known = new Set(screened);
  const open: Polygon[] = [];
  for (const { id, polygon } of lv.floors) {
    if (known.has(polygon)) continue;
    const enough = least * planArea([polygon]);
    let sum = 0;
    for (const o of outlines) {
      const area = cuts.shared(polygon, o);
      if (area === undefined) return spent();
      if (area >= enough) sum = Number.POSITIVE_INFINITY;
      sum += area;
    }
    // What two of them cover is in the sum twice, so only a sum past the share needs the cut.
    if (sum === Number.POSITIVE_INFINITY) continue;
    if (sum >= enough) {
      const split = cuts.cut(polygon, outlines, "roof");
      if (!split && cuts.refused) return spent();
      if (!split) unresolved.push(id);
      if (!split || planArea(split.under) >= enough) continue;
    }
    open.push(polygon);
  }
  if (unresolved.length) told({ rooms: unresolved, reason: "a cut does not resolve" });
  return open.length ? { gaps: [...screened, ...open], cuts, partial: true } : undefined;
}

/** How far (µm) past a wall's faces its slab is cut off, so that no cut runs along a face. */
const CLEAR_UM = 1000;

/** The strips along the edges of `areas`, `reach` wide on either side and past either end. */
const stripsOf = (areas: readonly Edged[], reach: number): Polygon[] =>
  areas.flatMap(({ edges }) =>
    edges.flatMap(([a, b]) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!(length > 0)) return [];
      const [dx, dy] = [((b[0] - a[0]) / length) * reach, ((b[1] - a[1]) / length) * reach];
      const at = (p: Pt, along: number, off: number): Pt => [
        Math.round(p[0] + along * dx - off * dy),
        Math.round(p[1] + along * dy + off * dx),
      ];
      return [{ outer: [at(a, -1, -1), at(b, 1, -1), at(b, 1, 1), at(a, -1, 1)] }];
    }),
  );

type Footprint = { plan: Polygon; box: Edged["box"]; lining: boolean };

/** Can a stretch reach the room across the gap? A wall along the gap bars it.
 * A perpendicular wall merely divides it into stretches that still reach both sides.
 * `lined` when only partitions bar it: a full-height lining stands inside the wall that carries the roof.
 * `clear`: the parts of the gap that reach both sides, partitions in it or not. */
function reachesRoom(
  p: Polygon,
  run: Contact,
  walls: BoxIndex<Footprint>,
  cuts: SlabCuts,
): { clear: Polygon[]; lined: boolean } | undefined {
  const { dx, dy, origin, from, span } = run;
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - d * dy),
    Math.round(origin[1] + t * dy + d * dx),
  ];
  if (run.distance > CLEAR_UM && Math.abs(run.offset) <= CLEAR_UM) return { clear: [], lined: false }; // The edges cross.
  // Look towards the room's interior even if its edge is on the wall face or just past it.
  // Otherwise the gap can lie entirely inside a flush garden wall.
  if (!cuts.charge(run.other.edges.length)) return;
  const depth = 2 * CLEAR_UM;
  const point = at(from + span / 2, run.offset + depth);
  let inside = false;
  for (const [a, b] of run.other.edges) if (passes(point, a, b)) inside = !inside;
  const offset = inside ? Math.max(depth, run.offset) : Math.min(-depth, run.offset);
  const strip = { outer: [at(from, 0), at(from + span, 0), at(from + span, offset), at(from, offset)] };
  const near = walls.near(boxOf(strip.outer));
  if (!near) return;
  const past = (others: readonly Polygon[]): Polygon[] | undefined => {
    if (!others.length) return [strip];
    const cut = cuts.cut(strip, others, "roof");
    if (!cut || !cuts.charge(cut.clear.length)) return;
    const both: Polygon[] = [];
    for (const piece of cut.clear) {
      if (!cuts.charge(piece.outer.length)) return;
      let wall = false;
      let room = false;
      for (const [x, y] of piece.outer) {
        const d = (y - origin[1]) * dx - (x - origin[0]) * dy;
        wall ||= Math.abs(d) <= CLEAR_UM;
        room ||= Math.abs(d - offset) <= CLEAR_UM;
      }
      if (wall && room) both.push(piece);
    }
    return both;
  };
  const others = near.filter(({ plan }) => plan !== p);
  const all = past(others.map((o) => o.plan));
  if (!all || !others.some((o) => o.lining)) return all && { clear: all, lined: false };
  const clear = past(others.flatMap((o) => (o.lining ? [] : [o.plan])));
  return clear && { clear, lined: all.length === 0 };
}

/** Whether the stretch is on the wall's own near face, with a gap between it and the room: not on its far face, nor with
 * the room's edge on the face or inside the wall. */
function facesRoom(p: Polygon, { dx, dy, origin, from, span, offset, distance }: Contact, cuts: SlabCuts) {
  if (distance <= CLEAR_UM) return false;
  const rings = [p.outer, ...(p.holes ?? [])];
  if (!cuts.charge(rings.reduce((n, r) => n + r.length, 0))) return;
  const [t, d] = [from + span / 2, Math.sign(offset) * CLEAR_UM];
  const point: Pt = [Math.round(origin[0] + t * dx - d * dy), Math.round(origin[1] + t * dy + d * dx)];
  let within = false;
  for (const r of rings)
    for (const [i, a] of r.entries()) if (passes(point, a, r[(i + 1) % r.length] as Pt)) within = !within;
  return !within;
}

/** From the room across a lining or an open gap, over the wall's whole thickness and as far past either end. */
function acrossGap({ dx, dy, origin, from, span, offset, distance }: Contact, thickness: number): Polygon {
  const far = -Math.sign(offset) * (thickness + CLEAR_UM);
  const past = distance + thickness + CLEAR_UM;
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - d * dy),
    Math.round(origin[1] + t * dy + d * dx),
  ];
  const ring = [
    at(from - past, offset),
    at(from + span + past, offset),
    at(from + span + past, far),
    at(from - past, far),
  ];
  return { outer: offset < 0 ? ring : ring.reverse() };
}

/** The gap itself, from the wall's face to the room's edge, `past` further at either end. */
function gapOf({ dx, dy, origin, from, span, offset }: Contact, past: number): Polygon {
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - d * dy),
    Math.round(origin[1] + t * dy + d * dx),
  ];
  const ring = [at(from - past, 0), at(from + span + past, 0), at(from + span + past, offset), at(from - past, offset)];
  return { outer: offset > 0 ? ring : ring.reverse() };
}

/**
 * What of each wall carries the slab over `areas`: its stretch along them. A wall that only ends at one, as a garden
 * wall may, carries it as far as the walls along it are thick, for the corner that the two share may be its own.
 * `between`: the floor left between the rooms and a wall that is reached across a gap, which the slab goes over too.
 */
function besideOpen(
  walls: readonly Wall[],
  areas: readonly Edged[],
  cuts: SlabCuts,
  unread: (p: Polygon) => void,
): { out: Map<Wall, Polygon[]>; between: Polygon[] } {
  const out = new Map<Wall, Polygon[]>(walls.map((w) => [w, []]));
  const take = (w: Wall, p: Polygon, strips: readonly Polygon[]): void => {
    const split = cuts.cut(p, strips, "roof");
    if (!split) unread(p);
    else out.get(w)?.push(...(split.clear.length ? split.under.filter((q) => !thinStrip(q)) : [p]));
  };
  const strips = new Map<number, Polygon[]>();
  const gaps: Polygon[] = [];
  const between: Polygon[] = [];
  /** Each gap run on past its ends: where two cross is the corner that neither reaches. */
  const long: Polygon[] = [];
  const ends: Array<[Wall, Polygon]> = [];
  // End strips may be as wide as another wall. Include thinner runs behind it in
  // the same visibility check, regardless of the order of the walls.
  const index = new BoxIndex<Footprint>((n) => cuts.charge(n));
  let widest = 0;
  const file = () => {
    if (!cuts.charge(walls.length)) return false;
    for (const w of walls) {
      widest = Math.max(widest, w.thickness);
      if (!cuts.charge(w.footprint.length)) return false;
      for (const plan of w.footprint) {
        if (!cuts.charge(plan.outer.length)) return false;
        index.add({ plan, box: boxOf(plan.outer), lining: w.category !== "exterior" });
      }
    }
    return true;
  };
  const ready = file();
  let reach = 0;
  for (const w of walls)
    for (const p of w.footprint) {
      const runs: Contact[] = [];
      const met =
        ready &&
        contact(edged(p), areas, cuts, widest + CLEAR_UM, (hit) => {
          if (hit.span > w.thickness + CLEAR_UM) runs.push(hit);
        });
      // A nearer room may be behind a second wall. Try the remaining stretches in distance order.
      const n = runs.length;
      if (met === false || met === undefined || (n > 1 && !cuts.charge(n * Math.ceil(Math.log2(n))))) {
        unread(p);
        continue;
      }
      const limit = w.thickness / 2 + CLEAR_UM;
      const own: Polygon[] = [];
      let plain = false;
      let seen = false;
      let read = true;
      for (const hit of runs.sort((a, b) => a.distance - b.distance)) {
        const facing = facesRoom(p, hit, cuts);
        // One stretch settles the strips as wide as the wall. Only a face with a gap before it can need more.
        if (facing === false && (plain || seen)) continue;
        const clear = facing !== undefined && cuts.charge(1) ? reachesRoom(p, hit, index, cuts) : undefined;
        if (clear === undefined) {
          read = false;
          break;
        }
        const met = clear.clear.length > 0 || (hit.distance > CLEAR_UM && Math.abs(hit.offset) <= CLEAR_UM);
        if (!met) continue;
        seen = true;
        if (facing) {
          between.push(...clear.clear);
          long.push(gapOf(hit, widest + CLEAR_UM));
        }
        if (hit.distance <= limit && !(facing && clear.lined)) {
          if (plain) continue;
          plain = true;
          reach = Math.max(reach, hit.distance <= CLEAR_UM ? w.thickness : w.thickness / 2);
        } else if (facing) own.push(acrossGap(hit, w.thickness));
      }
      if (!read) {
        unread(p);
        continue;
      }
      if (n && !seen) continue;
      if (plain) {
        const at = strips.get(w.thickness) ?? stripsOf(areas, w.thickness + CLEAR_UM);
        strips.set(w.thickness, at);
        take(w, p, own.length ? [...at, ...own] : at);
      } else if (own.length) take(w, p, own);
      // A blocked near face cannot turn into a corner through the wall's far face.
      else if (!runs[0] || runs[0].distance > limit) ends.push([w, p]);
      gaps.push(...own);
    }
  const near = [...(reach > 0 ? stripsOf(areas, reach) : []), ...gaps];
  if (near.length) for (const [w, p] of ends) take(w, p, near);
  for (const [i, p] of long.entries()) {
    const later = long.slice(i + 1);
    if (!later.length) break;
    const split = cuts.charge(later.length) ? cuts.cut(p, later, "roof") : undefined;
    if (split) between.push(...split.under);
    else unread(p);
  }
  return { out, between };
}

/** Both assumed-roof paths start the width check with a valid piece.
 * If its allowance runs out, the cut already made is still usable. */
export function defaultRoofPieces(lv: Level, cuts: SlabCuts, ledger: Assumption[]) {
  const record = (rule: string, p: Polygon, field: string): void => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field,
      value: planArea([p]) / (MM * MM),
      provenance: "derived",
      rule,
    });
  };
  const omit = (p: Polygon): void => record("roof-default-cut-unresolved", p, "omitted_mm2");
  const uncut = (p: Polygon): void => record("roof-default-cut-unresolved", p, "uncut_mm2");
  const keep = (p: Polygon): Polygon[] => {
    const before = cuts.refused;
    const parts = tidyRings(p) && wideParts(p, cuts, (s) => record("roof-default-sliver", s, "omitted_mm2"));
    if (parts) return parts;
    if (cuts.refused !== before) {
      uncut(p);
      return [p];
    }
    omit(p);
    return [];
  };
  return { omit, uncut, keep };
}

/** The slab's pieces over {@link besideRoof}'s areas and the walls there. `follows`: the walls whose top the roofs give. */
export function layBeside(
  lv: Level,
  roofs: readonly Overhead[],
  { gaps, cuts, partial }: BesideRoof,
  follows: { has: (wall: string) => boolean },
  ledger: Assumption[],
  slabDepth: number,
): Polygon[] {
  const { omit, uncut, keep } = defaultRoofPieces(lv, cuts, ledger);
  // The sloping top must be above the slab's underside and its underside below
  // the slab's top for their volumes to overlap.
  const { z } = assumedHeight(lv, "roof");
  const clear = z + slabDepth + ROOF_BUILDUP_MM * MM;
  const crossing: Polygon[] = [];
  for (const r of roofs) {
    if (!r.polygon || !r.rooms) continue;
    for (const plane of r.planes ?? []) {
      if (!cuts.charge(plane.z.length)) {
        uncut(ringOf(plane));
        continue;
      }
      if (!plane.z.some((h) => h > z) || !plane.z.some((h) => h < clear)) continue;
      const bands = planeBands(plane, z, clear, cuts);
      if (bands) crossing.push(...bands.body);
      else uncut(ringOf(plane));
    }
  }
  const pieces: Polygon[] = [];
  /** Lay `p` but for `region` and the parts occupied by the lapping slopes. */
  const lay = (p: Polygon, region: readonly Polygon[]): void => {
    const split =
      cuts.charge(crossing.length) && cuts.cut(p, crossing.length ? [...region, ...crossing] : region, "roof");
    if (!split) {
      omit(p);
      return;
    }
    for (const q of split.under.length ? split.clear : [p]) pieces.push(...keep(q));
  };
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  for (const p of gaps)
    lay(p, [...roofs.filter((r) => coversRoom(r, p)).map((r) => outlines.get(r) as Polygon), ...pieces]);
  if (gaps.length) {
    const known = new Set(gaps);
    const covered = areasOf(lv).filter((p) => !known.has(p));
    const laid = [...pieces, ...roofs.filter((r) => !r.planes).map((r) => outlines.get(r) as Polygon)];
    const areas = gaps.map(edged);
    const planes = roofs.flatMap((r) => (r.planes ?? []).map(ringOf));
    const field = roofField(roofs);
    const corners = planes.reduce((n, p) => n + p.outer.length, 0);
    const standing = lv.walls.filter((w) => !w.heightAuthored || w.height >= lv.storeyHeight);
    const beside = partial ? besideOpen(standing, areas, cuts, omit) : undefined;
    for (const w of standing) {
      for (const p of beside?.out.get(w) ?? (partial ? [] : w.footprint)) {
        // A wall along an area laid carries the slab's edge over its whole thickness, a covered room behind it or not.
        const along = contact(edged(p), areas, cuts, w.thickness);
        // One the roofs do not shape keeps its slab, though it stands through the planes. One they do keeps the slab
        // over what still ends at the storey's height: past their edge, or beside a room they only lap.
        let past = w.heightAuthored ? planes : [];
        if (field && follows.has(w.id)) {
          if (!cuts.charge(p.outer.length * corners)) {
            omit(p);
            continue;
          }
          const parts: WallPart[] = [];
          field.solid(p, 0, 0, { thickness: w.thickness, outside: w.height, parts });
          past = parts.flatMap((x) => (x.roof ? [x.poly] : []));
        }
        lay(p, [...past, ...laid, ...(along ? [] : covered)]);
      }
    }
    // Not under a roof that keeps its own edge: only a `roof polygon` that laps a room leaves the room its slab there.
    const over = roofs.filter((r) => !r.planes || !r.polygon).map((r) => outlines.get(r) as Polygon);
    for (const p of beside?.between ?? []) lay(p, [...pieces, ...over, ...covered]);
  }
  if (pieces.length)
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "ring",
      value: partial ? BESIDE_PARTIAL_ROOF : BESIDE_ROOF,
      provenance: "default",
      rule: "roof-default-footprint",
    });
  return pieces;
}
