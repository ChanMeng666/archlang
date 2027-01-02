/**
 * The opt-in facts of `describe()` (`DescribeOptions.facts`), added to its summary: each computed only when named.
 * Apart from `../describe.ts`, which is handed {@link optInFacts}, because the playground takes whole files
 * (`src/describe-path.ts`) and no page of it asks for one. The clear-height two among them, and those whose
 * code no default summary runs (card RM9.285).
 */
import { dependsFacts, type DependsSpent, indexStatements, onDependsBudget } from "../analyze/depends.js";
import { elementSources } from "../analyze/element-sources.js";
import { egressFacts } from "../analyze/egress.js";
import {
  headroomCaps,
  type HeadroomFacts,
  headroomFacts,
  type HeadroomMeasure,
  measureHeadroom,
} from "../analyze/headroom.js";
import { keepFacts } from "../analyze/keep-facts.js";
import { indexProvenance, type ProvenanceSpent, provenanceFacts } from "../analyze/placement-written.js";
import { quantityFacts } from "../analyze/quantities.js";
import { stairUnderRoofFacts } from "../analyze/stair-headroom.js";
import { symmetryFacts } from "../analyze/symmetry.js";
import { syntaxFacts } from "../analyze/syntax.js";
import { type WoflvFacts, woflvFacts } from "../analyze/woflv.js";
import type { OptInFacts, OptInTarget, StoreyOptInFacts } from "../describe.js";
import type { ResolvedPlan, RStair } from "../ir.js";
import { clearanceFacts } from "../lint/clearance-facts.js";
import { shaftNeighbours } from "../lint/shaft-neighbours.js";
import { type StairRoofReading, stairStepFacts } from "../lint/stair-step-facts.js";
import { analysisMeter } from "./analysis-meter.js";
import { liftHeadrooms } from "./lift-headroom.js";
import type { SceneSummary } from "./types.js";
import { wallFacts } from "./walls.js";

/** The readers of the opt-in facts. */
export interface FactReaders {
  symmetry: typeof symmetryFacts;
  syntax: typeof syntaxFacts;
  /** The `depends` fact: the plan's statements, each storey's rows, and the keeps on the same budget. */
  depends: {
    index: typeof indexStatements;
    storey: typeof dependsFacts;
    onBudget: typeof onDependsBudget;
    keeps: typeof keepFacts;
  };
  /** The `provenance` fact: the plan's statements as it reads them, and each storey's rows. */
  provenance: { index: typeof indexProvenance; storey: typeof provenanceFacts };
  /** Each storey's element sources (`DescribeOptions.sources`), read through {@link provenance}'s index. */
  sources: typeof elementSources;
  clearances: typeof clearanceFacts;
  quantities: typeof quantityFacts;
  /** Each stair's treads and risers (the `stairs` fact). */
  stairSteps: typeof stairStepFacts;
  /** Each storey's neighbouring stops, which {@link stairSteps} reads a climb by. */
  stops: typeof shaftNeighbours;
  /** The one measurement both facts are read from: each storey's rooms, lowest storey first. */
  measure(storeys: readonly ResolvedPlan[]): HeadroomMeasure[][];
  headroom(measured: readonly HeadroomMeasure[][]): HeadroomFacts[];
  woflv(storeys: readonly ResolvedPlan[], measured: readonly HeadroomMeasure[][]): WoflvFacts[];
  /** The clear height over each stair that arrives under the roof of a storey below, by storey, lowest
   *  first ({@link StairRoofReading}). */
  stairs(storeys: readonly ResolvedPlan[], used?: number, onlyIndex?: number): ReadonlyMap<RStair, StairRoofReading>[];
  /** The building's egress graph (the `egress` fact). */
  egress: typeof egressFacts;
  /** Each wall as drawn (the `walls` fact). */
  walls: typeof wallFacts;
}

