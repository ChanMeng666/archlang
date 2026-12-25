/**
 * Winders on a block stair: the byte-identity law.
 *
 * A block stair that writes no `winders` resolves, draws, describes and lints exactly as before the
 * clause existed. The clause runs through the paths every block stair takes: the landing records
 * (resolve, `place` frames, `describe()`), the glyph's landing loop, `drawCost` and the goings
 * `W_STAIR_TOO_STEEP` and `clearances` take off the flights. `block-stair-byte-identity` excludes
 * block stairs by name, so it pins none of this; these rows do.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`), **measured against `src/` at `5593484d`** (`main`
 * before the clause), that tree extracted by `git archive`, handed to this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and to these very rows (`test/helpers/block-stair-winders-law.ts`), never a
 * rebuilt working tree. The rows: `examples/turning-stair.arch`; every `BLOCK_STAIRS` fixture,
 * `dir up` and `dir down`, without and with `height 2750`; and the quarter-turn drawn in a
 * `component` and placed once `mirror x` and once `rotate 90`. None writes `winders`; none moved.
 *
 * The sweep was proved able to fail before it was trusted, on the measured tree: with
 * `stairTooSteep` planted to take no going off for a landing, the three height-authored
 * quarter-turn rows went red (the others pass the steepness check either way); with the landing
 * outline planted out of the glyph, all 23 did.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { winderLawRows } from "./helpers/block-stair-winders-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `5593484d` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a). net room stamps and basis note (was 547f1250); SR7.38 (was 4278a96b; thickness figure outside its unchained wall); RM1.3a, see ./byte-identity-baseline.ts; RM1.2a, see ./byte-identity-baseline.ts; RM9.2, see ./byte-identity-baseline.ts; CV14: example source edited (stairwell void added) (was 4d2fb9dc)
  ["4f6a20821e86f3e3bedacbe9b9fbe7f39558b65eefb0261cda02686d6053bcc0", "quarter-turn dir up, no height"], // net room stamps and basis note (was 575e7d3d)
  ["7804bbd0645fc480c058ae3d70400508bf5e41ec6042d4a18f559c35900dd478", "quarter-turn dir up, height 2750"], // RM9.551: lint hints name a change that was tried (was 1f5f72af). net room stamps and basis note (was f03bc7c4); RM1.2a review, see ./byte-identity-baseline.ts
  ["1cba089c386a9153e429564de8c95f77f02a1698f2336c639b4c658a651e0a0a", "quarter-turn dir down, no height"], // net room stamps and basis note (was 2955a883)
  ["aa04d00a9fd0eaa80fc08cb31d13411573d3ceb5a6b507ce0b6020cd30637951", "quarter-turn dir down, height 2750"], // net room stamps and basis note (was 10682e3d)
  ["b3de75e7f82a528fd8195a5cd336ecf07a51924948178a0de111cc003eb79fb8", "half-turn dir up, no height"], // net room stamps and basis note (was 78b29bb5)
  ["04ddced6120a4ae2bb968e547da04d5fc3b0d4ec5234e43a8c8eab9d9d5c1c7c", "half-turn dir up, height 2750"], // net room stamps and basis note (was 500c423c)
  ["e23f007a18236d49fe413c4416102611bfd17d23de1cdb520d8ef4d15f65afd0", "half-turn dir down, no height"], // net room stamps and basis note (was 3b55d301)
  ["a3629e948dfac42e1c4a5599f36b491215f1a0677b1a9339aba43343cac6a7c0", "half-turn dir down, height 2750"], // net room stamps and basis note (was 38671a09)
  ["269840f086a5eb53d6d8438f17543e221495f3ca9d0a8d90199ba8d505c2b599", "in-line dir up, no height"], // net room stamps and basis note (was 1d3110b5)
  ["ec364a76c3da11307e61110848413dbe5e12b0bc7d4eb49cc7c841f1717c0cf7", "in-line dir up, height 2750"], // net room stamps and basis note (was 1f51031d); RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts
  ["fa1a4844e0efcca673055ec5cb910d57c6a39c96395b226220facdac4684e2e0", "in-line dir down, no height"], // net room stamps and basis note (was 5b375dcd)
  ["c1923c3dc9b912c1a78bd1060c036fb1ffbacdea7aa94d437e2816c33637be02", "in-line dir down, height 2750"], // net room stamps and basis note (was 412ca32d)
  ["2efade350eaad7da85d5bc501ca50ccba4caa5857164205a4f5a3031006f0c1d", "short-axis dir up, no height"], // net room stamps and basis note (was 713c5c9e)
  ["bf85a39a7bade24d15d8c466638839173207abbb0acff0d06f73c494cc6b10ff", "short-axis dir up, height 2750"], // net room stamps and basis note (was 8c319638); RM1.2a, see ./byte-identity-baseline.ts; RM1.2a review, see ./byte-identity-baseline.ts
  ["262ea9521de5727cc4302e4d3fa3505a758c48d1617788d1cd94b882f59c3e30", "short-axis dir down, no height"], // net room stamps and basis note (was 37b618a7)
  ["b8e592db2050b759fd1657cea349ca628cff7f79811ade93cb75f453c3f8873c", "short-axis dir down, height 2750"], // net room stamps and basis note (was 5c125fe8)
  ["ef7c0fcf491ceabb69b41ad2fea5027573150e4f9980be0694aca8247e58991f", "three flights dir up, no height"], // net room stamps and basis note (was c92beffa)
  ["421b84e078db4a951771368ffea3bbce17f4bc8c1ea2dd84a8803e60d4d36db6", "three flights dir up, height 2750"], // net room stamps and basis note (was 2901fe8d)
  ["44a21d1c62b5769349d6ef95ebd3ad2dd7912659b5d7ab3ce8dd61ed5271779a", "three flights dir down, no height"], // net room stamps and basis note (was 2a7fcb99)
  ["196917bba259161504098a1eedf8dc7e284fff542ac8c99f14ef57b0beb572a0", "three flights dir down, height 2750"], // net room stamps and basis note (was 3bf15d0d)
  ["4f92e648aeea334f63149f5993eff1994007622d41950ce522b5a9f788d28178", "quarter-turn placed mirror x"], // net room stamps and basis note (was 0010b137); RM1.2a review, see ./byte-identity-baseline.ts
  ["482f039b14e9bc27c3c3f8951be25afb9b5f87235966cef7053a30e6b601801f", "quarter-turn placed rotate 90"], // RM1.5b: a printed negative half rounds away from zero (was ff0334b3). net room stamps and basis note (was 098ea766); RM1.2a review, see ./byte-identity-baseline.ts
];

const ROWS = new Map(winderLawRows(ROOT));

suite("winders — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the clause existed",
    (name, digest) => {
      const src = ROWS.get(name)!;
      expect(/\bwinders\b/.test(src)).toBe(false);
      expect(src).toMatch(/stair[^\n]*\{/);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});
