/**
 * `outdoor … steps` (card RM9.432, design `docs/plans/product-roadmap/design/entrance-steps.md`): the
 * byte-identity law. A plan that writes no `steps` clause renders, describes, lints and diagnoses exactly as
 * before the clause existed.
 *
 * The digests are {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), measured against `src/` at `dfb2a8d` (`main` without the clause) by this very digest
 * body and these very rows: every plan under `examples/` and `test/fixtures/` that draws an `outdoor`, then
 * `test/tables/outdoor-steps-plans.ts`, whose programs use the clause's four words as names of their own.
 *
 * One thing moves on purpose: where an `outdoor` line is followed by a syntax error on that line, the parser's
 * `expected` list now offers `steps`, as it offers `label` and `rail`. No row here holds such an error.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { OUTDOOR_STEPS_INLINE } from "./tables/outdoor-steps-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = WHOLE.digestFirst([
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/garden-house.arch",
  "examples/hillside-villa.arch",
  "examples/showcase/cafe-bakery.arch",
  "examples/showcase/city-apartment.arch",
  "examples/showcase/courtyard-home.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  "examples/showcase/kit-of-parts.arch",
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "test/fixtures/sheet-text/sheet-text.arch",
  // RM1.5b: a printed negative half rounds away from zero (was 761ee952)
  ["every surface form", "ef534a94db734cd86cf9a22ff9fcde8059ccb61731f44c13d53304c2ebab07be"],
  ["component steps after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding steps after a surface", "9a1739328b676cb1e05760fd5db376fd5b31283cab892c166fd10aad01795515"],
  ["an id steps", "96b2956a17ef8be41bcd0a2b0171ebfe08f35cfe35ec754b026b4a6576309f31"],
  // AF12b (was 530bba57, now e1aa78eb): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["a slip near steps on a room", "e1aa78eb7e8a1d08d12e2f5acf329a8ee83c198654c51c18ff48fe76bdc98850"],
  ["component risers after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding risers after a surface", "dcf61265d562d14b64844049bae667aacef530972ee28ca465dfaa607a77e324"],
  ["an id risers", "ca50064110d8c62f6e5526fdbca06cbf6db4b5233a75f1349e8adfd895c20364"],
  // AF12b (was 6500922e, now 426b5fe4): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["a slip near risers on a room", "426b5fe4d7031aa6d8ee834f6b54cbeaf10bc01674c0f776c27040d5bc8a492c"],
  ["component going after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding going after a surface", "b50000a0222e7dbc9e40077bb6752da5e62682ec89d898fd0fcaadcdd689107b"],
  ["an id going", "5a852cf3b8bec80745fd084d656f35f689e5bfef622ee02199e2e4c79cd20c00"],
  // AF12b (was a9edd688, now a0b5d395): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["a slip near going on a room", "a0b5d39537782f5543d05db9dbc0ed05cc6f12fd0b620d2b2f1cd7dd0fa4976a"],
  ["component drop after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding drop after a surface", "f7c31f87d624592445e7caeaa3f22ce57cf6599a6974e31e3e3c1bf655e2bb73"],
  ["an id drop", "22225390a81436a68a1d5492555b87de4a088f476db82899858c243b6f58c020"],
  // AF12b (was 96fd87a5, now e3a3976f): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["a slip near drop on a room", "e3a3976ff8564c3d68797b30aefa55965c5ad7529c05953d582b5157ba9466ff"],
  // AF12b (was 9a3ad42a, now 943f718f): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["a malformed room line", "943f718f073bd68f01797c85e1804d07a37c614e66aea2d63b697cdcc73ad57f"],
]);

suite("`outdoor … steps`: the byte-identity law", () => {
  it.each([
    ["a slip near steps on a room", "530bba5779e5ab0410285c57f545ba1474614aa91dca94ef75c3d9889761c3bd"],
    ["a slip near risers on a room", "6500922ee3b49b45af75a84daa93d02ed1eabf3f13497a880bc780302dd88381"],
    ["a slip near going on a room", "a9edd688f325706af1cd8d28fa10f48051b19f3839a05f1e3c1ce5b9b70b7342"],
    ["a slip near drop on a room", "96fd87a5e361790e81828f1f64b8bf8e481edaeea4999b96b660d383e5219c7f"],
    ["a malformed room line", "9a3ad42ab6d351933e1b0d2ec5bfb14b6e8bc70479419cd1e06fd0ae0d009a87"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    expect(allStoreysDigestWithDiagnostics(withoutExpect(API), OUTDOOR_STEPS_INLINE[name]!)).toBe(was);
  });

  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const inline = OUTDOOR_STEPS_INLINE[row];
      const file = join(ROOT, row);
      const src = inline ?? readFileSync(file, "utf8");
      expect(/^\s*outdoor\b[^\n]*\ssteps\s/m.test(src)).toBe(false);
      const world = inline === undefined ? { world: makeNodeWorld(dirname(file)) } : {};
      expect(allStoreysDigestWithDiagnostics(API, src, world)).toBe(digest);
    },
    30_000,
  );

  it("pins every inline row", () => {
    const rows = new Set(BASELINE.map(([, row]) => row));
    expect(Object.keys(OUTDOOR_STEPS_INLINE).filter((k) => !rows.has(k))).toEqual([]);
  });
});
