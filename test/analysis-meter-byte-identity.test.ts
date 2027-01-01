/**
 * Room adjacency and `W_BOUNDARY_NO_WALL` under the step meter: `describe()`, `lint()`, every
 * page's SVG and the compile diagnostics are byte-identical over the corpus, a storey's adjacency
 * that runs out of steps says so per room (`adjacent_omitted: "budget"`), a storey's boundary
 * pairs that run out keep the warnings found and say so in the coverage report, and `reroll()`
 * charges each proof what that analysis spent.
 *
 * The rows were taken with this file's own digest (`test/helpers/analysis-meter-law.ts`) over
 * `main`'s `src/` at ba2bb2242, before adjacency was metered (unpacked with `git archive`); the
 * same digest over the metered `src/` gave all 155 rows back unchanged. With the edge-pair rate
 * planted 1,000 times too costly, `circles-20` and `circles-60` moved (their later rooms lost
 * their lists), so the law sees a meter that cuts. Charging the sort of each room's candidates
 * and the rectangle pairs' overhead (review of #1638) left all 155 rows unchanged too. Metering
 * `W_BOUNDARY_NO_WALL` left them unchanged again, with three rows of overlapping rectangles
 * (`rows-*`) added, taken over the same `main` tree; with that rule's edge-pair charge planted
 * 1,000 times too costly, the three `rows-*` rows moved and no corpus row did. A red row is a
 * finding to explain, never a row to re-take.
 */

import { resolvePlan, resolveAll } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { buildLintContext } from "../src/lint/context.js";
import { boundaryNoWall, boundaryNoWallPairs } from "../src/lint/rules/enclosure.js";
import { LINT_RULES } from "../src/lint/rules/index.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { DEFAULT_TOL, type RoomBox, roomBox } from "../src/analyze.js";
import { roomsAdjacent } from "../src/analyze/room-kinds.js";
import type { RRoom } from "../src/ir.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { roomAdjacency } from "../src/describe.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import {
  compileForProof,
  MAX_REROLL_PROOF_STEPS,
  REROLL_STEPS_PER_ANALYSIS_STEP,
  REROLL_STEPS_PER_EVAL_STEP,
  REROLL_STEPS_PER_UNIT,
  rerollProofSteps,
  rerollWithin,
  resetRerollCache,
} from "../src/reroll.js";
import { evaluationSteps } from "../src/ir/side-table-reads.js";
import { link } from "../src/import.js";
import { parse as parseUnmemoised } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { NULL_WORLD, type World } from "../src/world.js";
import {
  analysisMeterDigest,
  analysisMeterLawFiles,
  analysisMeterSourceDigest,
  overlappingCircles,
  overlappingRows,
} from "./helpers/analysis-meter-law.js";
import { worldFor } from "./helpers/world.js";
import type { CompilerApi } from "./helpers/byte-identity-payload.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";
import { WHOLE } from "./corpus-digests/whole.js";

