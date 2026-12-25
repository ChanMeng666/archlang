/**
 * Room adjacency and `W_BOUNDARY_NO_WALL` under the step meter: `describe()`, `lint()`, every
 * page's SVG and the compile diagnostics are byte-identical over the corpus, a storey's adjacency
 * that runs out of steps says so per room (`adjacent_omitted: "budget"`), a storey's boundary
 * pairs that run out keep the warnings found and say so in the coverage report, and `reroll()`
 * charges each proof what that analysis spent.
 *
 * The rows were taken with this file's own digest (`test/helpers/analysis-meter-law.ts`) over
 * `main`'s `src/` at ba2bb2242, before adjacency was metered (unpacked with `git archive`); the
 * same digest over the metered `src/` gave all 155 rows back unchanged. With the edge-pair rate
 * planted 1,000 times too costly, `circles-20` and `circles-60` moved (their later rooms lost
 * their lists), so the law sees a meter that cuts. Charging the sort of each room's candidates
 * and the rectangle pairs' overhead (review of #1638) left all 155 rows unchanged too. Metering
 * `W_BOUNDARY_NO_WALL` left them unchanged again, with three rows of overlapping rectangles
 * (`rows-*`) added, taken over the same `main` tree; with that rule's edge-pair charge planted
 * 1,000 times too costly, the three `rows-*` rows moved and no corpus row did. A red row is a
 * finding to explain, never a row to re-take.
 */

import { resolvePlan, resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { buildLintContext } from "../src/lint/context.js";
import { boundaryNoWall, boundaryNoWallPairs } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { DEFAULT_TOL, type RoomBox, roomBox } from "../src/analyze.js";
import { roomsAdjacent } from "../src/analyze/room-kinds.js";
import type { RRoom } from "../src/ir.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { roomAdjacency } from "../src/describe.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  compileForProof,
  MAX_REROLL_PROOF_STEPS,
  REROLL_STEPS_PER_ANALYSIS_STEP,
  REROLL_STEPS_PER_EVAL_STEP,
  REROLL_STEPS_PER_UNIT,
  rerollProofSteps,
  rerollWithin,
  resetRerollCache,
} from "../src/reroll.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse as parseUnmemoised } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import {
  analysisMeterDigest,
  analysisMeterLawFiles,
  analysisMeterSourceDigest,
  overlappingCircles,
  overlappingRows,
} from "./helpers/analysis-meter-law.js";
import { worldFor } from "./helpers/world.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

