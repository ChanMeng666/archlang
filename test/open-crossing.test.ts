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

import { sha256 } from "./helpers/digest.js";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, joinWallSet, lint, resolvePlan, toScene } from "../src/index.js";
import { loopWinding } from "../src/geometry/band.js";
import { classifyWallSet } from "../src/wall-lowering.js";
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
const FOUR_OPEN_SVG = "194956c02cebd53cba314bc794cf6bfa2925f016de48dbe1bdf70ef0ef863e54";
const FOUR_OPEN_SEMANTIC = "43f40eeebe799810d044349d13f124db9bb886c24dacc07e1cc55558cbd45019"; // CV-F1 (was 49c3ae1b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
// was 6680e7767ccf03d14e31beeafec0c9eb502f2234f71ca9b524acfbbfb6d109fa. RM1.4: snapping is now reported: the plan writes
// `partition 120` under `grid 50` (drawn 100), so describe() carries two W_GRID_SNAPPED; with them removed the old digest returns.
// Then bb3dce0d; RM1.4: the W_GRID_SNAPPED span points at the written value (`120`, not the whole statement).
const PLACED_SEMANTIC = "a9d6f14e255ccec46ed45fc755e2eb14162bc0b58753efff99571f9ffcff465f"; // CV-F1 (was 90a48e9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header), the first three at `dff02717`. */
const UNMOVED_DIGESTS: [string, string][] = [
  ["two-open-corner", "c287dad10e828e10992bdbddbd4c3b5f83f506030128bab43b8c1dc156a710c5"], // CV-F1 (was e89d040b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["two-open-across", "b5dee64bf0cc4346a3e44cc506b0e21902df44ddbd6e3e6b5581891475f71273"], // CV-F1 (was 7bbebfa5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["authored-fourth", "0700e99268f362a2f556156399ded73a974d2a1d62c71b02edfa049bd2026bf7"], // CV-F1 (was cbfd782f): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-through", "5705e661567fc9e2e13a6fbfa7dd7f297250841dd56974d46f1d15cbc5a3e42f"], // CV-F1 (was 45f54c9e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-over", "13ffcf3d8e9df84c03d10fe6d0041f72a852d1d205414f539ac5c9c49e6e0ab4"], // CV-F1 (was b063a68e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["wall-beside", "61c8f0c1b69874d0616bd2fa5af45125c71b92f46c5b37e56fe09994e18c4d4a"], // CV-F1 (was feb4d99b): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["authored-flush", "fd9f696db7c10e9bf6e849b5d084ad50862e85ad4e280fe1293ba2422d7e2d2d"], // CV-F1 (was d8516588): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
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
    "021a86eaa618fe474267b1494ecc81f26360f08d5848f46675546e0f81e9fe86", // CV-F1 (was d98dae7a): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New rows, the same reading in the other three directions, at dff02717 the same 60 mm past.
  [
    "three-open-north",
    "fab43a6041f3d84d4514d8e13fdb4d05e1a274593d5c9a2c408422d89c652d6a", // CV-F1 (was 97b92846): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "24c517675556cc7208cc2a16d05ccabe9ac6893821b80b187978722609761a80", // CV-F1 (was a4c0f984): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "three-open-west",
    "a70e4cf0fd1432414f2c9cb7a1c88a78e8d15086a4cfafc31f8c0b4eda3e2e07", // CV-F1 (was 721bd2e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "2a50166731f241ccfeb7e349937ddb9e0b8e36c5a85b14a770fe00fe44e22dff", // CV-F1 (was 83a6e877): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "three-open-east",
    "3e6a0f3a45fa56a80c8c054217020a8a3d1382f38d6a6873321ccc26daa734a2", // CV-F1 (was 76675bfb): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "eeedcaa6ff82d1af3b0f1df7ac6696ee7814d6298321b57775577e60953380a8", // CV-F1 (was 01609ebd): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New row: the wall left is 200 mm, and it ran 100 mm past on its own cap.
  [
    "three-open-thick",
    "1102dbe04f7517918e9f45f838fc6bcbeade24121631da32625965d8ee54a0b5", // CV-F1 (was aa604050): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "c66350f2749a5f6a9b81662bec600e84fec3a80714e4f75767d7757c30597d2e", // CV-F1 (was 1689fbad): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // New row: the wall left is 60 mm, and the 120 mm block stood wider than it on both sides.
  [
    "three-open-thin",
    "d4b83b205e001c66dfffc4d75caa9684afaafa0f61ab1c40cafe6f90e16a335f", // CV-F1 (was 894aeef5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "38247eded8a0c6b10f40f6a1bc879ba757053ae7c393655cbfda2d9f6642f54f", // CV-F1 (was cd44cfff): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // was d3a57ef3 (at 2649b9dd, when it sat in the unmoved table). A `width` that stops short leaves the run standing at the
  // crossing, so this is `three-open` with the wall's far end cut by an opening: the same 60 mm.
  [
    "narrowed",
    "3a3350c10259a2f4238002eec5017158cea265c7217477f7e55f56fc3b3489e0", // CV-F1 (was efa0f967): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "cdd40b6eeb237d3ffd71af90ed18977ece05ab150e77653a8510899ab758eb42", // CV-F1 (was 1fe71128): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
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
    "0286333cc81449ec0c38b821913a26bc09bef41cd4dac518410f58f1a4771de4", // CV-F1 (was cc034f7e): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  // was a122b452 (at 2649b9dd, when it sat in the unmoved table), pinned then as outside #368's four. Three open runs meet
  // at the T and none stands, so its 120 mm square is the same pier: re-pinned on the issue's
  // "no wall material stays" now every arm at a point is read, whatever their number.
  [
    "open-tee",
    "931fb92a8d31b1e13387534ae7e2f706592cd4a9cd45b8442347795ccffd0a8c",
    "ebcf80e77472143c6ef231e645110493c5727ddebb6c6c5abb847e2e5b3eecbe",
  ],
  // New rows: one run stands at a T, and it ran 60 mm past the point as `three-open` did.
  [
    "tee-stem-stands",
    "af5ad0c29d525aa53ad68ceba9abc05a5b6c61fc55b5b5568ac7c5a708eb94ec", // CV-F1 (was 5e211ac0): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "700af7f18f84e557f6f054fed008087c8d04c8a3256bd929144f46fa20bfe0e8", // CV-F1 (was 812e65c5): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
  [
    "tee-line-stands",
    "a672a39bea7e3770110734869681c47ff1eb8c371e30b9780949e4578b9d5716", // CV-F1 (was cdc23ca3): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
    "a6f1495e02e83e8ad5ce9f566a9085a473214e541f487f28113348f71804671d", // CV-F1 (was 8ffa05c8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ],
];

/** `describe()` + `lint()` of {@link THREE_OPEN_PLACED}, measured at `dff02717`. */
// was c8fb85b921a2bd06e974356a3e1b065b052d33ca53978a4035b1c4fee609001a. RM1.4: snapping is now reported, as for
// PLACED_SEMANTIC above (two W_GRID_SNAPPED for `partition 120` under `grid 50`); with them removed the old digest returns.
// Then 565dff9d; RM1.4: the W_GRID_SNAPPED span points at the written value.
const THREE_PLACED_SEMANTIC = "aebfffeb0fbacbab685cc5180250ad4cbd70884b6a4882bd519dfc6d0fa48162"; // CV-F1 (was cf41d127): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns

/** Measured at `2649b9dd` (see the header): every plan of `examples/` and `test/fixtures/`. */
const CORPUS: [string, string][] = [
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "789609e0e756c529f2ff7ed7d765d8c8d10bfcaca37a3096884caa2364108c77"], // SR7.1n: the south chain's corner witness line at x 60000 starts on the concourse partition's face (y 30100), not the extent line (y 40150) (was 0d4ae229)
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59"], // CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96"], // SR7.37 (was 4d558795; tag fill)
  ["examples/clinic.arch", "2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a8b78ce)
  ["examples/corner-cafe.arch", "e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cc77f230); #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-family.arch", "501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 1bf49ceb); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 78ab9f5f); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was c109a881); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was a9d47a7c); SR7.1 (was 09f3d352; chains stand off the building, not the ground); SR7.37 (was b55fd23f; label mask); new example (RM8.5, the courtyard-family showcase); CV11-examples (was 50c9cc31): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 127d39a3); CV13 (was 0f6dddac): example source edited (chairs added); CV11-examples (was 3ce3c72f): example source edited (hob landings added)
  ["examples/furnished-flat.arch", "4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd"], // CV11-examples (was cdb42b5c): example source edited (hob landings added)
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"],
  ["examples/garden-house.arch", "1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was f02c8dfe); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was fcb90ae3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e1465884); SR7.73: lounger drawn along its length (was 562281bd); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1af2b2ca); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 25228625); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 7681bbd2); SR7.1 (was 938af5fd; chains stand off the building, not the ground); SR7.37 (was 9ce80944; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added)
  ["examples/garden-loft.arch", "1fb5f10231e52641cec1db55060bd1de78c286dd93625b25cdda82b6697e2ba2"], // CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "752b391b72fa247a99b979b8e1f4fc6f7a6783316cd29ad0bea4447245b0e311"], // CV13 (was 3078765c): example source edited (chairs added)
  ["examples/hillside-villa.arch", "90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 84ce07e0); SR7.73: lounger drawn along its length (was 55ff1b97); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f3c8e38); SR7.1 (was afc3780b; chains stand off the building, not the ground); SR7.37 (was 9cc9775a; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "bd045b4503d79af0349bec0876a4daba760c16995ae7cb24008f4381079c3fa9"], // CV11-examples (was a0341285): example source edited (hob landings added)
  ["examples/knob-flat.arch", "8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13"], // new example (P4, the knobs example), see header; CV11-examples (was 578ec755): example source edited (hob landings added)
  ["examples/laneway-house.arch", "967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c"], // CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 88817f60); CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was b3d62967)
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"],
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "7cceeb1be4622a8b84e1625a124d31f44fdfc15cd5362c4f4f25fa67f5560989"],
  ["examples/practice-office.arch", "c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072"], // SR7.37 (was effc9993; tag fill); CV11-examples (was bf127fd8): example source edited (hob landings added)
  ["examples/relational.arch", "d5d56386669d0b113e260c6ba4f6e52da71c60aec342b5f32b3589595994f3eb"], // `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/remodel.arch", "b0917a9c19d4c5348e8e6cd3186dd8a5313a6ad2106de487e2b0141dda88da0f"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 1f173b82); SR7.32 (was b73fe28b); SR.15 (was 5fd914bb); `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was f0f4a5aa): example source edited (chairs added); CV11-examples (was b7fc3b7f): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb"], // SR7.37 (was 708332c1; tag fill)
  ["examples/studio.arch", "7a79226db298159035ea1ffb8786cc61f76eec040e3ae8683afd85d6b47c9163"], // CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16"], // CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "edd65eb6b725687bb30a7c956132e01bc2b9c57d772afaa9c234745af332f8bf"],
  ["examples/tiny-house.arch", "23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0"], // CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82"], // SR7.38 (was 15b7dca5; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"],
  ["examples/turning-stair.arch", "547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c"], // SR7.38 (was 4278a96b; thickness figure outside its unchained wall); new example (S2), see header; `centreline_at`, see ./byte-identity-baseline.ts; RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["examples/two-bed.arch", "23d96d5229601fc7407f83fab1e9850bad6d9833b5ed39047adf9dfae1af69a4"], // `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["test/fixtures/axes-grid.arch", "32dad3e21d1e5c40424473fdf05896088a2f848fd7f90d395d6cbd70169a0655"],
  ["test/fixtures/chain30.arch", "ce81264ecdc3a086f99708f90aee5dd929c71b9e8ccaaa54a1da5ce5aa213325"], // #367, see test/byte-identity-baseline.ts
  ["test/fixtures/dense-bays.arch", "9f4ad4538851a27b463113cd7e563823d185bc7e18b342fd9eebb45f2887992f"],
  ["test/fixtures/dense-office.arch", "1601b5f0adb1966b9168bde4aa447f138c431d423cbc6c562a5d002fff62e612"], // SR.15 (was 344ce7a8); AL6: a new row; E.18 (was 46d130d3), see ./byte-identity-baseline.ts
  ["test/fixtures/diff-a.arch", "33a377ed414748c1262bdfbd057d657f8dda607ff77be9d944d2daa5feb12b2a"],
  ["test/fixtures/diff-b.arch", "1d4aaebab314c77742fc16d68c8925aa629ae42e1253a2167e240a2f25849ab1"],
  ["test/fixtures/diff-circ-a.arch", "e5bebcb2ebee7d35409f726a36c6da902eb7f414cadc9b93adb6e5d8a014235d"],
  ["test/fixtures/diff-circ-b.arch", "e52a2d0d2299ddaa916dc6e204c21d5296ccc52f4eb7376591c78eef685191de"],
  ["test/fixtures/lock-before.arch", "23d883d88f5b94b73686c13e795ed57352dd778e3b807c1d73fdea1e3870943c"],
  ["test/fixtures/lock-partition-moved.arch", "8a18c466ef0388eaba790eea5e5dc217fcdfe8d8624ec8e0ed529ec98a4e4d56"],
  ["test/fixtures/lock-window-moved.arch", "5178ac32070a056b37462b4169b3fbdbbb0ee9a94ca05221cc0c64cedf89dd99"],
  ["test/fixtures/off-path-bypass.arch", "3c4ca1f843918cd8d3de1c1cf7efd00dec9a75bfffab468dc05c71ca5cb6361b"], // AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns
  ["test/fixtures/schedule-sheet.arch", "9ab394199d7de3bf79d9d46ca88e5eb3ccea28a9c31010e707c3cca5e95d912f"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7894657c)
  ["test/fixtures/star30.arch", "13122e9c16dd36f442eea47840e1b03dde21108f0a31bcb7048cdd3c12134bf7"], // SR.15 (was 5104211c); #367, see test/byte-identity-baseline.ts
  ["test/fixtures/storeys-eaves-overflow.arch", "81704863498b8380c1fba9d4cc2b845022ad1d5f6ece750ef11b50ebe13aba21"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 68492d11): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives 99862f75, in which neither storey warns; SR7.1h (was 6de92a33): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers and every other diagnostic unchanged
  // was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"], // RM9.2, see ./byte-identity-baseline.ts
  ["test/fixtures/zones-wings.arch", "392675a2abd9bc82b094fc768190979fabf814b22dbb8d4fbaf7de410570c35a"],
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

  it.each(CORPUS)("%s is byte-identical", (file, digest) => {
    expect(allStoreysDigestWithDiagnostics(API, readFileSync(join(ROOT, file), "utf8"))).toBe(digest);
  });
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
