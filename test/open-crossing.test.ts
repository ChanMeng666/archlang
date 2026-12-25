/**
 * `open between` boundaries at one crossing (issue #368): the block left where they meet is
 * removed from the drawing, whole where every run is open, all but the wall left where one stands,
 * and nothing else moves.
 *
 * Why it is removed rather than reported: no statement asks for it, `describe()` names no such
 * thing, `column` is how a plan asks for one, and a warning would name a defect the author has no
 * way to fix. It is the bands' overlap, 120 x 120 mm in the filed plan.
 *
 * Every digest here was **measured against `src/` at `2649b9dd`** (`main` before the four-way
 * fix), with that tree extracted by `git archive` and its own digest body run against it, unless
 * its table says otherwise. A moved row is a finding to explain (`docs/testing.md` section 3),
 * never a re-pin.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 25 digests, of the
 * 25 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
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
import { sha256 } from "./helpers/digest.js";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, joinWallSet, lint, resolvePlan, toScene } from "../src/index.js";
import { loopWinding } from "../src/geometry/band.js";
import { classifyWallSet } from "../src/wall-classify.js";
import {
  type CompilerApi,
  allStoreysDigestWithDiagnostics,
  semanticDigestWith,
} from "./helpers/byte-identity-digest.js";
import { FLUSH, FOUR_OPEN, FOUR_OPEN_PLACED, THREE_OPEN_PLACED, UNMOVED } from "./tables/open-crossing-plans.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

const wallsOf = (src: string) => {
  const ir = resolvePlan(src).ir;
  if (!ir) throw new Error("the plan must resolve");
  return ir.walls;
};

type Walls = ReturnType<typeof wallsOf>;
type At = { x: number; y: number };

/** Is there wall at `p` in what the joinery makes of these walls? */
const solidAt = (walls: Walls, p: At): boolean =>
  (joinWallSet(walls, [])?.result.outline ?? []).reduce((n, l) => n + loopWinding(l, p), 0) !== 0;

const stripped = (walls: Walls): Walls => walls.map((w) => ({ ...w, openings: [] }));

/** The points where `arms` `open between` runs end. */
const crossings = (walls: Walls, arms = 4): At[] => {
  const ends = walls.filter((w) => w._derived?.open).flatMap((w) => w.points);
  const same =
    (p: At) =>
    (q: At): boolean =>
      q.x === p.x && q.y === p.y;
  return ends.filter((p, i) => ends.findIndex(same(p)) === i && ends.filter(same(p)).length === arms);
};

/** The direction the one derived run left closed leaves `p` in. */
const standsAt = (walls: Walls, p: At): At => {
  const left = walls.filter(
    (w) => w._derived && !w._derived.open && w.points.length === 2 && w.points.some((q) => q.x === p.x && q.y === p.y),
  );
  expect(left).toHaveLength(1);
  const far = left[0]!.points.find((q) => q.x !== p.x || q.y !== p.y)!;
  return { x: Math.sign(far.x - p.x), y: Math.sign(far.y - p.y) };
};

const DIRECTIONS = {
  n: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  e: { x: 1, y: 0 },
  w: { x: -1, y: 0 },
};

