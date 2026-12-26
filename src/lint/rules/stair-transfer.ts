/**
 * A room may straddle a solid partition. The building graph can then relay an arrival
 * to the next flight even though the two landings are on separate pieces of floor.
 * Only judge an unambiguous change of stairs. Neither a missing circulation measurement
 * nor a failed walk on the body-eroded, furnished nav grid proves that separation.
 * A per-storey step meter charges the scans and coordinate sort before each runs,
 * then reserves the painting and flood work before allocating the grid.
 */
import { oppositeSide } from "../../algebra/d4.js";
import { neighbours4 } from "../../analyze/grid.js";
import { DOOR_HEAD } from "../../datum.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps } from "../../expr.js";
import { segmentsOfWall } from "../../geometry.js";
import { loopBBox, openingCut, PointInterner } from "../../geometry/band.js";
import { boxesMeet, type GridBox } from "../../geometry/grid-index.js";
import { rectsOverlap } from "../../geometry/rect.js";
import type { RStair } from "../../ir.js";
import { isBlockStair, tailEdge, type RVertical } from "../../vertical.js";
import type { LintContext, LintRule } from "../context.js";
import { meterStorey } from "../storey-steps.js";
import { beyond, rectOf, type StairFacts, storeyStairs } from "../stair-facts.js";
import { hasWalkGrid } from "./circulation-facts.js";
import { lowParts, STAIR_HEADROOM_MM } from "./stairs.js";
import { echoLabel } from "../../element-name.js";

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

// One straight piece each. The arrival is a well. The rising flight keeps its
// entire boarding edge but leaves the floor under its high end open.
function obstacle(f: StairFacts, ctx: LintContext): GridBox {
  const { x, y, w, h } = lowParts(f, STAIR_HEADROOM_MM, ctx)[0]!;
  return { minX: x, minY: y, maxX: x + w, maxY: y + h };
}

/** Whether a run's flight is as wide as its box: beside a narrower one there can be floor to walk on. */
const fillsBox = (v: RStair): boolean => {
  const edge = tailEdge(v);
  return v.width >= (edge === "top" || edge === "bottom" ? v.size.w : v.size.h);
};

/**
 * Whether the arriving run takes its whole box out of this floor. The drawn voids decide: one piece
 * over all of the box does, and a void that opens only part of it leaves floor over the low end to
 * walk on. With no void there (`W_STAIR_NO_VOID` has its say) the flight itself must fill the box.
 */
function wellClosed(v: RStair, ctx: LintContext): boolean {
  const box = rectOf(v);
  const over = ctx.voids.map(rectOf).filter((r) => rectsOverlap(r, box));
  if (!over.length) return fillsBox(v);
  return over.some((r) => r.x <= box.x && r.y <= box.y && r.x + r.w >= box.x + box.w && r.y + r.h >= box.y + box.h);
}

/**
 * Give a point walker MORE ways through than the plan allows. Ignore room boundaries,
 * furniture and other holes, leave the entire outside connected, and remove EVERY
 * segment a door or opening cuts. Joinery subtracts the cut from the union of walls.
 * Its box is exact on orthogonal hosts and errs towards more passage on other hosts.
 * Every positive gap survives: consecutive distinct face coordinates delimit an open
 * strip, however narrow. No sampling, snapping, clearance radius or epsilon.
 */
