/**
 * The `rendered` theme (visual-assets card V4; ADR 0023, the 2026-11-04 amendment).
 *
 * 1. **The byte-identity law.** Every shipped example and the inline rows of
 *    `test/helpers/rendered-theme-law.ts`, under the default and each of the four themes that existed before
 *    `rendered`, draw, describe, lint and diagnose exactly as they did. Each row is
 *    {@link themeLawDigest}, **measured against `src/` at `241fbfc3`** (`main` before the theme) by
 *    the law's own body, run with that tree's compiler and themes. A digest moving is a finding to
 *    explain before it is a diff to re-measure.
 * 2. **A theme draws only.** Under `rendered` — as a `CompileOptions.theme` and as the plan's own
 *    `theme rendered` — `describe()`, `lint()` and `compile().diagnostics` equal the default's.
 * 3. **The family→material table** covers every canonical family exactly, aliases resolve through
 *    their family, and the export from the package root is that table itself.
 * 4. **Tints are fills only.** Under `rendered`, every symbol draws the same nodes, geometry, pens
 *    and strokes as `rendered` with its tints removed; only a fill may differ, and only to the tint
 *    of the family's own material. The outline ink keeps at least 3:1 on every tint.
 * 5. **An author's one furniture colour wins** over the tints (`theme rendered { furniture … }`,
 *    `style furniture { fill … }`, a later `CompileOptions.theme` naming another base).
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
import { describe as suite, expect, it } from "vitest";
import * as core from "../src/index.js";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { defaultFootprint } from "../src/fixtures-catalog.js";
import {
  FIXTURE_CATEGORIES,
  FIXTURE_FAMILY_MATERIALS,
  type FixtureMaterial,
  fixtureGlyph,
} from "../src/elements/fixtures-glyphs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { FIXTURE_MATERIALS } from "../src/elements/fixture-families.js";
import { canonicalFixture, familyMaterials } from "../src/elements/fixture-families.js";
import { glyphCtx, parseHexColor, symbolInk } from "../src/elements/glyph-lib.js";
import type { SceneNode } from "../src/scene.js";
import { DEFAULT_THEME, mergeTheme, sanitizeTheme, THEMES, type Theme } from "../src/theme.js";
import type { World } from "../src/world.js";
import { GRID_ON_MAIN } from "./handedness-grid-baseline.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import {
  LEGACY_THEMES,
  MEASURED_FAMILIES,
  perThemeDigests,
  type ThemeLawApi,
  themeLawDigest,
  themeLawRows,
} from "./helpers/rendered-theme-law.js";

const sceneOf = () =>
  compile(`plan "G" { units mm room id=r at (0,0) size 4000x3000 label "R" }`, { noCache: true }).scene!;

const API: ThemeLawApi = { compile, describe, lint, themes: THEMES };
const ROWS = themeLawRows(ROOT, CANONICAL_FIXTURES);
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Measured at `241fbfc3` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ac74760a).
  ["a06eba9d0c3cc41a1b50b9b4a97cbf4d3261d1eace610a09c884e2ebd4bea0bb", "examples/accessible.arch"], // net room stamps and basis note (was 7c828f62)

  // RM9.630: parallel jambs on curved doorways (was e3e17612).
  ["5b6f0eb5e0be3d58235bca14800b218d0b156ab2412facce51ead08425f74c97", "examples/aquarium.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 14be22ef). Net stamp precision (was 14be22ef). net room stamps and basis note (was f0c7c61e). RM9.45 round 4: half-up net rounding (was d85c4e88)

  ["6786f684d55016db42fb0c56b29cc0f975c07cf2dd994bc6812fdf406f79e094", "examples/attached.arch"], // net room stamps and basis note (was 4bca852d)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8831520b).
  ["33c4027a92564b309707fd1a9d9eef606ebdf775f166cc56a06467bd12287262", "examples/bungalow.arch"], // RM9.949 (was 8831520b); RM9.621: the wall-thickness figures leave the floor for one line of words (was c1cb0d03). RM9.299: fridge redrawn (was a0a7967f). net room stamps and basis note (was 22a74516); CV13 (was bbac7be3): example source edited (chairs added); CV11-examples (was 660fc41f): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was a34f57a1).
  ["a29d60aaa2d5bc54a873a07a66fbb50cdf37c7bfea0366d206038d030e660021", "examples/classroom-block.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fc9a2b50). RM9.510: a free wall end stops on its last point (was 6b619300). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 954cfd0a). net room stamps and basis note (was 49800e96); SR7.37 (was c19f4ae4; tag fill)

  // RM9.667: round deducted stamps once (was 5e4fc35c).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3467281e).
  ["e6ab684790ece64e626070a3af0b279fb63bc41d91f6ce609bbd34191d76d931", "examples/clinic.arch"], // RM9.949 (was 3467281e); RM9.621: the wall-thickness figures leave the floor for one line of words (was dbeba84f). single rounding of room stamps (was dbeba84f); net room stamps and basis note (was c1b269ce); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4e386077). RM9.45 round 4: half-up net rounding (was 4c3b7cea)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0fd88fba).
  ["9f38fab5a659fac30a0226a3b5f67a6fefeda901a03b40050227ff17f7581f99", "examples/corner-cafe.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was a02b673b). RM9.299: fridge redrawn (was 9971c07f). net room stamps and basis note (was 7f7072e6); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 99fbf058); CV11-examples (was 0ff8f3ad): example source edited (hob landings added)

  // RM9.347: courtyard-family bedroom window moved along the wall (was ef38b886).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3d5fa7f1).
  ["cff00787c206c01abfeac8395b17c4fcae47bbd541daacea02636d0e7333e72b", "examples/courtyard-family.arch"], // RM9.949 (was 3d5fa7f1); RM9.299: fridge redrawn (was 9b91d712). RM9.299: bunk_bed and crib redrawn (was 4440ccb4); net room stamps and basis note (was d3230215); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 2d6878cd); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 777f9c0c); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 25bebe9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 4e37c9e0); SR7.1 (was 946dc33a; chains stand off the building, not the ground); SR7.37 (was 2c48d0cb; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 281a83d2): example source edited (hob landings added); RM9.613: a door onto a walled-in court is no entrance (was 34d9ac76)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 25d8d1f2).
  ["8e5ce2d2ea82af13aba9137348c96ef067c9164cf7afd2d35fddd4cf915ea7a0", "examples/courtyard-house.arch"], // RM9.949 (was 25d8d1f2); RM9.621: the wall-thickness figures leave the floor for one line of words (was 832bbdf8). RM9.299: fridge redrawn (was 095f7c9d). Net stamp precision (was 095f7c9d). net room stamps and basis note (was 49b8f003); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 772bc206); CV13 (was 15c1cd92): example source edited (chairs added); CV11-examples (was 59ba7ade): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was ec457fa5)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 84d19ab1).
  ["7eff33a685527ee1f45a45b5c50eed4e7e8f35d742b062db98f267aaa2faf24b", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 057b8e40). RM9.299: vanity redrawn (was 7d38fe8c); RM9.299: the bidet redrawn (was 25dbb865); net room stamps and basis note (was 05c77a5f); CV11-examples (was fe320765): example source edited (hob landings added)

  // RM9.667: round deducted stamps once (was aec055c5).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6d9df300).
  ["255f70fdd19874b101598eddca8da8d687f7952a0f78099cc71ef7075d7ea69c", "examples/gallery-l.arch"], // RM9.820: overall size rounded to 0.01 mm (was 6d9df300). RM9.621: the wall-thickness figures leave the floor for one line of words (was 9eeeb177). Net stamp precision (was 5ecd83cf). single rounding of room stamps (was 9eeeb177); net room stamps and basis note (was 7c2d19e3)

  // RM9.667: round deducted stamps once (was 1dc2f919).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b885b72d).
  ["31ee230e423b70ae8d038d396ea1a66c8e2ef9cc300a8e580d4e217067d46677", "examples/garden-house.arch"], // RM9.949 (was b885b72d); RM9.735: pool fence over lawn (was 5accb599). RM9.299: dryer, fridge redrawn (was 612a8ebf). RM9.299: the bicycle redrawn (was 1356c7ce); RM9.133: balcony rail written out on its three free sides, none along the door (was 09b97f60); single rounding of room stamps (was 09b97f60); net room stamps and basis note (was 933b2d54); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 0dfdc40f); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 76ee3daa); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 98e20890); SR7.73: lounger drawn along its length (was ed7d672e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bacba1b); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 04e7fef3); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was feca2846); SR7.1 (was 56cc6460; chains stand off the building, not the ground); SR7.37 (was 3cff226e; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5e8ad002); CV11-examples (was 5b1833f6): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was cc720daa)

  ["a4e665abc71bba6d9f7899abe4d0d92d473e84e613c94fdd13eaf24e67174e28", "examples/garden-loft.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 965214cd). RM9.438: example source edited (was 9eca01ea). RM9.299: fridge redrawn (was 84b6c478). net room stamps and basis note (was 7a2b75cc); CV13 (was f878ff2a): example source edited (chairs added); CV11-examples (was 05a0e987): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was b57f6aa7).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9abf0ce6).
  // RM9.1103: this example's sliding door writes `slide right` (was 1190f771).
  ["baa2c895e3d97b6c0b4147670827a7a6b8badedcdd4bd5e931b849b209bf40f1", "examples/hexagon-pavilion.arch"], // RM9.949 (was 9abf0ce6); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was cc3ef65b). RM9.510: a free wall end stops on its last point (was 061b3c59). RM9.367: remove duplicate φ6000 (was 8ab0f685). net room stamps and basis note (was ae8ee0fe); CV13 (was 2184afc6): example source edited (chairs added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 64b796c1).
  // RM9.936 (RM-D487, was 64b796c1): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was ffaea272): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was ffaea272): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was eb5d60eb).
  // RM9.1069: the opening over a stair is drawn over it (was 0ce7d6cc).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 40ec06da).
  ["a7bf06deb813ae3056623481e01f1bd4f71cc705bcfd227f55ff1a4c0613795b", "examples/hillside-villa.arch"], // RM9.1013: a `sofa_l` is checked by the L it draws (was 60071f9e). RM9.621: the wall-thickness figures leave the floor for one line of words (was 1f4f6c00). RM9.299: dishwasher, dryer, fridge redrawn (was 2baa07d4). net room stamps and basis note (was 8a050d75); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0c80acc9); SR7.73: lounger drawn along its length (was 4bb92d13); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 212b1b7b); SR7.1 (was dab9cf9d; chains stand off the building, not the ground); SR7.37 (was 1789ffcc; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c4da52d8); CV11-examples (was a4e589c2): example source edited (hob landings added)

  ["4fdacb6490a3391f4cbb3f5092c65356c812113df6116802fe7b30612099df59", "examples/imports.arch"], // net room stamps and basis note (was ef1de107); CV11-examples (was dcc2b467): example source edited (hob landings added)

  // RM9.347: knob-flat bedroom window moved to the right wall (was d036f66d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cb60db70).
  ["fe9bc2e93f1c46b6527bce1905cabc506986c4829683dee1c3f9503acb74479a", "examples/knob-flat.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was e0938da1). net room stamps and basis note (was e258ea7a); new example (P4, the knobs example); CV11-examples (was 54ef5cae): example source edited (hob landings added)

  ["adc3910841381597bc0e2d3d6d8db1410068e97e7def44f952a271694aa047c0", "examples/laneway-house.arch"], // RM9.949 (was 658e7e34); RM9.621: the wall-thickness figures leave the floor for one line of words (was b79904c2). RM1.5b: the north arrow's last decimal rounds a half away from zero (was 05525c65). RM9.299: fridge redrawn (was a953fd10). net room stamps and basis note (was 2f6fb021); CV13 (was 9216c7fc): example source edited (chairs added); CV11-examples (was c8fc6c43): example source edited (hob landings added)

  // RM9.630: parallel jambs on curved doorways (was d08abd43).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e5b6df5f).
  ["6b47125e8a38f05130a05de7529ded4f56a51e1d736f88832ced308cf94c5261", "examples/library.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4f3169d7). RM9.367: remove duplicate R8000 and φ16000 (was f0cd2165). RM9.299: fridge redrawn (was 6fd85c98). net room stamps and basis note (was 3b688e56); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 39bf1331); CV11-examples (was e2c4c9a0): example source edited (hob landings added)

  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 975d8d4f).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fa6deaca).
  ["6f03d85c9d52da35499f316b56fd4f182306f9851b2101125e24245d53b7b79c", "examples/materials.arch"], // RM9.949 (was fa6deaca); RM9.621: the wall-thickness figures leave the floor for one line of words (was 388397e1). net room stamps and basis note (was bbcd18ba); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e7c86098); RM9.424: the corner of two walls is mitred (was 7f6e6f32); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 493dbb7d)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1fadeec2).
  ["3d124ec5226e52f29a0380898dd8b22f3a19484364f5c78f1a4fbfbd0854bf0f", "examples/museum-wing.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c01b345a). net room stamps and basis note (was 5012abb6)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8415b62b).
  ["6d2ca66358e711823141b44f016a6c2cf4c6f82e7526e59913e4910c0608ac8c", "examples/museum-wings.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 7d1494c1). RM1.3c: museum-wings' two main leaves are one doorway (was f558d882). net room stamps and basis note (was 82e7a2f4)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was e9280a6a).
  ["f6ff06ebd58fb702d94dcae5a28de943d8df063ccbd2abac2ece22d68f55e34b", "examples/museum.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4b49694d). Net stamp precision (was 4b49694d). net room stamps and basis note (was baf86b84). RM9.45 round 4: half-up net rounding (was c959bbc2)

  ["b9efdb8ac630eaa3aa0c88ca25262ea700dae0847be15c40a4acbbdebeffa2b2", "examples/one-room.arch"], // net room stamps and basis note (was 1a39f73a)

  ["a78fd25f92e71839a1574d738282ebe6436d4d23fbed2deca8df0811cd4fd6ff", "examples/parametric.arch"], // net room stamps and basis note (was f029b53c); RM-D228, RM9.124 (4) B (was 6cf458eb): the example declares `paper A4 landscape`

  // RM9.667: round deducted stamps once (was 68b38bf8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 71418263).
  ["4a3f94b027afac1f8ca4d47c0465cea5edef0ae67670924ddc021630c6265914", "examples/practice-office.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 944219e0). RM9.299: fridge redrawn (was 04732266). single rounding of room stamps (was 04732266); net room stamps and basis note (was 3514d32a); SR7.37 (was 292c2812; tag fill); CV11-examples (was b2069358): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 41651187)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 90e16178).
  ["5d8f9dffcdcea350ea7529add4ded18a89804db5f02f67503a93deacf788ef3d", "examples/relational.arch"], // RM9.299: fridge redrawn (was ee43d613). net room stamps and basis note (was 247e5e65); CV11-examples (was e69cb131): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was ee08328a).
  ["370e4cf51769747fdd48d0c49884ab37e1b69046c6734857dd547eb806abccb2", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 2648fa96). net room stamps and basis note (was dbda239f); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1e8d709c); SR7.32 (was 38b23eb6); SR.15 (was 50a972fd); CV13 (was a79c8cfd): example source edited (chairs added); CV11-examples (was 00f7e303): example source edited (hob landings added)

  ["58fa0351365db41afc56bc65ece23fd6da833a6333b714ed99439a28726c2f81", "examples/sheet-notes.arch"], // RM9.949 (was 2c559c70); RM9.621: the wall-thickness figures leave the floor for one line of words (was 65d2b66f). issued sheet note (was be069a70); net room stamps and basis note (was 53916d47); SR7.37 (was 9b7a2d16; tag fill)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 04f72cfd).
  ["002871b8d2f19c9f3dfa366fa4479975de0f0b2dcca35ad6acdfe5b6c89686c7", "examples/studio.arch"], // RM9.299: fridge redrawn (was 58e7e703). net room stamps and basis note (was c9c9d9a8); CV11-examples (was 58bfb74a): example source edited (hob landings added)

  // RM9.667: round deducted stamps once (was 86426459).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 75ed573c).
  ["95a5f69d0011c89b0c069d7f46447eae5b80026db3ce55d424ce50c6cd2eb767", "examples/terrace-row.arch"], // RM9.949 (was 75ed573c); RM1.5b: the north arrow's last decimal rounds a half away from zero (was ca5222da). RM9.299: fridge redrawn (was ebfff48a). Net stamp precision (was 59471894). single rounding of room stamps (was ebfff48a); net room stamps and basis note (was 08405d3e); CV08 (was d311b42f): example source edited (sofa turned to face the room); CV11-examples (was 7aaf67c6): example source edited (hob landings added)

  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was c53e12a5).
  ["94f67b9f422dadecffcaf34c572655d4c5f0389dc1b4355d800018e599eff330", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 5dcfe181). net room stamps and basis note (was 98dc578f)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6cdb3345).
  ["550aa3c0840d3ede1cdd619290167acc9324962ae5fd303c97b11ae5c992cfca", "examples/tiny-house.arch"], // RM9.438: example source edited (was fd32050e). RM9.299: fridge redrawn (was 76f41ad8). net room stamps and basis note (was c6df17b7); CV11-examples (was 9691a3cc): example source edited (hob landings added)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was 42cf221a).
  ["015991d203826126b3f7e178e72756e3f393c05c6e532368c96164bfaf8d28e1", "examples/townhouse.arch"], // RM9.949 (was 42cf221a); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 7f986536). RM9.299: fridge redrawn (was 1ff18a1b). net room stamps and basis note (was c67d6777); SR7.38 (was 736cea40; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 99d00adc): example source edited (chairs added); CV08 (was dbae02ed): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b20c150c); CV11-examples (was 2202f212): example source edited (hob landings added)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 9afc84f9).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 6d138c72).
  ["8493c6c75468347cc0b93a810752377a46a1c2808dc844812a6b348de3ff968a", "examples/transit-hall.arch"], // RM9.949 (was 6d138c72); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was ed60c38c). net room stamps and basis note (was bd690a3b)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was c9b191c4).
  ["32e31931fcb1fd75199945fa990f77abe55709be34092d99474dd0727c09ae47", "examples/turning-stair.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0eec65b2). RM9.516: a default sill is marked `sill_default` (was df43acb3). net room stamps and basis note (was 03a70056); SR7.38 (was b8a1663c; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 2b978c23)

  // RM-D488: `detourRatio` counts from the door's inner wall face (was ca3f1c59).
  ["17364d2e7f26d5584a3032d49d78c5edde0226a14c167637ebd190a0715956fd", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was 93cafa13). net room stamps and basis note (was 2359250e); CV13 (was caf049e3): example source edited (chairs added); CV11-examples (was a8f1f8b2): example source edited (hob landings added)

  ["a7cda679a0168bcb1b4ad68870d70fc1d2520f12b0949cf90fb9345adb7be422", "examples/two-storey.arch"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 33d7388f). RM9.516: a default sill is marked `sill_default` (was 6d563c81). RM9.438: example source edited (was be947699). RM9.299: fridge redrawn (was 9ff2776d). net room stamps and basis note (was 46060513); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 48ac5c2d): example source edited (hob landings added)

  ["128071cc1dbb5ba19a9afa83c86cd559b5ba02e0ed3e095b772ccb54fc29da36", "inline:every-family-1:50"], // RM9.551: lint hints name a change that was tried (was 9eac2498). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was f7812528). RM9.299: bunk_bed, crib and vanity redrawn (was 3f8d06b2); RM9.299: the bicycle redrawn (was 7808d547); RM9.299: the bidet redrawn (was d08d34c2); net room stamps and basis note (was ae5989cc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ba0a6396); SR7.8 (was 9bf24456): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is 9bf24456 again; CV11 (was fb12059d): W_HOB_NO_LANDING registered

  ["deb1f65aa9afbbc1833f6cb4a62202cf4d2af024af8a31973e169cd58a70fb3c", "inline:every-family-unscaled"], // RM9.551: lint hints name a change that was tried (was dafc18b6). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 28b203cf). RM9.299: bunk_bed, crib and vanity redrawn (was 91ec76f9); RM9.299: the bicycle redrawn (was aae5f9ae); RM9.299: the bidet redrawn (was 02fb9b26); net room stamps and basis note (was 9967d56e); AL3b: one label placed again on its own floor, its report gone; SR7.8 (was bf7b18dd): lint() alone gains one W_SEAT_DRAWN_TWICE, the grid's chair 400 mm right of its dining_table, behind the end chair that table draws; with the rule out of LINT_RULES this row is bf7b18dd again; CV11 (was aa6aca61): W_HOB_NO_LANDING registered

  // RM9.718 (was cc5079ce). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a2b863d0). W_HABITABLE_NO_WINDOW hint only.
  ["8c940301c01e4c09074e6d47eb8514e169810560c84bca6589e656c684b5b8e9", "inline:style-furniture"], // net room stamps and basis note (was f710bc79)

  // RM9.718 (was 69e440f1). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f661aec4). W_HABITABLE_NO_WINDOW hint only.
  ["367ced4062b4b0091d4a2f7c0d694c81ab03097e0a773553676c39476d9069fd", "inline:theme-override"], // net room stamps and basis note (was 6b8da741); CV-F1 (was e9c2a013): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

  // RM9.718 (was c159aada). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 6b1b4883). W_HABITABLE_NO_WINDOW hint only.
  ["7dd4e5b5630d6babf05368c75342b3cacad0aac7d3632551bc0322d41ba00ef4", "inline:uncatalogued"], // net room stamps and basis note (was 92ea18e1)
];

suite("rendered theme — byte-identity law over the earlier themes", () => {
  it("the themes the law sweeps are exactly the ones before `rendered`", () => {
    expect(Object.keys(THEMES)).toEqual([...LEGACY_THEMES, "rendered"]);
    for (const name of LEGACY_THEMES) expect(THEMES[name]!.materialTints, name).toBeUndefined();
    expect(DEFAULT_THEME.materialTints).toBeUndefined();
  });

  it("the every-family rows are measured over a family table at least as long as the one measured", () => {
    expect(CANONICAL_FIXTURES.length).toBeGreaterThanOrEqual(MEASURED_FAMILIES);
  });

  it("the table pins every row the law reads, in order", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual(ROWS.map((r) => r.name));
  });

  // One case per row, so a red run names the plan; the message names the per-theme digests.
  for (const [want, name] of BASELINE) {
    it(`${name} is byte-identical under the default and every earlier theme`, async () => {
      const row = ROWS.find((r) => r.name === name)!;
      const world = worldOf(row.dir);
      const got = themeLawDigest(API, row.src, world);
      await yieldToEventLoop();
      expect(
        got,
        `per theme [default, ${LEGACY_THEMES.join(", ")}]: ${perThemeDigests(API, row.src, world).join(" ")}`,
      ).toBe(want);
    }, 120_000);
  }
});

/** `describe()`, `lint()` and `compile().diagnostics`, as JSON — the surfaces a theme must not reach. */
const semantic = (src: string, opts: Record<string, unknown>): string =>
  [
    JSON.stringify(describe(src, opts)),
    JSON.stringify(lint(src, opts)),
    JSON.stringify(compile(src, { noCache: true, ...opts }).diagnostics),
  ].join(" ");

