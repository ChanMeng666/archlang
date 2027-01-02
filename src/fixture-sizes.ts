/**
 * The fixture catalogue's figures as data (card RM9.1034): for each word `furniture` draws a symbol for, the size it
 * takes when none is written, the limits a written size is held to, the clear floor asked in front of it, and whether it
 * is marked as lying under other pieces or hanging. For a
 * program that places pieces and has to know how large one is before it stands in a plan.
 *
 * Nothing is stated here: each figure is read from where the compiler and `lint` read it (`src/fixtures-catalog.ts`,
 * the default ruleset, `MODEL_RANGE_MM`), and is the one before the plan's `grid` rounds it. Built on call, so a bundle that never calls it carries none of it, and no
 * page of the playground does.
 */
import { canonicalFixture } from "./elements/fixture-families.js";
import { fixtureSits, type FixtureSits } from "./fixture-sits.js";
import { CATALOG_CATEGORIES, defaultFootprint } from "./fixtures-catalog.js";
import { frontNeedMm } from "./lint/clearance-measure.js";
import { DEFAULT_RULESET } from "./lint/ruleset.js";
import { ADULT_BEDS, judgedFootprint } from "./lint/rules/footprint.js";
import { MODEL_RANGE_MM } from "./num-format.js";

/** The figures of one catalogue word. Lengths are millimetres. */
export interface FixtureSize {
  /** The word `furniture` takes. */
  category: string;
  /** The family's first name, when this word is another name for it: both draw one symbol. */
  alias_of?: string;
  /** The size taken when the statement writes none: `along` the piece's back, `depth` out from it.
   *  `null`: the catalogue gives none, so the statement must write `size` (`E_FURN_SIZE`). */
  default_size: { along: number; depth: number } | null;
  /** The clear floor `W_FURN_CLEARANCE` asks in front of the piece under the default ruleset, measured from the edge
   *  opposite its back. `null`: it asks none. */
  front_clear: number | null;
  /** Where the piece sits in height: an `underlay` other pieces stand on, `hung` on the wall at the height the plan is
   *  cut at, `overhead`, above it, or `floor`: not marked as off the floor, and judged as if it stood there (so a wall-hung
   *  `urinal` reads `floor` too). It tells which pieces may share a place
   *  (`W_FURNITURE_OVERLAP`), and gives no height in mm. */
  sits: FixtureSits;
  /** The side that is the longer one in every model. `W_FOOTPRINT_TRANSPOSED` warns when a size makes the other side
   *  the longer by 5 to 4 or more. Absent when the family is sold in both shapes, or is not judged. */
  long_side?: "along" | "depth";
  /** The smallest size `lint` takes without a warning (`W_BED_UNDERSIZED`), whichever way the piece is turned.
   *  Absent when no check sets one. */
  smallest?: { length: number; width: number };
}

/** {@link fixtureSizes}: the catalogue's figures, and the limits every size is held to. */
export interface FixtureSizes {
  units: "mm";
  /** A written side is more than `over` (`E_FURN_SIZE`) and at most `up_to` (`E_OUT_OF_RANGE`), whatever the word,
   *  once the plan's `grid` has rounded it: on `grid 50` a written 20 becomes 0 and is refused. */
  size_limits: { over: number; up_to: number };
  /** One row a word, aliases included, in the order of `buildManifest().fixtureCategories`' catalogue. */
  fixtures: FixtureSize[];
}

/**
 * The size, limits and front clearance of every catalogue word, in millimetres. Each call returns new objects.
 *
 * @example
 * const wardrobe = fixtureSizes().fixtures.find((f) => f.category === "wardrobe");
 * wardrobe.default_size; // { along: 1800, depth: 600 }
 */
export function fixtureSizes(): FixtureSizes {
  const { bedMinLengthMm: length, bedMinWidthMm: width } = DEFAULT_RULESET;
  return {
    units: "mm",
    size_limits: { over: 0, up_to: MODEL_RANGE_MM },
    fixtures: CATALOG_CATEGORIES.map((category) => {
      const family = canonicalFixture(category);
      const size = defaultFootprint(category);
      const judged = judgedFootprint(category);
      const front = frontNeedMm(DEFAULT_RULESET, category);
      return {
        category,
        ...(family !== undefined && family !== category ? { alias_of: family } : {}),
        default_size: size && { along: size.along, depth: size.depth },
        front_clear: front > 0 ? front : null,
        sits: fixtureSits(category)!,
        ...(judged ? { long_side: judged.along > judged.depth ? ("along" as const) : ("depth" as const) } : {}),
        ...(ADULT_BEDS.has(category) && length !== null && width !== null ? { smallest: { length, width } } : {}),
      };
    }),
  };
}
