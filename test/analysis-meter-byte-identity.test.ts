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
import { DEFAULT_TOL, type RoomBox, resolvePlan, roomBox, roomsAdjacent } from "../src/analyze.js";
import type { RRoom } from "../src/ir.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { roomAdjacency } from "../src/describe.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  compileForProof,
  REROLL_STEPS_PER_ANALYSIS_STEP,
  REROLL_STEPS_PER_EVAL_STEP,
  REROLL_STEPS_PER_UNIT,
  rerollProofSteps,
  rerollWithin,
  resetRerollCache,
} from "../src/reroll.js";
import { evaluationSteps, resolveAll } from "../src/ir.js";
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
import { settleWorkerRpc } from "./helpers/event-loop.js";

const PINNED: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  ["examples/bungalow.arch", "53c2ffed366332f69c35ab73885e48153140e87ffd92bb8355e76999e5f68955"],
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  ["examples/corner-cafe.arch", "d740f0f9e85fc3b2f0fb70d3a272f0024c4a9c1c2aa177b2670fa740886bcca5"],
  ["examples/courtyard-family.arch", "651f25bcc5d51363fecfc53abe81c1439f5eed8311700ef03cabeef3ce12fc86"], // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["examples/courtyard-house.arch", "889ec701d81f90d3fad9089c7377599cd7ececf05dc69c370b524a52a7775bd4"],
  ["examples/furnished-flat.arch", "a6c9de10cf823ac8362c6ec4129556787d6b171da153db9bb42a56296c0867cd"], // RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  ["examples/garden-house.arch", "0a246a2eebd367cd5d6a70affe9a0e044f35c7868491f32519ba454f21534490"], // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-loft.arch", "0e156cc7ab88b8f6b0643e0dae1b7370dd2fc5eb7241ed361b3a088ca57a2507"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
  ["examples/hillside-villa.arch", "bc081e81d20e024212d58801a2f53f6234771cb06ede97aa14b0b1fb683c21cc"],
  ["examples/imports.arch", "949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  ["examples/laneway-house.arch", "559e9ffd8a3c9003ad6a9e422039d1daf55a4d1b02736288bff05ec743cbcadf"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "9814b7cb482b99dd793435a825d88a11aebb5f92070a24827a0220335454d5a9"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "6ba8e1e8ad2ef611284a39f7948f23ec877b64d7281c7b5a52c7032eef3c6820"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"],
  ["examples/practice-office.arch", "1d1514958941fa6f43cf4b963bf34a4f6d4a111eb64563d2049d221f2f8b1a9b"],
  ["examples/relational.arch", "10e13b286448968092a9b5d55407c40026b9c1c2eb0365d875818d9442bb4d1b"],
  ["examples/remodel.arch", "793b30901ac8d35a4aea4be5db314ae59e55dc8ee97badf0b36e657f0ff37263"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  ["examples/showcase/cafe-bakery.arch", "fa34161fe761a6a0b1e942a8301d5f50b8b182b8154ba3423d40f21381b99a30"],
  ["examples/showcase/city-apartment.arch", "4eed0e3d002b4d1497adf29a66962764aecc9637dcdea5904543eeb731e122eb"], // RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/courtyard-home.arch", "008ddfd0c3beba194e1b386e480a28e86ac844bd346d5801abc1ca5ef0cdb700"], // RM9.299: bicycle, bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148)
  ["examples/showcase/drafting-sheets.arch", "91c3a002f4b6042b31c5bb58267716e4bda0465b80c053bb73b5021ac6baeff6"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "cd4f536220d6be290724d20a5b7ff775fb2590471ad02dc9fc62288180ba97ee",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "fce3b93f7bd94fd6612cc9187f2ac9e98fc1f374ced0ee7e4e6dd37643e751c1"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "6fa2e562a87275fe61ace08f84b31ef19f814c7e068a5e4236369d313c9f88a8",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "4678d85d12454567991bdc1b416b25e26c9b2d5f76ab12bf8beb223434c6c5b0"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "16efdcc42a66197d967b4ad4d0ae99212385850b204f9950b6b9c659444a74f3",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "6aba76a8083c6d77d3980c16c0f2eaeec6a30f859127a64e1972e92778e09de7",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "a749d4c01a35b65e2747faa582b7059f4034ef33542258890513d6477b8faef3",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "b24128d3093a0ed5ba3cea10ea7f1dadeecbbced0cb5f9129ace6d887643518e",
  ],
  ["examples/showcase/ferry-terminal.arch", "ae036a3e96bee6a530dceb73e810b288977ea9bb255dfbe660f26f6f9c66e24a"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  ["examples/showcase/garden-cottage.arch", "835da8c926c1e2d96fb0fba8be12be3dc25625c1315991f41f6675c17d85a850"],
  ["examples/showcase/garden-courtyard.arch", "8a2d4f86fdf14e43f5c6158502290eceade68e45e4f94b7dc12144b6563eabd5"],
  ["examples/showcase/health-centre.arch", "a334e747f58093c1a23fe6cb05f7914d5040a0a2cf81289ef4c18ecb9693377b"],
  ["examples/showcase/kit-of-parts.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"],
  ["examples/showcase/kit-of-parts.inline.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  ["examples/showcase/library-pavilion.arch", "ab9bf8a5d79e959f65a2224ad821cf3c091d743c903f57f834e62ce2637b3977"],
  ["examples/showcase/renovation.arch", "df63aca9a68d82c3c8fe38b70129ff51336426377c257d35db6e6caaea983921"],
  ["examples/showcase/riverside-house.arch", "27899b44490e45b1bfcd3c72c5032f3454b788dfd53c60bae6ef52c0ed905730"],
  ["examples/showcase/row-houses.arch", "6294fee6d321a061bcc4bd48f56e2cc4a24cb518d061c1e4f306415cc285245c"], // RM9.299: the bicycle redrawn (was 70350e50)
  ["examples/showcase/studio-office.arch", "fc7069f8493409826108d44bbf527f0e1d33c8269bd96a2ed81c564e75246ab2"],
  ["examples/studio.arch", "596c87df4052fe0519e99e4ec105ccc0ef61f2be285ce72784e1682bd29c8880"],
  ["examples/terrace-row.arch", "84613296fca0f75f043bb610ed8f976dc75b6ba8269570b93a74409b5ce92122"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  ["examples/tiny-house.arch", "e3b75eb111d8187b085840c8188e5170f07dcc0a339af2da92bff5fd14990fdf"],
  ["examples/townhouse.arch", "a8048bf0fa3e83c4f95c7272d106d2a80ed72610ac6b1da4ff9be2e58d10078d"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  ["examples/two-bed.arch", "faa904f4f51d7e3ffe0e29e3d4fa8a01cd613a77c7e7966d6fe7a1447014ae8e"],
  ["examples/two-storey.arch", "b021c696cf39acdfaac49040d3144fd084f046d9424446d28725e80e2a6dc766"],
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d",
  ],
  ["test/fixtures/dense-bays.arch", "a4a7b007c232ef42667a781ebf313e013320275a4757a757b45c1bc520afa173"],
  ["test/fixtures/dense-office.arch", "25edd3ce98c1826d5aafda9bb1175f54355bea4ad66efb31ec7da63e377d0399"],
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"],
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"],
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"],
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"],
  ["test/fixtures/gaps/gaps.arch", "b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54"],
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"],
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"],
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"],
  ["test/fixtures/off-path-bypass.arch", "f934032f9bbe548604eb56b70e9471d09c91c0647207d3514c53d72d7c00fe9c"],
  ["test/fixtures/roof-planes/entry-canopy.arch", "7e02a0b4300c5317c2d5c71cc98f2517190ede7692dba9d206997e8b6504f810"],
  ["test/fixtures/roof-planes/gable-room.arch", "4bc73e0e392d3bf36fb76d4455a40d9db85197c9af46c30cba60948d29315675"],
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "5fda283e4179dae1a69a3d5322bf2f66d73368cb44d3ad70e4386d4476471b9b",
  ], // RM9.210, taken on the card's branch; no existing row moved
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"],
  ["test/fixtures/section/marks.arch", "2d8efdce98892518cd26625dc6c68d984d296d126374fe1cf93a3d11b12cfc9f"],
  ["test/fixtures/shared-grid/shared-grid.arch", "26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c"],
  ["test/fixtures/sheet-text/sheet-text.arch", "31fdd59ab04ca85d828cca8c71577ac843d08fd4696ee55486890d7b75eb9134"],
  ["test/fixtures/slab-clear/levels.arch", "86961eef77df1f470d139fd310208c676224176e96e25ebda65231677a24a2f8"],
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"],
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"],
  ["test/fixtures/storeys-eaves-overflow.arch", "770d2088d3e10c8b9d089701eb9b23f6e824df12296f502ca91cdde541427a22"],
  ["test/fixtures/wall-closure/annex-garage.arch", "5654674bdec5df43b945cb89c0bfdd99b6dc6e64ee235ad976927d53c0ee9a5e"],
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
  ["test/fixtures/wall-closure/not-parapet.arch", "09a267a128412824d927d6bb7ed4da4077a5bdfc83e4780314754f08dede1b6e"],
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "1e494d56415368ae52a4ee6a5620d6d29671a79484803feafe692f35450047de",
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785"],
  ["test/fixtures/window-kinds/window-kinds.arch", "3aed9e3916d60de103a6f4f9ff67640683ae4538d674b5ee05e84545ab6c8547"],
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/recovery-corpus/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  ["test/recovery-corpus/clinic.arch", "ec668c04ae35258788c0374c32ffe3378cf2688a2d819815c79b5705e0df695e"],
  ["test/recovery-corpus/materials.arch", "a87f36ff20507dfda80cf6fe5e93a00fe59e00be1be8d81bf40eeac19e5a793c"],
  ["test/recovery-corpus/parametric.arch", "d79c84a2c4f12e11aa44d7a8be88a11329d9d5f17bb1175b8eb05b98f874baaf"],
  ["test/recovery-corpus/studio.arch", "f33d2325e689dae949ef65cdd563c59c4ab90657255a35bfc358b61ee65fdd35"],
  ["test/recovery-corpus/terrace-row.arch", "e675c101ed8bcdb7d7943b2eeaff0d9869039123ea877cee6ea1cd377f7cf18d"],
  ["test/recovery-corpus/themed.arch", "15fd06ad46fbc80f52c3ecfccbffa784e1cb7862180bb1e4dbc2a59b04d1cd81"],
  ["test/recovery-corpus/two-storey.arch", "367887b69f167297da2dfc55e381c4f7e9c3a0a0edff627b8efc8d9641a7617c"],
  ["eval/goldens/accessible-bath.arch", "c452bc67828c096a39d7bb8402e03f6e464936c9b8eb5eb696fcc860fad284c4"],
  ["eval/goldens/accessible-flat.arch", "90fe151efd6e436f2acb7c809e3ef408bc81a55f6497e45e9adc0d087ad629b9"],
  ["eval/goldens/against-wall-bath.arch", "0beb00aa8d53097b094015641cf405ffc51906c0d8e73ffed9ca0d0d53cdb591"],
  ["eval/goldens/anchor-furniture.arch", "d0cdcc6424ae2919c8b662dbe1e8331ec6326aa218f126df7dffde2d2e51085f"],
  ["eval/goldens/attach-openings.arch", "617ce2770236f6bb3cb5f7c17985c8fa7e7491266392a2f407fddd466f7d3864"],
  ["eval/goldens/bungalow.arch", "2dd3b1c94834fe56f913b8d569de45d9c535352989f0be2b1d2ec5c0c7542916"],
  ["eval/goldens/compact-studio.arch", "3724a180f3613ad50d2e12186c9e6ec1c73f97aefe090eaf3207778071bcd53f"],
  ["eval/goldens/core-and-shell.arch", "c8a9da404d055a30e123def89980244de52c81aea6a8b2dfc44626414788a13b"],
  ["eval/goldens/dims-auto-cottage.arch", "fc95c51a41b795eb80ac4c0bf40825b7d0da14b3cace9c95b73fcfe95bed02c2"],
  ["eval/goldens/galley-kitchen.arch", "312847c1655f90c6119ca3f97b9bf5af5859b83a621392cebea6f634a27a365e"],
  ["eval/goldens/l-shaped-flat.arch", "a7b3ecdc3e464a43f00a52bd3e0247e0ed6889e121f3a20e98ce18225daca46e"],
  ["eval/goldens/office.arch", "f394aabe8b4a39dc550664503f87cb696134bb27f429996408675bfbdb922a70"],
  ["eval/goldens/open-plan-loft.arch", "0f64c0a0516dd18e74f7444d7001d963219213b7d53414b56bf7ffa8d6764fa6"],
  ["eval/goldens/reception-suite.arch", "6f0bea0ee8fa5a9fc77bba7c1784f4c80112dc408632e9d91f9bc7c329b1bd1c"],
  ["eval/goldens/relational-studio.arch", "77457febe1ff4821f7899bcbe084b1375699367e66acdb1fea53ff31123dc64a"],
  ["eval/goldens/scripting-units.arch", "9d273c352fca9afad0b8187f8f09899c7cd36451199bbd2be27f94ba01ba7f0e"],
  ["eval/goldens/sized-bedrooms.arch", "0d6cb81a6a118b56fdffcad61ecfe06a24a6a8fd8250bf4ff47d528762db1359"],
  ["eval/goldens/sized-kitchen-flat.arch", "b9aec50d763c756afbe36d4cb9e222f92f47678d05f135a0174dcf26acc80aff"],
  ["eval/goldens/sized-office-mix.arch", "23e512a139014ac5667ad28199c17fbe65a0c88976e0d1b739a270761fcb4abd"],
  ["eval/goldens/sized-wet-room.arch", "c4a3f22b95b9ba16fd230d47fd24bd9cf47b7f835e4e73f1e41c08a71792ea19"],
  ["eval/goldens/strip-attach-clean.arch", "8c2005bcb8f883157bba82d621c2289f3bd515123406351cab46c4380e2eb003"],
  ["eval/goldens/strip-corridor.arch", "96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088"],
  ["eval/goldens/three-bed-2bath.arch", "627e3d8e841146017bb9a0a79e922fe0e1e1869039421656f007448f5c1beeca"],
  ["eval/goldens/two-bath-flat.arch", "931439dd0c739e954ba79a5723c552119047042b4dcdd794d6a2a1e945147b91"],
  ["eval/goldens/two-bed-hall.arch", "cd4d436c3d42988f559f77668bb9d5d8062d569c30433d4af9352d1e6de4ea53"],
  ["eval/faults/blocked-doorway.arch", "9b28603c677428ebcdbdbdef008a65e4bab54d99e8341b75a64642ea1b11d293"],
  ["eval/faults/combined.arch", "f6a73b0a53b94c70f65697d2cfaefa4e1dbdf76281274f527bbab8a19fbf2ab6"],
  ["eval/faults/furniture-through-wall.arch", "967b43f06cf645f2573a64da0c070f139a3e22b034fc9db8d0317c0c3475b572"],
  ["eval/faults/off-wall-door.arch", "e2f0339fd667c0fb4f48ff0ef6106a9ed7f4093d46d2385645f690777cbcafce"],
  ["eval/faults/off-wall-opening.arch", "f9bacff6744869c593495aeaf70bbad14fd83120ea1f6ac68b707689c0a93377"],
  ["eval/faults/off-wall-window.arch", "d7d4661ff74975a2165205c68bc0d9f10d8e7ead04c17322e2674408cd84caae"],
  [
    "eval/fidelity-plans/capped-wet-room.laundered.arch",
    "7c2981396af8b782810c0102809a9682c75bdb4db0639e2e76e46649b701e48f",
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
  ["circles-2", "e953a7890d6786436c1ec4ac0d11c229b8411b3d58e65ceaf9cba1dbe59b45f7"],
  ["circles-20", "4adea4f55aea77c0eccd975148a8827fac532e9b42b24793f25e47a14343f8f2"],
  ["circles-60", "d4ee4cd4a8670c95c446cf0b0d44f2e00b0941fd605f9a33f3131798c36e95e2"],
  ["rows-10", "351b4b3efd227fdd6c4f1ea5377b097e8c781d29bb188ae1b977ceeae5b7be04"],
  ["rows-60", "ba30937263181a82015b7647b5eef1d16fa37c6d294750ad6b7a709c0e4103b6"],
  ["rows-150", "981b3e87ded397119a6cf15b057298137ab85ed835e375443130bbd6dfe3282f"],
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
    const rows: [string, string][] = analysisMeterLawFiles().map((f) => [f, analysisMeterDigest(api, f)]);
    const corpusCostliest = costliest;
    const corpusLintCostliest = lintCostliest;
    for (const n of [2, 20, 60]) rows.push([`circles-${n}`, analysisMeterSourceDigest(api, overlappingCircles(n))]);
    for (const n of [10, 60, 150]) rows.push([`rows-${n}`, analysisMeterSourceDigest(api, overlappingRows(n))]);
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
    const enclosureCostliest = Math.max(
      ...analysisMeterLawFiles().map((f) => enclosureSteps(readFileSync(f, "utf8"), worldFor(dirname(f)))),
    );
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

describe("corpus plans read with their own world", () => {
  it("an example that imports reads its modules (the law's world is the file's directory)", () => {
    const f = "examples/imports.arch";
    expect(describePlan(readFileSync(f, "utf8"), { world: worldFor(dirname(f)) }).ok).toBe(true);
  });
});
