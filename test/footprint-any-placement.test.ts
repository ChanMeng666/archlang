/**
 * A catalogued footprint under every placement (card CO-2): `furniture wc in bath anchor right`
 * and `furniture wc at (x,y)` may leave `size` out, as `against` always could, and a kind with no
 * footprint is `E_FURN_SIZE` with a message that says so.
 *
 * ## The orientation rule
 *
 * The footprint is catalogued wall-relative, `along` × `depth`. `against` reads it as it reads a
 * written size (along × depth) and derives the turn, unchanged. `at` and `in` take a plan W×H, so
 * the default is the footprint at the piece's quarter-turn: back north at rotate 0 (`along`
 * across, `depth` down), its two sides swapped under a written `rotate 90|270`. Under
 * `in … anchor <a>`, for a kind whose facing means something and that is not turned by hand
 * (`rotate`/`facing` absent), when exactly one edge the anchor names has a wall behind it, the
 * back goes on that edge: the footprint is laid along it, and the derived turn follows from the
 * existing rule. Otherwise the rotate-0 footprint stands, and the existing derivation reads its
 * shape as it reads a written size (a corner walled on both edges backs onto the edge that
 * shape fits). `facing` settles after the position, so it reads the rotate-0 footprint, and a
 * turn onto the footprint's short side is the existing `E_FACING_TRANSPOSED`.
 *
 * Under a `grid` the footprint snaps as a written size does, and every placement reports it as one
 * is reported (`W_GRID_SNAPPED`, naming the "catalogued size"; `against` since CO.1). Under
 * `at`/`in` a side that snaps to 0 is `E_FURN_SIZE`. Under `against` it is not: it stays one
 * `W_GRID_SNAPPED` that names the side, because `against` snapped its footprint silently before
 * CO.1 and a plan that compiled then still compiles (RM-D56). A written `against` size that
 * snaps to 0 is `E_FURN_SIZE`, as it always was.
 *
 * ## The twin law
 *
 * Every default is one an author could have written. For every family and alias with a
 * footprint, under every form in {@link FORMS} (with and without a `grid`), the statement without
 * `size` compiles to the same SVG, `describe()` and `lint()` as its twin, the same statement with
 * the footprint the rule names written out as `size`. Two differences are allowed, and nothing
 * else: (1) byte spans, since the twin is longer by its `size` clause; (2) under a grid, the
 * default's `W_GRID_SNAPPED` says `catalogued size` where the twin's says `size`. The diagnostics
 * come in the same order, the snap note included. A footprint with a side that the grid takes to
 * 0 has no error-free twin, so it is checked on its own: under `at`/`in` the default is exactly
 * one `E_FURN_SIZE` that names the catalogued and the snapped size; under `against`, the one
 * exception, it is no error and exactly one `W_GRID_SNAPPED` that names the zeroed side.
 *
 * ## The law
 *
 * A plan that compiled before compiles identically: only a `size`-less `at`/`in` statement read
 * differently, and each of those was an error. Each row is `surfaceDigest`
 * (`test/helpers/clause-order-law.ts`): every storey's SVG + `describe()` + `lint()` +
 * `compile().diagnostics`. The rows were **measured on `main` at `60e2436c`, before the first
 * `src/` edit of this change**, by that helper body (a scratch script imported it, as this test
 * does). A deliberate plant (`against` taking the footprint transposed) moved rows here, so the
 * law can fail. A moved row is a finding to explain, never a re-pin.
 *
 * CO.1 made `against` report its snapped footprint, which seven examples relied on silently
 * (`courtyard-family`, `garden-house`, `hillside-villa`, `museum`, `remodel`, `two-bed`,
 * `showcase/garden-courtyard`). They now write the snapped size out, so they stay warning-free and
 * these rows reproduce unchanged: no row was re-pinned.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolve } from "../src/resolve-full.js";
import { snapToGrid } from "../src/num-format.js";
import { readFileSync } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import type { RFurniture } from "../src/ir.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { defaultFootprint, orientationMatters } from "../src/fixtures-catalog.js";
import { archFilesUnder, type ClauseLawApi, surfaceDigest } from "./helpers/clause-order-law.js";

const ROOT = resolvePath(".");
const API: ClauseLawApi = {
  compile,
  describe,
  lint,
  parse: (src) => parse(src),
  worldAt: (dir) => makeNodeWorld(dir),
};

/** `[surface digest, file]`, measured on `main` at `60e2436c` (see the header). */
const BASELINE: [string, string][] = [
  ["90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789", "examples/accessible.arch"], // net room stamps and basis note (was 5f69fe78)
  ["8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301", "examples/aquarium.arch"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229). RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "examples/attached.arch"], // net room stamps and basis note (was 07995653)
  ["c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill)
  ["f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", "examples/clinic.arch"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); CV11-examples (was d669e11a): example source edited (hob landings added)
  ["b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", "examples/courtyard-family.arch"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", "examples/gallery-l.arch"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965", "examples/garden-loft.arch"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2", "examples/hexagon-pavilion.arch"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", "examples/imports.arch"], // net room stamps and basis note (was 5a91a382); CV11-examples (was 3aa7b2d5): example source edited (hob landings added)
  ["78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", "examples/knob-flat.arch"], // net room stamps and basis note (was 8d632bdf); CV11-examples (was 578ec755): example source edited (hob landings added)
  ["afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804", "examples/lib/doors.arch"],
  ["57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310", "examples/lib/fixtures.arch"],
  ["adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b", "examples/lib/furniture.arch"],
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195", "examples/materials.arch"], // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", "examples/museum-wing.arch"], // net room stamps and basis note (was add9b13a)
  ["c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8). net room stamps and basis note (was 4acccb8e)
  ["65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", "examples/museum.arch"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"], // net room stamps and basis note (was 8c47e263)
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19", "examples/relational.arch"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); CV11-examples (was d99a898c): example source edited (hob landings added)
  ["c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7", "examples/remodel.arch"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", "examples/sheet-notes.arch"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
  ["f3deb3986fbdd561c38aaf6cd5f3ba6e8f0002f95523eef01dbf4e1182d4e7c8", "examples/showcase/cafe-bakery.arch"], // RM9.516: a default sill is marked `sill_default` (was 86c46b0f). RM9.438: example source edited (was 15eb6948). RM9.299: dishwasher, fridge redrawn (was fa34161f). Net stamp precision (was fa34161f). net room stamps and basis note (was dae2e3af); SR7.1a: `dims auto rooms` replaces the hand dims but the shopfront's; the west overall dim moved to the outer slot (was 21b0447e); SR7.37 (was 615cc422; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove to the free west end of the oven bank, between two 400 mm counters (was 6b7465f7). RM9.45 round 4: half-up net rounding (was bc9c9712)
  ["d4033d00f3cee54ebe63b34bae8cb3b6b59a11df66799a055ff562ea00cef0de", "examples/showcase/city-apartment.arch"], // RM9.516: a default sill is marked `sill_default` (was cb47d9a5). RM9.438: example source edited (was 34ea0345). RM9.299: condenser, dishwasher, fridge redrawn (was 4eed0e3d). RM9.299: vanity redrawn (was 3cb8c464); RM9.299: the bidet redrawn (was ce3110e0); Net stamp precision (was ce3110e0). net room stamps and basis note (was f71e0122); SR7.1a: `dims auto walls`, with the overall dims and the south jamb chain kept by hand; balcony pieces moved south (was 1c8ee8e3); SR7.37 (was c2d865d0; label mask); SR2: new showcase file, measured on this tree; folding_screen footprint was transposed (SR2b review) (was 6875ae3c); CV11 examples step 2 (hob landings): a 400 mm counter between the stove and the oven; the oven and microwave 400 mm along the run (was 23ac1b97). RM9.45 round 4: half-up net rounding (was 91c69802)
  ["7e95cdd5044f924e1d532bf8495f3ff3967c29ecd445508fcf9cea9152c509df", "examples/showcase/courtyard-home.arch"], // RM9.516: a default sill is marked `sill_default` (was c5ad0b54). RM1.3e: the three doors onto the courtyard the house shuts in are no entrances (was 8c0e12f9). RM9.519: a double door is walked by its free leaf, five `circulation` values; its start door changes, and the kitchen route's extra 100 mm is the room's representative cell moving one along (was 95042c99). RM9.438: example source edited (was 330b8458). RM9.299: dishwasher, fridge redrawn (was 008ddfd0). RM9.299: bunk_bed and crib redrawn (was bb73aa8a); RM9.299: the bicycle redrawn (was 310ea148); net room stamps and basis note (was 3ba4f14f); SR7.1a: `dims auto rooms`, with the street-side dims kept by hand; garden pieces moved clear of the chains (was 2dc4b6ac); SR7.37 (was 62335792; label mask); SR2: new showcase file, measured on this tree
  ["e219ae57f5687c0d42adfdc42bf476a0f7f78d1c57bd7403b3a0c8bbfc6c0e07", "examples/showcase/drafting-sheets.arch"], // RM9.516: a default sill is marked `sill_default` (was b30109ef). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 91c3a002). net room stamps and basis note (was 0a602fe6); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was db65ff0c); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 628a5ef4); SR7.73: lounger drawn along its length (was df64c6e5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 0912d24a); SR7.37 (was 0dbfd664; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was eeb0c4d8)
  [
    "c5c7c2b40e264b888cf8608c903bedcdb38b8f4383fbf0281ab15950c3a10436", // RM9.516: a default sill is marked `sill_default` (was 7f28799e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was cd4f5362). net room stamps and basis note (was 1f4a71b3); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 7f1a20d5); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was bfc43aff); SR7.73: lounger drawn along its length (was 9b01af9b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a8561e09); SR7.37 (was 972da9f1; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5008a9c6)
    "examples/showcase/drafting-sheets.blueprint.arch",
  ], // SR2: new showcase file, measured on this tree
  ["5801545b5751999d6e6293ef71b1c962b38bcc13c61e9560148f80505114081a", "examples/showcase/drafting-sheets.dark.arch"], // RM9.516: a default sill is marked `sill_default` (was a29729b7). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was fce3b93f). net room stamps and basis note (was d916c49f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 0e0485e4); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 5489b174); SR7.73: lounger drawn along its length (was 5437aee8); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a4beca2a); SR7.37 (was 14904264; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 5dc7440e)
  [
    "b421ac93eafcd5daa5b860fb927d263fc3bb9cb0f3cf49cbc849b172c4e3b90d", // RM9.516: a default sill is marked `sill_default` (was 54e75c6e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6fa2e562). Net stamp precision (was 6fa2e562). net room stamps and basis note (was bcb4553f); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 57b5800e); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 2bb6eb0c); SR7.73: lounger drawn along its length (was a5f4d0e3); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 196e86df); SR7.37 (was a6150940; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was d87474ee). RM9.45 round 4: half-up net rounding (was d0715b5b)
    "examples/showcase/drafting-sheets.materials.arch",
  ], // SR2: new showcase file, measured on this tree
  ["514bb1f4741fc4a6b4dadec4e934278cf867499220b4610498106bae5ed1c3b9", "examples/showcase/drafting-sheets.mono.arch"], // RM9.516: a default sill is marked `sill_default` (was ca8eedb9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 4678d85d). net room stamps and basis note (was 37ad37e0); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 8fec2183); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was a654638e); SR7.73: lounger drawn along its length (was ff15286a); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 35af4f7f); SR7.37 (was 6b5cc3a2; tag fill and label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 40a5bfaf)
  [
    "58c3bc7af9daf9eafd39bd8ce686e0cd57b8198e587cbf34b2331910a1959a86", // RM9.516: a default sill is marked `sill_default` (was df090789). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 16efdcc4). net room stamps and basis note (was e3190045); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 363e17f0); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 77556c4d); SR7.73: lounger drawn along its length (was 4b7fa2ab); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9ade50cb); SR7.37 (was 77b7a1fb; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was b8f4856f)
    "examples/showcase/drafting-sheets.presentation.arch",
  ], // SR2: new showcase file, measured on this tree
  [
    "886a0e63d0ca70d06748403fb1c5255e004a0effe190fc3e5c49330e6cbc3d27", // RM9.516: a default sill is marked `sill_default` (was 6be1348e). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 6aba76a8). net room stamps and basis note (was 07ff37d4); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was 46155d99); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 8f6c88e8); SR7.73: lounger drawn along its length (was 54c46efe); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f4fbb09); SR7.37 (was 07fde798; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6f75b7ed)
    "examples/showcase/drafting-sheets.rendered.arch",
  ], // SR2: new showcase file, measured on this tree
  [
    "fab7ce4ae50bb124c0fdbaf100b0d54324af2c1be533859f02b2f614eb3db920", // RM9.516: a default sill is marked `sill_default` (was 7c4437e9). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a749d4c0). net room stamps and basis note (was 2db768ab); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was e343573a); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 0cd344e4); SR7.73: lounger drawn along its length (was ec3a4418); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 72136a1e); SR7.37 (was 59bf4eba; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 6ec7c392)
    "examples/showcase/drafting-sheets.theme-from.arch",
  ], // SR2: new showcase file, measured on this tree
  [
    "9de93ceba458aadad6f99f12364095817f88ffb3acc3ead69510800849df5f8c", // RM9.516: a default sill is marked `sill_default` (was b87003b5). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was b24128d3). net room stamps and basis note (was aa1655d8); SR7.1a review of the dims auto showcase: the sheet note no longer says outer face to outer face, which the room chains are not (was eff91b73); SR7.1a: `dims auto all` replaces the hand dims; the shed, raised beds and sun lounger moved clear of the chains (was 93251928); SR7.73: lounger drawn along its length (was 94a608bc); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was dba31cd3); SR7.37 (was 54a22336; tag fill and label mask); CV11 examples step 2 (hob landings): the stove 100 mm towards the fridge, its counters 400 and 400 mm (were 500 and 300) (was 7928cfa9)
    "examples/showcase/drafting-sheets.theme-override.arch",
  ], // SR2: new showcase file, measured on this tree
  ["f78b325e4dbb6a96c5955b086686be42d7dd92accd7799c4623b4b69c937555b", "examples/showcase/ferry-terminal.arch"], // RM9.516: a default sill is marked `sill_default` (was 7d660985). RM9.299: fridge redrawn (was ae036a3e). net room stamps and basis note (was 4907f8d6); SR7.1a: `dims auto all` replaces the hand dims; two trees smaller and moved clear of the chains (was 8444f5c7); SR2c: new showcase file, measured on this tree; re-measured after review round 1 (quay stair, core doors, balustrade a partition)
  ["bbf1c984ff87b61236077b584152d045d54400aed0187bc237b2159056811613", "examples/showcase/first-room.arch"], // net room stamps and basis note (was 848f4163); SR7.38 (was c73f0e2b; thickness figure outside its unchained wall); SR2: new showcase file, measured on this tree
  ["6daa41ed864cfde5f0cf7beb9f89d534c43f5f5749b75625d53db6534bbdd134", "examples/showcase/garden-cottage.arch"], // RM9.516: a default sill is marked `sill_default` (was f071aba6). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 835da8c9). net room stamps and basis note (was cc477f1c); SR7.1a: `dims auto rooms`, with the overall dims and the garden jamb chain kept by hand; terrace set, lounger and motorcycle moved (was 66e25b3e); SR7.73: lounger drawn along its length (was 32856312); SR7.37 (was 1b205086; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): the fridge-side counter 400 mm (was 600), the stove 200 mm along, a 400 mm counter before an 800 mm sink (was 1000) (was 7161e5ea)
  ["5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82", "examples/showcase/garden-courtyard.arch"], // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask); CV13 (was 54adc1b8): example source edited (chairs added)
  ["067cdd63786ca4f7a3cd0696f88e3237a11c9612dcb71e426d3c213f8d8db547", "examples/showcase/health-centre.arch"], // RM9.516: a default sill is marked `sill_default` (was 5bcb330a). RM9.299: fridge redrawn (was a334e747). net room stamps and basis note (was 85f34624); SR7.1a: `dims auto all` replaces the hand dims; two west trees smaller and moved clear of the chains (was 16174e47); SR7.37 (was 66eda22a; label mask); SR2: new showcase file, measured on this tree
  ["50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", "examples/showcase/kit-of-parts.arch"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093). RM9.299: dishwasher, fridge redrawn (was d3cf8af6). RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  ["50de1864dd0a5dbf282c359c2d6ea54ed2a49a55afd6faf4d4a28fd7ffd79eb0", "examples/showcase/kit-of-parts.inline.arch"], // RM9.516: a default sill is marked `sill_default` (was 4c4b7093). RM9.299: dishwasher, fridge redrawn (was d3cf8af6). RM9.133: balcony rail written out on its three free sides, none along the door (was a84c5015); Net stamp precision (was 6799f296). single rounding of room stamps (was a84c5015); net room stamps and basis note (was 043613a0); SR7.1a: `dims auto all` replaces the hand dims; the balcony's bistro set stands on the outer strip (was 20efc1a2); SR7.37 (was cfb882a2; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was f9989af0)
  ["3a82849517b2be87feaacf26f839adb6cc2a4ce37dc5ce0f48b50fc5be1b2dab", "examples/showcase/lib/bathrooms.arch"], // SR2: new showcase file, measured on this tree
  ["55be5f354a09b0b6515210be793da674401a7937cf007072e502e61516a5e0f6", "examples/showcase/lib/furniture-sets.arch"], // SR2: new showcase file, measured on this tree
  ["5e2a982bff2bf07b886814c479afddd7eca4ad23d2b138b0381a55bf12ca9165", "examples/showcase/lib/kitchens.arch"], // SR2: new showcase file, measured on this tree
  ["5b1d2ad0761ec492ebc628eadb62dfac9034ddd9f8f681d298e78495ca1ae207", "examples/showcase/library-pavilion.arch"], // RM9.516: a default sill is marked `sill_default` (was fea2963c). RM9.299: fridge redrawn (was ab9bf8a5). Net stamp precision (was 68dd8974). single rounding of room stamps (was ab9bf8a5); net room stamps and basis note (was bb81252a); SR7.1a: `dims auto all` replaces the hand dims; section A lengthened; three chairs a reading table; the room label placed (was 33ab4ccb); SR7.2: upper storey drops the lot line and its frame (was 02a33d4c); SR7.37 (was 757767d0; label mask); SR2: new showcase file, measured on this tree. RM9.45 round 4: half-up net rounding (was b8b0bc48)
  ["2e17a312a93ac1ae0b3dfd33d1859664a5ad4c2689a15a7e46209dc4dee1faa0", "examples/showcase/renovation.arch"], // RM9.516: a default sill is marked `sill_default` (was 848a7c7d). RM9.438: example source edited (was bb22ad57). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was df63aca9). net room stamps and basis note (was a907341f); SR7.1a: `dims auto all` replaces the hand dims (was 77bcc192); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2021a6aa); SR7.32 (was ef2b5e8a; re-taken in review: the in-line infill drawn its own length); SR7.37 (was 536fdcf6; label mask); SR2: new showcase file, measured on this tree; CV11 examples step 2 (hob landings): a 600 mm fridge and sink (were 700), a 400 mm counter either side of the stove (was 1c774ce9)
  ["8568f6eb92a2517dcc15900586d4189195a14fe66f61935a6136ec1b8cfd2417", "examples/showcase/riverside-house.arch"], // RM9.516: a default sill is marked `sill_default` (was 662f3280). RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 27899b44). net room stamps and basis note (was fa8e1259); SR7.1a review of the dims auto showcase: the car 150 mm west in its drive, off the site line (was 6da9b624); SR7.1a: `dims auto all` replaces the hand dims; sections A and B lengthened; car, gate, two trees and the dining set moved (was 5d158a8d); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 2b4d62bf); review of #1152: two stools on the hob-free half of the island (were three, one across from the hob); dims comment made exact (was 0e97ba07); SR7.73: lounger drawn along its length; the kitchen cooks on an `island` where a `bar_counter` stood in, its wall hob and hood gone; dims comment corrected (was de50df0b); SR7.2: upper storey drops the lot line and its frame (was d06a82fd); SR7.37 (was 739d0f70; label mask); SR2: new showcase file, measured on this tree
  ["5f2ba23ba3c94daf23d7062d6b08f67cf69a3439059980654d6d9dd60d48b192", "examples/showcase/row-houses.arch"], // RM9.516: a default sill is marked `sill_default` (was 6d6e8c88). RM1.3e: the garden doors of h2, h3 and h4 open onto fenced-in patios, so are no entrances (was 16d6229c). RM9.299: fridge redrawn (was 6294fee6). RM9.299: the bicycle redrawn (was 70350e50); net room stamps and basis note (was be73bb4f); SR7.1a: `dims auto all` replaces the hand dims; a bicycle 100 mm nearer the street (was 002760cc); SR7.2: upper storey drops the lot line and its frame (was f605e64f); SR7.37 (was c02d25fe; label mask); SR2: new showcase file, measured on this tree; SR7.8 (was 24041f74 on main): example source edited, separate chairs drawn twice round dining_table (W_SEAT_DRAWN_TWICE, SR7.8): the four chairs round each ground-floor dining_table removed; the old source gives 24041f74 with the rule out of LINT_RULES and 105cf44f with it
  ["39cb26beb93a2f3cef14e81fd83243c9771885604072a627d066dfd599daf2d6", "examples/showcase/studio-office.arch"], // RM9.516: a default sill is marked `sill_default` (was d1c4d7eb). RM9.469: rack, two pods, one WC moved off columns (was 2254dad0). RM9.299: dishwasher, fridge redrawn (was fc7069f8). net room stamps and basis note (was 40aac189); SR7.1a: `dims auto all` on A2 landscape (was A3) replaces the hand dims; its W_DRAWING_OVERFLOW is gone (was f1c37768); SR7.1e (was ed9d92cb): the sheet fit now reserves the margin its axis bubbles take past the `dims auto` chains, so `describe().sheet.drawing_fits` is false and `W_DRAWING_OVERFLOW` reports 110 mm down, as much as its A3 page grows (it grew with no warning before); SVG and lint() unchanged; SR7.37 (was fc41587c; label mask); SR2: new showcase file, measured on this tree; SR7.1h (was 9aefcf06): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first), still 110 mm down; SVG and lint() unchanged
  ["a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef", "examples/studio.arch"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); CV11-examples (was b64f7234): example source edited (hob landings added)
  ["bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
  ["cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b", "examples/tiny-house.arch"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", "examples/transit-hall.arch"], // net room stamps and basis note (was 649e39d3)
  ["00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
];

/** A 10 m square room, walled on its four edges (`walled`) or standing alone, on an optional grid. */
const plan = (statement: string, walled = true, grid?: number): string => `plan "P" {
  units mm
${grid ? `  grid ${grid}\n` : ""}${walled ? "  wall id=w exterior thickness 200 { (0,0) (10000,0) (10000,10000) (0,10000) close }\n" : ""}  room id=r at (0,0) size 10000x10000 label "R"
  ${statement}
}`;

const errors = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code}: ${d.message}`);

const pieceOf = (src: string): RFurniture =>
  resolve(parse(src).plan!).ir.elements.find((e): e is RFurniture => e.kind === "furniture")!;

/**
 * The whole surface of one plan: the drawing, `describe()` and `lint()`, without byte spans. The
 * two statements compared differ in length by the `size` clause, so every span after it moves.
 */
const surface = (src: string): string =>
  JSON.stringify([compile(src, { noCache: true }).svg, describe(src), lint(src)], (k, v) =>
    k === "span" ? undefined : v,
  );

/** The one wording the twin law allows to differ: a default's snap note names its source. */
const asTwin = (surfaceText: string): string => surfaceText.replaceAll('\\" catalogued size ', '\\" size ');

/** Every family and every alias with a footprint (an alias has its own catalogue row). */
const SIZED = FIXTURE_CATEGORIES.filter((c) => defaultFootprint(c) !== null);

/** `grid g` snapping, as the resolver does it (`ctx.snap`). */
const snapped = (v: number, g: number | undefined): number => snapToGrid(v, g ?? 0);

interface Form {
  /** The placement and any turn, written after the category. */
  placement: string;
  walled: boolean;
  /** A `grid` the plan sets; absent = none. */
  grid?: number;
  /** The plan size (or, for `against`, along × depth) the rule names, from the footprint. */
  size(fp: { along: number; depth: number }, oriented: boolean): [number, number];
  /** The quarter-turn the piece resolves to; `undefined` = none. */
  rotate?(oriented: boolean): number | undefined;
}

const ALONG = (fp: { along: number; depth: number }): [number, number] => [fp.along, fp.depth];
const ACROSS = (fp: { along: number; depth: number }): [number, number] => [fp.depth, fp.along];

/** Every placement form, with the footprint the orientation rule names for it. */
const FORMS: Form[] = [
  { placement: "at (2000,2000)", walled: true, size: ALONG, rotate: () => undefined },
  { placement: "at (2000,2000) rotate 90", walled: true, size: ACROSS, rotate: () => 90 },
  { placement: "at (2000,2000) rotate 180", walled: true, size: ALONG, rotate: () => 180 },
  { placement: "in r centered", walled: true, size: ALONG, rotate: () => undefined },
  { placement: "in r centered rotate 270", walled: true, size: ACROSS, rotate: () => 270 },
  { placement: "in r anchor top", walled: true, size: ALONG, rotate: () => undefined },
  {
    placement: "in r anchor left",
    walled: true,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 270 : undefined),
  },
  {
    placement: "in r anchor right flush",
    walled: true,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 90 : undefined),
  },
  { placement: "in r anchor left", walled: false, size: ALONG, rotate: () => undefined },
  { placement: "in r anchor left rotate 90", walled: false, size: ACROSS, rotate: () => 90 },
  // A corner walled on both edges: the rotate-0 footprint, and the existing derivation reads its shape.
  { placement: "in r anchor bottom-right", walled: true, size: ALONG },
  { placement: "against wall w segment 0 offset 3000 in r", walled: true, size: ALONG },
  { placement: "against r.left offset 3000", walled: true, size: ALONG },
  // Under a grid. 100 moves many footprints and zeroes none; 300 zeroes ten, which have no twin.
  { placement: "at (2000,2000)", walled: true, grid: 100, size: ALONG, rotate: () => undefined },
  { placement: "at (2000,2000) rotate 90", walled: true, grid: 300, size: ACROSS, rotate: () => 90 },
  { placement: "in r centered", walled: true, grid: 300, size: ALONG, rotate: () => undefined },
  {
    placement: "in r anchor right flush",
    walled: true,
    grid: 300,
    size: (fp, o) => (o ? ACROSS(fp) : ALONG(fp)),
    rotate: (o) => (o ? 90 : undefined),
  },
  { placement: "in r anchor left", walled: false, grid: 100, size: ALONG, rotate: () => undefined },
  // `against` under a grid (CO.1): 200 moves many footprints and zeroes a side of some (a mirror's 50 mm depth).
  { placement: "against wall w segment 0 offset 3000 in r", walled: true, grid: 200, size: ALONG },
  { placement: "against r.left offset 3000", walled: true, grid: 100, size: ALONG },
];

const formName = (f: Form): string =>
  `${f.placement}${f.walled ? "" : " (no walls)"}${f.grid ? ` on grid ${f.grid}` : ""}`;

/** Does the grid take a side of this footprint (as the form lays it) to 0? */
const zeroed = (c: string, f: Form): boolean =>
  f.size(defaultFootprint(c)!, orientationMatters(c)).some((v) => snapped(v, f.grid) <= 0);

/** `furniture <c> <placement>` with the size the rule names written out, before any turn clause. */
const written = (c: string, f: Form, oriented: boolean): string => {
  const [w, h] = f.size(defaultFootprint(c)!, oriented);
  const turn = /\s(rotate \d+)$/.exec(f.placement);
  const place = turn ? f.placement.slice(0, turn.index) : f.placement;
  return `furniture ${c} ${place} size ${w}x${h}${turn ? ` ${turn[1]}` : ""}`;
};

suite("the law: every example compiles as it did", () => {
  it("the table covers every example", () => {
    expect(BASELINE.map((r) => r[1])).toEqual(archFilesUnder(ROOT, "examples"));
  });
  for (const [digest, file] of BASELINE) {
    it(file, () => {
      const src = readFileSync(join(ROOT, file), "utf8");
      expect(surfaceDigest(API, src, join(ROOT, file))).toBe(digest);
    }, 30_000);
  }
});

suite("every family with a footprint, under every placement, without a size", () => {
  it("the families are real (so a green run cannot be vacuous)", () => {
    expect(SIZED.length).toBeGreaterThan(70);
    expect(SIZED.some((c) => orientationMatters(c))).toBe(true);
    expect(SIZED.some((c) => !orientationMatters(c))).toBe(true);
    // Aliases are in, and a grid row reaches a zeroed footprint (each grid row checks a moved one).
    expect(SIZED).toContain("toilet");
    const grid = FORMS.filter((f) => f.grid);
    expect(grid.some((f) => SIZED.some((c) => zeroed(c, f)))).toBe(true);
    const againstGrid = grid.filter((f) => f.placement.startsWith("against"));
    expect(againstGrid.some((f) => SIZED.some((c) => zeroed(c, f)))).toBe(true);
  });

  for (const f of FORMS) {
    it(`${formName(f)}: no error, and the footprint the rule names`, () => {
      for (const c of SIZED) {
        if (zeroed(c, f)) continue; // the zero rows below
        const src = plan(`furniture ${c} ${f.placement}`, f.walled, f.grid);
        expect(errors(src), c).toEqual([]);
        if (f.placement.startsWith("against")) continue; // its own resolved frame, pinned elsewhere
        const o = orientationMatters(c);
        const p = pieceOf(src);
        const [w, h] = f.size(defaultFootprint(c)!, o);
        expect([p.size.w, p.size.h], c).toEqual([snapped(w, f.grid), snapped(h, f.grid)]);
        if (f.rotate) expect(p.rotate, c).toBe(f.rotate(o));
      }
    });

    it(`${formName(f)}: the same surface as the size written out`, () => {
      let moved = 0;
      for (const c of SIZED) {
        if (zeroed(c, f)) continue;
        const o = orientationMatters(c);
        const bare = plan(`furniture ${c} ${f.placement}`, f.walled, f.grid);
        const full = plan(written(c, f, o), f.walled, f.grid);
        expect(errors(full), c).toEqual([]);
        const b = surface(bare);
        if (b.includes('\\" catalogued size ')) moved++;
        expect(asTwin(b), c).toBe(surface(full));
      }
      // On a grid the note really is reached (so the allowed wording is not vacuous); off one, never.
      if (f.grid) expect(moved).toBeGreaterThan(0);
      else expect(moved).toBe(0);
    }, 60_000);

    if (f.grid && !f.placement.startsWith("against"))
      it(`${formName(f)}: a footprint the grid takes to 0 is one E_FURN_SIZE`, () => {
        const hit = SIZED.filter((c) => zeroed(c, f));
        for (const c of hit) {
          const [w, h] = f.size(defaultFootprint(c)!, orientationMatters(c));
          const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled, f.grid), {
            noCache: true,
          }).diagnostics.filter((d) => d.severity === "error");
          expect(
            ds.map((d) => `${d.code}: ${d.message}`),
            c,
          ).toEqual([
            `E_FURN_SIZE: Furniture "${c}_1" has no positive size: its catalogued ${w}x${h} snaps to ` +
              `${snapped(w, f.grid)}x${snapped(h, f.grid)} on \`grid ${f.grid}\``,
          ]);
        }
      });

    if (f.grid && f.placement.startsWith("against"))
      it(`${formName(f)}: a footprint the grid takes to 0 is no error, one W_GRID_SNAPPED naming the side`, () => {
        const hit = SIZED.filter((c) => zeroed(c, f));
        if (f.grid === 200) expect(hit).toContain("mirror"); // the row's reason to exist
        for (const c of hit) {
          const [w, h] = f.size(defaultFootprint(c)!, orientationMatters(c));
          const [sw, sh] = [snapped(w, f.grid), snapped(h, f.grid)];
          const side = sh <= 0 ? "depth" : "along";
          const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled, f.grid), { noCache: true }).diagnostics;
          expect(
            ds.filter((d) => d.severity === "error"),
            c,
          ).toEqual([]);
          expect(
            ds.filter((d) => d.code === "W_GRID_SNAPPED").map((d) => d.message),
            c,
          ).toEqual([
            `Furniture "${c}_1" catalogued size ${w} x ${h} was snapped to ${sw} x ${sh} by \`grid ${f.grid}\`: ` +
              `its ${side} ${side === "depth" ? h : w} snaps to 0`,
          ]);
          // A written size that snaps to 0 under `against` is still the error it always was.
          const twin = compile(plan(written(c, f, orientationMatters(c)), f.walled, f.grid), { noCache: true });
          expect(
            twin.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
            c,
          ).toEqual(["E_FURN_SIZE"]);
        }
      });
  }
});

