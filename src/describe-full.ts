/**
 * `describe()`, the public entry point: the summary `describe.ts` assembles, with the readers of the
 * opt-in `symmetry`, `depends`, `clearances`, `stairs`, `headroom`, `woflv` and `walls` facts and of the net floor
 * rings handed in. `index.ts`
 * exports this one, and every core module that calls `describe()` imports it from here.
 * `describe.ts` itself must not import the readers, since the playground's first use reaches it
 * (`src/describe-path.ts`) and esbuild splits shared code by the files each build entry reaches: the
 * playground's `describe` chunk then carries none of them.
 */
import { dependsFacts, indexStatements, onDependsBudget } from "./analyze/depends.js";
import { headroomCaps, headroomFacts, measureHeadroom } from "./analyze/headroom.js";
import { keepFacts } from "./analyze/keep-facts.js";
import { stairUnderRoofFacts } from "./analyze/stair-headroom.js";
import { symmetryFacts } from "./analyze/symmetry.js";
import { woflvFacts } from "./analyze/woflv.js";
import { type DescribeOptions, describeSource, type FactReaders } from "./describe.js";
import { quantityFactsWithRings } from "./describe/net-floor.js";
import type { SceneSummary } from "./describe/types.js";
import { wallFacts } from "./describe/walls.js";
import { clearanceFacts } from "./lint/clearance-facts.js";
import { shaftNeighbours } from "./lint/shaft-neighbours.js";
import { stairStepFacts } from "./lint/stair-step-facts.js";

const READERS: FactReaders = {
  symmetry: symmetryFacts,
  depends: { index: indexStatements, storey: dependsFacts, onBudget: onDependsBudget, keeps: keepFacts },
  clearances: clearanceFacts,
  stairSteps: stairStepFacts,
  stops: shaftNeighbours,
  measure: (storeys) => measureHeadroom(storeys, headroomCaps(storeys)),
  headroom: headroomFacts,
  woflv: woflvFacts,
  stairs: stairUnderRoofFacts,
  walls: wallFacts,
};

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
  const readers = level === undefined ? READERS : { ...READERS, onlyLevel: level };
  return describeSource(source, opts, readers, opts.netFloorRings ? quantityFactsWithRings : undefined);
}
