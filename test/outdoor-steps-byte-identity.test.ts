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
  // #2693: a malformed room line now offers `floor_offset` in `E_PARSE.expected` (was e1aa78eb).
  ["a slip near steps on a room", "6da6b3961592712584b9514d5aa4f1fc7a7333f23c3ccb72848d06e29e0d013d"],
  ["component risers after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding risers after a surface", "dcf61265d562d14b64844049bae667aacef530972ee28ca465dfaa607a77e324"],
  ["an id risers", "ca50064110d8c62f6e5526fdbca06cbf6db4b5233a75f1349e8adfd895c20364"],
  // AF12b (was 6500922e, now 426b5fe4): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  // #2693: a malformed room line now offers `floor_offset` in `E_PARSE.expected` (was 426b5fe4).
  ["a slip near risers on a room", "1d7ab66bf96ed3598e579a2e5b0d27ac02d46197493f2cc00929d4ab29598af4"],
  ["component going after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding going after a surface", "b50000a0222e7dbc9e40077bb6752da5e62682ec89d898fd0fcaadcdd689107b"],
  ["an id going", "5a852cf3b8bec80745fd084d656f35f689e5bfef622ee02199e2e4c79cd20c00"],
  // AF12b (was a9edd688, now a0b5d395): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  // #2693: a malformed room line now offers `floor_offset` in `E_PARSE.expected` (was a0b5d395).
  ["a slip near going on a room", "187412be218af40aeda2b1527714099ac5396419bc06dc1696fc988e713052e6"],
  ["component drop after a surface", "0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d"],
  ["binding drop after a surface", "f7c31f87d624592445e7caeaa3f22ce57cf6599a6974e31e3e3c1bf655e2bb73"],
  ["an id drop", "22225390a81436a68a1d5492555b87de4a088f476db82899858c243b6f58c020"],
  // AF12b (was 96fd87a5, now e3a3976f): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  // #2693: a malformed room line now offers `floor_offset` in `E_PARSE.expected` (was e3a3976f).
  ["a slip near drop on a room", "60a27a1e16c0639dc545c30d26dc1a87b2aab168d00cc5318411a250425b4f40"],
  // AF12b (was 9a3ad42a, now 943f718f): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  // #2693: a malformed room line now offers `floor_offset` in `E_PARSE.expected` (was 943f718f).
  ["a malformed room line", "3d604910fd288414bf4ec36fc90410c492406f27bf162d37590a79b3751205aa"],
]);

suite("`outdoor … steps`: the byte-identity law", () => {
  it.each([
    // #2693: a malformed room line now offers `floor_offset`; with `expect` removed the digest is the one below.
    ["a slip near steps on a room", "a5fef6a354a998ccf1cbbe605405b7f57cc45d5d044256136360a63b8625b342"],
    ["a slip near risers on a room", "76dc7964491b9788ca6c4c33989140d4dbaf8a89ca544444753af4dd09bbb08e"],
    ["a slip near going on a room", "d2003806e8b479276b8cb742337cac92200b6f7e0da8e1bda095007cdd5f13de"],
    ["a slip near drop on a room", "238a8dc8d9ab4e0f9705394ffcd83f0da213926094eeae8c61bc9d6d2400a39a"],
    ["a malformed room line", "2699acb70465c2f699533e17140cb13ebe7f44edfc9fa4b77f66db717674d184"],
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
