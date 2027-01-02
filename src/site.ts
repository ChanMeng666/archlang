/**
 * The orientation layer: the `site` block's derived direction NAMES, and the one
 * page→compass conversion every consumer of a facing reads.
 *
 * **What this is not.** There is no sun model here, no sky model, no latitude, no date,
 * no solar-hour count, no shadow, no daylight factor and no irradiance. Not one number
 * in this module is a physical quantity. Everything it derives is a NAME for one of the
 * four compass letters the plan already reports, produced by a total function of two
 * closed vocabularies ({@link import("./ast.js").COMPASS_DIRECTIONS} and
 * {@link import("./ast.js").HEMISPHERES}) — four table lookups and one negation. It is
 * exactly as much of a sun model as a north arrow is a compass: a labelling convention,
 * not a measurement.
 *
 * **The honesty clause, which every surface that emits these names repeats.**
 * `equator_side` / `sunrise_side` / `sunset_side` are a DRAFTING HEURISTIC, not a
 * measured daylight outcome. "Habitable rooms want the equator-facing aspect" is a rule
 * of thumb draughtsmen use; a south window in Reykjavík and one in Singapore are not the
 * same daylight, and this layer will never say they are. The names are spelled `_side`
 * rather than `_sun` precisely so a reader — or a model translating a brief — has to make
 * that step explicitly, in the open, where it can be disagreed with.
 *
 * Pure, synchronous, deterministic, zero-dependency; no trigonometry beyond the single
 * `Math.floor` in {@link northQuarterTurns} (which lives in `src/algebra/d4.ts` with the
 * rest of the four-direction arithmetic, is re-exported by `describe.ts`, and is passed in
 * here as `turns`).
 *
 * `windowFacingPage` probes the window's own wall.
 */

import type { CompassWord, Hemisphere, SiteNode } from "./ast.js";
import type { Point } from "./ast.js";
import type { BBox, RoomBox } from "./analyze.js";
import { pointOnRoomEdge } from "./analyze.js";
import { frontage, openingFacePoint } from "./analyze/frontage.js";
import { onFace, openingSides } from "./analyze/connectors.js";
import type { RWindow } from "./ir.js";
import { normal, segmentDirAt } from "./geometry.js";
import { LETTERS_CW, toCompass as d4ToCompass } from "./algebra/d4.js";
import { actOnLetter, D4_HALF_TURN } from "./algebra/d4-letters.js";
import { pure } from "./pure.js";
import type { SYMBOLIC_FACINGS } from "./symbolic-facing.js";
export { PROPERTY_LAYER, siteBoundaryNodes } from "./site-boundary.js";

/** A TRUE compass facing, the spelling every machine surface uses. */
export type CompassLetter = "N" | "S" | "E" | "W";

/** The four letters in CLOCKWISE order from the top — the index space `toCompass` turns in.
 *  A copy of D4's `LETTERS_CW` (`src/algebra/d4.ts`), so a consumer holding this array
 *  cannot reach the group's own table. */
export const FACINGS: readonly CompassLetter[] = /* @__PURE__ */ pure(() => [...LETTERS_CW]);

/** Source spells a WORD, every machine surface keeps the LETTER. The one mapping, applied
 *  at the IR→facts boundary so nothing downstream ever sees a word. */
export function compassLetter(word: CompassWord): CompassLetter {
  switch (word) {
    case "north":
      return "N";
    case "south":
      return "S";
    case "east":
      return "E";
    case "west":
      return "W";
  }
}

/** The opposite letter — the half-turn's action on a direction, no arithmetic on strings. */
export function oppositeLetter(l: CompassLetter): CompassLetter {
  return actOnLetter(D4_HALF_TURN, l);
}

/** The equator-facing side: `"S"` in the northern hemisphere, `"N"` in the southern. The
 *  only place `hemisphere` is read, and the only thing it decides. */
export function equatorSide(hemisphere: Hemisphere): CompassLetter {
  return hemisphere === "north" ? "S" : "N";
}

/**
 * The names a `site` block licenses, all compass letters. Present on
 * `describe().site` only when the plan declares `site`.
 *
 * `sunrise_side` is `"E"` and `sunset_side` is `"W"` in BOTH hemispheres — the sun rises
 * in the east everywhere, which is why neither reads `hemisphere`. See the module note
 * on what these names do and do not claim.
 */