const PINNED: [string, string][] = [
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
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e)
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a"], // RM9.516: a default sill is marked `sill_default` (was a29729b7)
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e)
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9)
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789)
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e)
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9)
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5)
  ],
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
  [
    "test/fixtures/corner-window/corner-window.arch",
    "8c3c7fa9edf09e09cad0782d369e48640a74129fe90a848785c0a45bc2b12cfb", // RM9.516: a default sill is marked `sill_default` (was 134a5edb)
  ],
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
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "f4b33de36ea8de4365b0f539911e24aefb43d8e735828a632251e4c239dc0a96", // RM9.516: a default sill is marked `sill_default` (was 5fda283e)
  ], // RM9.210, taken on the card's branch; no existing row moved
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
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53",
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58",
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3",
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "6ffdfe76d8f3b348764a6aa6ec44528a54e030f4f7ba1f29e42421c9240ab49a"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 09a267a1)
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "8aee8021dc7a51d673ec2d4a187fab097502300f512bc631709856c7ba8f98b3", // RM1.5b: a printed negative half rounds away from zero (was 1e494d56)
  ],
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
  [
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
    "3440cb9bb4c0f1eaa0eca42eb2b49db9f0dc51d9d6cdca54ba4f48d3e9556c09", // RM1.5b: a printed negative half rounds away from zero (was b480ecc6). RM9.552: door hints offer only what fits (was 7c298139).
  ],
  [
    "eval/fidelity-plans/four-bed-cap.laundered.arch",
    "7525664fdfbc475e349688370a01847126943c7d26483d31e7a1c29a9e19ded8",
  ],
  [
    "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
    "6e8ae65bfd5460f13e0b71a9c735ca3055b193bf18ce2b8e6b6f739ac7e790ee",
  ],
  [
    "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
    "caf68eb87bb0adc1656ebc9fc14291568e9fe4f87385d81cbafa5d1e5526efd7",
  ],
  [
    "eval/fidelity-plans/over-programmed-flat.laundered.arch",
    "c90343386ad0401fd4dc52357c14783b264e00e5ce8db0a0791c5e1c50cab3da",
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.faithful.arch",
    "fc39790ad0866896d9ed268fbe8457374d96851b050197467ffffa494363c75d",
  ],
  [
    "eval/fidelity-plans/two-bed-min-area.laundered.arch",
    "72254b54feb01c6d6db6a523968090e011b30647624b6912476497d1fa019726",
  ],
  [
    "eval/fidelity-plans/wide-doorways.faithful.arch",
    "c1426b13fafdc78a243d7ab69df80af192ae687450b7ef0289ec2433e01e155e",
  ],
  [
    "eval/fidelity-plans/wide-doorways.laundered.arch",
    "3402f681ffa3c1539560e5264060501a1b581b3aedb320b17ee02ccbe900f23c",
  ],
  ["circles-2", "22eb114953def796ef185a43abeccad84b975a2aefea895b1b28fb92845dce41"], // RM1.5b: a printed negative half rounds away from zero (was e953a789)
  ["circles-20", "9421ae0cabfddf3228952b18a4dd902b6cb572fc222547d15d8d5e868cd98423"], // RM1.5b: a printed negative half rounds away from zero (was 4adea4f5)
  ["circles-60", "d5ce1ac5e21ca95d25d34afb711ee83919f30ee42fd9ccae335493e06048eeac"], // RM1.5b: a printed negative half rounds away from zero (was d4ee4cd4)
  ["rows-10", "bf13d12a55826552b49ab346d256b5b0cdf99ab6e9a055dfec00aeaef02439d5"], // RM1.5b: a printed negative half rounds away from zero (was 351b4b3e)
  ["rows-60", "a8e5e7ef8e8c7f6a3c80ed3f03b24b7fbb89753543627ca46f48fa98eda973ed"], // RM1.5b: a printed negative half rounds away from zero (was ba309372)
  ["rows-150", "f08e62e6c34c30c1e7baac6c410e27b1bdf837cf7dc6bcc5e9db719910a4d627"], // RM1.5b: a printed negative half rounds away from zero (was 981b3e87)
];

/** The steps `W_BOUNDARY_NO_WALL` alone notes over every storey of `src`, as `lint()` runs it. */
const enclosureSteps = (src: string, world: World = NULL_WORLD): number => {
  const { ir, levels } = resolvePlan(src, { world });
  if (!ir) return 0;
  return lintStoreys(ir, levels, DEFAULT_RULESET.tolMm).reduce(
    (n, s) =>
      n +
      countAnalysisSteps(() => boundaryNoWall.check(buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building)))
        .steps,
    0,
  );
};

