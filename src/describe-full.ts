/**
 * `describe()`, the public entry point: the summary `describe.ts` assembles, with the readers of the
 * opt-in `symmetry`, `syntax`, `depends`, `clearances`, `quantities`, `stairs`, `headroom`, `woflv`, `walls`, `provenance` and `egress` facts and of the net floor
 * rings handed in. `index.ts`
 * exports this one, and every core module that calls `describe()` imports it from here.
 * `describe.ts` itself must not import the readers, since the playground's first use reaches it
 * (`src/describe-path.ts`) and esbuild splits shared code by the files each build entry reaches: the
 * playground's `describe` chunk then carries none of them.
 */
import { type DescribeOptions, describeSource } from "./describe.js";
import { quantityFactsWithRings } from "./describe/net-floor.js";
import { optInFacts } from "./describe/opt-in-facts.js";
import { siteKeepReader } from "./keep-site.js";
import type { SceneSummary } from "./describe/types.js";
import { WALL_ADVICE } from "./wall-advice.js";

/**
 * Produce a {@link SceneSummary} for ArchLang `source`. Never throws on a
 * user-source problem: on fatal errors it returns `{ ok: false, …empty…,
 * diagnostics }`; otherwise `{ ok: true, … }` with the full summary.
 *
 * @example
 * const s = describe(`plan "X" { room at (0,0) size 4000x3000 label "R" }`);
 * s.totals.floor_area_m2; // 12
 */
export function describe(source: string, opts: DescribeOptions = {}): SceneSummary {
  return describeForLevel(source, opts);
}

/** @internal The CLI still needs building totals and diagnostics before applying describeLevel. */
export function describeForLevel(source: string, opts: DescribeOptions, level?: number): SceneSummary {
  return describeSource(
    source,
    opts,
    optInFacts(opts.netFloorRings ? { quantities: quantityFactsWithRings } : {}, level),
    siteKeepReader,
    WALL_ADVICE,
  );
}
