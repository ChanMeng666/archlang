/**
 * Wall `status` (preview-and-remodel B3a): the byte-identity law.
 *
 * A plan that writes no `status` renders, describes and lints exactly as before the clause
 * existed. The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`, since the clause reaches the resolver), **measured against `src/` at
 * `88d83823`** (`main` before the clause), with that tree extracted by `git archive` and its own
 * copy of this suite's digest body (`test/helpers/byte-identity-digest.ts`) run against it — never a
 * rebuilt working tree. The set is every plan of `examples/` and `test/fixtures/`: all 47 write no
 * `status`, and none moved. Cross-check that the body is the sanctioned one: the rows for
 * `examples/accessible.arch` and `test/fixtures/zones-levels.arch` are character for character the
 * ones `double-door-byte-identity.test.ts` carries.
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to emit its
 * `wall_status` block on every storey, 45 of the 47 rows went red. The other two,
 * `examples/imports.arch` and `examples/museum-wings.arch`, `import` a module, which this digest
 * body compiles without a world, so they stop at the resolve error and describe nothing; their
 * rows pin that error payload.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 23 digests, of the
 * 23 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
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

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `88d83823` (see the header). */
const BASELINE: [string, string][] = [
  ["examples/accessible.arch", "5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c"],
  ["examples/aquarium.arch", "0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2"],
  ["examples/attached.arch", "07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc"],
  ["examples/bungalow.arch", "8825b7ecdb4320009a40ce23fb58462ef52e5ab99f047e139288db5f53d8499f"], // CV13 (was 074d5531): example source edited (chairs added); CV11-examples (was 0dd331e2): example source edited (hob landings added)
  ["examples/classroom-block.arch", "4d558795c0b345b3a9a1e5454bc476125983a63dee7d3227c0d3afe09b7ed3bd"],
  ["examples/clinic.arch", "6a8b78ce84d10bea939f48f431d16e127cb95b982f473d33072889e110ff4788"],
  ["examples/corner-cafe.arch", "680ddbeea9039036ff47dd6d82ce995b5f25dce953281ad5e6d95b5a744043cc"], // #367, see test/byte-identity-baseline.ts; CV11-examples (was d669e11a): example source edited (hob landings added)
  ["examples/courtyard-house.arch", "3ce3c72f6915ece00f2eca8d9321651aca7c2644b95cc423f10397395fc9ab12"], // CV13 (was 0f6dddac): example source edited (chairs added)
  ["examples/furnished-flat.arch", "cdb42b5c1bee8dd931d9b99b1e338dd895e4cb5d2de1915de8a85f04a3fd444a"],
  ["examples/gallery-l.arch", "f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e"],
  ["examples/garden-house.arch", "6fa587523174f6612a1f726cf3e59f9147e7591258130c3612af34544f31369f"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 72528a5f); CV11-examples (was 5b0ec567): example source edited (hob landings added)
  ["examples/garden-loft.arch", "92ddf50a696e8ffd84050a92b6d568a8e08fafde18bce25856ebcb7fb73e2fd1"], // CV13 (was e0ce8a5f): example source edited (chairs added); CV11-examples (was 2814a292): example source edited (hob landings added)
  ["examples/hexagon-pavilion.arch", "752b391b72fa247a99b979b8e1f4fc6f7a6783316cd29ad0bea4447245b0e311"], // CV13 (was 3078765c): example source edited (chairs added)
  ["examples/hillside-villa.arch", "5903dbcfa8a0ee3872ea064d7fce7338651d5e05e95039c2fee6de74ec5a3931"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 123f2af2); CV11-examples (was 846971b8): example source edited (hob landings added)
  ["examples/imports.arch", "a0341285f4e3699b738aa1916bba278eed61e347df4d3a2de139b9f0185d9678"],
  ["examples/laneway-house.arch", "114e6f9bed48e17bc0c79451c0d2616c52f13e3393549b6ccc050e88cdb33b24"], // CV13 (was 958934b4): example source edited (chairs added); CV11-examples (was 21f4d5bc): example source edited (hob landings added)
  ["examples/library.arch", "f4bafc852ff031796b67878d9750caf585cc3aae170cfeed027513deb4a95a8c"], // CV11-examples (was aa107b1b): example source edited (hob landings added)
  ["examples/materials.arch", "b3d629675b1a43d4d1113f10b38e732d0b826fdb2b019fcf14ac4b166abd435d"],
  ["examples/museum-wing.arch", "add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7"],
  ["examples/museum-wings.arch", "c6dbf64c3a35e4021c173e5a10e875cb9abdc6319bb2d1cd297bdde36a6a3794"],
  ["examples/museum.arch", "bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713"],
  ["examples/one-room.arch", "8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120"],
  ["examples/parametric.arch", "7cceeb1be4622a8b84e1625a124d31f44fdfc15cd5362c4f4f25fa67f5560989"],
  ["examples/practice-office.arch", "bf127fd8266fe3d85e9f25712ac69c02bd42370c7027cf1a01baeafe1d3aa36c"],
  ["examples/relational.arch", "ddd3da295462fd4d402bc068371adf3dd29f3c4bfd4b7efe00d7a6c694489daa"], // `centreline_at`, see ./byte-identity-baseline.ts; CV11-examples (was d99a898c): example source edited (hob landings added)
  ["examples/sheet-notes.arch", "708332c1a3f4cf35989718277b996af6f718d2e5fb8bd3d2912d8f87f7d61a2a"],
  ["examples/studio.arch", "a64b22d0557930ce17908a5d0be84b69cc13101b6d32903dfeecddf1381bfff1"], // CV11-examples (was b64f7234): example source edited (hob landings added)
  ["examples/terrace-row.arch", "1e8df6d3ccf86ae5775de08a32829604c971952002a20509dc6f354b057af98e"], // CV08 (was 6667da00): example source edited (sofa turned to face the room); CV11-examples (was 3e8d6696): example source edited (hob landings added)
  ["examples/themed.arch", "edd65eb6b725687bb30a7c956132e01bc2b9c57d772afaa9c234745af332f8bf"],
  ["examples/tiny-house.arch", "973d3b8bec904079e403381e430fc7cfc7a198196964523289ae8e259ebb7b09"], // CV11-examples (was 7dec52e5): example source edited (hob landings added)
  ["examples/townhouse.arch", "e1e724954a774cd59001fe91e8dcdecdac93f9957b692897e3dbe175fed16503"], // RM1.3a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV13 (was 3657648f): example source edited (chairs added); CV08 (was 3395a3eb): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was e51de067); CV11-examples (was 42be4e4d): example source edited (hob landings added)
  ["examples/transit-hall.arch", "649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be"],
  ["examples/two-bed.arch", "cce60939ec26e8cd3d1e0bd6ca4b7aa3082df035cff73f17c8da6d915954915a"], // `centreline_at`, see ./byte-identity-baseline.ts; CV13 (was fe871cbb): example source edited (chairs added); CV11-examples (was 6393e032): example source edited (hob landings added)
  ["examples/two-storey.arch", "58cbbc9a3552856a4630786f8b7c6a64f87a78d97888755530f4bd5ae96bd467"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV11-examples (was 92a71843): example source edited (hob landings added)
  ["test/fixtures/axes-grid.arch", "32dad3e21d1e5c40424473fdf05896088a2f848fd7f90d395d6cbd70169a0655"],
  ["test/fixtures/chain30.arch", "ce81264ecdc3a086f99708f90aee5dd929c71b9e8ccaaa54a1da5ce5aa213325"], // #367, see test/byte-identity-baseline.ts
  ["test/fixtures/dense-bays.arch", "9f4ad4538851a27b463113cd7e563823d185bc7e18b342fd9eebb45f2887992f"],
  ["test/fixtures/diff-a.arch", "33a377ed414748c1262bdfbd057d657f8dda607ff77be9d944d2daa5feb12b2a"],
  ["test/fixtures/diff-b.arch", "1d4aaebab314c77742fc16d68c8925aa629ae42e1253a2167e240a2f25849ab1"],
  ["test/fixtures/diff-circ-a.arch", "e5bebcb2ebee7d35409f726a36c6da902eb7f414cadc9b93adb6e5d8a014235d"],
  ["test/fixtures/diff-circ-b.arch", "e52a2d0d2299ddaa916dc6e204c21d5296ccc52f4eb7376591c78eef685191de"],
  ["test/fixtures/off-path-bypass.arch", "3c4ca1f843918cd8d3de1c1cf7efd00dec9a75bfffab468dc05c71ca5cb6361b"], // AF9 (was 81ef92c3): `W_DOORWAY_BLOCKED` on d_d gains a maybe-incorrect move to `at 1570` (its position alone) in lint(); SVG, describe() and the diagnostics are unchanged, and with that fix taken out the old digest returns
  ["test/fixtures/schedule-sheet.arch", "7894657cc6c6afff831d31be9a8658f9761f90c4ddfc4015c9b28571863fc780"],
  ["test/fixtures/star30.arch", "13122e9c16dd36f442eea47840e1b03dde21108f0a31bcb7048cdd3c12134bf7"], // SR.15 (was 5104211c); #367, see test/byte-identity-baseline.ts
  ["test/fixtures/storeys-eaves-overflow.arch", "68492d111abcc4a0219738601073936dbd3aed2f645531ad125cb2bf083949e2"], // RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts
  // was 05693d9e. D27: this plan's stair stands in no wall, so `bounds()` reaching its break line widens the
  // drawing 156 mm. Only the SVG, the Scene and the overlay moved: with the old ones put back the old digest returns.
  ["test/fixtures/zones-levels.arch", "21c4b504af358718519aea5578a13c3a441ea218c01732f688c8cafff5059d1c"], // RM9.2, see ./byte-identity-baseline.ts
  ["test/fixtures/zones-wings.arch", "392675a2abd9bc82b094fc768190979fabf814b22dbb8d4fbaf7de410570c35a"],
];

suite("wall `status` — the byte-identity law", () => {
  it.each(BASELINE)("%s: the payload is the one measured before the clause existed", (path, digest) => {
    const src = readFileSync(join(ROOT, path), "utf8");
    expect(/\bstatus\s+(existing|demolish|new)\b/.test(src)).toBe(false);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });
});
