/**
 * `arc` edges inside a `room polygon` ring (card ARC2, `archlang-lab/plans/arc2-room-arcs.md` §4).
 *
 * ## The byte-identity law
 *
 * A plan with no `arc` in a room ring renders, describes, lints and diagnoses exactly as before the
 * form existed. Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG,
 * `describe()`, `lint()` and `compile().diagnostics`, since the form reaches the resolver),
 * **measured against `src/` at `ececc428`** (`refactor/arc2-room-ring-seam`, the tree this form is
 * built on; `main` at `64875946` is the same tree), extracted by `git archive` and its own copy of this digest body run against it. The set
 * is every plan of `examples/` and `test/fixtures/`: none writes an arc in a room ring, and none
 * moved. Cross-check that the body is the sanctioned one: `examples/accessible.arch`'s row is
 * character for character the one `wall-status-byte-identity.test.ts` carries.
 *
 * Beyond these pins, the PR's corpus sweep (695 sources: these directories, `test/recovery-corpus`,
 * `eval/`, and every `arch` fence of `docs/`, `README.md` and `spec.llm.md`) hashed SVG, diagnostics,
 * DXF, ASCII, `describe()`, `lint()` under every profile, Plan JSON, the step count and the 3D
 * scene, warnings and mesh: 0 of 10,110 moved, and a planted change moved rows, so it can fail.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import {
  applyFixes,
  compile,
  describe as describePlan,
  format,
  lint,
  type PlanJson,
  planFromJson,
  planToJson,
  resolvePlan,
  toDxf,
  validateIntent,
} from "../src/index.js";
import type { RRoom } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeVirtualWorld } from "../src/world.js";
import { roomAreaMm2 } from "../src/geometry/room-ring.js";
import { polygonArea, polygonLabelPoint } from "../src/geometry/polygon.js";
import { ringWithArcs } from "../src/geometry/polygon-extra.js";
import { loopWinding } from "../src/geometry/band.js";
import { clearNetAreaMemo, memoRoomNetAreaMm2, withNetAreaBudget } from "../src/analyze/net-area-memo.js";
import { ROOM_ARC_FULL_STEP_RADIUS_MM, ROOM_ARC_MAX_SAG_MM } from "../src/elements/room.js";
import { ROOM_CONTAINMENT_SLACK_MM } from "../src/analyze/rooms.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics, sha256 } from "./helpers/byte-identity-digest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/**
 * SHA-256 of `test/floor-unassigned/bay-bungalow-arc-living.arch`'s Plan JSON and DXF, an arc room
 * through both, measured when the canonical ring landed (review round 1). A move is a finding.
 * The DXF was re-taken once, when the overall chain stopped ending at the living room's arc apex:
 * its vertical overall DIMENSION reads 12250 (outer face -125 to 12125) where it read 12858.81,
 * and nothing else in the file moved.
 * The Plan JSON was re-taken once, when the ring's quarter points became exact (card SR8.1): the
 * living room's bay apex, its arc's 270° point, reads `floor_polygon` x 3900 (the arc's centre x)
 * where it read 3899.9999999999995 (`Math.cos(3π/2)` is not 0). Putting the old x back into the
 * new payload reproduces the old pin `7a05624e…5b33`; nothing else moved, and the DXF did not.
 * The DXF was re-taken by card RM4.3: every `LAYER` record carries its lineweight (group 370);
 * without that pair it reproduces the old pin `074645f2…d00c`. Re-taken again for the HEADER's
 * `$LWDISPLAY` 1; without that pair it is the previous pin `93fcad61…`.
 * The DXF was re-taken by card RM4.3d, when it became a complete AutoCAD 2000 file: with its handles,
 * owners, subclass markers and the added tables, rows, sections and `$HANDSEED` removed (table counts
 * recounted), it reproduces the previous pin `73f3984a…4988`.
 * Re-taken by card RM4.3b: each pattern HATCH carries its definition lines, its own lineweight (370) and
 * the SVG's scale (41). With each HATCH's 370 removed, 41 set back to 1, 52 to 0 and 78 to 0 without its
 * lines (every hatch here is scale 1, angle 0), it reproduces the previous pin `326eeb6b…`.
 * Re-taken by card RM4.3f: the reserved blocks' BLOCK and ENDBLK moved from `A-WALL-EXTR` to layer `0`;
 * with that undone it reproduces the previous pin `90e952c9…` (`test/dxf-pin-projection.test.ts`).
 */