describe("analysis-meter byte-identity law (room adjacency metered)", () => {
  it("every corpus plan, and overlapping circles under the budget, is unchanged", async () => {
    await settleWorkerRpc();
    let costliest = 0;
    let lintCostliest = 0;
    const omitted: string[] = [];
    const api: CompilerApi = {
      compile,
      lint: ((src: string, opts?: Parameters<typeof lint>[1]) => {
        const { value, steps } = countAnalysisSteps(() => lint(src, opts));
        lintCostliest = Math.max(lintCostliest, steps);
        return value;
      }) as typeof lint,
      describe: ((src: string, opts?: Parameters<typeof describePlan>[1]) => {
        const { value, steps } = countAnalysisSteps(() => describePlan(src, opts));
        costliest = Math.max(costliest, steps);
        if (value.rooms.some((r) => r.adjacent_omitted)) omitted.push(value.plan);
        return value;
      }) as typeof describePlan,
    };
    const files = analysisMeterLawFiles();
    const rows: [string, string][] = [];
    // The whole corpus is 53 s under coverage: a turn of the event loop between plans.
    for (const f of files) {
      await yieldToEventLoop();
      rows.push([f, analysisMeterDigest(api, f)]);
    }
    const corpusCostliest = costliest;
    const corpusLintCostliest = lintCostliest;
    for (const n of [2, 20, 60]) {
      await yieldToEventLoop();
      rows.push([`circles-${n}`, analysisMeterSourceDigest(api, overlappingCircles(n))]);
    }
    for (const n of [10, 60, 150]) {
      await yieldToEventLoop();
      rows.push([`rows-${n}`, analysisMeterSourceDigest(api, overlappingRows(n))]);
    }
    expect(rows).toEqual(PINNED);
    expect(omitted).toEqual([]);
    // The margin: the costliest corpus plan (`showcase/library-pavilion.arch`) spent 5,310 steps
    // on adjacency, every storey together, when measured; each storey's meter holds 5,000,000.
    expect(corpusCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `circles-60` spends 2,040,120: under the budget, every room listed.
    expect(costliest).toBeLessThan(MAX_EVAL_STEPS);
    // What a corpus plan's `lint()` notes: its `W_BOUNDARY_NO_WALL` steps and its own drawing's room-label
    // relocation (card RM9.152). `test/fixtures/star30.arch` notes the most, 42,134 when measured.
    expect(corpusLintCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `W_BOUNDARY_NO_WALL` alone: the costliest, `showcase/library-pavilion.arch`, spent 8,667.
    let enclosureCostliest = 0;
    for (const f of files) {
      await yieldToEventLoop();
      enclosureCostliest = Math.max(enclosureCostliest, enclosureSteps(readFileSync(f, "utf8"), worldFor(dirname(f))));
    }
    expect(enclosureCostliest).toBeGreaterThan(0);
    expect(enclosureCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `rows-150` (300 rooms, 22,500 warnings) spends 2,517,523: under the budget, every pair judged
    // (2,760,097 with its drawing's relocation, card RM9.152).
    expect(lintCostliest).toBeLessThan(MAX_EVAL_STEPS);
  }, 120_000);
});

describe("a storey's adjacency past its step budget", () => {
  const src = overlappingCircles(300);

  it("measures rooms in element order, then omits the rest, the same every time", () => {
    const { value, steps } = countAnalysisSteps(() => describePlan(src));
    expect(value.ok).toBe(true);
    const first = value.rooms.findIndex((r) => r.adjacent_omitted);
    // Measured: 29 of the 300 rooms have their lists (a round room's charge here is about 172,000 steps).
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(300);
    for (const r of value.rooms.slice(first)) expect(r).toMatchObject({ adjacent: [], adjacent_omitted: "budget" });
    for (const r of value.rooms.slice(0, first)) expect(r.adjacent_omitted).toBeUndefined();
    // The charge that crossed the limit paid for work that never ran: the count stops at the limit.
    expect(steps).toBe(MAX_EVAL_STEPS);
    expect(JSON.stringify(describePlan(src))).toBe(JSON.stringify(value));
  }, 120_000);

  it("the rooms it did reach have the lists the unmetered definition gives", () => {
    const summary = describePlan(src);
    const reached = summary.rooms.filter((r) => !r.adjacent_omitted).length;
    const ir = resolvePlan(src).ir!;
    const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const rects = new Map<string, RoomBox>(roomEls.map((r) => [r.id, roomBox(r)]));
    // The definition (every ordered pair), for the rooms reached only: the whole storey is 10 s.
    const definition = roomEls
      .slice(0, reached)
      .map((r) =>
        roomEls
          .filter((o) => o.id !== r.id && roomsAdjacent(rects.get(r.id)!, rects.get(o.id)!, DEFAULT_TOL))
          .map((o) => o.id),
      );
    expect(summary.rooms.slice(0, reached).map((r) => r.adjacent)).toEqual(definition);
    // Outside a meter `roomAdjacency` counts nothing: a small storey is listed whole.
    const few = roomEls.slice(0, 5);
    expect(roomAdjacency(few, rects, DEFAULT_TOL)).toHaveLength(5);
  }, 120_000);
});

describe("each storey's adjacency has a meter of its own", () => {
  it("two storeys each near the budget are both measured whole, and the top level is not measured again", () => {
    const storey = (level: number) =>
      `  level ${level} {\n    for i in 0..91 { room circle at (i*10,0) radius 3000 }\n  }`;
    const src = `plan "A" {\n  units mm\n${storey(0)}\n${storey(1)}\n}\n`;
    const one = countAnalysisSteps(() => describePlan(overlappingCircles(91))).steps;
    // 4,720,170 measured: under one storey's 5,000,000, and two of them are over it.
    expect(one).toBeLessThan(MAX_EVAL_STEPS);
    expect(2 * one).toBeGreaterThan(MAX_EVAL_STEPS);
    const { value, steps } = countAnalysisSteps(() => describePlan(src));
    expect(value.levels).toHaveLength(2);
    for (const level of value.levels!) {
      expect(level.rooms).toHaveLength(91);
      expect(level.rooms.filter((r) => r.adjacent_omitted)).toEqual([]);
    }
    expect(value.rooms.filter((r) => r.adjacent_omitted)).toEqual([]);
    // Each storey once: the top level repeats the lowest storey's lists without measuring them.
    expect(steps).toBe(2 * one);
    expect(value.rooms.map((r) => r.adjacent)).toEqual(value.levels![0]!.rooms.map((r) => r.adjacent));
  }, 120_000);
});

describe("W_BOUNDARY_NO_WALL past its step budget", () => {
  it("keeps the warnings of the pairs it compared, in order, and the coverage report says the rest were not judged", () => {
    // 600 rooms in two rows of 300: 82,230 warnings unmetered, 34,617 within the budget when measured.
    const { ir, levels } = resolvePlan(overlappingRows(300));
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const skips: unknown[] = [];
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, (reason, _room, cap) =>
      skips.push({ reason, cap }),
    );
    const { value: metered, steps } = countAnalysisSteps(() => boundaryNoWall.check(ctx));
    expect(skips).toEqual([{ reason: "enclosure-budget", cap: "room-pairs" }]);
    expect(steps).toBe(MAX_EVAL_STEPS);
    // Outside a meter the same pairs, every one of them: the metered warnings are its first ones.
    const full: Diagnostic[] = [];
    boundaryNoWallPairs(buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building), full);
    expect(metered.length).toBeGreaterThan(0);
    expect(metered.length).toBeLessThan(full.length);
    expect(JSON.stringify(metered)).toBe(JSON.stringify(full.slice(0, metered.length)));
  }, 120_000);
});

describe("reroll() charges each proof the adjacency its describe() spends", () => {
  it("a plan of overlapping circles is charged their adjacency steps per proof", () => {
    const runs = Array.from({ length: 4 }, (_, r) =>
      [0, 1, 2]
        .map((i) => `  column at (${r * 2000 + i * 400}, -5000) size 100x100`)
        .concat(`  column id=sep${r} at (${r * 2000 + 1500}, -5000) size 50x50`)
        .join("\n"),
    ).join("\n");
    const src = overlappingCircles(40).replace("\n}\n", `\n${runs}\n}\n`);
    const analysis = countAnalysisSteps(() => describePlan(src)).steps;
    expect(analysis).toBeGreaterThan(0);
    const run = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(run.proofs).toBe(4);
    expect(run.steps).toBeGreaterThan(run.proofs * analysis);
  }, 120_000);

  it("and the W_BOUNDARY_NO_WALL steps its lint() spends: each term of the per-proof charge", () => {
    const runs = Array.from({ length: 4 }, (_, r) =>
      [0, 1, 2]
        .map((i) => `  column at (${r * 2000 + i * 400}, -5000) size 100x100`)
        .concat(`  column id=sep${r} at (${r * 2000 + 1500}, -5000) size 50x50`)
        .join("\n"),
    ).join("\n");
    const src = overlappingRows(100).replace("\n}\n", `\n${runs}\n}\n`);
    const linted = countAnalysisSteps(() => lint(src)).steps;
    const described = countAnalysisSteps(() => describePlan(src)).steps;
    expect(linted).toBeGreaterThan(described);
    // The room-label relocation its compile drew (card RM9.152), which the compile notes in steps; its
    // lint() notes its own drawing's among `linted`.
    const { value: compiled, steps: relocated } = countAnalysisSteps(() => compileForProof(src, {}));
    expect(relocated).toBeGreaterThan(0);
    // The per-proof charge is the plan's evaluation steps at 5 a step, the relocation its compile drew
    // and the metered analysis of its describe() and lint() at 14 a step, and its drawing at 32 steps
    // a code unit: exactly, so a lint() left out of the analysis count (a smaller charge by `linted`)
    // or the compile's relocation left out (by `relocated`) turns this red.
    const { plan } = parseUnmemoised(src, BUILTIN_REGISTRY);
    const evaluated = evaluationSteps(
      resolveAll(link(plan!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD),
    );
    const drawn = compiled.pages.reduce((n, svg) => n + svg.length, 0);
    const perProof =
      evaluated * REROLL_STEPS_PER_EVAL_STEP +
      (relocated + described + linted) * REROLL_STEPS_PER_ANALYSIS_STEP +
      drawn * REROLL_STEPS_PER_UNIT;
    resetRerollCache();
    expect(rerollProofSteps(src)).toBe(perProof);
    const run = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(run.proofs).toBe(4);
    expect(run.steps).toBeGreaterThan(run.proofs * perProof);
  }, 120_000);

  it("and the room-label relocation its compile and its lint() draw (card RM9.152)", () => {
    // A hundred rooms whose long names bury one another, and a run of three columns, the one candidate.
    const crowd =
      '  for i in 0..10 {\n    for j in 0..10 {\n      room at (i * 20, j * 20) size 15x15 label "Living room with a long name"\n    }\n  }';
    const run = [0, 1, 2].map((i) => `  column at (${i * 400}, -5000) size 100x100`);
    const src = `plan "A" {\n  units mm\n${[crowd, ...run].join("\n")}\n}\n`;
    const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
    const linted = countAnalysisSteps(() => lint(src)).steps;
    // Each draws every label searched: about 2,000,000 reads, over 30,000 steps (143,427 measured).
    expect(relocated).toBeGreaterThan(30_000);
    expect(linted).toBeGreaterThan(30_000);
    resetRerollCache();
    const charged = rerollProofSteps(src)!;
    expect(charged).toBeGreaterThan(relocated + linted);
    // The one proof does not fit a budget short of the relocation by a step, and fits one that holds it.
    const whole = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(whole.proofs).toBe(1);
    expect(rerollWithin(src, {}, whole.steps - 1)).toMatchObject({ proofs: 0, complete: false });
    expect(rerollWithin(src, {}, whole.steps)).toMatchObject({ proofs: 1, complete: true });
  }, 120_000);
});

describe("reroll() makes the baseline's describe() and lint() only for a proof that can still fit", () => {
  // Two rows of overlapping rectangles, whose compile, describe() and lint() each note analysis
  // steps, and one run of three columns, the one candidate.
  const run = [0, 1, 2]
    .map((i) => `  column at (${i * 400}, -5000) size 100x100`)
    .concat("  column id=sep at (1500, -5000) size 50x50")
    .join("\n");
  const src = overlappingRows(100).replace("\n}\n", `\n${run}\n}\n`);
  const noted = (limit: number) => {
    resetRerollCache();
    return countAnalysisSteps(() => rerollWithin(src, {}, limit));
  };

  it("the rates are pinned", () => {
    expect([REROLL_STEPS_PER_EVAL_STEP, REROLL_STEPS_PER_ANALYSIS_STEP, REROLL_STEPS_PER_UNIT]).toEqual([5, 14, 32]);
  });

  it("stops after the compile, after describe(), or after lint(), as far as the first proof still fits", () => {
    const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
    const described = countAnalysisSteps(() => describePlan(src)).steps;
    const linted = countAnalysisSteps(() => lint(src)).steps;
    expect(Math.min(relocated, described, linted)).toBeGreaterThan(0);
    // Unbounded: the baseline whole, then the one proof's twin, each noting what it spent.
    const whole = noted(Number.POSITIVE_INFINITY);
    expect(whole.value).toMatchObject({ proofs: 1, complete: true });
    expect(whole.steps).toBe(2 * (relocated + described + linted));
    // One step short of the proof's charge: the whole baseline is made, then the proof is refused.
    const short = noted(whole.value.steps - 1);
    expect(short.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(short.steps).toBe(relocated + described + linted);
    // Short by the lint()'s part of it: lint() is never made.
    const noLint = noted(whole.value.steps - linted * REROLL_STEPS_PER_ANALYSIS_STEP - 1);
    expect(noLint.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(noLint.steps).toBe(relocated + described);
    // Short by the describe()'s part too: only the compile is made.
    const compileOnly = noted(whole.value.steps - (described + linted) * REROLL_STEPS_PER_ANALYSIS_STEP - 1);
    expect(compileOnly.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(compileOnly.steps).toBe(relocated);
    // With the memo holding only the compile, a later call makes the rest and answers as a fresh one.
    expect(countAnalysisSteps(() => rerollWithin(src, {}, whole.value.steps - 1))).toEqual({
      value: short.value,
      steps: described + linted,
    });
    expect(rerollWithin(src, {}, Number.POSITIVE_INFINITY)).toEqual(whole.value);
  }, 120_000);

  it("a plan with no candidate is only compiled", () => {
    const plain = overlappingRows(100);
    const relocated = countAnalysisSteps(() => compileForProof(plain, {})).steps;
    resetRerollCache();
    const { value, steps } = countAnalysisSteps(() => rerollWithin(plain, {}, Number.POSITIVE_INFINITY));
    expect(value).toMatchObject({ suggestions: [], proofs: 0, complete: true });
    expect(steps).toBe(relocated);
  }, 120_000);
});

describe("reroll()'s baseline is stopped inside its describe() and its lint() (card RM9.181)", () => {
  const run = [0, 1, 2].map((i) => `    column at (${i * 400}, -5000) size 100x100`).join("\n");
  /** `n` storeys of `body`, the lowest with one run of three columns, the one candidate. */
  const storeys = (n: number, body: string) =>
    `plan "A" {\n  units mm\n${Array.from(
      { length: n },
      (_, level) => `  level ${level} {\n${body}\n${level === 0 ? `${run}\n` : ""}  }`,
    ).join("\n")}\n}\n`;
  const rows = `    for i in 0..60 { room at (i*10,0) size 3000x1000 }\n    for i in 0..60 { room at (i*10,1000) size 3000x1000 }`;
  const circles = "    for i in 0..30 { room circle at (i*10,0) radius 3000 }";
  const fresh = (src: string, limit: number) => {
    resetRerollCache();
    return countAnalysisSteps(() => rerollWithin(src, {}, limit));
  };

  it.each([
    ["lint", storeys(4, rows)],
    ["describe", storeys(4, circles)],
  ] as const)(
    "a budget that a part of its %s() already passes leaves the later storeys unanalysed",
    (where, src) => {
      const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
      const described = countAnalysisSteps(() => describePlan(src)).steps;
      const linted = countAnalysisSteps(() => lint(src)).steps;
      const whole = fresh(src, Number.POSITIVE_INFINITY);
      expect(whole.value).toMatchObject({ proofs: 1, complete: true });
      expect(whole.value).not.toHaveProperty("stoppedAt");
      // Room for half of what that analysis notes, and for none of what comes after it.
      const [before, own, after] = where === "lint" ? [described, linted, 0] : [0, described, linted];
      const limit = whole.value.steps - (Math.ceil(own / 2) + after) * REROLL_STEPS_PER_ANALYSIS_STEP;
      const cut = fresh(src, limit);
      expect(cut.value).toMatchObject({ suggestions: [], proofs: 0, complete: false, stoppedAt: where });
      // Past the half, and short of the whole by at least the last of the four storeys (about a quarter).
      const spent = cut.steps - relocated - before;
      expect(spent).toBeGreaterThan(own / 2 - 1);
      expect(spent).toBeLessThan(own * 0.8);
      // Asked again, it refuses from what it noted the first time, analysing nothing.
      expect(countAnalysisSteps(() => rerollWithin(src, {}, limit))).toEqual({ value: cut.value, steps: 0 });
      // The stop leaves nothing behind: more room gives the whole answer, and the analyses their own.
      expect(rerollWithin(src, {}, Number.POSITIVE_INFINITY)).toEqual(whole.value);
      // With the whole baseline held, the small budget still answers as a fresh call does.
      expect(rerollWithin(src, {}, limit)).toEqual(cut.value);
      expect(countAnalysisSteps(() => lint(src)).steps).toBe(linted);
    },
    120_000,
  );

  it("exactly the room the proof needs is enough, and one step less is not", () => {
    const src = storeys(2, rows);
    const whole = fresh(src, Number.POSITIVE_INFINITY).value;
    expect(fresh(src, whole.steps).value).toEqual(whole);
    expect(fresh(src, whole.steps - 1).value).toMatchObject({ proofs: 0, complete: false, stoppedAt: "lint" });
  }, 120_000);

  it("ten storeys of 40 overlapping circles stop in describe() under the real budget, not after ten storeys", () => {
    const src = storeys(10, circles.replaceAll("0..30", "0..40"));
    const { value, steps } = fresh(src, MAX_REROLL_PROOF_STEPS);
    expect(value).toMatchObject({ suggestions: [], proofs: 0, complete: false, stoppedAt: "describe" });
    expect(value.steps).toBeLessThanOrEqual(MAX_REROLL_PROOF_STEPS);
    // The room the budget leaves, plus at most the one storey's analysis that crossed it: 3,046,488
    // noted when measured, where the whole describe() and lint() noted 10,238,808.
    expect(steps).toBeLessThanOrEqual(MAX_REROLL_PROOF_STEPS / REROLL_STEPS_PER_ANALYSIS_STEP + MAX_EVAL_STEPS);
  }, 30_000);
});

describe("corpus plans read with their own world", () => {
  it("an example that imports reads its modules (the law's world is the file's directory)", () => {
    const f = "examples/imports.arch";
    expect(describePlan(readFileSync(f, "utf8"), { world: worldFor(dirname(f)) }).ok).toBe(true);
  });
});
