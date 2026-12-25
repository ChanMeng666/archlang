/**
 * The rows of the `clear <W>x<D>` byte law (`test/room-clear-byte-identity.test.ts`), importable
 * without vitest, so its baseline was measured against an older `src/` by this very list: every
 * top-level example (an importing one with its folder as the world), then
 * {@link ROOM_CLEAR_INLINE_ROWS}.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { LawRow } from "./law-digest.js";
import { ROOM_CLEAR_INLINE_ROWS } from "../tables/room-clear-plans.js";

export function roomClearLawRows(root: string): LawRow[] {
  const dir = join(root, "examples");
  const examples = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f) => ({ name: `examples/${f}`, src: readFileSync(join(dir, f), "utf8"), dir }));
  return [...examples, ...ROOM_CLEAR_INLINE_ROWS];
}
