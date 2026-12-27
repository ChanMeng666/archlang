/**
 * The storeys `lint()` reads and the building fact each is read with: the per-storey
 * {@link BuildingContext} of a multi-storey plan ({@link buildingContexts}) and the plan's dwelling
 * reading (PS2.18). Stated once here so every reader of a lint context, `lint()` and the
 * `describe --facts clearances` facet (PS2.72), builds the same contexts.
 */

import type { PlanNode, Point } from "../ast.js";
import { atMicron } from "../datum.js";
import { DEFAULT_TOL } from "../analyze.js";
import { buildingGround, onFootprint } from "../analyze/storey-walk.js";
import { roofLitRooms } from "../analyze/daylight.js";
import { dwellingReading } from "../analyze/dwelling.js";
import { storeyHasEntranceCandidate } from "../analyze/entrance.js";
import { standingRoof } from "../elements/standing-roof.js";
import type { ResolvedLevel, ResolvedPlan, RRoom } from "../ir.js";
import { datumElevationOf } from "../ir/side-table-reads.js";
import { siteBlock } from "../site-block.js";
import { storeyOverBasement } from "../terrain.js";
import { verticalsOf } from "../vertical.js";
import { arrivalRuns, roomsArrivedIn, verticalConnections, verticalReach } from "../vertical-links.js";
import { levelsEnteredFromBelow } from "../vertical-reach.js";
import { type BuildingContext, NO_BUILDING, type RoofReader } from "./context.js";
import { MAX_LINT_PLAN_STEPS, type PlanSteps } from "./plan-steps.js";
import { passingClimbs } from "./passing-climbs.js";
import { shaftNeighbours } from "./shaft-neighbours.js";
import { MAX_ATTRIBUTION_MEASURES, MAX_PASSING_WORK } from "./work.js";

/** One storey `lint()` folds its rules over: its resolved plan, its level (absent for a
 *  single-storey plan) and the building context it is read with (`undefined`: the inert one). */
export interface LintStorey {
  ir: ResolvedPlan;
  level?: number;
  building: BuildingContext | undefined;
}

/**
 * What `lint()` alone hands in: the linked source tree, for {@link BuildingContext.statements}, and the
 * reader of the roofs of the storeys below (`roofsAbove`, `./roofs-above.ts`). This file must not import
 * that reader: `describe()` builds these contexts too, so the compile path (`src/compile-path.ts`) reaches
 * this file, and the playground's compiler chunk would carry the roof geometry.
 */
export interface LintOnly {
  plan?: PlanNode;
  roofs?: RoofReader;
}

/** A context built without the reader knows nothing of the roofs, and must not answer that there are none. */
const noReader = (): never => {
  throw new Error("this building context was built without the roof reader that lint() hands in (roofsAbove)");
};

/**
 * The storeys of a resolved plan as `lint()` reads them: one per `level` in level order, each
 * with its {@link buildingContexts} entry, or the plan itself with the inert context. The dwelling
 * reading (PS2.18) is read once over every storey's rooms and recorded only when the plan is not a
 * dwelling, so a dwelling's contexts are exactly the ones they were. `lint()` hands in what only its rules
 * read ({@link LintOnly}).
 */
export function lintStoreys(
  ir: ResolvedPlan,
  levels: readonly ResolvedLevel[],
  tolMm: number,
  { plan, roofs }: LintOnly = {},
): LintStorey[] {
  const storeyIrs = levels.length > 0 ? levels.map((l) => l.ir) : [ir];
  const nonResidential =
    dwellingReading(storeyIrs.flatMap((p) => p.elements.filter((e): e is RRoom => e.kind === "room"))) ===
    "non-residential";
  if (levels.length > 0) {
    const byLevel = buildingContexts(levels, tolMm, roofs);
    if (nonResidential) for (const b of byLevel.values()) b.dwelling = "non-residential";
    if (plan)
      for (const [level, b] of byLevel) {
        b.statements = plan.body.flatMap((s) => (s.kind !== "level" ? [s] : s.level === level ? s.body : []));
        b.components = plan.components;
      }
    return levels.map((l) => ({ ir: l.ir, level: l.level, building: byLevel.get(l.level) }));
  }
  // A stair drawn `dir down` arrives here from a storey that is not drawn: its headroom is read under this one's roof.
  const stairs = verticalsOf(ir).some((v) => v.kind === "stair" && v.dir === "down")
    ? roofs?.([{ level: 0, ir, diagnostics: [] }]).stairs
    : undefined;
  if (!nonResidential && !stairs) return [{ ir, building: undefined }];
  return [
    {
      ir,
      building: {
        ...NO_BUILDING,
        ...(nonResidential ? { dwelling: "non-residential" as const } : {}),
        ...(stairs ? { stairRoofs: () => stairs(0) } : {}),
      },
    },
  ];
}

/**
 * Per-storey {@link BuildingContext} for a multi-storey plan: which vertical runs are
 * real shafts (their id appears on another storey too) and, for a storey with no exterior
 * entrance of its own, which rooms a shaft delivers you into. Computed once for the whole
 * building so no rule re-derives it, and deterministic (levels are already ascending).
 */