/** The plan with `theme rendered` written into it, as its first statement. */
const withDirective = (src: string): string => src.replace(/^(plan "[^"]*" \{)$/m, "$1\n  theme rendered");

suite("rendered theme — a theme draws only", () => {
  for (const row of ROWS) {
    it(`${row.name}: describe(), lint() and diagnostics under rendered equal the default's`, () => {
      const w = row.dir ? { world: worldOf(row.dir) } : {};
      const plain = semantic(row.src, w);
      expect(semantic(row.src, { ...w, theme: THEMES.rendered })).toBe(plain);
      // The directive form, for the rows that carry no theme of their own. Inserting a line moves
      // every UTF-16 span below it, so the comparison is against the same edited source under an
      // untinted theme: `mono`, padded to the same length, so every span is where it was.
      if (!/^\s*theme\b/m.test(row.src) && /^plan "[^"]*" \{$/m.test(row.src)) {
        const edited = withDirective(row.src);
        const untinted = edited.replace("  theme rendered", "  theme mono    ");
        expect(semantic(edited, w)).toBe(semantic(untinted, w));
      }
    }, 30_000);
  }

  it("the rendered drawing does differ from the default (the theme is not a no-op)", () => {
    const flat = ROWS.find((r) => r.name === "examples/furnished-flat.arch")!;
    const tinted = compile(flat.src, { noCache: true, theme: THEMES.rendered }).svg;
    expect(tinted).not.toBe(compile(flat.src, { noCache: true }).svg);
    for (const m of ["wood", "fabric", "ceramic", "stone"] as const) {
      expect(tinted, m).toContain(`fill="${THEMES.rendered!.materialTints![m]}"`);
    }
  });
});

