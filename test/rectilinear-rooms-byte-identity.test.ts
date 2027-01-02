/**
 * Rectilinear rooms in `walls from rooms` and `door|opening between` (issue #363, cards L1, L2):
 * the byte-identity law.
 *
 * A plan with no rectilinear polygon in a `walls from rooms` set, or named by a `door|opening
 * between`, resolves, draws, describes and lints exactly as before, down to its Scene and the steps
 * its resolution spends. Each digest is {@link lawDigest} (`test/helpers/rectilinear-rooms-law.ts`): every
 * page's SVG, `describe()`, `lint()`, `compile().diagnostics`, every page's Scene and the step
 * count, **measured against `src/` at `58c1fc81`** (`main` before the form), that tree extracted by
 * `git archive`, the body imported from this branch and handed that tree's compiler. The three
 * `inline:door-` rows are card L2's, measured the same way at `1e29c3af` (`main` before doors). The
 * rows are every plan of `examples/`, `test/fixtures/` and `test/walls-from-rooms/`, the digest-table plans of
 * `test/tables/walls-from-rooms-plans.ts`, and {@link INLINE_ROWS}: a rectilinear polygon that is
 * excepted, or that stands beside typed walls, is on the law's side of the line. A plan written
 * after the form that uses it is left out by name ({@link AFTER_THE_FORM}), and must reach it.
 *
 * In this table the digest comes first: a row keyed by a path holding `access` is the shape the
 * secret scanner reads as a credential, and this order is not that shape.
 *
 * Why the rows hold (design §6): a rectangle-only set takes the sweep's new branch nowhere, because
 * one room on both sides of a line needs a polygon, and every charge is on the rectangle count,
 * which is the room count there. A `between` of two rectangles keeps its line arithmetic and costs
 * no step more: the ring path is taken only when the table holds a ring for a name. The sanctioned
 * exception is the wording of a refusal: a slanted polygon or a circle in a set, or named by a
 * `door|opening between`, reads "rectangular or rectilinear" now (`E_ROOM_NOT_RECTANGLE`,
 * `E_WALL_BETWEEN_ROOM`, the third class of `test/byte-identity-baseline.ts`'s header). No row here
 * raises either.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured once (H10), for two charges side by side: `polygonSelfIntersects` now charges one step
 * per edge pair of a ring ("ring scan"), and `polygonsOverlap` charges what it reads of two rings
 * whose boxes overlap, 14 reads to a step ("overlap", M.19 reopened). The step count is part of this
 * payload, so a row that reaches either moved on that count alone, by exactly those two amounts,
 * which each marked row states. The rows marked `H10` are {@link lawDigest} on `58c1fc81` (`1e29c3af`
 * for an `inline:door-` row) with those charges applied (`src/geometry/polygon.ts`) and nothing else.
 * For every row, this branch's payload with the old step count put back reproduces the digest taken
 * on that tree.
 *
 * Re-measured for CO.1 (RM-D56): `against` with no `size` now reports a footprint the `grid`
 * snapped (`W_GRID_SNAPPED`, "catalogued size"). Two kinds of row moved, each proven before it was
 * re-taken by a scratch script that runs this suite's own digest body (the PR states the method and
 * its output). A plan that relies on the snap (`test/walls-from-rooms/two-bed.arch` and its table
 * twin) moved by the added entries only: its source as `main` has it, through this branch's
 * compiler, with exactly those entries removed from `compile().diagnostics` and
 * `describe().diagnostics` and the 64 steps (`DIAGNOSTIC_STEPS`) each one charged taken back,
 * reproduces the old digest; SVG and `lint()` did not move. The examples that relied on it now write
 * the snapped size out (RM-D56 condition 3: warning-free, the drawing unchanged); their rows moved by
 * the inserted bytes alone: with every span mapped back across the inserted `size` clauses
 * and the step count `main` measured put back (a written size costs 2 steps), the old digest returns.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 26 digests, of the
 * 26 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below, through `test/helpers/af7-notes.ts`).
 *
 * Re-measured for SR.15 (a wrapped room name keeps the spaces its break removed, each run in a
 * `<tspan font-size="0" xml:space="preserve">` between its lines): the rows of plans that draw a
 * wrapped name moved, SVG only. Strip those separators from the branch's SVG and this body
 * reproduces every old digest (`test/byte-identity-baseline.ts`, § SR.15); `describe()`, `lint()`,
 * the diagnostics and the steps did not move.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { resolveAll } from "../src/resolve-full.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { describe as suite, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { clearResolveCache } from "../src/ir.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { rectilinear } from "../src/room-tiling.js";
import { NULL_WORLD, type World } from "../src/world.js";
import { type LawApi, lawDigest, lawRows, ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SCENE_AND_STEPS } from "./corpus-digests/scene-and-steps.js";
import { digestTable } from "./helpers/digest-table.js";
import { WALLS_FROM_ROOMS_ALIASES } from "./tables/walls-from-rooms-plans.js";

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: LawApi = { compile, describe, lint, stepsOf };

/**
 * Does the plan put a rectilinear polygon in a `walls from rooms` set, or name one in a
 * `door|opening between`? The doors are read off the source, since a refused one has no relation,
 * and the rooms off the resolver itself, since `resolvePlan` hands back no plan that has an error.
 */
