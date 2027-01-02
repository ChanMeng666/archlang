/**
 * Per-room floor offsets: `room … floor_offset <mm>`, signed, relative to the storey floor.
 * Charges the step meter only when a room wrote the clause.
 */

import { chargeSteps, type Expr } from "./expr.js";
import { evaluateIn } from "./evaluator.js";
import { MAX_HEIGHT, STOREY_HEIGHT } from "./datum.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { roomRing } from "./geometry/room-ring.js";
import { polygonsOverlap } from "./geometry/polygon.js";
import type { RRoom } from "./ir/types.js";
import { fmtMessage } from "./num-format.js";
import type { ParseCtx, ResolveCtx } from "./registry.js";
import { isClause, type TailClause } from "./clause-order.js";

/** The resolved offset of a room, 0 when the clause was omitted. */
export const floorOffsetOf = (r: { floorOffset?: number }): number => r.floorOffset ?? 0;

/** Did a room that stands on this storey write `floor_offset`? One that did lists every room of the storey. */
export const storeyHasFloorOffsets = (rooms: readonly { floorOffset?: number }[]): boolean =>
  rooms.some((r) => r.floorOffset !== undefined);

/**
 * `floor_offset <mm>` on a room line. The word and its value stand on one line, and the
 * word is never read before `=` or `(`, so a binding or a call of that name stays itself.
 */
export function floorOffsetClause(
  ctx: ParseCtx,
  rank: number,
  node: { floorOffset?: Expr; floorOffsetSpan?: Span },
): TailClause {
  return {
    word: "floor_offset",
    rank,
    at: () => isClause(ctx, "floor_offset"),
    read(keep) {
      const kw = ctx.next();
      const value = ctx.parseExpr();
      if (!keep) return;
      node.floorOffset = value;
      node.floorOffsetSpan = ctx.spanFrom(kw.start);
    },
  };
}

/**
 * Evaluate and hold a written offset. A refused value is dropped: the room keeps the
 * storey floor, and the diagnostic names the clause.
 */
export function resolveFloorOffset(
  n: { floorOffset?: Expr; floorOffsetSpan?: Span; span?: Span },
  id: string,
  ctx: ResolveCtx,
): number | undefined {
  if (n.floorOffset === undefined) return undefined;
  const span = n.floorOffsetSpan ?? n.span;
  const value = evaluateIn(ctx, n.floorOffset);
  const refuse = (why: string): undefined => {
    ctx.diag({
      severity: "error",
      code: "E_ROOM_FLOOR_OFFSET",
      message: `Room "${id}": ${why}`,
      span,
    });
    return undefined;
  };
  if (!Number.isFinite(value)) return refuse(`\`floor_offset\` is ${fmtMessage(value)}`);
  if (Math.abs(value) > MAX_HEIGHT)
    return refuse(`\`floor_offset\` ${fmtMessage(value)} mm is beyond ±${MAX_HEIGHT} mm, the limit of every height`);
  // A sunken floor takes nothing from the storey, so only a raised one is held to its height.
  if (value >= ctx.storeyHeight)
    return refuse(
      `\`floor_offset\` ${fmtMessage(value)} mm is not below the storey height of ${fmtMessage(ctx.storeyHeight)} mm` +
        (ctx.storeyHeight === STOREY_HEIGHT ? ", the default where no `height` is written" : ""),
    );
  return value;
}

/**
 * Overlapping rooms at different floors: an error, never a guessed floor. Every pair looked at is charged, and
 * the pairs past the first `listed` are counted in one line, as `W_ROOM_OVERLAP` counts its own.
 */
export function checkFloorOffsetOverlaps(
  rooms: readonly RRoom[],
  diagnostics: { push(d: Diagnostic): void },
  listed: number,
): void {
  if (!storeyHasFloorOffsets(rooms)) return;
  const placed = rooms.filter((r) => !r._unplaced);
  chargeSteps(placed.length);
  let found = 0;
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i]!;
    chargeSteps(placed.length - 1 - i);
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j]!;
      if (floorOffsetOf(a) === floorOffsetOf(b)) continue;
      const ba = { x: a.at.x, y: a.at.y, w: a.size.w, h: a.size.h };
      const bb = { x: b.at.x, y: b.at.y, w: b.size.w, h: b.size.h };
      const boxes = ba.x < bb.x + bb.w && bb.x < ba.x + ba.w && ba.y < bb.y + bb.h && bb.y < ba.y + ba.h;
      if (!boxes) continue;
      const overlap =
        a.poly || b.poly
          ? polygonsOverlap(roomRing(a), roomRing(b), 1, !!(a.edges || b.edges), !a._ringRefused && !b._ringRefused)
          : true;
      if (!overlap) continue;
      found++;
      if (found > listed) continue;
      diagnostics.push({
        severity: "error",
        code: "E_ROOM_FLOOR_OFFSET_OVERLAP",
        message: `Rooms "${a.id}" and "${b.id}" overlap at different floor offsets (${fmtMessage(floorOffsetOf(a))} mm and ${fmtMessage(floorOffsetOf(b))} mm)`,
        span: a.span ?? b.span,
      });
    }
  }
  if (found > listed)
    diagnostics.push({
      severity: "error",
      code: "E_ROOM_FLOOR_OFFSET_OVERLAP",
      message: `…and ${found - listed} more room pairs overlap at different floor offsets (first ${listed} listed)`,
    });
}
