/**
 * `flight … risers <n>` (card RM9.501, #2262): the byte-identity law. A stair that writes no `risers`
 * renders, describes, lints and diagnoses exactly as before the clause existed.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()` and `lint()`,
 * plus `compile().diagnostics`), measured against `src/` at `9284d222` (`main` without the clause), that
 * tree extracted by `git archive` and handed this suite's own digest body and these very rows
 * (`test/helpers/stair-risers-law.ts`). The plain block stairs and every example are pinned at that same
 * tree by `block-stair-winders-byte-identity` and `byte-identity-baseline`, which did not move.
 *
 * The second half needs no baseline: writing the count a flight already draws changes nothing but the
 * source, so every reader takes the written count where it took the drawn one.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, treadCount } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { STAIR_RISER_ROWS } from "./helpers/stair-risers-law.js";
import { BLOCK_STAIRS, planOf } from "./tables/block-stair-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

const BASELINE: [digest: string, row: string][] = [
  ["39f255c2f893c50f325f1bf5a9317212bb285f6ce68275850d5aef309c20bdc3", "a shaft"],
  ["dfbebf858e05534b3e9ce9caaa809428bc16dfe390749e5d44fa4fb0369a482d", "a shaft, too few risers: the hint"],
  ["ef95fd69728e61d669fcecd4a5dc55c5fd7727897e5bd8af9b74d187163e3e80", "a shaft, too steep: the hint"],
  ["15f644660dcefa76a2bedf099b89037cd642ef8777aa8a4333b1c490c76073a5", "winders between the flights"],
  ["1bb46139363f95a38feb9910b7ce474127a374f927e20712e1bd1a48f17b0447", "winders at the end"],
  // RM8.8d: the door stands 50 mm off its wall's line and now cuts the wall right through (was f3d3f933; with the cut back at the opening's own point it returns).
  ["00bb364ebdda71ab0dad7e456095481cc21366352675b7c1d32a8f2663fb4d08", "a door on the landing"], // RM9.520: a door written 50 mm off its wall is drawn in it (was 62e35c75)
  ["078fde7a406cb7e48405749708fccc94a6a578e3c0552ec882d40c4a146e9b4e", "furniture and a door under the flights"],
  ["ec418e55367846e3b5181830e2eb157dc72a722d32106d302d577848dc0c3ac5", "`risers` as a name"],
];

suite("`flight … risers` — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, row]) => row)).toEqual(Object.keys(STAIR_RISER_ROWS));
  });

  it.each(BASELINE)(
    "%s %s",
    (digest, row) => {
      const src = STAIR_RISER_ROWS[row]!;
      expect(/\bflight at[^\n]*\srisers\s+\d/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});

suite("writing the count a flight already draws", () => {
  it.each(BLOCK_STAIRS.flatMap((s) => (["up", "down"] as const).map((dir) => [s.name, dir, s] as const)))(
    "%s dir %s draws and describes the same",
    (_name, dir, s) => {
      const bare = planOf(s, dir, "  height 2750\n");
      let i = 0;
      const written = bare.replace(/(flight at \([^)]*\) size \d+x\d+)/g, (line) => {
        const [, , w, h] = s.pieces[i * 2]!;
        const tail = s.tails[i++]!;
        return `${line} risers ${treadCount(tail === "top" || tail === "bottom" ? h : w) + 1}`;
      });
      expect(i).toBe(s.tails.length);
      expect(written).not.toBe(bare);
      expect(compile(written).svg).toBe(compile(bare).svg);
      const facts = (src: string) => describePlan(src, { facts: ["stairs", "clearances", "symmetry"] });
      expect(facts(written)).toEqual(facts(bare));
      expect(lint(written).map((d) => d.code)).toEqual(lint(bare).map((d) => d.code));
    },
    30_000,
  );
});
