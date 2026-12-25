/**
 * The `walls from rooms` digest table (ADR 0028 §3; card PS3.0 part B): SHA-256 over SVG,
 * `describe()`, `lint()` and `compile().diagnostics` of every storey of each plan in
 * `test/tables/walls-from-rooms-plans.ts`, pinned in its own commit after the byte-identity law held
 * (every existing digest suite unchanged, the twins byte-identical in SVG and lint,
 * `test/walls-from-rooms.test.ts`). Measured with the test's own digest body
 * (`allStoreysDigestWithDiagnostics`). A moved row is a finding to explain
 * (`docs/testing.md` §3), never a re-pin. CO.1 (RM-D56) re-measured `two-bed-twin` after proof: it
 * gains one `W_GRID_SNAPPED` and nothing else (its row says how that was shown).
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below, through `test/helpers/af7-notes.ts`).
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { WALLS_FROM_ROOMS_PLANS } from "./tables/walls-from-rooms-plans.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["studio-twin", "e7f7d7258a3339d703469ca16b996180096cd5bdeeff9e79e5ca2898a6ea0e2a"], // RM9.299: fridge redrawn (was 141abf99). net room stamps and basis note (was 4c6ebb71); fix/examples-sound: the studio's WC moved (2026-10-27); CV11-examples (was 387daf63): example source edited (hob landings added)
  // Re-pinned for PS3.6: the twin is now the hand-typed twin of the rewritten two-bed (a
  // different plan); the previous twin under this compiler reproduces the previous row.
  // Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (the twin follows two-bed's bed move); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-25 (PS2.11a/b): the twin follows two-bed's window and WC moves; why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (PS2.11e/PS2.46/PS2.54): the studio and two-bed twins follow their examples' stove moves; open-plan, open-width and open-instances move in hints only (the fixture statements a `W_ROOM_NO_FIXTURE` or `W_ROOM_MISSING_DEFINING` hint quotes are now held clear of a cased opening's approach and a window over a hob, so a different anchor, or a shower for a bathtub, is quoted); SVG, `describe()` and diagnostics unchanged.
  ["two-bed-twin", "74e094cfafd46c866a1dfe8404ccf5e87b577fc858f503be22a02326c6877ba3"], // RM9.299: fridge redrawn (was 4c8d9e52). net room stamps and basis note (was 114be315); PS2.11e, see header; RM1.4: snapping is now reported (the twin's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was a458ded6); CO.1 (RM-D56): its sizeless `against` fridge (600x650 on grid 100) raises W_GRID_SNAPPED too; with exactly that entry removed from compile() and describe() diagnostics, main's source through this compiler gives e481c569 again (was e481c569); CV13 (was 655771bf): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 4ecbf69b): example source edited (hob landings added)
  ["widen-4000", "db67bc7248967b740a249a5f5acd4a50d70bcb4546bfaa7115e57a1078b0cb57"], // net room stamps and basis note (was caaf25e6)
  ["widen-4500", "da677b037ffd174a572e88cc29ef93b337939d4413b6a0df0e7c84d1fc0f8728"], // RM1.5b: a printed negative half rounds away from zero (was 4bcce39a). net room stamps and basis note (was 5756d730)
  ["courtyard", "aeafac70a36cb08ce88d4c572ea62b597fce1042665d4614093f0548f5155f3a"], // net room stamps and basis note (was 27db3b88); PS2.29: message text only, same code, same span; CV-F1 (was ddab5231): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["void-hole", "da6c3145943064039eba93b0c6a74e2612f7ce28b016eef26229098545e50685"], // RM1.5b: a printed negative half rounds away from zero (was 74854dc0). net room stamps and basis note (was a69e9566); PS2.29: message text only, same code, same span; CV-F1 (was 1f2cc21d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["instances", "17eedb146dc273ddda2bd2375317b8e43696e9be6d3188feb5b9072d7fafee19"], // net room stamps and basis note (was 9cee7cee); PS2.29: message text only, same code, same span
  ["coexist", "b0b5c7d301aff3e4f37033aa7613141f302086b0037d47d1fc5cfefef53ae17c"], // net room stamps and basis note (was edbb7e71); PS2.29: message text only, same code, same span
  ["refused", "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052"], // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 76e0b471, AF7_MAIN)
  // Part C, the pair clauses: pinned after the twins held (`test/walls-from-rooms-clauses.test.ts`).
  // Re-pinned in red team round 1 (S1): the first pin carried a false W_OPENING_AT_JUNCTION (a
  // 25 mm "nib" beside the thinner wall at the a|c (150) / b|c (100) end); with the HEAD rule
  // restored the old digest reproduces exactly, so the rule fix is the only change.
  ["open-plan", "b2be562feb989354def3e52968d1bc32d18935408f30a63729c3c3e0887ec406"], // net room stamps and basis note (was e5da613f); SR7.1c (was c233f37c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was e3f97cbc; thickness figure outside its unchained wall); SR7.37 (was 6f208a40; tag fill); PS2.29: message text only, same code, same span; PS2.11e, see header; CV-F1 (was b867a283): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["open-width", "5459983fe56184cb0fccbbca3d7b5c514dae4ccb6f62b1a01c76e11457d0f9bf"], // net room stamps and basis note (was 4e933ef4); PS2.29: message text only, same code, same span (round 2: no capital mid-sentence); PS2.11e, see header; CV-F1 (was 344521e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["open-instances", "aee3665ae847bcdc99ab5244e9425e608f31ddbf31146c108f5d4fc43efd623b"], // net room stamps and basis note (was ec35a226); PS2.29: message text only, same code, same span; PS2.11e, see header; CV-F1 (was 9cc496c9): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["clauses-refused", "2ee033192ebca84b6e8d593937ed348915530b2805b38f8d339ad7a5a6d6fe02"],
];

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The row's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["refused", "76e0b4711a8d03cafc6ce4271a2fb765a9280b9d332ffec2eeb350ef93bf67f7"]];

suite("walls from rooms: digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[0])).toEqual(WALLS_FROM_ROOMS_PLANS.map((p) => p[0]));
  });
  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    for (const [name, digest] of AF7_MAIN) {
      const src = WALLS_FROM_ROOMS_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(af7StrippedApi(API), src), name).toBe(digest);
    }
  });
  for (const [name, digest] of DIGESTS) {
    it(name, () => {
      const src = WALLS_FROM_ROOMS_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    });
  }
});
