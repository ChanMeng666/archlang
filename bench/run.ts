/**
 * ArchLang benchmark — `npm run bench`.
 *
 * Times compile() on a balanced ~1000-element plan and breaks the cost down by
 * stage (parse / resolve / toScene / renderSvg), plus the analysis entry points
 * (lint / describe). Two skewed plans expose which geometry hotspot dominates.
 * Pure timing — no asserts, no determinism risk.
 *
 * Methodology: the pipeline stages memoize (lex by content hash, parse by
 * source hash, resolve by AST identity), so each timed closure clears the
 * caches it would otherwise hit — a stage row measures real work, not a cache
 * lookup. The small clear-call overhead (~µs) is included and acceptable.
 * `lint`/`describe` are the exception: they run against warm parse/resolve
 * caches on purpose, so their rows isolate the analysis work itself.
 */

import { resolve } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { DEFAULT_TOL } from "../src/analyze.js";
import { buildDoorAccessGraph } from "../src/analyze/access-graph.js";
import { computeCirculation } from "../src/analyze/circulation.js";
import { computeRoomClearances } from "../src/analyze/occupancy.js";
import { renderSvg } from "../src/backends/svg.js";
import { describe } from "../src/describe-full.js";
import { compile } from "../src/index.js";
import { clearResolveCache } from "../src/ir.js";
import type { RDoor, RFurniture, ROpening, RRoom } from "../src/ir.js";
import { clearLexCache } from "../src/lexer.js";
import { lint } from "../src/lint.js";
import { clearParseCache, parse } from "../src/parser.js";
import { toScene } from "../src/scene-plain.js";
import { BALANCED, count, genPlan, type GenSpec, OPENING_HEAVY, ROOM_HEAVY } from "./gen.js";

interface Stat {
  min: number;
  mean: number;
  median: number;
}

function timeit(fn: () => void, iters: number, warmup = 5): Stat {
  for (let i = 0; i < warmup; i++) fn();
  const samples: number[] = [];
  for (let i = 0; i < iters; i++) {
    const t0 = process.hrtime.bigint();
    fn();
    const t1 = process.hrtime.bigint();
    samples.push(Number(t1 - t0) / 1e6); // ns -> ms
  }
  samples.sort((a, b) => a - b);
  const sum = samples.reduce((a, b) => a + b, 0);
  return {
    min: samples[0]!,
    mean: sum / samples.length,
    median: samples[Math.floor(samples.length / 2)]!,
  };
}

const ms = (n: number) => `${n.toFixed(2)} ms`;
const row = (label: string, s: Stat) =>
  `  ${label.padEnd(22)} min ${ms(s.min).padStart(9)}   mean ${ms(s.mean).padStart(9)}   median ${ms(s.median).padStart(9)}`;

/** `--json` emits machine-readable timings for CI regression comparison. */
const JSON_MODE = process.argv.includes("--json");

function clearStageCaches(): void {
  clearLexCache();
  clearParseCache();
  clearResolveCache();
}

