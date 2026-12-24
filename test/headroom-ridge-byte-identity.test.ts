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
  ["inline:gable-attic", "febf7909045a4a26acb56c2e2a005b2e0afbe08d4c0c023dce7c26e44d65a40d"],
  // RM9.314 (owner ruling RM-D343): the hall's floor under the wing's lining goes to the 2 m band (11.93 to 7.21 m² under it), the 2.00 m line turns at the wing, the wing's ridge ends at its valleys (was 3a0657aa)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was d2b527f8)
  // RM9.485 (decision on #2299): the wing's ridge is drawn on the attic page too; less the ridges, nothing moves (was ecb7230f)
  ["inline:wing-attic", "0c9e69ece64edb2c78eb74cd304cd3a881e65faab03c0769a8639906d31a6617"],
  ["inline:section-attic", "89c9e5e282c6452c13723b3d31ff452ff9162334e40b18a486a76a9f9e0233ec"],
  ["inline:low-attic", "7db56388b0a6cc392b03ec6e398bc55a581c6a6f17fa475b1e21c013bd7b63bf"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was f0da9476)
  ["inline:stairs-attic", "206c4213d6f724a2a6e8716d6130ca6b1b197635778042cde3042d4c0ad9bb2c"],
];

/** `[plan, digest of that surface less the attic page's ridge strokes]`, measured on the tree before the ridge was carried. */
// biome-ignore format: a row stays alone on its line, the one shape the secret scan reads as a digest row.
const WITHOUT_RIDGES: [string, string][] = [
  ["inline:gable-attic", "c511c50dc302a6d2264d4d54ee8eac2b1a9d4767809faff38508db55ac3c2a10"],
  // RM9.314: the lower storey's page and facts, as above; the attic's own do not move (was 9c3dd931)
  // RM9.475 (owner decision on #2270): the attic reads the wing's roof too, so 0.44 m² of it goes to the 1 m band (19.97 to 20.42 m²) and its 1 m line turns at the wing; nothing else moves (was 3b732252)
  ["inline:wing-attic", "b4bfea641fecf131c3667a6dc5ea3a09147b5987e72c77f6073eed9252996261"],
  ["inline:section-attic", "9b0231e5a4777bd4d0358f2864f52f0d1421458f960cd15f225ea5f9ef7d184a"],
  ["inline:low-attic", "bb354cd2f5174242c609b58b2dab3cf26ecf4d297a5e10822b51663071e49a50"],
  // RM9.200 wide rule: each room with no lining on a storey with no measured headroom is named (was af0af36d)
  ["inline:stairs-attic", "14167322ae79ac80d8f33957129ce57dab0abaf1896e8e93bd16498bc9e24a6b"],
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
      expect(withoutRidgesDigest(API, src, ATTIC)).toBe(digest);
      const attic = resolvePlan(src).levels.find((l) => l.level === ATTIC)!;
      expect(attic.ir.elements.filter((e) => e.kind === "roof")).toEqual([]);
      const page = compile(src, { noCache: true, overlays: ["headroom", "woflv"] }).pages!;
      expect(page.find((p) => p.level === ATTIC)!.scene.nodes.filter(isRidge)).toHaveLength(
        // The main roof's, and the wing's that runs into it (RM9.485, decision on #2299).
        name === "inline:wing-attic" ? 2 : 1,
      );
    },
  );
});
