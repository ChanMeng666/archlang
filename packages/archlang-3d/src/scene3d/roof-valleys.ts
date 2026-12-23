/**
 * The core's `RoofValleys`, spelled here (issue #2149). `BuildOptions.valleys` is public, so the type it names
 * reaches the published declarations, and a core at the peer floor exports no type of that name: a consumer
 * there who does not set `skipLibCheck` could not compile. Only names the floor has are imported.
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
interface Surface {
  kind: "roof" | "ceiling";
  ring: Point[];
  z: number[];
  datum: { z: number; line?: [Point, Point] };
  source: "wall-face" | "edge" | "inner-face" | "flat" | "storey";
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
