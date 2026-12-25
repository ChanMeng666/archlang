/**
 * `wall … retaining left|right` (BW15.4, issue #1106): the byte-identity law (design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5, law 1).
 *
 * A plan that does not write the clause renders, describes and lints exactly as before it existed,
 * with the same `compile().diagnostics` (the clause is read by the parser, and `retaining` is a word
 * plans already use as a name). The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), **measured against `src/` at `193c39d0b`** (the main this branch starts
 * from), before any source change, by this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows ({@link retainingLawRows}). Cross-check that the
 * body is the sanctioned one: the row for `examples/accessible.arch` is character for character the
 * one `site-datum-byte-identity.test.ts` carries, and so is the site-datum table's `no-street` row.
 *
 * The rows are the corpus (`examples/`, `test/fixtures/`, gerontec's house), this card's own inline
 * plans, and every `plan "…"` source the `test/tables/*.ts` modules export (304 rows in all).
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to report an
 * empty `retaining` list on every storey, 257 of the 304 rows went red. The other 47 describe nothing
 * to plant into: three `import` a module, which this body compiles without a world, and the rest
 * are the tables' refusal rows, which stop at a parse or resolve error. After the change, before this
 * plant, all 304 rows matched.
 *
 * Why the rows hold: `retaining` is read only after a wall's head clauses, where no plan could write
 * it before; the `describe()` key appears only on a storey whose wall writes it; nothing is evaluated,
 * so no step is charged, and nothing is drawn.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { RETAINING_INLINE_ROWS, retainingLawRows } from "./tables/retaining-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const ROWS = new Map(retainingLawRows().map((r) => [r.name, r.src]));

/** Does a source write the clause? Read off the parse: any wall node, at any depth, carrying it. */
const writesTheClause = (src: string): boolean => {
  const seen = new Set<unknown>();
  const walk = (v: unknown): boolean => {
    if (v === null || typeof v !== "object" || seen.has(v)) return false;
    seen.add(v);
    if ((v as { kind?: unknown }).kind === "wall" && "retaining" in v) return true;
    return Object.values(v).some(walk);
  };
  return walk(parse(src, BUILTIN_REGISTRY).plan);
};