const PINNED: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/showcase/cafe-bakery.arch",
  "examples/showcase/city-apartment.arch",
  "examples/showcase/courtyard-home.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/first-room.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  "examples/showcase/kit-of-parts.arch",
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/lib/bathrooms.arch",
  "examples/showcase/lib/furniture-sets.arch",
  "examples/showcase/lib/kitchens.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/corner-window/corner-window.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/gaps/gaps.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/roof-planes/entry-canopy.arch",
  "test/fixtures/roof-planes/gable-room.arch",
  "test/fixtures/roof-planes/measured-living-room.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/section/marks.arch",
  "test/fixtures/shared-grid/shared-grid.arch",
  "test/fixtures/sheet-text/sheet-text.arch",
  "test/fixtures/slab-clear/levels.arch",
  "test/fixtures/slab-clear/single.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  "test/fixtures/wall-closure/annex-porch.arch",
  "test/fixtures/wall-closure/not-boundary-wall.arch",
  "test/fixtures/wall-closure/not-fence.arch",
  "test/fixtures/wall-closure/not-free-standing.arch",
  "test/fixtures/wall-closure/not-garden-wall.arch",
  "test/fixtures/wall-closure/not-parapet.arch",
  "test/fixtures/wall-closure/not-roof-terrace.arch",
  "test/fixtures/wall-closure/open-ring.arch",
  "test/fixtures/window-kinds/window-kinds.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
  "test/recovery-corpus/attached.arch",
  "test/recovery-corpus/clinic.arch",
  "test/recovery-corpus/materials.arch",
  "test/recovery-corpus/parametric.arch",
  "test/recovery-corpus/studio.arch",
  "test/recovery-corpus/terrace-row.arch",
  "test/recovery-corpus/themed.arch",
  "test/recovery-corpus/two-storey.arch",
  "eval/goldens/accessible-bath.arch",
  "eval/goldens/accessible-flat.arch",
  "eval/goldens/against-wall-bath.arch",
  "eval/goldens/anchor-furniture.arch",
  "eval/goldens/attach-openings.arch",
  "eval/goldens/bungalow.arch",
  "eval/goldens/compact-studio.arch",
  "eval/goldens/core-and-shell.arch",
  "eval/goldens/dims-auto-cottage.arch",
  "eval/goldens/galley-kitchen.arch",
  "eval/goldens/l-shaped-flat.arch",
  "eval/goldens/office.arch",
  "eval/goldens/open-plan-loft.arch",
  "eval/goldens/reception-suite.arch",
  "eval/goldens/relational-studio.arch",
  "eval/goldens/scripting-units.arch",
  "eval/goldens/sized-bedrooms.arch",
  "eval/goldens/sized-kitchen-flat.arch",
  "eval/goldens/sized-office-mix.arch",
  "eval/goldens/sized-wet-room.arch",
  "eval/goldens/strip-attach-clean.arch",
  "eval/goldens/strip-corridor.arch",
  "eval/goldens/three-bed-2bath.arch",
  "eval/goldens/two-bath-flat.arch",
  "eval/goldens/two-bed-hall.arch",
  "eval/faults/blocked-doorway.arch",
  "eval/faults/combined.arch",
  "eval/faults/furniture-through-wall.arch",
  "eval/faults/off-wall-door.arch",
  "eval/faults/off-wall-opening.arch",
  "eval/faults/off-wall-window.arch",
  "eval/fidelity-plans/capped-wet-room.laundered.arch",
  "eval/fidelity-plans/four-bed-cap.laundered.arch",
  "eval/fidelity-plans/min-bedroom-flat.faithful.arch",
  "eval/fidelity-plans/min-bedroom-flat.laundered.arch",
  "eval/fidelity-plans/over-programmed-flat.laundered.arch",
  "eval/fidelity-plans/two-bed-min-area.faithful.arch",
  "eval/fidelity-plans/two-bed-min-area.laundered.arch",
  "eval/fidelity-plans/wide-doorways.faithful.arch",
  "eval/fidelity-plans/wide-doorways.laundered.arch",
  // RM1.5b: a printed negative half rounds away from zero (was e953a789)
  ["circles-2", "22eb114953def796ef185a43abeccad84b975a2aefea895b1b28fb92845dce41"],
  // RM1.5b: a printed negative half rounds away from zero (was 4adea4f5)
  ["circles-20", "9421ae0cabfddf3228952b18a4dd902b6cb572fc222547d15d8d5e868cd98423"],
  // RM1.5b: a printed negative half rounds away from zero (was d4ee4cd4)
  // RM9.831 counts shared boundary runs within tolerance instead of parallel circle chords (was d5ce1ac5).
  ["circles-60", "12e73dc0f5cc31c7193cd42a2dd9c022a78c8bc6ae0dc3ab92a0a9c817d572d7"],
  // RM1.5b: a printed negative half rounds away from zero (was 351b4b3e)
  ["rows-10", "bf13d12a55826552b49ab346d256b5b0cdf99ab6e9a055dfec00aeaef02439d5"],
  // RM1.5b: a printed negative half rounds away from zero (was ba309372)
  ["rows-60", "a8e5e7ef8e8c7f6a3c80ed3f03b24b7fbb89753543627ca46f48fa98eda973ed"],
  // RM1.5b: a printed negative half rounds away from zero (was 981b3e87)
  ["rows-150", "f08e62e6c34c30c1e7baac6c410e27b1bdf837cf7dc6bcc5e9db719910a4d627"],
]);

