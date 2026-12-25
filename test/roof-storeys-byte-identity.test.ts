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

const API: CompilerApi = { compile, describe: describePlan, lint };

/** `[row, digest of the default surface]`, measured as the header says. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  // RM9.299: fridge redrawn (was 53c2ffed)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"],
  ["examples/classroom-block.arch", "723a017f52b36dc7133e5cb7ae1ef619d39e219467a038197a67db0d76f12d1b"], // RM9.510: a free wall end stops on its last point (was 99d88f74).
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"],
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"],
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4)
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd)
  ["examples/hexagon-pavilion.arch", "1fdf74a2451d95d008df27cd6900fe6ca529c98452929c5c6e3670bb4f775f14"], // RM9.510: a free wall end stops on its last point (was 4e8e51f9). RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["examples/laneway-house.arch", "280a574d745a0740d87b2510e3238504aea87d8ecc750981ceed3d44eca70b44"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  // RM9.299: fridge redrawn (was 9814b7cb)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8)
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"],
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "2556cbb3f02f0f3a522457e8c6d3fac603c2320d4d28f883ed805758d0049aa2"], // RM9.510: a free wall end stops on its last point (was c040566d).
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60"], // RM9.438: example source edited (was 15eb6948)
  ["examples/showcase/city-apartment.arch", "cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d"], // RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/courtyard-home.arch", "c5ad0b549415000c4389233c3f8cfcc105dc9a34ffb4f3f7a2311e77475d4a4c"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "b30109efca34fac918ac34df42c611f005c8ebb42093fc46f2c004d83b57631a"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
  ["examples/showcase/drafting-sheets.blueprint.arch", "7f28799e13cc9570adc2571f9d7e87d39bca30ea73140c5dce2b20217cd3c1e7"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "a29729b72c07ddef7ea42b5e0693d9549d9be28d26064dd947a3d3ec2c647cca"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
  ["examples/showcase/drafting-sheets.materials.arch", "54e75c6eb25fc21c04fac104259fada903899f72ee1cfa899cf1969a270d8d07"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "ca8eedb9eb9a3f1553fdd4f7d15eab8129c2700423e00a27e91b2387193dab06"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
  ["examples/showcase/drafting-sheets.presentation.arch", "df0907892934263d67ec32a2760ee6ffd41df8074a20debdeb7a8c7e0fabce46"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
  ["examples/showcase/drafting-sheets.rendered.arch", "6be1348e6ff1349d9c4c6bdf8a524bc5afac44e7178011b36f0a4e45311996ed"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
  ["examples/showcase/drafting-sheets.theme-from.arch", "7c4437e99b3b30e951c60a5022381cb32eaf8c41c9148a50e2441a94cf1e98c5"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
  ["examples/showcase/drafting-sheets.theme-override.arch", "b87003b5cc23bdadb573cfc9ab9e8b3352d2b719e157c153d1011ac2bdd98429"],
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "f071aba65e71973564159434603d87275d9631706a4eaab6a6e906e3e0c42571"],
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "5bcb330a39d05ab62bba24ea05cc6e02bac9e9d7bd3ace97b87ae796e8c4bcd7"],
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.arch", "4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736"],
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "5f3ab43734cfbcd1019c5ce7f77741f983211e21434dfb8948952f28f30653f9"], // RM9.510: a free wall end stops on its last point (was 848a7c7d). RM9.438: example source edited (was bb22ad57)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd"],
  ["examples/showcase/row-houses.arch", "6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c). RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50)
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "d1c4d7eb39e30517a6ece17ccc95ee7e1e3b81f117448cd0a29fbd52e20181fc"], // RM9.469: rack, two pods, one WC moved off columns (was 2254dad0)
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "590c3bbdad5bf25c5960f6dd8b17b0bcaa491666b25b0b45c6f9f45a4336777d"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1)
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644"], // RM9.438: example source edited (was 626ffd42)
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  ["test/fixtures/corner-window/corner-window.arch", "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d"],
  ["test/fixtures/dense-bays.arch", "a4a7b007c232ef42667a781ebf313e013320275a4757a757b45c1bc520afa173"],
  // RM9.299: fridge redrawn (was 25edd3ce)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"],
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"],
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"],
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"],
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"],
  ["test/fixtures/gaps/gaps.arch", "b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54"],
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"],
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"],
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"],
  ["test/fixtures/off-path-bypass.arch", "204118fcc797222fefd31695a5aee83a269c5796f43a255704e5b076668b1df1"], // RM9.552: door hints offer only what fits (was f934032f).
  ["test/fixtures/roof-planes/entry-canopy.arch", "7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810"],
  ["test/fixtures/roof-planes/gable-room.arch", "4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675"],
  ["test/fixtures/roof-planes/measured-living-room.arch", "5fda283e4179dae1a69a3d5322bf2f66d73368cb44d3ad70e4386d4476471b9b"],
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"],
  ["test/fixtures/section/marks.arch", "2d8efdce98892518cd26625dc6c68d984d296d126374fe1cf93a3d11b12cfc9f"],
  ["test/fixtures/shared-grid/shared-grid.arch", "26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c"],
  ["test/fixtures/sheet-text/sheet-text.arch", "31fdd59ab04ca85d828cca8c71577ac843d08fd4696ee55486890d7b75eb9134"],
  ["test/fixtures/slab-clear/levels.arch", "86961eef77df1f470d139fd310208c676224176e96e25ebda65231677a24a2f8"],
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"],
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"],
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "3302ed7123b0bd6d87fbc8b4bafe2c75f84bc0a0483dbd7bb9514141fa6d5cac"], // RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
  ["test/fixtures/wall-closure/annex-garage.arch", "ad76e15cc248b47777351bb675d1637b8bd611f5e0802c33935334601ecf4ce0"], // RM9.510: a free wall end stops on its last point (was 5654674b).
  ["test/fixtures/wall-closure/annex-porch.arch", "cd0f0231c0746124426e53e1bdd50590b0934ac093b2c1a14a9031f6cf937c7b"], // RM9.510: a free wall end stops on its last point (was 66754811).
  ["test/fixtures/wall-closure/not-boundary-wall.arch", "d611b26efc2c30ddb1b29f34d566a1228714ec3067e2f2bf9e4c06ff79c6dfe8"], // RM9.510: a free wall end stops on its last point (was af70c2f1).
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  ["test/fixtures/wall-closure/not-free-standing.arch", "0cc55f12436c1ff413c90f0923b43217741d890eabae5e735a95569b1994d38b"], // RM9.510: a free wall end stops on its last point (was b70325de).
  ["test/fixtures/wall-closure/not-garden-wall.arch", "a6ca3f65350da554c676db1168eb7ccaaea7512c06491b34bdec52161c04fb4f"], // RM9.510: a free wall end stops on its last point (was ca3f8787).
  ["test/fixtures/wall-closure/not-parapet.arch", "8a7c38a48110553e9674df9c7f71a7f12cb5ff87aea008887e82d40f85616cf1"], // RM9.510: a free wall end stops on its last point (was 09a267a1).
  ["test/fixtures/wall-closure/not-roof-terrace.arch", "a9c4902a5d81adc659ed8baebfd5aa9a291fcfa6eb777546c6979a1ff57ecb4b"], // RM9.510: a free wall end stops on its last point (was 1e494d56).
  ["test/fixtures/wall-closure/open-ring.arch", "ffa91fb75cd56f030b160cee54a9921b01a06b6bfbde49a30d0517dd85255ac3"], // RM9.510: a free wall end stops on its last point (was 374e2a82).
  ["test/fixtures/window-kinds/window-kinds.arch", "3aed9e3916d60de103a6f4f9ff67640683ae4538d674b5ee05e84545ab6c8547"],
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/recovery-corpus/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  ["test/recovery-corpus/clinic.arch", "ec668c04ae35258788c0374c32ffe3378cf2688a2d819815c79b5705e0df695e"],
  ["test/recovery-corpus/materials.arch", "ab47e6b06764b66476b422fb2220c317e21e677df9917bfacfae8274c6f59b39"], // RM9.424: the corner of two walls is mitred (was a87f36ff); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 7faad0c0)
  ["test/recovery-corpus/parametric.arch", "d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf"],
  // RM9.299: fridge redrawn (was f33d2325)
  ["test/recovery-corpus/studio.arch", "28b186d2978bc25161ddc0e8b09ee3ea526b2cc42b242a5eaed6b7e0086e01a4"], // RM9.438: lint gains W_FURN_CLEARANCE (was 1c832c85); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was cf29579b)
  // RM9.299: fridge redrawn (was e675c101)
  ["test/recovery-corpus/terrace-row.arch", "02ae53077a7ee271dbd22c7de26bac5bf8155527670563a9ab9385f35a34912f"], // RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 2ba32fb8)
  ["test/recovery-corpus/themed.arch", "15fd06ad46fbc80f52c3ecfccbffa784e1cb7862180bb1e4dbc2a59b04d1cd81"],
  ["test/recovery-corpus/two-storey.arch", "64704cb678fd6193b81215ec080ac8a5c5337f9a1cf1774bfb4fde911be8b7cb"], // RM9.438: the suggested shower stands clear of the basin (was 367887b6)
  ["eval/goldens/accessible-bath.arch", "c452bc67828c096a39d7bb8402e03f6e464936c9b8eb5eb696fcc860fad284c4"],
  ["eval/goldens/accessible-flat.arch", "90fe151efd6e436f2acb7c809e3ef408bc81a55f6497e45e9adc0d087ad629b9"],
  ["eval/goldens/against-wall-bath.arch", "0beb00aa8d53097b094015641cf405ffc51906c0d8e73ffed9ca0d0d53cdb591"],
  ["eval/goldens/anchor-furniture.arch", "d0cdcc6424ae2919c8b662dbe1e8331ec6326aa218f126df7dffde2d2e51085f"],
  ["eval/goldens/attach-openings.arch", "617ce2770236f6bb3cb5f7c17985c8fa7e7491266392a2f407fddd466f7d3864"],
  ["eval/goldens/bungalow.arch", "2dd3b1c94834fe56f913b8d569de45d9c535352989f0be2b1d2ec5c0c7542916"],
  ["eval/goldens/compact-studio.arch", "a7ccfca0f1d7b647a3504844afa39ad7eef477cbc234da93405395640563ac29"],
  ["eval/goldens/core-and-shell.arch", "c8a9da404d055a30e123def89980244de52c81aea6a8b2dfc44626414788a13b"],
  ["eval/goldens/dims-auto-cottage.arch", "fc95c51a41b795eb80ac4c0bf40825b7d0da14b3cace9c95b73fcfe95bed02c2"],
  // RM9.299: fridge redrawn (was 312847c1)
  ["eval/goldens/galley-kitchen.arch", "dd437cf1323e197bef04b07bdcf468b6f9cce0856919675bb555b6b569449275"],
  ["eval/goldens/l-shaped-flat.arch", "a7b3ecdc3e464a43f00a52bd3e0247e0ed6889e121f3a20e98ce18225daca46e"],
  ["eval/goldens/office.arch", "f394aabe8b4a39dc550664503f87cb696134bb27f429996408675bfbdb922a70"],
  ["eval/goldens/open-plan-loft.arch", "0f64c0a0516dd18e74f7444d7001d963219213b7d53414b56bf7ffa8d6764fa6"],
  ["eval/goldens/reception-suite.arch", "6f0bea0ee8fa5a9fc77bba7c1784f4c80112dc408632e9d91f9bc7c329b1bd1c"],
  ["eval/goldens/relational-studio.arch", "77457febe1ff4821f7899bcbe084b1375699367e66acdb1fea53ff31123dc64a"],
  ["eval/goldens/scripting-units.arch", "9d273c352fca9afad0b8187f8f09899c7cd36451199bbd2be27f94ba01ba7f0e"],
  ["eval/goldens/sized-bedrooms.arch", "0d6cb81a6a118b56fdffcad61ecfe06a24a6a8fd8250bf4ff47d528762db1359"],
  // RM9.299: fridge redrawn (was b9aec50d)
  ["eval/goldens/sized-kitchen-flat.arch", "eaac3d542d4a09e260e24024b40bbfd1cfce631647360e2261c698ec300f110d"], // RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 701f4a73)
  // RM9.299: fridge redrawn (was 23e512a1)
  ["eval/goldens/sized-office-mix.arch", "387742a2399f2bd52a51874546e89ad08d23a2013eb65efc277feb0c03c88503"],
  // RM9.299: fridge redrawn (was c4a3f22b)
  ["eval/goldens/sized-wet-room.arch", "57e628bb6a1ffa2462e7612c0e3d9e4a1d19b7e49e4a2ba324708674283d3435"], // RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 6de77e3d)
  ["eval/goldens/strip-attach-clean.arch", "8c2005bcb8f883157bba82d621c2289f3bd515123406351cab46c4380e2eb003"],
  ["eval/goldens/strip-corridor.arch", "96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088"],
  // RM9.299: fridge redrawn (was 627e3d8e)
  ["eval/goldens/three-bed-2bath.arch", "0c979d3ca82b763c47b76ac9e3a989127daf13b7bd281d4c951dd5b5dd7e5829"], // RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was ab24c116)
  ["eval/goldens/two-bath-flat.arch", "931439dd0c739e954ba79a5723c552119047042b4dcdd794d6a2a1e945147b91"],
  ["eval/goldens/two-bed-hall.arch", "cd4d436c3d42988f559f77668bb9d5d8062d569c30433d4af9352d1e6de4ea53"],
  ["eval/faults/blocked-doorway.arch", "b76de27200bb0436593eed69d52d0264144534bbc2de8f1a80b29dadf2b62abf"], // RM9.552: door hints offer only what fits (was 9b28603c).
  ["eval/faults/combined.arch", "1ac07baa4138776c26854ad018c84fa79badec3591183dc74aa73204475ab79c"], // RM9.552: door hints offer only what fits (was f6a73b0a).
  ["eval/faults/furniture-through-wall.arch", "967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572"],
  ["eval/faults/off-wall-door.arch", "e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce"],
  ["eval/faults/off-wall-opening.arch", "f9bacff6744869c593495aeaf70bbad14fd83120ea1f6ac68b707689c0a93377"],
  ["eval/faults/off-wall-window.arch", "d7d4661ff74975a2165205c68bc0d9f10d8e7ead04c17322e2674408cd84caae"],
  ["eval/fidelity-plans/capped-wet-room.laundered.arch", "b480ecc659976def17ccf14804c0450803be412024cbe43efab90f00c19093e6"], // RM9.552: door hints offer only what fits (was 7c298139).
  ["eval/fidelity-plans/four-bed-cap.laundered.arch", "7525664fdfbc475e349688370a01847126943c7d26483d31e7a1c29a9e19ded8"],
  ["eval/fidelity-plans/min-bedroom-flat.faithful.arch", "6e8ae65bfd5460f13e0b71a9c735ca3055b193bf18ce2b8e6b6f739ac7e790ee"],
  ["eval/fidelity-plans/min-bedroom-flat.laundered.arch", "caf68eb87bb0adc1656ebc9fc14291568e9fe4f87385d81cbafa5d1e5526efd7"],
  ["eval/fidelity-plans/over-programmed-flat.laundered.arch", "c90343386ad0401fd4dc52357c14783b264e00e5ce8db0a0791c5e1c50cab3da"],
  ["eval/fidelity-plans/two-bed-min-area.faithful.arch", "fc39790ad0866896d9ed268fbe8457374d96851b050197467ffffa494363c75d"],
  ["eval/fidelity-plans/two-bed-min-area.laundered.arch", "72254b54feb01c6d6db6a523968090e011b30647624b6912476497d1fa019726"],
  ["eval/fidelity-plans/wide-doorways.faithful.arch", "c1426b13fafdc78a243d7ab69df80af192ae687450b7ef0289ec2433e01e155e"],
  ["eval/fidelity-plans/wide-doorways.laundered.arch", "3402f681ffa3c1539560e5264060501a1b581b3aedb320b17ee02ccbe900f23c"],
  ["inline:gable-ceiling", "095f708d25ff9ccf6947809717c8727b7fae42e8a72a4bb69f75947be5a83c40"],
  ["inline:gable-ceiling-flat", "095f708d25ff9ccf6947809717c8727b7fae42e8a72a4bb69f75947be5a83c40"],
  ["inline:mono-ceiling-flat", "046ed1aaa06873e63f0984b5ccadb1fb6e4abcff0ed9fc12eb4d62dee4e028ac"],
  ["inline:constructed-section-degrees", "5edfd2f9ac33799ce7c78984e720e53d37fac31c1dcf90aaeba90e260c573cab"],
  ["inline:polygon-rise", "321584850150ada8672e5634e725127ba0825e09394dfac6c300cc87c2975b0d"],
  ["inline:refused-kneewall", "e42925fafe67d24d77fe60eb9f149459003911b100afd678a46a97fe1ac75c03"],
  ["inline:refused-collar", "6fcc4f13f1acefdf0d0d24f697718e269a94c9ef97d0cd887cfca47031633f83"], // RM9.464 (was 813f48b5): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 813f48b5
  ["inline:slope-as-names", "d7b3d475cc4449e680a2a4ac9943cb4730cd1e6da1ca1b44002fe6b985142d82"],
  ["inline:slope-reassigned-after-roof", "8ad06fdabb16d1baed81561d579c39c587e371c5607bf7a4427d4466d55a4f9a"],
  ["inline:slope-called-after-roof", "b6fa7ba4895953097cf59afe2b48756f208a8413dea8b05afcef2546c12c640e"],
  ["inline:slope-after-flat", "360232154bc5bf752d7ea5d8f75dadc345b12fac78c26362dd47549cfe2d8472"], // roof status (was 8361f0c7): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 8361f0c7
  ["inline:malformed-after-ceiling", "e7179989e5fa480cb902079ba30a5cc0d52eff632375dd0dc4fca753a6bd3489"], // roof status (was 6600d7fe): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 6600d7fe
  ["inline:placed-gable-turned", "6c5015c500c4b801c1426bc1b796618329941c0e9e7573effe8512a98ac0146a"],
  ["inline:collar-edge-snap", "279d0bef3c0fff1ef0a561e5cff29f528c69fcecab6683fe40114ae8ff9e5186"],
  ["inline:attic-before", "bfd36afc58af85d4f182540a28ec674956000752ab619d069792c67a447c0a22"],
  ["inline:attic-flat-2000", "bfd36afc58af85d4f182540a28ec674956000752ab619d069792c67a447c0a22"],
  ["inline:attic-partition-void", "a69b5a80812bda51260cd9d6ccd6f88fdf15be9239095fe62515c1f599db81d7"], // RM9.510: a free wall end stops on its last point (was 8ec61d2c).
  ["inline:attic-partly-covered", "2246d502c56708f506cacf52bb090b5b65033966eeaeb67d04a90ebcedc66a46"],
  ["inline:gable-attic", "33bc7172f9a677b1219c32c8a6678862a28a9a8133fa83b4eae6f22bc01b8e98"],
  ["inline:wing-attic", "4d06d014ee9eb7f034e27dbb80a548c44ecca5b83ea3995a9235f2d548a8a33c"],
  ["inline:section-attic", "cecaa8979f2560f28ec9690536eddb39c309e271d6e5c19568d8d84a1f606580"],
  ["inline:low-attic", "ecbd4954545dc32ef2d81a5ceb0734404736f8e94716c1c0163cc78d044e26aa"],
  ["inline:two-own-roofs", "87af0988672ad148f7c8aae1743d86043baeb67c676f48e92793c7099ac6ff96"],
];

/**
 * `[row, digest of the clear-height surfaces]`, including the carried attics without a flue.
 *
 * RM9.344 (owner ruling RM-D362) moved the 40 rows with a ridge: it stops at the inner wall faces and breaks at text and
 * stairs, and nothing else on their pages or in their facts moves. The values before are in #2324.
 */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const CLEAR_HEIGHT: [string, string][] = [
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was c7c7d5a2)
  ["test/fixtures/roof-planes/entry-canopy.arch", "7fbfe11edcddbf22e95921b4986b0653dbfeba52b4643a94091b2b80d17d05b4"],
  ["test/fixtures/roof-planes/gable-room.arch", "e9642bd3973fd1b91aae49bdeec9a62240a69942f86a7401d2d00de87a00bd23"],
  ["test/fixtures/roof-planes/measured-living-room.arch", "1f1e84e3e7ebf33586e10378d82d9e7dfa4a2830a5d913066af0764869d7a219"],
  ["inline:gable-ceiling", "52dc87efee7e999a324674ee9a858c012cc1697107641faa6375e6bbe20edc86"],
  ["inline:gable-ceiling-flat", "bc04564f1500429fd995bf4f73f10205227d2c7f07b569c5743f3a1c415d38f0"], // RM9.201: the label leaves a door (was 340bddcb)
  ["inline:mono-ceiling-flat", "472fd692aaa3dab6ed9ab38f5a685cb13a50f8281b58dc85e5b2e1247f3cf789"],
  ["inline:constructed-section-degrees", "a9a483ff7ce8e9b0d9873dc747d94cf1f4ad96b514c92a742df6c2ff46962f16"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was 0781dd05)
  ["inline:polygon-rise", "5b5402831650568b3d2eb937c09a0d25ac28e0d5b3133f275e52848dd8dec9ad"],
  ["inline:refused-kneewall", "b7adaa6550e5a51e8c3a270a07e5e21d1beeed66d6a44d4b12995b2952b41f41"],
  ["inline:refused-collar", "8cd4bd7797884cafb00118d5aec5c89dfea5cf9e6cd715f3c14156ea56289910"], // RM9.464 (was 3d9daee1): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 3d9daee1
  ["inline:slope-as-names", "f824c09982295fd759916a1b6b1b21b85c68b0b0570c8734102faa1240bb2293"],
  ["inline:slope-reassigned-after-roof", "3166506a2578a45ae9ed1dc24f526e6a08d1c635169311464d593b3c6b1e63b6"], // RM9.201: the label moves along its line (was d4dee2b3)
  ["inline:slope-called-after-roof", "d123f52f6a5f2015b1aac56bbe90ae5cc330568156ecb2ea8c797e4f887c8eae"], // RM9.588: "1.00 m" leaves the gap over "Nook" for a leader (was 1abaf425; putting the old SVG back gives it). RM9.201: the label moves, lines broken at a name (was bf4fffe5)
  ["inline:slope-after-flat", "f3d6b6bf1dd392cdfc4bab5d217882406378591a9b98747adc09cbf165152053"], // roof status (was e66b2017): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives e66b2017
  ["inline:malformed-after-ceiling", "4b3d2561ab741be44ee4791303cbb484f03d47b823df5608e77cfe07202352cd"], // roof status (was f397ed28): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives f397ed28
  ["inline:placed-gable-turned", "ccee6c2519012f1dc9d6721a9717f9781770b6a31fa95be511ada337e1202c2b"],
  ["inline:collar-edge-snap", "64e0cf0a06f47710add1dcc33dbc56dd469bfdefff8d4f3911cf8ee4ffede702"],
  ["inline:attic-before", "289376508fbb058bcae479f9dc85cb4b03457249f3810a46d0f299cc32bc1c41"],
  ["inline:attic-flat-2000", "2425329125fbfe2d4fe87e0e59cf7a0c3517a04f60fb6521988b351567ffd137"],
  ["inline:attic-partition-void", "559c7061a42bb7ab23e7d7928c42e8ff768dda2d5ed5b710f36e0bcb49edecbc"], // RM9.510: a free wall end stops on its last point (was c4e09118).
  ["inline:attic-partly-covered", "0502ea050aa835a8f9718b368e535049b4f3dd3d9bd6d3f4b66cb4bd5878745f"],
  // RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8)
  // RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["inline:wing-attic", "d38572b951fc648f5c86ca54ef723ebc20e17b1766d4e88852bd1ca20a2d4525"],
  ["inline:section-attic", "bde7b22cfde98b8ebda1fed30a6363a41bf072e59d2042951df2c004f811b9ec"],
  ["inline:low-attic", "432c506be102f27285629b5fa1db452c3902e5442fae876d91f31a899f07e006"],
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
  ["inline:woflv-partition", "1051c5989cda46bd262fd791a2879c165564d44a4962162ee5fe4ba6dcf267bd"], // RM9.201: a line broken at a text (was 45e694fa)
  ["inline:woflv-partly-covered", "63e0436e71d500253f5579fb3a0ff3ef48cdfe407495b356a791753823c70c88"],
  ["inline:woflv-round-room", "a5beae1355f8241efe733233f6166a6c898e68355e78ca0819c33e5eb4c3ed4c"],
  ["inline:woflv-overlap", "8b7337b0eec333e090d85b4ae8797533a6c6ad819f8a4a303a53403316d5df45"], // RM9.201: lines broken at a text (was da3df026)
  ["inline:woflv-lift", "fdcd4287cdcbdddabb473d7135ea6cad97adc078954b3dd555c68969eea13e8a"],
  ["inline:woflv-escalator", "df2b57e94615a43defca3b1c6114314286d2133484331f54229eaf25ec7a4102"],
  ["inline:woflv-sliver", "08b474ca7c6c5acfc1213599f4c0942c1adbcff464f6bfb22a6496521d5d1289"],
  ["inline:woflv-l-stair", "df4d40a250d48db74f7949177748ad3390b8d20c67fa5f968bbeaa67800cd9a0"], // RM9.201: a line broken at a text (was ce2428a9)
  ["inline:woflv-column-in-wall", "a1077b2b119b8366364ae0b51b0f51c360ad87dc5b550b5ef5194dcf0b3a8217"],
  ["inline:woflv-column-in-partition", "ba782b6739577caf55b979c71710646f973b48830b78d499d79eb77fcb42890c"],
  ["inline:woflv-stair-in-partition", "393296c375715f8702b6025f5e25269b4f8031185530a157f9b0174288c8ab06"],
  ["inline:woflv-column-on-floor", "6b9b22fe1a7dcdf7d17cd488b3405141bc4772cff1c30f96c9d2068ed31da378"],
  ["inline:woflv-pile-400", "692c13ae941d6f3ae9ead0be59f80687cb7213f24d6f6619f665fb56ce60b636"], // RM9.201: lines and ridge broken at texts, spent reads named (was 91c9eeb6)
  ["inline:woflv-pile-720", "9e912f1d8ac0cbc48f72648f13f830fe50bb939dac85b0d01c17cf11dd0131da"], // RM9.201: lines and ridge broken at texts, spent reads named (was 58d9f07b)
  ["inline:woflv-turning-stair-roof", "2a8e5e4b48e6cfa2cdccc09d442e1f45905842ced70ea32b7c1bba0b6a3aa784"], // RM9.201: a short 2.00 m line gets its label (was 9e1ef036)
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was f0da9476)
  ["inline:stairs-attic", "720d3f2445fa0e60895a88eb4215522a846cb073eed273c88bc9696be1f9d859"],
];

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
const CLEAR = new Map(CLEAR_HEIGHT);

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
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([name]) => name)).toEqual([...ROWS.keys()]);
  });

  it("pins every roof plane except the gable with flues, plus the original refusals", () => {
    expect(allRows.size).toBe(615); // ST.4: a stair that ends on winders, no roof (was 614); RM9.376: two appliance pairs (was 610)
    const due = [...allRows.keys()].filter(planedOrRefused);
    expect(CLEAR_HEIGHT.map(([name]) => name)).toEqual(due.filter((name) => name !== GABLE));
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

  it.each(CLEAR_HEIGHT)(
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
