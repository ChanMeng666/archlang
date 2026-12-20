/**
 * `site` without `street` (card BW19, ruling RM-D144 as amended): the byte-identity law.
 *
 * Every plan that compiled before the change writes a `street` in any `site` it has (a `site` with
 * no `street` was `E_SITE_NO_STREET`), and renders, describes and lints exactly as before, with the
 * same `compile().diagnostics`. The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), **measured against `src/` at `dc5ef61a`** (the `main` this branch starts
 * from), that tree extracted by `git archive` and handed this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows (`test/tables/site-street-optional-plans.ts`),
 * never a rebuilt working tree. The rows are every plan of `examples/`, `examples/showcase/`,
 * `test/fixtures/` and `test/stair-facts-fixtures/`, the `test/main-entrance-fixtures/` plans that
 * write a `site` (the street-side door this change re-routes), and {@link SITE_STREET_INLINE_ROWS}:
 * the orientation rule firing, a southern hemisphere under a turned `north`, and a `site` with every
 * field on a storey plan. None moved. Cross-check that the body is the sanctioned one: the rows for
 * `examples/accessible.arch`, `test/fixtures/zones-levels.arch` and
 * `test/stair-facts-fixtures/haus_winders.arch` are character for character the ones
 * `datum-ground-byte-identity.test.ts` carries.
 *
 * The sweep was proved able to fail before it was trusted: with `deriveSite` planted to return no
 * name, the 32 rows that write a `site` went red (`describe().site` lost its names, and the main
 * entrance and the orientation rule their street); the other 57 write none.
 *
 * Why the rows hold: a block with a `street` parses to the same `SiteNode` as before, in the same
 * field; a block without one is a separate `siteWithoutStreet` that no row writes, and every reader
 * that learnt of it reads `site` first, unchanged.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { SITE_STREET_INLINE_ROWS } from "./tables/site-street-optional-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** The source of a row: a file under the root, or an inline table row. */
const sourceOf = (row: string): string =>
  row.startsWith("inline:")
    ? SITE_STREET_INLINE_ROWS.find((r) => r.name === row)!.src
    : readFileSync(join(ROOT, row), "utf8");

/** Does a source write a `site` with no `street`? Read off the parse. */
const writesTheForm = (src: string): boolean => parse(src, BUILTIN_REGISTRY).plan?.siteWithoutStreet !== undefined;

