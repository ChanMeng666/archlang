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
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = WHOLE.rows([
  ["relational-forms", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]")],
  ["hosted-datums", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]")],
  ["frames", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]")],
  ["widen-4000", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]")],
  ["widen-4500", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]")],
  ["refused", WHOLE.of("table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]")],
]);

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
