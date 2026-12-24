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
import type { Assumption, Level, Polygon, Pt } from "../scene3d/types.js";
import { contact, edged } from "../scene3d/undrawn.js";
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

export interface BesideRoof {
  /** The areas to lay, before the roofs over them are cut out. */
  gaps: Polygon[];
  cuts: SlabCuts;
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

/** The slab's pieces over {@link besideRoof}'s areas and the walls there. `follows`: the walls whose top the roofs give. */
export function layBeside(
  lv: Level,
  roofs: readonly Overhead[],
  { gaps, cuts }: BesideRoof,
  follows: { has: (wall: string) => boolean },
  ledger: Assumption[],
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
  // Both roofs are one build-up thick. The sloping top must be above the slab's
  // underside and its underside below the slab's top for their volumes to overlap.
  const { z } = assumedHeight(lv, "roof");
  const clear = z + 2 * ROOF_BUILDUP_MM * MM;
  const crossing: Polygon[] = [];
  for (const r of roofs) {
    if (!r.polygon || !r.rooms) continue;
    for (const plane of r.planes ?? []) {
      if (!cuts.charge(plane.z.length)) {
        omit("roof-default-cut-unresolved", ringOf(plane));
        continue;
      }
      if (!plane.z.some((h) => h > z) || !plane.z.some((h) => h < clear)) continue;
      const bands = planeBands(plane, z, clear, cuts);
      if (bands) crossing.push(...bands.body);
      else omit("roof-default-cut-unresolved", ringOf(plane));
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
    const areas = gaps.map(edged);
    const planes = roofs.flatMap((r) => (r.planes ?? []).map(ringOf));
    const field = roofField(roofs);
    const corners = planes.reduce((n, p) => n + p.outer.length, 0);
    for (const w of lv.walls) {
      if (w.heightAuthored && w.height < lv.storeyHeight) continue;
      for (const p of w.footprint) {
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
      value: BESIDE_ROOF,
      provenance: "default",
      rule: "roof-default-footprint",
    });
  return pieces;
}