suite("rendered theme — the family→material table", () => {
  it("names a material for every canonical family, and nothing else", () => {
    // GRID_ON_MAIN lists the families independently of the rows that now supply both names and materials.
    expect(Object.keys(FIXTURE_FAMILY_MATERIALS)).toEqual(Object.keys(GRID_ON_MAIN));
  });

  it("every alias resolves through its family; an uncatalogued word has none", () => {
    for (const word of FIXTURE_CATEGORIES) {
      expect(familyMaterials(word), word).toBe(FIXTURE_FAMILY_MATERIALS[canonicalFixture(word)!]);
    }
    expect(familyMaterials("tub")).toBe(FIXTURE_FAMILY_MATERIALS.bathtub);
    for (const w of ["widget", "__proto__", "constructor", "toString", ""])
      expect(familyMaterials(w), w).toBeUndefined();
  });

  it("every named material is in the closed vocabulary", () => {
    const vocab = new Set<string>(FIXTURE_MATERIALS);
    for (const [family, m] of Object.entries(FIXTURE_FAMILY_MATERIALS)) {
      expect(vocab.has(m.primary), `${family}.primary`).toBe(true);
      if (m.secondary !== undefined) expect(vocab.has(m.secondary), `${family}.secondary`).toBe(true);
    }
  });

  it("is exported from the package root as the table itself (additive)", () => {
    expect(core.FIXTURE_FAMILY_MATERIALS).toBe(FIXTURE_FAMILY_MATERIALS);
    expect(core.FIXTURE_MATERIALS).toBe(FIXTURE_MATERIALS);
    expect(core.familyMaterials).toBe(familyMaterials);
  });

  it("is frozen on a null prototype: no inherited key reads as a family, nothing can be edited", () => {
    expect(Object.getPrototypeOf(FIXTURE_FAMILY_MATERIALS)).toBeNull();
    expect(Object.isFrozen(FIXTURE_FAMILY_MATERIALS)).toBe(true);
    for (const m of Object.values(FIXTURE_FAMILY_MATERIALS)) expect(Object.isFrozen(m)).toBe(true);
    for (const k of ["constructor", "toString", "hasOwnProperty"]) {
      expect((FIXTURE_FAMILY_MATERIALS as Record<string, unknown>)[k], k).toBeUndefined();
    }
    expect(() => {
      (FIXTURE_FAMILY_MATERIALS as Record<string, unknown>).sofa = { primary: "glass" };
    }).toThrow();
  });

  it("`rendered` tints every material", () => {
    const tints = THEMES.rendered!.materialTints!;
    expect(Object.keys(tints).sort()).toEqual([...FIXTURE_MATERIALS].sort());
    for (const m of FIXTURE_MATERIALS) expect(parseHexColor(tints[m]!), m).not.toBeNull();
  });
});

