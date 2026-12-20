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
  ["examples/showcase/courtyard-home.arch", "008ddfd0c3beba194e1b386e480a28e86ac844bd346d5801abc1ca5ef0cdb700"], // RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148)
  ["examples/showcase/drafting-sheets.arch", "91c3a002f4b6042b31c5bb58267716e4bda0465b80c053bb73b5021ac6baeff6"],
  ["examples/showcase/drafting-sheets.blueprint.arch", "cd4f536220d6be290724d20a5b7ff775fb2590471ad02dc9fc62288180ba97ee"],
  ["examples/showcase/drafting-sheets.dark.arch", "fce3b93f7bd94fd6612cc9187f2ac9e98fc1f374ced0ee7e4e6dd37643e751c1"],
  ["examples/showcase/drafting-sheets.materials.arch", "6fa2e562a87275fe61ace08f84b31ef19f814c7e068a5e4236369d313c9f88a8"],
  ["examples/showcase/drafting-sheets.mono.arch", "4678d85d12454567991bdc1b416b25e26c9b2d5f76ab12bf8beb223434c6c5b0"],
  ["examples/showcase/drafting-sheets.presentation.arch", "16efdcc42a66197d967b4ad4d0ae99212385850b204f9950b6b9c659444a74f3"],
  ["examples/showcase/drafting-sheets.rendered.arch", "6aba76a8083c6d77d3980c16c0f2eaeec6a30f859127a64e1972e92778e09de7"],
  ["examples/showcase/drafting-sheets.theme-from.arch", "a749d4c01a35b65e2747faa582b7059f4034ef33542258890513d6477b8faef3"],
  ["examples/showcase/drafting-sheets.theme-override.arch", "b24128d3093a0ed5ba3cea10ea7f1dadeecbbced0cb5f9129ace6d887643518e"],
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
  ["test/fixtures/corner-window/corner-window.arch", "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d"],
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
  ["test/fixtures/roof-planes/measured-living-room.arch", "5fda283e4179dae1a69a3d5322bf2f66d73368cb44d3ad70e4386d4476471b9b"],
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
  ["test/fixtures/wall-closure/not-boundary-wall.arch", "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53"],
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  ["test/fixtures/wall-closure/not-free-standing.arch", "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58"],
  ["test/fixtures/wall-closure/not-garden-wall.arch", "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3"],
  ["test/fixtures/wall-closure/not-parapet.arch", "09a267a128412824d927d6bb7ed4da4077a5bdfc83e4780314754f08dede1b6e"],
  ["test/fixtures/wall-closure/not-roof-terrace.arch", "1e494d56415368ae52a4ee6a5620d6d29671a79484803feafe692f35450047de"],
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
  ["eval/fidelity-plans/capped-wet-room.laundered.arch", "7c2981396af8b782810c0102809a9682c75bdb4db0639e2e76e46649b701e48f"],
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
  ["inline:refused-collar", "813f48b59d98b2f38bd11921d8edc1abef31ae5763819115d84e94c9c9f2c675"],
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
  ["inline:attic-partly-covered", "2246d502c56708f506cacf52bb090b5b65033966eeaeb67d04a90ebcedc66a46"],
  ["inline:gable-attic", "33bc7172f9a677b1219c32c8a6678862a28a9a8133fa83b4eae6f22bc01b8e98"],
  ["inline:wing-attic", "4d06d014ee9eb7f034e27dbb80a548c44ecca5b83ea3995a9235f2d548a8a33c"],
  ["inline:section-attic", "cecaa8979f2560f28ec9690536eddb39c309e271d6e5c19568d8d84a1f606580"],
  ["inline:low-attic", "ecbd4954545dc32ef2d81a5ceb0734404736f8e94716c1c0163cc78d044e26aa"],
  ["inline:two-own-roofs", "87af0988672ad148f7c8aae1743d86043baeb67c676f48e92793c7099ac6ff96"],
];

