/**
 * The roof of a lower storey as the ceiling surface of the storeys above (card RM9.199): the byte-identity law.
 *
 * It adds no syntax and reads only what the opt-in clear-height surfaces ask for, so two things stay as they
 * were, over {@link roofStoreysLawRows} (`test/helpers/roof-storeys-law.ts`):
 * - on every row, the default surface: every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`;
 * - on the rows with roof planes and the refused inline plans, the two facts and both overlays.
 *
 * RM9.312 extends the second check to every test .arch file and the WoFlV and stairs plans.
 * The extra digests come from before the sealed-ring change. Only inline:gable-attic has a
 * flue under these roofs. Its figures and drawings are pinned separately in roof-storeys.test.ts
 * and headroom-ridge-byte-identity.test.ts. Without planes, assert unchanged drawing and no
 * measured floor directly. A refusal need not produce any rooms.
 *
 * Since a roof closes the exterior ring of the storey above it, three of the four carried attics ({@link RING_CLOSED})
 * lose their two `W_EXTERIOR_RING_OPEN` warnings. Their digests did not move: they are held with the lint run as
 * it was, no roof handed to its rules, and beside it `lint()` is that list without those two findings and nothing
 * else. The fourth's gables are 1500 high, which that rule does not read.
 *
 * The digests were measured against `main`'s `src/` from before the change, that tree's compiler handed these
 * very rows and bodies.
 *
 * Proved able to fail, once each: with the rule "a roof of the room's own storey settles it" taken out of
 * `src/analyze/carried-roof.ts`, the two plans whose storeys each write a roof (`measured-living-room` and
 * `inline:two-own-roofs`) go red on the second digest; with the headroom fact computed unasked for on a plan
 * with a roof under another storey, those two and the four attics go red on the first.
 *
 * Filling even a roof's bearing ring changes the digest of inline:woflv-attic-before,
 * a room without a chimney.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import type { Diagnostic } from "../src/diagnostics.js";
import type { RRoof } from "../src/ir.js";
import { buildLintContext } from "../src/lint/context.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { clearHeightDigest, defaultDigest, roofStoreysLawRows } from "./helpers/roof-storeys-law.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";
import { woflvLawRows } from "./helpers/woflv-law.js";
import { STAIRS_ATTIC } from "./tables/roof-storeys-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";
import { CLEAR_HEIGHT } from "./corpus-digests/clear-height.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** `[row, digest of the default surface]`, measured as the header says. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const BASELINE: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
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
  "examples/showcase/first-room.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  "examples/showcase/kit-of-parts.arch",
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/lib/bathrooms.arch",
  "examples/showcase/lib/furniture-sets.arch",
  "examples/showcase/lib/kitchens.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/corner-window/corner-window.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/gaps/gaps.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/roof-planes/entry-canopy.arch",
  "test/fixtures/roof-planes/gable-room.arch",
  "test/fixtures/roof-planes/measured-living-room.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/section/marks.arch",
  "test/fixtures/shared-grid/shared-grid.arch",
  "test/fixtures/sheet-text/sheet-text.arch",
  "test/fixtures/slab-clear/levels.arch",
  "test/fixtures/slab-clear/single.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  "test/fixtures/wall-closure/annex-porch.arch",
  "test/fixtures/wall-closure/not-boundary-wall.arch",
  "test/fixtures/wall-closure/not-fence.arch",
  "test/fixtures/wall-closure/not-free-standing.arch",
  "test/fixtures/wall-closure/not-garden-wall.arch",
  "test/fixtures/wall-closure/not-parapet.arch",
  "test/fixtures/wall-closure/not-roof-terrace.arch",
  "test/fixtures/wall-closure/open-ring.arch",
  "test/fixtures/window-kinds/window-kinds.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
  "test/recovery-corpus/attached.arch",
  "test/recovery-corpus/clinic.arch",
  "test/recovery-corpus/materials.arch",
  "test/recovery-corpus/parametric.arch",
  "test/recovery-corpus/studio.arch",
  "test/recovery-corpus/terrace-row.arch",
  "test/recovery-corpus/themed.arch",
  "test/recovery-corpus/two-storey.arch",
  "eval/goldens/accessible-bath.arch",
  "eval/goldens/accessible-flat.arch",
  "eval/goldens/against-wall-bath.arch",
  "eval/goldens/anchor-furniture.arch",
  "eval/goldens/attach-openings.arch",
  "eval/goldens/bungalow.arch",
  "eval/goldens/compact-studio.arch",
  "eval/goldens/core-and-shell.arch",
  "eval/goldens/dims-auto-cottage.arch",
  "eval/goldens/galley-kitchen.arch",
  "eval/goldens/l-shaped-flat.arch",
  "eval/goldens/office.arch",
  "eval/goldens/open-plan-loft.arch",
  "eval/goldens/reception-suite.arch",
  "eval/goldens/relational-studio.arch",
  "eval/goldens/scripting-units.arch",
  "eval/goldens/sized-bedrooms.arch",
  "eval/goldens/sized-kitchen-flat.arch",
  "eval/goldens/sized-office-mix.arch",
  "eval/goldens/sized-wet-room.arch",
  "eval/goldens/strip-attach-clean.arch",
  "eval/goldens/strip-corridor.arch",
  "eval/goldens/three-bed-2bath.arch",
  "eval/goldens/two-bath-flat.arch",
  "eval/goldens/two-bed-hall.arch",
  "eval/faults/blocked-doorway.arch",
  "eval/faults/combined.arch",
  "eval/faults/furniture-through-wall.arch",
  "eval/faults/off-wall-door.arch",
  "eval/faults/off-wall-opening.arch",
  "eval/faults/off-wall-window.arch",
  "eval/fidelity-plans/capped-wet-room.laundered.arch",
  "eval/fidelity-plans/four-bed-cap.laundered.arch",
  "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  "eval/fidelity-plans/wide-doorways.faithful.arch",
  "eval/fidelity-plans/wide-doorways.laundered.arch",
  ["inline:gable-ceiling", "095f708d25ff9ccf6947809717c8727b7fae42e8a72a4bb69f75947be5a83c40"],
  ["inline:gable-ceiling-flat", "095f708d25ff9ccf6947809717c8727b7fae42e8a72a4bb69f75947be5a83c40"],
  ["inline:mono-ceiling-flat", "046ed1aaa06873e63f0984b5ccadb1fb6e4abcff0ed9fc12eb4d62dee4e028ac"],
  ["inline:constructed-section-degrees", "5edfd2f9ac33799ce7c78984e720e53d37fac31c1dcf90aaeba90e260c573cab"],
  ["inline:polygon-rise", "321584850150ada8672e5634e725127ba0825e09394dfac6c300cc87c2975b0d"],
  ["inline:refused-kneewall", "e42925fafe67d24d77fe60eb9f149459003911b100afd678a46a97fe1ac75c03"],
  // RM9.464 (was 813f48b5): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 813f48b5
  ["inline:refused-collar", "6fcc4f13f1acefdf0d0d24f697718e269a94c9ef97d0cd887cfca47031633f83"],
  // RM9.718 (was d7b3d475). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f8c35813). W_HABITABLE_NO_WINDOW hint only.
  ["inline:slope-as-names", "b5b5d0075b7a2d69e18542740629fcbe03486499112c0424357fd8f45d3caf2b"],
  ["inline:slope-reassigned-after-roof", "8ad06fdabb16d1baed81561d579c39c587e371c5607bf7a4427d4466d55a4f9a"],
  ["inline:slope-called-after-roof", "b6fa7ba4895953097cf59afe2b48756f208a8413dea8b05afcef2546c12c640e"],
  // roof status (was 8361f0c7): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 8361f0c7
  // AF12b (was 36023215, now 8551e2d5): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:slope-after-flat", "8551e2d55a3867d5de6474f0b0d608ad9ad1d403929c6bbc8f7a32004f17b2e8"],
  // roof status (was 6600d7fe): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 6600d7fe
  // AF12b (was e7179989, now 4a412f48): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-ceiling", "4a412f4873733a657980a55c2540476616141d356651f2666172136ca37bb5da"],
  ["inline:placed-gable-turned", "1c0367cca055ee0809dffc86fb3db4f30a96f1b8c7696e4230aaee0528a2fdb2"],
  // RM9.718 (was 279d0bef). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 17e879aa). W_HABITABLE_NO_WINDOW hint only.
  ["inline:collar-edge-snap", "e4167a02440bca76664119810d6548e692af1df7b4c06d807e2cb2d9383da789"],
  ["inline:attic-before", "bfd36afc58af85d4f182540a28ec674956000752ab619d069792c67a447c0a22"],
  ["inline:attic-flat-2000", "bfd36afc58af85d4f182540a28ec674956000752ab619d069792c67a447c0a22"],
  ["inline:attic-partition-void", "a69b5a80812bda51260cd9d6ccd6f88fdf15be9239095fe62515c1f599db81d7"], // RM9.510: a free wall end stops on its last point (was 8ec61d2c).
  // RM1.5b: a printed negative half rounds away from zero (was 2246d502)
  ["inline:attic-partly-covered", "275b9a38a0bc58ee27d27d1e86478dd3b783d20abbb82f1bf7eedf49a126f54e"],
  ["inline:gable-attic", "33bc7172f9a677b1219c32c8a6678862a28a9a8133fa83b4eae6f22bc01b8e98"],
  // RM1.5b: a printed negative half rounds away from zero (was 4d06d014)
  ["inline:wing-attic", "a1c238f46c9820b3442fc6228b6316285973bb5863456d25b66e258ad9dc261d"],
  ["inline:section-attic", "79d92a669ad30a6e5ce5e854e4f32abf58724ffd7f89ecc2826e8e9b321c593d"],
  ["inline:low-attic", "ecbd4954545dc32ef2d81a5ceb0734404736f8e94716c1c0163cc78d044e26aa"],
  ["inline:two-own-roofs", "87af0988672ad148f7c8aae1743d86043baeb67c676f48e92793c7099ac6ff96"],
]);

/**
 * `[row, digest of the clear-height surfaces]`, including the carried attics without a flue.
 *
 * RM9.344 (owner ruling RM-D362) moved the 40 rows with a ridge: it stops at the inner wall faces and breaks at text and
 * stairs, and nothing else on their pages or in their facts moves. The values before are in #2324.
 */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const CLEAR_HEIGHT_ROWS: [string, string][] = CLEAR_HEIGHT.rows([
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was c7c7d5a2)
  ["test/fixtures/roof-planes/entry-canopy.arch", "7fbfe11edcddbf22e95921b4986b0653dbfeba52b4643a94091b2b80d17d05b4"],
  ["test/fixtures/roof-planes/gable-room.arch", "e9642bd3973fd1b91aae49bdeec9a62240a69942f86a7401d2d00de87a00bd23"],
  // RM9.516: a default sill is marked `sill_default` (was 1f1e84e3)
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was b2013af5).
  ["test/fixtures/roof-planes/measured-living-room.arch", "df3f7a7018a687fe102e94e407262854bedcf0fc22a6e20bfaa294e94f982bfd"],
  ["inline:gable-ceiling", "52dc87efee7e999a324674ee9a858c012cc1697107641faa6375e6bbe20edc86"],
  // RM9.201: the label leaves a door (was 340bddcb)
  ["inline:gable-ceiling-flat", "bc04564f1500429fd995bf4f73f10205227d2c7f07b569c5743f3a1c415d38f0"],
  ["inline:mono-ceiling-flat", "472fd692aaa3dab6ed9ab38f5a685cb13a50f8281b58dc85e5b2e1247f3cf789"],
  ["inline:constructed-section-degrees", "a9a483ff7ce8e9b0d9873dc747d94cf1f4ad96b514c92a742df6c2ff46962f16"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was 0781dd05)
  ["inline:polygon-rise", "5b5402831650568b3d2eb937c09a0d25ac28e0d5b3133f275e52848dd8dec9ad"],
  ["inline:refused-kneewall", "b7adaa6550e5a51e8c3a270a07e5e21d1beeed66d6a44d4b12995b2952b41f41"],
  // RM9.464 (was 3d9daee1): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 3d9daee1
  ["inline:refused-collar", "8cd4bd7797884cafb00118d5aec5c89dfea5cf9e6cd715f3c14156ea56289910"],
  ["inline:slope-as-names", "f824c09982295fd759916a1b6b1b21b85c68b0b0570c8734102faa1240bb2293"],
  // RM9.201: the label moves along its line (was d4dee2b3)
  ["inline:slope-reassigned-after-roof", "3166506a2578a45ae9ed1dc24f526e6a08d1c635169311464d593b3c6b1e63b6"],
  // RM9.588: "1.00 m" leaves the gap over "Nook" for a leader (was 1abaf425; putting the old SVG back gives it). RM9.201: the label moves, lines broken at a name (was bf4fffe5)
  ["inline:slope-called-after-roof", "d123f52f6a5f2015b1aac56bbe90ae5cc330568156ecb2ea8c797e4f887c8eae"],
  // roof status (was e66b2017): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives e66b2017
  // AF12b (was f3d6b6bf, now 98d27bb4): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:slope-after-flat", "98d27bb4ce3916a6e4f7f32cfbdccea7381b2c27711e9bd7f40467912aeb865c"],
  // roof status (was f397ed28): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives f397ed28
  // AF12b (was 4b3d2561, now fe1d7079): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-ceiling", "fe1d70797dde4913282cde5033f4d2d7c29b9f902960d4c21ec06ea4b13951ea"],
  ["inline:placed-gable-turned", "b8a03213438822627cd26ec6751632c4df980e36458037c67ef1ca174ac1ed1d"],
  ["inline:collar-edge-snap", "64e0cf0a06f47710add1dcc33dbc56dd469bfdefff8d4f3911cf8ee4ffede702"],
  ["inline:attic-before", "289376508fbb058bcae479f9dc85cb4b03457249f3810a46d0f299cc32bc1c41"],
  ["inline:attic-flat-2000", "2425329125fbfe2d4fe87e0e59cf7a0c3517a04f60fb6521988b351567ffd137"],
  ["inline:attic-partition-void", "559c7061a42bb7ab23e7d7928c42e8ff768dda2d5ed5b710f36e0bcb49edecbc"], // RM9.510: a free wall end stops on its last point (was c4e09118).
  // RM1.5b: a printed negative half rounds away from zero (was 0502ea05)
  ["inline:attic-partly-covered", "cd9fd9ae0feda3dd369548d4b29ff66ddbdb5471df4760d079fcb2e330e94e03"],
  "inline:wing-attic",
  "inline:section-attic",
  "inline:low-attic",
  ["inline:two-own-roofs", "9d1140690432a674dec3850f859bf4e42cdd7482cfa592e96188f72b87ccba9b"],
  ["inline:woflv-no-use", "4e9813e8b48a5fed001889a755bc34dd32bb36ffa41109927c3e170c4a74130c"],
  ["inline:woflv-storage", "6eb981b6ad3024a19ccedd19e0a7e79eec2d58077fd7a82b29a641ad07cf22ae"],
  ["inline:woflv-terrace", "e9a11172cb28dc2015ec3c8fa3be5509d2f48578d8cb1db6a2e238aba0ccb2fa"],
  ["inline:woflv-stair", "28ffbc974a0ca7b78a228f51dfba0daa5c416451599f0f4344e7a1547a8bca11"],
  // RM9.469 on #2324: that PR's ridge and text gap, and the overlay's and describe()'s walk round the column (was b9f738a9)
  ["inline:woflv-column", "925b4ac112bada2b02b54c533cb2675dce2688b7df279a6ebab6af57ccfdbf52"],
  ["inline:woflv-fireplace", "160c76cc056c91f1c7169b3210a520a46e06066cd5c677cc465889bd483d5cc6"],
  ["inline:woflv-raised", "93ffc3426784a8e9c93bd0dc36e804cd585e55c9362306b21681a504465c0a42"],
  ["inline:woflv-attic-before", "3aaa2cab96542c303e0be2ac8417257e3190312ff4554a343c8c87d0fe66e90d"],
  ["inline:woflv-attic-after", "fbc986d1a350b78ba85baaa862198f59972985f84641aed08d688323a2a46bbc"],
  // RM9.201: a line broken at a text (was 45e694fa)
  ["inline:woflv-partition", "1051c5989cda46bd262fd791a2879c165564d44a4962162ee5fe4ba6dcf267bd"],
  // RM1.5b: a printed negative half rounds away from zero (was 63e0436e)
  ["inline:woflv-partly-covered", "507d2e8977057b73ea08ec6b2409e2f1e9f3db4474de256cd809ccdacbda45d6"],
  ["inline:woflv-round-room", "a5beae1355f8241efe733233f6166a6c898e68355e78ca0819c33e5eb4c3ed4c"],
  // RM9.201: lines broken at a text (was da3df026)
  ["inline:woflv-overlap", "8b7337b0eec333e090d85b4ae8797533a6c6ad819f8a4a303a53403316d5df45"],
  // RM-D488: `detourRatio` counts from the door's inner wall face (was fdcd4287).
  ["inline:woflv-lift", "b5f5496a9003e2caba2d6a3515fe017596ddef1cb34000fa227e3ca37a03ba0a"],
  ["inline:woflv-escalator", "df2b57e94615a43defca3b1c6114314286d2133484331f54229eaf25ec7a4102"],
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 08b474ca).
  ["inline:woflv-sliver", "5a51dfb98865feafb977acf78f3304c114d3951a38d3843c6e232c7cce450953"],
  // RM9.201: a line broken at a text (was ce2428a9)
  // RM9.667: round deducted stamps once (was df4d40a2).
  ["inline:woflv-l-stair", "be59f35f8aded736fea60d33bd69aa9daeee114ab93f14b14c008bc1f22d1ba5"],
  ["inline:woflv-column-in-wall", "a1077b2b119b8366364ae0b51b0f51c360ad87dc5b550b5ef5194dcf0b3a8217"],
  ["inline:woflv-column-in-partition", "ba782b6739577caf55b979c71710646f973b48830b78d499d79eb77fcb42890c"],
  ["inline:woflv-stair-in-partition", "393296c375715f8702b6025f5e25269b4f8031185530a157f9b0174288c8ab06"],
  ["inline:woflv-column-on-floor", "6b9b22fe1a7dcdf7d17cd488b3405141bc4772cff1c30f96c9d2068ed31da378"],
  // RM9.201: lines and ridge broken at texts, spent reads named (was 91c9eeb6)
  // RM9.651: the 9.15 and 9.45 m² outlines print as 9.2 and 9.5 (was 692c13ae).
  ["inline:woflv-pile-400", "ff3b36e5a60ae3c28c6ed78e05bb1288c74af95697ccd537d2b14fdcd0a945b6"],
  // RM9.201: lines and ridge broken at texts, spent reads named (was 58d9f07b)
  // RM9.651: the 9.15, 9.45, 10.65 and 10.95 m² outlines round up at tenths (was 9e912f1d).
  ["inline:woflv-pile-720", "8a5488c4d2dcd8f32a37773965e92bb022410b51ce1cdb2a702f880401591d5b"],
  // RM9.621: the wall-thickness figures leave the floor for one line of words, and the height line is no longer broken round a figure (was efb7cfef). RM9.516: a default sill is marked `sill_default` (was 2a8e5e4b). RM9.201: a short 2.00 m line gets its label (was 9e1ef036)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 64bd65a1).
  ["inline:woflv-turning-stair-roof", "3098036f2d3cf9b5c8c35e7e83341c0f7dcae2d689176fb9b279c1bbc03d17bf"],
  "inline:stairs-attic",
]);