const lum = (hex: string): number => {
  const [r, g, b] = parseHexColor(hex)!;
  const lin = (c: number): number => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

suite("rendered theme — fills only, and the line work still leads", () => {
  const rendered = mergeTheme(THEMES.rendered);
  const tints = rendered.materialTints!;
  const ink = symbolInk(rendered.furnitureStroke, rendered.wallStroke);

  it("the outline ink keeps at least 3:1 on every tint", () => {
    for (const m of FIXTURE_MATERIALS) {
      expect(contrast(ink, tints[m]!), `${ink} on ${m} ${tints[m]}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("a glyph surface without tints is the surface it always was, on every earlier theme", () => {
    const { sizes } = sceneOf();
    for (const t of [DEFAULT_THEME, ...LEGACY_THEMES.map((n) => mergeTheme(THEMES[n]))]) {
      for (const c of CANONICAL_FIXTURES) {
        const g = glyphCtx(t, sizes, familyMaterials(c));
        expect(g.body).toBe(t.furnitureFill);
        expect(g.basin).toBe(t.opening);
        for (const m of FIXTURE_MATERIALS) {
          expect(g.fillFor(m)).toBe(t.furnitureFill);
          expect(g.fillFor(m, "none")).toBe("none");
        }
      }
    }
  });

  /** Families that stay unfilled under every theme. The overhead pieces drawn as an outline
   *  (upper cabinet, pergola, range hood, wall AC, wall art) are dashed above the cut plane
   *  (ADR 0023 d4), so a tint would hide the piece below; the gazebo and the greenhouse are
   *  outlines, after the pergola, because the furniture standing in them is drawn as its own
   *  pieces and an opaque deck or glass would hide it or not by source order; the rug is an
   *  underlay that would hide what the furniture pass draws before it and the datum axes on the
   *  pass below (see the rug case in the next suite). Listed in family order. */
  const UNFILLED: string[] = [
    "upper_cabinet",
    "rug",
    "pergola",
    "range_hood",
    "wall_ac",
    "gazebo",
    "greenhouse",
    "wall_art",
  ];

  /** Every node with its fill blanked, so two drawings can be compared for all but their fills. */
  const shape = (nodes: SceneNode[]): string =>
    JSON.stringify(nodes.map((n) => ({ ...n, paint: { ...n.paint, fill: undefined } })));

  it("each family draws the same nodes with tints as without; a fill changes only to its own material's tint", () => {
    const { sizes } = sceneOf();
    const untinted: Theme = { ...rendered };
    delete untinted.materialTints;
    const bare: string[] = [];
    for (const c of CANONICAL_FIXTURES) {
      const fp = defaultFootprint(c);
      const r = { x: 0, y: 0, w: fp?.along ?? 1000, h: fp?.depth ?? 600 };
      const a = fixtureGlyph(c, r, rendered, sizes)!;
      const b = fixtureGlyph(c, r, untinted, sizes)!;
      expect(shape(a), c).toBe(shape(b));
      const m = familyMaterials(c)!;
      const allowed = new Set([tints[m.primary], ...(m.secondary ? [tints[m.secondary]] : [])]);
      let tinted = 0;
      a.forEach((n, i) => {
        const before = b[i]!.paint.fill;
        if (n.paint.fill === before) return;
        tinted++;
        expect(allowed.has(n.paint.fill), `${c} node ${i}: ${before} → ${n.paint.fill}`).toBe(true);
      });
      if (tinted === 0) bare.push(c);
    }
    // Every family shows its material somewhere — no symbol is left untinted by accident — except
    // the ones drawn as an outline over what stands beneath them, which a fill would hide.
    expect(bare).toEqual(UNFILLED);
  });

  it("each part takes the material it is made of (bunk bed, crib, shower, appliances, tyres)", () => {
    const { sizes } = sceneOf();
    const fills = (c: string): (string | undefined)[] => {
      const fp = defaultFootprint(c);
      return fixtureGlyph(c, { x: 0, y: 0, w: fp?.along ?? 1000, h: fp?.depth ?? 600 }, rendered, sizes)!.map(
        (n) => n.paint.fill,
      );
    };
    const blank = rendered.opening;
    // Bunk bed: frame and headboard wood, the mattress linen, the pillow white, the ladder wood.
    expect(fills("bunk_bed").slice(0, 4)).toEqual([tints.wood, tints.wood, tints.linen, blank]);
    expect(fills("bunk_bed")).toContain(tints.wood);
    // Crib: frame wood, mattress linen, blanket linen, its turned-down band white.
    expect(fills("crib").slice(0, 4)).toEqual([tints.wood, tints.linen, tints.linen, blank]);
    // Shower: tray and tray floor both ceramic; its glass is the screen, which the plan does not fill.
    expect(fills("shower").slice(0, 2)).toEqual([tints.ceramic, tints.ceramic]);
    expect(fills("shower")).not.toContain(tints.glass);
    // An appliance's control strip is white, never the door glass; a treadmill's console likewise.
    for (const c of ["washer", "dryer", "dishwasher"]) expect(fills(c), c).toContain(blank);
    expect(fills("dryer")).not.toContain(tints.glass);
    expect(fills("treadmill")).toContain(blank);
    // Tyres are rubber; the frame or body metal.
    for (const c of ["bicycle", "motorcycle"]) expect(fills(c).slice(0, 2), c).toEqual([tints.rubber, tints.rubber]);
    expect(fills("sandpit")).toContain(tints.soil);
  });

  it("a non-object `materialTints` (null from an untyped caller) is no tints, never a throw", () => {
    const src = `plan "N" {\n  units mm\n  room id=r at (0,0) size 4000x3000\n  furniture sofa at (300,300) size 2200x900 in r\n}\n`;
    for (const bad of [null, "wood", 7]) {
      const theme = { ...THEMES.rendered, materialTints: bad } as unknown as Partial<Theme>;
      const out = compile(src, { noCache: true, theme });
      expect(
        out.diagnostics.filter((d) => d.severity === "error"),
        String(bad),
      ).toEqual([]);
      const sofa = out.scene!.nodes.find((n) => n.layer === "furniture")!;
      expect(sofa.paint.fill, String(bad)).toBe(THEMES.rendered!.furnitureFill);
      expect("materialTints" in sanitizeTheme(mergeTheme(theme))).toBe(false);
    }
    // A glyph surface handed a raw null table directly reads it as none too.
    const g = glyphCtx(
      { ...rendered, materialTints: null } as unknown as Theme,
      sceneOf().sizes,
      familyMaterials("sofa"),
    );
    expect(g.body).toBe(rendered.furnitureFill);
    expect(g.basin).toBe(rendered.opening);
  });

  it("the tints are escaped like every theme colour", () => {
    const t = sanitizeTheme(mergeTheme({ materialTints: { wood: '#fff"/><x' } }));
    expect(t.materialTints!.wood).toBe("#fff&quot;/&gt;&lt;x");
    // A theme without tints gets no key at all.
    expect("materialTints" in sanitizeTheme(mergeTheme(THEMES.presentation))).toBe(false);
  });
});

suite("rendered theme — the rug hides nothing", () => {
  /** The probe from review: a column written BEFORE the rug, both on the furniture pass. */
  const PROBE = `plan "R" {
  units mm
  theme rendered
  axes {
    x at 4200
  }
  room id=r at (0,0) size 8000x6000
  column at (4000,3000) size 400x400
  furniture rug at (2500,2000) size 3000x2000 in r
  furniture sofa at (500,500) size 2200x900 in r
}
`;
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const boxOf = (n: SceneNode): Box | null => {
    const p = n.prim;
    const pts =
      p.t === "polygon"
        ? p.pts
        : p.t === "path"
          ? p.loops.flatMap((l) => [l.start, ...l.edges.map((e) => e.to)])
          : p.t === "circle"
            ? [
                { x: p.center.x - p.r, y: p.center.y - p.r },
                { x: p.center.x + p.r, y: p.center.y + p.r },
              ]
            : null;
    if (!pts || pts.length === 0) return null;
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const covers = (b: Box, x: number, y: number): boolean => b.x0 <= x && x <= b.x1 && b.y0 <= y && y <= b.y1;

  it("draws the column, and no filled node drawn after it covers it", () => {
    const scene = compile(PROBE, { noCache: true }).scene!;
    expect(compile(PROBE, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const furn = scene.nodes.filter((n) => n.layer === "furniture");
    const col = furn.findIndex((n) => {
      const b = boxOf(n);
      return b !== null && n.paint.fill !== "none" && covers(b, 4200, 3200) && b.x1 - b.x0 <= 400.0001;
    });
    expect(col, "the column is drawn").toBeGreaterThanOrEqual(0);
    for (const n of furn.slice(col + 1)) {
      const b = boxOf(n);
      if (b === null || n.paint.fill === undefined || n.paint.fill === "none") continue;
      expect(covers(b, 4200, 3200), `a ${n.prim.t} filled ${n.paint.fill} covers the column`).toBe(false);
    }
  });

  it("leaves the datum axis on the pass below visible through the rug: no furniture fill covers it", () => {
    const scene = compile(PROBE, { noCache: true }).scene!;
    expect(scene.nodes.some((n) => n.layer === "axes")).toBe(true);
    // The axis runs along x = 4200 through the rug at y = 2500; nothing filled on the furniture
    // pass may cover that point (the column stands at y 3000–3400, clear of it).
    for (const n of scene.nodes.filter((m) => m.layer === "furniture")) {
      const b = boxOf(n);
      if (b === null || n.paint.fill === undefined || n.paint.fill === "none") continue;
      expect(covers(b, 4200, 2500), `a ${n.prim.t} filled ${n.paint.fill} covers the axis`).toBe(false);
    }
  });
});

suite("rendered theme — an author's furniture colour wins", () => {
  const plan = (head: string): string =>
    `plan "A" {\n  units mm\n${head}\n  room id=r at (0,0) size 5000x4000\n  furniture sofa at (300,300) size 2200x900 in r\n}\n`;
  const sofaOutlineFill = (src: string, opts: Record<string, unknown> = {}): string | undefined =>
    compile(src, { noCache: true, ...opts }).scene!.nodes.find((n) => n.layer === "furniture")!.paint.fill;
  const fabric = THEMES.rendered!.materialTints!.fabric;

  it("`theme rendered` tints the sofa fabric", () => {
    expect(sofaOutlineFill(plan("  theme rendered"))).toBe(fabric);
  });

  it("`theme rendered { furniture … }` replaces the tints with that colour", () => {
    expect(sofaOutlineFill(plan('  theme rendered { furniture: "#123456" }'))).toBe("#123456");
  });

  it("`style furniture { fill … }` replaces them too", () => {
    expect(sofaOutlineFill(plan('  theme rendered\n  style furniture { fill: "#abcdef" }'))).toBe("#abcdef");
  });

  it("a later CompileOptions.theme naming another base drops them; one that leaves the fill keeps them", () => {
    expect(sofaOutlineFill(plan("  theme rendered"), { theme: THEMES.presentation })).toBe(
      THEMES.presentation!.furnitureFill,
    );
    expect(sofaOutlineFill(plan("  theme rendered"), { theme: { wallStroke: "#000000" } })).toBe(fabric);
    expect(sofaOutlineFill(plan(""), { theme: THEMES.rendered })).toBe(fabric);
  });
});

// Kept for the type: a material key outside the vocabulary must not type-check as one.
// @ts-expect-error — "marble" is not a FixtureMaterial.
const _notAMaterial: FixtureMaterial = "marble";
void _notAMaterial;
