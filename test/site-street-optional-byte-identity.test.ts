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
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b)
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"],
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // net room stamps and basis note (was 1c510145); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3)
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412)
  ["examples/showcase/cafe-bakery.arch", "f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8"], // RM9.516: a default sill is marked `sill_default` (was 86c46b0f). RM9.438: example source edited (was 15eb6948). RM9.299: dishwasher, fridge redrawn (was fa34161f). Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7). RM9.45 round 4: half-up net rounding (was bc9c9712)
  ["examples/showcase/city-apartment.arch", "d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97). RM9.45 round 4: half-up net rounding (was 91c69802)
  ["examples/showcase/courtyard-home.arch", "7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac)
  ["examples/showcase/drafting-sheets.arch", "e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07"], // RM9.516: a default sill is marked `sill_default` (was b30109ef). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002). net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  [
    "examples/showcase/drafting-sheets.blueprint.arch",
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362). net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
  ],
  ["examples/showcase/drafting-sheets.dark.arch", "5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a"], // RM9.516: a default sill is marked `sill_default` (was a29729b7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f). net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  [
    "examples/showcase/drafting-sheets.materials.arch",
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562). Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee). RM9.45 round 4: half-up net rounding (was d0715b5b)
  ],
  ["examples/showcase/drafting-sheets.mono.arch", "514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d). net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  [
    "examples/showcase/drafting-sheets.presentation.arch",
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4). net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
  ],
  [
    "examples/showcase/drafting-sheets.rendered.arch",
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8). net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
  ],
  [
    "examples/showcase/drafting-sheets.theme-from.arch",
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0). net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
  ],
  [
    "examples/showcase/drafting-sheets.theme-override.arch",
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3). net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
  ],
  ["examples/showcase/first-room.arch", "bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613"], // net room stamps and basis note (was 848f4163)
  ["examples/showcase/garden-cottage.arch", "6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134"], // RM9.516: a default sill is marked `sill_default` (was f071aba6). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9). net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"], // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c)
  ["examples/showcase/health-centre.arch", "067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547"], // RM9.516: a default sill is marked `sill_default` (was 5bcb330a). RM9.299: fridge redrawn (was a334e747). net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47)
  ["examples/showcase/kit-of-parts.arch", "fa24218d2719a00f5c887083c2813f625b31a4e15363201547ad3ef1488fb785"], // SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 2aabec00)
  ["examples/showcase/kit-of-parts.inline.arch", "50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093). RM9.299: dishwasher, fridge redrawn (was d3cf8af6). RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2). RM9.45 round 4: half-up net rounding (was f9989af0)
  ["examples/showcase/library-pavilion.arch", "5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207"], // RM9.516: a default sill is marked `sill_default` (was fea2963c). RM9.299: fridge redrawn (was ab9bf8a5). Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb). RM9.45 round 4: half-up net rounding (was b8b0bc48)
  ["examples/showcase/renovation.arch", "2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0"], // RM9.516: a default sill is marked `sill_default` (was 848a7c7d). RM9.438: example source edited (was bb22ad57). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9). net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  ["examples/showcase/riverside-house.arch", "8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417"], // RM9.516: a default sill is marked `sill_default` (was 662f3280). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44). net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf)
  ["examples/showcase/row-houses.arch", "5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c). RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc)
  ["examples/showcase/studio-office.arch", "39cb26beb93a2f3cef14e81fd83243c9771885604072a627d066dfd599daf2d6"], // RM9.516: a default sill is marked `sill_default` (was d1c4d7eb). RM9.469: rack, two pods, one WC moved off columns (was 2254dad0). RM9.299: dishwasher, fridge redrawn (was fc7069f8). net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down; SVG and lint() unchanged
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"], // net room stamps and basis note (was 32dad3e2)
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"], // net room stamps and basis note (was ce81264e)
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007). net room stamps and basis note (was 9f4ad453)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"], // RM9.299: fridge redrawn (was 25edd3ce). Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0)
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"], // net room stamps and basis note (was 33a377ed)
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"], // net room stamps and basis note (was 1d4aaeba)
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"], // net room stamps and basis note (was e5bebcb2)
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"], // net room stamps and basis note (was e52a2d0d)
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"], // net room stamps and basis note (was 23d883d8)
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"], // net room stamps and basis note (was 8a18c466)
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"], // net room stamps and basis note (was 5178ac32)
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f). net room stamps and basis note (was 3c4ca1f8)
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"], // net room stamps and basis note (was 9ab39419)
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"], // net room stamps and basis note (was 13122e9c)
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b). RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"], // net room stamps and basis note (was 392675a2)
  ["test/stair-facts-fixtures/haus_winders.arch", "28ef220e806cd3f2f040892fbcbc14136b2059c56c59c84d4676cf8491ef60a4"], // RM9.516: a default sill is marked `sill_default` (was 472f0eff). single rounding of room stamps (was c3d281ef); net room stamps and basis note (was dfa69983); CV11 (was a0f32331): W_HOB_NO_LANDING registered; CV11 (was eaf13d29): the Kueche hint now says the landed set's check spent the clearance allowance (landing-unverified), not no run here. RM9.45 round 4: half-up net rounding (was e7e473cb); RM9.568: a stair drawn `up` on its last stop is reported, so lint gains W_STAIR_DIR_MISMATCH (was c3d281ef)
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
    "965615a02959aa6f0add7ce32d355bb5a0f963f7050499dc84ea275ab856b36a", // RM9.551: lint hints name a change that was tried (was 0b4e6819). RM9.552: door hints offer only what fits (was e34c8dd6).
  ], // net room stamps and basis note (was 81b667ab)
  ["inline:site-street-rule-fires", "8a60d0e831f390d2e2096558de7c7f8ed700c601387d1351920d1f186a76fc38"], // net room stamps and basis note (was 91d8d46e)
  ["inline:site-street-south-turned", "a872a51cdc5be41ab22223161eb509aa09042e89e205073a17153ac6b257aa4c"], // net room stamps and basis note (was f427f010)
  ["inline:site-every-field-storeys", "02fb42580a3499e5c26752155e81bfb663ce2cadcee401b1c9c3a0e0dd9fff3f"], // RM9.516: a default sill is marked `sill_default` (was 20a89a29). net room stamps and basis note (was 76952cfe)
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
