/**
 * `door … on <stair>.landing [<n>]`: the door stands on a landing of a turning stair, not on the
 * storey's floor (card RM9.478, issue #2261).
 *
 * The landing's height is never written: it is the stair's own ({@link landingRise}), the level
 * `describe --facts stairs` reports, so a change to the stair moves the door. The door is written on
 * the storey the stair climbs from (`dir up`) and its `head` stays the height of the doorway itself.
 *
 * Stairs resolve after doors, so the clause is noted at resolve ({@link noteLanding}) and settled
 * after the group's last pass ({@link settleLanding}), in the frame it is written in. The settled door
 * carries `on`, `sill` and `head`; one that is refused (`E_DOOR_LANDING`) stays a door on the floor.
 */

import type { DoorNode } from "../ast.js";
import type { TailClause } from "../clause-order.js";
import { hostHeightAuthored, hostWallHeight } from "../datum.js";
import type { Diagnostic } from "../diagnostics.js";
import { chargeSteps } from "../expr.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import type { RDoor, ResolvedElement, RStair, RStairPiece } from "../ir.js";
import { fmtMessage } from "../num-format.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";
import { drawnRisers, landingRise, rectOfPiece, risersBelow } from "../stair-rise.js";
import { isBlockStair } from "../vertical.js";

type OnLanding = NonNullable<DoorNode["landing"]>;

const SUFFIX = ".landing";

/** The clause, read only as `on <name>.landing` on the statement's own line, so a binding or a
 *  component named `on` or `landing` parses as it did. */
export function landingClause(ctx: ParseCtx, rank: number, keep: (on: OnLanding) => void): TailClause {
  return {
    word: "on",
    rank,
    at: () => {
      const { line } = ctx.peek(-1);
      const name = ctx.peek(1);
      return (
        ctx.isKeyword("on") &&
        ctx.peek().line === line &&
        name.type === "ident" &&
        name.line === line &&
        name.value.endsWith(SUFFIX)
      );
    },
    read(first) {
      const { start, line } = ctx.next();
      const stair = ctx.next().value.slice(0, -SUFFIX.length);
      const t = ctx.peek();
      const n = t.type === "number" && t.line === line ? ctx.next().num : undefined;
      if (first) keep({ stair, ...(n !== undefined ? { n } : {}), span: { start, end: ctx.peek(-1).end } });
    },
  };
}

/** What the settling of one door needs from its resolve. */
interface Noted {
  on: OnLanding;
  rise: number;
  /** How far the wall's face may stand off the landing: half a `grid`, at least 1 mm, as the foot of
   *  outdoor steps may (`lowerLandings`). */
  slack: number;
  /** The host wall's own `height`, where it writes one below the storey's. */
  low?: number;
  /** The placement was refused: that error is the report. */
  silent: boolean;
}
const noted = new WeakMap<ResolvedElement, Noted>();

export function noteLanding(d: RDoor, on: OnLanding, ctx: ResolveCtx, silent: boolean): void {
  const rise = ctx.storeyHeight;
  const h = hostWallHeight(d.host, ctx.walls, rise);
  const low = h < rise && hostHeightAuthored(d.host, ctx.walls) ? { low: h } : {};
  noted.set(d, { on, rise, slack: Math.max(1, ctx.grid / 2), silent, ...low });
}

/** Does one face of the door's wall stand against an edge of `l`, the whole doorway within the edge? */
function against(d: RDoor, l: RStairPiece, slack: number): boolean {
  const s = d.host;
  if (!s || s.arc) return false;
  const r = rectOfPiece(l);
  const flat = s.a.y === s.b.y;
  if (!flat && s.a.x !== s.b.x) return false;
  const [line, near, far] = flat ? [s.a.y, r.y, r.y + r.h] : [s.a.x, r.x, r.x + r.w];
  const [mid, lo, hi] = flat ? [d.at.x, r.x, r.x + r.w] : [d.at.y, r.y, r.y + r.h];
  const t = s.thickness / 2;
  return (
    (Math.abs(line + t - near) <= slack || Math.abs(line - t - far) <= slack) &&
    mid - d.width / 2 >= lo - VERTEX_EPS &&
    mid + d.width / 2 <= hi + VERTEX_EPS
  );
}

/** Stand the door on its landing, or say why it cannot (`E_DOOR_LANDING`). Charged before it looks: one
 *  step per element of its group. */
export function settleLanding(d: RDoor, own: readonly ResolvedElement[], diag: (d: Diagnostic) => void): void {
  const note = noted.get(d);
  if (!note || note.silent) return;
  chargeSteps(1 + own.length);
  const { on, rise, slack, low } = note;
  const { stair: id, span } = on;
  const refuse = (why: string, hint: string): void =>
    diag({
      severity: "error",
      code: "E_DOOR_LANDING",
      message: `Door "${d.id}" stands \`on ${id}${SUFFIX}\`, ${why}`,
      span,
      hints: [hint],
    });
  const v = own.find((e): e is RStair => e.kind === "stair" && e.id === id);
  if (!v || !isBlockStair(v)) {
    // A turning stair that was refused keeps no pieces and no width: its own error is the report.
    if (v?.width === 0) return;
    return refuse(
      v ? "but that stair is one straight flight" : "but no stair here has that id",
      "Name a turning stair (`stair … { flight … landing … flight … }`) written on this storey, in the same component if it is in one.",
    );
  }
  if (v.dir === "down")
    return refuse(
      "but that stair is `dir down` on this storey",
      "Write the door on the storey below, where the stair is `dir up`: its threshold is within that storey's walls.",
    );
  const count = v.landings.length;
  const n = on.n ?? (count === 1 ? 1 : 0);
  const landing = v.landings[n - 1];
  if (!landing)
    return refuse(
      on.n === undefined ? `which has ${count} landings` : `but it has no landing ${fmtMessage(on.n)}`,
      count === 0
        ? "Give the stair a landing."
        : `Write \`on ${id}${SUFFIX} <n>\`, n from 1 to ${count}, counted as a person climbs.`,
    );
  if (landing.winders !== undefined)
    return refuse("but that landing is winders", "Name a level landing: tapered steps have no floor to stand on.");
  if (!against(d, landing, slack)) {
    const { x, y, w, h } = rectOfPiece(landing);
    const m = fmtMessage;
    return refuse(
      "but the doorway is not wholly against an edge of that landing",
      `The landing is x ${m(x)} to ${m(x + w)}, y ${m(y)} to ${m(y + h)}: put a face of the door's wall on its edge (within ${m(slack)} mm) and the whole ${m(d.width)} mm width between the edge's ends.`,
    );
  }
  const sill = landingRise(risersBelow(v)[n - 1]!, rise, drawnRisers(v));
  if (low !== undefined && sill + d.head > low)
    return diag({
      severity: "error",
      code: "E_OPENING_ABOVE_WALL",
      message: `Door "${d.id}" stands on a landing at ${fmtMessage(sill)} mm with a \`head\` of ${fmtMessage(d.head)} mm, so its top is at ${fmtMessage(sill + d.head)} mm, but its host wall is only ${fmtMessage(low)} mm tall`,
      span,
      hints: ["Raise the host wall's own `height`, or drop it: the wall then has the storey's height."],
    });
  d.on = { stair: id, landing: n };
  d.sill = sill;
  d.head += sill;
}
