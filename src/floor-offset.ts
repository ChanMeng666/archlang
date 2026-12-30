/**
 * Per-room floor offsets: `room … floor_offset <mm>`, signed, relative to the storey floor.
 * Charges the step meter only when a room wrote the clause.
 */

import type { PlanNode, Statement } from "./ast.js";
import { chargeSteps, type Expr } from "./expr.js";
import { evaluateIn } from "./evaluator.js";
import type { Span } from "./diagnostics.js";
import { roomRing } from "./geometry/room-ring.js";
import { polygonsOverlap } from "./geometry/polygon.js";
import type { RRoom } from "./ir/types.js";
import { fmtMessage, MODEL_RANGE_MM } from "./num-format.js";
import type { ParseCtx, ResolveCtx } from "./registry.js";
import { isClause, type TailClause } from "./clause-order.js";

/** The resolved offset of a room, 0 when the clause was omitted. */
export const floorOffsetOf = (r: { floorOffset?: number }): number => r.floorOffset ?? 0;

/** Did this plan write `floor_offset` on any room, including a strip child or a component? */
export function plansAuthorFloorOffsets(plan: PlanNode): boolean {
  for (const def of plan.components.values()) if (bodyAuthorsFloorOffsets(def.body)) return true;
  return bodyAuthorsFloorOffsets(plan.body);
}

function bodyAuthorsFloorOffsets(body: readonly Statement[]): boolean {
  for (const s of body) if (statementAuthorsFloorOffsets(s)) return true;
  return false;
}

function statementAuthorsFloorOffsets(s: Statement): boolean {
  switch (s.kind) {
    case "room":
      return s.floorOffset !== undefined;
    case "strip":
      return s.rooms.some((r) => r.floorOffset !== undefined);
    case "level":
    case "zone":
    case "for":
    case "while":
      return bodyAuthorsFloorOffsets(s.body);
    case "if":
      return bodyAuthorsFloorOffsets(s.then) || (s.else !== undefined && bodyAuthorsFloorOffsets(s.else));
    default:
      return false;
  }
}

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
  if (Math.abs(value) > MODEL_RANGE_MM)
    return refuse(`\`floor_offset\` ${fmtMessage(value)} mm is outside the modelling range`);
  if (Math.abs(value) >= ctx.storeyHeight)
    return refuse(
      `\`floor_offset\` ${fmtMessage(value)} mm is at least the storey height ${fmtMessage(ctx.storeyHeight)} mm`,
    );
  if (!(ctx.storeyHeight - value > 0))
    return refuse(`\`floor_offset\` ${fmtMessage(value)} mm leaves no clear height below the storey`);
  return value;
}

/** Overlapping rooms at different floors: an error, never a guessed floor. */
export function checkFloorOffsetOverlaps(
  rooms: readonly RRoom[],
  diagnostics: { push(d: import("./diagnostics.js").Diagnostic): void },
): void {
  if (!rooms.some((r) => r.floorOffset !== undefined)) return;
  const placed = rooms.filter((r) => !r._unplaced);
  chargeSteps(placed.length);
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i]!;
    for (let j = i + 1; j < placed.length; j++) {
      const b = placed[j]!;
      if (floorOffsetOf(a) === floorOffsetOf(b)) continue;
      chargeSteps(1);
      const ba = { x: a.at.x, y: a.at.y, w: a.size.w, h: a.size.h };
      const bb = { x: b.at.x, y: b.at.y, w: b.size.w, h: b.size.h };
      const boxes = ba.x < bb.x + bb.w && bb.x < ba.x + ba.w && ba.y < bb.y + bb.h && bb.y < ba.y + ba.h;
      if (!boxes) continue;
      const overlap =
        a.poly || b.poly
          ? polygonsOverlap(roomRing(a), roomRing(b), 1, !!(a.edges || b.edges), !a._ringRefused && !b._ringRefused)
          : true;
      if (!overlap) continue;
      diagnostics.push({
        severity: "error",
        code: "E_ROOM_FLOOR_OFFSET_OVERLAP",
        message: `Rooms "${a.id}" and "${b.id}" overlap at different floor offsets (${fmtMessage(floorOffsetOf(a))} mm and ${fmtMessage(floorOffsetOf(b))} mm)`,
        span: a.span ?? b.span,
      });
    }
  }
}

/** How many primitives the change-of-level lines may emit: an upper bound for the drawing budget. */
export function levelChangeUnits(ir: { elements: readonly { kind: string; floorOffset?: number }[] }): number {
  const rooms = ir.elements.filter((e) => e.kind === "room");
  if (!rooms.some((r) => r.floorOffset !== undefined)) return 0;
  const passages = ir.elements.filter((e) => e.kind === "door" || e.kind === "opening").length;
  return rooms.length * 4 + passages;
}
