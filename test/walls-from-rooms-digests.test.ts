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
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { compile, describe, lint } from "../src/index.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { WALLS_FROM_ROOMS_PLANS } from "./tables/walls-from-rooms-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = WHOLE.rows([
  // RM9.299: fridge redrawn (was 141abf99). net room stamps and basis note (was 4c6ebb71); fix/examples-sound: the studio's WC moved (2026-10-27); CV11-examples (was 387daf63): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was e7f7d725).
  ["studio-twin", "63ddfdc721f4829ad80485d57a2ebec7a0c1df19842681938184036a8d9b53e7"],
  // Re-pinned for PS3.6: the twin is now the hand-typed twin of the rewritten two-bed (a
  // different plan); the previous twin under this compiler reproduces the previous row.
  // Re-measured 2026-10-24 (PS2.12): the annotation-collision examples (the twin follows two-bed's bed move); why, and the swap-back proof, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-25 (PS2.11a/b): the twin follows two-bed's window and WC moves; why, and the proof that nothing else moved, in `test/byte-identity-baseline.ts`'s header.
  // Re-measured 2026-10-26 (PS2.11e/PS2.46/PS2.54): the studio and two-bed twins follow their examples' stove moves; open-plan, open-width and open-instances move in hints only (the fixture statements a `W_ROOM_NO_FIXTURE` or `W_ROOM_MISSING_DEFINING` hint quotes are now held clear of a cased opening's approach and a window over a hob, so a different anchor, or a shower for a bathtub, is quoted); SVG, `describe()` and diagnostics unchanged.
  // RM9.299: fridge redrawn (was 4c8d9e52). net room stamps and basis note (was 114be315); PS2.11e, see header; RM1.4: snapping is now reported (the twin's 850x2000 sofa and 450x600 basin under grid 100 raise W_GRID_SNAPPED; steps 629 -> 757, +128 = two DIAGNOSTIC_STEPS) (was a458ded6); CO.1 (RM-D56): its sizeless `against` fridge (600x650 on grid 100) raises W_GRID_SNAPPED too; with exactly that entry removed from compile() and describe() diagnostics, main's source through this compiler gives e481c569 again (was e481c569); CV13 (was 655771bf): twin source edited (the two chairs examples/two-bed gained); CV11-examples (was 4ecbf69b): example source edited (hob landings added)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was 74e094cf).
  ["two-bed-twin", "a6fb77a41d2982585540c2ae5f370c1e3642f3c488addaecd695b7f612b24225"],
  // net room stamps and basis note (was caaf25e6)
  // RM9.718 (was db67bc72). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was a2c4046b). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was a2c4046b).
  ["widen-4000", "ecb94afe9b8a046e18c5582498e9a2218129f58607d32696a4082c4766a3c517"],
  // RM1.5b: a printed negative half rounds away from zero (was 4bcce39a). net room stamps and basis note (was 5756d730)
  // RM9.718 (was da677b03). W_HABITABLE_NO_WINDOW hint only.
  // RM9.905 (was ecc32eac). W_HABITABLE_NO_WINDOW hint only.
  // RM-D488: `detourRatio` counts from the door's inner wall face (was ecc32eac).
  ["widen-4500", "f0921502601e5118ed65177f7e0c3daacbc7845c963710fb3ff4531da6db44b6"],
  ["courtyard", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]")],
  ["void-hole", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]")],
  ["instances", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]")],
  ["coexist", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]")],
  ["refused", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]")],
  ["open-plan", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]")],
  ["open-width", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]")],
  ["open-instances", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]")],
  ["clauses-refused", WHOLE.of("table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]")],
]);

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The row's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["refused", "76e0b4711a8d03cafc6ce4271a2fb765a9280b9d332ffec2eeb350ef93bf67f7"]];

suite("walls from rooms: digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[0])).toEqual(WALLS_FROM_ROOMS_PLANS.map((p) => p[0]));
  });
  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    const rows: ByteRow[] = [];
    for (const [name, digest] of AF7_MAIN) {
      const src = WALLS_FROM_ROOMS_PLANS.find((p) => p[0] === name)![1];
      rows.push([name, digest, allStoreysDigestWithDiagnostics(af7StrippedApi(API), src)]);
    }
    expectByteRows(rows);
  });
  for (const [name, digest] of DIGESTS) {
    it(name, () => {
      const src = WALLS_FROM_ROOMS_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    });
  }
});
