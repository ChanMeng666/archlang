/**
 * The `reroll()` byte-identity law's digest (AF25): one SHA-256 per example of the JSON of what
 * `reroll()` offers it, compiled with a World rooted at the example's own directory so its
 * `import`s resolve. The reroll function is a parameter so a baseline can be taken with this same
 * digest over another tree's `src/reroll.ts` (main's, unpacked by `git archive`), which is how the
 * pinned rows in `test/reroll-budget.test.ts` were taken.
 */

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { World } from "../../src/world.js";
import { corpusFiles } from "./corpus.js";
import { sha256 } from "./digest.js";
import { worldFor } from "./world.js";

/** A `reroll`-shaped function: source and a World in, suggestions out. */
export type RerollFn = (source: string, opts: { world: World }) => unknown;

/** Every `.arch` file under `examples/` (`lib` and `showcase` included), repo-relative. */
export function rerollLawFiles(): string[] {
  return corpusFiles({ dirs: ["examples"] });
}

/** The digest of `reroll`'s suggestions for one example file. */
export function rerollDigest(reroll: RerollFn, file: string): string {
  const source = readFileSync(file, "utf8");
  return sha256(JSON.stringify(reroll(source, { world: worldFor(dirname(file)) })));
}
