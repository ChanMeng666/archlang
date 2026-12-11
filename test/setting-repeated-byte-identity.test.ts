/**
 * `W_SETTING_REPEATED` (card BW20, ruling RM-D145): the byte-identity law.
 *
 * No plan of `examples/`, `examples/showcase/`, `test/fixtures/` or `test/stair-facts-fixtures/`
 * writes a setting twice (swept with the parser over every tracked `.arch`, every docs `arch` fence
 * and every multi-line string literal under `test/`, `src/`, `scripts/`, `eval/`, `packages/`: the
 * only plans that do are this card's own tests and the catalogue example, and
 * `test/datum-ground.test.ts`'s "the last `datum` written wins", which reads the heights only), so
 * the warning moves nothing they report. Those plans are pinned, `compile().diagnostics` included, by
 * `test/site-street-optional-byte-identity.test.ts` (89 rows), which this change leaves green.
 *
 * This file pins the edges the warning forks from: {@link SETTING_REPEATED_INLINE_ROWS}, a plan that
 * writes every single-value setting once and every repeatable one (lists, flags, keyed maps) twice,
 * and a storey plan with `datum level`, `theme from` and `title hidden`. The digest is the whole
 * agent-facing payload ({@link allStoreysDigestWithDiagnostics}), **measured against `src/` at
 * `ade29bac`** (the BW19 head this branch is stacked on), extracted by `git archive` and handed this
 * suite's own digest body and rows. Both compile with no diagnostic there and here.
 *
 * Proved able to fail: with the warning planted to fire on every first write too, both rows here and
 * all 89 rows of the BW19 law went red (every plan writes `units mm`).
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { SETTING_REPEATED_INLINE_ROWS } from "./tables/setting-repeated-plans.js";

const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `ade29bac` (see the header). */
const BASELINE: [string, string][] = [
  ["inline:every-setting-once", "70496488c3153bd5982e9be5770077e4b146b760676c63302e9bf01cea4ec705"],
  ["inline:datum-and-theme-from-once", "ffd6838397e46cf3c96b41cb00a4fc55f9d3839b9f962646bb3e41b219b5e799"],
];

suite("`W_SETTING_REPEATED` — the byte-identity law", () => {
  it.each(BASELINE)("%s: the payload is the one measured before the warning", (row, digest) => {
    const src = SETTING_REPEATED_INLINE_ROWS.find((r) => r.name === row)!.src;
    expect(compile(src, { noCache: true }).diagnostics).toEqual([]);
    expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
  });

  it("every inline row has a digest", () => {
    const rows = new Set(BASELINE.map(([row]) => row));
    expect(SETTING_REPEATED_INLINE_ROWS.map((r) => r.name).filter((row) => !rows.has(row))).toEqual([]);
  });
});
