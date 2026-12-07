/**
 * `void … polygon` and `void … rail` (issue #405, plan decision CR-D8): the byte-identity law.
 *
 * A plan that writes neither form resolves, draws, describes and lints exactly as before, down to its
 * Scene and the steps its resolution spends, in the accessibility profile and on the circulation
 * overlay too. Each digest is {@link stairLawDigest}, the widest law body the repository has
 * (`test/helpers/block-stair-law.ts`), **measured against `src/` at `659f509f`** (`main` before the forms),
 * that tree extracted by `git archive`, the body and the rows imported from this branch and handed
 * that tree's compiler. The rows are every plan the block-stair law pins, the `sheet text` and gaps
 * laws' inline rows, then {@link VOID_INLINE_ROWS}: a rectangle void on every path that now reads a
 * void's pieces, the balcony railing whose drawing the void's now shares, the two words as names,
 * and the refusals.
 *
 * In this table the digest comes first, for the reason the block-stair law's does: a row keyed by a
 * path holding `access` is the shape the secret scanner reads as a credential.
 *
 * Why the rows hold: a rectangle void is its own one piece (`voidPieces` returns it), so every
 * reader of the hole gets the list it got before; `poly`, `parts`, `rail` and `railEdges` join the IR
 * only when written; the rectangle draws its three nodes and nothing more; `drawCost` is `1 + 2 + 0`;
 * and the balcony's railing is the same arithmetic in the same order, moved into `railRun`. Nothing
 * new is evaluated, so no step is charged.
 *
 * {@link VOID_FIXTURE} writes the forms. It is inline, not a file, because several corpus tables walk
 * `test/fixtures` and pin its counts, and the premise test below holds it to them.
 *
 * A digest moving is a finding to explain before it is a diff to re-measure.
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
import { NULL_WORLD, type World } from "../src/world.js";
import { type StairLawApi, stairLawDigest, stairLawRows } from "./helpers/block-stair-law.js";
import { GAPS_INLINE_ROWS } from "./tables/gaps-plans.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { SHEET_INLINE_ROWS } from "./tables/sheet-text-plans.js";
import { VOID_FIXTURE, VOID_INLINE_ROWS } from "./tables/void-rail-plans.js";

const stepsOf = (src: string, world: World | undefined): number => {
  clearResolveCache();
  const { plan: ast } = parse(src, BUILTIN_REGISTRY);
  if (!ast) return 0;
  const w = world ?? NULL_WORLD;
  return evaluationSteps(resolveAll(link(ast, w, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, w));
};

const API: StairLawApi = {
  compile,
  describe,
  lint,
  stepsOf,
  lintA11y: (src, world) => lint(src, { ...(world ? { world } : {}), profile: "accessibility-advisory" }),
  overlaySvgs(src, world) {
    const o = compile(src, { noCache: true, overlays: ["circulation"], ...(world ? { world } : {}) });
    return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
  },
};

const ROWS = [...stairLawRows(ROOT), ...SHEET_INLINE_ROWS, ...GAPS_INLINE_ROWS, ...VOID_INLINE_ROWS];
const worldOf = (dir: string | undefined): World | undefined => (dir ? makeNodeWorld(dir) : undefined);

/** Does a source write either form? A `void` node with a `polygon` or a `rail`, at any depth of the parse. */
const writesAForm = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  if (!plan) return false;
  const seen = (v: unknown): boolean => {
    if (Array.isArray(v)) return v.some(seen);
    if (v === null || typeof v !== "object") return false;
    const o = v as Record<string, unknown>;
    if (o.kind === "void" && (o.polygon !== undefined || o.rail !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen([plan.body, [...plan.components.values()]]);
};

const WITH = (form: string): string =>
  `plan "T" {\n  units mm\n  room id=a at (0,0) size 6000x5000 label "A" uses hall\n  ${form}\n}\n`;
const L = "(1000,1000) (4000,1000) (4000,2000) (2000,2000) (2000,4000) (1000,4000)";

/** Measured at `659f509f` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["e33e9923337208c91bf7093a0fa63040f132db455f3e3e85d584740a18a8f611", "examples/accessible.arch"],
  ["369a1b07f78e9fabb4b04686c69e15b93474b9b504a3b709637cebd34076ace2", "examples/aquarium.arch"], // SR7.1n: the south chain's corner witness line at x 60000 starts on the concourse partition's face (y 30100), not the extent line (y 40150) (was bd2c1700)
  ["90680592ce7aef9b99598ec8e547044bedf53cebf2edbf890d7fac8db64763ef", "examples/attached.arch"],
  ["2fd62cb9b95c814f329039b70b92343c166f07333bdff9a4ad1e1efc2c305cee", "examples/bungalow.arch"], // CV13 (was 6f42bf9e): example source edited (chairs added); CV11-examples (was 199a5fd1): example source edited (hob landings added)
  ["6cfa5af4ce73c91aa6493cdcf2285582959a4a028b48ff16c31225eced6bbec1", "examples/classroom-block.arch"], // SR7.37 (was d49a6cfc; tag fill)
  ["cd9455d9dbe7491a96d74cf113b56ca81196fbec51137b6015c961a148ee0419", "examples/clinic.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was c442a6f4)
  ["876745428a4c477be741d36c83aa76526826ae24be16081a16d7f07ded12558c", "examples/corner-cafe.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5b236fa2); CV11-examples (was eaa167d4): example source edited (hob landings added)
  ["92bc95358f36904967cc269830d58fbffa2851e8a39fb15f475e2fb0c8795d64", "examples/courtyard-family.arch"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was f7ee8f5b); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 50face33); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 87c48c37); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was ef2bc67a); SR7.1 (was a6525197; chains stand off the building, not the ground); SR7.37 (was aed4e016; label mask); new example (RM8.5, the courtyard-family showcase); CO.1: the example writes its snapped `against` size out (+14 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was 64e5593c); CV11-examples (was c6b64e3f): example source edited (hob landings added)
  ["f68c4e2b2a2ef97b49221994c09bdd73350c59e13398d19db33dbe8be17dd7df", "examples/courtyard-house.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 75edf172); CV13 (was e9866c6c): example source edited (chairs added); CV11-examples (was 5f557f7a): example source edited (hob landings added)
  ["2a18fd8fee921f8c9fa84e8fb6aad5d0e6e45e178ad6660ca8949da0a1e26663", "examples/furnished-flat.arch"], // CV11-examples (was fcb5a98c): example source edited (hob landings added)
  ["5ebdd5ec17e7e29eeab8413c31506ebca7b1afc26168d4455e29ddf45d4f65a5", "examples/gallery-l.arch"],
  ["6c1dd2dde4ef16e1e70ebb9d465564c4349e9b272df290484ca65a811d794154", "examples/garden-house.arch"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was bb2174f0); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 79005c03); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was a8957711); SR7.73: lounger drawn along its length (was 045e5c19); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was da281983); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 6478076c); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 8150c03a); SR7.1 (was 821d7a84; chains stand off the building, not the ground); SR7.37 (was 8ac4c45a; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; CO.1: the example writes its 2 snapped `against` sizes out (+26 bytes), so only spans and the steps of the written clauses (+8) moved; see the header (was dd673d71); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 6d595522); CV11-examples (was 6b0d83c3): example source edited (hob landings added)
  ["c7bbda1aa13e8301714aa253b9f3ace7ac5c5f2268a1cf9f36fa8875cb01befc", "examples/garden-loft.arch"], // CV13 (was e9080ba7): example source edited (chairs added); CV11-examples (was 8be510d3): example source edited (hob landings added)
  ["a2205a1c25e2672c70547350b948efd67b2fbf8e23df25958fc41ce842b5b18e", "examples/hexagon-pavilion.arch"], // CV13 (was 6544b4c8): example source edited (chairs added)
  ["9a79dc5963b56bd404badad04f50ef52abd090250965f91f26d5dbfa28eb7649", "examples/hillside-villa.arch"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was 0bade3f4); SR7.73: lounger drawn along its length (was 02886ed9); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6f7b5023); SR7.1 (was 17c592eb; chains stand off the building, not the ground); SR7.37 (was b82eb6d4; label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; CO.1: the example writes its 3 snapped `against` sizes out (+40 bytes), so only spans and the steps of the written clauses (+12) moved; see the header (was 6a0a3529); RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was c9f89e9a); CV11-examples (was 2ddd96e7): example source edited (hob landings added)
  ["8a13444a321178cdd681ba00565ea228fef501ac51642e996f3e5a0fa8ec793f", "examples/imports.arch"], // CV11-examples (was 943cb8db): example source edited (hob landings added)
  ["ba3a52a960349cf2979160f9d53388c71a1e211258b1f230cd65a93016f6375e", "examples/knob-flat.arch"], // new example (P4, the knobs example), as in ./block-stair-byte-identity.test.ts; CV11-examples (was 5ab98e5e): example source edited (hob landings added)
  ["7bcd17e5336f038cc19981cd97a5699b28d4271897012bf395c201d17abcc2bd", "examples/laneway-house.arch"], // CV13 (was 9613d624): example source edited (chairs added); CV11-examples (was d454b143): example source edited (hob landings added)
  ["337ecd1a27a22de6d035454bd34ff4f1b2f89cc8709bea627745e8a489c76b31", "examples/library.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was afb8fe77); CV11-examples (was 9cb4907a): example source edited (hob landings added)
  ["d3c100ef660dd109c14f27bdc846aa40cf0ea2917e5122de8dd290b172b62b2e", "examples/materials.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cff60bd4)
  ["289fb16b2c4e880275b772afb4a730decc12702d72cb286b0fcd7ac97579be97", "examples/museum-wing.arch"],
  ["e19d0a54eaff1473ea28e9df9fb6cf32702ab4db9246f8e038b08de75664eded", "examples/museum-wings.arch"],
  ["0f549bd3d2930499c44d51e69f59c3eb20b22b37beda342703d91b6962d81e74", "examples/museum.arch"], // CO.1: the example writes its 5 snapped `against` sizes out (+65 bytes), so only spans and the steps of the written clauses (+10) moved; see the header (was 8acbd708)
  ["232be7cd74316c370773ffc6c75d17076cbffdd4ba37df3a9b3c3cf3c3b9a6c2", "examples/one-room.arch"],
  ["3db8c2ad95fdbed22f538d47519d500e27e08e5a600dfbe18292ed99ff24b169", "examples/parametric.arch"],
  ["b106a03993ce977c26ec3aad7ab3fefea7d9765bb1525da9df8bce1664a28925", "examples/practice-office.arch"], // SR7.37 (was 904fb51c; tag fill); CV11-examples (was a599080f): example source edited (hob landings added)
  ["ba4e73a75aed3ee7e84e29de073831d8ed75f9e1c6c4a3a5b79ada7efaa635a6", "examples/relational.arch"], // CV11-examples (was 02918cde): example source edited (hob landings added)
  ["152403fa2d3b2a24f36982b85713fbc92b95c8c47c42c8e5e8910590f6da65eb", "examples/remodel.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 5602f0aa); SR7.32 (was 603bf89e); SR.15 (was 478656af); CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was a4a2014e); CV13 (was 0e04f3b7): example source edited (chairs added); CV11-examples (was b21d357f): example source edited (hob landings added)
  ["43c61dc1549afd3d1d0569dc2975f88c554ae4d31478c5291fa41d556773e469", "examples/sheet-notes.arch"], // SR7.37 (was 76ddb8d1; tag fill)
  ["869fe72e744c2fee641bb8690a2bd1eba1971ed4d97c7fda473fef01abcb2969", "examples/studio.arch"], // CV11-examples (was f6a6a81f): example source edited (hob landings added)
  ["5a6702b77b60024cc1b647f79be33fb49d5d7117618bb6fb5c70c93ae4ea472b", "examples/terrace-row.arch"], // CV08 (was bd6056a8): example source edited (sofa turned to face the room); CV11-examples (was 4cf26b4a): example source edited (hob landings added)
  ["503b89ecf0ca78f6c1100f1fd059c0b63080a9bdb3b9401c675c74971816cd21", "examples/themed.arch"],
  ["d0ad42cc2286044ffe0daa7ba2d9019adc405d8dd9baea4f1f1f107a85463e37", "examples/tiny-house.arch"], // CV11-examples (was 1a78c553): example source edited (hob landings added)
  ["1d5f94ff7dc0293322038f6c8a39b3e4848376381f4354a8b5b45ca539cb4a06", "examples/townhouse.arch"], // SR7.38 (was f9e48eb8; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was efcb311a): example source edited (chairs added); CV08 (was 8643a4e3): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was b217f543); CV11-examples (was a45a94df): example source edited (hob landings added)
  ["0fd9ba46a50b7e9438b7f3be5472c52c44a58219a29f22b493f3bd653766a971", "examples/transit-hall.arch"],
  ["80ae1ebdab566974d887bec390c200d087d57447aa0e9cf0f2983db505bb773c", "examples/two-bed.arch"], // CO.1: the example writes its snapped `against` size out (+13 bytes), so only spans and the steps of the written clauses (+2) moved; see the header (was f220acec); CV13 (was ea10c4f2): example source edited (chairs added); CV11-examples (was 6fa4bd1d): example source edited (hob landings added)
  ["3360d2ba08c193a8e0a8984e228fe479812edb33d4586c2d28425c4d22977366", "examples/two-storey.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 9c3489d3): example source edited (hob landings added)
  ["429d048d147ff95c56bf15fe655fb6a2e7870b21b111d82109e7d9fbc25a8655", "test/fixtures/axes-grid.arch"],
  ["8b201a108d4f8cf901579b200c92b809000d77b9550cda3e092994c09fbba1d5", "test/fixtures/chain30.arch"],
  ["c08051d0ac804cb6ddbc6d6a073934ce248aab2951f1b3bcbb05e242ec1f4c22", "test/fixtures/dense-bays.arch"],
  ["f7474de37c85dfa69779fe745cadd685935892795c2df976b268df8a97558080", "test/fixtures/dense-office.arch"], // SR.15 (was de027848); AL6: a new row; E.18 (was d3a5dfbb), see ./byte-identity-baseline.ts
  ["b9215930403c72e737b6486d949354fc8162cf96ec5d53897edfab5f21835e4f", "test/fixtures/diff-a.arch"],
  ["cc20d6821e47c1a45a5c0b94d86a15eda2e2e684a66c096c06ef8071b21bf20b", "test/fixtures/diff-b.arch"],
  ["035414348be6c178ae7688e584bf7e8ff4e43461e2d70c40894682db0347acd2", "test/fixtures/diff-circ-a.arch"],
  ["f10e71740b3325be957d2e1c2bc467796b6a2ea700533714fba2e8c5539421f3", "test/fixtures/diff-circ-b.arch"],
  ["d2e33f0f08e06930824942bb36faf1a439459483a3335cd78063e3ef51b021b6", "test/fixtures/lock-before.arch"],
  ["a5b010590ff37b31382b353c37001f3541ef26e5f9c8bd531f2121dd1a9d4fa2", "test/fixtures/lock-partition-moved.arch"],
  ["bfe79454671a15f63522c0a770453a819328df15f90b01154d028f5161350046", "test/fixtures/lock-window-moved.arch"],
  ["c80e318bf3434440c98e5c1053396ec945bd717a91c54a79497954cd03f2d820", "test/fixtures/off-path-bypass.arch"], // RM1.4: the unknown-furniture search is charged to the step meter (+29 steps: `cabinet`, 234 -> 263) (was ff686ab3); AF9 (was d340196f): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint() (both profiles); SVG, describe(), the diagnostics and the steps are unchanged, and with that fix taken out the old digest returns
  ["a79a5b2d7fde67fe5354b75edfe137540e1b23c3467e47d5c45b36a8ee65f8ce", "test/fixtures/schedule-sheet.arch"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 2a9bdda5)
  ["6ceeddc6c2b105eaa5ad2b2ffb00b9ce37e4ed5d341534f427fd3019a56a7169", "test/fixtures/star30.arch"],
  ["028d99d65c8283f2141aa55a193e86b491f967d6ad15936cfed745d683d137dd", "test/fixtures/storeys-eaves-overflow.arch"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; SR7.1b/SR7.1e (was 143ddd7b): the fixture now carries 3000 mm eaves, since eaves out to 2000 mm fit once the sheet fit reserves only what the layout places around the drawing; its source and upper storey moved with them, and its `W_DRAWING_OVERFLOW` now quotes 14200×13200 mm against 20025×12150 mm, 1050 mm down, as much as its upper page grows; with main's fixture (1000 mm eaves) put back, this branch gives ce1a0f0c, in which neither storey warns; SR7.1h (was 85737b29): the `W_DRAWING_OVERFLOW` message text reworded (the overrun is what is drawn beyond the building's outer faces; no margin gives way first); its numbers, SVG and lint() unchanged
  ["5febcfb91b9a3e7bc23705df313a0ac218fb64f35aae5a19b607b313ddca79fb", "test/fixtures/zones-levels.arch"], // RM9.2, see ./byte-identity-baseline.ts
  ["ee9f057b82b717e4b7c0753daef62a2baa9b3df5c5d8aa617079c3dedce0081e", "test/fixtures/zones-wings.arch"],
  ["236e07d521ebf554b6114ee1ecd09336f79487a3f6c3c172899d2f5221102986", "test/walls-from-rooms/relational.arch"], // AF9 (was edc62a57): under `accessibility-advisory` (a 450 mm landing) `W_DOORWAY_BLOCKED` gains a maybe-incorrect move of the door; SVG, describe(), the diagnostics, the default lint() and the steps are unchanged, and with that fix taken out the old digest returns; CV11-examples (was 61565f38): example source edited (hob landings added)
  ["56d53b16758f1e7c2d07a24327602b5ef945a7277f7c650e0b697fadc58b4a53", "test/walls-from-rooms/studio.arch"], // CV11-examples (was beff13e3): example source edited (hob landings added)
  ["1d1edd28366bbd3f0ba1bec22e65ab8c2f3210ffb71f5b4744129f87a5876373", "test/walls-from-rooms/two-bed.arch"], // RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added)
  [
    "ef6b4cf52454c07cdd3c22449f6545da111fb35e7f1085d1ec15cd8c94903e4b",
    "test/walls-from-rooms/widen-after-authored.arch",
  ],
  ["218c72e6d0d121539ce5514c3cd77c9c27e13f0cbaf3a6d9b49ca20c8d502e62", "test/walls-from-rooms/widen.arch"],
  ["56d53b16758f1e7c2d07a24327602b5ef945a7277f7c650e0b697fadc58b4a53", "plans:studio-twin"], // CV11-examples (was beff13e3): example source edited (hob landings added)
  ["1d1edd28366bbd3f0ba1bec22e65ab8c2f3210ffb71f5b4744129f87a5876373", "plans:two-bed-twin"], // RM1.4: snapping is now reported (this test plan's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was 73d42f0e); CO.1: +1 W_GRID_SNAPPED (a sizeless `against` piece on a grid), steps +64 = 1 x 64; see the header (was cd33c0b4); CV13 (was 4a1ab38e): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was ede95165): example source edited (hob landings added)
  ["218c72e6d0d121539ce5514c3cd77c9c27e13f0cbaf3a6d9b49ca20c8d502e62", "plans:widen-4000"],
  ["f472897ea01f13b118a0efeb189ffce7083a9629f880d9a6b9b267ad7becb10e", "plans:widen-4500"],
  ["0270eae7294f61262470f88366e57420055d7cb5f46397d4f736042c67798b2b", "plans:courtyard"], // CV-F1 (was ebc0bb54): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["cfff7f7e24a981f69e4f81deed91901bc68410ef8ecd52668c4bef65e64dda10", "plans:void-hole"], // CV-F1 (was bc452991): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["01402210432235dd8c87a3b8f9ffff66d1839272a5fb649b181c91d9ea87cf5b", "plans:instances"],
  ["27fd4888416deb84501c64dc2d2ebad10776ac3f5c53e780e5eea8f2f0a4f05c", "plans:coexist"],
  ["7be9dcaea4b587b54406854ef539cadc05716ccb4433818abac8a9b4ba18815d", "plans:refused"], // AF7 (RM-D69): only added related notes (was f48b445c, AF7_MAIN)
  ["51afd9a7c89e95bb7d1e7b770f697505d260d14f0dcf7f08e367ca49adcd2942", "plans:open-plan"], // SR7.1c (was 3aaa811b; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was af558fd3; thickness figure outside its unchained wall); SR7.37 (was 3eb57e6f; tag fill); CV-F1 (was 3242407c): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["fa33d4d5fff38e0fe5aef36b6c362f73983b0ae5f2c8e588172b8e292744469e", "plans:open-width"], // CV-F1 (was 51d28947): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["04225c599f8bf21f09f83ce7b3204549f0b44776553ec6c7f41ac247ce68b8f7", "plans:open-instances"], // CV-F1 (was fc878a60): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["5c13261d26b3e823caca5be0039c06c3b20432086d11afc430f89fc1e2cd2fc4", "plans:clauses-refused"],
  ["f3b8b7573cd4fcbdd03d921ba487613cc43b5b203923d4301cc0be5d4a8d88d2", "inline:issue-hybrid"],
  ["fe5d6778a14fabccdaff0138b49e0c7fe9b8850007ca1ed6f4f0d7629abc1e5e", "inline:typed-walls"],
  ["e140a63b3c5a19f2abfaf470afccbdbdbdf1acccea6da3f7cf0ea52e86d0aacc", "inline:except-slanted"],
  ["726bee423cd006254a03632f9ed1a851d6dba09974c5c55c5a929558b2249ed8", "inline:clauses"], // CV-F1 (was 6e436733): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["ffcbcbe475c12edbcf2713a4449a06d4eed619f415d3d08ea57428e3cea4bca9", "inline:door-beside-excepted-L"],
  ["9a461091afe9fe608b6f1ad40d02a6a366df5884bf1af8b178b1d03c4011b40b", "inline:door-positions"],
  ["b5fc44cd1e1965550c229a17a86e73cbd08d8e1fabf53659616c7a5b1ef7eacd", "inline:door-refusals"], // AF2 (was b699986d): `E_LAYOUT_REF` on room e is spanned on its unknown id `nowhere`, not the statement, and the search for a near room id charges 8 steps (1027 -> 1035); SVG, lint() and every other diagnostic are unchanged, and main's span and steps put back give b699986d; AF9 (was 49ed81b6): `E_OPENING_DATUM` on d4 (no position) and d5 (`at 800`, no datum) gains a has-placeholders fix and `E_OPENING_NIB` on d7 a maybe-incorrect move to `at 600 from start`, in `compile().diagnostics` and `describe().diagnostics`, and the refusal paths' search charges 49 steps (1035 -> 1084); SVG, lint(), every message and hint are unchanged, and with those fixes taken out and main's steps put back the old digest returns
  [
    "c393511a4734b76c5a878d1666ab6e36e638b84abcc963a6e01c97a2bbe1b97e",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  [
    "d64569da6d1db9f929e9a2164d34dbb736834618f7015e133e7a43c382efa0b3",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  [
    "b49e58a3092725aa80cf671745015ede1f89b50385746ea9f802088db8ad178b",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  [
    "8c03e89267d1e817ce5fc03f39e165b19e98047928ae9acb9fd0f0aba58a67e7",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  [
    "eb907cc8fc65e290cf295b2ab564a75a4f306aa906b9c59bf6e0605b3c7b96e3",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  [
    "3da79477b1e625bd59f30ae59161e47fa8b8bc14f52038c4c71695678168a339",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  [
    "4984bbc69c19fa28b5014aafb541adea69473a5116322bbb4fe27de63618adec",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  [
    "892e49d33f5b0767a0b82a82bae643359c61f2edcf3cae8e4e2ecf56941fb583",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  [
    "684112f5fbdd7d76fa8d49d582afc896b190fbeb2e2789f86741d04d59805e12", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was a823dc72)
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  [
    "cdb6141343bd6772db5b3f10704d68a96fe0e211dc96a3b6be88b5dbed74f539", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7f034ceb)
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  [
    "62fd398e42233b810b79c42cf5b89b18077112dcf2f8f02dccc6e79f36bde2a1", // RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 353f6241)
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  [
    "7ed8985efc55a72d7f84f4c79ca0dc80a2469233247681627542a663749278ef", // RM1.2a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 1fe18c7d)
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  [
    "93b8b328d4e5e97d6beef8c89335ef863c22c7b757d9d2a632740c96b4141087", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 4c04ddec)
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  [
    "8169fd8dffb63bdd46daa0a42ca76646b2920720aed4c1698a167d109ecac598", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was ef8de37a)
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  [
    "548d00e050ad8c906e80de160526a664ba99dc11cb7a59994ac12cac3be715d6", // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 0f46a66f)
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  [
    "5d44365d2a3611fa8ba680986e126dbb11542b2d7d794ebb68aa8c8f58e8babf", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 7c6caa77)
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  [
    "8f2476a7993174cdcffb0e09e6b48f3250a1f623b5b5e1ffebb78db2c107fdc7",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  [
    "735dbe2437261f0e5cc0601a2659aa71ea24456de46ff0c6f789625ae797d832",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  [
    "c3caa0da7fc722d0c89e4dc8efce209f2d7fd1601b5fe699583160476dbada74",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  [
    "c287517c9bf8141d08555ff1e4c1534fa43e00aa640948501dc2fffe41fe5e58",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  [
    "d290dcee45f5619daca37dd791816d20dd904917fecf53f180846674437c3b4b", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 444444d9)
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  [
    "ef258a64d1873a3e60e30b7b93389fd745854adc657e00b2fd33705863c5e55a", // RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: the twin draws its void as the stairwell (was 4d4bfb32)
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  ["803382568b44d2abe330873b5b788636b5dae38beea8416ea9da39a9fb3a12ab", "inline:stair-words-as-names"],
  ["f1497554533ffa39becdfaf8494d14a9d2aa84d8eee0455a4eaf4feffa213aba", "inline:stair-square-and-narrow"],
  ["0ba9460627a738d65c7d5235e533ad8410bf7a548bfedc69dca44f987793ee91", "inline:stair-placed"],
  ["0bb5e184479ce8d3c1ed547081de20a2deebc8d30eb3c256d450097dc14a7136", "inline:stair-arrival"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 802586e9); ARC2c: its stair messages name the storey once (was 68d65af3)
  ["e6eed958e1d4cea68f7981fce9964af4b5a26fa3d09ad3eafebb0992ce5cb727", "inline:stair-refusals"],
  ["1e9d114fa6522be3335f490693d677a052fc7363fd0bbc2b07b2f0849fe16494", "inline:stair-parse-refusals"], // AF4 (was 57879436): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 57879436
  ["b26bc512b18857358f1d63dd780c04f84af6923145c4407d45d541b087fff4a4", "inline:sheet-word-as-names"], // AF7 (RM-D69): only added related notes (was 4ee5b0cc, AF7_MAIN)
  ["6b7f2d2d8e83f91900c427ab93ec4a8c0b78741d18f5e0040f2a7eac5d39e4cc", "inline:sheet-macro"], // AF7 (RM-D69): only added related notes (was 77ecc92e, AF7_MAIN)
  ["9e2b689bb0963f8468e311e6c21cebfb1f5d5b5b3be248472014888b76de9baa", "inline:every-table"], // SR7.74b (was 082c0a3b): the label placer moves the lawn's label off the 9301 chain's line, so the drawing (SVG, Scene, overlay) and lint() (one W_ANNOTATION_OVERLAP report fewer) move; describe(), the diagnostics and the steps are unchanged, and with the base build's drawing and lint() put back the old digest returns; SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 09bc7adf); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 6a28a319); SR7.1+SR7.38 (was b07b9ac3; chains off the ground; thickness figure outside); SR7.37 (was 3a10016b; tag fill and label mask); RM1.3a, see ./byte-identity-baseline.ts; RM1.3b overlay, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; RM9.6 CV14: W_STAIR_NO_VOID reports this plan (was 9d996ce4)
  ["bde3783a67e620ea2dbdefec5dd1dc31d97919bdc90e42ace64c9431115c3e62", "inline:fractional-sites"], // SR7.38 (was c3bd0b21; thickness figure outside its unchained wall)
  ["4df881b97667921f10ebabdc0ef5a593c8f5fbc8724a8fba1bd396d9554b8d05", "inline:curve-call-outs"],
  ["0b8eca736d1f78e7fde5515fd5263cc03166fadb9615dd96571ae14d3627b3f0", "inline:sheet-near-miss-0"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16
  ["0b8eca736d1f78e7fde5515fd5263cc03166fadb9615dd96571ae14d3627b3f0", "inline:sheet-near-miss-1"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16
  ["0b8eca736d1f78e7fde5515fd5263cc03166fadb9615dd96571ae14d3627b3f0", "inline:sheet-near-miss-2"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16
  ["0b8eca736d1f78e7fde5515fd5263cc03166fadb9615dd96571ae14d3627b3f0", "inline:sheet-near-miss-3"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16
  ["0b8eca736d1f78e7fde5515fd5263cc03166fadb9615dd96571ae14d3627b3f0", "inline:sheet-near-miss-4"], // AF4 (was 1f92cd16): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f92cd16
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-0"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-1"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["93c71098bef6e6816ebe9bbc8d464f1ff60b3e7af7c58e675feb08935babc6db", "inline:sheet-near-miss-in-a-level-2"], // AF4 (was 03f61da7): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 03f61da7
  ["d4b703872b2f19c03ca4371c8f72be41815d5d16a0294d7b3597860549b7526d", "inline:hidden-word-as-names"],
  ["fda12b19ce45f94a463846f4eb5c48e14ce8f4c0d8f8f56964232ac5a7d5dd63", "inline:hidden-on-the-next-line"],
  ["099fe01315f56832681c2e4495de7f5c5548ddbe977541b10f94dce31978d47f", "inline:hidden-reassigned"],
  ["dcd7eac05152be82421449546682c87d67ae38414084f42e7f484e3a6cc77aaa", "inline:hidden-near-miss-0"], // AF4 (was d597000a): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives d597000a
  ["331dfaa171e1d333393f6be74240dbe9b9423a14d0ed04f317ceb6cc385ccc88", "inline:hidden-near-miss-1"], // AF4 (was 2df6f722): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 2df6f722
  ["1f44eaefb06b5d97c3d72ab762a101241b6f02523862bc5c1feccabc427a5eac", "inline:hidden-near-miss-2"], // AF4 (was 6bbdf23e): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 6bbdf23e
  ["1ff1bb21132c148762f588969326814d2b10940d19a723c19b210b450f09e3b2", "inline:hidden-near-miss-3"], // AF4 (was 1f8afe52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives 1f8afe52
  ["4bbd7521d93aab6c0b978c241e782a30246eafeabbce37ceda3657d6703305bb", "inline:hidden-near-miss-4"], // AF4 (was b805fc52): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives b805fc52
  ["c514ea4ce439a51f44ba78a3841020339805aa8cd29bbc172229c98d393866f1", "inline:hidden-near-miss-5"], // AF4 (was ee1c8d22): its `E_PARSE` now says what the parser expected at the token it stopped at (`expected`); SVG, lint() and every other key are unchanged, and deleting that key gives ee1c8d22
  ["c8abca677ace84d68b195b762fce0ddb3afc9fbd2650e14af4b0a65ebb28850c", "inline:mirror-word-as-names"],
  ["83bcd0e442901a66a9c37b86c5b2eb56bfcdd1bf4845ee207c252b43a5aa2619", "inline:mirror-on-the-next-line"],
  ["82835f28f5ed71c51a1dd4ac6506f8f42b978c713c114c7ed33fcad08d0f2c9a", "inline:mirror-macro"],
  ["da06189ecd9573447cf6c614c7f437e524f965356c99b5e344f5df537fdb7562", "inline:mirror-place"],
  ["b635ccc87a89da33d35779bba68154796169b78ca9cff0e4f549b4ff902fabf3", "inline:floor-word-as-names"],
  ["5e9ce6caa37890b79c0e0cd4a0f1c80ba1bac42291816dfbd09cab11f7b328c1", "inline:floor-builtin"],
  ["3b98a4cdf9732159ae3a3bae50b21747040e744453499ba800b65a908671016c", "inline:floor-on-the-next-line"],
  ["ca2f11f54cbe3911ae422771a72a7267daf4824a02af4f35f41547a04a951915", "inline:floor-macro"],
  ["7de9d7af434fc3f29d79759e47227a4ae4ffe219d6627d49d71617d544ecd2b9", "inline:hatch-list"],
  ["76d15f0a1569f84c861aa8ed01f5ae66421adb7c6d6f11d84011855cab3759cb", "inline:overlap-past-the-grid"], // AF7 (RM-D69): only added related notes (was d351b7c1, AF7_MAIN)
  ["6dce1e461226e6bf0eb533e5f8959e30d6259a8c5d225e006a649aaeabab908e", "inline:overlap-no-grid"], // AF7 (RM-D69): only added related notes (was 5c4c306e, AF7_MAIN)
  ["ce11364510dcc430128c0858710b77cb5aedc117ee94817930e5b8cc4ae4f861", "inline:void-rectangles"],
  ["5384e5d6befcd632de21040cdad7d8dd663e1adf209ac1d0427daaef94b67bc1", "inline:void-placed"],
  ["910eea9951530e118ccd8e06f6dc2135339ddaec28f34fc989a1941278c19068", "inline:void-in-tiling"],
  ["38eeac228cd1740b6833eb89529f07bc1937f764c2ce0aefa7e65cb1959f83a6", "inline:balcony-rails"],
  ["7bf195760effdcd908a9f49fd5bae1ebf75a82de1fe4acbe959314bda6abbcf9", "inline:void-words-as-names"],
  ["eb1f68a452587766a267b1ca78df2d4fc27aa43f8ae77007c6a8b5e17eb262c7", "inline:void-refusals"],
  ["8ffff9ee262d84a26645191896892c2f158fb4695f11ee045c662bdb644dcffa", "inline:outdoor-polygon-and-rail-refusals"],
];

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The law's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [
  ["plans:refused", "f48b445c3d8f3499ece29b70d20c50207c34adc80e430edccc3d9f6cd36eb114"],
  ["inline:sheet-word-as-names", "4ee5b0cc65a55f8a21b0dfdbac7c3d3a513cd912f2a54693ad59a1fba85435b2"],
  ["inline:sheet-macro", "77ecc92eac7412e138fc1a1fd3d3541e26b27d9a9497c7d9bb1c7a1b679bdf07"],
  ["inline:overlap-past-the-grid", "d351b7c1dfda4e1507d1a093def7de5609c3ee1793b457d8b72d702ede7f1415"],
  ["inline:overlap-no-grid", "5c4c306eedf487223c5312a498a898c752023c994920234b90c60c9e7705fc22"],
];

suite("void polygon and rail: the byte-identity law", () => {
  it("the table pins every row, and no row reaches a form", () => {
    expect(BASELINE.map((b) => b[1])).toEqual(ROWS.map((r) => r.name));
    expect(ROWS.filter((r) => writesAForm(r.src)).map((r) => r.name)).toEqual([]);
  });

  it("the premise can fail: the same check sees the fixture write the forms", () => {
    expect(writesAForm(VOID_FIXTURE)).toBe(true);
    expect(writesAForm(WITH(`void id=w polygon ${L}`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000 rail top"))).toBe(true);
    expect(writesAForm(WITH(`component c() {\n    void id=w polygon ${L} rail all\n  }`))).toBe(true);
    expect(writesAForm(WITH("void id=w at (1000,1000) size 2000x1000"))).toBe(false);
  });

  it("the digest can fail: each form on a row moves it", () => {
    const rect = "void id=w at (1000,1000) size 3000x1000";
    const base = stairLawDigest(API, WITH(rect), undefined);
    expect(stairLawDigest(API, WITH(`${rect} rail top`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`${rect} rail none`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined)).not.toBe(base);
    expect(stairLawDigest(API, WITH(`void id=w polygon ${L} rail 0`), undefined)).not.toBe(
      stairLawDigest(API, WITH(`void id=w polygon ${L}`), undefined),
    );
  });

  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    for (const [name, digest] of AF7_MAIN) {
      const row = ROWS.find((r) => r.name === name)!;
      expect(stairLawDigest(af7StrippedApi(API), row.src, worldOf(row.dir)), name).toBe(digest);
    }
  });

  it.each(BASELINE)("%s %s", (digest, name) => {
    const row = ROWS.find((r) => r.name === name)!;
    expect(stairLawDigest(API, row.src, worldOf(row.dir))).toBe(digest);
  });
});
