/**
 * The byte-identity law for the new-families batch (product-roadmap card RM8.9): **a plan that names
 * none of the sixteen new fixture families renders, describes, lints and diagnoses exactly as before
 * they existed** — under the default theme and under `rendered`, the one theme whose fills read the
 * family table.
 *
 * ## Why a law of its own
 *
 * The V8 law (`test/new-families-byte-identity.test.ts`) states the same claim for the twenty
 * families before these and was measured at `8233acc4`; its rows and baseline do not change, and
 * its premise now holds its twenty by name instead of by the table's length, which this batch's
 * append would have broken. It cannot be this batch's law: its inline legend row draws the first 83
 * families, so a family 84–103 that this batch moved would go unseen there, and its near words are
 * its own. So this law re-weighs the corpus over the 103 families that existed before the batch,
 * in a module of its own (`test/helpers/families-law-rm89.ts`, which says why the V8 module is not
 * edited), with one digest body shared by both laws.
 *
 * ## Where the hashes came from
 *
 * Measured on `main` at `70e5b207` (the tip before the batch), with `src/`, `examples/` and
 * `test/helpers/` extracted by `git archive` and this law's module copied in, by THIS law's body
 * handed that tree's `compile`/`describe`/`lint`, its `rendered` theme, its family table and its
 * `makeNodeWorld`, not a lookalike (see `test/helpers/byte-identity-digest.ts`). The branch measured
 * the same 40 rows, row for row. The sweep was proved able to fail first: a planted 0.97 → 0.971 on
 * the urinal bowl's depth (a family no example draws) in the extract moved exactly
 * `inline:families-before-rm89-legend`, and no other row. The example rows equal the V8 law's,
 * since neither the examples nor what they draw moved between the two measurements.
 *
 * ## What each row is for
 *
 * - `examples/*.arch` — the shipped corpus, the V8 law's own list of it; none of it names a new
 *   word (the first case below holds that premise over every plan, Markdown fence and code or data
 *   string the repository ships, skipping only the closed `SHOWCASE_PLANS` list, which is never a
 *   row; "ships" means tracked by git, or untracked and not ignored,
 *   `test/helpers/shipped-sources.ts`, so gitignored local output is never read).
 * - `inline:families-before-rm89-legend` — all 103 families that existed before the batch on one
 *   sheet with its legend, which lists fixture rows in `FIXTURE_FAMILIES` order: a family slotted
 *   in rather than appended would move it.
 * - `inline:rm89-near-words` — words near the batch that stay uncatalogued (`gate`, `freezer`,
 *   `screen`, `divider`, `art`), each still the labelled rectangle.
 *
 * ## What the law does not cover, said so
 *
 * A plan that names an UNCATALOGUED furniture word with no `label` gets a spelling hint
 * (`W_UNKNOWN_FURNITURE`, `src/elements/furniture.ts`); a new word near it could change that hint.
 * No such word in the shipped corpus is within the hint's distance of a new word (checked by script
 * in the PR). A `sheet text` key may be any furniture word (`src/sheet-text.ts`), so a plan keyed by
 * a new word reads differently; no shipped plan has one.
 *
 * ## When one of these moves
 *
 * A finding to explain before it is a digest to re-measure. A drawing change landing from elsewhere
 * moves the SVG half of a row on purpose; prove it by substitution, as `docs/testing.md` § 3
 * describes, and record the reason here.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import {
  CANONICAL_FIXTURES,
  canonicalFixture,
  FIXTURE_CATEGORIES,
  hasFixtureGlyph,
} from "../src/elements/fixtures-glyphs.js";
import { THEMES } from "../src/theme.js";
import type { World } from "../src/world.js";
import {
  FAMILIES_BEFORE_RM89,
  type FamiliesLawApi,
  familiesLawDigest,
  NEAR_WORDS_RM89,
  perThemeDigests,
  rm89LawRows,
} from "./helpers/families-law-rm89.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SHOWCASE_PLANS } from "./helpers/showcase-plans.js";
import { shippedSources } from "./helpers/shipped-sources.js";

const API: FamiliesLawApi = { compile, describe, lint, rendered: THEMES.rendered! };
const ROWS = rm89LawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** The batch's sixteen families, frozen by name: rows 104–119 of the append-only table. */
const BATCH: readonly string[] = [
  "wall_ac",
  "condenser",
  "chest_freezer",
  "wine_fridge",
  "display_cabinet",
  "folding_screen",
  "daybed",
  "pool",
  "garden_gate",
  "gazebo",
  "greenhouse",
  "wall_art",
  "climber",
  "bamboo",
  "potted_tree",
  "stepping_stones",
];

