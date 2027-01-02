/**
 * Where a catalogue word's piece sits in height, as its flags say (card RM9.1036): the one reading behind
 * `fixtureSizes()` and `describe --facts clearances`.
 * Apart because the playground takes whole files (`src/compile-path.ts`), and no page of it asks.
 */
import { cutPlaneLayer, isClearOfFloor } from "./fixtures-catalog-facts.js";
import { CATALOG } from "./fixtures-catalog.js";

/**
 * `floor`: on the floor. `underlay`: flat on it, with other pieces on top (a rug). `hung`: on the wall at the height
 * the plan is cut at, with room for a low unit under it (a television). `overhead`: above that height (a wall
 * cabinet, an extract hood).
 */
export type FixtureSits = "floor" | "underlay" | "hung" | "overhead";

/** Where a piece of `category` sits; `undefined` for a word the catalogue does not have. */
export function fixtureSits(category: string): FixtureSits | undefined {
  if (!Object.hasOwn(CATALOG, category)) return undefined;
  const layer = cutPlaneLayer(category);
  if (layer !== "body") return layer;
  return isClearOfFloor(category) ? "hung" : "floor";
}
