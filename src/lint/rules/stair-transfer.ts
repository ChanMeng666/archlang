/**
 * A room may straddle a solid partition. The building graph can then relay an arrival
 * to the next flight even though the two landings are on separate pieces of floor.
 * Only judge an unambiguous change of stairs. Neither a missing circulation measurement
 * nor a failed walk on the body-eroded, furnished nav grid proves that separation.
 * A per-storey step meter charges the scans and coordinate sort before each runs,
 * then reserves the painting and flood work before allocating the grid.
 */
import { oppositeSide } from "../../algebra/d4.js";
import { noteAnalysisSteps } from "../../analysis-steps.js";
import { neighbours4 } from "../../analyze/grid.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps, MAX_EVAL_STEPS, withStepMeter } from "../../expr.js";
import { rectsOverlap } from "../../geometry/rect.js";
import type { Rect } from "../../geometry/union.js";
import type { RStair } from "../../ir.js";
import { isBlockStair, tailEdge, type RVertical } from "../../vertical.js";
import type { LintContext, LintRule } from "../context.js";
import { beyond, rectOf, storeyStairs } from "../stair-facts.js";
import { hasWalkGrid } from "./circulation-facts.js";
import { stairName } from "./stairs.js";

function matches(v: RStair, peer: RVertical): boolean {
  return (
    peer.kind === "stair" &&
    !isBlockStair(peer) &&
    peer.dir !== v.dir &&
    peer.at.x === v.at.x &&
    peer.at.y === v.at.y &&
    peer.size.w === v.size.w &&
    peer.size.h === v.size.h &&
    peer.width === v.width &&
    tailEdge(v) === oppositeSide(tailEdge(peer))
  );
}

const footprint = (v: RStair): Rect => ({
  x0: v.at.x,
  y0: v.at.y,
  x1: v.at.x + v.size.w,
  y1: v.at.y + v.size.h,
});

/**
 * Give a point walker MORE ways through than the plan allows. Ignore room boundaries,
 * furniture and holes, leave the entire outside connected, and even remove the whole
 * segment hosting a door or opening (including a door inside a single room, which the
 * room graph need not carve). Only the runs and uncut orthogonal wall bodies remain.
 * Every positive gap survives: consecutive distinct face coordinates delimit an open
 * strip, however narrow. No sampling, snapping, clearance radius or epsilon.
 */
function separated(ctx: LintContext, from: RStair, to: RStair): boolean {
  const n = ctx.wallSegs.length + 2;
  // Connector tests, rectangle ends, sorting both axes (at most 2n ends each).
  chargeSteps(n * (ctx.connectors.length + 8 + 4 * Math.ceil(Math.log2(2 * n))));
  if (ctx.connectors.some((c) => !c.host)) return false;
  const a = footprint(from),
    b = footprint(to);
  const solids = [a, b];
  for (const s of ctx.wallSegs) {
    const vertical = s.a.x === s.b.x;
    const horizontal = s.a.y === s.b.y;
    if (s.arc || vertical === horizontal) continue;
    if (ctx.connectors.some((c) => c.host?.wallId === s.wallId && c.host.index === s.index)) continue;
    const dx = vertical ? s.thickness / 2 : 0;
    const dy = horizontal ? s.thickness / 2 : 0;
    solids.push({
      x0: Math.min(s.a.x, s.b.x) - dx,
      x1: Math.max(s.a.x, s.b.x) + dx,
      y0: Math.min(s.a.y, s.b.y) - dy,
      y1: Math.max(s.a.y, s.b.y) + dy,
    });
  }
  const axis = (ends: number[]) => [...new Set(ends)].sort((x, y) => x - y);
  const xs = axis(solids.flatMap((r) => [r.x0, r.x1]));
  const ys = axis(solids.flatMap((r) => [r.y0, r.y1]));
  // Cell i is just BEFORE coordinate i. One free strip surrounds the whole arrangement.
  const nx = xs.length + 1,
    ny = ys.length + 1;
  // Upper bound for painting, the two edge reads and a single four-neighbour flood.
  chargeSteps(nx * ny * (solids.length + 10));
  const closed = new Uint8Array(nx * ny);
  for (const r of solids) {
    const x0 = xs.indexOf(r.x0) + 1,
      x1 = xs.indexOf(r.x1) + 1;
    const y0 = ys.indexOf(r.y0) + 1,
      y1 = ys.indexOf(r.y1) + 1;
    for (let y = y0; y < y1; y++) closed.fill(1, y * nx + x0, y * nx + x1);
  }
  // Use the whole edge even where a flight is narrower than its footprint.
  function front(r: Rect, edge: ReturnType<typeof tailEdge>): number[] {
    const cells: number[] = [];
    const x0 = xs.indexOf(r.x0),
      x1 = xs.indexOf(r.x1);
    const y0 = ys.indexOf(r.y0),
      y1 = ys.indexOf(r.y1);
    if (edge === "top" || edge === "bottom") {
      const row = (edge === "top" ? y0 : y1 + 1) * nx;
      for (let x = x0 + 1; x <= x1; x++) cells.push(row + x);
    } else {
      const col = edge === "left" ? x0 : x1 + 1;
      for (let y = y0 + 1; y <= y1; y++) cells.push(y * nx + col);
    }
    return cells.filter((k) => !closed[k]);
  }
  const queue = front(a, ctx.building.arrivalShafts[0]!.edges[0]!);
  const goal = front(b, tailEdge(to));
  if (!queue.length || !goal.length) return false;
  for (const k of queue) closed[k] = 1;
  const near = new Int32Array(4);
  for (let i = 0; i < queue.length; i++) {
    const count = neighbours4(queue[i]!, nx, ny, near);
    for (let j = 0; j < count; j++) {
      const k = near[j]!;
      if (!closed[k]) {
        closed[k] = 1;
        queue.push(k);
      }
    }
  }
  return goal.every((k) => !closed[k]);
}