/** The steps `W_BOUNDARY_NO_WALL` alone notes over every storey of `src`, as `lint()` runs it. */
const enclosureSteps = (src: string, world: World = NULL_WORLD): number => {
  const { ir, levels } = resolvePlan(src, { world });
  if (!ir) return 0;
  return lintStoreys(ir, levels, DEFAULT_RULESET.tolMm).reduce(
    (n, s) =>
      n +
      countAnalysisSteps(() => boundaryNoWall.check(buildLintContext(s.ir, DEFAULT_RULESET, LINT_RULES, s.building)))
        .steps,
    0,
  );
};

describe("analysis-meter byte-identity law (room adjacency metered)", () => {
  it("every corpus plan, and overlapping circles under the budget, is unchanged", async () => {
    await settleWorkerRpc();
    let costliest = 0;
    let lintCostliest = 0;
    const omitted: string[] = [];
    const api: CompilerApi = {
      compile,
      lint: ((src: string, opts?: Parameters<typeof lint>[1]) => {
        const { value, steps } = countAnalysisSteps(() => lint(src, opts));
        lintCostliest = Math.max(lintCostliest, steps);
        return value;
      }) as typeof lint,
      describe: ((src: string, opts?: Parameters<typeof describePlan>[1]) => {
        const { value, steps } = countAnalysisSteps(() => describePlan(src, opts));
        costliest = Math.max(costliest, steps);
        if (value.rooms.some((r) => r.adjacent_omitted)) omitted.push(value.plan);
        return value;
      }) as typeof describePlan,
    };
    const files = analysisMeterLawFiles();
    const rows: [string, string][] = [];
    // The whole corpus is 53 s under coverage: a turn of the event loop between plans.
    for (const f of files) {
      await yieldToEventLoop();
      rows.push([f, analysisMeterDigest(api, f)]);
    }
    const corpusCostliest = costliest;
    const corpusLintCostliest = lintCostliest;
    for (const n of [2, 20, 60]) {
      await yieldToEventLoop();
      rows.push([`circles-${n}`, analysisMeterSourceDigest(api, overlappingCircles(n))]);
    }
    for (const n of [10, 60, 150]) {
      await yieldToEventLoop();
      rows.push([`rows-${n}`, analysisMeterSourceDigest(api, overlappingRows(n))]);
    }
    expect(rows).toEqual(PINNED);
    expect(omitted).toEqual([]);
    // The margin: the costliest corpus plan (`showcase/library-pavilion.arch`) spent 5,310 steps
    // on adjacency, every storey together, when measured; each storey's meter holds 5,000,000.
    expect(corpusCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `circles-60` spends 2,040,120: under the budget, every room listed.
    expect(costliest).toBeLessThan(MAX_EVAL_STEPS);
    // What a corpus plan's `lint()` notes: its `W_BOUNDARY_NO_WALL` steps and its own drawing's room-label
    // relocation (card RM9.152). `test/fixtures/star30.arch` notes the most, 42,134 when measured.
    expect(corpusLintCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `W_BOUNDARY_NO_WALL` alone: the costliest, `showcase/library-pavilion.arch`, spent 8,667.
    let enclosureCostliest = 0;
    for (const f of files) {
      await yieldToEventLoop();
      enclosureCostliest = Math.max(enclosureCostliest, enclosureSteps(readFileSync(f, "utf8"), worldFor(dirname(f))));
    }
    expect(enclosureCostliest).toBeGreaterThan(0);
    expect(enclosureCostliest).toBeLessThan(MAX_EVAL_STEPS / 100);
    // `rows-150` (300 rooms, 22,500 warnings) spends 2,517,523: under the budget, every pair judged
    // (2,760,097 with its drawing's relocation, card RM9.152).
    expect(lintCostliest).toBeLessThan(MAX_EVAL_STEPS);
  }, 120_000);
});

describe("a storey's adjacency past its step budget", () => {
  const src = overlappingCircles(300);

  it("measures rooms in element order, then omits the rest, the same every time", () => {
    const { value, steps } = countAnalysisSteps(() => describePlan(src));
    expect(value.ok).toBe(true);
    const first = value.rooms.findIndex((r) => r.adjacent_omitted);
    // Measured: 29 of the 300 rooms have their lists (a round room's charge here is about 172,000 steps).
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(300);
    for (const r of value.rooms.slice(first)) expect(r).toMatchObject({ adjacent: [], adjacent_omitted: "budget" });
    for (const r of value.rooms.slice(0, first)) expect(r.adjacent_omitted).toBeUndefined();
    // The charge that crossed the limit paid for work that never ran: the count stops at the limit.
    expect(steps).toBe(MAX_EVAL_STEPS);
    expect(JSON.stringify(describePlan(src))).toBe(JSON.stringify(value));
  }, 120_000);

  it("the rooms it did reach have the lists the unmetered definition gives", () => {
    const summary = describePlan(src);
    const reached = summary.rooms.filter((r) => !r.adjacent_omitted).length;
    const ir = resolvePlan(src).ir!;
    const roomEls = ir.elements.filter((e): e is RRoom => e.kind === "room");
    const rects = new Map<string, RoomBox>(roomEls.map((r) => [r.id, roomBox(r)]));
    // The definition (every ordered pair), for the rooms reached only: the whole storey is 10 s.
    const definition = roomEls
      .slice(0, reached)
      .map((r) =>
        roomEls
          .filter((o) => o.id !== r.id && roomsAdjacent(rects.get(r.id)!, rects.get(o.id)!, DEFAULT_TOL))
          .map((o) => o.id),
      );
    expect(summary.rooms.slice(0, reached).map((r) => r.adjacent)).toEqual(definition);
    // Outside a meter `roomAdjacency` counts nothing: a small storey is listed whole.
    const few = roomEls.slice(0, 5);
    expect(roomAdjacency(few, rects, DEFAULT_TOL)).toHaveLength(5);
  }, 120_000);
});

describe("each storey's adjacency has a meter of its own", () => {
  it("two storeys each near the budget are both measured whole, and the top level is not measured again", () => {
    const storey = (level: number) =>
      `  level ${level} {\n    for i in 0..91 { room circle at (i*10,0) radius 3000 }\n  }`;
    const src = `plan "A" {\n  units mm\n${storey(0)}\n${storey(1)}\n}\n`;
    const one = countAnalysisSteps(() => describePlan(overlappingCircles(91))).steps;
    // 4,720,170 measured: under one storey's 5,000,000, and two of them are over it.
    expect(one).toBeLessThan(MAX_EVAL_STEPS);
    expect(2 * one).toBeGreaterThan(MAX_EVAL_STEPS);
    const { value, steps } = countAnalysisSteps(() => describePlan(src));
    expect(value.levels).toHaveLength(2);
    for (const level of value.levels!) {
      expect(level.rooms).toHaveLength(91);
      expect(level.rooms.filter((r) => r.adjacent_omitted)).toEqual([]);
    }
    expect(value.rooms.filter((r) => r.adjacent_omitted)).toEqual([]);
    // Each storey once: the top level repeats the lowest storey's lists without measuring them.
    expect(steps).toBe(2 * one);
    expect(value.rooms.map((r) => r.adjacent)).toEqual(value.levels![0]!.rooms.map((r) => r.adjacent));
  }, 120_000);
});

describe("W_BOUNDARY_NO_WALL past its step budget", () => {
  it("keeps the warnings of the pairs it compared, in order, and the coverage report says the rest were not judged", () => {
    // 600 rooms in two rows of 300: 82,230 warnings unmetered, 34,617 within the budget when measured.
    const { ir, levels } = resolvePlan(overlappingRows(300));
    const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[0]!;
    const skips: unknown[] = [];
    const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building, (reason, _room, cap) =>
      skips.push({ reason, cap }),
    );
    const { value: metered, steps } = countAnalysisSteps(() => boundaryNoWall.check(ctx));
    expect(skips).toEqual([{ reason: "enclosure-budget", cap: "room-pairs" }]);
    expect(steps).toBe(MAX_EVAL_STEPS);
    // Outside a meter the same pairs, every one of them: the metered warnings are its first ones.
    const full: Diagnostic[] = [];
    boundaryNoWallPairs(buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building), full);
    expect(metered.length).toBeGreaterThan(0);
    expect(metered.length).toBeLessThan(full.length);
    expect(JSON.stringify(metered)).toBe(JSON.stringify(full.slice(0, metered.length)));
  }, 120_000);
});

