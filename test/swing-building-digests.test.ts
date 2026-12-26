/**
 * The building-relative swing digest table (card PS3.8): SHA-256 over SVG, `describe()`, `lint()`
 * and `compile().diagnostics` of every storey of each plan in `test/tables/swing-building-plans.ts`,
 * pinned in its own commit after every existing digest suite was unchanged by the form and after
 * the twins, frames and refusals in `test/swing-building.test.ts`. Measured with the test's own
 * digest body (`allStoreysDigestWithDiagnostics`). A moved row is a finding to explain
 * (`docs/testing.md` §3), never a re-pin.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { SWING_BUILDING_PLANS } from "./tables/swing-building-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = WHOLE.rows([
  ["k1-west-to-east", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[0][1]")],
  ["k1-east-to-west", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[1][1]")],
  ["loop", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[2][1]")],
  ["ring", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[3][1]")],
  ["frames", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[4][1]")],
  ["refused", WHOLE.of("table:swing-building-plans#SWING_BUILDING_PLANS[5][1]")],
]);

suite("swing inward|outward: digest table", () => {
  it("pins every plan", () => {
    expect(DIGESTS.map((d) => d[0])).toEqual(SWING_BUILDING_PLANS.map((p) => p[0]));
  });
  it("only the refused plan has an error, and it raises both refusal families", () => {
    for (const [name, src] of SWING_BUILDING_PLANS) {
      const errs = new Set(
        compile(src)
          .diagnostics.filter((d) => d.severity === "error")
          .map((d) => d.code),
      );
      expect(errs, name).toEqual(name === "refused" ? new Set(["E_SWING_SIDE", "E_DOOR_KIND_CLAUSE"]) : new Set());
    }
  });
  for (const [name, digest] of DIGESTS) {
    it(name, () => {
      const src = SWING_BUILDING_PLANS.find((p) => p[0] === name)![1];
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    });
  }
});
