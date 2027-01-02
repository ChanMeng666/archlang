/**
 * What the checks ask of a fixture family's drawing.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import type { Rect, SeatMark } from "./glyph-lib.js";
import { chairSeat } from "./chair-seat.js";
import { islandFitting, islandHobPlate, barStools } from "./glyphs-kitchen.js";
import { diningChairs } from "./glyphs-living.js";
import { meetingChairs, receptionChair, workstationChairs } from "./glyphs-misc.js";
import { FAMILY_OF, FIXTURE_FAMILIES, FIXTURE_FAMILY_MATERIALS } from "./fixtures-glyphs.js";
import type { CanonicalFamily, FamilyMaterials } from "./fixtures-glyphs.js";
import type { RFurniture } from "../ir.js";
import { symbolCabinet } from "./seating.js";

/** The canonical name of `category`'s family, or `undefined` if it is not catalogued. */
export function canonicalFixture(category: string): string | undefined {
  return FAMILY_OF.get(category);
}

/** The materials of `category`'s family (an alias resolves through its family), or `undefined`
 *  for a word that is not catalogued. */
export function familyMaterials(category: string): FamilyMaterials | undefined {
  const family = FAMILY_OF.get(category);
  return family === undefined ? undefined : FIXTURE_FAMILY_MATERIALS[family];
}

/**
 * The frame a piece's symbol is drawn in (`furniture.render`): `size`, its sides swapped under a
 * quarter-turn, before the turn is applied. A `place` turn or mirror carries it unchanged.
 */
export function symbolFrame(f: { size: { w: number; h: number }; rotate?: number }): { w: number; h: number } {
  const deg = f.rotate ?? 0;
  return deg === 90 || deg === 270 ? { w: f.size.h, h: f.size.w } : { w: f.size.w, h: f.size.h };
}

/**
 * The catalogue families whose fitting a family's symbol draws into itself, at a footprint of
 * `frame` ({@link symbolFrame}). An `island` draws a sink or a hob by its aspect, on the predicate
 * the drawing reads ({@link islandFitting}), and none where the `cabinet` of a seated one is too small, so `W_ROOM_MISSING_DEFINING` credits that one.
 */
const DRAWN_FITTINGS: Partial<Record<CanonicalFamily, (r: Rect, cabinet?: Rect) => readonly string[]>> = {
  island: (r, cabinet) => {
    const drawn = islandFitting(r, cabinet);
    return drawn ? [drawn] : [];
  },
};

/** The fittings {@link DRAWN_FITTINGS} says `category`'s symbol draws at `frame`; none for any other. */
export function drawnFittings(
  category: string,
  frame: { w: number; h: number },
  seating?: RFurniture["_seating"],
): readonly string[] {
  const r = { x: 0, y: 0, ...frame };
  const family = FAMILY_OF.get(category);
  return family === undefined ? [] : (DRAWN_FITTINGS[family]?.(r, seating && symbolCabinet(seating, r)) ?? []);
}

/**
 * The hob plate a family's symbol draws into itself inside footprint `r` (its drawn frame): an
 * `island`'s, by the function its drawer draws it by ({@link islandHobPlate}), `null` for a compact
 * island and for every other family. The kitchen rules read it as that piece's cooking surface (the
 * lint never runs a drawer: the `islandFitting` pattern).
 */
const HOB_PLATES: Partial<Record<CanonicalFamily, (r: Rect, cabinet?: Rect) => Rect | null>> = {
  island: islandHobPlate,
};

/** The hob plate {@link HOB_PLATES} says `category`'s symbol draws inside `r`, on `cabinet` if it is seated; none for any other. */
export function familyHobPlate(category: string, r: Rect, cabinet?: Rect): Rect | null {
  const family = FAMILY_OF.get(category);
  return family === undefined ? null : (HOB_PLATES[family]?.(r, cabinet) ?? null);
}

/**
 * The seat layout of each family whose symbol draws its own seats: the pure geometry function its
 * drawer places its chairs or stools by (`diningChairs`, `meetingChairs`, `workstationChairs`,
 * `receptionChair`, `barStools`), read here as {@link SeatMark}s. The drawer and the lint read the
 * one layout, and the lint never runs a drawer (the `islandFitting` pattern).
 */
const SEAT_LAYOUTS: Partial<Record<CanonicalFamily, (r: Rect) => readonly SeatMark[]>> = {
  dining_table: (r) => diningChairs(r).map(chairSeat),
  meeting_table: (r) => meetingChairs(r).map(chairSeat),
  workstation: (r) => workstationChairs(r).map(chairSeat),
  reception_desk: (r) => [chairSeat(receptionChair(r))],
  // A stool is sat at facing the top, its sitter's back to the front.
  bar_counter: (r) =>
    barStools(r).map((st) => ({
      rect: { x: st.c.x - st.r, y: st.c.y - st.r, w: 2 * st.r, h: 2 * st.r },
      back: "bottom",
    })),
};

/** The families whose symbol draws its own seats ({@link SEAT_LAYOUTS}), in the legend's order. */
export const seatDrawingFamilies = (): string[] => CANONICAL_FIXTURES.filter((f) => f in SEAT_LAYOUTS);

/**
 * The seats `category`'s symbol draws as part of itself inside footprint `r` (its drawn frame), from
 * its family's layout ({@link SEAT_LAYOUTS}); none for a symbol that draws none and for an
 * uncatalogued word.
 */
export function familySeats(category: string, r: Rect): readonly SeatMark[] {
  const family = FAMILY_OF.get(category);
  return family === undefined ? [] : (SEAT_LAYOUTS[family]?.(r) ?? []);
}

/**
 * The materials a fixture family can be made of: the closed vocabulary the `rendered` theme tints
 * by (`Theme.materialTints`) and `packages/archlang-3d` shades by. It is that package's material
 * slots (`MATERIAL_SLOTS` in `packages/archlang-3d/src/materials.ts`) without `body`, its untagged
 * default, so a family's material names the same thing in 2D and 3D (visual-assets V-D2);
 * `test/material-vocabulary.test.ts` holds the two lists equal.
 */
export const FIXTURE_MATERIALS = [
  "wood",
  "wood_dark",
  "fabric",
  "cushion",
  "linen",
  "wool",
  "ceramic",
  "stone",
  "metal",
  "glass",
  "appliance",
  "screen",
  "paint",
  "rubber",
  "foliage",
  "bark",
  "soil",
  "water",
] as const;

/**
 * One name per family — the word to print when a document has to NAME the vocabulary rather
 * than accept it. Derived from {@link FIXTURE_FAMILIES}, never retyped: a hand-typed list
 * inside a generator is invisible to `check:drift`, which reproduces its own output, right
 * or wrong.
 */
export const CANONICAL_FIXTURES: readonly string[] = /* @__PURE__ */ FIXTURE_FAMILIES.map((f) => f[0]);
