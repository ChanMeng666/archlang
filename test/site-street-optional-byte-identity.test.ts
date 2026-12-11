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
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2"],
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59"],
  ["examples/classroom-block.arch", "aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96"],
  ["examples/clinic.arch", "2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7"],
  ["examples/corner-cafe.arch", "e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a"],
  ["examples/courtyard-family.arch", "501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881)
  ["examples/courtyard-house.arch", "764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197"],
  ["examples/furnished-flat.arch", "4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd"],
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"],
  ["examples/garden-house.arch", "1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884)
  ["examples/garden-loft.arch", "3e3be92482637bf2568d5c6986e992601a05532ae0aaa2962aff494343cf8a44"],
  ["examples/hexagon-pavilion.arch", "710beb6b4ec6ee8b1f816dc9aa0e11d2d5748ee2ea3d5e7ec4f5cf8863d2b2fc"],
  ["examples/hillside-villa.arch", "90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13"],
  ["examples/laneway-house.arch", "967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c"],
  ["examples/library.arch", "1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601"],
  ["examples/materials.arch", "1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50"],
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"],
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "8fe64d766bd54fe07f8d70616d90323ad82e0cb7e48c58fcb72c32ab7f35ccaf"],
  ["examples/practice-office.arch", "c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072"],
  ["examples/relational.arch", "28d82677ca80c63c5c886ed7f4f24405fa89c5aec6b602b0b1390e6b5d7781e8"],
  ["examples/remodel.arch", "42e944e1ecaaa4904cb3c2ce87c148ff84c3bb8f4c338d8de9fa4c7e66279b96"],
  ["examples/sheet-notes.arch", "a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb"],
  ["examples/studio.arch", "92e5f9d00f7be49783216559e7eeab5afcfa45a7e9ff627536d1165032fb0dfd"],
  ["examples/terrace-row.arch", "fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16"],
  ["examples/themed.arch", "cd70df9bc17b3e5a9e40cf8fad8379242677ce17b162cc409cdb5a017423c42b"],
  ["examples/tiny-house.arch", "23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0"],
  ["examples/townhouse.arch", "1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82"],
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"],
  ["examples/turning-stair.arch", "547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c"],
  ["examples/two-bed.arch", "9c7b7d3e2d472ba4a06b09b7f3c30a44f60155bfe40a741fd835ecaeafb18d0f"],
  ["examples/two-storey.arch", "9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40"],
  ["examples/showcase/cafe-bakery.arch", "dae2e3af20812a89450e16c39609cc977675b5f7f8080bef14ff9d633fd6ed88"], // SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7)
  ["examples/showcase/city-apartment.arch", "f71e0122a35abbb6441ee5b4b59d15910e1a577ba4f3aba90970f6908f712194"], // SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97)
  ["examples/showcase/courtyard-home.arch", "3ba4f14fe5f057133b65e4195966a99738646b745ca2ab681befb8ea8af6817a"], // SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac)
  ["examples/showcase/drafting-sheets.arch", "0a602fe6bf1e868b39a2c300bf62e4c8c00e7b9c3197581b06a8e6dff7e32232"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "1f4a71b32736406715614f7e80a899de2563aa66c0a665ffe2e393c3f899e946", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "d916c49f0a43afb38af38bf3efcd7a2d2eb940c52f95c9d49afa365652931706"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "bcb4553f5c0903d5555bdd52233f2e647a82ddbcad6054d369fd85eeff13cccf", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee)
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "37ad37e0edf594f794cf462edbdb0e0e4425a0dbb474521ce65e4ac8d957b3ae"], // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "e3190045b252d2413a6c424ecc4530dffab9fcd14e1c59541c8a09ff0c0cacc6", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "07ff37d4e1679193f97c4efc40365b66971cc16048b35df5701ce0f40a47f890", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "2db768ab6175c1590117e5d0f73b1a9825c0b8191fe8601435f5dfb687362a92", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "aa1655d8d26cd73a8efcb870b75c961eeda8f6f39aa688667188ccc712bee85c", // SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
  ],
  ["examples/showcase/first-room.arch", "848f4163ab9c5f0cf3cd8b66f0a038004ce8fbb1c5e3c0d1d8df89a25e1661c1"],
  ["examples/showcase/garden-cottage.arch", "cc477f1c264a50f84c6b4584fef224c58e8d0bdc04b2f5c4ffa8b70a2ddbc575"], // SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea)
  ["examples/showcase/garden-courtyard.arch", "1907b70bc719cc56f7ec83f4d3ee10a721cbe7a9dfc0014e09428da5de4cb0f5"], // SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c)
  ["examples/showcase/health-centre.arch", "85f3462404eef98bde8f7f60e99383260b5b90c751c799fe3442bef0f7c14212"], // SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47)
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"], // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 2aabec00)
  ["examples/showcase/kit-of-parts.inline.arch", "043613a09b88f3350929eb94ca94ac5992a049ed4e1fc6edf6329c563c5371b6"], // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2)
  ["examples/showcase/library-pavilion.arch", "bb81252a3d1e7a3e2e1a505f1982d4d83655240e70b06000a108332480a6fd01"], // SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb)
  ["examples/showcase/renovation.arch", "a907341f53fc4ab0066ea35e151bc271c23085424def8fae8b31061a13a62878"], // SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  ["examples/showcase/riverside-house.arch", "fa8e125971881dc594cb7a7770da9983ead82832777588689722fadddf792c18"], // SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf)
  ["examples/showcase/row-houses.arch", "be73bb4f03c380d97226f3b92248dbeb4cd48ff3053e93263176afb4652db659"], // SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc)
  ["examples/showcase/studio-office.arch", "40aac189913bdb4f2b0c4d1d3d06e1571a9772b100b6cb991579d82329924d09"], // SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down; SVG and lint() unchanged
  ["test/fixtures/axes-grid.arch", "32dad3e21d1e5c40424473fdf05896088a2f848fd7f90d395d6cbd70169a0655"],
  ["test/fixtures/chain30.arch", "ce81264ecdc3a086f99708f90aee5dd929c71b9e8ccaaa54a1da5ce5aa213325"],
  ["test/fixtures/dense-bays.arch", "9f4ad4538851a27b463113cd7e563823d185bc7e18b342fd9eebb45f2887992f"],
  ["test/fixtures/dense-office.arch", "1601b5f0adb1966b9168bde4aa447f138c431d423cbc6c562a5d002fff62e612"],
  ["test/fixtures/diff-a.arch", "33a377ed414748c1262bdfbd057d657f8dda607ff77be9d944d2daa5feb12b2a"],
  ["test/fixtures/diff-b.arch", "1d4aaebab314c77742fc16d68c8925aa629ae42e1253a2167e240a2f25849ab1"],
  ["test/fixtures/diff-circ-a.arch", "e5bebcb2ebee7d35409f726a36c6da902eb7f414cadc9b93adb6e5d8a014235d"],
  ["test/fixtures/diff-circ-b.arch", "e52a2d0d2299ddaa916dc6e204c21d5296ccc52f4eb7376591c78eef685191de"],
  ["test/fixtures/lock-before.arch", "23d883d88f5b94b73686c13e795ed57352dd778e3b807c1d73fdea1e3870943c"],
  ["test/fixtures/lock-partition-moved.arch", "8a18c466ef0388eaba790eea5e5dc217fcdfe8d8624ec8e0ed529ec98a4e4d56"],
  ["test/fixtures/lock-window-moved.arch", "5178ac32070a056b37462b4169b3fbdbbb0ee9a94ca05221cc0c64cedf89dd99"],
  ["test/fixtures/off-path-bypass.arch", "3c4ca1f843918cd8d3de1c1cf7efd00dec9a75bfffab468dc05c71ca5cb6361b"],
  ["test/fixtures/schedule-sheet.arch", "9ab394199d7de3bf79d9d46ca88e5eb3ccea28a9c31010e707c3cca5e95d912f"],
  ["test/fixtures/star30.arch", "13122e9c16dd36f442eea47840e1b03dde21108f0a31bcb7048cdd3c12134bf7"],
  ["test/fixtures/storeys-eaves-overflow.arch", "8aeccb10b7b4bf71abb24e1140ab4a701e59a0d3de08925187ff1b0da45d9b2e"], // SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "392675a2abd9bc82b094fc768190979fabf814b22dbb8d4fbaf7de410570c35a"],
  ["test/stair-facts-fixtures/haus_winders.arch", "dfa699834252cdaec67a04e873771109c58e800ce0359158de278f5473e53843"], // CV11 (was a0f32331): W_HOB_NO_LANDING registered; CV11 (was eaf13d29): the Kueche hint now says the landed set's check spent the clearance allowance (landing-unverified), not no run here
  ["test/main-entrance-fixtures/c1-courtyard.arch", "dd5572de8e51a5d14352753a8165732194696fc85391f212eb1a127990b67b38"],
  [
    "test/main-entrance-fixtures/d1-chamfer-rot.arch",
    "359f45f838d239344bd2abd9e42defe46d1fa88ed9d1b572cad0c43d4caa4dfd",
  ],
  ["test/main-entrance-fixtures/d1-chamfer.arch", "583a95fa029245dc12cfff8cc140e655fbba27284c419fd0a747ae7f8fc0857a"],
  [
    "test/main-entrance-fixtures/n3-street-bedroom.arch",
    "44a3536b21423e5720965b37c380e478388a51fe8edd8f45b7391469ecfb001c",
  ],
  [
    "test/main-entrance-fixtures/p2-side-front.arch",
    "b70663aa5e2143dc6e00fde09d16e2d7b51313cfc838fa5f48d846069842e8fa",
  ],
  [
    "test/main-entrance-fixtures/p3-street-slider.arch",
    "54b03199154c779993d68c294007e8595e703c344c8cfda2f8141adf7623d2fa",
  ],
  [
    "test/main-entrance-fixtures/q5b-street-service-sofa.arch",
    "81b667ab6bf71abfd851ea265cc124ee5151bf7b6170d1d79fdd2a6187dd20e0",
  ],
  ["inline:site-street-rule-fires", "91d8d46ea8b15e7b48435086589f12b86c07334d669a6b8ed05394e4c1573e1a"],
  ["inline:site-street-south-turned", "f427f0109c7734f24a1a5fc22dbe83a3ad8b632493da5dc6a53984d051f1c62c"],
  ["inline:site-every-field-storeys", "76952cfe1cbca3a33a22fab73bb410874beb450d6876b0ed38b22330d0d8f57a"],
];

suite("`site` without `street` — the byte-identity law", () => {
  it.each(BASELINE)("%s: the payload is the one measured before the change", (row, digest) => {
    const src = sourceOf(row);
    expect(writesTheForm(src)).toBe(false);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });

  it("every inline row has a digest", () => {
    const rows = new Set(BASELINE.map(([row]) => row));
    expect(SITE_STREET_INLINE_ROWS.map((r) => r.name).filter((row) => !rows.has(row))).toEqual([]);
  });
});