function reachesTheForm(src: string, world: World | undefined): boolean {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return false;
  const w = world ?? NULL_WORLD;
  const res = resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w);
  const irs = res.levels.length > 0 ? res.levels.map((l) => l.ir) : [res.ir];
  const named = new Set(
    [...src.matchAll(/\b(?:door|opening)\b[^\n]*?\bbetween\s+(\S+)\s+and\s+(\S+)/g)].flatMap((m) => [m[1]!, m[2]!]),
  );
  const isRing = (r: { poly?: readonly { x: number; y: number }[]; circle?: unknown }): boolean =>
    r.poly !== undefined && r.circle === undefined && rectilinear(r.poly);
  return irs.some(
    (ir) =>
      ir.elements.some((r) => r.kind === "room" && isRing(r) && named.has(r.id)) ||
      ir.elements.some(
        (s) =>
          s.kind === "walls" &&
          ir.elements.some(
            (r) => r.kind === "room" && r._instance === s._instance && isRing(r) && !s.except.includes(r.id),
          ),
      ),
  );
}

/**
 * Plans written after the form that use it: no tree before the form can measure them, so the law
 * cannot pin them. Each must reach the form (the list cannot hide a plan the law should pin), and
 * the table pins every other row.
 */
const AFTER_THE_FORM: readonly string[] = [
  // RM8.5: its hall is one U polygon round the courtyard, in `walls from rooms`.
  "examples/courtyard-family.arch",
];
const ALL_ROWS = lawRows(ROOT);
const ROWS = ALL_ROWS.filter((r) => !AFTER_THE_FORM.includes(r.name));
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

// Each twin still exercises its own source and World. Only its expected digest follows the file.
const WALLS = digestTable("rectilinear rooms", [
  // Keep a blank line between digest rows (corpus-digests.test.ts).
  // RM9.299: fridge redrawn (was 3c374094). net room stamps and basis note (was 38353e43); CV11-examples (was 45b54b55): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was b03c9c75).
  ["f79791d9ee48872df162f98b6029944aa7ddb59a1fc4d3721060d408e13c0ed5", "test/walls-from-rooms/studio.arch"],

  // RM9.299: fridge redrawn (was ba11c4eb). net room stamps and basis note (was 57a133d4); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was c37b6759); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was 23caf64c); CV13 (was dce94a8b): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 08bc5c16): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 762b02a4).
  ["f662ba8fccabf0302f6b6c76bcc5c86749a65f64b44a6da42130b8e5cad237ae", "test/walls-from-rooms/two-bed.arch"],

  // RM1.5b: a printed negative half rounds away from zero (was a5c93b69). net room stamps and basis note (was e34ebf0b)
  // RM9.718 (was 0b785d38). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 4c9171e9). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 4c9171e9).
  [
    "1d9baf1a0b409be7c42c2150b5a6f07f4c5d7ed1cd6091e7cc4b6bfa03b82809",
    "test/walls-from-rooms/widen-after-authored.arch",
  ],

  // net room stamps and basis note (was 926ffff7)
  // RM9.718 (was 69713b0b). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 57c2bc29). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 57c2bc29).
  ["2f3381c248a8029838ded05de0e09fe3f700162eeb1873b444aa743e1a1e8f6e", "test/walls-from-rooms/widen.arch"],
  ...WALLS_FROM_ROOMS_ALIASES,
]);