describe("reroll() charges each proof the adjacency its describe() spends", () => {
  it("a plan of overlapping circles is charged their adjacency steps per proof", () => {
    const runs = Array.from({ length: 4 }, (_, r) =>
      [0, 1, 2]
        .map((i) => `  column at (${r * 2000 + i * 400}, -5000) size 100x100`)
        .concat(`  column id=sep${r} at (${r * 2000 + 1500}, -5000) size 50x50`)
        .join("\n"),
    ).join("\n");
    const src = overlappingCircles(40).replace("\n}\n", `\n${runs}\n}\n`);
    const analysis = countAnalysisSteps(() => describePlan(src)).steps;
    expect(analysis).toBeGreaterThan(0);
    const run = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(run.proofs).toBe(4);
    expect(run.steps).toBeGreaterThan(run.proofs * analysis);
  }, 120_000);

  it("and the W_BOUNDARY_NO_WALL steps its lint() spends: each term of the per-proof charge", () => {
    const runs = Array.from({ length: 4 }, (_, r) =>
      [0, 1, 2]
        .map((i) => `  column at (${r * 2000 + i * 400}, -5000) size 100x100`)
        .concat(`  column id=sep${r} at (${r * 2000 + 1500}, -5000) size 50x50`)
        .join("\n"),
    ).join("\n");
    const src = overlappingRows(100).replace("\n}\n", `\n${runs}\n}\n`);
    const linted = countAnalysisSteps(() => lint(src)).steps;
    const described = countAnalysisSteps(() => describePlan(src)).steps;
    expect(linted).toBeGreaterThan(described);
    // The room-label relocation its compile drew (card RM9.152), which the compile notes in steps; its
    // lint() notes its own drawing's among `linted`.
    const { value: compiled, steps: relocated } = countAnalysisSteps(() => compileForProof(src, {}));
    expect(relocated).toBeGreaterThan(0);
    // The per-proof charge is the plan's evaluation steps at 5 a step, the relocation its compile drew
    // and the metered analysis of its describe() and lint() at 14 a step, and its drawing at 32 steps
    // a code unit: exactly, so a lint() left out of the analysis count (a smaller charge by `linted`)
    // or the compile's relocation left out (by `relocated`) turns this red.
    const { plan } = parseUnmemoised(src, BUILTIN_REGISTRY);
    const evaluated = evaluationSteps(
      resolveAll(link(plan!, NULL_WORLD, BUILTIN_REGISTRY).plan, BUILTIN_REGISTRY, NULL_WORLD),
    );
    const drawn = compiled.pages.reduce((n, svg) => n + svg.length, 0);
    const perProof =
      evaluated * REROLL_STEPS_PER_EVAL_STEP +
      (relocated + described + linted) * REROLL_STEPS_PER_ANALYSIS_STEP +
      drawn * REROLL_STEPS_PER_UNIT;
    resetRerollCache();
    expect(rerollProofSteps(src)).toBe(perProof);
    const run = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(run.proofs).toBe(4);
    expect(run.steps).toBeGreaterThan(run.proofs * perProof);
  }, 120_000);

  it("and the room-label relocation its compile and its lint() draw (card RM9.152)", () => {
    // A hundred rooms whose long names bury one another, and a run of three columns, the one candidate.
    const crowd =
      '  for i in 0..10 {\n    for j in 0..10 {\n      room at (i * 20, j * 20) size 15x15 label "Living room with a long name"\n    }\n  }';
    const run = [0, 1, 2].map((i) => `  column at (${i * 400}, -5000) size 100x100`);
    const src = `plan "A" {\n  units mm\n${[crowd, ...run].join("\n")}\n}\n`;
    const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
    const linted = countAnalysisSteps(() => lint(src)).steps;
    // Each draws every label searched: about 2,000,000 reads, over 30,000 steps (143,427 measured).
    expect(relocated).toBeGreaterThan(30_000);
    expect(linted).toBeGreaterThan(30_000);
    resetRerollCache();
    const charged = rerollProofSteps(src)!;
    expect(charged).toBeGreaterThan(relocated + linted);
    // The one proof does not fit a budget short of the relocation by a step, and fits one that holds it.
    const whole = rerollWithin(src, {}, Number.POSITIVE_INFINITY);
    expect(whole.proofs).toBe(1);
    expect(rerollWithin(src, {}, whole.steps - 1)).toMatchObject({ proofs: 0, complete: false });
    expect(rerollWithin(src, {}, whole.steps)).toMatchObject({ proofs: 1, complete: true });
  }, 120_000);
});

