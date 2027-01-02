/**
 * What the checks and the furnisher ask of the fixture catalogue.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { CATALOG, CATALOG_CATEGORIES } from "./fixtures-catalog.js";
import type { FixtureZone, CutPlaneLayer } from "./fixtures-catalog.js";
import { isUnderlay } from "./fixtures-catalog.js";
import type { RectEdge } from "./fixture-orientation.js";
import { backEdgeForRotate } from "./fixture-orientation.js";

/** The categories that satisfy `zone` for W_ROOM_NO_FIXTURE — derived from the
 *  catalog so the lint rule and this data can never drift apart. */
export function zoneFixtureCategories(zone: FixtureZone): ReadonlySet<string> {
  return new Set(CATALOG_CATEGORIES.filter((c) => CATALOG[c]!.zones?.includes(zone)));
}

/** Does this fixture category conventionally need a wall behind it? */
export function requiresWall(category: string): boolean {
  return CATALOG[category]?.requiresWall ?? false;
}

/** Must this piece's back be on a wall whenever it touches one: a services fixture
 *  (`FixtureSpec.requiresWall`) or a wall-mounted one (`FixtureSpec.wallMounted`)? */
export function backsOntoWall(category: string): boolean {
  const spec = CATALOG[category];
  return spec?.requiresWall === true || spec?.wallMounted === true;
}

/** Are people served at the side this category's symbol draws as its back (`FixtureSpec.servedAtBack`)? */
export function servedAtBack(category: string): boolean {
  return CATALOG[category]?.servedAtBack === true;
}

/** The footprint edge that belongs at a wall, at quarter-turn `rotate`: the drawn back, or the drawn
 *  front of a piece people are served at the back of ({@link servedAtBack}). */
export function wallSideOf(category: string, rotate: number | undefined): RectEdge {
  return backEdgeForRotate((rotate ?? 0) + (servedAtBack(category) ? 180 : 0));
}

/** The frontal activity clearance (mm) for a fixture category, or 0 if none. */
export function frontClearanceMm(category: string): number {
  return CATALOG[category]?.clearanceMm ?? 0;
}

/**
 * Which side of the drawing's cut plane a category occupies: `underlay` below it (a rug, lying
 * on the floor and stood on), `overhead` above it (a wall cabinet, a hood, a mirror), and
 * `body` — everything else — at it, where a person and the furniture they move round both are.
 *
 * **Two pieces can only collide when they share a layer.** That is the first half of
 * `W_FURNITURE_OVERLAP`'s exemption ({@link collidesInPlan}; the second is a piece hung clear of
 * the floor over a low unit, within the `body` layer), and stating it as one three-valued function rather than as
 * two flag comparisons is deliberate: the pairwise test then reads as the physical claim it is,
 * and adding a fourth layer later cannot leave one rule comparing two flags and another three.
 * It also keeps the two exemptions honest in the case neither flag's own doc covers — a rug and
 * a wall cabinet over it do not collide either, and nothing had to be written for that.
 */
export function cutPlaneLayer(category: string): CutPlaneLayer {
  const spec = CATALOG[category];
  if (spec?.underlay === true) return "underlay";
  if (spec?.overhead === true) return "overhead";
  return "body";
}

/** Is this category a tall unit (`FixtureSpec.tall`): full-height storage or a fridge? */
export function isTallUnit(category: string): boolean {
  return CATALOG[category]?.tall === true;
}

/** Does this category hang clear of the floor at the cut plane (`FixtureSpec.clearOfFloor`)? */
export function isClearOfFloor(category: string): boolean {
  return CATALOG[category]?.clearOfFloor === true;
}

/** Is this category low enough to stand under a wall-hung TV (`FixtureSpec.low`)? */
export function isLowUnit(category: string): boolean {
  return CATALOG[category]?.low === true;
}

/**
 * Does a piece of category `under` already draw a piece of category `hung` standing on it
 * (`FixtureSpec.carries`), so a `hung` piece over it draws a second? Returns the word for the
 * same `under` piece drawn without it (a `tv_unit` draws a `tv`; a `sideboard` does not), else null.
 */
export function drawsAlready(under: string, hung: string): string | null {
  const c = CATALOG[under]?.carries;
  return c !== undefined && c.family === hung ? c.without : null;
}

/**
 * Can two pieces whose footprints overlap in plan collide? The one predicate behind
 * `W_FURNITURE_OVERLAP` and every overlap `repair` reads (its conflict census, its mover and its
 * tie-break), so the two never disagree.
 *
 * Not when they are on different sides of the cut plane ({@link cutPlaneLayer}: a sofa on a rug,
 * a hood over a hob). Not when exactly one of them hangs clear of the floor
 * (`FixtureSpec.clearOfFloor`: a wall-hung TV) and the other is a `FixtureSpec.low`
 * unit under it (a sideboard). Every other overlapping pair collides: two rugs, two wall cabinets
 * and two TVs, and a TV over anything not `low` (a fireplace, a wardrobe, a `tv_unit`).
 */
export function collidesInPlan(a: string, b: string): boolean {
  if (cutPlaneLayer(a) !== cutPlaneLayer(b)) return false;
  const hungA = isClearOfFloor(a);
  if (hungA === isClearOfFloor(b)) return true;
  return !isLowUnit(hungA ? b : a);
}

/**
 * Is this category **overhead** — a piece hanging above the horizontal plane the drawing is
 * cut at, whose rectangle is a projection rather than a floor obstruction (see
 * {@link FixtureSpec.overhead})?
 *
 * Exported for the same reason {@link isUnderlay} is — a test asserts the catalogue directly —
 * but no lint rule calls it: the one rule this flag changes reads `cutPlaneLayer`, so
 * "which side of the cut plane is this on?" is asked in exactly one place.
 */
export function isOverhead(category: string): boolean {
  return CATALOG[category]?.overhead === true;
}
