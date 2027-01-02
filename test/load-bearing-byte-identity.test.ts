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
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a07fa48).
  ["examples/accessible.arch", "3960ef8e185128d86f4df62a69bb30f3f15065bacdf6aaa7b339217059afd4e5"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 2d2c232b).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 104295d8).
  ["examples/aquarium.arch", "3e3b6bd35a876b41b0c5002484c77a3bf48ba1b4a3ca5d51e2e48d60d6c2dfed"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 87db96c9).
  ["examples/attached.arch", "9be802b1691be2b18c8b2f4650d6a83ec1e16ce0d241c1636972033b9cec0fce"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2b7eff83).
  ["examples/bungalow.arch", "50d000d51bd824122caef456c2f9f7092e8db45227a0b8c598dc488d871450ba"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef7b5829).
  ["examples/classroom-block.arch", "fb1e77fd9ca91916f43ee11dc081444ad80080393c4df7c85b3232d620f2bb0d"],

  // RM9.667: round deducted stamps once (was fe270107).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 00488f00).
  ["examples/clinic.arch", "7f9ab1dfe8893e0fc260459c892eabd819014dfc3d35d02abf308cae65019bcf"], // RM9.949 (was 0048b522)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3567b9f4).
  ["examples/corner-cafe.arch", "a843b862165bd4f97de76b4e113cb8acc879ebe24823e91b37571da4f6168138"],

  // RM9.641 DXF with RM9.347 the moved bedroom window (was ace09f30).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 99697b65).
  ["examples/courtyard-family.arch", "9fac4dfa1365c6518d68376a056549d11a332220d0921b1794987b19547adafe"], // RM9.949 (was 7de9a26e)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f930237e).
  ["examples/courtyard-house.arch", "3adea0c6d6ed157e53e27ff67532ca3d39fd9ff0bd1ee744d9e2b8beada0454a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9875c7fc).
  ["examples/furnished-flat.arch", "646ee15372a5fcc55bfc2fb48363bd9cee28dc17d8de3cbf19f4e90d0873dace"],

  // RM9.667: round deducted stamps once (was 0c9ab0a8).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 28a3c5a6).
  ["examples/gallery-l.arch", "12fa7e77ce45138f4f0997702b871d0dd8f824b12628ad48de187f29f3802494"],

  // RM9.667: round deducted stamps once (was 46341583).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7edd3134).
  ["examples/garden-house.arch", "b83b4b25dd98b6747b6f7a6424182d78e3f9be8e7e7d9dcbafbed07b6472f524"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c33a8483).
  ["examples/garden-loft.arch", "373e738fe789c2b632c4f218671089438b351b583b3a77a7ad31daa5fc5bb41c"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 2ed63973).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6c674bd3).
  // RM9.1103: this example's sliding door writes `slide right` (was a67a5af3).
  ["examples/hexagon-pavilion.arch", "250b59e0fe73aa51c1a12f969e47f7984eb4aef6062a77214c8597ab2e274e35"], // RM9.949 (was 103fd16b)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 882eab9e).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was ae242f63).
  ["examples/hillside-villa.arch", "27e51c6f8e50f5f2384704d788eb715fe438a552761fb12b0036469255fa89ce"],

  // RM9.641 DXF with RM9.347 the moved bedroom window (was 0ba889ec).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e8033363).
  ["examples/knob-flat.arch", "a8614436cd526fc3fa423de95bfe831aa5a3c93e1858567b61ef0ad9a0dccb6e"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a96ac40e).
  ["examples/laneway-house.arch", "e2da2e1f78479a060c45fd88ef07e32a4b03c64771ca617dfcbdb2cea591426b"],

  // RM9.641: live automatic wall thickness (was cce24d5d) — DXF
  // RM9.641 DXF with RM9.630 parallel jambs (was 489b634f).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2adaef0b).
  ["examples/library.arch", "eacc927d211ebb6d26dd0cc58d7592da96a0e21a1282de98735ca7d209a54ba7"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4f9c63d9).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 72bbf7c5).
  ["examples/materials.arch", "e6572d088bfe4675108dbcf73e0d829d2946c9f447deef594d1b3c0f4495639d"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7a6173b4).
  ["examples/museum-wing.arch", "457196455361f6b4f2b5db900e9cecff993ce3aae6d87298b179f3bbcb6fed0a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 018f4f8b).
  ["examples/museum.arch", "4de64f41eeb768e9f50c8e12cb1a623fedeb399fd4d9bd37146d5c71f65441a0"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9001616f).
  ["examples/one-room.arch", "267db325e16e76f5d6c8355399d923051e64aa341b43b94a5712ab9135016596"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 61856ff1).
  ["examples/parametric.arch", "6ac62077b64887b5f6bca547db9a81b9e5b14933d8b66ae2d34fb103a8454aa3"],

  // RM9.667: round deducted stamps once (was e317e576).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7050fa72).
  ["examples/practice-office.arch", "4a8da35862f2fe9684187262214e642b5f4b2e0b493d2285279401af572f4ce5"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f8cfc4ca).
  ["examples/relational.arch", "bb6d545496e5eeff3c1b3f9cc45b7a9fe4f28fb2cc38de13f0df4cbbe208a8b4"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef8c2db2).
  ["examples/remodel.arch", "3e39c69cf9875221f4ed603fb8f01fd83437dfe8247160dbbd456bad3aac811d"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b5e2e203).
  ["examples/sheet-notes.arch", "2d0e631054ef1c126ec130454cef64f117d8aa39c2d450ab417dbc29d818aed3"], // RM9.949 (was c7614654)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7b8c0e6c).
  ["examples/showcase/cafe-bakery.arch", "da2922a0b29f0c12b5f5f36c0245e1e337c3fe745955983e6d52b6ca825ddc7b"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was adc17e46).
  ["examples/showcase/city-apartment.arch", "22c5042e6975e19f2fc31f7cd754396f59aba3a1f58f9347b1d552df832a061a"], // RM9.949 (was 19e42231)

  // RM9.641 DXF with RM9.630 parallel jambs (was 666559db).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 118161d2).
  ["examples/showcase/courtyard-home.arch", "5ad051ab579dcb7cf24138170556b37c20fe16d0f4e43e536bef720d7ab47cd1"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d35be475).
  ["examples/showcase/drafting-sheets.arch", "b72aaf24a4993c4f43c13684f5d27f329ccb5bcbfa1d790c1aa14d39d66c0fd5"],

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d35be475).
    "b72aaf24a4993c4f43c13684f5d27f329ccb5bcbfa1d790c1aa14d39d66c0fd5",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d35be475).
  ["examples/showcase/drafting-sheets.dark.arch", "b72aaf24a4993c4f43c13684f5d27f329ccb5bcbfa1d790c1aa14d39d66c0fd5"],

  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was ba874006).
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d9ab66b6).
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 69cc9795).
    "2ac26464bb43a9cf97b926205be749138e3f0391e4b3cdfe68d542e804991086",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d35be475).
  ["examples/showcase/drafting-sheets.mono.arch", "b72aaf24a4993c4f43c13684f5d27f329ccb5bcbfa1d790c1aa14d39d66c0fd5"],

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 15545967).
    "6b14f2435251cef51b1bc101f74a4246b12172ac4a9739b8e4ec791c309bb588",
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 258cc7f8).
    "b2fa7013da15ec71c4d3b5d51d8ddf44707cdaf82511dc759cf5f6e5ea796480",
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d35be475).
    "b72aaf24a4993c4f43c13684f5d27f329ccb5bcbfa1d790c1aa14d39d66c0fd5",
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a4049377).
    "082a2998f99d5210186b2e3faea708c1c71e040f7f7c0cf49b07bade8db76f72",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 92599ea8).
  ["examples/showcase/ferry-terminal.arch", "097796c2b20f980e7bd2765e757e15ba543d7320097dc756776aa858faa1937f"],

  // RM9.641: live automatic wall thickness (was 0316cb91) — DXF
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 39209989).
  ["examples/showcase/first-room.arch", "6133f7e144a7c96c192d88c7780394ba7c79a286ab4e3b0b4b40f69a3f45261a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c4a547c9).
  // RM9.1103: this example's sliding door writes `slide right` (was 2ecfa2e6).
  ["examples/showcase/garden-cottage.arch", "95194a03cd99725445cad0c69468f130598f73334c0c5c43d9e537bf7a7ea66c"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b12eecab).
  ["examples/showcase/garden-courtyard.arch", "286374a6ac118a665bc7028fb922409f82515133803bdbedabd7c861dea8f4cf"], // RM9.949 (was 135430c0)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 56442378).
  ["examples/showcase/health-centre.arch", "23dc2f7f56405a809deda7e9d5d20d4df27aac539485d876fc6bd5b3501b4915"], // RM9.949 (was 19f6c4ae)

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 5c6af316).
  // RM9.667: round deducted stamps once (was 7088f5ff).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 0d2f51df).
  ["examples/showcase/kit-of-parts.inline.arch", "161c2a6c975cd35e2e5b5ce769c9a9ef75d827b20944c2365cddfa8853da51db"],

  // RM9.641 DXF with RM9.630 parallel jambs (was 6d267b84).
  // RM9.667: round deducted stamps once (was 6d47aed0).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 376bf0c8).
  ["examples/showcase/library-pavilion.arch", "0cfe13baf9fbea9af11005e36250553472b2a42a60947192ae8610fa35588b14"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 03f349c2).
  ["examples/showcase/renovation.arch", "06491ca1b98f6d5eeadc82c0c6d5ba9bc056d358aac51828e4f846077fa915eb"], // RM9.949 (was 22550de1)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was dff507c9).
  ["examples/showcase/riverside-house.arch", "5924887a57a1fc0812947fd3c825a5632467b24f8235a5a82dc7c695a609eb26"], // RM9.949 (was 0458e0c9)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f1a30234).
  ["examples/showcase/row-houses.arch", "0b6505b4465a6de0a516d863afdfd1697ba2c64a5d90ad66caf280497318e3aa"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f89bf464).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 2221052c).
  ["examples/showcase/studio-office.arch", "848c905d689a4701304bb07892b84e4e2de4b2b4c2348696fde2f39d80c9078b"], // RM9.949 (was fb818fb7)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79603849).
  ["examples/studio.arch", "fc3f85ad30695b4c5d8b3c6b5b1e68e3e283fbba0b578841531fcc64d52d9561"],

  // RM9.667: round deducted stamps once (was 9786749a).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f7acbc26).
  ["examples/terrace-row.arch", "2274b690049930290dfbb8d9364cdc07510874c817b27f4e2721c9db28a3765f"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e450ff50).
  ["examples/themed.arch", "d4ad4c20a4941731155d065a4b98b16046696985db6a16986e2af2661e7e8338"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 26a3b005).
  ["examples/tiny-house.arch", "1d7ddc5ef23ffde23358eb22898af9fad3fe617c8dbab6264ad309bd8dd69e1b"],

  // RM9.641: live automatic wall thickness (was 889ac50a) — DXF
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e94c661b).
  ["examples/townhouse.arch", "d6d47e252772dedc73718bbd3880b5c7879eee12e498b33df03053136c717599"], // RM9.949 (was 74466863)

  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was d4619c11).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b1509d85).
  ["examples/transit-hall.arch", "df809bea9c133965be44e636bff6edd0686072ab0322fbac78b9452ae7523d65"],

  // RM9.641: live automatic wall thickness (was e60cdf2c) — DXF
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c80bf8a1).
  ["examples/turning-stair.arch", "45d8b7c141b8ea6062de035ce289701a425951a8f285b765de19102da2122f08"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 0c73e448).
  ["examples/two-bed.arch", "1c2c0aaf88da3e134c6b8d8ac2faabbe095db0b4a2357f444e14130e5dcc5c87"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8154f108).
  ["examples/two-storey.arch", "f368ff7cc535a4dfcc606f64155355e0b5e9a06246f0183bf24da17fc1dacf83"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6f07ee9b).
  ["test/fixtures/axes-grid.arch", "e3c6012852b1eb1bee2fca10b6c784e3836cc1f554970631accc3d1a1d76a71f"],

  [
    "test/fixtures/corner-window/corner-window.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 540480f5).
    "9a5620aebb65d8902733140222a64f5087aab6f24d38fdcee72eac7e42172199",
  ],

  // RM9.667: round deducted stamps once (was a31bca25).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9af60898).
  ["test/fixtures/dense-office.arch", "454bd85ea9c7e4dd1217c1a88fff27eab2d596e3b9baf4b6d9e958430284f7d0"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fb4390c7).
  ["test/fixtures/diff-a.arch", "406bb69b5e3584c269eeb0c612a003cc06a339ec721aef33b47a0d003b6c8c1e"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fa5c0d40).
  ["test/fixtures/diff-b.arch", "36b7d3db32a785eb7fcd6f27cfec41b14f2ae7bf44335afac331a197f2e3eecc"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 171838c0).
  ["test/fixtures/diff-circ-a.arch", "8de9206e322c3ac22720bc779fc5625fa1391d8b2329940b3f5575807f83267e"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was cf71057c).
  ["test/fixtures/diff-circ-b.arch", "9f86714ea36343aade586cb14ac7f3928e2025114a2a9cacc38ce2d8cb937d7d"],

  ["test/fixtures/gaps/gaps.arch", "5367cbe718681d12651ab9f07977e97992f642d11711dea0241b72894029c3df"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d371c7eb).
  ["test/fixtures/lock-before.arch", "0b4bd46a81b9382fd38cf93b222bac38e59449785b6e40c3d68bf277f380b2c3"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 764099e8).
  ["test/fixtures/lock-partition-moved.arch", "7f18081d4a659b6cc167a04881e2e540cfe3c2fb19fe27488ce541286315dab1"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was abfb426b).
  ["test/fixtures/lock-window-moved.arch", "7e0eb787e29f0b4b5f68fa1f6c8495683a3eae8c23bf17282397279aabdc53f4"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 54c0bef5).
  ["test/fixtures/roof-planes/entry-canopy.arch", "a36e6863367a855465d948919cabcd853e4bd7df909d98cd952b9988d2958e6f"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 356697a7).
  ["test/fixtures/roof-planes/gable-room.arch", "b6d34ec31242a25d8cd0c7c187e0f60085eb38db4da61c8d883fbfb773b9a604"],

  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d5a57490).
    "127442b501a37c4f1e80df34dacdbac63366601430d192f60a9b628764a49b9b",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 70f6d320).
  ["test/fixtures/schedule-sheet.arch", "3250543c8f5f4688c17f62bc5b6a59acb609e1ddc0ddcc85193b8eaee88c31c7"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8c545ccc).
  ["test/fixtures/section/marks.arch", "8417f82f80ccbec8ebd74f846d78cb1691444b275c10967c44befa9a6d6dd8c5"],

  // RM9.641: live automatic wall thickness (was 77a5310a) — DXF
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 322794f1).
  ["test/fixtures/sheet-text/sheet-text.arch", "ba675938b9f7ccb6aeeae8034c9142af3d3a82c2189b5e6ca52250c21845a085"],

  // RM9.641: live automatic wall thickness (was 419fe9a5) — DXF
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7b6020be).
  ["test/fixtures/storeys-eaves-overflow.arch", "a50e1395bdfcad7ff731a95187a78b22456852999dc66fef688f82e89b797260"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 09f58922).
  // RM9.1071: the note on room areas is moved off the garage door, and no other byte (was 772d006d).
  ["test/fixtures/wall-closure/annex-garage.arch", "52bec8d7b781ccf08760f2cdaf139492e19a90c4f021845a51dff0b820b43d3d"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 0877e2e3).
  ["test/fixtures/wall-closure/annex-porch.arch", "7d3ece3ffbb22f92df68aa07f0ca4303eb24d136b4be330fcc4357f40e68ada4"],

  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 97690709).
    "75fe18270223b87ddc2ef4d309c5e77e09e73f1aa3c911c49c3dadcef1f47e08",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1d76e69d).
  ["test/fixtures/wall-closure/not-fence.arch", "cb42512f831ceb6ece93557c2db5299940b1d34d6ded752a9dd1782352d5d4e8"],

  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c0007ffd).
    "2dcc10bd2b7792adf8be9678ac3c8da02a73764878da5b3687b318fa3c21d7fc",
  ],

  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was cf79408a).
    "d728f9620f99bd4316dfb2c15617555f1b7cb8ce04e6d350850eb543e3e6e55a",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 73e69413).
  ["test/fixtures/wall-closure/not-parapet.arch", "33e13dd13a73a6feb1f5c38bd9f528f69bfabe545ac8c450149664d70435e5bb"],

  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 217388f5).
    "91e8ed34c10599e3a1caa21cd21f2e3107f01664c544a8ee2d480781910467e2",
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c872ae73).
  ["test/fixtures/wall-closure/open-ring.arch", "9f31493d94718a4ee9fdc1e1e13f2802a4fa06e8290823946f789bfbd9152865"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c5731d99).
  ["test/fixtures/window-kinds/window-kinds.arch", "c3b1facbed8d5b7198fb6d2f9d53cb4100acfb0fe9a5f6be4b21767cba296562"],

  // RM9.667: round deducted stamps once (was c1b06f20).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 237a5f4f).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 3e8afede).
  ["test/stair-facts-fixtures/haus_winders.arch", "bf8ff985eafc98e24b5208afca2625d1f47b9801c37b9b4679f59351d02868ae"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e0ce24dd).
  ["inline:load-bearing-other-head-clauses", "f870728439e53b5589a37687fba3218ed4f351aaa75c3eeb2b7ab6d49b2e9ce5"],
]);

