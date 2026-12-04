/**
 * `legend all` (card SR7.34): the byte-identity law.
 *
 * A plain `legend` now lists only what the drawing needs explained (its hatches, the `status` walls,
 * the window kinds and a `glazed_sliding` door), and `legend all` keeps the full list, a row per
 * fixture symbol too. So `legend all` must draw, describe and lint every shipped plan exactly as its
 * `legend` did before the change, and a plan that writes no `legend` must not move at all.
 *
 * The digests are {@link legendLawDigest} (every page's SVG, `compile().diagnostics`, `describe()`,
 * and `lint()` in the default and the accessibility-advisory profile), **measured against `src/` at
 * `9db74100`** (`main` before the form), that tree extracted by `git archive` and handed to this
 * very body and these rows, imported from this branch.
 *
 * - {@link TWINS}: each shipped plan that writes `legend`, measured as `main` compiled it. The test
 *   compiles its `legend all` twin (` all` written after the word) on this branch, with every span
 *   mapped back across the four inserted bytes, and must reproduce it.
 * - {@link REST}: one digest over the shipped plans that write no `legend`, each row's name and
 *   digest a line, measured on `main`. They compile here as they are and must reproduce it.
 *
 * The law was proved able to fail before it was trusted: the plain `legend` plans, compiled as they
 * are on this branch, move every one of the 31 rows.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { sha256 } from "./helpers/digest.js";
import {
  type LegendLawApi,
  legendAllTwin,
  legendLawDigest,
  legendLawRows,
  legendWordEnd,
} from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const API: LegendLawApi = { compile, describe, lint } as unknown as LegendLawApi;
const ROWS = legendLawRows(ROOT);

/** Measured at `9db74100` (see the header): `[digest, plan]`, each plan as `main` compiled its `legend`. */
const TWINS: [string, string][] = [
  ["bb4c5242ffe70859586e7809fb2b1046164d9df84829395a8b936b14d3e41184", "examples/clinic.arch"],
  ["2439eb68368ef550af739f37e592718143a116b7223ea950b0625d8519e1f041", "examples/corner-cafe.arch"],
  ["fdfe165da35f2abf262c00744bab43d67935fef5ba954157a3dfc44847e40be1", "examples/courtyard-family.arch"],
  ["71e7ee05f7497daea7db879aa13f2f96c064cf709a24cb891784e987e517c643", "examples/courtyard-house.arch"],
  ["1829e76974e50bd21d711038bf411d5393c14611f94e3bf6f20c0912a840b88a", "examples/garden-house.arch"],
  ["e4f1336705a32cbdbdaea45fc486d860fb3054ca3492ca3ec36add41ff44d879", "examples/hillside-villa.arch"],
  ["14f1b29341ec82c8a0c4919f6d635f0456c8471e863902eff8a86fd104285409", "examples/library.arch"],
  ["fb50fcb4dad6a797c8a6c15af8799e952bae23e1ece7a9e4d463a0225a166c66", "examples/materials.arch"],
  ["c6676d5c892577411e6721013c9a6c5134b6b720c3d6ccde18f758882b32eab7", "examples/remodel.arch"],
  ["2474dadeb9b5c933b1a33f2f95c4a6ef681cdcc965f1e26fc3e3ba1f3cc22bf8", "examples/showcase/drafting-sheets.arch"],
  ["cdb64ab1e28ed1558ff305662f44c58e9675b78caffa5bfc4dbdc938665e1978", "examples/showcase/drafting-sheets.blueprint.arch"],
  ["2f1164ecf1b12ab0bff3ea0eab248f27b96cacb20a17c405024d8bbbbd402e05", "examples/showcase/drafting-sheets.dark.arch"],
  ["b041c7575dbea7c379a5378a35f864e26d26078a172b949286d21093b0bf680c", "examples/showcase/drafting-sheets.materials.arch"],
  ["3a0d2759e08302c64ce0ed051303a641cdfad2ba981fbb70595d7fa427c5af98", "examples/showcase/drafting-sheets.mono.arch"],
  ["2df2fba3e704525a0ee1d027568926f939dd659e89d7339f4024866976bbb14d", "examples/showcase/drafting-sheets.presentation.arch"],
  ["48da6f82c516dfc7071bb945be4327d44bccc0be9631ae479e8431a26ce96a0e", "examples/showcase/drafting-sheets.rendered.arch"],
  ["3e2caf925a4e1a8cf9fe31fc2b5f60704ccffbb9459a6af91a6b4027e256c6da", "examples/showcase/drafting-sheets.theme-from.arch"],
  ["2cfbe1a9c04875a86f6ace2d6508d010d2ab7cbc97cce6683be5152d23e877f6", "examples/showcase/drafting-sheets.theme-override.arch"],
  ["dab3bd115d890700733c25b4a29855e80afde567232250f54f22a6eeef3c1269", "examples/showcase/garden-courtyard.arch"],
  ["3ba5f864c79faacd5b879183a25f6c341fd8f9b42f3716f31454897f0c3bb944", "examples/showcase/renovation.arch"],
  ["0a13d273f55587d496139b48105be0b5763bc716fcdeb704a3cf0815e07382aa", "docs/gallery/bungalow.arch"],
  ["3a8011588c32663c7f10d3c891eb24ebb909983f42094fb282453dab66d62d0c", "docs/gallery/courtyard.arch"],
  ["7a530ca93a97bddc5784a343d189fde82a3124322419cb86c3708a005f4f36f0", "docs/gallery/family-house.arch"],
  ["771fe69e3fe1416d79d00dc8f652b7436c1b29bb398f3a11f8c556dfa3eed345", "docs/gallery/family-of-four.arch"],
  ["a89664b86dc73b6633035cb99c3d66c2e9dd60a73ac61004e5fec62c6f1ddaeb", "docs/gallery/l-shape.arch"],
  ["3cb060c6985c26781c3e37581e738470a906c0597300246de1a2c0bdd8797432", "docs/gallery/narrow-plot.arch"],
  ["b43050f87f6895a6e490da1c5949b54cb23013cc607b3a76e27e394fb1e46b1e", "docs/gallery/one-bed.arch"],
  ["a659914c68691885eea67ca0b43ff173c1724ffd1de07def86d6aaa06c273b3e", "docs/gallery/revision.arch"],
  ["556e3abf1a0fd00cc2399b5e7740453c347a65c2ce826c46b98c5245a5645cd0", "docs/gallery/studio.arch"],
  ["753fe25d0348cd18922d7a6f5309781550f6ff039d6e9416f5a38b1d7e9fe169", "docs/gallery/two-bed.arch"],
  ["63a68f558b7ae5cc1e762027bb959d4a0bfd0cad2df6bfc8327d526cf064b53e", "docs/gallery/two-storey.arch"],
];

