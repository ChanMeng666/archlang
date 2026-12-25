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
  ["examples/accessible.arch", "e3b7e78966d11b2469711d4ba6cbb8c9356a29ec46ee21d73cbc1842385212aa"],
  ["examples/aquarium.arch", "dc794c36921af7fe8e4adb38b2cd56ceb4645dfad8f9e9082cb19c424c0f7298"],
  ["examples/attached.arch", "80e743735f2cfcb2ef2e2e00b237f0843afb987c82459d830cddad1f67296fac"],
  ["examples/bungalow.arch", "80f1a200dcbe42af0709b97c45f4d92c783a0cc02bf82c2f0d3cfb8afd742f38"],
  ["examples/classroom-block.arch", "d42e9d34e8486e32f15b8a251aeece81a76a00bfd147e7bd198ada53f6a653ca"],
  ["examples/clinic.arch", "0a275aff4ea516a3d0f0801abde2bb5eea0d75fbcbe4e95586b790a360c4d404"],
  ["examples/corner-cafe.arch", "4643885f39b7ddcda48c3bc8ff1b131df19c76faf51636934dc57a7979437f7e"],
  ["examples/courtyard-family.arch", "2d6e49f8bfb2662e22375fdca970e70549eb134546aab0e3c0644d8c434cdb23"],
  ["examples/courtyard-house.arch", "76e972bb17beaf431f6d02a347ad3dcebbbaad12b958650e3c22649b4c2b0cb9"],
  ["examples/furnished-flat.arch", "d899074f437438404019b414edbd53fac5433bb825f09e896b489dc18f2d5e4f"],
  ["examples/gallery-l.arch", "aa8445999bd0cbfba387f9f9bf675efcf50669d709244d4c01da992547355cdf"],
  ["examples/garden-house.arch", "d2513a57dbed35acfd67c719cf0632c5e9fd8f943db8ebfe4374ccad700a38d3"],
  ["examples/garden-loft.arch", "19dbd5f08e074c6c27707e9b0640abad88c00a666258226c03728d6b7a008bd0"],
  ["examples/hexagon-pavilion.arch", "32f968bda28eaa2368cfd2d2f2c499291962563379cfb0bfe08fd8b685dc641a"],
  ["examples/hillside-villa.arch", "f61511c1005b067dcf42f1b0bdf30a6f711a6f060dea509ab19a8daf36dcc7ef"],
  ["examples/imports.arch", "606a46ebbf5997dbedf7745a2961556348755e6c6154d2f192d83e8b0cdf9fdb"],
  ["examples/knob-flat.arch", "31ad9a8cd206d8bc85ba9fe9eb4e63987487db670a1da4d8bb696b41a8c3b23a"],
  ["examples/laneway-house.arch", "ddfbcd18771875add24d75df3dcd5c25aa263c379f8d42a72a8e00eab59168e9"],
  ["examples/lib/doors.arch", "0c4f4d715db8324c7c4ff39c02f6a1a63502d1df275491cf16940aec24d577a3"],
  ["examples/lib/fixtures.arch", "3b769ae12daeb64e22a53f5bfa1d4fb54f2ea27027be94f45a6a0d1925ee0802"],
  ["examples/lib/furniture.arch", "6aafcd726095ba99cf2fbad59e5c2d00134dfe88d24a1dba72aad7a369eef6b5"],
  ["examples/library.arch", "75f447f8073701aa206f64af9d3f2dd83a62d1678970e6c9c915c7c6a8234234"],
  ["examples/materials.arch", "1f8b3a84e1158ec54a397f7ea62d3e84ffe40582685a1b68d9c493a99098abfe"],
  ["examples/museum-wing.arch", "03551bf3cd70a96ff237703b78e7105f4b6003c3ccd10c285a2d621a6687b833"],
  ["examples/museum-wings.arch", "1c23198850668a56984e595ab76cd23fee33895572b49ce8ee23c7d9f8d0e8cd"],
  ["examples/museum.arch", "7c173ae7fd89bb5fcbd96a0070ddeac2190e21b7c56e44e61c3e342c7dd8db00"],
  ["examples/one-room.arch", "ff0aae1aa951b93f6bd417c4f03c120c22da11df9dff391b349b564c935e7ac9"],
  ["examples/parametric.arch", "15f78ae8ce8568f84d71628dc20b8c40a12f037453363fe899d5564d71902530"],
  ["examples/practice-office.arch", "fcbef1997fea623c8b765128d5eb8f68a2d648751313c9b5635344879310ded6"],
  ["examples/relational.arch", "b6326f45480eb273dee37a19e781b2a24b78f8400c90963a58932bb1112ab779"],
  ["examples/remodel.arch", "201c1357faaf07cc0729222e0b697a779e4b9041e103233dd0d943b4cd494589"],
  ["examples/sheet-notes.arch", "5486a9691ab821961f08b269073d8e5f3bf131ca2fb7793a70558e8d5cd1e10e"],
  ["examples/showcase/cafe-bakery.arch", "79a460164757d60d1f8cff1c1d5134d6f69e66484c47beccb4080c639463cacc"],
  ["examples/showcase/city-apartment.arch", "7eee1b18fee056ef396b4551effa979b3e8190cdafd87d67b19db54064639569"],
  ["examples/showcase/courtyard-home.arch", "7fb0c010972882276be03f96e0ec1daf87ee568bb4f8ed2673e5d9a9c6c0ec9e"],
  ["examples/showcase/drafting-sheets.arch", "974496cbfb93977c2db701c35d9e1457a7d85fedd46fa1058410fe4f9bb5158e"],
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "8a8f98566fb65d9fad9e558a05490d779861479bdf215add281fb43f331fba72",
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "3a6e9a1b33aa271321228e04e4ba5cdd01fe1351a72242b3bbc6dd0c0e92b1c4"],
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "20c4d43b60ac548e055efc6776d861825716eec836a772623dc9102ea7c12dea",
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "31cad85db4422341a161849938babc2b9221421470a62ecc41a4be46291cce92"],
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "2f293163ce2e2fefb7fb572f8f5162740bf56afff52ebd6126fb876e0ea8f432",
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "2d0e29f16b92bbdea002474b3cf3e77ad7fa5676311534aefa676df32f4501ff",
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "a37088e8b0e076eaf942411c06e723f740685564f08d589518f082b8143a2c5c",
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "6d927290e6ca6da7b246ecd5c28cd1a17743587f0e14cc62b52793dd287d1e18",
  ],
  ["examples/showcase/ferry-terminal.arch", "e5e05e4979397b302008da0ed242b2cb24ce7025cebd7fde3ea6729c2d1ff3c4"],
  ["examples/showcase/first-room.arch", "4b388c40e9ba3cf0f459e294f7673fc8bbe108b6af9fef41a6e1bd2befe629b2"],
  ["examples/showcase/garden-cottage.arch", "ea26806707475f5be3bea489c0ac4159ee1403adfec80c8acf42a6aa1b3a3fce"],
  ["examples/showcase/garden-courtyard.arch", "748b6cb9697f08031fd2bbd1cbc24d01dd2bc5f1ed9bd67ef4d0357a99b49b25"],
  ["examples/showcase/health-centre.arch", "83c77daa3b984130ed920e1ec329f334ea63335131b1dff5ba8b3449ca10c314"],
  ["examples/showcase/kit-of-parts.arch", "54291adad4b53663fd5c4a323b93f48ac4400b7521b4a1523700bb8891a8f31e"],
  ["examples/showcase/kit-of-parts.inline.arch", "b8ae2d026cbc2b75fd169d4a675f93fbbb575b11565b44a0f1f6744962f0d6f8"],
  ["examples/showcase/lib/bathrooms.arch", "05856f83a8f93873fd8e112087617444b130bdb8d1c4648aff5134000caec9ee"],
  ["examples/showcase/lib/furniture-sets.arch", "1256f68fe55ae6907786ffa379fe8081c719d17bea5322e0d2880d02fcc550e9"],
  ["examples/showcase/lib/kitchens.arch", "e151ccbbe1b53fad18d20cf67f787c7ea1d8e5d5581555cce800617a30b1a10b"],
  ["examples/showcase/library-pavilion.arch", "724f55a01cf54e4c9645ec0934d5def7e83a75293b6ab1b54cfa8175196c4f04"],
  ["examples/showcase/renovation.arch", "44de31e7b94832045d9f83989283b59059ecc9dda3c83ab586a7bd6b3a35cf0a"],
  ["examples/showcase/riverside-house.arch", "a409579f6e3dc38cfd827d683140514e33419ad54b296d895c1c0a72eb187674"],
  ["examples/showcase/row-houses.arch", "9206a924301cfe687cf2296e788425eb577e30390f87f57de37c5732d7d8ab57"],
  ["examples/showcase/studio-office.arch", "f4549174fd36e31ee5f57df611e1b2776348f3807ef787cbe4fbb971fd6abb07"],
  ["examples/studio.arch", "f2c15c76612c10c8469bcd569799abe39e1ef7965897281e0c61c75dcc35e09a"],
  ["examples/terrace-row.arch", "4819cfd6fc878158b3d608006d7293484cc542c8fc36f04a79e686982be0165c"],
  ["examples/themed.arch", "0fcc4e60f18b018722cf002d252071ad686000e93c1a82c13cd6585640ba6eff"],
  ["examples/tiny-house.arch", "8ffc4a48465ea387d7c7a1afc38db8c611b14a8ba45a19b7006dc48fa3d16c0d"],
  ["examples/townhouse.arch", "b784de84d309b22db5bc391a5b3070af7c0f7d3be017690d6cbc94d8baaf5e45"],
  ["examples/transit-hall.arch", "23c70d46790afc9180a0c896cfe1b4b9c0ff1ed4552b45150a06dbff9dd7df7d"],
  ["examples/turning-stair.arch", "6df3d3067fac1ab286f2ddc1767284329888084cb6f13e177172993d9ac4240f"],
  ["examples/two-bed.arch", "c8b65f893824c381febf0bc294e68372811949ab1087c98713c2f27043a9768b"],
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
  ["test/fixtures/off-path-bypass.arch", "64ab50716b930923aaf588df8df12a50de927da149189b429da60c28d063139e"],
  ["test/fixtures/roof-planes/entry-canopy.arch", "31dbeadf1842bbaf1b9eb82388f941967d23e05cb46eadf0adc31d2fa2cd89ee"],
  ["test/fixtures/roof-planes/gable-room.arch", "63c33f2bbbead519b338b3ad4c5f10e7fe3d4546988765ccc2d2961ff90ef7db"],
  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "c612a8de3420f4311aafb7299bbac8c0e761f0c64da6598e916d4c230076a338",
  ],
  ["test/fixtures/schedule-sheet.arch", "51e7435cfc17c017e2df56421b32935b5d429d50eceb67619448132f6f4eee78"],
  ["test/fixtures/section/marks.arch", "1c2b3448fc3ee59bd173182420cdca33912e3b7b89d5743f6b98e9cdaf2c67dc"],
  ["test/fixtures/shared-grid/shared-grid.arch", "834aee3686867b7ed85b868f42da677cbf427218eb0369f25cdcca9c461c3f24"],
  ["test/fixtures/sheet-text/sheet-text.arch", "8e7d6c92f429c75459ca20122711c9a8de3b19705c35042343baf85731b29557"],
  ["test/fixtures/slab-clear/levels.arch", "9a322ecef4666f49d1e22c59ff03559e74a21f0021632a8d504243e3b300dade"],
  ["test/fixtures/slab-clear/single.arch", "f70d244f69c11db789e70fc06547430f173f8a5dbe64f04fc74d9fb17789dfd8"],
  ["test/fixtures/star30.arch", "88fecbd9b21a3a62713bcf91a15cb736be1f28f259d2cd69efb81aa9167ab33d"],
  ["test/fixtures/storeys-eaves-overflow.arch", "fc0be8bacdbfae2fcd3d54e11bb5b99cee03f3278583540b086e1f1f914cf637"],
  ["test/fixtures/wall-closure/annex-garage.arch", "34d69cad8502c710f54ed1c1c20c7a74c80e48d14f3fff8b0f950e813d961c10"],
  ["test/fixtures/wall-closure/annex-porch.arch", "a82f472687fc3197fdbb9fb9b67ce6b48fca5c4001597ab0aad19f472126ddaf"],
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "8a38c9b3352bb1e659fe74bdde169b63087be996de981cc49b8015ca7853a7d5",
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "0cada21c7788c7975ba294b38c701538d507b8e742b47ec1b5e8e4d382c1c3a8"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "1dece8faaf5956352c88f6f5cc976bee00b588e6748bdc12929e79ebdc3d5e6a",
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "e70c53cc9cbb7730c77774eb750efe2c015cf2ec4e0c4d9fceb71509b64f8b68",
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "ff7b4a37846e599c8aa54a038ab1516e7f262887d8dd5cd6a4cb028a3281e463"],
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "2e0d7264a3a6eb51a1cf7ffd8cc8406c8925262065623311d28a9522fa798f2e",
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "fc40b1fcfc01c21128cffe7a5644046b0e93765b2e1fde91564f5efed0600594"],
  ["test/fixtures/window-kinds/window-kinds.arch", "1fe863580cd9b388192e42c3721809775e86e1a14a1113e4d5209a08c36021f2"],
  ["test/fixtures/zones-levels.arch", "5965da4d4b0477608a3ef88a7d445f67d336038f520c240da90181046a7a5c97"],
  ["test/fixtures/zones-wings.arch", "e4c1fdaf43adac40909cc5c42dc654542d4f48ac591ff4f035165457c2549330"],
  ["test/stair-facts-fixtures/haus_winders.arch", "5821541746256509223d00f247467311b053a3ce08a55ab48e7f059d7fe216d9"],
  ["inline:load-bearing-words-as-names", "6ce68c5d54d952af9c63bc0a338ebcdc652fc6fa72734594ab86eb6816ef7bbb"],
  ["inline:load-bearing-other-head-clauses", "c067d0b853afece69519e479e6c26dd15bdca3fa1a0e00d87fd0144c516c0983"],
  ["inline:load-bearing-remodel-legend-all", "b613c9662b70b1727f4c0ee9f7a72b47e20563a9bd4d9c247814b611dcaf031f"],
  ["inline:load-bearing-pairwise-and-derived", "b9457f489cf975ab8472c28fe337c1e2587e8012afe92985597f8c55910b51fa"],
  ["inline:load-bearing-mirrored-component-levels", "5233b1270934c1cc631079bd17c3a2c39bb8deec66bfb3acaf94109a1ac543ae"],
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