/** Measured at `58c1fc81`, the `H10` rows with those charges applied (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = SCENE_AND_STEPS.digestFirst([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 4a178e66). net room stamps and basis note (was c4a585b5)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was de2901d2).
  ["test/fixtures/axes-grid.arch", "c6a555c0b2cb560d58fefcce57c621f41c9c3427b4ad5b9c0aaaf1c01cb1029a"],

  // net room stamps and basis note (was 5336af35); #367, see test/byte-identity-baseline.ts
  // RM9.923 F6, a narrow door is named once (was ff98b8c5).
  ["test/fixtures/chain30.arch", "40ad0904e0c6c8792e012da7c5feffd6778f630c76adc2ef5c0b5badcf1643f9"],

  // RM1.5b: a printed negative half rounds away from zero (was e5ebd069). net room stamps and basis note (was cbfb99f4)
  // RM9.718 (was 2a30b39f). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c49f0743). W_HABITABLE_NO_WINDOW hint only.
  ["test/fixtures/dense-bays.arch", "6c4ff185234ac4bb17e7036c1c534c1567b6ca75e0ab2e1b7fece30f320782c8"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was 0d35966b). RM9.299: fridge redrawn (was ef58fa5c). Net stamp precision (was dac04810). single rounding of room stamps (was ef58fa5c); net room stamps and basis note (was 7f7f4f6d); SR.15 (was 7042ab31); AL6: a new row; E.18 (was 56a59d22), see ./byte-identity-baseline.ts
  // RM9.667: round deducted stamps once (was ff5c291a).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 29942877).
  ["test/fixtures/dense-office.arch", "9a86dfa3df3eea5175dbde50fd31520fa4c60e8ca08cb4589e992fc03f2e3216"],

  // net room stamps and basis note (was 3f9b9379)
  ["test/fixtures/diff-a.arch", "7bc922ed5c9f578fb23d7e9e62afb107c4b487f4efb934e0dde5f8655b60d611"],

  // net room stamps and basis note (was def6a188)
  ["test/fixtures/diff-b.arch", "2c6a618fe5114adf37d4f9ceaf57c2c64e9ba66a420481df99b9fcc0981493da"],

  // net room stamps and basis note (was 112de470)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 06b82e77).
  ["test/fixtures/diff-circ-a.arch", "92215b8c5214f69b7e87d8cd21be0fb9d3faff4e53a259250aedfdee7347610a"],

  // net room stamps and basis note (was eac0660c)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d38a6897).
  ["test/fixtures/diff-circ-b.arch", "5963ac041c8664485c3d94f03b70cd8a1cf80add716c60565fb064e40c22ae17"],

  // net room stamps and basis note (was fba3413f)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 8d7fc3c3).
  ["test/fixtures/lock-before.arch", "7a25f26ace735217eec503a6c281acfd88f040e60c06ac4af52dfc8d93e573d9"],

  // net room stamps and basis note (was cb9b414d)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 42fc1855).
  ["test/fixtures/lock-partition-moved.arch", "2978ea7d792228f596f0f880835c1c5768584cc5cc68fdeb17759ea02ebfe91e"],

  // net room stamps and basis note (was 911b2c77)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 68b93045).
  ["test/fixtures/lock-window-moved.arch", "c0799f3a2c849def995a5f9ba7a43a7ab85ca85956b4d34841a51de3bd6dde26"],

  // RM9.551: lint hints name a change that was tried (was 491aebc4). RM9.552: door hints offer only what fits (was 87b55cda). net room stamps and basis note (was 22c3d60b); RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was 947c91d4); AF9 (was ffa5f189): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 62f04474).
  ["test/fixtures/off-path-bypass.arch", "6dbe50a07dc2b22c0ba8093335d1ca116a71e46e0df7b9cdaa8a9589a39983b0"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was bc388751). net room stamps and basis note (was 8d32d9e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26996528)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 809f45ed).
  ["test/fixtures/schedule-sheet.arch", "6694eb6b055ef0f987d787e30e66b73a345efab555393b8925701a73b0d2c304"],

  // net room stamps and basis note (was 36752947); SR.15 (was 2f0c4e2b); #367, see test/byte-identity-baseline.ts
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0120329c).
  ["test/fixtures/star30.arch", "86edec21b9db569be8699bfaa8e5c05394e7e514b9f6e271451bc50382b8c5a6"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was ba566586). RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c0efa3aa). RM9.438: lint gains W_FURN_CLEARANCE (was 34bfcc5d). RM9.299: fridge redrawn (was 55bc83a8). net room stamps and basis note (was 292a976f); H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was c4068bcf): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 2cc34690, in which neither storey warns; SR7.1h (was 134c4c76): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged; CV11 (was 9d55b519): W_HOB_NO_LANDING registered
  ["test/fixtures/storeys-eaves-overflow.arch", "87f0902e9ded5aa3e7b0ab6db2ed5640efc2eb03f45ba65e40f7b7d6eba0ff11"],

  // was 5c3ce8b3. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  // RM9.2, see ./byte-identity-baseline.ts
  // RM9.952 (was c7f59a30): `W_BOUNDARY_NO_WALL` first hint only.
  ["test/fixtures/zones-levels.arch", "22688bba0968fabd99fc7e7ce77b69d6264c5ee3deac34abf0a94b5b5c9ffaf5"],

  // net room stamps and basis note (was 37950219)
  // RM9.952 (was 39bd8027): `W_BOUNDARY_NO_WALL` first hint only.
  // RM9.909 (was c69bbb18). W_BOUNDARY_NO_WALL measures to the wall faces.
  ["test/fixtures/zones-wings.arch", "82d980983c075bb28dce4ac92aa54ca9a6de07c4c9f060fb1466b58e26725379"],

  // RM9.299: fridge redrawn (was 60969b4e). net room stamps and basis note (was 7b254e04); CV11-examples (was 952eaf92): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 586babb8).
  ["test/walls-from-rooms/relational.arch", "8b6ca8c87d95969e3d4cbb576ef8b300c6da62515d1a0caf489f8fc2aca2e553"],

  ...WALLS.rows(WALLS.names),

  // RM1.5b: a printed negative half rounds away from zero (was 89162247). net room stamps and basis note (was c2df8198)
  // RM9.718 (was fa9c2460). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was f64fc417). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f64fc417).
  ["plans:widen-4500", "39f52621ad45498c9c7f1250aa9bd4fca7d1e014452a2d69fbde03d90795c758"],

  // net room stamps and basis note (was edfac66f); H10: +6 ring scan, +0 overlap; CV-F1 (was 4c78ce0c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 1fbfb7a4). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 9dd51547). W_HABITABLE_NO_WINDOW hint only.
  ["plans:courtyard", "ff66435e8076237158cb526fe52cfe45f8b482ce1d5898d39d1762f2c05368d9"], // RM9.613: a door onto a walled-in court is no entrance (was e3b1677e)

  // RM1.5b: a printed negative half rounds away from zero (was 7ace2991). net room stamps and basis note (was c4953137); CV-F1 (was 0a0cde0f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was e230a329). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was ad8ac12e). W_HABITABLE_NO_WINDOW hint only.
  ["plans:void-hole", "716c80b1dd783700d63b1c52e22177518aaa99f8534257ab67e2650694894748"], // RM9.510: a free wall end stops on its last point (was 02685fd4).

  // net room stamps and basis note (was e5860f56)
  // RM9.718 (was 535d8109). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 34f634f3). W_HABITABLE_NO_WINDOW hint only.
  ["plans:instances", "937f6a69a4df4a970b520e8db625ba9a089ddf7526a4b4201dff95f4c0cafc8a"],

  // net room stamps and basis note (was 36fca535)
  // RM9.718 (was 71a665f0). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 39ffafcd). W_HABITABLE_NO_WINDOW hint only.
  ["plans:coexist", "53537d4041715a4e3e428537978830255f211c510d7f621cbf8d86e78f8bfc93"],

  // AF7 (RM-D69): only added related notes (was 53e9e1b6, AF7_MAIN)
  ["plans:refused", "385a68ad2ea1c52428bd8f4b6f6250736497c3b43815f677dde5c38b25640b7d"],

  // RM9.621: the wall-thickness figures leave the floor for one line of words (was d935dfc3). net room stamps and basis note (was cbe5747a); SR7.1c (was 2d0df20c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was d94fc53d; thickness figure outside its unchained wall); SR7.37 (was ab056633; tag fill); CV-F1 (was 0e5fbd67): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 2d70bdae). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 0f1467a2). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 0f1467a2).
  ["plans:open-plan", "752aa54883663c48dc45e2305b1de4eec47ec80c33d442d1c3d7ea3fcb22b345"],

  // net room stamps and basis note (was d70c40f1); CV-F1 (was f289077b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 3b03decb). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was cb5447a4). W_HABITABLE_NO_WINDOW hint only.
  ["plans:open-width", "286dbc8a6e8d469d4286e826c5f3c747d40548bf5c47c358ecdc4f8bb763ea52"],

  // net room stamps and basis note (was 95a9316d); CV-F1 (was f69a63ac): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 39d2ac4c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 0611b07a). W_HABITABLE_NO_WINDOW hint only.
  ["plans:open-instances", "79c21ef5089dc6217ce408046eb39628576370b61f45f98967a4e4210e5b48ba"],

  ["plans:clauses-refused", "6d2f8ec2e8511dd5497f752dabee9f37fbf42905e5d1774dd9de64762eb131c3"],

  // net room stamps and basis note (was 88946560); H10: +15 ring scan, +8 overlap
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 2b543288).
  ["inline:issue-hybrid", "4d6c4a8262fba184300a594838aa844dd6ebef02058e3e907c35fdf9a542b69d"],

  // net room stamps and basis note (was dd1a8626); H10: +15 ring scan, +8 overlap
  // RM9.718 (was 23c3ec5c). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 668a7e26). W_HABITABLE_NO_WINDOW hint only.
  ["inline:typed-walls", "2186d8a432167b7553cf71eb65802f4698f93d6208ec3a39840613a943c86c7a"],

  // net room stamps and basis note (was 80a6ed51)
  // RM9.718 (was ca803fcb). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was c4586342). W_HABITABLE_NO_WINDOW hint only.
  ["inline:except-slanted", "0efd3e0afdb067a959d81696092460e914dbedb643bd81f9362b396becb4c7f0"],

  // net room stamps and basis note (was 2347b4de); CV-F1 (was 874344a8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  // RM9.718 (was 8dfe8d21). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was b0f0f406). W_HABITABLE_NO_WINDOW hint only.
  ["inline:clauses", "8b972515ce7fb2c047a1aa197f3b1387e113ab8c9259910998e3c0ec31ab4a7b"],

  // net room stamps and basis note (was 38cc9a40); H10: +15 ring scan, +8 overlap; `centreline_at`, see ./byte-identity-baseline.ts
  // RM9.718 (was 3b1c60af). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was 7664d9f9). W_HABITABLE_NO_WINDOW hint only.
  ["inline:door-beside-excepted-L", "0a9177e8b8fb71ff18e29d8204c462f7c5a2e09b15c574e2cf678c33805a07e3"],

  // RM9.552: door hints offer only what fits (was 04f14e3b). net room stamps and basis note (was 03cb65e6); `centreline_at`, see ./byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): lint text only
  // RM9.718 (was b5594f66). W_HABITABLE_NO_WINDOW hint only.
  // RM9.952 (was 753dacfe): `W_OPENING_OVERLAP` also points at the other opening.
  // RM9.905 (was f6ddb883). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was f6ddb883).
  ["inline:door-positions", "2b68aec8b7265dca0e6e8d1b936b7d8809ac36794fada1e70c03ef620ad2b449"], // RM9.949 (was f6ddb883): a sliding door is read by its one moving panel, or the example door changed

  // refused as it was, in the same steps: `E_UNKNOWN_REF` and `E_DATUM_UNPLACED` now name the room the line wrote, not `.top` (#401 residue); AF2 (was 28e9a779): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give 28e9a779; AF9 (was afbed95c): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
  // RM9.657 (was 6cdcfa1f): d5's bare offset gets two checked ends in compile and describe.
  // 1084 -> 1114 steps (+30): 8 for advice, 1 to evaluate 800, 9 to find the host
  // (2 walls + 6 points + 1), then 6 per end to check its junctions (5 segments + 1).
  // Restoring only d5's diagnostic and the step count restores the previous digest.
  // RM9.952 (was 45a3040e): evaluation steps only, 1114 -> 1170 (the search for a near name).
  ["inline:door-refusals", "2c8215c35b910e82de13aac6378c5a4476d167313f6bae848b46f0021c80deeb"],
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [
  ["plans:refused", "53e9e1b6d9ec05af01975bbf4cb45daf9643638b67fd1803a71a678a51769869"],
];

suite("rectilinear rooms: the byte-identity law", () => {
  it("the table pins every row in order", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
  });

  it.each(ROWS)("$name does not reach the form", ({ name, src, dir }) => {
    expect(reachesTheForm(src, worldOf(dir)), name).toBe(false);
  });

  it("every plan left out for postdating the form exists and reaches it", () => {
    for (const name of AFTER_THE_FORM) {
      const row = ALL_ROWS.find((r) => r.name === name);
      expect(row, name).toBeDefined();
      expect(reachesTheForm(row!.src, worldOf(row!.dir)), name).toBe(true);
    }
  });

  it("the premise can fail: the same check sees a plan that does reach the form", () => {
    const L = "room id=l polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000)";
    const src = `plan "p" {\n  units mm\n  ${L}\n  walls from rooms exterior 200 partition 100\n}\n`;
    expect(reachesTheForm(src, undefined)).toBe(true);
    // A door on a ring the statement leaves out, and one refused: both are the form.
    const room = "room id=r at (3000,3000) size 3000x3000";
    const typed = `  wall id=w partition thickness 100 { (3000,3000) (3000,6000) }`;
    const door = `plan "p" {\n  units mm\n  ${L}\n  ${room}\n${typed}\n  door between l and r at center width 800\n}\n`;
    expect(reachesTheForm(door, undefined)).toBe(true);
    // The control: the same plan with the door gone does not.
    expect(reachesTheForm(door.replace(/ {2}door .*\n/, ""), undefined)).toBe(false);
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      rows.push([name, digest, lawDigest(af7StrippedApi(API), row.src, worldOf(row.dir))]);
    }
    expectByteRows(rows);
  });

  it.each(BASELINE)(
    "%s %s",
    (digest, name) => {
      const row = ROWS.find((r) => r.name === name)!;
      expect(lawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
    },
    30_000,
  );
});
