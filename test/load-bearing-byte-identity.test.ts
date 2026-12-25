/**
 * `wall … load_bearing` (RM9.63, RM-D163): the byte-identity law.
 *
 * A plan that does not write the annotation compiles, describes, lints and exports exactly as before
 * the word existed. The digests below are {@link loadBearingLawDigest}: every storey's SVG,
 * `describe()` and `lint()`, `compile().diagnostics`, every page's Scene as JSON (a PDF is a function
 * of the Scene alone) and every page's DXF as the CLI writes it. They were **measured against `src/`
 * at `192bbca6c`** (the tree this branch starts from: `main` with the wave-2 integration merged),
 * before any source change, by this suite's own digest body and rows ({@link loadBearingLawRows}):
 * the corpus (`examples/`, `test/fixtures/`, gerontec's house) and this card's own inline plans.
 *
 * The sweep was proved able to fail before it was trusted: with the core band planted on every wall,
 * 101 of the 111 rows went red; the other ten draw no wall this body reaches: modules, plans that `import`
 * one (compiled here without a world), and one fixture that has no wall. After the change, before
 * the plant, all 111 matched.
 *
 * Why the rows hold: `load_bearing` is read only between a wall's head clauses and its body, where
 * every plan that parsed had none of it; an unmarked wall carries no new field, so the Scene, the
 * legend's rows and the DXF's classes are built from what they always were.
 *
 * Re-taken once, at the sixth wave-2 integration branch: 47 rows, for two reasons, each proved by
 * undoing it. RM4.2 draws a cased opening as a DXF block; with those blocks taken off
 * (`withoutOpeningBlocks`, `test/helpers/dxf-projection.ts`) 46 rows are the values of `192bbca6c`
 * again. `haus_winders` also holds the staircase facts of RM9.568: with the blocks off it is the value
 * the third integration branch gives, which has no `load_bearing`. SVG, `describe()`, `lint()` and
 * Scene are what they were on the two plans compared part by part.
 *
 * Three rows re-taken at the fifth wave-2 integration branch, which `main` took after the sixth: `describe()`
 * alone moved on two (the ways in of RM1.3e) and one `lint()` warning's hints on the third (RM9.552). SVG,
 * diagnostics, Scene and DXF are byte for byte those of `6005851b7`, compared part by part.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, toDxf } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LoadBearingLawApi, loadBearingLawDigest } from "./helpers/load-bearing-law.js";
import { LOAD_BEARING_INLINE_ROWS, loadBearingLawRows } from "./tables/load-bearing-plans.js";

const API = { compile, describe: describePlan, lint, toDxf } as unknown as LoadBearingLawApi;
const ROWS = new Map(loadBearingLawRows().map((r) => [r.name, r.src]));

/** Does a source write the annotation? Read off the parse: any wall node, at any depth, carrying it. */
const writesTheWord = (src: string): boolean => {
  const seen = new Set<unknown>();
  const walk = (v: unknown): boolean => {
    if (v === null || typeof v !== "object" || seen.has(v)) return false;
    seen.add(v);
    if ((v as { kind?: unknown }).kind === "wall" && "loadBearing" in v) return true;
    return Object.values(v).some(walk);
  };
  return walk(parse(src, BUILTIN_REGISTRY).plan);
};

