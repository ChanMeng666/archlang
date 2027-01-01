/**
 * The WC access zone of Approved Document M Vol 1 (2015) M4(2) Diagram 2.5, key "a. WC access
 * zone" [V]: 1100 mm deep in front of the pan, and the 350 mm to the wall side of its centreline,
 * read to both sides (a plan does not say which side is open). `finish` (`src/furnish.ts`) and the
 * `W_ROOM_NO_FIXTURE` / `W_ROOM_MISSING_DEFINING` hints (`pasteFixture`'s `zone` option) keep their
 * pieces out of it, ahead of the rule that will report it (product roadmap RM9.6 coverage class
 * CV10, card CV-F1). `allowedInWcZone`, `wcFrontZone` and `wcFrontIntruder` are that rule's own
 * measure, copied verbatim from its work in progress (`feat/rm9.6-cv10-wc-front-clearance`).
 *
 * A module of its own, not `./clearance-measure.ts`: that one is on the playground's compiler path
 * (`describe()` reads it), and nothing here is (card CV-F1's budget).
 */

import { rectOf } from "../analyze/size-rect.js";
import { canonicalFixture } from "../elements/fixture-families.js";
import { cutPlaneLayer } from "../fixtures-catalog-facts.js";
import { type ClearWorld, clearStrips, polygonStandoff, type Strip } from "../furniture-relation.js";
import { measureStrip } from "../furniture-strips.js";
import { rectRing } from "../geometry/polygon.js";
import type { BBox } from "../geometry/rect.js";
import type { RFurniture } from "../ir.js";
import { isWc } from "./clearance-measure.js";

/** The zone's depth from the front of the pan and its reach to each side of the centreline, in mm. */
export const WC_FRONT_ZONE_MM: Readonly<{ depth: number; half: number }> = Object.freeze({ depth: 1100, half: 350 });

/**
 * The pieces a WC's access zone leaves in it: a basin (Approved Document M Vol 1 M4(2) Diagram 2.5
 * places one beside or opposite the pan and lets it encroach on the zone, its keys b to f; a bare
 * `sink` serves as one) and a shower (a level-access shower is floor that is stood on, and the
 * diagram's turning circle "may overlap with shower"). By family, aliases included.
 */
const WC_ZONE_ALLOWED: ReadonlySet<string> = new Set(["basin", "shower"]);
export const allowedInWcZone = (category: string): boolean =>
  category === "sink" || WC_ZONE_ALLOWED.has(canonicalFixture(category) ?? category);

/**
 * The access zone in front of a pan `rect` at quarter-turn `turn`: `depth` deep from the front of
 * its footprint (the edge opposite its back), `half` to each side of its centreline.
 */
export function wcFrontZone(rect: BBox, turn: number | undefined, depth: number, half: number): Strip {
  const front = clearStrips(rect, turn, "front", depth)[0]!;
  const mid = (front.lo + front.hi) / 2;
  return { ...front, lo: mid - half, hi: mid + half };
}

/**
 * The nearest piece of `pieces` standing in a WC's front `zone`: at the cut plane, not one
 * {@link allowedInWcZone} leaves there, its footprint sharing positive area with the zone, and
 * nearer the pan than the nearest straight wall body in the zone (`walls`, {@link wcWorld}'s
 * segments). `null` when none does.
 */
export function wcFrontIntruder(
  zone: Strip,
  pieces: readonly RFurniture[],
  walls: ClearWorld,
  self: RFurniture,
): { at: number; piece: RFurniture } | null {
  const wall = measureStrip(zone, { ...walls, furniture: [], swings: [] }, self);
  let near: { at: number; piece: RFurniture } | null = null;
  for (const p of pieces) {
    if (p === self || cutPlaneLayer(p.category) !== "body" || allowedInWcZone(p.category)) continue;
    const at = polygonStandoff(zone, rectRing({ x: p.at.x, y: p.at.y, w: p.size.w, h: p.size.h }));
    if (at === null || at >= wall.measured) continue;
    if (near === null || at < near.at) near = { at, piece: p };
  }
  return near;
}

/**
 * Does `piece` keep every WC's access zone clear, both ways, among `others` (the pieces of its room)?
 * A WC is refused when a piece {@link wcFrontIntruder} reads stands in its own zone, and any other
 * piece when it stands in the zone of a WC of `others`. `walls` are the straight wall bodies with
 * their doorways cut out (`wcWorld([], …)`), which end a zone.
 */
export function wcZoneClear(piece: RFurniture, others: readonly RFurniture[], walls: ClearWorld): boolean {
  const { depth, half } = WC_FRONT_ZONE_MM;
  const zoneOf = (f: RFurniture): Strip => wcFrontZone(rectOf(f), f.rotate, depth, half);
  if (isWc(piece.category)) return wcFrontIntruder(zoneOf(piece), others, walls, piece) === null;
  return others.every((f) => !isWc(f.category) || f.poly || wcFrontIntruder(zoneOf(f), [piece], walls, f) === null);
}
