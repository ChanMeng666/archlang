/**
 * The rows of the roof-edges byte law (`test/roof-edges-byte-identity.test.ts`), importable without
 * vitest, so its baseline was measured against `main`'s `src/` by this very list: every top-level
 * example (an importing one with its folder as the world), then {@link ROOF_EDGES_INLINE_ROWS}.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LawRow } from "./law-digest.js";
import { ROOF_EDGES_INLINE_ROWS } from "../tables/roof-edges-plans.js";

export function roofEdgesLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...ROOF_EDGES_INLINE_ROWS];
}