const GABLE = "inline:gable-attic";

/** Those whose gables, on that roof's line, leave the exterior ring open without it. */
const RING_CLOSED = ["inline:wing-attic", "inline:section-attic", "inline:low-attic"];

/** `lint()` of a plan of several storeys with no lower roof handed to its rules: what it was before one was read. */
function lintWithoutRoofs(src: string): Diagnostic[] {
  const { ir, levels, plan } = resolvePlan(src);
  return lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm, { plan, roofs: () => () => undefined }).flatMap((st) => {
    const ctx = buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building, () => {});
    return LINT_RULES.flatMap((r) => r.check(ctx)).map((d) => ({ ...d, level: st.level! }));
  });
}

const ROWS = new Map(roofStoreysLawRows().map((r) => [r.name, r]));
const allRows = new Map(ROWS);
for (const r of woflvLawRows(REPO_ROOT)) if (r.name.startsWith("inline:")) allRows.set(r.name, r);
allRows.set("inline:stairs-attic", { name: "inline:stairs-attic", src: STAIRS_ATTIC });
for (const name of corpusFiles({ dirs: ["test"] })) {
  if (!allRows.has(name))
    allRows.set(name, { name, src: readFileSync(name, "utf8"), dir: dirname(join(REPO_ROOT, name)) });
}
const CLEAR = new Map(CLEAR_HEIGHT_ROWS);

