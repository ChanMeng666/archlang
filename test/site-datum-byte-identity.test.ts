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
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"],
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"],
  // RM9.299: fridge redrawn (was 651f25bc)
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"],
  // RM9.299: fridge redrawn (was 889ec701)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10)
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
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
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60"], // RM9.438: example source edited (was 15eb6948)
  // RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d)
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: vanity redrawn (was 3cb8c464)
  ["examples/showcase/city-apartment.arch", "cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d"], // RM9.438: example source edited (was 34ea0345)
  // RM9.299: dishwasher, fridge redrawn (was 008ddfd0)
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: bunk_bed and crib redrawn (was bb73aa8a)
  ["examples/showcase/courtyard-home.arch", "c5ad0b549415000c4389233c3f8cfcc105dc9a34ffb4f3f7a2311e77475d4a4c"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002)
  ["examples/showcase/drafting-sheets.arch", "b30109efca34fac918ac34df42c611f005c8ebb42093fc46f2c004d83b57631a"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362)
    "7f28799e13cc9570adc2571f9d7e87d39bca30ea73140c5dce2b20217cd3c1e7",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f)
  ["examples/showcase/drafting-sheets.dark.arch", "a29729b72c07ddef7ea42b5e0693d9549d9be28d26064dd947a3d3ec2c647cca"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562)
    "54e75c6eb25fc21c04fac104259fada903899f72ee1cfa899cf1969a270d8d07",
  ],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d)
  ["examples/showcase/drafting-sheets.mono.arch", "ca8eedb9eb9a3f1553fdd4f7d15eab8129c2700423e00a27e91b2387193dab06"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4)
    "df0907892934263d67ec32a2760ee6ffd41df8074a20debdeb7a8c7e0fabce46",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8)
    "6be1348e6ff1349d9c4c6bdf8a524bc5afac44e7178011b36f0a4e45311996ed",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0)
    "7c4437e99b3b30e951c60a5022381cb32eaf8c41c9148a50e2441a94cf1e98c5",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3)
    "b87003b5cc23bdadb573cfc9ab9e8b3352d2b719e157c153d1011ac2bdd98429",
  ],
  // RM9.299: fridge redrawn (was ae036a3e)
  ["examples/showcase/ferry-terminal.arch", "7d6609852a31ab5814328cdfdc8dab1af162d50e6e0dd4396695ae6f1c8bb756"],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9)
  ["examples/showcase/garden-cottage.arch", "f071aba65e71973564159434603d87275d9631706a4eaab6a6e906e3e0c42571"],
  // RM9.299: fridge redrawn (was 8a2d4f86)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"],
  // RM9.299: fridge redrawn (was a334e747)
  ["examples/showcase/health-centre.arch", "5bcb330a39d05ab62bba24ea05cc6e02bac9e9d7bd3ace97b87ae796e8c4bcd7"],
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  // RM9.299: dishwasher, fridge redrawn (was d3cf8af6)
  ["examples/showcase/kit-of-parts.inline.arch", "4c4b7093f6ec6d185dec080d2f8f57cde2ef054697814f4cd9f635f09fc87736"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  // RM9.299: fridge redrawn (was ab9bf8a5)
  ["examples/showcase/library-pavilion.arch", "fea2963c3ded2b7ab068626ecc150591d444a7eec93fd1f2e1b651baf04fcad7"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9)
  ["examples/showcase/renovation.arch", "848a7c7dd640740fda8d7ae029e2ccb2a199f2650e6c4f439c3288100c05a102"], // RM9.438: example source edited (was bb22ad57)
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44)
  ["examples/showcase/riverside-house.arch", "662f32808d4200ddbb586ef41000f848ac6f3cb9bd060b765cd10ba4d70757cd"],
  // RM9.299: fridge redrawn (was 6294fee6)
  // RM9.299: the bicycle redrawn (was 70350e50)
  ["examples/showcase/row-houses.arch", "6d6e8c88416ff75f146421f2038a756892bc39b0ce6e06ebb8a511a144b6d94e"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c).
  // RM9.299: dishwasher, fridge redrawn (was fc7069f8)
  ["examples/showcase/studio-office.arch", "d1c4d7eb39e30517a6ece17ccc95ee7e1e3b81f117448cd0a29fbd52e20181fc"], // RM9.469: rack, two pods, one WC moved off columns (was 2254dad0)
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
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"],
  // RM9.299: fridge redrawn (was faa904f4)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"],
  // RM9.299: fridge redrawn (was b021c696)
  ["examples/two-storey.arch", "e40b0696d564fc6aa1fc48b53487922cd635cabcebdb1fd1e40b6c59edf50644"], // RM9.438: example source edited (was 626ffd42)
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"],
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d",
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
  ["test/fixtures/sheet-text/sheet-text.arch", "f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a)
  ["test/fixtures/slab-clear/levels.arch", "301bede0c0e5a782c2e66b59ec2681d580cf28a638106470b6b2befe860f715a"], // RM1.5b: a printed negative half rounds away from zero (was 86961eef)
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"],
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"],
  // RM9.299: fridge redrawn (was 770d2088)
  ["test/fixtures/storeys-eaves-overflow.arch", "3302ed7123b0bd6d87fbc8b4bafe2c75f84bc0a0483dbd7bb9514141fa6d5cac"], // RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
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
  ["test/fixtures/wall-closure/not-parapet.arch", "09a267a128412824d927d6bb7ed4da4077a5bdfc83e4780314754f08dede1b6e"],
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "8aee8021dc7a51d673ec2d4a187fab097502300f512bc631709856c7ba8f98b3", // RM1.5b: a printed negative half rounds away from zero (was 1e494d56)
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785"],
  ["test/fixtures/window-kinds/window-kinds.arch", "3aed9e3916d60de103a6f4f9ff67640683ae4538d674b5ee05e84545ab6c8547"],
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/stair-facts-fixtures/haus_winders.arch", "472f0effb30f589c2efaabf951ceecdedaec3ed734cd3abf67e9ab3216eea816"], // RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
  ["inline:site-datum-words-as-names", "44a1da9d0dfec716b79a4f2261b0a893a43a6ebd4f62cb757cf024633f92f2e1"],
  ["inline:site-datum-level-and-ground", "591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c"],
  ["inline:site-datum-no-street", "9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624"],
  ["inline:datum-ground-words-as-names", "61fa01b7ed0b34ea69f69cf8e6721d6db04d0ae2cfff6e57ab78022e7e827eca"], // RM1.5b: a printed negative half rounds away from zero (was d205d049)
  ["inline:datum-words-in-storeys", "228066bbc3822382b9a5cb3449650faa0ebc87507d75fae8c943a69cb61afdee"], // RM1.5b: a printed negative half rounds away from zero (was 6bb5f5cf)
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