describe("reroll() makes the baseline's describe() and lint() only for a proof that can still fit", () => {
  // Two rows of overlapping rectangles, whose compile, describe() and lint() each note analysis
  // steps, and one run of three columns, the one candidate.
  const run = [0, 1, 2]
    .map((i) => `  column at (${i * 400}, -5000) size 100x100`)
    .concat("  column id=sep at (1500, -5000) size 50x50")
    .join("\n");
  const src = overlappingRows(100).replace("\n}\n", `\n${run}\n}\n`);
  const noted = (limit: number) => {
    resetRerollCache();
    return countAnalysisSteps(() => rerollWithin(src, {}, limit));
  };

  it("the rates are pinned", () => {
    expect([REROLL_STEPS_PER_EVAL_STEP, REROLL_STEPS_PER_ANALYSIS_STEP, REROLL_STEPS_PER_UNIT]).toEqual([5, 14, 32]);
  });

  it("stops after the compile, after describe(), or after lint(), as far as the first proof still fits", () => {
    const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
    const described = countAnalysisSteps(() => describePlan(src)).steps;
    const linted = countAnalysisSteps(() => lint(src)).steps;
    expect(Math.min(relocated, described, linted)).toBeGreaterThan(0);
    // Unbounded: the baseline whole, then the one proof's twin, each noting what it spent.
    const whole = noted(Number.POSITIVE_INFINITY);
    expect(whole.value).toMatchObject({ proofs: 1, complete: true });
    expect(whole.steps).toBe(2 * (relocated + described + linted));
    // One step short of the proof's charge: the whole baseline is made, then the proof is refused.
    const short = noted(whole.value.steps - 1);
    expect(short.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(short.steps).toBe(relocated + described + linted);
    // Short by the lint()'s part of it: lint() is never made.
    const noLint = noted(whole.value.steps - linted * REROLL_STEPS_PER_ANALYSIS_STEP - 1);
    expect(noLint.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(noLint.steps).toBe(relocated + described);
    // Short by the describe()'s part too: only the compile is made.
    const compileOnly = noted(whole.value.steps - (described + linted) * REROLL_STEPS_PER_ANALYSIS_STEP - 1);
    expect(compileOnly.value).toMatchObject({ suggestions: [], proofs: 0, complete: false });
    expect(compileOnly.steps).toBe(relocated);
    // With the memo holding only the compile, a later call makes the rest and answers as a fresh one.
    expect(countAnalysisSteps(() => rerollWithin(src, {}, whole.value.steps - 1))).toEqual({
      value: short.value,
      steps: described + linted,
    });
    expect(rerollWithin(src, {}, Number.POSITIVE_INFINITY)).toEqual(whole.value);
  }, 120_000);

  it("a plan with no candidate is only compiled", () => {
    const plain = overlappingRows(100);
    const relocated = countAnalysisSteps(() => compileForProof(plain, {})).steps;
    resetRerollCache();
    const { value, steps } = countAnalysisSteps(() => rerollWithin(plain, {}, Number.POSITIVE_INFINITY));
    expect(value).toMatchObject({ suggestions: [], proofs: 0, complete: true });
    expect(steps).toBe(relocated);
  }, 120_000);
});

describe("reroll()'s baseline is stopped inside its describe() and its lint() (card RM9.181)", () => {
  const run = [0, 1, 2].map((i) => `    column at (${i * 400}, -5000) size 100x100`).join("\n");
  /** `n` storeys of `body`, the lowest with one run of three columns, the one candidate. */
  const storeys = (n: number, body: string) =>
    `plan "A" {\n  units mm\n${Array.from(
      { length: n },
      (_, level) => `  level ${level} {\n${body}\n${level === 0 ? `${run}\n` : ""}  }`,
    ).join("\n")}\n}\n`;
  const rows = `    for i in 0..60 { room at (i*10,0) size 3000x1000 }\n    for i in 0..60 { room at (i*10,1000) size 3000x1000 }`;
  const circles = "    for i in 0..30 { room circle at (i*10,0) radius 3000 }";
  const fresh = (src: string, limit: number) => {
    resetRerollCache();
    return countAnalysisSteps(() => rerollWithin(src, {}, limit));
  };

  it.each([
    ["lint", storeys(4, rows)],
    ["describe", storeys(4, circles)],
  ] as const)(
    "a budget that a part of its %s() already passes leaves the later storeys unanalysed",
    (where, src) => {
      const relocated = countAnalysisSteps(() => compileForProof(src, {})).steps;
      const described = countAnalysisSteps(() => describePlan(src)).steps;
      const linted = countAnalysisSteps(() => lint(src)).steps;
      const whole = fresh(src, Number.POSITIVE_INFINITY);
      expect(whole.value).toMatchObject({ proofs: 1, complete: true });
      expect(whole.value).not.toHaveProperty("stoppedAt");
      // Room for half of what that analysis notes, and for none of what comes after it.
      const [before, own, after] = where === "lint" ? [described, linted, 0] : [0, described, linted];
      const limit = whole.value.steps - (Math.ceil(own / 2) + after) * REROLL_STEPS_PER_ANALYSIS_STEP;
      const cut = fresh(src, limit);
      expect(cut.value).toMatchObject({ suggestions: [], proofs: 0, complete: false, stoppedAt: where });
      // Past the half, and short of the whole by at least the last of the four storeys (about a quarter).
      const spent = cut.steps - relocated - before;
      expect(spent).toBeGreaterThan(own / 2 - 1);
      expect(spent).toBeLessThan(own * 0.8);
      // Asked again, it refuses from what it noted the first time, analysing nothing.
      expect(countAnalysisSteps(() => rerollWithin(src, {}, limit))).toEqual({ value: cut.value, steps: 0 });
      // The stop leaves nothing behind: more room gives the whole answer, and the analyses their own.
      expect(rerollWithin(src, {}, Number.POSITIVE_INFINITY)).toEqual(whole.value);
      // With the whole baseline held, the small budget still answers as a fresh call does.
      expect(rerollWithin(src, {}, limit)).toEqual(cut.value);
      expect(countAnalysisSteps(() => lint(src)).steps).toBe(linted);
    },
    120_000,
  );

  it("exactly the room the proof needs is enough, and one step less is not", () => {
    const src = storeys(2, rows);
    const whole = fresh(src, Number.POSITIVE_INFINITY).value;
    expect(fresh(src, whole.steps).value).toEqual(whole);
    expect(fresh(src, whole.steps - 1).value).toMatchObject({ proofs: 0, complete: false, stoppedAt: "lint" });
  }, 120_000);

  it("ten storeys of 40 overlapping circles stop in describe() under the real budget, not after ten storeys", () => {
    const src = storeys(10, circles.replaceAll("0..30", "0..40"));
    const { value, steps } = fresh(src, MAX_REROLL_PROOF_STEPS);
    expect(value).toMatchObject({ suggestions: [], proofs: 0, complete: false, stoppedAt: "describe" });
    expect(value.steps).toBeLessThanOrEqual(MAX_REROLL_PROOF_STEPS);
    // The room the budget leaves, plus at most the one storey's analysis that crossed it: 3,046,488
    // noted when measured, where the whole describe() and lint() noted 10,238,808.
    expect(steps).toBeLessThanOrEqual(MAX_REROLL_PROOF_STEPS / REROLL_STEPS_PER_ANALYSIS_STEP + MAX_EVAL_STEPS);
  }, 30_000);
});

describe("corpus plans read with their own world", () => {
  it("an example that imports reads its modules (the law's world is the file's directory)", () => {
    const f = "examples/imports.arch";
    expect(describePlan(readFileSync(f, "utf8"), { world: worldFor(dirname(f)) }).ok).toBe(true);
  });
});