/** Measured at `2649b9dd` (see the header). */
const FOUR_OPEN_SVG = "bea741f02facc55c5a946faa9727c6d4faae2d10c94ed4cd17989f04c653cc5e"; // RM1.5b: a printed negative half rounds away from zero (was b0e7b5ff). net room stamps and basis note (was 194956c0)
const FOUR_OPEN_SEMANTIC = "43f40eeebe799810d044349d13f124db9bb886c24dacc07e1cc55558cbd45019"; // CV-F1 (was 49c3ae1b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
// was 6680e7767ccf03d14e31beeafec0c9eb502f2234f71ca9b524acfbbfb6d109fa. RM1.4: snapping is now reported: the plan writes
// `partition 120` under `grid 50` (drawn 100), so describe() carries two W_GRID_SNAPPED; with them removed the old digest returns.
// Then bb3dce0d; RM1.4: the W_GRID_SNAPPED span points at the written value (`120`, not the whole statement).
const PLACED_SEMANTIC = "a9d6f14e255ccec46ed45fc755e2eb14162bc0b58753efff99571f9ffcff465f"; // CV-F1 (was 90a48e9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header), the first three at `dff02717`. */
const UNMOVED_DIGESTS: [string, string][] = [
  ["two-open-corner", "07f4e9ce1f438cbc28fe7ee4c2601478eb009fc887461f0c44cd1c3c23a6587d"], // RM1.5b: a printed negative half rounds away from zero (was b4146a07). net room stamps and basis note (was c287dad1); CV-F1 (was e89d040b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["two-open-across", "895e3622e66e58ee236874420b204ed33fffed81ae7d840ead4c6712ed61384c"], // RM1.5b: a printed negative half rounds away from zero (was a1572b7c). net room stamps and basis note (was b5dee64b); CV-F1 (was 7bbebfa5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["authored-fourth", "9192f25e6b3ab5937355e08ac8f06d7b1d6105145eaceafcdd37a70e67f427ae"], // RM1.5b: a printed negative half rounds away from zero (was 04f029b7). net room stamps and basis note (was 0700e992); CV-F1 (was cbfd782f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-through", "6c25dec9adbf580f15a0dc9d573c97538769cf95b8554ab588634b92cfbc8b6e"], // RM1.5b: a printed negative half rounds away from zero (was deed2d88). net room stamps and basis note (was 5705e661); CV-F1 (was 45f54c9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-over", "13e05b860f4e241d2c6fdabaff908f92bf75e24da12c5660eff3b1e63e85d385"], // RM1.5b: a printed negative half rounds away from zero (was 1522a3c6). net room stamps and basis note (was 13ffcf3d); CV-F1 (was b063a68e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-beside", "dc8fa7a93803ee963c5087a1c07504da6635258caf2038048019b9d047abaa1d"], // RM1.5b: a printed negative half rounds away from zero (was c968edb7). net room stamps and basis note (was 61c8f0c1); CV-F1 (was feb4d99b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["authored-flush", "ac787b2b56216e970c7635acf809e2ea48edc5eaaea11f777a286c5d30c663d8"], // RM1.5b: a printed negative half rounds away from zero (was ed94d0de). net room stamps and basis note (was fd9f696d); CV-F1 (was d8516588): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
];

/**
 * The plans whose crossing this fix draws differently: `[name, semantic, drawn]`.
 *
 * `semantic` (`describe()` + `lint()`) was **measured at `dff02717`**, `main` before this fix, by
 * the same `git archive` route, and has not moved, but for the wording `door-on-narrowed` says
 * beside its value. `drawn` (every page, `describe()`, `lint()`, diagnostics) is **re-pinned
 * deliberately at this fix**, and only the drawing moved in it: the reason stands beside each
 * value, and each `was` is the digest it held until now.
 */