/** Measured at `9db74100`: the shipped plans that write no `legend` (47), one `name digest` line each. */
const REST = "66c0ecdd83c26e6488c84410ae43aee0cf0b7bfdad36286bc0d4191e7ff7e66f";

suite("`legend all` byte-identity (SR7.34)", () => {
  it("the twins are exactly the shipped plans that write one plain `legend`", () => {
    const writing = ROWS.filter((r) => /^[ \t]*legend\b/m.test(r.src)).map((r) => r.name);
    expect(writing).toEqual(TWINS.map(([, name]) => name));
    for (const r of ROWS.filter((x) => writing.includes(x.name))) {
      expect(legendWordEnd(r.src), r.name).not.toBeNull();
      expect(legendAllTwin(r.src), r.name).toMatch(/^[ \t]*legend all\b/m);
    }
  });

  for (const [pinned, name] of TWINS) {
    it(`\`legend all\` draws, describes and lints ${name} as its \`legend\` did`, () => {
      const row = ROWS.find((r) => r.name === name)!;
      const at = legendWordEnd(row.src)!;
      expect(legendLawDigest(API, legendAllTwin(row.src), makeNodeWorld(row.dir), at)).toBe(pinned);
    });
  }

  it("a shipped plan that writes no `legend` is byte-identical", () => {
    const rest = ROWS.filter((r) => legendWordEnd(r.src) === null);
    expect(rest).toHaveLength(47);
    const lines = rest.map((r) => `${r.name} ${legendLawDigest(API, r.src, makeNodeWorld(r.dir))}`);
    expect(sha256(lines.join("\n"))).toBe(REST);
  });
});
