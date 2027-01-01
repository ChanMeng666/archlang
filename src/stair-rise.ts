/**
 * How high a stair stands at each of its landings: the treads and risers its drawing climbs on
 * ({@link drawnTreads}, {@link drawnRisers}) and the height of a landing above the floor the climb
 * starts from ({@link landingRise}).
 *
 * One reading for every reader. `describe --facts stairs` (`src/lint/stair-step-facts.ts`) and a door
 * that stands on a landing (`src/elements/door-landing.ts`) both take {@link risersBelow} and
 * {@link landingRise}, so the two levels are one number. Kept apart from `src/lint/stair-facts.ts`,
 * which reads `analyze.ts`: the element modules cannot import that without a cycle.
 */

import { runFrame } from "./elements/vertical-glyphs.js";
import type { RStair } from "./ir.js";
import { flightsOf, isBlockStair, pastLanding, verticalRect, winderTreads } from "./vertical.js";

/** The highest riser a drawing may state (mm): Approved Document K (2013) Table 1.1, a private stair, the default of
 *  the ruleset's `stairDrawnMaxRiseMm`. */
export const STAIR_MAX_RISE_MM = 220;

/** The tread divisions each flight of `v` draws, in climbing order: the glyph's own count
 *  ({@link runFrame}: its written `risers` less one, else from its run), which the 3D preview builds
 *  its treads on. */
export const drawnTreads = (v: RStair): number[] => flightsOf(v).map((f) => runFrame(f, 0).treads);

/** Per landing of `v` in climbing order, the risers drawn across it beyond the one step a level
 *  landing is: one per line {@link winderTreads} draws across it, as the plan's glyph draws them (a
 *  landing of `winders n` beside both its flights draws n − 1, splitting it into n steps; a level
 *  landing, 0). The winders a stair ends on climb one more, off the last of them onto the floor above,
 *  the riser a last flight has at its head. None on a straight stair. `describe --facts stairs` reports these counts. */
export function landingRisers(v: RStair): number[] {
  if (!isBlockStair(v)) return [];
  const flights = flightsOf(v);
  return v.landings.map(
    (l, i) => winderTreads(l, verticalRect(flights[i]!), pastLanding(v, i)).length + (l.exit === undefined ? 0 : 1),
  );
}

/** The tapered steps a block stair's winder landings draw beyond the one step a level landing is:
 *  the sum of {@link landingRisers}. */
export function winderRisers(v: RStair): number {
  return landingRisers(v).reduce((n, r) => n + r, 0);
}

/** The risers `v`'s drawing climbs on: one per tread, one at each flight's head, where the last
 *  riser lands on the landing or the floor above, and one per winder line ({@link winderRisers}).
 *  This is the 3D preview's `stairRisers`, which builds a winder landing as its tapered steps, one
 *  riser each, cut on these same lines. */
export const drawnRisers = (v: RStair): number => drawnTreads(v).reduce((n, t) => n + t + 1, 0) + winderRisers(v);

/** Per landing of `v` in climbing order, the risers climbed before a person stands on it: every riser
 *  of the flights up to it, and those drawn across the landings before it. None on a straight stair. */
export function risersBelow(v: RStair): number[] {
  const treads = drawnTreads(v);
  let below = 0;
  return landingRisers(v).map((r, i) => {
    const after = below + treads[i]! + 1;
    below = after + r;
    return after;
  });
}

/** The height of what stands after `after` of a climb's `risers` equal risers, up a storey `rise` high
 *  (mm, unrounded). */
export const landingRise = (after: number, rise: number, risers: number): number => (after * rise) / risers;
