/**
 * The rows of the wall-dormer byte law (`test/roof-dormer-byte-identity.test.ts`), importable without vitest, so
 * its baseline was measured against an older `src/` by this very list: every top-level example (with its folder
 * as the world), then {@link ROOF_DORMER_INLINE_ROWS}.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LawRow } from "./law-digest.js";
import { ROOF_DORMER_INLINE_ROWS } from "../tables/roof-dormer-plans.js";

export function roofDormerLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...ROOF_DORMER_INLINE_ROWS];
}