/** Measured at `193c39d0b` (see the header). */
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
  // RM9.299: the bidet redrawn (was 18632c5a)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd)
  ["examples/hexagon-pavilion.arch", "1fdf74a2451d95d008df27cd6900fe6ca529c98452929c5c6e3670bb4f775f14"], // RM9.510: a free wall end stops on its last point (was 4e8e51f9). RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"],
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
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
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  // RM9.299: fridge redrawn (was 1d151495)
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["examples/remodel.arch", "2556cbb3f02f0f3a522457e8c6d3fac603c2320d4d28f883ed805758d0049aa2"], // RM9.510: a free wall end stops on its last point (was c040566d).
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  // RM9.299: dishwasher, fridge redrawn (was fa34161f)
  ["examples/showcase/cafe-bakery.arch", "86c46b0f9a0f6a659dac7e18c7c0e874cedb527107fcfe364f1431d8f7a48c60"], // RM9.438: example source edited (was 15eb6948)
  // RM9.299: the bidet redrawn (was ce3110e0)
  ["examples/showcase/city-apartment.arch", "cb47d9a5cb192da53a53b91ee1ac72691bcf3efcf215ab47ed7c1f90929fb67d"], // RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464)
  // RM9.299: the bicycle redrawn (was 310ea148)
  ["examples/showcase/courtyard-home.arch", "c5ad0b549415000c4389233c3f8cfcc105dc9a34ffb4f3f7a2311e77475d4a4c"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a)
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
  ["examples/showcase/renovation.arch", "5f3ab43734cfbcd1019c5ce7f77741f983211e21434dfb8948952f28f30653f9"], // RM9.510: a free wall end stops on its last point (was 848a7c7d). RM9.438: example source edited (was bb22ad57)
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
  [
    "test/fixtures/corner-window/corner-window.arch",
    "134a5edba3bb9b7091a4fcedd9be36279f8d1320cd9ec2a772a15f6ea204a20d",
  ],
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
  ["test/fixtures/storeys-eaves-overflow.arch", "3302ed7123b0bd6d87fbc8b4bafe2c75f84bc0a0483dbd7bb9514141fa6d5cac"], // RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b)
  ["test/fixtures/wall-closure/annex-garage.arch", "ad76e15cc248b47777351bb675d1637b8bd611f5e0802c33935334601ecf4ce0"], // RM9.510: a free wall end stops on its last point (was 5654674b).
  ["test/fixtures/wall-closure/annex-porch.arch", "cd0f0231c0746124426e53e1bdd50590b0934ac093b2c1a14a9031f6cf937c7b"], // RM9.510: a free wall end stops on its last point (was 66754811).
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "d611b26efc2c30ddb1b29f34d566a1228714ec3067e2f2bf9e4c06ff79c6dfe8", // RM9.510: a free wall end stops on its last point (was af70c2f1).
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "0cc55f12436c1ff413c90f0923b43217741d890eabae5e735a95569b1994d38b", // RM9.510: a free wall end stops on its last point (was b70325de).
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "a6ca3f65350da554c676db1168eb7ccaaea7512c06491b34bdec52161c04fb4f", // RM9.510: a free wall end stops on its last point (was ca3f8787).
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "8a7c38a48110553e9674df9c7f71a7f12cb5ff87aea008887e82d40f85616cf1"], // RM9.510: a free wall end stops on its last point (was 09a267a1).
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "a9c4902a5d81adc659ed8baebfd5aa9a291fcfa6eb777546c6979a1ff57ecb4b", // RM9.510: a free wall end stops on its last point (was 1e494d56).
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "ffa91fb75cd56f030b160cee54a9921b01a06b6bfbde49a30d0517dd85255ac3"], // RM9.510: a free wall end stops on its last point (was 374e2a82).
  ["test/fixtures/window-kinds/window-kinds.arch", "3aed9e3916d60de103a6f4f9ff67640683ae4538d674b5ee05e84545ab6c8547"],
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"],
  ["test/stair-facts-fixtures/haus_winders.arch", "472f0effb30f589c2efaabf951ceecdedaec3ed734cd3abf67e9ab3216eea816"], // RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
  ["inline:retaining-words-as-names", "6932234f59c0307335266330d1ea907517ed4e576637793c16393b0bf283f77c"],
  ["inline:retaining-other-head-clauses", "3c38f9dde692423f3403b7d6b34937e0e384972151ea943410751755c85132bf"], // RM9.510: a free wall end stops on its last point (was f75455e2).
  ["inline:retaining-pairwise-walls", "743490bde0ac12c2683b5e691e8628f3d6ec4d3df5b019ab8ba6214edbf3fe1c"],
  ["inline:retaining-mirrored-component", "e84573a29ff50c829cf73e0d38fcd6387a96d97dad2fa49b884732dbb0ab70db"], // RM9.510: a free wall end stops on its last point (was d51ca0ac).
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:issue-hybrid]",
    "003aa83ad23fc80edd1db9fe108ec57de155a9c5a11d1175db0ee804ea805d06",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:typed-walls]",
    "e824ff960798eb7cf695cb7ccdbb5a1f63a7622d79eb9c27b0cb27c764dcd848",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:except-slanted]",
    "4f919d38018e7ca1433d802f79ccd8031c27afb8c5da1eab189e5860d72e05cf",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:clauses]",
    "2578deefd23d40ae1980c3d6c4eefb94e94d8096694e1be01e9530aaa58e0bb3",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-beside-excepted-L]",
    "8e970d70e8e94b23f126dfed4a21cbd0370c8287f5b31829901e62cd33853077",
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-positions]",
    "4b213c7dd9ef4217ffb785572d901c5364d50093c785c6439f741339671ec991", // RM9.552: door hints offer only what fits (was eb8270d5).
  ],
  [
    "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-refusals]",
    "05c53e9aad6a01848c5e726121f148d899dc288ea14b39545d46882742809bab",
  ],
  ["table:arc-openings-plans#BAY", "de5ce4aec8964ac8e0b33ff7707e7a064c6761811ab56d82fbb10b2b861df455"],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:every-window-kind-straight]",
    "137492fcc11aba9ff25744d683689c07770ab45c430c4d3c035f6b49c97e8ab7",
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:oblique-wall]",
    // RM8.8d: three openings off their slanted walls' lines now cut them right through (was 473d24ba; with the cut back at the opening's own point it returns).
    "a3e1005888352a5e83bd57258b1995454fcd5c398da7ab1ba2a1a68d14b3418c", // RM9.520: three openings on slanted walls move up to 24 mm onto their lines (was bf6fe941)
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:corner-window]",
    "99cd4bdf4374d924901c0244458c8bffa6aacc15b6fc97c813bd6e992b933da0",
  ],
  [
    "table:arc-openings-plans#STRAIGHT_ROWS[inline:straight-runs-of-a-curved-wall]",
    "7ddbd45baaa9a3e8d779454a4f1c8bcf8c092167aa25e3b618d04485f22210e3",
  ],
  ["table:corner-window-plans#ABSOLUTE", "4de8d34bb497a03596031ff657623b0ec2a737dabe330d6cbcbe68824b36b47c"],
  ["table:corner-window-plans#CORNER", "9bb9b3c1cb2c6e0f93678a623a6315dba2474dd3be6eaf6ab02b328ddc2d89f6"],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-on-edges]",
    "23b036ade852751fb34f09f73e043ec083031d21a5db90e7bfccb9bf5bebbee0",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-at-the-junction]",
    "00bc4f56683f7fff3490b55a8308724282e27e5d1f08e0f21957c2a50e2a7e4b",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:the-word-corner]",
    "6efe9225409ff77e1bc1083bf8e4c9e05f476239ba1dbef27de98edeee070a1d",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:open-whole-and-narrow]",
    "23cb4be263ba5f0760407228d6d96388778e3a8adccc2157e4a6750223250031",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:opening-between]",
    "2432fad95be97aa74af3faf05d9f9dc2a6b3b24b9d13c414c4395e7e328d599a",
  ],
  [
    "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-through-a-frame]",
    "d69b38ef719ca5fa5014e0d3500d4c05018fafd03decfcc53c00072a6b5f25fe",
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-ground-words-as-names]",
    "d205d0499ea6a8354e1bde82e5f3842c160024a06c8ce0dbfda3f6225f40e8ac",
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-words-in-storeys]",
    "6bb5f5cf51abad8251ceeefb94174e96161741034da69b6cb0f1ebe8cef317d8",
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:site-and-heights-without-the-forms]",
    "e30e92ada691e721016bf3428bb9e613b6ee85486aefc47ce0c43eeb8373f350",
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-words-as-names]",
    "a325f8f5f352ae83d09a3d12eab2784d118a44204625230928d56aaec08dd8a7",
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-old-words-rendered]",
    "2a4f7f04446519312a69fc92ed5f6d21fb598b7f867649d3d57386668dc598e9",
  ],
  [
    "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:outdoor-old-kinds-rendered]",
    "7faef8d7e6177ccc68d667f44eb477543b247b4692c8c85adb2a01b75bbe5a7e",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[0][1]",
    "8a6fcfe02c0cec3ba33b94df3eceeb7122db7d50bf5a9c3a81252debc3d08478", // RM9.552: door hints offer only what fits (was cfd8b96d).
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[1][1]",
    "4e4a06a1e7a0027ac900ef92ec041d554f8ed3ff3d6514c9503d8b1e1748e7cc",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[2][1]",
    "71e57f41005df9efcc9fe08a65801dd59b3b8545e573795ca7a725ad8c1bd403",
  ],
  [
    "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[3][1]",
    "77a135b355d61ee48ed2f265c7dbb99da75edcb9ab381ead6c615e4cf8facd39",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-word-as-names]",
    "7cebac34ffea8e8b664c07aaaf2236fe8b62835cfad21842c76859d2218ab045",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-on-the-next-line]",
    "ca80d76b345552b153459e7fe27162d1b4e45cf38fb04347618124ec3929b325",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-reassigned]",
    "e52d819727d8ab76e059ab5fd544c88a8c58186088c60a3b46d44ebbe80c28fa",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-0]",
    "61ea7c3b9731afbcfbe13ac4b3cf823912c68e57d79a9c553d402f7dca05a5ee",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-1]",
    "6c4989eadc511f032741debf5ae04cdc8465cbc5a0c37ef59c382b18557dcf9f",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-2]",
    "817493ffbe786e673553f91240749e2925069d15247889fdfd920aa23643c6ae", // RM9.146 (was 30961256): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 30961256
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-3]",
    "895112e16898fe3b1db7fbeea5c7434992d42d01e340f830518bccd7b5efb153",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-4]",
    "f5e7868e4bbbaecc9baef425d816871454c34f0ad2cc63326100f653e51725c9",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-5]",
    "03d8f0177594c28e9021b7359f964e7fde1f98d1b42ea179fc5f026671319939",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-word-as-names]",
    "f4ec341222a35ef788a8d4d8187f4bad9c6cc9e9229c12d224423412a2c72f6f",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-on-the-next-line]",
    "1ffaebadefaa8822cf0d694bce68a1d1fea5d1728a01a9f256536633da650a37",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-macro]",
    "4148c1d6cfb7d9393bfd980f5c0f4b7f8cd64a1059547163c437fa843c149b1d",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-place]",
    "56f97dfa22b6cd4db3bf3447492d270e7f2316e37a32792214d7089de0055966",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-word-as-names]",
    "41a561930cc003f2e70984d71246eaff037136a89b547359beebbe11f4666001",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-builtin]",
    "938471d43fda794bcf3cc5dfae15e8be6a3074a7a7c897070155c463e48da632",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-on-the-next-line]",
    "34066543a6040d3ed2f234abe339606a414c7536f8ec38bc9675f47824a0044c",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-macro]",
    "cd98efbe07fc34530192b23c44d55ff7c60f78b9f28bcc3ef1e047c11f6db997",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:hatch-list]",
    "407b6237b8aecbb110404d6e69f04b6250cb9dd017f48377dc77843d9f78b8ce",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-past-the-grid]",
    "c78cc29240264624be579ec776c50da50ea0b7835388ad2698a076ce4ce18436",
  ],
  [
    "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-no-grid]",
    "0cac1acc5e24b45201264f82c7832209bc281e2640e94f93d2dbd228f29785d8",
  ],
  ["table:open-crossing-plans#FLUSH[0][1]", "142584166597851b38bab888d2d4530eadc8fb8a17a18517413d6f1faf059923"],
  ["table:open-crossing-plans#FLUSH[1][1]", "6896813e706270b3b63be633ed2bdca9247d4666f1dfd9a4f939d40b12f8c3fc"],
  ["table:open-crossing-plans#FLUSH[2][1]", "80e13c24c3275dec013b6d490887166e2328df6b124945275d810906fe16d121"],
  ["table:open-crossing-plans#FLUSH[3][1]", "988cb74066032c394994c1c321fe19d1ac085037561682c10beb1135f3f47d08"],
  ["table:open-crossing-plans#FLUSH[4][1]", "71950ae5d5403bbbbaacdcd2654fd4ae4c362a59fdc5263d046f736d0af7dcb7"],
  ["table:open-crossing-plans#FLUSH[5][1]", "289fe60697e8880e48252e2256f1f7f1a66fe98508244937dd5eed2a81a7e9a0"],
  ["table:open-crossing-plans#FLUSH[6][1]", "81ad1ea4c26dfb7e5342dfddd3802a8ed28fcdde2344d41b48a60cf8182f5707"],
  ["table:open-crossing-plans#FLUSH[7][1]", "42c63bf6fc7830df7573f5fad400fe86070b7621eea78299dce1b68ffabd926c"],
  ["table:open-crossing-plans#FLUSH[8][1]", "6c9d81ac9d934489e68dda0256073a54276aeecc8e145442956315284c402c5e"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 16bdace7).
  ["table:open-crossing-plans#FLUSH[9][1]", "fc21293c0cf10ad2f0e0a392b484ea79c09de46930c5c038e60ceca881754081"],
  ["table:open-crossing-plans#FLUSH[10][1]", "a820031b38d08338ea2a7a7e166f947f559ed3548c5af0e9c06229ea0fa866e3"],
  ["table:open-crossing-plans#FOUR_OPEN", "bc56b34410ace7f9d5bcd364f1dff0f5fcd2c0b271f4494a3dba9371d6515b21"],
  ["table:open-crossing-plans#FOUR_OPEN_PLACED", "07e4ceae0fe9efb89e79fc3de97952de57feb92e8b58158a8f9a5bec8296e138"],
  ["table:open-crossing-plans#NIB.whole", "60bd86b53314d8bde7b18c63bd689952270b3a845b924b5429d0b64df90e670a"],
  ["table:open-crossing-plans#NIB.wholeWritten", "60bd86b53314d8bde7b18c63bd689952270b3a845b924b5429d0b64df90e670a"],
  ["table:open-crossing-plans#NIB.narrower", "23f56a8d98643ccd2f4cac2f5cfa1dfa09fb8c84cd8eea177f42ba37cf968293"],
  ["table:open-crossing-plans#NIB.closed", "7f10eb9d7f700523b46a683ed2952666a829249373a244f2abe038d2562a1a9f"],
  ["table:open-crossing-plans#NIB.pastTheEdge", "93c25ed9069c75bf7edcba9fa81783a792790129e6032c3c5693cbb8f80c11a0"],
  ["table:open-crossing-plans#NIB.byPoint", "0c44951840aa9a46ccd8f48f618bb7d8e786a27a8b7ef6c14645439b0e572023"],
  ["table:open-crossing-plans#NIB.byPointNarrower", "27c2b55b86cf688774bf00ccb2604672b9967b38391741dfc3088e6678c4c586"],
  ["table:open-crossing-plans#NIB.acrossLine", "0009c3b5a0666df55d7a18821d17f08403a9c1198bd99730ec47edb025b3d235"],
  [
    "table:open-crossing-plans#NIB.acrossLineNarrower",
    "59fb6044cb3eac9bb693d559e898295bc4152411166be7dce86b6ee5366b8c9c",
  ],
  ["table:open-crossing-plans#NIB_HOSTS.under", "e00f44de58dea5815b00a42232d13beedf7790fb06f74a00d1018126c5ba3a1d"],
  [
    "table:open-crossing-plans#NIB_HOSTS.underNarrower",
    "d11c86aac016c9ff1613fc2a243d94e7dcaa42596de926db1987d87941aa2109",
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemAtFreeEnd",
    "69900e8e55bf459092d87ab9200d203e4a8eb5479c0bd03f87f3b24d5d2fd684",
  ],
  ["table:open-crossing-plans#NIB_HOSTS.stemClear", "029f7e27926deaf120d40fe537b9efed499ec7ab70e19807eb5eec091054963d"],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemFromFreeEnd",
    "b8288503d9379bbec2e0d37c628f4be42b22ec8bbf6df91493db78a435b6c8c1",
  ],
  ["table:open-crossing-plans#NIB_HOSTS.underOpen", "c44ce562526dca2736f37bfdf6e118e935f648454aac16f6e6307a179c1e69ad"],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemByPoint",
    "c7ecd874bc673720edbbf760ddf077d4afbccd3dd99fe83902c585999b0f820b",
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemByPointOver",
    "e4ed167e4efbada3c9fe793c51fd532eb3c94b0afacdd3362b4a1153b199fa9b",
  ],
  [
    "table:open-crossing-plans#NIB_HOSTS.stemAtWall",
    "37245de2b4c49fc59cb906adcc9fa789756e27f03bf20827026a6af8672df81b",
  ],
  ["table:open-crossing-plans#NIB_PLACED", "624d3b9d2e2d290da81089bcc79a1d2c4bc25fb1eccc5bffeb3f3a534477c033"],
  ["table:open-crossing-plans#THREE_OPEN_PLACED", "69b5e929d557bae1e72c0132dedcd1cfee3acb274abc3fd9676263ac780ef05e"],
  ["table:open-crossing-plans#UNMOVED[0][1]", "b4146a0753f030f52e974f8c924bbfe97d0a240cfae30e35ed54bde4fa4740f0"],
  ["table:open-crossing-plans#UNMOVED[1][1]", "a1572b7c7860fbe4c2d9dfca3bbd95f2b84f63a4df2f0a222a09cd8ad2d95f55"],
  ["table:open-crossing-plans#UNMOVED[2][1]", "04f029b76c8cfbe4731351ec2d986f4525a11a2965fe7b9ea7e079563a29b02c"],
  ["table:open-crossing-plans#UNMOVED[3][1]", "8ea80b1fa83ee88266148aca60b5f57b3264caa2215015dcbe76d7778784e4bd"], // RM9.510: a free wall end stops on its last point (was deed2d88).
  ["table:open-crossing-plans#UNMOVED[4][1]", "1522a3c674d6436bedcca41577b3c66c188792fe10b5e662d842365f5d0f61ec"],
  ["table:open-crossing-plans#UNMOVED[5][1]", "c968edb7aac1cb22e85396cd67730c370229e751974206279c65b49573aa06e1"],
  ["table:open-crossing-plans#UNMOVED[6][1]", "ed94d0de80c982e7bba8e308609ba01c6731031f68f1559a1a304c07d73322f2"],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]",
    "aaf83a11d0810b9a0bbd3d6541534beb16299b72e91a74faacbfc8f364c5e1fb",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]",
    "41c48aa4bcc4b1f20e1dda4dae0984af00445c498fce6364f5d798a2f1a54f71",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]",
    "1950813ad5caae9b1b7c570c0932da158a195716d348ff7db32c143ea6c68d93",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]",
    "fc34cc55838967e0e99c39f8e25b2052d8da695850210f45a59f9a38cd2b8637",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]",
    "85cfe7180801a1199ea45ec90201e3351ab322c4e806a2f27df83c3a1b75c465",
  ],
  [
    "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]",
    "6c8ac9bf441b747bfc7f34df2b3e60b0f3ff3b56f13115d5dee3a663b9eabb3b",
  ],
  ["table:rectilinear-rooms-plans#COMB_PLAN", "b3673593302c05e9ade8c6e4cd0b00563334b5ce48bbbce775218f9354ab0ba3"],
  [
    "table:rectilinear-rooms-plans#INTERLOCKED_PLAN",
    "b229bafbf59ca1fb429b448f0c313e3bc4808cc1ba1a3cb186a504814a913f29",
  ],
  ["table:rectilinear-rooms-plans#ISSUE_PLAN", "b022b21048e56b8de7e49f0482b051f1361763a61e23a05be570265e9c8c3b02"],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[1][1]",
    "d323196be6030a93395a8cce964ce95f7960f705d14400fbff0b2bf081544258",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[2][1]",
    "871ef7c50078f983ae4e062e3f6115eba21efbb4e8e4001516dfbcd1cd9aedf2",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[3][1]",
    "b623ece8b2ca1e495c79dd5289d9b080cb91fba7ffc603140f2d609731a8e0af",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[6][1]",
    "0584db965c549a34be56449a3e1d6e54998a3136709d61b2e6c0f8cf78b37115",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[7][1]",
    "a991e5e39886fa73f387777c5dbbc6afe2c2281982e178c1b7a4dd00aa8de6a8",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[8][1]",
    "9fbfaa6bf5824ffe443c21c8613dade5768ffcde2913a058e2673c11c9fb38c2",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[9][1]",
    "1f96bdf04bb7acec002f3bf23fcd67fcd07f43fcdd0eb5b7c1686f79ef3afb18",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[10][1]",
    "c47717416d0954cf16695be25f768d4e9d6220cc142c33bf62b6e20b408a30eb",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[11][1]",
    "66e6d9cee8eb634ae69cbf03a0d57350f74027fcd655011288a76919779808fe",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[12][1]",
    "2d9267520b700e62da1ffa63c00a852ac940023f643fe711ad42ff552abf54a4",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[13][1]",
    "6b47e52878435a1a25fadf9f6b5f9ac57f65feca6d9d1abc2d1fa756dc9cd351",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[14][1]",
    "019ccebb2d4684de2ddaeede8579428d6fc1d644a0d5c6ed2297b06424db1cdc",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[15][1]",
    "5fd35cfc83882b2ffd16eefdc7bf001826f2c2059acee393c818de82d4a691f8",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[16][1]",
    "a11a43b6519fd0688b40f1b6aa4b2ce3ba292c77e35ae341811a24e8e706154c",
  ],
  [
    "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[17][1]",
    "25f8cf57005e99c18df0bf56cb7c448cdeeb47cb29976c3ec539e39770a3ca46",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[0][1]",
    "f9511d53104e4783997f4e03db2e2f9c6800d329444a4cfe4db4697f7d407109",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[1][1]",
    "a7c4f03e63ea4bbac0fe1eae8063f817673a34f95b74978597d010bed05bba09", // RM9.510: a free wall end stops on its last point (was 95bc7ec5).
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[2][1]",
    "a71971af60f942c362a99e5e4f9d1b72215023aa8a94774a804a5f7b0d30ecf3",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[3][1]",
    "9f94f33a0c92def567773ba6f9457662b40fe8e9b2815c709fe9057a3f8f7ad7",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[4][1]",
    "6018d8a035d705bb75fcc144f5aa378b64074eefe2f9c9e11e98389eca14ecee",
  ],
  [
    "table:segment-select-plans#SEGMENT_SELECT_PLANS[5][1]",
    "bdfa0c557e5c3653610eee94b8f9f9c1983a262b0f91b31ea86e1a7f4708e741",
  ],
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:every-setting-once]",
    "70496488c3153bd5982e9be5770077e4b146b760676c63302e9bf01cea4ec705",
  ],
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:datum-and-theme-from-once]",
    "ffd6838397e46cf3c96b41cb00a4fc55f9d3839b9f962646bb3e41b219b5e799",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-the-word-as-a-name]",
    "1a042c8891a097eb609b4f0a31b8a8ea04adee12eb5229939e95e11ea2de8368", // RM9.510: a free wall end stops on its last point (was e281fe67).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-room-named-axis]",
    "6e9db05e6e0430cdc3f7c5fbe45f09a38af95abfe0a8b46a050045f2cb387c44", // RM9.510: a free wall end stops on its last point (was 6683b15d).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-binding]",
    "872010a2bbe018e919240a9dc23bac74fdd18cdfc1e69f62b521c7e57cd2e06c", // RM9.510: a free wall end stops on its last point (was 37a68012).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-datum]",
    "ae5cebc5fac910542e2a314e48aac95bc6756996685d3ecf69f15bb2133a53b7", // RM9.510: a free wall end stops on its last point (was 75cbbbc1).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-unknown]",
    "c09d342b5e6bb79f781ac07402304a4a4f66abbe61476998fc05fee88d91e755",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-on-a-wall]",
    "18c2a606c264d811fb6bbee321a789f5ca8843f798092128441ca8b1c4c0a8d0", // RM9.510: a free wall end stops on its last point (was 49e43a79).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-aligned]",
    "f2dd345fa40070956a4b7f2b7851c1ffb5231c96959340dc7fe081e1755d907a",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-fixed]",
    "58bdb72df6b9d6d6a67f2aad369a9782a339d87d8aba96176350687a75726ff7",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-room]",
    "08b1f3688de5403c68c9c31b5944a0a6d9d47623d460def3a570ed7883311044",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-unknown-label]",
    "314f8a53b552adfcd12243fbad0c58efb7be004a2a0fe974bb36b37911e591ae",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys]",
    "7710d212c9c09de71dc36b18597e20417901736515ba7a4865f4fa71d50af8db", // RM9.510: a free wall end stops on its last point (was 113f7ed9).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys-one-value]",
    "87ff5bb02f624c11108d570998cb97ca3844cb46b666bbfdbda007e472cf2559", // RM9.510: a free wall end stops on its last point (was f4fa9953).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-placed-wall]",
    "c7f3aed54d88253f84a2bc04b5f0f4034e9d5e3a014d47c1bfc4fec015c2283b", // RM9.510: a free wall end stops on its last point (was c4f48e50).
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-too-early]",
    "10e183379b2156015cb8edf4742c947db6fed2a865207dbb300b649dafb292cc",
  ],
  [
    "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-in-a-function]",
    "095db4b5ee5ada4892e5d2f88e1d125ce3744af166b335f43335cd2c0134624c",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-word-as-names]",
    "749ee56df070a2709a39da1b16af7f3c6ef87146cc8d0713845b5f7d422cc2c2",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-macro]",
    "0998cfc75f7d36ecc385b1ea14dc50f420603296846137400918ae035576b986",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:every-table]",
    "4755b3b4464a3ca1f89247d9f6a4bb930c0c6b0b109b30d9dfc40424df32ab57", // RM9.510: a free wall end stops on its last point (was 99c9d3fc). RM9.528: what lights a room, stair arrivals and slides that fit (was 9921c9d0).
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:fractional-sites]",
    "a1f46a10a3aaff16e53660b0bfba0adece4dee95f41f352acbffa3550b7e563b",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:curve-call-outs]",
    "dde11a9e239ff895560fff89e5a078e14b0815bac041eac28f5d368a5eeb8f2c",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
    "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee", // RM9.146 (was 3fe51ab3): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 3fe51ab3
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
    "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-words-as-names]",
    "44a1da9d0dfec716b79a4f2261b0a893a43a6ebd4f62cb757cf024633f92f2e1",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-level-and-ground]",
    "591559a784a2ca9b99743a1282a7e970931a81b5ea2ec70742da87525f5b384c",
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-no-street]",
    "9e75af4cd194f7b490ecc719cfe578cc3be3237ee82451cbdda7aa46f1682624",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-rule-fires]",
    "8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-south-turned]",
    "a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c",
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-every-field-storeys]",
    "20a89a29a0c0bace50c4a7c6f514bd52a99025c6f8a37732739e209b8e28753c",
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-words-as-names]",
    "3889d76243ae28cf4ea607223fd95c55c48b3b613acd99a350bbf0e9df0a6c8c",
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:section-words-as-names]",
    "9b0749f390b51da402d6342ffe09837d8f6907f1f1c03f749722c27f80792daf",
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-macro-after-height]",
    "3cb2d742e71081ee7731c535683e5e934cb30c857e6ab59dacbefa4d47930930",
  ],
  [
    "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-storeys-without]",
    "00eb0874bf5de5abed7cb052b2dd77be7dd9035ab21b3dc5dc97c686e845c23c",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[0][1]",
    "96b2a18dc12769130e33a0855b192125c18492ceaa39328dd823970b8892728b",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[1][1]",
    "068dbff2b254a7ef274b2d1e1873055b8df390c5fab75d6380c681551a104b8e",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[2][1]",
    "23816bbd8d527c6b7a93e654eb3be4519ecef9be4af4f3813d168bcb867efddc",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[3][1]",
    "d34aaae101a5d8580a39da1b98284b935634ec7a741343f3201d6028f2a85770",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[4][1]",
    "a14230c50f68d18b48bbfd7da23af589cd7bee8ca38babb2c7c6b0102716fea2",
  ],
  [
    "table:swing-building-plans#SWING_BUILDING_PLANS[5][1]",
    "0f71f9060ab451219f69b2a31f60843dc40207d5c9790e62decc6138635fd493",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-rectangles]",
    "f1ea90d651b4321f56f50cbd87af23e49cbeb9ae4646cc3cd8119acc590c5292",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-placed]",
    "ea2e65fdd926b5026f71b932336c40046b3791ce6966bf5152c37388e0d9174c",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-in-tiling]",
    "103d64696366f23e238d8c56d9116c07c1e1473dc9e57f62cd6e28ff9ec3e915", // RM9.510: a free wall end stops on its last point (was b9c8c691).
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:balcony-rails]",
    "573f5069c6048aa2a6b796efccaa9ce39511c538bd7f44b67532a9b32e4de922",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-words-as-names]",
    "48878edb55ef0097f47c6f234f7a569cd5fbb6cdf9e82edafc4d47bf23a7c017",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-refusals]",
    "83cfb06c5aae4f7c37f58f904f13fc9a32106429e210f7eebed9352ea4e920a5",
  ],
  [
    "table:void-rail-plans#VOID_INLINE_ROWS[inline:outdoor-polygon-and-rail-refusals]",
    "f48cc5a1ac02668717a03efb4b537476fe72a46b7ff98d27284f7c0fbd77b8be",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[0][1]",
    "46c756a39ddb1f529b1eef638c9a23fa028ad219f950d8079b5793ab6cb61a68",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[1][1]",
    "8447853a06fd5c53c00e84db65382a9ddfb198802358f1fe599110d45ccf628b",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[2][1]",
    "d27f327f9170b7db6c111f21a1637562e2113a5040f5d1c1fd320a5b31f4c494",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[3][1]",
    "c510a75dafd9df600fdaa9059b22ac936c842be5e19670ce2d2d0507f7de9773",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[4][1]",
    "ce08de4af5b262d6ed695189f43a771eac3089ecabc6d152d8a03930514fd64d",
  ],
  [
    "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[5][1]",
    "1f4fb408b16b085005e80e9768e4f6b1c4e13e13eb8041750d808a7b622e6328",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]",
    "aeafac70a36cb08ce88d4c572ea62b597fce1042665d4614093f0548f5155f3a",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]",
    "6bb866ad746b85851b0cfed23ddbd45641de3d75a1e6eb331873b9120d9c7a6d", // RM9.510: a free wall end stops on its last point (was 74854dc0).
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]",
    "17eedb146dc273ddda2bd2375317b8e43696e9be6d3188feb5b9072d7fafee19",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]",
    "b0b5c7d301aff3e4f37033aa7613141f302086b0037d47d1fc5cfefef53ae17c",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]",
    "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]",
    "b2be562feb989354def3e52968d1bc32d18935408f30a63729c3c3e0887ec406",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]",
    "5459983fe56184cb0fccbbca3d7b5c514dae4ccb6f62b1a01c76e11457d0f9bf",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]",
    "aee3665ae847bcdc99ab5244e9425e608f31ddbf31146c108f5d4fc43efd623b",
  ],
  [
    "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]",
    "2ee033192ebca84b6e8d593937ed348915530b2805b38f8d339ad7a5a6d6fe02",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-words-as-names]",
    "97dde6bdba175a9b679a0eb43d37e74da5ee3feab0d9192ef0a2fedf1b33421c",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-every-path]",
    "cd0df5da73cd596e81da03ad67dd3ad7fb86cf5018b866798712efffcb27cabe",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-placed-and-curved]",
    "604fac0bc6553ea832ce768aa04ae9b42bdedc7e32b5122e7a82ada48c927041", // RM9.510: a free wall end stops on its last point (was acfa7f43).
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-every-older-kind]",
    "ad29ef7a8bde7cc432fbe24e3176d64c4ec82438fd5de0ca0c5f66aae1a1a5a9",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-sliding-mirrored]",
    "daa4259a5cedf9b05ae215ffc30a465b25abe93744910ff8f5827ec750822837",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:balcony-windows]",
    "6a398546422ddb9c25ba828b10997983e385aee63177495e05c8302d18c8ad8a",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-narrow-and-double]",
    "0114fea344a22041eea532e96ea8fdeca2fb55e4397c4b7c9c037584d33bf2ab",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-refusals]",
    "6888bdcf69aa234687897aa16ba5a5ef71882e2fc179cb0a55cf21c361135eea",
  ],
  [
    "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-parse-refusal]",
    "a6a1cc4a65be485a7f2a29bf4b6884faf90d37e0c8689ba5c5c0a85d8685e949",
  ],
];

suite("`wall … retaining` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the clause existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheClause(src!)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(RETAINING_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
