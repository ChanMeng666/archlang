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

const API: CompilerApi = { compile, describe, lint };

const DIGESTS: [string, string][] = [
  // PS4.4: every row whose plan resolves re-measured once for the new totals key (gross internal area); see test/byte-identity-baseline.ts.
  ["k1-west-to-east", "96b2a18dc12769130e33a0855b192125c18492ceaa39328dd823970b8892728b"], // net room stamps and basis note (was db09ae89); PS2.29: message text only, same code, same span
  ["k1-east-to-west", "068dbff2b254a7ef274b2d1e1873055b8df390c5fab75d6380c681551a104b8e"], // net room stamps and basis note (was a04b7169); PS2.29: message text only, same code, same span
  ["loop", "23816bbd8d527c6b7a93e654eb3be4519ecef9be4af4f3813d168bcb867efddc"], // net room stamps and basis note (was 6a6e5e95); PS2.29: message text only, same code, same span
  ["ring", "d34aaae101a5d8580a39da1b98284b935634ec7a741343f3201d6028f2a85770"], // net room stamps and basis note (was 116b5a92); `centreline_at`, see ./byte-identity-baseline.ts
  ["frames", "a14230c50f68d18b48bbfd7da23af589cd7bee8ca38babb2c7c6b0102716fea2"], // net room stamps and basis note (was b48f0f6b); PS2.29: message text only, same code, same span
  // Moved once, by review round 1 (N1): the "both faces" message dropped "(it stands between two
  // rooms)", which was false for a wall free-standing inside one room. Message text only.
  // PS2.11e: the pocket door's `E_DOOR_KIND_CLAUSE` hint lists the kinds that take `swing`, now `double` too
  // (derived from DOOR_KIND_CLAUSES); the code, span and message are unchanged.
  ["refused", "0f71f9060ab451219f69b2a31f60843dc40207d5c9790e62decc6138635fd493"],
];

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
