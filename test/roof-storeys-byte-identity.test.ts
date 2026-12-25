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
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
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
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d)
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
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8"], // RM9.516: a default sill is marked `sill_default` (was 86c46b0f). RM9.438: example source edited (was 15eb6948)
  ["examples/showcase/city-apartment.arch", "d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/courtyard-home.arch", "7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07"], // RM9.516: a default sill is marked `sill_default` (was b30109ef)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
  ["examples/showcase/drafting-sheets.blueprint.arch", "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436"], // RM9.516: a default sill is marked `sill_default` (was 7f28799e)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a"], // RM9.516: a default sill is marked `sill_default` (was a29729b7)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
  ["examples/showcase/drafting-sheets.materials.arch", "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d"], // RM9.516: a default sill is marked `sill_default` (was 54e75c6e)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
  ["examples/showcase/drafting-sheets.presentation.arch", "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86"], // RM9.516: a default sill is marked `sill_default` (was df090789)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
  ["examples/showcase/drafting-sheets.rendered.arch", "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27"], // RM9.516: a default sill is marked `sill_default` (was 6be1348e)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
  ["examples/showcase/drafting-sheets.theme-from.arch", "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920"], // RM9.516: a default sill is marked `sill_default` (was 7c4437e9)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
  ["examples/showcase/drafting-sheets.theme-override.arch", "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c"], // RM9.516: a default sill is marked `sill_default` (was b87003b5)
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b"], // RM9.516: a default sill is marked `sill_default` (was 7d660985)
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134"], // RM9.516: a default sill is marked `sill_default` (was f071aba6)
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547"], // RM9.516: a default sill is marked `sill_default` (was 5bcb330a)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.arch", "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093)
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207"], // RM9.516: a default sill is marked `sill_default` (was fea2963c)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0"], // RM9.516: a default sill is marked `sill_default` (was 848a7c7d). RM9.438: example source edited (was bb22ad57)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417"], // RM9.516: a default sill is marked `sill_default` (was 662f3280)
  ["examples/showcase/row-houses.arch", "5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c). RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50)
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "39cb26beb93a2f3cef14e81fd83243c9771885604072a627d066dfd599daf2d6"], // RM9.516: a default sill is marked `sill_default` (was d1c4d7eb). RM9.469: rack, two pods, one WC moved off columns (was 2254dad0)
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35)
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1)
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42)
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  ["test/fixtures/corner-window/corner-window.arch", "8c3c7fa9edf09e09cad0782d369e48640a74129fe90a848785c0a45bc2b12cfb"], // RM9.516: a default sill is marked `sill_default` (was 134a5edb)
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007)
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
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f).
  ["test/fixtures/roof-planes/entry-canopy.arch", "7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810"],
  ["test/fixtures/roof-planes/gable-room.arch", "4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675"],
  ["test/fixtures/roof-planes/measured-living-room.arch", "f4b33de36ea8de4365b0f539911e24aefb43d8e735828a632251e4c239dc0a96"], // RM9.516: a default sill is marked `sill_default` (was 5fda283e)
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"],
  ["test/fixtures/section/marks.arch", "41c9abd32fe47810e156cbb8d921ee9d1681095643e8b9feb3f56f2fbf8f4b1f"], // RM9.516: a default sill is marked `sill_default` (was 2d8efdce)
  ["test/fixtures/shared-grid/shared-grid.arch", "26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c"],
  ["test/fixtures/sheet-text/sheet-text.arch", "f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["test/fixtures/slab-clear/levels.arch", "301bede0c0e5a782c2e66b59ec2681d580cf28a638106470b6b2befe860f715a"], // RM1.5b: a printed negative half rounds away from zero (was 86961eef)
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"],
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"],
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
  ["test/fixtures/wall-closure/annex-garage.arch", "a33e369c4a64942c6b9de8069ae6290b2f4c56dff99ffe53331ea747c9ab1492"], // RM1.5b: a printed negative half rounds away from zero (was 5654674b)
  ["test/fixtures/wall-closure/annex-porch.arch", "667548115b384b2a44b4e1358f175cadb0d34068c90e63de22f5e5bea9add30d"],
  ["test/fixtures/wall-closure/not-boundary-wall.arch", "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53"],
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  ["test/fixtures/wall-closure/not-free-standing.arch", "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58"],
  ["test/fixtures/wall-closure/not-garden-wall.arch", "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3"],
  ["test/fixtures/wall-closure/not-parapet.arch", "6ffdfe76d8f3b348764a6aa6ec44528a54e030f4f7ba1f29e42421c9240ab49a"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 09a267a1)
  ["test/fixtures/wall-closure/not-roof-terrace.arch", "8aee8021dc7a51d673ec2d4a187fab097502300f512bc631709856c7ba8f98b3"], // RM1.5b: a printed negative half rounds away from zero (was 1e494d56)
  ["test/fixtures/wall-closure/open-ring.arch", "374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785"],
  ["test/fixtures/window-kinds/window-kinds.arch", "c94fbf76343d73984f5e64c9719791e59e2fb5d0c09967e4d677569cf9d54e74"], // RM9.516: a default sill is marked `sill_default` (was 3aed9e39)
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/recovery-corpus/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  ["test/recovery-corpus/clinic.arch", "ec668c04ae35258788c0374c32ffe3378cf2688a2d819815c79b5705e0df695e"],
  ["test/recovery-corpus/materials.arch", "ab47e6b06764b66476b422fb2220c317e21e677df9917bfacfae8274c6f59b39"], // RM9.424: the corner of two walls is mitred (was a87f36ff); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 7faad0c0)
  ["test/recovery-corpus/parametric.arch", "d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf"],
  // RM9.299: fridge redrawn (was f33d2325)
  ["test/recovery-corpus/studio.arch", "5e572408630ff6ae2211ebb78f164d8f5aada472a62db50c67490558412e5547"], // RM9.551: lint hints name a change that was tried (was 28b186d2). RM9.438: lint gains W_FURN_CLEARANCE (was 1c832c85); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was cf29579b)
  // RM9.299: fridge redrawn (was e675c101)
  ["test/recovery-corpus/terrace-row.arch", "673d162a4313452a0327235e5da48b78cf77f26c2523b07becb10d607b79c7d1"], // RM1.5b: a printed negative half rounds away from zero (was 02ae5307). RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 2ba32fb8)
  ["test/recovery-corpus/themed.arch", "4e6e014353cf19e2868d42f7854fbdc127632d532245656cf77117941b91711e"], // RM1.5b: a printed negative half rounds away from zero; RM9.551: lint hints name a change that was tried (was 15fd06ad)
  ["test/recovery-corpus/two-storey.arch", "dbf62d32ee3a013a0c423a332e671cf3affb090a6c87c29b4734f064781cb36f"], // RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 64704cb6). RM9.438: the suggested shower stands clear of the basin (was 367887b6)
  ["eval/goldens/accessible-bath.arch", "c452bc67828c096a39d7bb8402e03f6e464936c9b8eb5eb696fcc860fad284c4"],
  ["eval/goldens/accessible-flat.arch", "85b88928c6ef7c3f1ae2cdd974f7854f6d824b48b16bef438cde3cc862b1bf6d"], // RM1.5b: a printed negative half rounds away from zero (was 90fe151e)
  ["eval/goldens/against-wall-bath.arch", "0beb00aa8d53097b094015641cf405ffc51906c0d8e73ffed9ca0d0d53cdb591"],
  ["eval/goldens/anchor-furniture.arch", "862dfa7d543af28ec851022ebc58e4ccbc6051850d99435d5ddbb4b407b23b8a"], // RM1.5b: a printed negative half rounds away from zero (was d0cdcc64)
  ["eval/goldens/attach-openings.arch", "617ce2770236f6bb3cb5f7c17985c8fa7e7491266392a2f407fddd466f7d3864"],
  ["eval/goldens/bungalow.arch", "2dd3b1c94834fe56f913b8d569de45d9c535352989f0be2b1d2ec5c0c7542916"],
  ["eval/goldens/compact-studio.arch", "5d7e60b1763fd345f349cd2686414b4c6caa3ae553932d066735e48a6e642767"], // RM9.551: lint hints name a change that was tried (was a7ccfca0)
  ["eval/goldens/core-and-shell.arch", "1d99d6d026eaeb2d2397681bde0f781eb450267ab0793411268b5db6f63855f7"], // RM9.551: lint hints name a change that was tried (was c8a9da40)
  ["eval/goldens/dims-auto-cottage.arch", "aa24306ab0568a7cc4f90ea56556c6b7daaad4ebefd96bca00d9f25fd7334847"], // RM9.551: lint hints name a change that was tried (was fc95c51a)
  // RM9.299: fridge redrawn (was 312847c1)
  ["eval/goldens/galley-kitchen.arch", "7a9bb352745980a0a51740e05028102dc6719cd9fa38f684702b4df73e35b558"], // RM9.551: lint hints name a change that was tried (was dd437cf1)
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
  ["eval/goldens/three-bed-2bath.arch", "7f08a6b51413a3d062894cd495c67dfe3abbce412f783f269cf7ad7d0f29b9a7"], // RM1.5b: a printed negative half rounds away from zero (was 0c979d3c). RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was ab24c116)
  ["eval/goldens/two-bath-flat.arch", "931439dd0c739e954ba79a5723c552119047042b4dcdd794d6a2a1e945147b91"],
  ["eval/goldens/two-bed-hall.arch", "cd4d436c3d42988f559f77668bb9d5d8062d569c30433d4af9352d1e6de4ea53"],
  ["eval/faults/blocked-doorway.arch", "a7e55e7886860c7dc5fd7138fe0cb19152346c64c9584ac895f73d330ff62e56"], // RM9.551: lint hints name a change that was tried (was b76de272). RM9.552: door hints offer only what fits (was 9b28603c).
  ["eval/faults/combined.arch", "54cdadde679bd4170fc5aef568ab00c204ce4e5990573dbd1df8c7d95d55b6cb"], // RM9.551: lint hints name a change that was tried (was 1ac07baa). RM9.552: door hints offer only what fits (was f6a73b0a).
  ["eval/faults/furniture-through-wall.arch", "967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572"],
  ["eval/faults/off-wall-door.arch", "e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce"],
  ["eval/faults/off-wall-opening.arch", "f9bacff6744869c593495aeaf70bbad14fd83120ea1f6ac68b707689c0a93377"],
  ["eval/faults/off-wall-window.arch", "d7d4661ff74975a2165205c68bc0d9f10d8e7ead04c17322e2674408cd84caae"],
  ["eval/fidelity-plans/capped-wet-room.laundered.arch", "3440cb9bb4c0f1eaa0eca42eb2b49db9f0dc51d9d6cdca54ba4f48d3e9556c09"], // RM1.5b: a printed negative half rounds away from zero (was b480ecc6). RM9.552: door hints offer only what fits (was 7c298139).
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
  ["inline:attic-partition-void", "8ec61d2c34d05baf842484c0f4d5a8ceb4852d8100268b93862dc65b9e05a50a"],
  ["inline:attic-partly-covered", "275b9a38a0bc58ee27d27d1e86478dd3b783d20abbb82f1bf7eedf49a126f54e"], // RM1.5b: a printed negative half rounds away from zero (was 2246d502)
  ["inline:gable-attic", "33bc7172f9a677b1219c32c8a6678862a28a9a8133fa83b4eae6f22bc01b8e98"],
  ["inline:wing-attic", "a1c238f46c9820b3442fc6228b6316285973bb5863456d25b66e258ad9dc261d"], // RM1.5b: a printed negative half rounds away from zero (was 4d06d014)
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
  ["test/fixtures/roof-planes/measured-living-room.arch", "b2013af512defe88afdb3d9305b7a9a19b704082b49c3bc0db2d12a601b5f148"], // RM9.516: a default sill is marked `sill_default` (was 1f1e84e3)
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
  ["inline:attic-partition-void", "c4e0911809b60faf4f0d0fc4debe2b327d2e4aa0bcb0414d54d5336689858acd"],
  ["inline:attic-partly-covered", "cd9fd9ae0feda3dd369548d4b29ff66ddbdb5471df4760d079fcb2e330e94e03"], // RM1.5b: a printed negative half rounds away from zero (was 0502ea05)
  // RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8)
  // RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["inline:wing-attic", "20698678ce716924e2cfc863ca195b28b1611a67ab0c1b33bfea276cf3a28c36"], // RM1.5b: a printed negative half rounds away from zero (was d38572b9)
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
  ["inline:woflv-partly-covered", "507d2e8977057b73ea08ec6b2409e2f1e9f3db4474de256cd809ccdacbda45d6"], // RM1.5b: a printed negative half rounds away from zero (was 63e0436e)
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
  ["inline:woflv-turning-stair-roof", "efb7cfef0648ca88bb1b90733164fe12fd82bbf782218c82a277f37ccdc45919"], // RM9.516: a default sill is marked `sill_default` (was 2a8e5e4b). RM9.201: a short 2.00 m line gets its label (was 9e1ef036)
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