/** `[row, digest of the clear-height surfaces]`, including the carried attics without a flue. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const CLEAR_HEIGHT: [string, string][] = [
  ["test/fixtures/roof-planes/entry-canopy.arch", "c7c7d5a222aa8d342f9d0f8b1c44bec4641d9da42470974b62d72ab3cac384bc"],
  ["test/fixtures/roof-planes/gable-room.arch", "9b754de2ab55068b6417184d6f52fbd7cfea8f6942caefaeb1fe56d734a571be"],
  ["test/fixtures/roof-planes/measured-living-room.arch", "1f1e84e3e7ebf33586e10378d82d9e7dfa4a2830a5d913066af0764869d7a219"],
  ["inline:gable-ceiling", "abfaf894b269dca7aac51df34cbd061e430eea6b040d58f8303b8a232927f8d8"],
  ["inline:gable-ceiling-flat", "35deba3fd26f5ee571f2980999e10981a8cc13d7244ae0885bdd98f6153f9c1f"],
  ["inline:mono-ceiling-flat", "472fd692aaa3dab6ed9ab38f5a685cb13a50f8281b58dc85e5b2e1247f3cf789"],
  ["inline:constructed-section-degrees", "7900dfb06b7a60809ce8f5b93bafc4282d88e32ae05dd1f621f4957177628595"],
  ["inline:polygon-rise", "0781dd0504c88941cc3ca1a67bf7ff2ec03fc0c5c4b11af17a7f39eab3535326"],
  ["inline:refused-kneewall", "b7adaa6550e5a51e8c3a270a07e5e21d1beeed66d6a44d4b12995b2952b41f41"],
  ["inline:refused-collar", "3d9daee19c698638272440f149baef2852482b16b9a8cc11e959338859d6de24"],
  ["inline:slope-as-names", "5b0eff456a420d9bbcb1635582ed22edbb2ca7d82b6fdb78ae8828cc6369d240"],
  ["inline:slope-reassigned-after-roof", "2aedd364b81842d3f7b81fe1d98873632adf911cbf0a110c9f37080d8848dd3a"],
  ["inline:slope-called-after-roof", "595a3e1587ba0466e0dc460e089ae785c10d6453b775759f3d0889c52f21aa7a"],
  ["inline:slope-after-flat", "f3d6b6bf1dd392cdfc4bab5d217882406378591a9b98747adc09cbf165152053"], // roof status (was e66b2017): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives e66b2017
  ["inline:malformed-after-ceiling", "4b3d2561ab741be44ee4791303cbb484f03d47b823df5608e77cfe07202352cd"], // roof status (was f397ed28): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives f397ed28
  ["inline:placed-gable-turned", "fa0e3783a0f48589b3fd803d17f1f0aefd8f156758a6582e384d8fee4014b8bb"],
  ["inline:collar-edge-snap", "a4495eec946d1cf30076b963d8c073f0bd50ebd8ef1aa97a12f3e9669a4813d0"],
  ["inline:attic-before", "32551e38569b159f20bac492d82326774f828c7a3775676af360787043a5e228"],
  ["inline:attic-flat-2000", "17e4e5c9a840c495e815df6e350462656e963511e7b03976434775fdcc09c612"],
  ["inline:attic-partition-void", "4049aaa038e0f107a0daada0f2b993e2815bcca3f8377b97f005fcb0ebf997c7"],
  ["inline:attic-partly-covered", "688f3768b2586cb3c1d72b8453e79a065458a9482604393394caf2d8c30f7e7d"],
  ["inline:wing-attic", "3a0657aa014dc9dfa3ba49ce5781129c53a1797939b85d3d61ef47b6aad3a525"],
  ["inline:section-attic", "89c9e5e282c6452c13723b3d31ff452ff9162334e40b18a486a76a9f9e0233ec"],
  ["inline:low-attic", "7db56388b0a6cc392b03ec6e398bc55a581c6a6f17fa475b1e21c013bd7b63bf"],
  ["inline:two-own-roofs", "dfec8032d704d879ea9d5eee79f257e7819143ac87313a19440b0f260998264d"],
  ["inline:woflv-no-use", "100b2da74b425d10b4e4c3adf9cd50f92ac78b92acff04ef3b73393c3dde07ef"],
  ["inline:woflv-storage", "7be7d7a1983a5db025f4a67b8fd5caff87f7c29ba060ca24914b968350d6f127"],
  ["inline:woflv-terrace", "ab8279fbee9d40bd44f2ef7ccde8d9746b18354640ff21000f5f2df7294a22e3"],
  ["inline:woflv-stair", "ccfd525ecea212c0a24cea57e8a3c7a1530b081576b3416924a8631d003de997"],
  ["inline:woflv-column", "14a0ca0d98eb3a273c2d2357fc660fb0982f0d02babe962a782f6ed65f5626dc"],
  ["inline:woflv-fireplace", "e83623515ac6016a53ead619b9c5397189066cbb5734cd2a512bf7f537816e60"],
  ["inline:woflv-raised", "9dafc4074bcf31ecb07f9635dc099794146c5a6e9c9bc2e78cbb02cf5fd214ac"],
  ["inline:woflv-attic-before", "b989932f23bbb48c07f4e49dc79f8494620d5e6c7078152ccd8211eaf9c1f20a"],
  ["inline:woflv-attic-after", "50db95ac15230a58781cb39ab265d288d532f07ca45a64ab881135b7040b2a0b"],
  ["inline:woflv-partition", "f04a00b4322abfa7f39a2b5bd0056a361bcb4fd33ed0a9c81a1c8615f87e399b"],
  ["inline:woflv-partly-covered", "3d8b49bdbab85e36700b089a94e29d0fb13c898e9965016d263f0ea5b882b875"],
  ["inline:woflv-round-room", "f7dd29279a9d3ee3a198d127b93d5463a0958b057896d05d8d01f539b87fddfd"],
  ["inline:woflv-overlap", "02db10f4675d0984d6988df7e56563871459cf97b2f4eda2547242db4b66bc46"],
  ["inline:woflv-lift", "9e8f1596d7fc62951549c728fd0f1a914da874d5231fc5fa11e785718ee95955"],
  ["inline:woflv-escalator", "261a46c01eeb280ae9ef49bb33c53bea0eb50ecaeef77ca02bd28504fb33cadf"],
  ["inline:woflv-sliver", "d8b4a5515f99f15cab37f6d68d7ba0fbbea597027bc15a4777bac4df88ed5214"],
  ["inline:woflv-l-stair", "5c97d9f9a44664e79c0a8cc5a8fae674b2b572ac377764a26e6032a176ce79d2"],
  ["inline:woflv-column-in-wall", "19c0f5a7ef2bef905e9008433adb53492da09b1d598edf7dbabfc3f799329305"],
  ["inline:woflv-column-in-partition", "d9e71ca8a0e9dbf6dcd3a148879254b1a3993db5daeecfeab3e8cca988803834"],
  ["inline:woflv-stair-in-partition", "908a37db6faaee6931be000157898c9708242e0ec4a205e02f03c6debb7add36"],
  ["inline:woflv-column-on-floor", "485f43655b9e20e90e29028dd1f4b947fcd042b0802cf779cee661e06b59050b"],
  ["inline:woflv-pile-400", "91c9eeb6d4773874bf5fc65a67204f2d6e02ebdc27a5889e35985849c820cae6"],
  ["inline:woflv-pile-720", "58d9f07bab544eb44b8aefcf8906017ad11047d99453b85085da969282a44813"],
  ["inline:woflv-turning-stair-roof", "07e0a540a3aea32d0612a1497cb461230676732ee6c511210eaf8878d40b98a5"],
  ["inline:stairs-attic", "f0da94766148031db6578dd88111d02ca26eaf1ae3f4d0c792f6e163f716ee2c"],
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
    expect(allRows.size).toBe(608);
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
