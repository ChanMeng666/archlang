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
 *   page (`withoutRidgesDigest`). The original rows came from running this probe before the ridge was carried.
 * The attic storey writes no roof of its own, so every ridge stroke on it is a carried one.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 *
 * `gable-attic` moved in both tables with card RM9.312 (owner ruling RM-D353): its chimney's inside is no longer
 * floor, so `floor_m2` and the band under 1 m lose 0.18 m², in the facts and in the table drawn. Before:
 * - ON `9feb208c553f718bb9892ce4e0fa88c72f59be7aab029f16d6aeda9a13257c11`;
 * - WITHOUT_RIDGES `5f3dad6390749e12ea69ac84b605710e0d569ceed27cbce7021343f47e1ca29d`, the tree before the ridge;
 *   the value now is this tree's, the one row that table holds which that tree did not give.
 * That comparison describes the table at RM9.312. RM9.305 then changed every lower page's ridge, retained
 * in both tables. All five WITHOUT_RIDGES rows now measure those revised lower pages.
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
  // RM9.305: ridge broken at text, ends at the inner wall face (was febf7909)
  ["inline:gable-attic", "d5334a8b9475e923b88f8cf705ef936d9ab4d8af342a96fb1e1ed208ceb7d073"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 3a0657aa)
  ["inline:wing-attic", "1141f1da7fff84663068092233cb98aa2714811d977abb2d42dc0198cf6c80e8"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 89c9e5e2)
  ["inline:section-attic", "bde7b22cfde98b8ebda1fed30a6363a41bf072e59d2042951df2c004f811b9ec"],
  // RM9.305: ridge broken at text, ends at the inner wall face (was 7db56388)
  ["inline:low-attic", "432c506be102f27285629b5fa1db452c3902e5442fae876d91f31a899f07e006"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face (was f0da9476)
  ["inline:stairs-attic", "9dda5a86c5463df15f874868ecea7cf77d95864528b90431697baf92e79669a0"],
];

/** `[plan, digest of that surface less the attic page's ridge strokes]`, retaining the lower page's ridge. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const WITHOUT_RIDGES: [string, string][] = [
  // RM9.305: ridge broken at text, ends at the inner wall face on the lower page (was c511c50d)
  ["inline:gable-attic", "a176406331e34741915ca2dc45a87578c39103454a33be322f5425ef60b1e86c"],
  // RM9.305: ridge broken at text, ends at the inner wall face on the lower page (was 9c3dd931)
  ["inline:wing-attic", "2f35374a3ded8cd73b05840c7b851553acba91d2b6cc2b782f4db46c0dc5c542"],
  // RM9.305: ridge broken at text, ends at the inner wall face on the lower page (was 9b0231e5)
  ["inline:section-attic", "43d2acb9dcc5301bcb89f45678711855aea4ede3ad82c0e29aa624dc6ff6e965"],
  // RM9.305: ridge broken at text, ends at the inner wall face on the lower page (was bb354cd2)
  ["inline:low-attic", "012e31fdf4d7374bb0ccc2d8110069b9eb0d1f417dc13132464e4f0c3bfc5779"],
  // RM9.305: ridge broken at text and stairs, ends at the inner wall face on the lower page (was af0af36d)
  ["inline:stairs-attic", "49971b8181996b6dcc47b4e8e9b573f2011f1393858270481c7a91689dbb01a1"],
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
    "%s: less the attic's ridge, retaining the lower page; the attic writes no roof and draws one split ridge",
    (name, digest) => {
      const src = PLANS.get(name)!;
      expect(withoutRidgesDigest(API, src, ATTIC)).toBe(digest);
      const attic = resolvePlan(src).levels.find((l) => l.level === ATTIC)!;
      expect(attic.ir.elements.filter((e) => e.kind === "roof")).toEqual([]);
      const page = compile(src, { noCache: true, overlays: ["headroom", "woflv"] }).pages!;
      const strokes = page.find((p) => p.level === ATTIC)!.scene.nodes.filter(isRidge);
      expect(strokes).toHaveLength(2);
      const [left, right] = strokes.map((n) => n.prim);
      if (left?.t !== "line" || right?.t !== "line") throw new Error("missing attic ridge");
      expect([left.a.y, left.b.y, right.a.y]).toEqual([right.b.y, right.b.y, right.b.y]);
      expect(left.a.x).toBeLessThan(left.b.x);
      expect(left.b.x).toBeLessThan(right.a.x);
      expect(right.a.x).toBeLessThan(right.b.x);
    },
  );
});