suite("the orientation rule, on a WC (400 along x 700 deep)", () => {
  const wc = (statement: string, walled = true) => pieceOf(plan(`furniture wc ${statement}`, walled));
  const turn = (p: RFurniture) => ({ w: p.size.w, h: p.size.h, rotate: p.rotate ?? 0 });

  it("`at` is the footprint back north at rotate 0, turned by a written `rotate`", () => {
    expect(turn(wc("at (1000,1000)"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("at (1000,1000) rotate 90"))).toEqual({ w: 700, h: 400, rotate: 90 });
    expect(turn(wc("at (1000,1000) rotate 270"))).toEqual({ w: 700, h: 400, rotate: 270 });
    expect(turn(wc("at (1000,1000) rotate 180"))).toEqual({ w: 400, h: 700, rotate: 180 });
  });

  it("`in … anchor <edge>` puts the back on the one walled edge the anchor names", () => {
    expect(turn(wc("in r anchor top"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor right"))).toEqual({ w: 700, h: 400, rotate: 90 });
    expect(turn(wc("in r anchor bottom"))).toEqual({ w: 400, h: 700, rotate: 180 });
    expect(turn(wc("in r anchor left"))).toEqual({ w: 700, h: 400, rotate: 270 });
    // The back really is on that wall: no back-to-room warning.
    const src = plan("furniture wc in r anchor right flush");
    expect(lint(src).map((d) => d.code)).not.toContain("W_FIXTURE_BACK_TO_ROOM");
  });

  it("with no walled edge, or a written turn, the rotate-0 footprint stands, turned by that turn", () => {
    expect(turn(wc("in r anchor right", false))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor right rotate 270"))).toEqual({ w: 700, h: 400, rotate: 270 });
    expect(turn(wc("in r centered"))).toEqual({ w: 400, h: 700, rotate: 0 });
  });

  it("a corner walled on both edges keeps the rotate-0 footprint and backs onto the edge it fits", () => {
    expect(turn(wc("in r anchor top-right"))).toEqual({ w: 400, h: 700, rotate: 0 });
    expect(turn(wc("in r anchor bottom-left"))).toEqual({ w: 400, h: 700, rotate: 180 });
  });

  it("a rectilinear ring room takes the same rule", () => {
    const src = `plan "P" {
  units mm
  room id=r polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) label "L"
  walls from rooms exterior 200 partition 100
  furniture wc in r anchor left
}`;
    expect(errors(src)).toEqual([]);
    expect(turn(pieceOf(src))).toEqual({ w: 700, h: 400, rotate: 270 });
  });

  it("`facing` reads the rotate-0 footprint; a turn onto its short side is E_FACING_TRANSPOSED", () => {
    const src = (target: string) =>
      plan(`furniture id=t table at (${target}) size 800x800\n  furniture wc at (4800,4650) facing t`, false);
    expect(errors(src("4600,7000"))).toEqual([]); // the front (south) points at it: no turn
    const east = errors(src("8000,4600"));
    expect(east).toHaveLength(1);
    expect(east[0]).toMatch(/^E_FACING_TRANSPOSED: .*write `size 700x400`$/);
  });
});

suite("a kind with no footprint: the message says why", () => {
  const PLACEMENTS = [
    "at (2000,2000)",
    "in r centered",
    "in r anchor top",
    "against wall w segment 0 in r",
    "against r.top",
  ];

  it("a catalogued kind with no footprint names its kind", () => {
    expect(defaultFootprint("sofa")).toBeNull();
    for (const p of PLACEMENTS) {
      const ds = compile(plan(`furniture sofa ${p}`), { noCache: true }).diagnostics.filter(
        (d) => d.code === "E_FURN_SIZE",
      );
      expect(ds, p).toHaveLength(1);
      expect(ds[0]!.message, p).toBe(
        'Furniture "sofa_1" needs a `size WxH`: a sofa has no catalogued footprint to default to',
      );
      expect(ds[0]!.hints?.[0], p).toMatch(/under any placement/);
    }
  });

  it("an uncatalogued word says it is not catalogued", () => {
    const ds = compile(plan("furniture hammock at (2000,2000)"), { noCache: true }).diagnostics.filter(
      (d) => d.code === "E_FURN_SIZE",
    );
    expect(ds.map((d) => d.message)).toEqual([
      'Furniture "hammock_1" needs a `size WxH`: "hammock" is not a catalogued fixture, so it has no footprint to default to',
    ]);
  });

  it("never claims a missing footprint for a kind that has one, under any placement", () => {
    for (const c of SIZED)
      for (const f of FORMS.filter((x) => !x.grid)) {
        const ds = compile(plan(`furniture ${c} ${f.placement}`, f.walled), { noCache: true }).diagnostics;
        expect(
          ds.filter((d) => d.code === "E_FURN_SIZE"),
          `${c} ${f.placement}`,
        ).toEqual([]);
      }
  }, 30_000);
});
