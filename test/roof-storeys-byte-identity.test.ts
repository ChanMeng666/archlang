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
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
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
  ["examples/garden-loft.arch", "30e7c6fd6276e68be9bc835467b2ba128c2f23ff98ee456262433254c8aaaf8e"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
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
  ["examples/library.arch", "505c99845931dc075c5d32e9e5d84e5a2e5de9927c6a6907ca978f9ad07b91cf"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "6ba8e1e8ad2ef611284a39f7948f23ec877b64d7281c7b5a52c7032eef3c6820"],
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
  ["examples/showcase/cafe-bakery.arch", "15eb69489581feb1b6dc341d585c0463c242c1fc8c7d0ab14dd42bb03f433592"],
  ["examples/showcase/city-apartment.arch", "34ea0345d28523ceb8cdf554662de63b03b7985d77de2d49722429f4e2327b8e"], // RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/courtyard-home.arch", "330b84582334d113273974902de3091c62b490d254a2a2593701551a1fbde3d9"], // RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148)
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
  ["examples/showcase/renovation.arch", "bb22ad57122a4acb0f3c842ba99ce5caf450892411de08baf5d2f66915903517"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd"],
  ["examples/showcase/row-houses.arch", "16d6229c3762f1c29d4596a0ac195d99d07ef5d77925755cf1ef9a0a185e21bb"], // RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50)
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "2254dad00ee846a151547c9de4cf4a5db38725e7cdc370d87d5511b579a7589f"],
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "590c3bbdad5bf25c5960f6dd8b17b0bcaa491666b25b0b45c6f9f45a4336777d"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "2007cec18ec6189917973d0f298ebaeb22f945f17aa098a4153d4138a8885b86"],
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "626ffd42a360dd088c910f43d54836497f1853085b8d4a6458515b0b80cdc603"],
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
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "9cf9db2bbfe43f17d13393855dc57b7082515519bc4d36421b14b11c41e6906e"],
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
  // RM9.299: fridge redrawn (was f33d2325)
  ["test/recovery-corpus/studio.arch", "1c832c85887e577c53a8a6c78d68933d348e6605cf486f38c873a701f37c69a3"],
  // RM9.299: fridge redrawn (was e675c101)
  ["test/recovery-corpus/terrace-row.arch", "2ba32fb845e652017a5a73f4cbe3c7047e111924bbac2ab2d20545e4a4e4b404"],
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
  ["eval/goldens/sized-kitchen-flat.arch", "701f4a735a021b7c4431e45ae5dec4e055ae346dd1926f6aa3d63a9ab4648a5c"],
  // RM9.299: fridge redrawn (was 23e512a1)
  ["eval/goldens/sized-office-mix.arch", "387742a2399f2bd52a51874546e89ad08d23a2013eb65efc277feb0c03c88503"],
  // RM9.299: fridge redrawn (was c4a3f22b)
  ["eval/goldens/sized-wet-room.arch", "6de77e3d38b7a1e4abc4860e5e5f0cda8365e9fe46aaa6d66ceeb252f79441c1"],
  ["eval/goldens/strip-attach-clean.arch", "8c2005bcb8f883157bba82d621c2289f3bd515123406351cab46c4380e2eb003"],
  ["eval/goldens/strip-corridor.arch", "96e675ed7af30b91846458e7827eea187198ff48c02e318a8571bc1472492088"],
  // RM9.299: fridge redrawn (was 627e3d8e)
  ["eval/goldens/three-bed-2bath.arch", "ab24c116ab676c522c580364203dd0a1b86d2ca2481626520e44e54618edce20"],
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
  // RM9.305: ridge broken at text, ends at the inner wall face (was 9b754de2)
  ["test/fixtures/roof-planes/gable-room.arch", "89ae90b0c069431ba46082aefd8a02a60fc2bd02171ce44b695c89917f6edd6e"],
  ["test/fixtures/roof-planes/measured-living-room.arch", "1f1e84e3e7ebf33586e10378d82d9e7dfa4a2830a5d913066af0764869d7a219"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was abfaf894)
  ["inline:gable-ceiling", "b45f38a7232cd4f797b2fd7afa82d8f2813a00ca218070937db78af9cd3a969c"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 35deba3f)
  ["inline:gable-ceiling-flat", "340bddcb67e90d0c14c241f35fc08b861ad2388038efc355bda641a92df70cde"],
  ["inline:mono-ceiling-flat", "472fd692aaa3dab6ed9ab38f5a685cb13a50f8281b58dc85e5b2e1247f3cf789"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 7900dfb0)
  ["inline:constructed-section-degrees", "a9a483ff7ce8e9b0d9873dc747d94cf1f4ad96b514c92a742df6c2ff46962f16"],
  ["inline:polygon-rise", "0781dd0504c88941cc3ca1a67bf7ff2ec03fc0c5c4b11af17a7f39eab3535326"],
  ["inline:refused-kneewall", "b7adaa6550e5a51e8c3a270a07e5e21d1beeed66d6a44d4b12995b2952b41f41"],
  ["inline:refused-collar", "3d9daee19c698638272440f149baef2852482b16b9a8cc11e959338859d6de24"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 5b0eff45)
  ["inline:slope-as-names", "f824c09982295fd759916a1b6b1b21b85c68b0b0570c8734102faa1240bb2293"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 2aedd364)
  ["inline:slope-reassigned-after-roof", "d4dee2b3b4e99f7dd7f65f22efb33b4014a3266a022d32155e10654a68aa8fd7"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 595a3e15)
  ["inline:slope-called-after-roof", "bf4fffe55eb2107bcee0ba5decfaf741bc8a5b09e6837d37ac494f5c1d86af1e"],
  ["inline:slope-after-flat", "f3d6b6bf1dd392cdfc4bab5d217882406378591a9b98747adc09cbf165152053"], // roof status (was e66b2017): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives e66b2017
  ["inline:malformed-after-ceiling", "4b3d2561ab741be44ee4791303cbb484f03d47b823df5608e77cfe07202352cd"], // roof status (was f397ed28): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives f397ed28
  // RM9.305: ridge broken at text, ends at the inner wall face (was fa0e3783)
  ["inline:placed-gable-turned", "ccee6c2519012f1dc9d6721a9717f9781770b6a31fa95be511ada337e1202c2b"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was a4495eec)
  ["inline:collar-edge-snap", "64e0cf0a06f47710add1dcc33dbc56dd469bfdefff8d4f3911cf8ee4ffede702"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 32551e38)
  ["inline:attic-before", "289376508fbb058bcae479f9dc85cb4b03457249f3810a46d0f299cc32bc1c41"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 17e4e5c9)
  ["inline:attic-flat-2000", "2425329125fbfe2d4fe87e0e59cf7a0c3517a04f60fb6521988b351567ffd137"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 4049aaa0)
  ["inline:attic-partition-void", "c4e0911809b60faf4f0d0fc4debe2b327d2e4aa0bcb0414d54d5336689858acd"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 688f3768)
  ["inline:attic-partly-covered", "0502ea050aa835a8f9718b368e535049b4f3dd3d9bd6d3f4b66cb4bd5878745f"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 3a0657aa)
  ["inline:wing-attic", "1141f1da7fff84663068092233cb98aa2714811d977abb2d42dc0198cf6c80e8"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 89c9e5e2)
  ["inline:section-attic", "bde7b22cfde98b8ebda1fed30a6363a41bf072e59d2042951df2c004f811b9ec"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 7db56388)
  ["inline:low-attic", "432c506be102f27285629b5fa1db452c3902e5442fae876d91f31a899f07e006"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was dfec8032)
  ["inline:two-own-roofs", "9d1140690432a674dec3850f859bf4e42cdd7482cfa592e96188f72b87ccba9b"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 100b2da7)
  ["inline:woflv-no-use", "4e9813e8b48a5fed001889a755bc34dd32bb36ffa41109927c3e170c4a74130c"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 7be7d7a1)
  ["inline:woflv-storage", "26b0c20d4479eebc7fe1bf6b04f5ba14e67843e82336d87c2dd86d1b3d7b180a"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was ab8279fb)
  ["inline:woflv-terrace", "915effd48576d104a542c944c15b7d87a9920e5525c1b8bbe07aa8a8b3c98749"],
  // RM9.305: ridge ends at the inner wall face (was ccfd525e)
  ["inline:woflv-stair", "28ffbc974a0ca7b78a228f51dfba0daa5c416451599f0f4344e7a1547a8bca11"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 14a0ca0d)
  ["inline:woflv-column", "9eb870f37450002b7394d63ee57f0cbd5514d27374d489599006a05ae0259fc8"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was e8362351)
  ["inline:woflv-fireplace", "d34cb9217f8e335c4bf61cd824bfb9860dd3ad6026cc5389a03f4d31f54b9a26"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 9dafc407)
  ["inline:woflv-raised", "abb1d8bc2c13266924d65de509c1addc3a1684fc2e1e8a88812e4e5872b2c3a3"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was b989932f)
  ["inline:woflv-attic-before", "29ac66ba3d221a8ef60bcd7c7d08f441687be0c70a35cde762ccc9eb794a2004"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 50db95ac)
  ["inline:woflv-attic-after", "73c7fbac52efc19c707f1c954464fd2d7c6834d294b1bb699afd4f8cec9e5c07"],
  // RM9.305: ridge ends at the inner wall face (was f04a00b4)
  ["inline:woflv-partition", "45e694fae5f37ea9be9c217de8af54a7250bf29fea02bd172400c46b9ec7cc7c"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 3d8b49bd)
  ["inline:woflv-partly-covered", "b126bd529546d680e6db136eff6eb655ed5ea506fd64ba5592aa2654d717c43f"],
  // RM9.305: ridge ends at the inner wall face (was f7dd2927)
  ["inline:woflv-round-room", "a5beae1355f8241efe733233f6166a6c898e68355e78ca0819c33e5eb4c3ed4c"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 02db10f4)
  ["inline:woflv-overlap", "1d1ee8c1b28146a48d78e16b53fbb2e350d13c20de2e6c77f848a14e993bad3c"],
  // RM9.305: ridge ends at the inner wall face (was 9e8f1596)
  ["inline:woflv-lift", "fdcd4287cdcbdddabb473d7135ea6cad97adc078954b3dd555c68969eea13e8a"],
  // RM9.305: ridge ends at the inner wall face (was 261a46c0)
  ["inline:woflv-escalator", "df2b57e94615a43defca3b1c6114314286d2133484331f54229eaf25ec7a4102"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was d8b4a551)
  ["inline:woflv-sliver", "73b8ff65bf07b058d69a947d2a3d9be6f009a86faecd98237e46e53a8e2d2ecf"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face (was 5c97d9f9)
  ["inline:woflv-l-stair", "a8b48cb10c88a6781866b6f6e17664e0364fdb1bf9100a82ca1da69664df84e3"],
  // RM9.305: ridge ends at the inner wall face (was 19c0f5a7)
  ["inline:woflv-column-in-wall", "a1077b2b119b8366364ae0b51b0f51c360ad87dc5b550b5ef5194dcf0b3a8217"],
  // RM9.305: ridge ends at the inner wall face (was d9e71ca8)
  ["inline:woflv-column-in-partition", "ba782b6739577caf55b979c71710646f973b48830b78d499d79eb77fcb42890c"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face (was 908a37db)
  ["inline:woflv-stair-in-partition", "393296c375715f8702b6025f5e25269b4f8031185530a157f9b0174288c8ab06"],
  // RM9.305: ridge ends at the inner wall face (was 485f4365)
  ["inline:woflv-column-on-floor", "6b9b22fe1a7dcdf7d17cd488b3405141bc4772cff1c30f96c9d2068ed31da378"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 91c9eeb6)
  ["inline:woflv-pile-400", "0719f2186ede0ada9bfb13f337982c8918efa09b12c8a82c3e57a410a7ffa7ca"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 58d9f07b)
  ["inline:woflv-pile-720", "416f0de7097e02bd9b7c0b38439d062d0acad11400483542c2cab8bec537dfd0"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face (was 07e0a540)
  ["inline:woflv-turning-stair-roof", "9e1ef036b08d27745b4e1b673d8fd5bd00c0c8ebb0635f03b785d3c0bdc8857f"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face (was f0da9476)
  ["inline:stairs-attic", "9dda5a86c5463df15f874868ecea7cf77d95864528b90431697baf92e79669a0"],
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
