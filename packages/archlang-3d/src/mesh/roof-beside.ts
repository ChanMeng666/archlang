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
 * All of it shares one `SlabCuts` allowance. Past it a piece is left out and ledgered.
 */
import type { Assumption, Level, Polygon, Pt, Wall } from "../scene3d/types.js";
import { contact, type Edged, edged } from "../scene3d/undrawn.js";
import { tidyRings } from "./extrude.js";
import { assumedHeight } from "./flat-roof.js";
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
import { planArea } from "./slab.js";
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

/**
 * What of each wall carries the slab over `areas`: its stretch along them. A wall that only ends at one, as a garden
 * wall may, carries it as far as the walls along it are thick, for the corner that the two share may be its own.
 */
function besideOpen(
  walls: readonly Wall[],
  areas: readonly (Edged & { plan: Polygon })[],
  cuts: SlabCuts,
  unread: (p: Polygon) => void,
): Map<Wall, Polygon[]> {
  const out = new Map<Wall, Polygon[]>(walls.map((w) => [w, []]));
  const take = (w: Wall, p: Polygon, strips: readonly Polygon[]): void => {
    const split = cuts.cut(p, strips, "roof");
    if (!split) unread(p);
    else out.get(w)?.push(...(split.clear.length ? split.under.filter((q) => !thinStrip(q)) : [p]));
  };
  const strips = new Map<number, Polygon[]>();
  const ends: Array<[Wall, Polygon]> = [];
  let reach = 0;
  for (const w of walls)
    for (const p of w.footprint) {
      const read = edged(p);
      /** Whether more than an end of it runs along an area, no further off than `off`; `undefined` past the allowance. */
      const runs = (off: number): boolean | undefined => {
        let longest = 0;
        const met = contact(read, areas, cuts, off, (_x, _y, span) => {
          longest = Math.max(longest, span);
        });
        return met === undefined ? undefined : longest > w.thickness + CLEAR_UM;
      };
      const face = runs(CLEAR_UM);
      const near = face === false ? runs(w.thickness / 2 + CLEAR_UM) : face;
      if (near === undefined) {
        unread(p);
        continue;
      }
      // A room can end on the inner face or within the wall. A parallel wall touching only
      // its outer face can be just as close, but has no area in the room (RM9.499).
      let along = face;
      if (near && !face) {
        for (const area of areas) {
          const shared = cuts.shared(p, area.plan);
          if (shared === undefined || shared > 0) {
            along = shared === undefined ? undefined : true;
            break;
          }
        }
      }
      if (along === undefined) unread(p);
      else if (!along) {
        // A separate parallel run is not a corner, even if a thicker wall elsewhere extends the strips.
        if (!near) ends.push([w, p]);
      } else {
        reach = Math.max(reach, face ? w.thickness : w.thickness / 2);
        const at = strips.get(w.thickness) ?? stripsOf(areas, w.thickness + CLEAR_UM);
        strips.set(w.thickness, at);
        take(w, p, at);
      }
    }
  const near = reach > 0 ? stripsOf(areas, reach) : [];
  if (near.length) for (const [w, p] of ends) take(w, p, near);
  return out;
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
  const omit = (rule: string, p: Polygon): void => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "omitted_mm2",
      value: planArea([p]) / (MM * MM),
      provenance: "derived",
      rule,
    });
  };
  /** The slab is laid whole there and the slope passes through it: nothing is left out. */
  const uncut = (plane: { ring: Pt[] }): void => {
    ledger.push({
      kind: "roof",
      id: `L${lv.level}`,
      field: "uncut_mm2",
      value: planArea([ringOf(plane)]) / (MM * MM),
      provenance: "derived",
      rule: "roof-default-cut-unresolved",
    });
  };
  // The sloping top must be above the slab's underside and its underside below
  // the slab's top for their volumes to overlap.
  const { z } = assumedHeight(lv, "roof");
  const clear = z + slabDepth + ROOF_BUILDUP_MM * MM;
  const crossing: Polygon[] = [];
  for (const r of roofs) {
    if (!r.polygon || !r.rooms) continue;
    for (const plane of r.planes ?? []) {
      if (!cuts.charge(plane.z.length)) {
        uncut(plane);
        continue;
      }
      if (!plane.z.some((h) => h > z) || !plane.z.some((h) => h < clear)) continue;
      const bands = planeBands(plane, z, clear, cuts);
      if (bands) crossing.push(...bands.body);
      else uncut(plane);
    }
  }
  const pieces: Polygon[] = [];
  /** Lay `p` but for `region` and the parts occupied by the lapping slopes. */
  const lay = (p: Polygon, region: readonly Polygon[]): void => {
    const split =
      cuts.charge(crossing.length) && cuts.cut(p, crossing.length ? [...region, ...crossing] : region, "roof");
    if (!split) {
      omit("roof-default-cut-unresolved", p);
      return;
    }
    for (const q of split.under.length ? split.clear : [p]) {
      if (!tidyRings(q)) omit("roof-default-cut-unresolved", q);
      else if (planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) pieces.push(q);
      else omit("roof-default-sliver", q);
    }
  };
  const outlines = new Map(roofs.map((r) => [r, ringOf(r)]));
  for (const p of gaps)
    lay(p, [...roofs.filter((r) => coversRoom(r, p)).map((r) => outlines.get(r) as Polygon), ...pieces]);
  if (gaps.length) {
    const known = new Set(gaps);
    const covered = areasOf(lv).filter((p) => !known.has(p));
    const laid = [...pieces, ...roofs.filter((r) => !r.planes).map((r) => outlines.get(r) as Polygon)];
    const areas = gaps.map((plan) => ({ ...edged(plan), plan }));
    const planes = roofs.flatMap((r) => (r.planes ?? []).map(ringOf));
    const field = roofField(roofs);
    const corners = planes.reduce((n, p) => n + p.outer.length, 0);
    const standing = lv.walls.filter((w) => !w.heightAuthored || w.height >= lv.storeyHeight);
    const unread = (p: Polygon): void => omit("roof-default-cut-unresolved", p);
    const stretches = partial ? besideOpen(standing, areas, cuts, unread) : undefined;
    for (const w of standing) {
      for (const p of stretches?.get(w) ?? (partial ? [] : w.footprint)) {
        // A wall along an area laid carries the slab's edge over its whole thickness, a covered room behind it or not.
        const along = contact(edged(p), areas, cuts, w.thickness);
        // One the roofs do not shape keeps its slab, though it stands through the planes. One they do keeps the slab
        // over what still ends at the storey's height: past their edge, or beside a room they only lap.
        let past = w.heightAuthored ? planes : [];
        if (field && follows.has(w.id)) {
          if (!cuts.charge(p.outer.length * corners)) {
            omit("roof-default-cut-unresolved", p);
            continue;
          }
          const parts: WallPart[] = [];
          field.solid(p, 0, 0, { thickness: w.thickness, outside: w.height, parts });
          past = parts.flatMap((x) => (x.roof ? [x.poly] : []));
        }
        lay(p, [...past, ...laid, ...(along ? [] : covered)]);
      }
    }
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
