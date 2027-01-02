/**
 * The digest `test/finish-furnish.test.ts` pins the corpus's `finish` output with — kept out of
 * the test file so a baseline is taken with the very function the test runs (a script can import
 * this module; importing a test file would run its suite).
 *
 * What it covers: the finished `source`, every `changes[]` entry, and every `unresolved` note
 * EXCEPT the partly-furnished ones and the ones on a room outside the furnish table (the first
 * are pinned word for word beside it, the second are held by the `named` law in
 * `test/finish-furnish.test.ts`), for a `--only furnish` run and for a full run. A move in a row
 * means the stage now writes something else, or reports differently a room it could have furnished.
 */

import { sha256 } from "./digest.js";
import { finish } from "../../src/index.js";
import type { World } from "../../src/world.js";

/**
 * What a partly-furnished note says the room lacks, or null for any other note: the pieces `finish` requires,
 * then `lint: ` and the ones only `W_ROOM_MISSING_DEFINING` warns of (RM9.933). Either half can be alone.
 */
export function partlyLacks(reason: string): string | null {
  const own = /holds furniture but not every piece its use requires — (.*?) missing/.exec(reason);
  const linted = /`lint` also warns \(`W_ROOM_MISSING_DEFINING`\) — (.*?) missing/.exec(reason);
  const parts = [...(own ? [own[1]!] : []), ...(linted ? [`lint: ${linted[1]!}`] : [])];
  return parts.length > 0 ? parts.join(" + ") : null;
}

export function finishDigest(src: string, world: World): string {
  const runs = [finish(src, { world, only: "furnish" }), finish(src, { world })].map((r) => ({
    source: r.source,
    changed: r.changed,
    changes: r.changes,
    unresolved: r.unresolved.filter((u) => partlyLacks(u.reason) === null && u.scope === undefined),
  }));
  return sha256(JSON.stringify(runs));
}
