/**
 * AF115. Run on an idle machine with node --import tsx scripts/time-per-step.mjs.
 * Compare only within one family and stage in this process. A flag is a lead for
 * investigation. For example, drawing units estimate output, not joinery work.
 * No time limit or merge gate. Discard a run made under load.
 */
import { BALANCED, genPlan, OPENING_HEAVY, ROOM_HEAVY } from "../bench/gen.ts";
import { countAnalysisSteps } from "../src/analysis-steps.ts";
import { drawUnits, storeyPassUnits } from "../src/draw-budget.ts";
import { clearCache, compile, describe, lint } from "../src/index.ts";
import { evaluationSteps } from "../src/ir/side-table-reads.ts";
import { parse } from "../src/parser.ts";
import { BUILTIN_REGISTRY } from "../src/registry.ts";
import { resolveAll } from "../src/resolve-full.ts";
import { isDirectRun } from "./direct-run.ts";

const K = 3;
const WARMUPS = 3;
const SAMPLES = 9;

/** Hold the four background walls or rooms fixed. The largest member is the original bench plan. */
function bench(spec) {
  return [10, 4, 1].map((divisor) =>
    genPlan(Object.fromEntries(Object.entries(spec).map(([key, n]) => [key, n <= 4 ? n : Math.ceil(n / divisor)]))),
  );
}

function plan(n, line) {
  return ['plan "Sample" {', ...Array.from({ length: n }, (_, i) => line(i)), "}"].join("\n");
}

export function families() {
  return {
    BALANCED: bench(BALANCED),
    ROOM_HEAVY: bench(ROOM_HEAVY),
    OPENING_HEAVY: bench(OPENING_HEAVY),
    STACKED_WALLS: [16, 64, 256].map((n) => plan(n, (i) => `wall partition thickness 300 { (0,${i}) (4000,${i}) }`)),
    LONG_LABELS: [64, 512, 4096].map((n) =>
      plan(8, (i) => `room at (0,${i * 4000}) size 8000x4000 label "${"A".repeat(n)}"`),
    ),
    MULTI_STOREY: [2, 8, 32].map((n) =>
      plan(
        n,
        (i) => `level ${i} {
        wall ext thickness 200 { (0,0) (6000,0) }
        door at (3000,0) width 900
        room at (0,0) size 6000x4000 label "Room"
        room at (6000,0) size 6000x4000 label "Other"
      }`,
      ),
    ),
  };
}

// Same estimate as test/helpers/work-counts.ts. Count outside the timed interval.
function drawingUnits(res) {
  let units = 0;
  for (const { ir } of res.levels.length ? res.levels : [res]) {
    for (const el of ir.elements) units += drawUnits(el, BUILTIN_REGISTRY);
    units += storeyPassUnits(ir, BUILTIN_REGISTRY);
  }
  return units;
}

function check(diagnostics) {
  const problem = diagnostics.find((d) => d.severity === "error" || d.code === "W_LABEL_LIMIT");
  if (problem) throw new Error(problem.code);
}

// All plans are import-free. A fresh resolve primes the parse and IR memos for
// the three public calls. Clear the Scene memo and its readers before each plan
// so compile cannot offer lint an already drawn page.
function measurePlan(source, time) {
  clearCache();
  const parsed = parse(source, BUILTIN_REGISTRY);
  check(parsed.diagnostics);
  if (!parsed.plan || parsed.plan.imports.length) throw new Error("Expected a self-contained plan");
  const res = time("resolve", () => resolveAll(parsed.plan), evaluationSteps);
  check(res.diagnostics);
  for (const level of res.levels) check(level.diagnostics);
  const drawing = time(
    "compile",
    () => compile(source, { noCache: true }),
    () => drawingUnits(res),
  );
  check(drawing.diagnostics);
  if (!drawing.svg) throw new Error("Missing drawing");
  const summary = time("describe", () => describe(source));
  check(summary.diagnostics);
  if (!summary.ok) throw new Error("Missing summary");
  check(time("lint", () => lint(source)));
}

function median(samples) {
  return samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)];
}

// Only the two analysis calls use a tally. Walk the IR for the other
// counters after stopping the clock.
function measureCase(measure, input, now, record) {
  measure(input, (stage, run, count) => {
    const start = now();
    const { value, steps } = count ? { value: run() } : countAnalysisSteps(run);
    const elapsed = now() - start;
    const units = count ? count(value) : steps;
    if (!Number.isSafeInteger(units) || units < 0 || !Number.isFinite(elapsed) || elapsed <= 0)
      throw new Error(`Invalid measurement for ${stage}`);
    record(stage, elapsed, units);
    return value;
  });
}

/** Visit every case once per round. Rotate sizes so each gets each position equally often. */
export function compare(groups, now, { measure = measurePlan, warmups = WARMUPS, rounds = SAMPLES } = {}) {
  const rows = new Map();
  for (let round = 0; round < warmups + rounds; round++) {
    for (let offset = 0; offset < 3; offset++) {
      const size = (round + offset) % 3;
      for (const [family, inputs] of Object.entries(groups)) {
        try {
          measureCase(measure, inputs[size], now, (stage, elapsed, units) => {
            if (round < warmups) return;
            const key = `${family}/${stage}`;
            if (!rows.has(key)) rows.set(key, { family, stage, samples: [[], [], []] });
            rows.get(key).samples[size].push(units === 0 ? null : elapsed / units);
          });
        } catch (cause) {
          throw new Error(`${family} size ${size + 1} failed`, { cause });
        }
      }
    }
  }

  const ratios = [];
  const uncounted = [];
  const flagged = [];
  for (const [key, { family, stage, samples }] of rows) {
    if (samples.some((s) => s.length !== rounds)) throw new Error(`Incomplete samples for ${key}`);
    const [small, medium, large] = samples.map((s) => (s.includes(null) ? null : median(s)));
    if (!small || !medium || !large) uncounted.push({ family, stage });
    if (small && (medium || large)) {
      const middle = medium && medium / small;
      const ratio = large && large / small;
      ratios.push({ family, stage, middle, ratio });
      if (ratio > K) flagged.push(key);
    }
  }
  return { ratios, uncounted, flagged };
}

function report({ ratios, uncounted, flagged }) {
  console.log("| Family | Stage | Medium / small | Large / small |");
  console.log("| --- | --- | ---: | ---: |");
  for (const { family, stage, middle, ratio } of ratios)
    console.log(`| ${family} | ${stage} | ${middle?.toFixed(2) ?? "—"} | ${ratio?.toFixed(2) ?? "—"} |`);
  console.log("\n## No count at one or more sizes\n");
  if (uncounted.length === 0) console.log("None.");
  for (const { family, stage } of uncounted) console.log(`- ${family} / ${stage}`);
  console.error(`Above ${K}×: ${flagged.join(", ") || "none"}`);
}

if (isDirectRun(import.meta.url)) {
  if (process.argv.length > 2) throw new Error("Usage: node --import tsx scripts/time-per-step.mjs");
  report(compare(families(), () => performance.now()));
}