export interface SiteFacts {
  /** The compass direction the street frontage faces (as declared, as a letter). */
  street: CompassLetter;
  /** The opposite of {@link street} — the garden/rear aspect. */
  back: CompassLetter;
  /** The equator-facing side (`S` northern hemisphere, `N` southern). A drafting
   *  heuristic for "the good aspect", never a measured daylight outcome. */
  equator_side: CompassLetter;
  /** `"E"`, in both hemispheres. */
  sunrise_side: CompassLetter;
  /** `"W"`, in both hemispheres. */
  sunset_side: CompassLetter;
  /** The declared (or defaulted) hemisphere, echoed so a reader can check the derivation. */
  hemisphere: Hemisphere;
  /**
   * The LOT's area in m², 2 dp — the EXACT shoelace of the declared `boundary` ring,
   * never its bounding box. Present only when the plan declares a boundary, so a `site`
   * with only `street`/`hemisphere` describes byte-identically to before.
   */
  lot_area_m2?: number;
  /** The lot's extent, as top-left + size (`w` and `h` to 0.01 mm). A convenience for framing a viewport; every
   *  measurement above comes from the ring itself. */
  lot_bbox?: { x: number; y: number; w: number; h: number };
}

/** The five names, derived in closed form from `street` + `hemisphere`. Total: every
 *  legal input produces every field, so no consumer has to handle a missing name. */
export function deriveSite(site: Pick<SiteNode, "street" | "hemisphere">): SiteFacts {
  const street = compassLetter(site.street);
  return {
    street,
    back: oppositeLetter(street),
    equator_side: equatorSide(site.hemisphere),
    sunrise_side: "E",
    sunset_side: "W",
    hemisphere: site.hemisphere,
  };
}

/**
 * `describe().lot`: the lot facts of a `site` that writes a `boundary` and no `street` (RM-D144).
 * `describe().site` is a {@link SiteFacts}, whose names a site with no `street` cannot give, so it
 * is absent there and the two lot keys it would carry stand on their own, with the same meaning.
 */
export interface SiteLotFacts {
  /** As {@link SiteFacts.lot_area_m2}. */
  lot_area_m2: number;
  /** As {@link SiteFacts.lot_bbox}. */
  lot_bbox: { x: number; y: number; w: number; h: number };
}

export type SymbolicFacing = (typeof SYMBOLIC_FACINGS)[number];

// ---------------------------------------------------------------------------
// page → compass. ONE implementation, shared by describe() and the lint rules.
// ---------------------------------------------------------------------------

/**
 * Turn a PAGE-relative facing into a true COMPASS facing, given the plan's north as
 * clockwise quarter-turns from the page top (`northQuarterTurns`, `src/algebra/d4.ts`).
 *
 * Compass north sits `turns` quarter-turns clockwise of the page's top, so a page
 * direction that is `i` quarter-turns clockwise of the top is `i - turns` quarter-turns
 * clockwise of NORTH. Hence `north right` (turns = 1) makes a page-EAST window face
 * compass `"N"`, and a page-NORTH one face `"W"`.
 */
export function toCompass(pageFacing: CompassLetter, turns: 0 | 1 | 2 | 3): CompassLetter {
  return d4ToCompass(pageFacing, turns);
}

/** At 45 degrees prefer N/S, allowing for rounding on curves. */
function normalFacing(x: number, y: number): CompassLetter {
  return Math.abs(y) >= Math.abs(x) - 1e-6 ? (y < 0 ? "N" : "S") : x < 0 ? "W" : "E";
}

/** The outward direction is opposite the crossing into this room, read across
 *  the opening's own wall: first on a thick wall's face, then along the clear
 *  span. Keep the original probe for a room on neither side or on both,
 *  and for a bay that touches no edge. */
export function openingFacing(
  w: Pick<RWindow, "at" | "width" | "host">,
  room: RoomBox | null,
  planCenter: Point,
  rooms: Map<string, RoomBox>,
  tol: number,
): CompassLetter {
  const p = room && openingFacePoint(w, room, rooms, tol);
  if (p) return normalFacing(w.at.x - p.x, w.at.y - p.y);
  if (room && w.host) {
    const [minus, plus] = frontage(w, rooms, tol).map((side) => [...side.keys()].some((id) => rooms.get(id) === room));
    const n = normal(segmentDirAt(w.host, w.at));
    if (plus !== minus) return plus ? normalFacing(-n.x, -n.y) : normalFacing(n.x, n.y);
  }
  return windowFacingPage(w.at, room && pointOnRoomEdge(w.at, room, tol) ? room : null, w.host, planCenter, rooms, tol);
}

