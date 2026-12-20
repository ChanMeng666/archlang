/**
 * `site { … datum <mm> "<system>" }` (BW15.1, issue #1106): the byte-identity law (design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5, law 1).
 *
 * A plan that does not write the field renders, describes and lints exactly as before it existed,
 * with the same `compile().diagnostics` (the field is read by the parser, and `datum` is a word that
 * already starts `datum level <n>` and names bindings). The digests below are the whole agent-facing
 * payload ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`,
 * plus `compile().diagnostics`), **measured against `src/` at `10c3de3dd`** (the main this branch
 * starts from), before any source change, by this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows ({@link siteDatumLawRows}). Cross-check that the
 * body is the sanctioned one: the row for `examples/accessible.arch` is character for character the
 * one `datum-ground-byte-identity.test.ts` carries.
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to report a
 * `datum_absolute` of 0 on every plan (which opens the `heights` block), 109 of the 112 rows went red.
 * The other three, `examples/imports.arch`, `examples/museum-wings.arch` and
 * `examples/showcase/kit-of-parts.arch`, `import` a module, which this digest body compiles without a
 * world, so they stop at the resolve error and describe nothing.
 *
 * Why the rows hold: `datum` is a field only inside `site { … }`, where no other field starts with
 * it; the `heights` block opens on it only when one is written; nothing is evaluated, so no step is
 * charged.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteBlock } from "../src/site-block.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { SITE_DATUM_INLINE_ROWS, siteDatumLawRows } from "./tables/site-datum-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const ROWS = new Map(siteDatumLawRows().map((r) => [r.name, r.src]));

/** Does a source write the field? Read off the parse. */
const writesTheField = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  return plan !== undefined && siteBlock(plan)?.datum !== undefined;
};

