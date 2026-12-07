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

import { af7StrippedApi } from "./helpers/af7-notes.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { clearResolveCache, evaluationSteps, resolveAll } from "../src/ir.js";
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
  ["262def0349197a52678b48368bc427c7bd002861a06506cb9353dea8772119fe", "examples/accessible.arch"],
  ["82c80caaba2fdb246482f3680adec0f0d0114bf23959bd6f642f9267df01be40", "examples/aquarium.arch"], // SR7.1n: the south chain's corner witness line at x 60000 starts on the concourse partition's face (y 30100), not the extent line (y 40150) (was a914093c); H10: +1469 ring scan, +939 overlap
  ["44575ad4610b8698bb5193ccfbd2a35fae9638f3eecbcaf9bb65b40041d7545d", "examples/attached.arch"],
  ["9271623faebee87aa4cc40d0e943548f2a1783d264cde4442bf86af37c1a990b", "examples/bungalow.arch"], // H10: +6 ring scan, +0 overlap; CV13 (was 25a7e576): example source edited (chairs added); CV11-examples (was 3edc3813): example source edited (hob landings added)
  ["987a3e54fded2028dcdec4b64f39a6a8769d1dae1beb8eb2fc68e28b121f740f", "examples/classroom-block.arch"], // SR7.37 (was df2be918; tag fill)
  ["04d0d80e3437c0d0741144103dc8dc5ad941b72d04c4f7cb411980c0e7a83248", "examples/clinic.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3db6eb8d)
  ["7ad12c44cd270c74c03b841e8568486042f21bb9a5647b3d9869ac572f6f812f", "examples/corner-cafe.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 3bba7cb3); #367, see test/byte-identity-baseline.ts; CV11-examples (was 5bfc83bb): example source edited (hob landings added)
  ["e018ff22757729873ef75a78928f702b924dfe5cee34e68fe2d99b9c80d65219", "examples/courtyard-house.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7b795a3f); H10: +34 ring scan, +0 overlap; CV13 (was 831f2361): example source edited (chairs added); CV11-examples (was 9c86f4d1): example source edited (hob landings added)
  ["a43295706efe4d7973dcf122888028597af92a9f4d460206b123a57b3de8d535", "examples/furnished-flat.arch"], // CV11-examples (was d4c16e52): example source edited (hob landings added)
  ["20483588dff5ba2e3ccfd05f2f7e5208036426fd579d0c06bea6151ff7fd6b67", "examples/gallery-l.arch"], // H10: +21 ring scan, +8 overlap
  ["93804da859462870061c55906dc48491cd0412b30bf70c1e3cdd642bfd50446b", "examples/garden-house.arch"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was 62a3fc1d); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was e5b6d7f0); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0b987774); SR7.73: lounger drawn along its length (was 4d8bc8ad); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was e0a0a49d); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 872c88ae); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 77e6d989); SR7.1 (was 86ea9264; chains stand off the building, not the ground); SR7.37 (was deec3733; label mask); H10: +36 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header (was 89ea3236); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 681b232e); CV11-examples (was e212099a): example source edited (hob landings added)
  ["9c69f5cd8f0599deb27afc281bc56e6c103e2a24efa932470ea9ce1a2832c02f", "examples/garden-loft.arch"], // CV13 (was 401f1c0c): example source edited (chairs added); CV11-examples (was 08e9c543): example source edited (hob landings added)
  ["d0acf3effc3e8d115cdcb790de3a695d254140bac3bd4e7abe277c0a4e3e5778", "examples/hexagon-pavilion.arch"], // H10: +36 ring scan, +92 overlap; CV13 (was d9a3b8c6): example source edited (chairs added)
  ["806c5aa452992dc6b7a1cd89ce181d0ffb0635e718ea3cca7bb66c5ea84200bb", "examples/hillside-villa.arch"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d6162020); SR7.73: lounger drawn along its length (was 1970f822); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 03c7cfac); SR7.1 (was a15ad11d; chains stand off the building, not the ground); SR7.37 (was e9cdb539; label mask); H10: +32 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header (was c0385530); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 5522225a); CV11-examples (was 7dce772e): example source edited (hob landings added)
  ["e988b1989ca1f1405de008596da2b126cd86c4954e15887423e4a27b672797bf", "examples/imports.arch"], // CV11-examples (was 7d331b65): example source edited (hob landings added)
  ["bb1689bc6b74b6838bbd862e0c7de037e40b4b6401e532cae59ced80d527638c", "examples/knob-flat.arch"], // new example (P4, the knobs example); CV11-examples (was 26816d79): example source edited (hob landings added)
  ["3b69bd99ba24464fe490d5ba4f615ab928ec41f4a3896c803c44b399cb5e61fb", "examples/laneway-house.arch"], // CV13 (was fee16d24): example source edited (chairs added); CV11-examples (was 238a72ee): example source edited (hob landings added)
  ["3e491e8b227da667d85028fa764f4748ddb00aa38de2f965b463f63a49c79d45", "examples/library.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 28e95e34); CV11-examples (was 23ba3a27): example source edited (hob landings added)
  ["a23d06b219ce4d3b6eed9b6d554a8bf361a63a617dbca9bb5911a681e9f12fc3", "examples/materials.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f44cf859)
  ["e949de01e019689e380fadbf6801c76b79b1f184a8e327f3dd9f67ba5179280c", "examples/museum-wing.arch"],
  ["a4976a4998a0879673f204c5b2380da1d6d076b541c71d5e0aec2ee0704807a0", "examples/museum-wings.arch"],
  ["e6bbbec9817d58a5bee06cc6ca00b3606a5d66dfea66e58c65fc980765ef7be0", "examples/museum.arch"], // CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header (was 6e9a779e)
  ["e5c34d6978bd49dec5063e1269e7d39bf538dfef5cdfe0ecd92507725df683d1", "examples/one-room.arch"],
  ["1cea397c4ccf63c7117cd82a688c20fbf83a3929321bd0d17d35ac314ff54526", "examples/parametric.arch"],
  ["0059d1bc5c51cd02e6764dbadfe1b25372c00d906cc1d263b463870369065cd3", "examples/practice-office.arch"], // SR7.37 (was 8146a956; tag fill); CV11-examples (was da383ecb): example source edited (hob landings added)
  ["e14facccd1120d82e1c2d8d1f049262cbf7e536f12af6f0840d5872827db86c6", "examples/relational.arch"], // `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was 678707d4): example source edited (hob landings added)
  ["6ae4a7d1f8a4bffe214f89f34f2120fc305100e2d7339ba99e93fe2c413cd54f", "examples/remodel.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b8e85371); SR7.32 (was 566a19e7); SR.15 (was a00d49a4); `centreline_at`, see ./byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was facbd0d5); CV13 (was 5cbb6abf): example source edited (chairs added); CV11-examples (was 7812c747): example source edited (hob landings added)
  ["c7943850853d0bff1a61c33fda8ec0865e715acae532409d018388825aa7737f", "examples/sheet-notes.arch"], // SR7.37 (was 8e4e97e3; tag fill)
  ["3355616eafbd1e4432ee68247fda21f0e5f9c39ce705eee1bc4213c033db152b", "examples/studio.arch"], // CV11-examples (was aadd36ce): example source edited (hob landings added)
  ["1b8ee42433b1bf63d75e864d9d2e442650c35e4e9308f5c53366a8ae2914cd5e", "examples/terrace-row.arch"], // CV08 (was 2177671f): example source edited (sofa turned to face the room); CV11-examples (was 0b3070e3): example source edited (hob landings added)
  ["581409daa1ba3e4a05cf5faf0e9b88b139941b6c33ae4d9cbc89a1b44d690f01", "examples/themed.arch"],
  ["efffc9a1e44b2662e1d3fc600c17f147550093fb9773a89a7a3d5259d5d5a0d0", "examples/tiny-house.arch"], // H10: +6 ring scan, +0 overlap; CV11-examples (was d3dbf4f8): example source edited (hob landings added)
  ["31f2be6dec75ff675459876d13565705f28f1d86a3acc22e2d560125c7429efc", "examples/townhouse.arch"], // SR7.38 (was 391394cb; thickness figure outside its unchained wall); H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was bffa8d8c): example source edited (chairs added); CV08 (was c13d8f51): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 318761bc); CV11-examples (was 5d131696): example source edited (hob landings added)
  ["1582b2276e4992205c712bdac6678bf27056c2ae5c1b26a13d6ed29f41cb877b", "examples/transit-hall.arch"],
  ["3fe759c1b15d0f84b1bd7c62dcdaf4cd095c04b5328ee4de667e46afe5c5ce58", "examples/turning-stair.arch"], // SR7.38 (was 6b783a64; thickness figure outside its unchained wall); new example (S2): no rectilinear room; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 9be220d7)
  ["e0d47a583bcaddb6a8dd1d8a830b70a2dae97384905f64c3bc88d5ca49defa3e", "examples/two-bed.arch"], // H10: +6 ring scan, +0 overlap; `centreline_at`, see ./byte-identity-baseline.ts; CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was 8f5ccdac); CV13 (was 8b28b25e): example source edited (chairs added); CV11-examples (was 42c35604): example source edited (hob landings added)
  ["9a1b1c4374f7a2a756461ca3c986bb402383b0656a2f6384aaa31d56fff67d37", "examples/two-storey.arch"], // H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was cd9e3706): example source edited (hob landings added)
  ["c4a585b5e4993d13f8eb5450544c3c6ac314d685a5a8edb92e7f9939aba83e9d", "test/fixtures/axes-grid.arch"],
  ["5336af359d30144ea7f14a069b605773dab5615c8a72f5182a07dfd03d318ada", "test/fixtures/chain30.arch"], // #367, see test/byte-identity-baseline.ts
  ["cbfb99f4c6105f1dc4686f8c90aae852f5c78f87bbf40cfdcf3271bbf3e1bb04", "test/fixtures/dense-bays.arch"],
  ["7f7f4f6dfc6e42e65d7da40f9271f5ff40fc3620a5f9346f9bbf7c5e2f312298", "test/fixtures/dense-office.arch"], // SR.15 (was 7042ab31); AL6: a new row; E.18 (was 56a59d22), see ./byte-identity-baseline.ts
  ["3f9b93799a04497b79ad1a64e8a9ab39396afc6f3cc2e7926b166c22932b40cd", "test/fixtures/diff-a.arch"],
  ["def6a1888f39f8cece746688cc51129fa95abe845502c284403c1bba8dba70aa", "test/fixtures/diff-b.arch"],
  ["112de470442386e3d55823c4184edc7dde68c862d1c929f86b103a64a93641c2", "test/fixtures/diff-circ-a.arch"],
  ["eac0660c1fdf0623c05d687c7c1dc6dd555b07cd0f3109c706cfcaabd01e2f54", "test/fixtures/diff-circ-b.arch"],
  ["fba3413f6775161d75a13c20ce352e9db7617cc7c2862c9828dea25b83b0f42a", "test/fixtures/lock-before.arch"],
  ["cb9b414d1452e9c9e6e5091818f7806ae8f249812f91779431a12607c57477ef", "test/fixtures/lock-partition-moved.arch"],
  ["911b2c771e68c9931bab3f95995873a2027f757705140f4bbcd53e4a3fb9df76", "test/fixtures/lock-window-moved.arch"],
  ["22c3d60b37fd63f9204464d6a500e83b31d815daaabd02ba1a73d64629435299", "test/fixtures/off-path-bypass.arch"], // RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was 947c91d4); AF9 (was ffa5f189): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  ["8d32d9e7efe12e8c2a08600ce65348adba7b5452918a3aeb17372cfa9dc40853", "test/fixtures/schedule-sheet.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26996528)
  ["367529478d89e9167dfa86ea16051810021e1f6701248151bb09933dae809523", "test/fixtures/star30.arch"], // SR.15 (was 2f0c4e2b); #367, see test/byte-identity-baseline.ts
  ["9d55b51909310df34548dab83f611fa3f0716bc58590ae4a9f9dc11dc1f7c1dc", "test/fixtures/storeys-eaves-overflow.arch"], // H10: +12 ring scan, +0 overlap; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was c4068bcf): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 2cc34690, in which neither storey warns; SR7.1h (was 134c4c76): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged
  // was 5c3ce8b3. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["c7f59a307241b34c9bffce2308c512728493b23d3118fd33baf43bbb79b054ea", "test/fixtures/zones-levels.arch"], // RM9.2, see ./byte-identity-baseline.ts
  ["3795021918eab02d38979618173a348100b1b7e0265d3a0308c8ee12dc4fb8dd", "test/fixtures/zones-wings.arch"],
  ["81fb089276bd96bebdcb2454773c88620ef5ca96f7258f96fb8dd51b9eb97eb6", "test/walls-from-rooms/relational.arch"], // CV11-examples (was 952eaf92): example source edited (hob landings added)
  ["730812b19823c4134d73d6204970841562fc54a6e0155469c5441c28fc1399f3", "test/walls-from-rooms/studio.arch"], // CV11-examples (was 45b54b55): example source edited (hob landings added)
  ["a681ef80adaa57e69c1c3347d0910ba7b6498849f1050a8b661b1ba1b8cba4ab", "test/walls-from-rooms/two-bed.arch"], // H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was c37b6759); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was 23caf64c); CV13 (was dce94a8b): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 08bc5c16): example source edited (hob landings added)
  [
    "e34ebf0bb5db581599908cb00a756d35ca6123585b36cc7bb31cebf1dbe5a6d7",
    "test/walls-from-rooms/widen-after-authored.arch",
  ],
  ["926ffff72612a4181cca6a69c423dd217536149ecb546237451555a9a420ca2b", "test/walls-from-rooms/widen.arch"],
  ["730812b19823c4134d73d6204970841562fc54a6e0155469c5441c28fc1399f3", "plans:studio-twin"], // CV11-examples (was 45b54b55): example source edited (hob landings added)
  ["a681ef80adaa57e69c1c3347d0910ba7b6498849f1050a8b661b1ba1b8cba4ab", "plans:two-bed-twin"], // H10: +6 ring scan, +0 overlap; RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was c37b6759); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was 23caf64c); CV13 (was dce94a8b): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 08bc5c16): example source edited (hob landings added)
  ["926ffff72612a4181cca6a69c423dd217536149ecb546237451555a9a420ca2b", "plans:widen-4000"],
  ["c2df8198835d6360cb2895b79d725c4f0516c5f3e118b3d239e9d489132d51cd", "plans:widen-4500"],
  ["edfac66ffb6768d62e19403f7e00365621e3b08aadc3cc47f0b0484059b163a3", "plans:courtyard"], // H10: +6 ring scan, +0 overlap; CV-F1 (was 4c78ce0c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["c4953137f2d7e522d08a029bb341fd19a835f61e9a37c593748890db53800484", "plans:void-hole"], // CV-F1 (was 0a0cde0f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["e5860f56aa6538d37522276265fee7f6fabc65f8c412aae74b7580f1f1322c2a", "plans:instances"],
  ["36fca5359a7a3d2b364681815f85fcb3b1dae34841a62ccf0cbcaff56c6860fb", "plans:coexist"],
  ["385a68ad2ea1c52428bd8f4b6f6250736497c3b43815f677dde5c38b25640b7d", "plans:refused"], // AF7 (RM-D69): only added related notes (was 53e9e1b6, AF7_MAIN)
  ["cbe5747adfd6d03a7287b895ba5267e94d537b0dfeb9e5c937c7af1e923e3f65", "plans:open-plan"], // SR7.1c (was 2d0df20c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was d94fc53d; thickness figure outside its unchained wall); SR7.37 (was ab056633; tag fill); CV-F1 (was 0e5fbd67): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["d70c40f15229ee66e05b1b7929699e994d39240ccc014ce67546870a89ea4004", "plans:open-width"], // CV-F1 (was f289077b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["95a9316d71b9783a46eba31a24a186f57d2cc21460c65dbc61dcb8199901e8cf", "plans:open-instances"], // CV-F1 (was f69a63ac): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["6d2f8ec2e8511dd5497f752dabee9f37fbf42905e5d1774dd9de64762eb131c3", "plans:clauses-refused"],
  ["889465609e8eb6e43ad713ed4a296e525013a60e5b442546cfbeca7de0f664de", "inline:issue-hybrid"], // H10: +15 ring scan, +8 overlap
  ["dd1a86262ce68c313653113d1c5e214652c86b42ecf399e45c7ffa7f16f589c5", "inline:typed-walls"], // H10: +15 ring scan, +8 overlap
  ["80a6ed511c4e8c1f2a7a3cd62782651f731b613eaad4cb18fd2465abc1de91b3", "inline:except-slanted"],
  ["2347b4de5733db3de2b880299a814e27c1f92146f3e81eb76332318d360fdf89", "inline:clauses"], // CV-F1 (was 874344a8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["38cc9a4086d56351eeaedd9b8a088ac60c3e04bc0865089d50ed929f813216b9", "inline:door-beside-excepted-L"], // H10: +15 ring scan, +8 overlap; `centreline_at`, see ./byte-identity-baseline.ts
  ["03cb65e691bdcc7bec6e8382a8528924e6e470e3e98817a380d653b299862347", "inline:door-positions"], // `centreline_at`, see ./byte-identity-baseline.ts; `W_SWING_OBSTRUCTED`'s hints name no `<wall>` on a derived wall (#401 residue): lint text only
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

  it.each(BASELINE)("%s %s", (digest, name) => {
    const row = ROWS.find((r) => r.name === name)!;
    expect(lawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
  });
});
