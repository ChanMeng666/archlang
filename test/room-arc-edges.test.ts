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
import { evaluationSteps, resolveAll, type RRoom } from "../src/ir.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { makeVirtualWorld } from "../src/world.js";
import { roomAreaMm2 } from "../src/geometry/room-ring.js";
import { polygonArea, polygonLabelPoint, ringWithArcs } from "../src/geometry/polygon.js";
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
// RM9.45: the Bay Bungalow sheet gained one area-basis note (was 6d9f136e; dxf-pin-projection.test.ts).
const DXF_PIN = "dc5e751f83f2469f4a68af1ca05eb109a7aea20666aea0c940b3ae99da2da68f";

/** An `arc` clause inside a `room … polygon` statement (one line, as every corpus room is written). */
const ARC_IN_RING = /\broom\b[^\n]*\bpolygon\b[^\n]*\barc\s*\(/;

/** Measured at `ececc428` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2"],
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59"], // CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96"], // SR7.37 (was 4d558795; tag fill)
  ["examples/clinic.arch", "2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce)
  ["examples/corner-cafe.arch", "e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV11-examples (was 3ce3c72f): example source edited (hob landings added)
  ["examples/furnished-flat.arch", "4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd"], // CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"],
  ["examples/garden-house.arch", "1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); CV11-examples (was 5b0ec567): example source edited (hob landings added)
  ["examples/garden-loft.arch", "3e3be92482637bf2568d5c6986e992601a05532ae0aaa2962aff494343cf8a44"], // CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "710beb6b4ec6ee8b1f816dc9aa0e11d2d5748ee2ea3d5e7ec4f5cf8863d2b2fc"],
  ["examples/hillside-villa.arch", "90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"], // CV11-examples (was a0341285): example source edited (hob landings added)
  ["examples/knob-flat.arch", "8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13"], // CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c"], // CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/lib/doors.arch", "f57eaea084d2e6e62b85b8450ef96675e9f1466bea9aff24e2869f2d6f0c9804"],
  ["examples/lib/fixtures.arch", "57d6c78e2eea8451a9b32a5828f3babb24b0251cc5c3b72675b431be22b3f310"],
  ["examples/lib/furniture.arch", "adf16d60e17d76d76f092f95fb24dab4b7ba5ebaa977ed32bcc3a8eaddc7e05b"],
  ["examples/library.arch", "1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967)
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"],
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "8fe64d766bd54fe07f8d70616d90323ad82e0cb7e48c58fcb72c32ab7f35ccaf"],
  ["examples/practice-office.arch", "c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072"], // SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added)
  ["examples/relational.arch", "28d82677ca80c63c5c886ed7f4f24405fa89c5aec6b602b0b1390e6b5d7781e8"], // CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/remodel.arch", "42e944e1ecaaa4904cb3c2ce87c148ff84c3bb8f4c338d8de9fa4c7e66279b96"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb"], // SR7.37 (was 708332c1; tag fill)
  ["examples/showcase/garden-courtyard.arch", "1907b70bc719cc56f7ec83f4d3ee10a721cbe7a9dfc0014e09428da5de4cb0f5"], // SR7.74a: garden-courtyard's raised bed and slide moved off the overall chain (slide turned) (was 4877f365); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8598636c); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 9a0362f3); SR7.1 (was 2d2ec221; chains stand off the building, not the ground); SR7.37 (was f71aacc2; label mask)
  ["examples/studio.arch", "92e5f9d00f7be49783216559e7eeab5afcfa45a7e9ff627536d1165032fb0dfd"], // CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16"], // CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "cd70df9bc17b3e5a9e40cf8fad8379242677ce17b162cc409cdb5a017423c42b"],
  ["examples/tiny-house.arch", "23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0"], // CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82"], // SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"],
  ["examples/turning-stair.arch", "547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c"], // SR7.38 (was 4278a96b; thickness figure outside its unchained wall)
  ["examples/two-bed.arch", "9c7b7d3e2d472ba4a06b09b7f3c30a44f60155bfe40a741fd835ecaeafb18d0f"], // CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40"], // CV11-examples (was 92a71843): example source edited (hob landings added)
  ["test/fixtures/axes-grid.arch", "32dad3e21d1e5c40424473fdf05896088a2f848fd7f90d395d6cbd70169a0655"],
  ["test/fixtures/chain30.arch", "ce81264ecdc3a086f99708f90aee5dd929c71b9e8ccaaa54a1da5ce5aa213325"],
  [
    "test/fixtures/corner-window/corner-window.arch",
    "b6b2c4f452e879184f93a7ffd56967b1a369877eaf28426a00c31e8e3f8cc66f", // SR7.37 (was 8318594d; tag fill)
  ],
  ["test/fixtures/dense-bays.arch", "9f4ad4538851a27b463113cd7e563823d185bc7e18b342fd9eebb45f2887992f"],
  ["test/fixtures/dense-office.arch", "1601b5f0adb1966b9168bde4aa447f138c431d423cbc6c562a5d002fff62e612"],
  ["test/fixtures/diff-a.arch", "33a377ed414748c1262bdfbd057d657f8dda607ff77be9d944d2daa5feb12b2a"],
  ["test/fixtures/diff-b.arch", "1d4aaebab314c77742fc16d68c8925aa629ae42e1253a2167e240a2f25849ab1"],
  ["test/fixtures/diff-circ-a.arch", "e5bebcb2ebee7d35409f726a36c6da902eb7f414cadc9b93adb6e5d8a014235d"],
  ["test/fixtures/diff-circ-b.arch", "e52a2d0d2299ddaa916dc6e204c21d5296ccc52f4eb7376591c78eef685191de"],
  ["test/fixtures/gaps/gaps.arch", "757e8cea18d65983330abc44f268ba8f41f352b8cfb82894d953003a20a161fb"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 055a1379); SR7.37 (was 179bce35; label mask)
  ["test/fixtures/lock-before.arch", "23d883d88f5b94b73686c13e795ed57352dd778e3b807c1d73fdea1e3870943c"],
  ["test/fixtures/lock-partition-moved.arch", "8a18c466ef0388eaba790eea5e5dc217fcdfe8d8624ec8e0ed529ec98a4e4d56"],
  ["test/fixtures/lock-window-moved.arch", "5178ac32070a056b37462b4169b3fbdbbb0ee9a94ca05221cc0c64cedf89dd99"],
  ["test/fixtures/off-path-bypass.arch", "3c4ca1f843918cd8d3de1c1cf7efd00dec9a75bfffab468dc05c71ca5cb6361b"],
  ["test/fixtures/schedule-sheet.arch", "9ab394199d7de3bf79d9d46ca88e5eb3ccea28a9c31010e707c3cca5e95d912f"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c)
  ["test/fixtures/section/marks.arch", "0a55c6743939e979763cac4a9c7c86e28632bc4c61fa276a5d556db5ab18e2d6"], // CV-F1 (was f3f86bd0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["test/fixtures/shared-grid/shared-grid.arch", "13b94a1b78249062d101d078da9121be525e166f8a060fc375cd1a4f16b2b84f"],
  ["test/fixtures/sheet-text/sheet-text.arch", "560030a5175145b11c2c228c8d787fad57ceb3708d57f6835a81e68240ca7578"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 08e703cd); SR7.1+SR7.38 (was 2c4d21fa; chains off the ground; thickness figure outside); SR7.37 (was 897cb42b; tag fill and label mask)
  ["test/fixtures/slab-clear/levels.arch", "336af3324635e877288d244c31dfbe9f9e7fcdeb6331288b6b835f5bca4c2c75"],
  ["test/fixtures/slab-clear/single.arch", "00da85f6d80aca8f775632ae1c7cc8bb39fcef4c2f24b98bebf83ce8c3a4580b"],
  ["test/fixtures/star30.arch", "13122e9c16dd36f442eea47840e1b03dde21108f0a31bcb7048cdd3c12134bf7"],
  ["test/fixtures/storeys-eaves-overflow.arch", "8aeccb10b7b4bf71abb24e1140ab4a701e59a0d3de08925187ff1b0da45d9b2e"], // SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  ["test/fixtures/wall-closure/annex-garage.arch", "0cc9b782b36406444c3f6651ac97bc66d86bb87bbe4fd372c8a1876e062a2820"],
  ["test/fixtures/wall-closure/annex-porch.arch", "4ba3a56b73a0da60bc3e87955cadfe7d0b71e3b993ca6e0b44eb0cb43050f04b"],
  [
    "test/fixtures/wall-closure/not-boundary-wall.arch",
    "96be1fd846216555c750fad4862d1d7e1f1e0f8d40025d6506b5b361f1261739",
  ],
  ["test/fixtures/wall-closure/not-fence.arch", "fe296e92b7f72183d7f1c6dc193f662d751e63007251f2f9cf5baab1c3827cd3"],
  [
    "test/fixtures/wall-closure/not-free-standing.arch",
    "37b6b432704b137319a26a764602cedb5d4adcf6bbeb3c10c31b027fecdeae21",
  ],
  [
    "test/fixtures/wall-closure/not-garden-wall.arch",
    "1bc3a6231cec08f47e81e35a5fe9b30e4f1d07cf13259959455d0d05e80f3b3c",
  ],
  ["test/fixtures/wall-closure/not-parapet.arch", "859c140ea5d9e715705950259d4fbc2915d9a23a468cbfb70d7063b5b58d6222"],
  [
    "test/fixtures/wall-closure/not-roof-terrace.arch",
    "2c2f8ffee5c7cdd449877bb0b87dc69c6528411e02881c3763035a02302f9a5b",
  ],
  ["test/fixtures/wall-closure/open-ring.arch", "ebbd2dcc48dd56a52a05905298af969993da1a272d7ea8ee81322e234f8687c6"],
  ["test/fixtures/window-kinds/window-kinds.arch", "966eed648670513cecbad5379ebbbca3f24ff17c17480ff6047d99a32b15b20d"], // SR7.37 (was b9512ce7; tag fill)
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"],
  ["test/fixtures/zones-wings.arch", "392675a2abd9bc82b094fc768190979fabf814b22dbb8d4fbaf7de410570c35a"],
];

suite("arc edges in a room ring — the byte-identity law", () => {
  it.each(BASELINE)("%s: the payload is the one measured before the form existed", (path, digest) => {
    const src = readFileSync(join(ROOT, path), "utf8");
    expect(ARC_IN_RING.test(src)).toBe(false);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });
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