function separated(ctx: LintContext, from: StairFacts, to: StairFacts): boolean {
  const n = ctx.wallSegs.length + 2;
  // Each opening can scan every segment to find its host, then meet every
  // segment again. Reserve both scans, wall reads and sorting both axes.
  chargeSteps(
    ctx.ir.walls.length +
      ctx.connectors.length +
      n * (2 * ctx.wallOpenings.length + 8 + 4 * Math.ceil(Math.log2(2 * n))),
  );
  if (ctx.connectors.some((c) => !c.host)) return false;
  const cuts: GridBox[] = [];
  for (const wall of ctx.ir.walls) {
    for (const op of wall.openings) {
      if (op.kind === "window") continue;
      const cut = openingCut(wall, op, new PointInterner());
      if (!cut) return false;
      cuts.push(loopBBox(cut));
    }
  }
  const a = obstacle(from, ctx),
    b = obstacle(to, ctx);
  const solids = [a, b];
  // As in open-shell, a parapet is insufficient evidence of a closed wall.
  for (const s of ctx.ir.walls.filter((w) => w.height >= DOOR_HEAD).flatMap(segmentsOfWall)) {
    const vertical = s.a.x === s.b.x;
    const horizontal = s.a.y === s.b.y;
    if (s.arc || vertical === horizontal) continue;
    const dx = vertical ? s.thickness / 2 : 0;
    const dy = horizontal ? s.thickness / 2 : 0;
    const r = {
      minX: Math.min(s.a.x, s.b.x) - dx,
      maxX: Math.max(s.a.x, s.b.x) + dx,
      minY: Math.min(s.a.y, s.b.y) - dy,
      maxY: Math.max(s.a.y, s.b.y) + dy,
    };
    if (cuts.some((c) => boxesMeet(c, r))) continue;
    solids.push(r);
  }
  const axis = (ends: number[]) => [...new Set(ends)].sort((x, y) => x - y);
  const xs = axis(solids.flatMap((r) => [r.minX, r.maxX]));
  const ys = axis(solids.flatMap((r) => [r.minY, r.maxY]));
  // Cell i is just BEFORE coordinate i. One free strip surrounds the whole arrangement.
  const nx = xs.length + 1,
    ny = ys.length + 1;
  // Upper bound for painting, the two edge reads and a single four-neighbour flood.
  chargeSteps(nx * ny * (solids.length + 10));
  const closed = new Uint8Array(nx * ny);
  for (const r of solids) {
    const x0 = xs.indexOf(r.minX) + 1,
      x1 = xs.indexOf(r.maxX) + 1;
    const y0 = ys.indexOf(r.minY) + 1,
      y1 = ys.indexOf(r.maxY) + 1;
    for (let y = y0; y < y1; y++) closed.fill(1, y * nx + x0, y * nx + x1);
  }
  // Use the whole edge even where a flight is narrower than its footprint.
  function front(r: GridBox, edge: ReturnType<typeof tailEdge>): number[] {
    const cells: number[] = [];
    const x0 = xs.indexOf(r.minX),
      x1 = xs.indexOf(r.maxX);
    const y0 = ys.indexOf(r.minY),
      y1 = ys.indexOf(r.maxY);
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
  const goal = front(b, tailEdge(to.v));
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
  const { shaftNeighbours, reachableLevels } = ctx.building;
  // Where the shafts stand, the room a person only comes back down to included: the stair on up
  // lands back in its own room from the floor above, which is no arrival (`roomsArrivedIn`).
  const arrivalRooms = ctx.building.shaftRooms ?? ctx.building.arrivalRooms;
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
  chargeSteps(2 * links.length + ctx.rooms.length + 3 * ctx.voids.length + 2 * arrivalRooms.length + 1);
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
  const foot = facts.stairs.find((s) => s.v === to)!;
  if (ctx.voids.some((v) => rectsOverlap(rectOf(v), zone)) || !wellClosed(from, ctx) || !fillsBox(to)) return [];
  if (!separated(ctx, head, foot)) return [];
  const room = arrivalRooms.length === 1 ? ctx.rooms.find((r) => r.id === arrivalRooms[0]) : undefined;
  const where = room?.label ? `In "${echoLabel(room)}" on` : "On";
  return [
    {
      code: "W_STAIR_NO_TRANSFER",
      severity: "warning",
      ...ctx.at(to),
      message: `${where} level ${ctx.ir.level}, walls block the way from the stair arriving from level ${below.level} to the stair up to level ${above.level}.`,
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
  category: "suspicious",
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
    const run = meterStorey(ctx.building.planSteps, 0, () => transfer(ctx, from, to));
    if (run.stop) {
      ctx.skip(run.stop === "budget" ? "stair-budget" : run.stop);
      return [];
    }
    return run.value;
  },
};
