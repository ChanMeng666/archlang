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
  ["component lift called after a garage door", "7f2ee1f97c3925527eab009026badaa90bd0b64002bae2baf136f2399113e997"],
  ["component lift called on the door's own line", "e2e61a1ea648a769060f004626a852b351f2da96cec0f6737f35a1a1f865bce6"],
  ["component lift called after a hinged door", "23c9a1f4b4f3a8b94aba276a7807b2aba3c5091e355148f97e2ac91cd6a7a2da"],
  ["component lift placed", "fd8618bb0b8352d0b9dc504ce033a3ff1f94c322405a510d11b4f18deb142c4d"],
  ["binding lift set after a garage door", "6645d6f3f90640f0e62e28889d3bb131f737b189a4fd6fd966ddfd2ddee2e882"],
  ["binding lift read by a door's clauses", "df199d28512267c9f365ff841bdcd0575b7ace8f2887d061e6a91047ad6b579a"],
  [
    "component lift called after a garage door in a one-line loop",
    "e24b5781b48cae747e3d22a1ea4011221717b6e2423917e4a751bfa3ed670e91",
  ],
  [
    "component lift called after a hinged door in a one-line if",
    "619f63611209eb80f5d17f98c3849a3371ef4eb0daf1f30e6335235ae5fc1a92",
  ],
  ["ids lift, standard, high and vertical", "10a6a83cf8165a00b90c931db34fe339d698c83bef24973c16fbcc978e47ab86"],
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
