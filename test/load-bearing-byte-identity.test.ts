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

import { sha256 } from "./helpers/digest.js";
import { beforeWindowCovers } from "./helpers/dxf-projection.js";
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

// RM9.641: pin the actual DXF separately. The original combined pins below
// still check every byte of the other surfaces and the reconstructed old DXF.
const WRITER_DXF = new Map<string, string>([
  ["examples/accessible.arch", "4a07fa48ed8186ebc6acc0038123fe42eaddaecb220f34a13b67bfe5d5592a25"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 2d2c232b).
  ["examples/aquarium.arch", "104295d87a8a3c544f74c3ec025fba56884836542d3386933808d2dbd566c259"],

  ["examples/attached.arch", "87db96c9b6bd5309300754500c6f345fd6c5af20403e167ff2d0ce3aa824b08d"],

  ["examples/bungalow.arch", "2b7eff835b4fe2be3cbe96f0dc380c78a6ec106c2bc02597c84a047879453f97"],

  ["examples/classroom-block.arch", "ef7b58294d71f438da85d0dd10d078d4d5be0881da58f5a0959714516b0a216c"],

  // RM9.667: round deducted stamps once (was fe270107).
  ["examples/clinic.arch", "00488f00b5070b738572ed55bae7c718692be695d3d13a84ed78880cdff71cf5"],

  ["examples/corner-cafe.arch", "3567b9f4d0b3bbebf7a1adb1a1d8df3cf5e9ca8a95544d703790818eafbcd972"],

  // RM9.641 DXF with RM9.347 the moved bedroom window (was ace09f30).
  ["examples/courtyard-family.arch", "99697b65201b803c1cfa0946bad6b060de34cae3a717f494724195f15f3f7316"],

  ["examples/courtyard-house.arch", "f930237e12e55dbd897bcad7a221f0def8de68b6e41dfdf3f556b7febb5983c5"],

  ["examples/furnished-flat.arch", "9875c7fc733dff9a960c5d571548e8aafcde1c9f26c968ede5b67bdc18dd96a0"],

  // RM9.667: round deducted stamps once (was 0c9ab0a8).
  ["examples/gallery-l.arch", "28a3c5a68d78adec83390de61614f11c5bde6a1e244e5a8c93de10ceeb2b79e1"],

  // RM9.667: round deducted stamps once (was 46341583).
  ["examples/garden-house.arch", "7edd31345db96559185f2419951c7208823179160115d103fa1b473e62f3f27e"],

  ["examples/garden-loft.arch", "c33a8483fdc6f2ea87ea8a2296025adc33021d347f2ca2727169462819af60dd"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 2ed63973).
  ["examples/hexagon-pavilion.arch", "6c674bd338d90061c67498bab36f900195754bb4aa83e0c301f9296b8e736d78"],

  ["examples/hillside-villa.arch", "882eab9e2a6dcd9360cbc0db5ab7f6660941585d68edc0ecdee06ea894e732bb"],

  // RM9.641 DXF with RM9.347 the moved bedroom window (was 0ba889ec).
  ["examples/knob-flat.arch", "e8033363a15825989bac5785a295520eb48000720bba9cbedcca552f2c78140f"],

  ["examples/laneway-house.arch", "a96ac40e26fe617cc38f21e6dec4b1a039550be9cc118709f73ed3d0da112e0d"],

  // RM9.641: live automatic wall thickness (was cce24d5d) — DXF
  // RM9.641 DXF with RM9.630 parallel jambs (was 489b634f).
  ["examples/library.arch", "2adaef0b60fed4a25db6d342a4e7b9cf892c2bfa1d786d7c63a8d26bd4ca3b7e"],

  ["examples/materials.arch", "4f9c63d9477a5b7f63a499852bda4e573850096b4398b8cfa4430d42be5b402b"],

  ["examples/museum-wing.arch", "7a6173b41a4185aeb07452c7036903b678ef56caccf6ed08125233e6c1de439f"],

  ["examples/museum.arch", "018f4f8bd3370933d8eab4a505f16b137f5dabda4a395f195356adf5a3868034"],

  ["examples/one-room.arch", "9001616f03793fb96d74229a21bf24f87c813febf07dd7c7e58c3903d732c588"],

  ["examples/parametric.arch", "61856ff1c5e406020fb39f652d1432caa93cebc85c9c8415dad44bfe67b50a60"],

  // RM9.667: round deducted stamps once (was e317e576).
  ["examples/practice-office.arch", "7050fa7265ee8a4c697bbf64f613c480471a8c457bc5406d5a3080efae55a394"],

  ["examples/relational.arch", "f8cfc4caa2b244e39c3b31683152c2137dba24bf53aed5e2e2961bae096296f3"],

  ["examples/remodel.arch", "ef8c2db2a90076c8ebf5e707a7d0c41471d9b11a732d3be6d1d109d485d930be"],

  ["examples/sheet-notes.arch", "b5e2e203332659fe82cdb570f6dbf93c36e7dfecdc18e098ec3e1b938d82a2d3"],

  ["examples/showcase/cafe-bakery.arch", "7b8c0e6ca57a54bc681733ebac068aac827aa244b5232baaaa1e6b095ada2be6"],

  ["examples/showcase/city-apartment.arch", "adc17e462c3229bf187e113f9e6a17d8d9b77c2c394b0884732fc73e7933fc5a"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 666559db).
  ["examples/showcase/courtyard-home.arch", "118161d25473f863323b6b8f24b746c2cd988597ca00b64e6e1b0af8170c34de"],

  ["examples/showcase/drafting-sheets.arch", "d35be4754f6ad272c56f95195b732d20c4ba1f616857e5997c81b45786e1df07"],

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "d35be4754f6ad272c56f95195b732d20c4ba1f616857e5997c81b45786e1df07",
  ],

  ["examples/showcase/drafting-sheets.dark.arch", "d35be4754f6ad272c56f95195b732d20c4ba1f616857e5997c81b45786e1df07"],

  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was ba874006).
    "d9ab66b6d21ead222d804d319a6cbdeb2d48317933f4b7773f555852535533ae",
  ],

  ["examples/showcase/drafting-sheets.mono.arch", "d35be4754f6ad272c56f95195b732d20c4ba1f616857e5997c81b45786e1df07"],

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "15545967e5233bc153abd6cf08c502bbc11b68ef972188723af7812b32e12f23",
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "258cc7f8ff6326d0e05a04f21fe5305ca578ba27da5ef9ac92d18a4d98e569a8",
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "d35be4754f6ad272c56f95195b732d20c4ba1f616857e5997c81b45786e1df07",
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "a4049377d2f8cd88aa7ab48c32b4da30f87a9431a00ab9097917c6eba0675f1d",
  ],

  ["examples/showcase/ferry-terminal.arch", "92599ea8e888e7a1b39ec1cb460367ad369888ac27396f8e48c06af066348fcf"],

  // RM9.641: live automatic wall thickness (was 0316cb91) — DXF
  ["examples/showcase/first-room.arch", "392099891139307a941a385d14040db63c670eb42c03d637e254109b80363ec2"],

  ["examples/showcase/garden-cottage.arch", "c4a547c9760b860bcef06e5dde0f4520eb5aa72aff5c213e4d687a3287169e46"],

  ["examples/showcase/garden-courtyard.arch", "b12eecab086f21e7f983d354e787b6100a78cc5719497c368153d7124ac840a3"],

  ["examples/showcase/health-centre.arch", "564423784b355c79527e92f70ee69f643b9676139a3f66cc3350e36b1affa5ee"],

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 5c6af316).
  // RM9.667: round deducted stamps once (was 7088f5ff).
  ["examples/showcase/kit-of-parts.inline.arch", "0d2f51dfedcbe2717fb2d287bfcfa8e8f5b29e845e1edc2ba61225843ee6e892"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 6d267b84).
  // RM9.667: round deducted stamps once (was 6d47aed0).
  ["examples/showcase/library-pavilion.arch", "376bf0c850e83cc532e66111bb0cae9d5e832a56039c888235c70b9a49cbbc23"],

  ["examples/showcase/renovation.arch", "03f349c2a6c90e5034f0df6860e11907b228cce5e1fa9f04a7562e5932da5fbf"],

  ["examples/showcase/riverside-house.arch", "dff507c9fc3ff07a65d02e00b1c801695d400893beea8b68b10f88474984c589"],

  ["examples/showcase/row-houses.arch", "f1a302341ab02ab310d2121ef8420703a83ca76b0188973b04f669977abd957f"],

  ["examples/showcase/studio-office.arch", "f89bf464ef2901f1b21674869ce046ef2ce343c1d75eaa021494188fa7ebe433"],

  ["examples/studio.arch", "79603849dcb37db666f2623d4162ae257670a1d6e042394d1f7a76c8e2bf4284"],

  // RM9.667: round deducted stamps once (was 9786749a).
  ["examples/terrace-row.arch", "f7acbc265b2c517c0f8f1e41c5aadc96a9e335c3edcd74dafd214f68a740206b"],

  ["examples/themed.arch", "e450ff5017abb00266103d2db5db7e8de3e31b990b15cd6abd0d19fe7abf161a"],

  ["examples/tiny-house.arch", "26a3b005759d2b80e5523edf5474ce519da66f74d72e72139b8a6b986533ac83"],

  // RM9.641: live automatic wall thickness (was 889ac50a) — DXF
  ["examples/townhouse.arch", "e94c661b084601e343bf5f70cfb1e1d0c02528c783f1a847656a501815a9d973"],

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was d4619c11).
  ["examples/transit-hall.arch", "b1509d85ba349003dde2694e74283ccc023a2ab068899a5a37be45deff472aaa"],

  // RM9.641: live automatic wall thickness (was e60cdf2c) — DXF
  ["examples/turning-stair.arch", "c80bf8a1979e69f16f11daf5100a246dc07817518bf4645f6153fd68112f8b83"],

  ["examples/two-bed.arch", "0c73e4483aaa32b9213f6b6bcc9a691ac5c1e55f96deb674ad67c19b20672e57"],

  ["examples/two-storey.arch", "8154f1080e6101bb390b944aeaf84c979f0c179bf52397e0bfae8f276b6907bb"],

  ["test/fixtures/axes-grid.arch", "6f07ee9b8d66b7f114e2faf30134f9910eb7fa63cf0b1ff65703f7e8c18701e2"],

  [
    "test/fixtures/corner-window/corner-window.arch",
    "540480f564d8afb086fa4ccedbed27d9a45e65bcb915508b375a6dcfdc795f20",
  ],

  // RM9.667: round deducted stamps once (was a31bca25).
  ["test/fixtures/dense-office.arch", "9af60898e271f9070ecaa58f6f4e8e4d8c6f9a8b35cf9f9dcc61c8137b2b9e01"],

  ["test/fixtures/diff-a.arch", "fb4390c7bec60edcd080394c7cf75fda5039bb136a1df7f290b5a7116a963693"],

  ["test/fixtures/diff-b.arch", "fa5c0d40a2102a06adf5464e27573d808f9d68d1b85cedab502a4af8e50b8c00"],

  ["test/fixtures/diff-circ-a.arch", "171838c08f9b57513e7ef8c6f66394baf8be399db517831a3920c877dabb8c70"],

  ["test/fixtures/diff-circ-b.arch", "cf71057cdc67e78fbccf11aa3fce90ce4fec0c92b064b76b5c695cc35c5788cc"],

  ["test/fixtures/gaps/gaps.arch", "5367cbe718681d12651ab9f07977e97992f642d11711dea0241b72894029c3df"],

  ["test/fixtures/lock-before.arch", "d371c7eb03ab30aacd538cf493afbf4d561d3886b759fb0052f8cfad84536e72"],

  ["test/fixtures/lock-partition-moved.arch", "764099e8f5f17aa82387aedbf525016b4254d35ca63affbeda89e4618b9a959f"],

  ["test/fixtures/lock-window-moved.arch", "abfb426baae031535a50b98dca65a216fd13edecd16ac6f830297b3e08bc98fb"],

  ["test/fixtures/roof-planes/entry-canopy.arch", "54c0bef52369a434ffa41aba1f2ee2aba10b460af686f180e181d1ad3ba28507"],

  ["test/fixtures/roof-planes/gable-room.arch", "356697a7d822f412eda4ebfd108fd175416d4c91be809fe613f236972872ed35"],

  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "d5a57490fa7909a828b0611a15f5fcc7ae3983ca13be01ef6e0fae5807f0667e",
  ],

  ["test/fixtures/schedule-sheet.arch", "70f6d3207487f0ff0feded7835d69bf5e867796b99ebcbed6a2e4ac5486a876d"],

  ["test/fixtures/section/marks.arch", "8c545cccfbedc48adf80db2e34caf7db41a38d2deab067d194f4d6bccdd15349"],

  // RM9.641: live automatic wall thickness (was 77a5310a) — DXF
  ["test/fixtures/sheet-text/sheet-text.arch", "322794f1dfbd90ebee495d2b3a238676833f41e3b42d87c8985a9b6fc3144a1f"],

  // RM9.641: live automatic wall thickness (was 419fe9a5) — DXF
  ["test/fixtures/storeys-eaves-overflow.arch", "7b6020bef6b83c606ae392162de0a21361550dbf787d4193a2e6c86e36b284fc"],

  ["test/fixtures/wall-closure/annex-garage.arch", "09f58922c9e96b481865bd5ab4b08d4a9dc25e67d10edb696efa7def9617a417"],

  ["test/fixtures/wall-closure/annex-porch.arch", "0877e2e3a701ff18a783e6363d22f3c87cef5d7829101029b655d5cd28bbe398"],

  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "97690709cdc4d10e004d569e415a16a743cd5b3dc12f3daf03da794b44f12822",
  ],

  ["test/fixtures/wall-closure/not-fence.arch", "1d76e69dd84afea0971523c8605e45a40cac1e9390d13edb5c4225ff68a01688"],

  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "c0007ffd40cf6a592d9cba8a2857e211bef88c5b5f07bc914e7fd318501491af",
  ],

  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "cf79408af4ddb32e2d7ebc6d3b9ea0fd1a56204267ec7679e219d483554f3098",
  ],

  ["test/fixtures/wall-closure/not-parapet.arch", "73e69413a3505896528f15147ca58064c74420a6aaa0de686d4daaa93e5c0b4f"],

  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "217388f54aeb5ce63da231f88e0efc857adfa2e06f28a536bbb9168b406deef5",
  ],

  ["test/fixtures/wall-closure/open-ring.arch", "c872ae73ddc5f0f3339ffaa625551c77708f0bac01045de9f12a4a33a7ee39a4"],

  ["test/fixtures/window-kinds/window-kinds.arch", "c5731d99435c51a654a6bad160948a2e9a889974b49c25fc63a1af314c86cc73"],

  // RM9.667: round deducted stamps once (was c1b06f20).
  ["test/stair-facts-fixtures/haus_winders.arch", "237a5f4fa0bf50f90a76d27f86f2eb608a26571b741b3ae9b6abb026fd58e98c"],

  ["inline:load-bearing-other-head-clauses", "e0ce24dddb872cba4af95c4b6f7232d26e9e4d02ca850ac0187c4a404f574742"],
]);

