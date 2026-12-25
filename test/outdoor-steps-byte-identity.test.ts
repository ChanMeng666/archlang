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
  ["86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60", "examples/showcase/cafe-bakery.arch"],
  ["cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d", "examples/showcase/city-apartment.arch"],
  ["c5ad0b549415000c4389233c3f8cfcc105dc9a34ffb4f3f7a2311e77475d4a4c", "examples/showcase/courtyard-home.arch"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99)
  ["b30109efca34fac918ac34df42c611f005c8ebb42093fc46f2c004d83b57631a", "examples/showcase/drafting-sheets.arch"],
  [
    "7f28799e13cc9570adc2571f9d7e87d39bca30ea73140c5dce2b20217cd3c1e7",
    "examples/showcase/drafting-sheets.blueprint.arch",
  ],
  ["a29729b72c07ddef7ea42b5e0693d9549d9be28d26064dd947a3d3ec2c647cca", "examples/showcase/drafting-sheets.dark.arch"],
  [
    "54e75c6eb25fc21c04fac104259fada903899f72ee1cfa899cf1969a270d8d07",
    "examples/showcase/drafting-sheets.materials.arch",
  ],
  ["ca8eedb9eb9a3f1553fdd4f7d15eab8129c2700423e00a27e91b2387193dab06", "examples/showcase/drafting-sheets.mono.arch"],
  [
    "df0907892934263d67ec32a2760ee6ffd41df8074a20debdeb7a8c7e0fabce46",
    "examples/showcase/drafting-sheets.presentation.arch",
  ],
  [
    "6be1348e6ff1349d9c4c6bdf8a524bc5afac44e7178011b36f0a4e45311996ed",
    "examples/showcase/drafting-sheets.rendered.arch",
  ],
  [
    "7c4437e99b3b30e951c60a5022381cb32eaf8c41c9148a50e2441a94cf1e98c5",
    "examples/showcase/drafting-sheets.theme-from.arch",
  ],
  [
    "b87003b5cc23bdadb573cfc9ab9e8b3352d2b719e157c153d1011ac2bdd98429",
    "examples/showcase/drafting-sheets.theme-override.arch",
  ],
  ["7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756", "examples/showcase/ferry-terminal.arch"],
  ["f071aba65e71973564159434603d87275d9631706a4eaab6a6e906e3e0c42571", "examples/showcase/garden-cottage.arch"],
  ["5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", "examples/showcase/garden-courtyard.arch"],
  ["5bcb330a39d05ab62bba24ea05cc6e02bac9e9d7bd3ace97b87ae796e8c4bcd7", "examples/showcase/health-centre.arch"],
  ["4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736", "examples/showcase/kit-of-parts.arch"],
  ["4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736", "examples/showcase/kit-of-parts.inline.arch"],
  ["fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7", "examples/showcase/library-pavilion.arch"],
  ["848a7c7dd640740fda8d7ae029e2ccb2a199f2650e6c4f439c3288100c05a102", "examples/showcase/renovation.arch"],
  ["662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd", "examples/showcase/riverside-house.arch"],
  ["6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e", "examples/showcase/row-houses.arch"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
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
