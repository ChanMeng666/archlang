/**
 * The fast-check run policy, registered for every test file by `vitest.config.ts` `setupFiles`.
 *
 * `FC_SCALE` multiplies the number of runs of every property: unset is 1 (a PR run, the counts
 * the call sites pin), `0.25` is the local quick check (`scripts/check-quick.mjs`), `10` is the
 * nightly deep pass (`.github/workflows/nightly.yml`, job `fuzz-deep`). A count is the budget,
 * never a time (AGENTS.md).
 *
 * A call site that pins a count writes `numRuns: runs(300)`; a call with no `numRuns` gets the
 * fast-check default (100) scaled by the same factor, through `configureGlobal`. Seeds are not
 * touched here: a NON-VACUITY ("at least one") property must carry its own `seed:`
 * (`test/fast-check-policy.test.ts`); a universal law may stay unseeded, and fast-check prints the
 * seed and path of a counterexample, which then becomes a pinned regression case.
 */
import fc from "fast-check";
// The other per-file setup, loaded through this entry: `setupFiles` stays one file, as
// `test/digest-preview.test.ts` pins it (header of the imported file).
import "./yield-between-tests.js";

const parsed = Number(process.env.FC_SCALE ?? 1);
/** The scale factor; a missing, non-numeric or non-positive `FC_SCALE` is 1. */
export const FC_SCALE = Number.isFinite(parsed) && parsed > 0 ? parsed : 1;

/** `n` runs at the current scale, never fewer than 1. */
export const runs = (n: number): number => Math.max(1, Math.round(n * FC_SCALE));

/** Keep the runner's own default (including coverage) unless the property draws extra cases. */
export function fuzzOptions(baseMs?: number, scale = FC_SCALE) {
  if (baseMs === undefined && scale <= 1) return {};
  return { timeout: Math.min(120_000, Math.round((baseMs ?? 5_000) * Math.max(1, scale))) };
}

/** One test's share of a property's runs: how many, which share, and what to add to the test's name. */
export interface FuzzPart {
  runs: number;
  index: number;
  label: string;
}

/**
 * The runs of a property shared out over several tests in the deep pass, each under its own limit: at scale 10 one
 * test reached the 120 s no test may pass without the owner's word (`docs/testing.md`, card TR62). A share is at most
 * 2.5 times the pinned count, and the shares add up to `runs(n)`: no case is dropped. One share, with no label, at
 * scale 2.5 and below. A seeded property adds `index` to its seed, or every share would draw the same cases.
 */
export function fuzzParts(n: number, scale = FC_SCALE): FuzzPart[] {
  const total = Math.max(1, Math.round(n * scale));
  const count = Math.max(1, Math.min(total, Math.ceil(scale / 2.5)));
  return Array.from({ length: count }, (_, index) => ({
    runs: Math.floor(total / count) + (index < total % count ? 1 : 0),
    index,
    label: count > 1 ? ` — part ${index + 1} of ${count}` : "",
  }));
}

/**
 * A non-vacuity floor that counts what the runs produced ("at least 40 of 50 plans had faces")
 * follows the run count down: `floorAt(40)` is 40 at scale 1 and above (a PR, nightly), and below
 * 1 it is scaled by the run count and halved again (a shorter seeded prefix draws a different mix, not
 * just fewer of the same). It never scales up: the floor is a minimum, not a target.
 */
export const floorAt = (n: number): number => (FC_SCALE >= 1 ? n : Math.floor((n * FC_SCALE) / 2));

fc.configureGlobal({ numRuns: runs(100) });
