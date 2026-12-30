/**
 * Passage steps between rooms at different floors.
 *
 * Silent on a plan whose rooms share one floor and whose passages write no `steps`.
 * Reachability is unchanged: these rules advise, they do not close a way through.
 */

import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { doorLeaves } from "../../geometry.js";
import { pointInPolygon } from "../../geometry/polygon.js";
import { rectsOverlap, type BBox } from "../../geometry/rect.js";
import { sectorIntersectsRect } from "../../geometry/swing-overlap.js";
import { passageRing } from "../../passage-steps.js";
import type { RFurniture, RRoom } from "../../ir.js";
import { floorOffsetOf } from "../../floor-offset.js";
import type { LintContext, LintRule } from "../context.js";
import { mm } from "../measure.js";

const boxOf = (pts: readonly Point[]): BBox | undefined => {
  if (pts.length === 0) return undefined;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
};

const furnBox = (f: RFurniture): BBox => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });

/** Steps that leave the lower room, or stand in furniture or a door swing. */
export const passageStepsFit: LintRule = {
  name: "passage-steps-fit",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_PASSAGE_STEPS_NO_FIT", "W_PASSAGE_STEPS_CLASH"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    const rooms = new Map(ctx.rooms.map((r) => [r.id, r]));
    for (const p of ctx.connectors) {
      const ring = passageRing(p);
      if (ring.length === 0 || !p.passage) continue;
      const lower = rooms.get(p.passage.lower);
      if (lower && ring.some((pt) => !pointInPolygon(pt.x, pt.y, roomRingOf(lower)))) {
        out.push({
          severity: "warning",
          code: "W_PASSAGE_STEPS_NO_FIT",
          ...ctx.at(p),
          message: `The steps of ${p.kind} "${p.id}" reach ${mm((p.passage.risers! - 1) * p.passage.going!)} mm into ${ctx.nameOf(lower)}, past its floor.`,
          hints: [`Shorten the \`going\`, or use fewer risers only if each stays within the riser limit.`],
        });
      }
      const box = boxOf(ring);
      if (!box) continue;
      const hitFurn = ctx.furniture.find((f) => rectsOverlap(box, furnBox(f)));
      const hitDoor = ctx.doors.find((d) => {
        if (d.id === p.id || !d.host) return false;
        return doorLeaves(d).some((leaf) => sectorIntersectsRect(leaf, box, 0));
      });
      if (hitFurn || hitDoor) {
        const what = hitFurn ? `furniture "${hitFurn.id}"` : `the swing of door "${hitDoor!.id}"`;
        out.push({
          severity: "warning",
          code: "W_PASSAGE_STEPS_CLASH",
          ...ctx.at(p),
          message: `The steps of ${p.kind} "${p.id}" overlap ${what}.`,
          hints: [`Move ${what} clear of the steps, or move the passage.`],
        });
      }
    }
    return out;
  },
};

function roomRingOf(r: RRoom): Point[] {
  if (r.poly) return r.poly;
  const { x, y } = r.at;
  const { w, h } = r.size;
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

/** A floor difference above the riser limit, with no steps declared. */
export const passageNoSteps: LintRule = {
  name: "passage-no-steps",
  family: "stairs",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_PASSAGE_NO_STEPS"],
  check(ctx: LintContext): Diagnostic[] {
    const max = ctx.rules.stairDrawnMaxRiseMm;
    if (max === null || !(max > 0)) return [];
    const out: Diagnostic[] = [];
    for (const p of ctx.connectors) {
      const g = p.passage;
      if (g?.kind !== "threshold" || !(g.rise > max)) continue;
      const need = Math.ceil(g.rise / max);
      out.push({
        severity: "warning",
        code: "W_PASSAGE_NO_STEPS",
        ...ctx.at(p),
        message: `${p.kind === "door" ? "Door" : "Opening"} "${p.id}" joins floors ${mm(g.rise)} mm apart, above ${mm(max)}, and writes no \`steps\`.`,
        hints: [
          `Write \`steps risers ${need} going 300\` on the passage, or bring the two floors within ${mm(max)} mm.`,
        ],
      });
    }
    return out;
  },
};

/** Under the accessibility profile, a reachable room with no step-free route from an entrance. */
export const stepFreeRoute: LintRule = {
  name: "step-free-route",
  family: "reachability",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_ROOM_NO_STEP_FREE_ROUTE"],
  check(ctx: LintContext): Diagnostic[] {
    if (!ctx.rules.stepFreeRoute) return [];
    const graph = ctx.access();
    const open = graph.edges.filter((e) => !e.ambiguous && e.transition === undefined);
    const seen = new Set<string>();
    const queue: string[] = [];
    for (const e of open) {
      if (!e.exterior) continue;
      const room = e.between.find((id) => ctx.rooms.some((r) => r.id === id));
      if (!room) continue;
      const r = ctx.rooms.find((x) => x.id === room);
      if (!r || floorOffsetOf(r) !== 0) continue;
      if (!seen.has(room)) {
        seen.add(room);
        queue.push(room);
      }
    }
    for (const id of ctx.building.arrivalRooms) {
      const r = ctx.rooms.find((x) => x.id === id);
      if (r && floorOffsetOf(r) === 0 && !seen.has(id)) {
        seen.add(id);
        queue.push(id);
      }
    }
    while (queue.length > 0) {
      const id = queue.pop()!;
      for (const e of open) {
        if (e.exterior) continue;
        const [a, b] = e.between;
        const next = a === id ? b : b === id ? a : undefined;
        if (!next || seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    const out: Diagnostic[] = [];
    for (const room of graph.rooms) {
      if (!room.reachable || seen.has(room.id)) continue;
      const r = ctx.rooms.find((x) => x.id === room.id);
      if (!r) continue;
      out.push({
        severity: "warning",
        code: "W_ROOM_NO_STEP_FREE_ROUTE",
        ...ctx.at(r),
        message: `${ctx.nameOf(r)} is reachable, and no step-free route from an entrance reaches it.`,
        hints: [`Give the route a passage at the same floor, or accept the step under this advisory profile.`],
      });
    }
    return out;
  },
};

/** Passage risers above the stair riser limit. Called from `stair-riser-too-high`. */
export function passageRisersTooHigh(ctx: LintContext, max: number): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const p of ctx.connectors) {
    const g = p.passage;
    if (g?.kind !== "steps" || g.risers === undefined) continue;
    const riser = g.rise / g.risers;
    if (!(riser > max)) continue;
    const need = Math.ceil(g.rise / max);
    out.push({
      severity: "warning",
      code: "W_STAIR_RISER_TOO_HIGH",
      ...ctx.at(p),
      message: `The steps of ${p.kind} "${p.id}" climb ${mm(g.rise)} mm on ${g.risers} ${g.risers === 1 ? "riser" : "risers"} of ${mm(riser)}, above ${mm(max)}.`,
      hints: [`Write \`risers ${need}\` so each riser is at most ${mm(max)} mm.`],
    });
  }
  return out;
}
