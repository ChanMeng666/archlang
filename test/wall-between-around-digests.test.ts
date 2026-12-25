/**
 * The pairwise-wall digest table (ADR 0028 §4; card PS3.3): SHA-256 over SVG, `describe()`,
 * `lint()` and `compile().diagnostics` of every storey of each plan in
 * `test/tables/wall-between-around-plans.ts`, pinned in its own commit after the byte-identity law
 * held (every existing digest suite unchanged, no re-pin; a corpus sweep against `main` moved
 * only the new language-reference fence; the twins in `test/wall-between-around.test.ts`).
 * Measured with the test's own digest body (`allStoreysDigestWithDiagnostics`). A moved row is
 * a finding to explain (`docs/testing.md` §3), never a re-pin.
 * re-measured by AF7 (#977): only added related notes; strip==old proven (RM-D69; the check is the
 * `AF7_MAIN` test below, through `test/helpers/af7-notes.ts`).
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { af7StrippedApi } from "./helpers/af7-notes.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { WALL_BETWEEN_AROUND_PLANS } from "./tables/wall-between-around-plans.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  // PS2.69: `lint()` only, in these three rows: kitchen "C"'s `W_ROOM_NO_FIXTURE` hint no longer
  // quotes its fixture set (the counter's placement would stand in front of the exterior door and
  // raise `W_EXIT_APPROACH_BLOCKED`, which the hint's set verification now re-lints, PS2.17), so it
  // names the fixtures and says why; same code, same span, no new code.
  ["pairwise-forms", "5e70fe39e6f6bfadd98baeeb0174be65957618ad9ff7452dee55a273f4e39fca"], // RM9.516: a default sill is marked `sill_default` (was 46c756a3). net room stamps and basis note (was 40e35506); `centreline_at`, see ./byte-identity-baseline.ts
  ["beside-walls-from-rooms", "05373d683345e5dc0b40ad2afaf19c4be131f65de6f85a315389a332b7285e42"], // RM1.5b: a printed negative half rounds away from zero (was 8447853a). net room stamps and basis note (was 2b099428); `centreline_at`, see ./byte-identity-baseline.ts
  ["frames", "5925f798c6b5cca4a7b1e83b64cb24ad6e810dc132092cc6a16e2e0ec368c3dc"], // RM9.516: a default sill is marked `sill_default` (was d27f327f). net room stamps and basis note (was 9538cf26); `centreline_at`, see ./byte-identity-baseline.ts; #367, see test/byte-identity-baseline.ts; AL3a: SVG + lint, see ./byte-identity-baseline.ts; CV-F1 (was d9f1e88d): only lint()'s W_ROOM_NO_FIXTURE / W_ROOM_MISSING_DEFINING hint text moved (the CV-F1 quote); with that quote turned off the old digest returns
  ["widen-4000", "c510a75dafd9df600fdaa9059b22ac936c842be5e19670ce2d2d0507f7de9773"], // net room stamps and basis note (was c728d0c5); `centreline_at`, see ./byte-identity-baseline.ts
  ["widen-4500", "19be71b6986c26a793ae53b2d297e0530eb0b51021b94959ba822a2e08694236"], // RM1.5b: a printed negative half rounds away from zero (was ce08de4a). net room stamps and basis note (was 867ccff0); `centreline_at`, see ./byte-identity-baseline.ts
  ["refused", "1f4fb408b16b085005e80e9768e4f6b1c4e13e13eb8041750d808a7b622e6328"], // PS2.29: message text only, same code, same span // AF7 (RM-D69): only added related notes (was 7e18b4bf, AF7_MAIN)
];

/** AF7 (RM-D69): `main`'s digest of each row AF7 re-measured. The row's own digest body, with AF7's
 *  related notes taken out of `compile().diagnostics` and `describe()`, gives it back. */
const AF7_MAIN: [string, string][] = [["refused", "7e18b4bff41d18b98b0f0457e0f0488a8ce0bb34792e7194d8144c42e88dc901"]];

suite("pairwise walls: digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[0])).toEqual(WALL_BETWEEN_AROUND_PLANS.map((p) => p[0]));
  });
  it("every plan but the refused one compiles clean of errors", () => {
    for (const [name, src] of WALL_BETWEEN_AROUND_PLANS) {
      if (name === "refused") continue;
      expect(
        compile(src).diagnostics.filter((d) => d.severity === "error"),
        name,
      ).toEqual([]);
    }
  });
  it("the refused plan raises every refusal family", () => {
    const src = WALL_BETWEEN_AROUND_PLANS.find((p) => p[0] === "refused")![1];
    expect(new Set(compile(src).diagnostics.map((d) => d.code))).toEqual(
      new Set([
        "E_ROOMS_OVERLAP",
        "E_WALL_BETWEEN_NOT_ADJACENT",
        "E_ROOM_NOT_RECTANGLE",
        "E_PARTITION_TOO_SHORT",
        "E_ROOMS_NOT_TILING",
        "E_UNKNOWN_REF",
        "E_WALL_BETWEEN_OPEN",
        // the overlapping room is also a plan-wide warning
        "W_ROOM_OVERLAP",
      ]),
    );
  });
  it("AF7: each re-measured row moved by its added related notes alone (strip==old)", () => {
    for (const [name, digest] of AF7_MAIN) {
      const src = WALL_BETWEEN_AROUND_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(af7StrippedApi(API), src), name).toBe(digest);
    }
  });
  for (const [name, digest] of DIGESTS) {
    it(name, () => {
      const src = WALL_BETWEEN_AROUND_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    }, 30_000);
  }
});
