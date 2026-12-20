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
  ["examples/bungalow.arch", "53c2ffed366332f69c35ab73885e48153140e87ffd92bb8355e76999e5f68955"],
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"],
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"],
  ["examples/corner-cafe.arch", "d740f0f9e85fc3b2f0fb70d3a272f0024c4a9c1c2aa177b2670fa740886bcca5"],
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["examples/courtyard-family.arch", "651f25bcc5d51363fecfc53abe81c1439f5eed8311700ef03cabeef3ce12fc86"],
  ["examples/courtyard-house.arch", "889ec701d81f90d3fad9089c7377599cd7ececf05dc69c370b524a52a7775bd4"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["examples/furnished-flat.arch", "a6c9de10cf823ac8362c6ec4129556787d6b171da153db9bb42a56296c0867cd"],
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["examples/garden-house.arch", "0a246a2eebd367cd5d6a70affe9a0e044f35c7868491f32519ba454f21534490"],
  ["examples/garden-loft.arch", "0e156cc7ab88b8f6b0643e0dae1b7370dd2fc5eb7241ed361b3a088ca57a2507"],
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"],
  ["examples/hillside-villa.arch", "bc081e81d20e024212d58801a2f53f6234771cb06ede97aa14b0b1fb683c21cc"],
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"],
  ["examples/laneway-house.arch", "559e9ffd8a3c9003ad6a9e422039d1daf55a4d1b02736288bff05ec743cbcadf"],
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "9814b7cb482b99dd793435a825d88a11aebb5f92070a24827a0220335454d5a9"],
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"],
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"],
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"],
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "1d1514958941fa6f43cf4b963bf34a4f6d4a111eb64563d2049d221f2f8b1a9b"],
  ["examples/relational.arch", "10e13b286448968092a9b5d55407c40026b9c1c2eb0365d875818d9442bb4d1b"],
  ["examples/remodel.arch", "793b30901ac8d35a4aea4be5db314ae59e55dc8ee97badf0b36e657f0ff37263"],
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"],
  ["examples/showcase/cafe-bakery.arch", "fa34161fe761a6a0b1e942a8301d5f50b8b182b8154ba3423d40f21381b99a30"],
  // RM9.299: the bidet redrawn (was ce3110e0)
  // RM9.299: vanity redrawn (was 3cb8c464)
  ["examples/showcase/city-apartment.arch", "4eed0e3d002b4d1497adf29a66962764aecc9637dcdea5904543eeb731e122eb"],
  // RM9.299: the bicycle redrawn (was 310ea148)
  // RM9.299: bicycle, bunk_bed and crib redrawn (was bb73aa8a)
  ["examples/showcase/courtyard-home.arch", "008ddfd0c3beba194e1b386e480a28e86ac844bd346d5801abc1ca5ef0cdb700"],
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
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015)
  ["examples/showcase/kit-of-parts.inline.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"],
  ["examples/showcase/lib/bathrooms.arch", "3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab"],
  ["examples/showcase/lib/furniture-sets.arch", "55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6"],
  ["examples/showcase/lib/kitchens.arch", "5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165"],
  ["examples/showcase/library-pavilion.arch", "ab9bf8a5d79e959f65a2224ad821cf3c091d743c903f57f834e62ce2637b3977"],
  ["examples/showcase/renovation.arch", "df63aca9a68d82c3c8fe38b70129ff51336426377c257d35db6e6caaea983921"],
  ["examples/showcase/riverside-house.arch", "27899b44490e45b1bfcd3c72c5032f3454b788dfd53c60bae6ef52c0ed905730"],
  // RM9.299: the bicycle redrawn (was 70350e50)
  ["examples/showcase/row-houses.arch", "6294fee6d321a061bcc4bd48f56e2cc4a24cb518d061c1e4f306415cc285245c"],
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
