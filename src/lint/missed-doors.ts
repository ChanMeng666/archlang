/**
 * The hints that name a door or opening a room has already, whose point joins it to nothing across a thick wall (card
 * RM9.141). Shared by `W_ROOM_DISCONNECTED` (its only one) and `W_ROOM_UNREACHABLE` (it has another, to a room that is
 * cut off too): asking for one more door alone would hide it.
 */

import { an } from "../article.js";
import { openingReach } from "../analyze/connectors.js";
import { missedRooms } from "../analyze/connector-checks.js";
import type { WallSegment } from "../geometry.js";
import { wallRef } from "../wall-ref.js";
import type { LintContext } from "./context.js";
import { mm } from "./measure.js";

/** Per storey, by its segments: read once, and only when a room is reported. */
const MISSED = new WeakMap<readonly WallSegment[], ReadonlyMap<string, readonly string[]>>();

/** The hints for room `id`, one per such connector, in source order; none for a room with none. */
export function missedDoorHints(ctx: LintContext, id: string): readonly string[] {
  let by = MISSED.get(ctx.wallSegs);
  if (!by) {
    by = readMissed(ctx);
    MISSED.set(ctx.wallSegs, by);
  }
  return by.get(id) ?? [];
}

function readMissed(ctx: LintContext): Map<string, string[]> {
  const { connectors, ir, nameOf, roomRects, rooms, rules } = ctx;
  const by = new Map<string, string[]>();
  const names = new Map(rooms.map((r) => [r.id, nameOf(r)]));
  for (const c of connectors) {
    const of = missedRooms(c, roomRects, rules.tolMm);
    if (!of) continue;
    const [a, b] = of.map((id) => names.get(id));
    const host = c.host!;
    const tol = `${mm(openingReach(c, rules.tolMm))} mm`;
    const hint =
      `Its ${c.kind} "${c.id}" stands in ${wallRef(ir.walls, host)} between ${a} and ${b} but does not join them: ${an(c.kind)} joins the rooms within ${tol} of its point, and that wall is ${mm(host.thickness)} mm thick.` +
      ` Draw both rooms to within ${tol} of the wall's centreline, and the ${c.kind} on it.`;
    for (const id of of) {
      const own = by.get(id) ?? [];
      own.push(hint);
      by.set(id, own);
    }
  }
  return by;
}
