/**
 * `door garage … lift` (card RM9.340, design `docs/plans/product-roadmap/design/sectional-door-lift.md`): the
 * byte-identity law. A plan that writes no `lift` clause renders, describes, lints and diagnoses exactly as
 * before the clause existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics}, measured against `src/` at `995090aa` (`main` without the
 * clause, extracted by `git archive`) by this very digest body and these very rows: the plans under `examples/` and
 * `test/fixtures/` that draw a `garage` door (of `drafting-sheets`, the source, the variant with walls and styles of its
 * own, and one of the seven that change its theme alone), two with no garage door, then `test/tables/door-lift-plans.ts`,
 * whose programs use the clause's words as names of their own.
 *
 * One thing moves on purpose: where a `garage` door's line is followed by a syntax error on that line, the parser's
 * `expected` list now offers `lift`. No row here holds such an error.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { DOOR_LIFT_NAMES } from "./tables/door-lift-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/courtyard-family.arch",
  "examples/garden-house.arch",
  "examples/hillside-villa.arch",
  "examples/studio.arch",
  "examples/two-bed.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 7f2ee1f9).
  ["component lift called after a garage door", "9e5822b44d32bef69f6a62985e2c21e739abb5eb19ce5bc5a9aea1a0f9a45a99"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e2e61a1e).
  ["component lift called on the door's own line", "f5b7c6bb7a2d47d0aa1b1d2cf6a31bc165b8828234b734b8c5279dd71ac36ccd"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 23c9a1f4).
  ["component lift called after a hinged door", "679507767bfbe953e633dcf852116e9ec623196319b471a4aa3a7a33c410d2ce"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was fd8618bb).
  ["component lift placed", "c64f236fbdf0934cdb452e1b13c6f1fe2f6ea2f17fc002d1be3dc8a713547565"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6645d6f3).
  ["binding lift set after a garage door", "f38d031fcc28e9f247fb2779c4092806edaae181ed48327a08924990e05e28ce"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was df199d28).
  ["binding lift read by a door's clauses", "bef9324947d0679c244798092bed51c674d043b657df511d414482282b2332b3"],
  [
    "component lift called after a garage door in a one-line loop",
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e24b5781).
    "08b4e99423ba7f0b7e2d932d5ef8cc42e77aa57365765ecc882dcf4fc7a765e8",
  ],
  [
    "component lift called after a hinged door in a one-line if",
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 619f6361).
    "b3e9cd03bfd1a6e1faecc4dfe80d09e79968abf957f181dadf3d125fca43a6d3",
  ],
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 10a6a83c).
  ["ids lift, standard, high and vertical", "dc3b2da8654ed57c149e45b73da73ef6d1cdf39988af95a087670a9122e7d753"],
]);

suite("`door garage … lift`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const inline = DOOR_LIFT_NAMES[row];
      const file = join(ROOT, row);
      const src = inline ?? readFileSync(file, "utf8");
      expect(src).not.toMatch(/\blift\s+(standard|high|vertical)\b/);
      const world = inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {};
      expect(allStoreysDigestWithDiagnostics(API, src, world)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    expect(Object.keys(DOOR_LIFT_NAMES).filter((k) => !rows.has(k))).toEqual([]);
  });

  it("every program that names something `lift` compiles without an error", () => {
    for (const [name, src] of Object.entries(DOOR_LIFT_NAMES)) expect(compile(src).errors, name).toEqual([]);
  });
});
