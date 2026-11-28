/**
 * The byte-identity law for the visual-assets families (card V8): **a plan that names none of the
 * twenty new fixture families renders, describes, lints and diagnoses exactly as before they
 * existed** — under the default theme and under `rendered`, the one theme whose fills read the
 * family table.
 *
 * ## Where the hashes came from
 *
 * Measured on `main` at `8233acc4` (the tip before the tranche), with `src/` and `examples/`
 * extracted by `git archive`, by THIS law's body (`test/helpers/new-families-law.ts`) handed that tree's
 * `compile`/`describe`/`lint`, its `rendered` theme, its family table and its `makeNodeWorld` —
 * not a lookalike (see `test/helpers/byte-identity-digest.ts`). The branch measured the same table, row
 * for row. The sweep was proved able to fail first: a planted 0.05 → 0.051 corner radius on the
 * treadmill (a family no example draws) moved exactly `inline:families-before-legend`, and no
 * other row.
 *
 * ## What each row is for
 *
 * - `examples/*.arch` — the shipped corpus; none of it names a new word (the first case below holds
 *   that premise, over every `.arch` and Markdown file the repository ships, so the law cannot pass
 *   because a plan stopped being in its corpus; "ships" means tracked by git, or untracked and not
 *   ignored, `test/helpers/shipped-sources.ts`, so gitignored local output is never read). The one
 *   exception is the closed list `SHOWCASE_PLANS` (`test/helpers/showcase-plans.ts`, card RM8.5):
 *   plans under `examples/showcase/` that show the new families on purpose. They are never rows
 *   (the rows are the top-level examples), so the law's statement, rows and baseline are unchanged;
 *   only the premise's coverage narrows, by exactly that list.
 * - `inline:families-before-legend` — every family that existed before the tranche on one sheet,
 *   with its legend: the legend lists fixture rows in `FIXTURE_FAMILIES` order, so a family slotted
 *   in rather than appended would move this row.
 * - `inline:near-words` — words NEAR the new vocabulary that stay uncatalogued (`rack`, `lamp`,
 *   `trunk`, …), each still the labelled rectangle: a dispatch that caught more than the twenty
 *   families' exact words would move it.
 *
 * ## When one of these moves
 *
 * A finding to explain before it is a digest to re-measure. A drawing change landing from
 * elsewhere moves the SVG half of a row on purpose; prove it by substitution, as
 * `docs/testing.md` § 3 describes, and record the reason here.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * `inline:near-words` re-taken for AL4 (an uncatalogued word's label is drawn only where it fits its
 * piece), for an edit to the ROW, not a digest bless: its pieces were 700 mm wide, and at the row's
 * 122.4 mm lettering `table_lamp` (759 mm by the shared estimate) and `planter_box` (835 mm) no longer
 * fit, so the branch left both labels out and the row stopped showing every near word as a labelled
 * rectangle. The pieces are now 850 mm wide, the layout otherwise unchanged. `main`'s compiler
 * (`48334285`) gives the old pin on the old row exactly and `6f9b9f86…` on the edited row, and the
 * branch gives that same digest on the edited row: every label fits, so it draws `main`'s bytes.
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
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import {
  FAMILIES_BEFORE,
  type FamiliesLawApi,
  familiesLawDigest,
  familiesLawRows,
  NEAR_WORDS,
  perThemeDigests,
} from "./helpers/new-families-law.js";
import { SHOWCASE_PLANS } from "./helpers/showcase-plans.js";
import { shippedSources } from "./helpers/shipped-sources.js";

const API: FamiliesLawApi = { compile, describe, lint, rendered: THEMES.rendered! };
const ROWS = familiesLawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/**
 * The tranche's twenty families, frozen by name. The table is append-only (its order is the
 * legend's), so they are rows 84–103 for good; a later batch appended after them (RM8.9) is not
 * this law's, and carries its own (`test/rm89-families-byte-identity.test.ts`).
 */
const TRANCHE: readonly string[] = [
  "floor_lamp",
  "side_table",
  "console_table",
  "ottoman",
  "bean_bag",
  "pantry",
  "towel_rail",
  "palm",
  "flower_bed",
  "boulder",
  "picnic_table",
  "slide",
  "bollard",
  "bike_rack",
  "raised_bed",
  "whiteboard",
  "printer",
  "server_rack",
  "hospital_bed",
  "workstation",
];

/** Every word of the tranche: the twenty families' words, aliases included, and no other. */
const NEW_WORDS: readonly string[] = FIXTURE_CATEGORIES.filter((w) => TRANCHE.includes(canonicalFixture(w)!));

