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

/** Measured at `58c1fc81`, the `H10` rows with those charges applied (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["c24b576ba79121aacd7f701e0e8de0ab6b040de19771f4347a0802ae3d4ad022", "examples/accessible.arch"], // net room stamps and basis note (was 262def03)
  ["c0bdfd44f38d7d7f4ddc73217c274baf9add50d709163d007293a0c8d1c450ef", "examples/aquarium.arch"], // RM9.520: two openings on arcs move 21 mm onto them (was be609874). Net stamp precision (was be609874). net room stamps and basis note (was a914093c); H10: +1469 ring scan, +939 overlap. RM9.45 round 4: half-up net rounding (was fbb15ba1)
  ["61453cfb22c926e96be4b7810757fc84c87906c5e27f31d3384bfac9d065d738", "examples/attached.arch"], // net room stamps and basis note (was 44575ad4)
  ["a48ad8ecf5e345a35e613c2d8797be75e41b6394082798971e430c652a340d55", "examples/bungalow.arch"], // RM9.299: fridge redrawn (was f2d243d3). net room stamps and basis note (was 9271623f); H10: +6 ring scan, +0 overlap; CV13 (was 25a7e576): example source edited (chairs added); CV11-examples (was 3edc3813): example source edited (hob landings added)
  ["252cea3ce7e00c9462bafd2bda90cd20e2a4c49c67f96645cbb9d8d7a35686bf", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 54be1951). net room stamps and basis note (was 987a3e54); SR7.37 (was df2be918; tag fill)
  ["3db2dea65bda86bc6ad51751fa9ad1fc5b0f973e9e4dc1587b546521daa12a25", "examples/clinic.arch"], // single rounding of room stamps (was 3db2dea6); net room stamps and basis note (was 04d0d80e); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3db6eb8d). RM9.45 round 4: half-up net rounding (was e7749557)
  ["69a30ac40c9fc39216e08dca272ef8cc7397fb23511d42f2ed44608ff929cb29", "examples/corner-cafe.arch"], // RM9.299: fridge redrawn (was 44170cbe). net room stamps and basis note (was 7ad12c44); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bba7cb3); #367, see test/byte-identity-baseline.ts; CV11-examples (was 5bfc83bb): example source edited (hob landings added)
  ["85c585578a1f755ec82cd1fe72974731db580e649f67bd23ae94c52de855bc3f", "examples/courtyard-house.arch"], // RM9.299: fridge redrawn (was a4f94124). Net stamp precision (was a4f94124). net room stamps and basis note (was e018ff22); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7b795a3f); H10: +34 ring scan, +0 overlap; CV13 (was 831f2361): example source edited (chairs added); CV11-examples (was 9c86f4d1): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 7eb2b70f)
  ["0d05e6c26d6db767ee13644b6ba405f248534efef4d949c340b4ba042a1b2061", "examples/furnished-flat.arch"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was 3039ca18). RM9.299: vanity redrawn (was ccd06d7e); RM9.299: the bidet redrawn (was bb73c682); net room stamps and basis note (was a4329570); CV11-examples (was d4c16e52): example source edited (hob landings added)
  ["8007135ce66ef6a74ec34a2481f3c7c36f90a3c9bc4715b2aa468babfd1f990f", "examples/gallery-l.arch"], // Net stamp precision (was e9efce3b). single rounding of room stamps (was 8007135c); net room stamps and basis note (was 20483588); H10: +21 ring scan, +8 overlap
  ["46784456d4d4e3a769fbba7c3a4d7376c28fe8ac1676a6d7109301f8380a43ac", "examples/garden-house.arch"], // RM9.299: dryer, fridge redrawn (was 873278c4). RM9.299: the bicycle redrawn (was d286a5a8); RM9.133: balcony rail written out on its three free sides, none along the door (was f04798c2); single rounding of room stamps (was f04798c2); net room stamps and basis note (was 93804da8); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 62a3fc1d); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e5b6d7f0); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0b987774); SR7.73: lounger drawn along its length (was 4d8bc8ad); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e0a0a49d); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 872c88ae); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 77e6d989); SR7.1 (was 86ea9264; chains stand off the building, not the ground); SR7.37 (was deec3733; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header (was 89ea3236); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 681b232e); CV11-examples (was e212099a): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 87595f8a)
  ["3357d9101f989a1c0b7fb1a4c1cf3662d8ed0fe5fdbfc9942111a59b6f0ec7e4", "examples/garden-loft.arch"], // RM9.438: example source edited (was b1d1a2ee). RM9.299: fridge redrawn (was f8342fbf). net room stamps and basis note (was dd719e08); CV13 (was 401f1c0c): example source edited (chairs added); CV11-examples (was 08e9c543): example source edited (hob landings added)
  ["c2b47af3afd6ec5b7bd63b797d1267341ff6a5a6835e36590b2420589d37775f", "examples/hexagon-pavilion.arch"], // RM9.520: four windows on arcs move 1.7 mm onto them (was f792d9c4). RM9.367: remove duplicate φ6000 (was 1316a304). net room stamps and basis note (was 6c5edff7); H10: +36 ring scan, +92 overlap; CV13 (was d9a3b8c6): example source edited (chairs added)
  ["76523b52067042da5ac9820781ee2491076a41168333b22e023d24a9a8191d83", "examples/hillside-villa.arch"], // RM9.520: window_10 moves 28.3 mm onto its arc (was 62c24c44). RM9.299: dishwasher, dryer, fridge redrawn (was 976c30d8). net room stamps and basis note (was 806c5aa4); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header (was c0385530); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  ["ed45afe8bd1db7f96b216b3cb7fd17808b5b8b6b9d8b10ba4f09c7a813a67eb0", "examples/imports.arch"], // net room stamps and basis note (was 761a8a8a); CV11-examples (was 7d331b65): example source edited (hob landings added)
  ["798087cc23747a969fc35588153ade38256c1ada74559ba7ccc88bc0f35ec4c6", "examples/knob-flat.arch"], // net room stamps and basis note (was bb1689bc); new example (P4, the knobs example); CV11-examples (was 26816d79): example source edited (hob landings added)
  ["d9082ced00f23fd2484d245ab1c5b40f147287bc05aee1064f3295e2293b669e", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was b42af5ea). RM9.299: fridge redrawn (was 8c033f0a). net room stamps and basis note (was 3b69bd99); CV13 (was fee16d24): example source edited (chairs added); CV11-examples (was 238a72ee): example source edited (hob landings added)
  ["0dbd56121fadc215f59babb8e127b49239872c25a0743dffcc4cd970f81121ad", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was ba10728c). RM9.299: fridge redrawn (was 0241c643). net room stamps and basis note (was 3e491e8b); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 28e95e34); CV11-examples (was 23ba3a27): example source edited (hob landings added)
  ["4df31cf2e128795fb51c1450afe0b6dffdc5001a85d633d0923353dc3179a656", "examples/materials.arch"], // net room stamps and basis note (was a23d06b2); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f44cf859); RM9.424: the corner of two walls is mitred (was 3855f00c); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 9182e7b4)
  ["7566d97ebd9e0b39891d88041443c8286b593eeee6ceb53bf678fb26f2a66ea1", "examples/museum-wing.arch"], // net room stamps and basis note (was e949de01)
  ["0e4549d16c7b8290fe254ac29fdfe951e2ea8dbbaa1d804e3be1f7a4d7615bcc", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 1614aa33). net room stamps and basis note (was a4976a49)
  ["65bb8baafda287e27b84971db308d3c8ebf74522bdc4e3881fc270a05c3bc3ec", "examples/museum.arch"], // Net stamp precision (was 65bb8baa). net room stamps and basis note (was e6bbbec9); CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header (was 6e9a779e). RM9.45 round 4: half-up net rounding (was f2a44c8a)
  ["a9f11702da5dfc12838a7028f21c9913eb691915cc7e12e4a93155f68fc43246", "examples/one-room.arch"], // net room stamps and basis note (was e5c34d69)
  ["3d44b91a1566f29b54a76cea3e2661add995236ca1f9258b46ee641e2de5ef4a", "examples/parametric.arch"], // net room stamps and basis note (was 552cb26c); RM-D228, RM9.124 (4) B (was 34550b21): the example declares `paper A4 landscape`
  ["1da934fb8a7d1ac7a28732ce99131be6344f84f9661822d622320d55d324d538", "examples/practice-office.arch"], // RM9.299: fridge redrawn (was 3da3de8b). single rounding of room stamps (was 3da3de8b); net room stamps and basis note (was 0059d1bc); SR7.37 (was 8146a956; tag fill); CV11-examples (was da383ecb): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was a3c74665)
  ["396ec7f7f10ba901d0067f7f384c4c0fd2bc24d2fdf64a16540efe6f4d3d2a56", "examples/relational.arch"], // RM9.299: fridge redrawn (was 63359362). net room stamps and basis note (was 3a427d10); `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was 678707d4): example source edited (hob landings added)
  ["1fc2287ec1bfb1d1e14c0bba5dce7eb1d5ed5f03c190b55c29faf2779a9567f4", "examples/remodel.arch"], // RM9.299: fridge redrawn (was dda93710). net room stamps and basis note (was 4f6001d0); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b8e85371); SR7.32 (was 566a19e7); SR.15 (was a00d49a4); `centreline_at`, see ./byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was facbd0d5); CV13 (was 5cbb6abf): example source edited (chairs added); CV11-examples (was 7812c747): example source edited (hob landings added)
  ["8af64c4400fc586513cb8babde8b91c16685a86fa770f533c80f35d818427081", "examples/sheet-notes.arch"], // issued sheet note (was 1b86a233); net room stamps and basis note (was c7943850); SR7.37 (was 8e4e97e3; tag fill)
  ["75fcfa2d40aa4d0bd71cb0f3c26c82dbbae243e00a8b35d406251cddbf45a96d", "examples/studio.arch"], // RM9.299: fridge redrawn (was 3a8d08fd). net room stamps and basis note (was 1178add4); CV11-examples (was aadd36ce): example source edited (hob landings added)
  ["2106ca3260ee44d9060e32f43aa05d45b48b732c0506183309aa743667008e53", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was d884d4d1). RM9.299: fridge redrawn (was 6da0368d). Net stamp precision (was a946a02d). single rounding of room stamps (was 6da0368d); net room stamps and basis note (was 1b8ee424); CV08 (was 2177671f): example source edited (sofa turned to face the room); CV11-examples (was 0b3070e3): example source edited (hob landings added)
  ["5651f2b243154dbfba5803e5de7c1f5f43f3dd80dd7c41f792365ac12f69b239", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was f0d7fef0). net room stamps and basis note (was 83cda948)
  ["c6e1f41164eb6e4a90a7acf9da61bd8498ec79ac7cea736e87e6719bc445a992", "examples/tiny-house.arch"], // RM9.438: example source edited (was c08ca2e8). RM9.299: fridge redrawn (was 65ed1348). net room stamps and basis note (was efffc9a1); H10: +6 ring scan, +0 overlap; CV11-examples (was d3dbf4f8): example source edited (hob landings added)
  ["2716331f2294593c2ce846611e7485b92056cc0c8556e2d62af98a01ef393f49", "examples/townhouse.arch"], // RM9.299: fridge redrawn (was 92df1215). net room stamps and basis note (was 31f2be6d); SR7.38 (was 391394cb; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was bffa8d8c): example source edited (chairs added); CV08 (was c13d8f51): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 318761bc); CV11-examples (was 5d131696): example source edited (hob landings added)
  ["0a527272b4bd5629e58a0e182189410c696514593b06b2b9bf45da25251b6344", "examples/transit-hall.arch"], // net room stamps and basis note (was 1582b227)
  ["fde437a08f4710fb8e04f3979040aabb2de818923cb79b2bf5b889dfcfe79dbb", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 19abef79). net room stamps and basis note (was 3fe759c1); SR7.38 (was 6b783a64; thickness figure outside its unchained wall); new example (S2): no rectilinear room; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9be220d7)
  ["d93d1f616d10bc59c54f1c77f93021f971d43405afb88fd628bf0ef5c0632998", "examples/two-bed.arch"], // RM9.299: fridge redrawn (was 33088a5f). net room stamps and basis note (was fcaef524); H10: +6 ring scan, +0 overlap; `centreline_at`, see ./byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was 8f5ccdac); CV13 (was 8b28b25e): example source edited (chairs added); CV11-examples (was 42c35604): example source edited (hob landings added)
  ["677320a59e0b0a37bd865ca7248ab676686cbdebfc421b349333a058dbf33ae4", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was 12ac29ad). RM9.438: example source edited (was 22802132). RM9.299: fridge redrawn (was 10ccdae3). net room stamps and basis note (was 9a1b1c43); H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was cd9e3706): example source edited (hob landings added)
  ["4a178e665d1fa19498f42d0db9e601fd5d1c41cfa04153261b31b91e2a5582be", "test/fixtures/axes-grid.arch"], // net room stamps and basis note (was c4a585b5)
  ["ff98b8c5af05b29859f0f115caf5f2a4b262832c679d70403edd133d8f84482a", "test/fixtures/chain30.arch"], // net room stamps and basis note (was 5336af35); #367, see test/byte-identity-baseline.ts
  ["2a30b39fe333267e06248061ab0c0e6645062a1bb512157eca6c9b372c116f6a", "test/fixtures/dense-bays.arch"], // RM1.5b: a printed negative half rounds away from zero (was e5ebd069). net room stamps and basis note (was cbfb99f4)
  ["0d35966b9c546134463688fc66050f0cace3aa19fe696344ebb2b601196dd5a5", "test/fixtures/dense-office.arch"], // RM9.299: fridge redrawn (was ef58fa5c). Net stamp precision (was dac04810). single rounding of room stamps (was ef58fa5c); net room stamps and basis note (was 7f7f4f6d); SR.15 (was 7042ab31); AL6: a new row; E.18 (was 56a59d22), see ./byte-identity-baseline.ts
  ["7bc922ed5c9f578fb23d7e9e62afb107c4b487f4efb934e0dde5f8655b60d611", "test/fixtures/diff-a.arch"], // net room stamps and basis note (was 3f9b9379)
  ["2c6a618fe5114adf37d4f9ceaf57c2c64e9ba66a420481df99b9fcc0981493da", "test/fixtures/diff-b.arch"], // net room stamps and basis note (was def6a188)
  ["06b82e77a94a566afdb49a84447eadb2995ad81bccf0e267ddd5f4bf3e6d3c81", "test/fixtures/diff-circ-a.arch"], // net room stamps and basis note (was 112de470)
  ["d38a689723f5824fd11f93af9564c4f67916eeaf93b11234e2e35fdeb94e4f09", "test/fixtures/diff-circ-b.arch"], // net room stamps and basis note (was eac0660c)
  ["8d7fc3c3d802154cf7bb86a9ba4f5a865457675bd3b100883863b88c81357bc8", "test/fixtures/lock-before.arch"], // net room stamps and basis note (was fba3413f)
  ["42fc1855b8f348251fd1c5531204c6550743e85ed8fbe30e6bc1f25704e4bd9b", "test/fixtures/lock-partition-moved.arch"], // net room stamps and basis note (was cb9b414d)
  ["68b930457d2bd35f7ec6d6eb8bc2c9886f12ebf956c25edf4fd1910fda7e56b6", "test/fixtures/lock-window-moved.arch"], // net room stamps and basis note (was 911b2c77)
  ["62f0447400067d310847bd110b977d3a1005cc9cb4b63b83db9b759086cbb9ac", "test/fixtures/off-path-bypass.arch"], // RM9.551: lint hints name a change that was tried (was 491aebc4). RM9.552: door hints offer only what fits (was 87b55cda). net room stamps and basis note (was 22c3d60b); RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was 947c91d4); AF9 (was ffa5f189): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  ["bc388751bcace6b81657acb0f45e93caea0615361110929dde6d76c5e6468554", "test/fixtures/schedule-sheet.arch"], // net room stamps and basis note (was 8d32d9e7); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26996528)
  ["0120329cc2c441e35a63cf10f4489ad73f2bd4398b0c5e9330c374900f268915", "test/fixtures/star30.arch"], // net room stamps and basis note (was 36752947); SR.15 (was 2f0c4e2b); #367, see test/byte-identity-baseline.ts
  ["ba566586a6a3852475bf13f669366f968acdda46a2fcd93cbc00f0226db136a4", "test/fixtures/storeys-eaves-overflow.arch"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was c0efa3aa). RM9.438: lint gains W_FURN_CLEARANCE (was 34bfcc5d). RM9.299: fridge redrawn (was 55bc83a8). net room stamps and basis note (was 292a976f); H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was c4068bcf): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 2cc34690, in which neither storey warns; SR7.1h (was 134c4c76): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged; CV11 (was 9d55b519): W_HOB_NO_LANDING registered
  // was 5c3ce8b3. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["c7f59a307241b34c9bffce2308c512728493b23d3118fd33baf43bbb79b054ea", "test/fixtures/zones-levels.arch"], // RM9.2, see ./byte-identity-baseline.ts
  ["07717f60a9d3de34705a44970310535f60883ba1b133680e722b58b4d20039fa", "test/fixtures/zones-wings.arch"], // net room stamps and basis note (was 37950219)
  ["586babb888e215368c5456e2c2acee955e1d55d230653c9a4f89263fa392b2f9", "test/walls-from-rooms/relational.arch"], // RM9.299: fridge redrawn (was 60969b4e). net room stamps and basis note (was 7b254e04); CV11-examples (was 952eaf92): example source edited (hob landings added)
  ["b03c9c75638256f03c45466822ca38dfbbacd48fd8d94e9a2cd12f2abe525cff", "test/walls-from-rooms/studio.arch"], // RM9.299: fridge redrawn (was 3c374094). net room stamps and basis note (was 38353e43); CV11-examples (was 45b54b55): example source edited (hob landings added)
  ["762b02a4e40c35b039d89747bb5f902b3839854608fa71755ebc07c9e7113333", "test/walls-from-rooms/two-bed.arch"], // RM9.299: fridge redrawn (was ba11c4eb). net room stamps and basis note (was 57a133d4); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was c37b6759); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was 23caf64c); CV13 (was dce94a8b): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 08bc5c16): example source edited (hob landings added)
  [
    "0b785d385c94ea9cdb4c03e56a197dbf3d1fd6367e1bbd1a81ca149f3a73f13b", // RM1.5b: a printed negative half rounds away from zero (was a5c93b69). net room stamps and basis note (was e34ebf0b)
    "test/walls-from-rooms/widen-after-authored.arch",
  ],
  ["69713b0bd12062487ac618fe974b2567d98d34f4ccc593dcf89f34f943a684c5", "test/walls-from-rooms/widen.arch"], // net room stamps and basis note (was 926ffff7)
  ["b03c9c75638256f03c45466822ca38dfbbacd48fd8d94e9a2cd12f2abe525cff", "plans:studio-twin"], // RM9.299: fridge redrawn (was 3c374094). net room stamps and basis note (was 38353e43); CV11-examples (was 45b54b55): example source edited (hob landings added)
  ["762b02a4e40c35b039d89747bb5f902b3839854608fa71755ebc07c9e7113333", "plans:two-bed-twin"], // RM9.299: fridge redrawn (was ba11c4eb). net room stamps and basis note (was 57a133d4); H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was c37b6759); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was 23caf64c); CV13 (was dce94a8b): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 08bc5c16): example source edited (hob landings added)
  ["69713b0bd12062487ac618fe974b2567d98d34f4ccc593dcf89f34f943a684c5", "plans:widen-4000"], // net room stamps and basis note (was 926ffff7)
  ["fa9c2460121fa4439d7031e8bf7a290ec412666075233a666dec2b889edd2c6f", "plans:widen-4500"], // RM1.5b: a printed negative half rounds away from zero (was 89162247). net room stamps and basis note (was c2df8198)
  ["e3b1677ee605ab7d3b693f53f46030c1d053e6a8df6bcae29418a8949a74855a", "plans:courtyard"], // net room stamps and basis note (was edfac66f); H10: +6 ring scan, +0 overlap; CV-F1 (was 4c78ce0c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["02685fd442495cbb811b417646c916fccd6dbe87aab2c93171b613dd90ae65fe", "plans:void-hole"], // RM1.5b: a printed negative half rounds away from zero (was 7ace2991). net room stamps and basis note (was c4953137); CV-F1 (was 0a0cde0f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["535d81097635a01d63ab1f1689244ce7417ab2ce7c5f38255bb4130298d36647", "plans:instances"], // net room stamps and basis note (was e5860f56)
  ["71a665f06da1095864803e950c2c6683c84eda099b1115fad01b34a39e6c3691", "plans:coexist"], // net room stamps and basis note (was 36fca535)
  ["385a68ad2ea1c52428bd8f4b6f6250736497c3b43815f677dde5c38b25640b7d", "plans:refused"], // AF7 (RM-D69): only added related notes (was 53e9e1b6, AF7_MAIN)
  ["d935dfc3edb266cebfad8ef0cb90a53129ccb7ab5e3924117aa35f936986c5ae", "plans:open-plan"], // net room stamps and basis note (was cbe5747a); SR7.1c (was 2d0df20c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was d94fc53d; thickness figure outside its unchained wall); SR7.37 (was ab056633; tag fill); CV-F1 (was 0e5fbd67): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["3b03decb893f24f18db7dc5dc2200db621fc516c03a9867b97d209673e260df5", "plans:open-width"], // net room stamps and basis note (was d70c40f1); CV-F1 (was f289077b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["0caa455fb6199d9bf87932008a569a3268b7b9fb137f865a1d20996c138cf32a", "plans:open-instances"], // net room stamps and basis note (was 95a9316d); CV-F1 (was f69a63ac): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["6d2f8ec2e8511dd5497f752dabee9f37fbf42905e5d1774dd9de64762eb131c3", "plans:clauses-refused"],
  ["2b5432886c801d633fdcaaceceb996c43bd269e8ded208bb75a25787ea1c72da", "inline:issue-hybrid"], // net room stamps and basis note (was 88946560); H10: +15 ring scan, +8 overlap
  ["23c3ec5cafe3679ddf3a3a60b1ba222259df3e635894e2a3685e1bd2eb8029b7", "inline:typed-walls"], // net room stamps and basis note (was dd1a8626); H10: +15 ring scan, +8 overlap
  ["ca803fcb949563f4faed910a7852fb74b77bf60618f90a8a40e564713568ce4b", "inline:except-slanted"], // net room stamps and basis note (was 80a6ed51)
  ["8dfe8d21633805ab086da6a06048850cf0d79e7f3ce76f608dc34649e7a6b6a6", "inline:clauses"], // net room stamps and basis note (was 2347b4de); CV-F1 (was 874344a8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["3b1c60af3782d2f6950c344c3d2e53aed286cf7b23a5e8bc7f7ddb5714af616e", "inline:door-beside-excepted-L"], // net room stamps and basis note (was 38cc9a40); H10: +15 ring scan, +8 overlap; `centreline_at`, see ./byte-identity-baseline.ts
  ["b5594f66734a38c712347657a369d0941d6ef0f8642bd5a958691732a25a4613", "inline:door-positions"], // RM9.552: door hints offer only what fits (was 04f14e3b). net room stamps and basis note (was 03cb65e6); `centreline_at`, see ./byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): lint text only
  ["6cdcfa1f97c2a35431c91c5f71134d551e753309c512bacb7640885fe254a2fb", "inline:door-refusals"], // refused as it was, in the same steps: `E_UNKNOWN_REF` and `E_DATUM_UNPLACED` now name the room the line wrote, not `.top` (#401 residue); AF2 (was 28e9a779): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give 28e9a779; AF9 (was afbed95c): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
];

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [
  ["plans:refused", "53e9e1b6d9ec05af01975bbf4cb45daf9643638b67fd1803a71a678a51769869"],
];

suite("rectilinear rooms: the byte-identity law", () => {
  it("the table pins every row, and no row reaches the form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => reachesTheForm(r.src, worldOf(r.dir))).map((r) => r.name)).toEqual([]);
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
    for (const [name, digest] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      expect(lawDigest(af7StrippedApi(API), row.src, worldOf(row.dir)), name).toBe(digest);
    }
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
