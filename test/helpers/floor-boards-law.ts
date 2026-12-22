/**
 * The rows of the `floor boards` byte law (`test/floor-boards-byte-identity.test.ts`), importable
 * without vitest, so its baseline was measured against an older `src/` by this very list: every
 * top-level example (an importing one with its folder as the world), then
 * {@link FLOOR_BOARDS_INLINE_ROWS}.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LawRow } from "./law-digest.js";
import { FLOOR_BOARDS_INLINE_ROWS } from "../tables/floor-boards-plans.js";

export function floorBoardsLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...FLOOR_BOARDS_INLINE_ROWS];
}
