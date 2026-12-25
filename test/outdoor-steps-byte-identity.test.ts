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

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { makeNodeWorld } from "../src/cli/io.js";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { OUTDOOR_STEPS_INLINE } from "./tables/outdoor-steps-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Digest first: a row keyed by a path reads as a credential to the secret scanner. */
const BASELINE: [digest: string, row: string][] = [
  ["b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", "examples/courtyard-family.arch"],
  ["b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", "examples/courtyard-house.arch"],
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],
  ["f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8", "examples/showcase/cafe-bakery.arch"], // RM9.516: a default sill is marked `sill_default` (was 86c46b0f)
  ["d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de", "examples/showcase/city-apartment.arch"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5)
  ["7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df", "examples/showcase/courtyard-home.arch"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99)
  ["e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07", "examples/showcase/drafting-sheets.arch"], // RM9.516: a default sill is marked `sill_default` (was b30109ef)
  [
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a", "examples/showcase/drafting-sheets.dark.arch"], // RM9.516: a default sill is marked `sill_default` (was a29729b7)
  [
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e)
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9", "examples/showcase/drafting-sheets.mono.arch"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9)
  [
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789)
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e)
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b", "examples/showcase/ferry-terminal.arch"], // RM9.516: a default sill is marked `sill_default` (was 7d660985)
  ["6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134", "examples/showcase/garden-cottage.arch"], // RM9.516: a default sill is marked `sill_default` (was f071aba6)
  ["5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", "examples/showcase/garden-courtyard.arch"],
  ["067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547", "examples/showcase/health-centre.arch"], // RM9.516: a default sill is marked `sill_default` (was 5bcb330a)
  ["50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", "examples/showcase/kit-of-parts.arch"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  ["50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", "examples/showcase/kit-of-parts.inline.arch"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  ["5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207", "examples/showcase/library-pavilion.arch"], // RM9.516: a default sill is marked `sill_default` (was fea2963c)
  ["2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0", "examples/showcase/renovation.arch"], // RM9.516: a default sill is marked `sill_default` (was 848a7c7d)
  ["8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417", "examples/showcase/riverside-house.arch"], // RM9.516: a default sill is marked `sill_default` (was 662f3280)
  ["5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192", "examples/showcase/row-houses.arch"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  ["f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e", "test/fixtures/sheet-text/sheet-text.arch"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["ef534a94db734cd86cf9a22ff9fcde8059ccb61731f44c13d53304c2ebab07be", "every surface form"], // RM1.5b: a printed negative half rounds away from zero (was 761ee952)
  ["0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d", "component steps after a surface"],
  ["9a1739328b676cb1e05760fd5db376fd5b31283cab892c166fd10aad01795515", "binding steps after a surface"],
  ["96b2956a17ef8be41bcd0a2b0171ebfe08f35cfe35ec754b026b4a6576309f31", "an id steps"],
  ["530bba5779e5ab0410285c57f545ba1474614aa91dca94ef75c3d9889761c3bd", "a slip near steps on a room"],
  ["0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d", "component risers after a surface"],
  ["dcf61265d562d14b64844049bae667aacef530972ee28ca465dfaa607a77e324", "binding risers after a surface"],
  ["ca50064110d8c62f6e5526fdbca06cbf6db4b5233a75f1349e8adfd895c20364", "an id risers"],
  ["6500922ee3b49b45af75a84daa93d02ed1eabf3f13497a880bc780302dd88381", "a slip near risers on a room"],
  ["0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d", "component going after a surface"],
  ["b50000a0222e7dbc9e40077bb6752da5e62682ec89d898fd0fcaadcdd689107b", "binding going after a surface"],
  ["5a852cf3b8bec80745fd084d656f35f689e5bfef622ee02199e2e4c79cd20c00", "an id going"],
  ["a9edd688f325706af1cd8d28fa10f48051b19f3839a05f1e3c1ce5b9b70b7342", "a slip near going on a room"],
  ["0bfea55ee9bdf87fe5a874debfed78c51e85de609647f22742cd8f009358522d", "component drop after a surface"],
  ["f7c31f87d624592445e7caeaa3f22ce57cf6599a6974e31e3e3c1bf655e2bb73", "binding drop after a surface"],
  ["22225390a81436a68a1d5492555b87de4a088f476db82899858c243b6f58c020", "an id drop"],
  ["96fd87a5e361790e81828f1f64b8bf8e481edaeea4999b96b660d383e5219c7f", "a slip near drop on a room"],
  ["9a3ad42ab6d351933e1b0d2ec5bfb14b6e8bc70479419cd1e06fd0ae0d009a87", "a malformed room line"],
];

suite("`outdoor … steps`: the byte-identity law", () => {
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
