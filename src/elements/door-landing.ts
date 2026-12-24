/**
 * `door … on <stair>.landing [<n>]`: the door stands on a landing of a turning stair, not on the
 * storey's floor (card RM9.478).
 *
 * The landing's height is never written: it is the stair's own ({@link landingRise}), the level
 * `describe --facts stairs` reports, so a change to the stair moves the door. The door is written on
 * the storey the stair climbs from (`dir up`) and its `head` stays the height of the doorway itself.
 *
 * Stairs resolve after doors, so the clause is noted at resolve ({@link noteLanding}) and settled
 * after the group's last pass ({@link settleLanding}), in the frame it is written in. The settled door
 * carries `on`, `sill` and `head`; one that is refused (`E_DOOR_LANDING`) stays a door on the floor.
 *
 * Settling charges the step meter one step per element of the door's group, before it looks at them.
 */

import type { DoorNode } from "../ast.js";
import type { TailClause } from "../clause-order.js";
import { hostHeightAuthored, hostWallHeight } from "../datum.js";
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps } from "../expr.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor, ResolvedElement, RStair, RStairPiece } from "../ir.js";
import { fmt3, fmtMessage } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { drawnRisers, landingRise, rectOfPiece, risersBelow } from "../stair-rise.js";
import { isBlockStair } from "../vertical.js";

type OnLanding = NonNullable<DoorNode["landing"]>;

const SUFFIX = ".landing";

/** The clause, read only as `on <name>.landing` on the statement's own line, so a binding or a
 *  component named `on` or `landing` parses as it did. It looks at the tokens, not through
 *  `isKeyword`, which would add `on` to what a syntax error after any door says it expected. */
export function landingClause(ctx: ParseCtx, rank: number, keep: (on: OnLanding) => void): TailClause {
  return {
    word: "on",
    rank,
    at: () => {
      const name = ctx.peek(1);
      return (
        ctx.peek().type === "ident" &&
        ctx.peek().value === "on" &&
        name.type === "ident" &&
        name.value.endsWith(SUFFIX) &&
        name.line === ctx.peek(-1).line
      );
    },
    read(first) {
      const { start, line } = ctx.next();
      const stair = ctx.next().value.slice(0, -SUFFIX.length);
      const t = ctx.peek();
      const n = t.type === "number" && t.line === line ? { n: ctx.next().num! } : {};
      if (first) keep({ stair, ...n, span: { start, end: ctx.peek(-1).end } });
    },
  };
}

type Settle = (own: readonly ResolvedElement[], diag: (d: Diagnostic) => void) => void;
const noted = new WeakMap<ResolvedElement, Settle>();

/** Settle the door noted at its resolve; nothing for any other door. */
export const settleLanding = (d: ResolvedElement, own: Parameters<Settle>[0], diag: Parameters<Settle>[1]): void =>
  noted.get(d)?.(own, diag);

/** Does one face of the door's wall touch an edge of `l`, `slack` off at most, along the whole doorway? */
function against(d: RDoor, l: RStairPiece, slack: number): boolean {
  const s = d.host;
  if (!s || s.arc) return false;
  const r = rectOfPiece(l);
  const [c, deep, u, wide] = s.a.y === s.b.y ? (["y", "h", "x", "w"] as const) : (["x", "w", "y", "h"] as const);
  const t = s.thickness / 2;
  const gap = Math.min(Math.abs(s.a[c] + t - r[c]), Math.abs(s.a[c] - t - r[c] - r[deep]));
  const half = r[wide] / 2;
  return s.a[c] === s.b[c] && gap <= slack && Math.abs(d.at[u] - r[u] - half) + d.width / 2 <= half + VERTEX_EPS;
}

/**
 * Note that `d` is to stand on its landing once the group's stairs have resolved, or be told why it
 * cannot (`E_DOOR_LANDING`). Charged before it looks: one step per element of its group. The wall's
 * face may stand off the landing by half a `grid`, at least 1 mm, as the foot of outdoor steps may
 * (`lowerLandings`). The doorway may pass its host wall's top into the storey above, unless that wall
 * writes a `height` below the storey's.
 */
export function noteLanding(d: RDoor, on: OnLanding, ctx: ResolveCtx): void {
  const rise = ctx.storeyHeight;
  const slack = Math.max(1, ctx.grid / 2);
  const wall = hostWallHeight(d.host, ctx.walls, rise);
  const low = wall < rise && hostHeightAuthored(d.host, ctx.walls);
  const { stair: id, span } = on;
  noted.set(d, (own, diag) => {
    chargeSteps(1 + own.length);
    const say = (why: string, hint: string) => ({
      severity: "error" as const,
      message: `Door "${d.id}" on "${id}${SUFFIX}": ${why}`,
      span,
      hints: [hint],
    });
    const refuse = (why: string, hint: string): void => diag({ code: "E_DOOR_LANDING", ...say(why, hint) });
    const v = own.find((e): e is RStair => e.kind === "stair" && e.id === id);
    if (!v || !isBlockStair(v)) {
      // A turning stair that was refused keeps no pieces and no width: its own error is the report.
      if (v?.width !== 0)
        refuse(
          "no turning stair here has that id",
          "Name a stair with a `landing`, written on this storey and in the door's own component.",
        );
      return;
    }
    if (v.dir === "down")
      return refuse("the stair is `dir down` here", "Write the door on the storey below, where it is `dir up`.");
    const count = v.landings.length;
    const n = on.n ?? (count === 1 ? 1 : 0);
    const landing = v.landings[n - 1];
    if (!landing)
      return refuse(
        `the stair's landings are numbered 1 to ${count}`,
        `Write which, counted as you climb: \`on ${id}${SUFFIX} ${count}\`.`,
      );
    if (landing.winders !== undefined) return refuse("that landing is `winders`", "Name a level landing.");
    if (!against(d, landing, slack)) {
      const { at, size } = landing;
      return refuse(
        "the wall does not touch the landing along the whole doorway",
        `The landing is \`at (${fmtMessage(at.x)},${fmtMessage(at.y)}) size ${fmtMessage(size.w)}x${fmtMessage(size.h)}\`: put a face of the wall on its edge, and the doorway between the edge's ends.`,
      );
    }
    const sill = landingRise(risersBelow(v)[n - 1]!, rise, drawnRisers(v));
    const head = sill + d.head;
    if (low && head > wall)
      return diag({
        code: "E_OPENING_ABOVE_WALL",
        ...say(
          `its head is at ${fmt3(head)} mm but its host wall is only ${fmtMessage(wall)} mm tall`,
          "Raise the host wall's own `height`, or lower this `head`.",
        ),
      });
    d.on = { stair: id, landing: n };
    d.sill = sill;
    d.head = head;
  });
}