const READERS: FactReaders = {
  symmetry: symmetryFacts,
  syntax: syntaxFacts,
  depends: { index: indexStatements, storey: dependsFacts, onBudget: onDependsBudget, keeps: keepFacts },
  provenance: { index: indexProvenance, storey: provenanceFacts },
  sources: elementSources,
  clearances: clearanceFacts,
  quantities: quantityFacts,
  stairSteps: stairStepFacts,
  stops: shaftNeighbours,
  measure: (storeys) => measureHeadroom(storeys, headroomCaps(storeys)),
  headroom: headroomFacts,
  woflv: woflvFacts,
  stairs: stairUnderRoofFacts,
  egress: egressFacts,
  walls: wallFacts,
};

/** The {@link OptInFacts} whose facts `read` reads, {@link READERS} for each it leaves out. */
export const optInFacts =
  (read: Partial<FactReaders> = {}, onlyLevel?: number): OptInFacts =>
  (opts, plan, source) => {
    const readers: FactReaders = { ...READERS, ...read };
    const { quantities } = readers;
    const wantDepends = opts.facts?.includes("depends");
    const wantProvenance = opts.facts?.includes("provenance");
    const statements =
      plan && (wantDepends || wantProvenance || opts.sources) ? readers.depends.index(plan, opts.plugins) : undefined;
    const symmetry = opts.facts?.includes("symmetry") ? analysisMeter() : undefined;
    const syntax = opts.facts?.includes("syntax") ? analysisMeter() : undefined;
    const dependsSpent: DependsSpent = { steps: 0 };
    // AF17: the `provenance` fact, on a budget of its own, last among the storey's analyses.
    // RM9.1033: the element sources read the same index, each fact charging it to its own budget.
    const placed =
      statements && plan && (wantProvenance || opts.sources)
        ? readers.provenance.index(plan, statements, source)
        : undefined;
    const provenanceSpent: ProvenanceSpent = { steps: 0 };
    const sourcesSpent: ProvenanceSpent = { steps: 0 };
    const storey = (ir: ResolvedPlan, access: SceneSummary["access"]): StoreyOptInFacts => {
      const result: StoreyOptInFacts = {};
      if (symmetry) {
        const run = symmetry(() => readers.symmetry(ir));
        result.symmetry =
          "value" in run ? run.value : { ...run, layers: { shell: null, rooms: null, full: null }, repeats: [] };
      }
      if (syntax) {
        const run = access.open_runs_omitted ? { omitted: "budget" as const } : syntax(() => readers.syntax(access));
        result.syntax = "value" in run ? run.value : { ...run, k: 0, cycleRank: 0, rooms: [] };
      }
      if (statements && wantDepends) result.depends = readers.depends.storey(ir, statements, dependsSpent);
      if (placed && wantProvenance) result.provenance = readers.provenance.storey(ir, placed, provenanceSpent);
      if (placed && opts.sources) result.sources = readers.sources(ir, placed, sourcesSpent);
      return result;
    };

    const finish = ({
      top,
      perLevel,
      ir,
      levels,
      keeps,
      onlyIndex,
      tol,
      notWayInOn,
    }: OptInTarget): Pick<SceneSummary, "egress"> => {
      // ADR 0033 / PS4.3b: the keeps as static facts, under `depends` (the plan's every keep on the
      // top-level object, a storey's own on its `levels[]` entry), only when the plan declares one.
      if (keeps && plan && top.depends) {
        const facts = readers.depends.onBudget(
          dependsSpent,
          () =>
            readers.depends.keeps(plan, ir, levels, keeps, (level) =>
              level === undefined ? top.depends : perLevel?.find((l) => l.level === level)?.depends,
            ),
          [],
        );
        top.depends = { ...top.depends, keeps: facts };
        for (const l of perLevel ?? []) {
          const own = facts.filter((f) => f.level === l.level);
          if (l.depends && own.length > 0) l.depends = { ...l.depends, keeps: own };
        }
      }
      // PS2.72: the clearance measures, last among the opt-in facts, on each storey and the top.
      if (opts.facts?.includes("clearances")) {
        const c = readers.clearances(ir, levels);
        top.clearances = c.top;
        for (const l of perLevel ?? []) l.clearances = c.byLevel.get(l.level)!;
      }
      // B4: the geometric quantities, after the clearances, on each storey and the top (the lowest
      // storey's, as every top-level fact is).
      if (opts.facts?.includes("quantities")) {
        // perLevel is mapped from levels in order. Measure the lowest storey just once.
        perLevel?.forEach((l, i) => {
          l.quantities = quantities(levels[i]!.ir, opts.wastePct);
        });
        top.quantities = perLevel?.[0]?.quantities ?? quantities(ir, opts.wastePct);
      }
      // BW13: each stair's treads and risers, after the quantities, on each storey and the top (the
      // lowest storey's, as every top-level fact is).
      // RM9.298: a stair that arrives under the roof of a storey below, with the clear height over it.
      if (opts.facts?.includes("stairs")) {
        if (perLevel) {
          const under = readers.stairs(
            levels.map((l) => l.ir),
            0,
            onlyIndex,
          );
          const stops = readers.stops(levels);
          perLevel.forEach((l, i) => {
            if (onlyIndex === undefined || i === onlyIndex)
              l.stairs = readers.stairSteps(levels[i]!.ir, under[i], stops[i]);
          });
          top.stairs = structuredClone(perLevel[onlyIndex ?? 0]?.stairs);
        } else top.stairs = readers.stairSteps(ir, readers.stairs([ir], 0)[0]);
      }
      // RM9.73: the clear-height bands under a declared lining, after the stairs, on each storey and the
      // top (the lowest storey's, measured once). The room and WoFlV readings share the storey caps.
      // RM9.75 (RM-D189): the WoFlV counted area of the same measurement, after the headroom.
      const wantHeadroom = opts.facts?.includes("headroom");
      const wantWoflv = opts.facts?.includes("woflv");
      if (wantHeadroom || wantWoflv) {
        const storeys = perLevel ? perLevel.map((l) => levels.find((x) => x.level === l.level)!.ir) : [ir];
        const measured = readers.measure(storeys);
        if (wantHeadroom) {
          const h = readers.headroom(measured);
          top.headroom = perLevel ? structuredClone(h[0]!) : h[0]!;
          perLevel?.forEach((l, i) => {
            l.headroom = h[i]!;
          });
        }
        if (wantWoflv) {
          const w = readers.woflv(storeys, measured);
          top.woflv = perLevel ? structuredClone(w[0]!) : w[0]!;
          perLevel?.forEach((l, i) => {
            l.woflv = w[i]!;
          });
        }
      }
      // RM7.2: every wall as drawn, last among the opt-in facts, on each storey and the top (the lowest
      // storey's, as every top-level fact is). Read off the resolved walls; nothing is measured.
      if (opts.facts?.includes("walls")) {
        perLevel?.forEach((l, i) => {
          l.walls = readers.walls(levels[i]!.ir);
        });
        top.walls = perLevel ? structuredClone(perLevel[0]!.walls) : readers.walls(ir);
      }
      // RM1.2b: the building's egress graph, one fact for every storey together (a route crosses them),
      // read off the edges each storey's `access` reports and under one step budget.
      if (!opts.facts?.includes("egress")) return {};
      const storeys = perLevel
        ? perLevel.map((l, i) => ({
            level: l.level,
            ir: levels[i]!.ir,
            edges: l.access.edges,
            tol,
            notWayIn: notWayInOn(l.level),
          }))
        : [{ ir, edges: top.access.edges, tol }];
      // Where a storey's demolished walls were too many to read, a room may have a way out nobody read.
      const unread = perLevel ? perLevel.some((l) => l.access.open_runs_omitted) : top.access.open_runs_omitted;
      const run = unread ? { omitted: "budget" as const } : analysisMeter()(() => readers.egress(storeys));
      return { egress: "value" in run ? run.value : { ...run, exits: [], rooms: [], nodes: [], steps: [] } };
    };
    return { ...(onlyLevel === undefined ? {} : { onlyLevel }), liftHeadrooms, storey, finish };
  };