function benchPlan(name: string, iters: number, src: string, spec?: GenSpec): Record<string, Stat> {
  const { plan } = parse(src);
  const ir = resolve(plan!).ir;
  const scene = toScene(ir, {});

  // Circulation runs on the resolved plan; precompute its inputs (with warm caches)
  // so the row isolates the nav-grid BFS work itself, like the lint/describe rows.
  const rooms = ir.elements.filter((e) => e.kind === "room") as RRoom[];
  const doors = ir.elements.filter((e) => e.kind === "door") as RDoor[];
  const openings = ir.elements.filter((e) => e.kind === "opening") as ROpening[];
  const furniture = ir.elements.filter((e) => e.kind === "furniture") as RFurniture[];
  const access = buildDoorAccessGraph(rooms, doors, DEFAULT_TOL, undefined, openings);

  const stats = {
    compile: timeit(() => {
      clearStageCaches();
      compile(src, { noCache: true });
    }, iters),
    parse: timeit(() => {
      // Includes lexing — both memoize by content, so both caches are cleared.
      clearLexCache();
      clearParseCache();
      parse(src);
    }, iters),
    resolve: timeit(() => {
      clearResolveCache();
      resolve(plan!);
    }, iters),
    toScene: timeit(() => toScene(ir, {}), iters),
    renderSvg: timeit(() => renderSvg(scene, {}), iters),
    // Warm caches on purpose: these rows isolate the analysis work itself.
    lint: timeit(() => lint(src), iters),
    describe: timeit(() => describe(src), iters),
    // Circulation on pre-resolved inputs (null-fast when a plan has no entrance).
    circulation: timeit(
      () => computeCirculation(rooms, ir.walls, doors, openings, furniture, access, DEFAULT_TOL),
      iters,
    ),
    // The per-room occupancy flood-fill — the other area-budgeted grid.
    occupancy: timeit(() => computeRoomClearances(rooms, furniture, doors, openings, ir.walls, DEFAULT_TOL), iters),
  };
  if (!JSON_MODE) {
    const meta = spec
      ? `  (${count(spec)} elements: ${spec.walls}W ${spec.rooms}R ${spec.doors}D ${spec.windows}Wn ${spec.furniture}F)`
      : `  (${rooms.length}R ${doors.length}D ${openings.length}O ${furniture.length}F)`;
    console.log(`\n${name}${meta}`);
    console.log(row("compile (full)", stats.compile));
    console.log(row("  parse", stats.parse));
    console.log(row("  resolve", stats.resolve));
    console.log(row("  toScene", stats.toScene));
    console.log(row("  renderSvg", stats.renderSvg));
    console.log(row("lint", stats.lint));
    console.log(row("describe", stats.describe));
    console.log(row("circulation", stats.circulation));
    console.log(row("occupancy", stats.occupancy));
  }
  return stats;
}

const ITERS = JSON_MODE ? 25 : 40;
if (!JSON_MODE) console.log(`ArchLang benchmark — ${ITERS} timed iterations each (after warmup)`);
// A real connected plan (entrance + rooms + doors + furniture) so the circulation
// row exercises the nav-grid BFS; the generated plans above have no entrance, so
// their circulation row measures the null fast-path.
const studioSrc = readFileSync(new URL("../examples/studio.arch", import.meta.url), "utf8");
// The LARGE-building case: at 100 x 60 m both analysis grids sit on their cell BUDGET
// (~250k nav cells, ~25k per room) rather than at MIN_CELL_MM, so this is the row that
// guards the cost of scale-aware resolution (ADR 0008 addendum).
const museumSrc = readFileSync(new URL("../examples/museum.arch", import.meta.url), "utf8");
const results = {
  BALANCED: benchPlan("BALANCED", ITERS, genPlan(BALANCED), BALANCED),
  ROOM_HEAVY: benchPlan("ROOM_HEAVY (O(R^2) overlap)", ITERS, genPlan(ROOM_HEAVY), ROOM_HEAVY),
  OPENING_HEAVY: benchPlan("OPENING_HEAVY (host-segment scan)", ITERS, genPlan(OPENING_HEAVY), OPENING_HEAVY),
  STUDIO: benchPlan("STUDIO (studio.arch — connected)", ITERS, studioSrc),
  MUSEUM: benchPlan("MUSEUM (museum.arch — 100 x 60 m)", ITERS, museumSrc),
};
if (JSON_MODE) {
  // Stable JSON for CI diffing: median-ms per plan/stage, rounded to 3 dp.
  const out: Record<string, Record<string, number>> = {};
  for (const [plan, stages] of Object.entries(results)) {
    out[plan] = {};
    for (const [stage, s] of Object.entries(stages)) out[plan][stage] = Number(s.median.toFixed(3));
  }
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log("");
}