export function buildingContexts(
  levels: readonly ResolvedLevel[],
  tolMm: number,
  roofs?: RoofReader,
): Map<number, BuildingContext> {
  const inputs = levels.map((l) => ({ level: l.level, ir: l.ir }));
  const irOf = new Map(levels.map((l) => [l.level, l.ir] as const));
  const connections = verticalConnections(inputs);
  const peerIds = new Set(connections.map((c) => c.id));
  // Which storeys have a way in from the ground, and which doors over a lower storey's footprint
  // are no way in (RM9.10), as `describe().vertical` reads them.
  const ground = buildingGround(inputs, tolMm ?? DEFAULT_TOL);
  const grounded = ground.grounded;
  // Room-aware: a shaft relays only from a stop whose room is walkable on its storey, on
  // the same tolerance `grounded` uses, so lint and `describe().vertical` agree.
  const roomReach = ground.roomReach;
  const reach = verticalReach(inputs, grounded, roomReach);
  const runs = arrivalRuns(inputs, grounded, roomReach);
  const arrivedIn = roomsArrivedIn(connections, reach.arrivalRooms, runs);
  const fromBelow = levelsEnteredFromBelow(inputs, connections, (n) => {
    const ir = irOf.get(n);
    return ir ? storeyHasEntranceCandidate(ir, tolMm ?? DEFAULT_TOL, ground.notWayIn(n)) : false;
  });
  // Each run's neighbouring stops (PS2.11e, PS2.15).
  const neighbours = shaftNeighbours(inputs);
  // The climbs past a storey that does not draw them, with one budget for the whole building (RM9.608).
  const climbs = passingClimbs(inputs, neighbours);
  const passing =
    climbs.length > 0 ? { climbs, left: MAX_PASSING_WORK, levels: levels.map((l) => l.level) } : undefined;
  const out = new Map<number, BuildingContext>();
  const roofLit = roofLitRooms(levels.map((l) => l.ir));
  // One re-measure budget for the whole building, not one per storey.
  const attributionMeasures = { left: MAX_ATTRIBUTION_MEASURES, storeys: levels.length };
  // One count of lint's own drawing for the whole building, as `compile()` sums its storeys.
  const drawn = [0, 0, 0, 0];
  // One total for the step-metered rules over the whole building, beside each storey's own meters.
  const planSteps: PlanSteps | undefined = levels.length > 1 ? { left: MAX_LINT_PLAN_STEPS } : undefined;
  // What reading each storey's footprint once costs: its elements, its polygon rooms' corners, its walls' points.
  const footprintCost = levels.map(({ ir }) =>
    ir.walls.reduce(
      (n, w) => n + w.points.length,
      ir.elements.reduce((n, e) => n + 1 + (e.kind === "room" ? ((e as RRoom).poly?.length ?? 0) : 0), 1),
    ),
  );
  const above: ReturnType<RoofReader> = roofs?.(levels, planSteps) ?? noReader;
  // The lowest storey with a standing roof that declares planes: one pass over the elements.
  const roofed = levels.findIndex((l) => l.ir.elements.some((e) => standingRoof(e) && e.surfaces !== undefined));
  const datumLevelMissing =
    levels[0] && datumElevationOf(levels[0].ir) === undefined
      ? storeyOverBasement(levels.map((l) => l.level))
      : undefined;
  const storeyAt = (level: number) => {
    const [ir, building] = [irOf.get(level), out.get(level)];
    return ir && building && { ir, building };
  };
  levels.forEach((l, i) => {
    const atGroundEntrance = grounded(l.level);
    out.set(l.level, {
      multiStorey: true,
      storeyCount: levels.length,
      verticalPeerIds: peerIds,
      arrivalRooms: arrivedIn.get(l.level) ?? [],
      shaftRooms: reach.arrivalRooms.get(l.level) ?? [],
      ...(reach.landedRooms?.has(l.level) ? { landedRooms: reach.landedRooms.get(l.level)! } : {}),
      roofLit: roofLit[i]!,
      arrivalShafts: runs.get(l.level) ?? [],
      attributionMeasures,
      drawn,
      ...(planSteps ? { planSteps } : {}),
      ...(fromBelow.has(l.level) ? { enteredFromBelow: true } : {}),
      // Levels arrive ascending, so the first is the lowest.
      ...(i === 0 ? { lowestStorey: true as const } : {}),
      ...(i === levels.length - 1 ? { topStorey: true as const } : {}),
      ...(datumLevelMissing !== undefined ? { datumLevelMissing } : {}),
      ...(i > 0 ? { roofs: () => above(i) } : {}),
      ...(i > 0 || above.stairs ? { stairRoofs: () => (above.stairs ?? above)(i) } : {}),
      ...(roofed >= 0 && i > roofed ? { underRoofs: levels.slice(0, i + 1).map((b) => b.ir) } : {}),
      ...(i > 0 && l.level > 0
        ? {
            lawnInAir: (p: Point, spend: (n: number) => boolean) => {
              // A roof garden needs the very next floor below, even when level numbers skip.
              // A hillside entrance can put this floor at grade, but never bridge a storey of air
              // above a more distant roof. Only that case needs to look any further down.
              const ground = siteBlock(l.ir)?.ground;
              if (ground !== undefined && atMicron(ground) === atMicron(datumElevationOf(l.ir) ?? l.ir.elevation))
                return false;
              const hillside = ground === undefined && atGroundEntrance;
              for (let j = i - 1; j >= 0; j--) {
                if (!spend(footprintCost[j]!)) return false;
                if (onFootprint(p, levels[j]!.ir)) return j !== i - 1;
                if (!hillside) return true;
              }
              return false;
            },
          }
        : {}),
      shaftNeighbours: neighbours[i]!,
      ...(passing ? { passing } : {}),
      storeyAt,
      reachableLevels: reach.reachable,
      landedShafts: reach.landed?.get(l.level) ?? new Set<string>(),
      connections,
      grounded: atGroundEntrance,
      roofDoors: ground.notWayIn(l.level),
      bareRoofDoors: ground.ontoBareRoof(l.level),
    });
  });
  return out;
}
