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

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { WALLS_FROM_ROOMS_PLANS } from "./tables/walls-from-rooms-plans.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["studio-twin", "4c6ebb7199e6e7239254d9144d3f3b7b7652535909d7c976244b881615a3ee09"], // fix/examples-sound: the studio's WC moved (2026-10-27); CV11-examples (was 387daf63): example source edited (hob landings added)
  // Re-pinned for PS3.6: the twin is now the hand-typed twin of the rewritten two-bed (a
  // different plan); the previous twin under this compiler reproduces the previous row.
  // Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (the twin follows two-bed's bed move); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-25 (PS2.11a/b): the twin follows two-bed's window and WC moves; why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (PS2.11e/PS2.46/PS2.54): the studio and two-bed twins follow their examples' stove moves; open-plan, open-width and open-instances move in hints only (the fixture statements a `W_ROOM_NO_FIXTURE` or `W_ROOM_MISSING_DEFINING` hint quotes are now held clear of a cased opening's approach and a window over a hob, so a different anchor, or a shower for a bathtub, is quoted); SVG, `describe()` and diagnostics unchanged.
  ["two-bed-twin", "114be315a9c977444c87add9e90c332b8ab32889d3f61d0513a20eb43b024d55"], // PS2.11e, see header; RM1.4: snapping is now reported (the twin's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was a458ded6); CO.1 (RM-D56): its sizeless `against` fridge (600x650 on grid 100) raises W_GRID_SNAPPED too; with exactly that entry removed from compile() and describe() diagnostics, main's source through this compiler gives e481c569 again (was e481c569); CV13 (was 655771bf): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 4ecbf69b): example source edited (hob landings added)
  ["widen-4000", "caaf25e6f0f27dc2409f4d81d2434d83c7c75b62e5bcad55cd8a08d5a8dbce19"],
  ["widen-4500", "5756d730cbb5d2bb27471d50e24023b29b6826aa359bf76a4cd43b2a156afef9"],
  ["courtyard", "27db3b88067586119826a8ad285ec31ce8f6ef9d0cddc2c5e51e64f6b38bc8ce"], // PS2.29: message text only, same code, same span; CV-F1 (was ddab5231): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["void-hole", "a69e95660f9ecb680a3ebd166bb6cc11ab34293199561fc6279b747e5caf1c5f"], // PS2.29: message text only, same code, same span; CV-F1 (was 1f2cc21d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["instances", "9cee7cee0d0fcdf4a673ef1ebd3dd085bc570542fb857da1b7efd1b7c4fdfde2"], // PS2.29: message text only, same code, same span
  ["coexist", "edbb7e715c8919e1128ff4bb6376d16f3f491cceb3729ef6627c4461b1173957"], // PS2.29: message text only, same code, same span
  ["refused", "5175630e99b1863600e2ab57f5b803c7ea953d08e7d5264b52612b31b87c8052"], // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 76e0b471, AF7_MAIN)
  // Part C, the pair clauses: pinned after the twins held (`test/walls-from-rooms-clauses.test.ts`).
  // Re-pinned in red team round 1 (S1): the first pin carried a false W_OPENING_AT_JUNCTION (a
  // 25 mm "nib" beside the thinner wall at the a|c (150) / b|c (100) end); with the HEAD rule
  // restored the old digest reproduces exactly, so the rule fix is the only change.
  ["open-plan", "e5da613fc83be2cdd88bb1df6af420375ce73e2555f6e033659583873677cf75"], // SR7.1c (was c233f37c; SVG only: the 100 thickness figure leaves the boundary `open between a and b` voids whole, which the drawing does not show, for the drawn b|c wall; with that fix off the old digest returns); SR7.38 (was e3f97cbc; thickness figure outside its unchained wall); SR7.37 (was 6f208a40; tag fill); PS2.29: message text only, same code, same span; PS2.11e, see header; CV-F1 (was b867a283): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["open-width", "4e933ef45e29486bc52a784a01c12897cd06d79713000290063131391042937c"], // PS2.29: message text only, same code, same span (round 2: no capital mid-sentence); PS2.11e, see header; CV-F1 (was 344521e8): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["open-instances", "ec35a2261fb92d49d6a85ecb6ae0177f6344ff6da17b10a5562d28b2200c3cde"], // PS2.29: message text only, same code, same span; PS2.11e, see header; CV-F1 (was 9cc496c9): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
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
