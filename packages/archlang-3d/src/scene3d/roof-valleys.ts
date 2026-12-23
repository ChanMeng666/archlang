/**
 * The core's `RoofValleys` and the type of its `dormeredSurfaces`, spelled here. `BuildOptions.valleys` and
 * `BuildOptions.dormered` are public, so the types they name reach the published declarations, and a core at the
 * peer floor exports no type of those names, nor an `RRoof` with `surfaces`: a consumer there who does not
 * set `skipLibCheck` could not compile. Only names the floor has are imported.
 * `test/contract.test.ts` holds the two spellings equal, and `e2e/pack.e2e.ts` holds every core name in the
 * built declarations to the floor's exports.
 */
import type { Point, RRoof } from "@chanmeng666/archlang";

/** A line between a wing's surface and the main roof's: the core's `RoofSeam`. */
interface Seam {
  line: [Point, Point];
  wing: [number, number];
  main: [number, number];
  rise: [number, number];
}

/** One planar patch of a declared roof: the core's `RRoofSurface`. */
export interface Surface {
  kind: "roof" | "ceiling";
  ring: Point[];
  z: number[];
  datum: { z: number; line?: [Point, Point] };
  source: "wall-face" | "edge" | "inner-face" | "flat" | "storey";
  ridge?: [Point, Point];
}

/** What the core's `roofValleys` found on one storey. */
export interface RoofValleys {
  meetings: {
    main: RRoof;
    wing: RRoof;
    walls: [Point, Point][];
    valleys: Seam[];
    cheeks: Seam[];
    lining?: { valleys: Seam[]; cheeks: Seam[] };
  }[];
  /** Every surface of each roof in a meeting, as the meetings leave it. */
  surfaces: Map<RRoof, Surface[]>;
  budget?: true;
}

/** The core's `dormeredSurfaces`: `surfaces` (left out: the declared ones) as the roof's wall dormers leave them. */
export type Dormered = (r: RRoof, surfaces?: readonly Surface[]) => Surface[] | undefined;