/** Measured at `8233acc4` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["1defb1a97f6a98d2aad9f52a1a5dd7e4d40f5f7549f4cf70999b58b9aefd7212", "examples/accessible.arch"],
  ["716e2346ce1b0e0c5ad12dd655af1d4dc245e04a3af7fd85f072f7a6753894d4", "examples/aquarium.arch"],
  ["b65120c0078ef74191d75591963b87f64f2f0c6494282cb2eaecb845c75a9f25", "examples/attached.arch"],
  ["67b41f47a6dd4f53cbadf2291ece7db051d295a906f9dc2c9b003038a96dd1b7", "examples/bungalow.arch"], // CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  ["7bdbe984d504513537c0bf753f401f4b6addacd38068e9a65452e2bbdeff71d6", "examples/classroom-block.arch"],
  ["4cc89eced25fa8e7b789ba3bc39130f48af7bd483942a11ad23d9d99a94c968d", "examples/clinic.arch"],
  ["7ac5ff0b8bba2cd1c317408a8b128bd04ef528d5f9e45cd109780d6603ad9184", "examples/corner-cafe.arch"], // CV11-examples (was 85fb5d78): example source edited (hob landings added)
  ["b723d86970a941845828c50fc619ab368d9a8ab667372d3b72855610aa781c13", "examples/courtyard-family.arch"], // new example (RM8.5, the courtyard-family showcase); CV11-examples (was fbd2bd10): example source edited (hob landings added)
  ["042a55e657417f8fa9112ebdd4fd4064b5a84c43071fd9b0a83c257b29732c06", "examples/courtyard-house.arch"], // CV13 (was 54e3c3c5): example source edited (chairs added)
  ["4cc9df18d329f19f7291bb1942317741494f08df82d7357623effb66f4012cf9", "examples/furnished-flat.arch"],
  ["258681d9f66e5578ff99e17f77d3b301da6d2dbd3fca5ac4a80a0e1e33615ae1", "examples/gallery-l.arch"],
  ["c76f78cf704dde800e0067a23b4828c1be4ee61b63b9d92ed7a78dbe1ad5e2c1", "examples/garden-house.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added)
  ["4e54b3a72b425084900d17e9b89f4975f107d18f0f59c612870eda98129a8812", "examples/garden-loft.arch"], // CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["1fba23d430a77dc9fec8e9f6311d12fda479a00b66a9bb90470a7ef3f2c1b372", "examples/hexagon-pavilion.arch"], // CV13 (was 8bd6a37e): example source edited (chairs added)
  ["60213a358e2f3c478bd4356c191a7cf44b14572bb565d742e51e20b30384074c", "examples/hillside-villa.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  ["b3ed32c98852d61c69c521cf756843e3d950dbff3bf5bbe45dabe997336ceb86", "examples/imports.arch"],
  ["71a40cad6715bcc1cec815ebb7e809176923d364c9b644ca29b9df23a91e60a0", "examples/knob-flat.arch"], // new example (P4, the knobs example); CV11-examples (was d9a87f34): example source edited (hob landings added)
  ["2008af79e14cccaa32826a70ecaf1eee351da484149e9ff5b700d4abfca6e472", "examples/laneway-house.arch"], // CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  ["0f00c2dfe0b00dd0e5df834f574229dfdc899e77a91da2e381ae8202db12a546", "examples/library.arch"], // CV11-examples (was b8a131dd): example source edited (hob landings added)
  ["f7dd7ef9a52f8da5a49f25f36428bbc33d754b113c1b4964e3508b5b8c65d43f", "examples/materials.arch"],
  ["b82630a3e096c4328d93982f581c817698e4ac5c9cb965b56562b320f54b80b5", "examples/museum-wing.arch"],
  ["25ce0b468db11db582491d07df83390a831cd5522fce2167650b009ba822f5eb", "examples/museum-wings.arch"],
  ["ed71bbdda5b24b9a8f7871521dc0145742ef06ed8604e232064b02183e129ec7", "examples/museum.arch"],
  ["45f4b26abfa7c62fa3b0c6c94fcbe2af3e4b11db62bba0b16f0e0567969a3bb4", "examples/one-room.arch"],
  ["4064206eb1e0357dd6f2bf27ee3ab812f1be6dc9d6e7228c2b0f4170566e90ff", "examples/parametric.arch"],
  ["de77b7b02ef8ec2080c4b1d5b1c32e8d6f2af645f347d634c0540df8c2e62edd", "examples/practice-office.arch"],
  ["b82315a075243c09e0efa34f840d9b753a3343dcebbba200247468f3a01938dd", "examples/relational.arch"], // CV11-examples (was 438ead3b): example source edited (hob landings added)
  ["c445cd75a370831f46ae618552b5aea85523b6c99834b0cb2647839e0cdaad73", "examples/remodel.arch"], // SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  ["157e38a1404dbc2adddd0832783a7424abaea04e111f44c467ec1fa9b7b70f12", "examples/sheet-notes.arch"],
  ["8b7e2cc65aa6548d4b0d2633677258559d06722f6c3b964868175a86f19e3b6f", "examples/studio.arch"], // CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  ["1777f34ad4f54dd20961a528fbbf53588a7da325a66e5cd55219d773a38b9617", "examples/terrace-row.arch"], // CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  ["78d8e4b1ef3ca7afd21a9ec05a638b1d426299d7fb57e7bf09f1b4bcd17e58d8", "examples/themed.arch"],
  ["0d11a88f193ab0b4fe53f96252739295ca7dc138ff2f49bf2f53063f4c97ac7e", "examples/tiny-house.arch"], // CV11-examples (was 1183ede6): example source edited (hob landings added)
  ["77f775b2627dba98cd7274b252db0bc39e4dbc31b428f06e829fa3f7447bfd13", "examples/townhouse.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  ["7d9680366da7f54a92ac8d224fe3fa46dc36385030e87365d0e9158494c52961", "examples/transit-hall.arch"],
  ["6e3014ee1b48c4ca689b53a546c42784415d36f80775bb5cc4ed18dcfa495735", "examples/turning-stair.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  ["13eb854902b7d4364a422b7f35f714a681f70f98ec9367e1aab24d85a6f3c2b7", "examples/two-bed.arch"], // CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  ["41dfe14bee2ebb4b208e3375b85a93df28278ae478b4940800b244bc95c22435", "examples/two-storey.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["20f6d2fdea1167d15fb58cdf5100eba2b5ef8f608c4d4af0ff2a5ddf6211620c", "inline:families-before-legend"],
  ["6f9b9f86a99482c0ca862988a96dea45a10711ee0043353ae8ceffc3c7542892", "inline:near-words"], // AL4: the row edited, see the header
];

suite("visual-assets families — byte-identity law", () => {
  it("names exactly the twenty families appended after the earlier ones, aliases included", () => {
    // Was `CANONICAL_FIXTURES.length === FAMILIES_BEFORE + 20`, which a later append broke; the
    // twenty are now held by name at their rows, a stronger claim than a count (RM8.9).
    expect(CANONICAL_FIXTURES.slice(FAMILIES_BEFORE, FAMILIES_BEFORE + TRANCHE.length)).toEqual(TRANCHE);
    expect(TRANCHE).toHaveLength(20);
    expect(NEW_WORDS[0]).toBe("floor_lamp");
    expect(NEW_WORDS.at(-1)).toBe("desk_pod");
    for (const w of NEW_WORDS) expect(hasFixtureGlyph(w), w).toBe(true);
    for (const w of NEAR_WORDS) {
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
    expect(words.test("furniture id=lamp1 floor_lamp at (0,0)"), "the guard sees the id= form").toBe(true);
    expect(words.test("furniture palm at (0,0)"), "the guard sees the bare form").toBe(true);
    // The showcase plans (RM8.5) name new words on purpose and are the only files skipped: a closed,
    // sorted list, each under `examples/showcase/` (so never one of the law's rows, which are the
    // top-level examples), each present and each naming a new word, or the exemption is not needed.
    expect([...SHOWCASE_PLANS].sort()).toEqual(SHOWCASE_PLANS);
    expect(new Set(SHOWCASE_PLANS).size).toBe(SHOWCASE_PLANS.length);
    for (const p of SHOWCASE_PLANS) {
      expect(p, "a showcase plan lives under examples/showcase/").toMatch(/^examples\/showcase\/[^/]+\.arch$/);
      expect(
        ROWS.map((r) => r.name),
        "a showcase plan is never a row of the law",
      ).not.toContain(p);
      expect(words.test(readFileSync(join(ROOT, p), "utf8")), `${p} names a new word`).toBe(true);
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

  it("the premise scan refuses a missing folder, so a renamed entry cannot make it vacuous", () => {
    // `git ls-files` lists nothing for a path that does not exist; the disk walk threw ENOENT.
    expect(() => shippedSources(ROOT, "no-such-dir")).toThrow(/no-such-dir is not a folder/);
    expect(() => shippedSources(ROOT, "README.md"), "a file is not a folder").toThrow(/is not a folder/);
    // A trailing separator names the same folder.
    const examples = shippedSources(ROOT, "examples");
    expect(examples.length).toBeGreaterThan(0);
    expect(shippedSources(ROOT, "examples/")).toEqual(examples);
    expect(shippedSources(ROOT, "examples\\")).toEqual(examples);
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
