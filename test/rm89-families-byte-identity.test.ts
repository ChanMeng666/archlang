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

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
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
  ["0fef2a3271d0208cb4e47b32ca2f112fa786fa3b9269b74b7c95793058b60abf", "examples/accessible.arch"], // net room stamps and basis note (was 1defb1a9)
  ["3edb64ccdd0ab6cd4c8a3ed9d8f0730c65001d8a949eb04a77380357ecbd5be8", "examples/aquarium.arch"], // Net stamp precision (was 3edb64cc). net room stamps and basis note (was 716e2346). RM9.45 round 4: half-up net rounding (was 21b55444)
  ["6d3442eebc0865bbc16f0d75a065f5b5a00b2af9f12c845199c21cd30884079a", "examples/attached.arch"], // net room stamps and basis note (was b65120c0)
  ["3d3ba90645955ba6bd49239f4faff5104b592029f95c3406d4816a31b628ac9d", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was fd5e2afd). net room stamps and basis note (was 66953696); CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  ["34b203fdd21428c84339e5b9a15445e2e88c212d09323716c79157349060d6ea", "examples/classroom-block.arch"], // net room stamps and basis note (was 56c76d32); SR7.37 (was 7bdbe984; tag fill)
  ["d21fd4a7f4dab2850efc8e77114c540818cad5ee0339e9e15951ffc3398f6544", "examples/clinic.arch"], // single rounding of room stamps (was d21fd4a7); net room stamps and basis note (was a04cf9ae); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4cc89ece). RM9.45 round 4: half-up net rounding (was d0f08e52)
  ["a4cf4f50827e30ec3080ba8446fb8232797b122a9a0d864cfb5bac0b5ae7e3b8", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 6b2e3a77). net room stamps and basis note (was b2a6c7ac); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ed3c8eae); CV11-examples (was 85fb5d78): example source edited (hob landings added)
  ["04e152b74eed595bc95436388bfbc98e6b8e6cc927e842464e0c6d3675305c06", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 8d1fc383). net room stamps and basis note (was b6792cfa); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was cef68fe0); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 52082cd9); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 878163e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 64fb062d); SR7.1 (was 6fdc202a; chains stand off the building, not the ground); SR7.37 (was a526e515; label mask); CV11-examples (was fbd2bd10): example source edited (hob landings added)
  ["72391eedda92d146593a76f51a1f5663105a498a0bff3bcb4ccd338dd70c93de", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 0faf6893). Net stamp precision (was 0faf6893). net room stamps and basis note (was dfa48b44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was adaaed7c); CV13 (was 54e3c3c5): example source edited (chairs added); CV11-examples (was 042a55e6): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 2819520d)
  ["7d602915b8cdfa5fe6a13641b156cb2d81e5acc9dfec5593f3f4ba72256cef62", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 87fd2007). net room stamps and basis note (was 64306dad); CV11-examples (was 4cc9df18): example source edited (hob landings added)
  ["ac12265e8b59966461463576c8b592cab2d2664780b23d59f57790249fa7054e", "examples/gallery-l.arch"], // Net stamp precision (was 2b463f5b). single rounding of room stamps (was ac12265e); net room stamps and basis note (was 258681d9)
  ["4438768e6191fa6371ac17c026cdd2a6f536c1c1d81161e8cca509eb0a6fc7dc", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was fe955cd9). RM9.133: balcony rail written out on its three free sides, none along the door (was 461d89c8); single rounding of room stamps (was 461d89c8); net room stamps and basis note (was 337e2800); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4ea6712e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was addd7232); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09f8bc99); SR7.73: lounger drawn along its length (was c3371f59); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 51d80d92); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 8b84dfbc); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 6d0ed42b); SR7.1 (was 8f9ac031; chains stand off the building, not the ground); SR7.37 (was 016d1381; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 2e7966b7)
  ["3c13eec54e6b6e3442caf197d76e9cec4dc65d69001886541403290f8f174e3b", "examples/garden-loft.arch"], // RM9.299: fridge redrawn (was f50787f9). net room stamps and basis note (was a6a83806); CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["52385097248ecc6227085c97d8cc8b3c1be6a5a5df996e2dc3d53e1c78f7dbf8", "examples/hexagon-pavilion.arch"], // net room stamps and basis note (was bfca72ce); CV13 (was 8bd6a37e): example source edited (chairs added)
  ["e9693cc168dd2e0cfe0df5e42f7a8cd858d0172d0d8ebf9b35eb7e12cbf1e6f2", "examples/hillside-villa.arch"], // RM9.299: dishwasher, dryer, fridge redrawn (was e06f4a10). net room stamps and basis note (was e8ebc133); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  ["df8fa2a6703d5e6ae27282ba1c4d350049b14f44848d97f70eb1adde03e5a68a", "examples/imports.arch"], // net room stamps and basis note (was 23e22d18); CV11-examples (was b3ed32c9): example source edited (hob landings added)
  ["2f4dcb6b48df92981818beb959680a02ad4af31c89880820a05f13281e8c8c5d", "examples/knob-flat.arch"], // net room stamps and basis note (was 843afb4e); CV11-examples (was d9a87f34): example source edited (hob landings added)
  ["37f18647c46a6ad11985f725d7ec09544cba80ea4ab8c60d4914582fb95b2476", "examples/laneway-house.arch"], // RM9.299: fridge redrawn (was 8a967c20). net room stamps and basis note (was 57dfcbbd); CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  ["9c2f14e915e023c28a53e63cd33d110807fffa66982f2258b35a1af27acc6c6d", "examples/library.arch"], // RM9.299: fridge redrawn (was d6f42b85). net room stamps and basis note (was 95bfcd62); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 632355c7); CV11-examples (was b8a131dd): example source edited (hob landings added)
  ["6b09e3f26078c07b72c3eb94923241de10a0a2bafc34d2381f12bfb87a3df202", "examples/materials.arch"], // net room stamps and basis note (was 5c36c400); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f7dd7ef9)
  ["3a9a953757573d58eeb3c006f896f33f6a69492e4aad2da2edd24eae717616eb", "examples/museum-wing.arch"], // net room stamps and basis note (was b82630a3)
  ["eeed84d3ec7a966ef895c49b78a7ad54c52a3907ad3e0dd6c212d9121db0a3b9", "examples/museum-wings.arch"], // net room stamps and basis note (was 25ce0b46)
  ["0d4065a808eb9c1d3c8d01e522e054f0e213189d0b07b35f381a7fef46f96660", "examples/museum.arch"], // Net stamp precision (was 0d4065a8). net room stamps and basis note (was ed71bbdd). RM9.45 round 4: half-up net rounding (was d3cf2d28)
  ["175abdf059b67f2c09058f95ab40d41e3cf0d3eee340df0c7d13ccceb962b837", "examples/one-room.arch"], // net room stamps and basis note (was 45f4b26a)
  ["6c09de8fba62488df8edab9a559587cc5224cddd142082e94410268ac7412c5c", "examples/parametric.arch"], // net room stamps and basis note (was bb69d8b2); RM-D228, RM9.124 (4) B (was bdfbfbe9): the example declares `paper A4 landscape`
  ["d941505ad42704a89908e764daaa16b962437ef6d87416405d29455e89543352", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was 2c87a225). single rounding of room stamps (was 2c87a225); net room stamps and basis note (was e26378b3); SR7.37 (was 3e8f017a; tag fill); CV11-examples (was de77b7b0): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was a8270a64)
  ["3d79ae8c6cf193f51619e415d33cfdd198fbd49a3541976805c3d817bfbcf019", "examples/relational.arch"], // RM9.299: fridge redrawn (was ffbacf13). net room stamps and basis note (was dd1ef77b); CV11-examples (was 438ead3b): example source edited (hob landings added)
  ["d60d8dc4e3fd553902b6ee1940974ef03ac7b28323305af41d6db299702d3851", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 541dc434). net room stamps and basis note (was 569d3f5f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 31f6991e); SR7.32 (was 982eeb5c); SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  ["92730e3827d491b18a52f339e74e1faf3102218461da8eb560f5c9e391a5111b", "examples/sheet-notes.arch"], // issued sheet note (was 8aa43f24); net room stamps and basis note (was e63aa1e2); SR7.37 (was 157e38a1; tag fill)
  ["4ff1b16ec8b7b686299f601b448d0d98e77e2bc2e83fd2a0fd0c6e23c62b4ad0", "examples/studio.arch"], // RM9.299: fridge redrawn (was d2e8dd20). net room stamps and basis note (was a8312d30); CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  ["76632a0eb539574751c6801cced97fef530d4a3957d352f7e9b08f9249953bcf", "examples/terrace-row.arch"], // RM9.299: fridge redrawn (was 8018826c). Net stamp precision (was 73415ca9). single rounding of room stamps (was 8018826c); net room stamps and basis note (was 8401b7ca); CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  ["9958d0a5bd4d964bfdc21fe897db4b4f80ae069502052b9154ecac96a1236525", "examples/themed.arch"], // net room stamps and basis note (was 69248516)
  ["e74dc11f0b838a55eeb4b3721048aa6ac1f66222ae32d0ef45e97220b6665626", "examples/tiny-house.arch"], // RM9.299: fridge redrawn (was 13e89953). net room stamps and basis note (was 299fef3d); CV11-examples (was 1183ede6): example source edited (hob landings added)
  ["5cfa2f844b86d99340444173f4afd1b1dce8abab5a75720d810f1c3507d2a63b", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was 5c60b7f2). net room stamps and basis note (was e175ea40); SR7.38 (was c0376570; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  ["75a5e8795ec8380af2cd726a5118d7a882f709a68e335ba9ef39fb9d5c41961d", "examples/transit-hall.arch"], // net room stamps and basis note (was 7d968036)
  ["6daebc950c6e4418fa8eb978b35b7a23a6b3743dd4a0eee74a9415477c373c1b", "examples/turning-stair.arch"], // net room stamps and basis note (was bb52787a); SR7.38 (was 6e3014ee; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  ["c4d67a7fa19ab2b55e7a8748bb9e54b39ef09610de9e02e48c27128698d0780a", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was 93af68ba). net room stamps and basis note (was d30eb81f); CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  ["f2f5f240b7578aead50da6caf1c907aedffd3db4663f70de93c4f9a1651789ca", "examples/two-storey.arch"], // RM9.299: fridge redrawn (was f7485dbb). net room stamps and basis note (was 913f2cb9); RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["975698f1cb3614fd3a8bfef6a536d03d472414c560d30eaf298d4b980e8db611", "inline:families-before-rm89-legend"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cf317ba5). net room stamps and basis note (was 40dbc88b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b4fbce24); SR7.8 (was a1ade8ea): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is a1ade8ea again; CV11 (was 878ef154): W_HOB_NO_LANDING registered
  ["5b8ae47219e4afaad6a0ccc5f023a056e85cfaeae73e45d37b7c1889a2615142", "inline:rm89-near-words"], // net room stamps and basis note (was 8843ef1c)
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
    }, 30_000);
  }
});
