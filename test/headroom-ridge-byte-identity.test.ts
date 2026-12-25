/**
 * The ridge of a lower storey's roof, drawn by the `headroom` overlay on the storey it is carried onto: the
 * byte-identity law of that overlay's attic page.
 *
 * `test/roof-storeys-byte-identity.test.ts` leaves the four plans whose attic stands under a lower storey's roof
 * out of its clear-height table, and the attic of three stairs is in none, so their overlay-on surface is held
 * here, on two digests per plan:
 * - {@link ON}: the two clear-height facts, every page as drawn with both overlays, and `compile().diagnostics`
 *   (`clearHeightDigest`, `test/helpers/roof-storeys-law.ts`), as this tree gives them;
 * - {@link WITHOUT_RIDGES}: the same with every page as its scene and the ridge strokes taken off the attic's
 *   page (`withoutRidgesDigest`), which the tree from before the ridge was carried gave for each plan, measured
 *   by a probe on that tree with this very body.
 * So the change drew the ridge on the attic page and nothing else, and the attic storey writes no roof of its
 * own, so every ridge stroke on it is a carried one.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 *
 * `gable-attic` moved in both tables with card RM9.312 (owner ruling RM-D353): its chimney's inside is no longer
 * floor, so `floor_m2` and the band under 1 m lose 0.18 m², in the facts and in the table drawn. Before:
 * - ON `9feb208c553f718bb9892ce4e0fa88c72f59be7aab029f16d6aeda9a13257c11`;
 * - WITHOUT_RIDGES `5f3dad6390749e12ea69ac84b605710e0d569ceed27cbce7021343f47e1ca29d`, the tree before the ridge;
 *   the value now is this tree's, the one row that table holds which that tree did not give.
 * The later diagnostic change for `stairs-attic` below adds a second exception to that measurement.
 *
 * All ten moved with card RM9.344 (owner ruling RM-D362): a ridge stops at the inner wall faces and breaks at text and
 * stairs, on the lower storey's page too. So {@link WITHOUT_RIDGES} now takes the ridge strokes off every page, and its
 * five digests were measured with this very body on `c9de843dc`, the tree before that change, which this tree matches:
 * nothing but ridges moved. The values before are in #2324.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { clearHeightDigest, isRidge, withoutRidgesDigest } from "./helpers/roof-storeys-law.js";
import { GABLE_ATTIC, LOW_ATTIC, SECTION_ATTIC, STAIRS_ATTIC, WING_ATTIC } from "./tables/roof-storeys-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** Each plan's attic storey, whose page the ridge is carried onto. */
const PLANS = new Map([
  ["inline:gable-attic", GABLE_ATTIC],
  ["inline:wing-attic", WING_ATTIC],
  ["inline:section-attic", SECTION_ATTIC],
  ["inline:low-attic", LOW_ATTIC],
  ["inline:stairs-attic", STAIRS_ATTIC],
]);
const ATTIC = 3;

/** `[plan, digest of the overlay-on surface]`, measured on this tree. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const ON: [string, string][] = [
  ["inline:gable-attic", "d5334a8b9475e923b88f8cf705ef936d9ab4d8af342a96fb1e1ed208ceb7d073"],
  // RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8)
  // RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["inline:wing-attic", "20698678ce716924e2cfc863ca195b28b1611a67ab0c1b33bfea276cf3a28c36"], // RM1.5b: a printed negative half rounds away from zero (was d38572b9)
  ["inline:section-attic", "bde7b22cfde98b8ebda1fed30a6363a41bf072e59d2042951df2c004f811b9ec"],
  ["inline:low-attic", "432c506be102f27285629b5fa1db452c3902e5442fae876d91f31a899f07e006"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was f0da9476)
  ["inline:stairs-attic", "720d3f2445fa0e60895a88eb4215522a846cb073eed273c88bc9696be1f9d859"],
];

/** `[plan, digest of that surface less every page's ridge strokes]`, measured on `c9de843dc`, before RM9.344. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const WITHOUT_RIDGES: [string, string][] = [
  ["inline:gable-attic", "cf012f75ac759114ddbebc1cdc9c947d97c8d9d54f1627bda9ddcc79a9a217f1"],
  // RM9.314: the lower storey's page and facts, as above; the attic's own do not move (was 9c3dd931)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was 3b732252)
  ["inline:wing-attic", "90e634e8b10b7e17ad943be3c336e3b5b9da1b4eb16a7d209da3337974ac9297"],
  ["inline:section-attic", "a104e4eeffac47dae638bff794b35d7bd09d1a70a02ab805d330b5f86d4d2b92"],
  ["inline:low-attic", "afc65f25cb69761d1f5f2b6a66f57961dda6f034a9d8f693d457c77c6eb3d2ea"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was af0af36d)
  ["inline:stairs-attic", "767959b94c0d1062847b1b11556d74571f9db11e465e0bbd793f993ad820567a"],
];

suite("the ridge carried onto an attic page — the byte-identity law", () => {
  it("the tables and the plans are the same set", () => {
    expect(ON.map(([name]) => name)).toEqual([...PLANS.keys()]);
    expect(WITHOUT_RIDGES.map(([name]) => name)).toEqual([...PLANS.keys()]);
  });

  it.each(ON)("%s: the overlay-on surface", (name, digest) => {
    expect(clearHeightDigest(API, PLANS.get(name)!, undefined)).toBe(digest);
  });

  it.each(WITHOUT_RIDGES)(
    "%s: less the attic's ridge, what the page gave before; the attic writes no roof, and one ridge is drawn for each roof over it",
    (name, digest) => {
      const src = PLANS.get(name)!;
      expect(withoutRidgesDigest(API, src)).toBe(digest);
      const attic = resolvePlan(src).levels.find((l) => l.level === ATTIC)!;
      expect(attic.ir.elements.filter((e) => e.kind === "roof")).toEqual([]);
      const page = compile(src, { noCache: true, overlays: ["headroom", "woflv"] }).pages!;
      // A ridge broken at a text is several strokes on one line (RM9.344): the lines are counted, however many pieces.
      const lines = new Set(
        page
          .find((p) => p.level === ATTIC)!
          .scene.nodes.filter(isRidge)
          .map(({ prim }) => {
            if (prim.t !== "line") throw new Error(prim.t);
            expect(prim.a.x === prim.b.x).not.toBe(prim.a.y === prim.b.y);
            return prim.a.x === prim.b.x ? `x ${prim.a.x}` : `y ${prim.a.y}`;
          }),
      );
      // The main roof's, and the wing's that runs into it (RM9.485, decision on #2299).
      expect(lines.size).toBe(name === "inline:wing-attic" ? 2 : 1);
    },
  );
});