const worldOf = (name: string) => {
  const { dir } = allRows.get(name)!;
  return dir ? makeNodeWorld(dir) : undefined;
};

/** Whether any storey of the row has a roof plane, its own or an imported one, or the original law pins a refusal. */
const planedOrRefused = (name: string): boolean => {
  // A plan with no `level` has its one storey in `ir`.
  const { ir, levels } = resolvePlan(allRows.get(name)!.src, { world: worldOf(name) });
  if (!ir && levels.length === 0) return ROWS.has(name);
  const storeys = [ir, ...levels.map((l) => l.ir)];
  return storeys.some((s) => s?.elements.some((e) => e.kind === "roof" && (e as RRoof).surfaces));
};

suite("a roof carried across storeys — the byte-identity law", () => {
  it.each([
    ["inline:slope-after-flat", "360232154bc5bf752d7ea5d8f75dadc345b12fac78c26362dd47549cfe2d8472"],
    ["inline:malformed-after-ceiling", "e7179989e5fa480cb902079ba30a5cc0d52eff632375dd0dc4fca753a6bd3489"],
  ])("%s: restores the pre-expect digest for default output", (name, was) => {
    expect(defaultDigest(withoutExpect(API), ROWS.get(name)!.src, worldOf(name))).toBe(was);
  });

  it.each([
    ["inline:slope-after-flat", "f3d6b6bf1dd392cdfc4bab5d217882406378591a9b98747adc09cbf165152053"],
    ["inline:malformed-after-ceiling", "4b3d2561ab741be44ee4791303cbb484f03d47b823df5608e77cfe07202352cd"],
  ])("%s: restores the pre-expect digest for clear height", (name, was) => {
    expect(clearHeightDigest(withoutExpect(API), ROWS.get(name)!.src, worldOf(name))).toBe(was);
  });

  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([name]) => name)).toEqual([...ROWS.keys()]);
  });

  it("pins every roof plane except the gable with flues, plus the original refusals", () => {
    expect(allRows.size).toBe(635); // The ten plans of `test/claims` have no roof (was 625). RM9.703 and RM9.800 add eight Haus plans without roofs (was 617). RM9.347 adds two plans without roofs (was 615). ST.4: a stair that ends on winders, no roof (was 614); RM9.376: two appliance pairs (was 610)
    const due = [...allRows.keys()].filter(planedOrRefused);
    expect(CLEAR_HEIGHT_ROWS.map(([name]) => name)).toEqual(due.filter((name) => name !== GABLE));
    expect(due.filter((name) => !CLEAR.has(name))).toEqual([GABLE]);
  }, 30_000);

  it.each(BASELINE)(
    "%s: the surfaces measured before a roof was carried",
    (name, standard) => {
      const { src } = ROWS.get(name)!;
      const world = worldOf(name);
      const closed = RING_CLOSED.includes(name);
      expect(defaultDigest(closed ? { ...API, lint: lintWithoutRoofs } : API, src, world)).toBe(standard);
    },
    30_000,
  );

  it.each(CLEAR_HEIGHT_ROWS)(
    "%s keeps both facts and both overlays",
    (name, clear) => {
      const { src } = allRows.get(name)!;
      const world = worldOf(name);
      expect(clearHeightDigest(API, src, world)).toBe(clear);
    },
    30_000,
  );

  it.each([...allRows.keys()].filter((name) => name !== GABLE && !CLEAR.has(name)))(
    "%s has no measured floor or overlay ink without planes",
    (name) => {
      const { src } = allRows.get(name)!;
      const world = worldOf(name);
      const d = describePlan(src, { world, facts: ["headroom", "woflv"] });
      for (const level of [d, ...(d.levels ?? [])]) {
        const { headroom, woflv } = level;
        if (!headroom && !woflv && !level.rooms.length) continue;
        expect(headroom!.rooms.map((r) => r.id)).toEqual(level.rooms.map((r) => r.id));
        for (const r of headroom!.rooms) {
          expect(["no-lining", "curved-room"]).toContain(r.omitted);
          expect(r).toEqual({ id: r.id, omitted: r.omitted });
        }
        if (level.rooms.length) expect(woflv!.totals).toEqual({});
        expect(woflv!.rooms).toEqual(
          headroom!.rooms.map((r) => ({
            id: r.id,
            withheld: "coverage",
            withheld_by: [r.omitted],
          })),
        );
      }
      const drawn = (overlays: ("headroom" | "woflv")[]) => {
        const { svg, pages, diagnostics } = compile(src, { world, noCache: true, overlays });
        return { svg, pages: pages?.map((p) => p.svg), diagnostics };
      };
      expect(drawn(["headroom", "woflv"])).toEqual(drawn([]));
    },
    30_000,
  );

  it.each(RING_CLOSED)("%s: lint() moves by its two ring warnings, and by nothing else", (name) => {
    const { src } = allRows.get(name)!;
    const before = lintWithoutRoofs(src);
    const ring = before.filter((d) => d.code === "W_EXTERIOR_RING_OPEN");
    expect(ring.map((d) => d.level)).toEqual([3, 3]);
    expect(JSON.stringify(lint(src))).toBe(JSON.stringify(before.filter((d) => !ring.includes(d))));
  });
});
