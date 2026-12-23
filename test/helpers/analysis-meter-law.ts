/**
 * The analysis-meter byte-identity law's digest (room adjacency and `W_BOUNDARY_NO_WALL` under the
 * step meter): one SHA-256
 * per plan of the whole-surface payload ({@link allStoreysDiagnosticsPayload}: every page's SVG,
 * `describe()`, `lint()`, `compile().diagnostics`), compiled with a World rooted at the plan's own
 * directory. The compiler API is a parameter so the baseline can be taken with this same digest
 * over another tree's `src/` (main's, unpacked by `git archive`), which is how the pinned rows in
 * `test/analysis-meter-byte-identity.test.ts` were taken.
 */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { allStoreysDiagnosticsPayload, type CompilerApi } from "./byte-identity-payload.js";
import { corpusFiles } from "./corpus.js";
import { sha256 } from "./digest.js";
import { worldFor } from "./world.js";

/** Every `.arch` file of the corpus (`docs/testing.md` § 5), repo-relative. */
export function analysisMeterLawFiles(): string[] {
  return corpusFiles();
}

/** Overlapping round rooms (48-gons), the shape whose adjacency is quadratic in rooms and in edges. */
export function overlappingCircles(n: number): string {
  return `plan "A" {\n  units mm\n  for i in 0..${n} { room circle at (i*10,0) radius 3000 }\n}\n`;
}

/** Only the upper storey exhausts adjacency. The gap in level numbers matters for the hint. */
export const upperCircles = `plan "Two" { units mm
  level 0 { room id=lobby at (0,0) size 4000x3000 }
  level 2 { for i in 0..300 { room circle at (i*10,0) radius 3000 } }
}`;

/** Two rows of overlapping rectangles: every room meets the other row along a shared boundary, the
 *  shape whose `W_BOUNDARY_NO_WALL` pairs are quadratic in rooms. */
export function overlappingRows(n: number): string {
  return `plan "A" {\n  units mm\n  for i in 0..${n} { room at (i*10,0) size 3000x1000 }\n  for i in 0..${n} { room at (i*10,1000) size 3000x1000 }\n}\n`;
}

/** The digest of one corpus file. */
export function analysisMeterDigest(api: CompilerApi, file: string): string {
  return sha256(allStoreysDiagnosticsPayload(api, readFileSync(file, "utf8"), { world: worldFor(dirname(file)) }));
}

/** The digest of an inline source (no imports). */
export function analysisMeterSourceDigest(api: CompilerApi, src: string): string {
  return sha256(allStoreysDiagnosticsPayload(api, src));
}