/** Every word of the batch: its sixteen families' words, aliases included, and no other. */
const NEW_WORDS: readonly string[] = FIXTURE_CATEGORIES.filter((w) => BATCH.includes(canonicalFixture(w)!));

/** Measured at `70e5b207` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["1defb1a97f6a98d2aad9f52a1a5dd7e4d40f5f7549f4cf70999b58b9aefd7212", "examples/accessible.arch"],
  ["343a1182729e0ad1a7bc40dd5122f843111f4c7614fc22896b0f4bcddc7315d0", "examples/aquarium.arch"], // SR7.1n: the south chain's corner witness line at x 60000 starts on the concourse partition's face (y 30100), not the extent line (y 40150) (was 716e2346)
  ["b65120c0078ef74191d75591963b87f64f2f0c6494282cb2eaecb845c75a9f25", "examples/attached.arch"],
  ["66953696a4068f38098818a9ff40218e0fafebba3707d17defa1e4d762ab1ec4", "examples/bungalow.arch"], // CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  ["56c76d32583dc13878f50f16c9882ea1f1dcd3643b72e9afb0b3bfb38957b33c", "examples/classroom-block.arch"], // SR7.37 (was 7bdbe984; tag fill)
  ["a04cf9ae09af2f0142840561db4fc8eee93817e95c08403e32dedb6d00a882e0", "examples/clinic.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4cc89ece)
  ["b2a6c7acf299f8d971475656e13ed2c1c88f35e7b56d86c437dcf53128fd7156", "examples/corner-cafe.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ed3c8eae); CV11-examples (was 85fb5d78): example source edited (hob landings added)
  ["b6792cfa9833ebee6f142d6a46573a87db440f8205990c5b299b5e3398882ce3", "examples/courtyard-family.arch"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was cef68fe0); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 52082cd9); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 878163e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 64fb062d); SR7.1 (was 6fdc202a; chains stand off the building, not the ground); SR7.37 (was a526e515; label mask); CV11-examples (was fbd2bd10): example source edited (hob landings added)
  ["dfa48b4473339bfbb700671f7b4779a6f4b1e1085e2f9d327138e86c08a85a16", "examples/courtyard-house.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was adaaed7c); CV13 (was 54e3c3c5): example source edited (chairs added); CV11-examples (was 042a55e6): example source edited (hob landings added)
  ["64306dad9a39bce2fd931ee0c735eb658b4ca9d670eda13697a0438585a9caef", "examples/furnished-flat.arch"], // CV11-examples (was 4cc9df18): example source edited (hob landings added)
  ["258681d9f66e5578ff99e17f77d3b301da6d2dbd3fca5ac4a80a0e1e33615ae1", "examples/gallery-l.arch"],
  ["337e2800794a0a0105614eea9866d2ab6a38dfbdec061a83c9117b5aca8f5531", "examples/garden-house.arch"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4ea6712e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was addd7232); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09f8bc99); SR7.73: lounger drawn along its length (was c3371f59); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 51d80d92); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 8b84dfbc); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 6d0ed42b); SR7.1 (was 8f9ac031; chains stand off the building, not the ground); SR7.37 (was 016d1381; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added)
  ["35690644d6aa6904a0658b1c234b99954a52d330a013e4289e4d2d028d36baee", "examples/garden-loft.arch"], // CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["1fba23d430a77dc9fec8e9f6311d12fda479a00b66a9bb90470a7ef3f2c1b372", "examples/hexagon-pavilion.arch"], // CV13 (was 8bd6a37e): example source edited (chairs added)
  ["e8ebc13346f30be3810aa25169376a2e098c979068c3079f6d83b693c281cfb3", "examples/hillside-villa.arch"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  ["ce9b9e11648695612c26accbcb69426c0da421d3d0a6fd2e679a57bcf1d5d454", "examples/imports.arch"], // CV11-examples (was b3ed32c9): example source edited (hob landings added)
  ["843afb4ea037cd75677b0673aab23b19706ac5752bcde41d036102e30981e747", "examples/knob-flat.arch"], // CV11-examples (was d9a87f34): example source edited (hob landings added)
  ["57dfcbbdf70dda18ef9d8e4d31ac82efce15383d2c7b2c1ee67ea20a9cff39cd", "examples/laneway-house.arch"], // CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  ["95bfcd6282612dc1cc2894c310c5c5fa93d482869634fe7811f215ea47dbc956", "examples/library.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 632355c7); CV11-examples (was b8a131dd): example source edited (hob landings added)
  ["5c36c400ad1b1bdb912d32242bfda0edf81ac4e192050d51d2c0051ee564f47d", "examples/materials.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f7dd7ef9)
  ["b82630a3e096c4328d93982f581c817698e4ac5c9cb965b56562b320f54b80b5", "examples/museum-wing.arch"],
  ["25ce0b468db11db582491d07df83390a831cd5522fce2167650b009ba822f5eb", "examples/museum-wings.arch"],
  ["ed71bbdda5b24b9a8f7871521dc0145742ef06ed8604e232064b02183e129ec7", "examples/museum.arch"],
  ["45f4b26abfa7c62fa3b0c6c94fcbe2af3e4b11db62bba0b16f0e0567969a3bb4", "examples/one-room.arch"],
  ["4064206eb1e0357dd6f2bf27ee3ab812f1be6dc9d6e7228c2b0f4170566e90ff", "examples/parametric.arch"],
  ["e26378b3e2fb37e7031084c411335eb9a50b8adbeb74e333fbad7840c02cf760", "examples/practice-office.arch"], // SR7.37 (was 3e8f017a; tag fill); CV11-examples (was de77b7b0): example source edited (hob landings added)
  ["951e34f89dc87e2d5392057c226606941437fe736604af7571c2e41141519738", "examples/relational.arch"], // CV11-examples (was 438ead3b): example source edited (hob landings added)
  ["7db786f9a72c09504954cc6907f96e8ac26ff6412d727a42957bab102098f717", "examples/remodel.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 31f6991e); SR7.32 (was 982eeb5c); SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  ["e63aa1e271b2204e256ce5662fab92cb43242faef85ffe21fa8c4490e5238c06", "examples/sheet-notes.arch"], // SR7.37 (was 157e38a1; tag fill)
  ["d82daabc5733a61047d2a17a6a747a94835ab031073cc19a4c98cd962207d4fb", "examples/studio.arch"], // CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  ["8401b7ca2446be39a2a8ca157c82b4362dd22d8911e0bbe5795a4251002914d8", "examples/terrace-row.arch"], // CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  ["78d8e4b1ef3ca7afd21a9ec05a638b1d426299d7fb57e7bf09f1b4bcd17e58d8", "examples/themed.arch"],
  ["299fef3d909a4062d297de7c81842a6630adbb191e6d350e058b550aa97eb70f", "examples/tiny-house.arch"], // CV11-examples (was 1183ede6): example source edited (hob landings added)
  ["e175ea40fd8bc1d560add9014d8a5ef16a8fae18edae45a08decf873ef8b312b", "examples/townhouse.arch"], // SR7.38 (was c0376570; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  ["7d9680366da7f54a92ac8d224fe3fa46dc36385030e87365d0e9158494c52961", "examples/transit-hall.arch"],
  ["bb52787a6dc4569e2db1510f88b65854d47b938ec610ed3252105dd6d16a6d61", "examples/turning-stair.arch"], // SR7.38 (was 6e3014ee; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  ["d01102d26dc6fe46a1ff8cc8014fb01b510e04bbef939f495b636c7ca0563365", "examples/two-bed.arch"], // CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  ["913f2cb98409837e681c4f915ec1a9c04b77cfc2485eb7a3d966c2030ad01481", "examples/two-storey.arch"], // RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["878ef154cf6a0f5f24ee5cd2be1bd3da14d8cbdcc7764c8334bfa89734aa2e07", "inline:families-before-rm89-legend"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b4fbce24); SR7.8 (was a1ade8ea): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is a1ade8ea again
  ["8843ef1c96b76a79c848c30735d919f9240e24d06b04ee12547c33c247b7024e", "inline:rm89-near-words"],
];

suite("new-families batch (RM8.9) — byte-identity law", () => {
  it("names exactly the sixteen families appended after the first 103, aliases included", () => {
    expect(CANONICAL_FIXTURES.slice(FAMILIES_BEFORE_RM89, FAMILIES_BEFORE_RM89 + BATCH.length)).toEqual(BATCH);
    expect(BATCH).toHaveLength(16);
    expect(NEW_WORDS[0]).toBe("wall_ac");
    expect(NEW_WORDS.at(-1)).toBe("stepping_stones");
    expect(NEW_WORDS).toHaveLength(39);
    for (const w of NEW_WORDS) expect(hasFixtureGlyph(w), w).toBe(true);
    for (const w of NEAR_WORDS_RM89) {
      expect(FIXTURE_CATEGORIES, w).not.toContain(w);
      expect(hasFixtureGlyph(w), w).toBe(false);
    }
  });

  it("no shipped plan names a new word, so the law's corpus is a corpus that did not change", () => {
    // `furniture <word>` and `furniture id=<x> <word>` (the only two places a category stands),
    // in every plan file, Markdown fence and code or data string the repository ships plans in:
    // shipped means tracked by git, or untracked and not ignored (`test/helpers/shipped-sources.ts`),
    // so gitignored local output (a paid eval run's `eval/results.*`) is not scanned.
    const words = new RegExp(`\\bfurniture\\s+(?:id=(?:"[^"]*"|\\S+)\\s+)?(${NEW_WORDS.join("|")})\\b`);
    expect(words.test("furniture id=ac1 wall_ac at (0,0)"), "the guard sees the id= form").toBe(true);
    expect(words.test("furniture pool at (0,0)"), "the guard sees the bare form").toBe(true);
    expect(words.test("furniture pool_table at (0,0)"), "a longer word is not a new one").toBe(false);
    // The showcase plans (RM8.5) are skipped, as the V8 law skips them, and are never one of this
    // law's rows, which are the top-level examples.
    for (const p of SHOWCASE_PLANS) {
      expect(
        ROWS.map((r) => r.name),
        "a showcase plan is never a row of the law",
      ).not.toContain(p);
    }
    const users: string[] = [];
    const dirs = [
      "examples",
      "docs",
      "test/fixtures",
      "test/recovery-corpus",
      "eval",
      "dataset",
      "skills",
      "playground/src",
      "docs-site",
      "packages",
      "editors/vscode/src",
    ];
    for (const dir of dirs) {
      for (const rel of shippedSources(ROOT, dir)) {
        // The plans under `docs/plans/` describe work; they are not compiled. A package's tests
        // build their own scenes and are not shipped plans.
        if (rel.startsWith("docs/plans/") || /^packages\/[^/]+\/test\//.test(rel)) continue;
        if (SHOWCASE_PLANS.includes(rel)) continue;
        if (words.test(readFileSync(join(ROOT, rel), "utf8"))) users.push(rel);
      }
    }
    for (const f of ["README.md", "spec.llm.md", "llms-full.txt"]) {
      if (words.test(readFileSync(join(ROOT, f), "utf8"))) users.push(f);
    }
    expect(users).toEqual([]);
  });

  it("the table pins every row the law reads, in order", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual(ROWS.map((r) => r.name));
  });

  // One case per row, so a red run names the plan; the message names the per-theme digests.
  for (const [want, name] of BASELINE) {
    it(`${name} is byte-identical under the default theme and \`rendered\``, () => {
      const row = ROWS.find((r) => r.name === name)!;
      const world = worldOf(row.dir);
      const got = familiesLawDigest(API, row.src, world);
      expect(got, `per theme [default, rendered]: ${perThemeDigests(API, row.src, world).join(" ")}`).toBe(want);
    });
  }
});
