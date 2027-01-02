/**
 * Test a drawing and its imports before the first compile. The gallery hands
 * this to the client alongside libFilesFor, so a static visit only carries the
 * dynamic imports in site-keeps-page.ts.
 */
import { openingReader } from "./site-keeps-page.js";

import { needsOpenings } from "./opening-preflight.js";
export {
  mentionsDeferred,
  mentionsInches,
  mentionsJamb,
  mentionsRoof,
  needsOpenings,
} from "./opening-preflight.js";

/** The common page preflight. A synchronous answer needs no wait. */
export function openingsReady(source: string, files?: Readonly<Record<string, string>>, force = false) {
  if (force || needsOpenings(source, files)) return openingReader();
}