/**
 * The **page-relative** direction a window's wall faces (its outward normal) — `"N"`
 * means "toward the top of the drawing", not (yet) compass north; the caller turns it by
 * the plan's `north` via {@link toCompass}. Pure and deterministic; +y is DOWN.
 *
 * - **With a host room** (the common case): facing is which of the room's four edges the
 *   window point `at` lies closest to — top → `"N"`, bottom → `"S"`, left → `"W"`, right →
 *   `"E"`. A straight host wall leaves only the two edges along it, so a window near a corner
 *   faces the way its own wall does. Ties resolve to the horizontal edge first (`N`/`S`), then
 *   to `N`/`W` — a fixed, documented order so output is stable.
 * - **Without a rectangular host room** — either none was found, or the host is a POLYGON
 *   or CIRCLE room, whose bounding box would answer for an edge the window is not on —
 *   the outward side is found by **probing the window's own wall**: sample past each
 *   face of the host segment with `openingSides` and take the side no room occupies. That
 *   is exact at any wall angle (the probe walks the segment's own tangent, so an `arc`
 *   wall is probed along its true normal, not its chord's) and it is the only rule that
 *   is correct for a COURTYARD, where the plan's centre lies outside the building.
 * - **Tie-break, when the probe cannot decide** — rooms on BOTH sides (an interior window,
 *   whose compass facing is not a meaningful fact anyway) or on NEITHER (a free-standing
 *   wall): fall back to the historical rule — the host segment's orientation for the axis,
 *   and the half of the plan the window sits in relative to `planCenter`. `facing` is a
 *   required field, so it cannot be dropped. This is the ONLY thing `planCenter` is for.
 */
export function windowFacingPage(
  at: Point,
  room: RoomBox | null,
  host: RWindow["host"],
  planCenter: Point,
  rooms: ReadonlyMap<string, RoomBox>,
  tol?: number,
): CompassLetter {
  // A polygon room has no four sides to pick the nearest of, so it falls through to the
  // wall probe, which is exact at any wall angle.
  const roomRect: BBox | null = room && !room.poly ? room : null;
  if (roomRect) {
    const dTop = Math.abs(at.y - roomRect.y);
    const dBottom = Math.abs(at.y - (roomRect.y + roomRect.h));
    const dLeft = Math.abs(at.x - roomRect.x);
    const dRight = Math.abs(at.x - (roomRect.x + roomRect.w));
    // A straight wall fixes the axis. Near a corner the closest edge can be another wall's.
    const level =
      host && !host.arc
        ? Math.abs(host.a.y - host.b.y) <= Math.abs(host.a.x - host.b.x)
        : Math.min(dTop, dBottom) <= Math.min(dLeft, dRight);
    if (level) return dTop <= dBottom ? "N" : "S";
    return dLeft <= dRight ? "W" : "E";
  }
  if (host) {
    const { n, plus, minus } = openingSides(
      host,
      at,
      (p, exact) => {
        for (const b of rooms.values()) if (onFace(p, b, exact)) return true;
        return false;
      },
      false,
      tol,
    );
    if (plus !== minus) {
      const s = plus ? -1 : 1;
      return normalFacing(s * n.x, s * n.y);
    }
  }
  const horizontal = host
    ? Math.abs(host.a.y - host.b.y) <= Math.abs(host.a.x - host.b.x)
    : Math.abs(at.y - planCenter.y) >= Math.abs(at.x - planCenter.x);
  if (horizontal) return at.y <= planCenter.y ? "N" : "S";
  return at.x <= planCenter.x ? "W" : "E";
}

/**
 * The centre of the union of a plan's room rectangles — the only thing the room-less
 * window fallback in {@link windowFacingPage} needs, computed the same way for
 * `describe()` and for lint so the two can never disagree about which way a window looks.
 */
export function planCenterOfRooms(roomRects: Map<string, RoomBox>): Point {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const rect of roomRects.values()) {
    if (rect.x < minX) minX = rect.x;
    if (rect.y < minY) minY = rect.y;
    if (rect.x + rect.w > maxX) maxX = rect.x + rect.w;
    if (rect.y + rect.h > maxY) maxY = rect.y + rect.h;
  }
  return minX === Number.POSITIVE_INFINITY ? { x: 0, y: 0 } : { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}
