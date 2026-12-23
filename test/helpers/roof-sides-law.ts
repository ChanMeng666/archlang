/**
 * The rows of the roof-sides byte law (`test/roof-sides-byte-identity.test.ts`), importable without vitest, so
 * its baseline was measured against an older `src/` by this very list: every top-level example (with its folder
 * as the world), then {@link ROOF_SIDES_INLINE_ROWS}.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LawRow } from "./law-digest.js";
import { ROOF_SIDES_INLINE_ROWS } from "../tables/roof-sides-plans.js";

export function roofSidesLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...ROOF_SIDES_INLINE_ROWS];
}
