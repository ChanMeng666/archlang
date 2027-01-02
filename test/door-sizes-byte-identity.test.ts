/**
 * A door's `leaf <mm>` and `clear opening <mm>`: the byte-identity law. A plan that writes neither renders, describes,
 * lints and diagnoses exactly as before the two clauses existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics}, measured against `src/` at `eca7b7aa6` (`main` without the
 * clauses, extracted by `git archive`) by this very digest body: plans with hinged, double and paired doors, then
 * `test/tables/door-leaf-plans.ts`, whose programs use the clauses' words as names of their own.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { DOOR_LEAF_NAMES } from "./tables/door-leaf-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/accessible.arch",
  "examples/clinic.arch",
  "examples/studio.arch",
  "examples/two-bed.arch",
  ["component leaf called after a door", "c183264bda9325414ed069bb7dbd24ee5515ae76c10c8591549340a460e65247"],
  ["component leaf called on the door's own line", "c183264bda9325414ed069bb7dbd24ee5515ae76c10c8591549340a460e65247"],
  ["component clear called on the door's own line", "c183264bda9325414ed069bb7dbd24ee5515ae76c10c8591549340a460e65247"],
  ["binding leaf set after a door", "b97cb39f491ee5a2f3241d84c26b7b87eaf7625034abb18499c335da54eecf39"],
  [
    "bindings leaf and clear read by a door's clauses",
    "9eb7a47193e03a9df06286d8cb76b274a2a2c03913fc472587abd075e19977fe",
  ],
  [
    "component leaf called after a door in a one-line loop",
    "8665ef421ca8fc42432f57dae865a394a066a07cc4f6f225f6ee5fbada43b0a3",
  ],
  ["an opening after a door on one line", "96d5d1c33c2d2305e8b89cf3326bcf693538ff5b49d0898bad3d132f6692db7b"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fa6c4a55).
  ["ids leaf and clear", "a96d8acea3f0b01ce6ce74fc36fb63a0bd5170341392fa23cfb00d07760468cd"],
]);

suite("a door's `leaf` and `clear opening`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const inline = DOOR_LEAF_NAMES[row];
      const file = join(ROOT, row);
      const src = inline ?? readFileSync(file, "utf8");
      expect(src).not.toMatch(/\bleaf\s+\d|\bclear\s+opening\b/);
      const world = inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {};
      expect(allStoreysDigestWithDiagnostics(API, src, world)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row, and each compiles without an error", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    for (const [name, src] of Object.entries(DOOR_LEAF_NAMES)) {
      expect(rows.has(name), name).toBe(true);
      expect(compile(src).errors, name).toEqual([]);
    }
  });
});