const FLUSH_DIGESTS: [string, string, string][] = [
  // was 8116502d (at 2649b9dd, when it sat in the unmoved table). c|d ran 60 mm past the crossing, on its square cap and the
  // stubs of the three open runs; it now ends on the point, the issue's expected drawing.
  [
    "three-open",
    "fe1ec48f27f41ec9a8428645233661c4a154dc989f8ba1fd4f9f038148745162", // CV-F1 (was c9072388): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "bffb256807fdc9a0caefbb3a0e97b06cf8a8f5370866886304f4b564b1f2a086", // RM1.5b: a printed negative half rounds away from zero (was 14258416). net room stamps and basis note (was 021a86ea); CV-F1 (was d98dae7a): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New rows, the same reading in the other three directions, at dff02717 the same 60 mm past.
  [
    "three-open-north",
    "fab43a6041f3d84d4514d8e13fdb4d05e1a274593d5c9a2c408422d89c652d6a", // CV-F1 (was 97b92846): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "fef44f61a7838e96e3290ccaa7364f1d3a17f0cfdabb7efa8fbab59dcf621f8e", // RM1.5b: a printed negative half rounds away from zero (was 6896813e). net room stamps and basis note (was 24c51767); CV-F1 (was a4c0f984): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "three-open-west",
    "a70e4cf0fd1432414f2c9cb7a1c88a78e8d15086a4cfafc31f8c0b4eda3e2e07", // CV-F1 (was 721bd2e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "5eed2bbde34a0aa7f43c975b11ef069b4bf12b20826ebc88c3ae627c2c9ee8fa", // RM1.5b: a printed negative half rounds away from zero (was 80e13c24). net room stamps and basis note (was 2a501667); CV-F1 (was 83a6e877): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "three-open-east",
    "3e6a0f3a45fa56a80c8c054217020a8a3d1382f38d6a6873321ccc26daa734a2", // CV-F1 (was 76675bfb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "35ded6ff075bc39243892397bc60d7ab5a09d6749c0fff7de384f63f808df045", // RM1.5b: a printed negative half rounds away from zero (was 988cb740). net room stamps and basis note (was eeedcaa6); CV-F1 (was 01609ebd): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New row: the wall left is 200 mm, and it ran 100 mm past on its own cap.
  [
    "three-open-thick",
    "1102dbe04f7517918e9f45f838fc6bcbeade24121631da32625965d8ee54a0b5", // CV-F1 (was aa604050): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "b03cbb1f21e0f44f9760e95a2e8ea730591b4c77e67500dca2f47a471785af7c", // RM1.5b: a printed negative half rounds away from zero (was 71950ae5). net room stamps and basis note (was c66350f2); CV-F1 (was 1689fbad): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New row: the wall left is 60 mm, and the 120 mm block stood wider than it on both sides.
  [
    "three-open-thin",
    "d4b83b205e001c66dfffc4d75caa9684afaafa0f61ab1c40cafe6f90e16a335f", // CV-F1 (was 894aeef5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "ef024196bf888891648bf7def50eebda64d1f2c4b91162df4c4096c09fa4af26", // RM1.5b: a printed negative half rounds away from zero (was 289fe606). net room stamps and basis note (was 38247ede); CV-F1 (was cd44cfff): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // was d3a57ef3 (at 2649b9dd, when it sat in the unmoved table). A `width` that stops short leaves the run standing at the
  // crossing, so this is `three-open` with the wall's far end cut by an opening: the same 60 mm.
  [
    "narrowed",
    "3a3350c10259a2f4238002eec5017158cea265c7217477f7e55f56fc3b3489e0", // CV-F1 (was efa0f967): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "6c3214687736d6ade97b4e36592b7dff1785e0454adb7bad883addee13299077", // RM1.5b: a printed negative half rounds away from zero (was 81ad1ea4). net room stamps and basis note (was cdd40b6e); CV-F1 (was 1fe71128): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // was 63d4b612 (at 2649b9dd, when it sat in the unmoved table). The same 60 mm; the door's jamb at y 3060 keeps the 60 mm
  // of c|d between it and the crossing, which is what stands there of the wall it hangs on.
  // The one row whose `semantic` moved, from 3023c5c4 (and `drawn`, from e83216f4): its one
  // W_OPENING_AT_JUNCTION called the open boundary at c|d's free end a partition wall, and now names
  // it for what is drawn. Three strings, the message and two hints; put them back and both old
  // digests come back, so nothing else in either payload moved.
  [
    "door-on-narrowed",
    "efa200d0833b48e92dae450772442328e290a944f388210138369bbd3ac312dc", // CV-F1 (was 6e080fe8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "d9333969b9455fc4c3a0b56562598e6a306d3da8e557c4297566cff219e95551", // RM1.5b: a printed negative half rounds away from zero (was 42c63bf6). net room stamps and basis note (was 0286333c); CV-F1 (was cc034f7e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // was a122b452 (at 2649b9dd, when it sat in the unmoved table), pinned then as outside #368's four. Three open runs meet
  // at the T and none stands, so its 120 mm square is the same pier: re-pinned on the issue's
  // "no wall material stays" now every arm at a point is read, whatever their number.
  [
    "open-tee",
    "11280be2c7a4055b41f1f18c640b14062028321870295ca4b5f2c7eb4c974281", // RM9.528: what lights a room, stair arrivals and slides that fit (was 931fb92a).
    "00f3924d9a501582296810203c0fb61801a6bfe3f86b651f048a843dd2c0fe78", // RM1.5b: a printed negative half rounds away from zero (was 6c9d81ac). RM9.528: what lights a room, stair arrivals and slides that fit (was 16bdace7).
  ], // net room stamps and basis note (was ebcf80e7)
  // New rows: one run stands at a T, and it ran 60 mm past the point as `three-open` did.
  [
    "tee-stem-stands",
    "af5ad0c29d525aa53ad68ceba9abc05a5b6c61fc55b5b5568ac7c5a708eb94ec", // CV-F1 (was 5e211ac0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "bbc9fb26cb28ed6d006903d82251e030dcaef98c6aeab255056bc704325f4187", // RM1.5b: a printed negative half rounds away from zero (was fc21293c). net room stamps and basis note (was 700af7f1); CV-F1 (was 812e65c5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "tee-line-stands",
    "a672a39bea7e3770110734869681c47ff1eb8c371e30b9780949e4578b9d5716", // CV-F1 (was cdc23ca3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "3eeb04b40c12f47fbdb5107061314a2f2dd40720c78fb6716c5be9b6cddf8b56", // RM1.5b: a printed negative half rounds away from zero (was a820031b). net room stamps and basis note (was a6f1495e); CV-F1 (was 8ffa05c8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
];

/** `describe()` + `lint()` of {@link THREE_OPEN_PLACED}, measured at `dff02717`. */
// was c8fb85b921a2bd06e974356a3e1b065b052d33ca53978a4035b1c4fee609001a. RM1.4: snapping is now reported, as for
// PLACED_SEMANTIC above (two W_GRID_SNAPPED for `partition 120` under `grid 50`); with them removed the old digest returns.
// Then 565dff9d; RM1.4: the W_GRID_SNAPPED span points at the written value.
const THREE_PLACED_SEMANTIC = "aebfffeb0fbacbab685cc5180250ad4cbd70884b6a4882bd519dfc6d0fa48162"; // CV-F1 (was cf41d127): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header): every plan of `examples/` and `test/fixtures/`. */
const CORPUS: [string, string][] = [
  ["examples/accessible.arch", "90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789"], // net room stamps and basis note (was 5f69fe78)
  ["examples/aquarium.arch", "8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301"], // Net stamp precision (was 8e8dd808). net room stamps and basis note (was 0d4ae229). RM9.45 round 4: half-up net rounding (was b9a763ab)
  ["examples/attached.arch", "d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d"], // net room stamps and basis note (was 07995653)
  ["examples/bungalow.arch", "c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643"], // RM9.299: fridge redrawn (was 53c2ffed). net room stamps and basis note (was 852b984b); CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74). net room stamps and basis note (was aea6fc4e); SR7.37 (was 4d558795; tag fill)
  ["examples/clinic.arch", "f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e"], // single rounding of room stamps (was f1544fcb); net room stamps and basis note (was 2a9eaea4); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce). RM9.45 round 4: half-up net rounding (was 6b6fb44e)
  ["examples/corner-cafe.arch", "c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae"], // RM9.299: fridge redrawn (was d740f0f9). net room stamps and basis note (was e9cd9492); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8"], // RM9.299: fridge redrawn (was 651f25bc). RM9.299: bunk_bed and crib redrawn (was 0710ea72); net room stamps and basis note (was 50131370); SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442"], // RM9.299: fridge redrawn (was 889ec701). Net stamp precision (was 889ec701). net room stamps and basis note (was 764dd817); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was c4e54189)
  ["examples/furnished-flat.arch", "35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de"], // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10). RM9.299: vanity redrawn (was 22ab6bd0); RM9.299: the bidet redrawn (was 18632c5a); net room stamps and basis note (was 4a8ce457); CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa"], // Net stamp precision (was cd26884b). single rounding of room stamps (was 18a96064); net room stamps and basis note (was f3d86da1)
  ["examples/garden-house.arch", "d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c"], // RM9.299: dryer, fridge redrawn (was 0a246a2e). RM9.299: the bicycle redrawn (was b23e8fb4); RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c); single rounding of room stamps (was d8193e1c); net room stamps and basis note (was 1314f10e); SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 654b6d96)
  ["examples/garden-loft.arch", "c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965"], // RM9.438: example source edited (was 30e7c6fd). RM9.299: fridge redrawn (was 0e156cc7). net room stamps and basis note (was 3e3be924); CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2"], // RM9.367: remove duplicate φ6000 (was 5e14cae9). net room stamps and basis note (was 710beb6b); CV13 (was 3078765c): example source edited (chairs added)
  ["examples/hillside-villa.arch", "96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4"], // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81). net room stamps and basis note (was 90afea4a); SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"], // CV11-examples (was a0341285): example source edited (hob landings added)
  ["examples/knob-flat.arch", "78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658"], // net room stamps and basis note (was 8d632bdf); new example (P4, the knobs example), see header; CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d). RM9.299: fridge redrawn (was 559e9ffd). net room stamps and basis note (was 967ae840); CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984). RM9.299: fridge redrawn (was 9814b7cb). net room stamps and basis note (was 1715ba3d); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195"], // net room stamps and basis note (was 1c510145); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967); RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["examples/museum-wing.arch", "4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6"], // net room stamps and basis note (was add9b13a)
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3"], // Net stamp precision (was 65efe54e). net room stamps and basis note (was bf1d425c). RM9.45 round 4: half-up net rounding (was 04de0961)
  ["examples/one-room.arch", "3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5"], // net room stamps and basis note (was 8c47e263)
  ["examples/parametric.arch", "1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce"], // net room stamps and basis note (was 8fe64d76); RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["examples/practice-office.arch", "7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f"], // RM9.299: fridge redrawn (was 1d151495). single rounding of room stamps (was 1d151495); net room stamps and basis note (was c6d08be2); SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added). RM9.45 round 4: half-up net rounding (was 9152d151)
  ["examples/relational.arch", "f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19"], // RM9.299: fridge redrawn (was 10e13b28). net room stamps and basis note (was 28d82677); `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/remodel.arch", "c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7"], // RM9.299: fridge redrawn (was 793b3090). net room stamps and basis note (was 42e944e1); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f"], // issued sheet note (was 27e4713c); net room stamps and basis note (was a269821b); SR7.37 (was 708332c1; tag fill)
  ["examples/studio.arch", "a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef"], // RM9.299: fridge redrawn (was 596c87df). net room stamps and basis note (was 92e5f9d0); CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd). RM9.299: fridge redrawn (was 84613296). Net stamp precision (was 5d42ac0c). single rounding of room stamps (was 84613296); net room stamps and basis note (was fa5792f3); CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35). net room stamps and basis note (was cd70df9b)
  ["examples/tiny-house.arch", "cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b"], // RM9.438: example source edited (was 2007cec1). RM9.299: fridge redrawn (was e3b75eb1). net room stamps and basis note (was 23afd6e9); CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453"], // RM9.299: fridge redrawn (was a8048bf0). net room stamps and basis note (was 1de04443); SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de"], // net room stamps and basis note (was 649e39d3)
  ["examples/turning-stair.arch", "00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see header; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["examples/two-bed.arch", "ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473"], // RM9.299: fridge redrawn (was faa904f4). net room stamps and basis note (was 9c7b7d3e); `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42). RM9.299: fridge redrawn (was b021c696). net room stamps and basis note (was 9eb43412); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["test/fixtures/axes-grid.arch", "a5707603286515132e9d1bdc2fd68d8e371a79cc3886324c4eb08fbb107bd0d3"], // net room stamps and basis note (was 32dad3e2)
  ["test/fixtures/chain30.arch", "1fcb35a67ad17035f6b2f02b2fe4508af217fde6dcc08bc04a9d5bfd69bc94f5"], // net room stamps and basis note (was ce81264e); #367, see test/byte-identity-baseline.ts
  ["test/fixtures/dense-bays.arch", "a480ceb01c4bbc11e70294fb23aee21882985e8c1b669c0fae1d814c7f7eae94"], // RM1.5b: a printed negative half rounds away from zero (was a4a7b007). net room stamps and basis note (was 9f4ad453)
  ["test/fixtures/dense-office.arch", "e13a79fe567db37046aeb1459bf6a10d463573e0e4e5e9a903c857c1480765a4"], // RM9.299: fridge redrawn (was 25edd3ce). Net stamp precision (was 7691c3fa). single rounding of room stamps (was 25edd3ce); net room stamps and basis note (was 1601b5f0); SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see ./byte-identity-baseline.ts
  ["test/fixtures/diff-a.arch", "4fe9279ce5da8a45169e71793bfb6c14068dafca84e41bed7d95321cb2f6f702"], // net room stamps and basis note (was 33a377ed)
  ["test/fixtures/diff-b.arch", "8b352d9814ec1434d329b6d8c5dc1a5882c3bef22180bbca9975c8a44fc049e6"], // net room stamps and basis note (was 1d4aaeba)
  ["test/fixtures/diff-circ-a.arch", "bc43392433c02b2d05e3b50f423a493071bd0f8c1788bd19ca10d8d897bc2ef3"], // net room stamps and basis note (was e5bebcb2)
  ["test/fixtures/diff-circ-b.arch", "18c3cf510f585a3ad7a8187ad0510f3c98b87410b14e98d9d4dd35b04924eeb9"], // net room stamps and basis note (was e52a2d0d)
  ["test/fixtures/lock-before.arch", "d79c1bbb7cfba5015694247f6792edb60d2482538d410e45f15f17cb1218761f"], // net room stamps and basis note (was 23d883d8)
  ["test/fixtures/lock-partition-moved.arch", "6470c8ca56441c5fe55f7b0bc4fdce4ce2da48d8cffe23ed66b38dc0b2f44930"], // net room stamps and basis note (was 8a18c466)
  ["test/fixtures/lock-window-moved.arch", "4a3b7f0a004e6ab484ee669708f2a64c3f6e07a8bd4928ef472243987684b9a8"], // net room stamps and basis note (was 5178ac32)
  ["test/fixtures/off-path-bypass.arch", "87237fb8fe363b1467e96bb3e2b038f60449b2631fb885718b9a1e0f0600e0da"], // RM9.551: lint hints name a change that was tried (was 204118fc). RM9.552: door hints offer only what fits (was f934032f). net room stamps and basis note (was 3c4ca1f8); AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns
  ["test/fixtures/schedule-sheet.arch", "821338154783c54020a76c14e5379bf272ea9083ae1c4bdb461421879595a899"], // net room stamps and basis note (was 9ab39419); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c)
  ["test/fixtures/star30.arch", "e7e9ea55219ba15cfdf493c37e53ad1020ca1cfb24e390be276d7b4b18c39447"], // net room stamps and basis note (was 13122e9c); SR.15 (was 5104211c); #367, see test/byte-identity-baseline.ts
  ["test/fixtures/storeys-eaves-overflow.arch", "69b622b36dbb5221eaa58ddf67a7cdd39fb96916c75720aa4fcb4ed281bc68c2"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default`; RM9.551: lint hints name a change that was tried (was 3302ed71). RM9.438: lint gains W_FURN_CLEARANCE (was 9cf9db2b). RM9.299: fridge redrawn (was 770d2088). net room stamps and basis note (was 8aeccb10); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged; CV11 (was 81704863): W_HOB_NO_LANDING registered
  // was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"], // RM9.2, see ./byte-identity-baseline.ts
  ["test/fixtures/zones-wings.arch", "765e742eb1654f83f553e480944b676eca5a4ca9e758d683bdeb68deb125a2ed"], // net room stamps and basis note (was 392675a2)
];

suite("four open boundaries at a crossing (#368)", () => {
  it("draws no wall at the crossing, and the drawing lost nothing but the square", () => {
    const svg = compile(FOUR_OPEN, { noCache: true }).svg ?? "";
    const square = " M 3940,2940 L 4060,2940 L 4060,3060 L 3940,3060 Z";
    expect(svg).not.toContain(square);
    // The square put back into both wall paths gives the old drawing to the byte.
    const before = svg.replace(/(<path d="M -150[^"]*)(" fill="(?:url\(#poche\)|none)")/g, `$1${square}$2`);
    expect(sha256(before)).toBe(FOUR_OPEN_SVG);
  });

  it("moves neither describe() nor lint()", () => {
    expect(semanticDigestWith(API, FOUR_OPEN)).toBe(FOUR_OPEN_SEMANTIC);
    expect(semanticDigestWith(API, FOUR_OPEN_PLACED)).toBe(PLACED_SEMANTIC);
  });

  it("keeps the square in the solid the analyses read, and adds no opening to the cuts", () => {
    const walls = wallsOf(FOUR_OPEN);
    const at = { x: 4000, y: 3000 };
    expect(solidAt(walls, at)).toBe(false);
    expect(solidAt(stripped(walls), at)).toBe(true);
    expect(joinWallSet(walls, [])?.cuts).toHaveLength(6); // four open, one door, one window
  });

  it("clears the crossing of a turned, mirrored instance too", () => {
    const walls = wallsOf(FOUR_OPEN_PLACED);
    const points = crossings(walls);
    expect(points).toHaveLength(2);
    for (const p of points) {
      expect(solidAt(walls, p)).toBe(false);
      expect(solidAt(stripped(walls), p)).toBe(true);
    }
  });

  it("files the same outline in the DXF's re-join as the drawing draws", () => {
    const ir = resolvePlan(FOUR_OPEN).ir;
    if (!ir) throw new Error("the plan must resolve");
    const scene = toScene(ir);
    const drawn = scene.nodes.find((n) => n.layer === "wallFace")?.prim;
    const refiled = classifyWallSet(scene.walls ?? [], (w) => w.category, ["exterior", "partition"]);
    expect(refiled?.outline).toEqual(drawn);
  });

  it("pins every unmoved plan", () => {
    expect(UNMOVED_DIGESTS.map(([n]) => n)).toEqual(UNMOVED.map(([n]) => n));
    expect(FLUSH_DIGESTS.map(([n]) => n)).toEqual(FLUSH.map(([n]) => n));
  });

  it.each(UNMOVED_DIGESTS)("%s draws what it drew", (name, digest) => {
    const src = UNMOVED.find(([n]) => n === name)?.[1] ?? "";
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });

  it.each(FLUSH_DIGESTS)("%s moves only as its row says", (name, semantic, drawn) => {
    const src = FLUSH.find(([n]) => n === name)?.[1] ?? "";
    expect(semanticDigestWith(API, src)).toBe(semantic);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(drawn);
  });

  it("covers every plan the corpus holds", () => {
    const files = ["examples", "test/fixtures"].flatMap((d) =>
      readdirSync(join(ROOT, d))
        .filter((f) => f.endsWith(".arch"))
        .map((f) => `${d}/${f}`),
    );
    expect(CORPUS.map(([f]) => f).sort()).toEqual(files.sort());
  });

  it.each(CORPUS)(
    "%s is byte-identical",
    (file, digest) => {
      expect(allStoreysDigestWithDiagnostics(API, readFileSync(join(ROOT, file), "utf8"))).toBe(digest);
    },
    30_000,
  );
});

suite("a crossing with one wall left, or none (#368)", () => {
  const STANDS = FLUSH.flatMap(([name, src, at, stands, half]) =>
    stands === null ? [] : [{ name, src, at, stands: DIRECTIONS[stands], half }],
  );

  it.each(STANDS)("$name: the wall left ends on the crossing, across its own width", ({ src, at, stands, half }) => {
    const walls = wallsOf(src);
    const off = (along: number, across: number): At => ({
      x: at.x + stands.x * along - stands.y * across,
      y: at.y + stands.y * along + stands.x * across,
    });
    // One millimetre into the wall it is wall, up to both its faces.
    for (const across of [0, half - 1, 1 - half]) expect(solidAt(walls, off(1, across))).toBe(true);
    // One millimetre the other way, nothing: no cap and no stub.
    for (const across of [0, half - 1, 1 - half]) expect(solidAt(walls, off(-1, across))).toBe(false);
    // And nothing wider than the wall stands beside it.
    expect(solidAt(walls, off(1, half + 1))).toBe(false);
    expect(solidAt(walls, off(1, -half - 1))).toBe(false);
  });

  it("clears a tee of three open runs", () => {
    const [, src, at] = FLUSH.find(([n]) => n === "open-tee")!;
    const walls = wallsOf(src);
    for (const dx of [-59, 0, 59]) {
      for (const dy of [-59, 0, 59]) {
        expect(solidAt(walls, { x: at.x + dx + 0.5, y: at.y + dy + 0.5 })).toBe(false);
      }
    }
  });

  it("clears it in a turned, mirrored instance too", () => {
    const walls = wallsOf(THREE_OPEN_PLACED);
    const points = crossings(walls, 3);
    expect(points).toHaveLength(2);
    for (const p of points) {
      const d = standsAt(walls, p);
      expect(solidAt(walls, { x: p.x + d.x, y: p.y + d.y })).toBe(true);
      expect(solidAt(walls, { x: p.x - d.x, y: p.y - d.y })).toBe(false);
    }
    expect(semanticDigestWith(API, THREE_OPEN_PLACED)).toBe(THREE_PLACED_SEMANTIC);
  });

  it.each(FLUSH.map(([name, src, at]) => ({ name, src, at })))(
    "$name keeps the block in the solid the analyses read, and adds no opening to the cuts",
    ({ src, at }) => {
      const walls = wallsOf(src);
      expect(solidAt(stripped(walls), { x: at.x + 1, y: at.y + 1 })).toBe(true);
      expect(joinWallSet(walls, [])?.cuts).toHaveLength(walls.reduce((n, w) => n + w.openings.length, 0));
    },
  );

  it.each(FLUSH.map(([name, src]) => ({ name, src })))(
    "$name files the same outline in the DXF's re-join as the drawing draws",
    ({ src }) => {
      const ir = resolvePlan(src).ir;
      if (!ir) throw new Error("the plan must resolve");
      const scene = toScene(ir);
      const drawn = scene.nodes.find((n) => n.layer === "wallFace")?.prim;
      const refiled = classifyWallSet(scene.walls ?? [], (w) => w.category, ["exterior", "partition"]);
      expect(refiled?.outline).toEqual(drawn);
    },
  );
});