/** Measured at `dc5ef61a` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"], // net room stamps and basis note (was 5f69fe78)
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229). RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["examples/bungalow.arch", "53c2ffed366332f69c35ab73885e48153140e87ffd92bb8355e76999e5f68955"], // net room stamps and basis note (was 852b984b)
  ["examples/classroom-block.arch", "99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c"], // net room stamps and basis note (was aea6fc4e)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "d740f0f9e85fc3b2f0fb70d3a272f0024c4a9c1c2aa177b2670fa740886bcca5"], // net room stamps and basis note (was e9cd9492)
  ["examples/courtyard-family.arch", "651f25bcc5d51363fecfc53abe81c1439f5eed8311700ef03cabeef3ce12fc86"], // RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881)
  ["examples/courtyard-house.arch", "889ec701d81f90d3fad9089c7377599cd7ececf05dc69c370b524a52a7775bd4"], // Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["examples/furnished-flat.arch", "a6c9de10cf823ac8362c6ec4129556787d6b171da153db9bb42a56296c0867cd"], // RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
  ["examples/garden-house.arch", "0a246a2eebd367cd5d6a70affe9a0e044f35c7868491f32519ba454f21534490"], // RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "0e156cc7ab88b8f6b0643e0dae1b7370dd2fc5eb7241ed361b3a088ca57a2507"], // net room stamps and basis note (was 3e3be924)
  ["examples/hexagon-pavilion.arch", "5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112"], // net room stamps and basis note (was 710beb6b)
  ["examples/hillside-villa.arch", "bc081e81d20e024212d58801a2f53f6234771cb06ede97aa14b0b1fb683c21cc"], // net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf)
  ["examples/laneway-house.arch", "559e9ffd8a3c9003ad6a9e422039d1daf55a4d1b02736288bff05ec743cbcadf"], // net room stamps and basis note (was 967ae840)
  ["examples/library.arch", "9814b7cb482b99dd793435a825d88a11aebb5f92070a24827a0220335454d5a9"], // net room stamps and basis note (was 1715ba3d)
  ["examples/materials.arch", "576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e"], // net room stamps and basis note (was 1c510145)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "1d1514958941fa6f43cf4b963bf34a4f6d4a111eb64563d2049d221f2f8b1a9b"], // single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["examples/relational.arch", "10e13b286448968092a9b5d55407c40026b9c1c2eb0365d875818d9442bb4d1b"], // net room stamps and basis note (was 28d82677)
  ["examples/remodel.arch", "793b30901ac8d35a4aea4be5db314ae59e55dc8ee97badf0b36e657f0ff37263"], // net room stamps and basis note (was 42e944e1)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b)
  ["examples/studio.arch", "596c87df4052fe0519e99e4ec105ccc0ef61f2be285ce72784e1682bd29c8880"], // net room stamps and basis note (was 92e5f9d0)
  ["examples/terrace-row.arch", "84613296fca0f75f043bb610ed8f976dc75b6ba8269570b93a74409b5ce92122"], // Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3)
  ["examples/themed.arch", "b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1"], // net room stamps and basis note (was cd70df9b)
  ["examples/tiny-house.arch", "e3b75eb111d8187b085840c8188e5170f07dcc0a339af2da92bff5fd14990fdf"], // net room stamps and basis note (was 23afd6e9)
  ["examples/townhouse.arch", "a8048bf0fa3e83c4f95c7272d106d2a80ed72610ac6b1da4ff9be2e58d10078d"], // net room stamps and basis note (was 1de04443)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3)
  ["examples/turning-stair.arch", "96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af"], // net room stamps and basis note (was 547f1250)
  ["examples/two-bed.arch", "faa904f4f51d7e3ffe0e29e3d4fa8a01cd613a77c7e7966d6fe7a1447014ae8e"], // net room stamps and basis note (was 9c7b7d3e)
  ["examples/two-storey.arch", "b021c696cf39acdfaac49040d3144fd084f046d9424446d28725e80e2a6dc766"], // net room stamps and basis note (was 9eb43412)
  ["examples/showcase/cafe-bakery.arch", "fa34161fe761a6a0b1e942a8301d5f50b8b182b8154ba3423d40f21381b99a30"], // Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7). RM9.45 round 4: half-up net rounding (was bc9c9712)
  ["examples/showcase/city-apartment.arch", "4eed0e3d002b4d1497adf29a66962764aecc9637dcdea5904543eeb731e122eb"], // RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97). RM9.45 round 4: half-up net rounding (was 91c69802)
  ["examples/showcase/courtyard-home.arch", "008ddfd0c3beba194e1b386e480a28e86ac844bd346d5801abc1ca5ef0cdb700"], // RM9.299: bicycle, bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac)
  ["examples/showcase/drafting-sheets.arch", "91c3a002f4b6042b31c5bb58267716e4bda0465b80c053bb73b5021ac6baeff6"], // net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "cd4f536220d6be290724d20a5b7ff775fb2590471ad02dc9fc62288180ba97ee", // net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "fce3b93f7bd94fd6612cc9187f2ac9e98fc1f374ced0ee7e4e6dd37643e751c1"], // net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "6fa2e562a87275fe61ace08f84b31ef19f814c7e068a5e4236369d313c9f88a8", // Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee). RM9.45 round 4: half-up net rounding (was d0715b5b)
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "4678d85d12454567991bdc1b416b25e26c9b2d5f76ab12bf8beb223434c6c5b0"], // net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "16efdcc42a66197d967b4ad4d0ae99212385850b204f9950b6b9c659444a74f3", // net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "6aba76a8083c6d77d3980c16c0f2eaeec6a30f859127a64e1972e92778e09de7", // net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "a749d4c01a35b65e2747faa582b7059f4034ef33542258890513d6477b8faef3", // net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "b24128d3093a0ed5ba3cea10ea7f1dadeecbbced0cb5f9129ace6d887643518e", // net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
  ],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"], // net room stamps and basis note (was 848f4163)
  ["examples/showcase/garden-cottage.arch", "835da8c926c1e2d96fb0fba8be12be3dc25625c1315991f41f6675c17d85a850"], // net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea)
  ["examples/showcase/garden-courtyard.arch", "8a2d4f86fdf14e43f5c6158502290eceade68e45e4f94b7dc12144b6563eabd5"], // net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c)
  ["examples/showcase/health-centre.arch", "a334e747f58093c1a23fe6cb05f7914d5040a0a2cf81289ef4c18ecb9693377b"], // net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47)
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"], // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 2aabec00)
  ["examples/showcase/kit-of-parts.inline.arch", "d3cf8af675fec913d90a8e1ea1d55d8b360a3cf79647e45d8636751ee01060d5"], // RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2). RM9.45 round 4: half-up net rounding (was f9989af0)
  ["examples/showcase/library-pavilion.arch", "ab9bf8a5d79e959f65a2224ad821cf3c091d743c903f57f834e62ce2637b3977"], // Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb). RM9.45 round 4: half-up net rounding (was b8b0bc48)
  ["examples/showcase/renovation.arch", "df63aca9a68d82c3c8fe38b70129ff51336426377c257d35db6e6caaea983921"], // net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  ["examples/showcase/riverside-house.arch", "27899b44490e45b1bfcd3c72c5032f3454b788dfd53c60bae6ef52c0ed905730"], // net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf)
  ["examples/showcase/row-houses.arch", "6294fee6d321a061bcc4bd48f56e2cc4a24cb518d061c1e4f306415cc285245c"], // RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc)
  ["examples/showcase/studio-office.arch", "fc7069f8493409826108d44bbf527f0e1d33c8269bd96a2ed81c564e75246ab2"], // net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down; SVG and lint() unchanged
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"], // net room stamps and basis note (was 32dad3e2)
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"], // net room stamps and basis note (was ce81264e)
  ["test/fixtures/dense-bays.arch", "a4a7b007c232ef42667a781ebf313e013320275a4757a757b45c1bc520afa173"], // net room stamps and basis note (was 9f4ad453)
  ["test/fixtures/dense-office.arch", "25edd3ce98c1826d5aafda9bb1175f54355bea4ad66efb31ec7da63e377d0399"], // Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0)
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"], // net room stamps and basis note (was 33a377ed)
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"], // net room stamps and basis note (was 1d4aaeba)
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"], // net room stamps and basis note (was e5bebcb2)
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"], // net room stamps and basis note (was e52a2d0d)
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"], // net room stamps and basis note (was 23d883d8)
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"], // net room stamps and basis note (was 8a18c466)
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"], // net room stamps and basis note (was 5178ac32)
  ["test/fixtures/off-path-bypass.arch", "f934032f9bbe548604eb56b70e9471d09c91c0647207d3514c53d72d7c00fe9c"], // net room stamps and basis note (was 3c4ca1f8)
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"], // net room stamps and basis note (was 9ab39419)
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"], // net room stamps and basis note (was 13122e9c)
  ["test/fixtures/storeys-eaves-overflow.arch", "770d2088d3e10c8b9d089701eb9b23f6e824df12296f502ca91cdde541427a22"], // net room stamps and basis note (was 8aeccb10); SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"], // net room stamps and basis note (was 392675a2)
  ["test/stair-facts-fixtures/haus_winders.arch", "c3d281efcd35d9f62c9971cab495217f4de83bfd9e709b2e94c66dffcef28710"], // single rounding of room stamps (was c3d281ef); net room stamps and basis note (was dfa69983); CV11 (was a0f32331): W_HOB_NO_LANDING registered; CV11 (was eaf13d29): the Kueche hint now says the landed set's check spent the clearance allowance (landing-unverified), not no run here. RM9.45 round 4: half-up net rounding (was e7e473cb)
  ["test/main-entrance-fixtures/c1-courtyard.arch", "d3001a5a5e4d546e39dd627603e13baa5a112e614817d1c244a4f6fa7f3f8283"], // net room stamps and basis note (was dd5572de)
  [
    "test/main-entrance-fixtures/d1-chamfer-rot.arch",
    "4c42a5d1dae166a653a623c8ca4dba50762aff6c8f74dcf24910177bc086d1e9",
  ], // net room stamps and basis note (was 359f45f8)
  ["test/main-entrance-fixtures/d1-chamfer.arch", "dfebef00095f17af45e5ee79d74c72d3fc60812acae35d131280850ba940e0dc"], // net room stamps and basis note (was 583a95fa)
  [
    "test/main-entrance-fixtures/n3-street-bedroom.arch",
    "299e43efa38efc6f90f43380289304085adfcd4f6328af9a36abec2085c3a5ca",
  ], // net room stamps and basis note (was 44a3536b)
  [
    "test/main-entrance-fixtures/p2-side-front.arch",
    "8baa79bf931ee8eddccee56d393371a6e4d37764bbec9000f63c5dd768dc6bf2",
  ], // net room stamps and basis note (was b70663aa)
  [
    "test/main-entrance-fixtures/p3-street-slider.arch",
    "b1732eb2e73988f303cd8e9d6b29f5d080464ec00d6acbae9099aa23a557211e",
  ], // net room stamps and basis note (was 54b03199)
  [
    "test/main-entrance-fixtures/q5b-street-service-sofa.arch",
    "e34c8dd6009a0243d558a0607d71f8795c448c2c63a0dc41c74bcd6399847c0f",
  ], // net room stamps and basis note (was 81b667ab)
  ["inline:site-street-rule-fires", "8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38"], // net room stamps and basis note (was 91d8d46e)
  ["inline:site-street-south-turned", "a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c"], // net room stamps and basis note (was f427f010)
  ["inline:site-every-field-storeys", "20a89a29a0c0bace50c4a7c6f514bd52a99025c6f8a37732739e209b8e28753c"], // net room stamps and basis note (was 76952cfe)
];

suite("`site` without `street` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the change",
    (row, digest) => {
      const src = sourceOf(row);
      expect(writesTheForm(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it("every inline row has a digest", () => {
    const rows = new Set(BASELINE.map(([row]) => row));
    expect(SITE_STREET_INLINE_ROWS.map((r) => r.name).filter((row) => !rows.has(row))).toEqual([]);
  });
});