/** Measured at `192bbca6c` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "e7a38f246ff6d2f558f12ba37a01667105eefc28cb65ff40c3d373a2e3af4ec3"],
  ["examples/aquarium.arch", "2ad1bf705cfe43a7042591e27bc676cb8c3612c6d378e6e5a4f22f4c6393d590"],
  ["examples/attached.arch", "80e743735f2cfcb2ef2e2e00b237f0843afb987c82459d830cddad1f67296fac"],
  ["examples/bungalow.arch", "decdffcbd431009c52ea92795f0aba4acdf9668fdd0479ff83f58ad1b2a34d81"],
  ["examples/classroom-block.arch", "b229619fb3f3041c2c0ece03887a16205dd94968be85c2ec7d689dcd6cb8fc5f"], // RM9.510: a free wall end stops on its last point (was cd519559).
  ["examples/clinic.arch", "24aa1e5657fffd3a646f734bf91a919cc7a520d5c45db608f715965268079f6b"],
  ["examples/corner-cafe.arch", "b4a0a0bb538f7b4935e22becb42018e66f98c0e6e5bdde531960ae952ace802f"],
  ["examples/courtyard-family.arch", "9e5c2e8070ce471d1aee76a90093dafae63214d750d9b9356d4722fa6d76dde3"],
  ["examples/courtyard-house.arch", "8f4d344adb1126ebd2558ba7dcb2454bad530c6853e905c43a178bf99a846675"],
  ["examples/furnished-flat.arch", "b3c41458e096fcd6fe22aa0939b985d53697a86ed9c841743dc93638fe794934"],
  ["examples/gallery-l.arch", "aa8445999bd0cbfba387f9f9bf675efcf50669d709244d4c01da992547355cdf"],
  ["examples/garden-house.arch", "4f274d932e7c8055088fcfb071df39e39b8c8e4c395e94c56a12a4a75ee52639"],
  ["examples/garden-loft.arch", "19dbd5f08e074c6c27707e9b0640abad88c00a666258226c03728d6b7a008bd0"],
  ["examples/hexagon-pavilion.arch", "2906b26dc0d222bd96227c66c0b7e4e1de40119ddabd534da9ee43684b174f5a"], // RM9.510: a free wall end stops on its last point (was 55678959).
  ["examples/hillside-villa.arch", "96124579674c8c1f17ba7692ea902cdbb2e5c24a2aabc877e4201ff5c2f9d09d"],
  ["examples/imports.arch", "606a46ebbf5997dbedf7745a2961556348755e6c6154d2f192d83e8b0cdf9fdb"],
  ["examples/knob-flat.arch", "6067e76cd3eef0a030030a72a8a0a1cb58dc05a8247c0d40c8110d67880ecbb0"],
  ["examples/laneway-house.arch", "ddfbcd18771875add24d75df3dcd5c25aa263c379f8d42a72a8e00eab59168e9"],
  ["examples/lib/doors.arch", "0c4f4d715db8324c7c4ff39c02f6a1a63502d1df275491cf16940aec24d577a3"],
  ["examples/lib/fixtures.arch", "3b769ae12daeb64e22a53f5bfa1d4fb54f2ea27027be94f45a6a0d1925ee0802"],
  ["examples/lib/furniture.arch", "6aafcd726095ba99cf2fbad59e5c2d00134dfe88d24a1dba72aad7a369eef6b5"],
  ["examples/library.arch", "8065ddde4cb20ddd816d207e65a2c13b5798674838bef425e139c568ab9fa5f5"],
  ["examples/materials.arch", "1f8b3a84e1158ec54a397f7ea62d3e84ffe40582685a1b68d9c493a99098abfe"],
  ["examples/museum-wing.arch", "fd6b9dcfea8e3c01f5954f063cf0c48c0ee9e8616c73fa3a83d85678e99b29a6"],
  ["examples/museum-wings.arch", "1c23198850668a56984e595ab76cd23fee33895572b49ce8ee23c7d9f8d0e8cd"],
  ["examples/museum.arch", "2321118edd05e2d7c3d0a7ce4dc9b13eb81421942d9b4ad4aa2255ca390b5788"],
  ["examples/one-room.arch", "ff0aae1aa951b93f6bd417c4f03c120c22da11df9dff391b349b564c935e7ac9"],
  ["examples/parametric.arch", "15f78ae8ce8568f84d71628dc20b8c40a12f037453363fe899d5564d71902530"],
  ["examples/practice-office.arch", "4f8344679c94335dff78910e6ee07ea224c801c888a049f1934189ce9f897937"],
  ["examples/relational.arch", "941f05ce48a2be7594f537c93cbe23b562d516cbeeaaeb02c3f9d1a83a7da80d"],
  ["examples/remodel.arch", "e35ca08a0a6786fb552ae583e5cfb7b61456c272917ba90db747840561f007e4"], // RM9.510: a free wall end stops on its last point (was f8d5d277).
  ["examples/sheet-notes.arch", "5486a9691ab821961f08b269073d8e5f3bf131ca2fb7793a70558e8d5cd1e10e"],
  ["examples/showcase/cafe-bakery.arch", "15b7e1b56776b5757d186001d288b52e5a5afacaae19ea80c71d41750a8e8f08"],
  ["examples/showcase/city-apartment.arch", "291d151f50dbd30e70d508a0fedeb4d199899df3454214c51796d3d25aaeb28f"],
  ["examples/showcase/courtyard-home.arch", "b46ad65c3b07cd5a3a89bf041d7529e68fb0eadc448f0a0898c44853b81a6676"], // RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 95c933bf).
  ["examples/showcase/drafting-sheets.arch", "7a4a5c1bc2f4ed1440a19440622a6c78a5f68fe6aa8ee666819ba0ba8c3a4d36"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "a73aa26f48a005c30ffaf4faa16efe8e0e38c089512f6efec00a8047d9e89974",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "88f8c5a1e77ee0ea6951b2da84ac76ad57c7e24f249031fe67f9067a5f73bea6"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "8b41fb06598f41a2d720fdadf8ea3104b240cf4babf529fb4d5224b6894563a0",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "0ac333d9d57941f69f1c090cddfe959309275b5d3ff8189c3eba62f93f916131"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "37112b7f000125de8f88d094bb3a35e8946424d5acb035963090f51b431240d3",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "3ca008ffd50b84840cac912c563eb229fef8c455afa24441a0a77880f43fa869",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "35442655d340dfef9681258894446061682988c2412b243d94d8f69d32d336f1",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "2ff4a35ecf1ab6ac37b1c7e0661e7484ca79b66763375e063096be4f70763f38",
  ],
  ["examples/showcase/ferry-terminal.arch", "7aa41043f1d049de0ee1232f26e2d822f49b2ac824e94ade2fbbea1315387525"],
  ["examples/showcase/first-room.arch", "4b388c40e9ba3cf0f459e294f7673fc8bbe108b6af9fef41a6e1bd2befe629b2"],
  ["examples/showcase/garden-cottage.arch", "220eaad3f11390ccd69551e126c5029c55a27779be1774e2577ec9198c3f7554"],
  ["examples/showcase/garden-courtyard.arch", "14354da943065ca433dc31b351e2639b7d632deba6d1606de5af2464525b0de1"],
  ["examples/showcase/health-centre.arch", "0493b342eb82ff28152cf2cb49c017b8a83cc50f2d713f9c1941ec32aeb24006"],
  ["examples/showcase/kit-of-parts.arch", "54291adad4b53663fd5c4a323b93f48ac4400b7521b4a1523700bb8891a8f31e"],
  ["examples/showcase/kit-of-parts.inline.arch", "d9b8850a8cebac2d5c113868d4c4b3b68583acf3859afdc0cfbd976516d2c6e5"],
  ["examples/showcase/lib/bathrooms.arch", "05856f83a8f93873fd8e112087617444b130bdb8d1c4648aff5134000caec9ee"],
  ["examples/showcase/lib/furniture-sets.arch", "1256f68fe55ae6907786ffa379fe8081c719d17bea5322e0d2880d02fcc550e9"],
  ["examples/showcase/lib/kitchens.arch", "e151ccbbe1b53fad18d20cf67f787c7ea1d8e5d5581555cce800617a30b1a10b"],
  ["examples/showcase/library-pavilion.arch", "062772232cd3b5b0c3ffa2dca5e47a5174685ff9e2df5f3253b9877c9af3f42e"],
  ["examples/showcase/renovation.arch", "3ea02e95ba8e87380a4695b302d1a7fd78e74a473be4639d59809ed54d1fbe73"], // RM9.510: a free wall end stops on its last point (was 9d1ababe).
  ["examples/showcase/riverside-house.arch", "f1fc41f4325833532c996162b88362fa235b99ef3330cc4c217a76934003def0"],
  ["examples/showcase/row-houses.arch", "50db4aeb803635ee4ee8dff4d72600e1052389e1d2dddb62d57375e530172700"], // RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 9206a924).
  ["examples/showcase/studio-office.arch", "213a135889afa1a10eccbae71c89936722bc6a76577991351dda454799bcc865"],
  ["examples/studio.arch", "87d6a33e8c1778b23a4224d0b4c10758e184ffd6a37cce5bf7b9a9aeeee927e5"],
  ["examples/terrace-row.arch", "a62dd144906d0c573f27c9dc7bfe5c4a3ee871e72b31951ab378bdd4bb4cb88e"],
  ["examples/themed.arch", "0fcc4e60f18b018722cf002d252071ad686000e93c1a82c13cd6585640ba6eff"],
  ["examples/tiny-house.arch", "8ffc4a48465ea387d7c7a1afc38db8c611b14a8ba45a19b7006dc48fa3d16c0d"],
  ["examples/townhouse.arch", "5b4357f66338a48a1bb857989ee2620f63549c74479d252a5f349e06643df48c"],
  ["examples/transit-hall.arch", "367ae21146727cda3c8595b6b42cd278fcff5cd71acc413f9c5c47cd24f39f70"],
  ["examples/turning-stair.arch", "6df3d3067fac1ab286f2ddc1767284329888084cb6f13e177172993d9ac4240f"],
  ["examples/two-bed.arch", "ef8e7ea323dc7e23e556ae46a45705dbeba60a429b0bf417c9b6239fbd9cd4b0"],
  ["examples/two-storey.arch", "cd6bf49ca1ae77797fa61a1c9e00c1812b2c3cc22cb0a7d52b8ab212b6315c90"],
  ["test/fixtures/axes-grid.arch", "23acc16e70f04e5eae3643264c11c4a6b3a7f4d3e1230a7f1c35f0c4ad2383d1"],
  ["test/fixtures/chain30.arch", "d23fee28667dbe9751ac7d2a4c00012a68d62c2e0254df906bbf1277b8984cef"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "bc8fa0374e167120cba42fd63a698b1c075197633df6c08f35c4b5e21810f5e0",
  ],
  ["test/fixtures/dense-bays.arch", "1d13d5460b087f1e156ef6ef7eaf7ac36b2f13773ab8e7ef94e70ebff56bc169"],
  ["test/fixtures/dense-office.arch", "d605e0658ad4bc9c32d8aa8522a9b1c48d9036507c405c76b1302ef06f6119d1"],
  ["test/fixtures/diff-a.arch", "633a0f1075e149eeb35924d86e5e1a8b901df104ffbddb55f7a438252cd679f6"],
  ["test/fixtures/diff-b.arch", "09504002e135cb3b2c442b98bfe69ebbbad808187bedbf3c033412acde0a8214"],
  ["test/fixtures/diff-circ-a.arch", "5f421d16713a0e45aef328b4fcf3958c45ebdb844e412b967527b7b5163474b8"],
  ["test/fixtures/diff-circ-b.arch", "2beccd583a6a5d821091504c78016cca0a1e43beed222abb7a40f9ed54eaa8e4"],
  ["test/fixtures/gaps/gaps.arch", "93281daf468101bbb62e424fbe625a63dfbb28a3301ad0a5bf5dc6c7abf757ca"],
  ["test/fixtures/lock-before.arch", "55031a19ab4c592dfb28373b0300fcb9a100919d2bf3c571e9f278a1227e7ce2"],
  ["test/fixtures/lock-partition-moved.arch", "ed173c20e478f67ad9d1c1b55dc1de062f597e69d15f226057635946104b8454"],
  ["test/fixtures/lock-window-moved.arch", "291db6c1564f41c396a3ee72f19303a73ca27faabbb522104e8b93b326a34d44"],
  ["test/fixtures/off-path-bypass.arch", "ef03db222f9dd69594bf1a601ed16a529badd0da458eb2c82c0470414374a634"], // RM9.552: door hints offer only what fits (was 64ab5071).
  ["test/fixtures/roof-planes/entry-canopy.arch", "31dbeadf1842bbaf1b9eb82388f941967d23e05cb46eadf0adc31d2fa2cd89ee"],
  ["test/fixtures/roof-planes/gable-room.arch", "63c33f2bbbead519b338b3ad4c5f10e7fe3d4546988765ccc2d2961ff90ef7db"],
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "c612a8de3420f4311aafb7299bbac8c0e761f0c64da6598e916d4c230076a338",
  ],
  ["test/fixtures/schedule-sheet.arch", "51e7435cfc17c017e2df56421b32935b5d429d50eceb67619448132f6f4eee78"],
  ["test/fixtures/section/marks.arch", "1c2b3448fc3ee59bd173182420cdca33912e3b7b89d5743f6b98e9cdaf2c67dc"],
  ["test/fixtures/shared-grid/shared-grid.arch", "ecb2d730cff9a9b670ee26884be93e637fbba3eba582d19d12f929117e9a71d5"],
  ["test/fixtures/sheet-text/sheet-text.arch", "8e7d6c92f429c75459ca20122711c9a8de3b19705c35042343baf85731b29557"],
  ["test/fixtures/slab-clear/levels.arch", "9a322ecef4666f49d1e22c59ff03559e74a21f0021632a8d504243e3b300dade"],
  ["test/fixtures/slab-clear/single.arch", "f70d244f69c11db789e70fc06547430f173f8a5dbe64f04fc74d9fb17789dfd8"],
  ["test/fixtures/star30.arch", "88fecbd9b21a3a62713bcf91a15cb736be1f28f259d2cd69efb81aa9167ab33d"],
  ["test/fixtures/storeys-eaves-overflow.arch", "fc0be8bacdbfae2fcd3d54e11bb5b99cee03f3278583540b086e1f1f914cf637"],
  ["test/fixtures/wall-closure/annex-garage.arch", "2e34ce37f94ca974654ffd8e0b144d7738687f6bb4247e8ce80b2fde4e433b6b"], // RM9.510: a free wall end stops on its last point (was 34d69cad).
  ["test/fixtures/wall-closure/annex-porch.arch", "56df68a56907bbacd02f126387465035be30391e366db28135131a1f44010ebb"], // RM9.510: a free wall end stops on its last point (was a82f4726).
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "412bee4daa3665a242198954ab9c211a10e81b27e16a007ef61280af34d1035d", // RM9.510: a free wall end stops on its last point (was 8a38c9b3).
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "0cada21c7788c7975ba294b38c701538d507b8e742b47ec1b5e8e4d382c1c3a8"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "02cffd975f48a739af2ddb98977cf9cae4c923644d2d073ebc0327cbf313b94a", // RM9.510: a free wall end stops on its last point (was 1dece8fa).
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "8719b87d7af9e4c75343ff6bb6ca24eb2f2e1a448647e86bb30efb0c785bbdd4", // RM9.510: a free wall end stops on its last point (was e70c53cc).
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "7e3e4bc634f0aa244c781511ba3f5dbdd9b99a335f771867e2520b223f7d26dc"], // RM9.510: a free wall end stops on its last point (was ff7b4a37).
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "a2e5f9578e5e3805e528ad77dc7cb34209366eb830f3093fa86dce705061492d", // RM9.510: a free wall end stops on its last point (was 2e0d7264).
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "175c37a94f6572e0ec595f804f0342c56c8761eaa14074e9ddef2fa32e930e58"], // RM9.510: a free wall end stops on its last point (was fc40b1fc).
  ["test/fixtures/window-kinds/window-kinds.arch", "1fe863580cd9b388192e42c3721809775e86e1a14a1113e4d5209a08c36021f2"],
  ["test/fixtures/zones-levels.arch", "5965da4d4b0477608a3ef88a7d445f67d336038f520c240da90181046a7a5c97"],
  ["test/fixtures/zones-wings.arch", "e4c1fdaf43adac40909cc5c42dc654542d4f48ac591ff4f035165457c2549330"],
  ["test/stair-facts-fixtures/haus_winders.arch", "71eaf509041df634d8beef7b126e5d7014e3c422750025ebc9476cc86d85d625"],
  ["inline:load-bearing-words-as-names", "6ce68c5d54d952af9c63bc0a338ebcdc652fc6fa72734594ab86eb6816ef7bbb"],
  ["inline:load-bearing-other-head-clauses", "7f7650cf2040ea5686a979dd89d17d8792154bf917b15544ddcfca686b59d87f"], // RM9.510: a free wall end stops on its last point (was c067d0b8).
  ["inline:load-bearing-remodel-legend-all", "e502de2d1feec3b0e60c8b140353a0ea9cee9d5054ecd2185abbc0dbd33144ce"], // RM9.510: a free wall end stops on its last point (was b613c966).
  ["inline:load-bearing-pairwise-and-derived", "b9457f489cf975ab8472c28fe337c1e2587e8012afe92985597f8c55910b51fa"],
  ["inline:load-bearing-mirrored-component-levels", "36ba0835de86712e43f20e25ec459c0a2dd64ed47007004078a0cdfce0a47d43"], // RM9.510: a free wall end stops on its last point (was 5233b127).
];

suite("`wall … load_bearing`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the word existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheWord(src!)).toBe(false);
      expect(loadBearingLawDigest(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(LOAD_BEARING_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