/** Measured at `192bbca6c` (see the header). */
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  ["examples/accessible.arch", "e7a38f246ff6d2f558f12ba37a01667105eefc28cb65ff40c3d373a2e3af4ec3"],

  // RM9.630: parallel jambs on curved doorways (was 2fb68fd6).
  ["examples/aquarium.arch", "8c1d60fcb28e18dd6bb51f860a0c1dd55686345f29b9c606430edf909b25b90c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ad1bf70)

  ["examples/attached.arch", "80e743735f2cfcb2ef2e2e00b237f0843afb987c82459d830cddad1f67296fac"],

  ["examples/bungalow.arch", "79d8bafa8a8989efc308295e3d8eaf1cbdec8fc75d2d86cb3b9d32f2f688e476"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was decdffcb)

  ["examples/classroom-block.arch", "58c939a2d34d59d5654d2f94256f224ca57051b533d4fd36ccf7c0861b99fec0"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 344493fb). RM9.510: a free wall end stops on its last point (was f457e50a). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was cd519559)

  // RM9.667: round deducted stamps once (was 28cd4ade).
  ["examples/clinic.arch", "a89c2939ec0219f8404fea40cb88ad2dd2b3473151d98895b43e91035712ff66"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 24aa1e56)

  ["examples/corner-cafe.arch", "f92e57907d3980dd3912457f7370c07d09d7bb4cfc4944febbe315d82d84869c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was b4a0a0bb)

  // RM9.347: courtyard-family bedroom window moved along the wall (was 9a369def).
  ["examples/courtyard-family.arch", "02277f8994af8a20673850a33f2b5bf4fb8483a9add886c2f09a9ffbfe4a9596"], // RM9.613: a door onto a walled-in court is no entrance (was 9e5c2e80)

  ["examples/courtyard-house.arch", "915c4fda130e49722d05e161e4fcee628c2903edc53dc09bacc6fe296e4868cd"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8f4d344a)

  ["examples/furnished-flat.arch", "b3c41458e096fcd6fe22aa0939b985d53697a86ed9c841743dc93638fe794934"],

  // RM9.667: round deducted stamps once (was bcdf9cd8).
  ["examples/gallery-l.arch", "c4a6387037c8ffbf163c914270b6f0d782ec0b87bedf3e8d93299c79850c8cda"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was aa844599)

  // RM9.667: round deducted stamps once (was 5948c564).
  ["examples/garden-house.arch", "eaaec18276813ac81f4e9ef8c6973dd584c3a5910d2e1c7a366ba7f8a6cc59da"], // RM9.735: pool fence over lawn (was a62791c5). RM1.5b: a printed negative half rounds away from zero (was 4f274d93)

  ["examples/garden-loft.arch", "87be3e2caf9f61f306e3199ed78200e68580f68005ee545225d36a812a56657f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 19dbd5f0)

  // RM9.630: parallel jambs on curved doorways (was c3d47284).
  ["examples/hexagon-pavilion.arch", "245ea89ef253deeabe505f2146bd279b5f5efb0056c2ef3c7ae1407f7ade82a3"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2906b26d). RM9.510: a free wall end stops on its last point (was 55678959).

  ["examples/hillside-villa.arch", "b00f94c8f7048a4de815958c2232a105e6ce6fc4662237e8c226baa7429f6302"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 96124579)

  ["examples/imports.arch", "606a46ebbf5997dbedf7745a2961556348755e6c6154d2f192d83e8b0cdf9fdb"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was dd2049d0).
  ["examples/knob-flat.arch", "85826f6570b69efb2a7ba511737e4f57fe4e2ba7f50560965fc834b00af08cb5"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6067e76c)

  ["examples/laneway-house.arch", "250d412adcabab3e79cc0b0217e730b8b6dcfc7017c575e77b29105442792acf"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was ee2ecc1c). RM1.5b: a printed negative half rounds away from zero (was ddfbcd18)

  ["examples/lib/doors.arch", "0c4f4d715db8324c7c4ff39c02f6a1a63502d1df275491cf16940aec24d577a3"],

  ["examples/lib/fixtures.arch", "3b769ae12daeb64e22a53f5bfa1d4fb54f2ea27027be94f45a6a0d1925ee0802"],

  ["examples/lib/furniture.arch", "6aafcd726095ba99cf2fbad59e5c2d00134dfe88d24a1dba72aad7a369eef6b5"],

  // RM9.630: parallel jambs on curved doorways (was 9565a275).
  ["examples/library.arch", "f8f15fe0e4c9bfb6c7f3d35ab98f7a399fefe1e350f6ec7c99c53da51f6bced8"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8065ddde)

  ["examples/materials.arch", "40000fd0849430d45de57c5e1d89da02e7fdb0b379e2c5675b7be62f85058f69"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 1f8b3a84)

  ["examples/museum-wing.arch", "736c56d1304b6e30993fae442fa82ca99d9f2709c89701c479395703e24b77a7"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fd6b9dcf)

  // RM9.637b (was 1c231988). No import world supplies the wing walls. The hall ends cannot host the 1800 mm doors.
  ["examples/museum-wings.arch", "6acaf1842debe85c10d69f8c3f813cb4b862ec6b5eea5bd5043dae2e41c1681b"],

  ["examples/museum.arch", "a9e527687fc6484235183f886726000ce31a9c3b8926d1c3102339fb9347d6da"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2321118e)

  ["examples/one-room.arch", "ff0aae1aa951b93f6bd417c4f03c120c22da11df9dff391b349b564c935e7ac9"],

  ["examples/parametric.arch", "15f78ae8ce8568f84d71628dc20b8c40a12f037453363fe899d5564d71902530"],

  // RM9.667: round deducted stamps once (was 8c835e5a).
  ["examples/practice-office.arch", "3f326a06e127ea7231ddbfe4395cdd8b054093fd4b76d29fe77916736ef0964d"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4f834467)

  ["examples/relational.arch", "941f05ce48a2be7594f537c93cbe23b562d516cbeeaaeb02c3f9d1a83a7da80d"],

  ["examples/remodel.arch", "5f666e4239158c7daf36786c1f4fe4017396b1caae93265502b656a0a59789bb"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was f8d5d277).

  ["examples/sheet-notes.arch", "79c16050f51c57a5f402c05405257ba4e5adbc35b92106f63d8bad0ef259b691"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5486a969)

  ["examples/showcase/cafe-bakery.arch", "7b9bb02fac1488321e9c6d18e469dcd10dad9f3b2ae83f89753cc6712b706718"], // RM9.516: a default sill is marked `sill_default` (was 15b7e1b5)

  ["examples/showcase/city-apartment.arch", "279b10fcee6ab68657e2ee37104679b5834c2f063ac84762ddfe3487b4783a4e"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 291d151f)

  // RM9.630: parallel jambs on curved doorways (was 871f5362).
  ["examples/showcase/courtyard-home.arch", "7a6fe088979b7ffa4db85e475f76e9475ddb52bcfb6856142bc89c67a41db751"], // RM9.516: a default sill is marked `sill_default` (was b46ad65c). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 95c933bf).

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 8e2c61fb).
  // RM9.755. Start beside the car at the garage entrance. (was 22a812517056530efb6d644f42076c9527d9af82cfbc6e8d511debc01393c2fa)
  ["examples/showcase/drafting-sheets.arch", "b8f6e0fa945751422da79ccbf00bd56417d377866189fd86a62f19e17977c43e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0089e632). RM9.516: a default sill is marked `sill_default` (was 7a4a5c1b)

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was b918ca76).
    // RM9.755. Start beside the car at the garage entrance. (was 7720b8a347a8bfa49b2ed4327b32b5a741e64d4223f0a0b53a2077c23586921f)
    "10b51cc8f26e87097897e81f77c232d7a3e81b8b96967ea7da16ac3f974b5584", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23a9f5d6). RM9.516: a default sill is marked `sill_default` (was a73aa26f)
  ],

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 591d4cf0).
  // RM9.755. Start beside the car at the garage entrance. (was c09210f8f885fba37d709087748b1b0750ccd8e8932265eb4b7e84fc6bb28413)
  ["examples/showcase/drafting-sheets.dark.arch", "fce116fbc20fab9ad737880516b514abdcc47dacc477fe656580bfac1607435a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69194615). RM9.516: a default sill is marked `sill_default` (was 88f8c5a1)

  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was c733a1c7).
    // RM9.755. Start beside the car at the garage entrance. (was eb3f447a3096622054708885f2cc59710edf665c335705287ad1602e975ce717)
    "6bf865d203c1d24f0c03f90fd5e276cbb480ad718da0e8643aa36be2f110ca13", // RM9.621: the wall-thickness figures leave the floor for one line of words, and door tag D09 stands where it does with no figure (was 22dea6bb). RM9.516: a default sill is marked `sill_default` (was 8b41fb06)
  ],

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was df286a09).
  // RM9.755. Start beside the car at the garage entrance. (was 04570af1a10aab3bfe2d16b76e5242577deaccc4ef39a99b1b563e02ede6170d)
  ["examples/showcase/drafting-sheets.mono.arch", "ef61b0fdde7b40fc9ac84bba429f119dc00c09ff8f5a7e06fa52aade569c842f"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50490a87). RM9.516: a default sill is marked `sill_default` (was 0ac333d9)

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 7f6dfece).
    // RM9.755. Start beside the car at the garage entrance. (was 5a04c216ea68ed9a26ade57ae3d1b10495b71c9d5b25cff7d76bf051f058751a)
    "ff06afbb8f1ed6690897babb008bc8db3b52f3bfb43b004993b385304bf6aa9f", // RM9.621: the wall-thickness figures leave the floor for one line of words (was db2f26cf). RM9.516: a default sill is marked `sill_default` (was 37112b7f)
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 24998266).
    // RM9.755. Start beside the car at the garage entrance. (was 0987c2211f6b83962ea7fda0a5c4016036e9cb72409b716a23399813f2716be0)
    "f0bef87323b848fa44c1a39b79b8bf2831336ac88a03f6ef35edd7b8e47521dd", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 39c7f572). RM9.516: a default sill is marked `sill_default` (was 3ca008ff)
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 9ade66c7).
    // RM9.755. Start beside the car at the garage entrance. (was ba76b55a5b75b17606a7606d1c09a61d232cab0747361978b4d786f316a8cc88)
    "4753b4526261068a1e8b7eadedf1e53b3f2288f5bd4e98c0ef48aa21ee000568", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 029ecfb2). RM9.516: a default sill is marked `sill_default` (was 35442655)
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 1050f2c2).
    // RM9.755. Start beside the car at the garage entrance. (was 5a261a0ddd9b9faf2355a2d2fd171b283b0ac3cce30a7f5283bc82bc3f28cb2c)
    "73f7e6d700357000f3624d0f7bd5d616b35a6fb7a8a8d6f138e5029702280592", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 599bbc7c). RM9.516: a default sill is marked `sill_default` (was 2ff4a35e)
  ],

  ["examples/showcase/ferry-terminal.arch", "fe3a1983a9d56e81e3c7909a1b85da99e33a4c50738a91ef601f026c678b459b"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6a6f6edc). RM9.516: a default sill is marked `sill_default` (was 7aa41043)

  ["examples/showcase/first-room.arch", "4b388c40e9ba3cf0f459e294f7673fc8bbe108b6af9fef41a6e1bd2befe629b2"],

  ["examples/showcase/garden-cottage.arch", "4a51659672dafdc49b7328bd1fe5eaf911cc1bf9f961325ef8b1bb0791c15ecc"], // RM9.516: a default sill is marked `sill_default` (was 220eaad3)

  ["examples/showcase/garden-courtyard.arch", "14354da943065ca433dc31b351e2639b7d632deba6d1606de5af2464525b0de1"],

  ["examples/showcase/health-centre.arch", "827dc1dbee81e54204750d7768de131da0682975f25ef5a62c080774e7412203"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 87dd1c65). RM9.516: a default sill is marked `sill_default` (was 0493b342)

  ["examples/showcase/kit-of-parts.arch", "54291adad4b53663fd5c4a323b93f48ac4400b7521b4a1523700bb8891a8f31e"],

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 1c3048c1).
  // RM9.667: round deducted stamps once (was efe435c7).
  ["examples/showcase/kit-of-parts.inline.arch", "a19dbecb7101f741584f6750e9926c48898dddd7c46abd67e7f97f113a3f4823"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 60ce3577). RM9.516: a default sill is marked `sill_default` (was d9b8850a)

  ["examples/showcase/lib/bathrooms.arch", "05856f83a8f93873fd8e112087617444b130bdb8d1c4648aff5134000caec9ee"],

  ["examples/showcase/lib/furniture-sets.arch", "1256f68fe55ae6907786ffa379fe8081c719d17bea5322e0d2880d02fcc550e9"],

  ["examples/showcase/lib/kitchens.arch", "e151ccbbe1b53fad18d20cf67f787c7ea1d8e5d5581555cce800617a30b1a10b"],

  // RM9.630: parallel jambs on curved doorways (was fb7a8f7d).
  // RM9.667: round deducted stamps once (was 40a7b19f).
  ["examples/showcase/library-pavilion.arch", "2166c31a30d8a10dbc2f1f0cf0c32168261470b7c1cea0ad0635f62555950169"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59239215). RM9.516: a default sill is marked `sill_default` (was 06277223)

  ["examples/showcase/renovation.arch", "9e21738ef864e3e0a5305f79a87c755b7a8081d24dace2d30c010eb846ce1e33"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2df7495e). RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1c88ff29). RM9.516: a default sill is marked `sill_default` (was 9d1ababe)

  ["examples/showcase/riverside-house.arch", "12b7a314082521d4e962eb6147fa04fe183a8026b5c3610a0bad563d5abf0a7e"], // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 45c0cf1c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was f1fc41f4)

  ["examples/showcase/row-houses.arch", "27f3df555d1ddca91e161aea98584e988ed841b3e884d08b50462410fd0b5e7f"], // RM9.735: row-house fences over lawns (was adb14080). RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6caf14b6). RM9.516: a default sill is marked `sill_default` (was 50db4aeb). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 9206a924).

  ["examples/showcase/studio-office.arch", "736dc9fa6d5bccd64b67b21ed607d9ed3e12671b65e386ff7c57ef118146642a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was dc70e2df). RM9.516: a default sill is marked `sill_default` (was 213a1358)

  ["examples/studio.arch", "87d6a33e8c1778b23a4224d0b4c10758e184ffd6a37cce5bf7b9a9aeeee927e5"],

  // RM9.667: round deducted stamps once (was 01e4978e).
  ["examples/terrace-row.arch", "c3522415cdce4221d0f5e1ab8df6f4d6ea81d0cabaf11c9a1df4a1511c0848e3"], // RM1.5b: a printed negative half rounds away from zero (was a62dd144)

  ["examples/themed.arch", "6577551e2fdb51b091041e47576c32fffbdf9ccae3f98dae58e293fdb69effea"], // RM1.5b: a printed negative half rounds away from zero (was 0fcc4e60)

  ["examples/tiny-house.arch", "8ffc4a48465ea387d7c7a1afc38db8c611b14a8ba45a19b7006dc48fa3d16c0d"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 5b4357f6)
  ["examples/townhouse.arch", "4ef69391ce067e83f7e4a6359fcb7003907beeeee9e757cc200f7b00c1859716"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 367ae211)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 067ce5ff).
  ["examples/transit-hall.arch", "1773822c6df7f5f5846cdf84b137ea4d430d32bf800c3f7b1aac7446dd4c1bfb"],

  ["examples/turning-stair.arch", "7fff1e6108909b0c5112c64c85a6667bc5ebfcf4af052451796d2b9ee57d1529"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4595fd16). RM9.516: a default sill is marked `sill_default` (was 6df3d306)

  ["examples/two-bed.arch", "ef8e7ea323dc7e23e556ae46a45705dbeba60a429b0bf417c9b6239fbd9cd4b0"],

  ["examples/two-storey.arch", "941389c9b0c3823788bf1be71755bac8a9d569d1f336f9b4d0f07b6ba4e79c72"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c74458e3). RM9.516: a default sill is marked `sill_default` (was cd6bf49c)

  ["test/fixtures/axes-grid.arch", "077ddd411aaa92a75e460ce21cd4e78a9b1383ed071463edd87552138789823e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23acc16e)

  ["test/fixtures/chain30.arch", "d23fee28667dbe9751ac7d2a4c00012a68d62c2e0254df906bbf1277b8984cef"],

  [
    "test/fixtures/corner-window/corner-window.arch",
    "c2cd4b32ceaa44ed93b13d9c42c6335ab7412e80f09a591c20f2d9ae1255f044", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5ac896e0). RM9.516: a default sill is marked `sill_default` (was bc8fa037)
  ],

  // RM9.718 (was f8b2c12a). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/dense-bays.arch", "3b97e244ddebceb2f0a817829e716e4e7d76d552ded1880c08844ae38cf33d48"], // RM1.5b: a printed negative half rounds away from zero (was 1d13d546)

  // RM9.667: round deducted stamps once (was 073427f2).
  ["test/fixtures/dense-office.arch", "d40f3c89bd271e0f8deacdf87ea879d10fbf4e9348d215493b5daec04e97fa71"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d605e065)

  ["test/fixtures/diff-a.arch", "633a0f1075e149eeb35924d86e5e1a8b901df104ffbddb55f7a438252cd679f6"],

  ["test/fixtures/diff-b.arch", "09504002e135cb3b2c442b98bfe69ebbbad808187bedbf3c033412acde0a8214"],

  ["test/fixtures/diff-circ-a.arch", "5f421d16713a0e45aef328b4fcf3958c45ebdb844e412b967527b7b5163474b8"],

  ["test/fixtures/diff-circ-b.arch", "2beccd583a6a5d821091504c78016cca0a1e43beed222abb7a40f9ed54eaa8e4"],

  ["test/fixtures/gaps/gaps.arch", "93281daf468101bbb62e424fbe625a63dfbb28a3301ad0a5bf5dc6c7abf757ca"],

  ["test/fixtures/lock-before.arch", "55031a19ab4c592dfb28373b0300fcb9a100919d2bf3c571e9f278a1227e7ce2"],

  ["test/fixtures/lock-partition-moved.arch", "ed173c20e478f67ad9d1c1b55dc1de062f597e69d15f226057635946104b8454"],

  ["test/fixtures/lock-window-moved.arch", "291db6c1564f41c396a3ee72f19303a73ca27faabbb522104e8b93b326a34d44"],

  ["test/fixtures/off-path-bypass.arch", "930784f8135094f528e1cbdbba6ba4754639d42b86cfe2c5ee456e3a94e0dc95"], // RM9.551: lint hints name a change that was tried (was ef03db22). RM9.552: door hints offer only what fits (was 64ab5071).

  ["test/fixtures/roof-planes/entry-canopy.arch", "31dbeadf1842bbaf1b9eb82388f941967d23e05cb46eadf0adc31d2fa2cd89ee"],

  ["test/fixtures/roof-planes/gable-room.arch", "63c33f2bbbead519b338b3ad4c5f10e7fe3d4546988765ccc2d2961ff90ef7db"],

  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    "adff833bc6127776ea790696a3f83b8221ffb6c8c510d26b50aba057df67efac", // RM9.516: a default sill is marked `sill_default` (was c612a8de)
  ],

  ["test/fixtures/schedule-sheet.arch", "879976e7f7efbe5404d2456aca934172674fef4df1f92d7c74347865792b05ed"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 51e7435c)

  // RM9.718 (was a053b9b5). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/section/marks.arch", "aebd47af11553feaa14861eef41757b4f43177365d978d018bf3f709df8d160d"], // RM9.516: a default sill is marked `sill_default` (was 1c2b3448)

  ["test/fixtures/shared-grid/shared-grid.arch", "ecb2d730cff9a9b670ee26884be93e637fbba3eba582d19d12f929117e9a71d5"],

  ["test/fixtures/sheet-text/sheet-text.arch", "d774060058075095a39230d99d46cee47fec2b035f5b53d1dd0a943fc81a0ecc"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8ec603be). RM1.5b: a printed negative half rounds away from zero (was 8e7d6c92)

  // RM9.718 (was 6c6e6da3). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/slab-clear/levels.arch", "3ecccadee2fbebdf6fd65da018861813b453c7c7f1b9d04027d611ad6a7b2586"], // RM1.5b: a printed negative half rounds away from zero (was 9a322ece)

  // RM9.718 (was f70d244f). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/slab-clear/single.arch", "efca4d2ff44ccf209c9499e5e14b1c3785ce0848b0a8047f53642d46be6f10c4"],

  ["test/fixtures/star30.arch", "88fecbd9b21a3a62713bcf91a15cb736be1f28f259d2cd69efb81aa9167ab33d"],

  ["test/fixtures/storeys-eaves-overflow.arch", "59b20232ac823b5e52b1fdb7437b35df8c16dcac22b7ac8f523a68e088341ce9"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 56e36c71). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was fc0be8ba)

  ["test/fixtures/wall-closure/annex-garage.arch", "b9a594bca55374cc910ca27082ec5d386bda6ffdc2ace74f9354891b2ed3ad64"], // RM9.510: a free wall end stops on its last point (was 9906d40d). RM1.5b: a printed negative half rounds away from zero (was 34d69cad)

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

  ["test/fixtures/wall-closure/not-parapet.arch", "5aca05c7852974cd9038f9058049e8d1453307b675f6794a14a1bc887cee44f6"], // RM9.510: a free wall end stops on its last point (was 427c8c8c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was ff7b4a37)

  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "e5555ea414a152efc5c63815ad9965dd49127728dbbc2a749aeeec5c0c56c247", // RM9.510: a free wall end stops on its last point (was 6fdaf224). RM1.5b: a printed negative half rounds away from zero (was 2e0d7264)
  ],

  ["test/fixtures/wall-closure/open-ring.arch", "175c37a94f6572e0ec595f804f0342c56c8761eaa14074e9ddef2fa32e930e58"], // RM9.510: a free wall end stops on its last point (was fc40b1fc).

  ["test/fixtures/window-kinds/window-kinds.arch", "889385bf32b989d6c689cc013e03c936ffa0632c84a27ec0e75f72b760dab620"], // RM9.516: a default sill is marked `sill_default` (was 1fe86358)

  ["test/fixtures/zones-levels.arch", "5965da4d4b0477608a3ef88a7d445f67d336038f520c240da90181046a7a5c97"],

  ["test/fixtures/zones-wings.arch", "e4c1fdaf43adac40909cc5c42dc654542d4f48ac591ff4f035165457c2549330"],

  // RM9.667: round deducted stamps once (was 3c6ec179).
  ["test/stair-facts-fixtures/haus_winders.arch", "6c17a5af10793743c31b713214695c59143e5344bae1f84e1b97829676dfab80"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6c8bba84). RM9.516: a default sill is marked `sill_default` (was 71eaf509)

  ["inline:load-bearing-words-as-names", "6ce68c5d54d952af9c63bc0a338ebcdc652fc6fa72734594ab86eb6816ef7bbb"],

  ["inline:load-bearing-other-head-clauses", "a3b1216ab4f272a034927d0b007c0314a2b7f356b24df4ee2e20769a42c2c0ca"], // RM9.510: a free wall end stops on its last point (was 5d701974). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was c067d0b8)

  // RM9.718 (was 97f11e08). W_HABITABLE_NO_WINDOW hint only.
  ["inline:load-bearing-remodel-legend-all", "1829757c61eee6449992404fac2509007a43da5e5ba3a17b0990c73b2d107c90"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was a5c432a4). RM9.551: lint hints name a change that was tried (was b613c966)

  ["inline:load-bearing-pairwise-and-derived", "b9457f489cf975ab8472c28fe337c1e2587e8012afe92985597f8c55910b51fa"],

  ["inline:load-bearing-mirrored-component-levels", "7026dc5aed499a23dee0a702e01d866cf79277abce32bee548363a550383bc1b"], // RM9.510: a free wall end stops on its last point, and the Scene marks one that keeps its cap (was c12d88f1). RM1.5b: a printed negative half rounds away from zero (was 5233b127)
];

suite("`wall … load_bearing`: the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the word existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheWord(src!)).toBe(false);
      const current = WRITER_DXF.get(row);
      const pages: string[] = [];
      const api: LoadBearingLawApi = {
        ...API,
        toDxf(scene, options) {
          if (!current) return toDxf(scene, options);
          pages.push(toDxf(scene, options));
          return beforeWindowCovers(scene, (copy) => toDxf(copy, options));
        },
      };
      expect(loadBearingLawDigest(api, src!)).toBe(digest);
      if (current) expect(sha256(pages.join("\n\u0000\n"))).toBe(current);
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
