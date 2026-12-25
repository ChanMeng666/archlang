/**
 * The relational-opening digest table (ADR 0028 §5; card PS3.4): SHA-256 over SVG,
 * `describe()`, `lint()` and `compile().diagnostics` of every storey of each plan in
 * `test/tables/openings-between-plans.ts`, pinned in its own commit after the byte-identity law held
 * (every existing digest suite unchanged, no re-pin; a corpus sweep against `main` moved only
 * the new language-reference fence; the twins in `test/openings-between.test.ts`). Measured
 * with the test's own digest body (`allStoreysDigestWithDiagnostics`). A moved row is a
 * finding to explain (`docs/testing.md` §3), never a re-pin.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { OPENINGS_BETWEEN_PLANS } from "./tables/openings-between-plans.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["relational-forms", "5a459091d9b8624114c34e6a609219cc8ad6f8eea03a35588ad4e411885b085b"], // RM9.516: a default sill is marked `sill_default` (was aaf83a11). net room stamps and basis note (was d7d72933); `centreline_at`, see ./byte-identity-baseline.ts
  ["hosted-datums", "41c48aa4bcc4b1f20e1dda4dae0984af00445c498fce6364f5d798a2f1a54f71"], // net room stamps and basis note (was ed32136b)
  ["frames", "1950813ad5caae9b1b7c570c0932da158a195716d348ff7db32c143ea6c68d93"], // net room stamps and basis note (was d0465c15); PS2.29: message text only, same code, same span; `centreline_at`, see ./byte-identity-baseline.ts; AL3a: SVG only, see ./byte-identity-baseline.ts
  ["widen-4000", "fc34cc55838967e0e99c39f8e25b2052d8da695850210f45a59f9a38cd2b8637"], // net room stamps and basis note (was ac27ff05); `centreline_at`, see ./byte-identity-baseline.ts
  ["widen-4500", "e5805a121584cd6724a2f357c5a3322c2fee3c6c6cb838bfe3a794cd356930fe"], // RM1.5b: a printed negative half rounds away from zero (was 85cfe718). net room stamps and basis note (was a0ad0823); `centreline_at`, see ./byte-identity-baseline.ts
  ["refused", "6c8ac9bf441b747bfc7f34df2b3e60b0f3ff3b56f13115d5dee3a663b9eabb3b"], // AF9 (was 8f8d8a2c): the no-position `E_OPENING_DATUM` gains a placeholder fix, `E_OPENING_NIB` a maybe-incorrect move to `at 650 from start`, and the window's `E_OPENING_NO_SHARED_WALL` a placeholder fix and a hint that no longer offers `between` (which a window cannot take); with those fixes taken out and main's hints put back the old digest returns
];

suite("relational openings: digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[0])).toEqual(OPENINGS_BETWEEN_PLANS.map((p) => p[0]));
  });
  it("the refused plan raises every refusal family", () => {
    const src = OPENINGS_BETWEEN_PLANS.find((p) => p[0] === "refused")![1];
    expect(new Set(compile(src).diagnostics.map((d) => d.code))).toEqual(
      new Set([
        "E_WALL_BETWEEN_OPEN",
        "E_WALL_BETWEEN_NOT_ADJACENT",
        "E_OPENING_HOST_AMBIGUOUS",
        "E_OPENING_DATUM",
        "E_OPENING_NIB",
        "E_OPENING_NO_SHARED_WALL",
      ]),
    );
  });
  for (const [name, digest] of DIGESTS) {
    it(name, () => {
      const src = OPENINGS_BETWEEN_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    });
  }
});
