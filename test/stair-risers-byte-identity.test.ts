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
  ["619d3e2c713a63a4ebe6955211d1688d7efae5aa1dcd9ef0987e54f3ca783d12", "a shaft"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 39f255c2).
  ["374a8278981059b83cdd8fd040a68f8deaeffb89a4a4716e8aa0b6dcc2c0c2aa", "a shaft, too few risers: the hint"], // RM9.528: what lights a room, stair arrivals and slides that fit (was dfbebf85).
  ["71f7c8dd94064111efa1ab6f68ed7c42b9fb947103650977c856541a1dc0831c", "a shaft, too steep: the hint"], // RM9.528: what lights a room, stair arrivals and slides that fit (was ef95fd69).
  ["ed91550f13f40de3c6edb90d7499f59621ec1350c1fc10a47c05bbc17df25e12", "winders between the flights"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 15f64466).
  ["9a00e58de716108a937222572f8d929e851092369421f8832bddc14837820a43", "winders at the end"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 1bb46139).
  // RM8.8d: the door stands 50 mm off its wall's line and now cuts the wall right through (was f3d3f933; with the cut back at the opening's own point it returns).
  ["18bfaa63c4cdccd06953a46987c8698e9d4ca7f09e45fbb013f8cdd2207d8d27", "a door on the landing"], // RM9.510: a free wall end stops on its last point (was 13db6337). RM9.528: what lights a room, stair arrivals and slides that fit (was 00bb364e). RM9.520: a door written 50 mm off its wall is drawn in it (was 62e35c75)
  ["3e505be830b8045fc8004c270b11fb873fdb5bd45807c7580f893adb8cc5df66", "furniture and a door under the flights"], // RM9.528: what lights a room, stair arrivals and slides that fit (was 078fde7a).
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