/** Measured at `10c3de3dd` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"],
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"],
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"],
  // RM9.299: fridge redrawn (was 53c2ffed)
  ["examples/bungalow.arch", "74620c545e85d83162eb16713710c5516f83a2b275b249cdeaacfc80747baac6"],
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "ca1a6ee3e6a1beb8d88e700dd635ab41689497fcf4eff2edc4949071911d5f71"],
  // RM9.299: fridge redrawn (was 651f25bc)
  ["examples/courtyard-family.arch", "7c34ad4e47f4b9bf021ea03d0b25441ebff5f80468999234890fd67a274ee37a"],
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "9840a280a2ece094387e604e4fe385b575b35df2b2b5ff6f23a86bf1cd8e02fc"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10)
  ["examples/furnished-flat.arch", "7eadaa66429c67211b9fe24af3f0a359db92d20d475e6f3ebec85e8778de7a4d"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  ["examples/garden-house.arch", "41e20047c334790a04009d775ae2076855320b7734fc3d65ad3e3db386fbef99"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "2cf235b34651dca64b98116e9df3f1e5db4c5084cbda640f40c058e4496900c6"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "6dc652dc8a2515f6516f911fe75e5d46abd2e1e49daa46cd1943b1ef6d58ddbc"],
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["examples/laneway-house.arch", "a7cb1cc66ccb05bb57f0b95eece448098c8bd4a155645d37dec1c294136284c1"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  // RM9.299: fridge redrawn (was 9814b7cb)
  ["examples/library.arch", "34c64562f0dcd4d155a4268d1f233739e09eb0d4d0024b1979fdbe6e24770d18"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "969d4e08d91de42461268d3934dd21d97d53e4da23ce180ae13a5aeebd4bbfe1"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "8085351d02c115dd9bff18f4f8502c92a4b4951a9851b1ef6e7571c0e3bb0bb8"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "fac277e72f19acbd0b3d59ed874d78b0c310461e11d4bc67c903bc82c5cd55bd"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "8592a5a3ca10d5aa9d445a4520a40a9cdb7a9b0ef8bf46765170ebaac408ccc4"],
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d)
  ["examples/showcase/city-apartment.arch", "eabe758de389d519e08047000a10c7d856da3dc298ad99e1d1aa2f3aeb52ae24"],
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: dishwasher, fridge redrawn (was 008ddfd0)
  ["examples/showcase/courtyard-home.arch", "1b7f40fed71c32b12c17fdf4b63572cc6c87327a8cf0994db8e2599958e0b6c1"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "3be508ad994050d6e4b3efd97480bd69e53692e76cd0cc3e1128e3765010da86"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
    "b9a2f03cc4f617e366d2ddd39ac91306a2dbd536a47231944f15da980116d524",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "353c68e0f4f8f8587200be648c4c55aee0d36df10c28868dfd77db46f1c583f7"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
    "1650545b6ad38d32c2034d8869d6ab723b6886262d2fc27d0b49ba25683d0320",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "f29d333642d1043ff8a2e627c6cf7f336d42f196b9072d6b8dd914d534d01e0d"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
    "f4cb9681fef061650fa91fc7fda430b8878727c2eeb9dd6c595c4de7f263376e",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
    "f11c6058107534a8958011c016d7428a0d4fceef6dd5213acace9ff2625d2b61",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
    "95eef44f25018f16ee2c55cfabcd3ef0387312b2de40366eb8d93317c48ff9cc",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
    "c09f80466f5c4d589eefe5ee17c2d3bc059aa27b7d50ad4be21e270ec4d7e680",
  ],
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "0e99d28ed081da764f32dad8e6ba9fbcedb10d6259a26ab8663781d0db680175"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "65311e906eb8084731e0aea6284f6039420f121320e76c4775f7c05e33ca63ad"],
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "91405479819bae4313ee2f7c388bbea458cd0c26d1c0236e5894ca6f72cfc5ce"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "a6a6fef61486e811ea40246012b5982fcccd7ec9ff1f4a9845656bb2a4ed67d3"],
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "a598c01b0f19e30d5d99a62170de4a7fa2827e5e9af11f6765c0c17180600a4a"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "c0419d323f9de6edfe2e96f4006fafe28a9538635ed8a8f36f7fa5ceb6192442"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "797ae4734fe8a8c8d126217f5afef01c389798cdd702235b05b538f1075958ca"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "015741a5677c716333495bd5822dc391a55bf415b63a0d550b51c7f5cf0bdc0a"],
  // RM9.299: fridge redrawn (was 6294fee6)
  ["examples/showcase/row-houses.arch", "ecbb7668fa010cbf7702eaa885b5dcde996854b4f7a338a0b01bea90b34b6751"],
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "4e2e679085af4807e74a48d438907952911c549aed9d979bdb9e617d273305b7"],
  // RM9.299: fridge redrawn (was 596c87df)
  ["examples/studio.arch", "7bc2926e4482446ecd1ef5783f8deda7ea52410eec6bc03f1aae51e475214d32"],
  // RM9.299: fridge redrawn (was 84613296)
  ["examples/terrace-row.arch", "0a2531e80ee107436320eb5c37528bb425e688cc24d0fe57e8e0a53588aabc02"],
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"],
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["examples/tiny-house.arch", "bfd6d2bab48a153ed4e99eef9c0682ac94ab802462f2f9a14e9e1ae41438f6ca"],
  // RM9.299: fridge redrawn (was a8048bf0)
  ["examples/townhouse.arch", "c6ae5285d75c0cf1d0dc01948d1a6366ae30e78ca6a65899c9e95b62233a2008"],
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"],
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "cd328d47e6d878e97474634be8a058c2a682e233fc613c850cd7dc88045d396a"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "ac8a080d6391e1275c27e14b4ce2e7a74672cf938f07b48932b6c1b60b36d8f7"],
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d",
  ],
  ["test/fixtures/dense-bays.arch", "a4a7b007c232ef42667a781ebf313e013320275a4757a757b45c1bc520afa173"],
  // RM9.299: fridge redrawn (was 25edd3ce)
  ["test/fixtures/dense-office.arch", "2dc6250548221a3e8cf2b2482cdc92a04c48bbffe42ffd4c087154f9319083fa"],
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"],
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"],
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"],
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"],
  ["test/fixtures/gaps/gaps.arch", "b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54"],
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"],
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"],
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"],
  ["test/fixtures/off-path-bypass.arch", "f934032f9bbe548604eb56b70e9471d09c91c0647207d3514c53d72d7c00fe9c"],
  // RM9.72's acceptance fixtures (declared roof planes), new files: measured by this digest body on the
  // card's branch, since no earlier `src/` parses their plane clauses. No existing row moved.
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
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "8a28a5d114c9fe68fad610fb6bbc1790e4fe37c8f85e1b45b67c3e572462c0b4"],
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
  ["test/stair-facts-fixtures/haus_winders.arch", "c3d281efcd35d9f62c9971cab495217f4de83bfd9e709b2e94c66dffcef28710"],
  ["inline:site-datum-words-as-names", "44a1da9d0dfec716b79a4f2261b0a893a43a6ebd4f62cb757cf024633f92f2e1"],
  ["inline:site-datum-level-and-ground", "591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c"],
  ["inline:site-datum-no-street", "9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624"],
  ["inline:datum-ground-words-as-names", "d205d0499ea6a8354e1bde82e5f3842c160024a06c8ce0dbfda3f6225f40e8ac"],
  ["inline:datum-words-in-storeys", "6bb5f5cf51abad8251ceeefb94174e96161741034da69b6cb0f1ebe8cef317d8"],
  ["inline:site-and-heights-without-the-forms", "e30e92ada691e721016bf3428bb9e613b6ee85486aefc47ce0c43eeb8373f350"],
  ["inline:site-street-rule-fires", "8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38"],
  ["inline:site-street-south-turned", "a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c"],
  ["inline:site-every-field-storeys", "20a89a29a0c0bace50c4a7c6f514bd52a99025c6f8a37732739e209b8e28753c"],
];

suite("`site datum` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the field existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheField(src!)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(SITE_DATUM_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
