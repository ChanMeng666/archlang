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
 *   exception is `SHOWCASE_PLANS` (`test/helpers/showcase-plans.ts`, card RM8.5; since card SR2
 *   every `.arch` under `examples/showcase/`, derived from the directory): plans that show the new
 *   families on purpose. They are never rows (the rows are the top-level examples), so the law's
 *   statement, rows and baseline are unchanged; only the premise's coverage narrows, by exactly
 *   that directory.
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

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { FIXTURE_CATEGORIES, hasFixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { canonicalFixture } from "../src/elements/fixture-families.js";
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
  ["0fef2a3271d0208cb4e47b32ca2f112fa786fa3b9269b74b7c95793058b60abf", "examples/accessible.arch"], // net room stamps and basis note (was 1defb1a9)
  ["3edb64ccdd0ab6cd4c8a3ed9d8f0730c65001d8a949eb04a77380357ecbd5be8", "examples/aquarium.arch"], // Net stamp precision (was 3edb64cc). net room stamps and basis note (was 716e2346). RM9.45 round 4: half-up net rounding (was 21b55444)
  ["6d3442eebc0865bbc16f0d75a065f5b5a00b2af9f12c845199c21cd30884079a", "examples/attached.arch"], // net room stamps and basis note (was b65120c0)
  ["c961bdd5f41540d56a160c2cb1536be57b8e12b44e6058a56ab20a4bf2037918", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was fd5e2afd). net room stamps and basis note (was 66953696); CV13 (was 49d92a00): example source edited (chairs added); CV11-examples (was 385eb047): example source edited (hob landings added)
  ["747ac1e51d5ebf466941642d4c5837ea609423045b8a2b8487429ec7a5e6cbb9", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 34b203fd). net room stamps and basis note (was 56c76d32); SR7.37 (was 7bdbe984; tag fill)
  ["d21fd4a7f4dab2850efc8e77114c540818cad5ee0339e9e15951ffc3398f6544", "examples/clinic.arch"], // single rounding of room stamps (was d21fd4a7); net room stamps and basis note (was a04cf9ae); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4cc89ece). RM9.45 round 4: half-up net rounding (was d0f08e52)
  ["f2a2911ff356502193321fa1eda0ee192fcfcd6b9b1d90eefc2e194015b08f30", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 6b2e3a77). net room stamps and basis note (was b2a6c7ac); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ed3c8eae); CV11-examples (was 85fb5d78): example source edited (hob landings added)
  ["22673f9a13170528d02b15e545aaf75c6c60bb2c18615765e6ea4410e30ee46e", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 8d1fc383). RM9.299: bunk_bed and crib redrawn (was 0862fbce); net room stamps and basis note (was b6792cfa); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was cef68fe0); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 52082cd9); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 878163e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 64fb062d); SR7.1 (was 6fdc202a; chains stand off the building, not the ground); SR7.37 (was a526e515; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was fbd2bd10): example source edited (hob landings added)
  ["ced11e08a1a80aaf45fa8744a19118c607437789336fb4c0b44c965c5a744f97", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 0faf6893). Net stamp precision (was 0faf6893). net room stamps and basis note (was dfa48b44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was adaaed7c); CV13 (was 54e3c3c5): example source edited (chairs added); CV11-examples (was 042a55e6): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 2819520d)
  ["fb4520d3580e15ff2978d381ae37b06ecea9f8b427e0a81f4271d64752fbd846", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 87fd2007). RM9.299: vanity redrawn (was 309d2af2); RM9.299: the bidet redrawn (was 99fcf847); net room stamps and basis note (was 64306dad); CV11-examples (was 4cc9df18): example source edited (hob landings added)
  ["ac12265e8b59966461463576c8b592cab2d2664780b23d59f57790249fa7054e", "examples/gallery-l.arch"], // Net stamp precision (was 2b463f5b). single rounding of room stamps (was ac12265e); net room stamps and basis note (was 258681d9)
  ["d8d699bce800ad08e785b43c495740b702fa7dff4513e1b3dcea0a9a0083f5c7", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was fe955cd9). RM9.299: the bicycle redrawn (was 5c54719f); RM9.133: balcony rail written out on its three free sides, none along the door (was 461d89c8); single rounding of room stamps (was 461d89c8); net room stamps and basis note (was 337e2800); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 4ea6712e); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was addd7232); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09f8bc99); SR7.73: lounger drawn along its length (was c3371f59); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 51d80d92); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 8b84dfbc); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 6d0ed42b); SR7.1 (was 8f9ac031; chains stand off the building, not the ground); SR7.37 (was 016d1381; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was f751c9de); CV11-examples (was 5d5e7b26): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 2e7966b7)
  ["f88ac0e87a57557ae6d5f3ffaf91e97304ddecb398be612df7a559dcf27e05b1", "examples/garden-loft.arch"], // RM9.438: example source edited (was 9a7d4fe4). RM9.299: fridge redrawn (was f50787f9). net room stamps and basis note (was a6a83806); CV13 (was 4b4d7b00): example source edited (chairs added); CV11-examples (was 55957d57): example source edited (hob landings added)
  ["eaff6cd9c862808523df3e51b91bd6b9e89717fc3e222aa7bd33188182067d22", "examples/hexagon-pavilion.arch"], // RM9.367: remove duplicate φ6000 (was 52385097). net room stamps and basis note (was bfca72ce); CV13 (was 8bd6a37e): example source edited (chairs added)
  ["dd250c54c48a98018e96c34abace666bbcff16284bd87466501f4f3df8b07967", "examples/hillside-villa.arch"], // RM9.299: dishwasher, dryer, fridge redrawn (was e06f4a10). net room stamps and basis note (was e8ebc133); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 3b2840c1); SR7.73: lounger drawn along its length (was af9a8542); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 61f4a6be); SR7.1 (was 41e2159a; chains stand off the building, not the ground); SR7.37 (was 4494e993; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was a7f940b3); CV11-examples (was 24c97182): example source edited (hob landings added)
  ["df8fa2a6703d5e6ae27282ba1c4d350049b14f44848d97f70eb1adde03e5a68a", "examples/imports.arch"], // net room stamps and basis note (was 23e22d18); CV11-examples (was b3ed32c9): example source edited (hob landings added)
  ["2f4dcb6b48df92981818beb959680a02ad4af31c89880820a05f13281e8c8c5d", "examples/knob-flat.arch"], // net room stamps and basis note (was 843afb4e); new example (P4, the knobs example); CV11-examples (was d9a87f34): example source edited (hob landings added)
  ["6082956306630d94ba7dd29ce4fbe54e95602b2b84e5175d52eef98b2f0ca7dc", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was a6356afc). RM9.299: fridge redrawn (was 8a967c20). net room stamps and basis note (was 57dfcbbd); CV13 (was b9093b92): example source edited (chairs added); CV11-examples (was 1381be2e): example source edited (hob landings added)
  ["aa862393467b52b8560ff891143bf4a0b72d52e9a15f3cb6910e8444a764ac43", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 9f0141e2). RM9.299: fridge redrawn (was d6f42b85). net room stamps and basis note (was 95bfcd62); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 632355c7); CV11-examples (was b8a131dd): example source edited (hob landings added)
  ["e6264431ae4a0f53dc35db74fba4360a9ec3d7da77f670a5a6529518b36b4c0f", "examples/materials.arch"], // net room stamps and basis note (was 5c36c400); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f7dd7ef9); RM9.424: the corner of two walls is mitred (was 6b09e3f2); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was fb9e573b)
  ["3a9a953757573d58eeb3c006f896f33f6a69492e4aad2da2edd24eae717616eb", "examples/museum-wing.arch"], // net room stamps and basis note (was b82630a3)
  ["bc8da8574391e9ad637a16f33ad06e27a98b247d8f4e14a84ed6358e7b7805f2", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was eeed84d3). net room stamps and basis note (was 25ce0b46)
  ["0d4065a808eb9c1d3c8d01e522e054f0e213189d0b07b35f381a7fef46f96660", "examples/museum.arch"], // Net stamp precision (was 0d4065a8). net room stamps and basis note (was ed71bbdd). RM9.45 round 4: half-up net rounding (was d3cf2d28)
  ["175abdf059b67f2c09058f95ab40d41e3cf0d3eee340df0c7d13ccceb962b837", "examples/one-room.arch"], // net room stamps and basis note (was 45f4b26a)
  ["6c09de8fba62488df8edab9a559587cc5224cddd142082e94410268ac7412c5c", "examples/parametric.arch"], // net room stamps and basis note (was bb69d8b2); RM-D228, RM9.124 (4) B (was bdfbfbe9): the example declares `paper A4 landscape`
  ["0073b923804b96abdec25ee6dcc4e47b9ac20fc6e7b3778d1e69cee514632140", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was 2c87a225). single rounding of room stamps (was 2c87a225); net room stamps and basis note (was e26378b3); SR7.37 (was 3e8f017a; tag fill); CV11-examples (was de77b7b0): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was a8270a64)
  ["484a0bd74ef73529ec655d0d19036ff025a8f481d9ae8cd754cd68d2577ca895", "examples/relational.arch"], // RM9.299: fridge redrawn (was ffbacf13). net room stamps and basis note (was dd1ef77b); CV11-examples (was 438ead3b): example source edited (hob landings added)
  ["e1330788e40f73caa32b359dbe133a426543032e80cb3cb1fed1d9c6c2a9494f", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 541dc434). net room stamps and basis note (was 569d3f5f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 31f6991e); SR7.32 (was 982eeb5c); SR.15 (was 131d7956); CV13 (was e034f7f8): example source edited (chairs added); CV11-examples (was bbbdef1a): example source edited (hob landings added)
  ["92730e3827d491b18a52f339e74e1faf3102218461da8eb560f5c9e391a5111b", "examples/sheet-notes.arch"], // issued sheet note (was 8aa43f24); net room stamps and basis note (was e63aa1e2); SR7.37 (was 157e38a1; tag fill)
  ["263188421ddea80325e226e48eff148943237baa75723d8a3b57f14736f124c5", "examples/studio.arch"], // RM9.299: fridge redrawn (was d2e8dd20). net room stamps and basis note (was a8312d30); CV11-examples (was 1d9c8a9a): example source edited (hob landings added)
  ["83e0718dd30f6302f7a6b9f383a94e6cc44fcb54ca075b71b6e325b49deb1e95", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was be601957). RM9.299: fridge redrawn (was 8018826c). Net stamp precision (was 73415ca9). single rounding of room stamps (was 8018826c); net room stamps and basis note (was 8401b7ca); CV08 (was 7784e0a7): example source edited (sofa turned to face the room); CV11-examples (was c43011c1): example source edited (hob landings added)
  ["2e80973fa324041d27623c1c47c493abe19d811f3bab2514c1790944be5bbc02", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 9958d0a5). net room stamps and basis note (was 69248516)
  ["0fae2ba82d8bfe2e36b911bd5a9b962e01b536851dadfc3744c15b34fb1bdcf1", "examples/tiny-house.arch"], // RM9.438: example source edited (was dbec06b2). RM9.299: fridge redrawn (was 13e89953). net room stamps and basis note (was 299fef3d); CV11-examples (was 1183ede6): example source edited (hob landings added)
  ["3002260c528705a30212687a1bc698e1a9aa4404fa540714ef3920e12dfdb443", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was 5c60b7f2). net room stamps and basis note (was e175ea40); SR7.38 (was c0376570; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3b76fb02): example source edited (chairs added); CV08 (was 067489db): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d33a7ae4); CV11-examples (was d53b3a4b): example source edited (hob landings added)
  ["75a5e8795ec8380af2cd726a5118d7a882f709a68e335ba9ef39fb9d5c41961d", "examples/transit-hall.arch"], // net room stamps and basis note (was 7d968036)
  ["6293536e694170f5d353622ddbf0ca9a432ca4201b0962d902162cc322becbb5", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 6daebc95). net room stamps and basis note (was bb52787a); SR7.38 (was 6e3014ee; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9914c01d)
  ["4539910ef43e9e537aec9f5b84c21befee76a21296d7e3af07ffe380ae4b49ba", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was 93af68ba). net room stamps and basis note (was d30eb81f); CV13 (was 1e2e65d0): example source edited (chairs added); CV11-examples (was 5befb53f): example source edited (hob landings added)
  ["2b6079120e3f4d8189da15339ec8c5254bac2b717730a337eb12076956217254", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was 9189c4a4). RM9.438: example source edited (was c5b613b0). RM9.299: fridge redrawn (was f7485dbb). net room stamps and basis note (was 913f2cb9); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was c309fa15): example source edited (hob landings added)
  ["0d4f40cee746bcc90b16d57dcd11a8852daebe327c3f6202ac3cf4adc367a3ce", "inline:families-before-legend"], // RM9.551: lint hints name a change that was tried (was dcdc0eb7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3c630e9f). RM9.299: bunk_bed, crib and vanity redrawn (was f637eb86); RM9.299: the bicycle redrawn (was 123c89ba); RM9.299: the bidet redrawn (was 024bda2f); net room stamps and basis note (was 394d10ec); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3dff5e86); SR7.8 (was 20f6d2fd): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is 20f6d2fd again; CV11 (was 6a37557b): W_HOB_NO_LANDING registered
  ["f40dbe719660808763f9722f42de8df6789fc72d0ad60a2b3cf3729da15b6862", "inline:near-words"], // net room stamps and basis note (was 6f9b9f86); AL4: the row edited, see the header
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
    // The showcase plans (RM8.5) name new words on purpose and are the only files skipped: since
    // card SR2 the whole `examples/showcase/` directory, derived from it (sorted, each under it, so
    // never one of the law's rows, which are the top-level examples). One plan of it naming no new
    // word is no longer a reason to drop it (it shows other families); the set as a whole must name
    // one, or the exemption is not needed.
    expect(SHOWCASE_PLANS.length).toBeGreaterThan(0);
    expect([...SHOWCASE_PLANS].sort()).toEqual(SHOWCASE_PLANS);
    expect(new Set(SHOWCASE_PLANS).size).toBe(SHOWCASE_PLANS.length);
    for (const p of SHOWCASE_PLANS) {
      expect(p, "a showcase plan lives under examples/showcase/").toMatch(
        /^examples\/showcase\/(?:[^/]+\/)*[^/]+\.arch$/,
      );
      expect(
        ROWS.map((r) => r.name),
        "a showcase plan is never a row of the law",
      ).not.toContain(p);
    }
    expect(
      SHOWCASE_PLANS.some((p) => words.test(readFileSync(join(ROOT, p), "utf8"))),
      "the showcase set names a new word",
    ).toBe(true);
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
    }, 30_000);
  }
});