function transfer(ctx: LintContext, from: RStair, to: RStair): Diagnostic[] {
  const { shaftNeighbours, reachableLevels, arrivalRooms } = ctx.building;
  const start = shaftNeighbours?.get(from.id),
    end = shaftNeighbours?.get(to.id);
  const below = start?.below,
    above = end?.above;
  if (
    !below ||
    !above ||
    start?.above ||
    end?.below ||
    below.level < 0 ||
    !matches(from, below.run) ||
    !matches(to, above.run) ||
    !reachableLevels?.has(above.level)
  )
    return [];
  // Read the graph's own rooms. On this ungrounded storey a shaft that relays
  // from a live room also lands back in it, so both must be in arrivalRooms.
  // A stop in no room upstairs may already leave that storey without an entrance.
  const links = ctx.building.connections;
  if (!links) return [];
  chargeSteps(2 * links.length + ctx.rooms.length + ctx.voids.length + 2 * arrivalRooms.length + 1);
  for (const stair of [from, to]) {
    const stops = links.find((c) => c.id === stair.id)?.stops;
    if (
      stops?.length !== 2 ||
      stops.some((s) => !s.room || (s.level === ctx.ir.level && !arrivalRooms.includes(s.room)))
    )
      return [];
  }
  const facts = storeyStairs(ctx);
  if (!facts || facts.left <= 0 || facts.stairs.some((s) => s.blocks.some((b) => b !== null))) return [];
  const head = facts.stairs.find((s) => s.v === from)!;
  const l = head.landings[0]!;
  const zone = beyond(l.rect, l.edge, head.needs[0]!, l.width);
  if (ctx.voids.some((v) => rectsOverlap(rectOf(v), zone)) || !separated(ctx, from, to)) return [];
  // Naming each stair can read every room's ring.
  for (const room of ctx.rooms) chargeSteps(4 * (room.poly?.length ?? 1));
  return [
    {
      code: "W_STAIR_NO_TRANSFER",
      severity: "warning",
      ...ctx.at(to),
      message: `No path across this floor connects the head of ${stairName(from, ctx)} from level ${below.level} to the foot of ${stairName(to, ctx)} up to level ${above.level}.`,
      hints: [
        `Connect the landing of \`${from.id}\` to the foot of \`${to.id}\` with a door or opening, or move a flight to leave a way round.`,
      ],
    },
  ];
}

export const stairNoTransfer: LintRule = {
  name: "stair-no-transfer",
  family: "stairs",
  layer: "validity",
  stage: "openings",
  codes: ["W_STAIR_NO_TRANSFER"],
  check(ctx) {
    const { arrivalShafts, grounded } = ctx.building;
    if (grounded || arrivalShafts.length !== 1 || ctx.verticals.length !== 2 || !hasWalkGrid(ctx)) return [];
    const from = arrivalShafts[0]!.run;
    const to = ctx.verticals[0] === from ? ctx.verticals[1]! : ctx.verticals[0]!;
    if (
      from.kind !== "stair" ||
      to.kind !== "stair" ||
      from.dir !== "down" ||
      to.dir !== "up" ||
      from.id === to.id ||
      isBlockStair(from) ||
      isBlockStair(to)
    )
      return [];
    const run = withStepMeter(0, () => transfer(ctx, from, to));
    noteAnalysisSteps(Math.min(run.used, MAX_EVAL_STEPS));
    if ("signal" in run) {
      ctx.skip("stair-budget");
      return [];
    }
    return run.value;
  },
};