const PLAN_JSON_PIN = "9d3161b4b9811e0c95e4a7a969c6c9599740456df001424b4e436095a5dbc024";
// RM9.45: net stamps and updated note (was 34709126); the Bay Bungalow sheet gained one area-basis note (was 6d9f136e; dxf-pin-projection.test.ts).
const DXF_PIN = "e00775b9b0f1f40d05c308e56d4f01d67f8d6afeea320e2ce63766cad3506c1d"; // RM4.2 (J18): a cased opening is a block, at the point RM9.520 moves onto the wall's line; with its blocks taken off it is the previous digest (was 4b58f405). RM9.536: no line across a doorway; extents and view; with that undone it is the previous digest (`test/dxf-pin-projection.test.ts`) (was 59907e7a). RM9.520: the opening on the bay moves 22 mm onto its arc (was 59907e7a). RM9.299: fridge redrawn (was b08eaba3). net room stamps and basis note (was 34709126)

/** An `arc` clause inside a `room … polygon` statement (one line, as every corpus room is written). */
const ARC_IN_RING = /\broom\b[^\n]*\bpolygon\b[^\n]*\barc\s*\(/;

/** Measured at `ececc428` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"], // net room stamps and basis note (was 5f69fe78)
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229). RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"], // CV11-examples (was a0341285): example source edited (hob landings added)
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf); CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
  ["examples/showcase/garden-courtyard.arch", "5845f0d3682e756f0c48a8d9cfb283dbee2e38d79e1c9e9be35c3728323e1b82"], // RM9.299: fridge redrawn (was 8a2d4f86). net room stamps and basis note (was 1907b70b); SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3)
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); CV11-examples (was 92a71843): example source edited (hob landings added)
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"], // net room stamps and basis note (was 32dad3e2)
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"], // net room stamps and basis note (was ce81264e)
  [
    "test/fixtures/corner-window/corner-window.arch",
    "8c3c7fa9edf09e09cad0782d369e48640a74129fe90a848785c0a45bc2b12cfb", // RM9.516: a default sill is marked `sill_default` (was 134a5edb). net room stamps and basis note (was b6b2c4f4); SR7.37 (was 8318594d; tag fill)
  ],
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007). net room stamps and basis note (was 9f4ad453)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"], // RM9.299: fridge redrawn (was 25edd3ce). Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0)
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"], // net room stamps and basis note (was 33a377ed)
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"], // net room stamps and basis note (was 1d4aaeba)
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"], // net room stamps and basis note (was e5bebcb2)
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"], // net room stamps and basis note (was e52a2d0d)
  ["test/fixtures/gaps/gaps.arch", "b42feceb3890f3743475638b1b0a182ba05e2542b722bf158ea7ad165530aa54"], // net room stamps and basis note (was 757e8cea); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 055a1379); SR7.37 (was 179bce35; label mask)
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"], // net room stamps and basis note (was 23d883d8)
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"], // net room stamps and basis note (was 8a18c466)
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"], // net room stamps and basis note (was 5178ac32)
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f). net room stamps and basis note (was 3c4ca1f8)
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"], // net room stamps and basis note (was 9ab39419); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c)
  ["test/fixtures/section/marks.arch", "41c9abd32fe47810e156cbb8d921ee9d1681095643e8b9feb3f56f2fbf8f4b1f"], // RM9.516: a default sill is marked `sill_default` (was 2d8efdce). net room stamps and basis note (was 0a55c674); CV-F1 (was f3f86bd0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["test/fixtures/shared-grid/shared-grid.arch", "26c58f07943d2a8c94f9bd245d7d6663d7dbd1f419ceeab4830a2c0fac6fc53c"], // net room stamps and basis note (was 13b94a1b)
  ["test/fixtures/sheet-text/sheet-text.arch", "f62dd4525ab22f1bfd83d854b8ff8de590509c6ea03df85466269091e29fe07e"], // RM1.5b: a printed negative half rounds away from zero (was 31fdd59a). net room stamps and basis note (was 560030a5); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 08e703cd); SR7.1+SR7.38 (was 2c4d21fa; chains off the ground; thickness figure outside); SR7.37 (was 897cb42b; tag fill and label mask)
  ["test/fixtures/slab-clear/levels.arch", "301bede0c0e5a782c2e66b59ec2681d580cf28a638106470b6b2befe860f715a"], // RM1.5b: a printed negative half rounds away from zero (was 86961eef). net room stamps and basis note (was 336af332)
  ["test/fixtures/slab-clear/single.arch", "065fe3fdf04851b6813c11db93514a2f56c323f96fb8aa9d28487897c69e9ee5"], // net room stamps and basis note (was 00da85f6)
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"], // net room stamps and basis note (was 13122e9c)
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b). RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  ["test/fixtures/wall-closure/annex-garage.arch", "a33e369c4a64942c6b9de8069ae6290b2f4c56dff99ffe53331ea747c9ab1492"], // RM1.5b: a printed negative half rounds away from zero (was 5654674b). net room stamps and basis note (was 0cc9b782)
  ["test/fixtures/wall-closure/annex-porch.arch", "667548115b384b2a44b4e1358f175cadb0d34068c90e63de22f5e5bea9add30d"], // net room stamps and basis note (was 4ba3a56b)
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "af70c2f171a8e8f7b8b1f3f3b2cf3ccaafc18c7461a6b839891cdef397a95d53",
  ], // net room stamps and basis note (was 96be1fd8)
  ["test/fixtures/wall-closure/not-fence.arch", "692d41643167f965d0a9a9c755a23e49c12f2565e07a5992c4e0bb6ae686cc90"], // net room stamps and basis note (was fe296e92)
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "b70325de47ac21807e11a59169cc72d5763337e47aa628ee136e2d21f1d85a58",
  ], // net room stamps and basis note (was 37b6b432)
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "ca3f8787dce1efca5f6ace3fdaec1b5f39e3194bf7b7d2bbc75b9c9a423436f3",
  ], // net room stamps and basis note (was 1bc3a623)
  ["test/fixtures/wall-closure/not-parapet.arch", "6ffdfe76d8f3b348764a6aa6ec44528a54e030f4f7ba1f29e42421c9240ab49a"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 09a267a1). net room stamps and basis note (was 859c140e)
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "8aee8021dc7a51d673ec2d4a187fab097502300f512bc631709856c7ba8f98b3", // RM1.5b: a printed negative half rounds away from zero (was 1e494d56)
  ], // net room stamps and basis note (was 2c2f8ffe)
  ["test/fixtures/wall-closure/open-ring.arch", "374e2a82ba103c693877d8a07105888032a228901993004b01709efa65764785"], // net room stamps and basis note (was ebbd2dcc)
  ["test/fixtures/window-kinds/window-kinds.arch", "c94fbf76343d73984f5e64c9719791e59e2fb5d0c09967e4d677569cf9d54e74"], // RM9.516: a default sill is marked `sill_default` (was 3aed9e39). net room stamps and basis note (was 966eed64); SR7.37 (was b9512ce7; tag fill)
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"], // net room stamps and basis note (was 392675a2)
];

suite("arc edges in a room ring — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the form existed",
    (path, digest) => {
      const src = readFileSync(join(ROOT, path), "utf8");
      expect(ARC_IN_RING.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});

const plan = (...body: string[]): string => ['plan "A" {', "  units mm", ...body, "}"].join("\n");
const roomOf = (src: string, id: string): RRoom => {
  const { ir, diagnostics } = resolvePlan(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === id)!;
};
const codes = (src: string): string[] => compile(src).diagnostics.map((d) => d.code ?? "");
const lintCodes = (src: string): string[] => lint(src).map((d) => d.code ?? "");

/** A semicircle on the chord (0,0)–(4000,0): the closing edge curved, the repeated vertex dropped. */
const SEMICIRCLE = plan('  room id=s polygon (0,0) (4000,0) arc (0,0) radius 2000 cw label "Apse"');
/** A 4000 square with a semicircle on its east side. */
const BOWED = plan('  room id=b polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) label "Bow"');

suite("the exact floor", () => {
  it("a semicircle's area is πR²/2 in closed form, not its tessellation's chordal figure", () => {
    const r = roomOf(SEMICIRCLE, "s");
    const exact = (Math.PI * 2000 * 2000) / 2;
    expect(Math.abs(roomAreaMm2(r) - exact) / exact).toBeLessThan(1e-9);
    expect(polygonArea(r.poly!)).toBeLessThan(exact - 1000);
    // The ring is closed by its arc: two vertices, two edges, no repeated first vertex.
    expect(r.edges!.map((e) => e.t)).toEqual(["line", "arc"]);
    const s = describePlan(SEMICIRCLE).rooms[0]!;
    expect(s.area_m2).toBe(6.28);
    expect(s.floor_polygon).toEqual([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    expect(s.floor_arcs).toEqual([
      { from: { x: 4000, y: 0 }, to: { x: 0, y: 0 }, center: { x: 2000, y: 0 }, r: 2000, sweep: Math.PI },
    ]);
    // The bulge is south of the chord (clockwise on the sheet, travelling west): the extent is exact.
    expect([r.at, r.size]).toEqual([
      { x: 0, y: 0 },
      { w: 4000, h: 2000 },
    ]);
    expect(compile(SEMICIRCLE).svg).toContain("6.3 m²");
  });

  it("a square bowed by a semicircle is its square plus πR²/2, and is drawn with a true arc", () => {
    const r = roomOf(BOWED, "b");
    const exact = 16_000_000 + (Math.PI * 2000 * 2000) / 2;
    expect(Math.abs(roomAreaMm2(r) - exact) / exact).toBeLessThan(1e-9);
    expect(describePlan(BOWED).rooms[0]!.area_m2).toBe(22.28);
    expect(compile(BOWED).svg).toMatch(/<path d="M 0,0 L 4000,0 A 2000 2000 0 0 1 [^"]*" fill=/);
    expect(r.size).toEqual({ w: 6000, h: 4000 });
  });

  it("charges the tessellation it builds to the step meter", () => {
    const steps = (src: string): number => {
      const world = makeVirtualWorld({});
      return evaluationSteps(
        resolveAll(link(parse(src, BUILTIN_REGISTRY).plan!, world, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, world),
      );
    };
    const straight = plan("  room id=s polygon (0,0) (4000,0) (2000,-2000)");
    expect(Number.isFinite(steps(SEMICIRCLE))).toBe(true);
    expect(steps(SEMICIRCLE)).toBeGreaterThan(steps(straight));
  });

  it("re-emits the clause through `arch fmt`, a fixed point", () => {
    const once = format(BOWED);
    expect(once).toContain("arc (4000, 4000) radius 2000 cw");
    expect(format(once)).toBe(once);
    expect(compile(once).svg).toBe(compile(BOWED).svg);
  });
});

suite("turned and mirrored (D4)", () => {
  const placed = (xf: string): string =>
    plan(
      "  component apse() {",
      '    room id=s polygon (0,0) (4000,0) (4000,3000) arc (0,3000) radius 2000 cw label "Apse"',
      "  }",
      `  place apse() as g at (20000,20000)${xf}`,
    );
  const factsOf = (xf: string) => {
    const src = placed(xf);
    const s = describePlan(src).rooms[0]!;
    return {
      area: s.area_m2,
      net: s.net_area_m2,
      arcs: s.floor_arcs!.map((a) => ({ r: a.r, sweep: a.sweep })),
      diagnostics: compile(src).diagnostics.map((d) => d.code),
      lint: lintCodes(src),
    };
  };
  const base = factsOf("");
  for (const rot of [0, 90, 180, 270])
    for (const mirror of ["", " mirror x"]) {
      it(`rotate ${rot}${mirror}: the same area, arc, diagnostics and lint, its sweep flipped by a mirror only`, () => {
        const f = factsOf(`${rot ? ` rotate ${rot}` : ""}${mirror}`);
        expect(f.area).toBe(base.area);
        expect(f.net).toBe(base.net);
        expect(f.arcs.map((a) => a.r)).toEqual(base.arcs.map((a) => a.r));
        expect(f.arcs.map((a) => a.sweep)).toEqual(base.arcs.map((a) => (mirror ? -a.sweep : a.sweep)));
        expect(f.diagnostics).toEqual(base.diagnostics);
        expect(f.lint).toEqual(base.lint);
      });
    }
});

/** Two rooms either side of an R9000 curved partition (the plan the W_BOUNDARY_NO_WALL case reads). */
const PARTITION_BODY = (indent: string): string[] =>
  [
    "wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
    "wall partition thickness 100 { (0,6000) arc (16000,6000) radius 9000 cw }",
    'room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 9000 ccw label "Office" uses office',
    'room id=s polygon (0,6000) arc (16000,6000) radius 9000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
    "door on shell at 2000 width 900",
  ].map((l) => indent + l);

const adjacency = (src: string): Array<[string, string[]]> =>
  describePlan(src).rooms.map((r) => [r.id, [...r.adjacent].sort()]);

suite("rooms that share a curve share its vertices: no overlap, and adjacent (canonical ring)", () => {
  it("the R9000 partition's two rings hold the same vertices along it, bit for bit", () => {
    const src = plan(...PARTITION_BODY("  "));
    const n = roomOf(src, "n").poly!;
    const s = roomOf(src, "s").poly!;
    const key = (p: { x: number; y: number }): string => `${p.x}|${p.y}`;
    const shared = n.filter((p) => s.some((q) => key(q) === key(p)));
    // Both arc ends and every interior vertex (at k · 7.5° about the centre).
    expect(shared.length).toBe(roomOf(src, "n").poly!.length - 2);
    expect(compile(src).diagnostics).toEqual([]);
  });

  for (const at of ["(0,0)", "(20000,20000)", "(12345,6789)", "(-7000,300)"])
    for (const rot of ["", " rotate 90", " rotate 180", " rotate 270"])
      for (const mirror of ["", " mirror x"]) {
        it(`placed at ${at}${rot}${mirror}: no diagnostic, and the two rooms adjacent`, () => {
          const src = plan(
            "  component u() {",
            ...PARTITION_BODY("    "),
            "  }",
            `  place u() as g at ${at}${rot}${mirror}`,
          );
          expect(compile(src).diagnostics).toEqual([]);
          expect(adjacency(src)).toEqual([
            ["g.n", ["g.s"]],
            ["g.s", ["g.n"]],
          ]);
        });
      }

  it("one room against two on the other side of an R10000 curve, split on it at the apex", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall id=p partition thickness 100 { (0,6000) arc (16000,6000) radius 10000 cw }",
      "  wall id=q partition thickness 100 { (8000,0) (8000,2000) }",
      '  room id=nw polygon (0,0) (8000,0) (8000,2000) arc (0,6000) radius 10000 ccw label "Office" uses office',
      '  room id=ne polygon (8000,0) (16000,0) (16000,6000) arc (8000,2000) radius 10000 ccw label "Study" uses office',
      '  room id=s polygon (0,6000) arc (16000,6000) radius 10000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(codes(src)).not.toContain("W_ROOM_OVERLAP");
    expect(adjacency(src)).toEqual([
      ["nw", ["ne", "s"]],
      ["ne", ["nw", "s"]],
      ["s", ["ne", "nw"]],
    ]);
  });

  it("a curve one room splits in two arcs and the other writes as one is no overlap", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall id=p partition thickness 100 { (0,6000) arc (16000,6000) radius 10000 cw }",
      '  room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 10000 ccw label "Office" uses office',
      '  room id=s polygon (0,6000) arc (2000,4000) radius 10000 cw arc (16000,6000) radius 10000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(codes(src)).not.toContain("W_ROOM_OVERLAP");
    expect(adjacency(src)).toEqual([
      ["n", ["s"]],
      ["s", ["n"]],
    ]);
  });

  it("a half-annulus sharing its inner arc with a `room circle`, and dims auto's two radii", () => {
    const src = plan(
      "  dims auto",
      "  wall exterior thickness 200 { (2000,5000) arc (8000,5000) radius 3000 cw arc (2000,5000) radius 3000 cw }",
      '  room id=drum circle at (5000,5000) radius 3000 label "Drum" uses living',
      '  room id=amb polygon (0,5000) arc (10000,5000) radius 5000 cw (8000,5000) arc (2000,5000) radius 3000 ccw label "Ambulatory" uses hall',
    );
    expect(compile(src).diagnostics).toEqual([]);
    expect(adjacency(src)).toEqual([
      ["drum", ["amb"]],
      ["amb", ["drum"]],
    ]);
    // One leader per (centre, radius): the wall's R3000 (the room's inner arc shares it), the room's R5000.
    const svg = compile(src).svg;
    expect(svg.match(/>R3000</g)).toHaveLength(1);
    expect(svg.match(/>R5000</g)).toHaveLength(1);
  });
});

suite("readers of the summary follow the curve", () => {
  /** A crescent: two arcs between two vertices, its box centre off its floor. */
  const CRESCENT = plan('  room id=c polygon (0,0) arc (4000,0) radius 2000 cw arc (0,0) radius 2100 ccw label "Moon"');

  it("the naming point of a two-vertex crescent is on its floor, never its box centre", () => {
    const s = describePlan(CRESCENT).rooms[0]!;
    const edges = roomOf(CRESCENT, "c").edges!;
    const pt = polygonLabelPoint(ringWithArcs(s.floor_polygon, s.floor_arcs));
    expect(loopWinding(edges, pt)).not.toBe(0);
    expect(loopWinding(edges, { x: s.bbox.x + s.bbox.w / 2, y: s.bbox.y + s.bbox.h / 2 })).toBe(0);
  });

  it("an intent's roomDimensions refuses an arc-edged room: no single width or depth", () => {
    const bath = plan(
      '  room id=bath polygon (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) label "Bath" uses bath',
    );
    const r = validateIntent(bath, { roomDimensions: [{ room: "Bath", depthMm: { max: 3500, source: "x" } }] });
    expect(r.ok).toBe(false);
    expect(r.measures!.map((m) => [m.path, m.reason, m.pass])).toEqual([
      ["/roomDimensions/0/depthMm", "room-not-rectangular", false],
    ]);
  });
});

suite("bounded and pinned", () => {
  it("a bulge's centre past the modelling range is E_OUT_OF_RANGE, even with its vertices in range", () => {
    const d = compile(
      plan("  room id=f polygon (0,0) (1000,0) arc (1000,1000) radius 40000000 cw (0,1000)"),
    ).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("a label pinned in the bulge is on the floor; past the curve it is outside", () => {
    const at = (p: string) =>
      codes(plan(`  room id=b polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000) label "Bow" at ${p}`));
    expect(at("(5500,2000)")).toEqual([]);
    expect(at("(6100,2000)")).toEqual(["W_ROOM_LABEL_OUTSIDE"]);
  });

  it("the net-area memo tells an arc ring from its own tessellation (the key holds the arcs)", () => {
    const bay = roomOf(BOWED, "b");
    clearNetAreaMemo();
    const [exact, chordal] = withNetAreaBudget(() => [
      memoRoomNetAreaMm2(bay, []),
      memoRoomNetAreaMm2({ ...bay, edges: undefined }, []),
    ]);
    expect(exact).toBe(roomAreaMm2(bay));
    expect(chordal).toBe(polygonArea(bay.poly!));
    expect(chordal).not.toBe(exact);
  });

  it("translating the plan moves no describe() fact but its coordinates (the nav grid's frame)", () => {
    const facts = (at: string) => {
      const d = describePlan(plan("  component u() {", ...PARTITION_BODY("    "), "  }", `  place u() as g at ${at}`));
      return { rooms: d.rooms.map((r) => [r.area_m2, r.net_area_m2, r.adjacent]), circulation: d.circulation };
    };
    expect(facts("(123450,67890)")).toEqual(facts("(0,0)"));
  });

  it("pins the Bay Bungalow's Plan JSON and DXF (an arc room through both)", () => {
    const fx = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
    expect(sha256(JSON.stringify(planToJson(fx).json))).toBe(PLAN_JSON_PIN);
    expect(sha256(toDxf(compile(fx).scene!))).toBe(DXF_PIN);
  });
});

suite("Plan JSON", () => {
  const roundTrips = (src: string): string => {
    const { json, diagnostics } = planToJson(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const { source, diagnostics: back } = planFromJson(json as PlanJson);
    expect(back.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(source!).svg).toBe(compile(src).svg);
    expect(JSON.stringify(describePlan(source!).rooms)).toBe(JSON.stringify(describePlan(src).rooms));
    return source!;
  };

  it("lists the written vertices and one `arcs` entry per edge (null where straight), and round-trips", () => {
    const room = planToJson(SEMICIRCLE).json!.rooms[0]!;
    expect(room.polygon).toEqual([
      { x: 0, y: 0 },
      { x: 4000, y: 0 },
    ]);
    // Edge 1 runs from the second vertex back to the first: the closing edge.
    expect(room.arcs).toEqual([null, { radius: 2000, dir: "cw" }]);
    // A straight ring carries no `arcs` key, as before.
    expect("arcs" in planToJson(plan("  room id=t polygon (0,0) (4000,0) (0,3000)")).json!.rooms[0]!).toBe(false);
    expect(roundTrips(SEMICIRCLE)).toContain("polygon (0,0) (4000,0) arc (0,0) radius 2000 cw");
    expect(roundTrips(BOWED)).toContain("polygon (0,0) (4000,0) arc (4000,4000) radius 2000 cw (0,4000)");
  });

  it("round-trips a bay room walled along its curve (the language reference's example)", () => {
    // Not the whole Bay Bungalow: its `room circle` snug is a known Plan JSON gap (`test/tables/plan-json-gaps.ts`).
    roundTrips(
      plan(
        "  wall id=shell exterior thickness 250 {",
        "    (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) close",
        "  }",
        '  room id=living polygon (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800) label "Living" uses living',
        "  door on shell at 12000 width 900",
        "  window on shell at 4100 width 1600",
      ),
    );
  });
});

suite("refusals", () => {
  it("E_ROOM_ARC_RADIUS: a radius under half the chord, with the wall's fix, which clears it", () => {
    const src = plan("  room id=t polygon (0,0) (4000,0) arc (4000,4000) radius 1000 cw (0,4000)");
    const d = compile(src).diagnostics.filter((x) => x.code === "E_ROOM_ARC_RADIUS");
    expect(d).toHaveLength(1);
    expect(d[0]!.message).toContain("the minimum is 2000");
    expect(d[0]!.fixes![0]!.fixId).toBe("arc-radius-min");
    const fixed = applyFixes(src, d[0]!.fixes!).output;
    expect(fixed).toContain("arc (4000, 4000) radius 2000 cw");
    expect(codes(fixed)).not.toContain("E_ROOM_ARC_RADIUS");
    expect(compile(fixed).errors).toEqual([]);
  });

  it("E_ROOM_POLY_SELF_INTERSECT: an arc that bulges across another edge", () => {
    expect(codes(plan("  room id=t polygon (0,0) (1000,0) arc (1000,3000) radius 1500 ccw (0,3000)"))).toContain(
      "E_ROOM_POLY_SELF_INTERSECT",
    );
    // The same arc bulging outward is a simple ring.
    expect(compile(plan("  room id=t polygon (0,0) (1000,0) arc (1000,3000) radius 1500 cw (0,3000)")).errors).toEqual(
      [],
    );
  });

  it("E_ROOM_ARC_SAG: a chord more than the containment slack off its curve", () => {
    expect(ROOM_ARC_MAX_SAG_MM).toBe(ROOM_CONTAINMENT_SLACK_MM);
    expect(ROOM_ARC_FULL_STEP_RADIUS_MM).toBe(46705);
    const big = plan("  room id=t polygon (0,0) arc (100000,0) radius 60000 cw (100000,50000) (0,50000)");
    const d = compile(big).diagnostics.find((x) => x.code === "E_ROOM_ARC_SAG");
    // 60000 · (1 − cos 3.75°): its chords are 7.5° apart.
    expect(d?.message).toContain("stands up to 128.465 mm off the curve");
    expect(d?.hints?.[0]).toContain("46705");
    // An arc under 7.5° is one chord, standing r(1 − cos(θ/2)) off: 31 mm at R100000 on a 5000 mm chord.
    expect(codes(plan("  room id=t polygon (0,0) arc (5000,0) radius 100000 cw (5000,5000) (0,5000)"))).not.toContain(
      "E_ROOM_ARC_SAG",
    );
  });

  it("an `arc` cannot lead the ring", () => {
    expect(compile(plan("  room id=t polygon arc (1000,0) radius 800 (0,1000)")).errors[0]!.message).toContain(
      "needs a preceding point",
    );
  });

  const BAY = (...rest: string[]) =>
    plan("  room id=b polygon (0,0) (4000,0) arc (4000,3000) radius 2000 cw (0,3000)", ...rest);
  it("refuses like a slanted polygon: datums, relational placement, anchors, walls from rooms", () => {
    expect(codes(BAY("  wall interior thickness 100 { (b.left, 0) (b.left, 3000) }"))).toContain(
      "E_ROOM_NOT_RECTANGLE",
    );
    const rel = compile(BAY("  room id=c right-of b size 2000x2000")).diagnostics.find(
      (d) => d.code === "E_PLACE_POLY",
    );
    expect(rel?.message).toContain("a polygon room with an arc edge");
    const anchored = compile(BAY("  furniture sofa in b anchor left size 2000x900")).diagnostics.find(
      (d) => d.code === "E_PLACE_POLY",
    );
    expect(anchored?.message).toContain("a polygon room with an arc edge");
    const derived = compile(BAY("  walls from rooms exterior 200 partition 100")).diagnostics.find(
      (d) => d.code === "E_ROOM_NOT_RECTANGLE",
    );
    expect(derived?.message).toContain("arc edge");
  });
});

suite("the walls that back an arc edge are read by the arc (W_ROOM_NOT_ENCLOSED, W_BOUNDARY_NO_WALL)", () => {
  it("a bath walled on its R3000 curve is enclosed; open on the curve, it is not", () => {
    const bath = (wall: string) =>
      plan(
        wall,
        '  room id=bath polygon (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) label "Bath" uses bath',
      );
    const walled = bath(
      "  wall exterior thickness 200 { (0,0) arc (6000,0) radius 3000 cw (6000,3000) (0,3000) close }",
    );
    expect(lintCodes(walled)).not.toContain("W_ROOM_NOT_ENCLOSED");
    const open = bath("  wall exterior thickness 200 { (6000,0) (6000,3000) (0,3000) (0,0) }");
    expect(lint(open).find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.message).toContain("~9425 mm");
  });

  it("two rooms either side of an R9000 curved partition share no run a straight wall must back", () => {
    const src = plan(
      "  wall id=shell exterior thickness 200 { (0,0) (16000,0) (16000,12000) (0,12000) close }",
      "  wall partition thickness 100 { (0,6000) arc (16000,6000) radius 9000 cw }",
      '  room id=n polygon (0,0) (16000,0) (16000,6000) arc (0,6000) radius 9000 ccw label "Office" uses office',
      '  room id=s polygon (0,6000) arc (16000,6000) radius 9000 cw (16000,12000) (0,12000) label "Bedroom" uses bedroom',
      "  door on shell at 2000 width 900",
    );
    expect(lintCodes(src)).not.toContain("W_BOUNDARY_NO_WALL");
    // The two floors tile the 16 × 12 m shell exactly: one curve, two exact areas.
    const [n, s] = describePlan(src).rooms.map((r) => r.area_m2);
    expect(n! + s!).toBeCloseTo(192, 1);
  });
});

suite("the motivating plan: ArchCanvas's Bay Bungalow, its living room written with the bay's arc", () => {
  const bay = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow-arc-living.arch"), "utf8");
  const original = readFileSync(join(ROOT, "test/floor-unassigned/bay-bungalow.arch"), "utf8");

  it("covers the bay: W_FLOOR_UNASSIGNED reports no bay, the area includes the segment exactly", () => {
    const bayReport = (src: string) =>
      lint(src).filter((d) => d.code === "W_FLOOR_UNASSIGNED" && d.message.includes('"Living"'));
    expect(bayReport(original)).toHaveLength(1);
    expect(bayReport(bay)).toEqual([]);
    const living = describePlan(bay).rooms.find((r) => r.id === "r_living")!;
    // 5800 × 6800 plus the segment (R²/2)(θ − sin θ), θ = 2·asin(1500/1900).
    const theta = 2 * Math.asin(1500 / 1900);
    const exact = 5800 * 6800 + ((1900 * 1900) / 2) * (theta - Math.sin(theta));
    expect(Math.abs(roomAreaMm2(roomOf(bay, "r_living")) - exact)).toBeLessThan(1e-6);
    expect(living.area_m2).toBe(40.98);
    // The net area is the whole face the walls enclose there: nothing is left over.
    expect(living.net_area_m2).toBe(38.74);
  });

  it("fills the bay with a true arc, and dimensions the curve once (the wall's R1900)", () => {
    const svg = compile(bay).svg;
    expect(svg).toContain('<path d="M 0,0 L 2400,0 A 1900 1900 0 0 1 5400,0 L 5800,0');
    expect(svg.match(/>R1900</g)).toHaveLength(1);
  });
});