/** Measured at `192bbca6c` (see the header). */
const BASELINE: [string, string][] = [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e7a38f24).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3231c70c).
  ["examples/accessible.arch", "fc2f8e8a43e2e6c29fed60e3b3ed3913308019d9c7d66f7a46afb983d71924dd"],

  // RM9.630: parallel jambs on curved doorways (was 2fb68fd6).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8c1d60fc).
  ["examples/aquarium.arch", "afe50aec0d8fcc884745135eb1633173aef7299f24b0b9e0b692afcdbf7945e7"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2ad1bf70)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 80e74373).
  ["examples/attached.arch", "68afcd9881efc8c969aed8b7ceacc5b15396988b61e1ac140b3f3a2fa8a6f3c3"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79d8bafa).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was be591b66).
  ["examples/bungalow.arch", "1fb35f3ed83a29adf0693b4b2690153cab04379a8a833c0016afb3cae9ea675f"], // RM9.949 (was be591b66); RM9.621: the wall-thickness figures leave the floor for one line of words (was decdffcb)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 58c939a2).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 314f8510).
  ["examples/classroom-block.arch", "4c30766b13ecaf8284f42d195056b1f2ae3cf71271af7fd6326dcb4621ba855e"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 344493fb). RM9.510: a free wall end stops on its last point (was f457e50a). RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was cd519559)

  // RM9.667: round deducted stamps once (was 28cd4ade).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a89c2939).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 323f73ef).
  ["examples/clinic.arch", "e420d59086da6b1f8237f52ad177e26bdff8e49a269b94d1a220b2557b26e4c4"], // RM9.949 (was 323f73ef); RM9.621: the wall-thickness figures leave the floor for one line of words (was 24aa1e56)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f92e5790).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8909f786).
  ["examples/corner-cafe.arch", "3cf9c6a27957ebb267f35304239d5462f05061b0a182db9f8801bdf63368b7cb"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was b4a0a0bb)

  // RM9.347: courtyard-family bedroom window moved along the wall (was 9a369def).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 02277f89).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 6251fab0).
  ["examples/courtyard-family.arch", "75243fadec2b68a83489bd5fdfe6b7bde9e2482b804843b83f13f5bc4273a230"], // RM9.949 (was 6251fab0); RM9.613: a door onto a walled-in court is no entrance (was 9e5c2e80)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 915c4fda).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3da3f96a).
  ["examples/courtyard-house.arch", "b15c68e9a829c2f010772336d2a8d36e61e56d95fc3a0381f271161c5a3b580e"], // RM9.949 (was 3da3f96a); RM9.621: the wall-thickness figures leave the floor for one line of words (was 8f4d344a)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b3c41458).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 08bf560f).
  ["examples/furnished-flat.arch", "0f5e71f2f9d67f47f3490bcd110c14690d0da9b7bbb5c5735f59b341c731c4ef"],

  // RM9.667: round deducted stamps once (was bcdf9cd8).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c4a63870).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 47252d63).
  ["examples/gallery-l.arch", "d495f320769455246383150fe6286c63a4841dd6b78aea71b1d0c113844e5942"], // RM9.820: overall size rounded to 0.01 mm (was 47252d63). RM9.621: the wall-thickness figures leave the floor for one line of words (was aa844599)

  // RM9.667: round deducted stamps once (was 5948c564).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was eaaec182).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 54155329).
  ["examples/garden-house.arch", "1a64c248da8c46be36f523180daa31163ab99a1891c770d380aef45bbec016b9"], // RM9.949 (was 54155329); RM9.735: pool fence over lawn (was a62791c5). RM1.5b: a printed negative half rounds away from zero (was 4f274d93)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 87be3e2c).
  ["examples/garden-loft.arch", "fff39369add577d92f11003b094a7748f440fc2a958910e351fed9789ada76a5"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 19dbd5f0)

  // RM9.630: parallel jambs on curved doorways (was c3d47284).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 245ea89e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 061a1c19).
  // RM9.1103: this example's sliding door writes `slide right` (was fda4d3a6).
  ["examples/hexagon-pavilion.arch", "c6c28c1076e9ecf1114153ef8b7b493caa00de106dbc19faf79a783185df2568"], // RM9.949 (was 061a1c19); RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 2906b26d). RM9.510: a free wall end stops on its last point (was 55678959).

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b00f94c8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5be35231).
  // RM9.936 (RM-D487, was 5be35231): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.949 (was 58a66527): a sliding door is read by its one moving panel, or the example door changed.
  // RM9.820 (was 58a66527): overall size rounded to 0.01 mm.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 0e7e0bf8).
  // RM9.1069: the opening over a stair is drawn over it (was 321709ec).
  // RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was 888c052a).
  ["examples/hillside-villa.arch", "db0f2678132b746a23721cd6457903d684f64678b26f004443407754f908d1c9"], // RM9.1013: a `sofa_l` is checked by the L it draws (was fc470eae). RM9.621: the wall-thickness figures leave the floor for one line of words (was 96124579)

  ["examples/imports.arch", "606a46ebbf5997dbedf7745a2961556348755e6c6154d2f192d83e8b0cdf9fdb"],

  // RM9.347: knob-flat bedroom window moved to the right wall (was dd2049d0).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 85826f65).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was cb3c1b90).
  ["examples/knob-flat.arch", "7541c746d14728a27ceec4822d111f5342f7e6624c716897f69869fe16dff4ae"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 6067e76c)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 250d412a).
  ["examples/laneway-house.arch", "f0782cc351fb5a06d5901a165642718875e1775cf02496a2907206d5f2e47b40"], // RM9.949 (was 900880d1); RM9.621: the wall-thickness figures leave the floor for one line of words (was ee2ecc1c). RM1.5b: a printed negative half rounds away from zero (was ddfbcd18)

  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   lib/doors.arch  0c4f4d715db8324c7c4ff39c02f6a1a63502d1df275491cf16940aec24d577a3
  //   lib/fixtures.arch  3b769ae12daeb64e22a53f5bfa1d4fb54f2ea27027be94f45a6a0d1925ee0802
  //   lib/furniture.arch  6aafcd726095ba99cf2fbad59e5c2d00134dfe88d24a1dba72aad7a369eef6b5
  ["examples/lib/doors.arch", "9e57c747048d009299a4febd815da83e26aeae9f145ef333df2c6876e4b8d4e6"],

  ["examples/lib/fixtures.arch", "c214b54b77ba913fcd4fc5adf4ec713dabacb3f08a95e888bac87241cdfdbb5a"],

  ["examples/lib/furniture.arch", "252dbfed395bfef4acd9909912e3f64609da53b9cca1e122695ade2c521f02d7"],

  // RM9.630: parallel jambs on curved doorways (was 9565a275).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f8f15fe0).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 1b7c4a39).
  ["examples/library.arch", "cf8d5053a226a55f1f898a8b80f7afb773fc867be20484b3990e26ef7699babb"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8065ddde)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 40000fd0).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 3b03f933).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b0ee330b).
  ["examples/materials.arch", "a68d5504092198d1742bd572d69b7465ae6397e761096ab840f751bf00d8f324"], // RM9.949 (was b0ee330b); RM9.621: the wall-thickness figures leave the floor for one line of words (was 1f8b3a84)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 736c56d1).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a6d11b9b).
  ["examples/museum-wing.arch", "dcde5e622c04ca13dca061dfa33447501a8c655584412bd9b5a8e41763791d7a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was fd6b9dcf)

  // RM9.637b (was 1c231988). No import world supplies the wing walls. The hall ends cannot host the 1800 mm doors.
  ["examples/museum-wings.arch", "6acaf1842debe85c10d69f8c3f813cb4b862ec6b5eea5bd5043dae2e41c1681b"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a9e52768).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f8be3d31).
  ["examples/museum.arch", "6f64205158c6865b25a6e88a968b953cabb74c5cb48eaf787b79ea5d42d0349a"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 2321118e)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ff0aae1a).
  ["examples/one-room.arch", "b1ea2a303208d66275fff6ebebd80422e72fed790e7541a38309d16582e552af"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 15f78ae8).
  ["examples/parametric.arch", "931756798dea25c7f3a64ea36bb02f9ce45f69ebe4e90cd66d5e94a0f15c9f80"],

  // RM9.667: round deducted stamps once (was 8c835e5a).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3f326a06).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 84c0cfe4).
  ["examples/practice-office.arch", "ac7a355823fdf76626c77640c24e36c4e7345efa2f7f5220dce882226db0291c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4f834467)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 941f05ce).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ea451ffe).
  ["examples/relational.arch", "779c2c77c5074c33b10944139a032ee2c3b5f605cf7ece7c170ee947e9eb25e6"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5f666e42).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b7b5dda6).
  ["examples/remodel.arch", "3b8bf28ae21ed61b732a332e880a65ce1fe5254db041eb97af96ddc3862a05e6"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was f8d5d277).

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 79c16050).
  ["examples/sheet-notes.arch", "5c4ec7c1ce8b50fd701052a3cfb482f23ea8977a151559aa01c7b5d3d2329772"], // RM9.949 (was 317e96ca); RM9.621: the wall-thickness figures leave the floor for one line of words (was 5486a969)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7b9bb02f).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e3b383ce).
  ["examples/showcase/cafe-bakery.arch", "0708c9d66f252aa84817c4a6535572ca4cd10b744f685c79d3c316d707d1b0c5"], // RM9.516: a default sill is marked `sill_default` (was 15b7e1b5)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 279b10fc).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9e065042).
  ["examples/showcase/city-apartment.arch", "f467b41d892a41e0428521c2ee5e5ae7ed52a82156d9753e432e038bbbbba0c4"], // RM9.949 (was 9e065042); RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 291d151f)

  // RM9.630: parallel jambs on curved doorways (was 871f5362).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7a6fe088).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 993c070b).
  ["examples/showcase/courtyard-home.arch", "011a1db0e07823769752fe6489bab3cb09faa99fd801fb66f8015bd512b47518"], // RM9.820: overall size rounded to 0.01 mm (was 993c070b). RM9.516: a default sill is marked `sill_default` (was b46ad65c). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 95c933bf).

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 8e2c61fb).
  // RM9.755. Start beside the car at the garage entrance. (was 22a812517056530efb6d644f42076c9527d9af82cfbc6e8d511debc01393c2fa)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b8f6e0fa).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was db127bb5).
  ["examples/showcase/drafting-sheets.arch", "710b0f503b4b10d26c6933ae04987639dbba4aafd69f9b28bfdcc6042b44700d"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0089e632). RM9.516: a default sill is marked `sill_default` (was 7a4a5c1b)

  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was b918ca76).
    // RM9.755. Start beside the car at the garage entrance. (was 7720b8a347a8bfa49b2ed4327b32b5a741e64d4223f0a0b53a2077c23586921f)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 10b51cc8).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 90b64a09).
    "61b46ec07d1d339c8b46c2a7d077e085576cb6eee8a56d011b6ffdf7464a8c5f", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23a9f5d6). RM9.516: a default sill is marked `sill_default` (was a73aa26f)
  ],

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 591d4cf0).
  // RM9.755. Start beside the car at the garage entrance. (was c09210f8f885fba37d709087748b1b0750ccd8e8932265eb4b7e84fc6bb28413)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fce116fb).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2455b540).
  ["examples/showcase/drafting-sheets.dark.arch", "47e75db392e98c6ed91cfa2cf862fe63a024a2191bb91e6c2887ad2df55bc41d"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 69194615). RM9.516: a default sill is marked `sill_default` (was 88f8c5a1)

  [
    "examples/showcase/drafting-sheets.materials.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was c733a1c7).
    // RM9.755. Start beside the car at the garage entrance. (was eb3f447a3096622054708885f2cc59710edf665c335705287ad1602e975ce717)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6bf865d2).
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was d065a4e3).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was d065a4e3).
    "8362fb69f6a0b76f5051d4a47217160b95a1b246d9de7d1091e9817afd64ffdc", // RM9.621: the wall-thickness figures leave the floor for one line of words, and door tag D09 stands where it does with no figure (was 22dea6bb). RM9.516: a default sill is marked `sill_default` (was 8b41fb06)
  ],

  // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was df286a09).
  // RM9.755. Start beside the car at the garage entrance. (was 04570af1a10aab3bfe2d16b76e5242577deaccc4ef39a99b1b563e02ede6170d)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef61b0fd).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 979d7613).
  ["examples/showcase/drafting-sheets.mono.arch", "3a7df3753f0d5e459f478cdd3f069bc6bf086327536a93b9cc0b195c38b0dd67"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 50490a87). RM9.516: a default sill is marked `sill_default` (was 0ac333d9)

  [
    "examples/showcase/drafting-sheets.presentation.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 7f6dfece).
    // RM9.755. Start beside the car at the garage entrance. (was 5a04c216ea68ed9a26ade57ae3d1b10495b71c9d5b25cff7d76bf051f058751a)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ff06afbb).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 892dcd4f).
    "1e3840f205ad59efaadb9c04990da0ba40c9c02ee813d953a5024fb121027cef", // RM9.621: the wall-thickness figures leave the floor for one line of words (was db2f26cf). RM9.516: a default sill is marked `sill_default` (was 37112b7f)
  ],

  [
    "examples/showcase/drafting-sheets.rendered.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 24998266).
    // RM9.755. Start beside the car at the garage entrance. (was 0987c2211f6b83962ea7fda0a5c4016036e9cb72409b716a23399813f2716be0)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was f0bef873).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0dc76756).
    "5d0355e8dc8f12cc5a2f4d1725ad580b4e4a406e397fd40f0d3fc1a54ef723de", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 39c7f572). RM9.516: a default sill is marked `sill_default` (was 3ca008ff)
  ],

  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 9ade66c7).
    // RM9.755. Start beside the car at the garage entrance. (was ba76b55a5b75b17606a7606d1c09a61d232cab0747361978b4d786f316a8cc88)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4753b452).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was dc487b06).
    "41b6bc4aa433384de517df3536cd4d92d8a3431f0e0954d6ea96af6e942d9ec0", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 029ecfb2). RM9.516: a default sill is marked `sill_default` (was 35442655)
  ],

  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    // RM9.651: 17.955 m² of terrace rounds to 17.96 and adds 0.01 to the outdoor total (was 1050f2c2).
    // RM9.755. Start beside the car at the garage entrance. (was 5a261a0ddd9b9faf2355a2d2fd171b283b0ac3cce30a7f5283bc82bc3f28cb2c)
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 73f7e6d7).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 0d8fe178).
    "04c14c3827e20bda88ef44579b3b998dc877bb749361e8d11d35d97a70ee287d", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 599bbc7c). RM9.516: a default sill is marked `sill_default` (was 2ff4a35e)
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was fe3a1983).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was bab3579b).
  ["examples/showcase/ferry-terminal.arch", "d402ea0183f26bf190aacbe9b1d8b4ed4a77132de892067ebacd11df8784326a"], // RM9.949 (was bab3579b); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6a6f6edc). RM9.516: a default sill is marked `sill_default` (was 7aa41043)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4b388c40).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4bbe7e11).
  ["examples/showcase/first-room.arch", "8a626fa9ef16eaae4787211eb8bf74bc661ccfe9dcb9643517caf2a4aedf1e5d"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4a516596).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 70278c2f).
  // RM9.1103: this example's sliding door writes `slide right` (was 8c112c66).
  ["examples/showcase/garden-cottage.arch", "2abfa2c7d769356168ffc96406cbe39f9046e8660512317db5300f5ef8c28205"], // RM9.516: a default sill is marked `sill_default` (was 220eaad3)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 14354da9).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b9c4d741).
  ["examples/showcase/garden-courtyard.arch", "edc1c1c271d696b742094dcf9b11354e14c78f3ad36ba37b34b4a5d9627b48a1"], // RM9.949 (was b9c4d741)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 827dc1db).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 9a9328f4).
  ["examples/showcase/health-centre.arch", "1840bb195b318f4f4141928af51351e5e8c3b7ab90b951086d108a3177eecea9"], // RM9.949 (was 9a9328f4); RM9.621: the wall-thickness figures leave the floor for one line of words (was 87dd1c65). RM9.516: a default sill is marked `sill_default` (was 0493b342)

  ["examples/showcase/kit-of-parts.arch", "54291adad4b53663fd5c4a323b93f48ac4400b7521b4a1523700bb8891a8f31e"],

  // RM9.651: the 4.225 m² net floor rounds to 4.23 and the printed rows add to 90.76 (was 1c3048c1).
  // RM9.667: round deducted stamps once (was efe435c7).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a19dbecb).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was b97e70a5).
  ["examples/showcase/kit-of-parts.inline.arch", "d8b11a52aecf9d37b89d3a814e6cd4a275309a881988d847fc817340132f7212"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 60ce3577). RM9.516: a default sill is marked `sill_default` (was d9b8850a)

  // RM9.1047: the library files without an element report W_EMPTY_PLAN, and its sentence, which the rows hash, changed.
  // With the old sentence put back, compile, describe and lint of all 68 examples are byte-identical. They were:
  //   showcase/lib/bathrooms.arch  05856f83a8f93873fd8e112087617444b130bdb8d1c4648aff5134000caec9ee
  //   showcase/lib/furniture-sets.arch  1256f68fe55ae6907786ffa379fe8081c719d17bea5322e0d2880d02fcc550e9
  //   showcase/lib/kitchens.arch  e151ccbbe1b53fad18d20cf67f787c7ea1d8e5d5581555cce800617a30b1a10b
  ["examples/showcase/lib/bathrooms.arch", "97584879f18030f7175a04333b956d0cbb2b982c38718429c237ddc27511187e"],

  ["examples/showcase/lib/furniture-sets.arch", "28107d41cb2b01706b8822e8cc4984c0386e2523daa3916d6724596392f55b7b"],

  ["examples/showcase/lib/kitchens.arch", "2d20149f2b9102d6f6d10922c869535f33283dc682c23e6705c522fe86cb5ae8"],

  // RM9.630: parallel jambs on curved doorways (was fb7a8f7d).
  // RM9.667: round deducted stamps once (was 40a7b19f).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2166c31a).
  // RM9.1069 (was 84073b81): the opening over a stair is drawn over it.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 84073b81).
  // RM9.984: the walk from the lending hall to the children's library is held to the 555 mm between the drum and a door jamb, so its widest way is the cafe's and reads 840 (was 940); describe() only (was 84073b81).
  // RM9.984: the walk to the children's library reads 840 mm, held by the drum and a door jamb; RM-D488: `detourRatio` counts from the door's inner wall face, on the tree joined with the third batch's paint order (RM9.1069) (was fb00f13e).
  ["examples/showcase/library-pavilion.arch", "9d3510d0856bb90974ee18463acaa4e95664c3a15c4672eed270cd4fb3851688"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 59239215). RM9.516: a default sill is marked `sill_default` (was 06277223)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 9e21738e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3920942b).
  ["examples/showcase/renovation.arch", "530b77c12df3bc3daf0cd2caf30fe566bf88bc12fabb78faa96134b5611b42d6"], // RM9.949 (was 3920942b); RM9.621: the wall-thickness figures leave the floor for one line of words (was 2df7495e). RM9.510: no wall moves; the Scene marks an end that keeps its cap (was 1c88ff29). RM9.516: a default sill is marked `sill_default` (was 9d1ababe)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 12b7a314).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 99d5fd99).
  ["examples/showcase/riverside-house.arch", "43ec1d1eaf5950c9e56e65c9e33c06c16fd96b7eebd277e0ea5db326a0a98069"], // RM9.949 (was 99d5fd99); RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 45c0cf1c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was f1fc41f4)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 27f3df55).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 89bcf0f3).
  ["examples/showcase/row-houses.arch", "4ec27dbce2f4e3c7131c3a1cffa0d79eefb545bc2f538a21e8a5bb8226805687"], // RM9.735: row-house fences over lawns (was adb14080). RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 6caf14b6). RM9.516: a default sill is marked `sill_default` (was 50db4aeb). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 9206a924).

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 736dc9fa).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was d744ab7d).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b7f207a1).
  ["examples/showcase/studio-office.arch", "62e8c82217a3032fe5b2a0e4b278d4939c78ac88eaafa6a58f5ad9d58bf75a82"], // RM9.949 (was b7f207a1); RM9.621: the wall-thickness figures leave the floor for one line of words (was dc70e2df). RM9.516: a default sill is marked `sill_default` (was 213a1358)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 87d6a33e).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 30dab16c).
  ["examples/studio.arch", "f91149865ea21e31a15d021879f5d37892769853319ac7bee3f0bf24347070e6"],

  // RM9.667: round deducted stamps once (was 01e4978e).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c3522415).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 077d78af).
  ["examples/terrace-row.arch", "e2e73dff30ae9e0bf002b5383eadcf3802061f2d51d8930a9fa5fdfc1552a516"], // RM9.949 (was 077d78af); RM1.5b: a printed negative half rounds away from zero (was a62dd144)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6577551e).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f4395bf9).
  ["examples/themed.arch", "532274b6ca28431f96018223f0fd3e0b34584185ed5ff6d301a31e1cb1fac969"], // RM1.5b: a printed negative half rounds away from zero (was 0fcc4e60)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8ffc4a48).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 5665698f).
  ["examples/tiny-house.arch", "f10fe5ced325623b37c8c6ce27d818e6b64f8c95642ff5b24cc450ac0e57a1c8"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 5b4357f6)
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 4ef69391).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 553dee47).
  ["examples/townhouse.arch", "e42f29d81ebd4c0b151bf41bf90e6f1e6d6b0ec7307e708e026fed469b0b0ab2"], // RM9.949 (was 553dee47)

  // RM9.621: the wall-thickness figures leave the floor for one line of words, and a room's name a figure had pushed aside goes back (was 367ae211)
  // RM9.651: 65.475 m² rounds to 65.48 in the unpaid zone and adds 0.01 to both totals (was 067ce5ff).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1773822c).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was f7926d54).
  ["examples/transit-hall.arch", "f6b7d76b7baa0602bd113ccde30407c30595cd9e269f3e2e9fa2ba59c1dd36ec"], // RM9.949 (was f7926d54)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7fff1e61).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 171b4626).
  ["examples/turning-stair.arch", "b41121ad1a407e6c128d0ad3b4236346a658daf1d28f89146c730f09d41297c5"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4595fd16). RM9.516: a default sill is marked `sill_default` (was 6df3d306)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ef8e7ea3).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0a5fef58).
  ["examples/two-bed.arch", "5ca1a3d2563bd3412ac8e7a1a22cd1952ab4e0c89a6661ad4158d6b1463c8850"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 941389c9).
  ["examples/two-storey.arch", "8a3eff2e4d8e2cf776b6b770e5befc81a47cfcf655e75fb5cfb424aac8f2fae2"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was c74458e3). RM9.516: a default sill is marked `sill_default` (was cd6bf49c)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 077ddd41).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 84c8f854).
  ["test/fixtures/axes-grid.arch", "4200b3368cbdc03584b1c7fa1a5d47d96816257a838044c3237e158ed3b01dbf"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 23acc16e)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d23fee28).
  ["test/fixtures/chain30.arch", "27341935b7c66a4baa1c71d490c89f303439905b69985f2ef38f97699dc10e5a"],

  [
    "test/fixtures/corner-window/corner-window.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was c2cd4b32).
    "fb122567486268b11b432362da23037edc07507e6fcf1b6b91134ef9d3befbab", // RM9.621: the wall-thickness figures leave the floor for one line of words (was 5ac896e0). RM9.516: a default sill is marked `sill_default` (was bc8fa037)
  ],

  // RM9.718 (was f8b2c12a). W_HABITABLE_NO_WINDOW hint only.
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3b97e244).
  // RM9.905 (was 8672ed06). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/dense-bays.arch", "81aefd4950195fe78503684ccd34c8b3066b75699b97a24361448c09ef461ddb"], // RM1.5b: a printed negative half rounds away from zero (was 1d13d546)

  // RM9.667: round deducted stamps once (was 073427f2).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d40f3c89).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 025e1ebb).
  ["test/fixtures/dense-office.arch", "cb64c5616faa827d1eef8991826c366319cb8e008c25feecf279772442608232"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was d605e065)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 633a0f10).
  ["test/fixtures/diff-a.arch", "ffc14ba10bafc71411dfca125a2f3bb0b7dc86dd01f7e6b7292d66888910517f"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 09504002).
  ["test/fixtures/diff-b.arch", "9202eebb1d8b54350834f285a8df0b414adc12b30d5df83658ea6a142deea6cc"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5f421d16).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 09dddd8a).
  ["test/fixtures/diff-circ-a.arch", "598ff02242ff83a4138c8e7423f776342d7f28478a89db210ff5a17851bd1b1d"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 2beccd58).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0f253ca2).
  ["test/fixtures/diff-circ-b.arch", "5c490a26cef2ca9c69b366ba3d646f43bfb2fba90e1cd2f057844d1b003267d7"],

  // RM9.1013: a `sofa_l` is checked by the L it draws (was 93281daf).
  ["test/fixtures/gaps/gaps.arch", "32786d9866609e39906509e4182608c0882cd9af1240fe181858862f3455775a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 55031a19).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 588da5e4).
  ["test/fixtures/lock-before.arch", "e82f02c67e8942bd035c735cd43d0394a82df027669af1cb9309b7dc1cc5f97a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ed173c20).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 97f8bd50).
  ["test/fixtures/lock-partition-moved.arch", "375345ce6a44be28f49f14f02ea745269e5ff42dd332e2778c223f55114da312"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 291db6c1).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 81704a4d).
  ["test/fixtures/lock-window-moved.arch", "6ff99efac81a4b6d9bfcc632d3eea9d5f72fdc57511a62286384910c0a35f9a2"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 930784f8).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d17088e3).
  ["test/fixtures/off-path-bypass.arch", "ddad4280b2d41537b966b6460b419ebce0331208b64ce88fc037c5fc4816af3e"], // RM9.551: lint hints name a change that was tried (was ef03db22). RM9.552: door hints offer only what fits (was 64ab5071).

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 31dbeadf).
  ["test/fixtures/roof-planes/entry-canopy.arch", "67853c55399e38d2ab6f6ef5c90ae63e604a6cc81116459042857b3a4dedc95a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 63c33f2b).
  ["test/fixtures/roof-planes/gable-room.arch", "aeb8147caf1e93740f7e72ddeca44f1d257034df0558c5f98f316151f54b2b31"],

  [
    "test/fixtures/roof-planes/measured-living-room.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was adff833b).
    // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 9a875e35).
    "7cc3b2fd0dfa5a939777bbde11605da5b9cad43973cdef16bc98ae8b7e24346f", // RM9.516: a default sill is marked `sill_default` (was c612a8de)
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 879976e7).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was db95c56f).
  ["test/fixtures/schedule-sheet.arch", "e3b288f9a6253fad0f2b152f7bdd770dbbbff8202e6bd7aeadc6ca2a5ed97e6c"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 51e7435c)

  // RM9.718 (was a053b9b5). W_HABITABLE_NO_WINDOW hint only.
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was aebd47af).
  // RM9.905 (was 28955e9a). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 28955e9a).
  ["test/fixtures/section/marks.arch", "817d9eb7f4e38ff08f9c6191407946d0758019f91fa9909f1e5e04bd21e2592e"], // RM9.516: a default sill is marked `sill_default` (was 1c2b3448)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was ecb2d730).
  ["test/fixtures/shared-grid/shared-grid.arch", "81d068a01d51f66f60af29941ff39667f8a897e56bc5b9ae9020ae811669df6e"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was d7740600).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was 729434e1).
  ["test/fixtures/sheet-text/sheet-text.arch", "a8b692683e5453ba9af45a6e8f5532dcb88852cca1d70a61f40a0c45c11cb656"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 8ec603be). RM1.5b: a printed negative half rounds away from zero (was 8e7d6c92)

  // RM9.718 (was 6c6e6da3). W_HABITABLE_NO_WINDOW hint only.
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 3ecccade).
  // RM9.905 (was 4de22a5a). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/slab-clear/levels.arch", "70ad2e387a2d0e09586712f8af3f598b3c71341714f286226b4cd994b30a29b9"], // RM1.5b: a printed negative half rounds away from zero (was 9a322ece)

  // RM9.718 (was f70d244f). W_HABITABLE_NO_WINDOW hint only.
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was efca4d2f).
  // RM9.905 (was 2bd6b585). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/slab-clear/single.arch", "e650f922054f79adb98eede6576a94431aae793d28960f08776ae4a5c1a36b52"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 88fecbd9).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 3c3afba6).
  ["test/fixtures/star30.arch", "50f8e8c630d7842b650649bfe8e39621f4a6f78c73c72a0744ab34d71d951951"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 59b20232).
  ["test/fixtures/storeys-eaves-overflow.arch", "a8263b0599801344b6f2193e3205ded85c8cb94f008ad774cfed3c61d73a20a3"], // RM9.621: the wall-thickness figures leave the floor for one line of words (was 56e36c71). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was fc0be8ba)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b9a594bc).
  // RM9.1071: the note on room areas is moved off the garage door (was 08b66b69). This follows from the page's DXF pin
  // above, which `test/dxf-area-note.test.ts` puts back to its old value; no test puts this one back by itself.
  ["test/fixtures/wall-closure/annex-garage.arch", "5deb4980d1bd00365b5a01b2e22ebe58a06d1f04f382cab3ded9e7ef42489e7b"], // RM9.510: a free wall end stops on its last point (was 9906d40d). RM1.5b: a printed negative half rounds away from zero (was 34d69cad)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 56df68a5).
  ["test/fixtures/wall-closure/annex-porch.arch", "568738fb62078534770e410245044ba3c8ede2a3b8fbe8af82b4038e941c6bea"], // RM9.510: a free wall end stops on its last point (was a82f4726).

  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 412bee4d).
    "056fba9a500269def99db94b2761cc0998fb02a1d16fa5849febd1662c169d60", // RM9.510: a free wall end stops on its last point (was 8a38c9b3).
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 0cada21c).
  ["test/fixtures/wall-closure/not-fence.arch", "28d84c4f15cc4dc539db6d2ac14d3e139ad2a25420f6d01a552ec680c4af05de"],

  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 02cffd97).
    "bfedff2a1d104c8cacadbdb2c5d16c5c5023eba3cb39d45cdef1e0173d2c30a0", // RM9.510: a free wall end stops on its last point (was 1dece8fa).
  ],

  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 8719b87d).
    "2610bec7184d631e5c567d1bc4bf453fe474d4b2e8f019c2c2a4c4d94afd7e2a", // RM9.510: a free wall end stops on its last point (was e70c53cc).
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5aca05c7).
  ["test/fixtures/wall-closure/not-parapet.arch", "a088eb533cbb0ed6ebe4c69b9d7a4499f31a228ac6d54abfa4efda2dbe53f8bc"], // RM9.510: a free wall end stops on its last point (was 427c8c8c). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was ff7b4a37)

  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was e5555ea4).
    "8ccb8d6cbd7e5c787623bab862bdbf74599b55817cccc075e77200ae5e4512bf", // RM9.510: a free wall end stops on its last point (was 6fdaf224). RM1.5b: a printed negative half rounds away from zero (was 2e0d7264)
  ],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 175c37a9).
  ["test/fixtures/wall-closure/open-ring.arch", "c73281571f32714d71cc35c082f870b11d3eb7b71200596231506b835fa0b8e7"], // RM9.510: a free wall end stops on its last point (was fc40b1fc).

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 889385bf).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d6f7f8d6).
  ["test/fixtures/window-kinds/window-kinds.arch", "e13ff78616c5bcc8ca9aa0fde49ce10655fbef693fef2ddc8a4b95d4240d7291"], // RM9.516: a default sill is marked `sill_default` (was 1fe86358)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 5965da4d).
  // RM9.952 (was b198dd63): `W_BOUNDARY_NO_WALL` first hint only.
  ["test/fixtures/zones-levels.arch", "2d5dd4457994fec5b1cee575db22789111156ba8fb80c249a47c1520ae3f5ab2"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 22711bde, main's value at 92e5dd90c).
  // RM9.952 (was af3597da): `W_BOUNDARY_NO_WALL` first hint only.
  // RM9.909 (was 2c5b83d9). W_BOUNDARY_NO_WALL measures to the wall faces.
  ["test/fixtures/zones-wings.arch", "6a17bf35c5dbe617629b4b0259029ddb890675f4571abc5b702135378798e09a"],

  // RM9.667: round deducted stamps once (was 3c6ec179).
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6c17a5af).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 0c7844d7).
  // RM9.923 F2, the walk's cells stand in the middle of the plan; RM-D488: `detourRatio` counts from the door's inner wall face (was ff7be610).
  ["test/stair-facts-fixtures/haus_winders.arch", "fb7a1c39b9da16a51159882d1d1e10c37853c9ba2ce043f87db8b3356b865c38"], // RM9.949 (was ff7be610): a sliding door is read by its one moving panel, or the example door changed; RM9.621: the wall-thickness figures leave the floor for one line of words (was 6c8bba84). RM9.516: a default sill is marked `sill_default` (was 71eaf509)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 6ce68c5d).
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 5ffcc4c4).
  ["inline:load-bearing-words-as-names", "f6aff32c945d32f98946a0518d542a08c4700390128d336398d85237e93a910a"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was a3b1216a).
  ["inline:load-bearing-other-head-clauses", "4bda056312e5f0f78469fb8d24faf64776232be0e7dd3aaeb81c80eae632f540"], // RM9.510: a free wall end stops on its last point (was 5d701974). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was c067d0b8)

  // RM9.718 (was 97f11e08). W_HABITABLE_NO_WINDOW hint only.
  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 1829757c).
  // RM9.905 (was 62d00a6f). W_HABITABLE_NO_WINDOW hint only.
  ["inline:load-bearing-remodel-legend-all", "5772a4ea33202217e251b5ec82fd1a8e6b8a171d2bb5ab6f72d4a5bf78f0186c"], // RM9.510: no wall moves; the Scene marks an end that keeps its cap (was a5c432a4). RM9.551: lint hints name a change that was tried (was b613c966)

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was b9457f48).
  ["inline:load-bearing-pairwise-and-derived", "b51410cf78e8346539662a90b227709030f88305ef36cf67b4d3b1ca4e9d4946"],

  // RM9.941: the DXF holds the north arrow and the title block, and its extents grow (was 7026dc5a).
  ["inline:load-bearing-mirrored-component-levels", "b35f3537e9e26ea98da21633466aa9c1de3473516aa9258f96a70c3fa55cbdda"], // RM9.510: a free wall end stops on its last point, and the Scene marks one that keeps its cap (was c12d88f1). RM1.5b: a printed negative half rounds away from zero (was 5233b127)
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
