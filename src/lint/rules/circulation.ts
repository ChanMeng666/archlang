/**
 * Circulation: a room whose doorways can't reach a usable patch of clear floor —
 * technically reachable (it has a door) but so packed that you can't step in. A grid
 * flood-fill fact (see analyze/occupancy.ts); only fires when there *is* enough free
 * floor somewhere (totalClear ≥ the minimum) but the entrance can't get to it, so a
 * genuinely tiny room isn't double-flagged for being small.
 */

import { computeRoomClearances } from "../../analyze/occupancy.js";
import type { Diagnostic } from "../../diagnostics.js";
import { capFirst } from "../../naming.js";
import type { LintContext, LintRule } from "../context.js";
import { pairAllowance } from "../plan-steps.js";
import { fileClosets, walkedRound } from "../reach-in-closet.js";
import { cite } from "../rule-ref.js";

export const roomNoClearPath: LintRule = {
  name: "room-no-clear-path",
  family: "circulation",
  layer: "validity",
  stage: "fixtures",
  codes: ["W_ROOM_NO_CLEAR_PATH"],
  check(ctx: LintContext): Diagnostic[] {
    const { rooms, furniture, doors, openings, ir, rules, nameOf, at } = ctx;
    const out: Diagnostic[] = [];
    // A reach-in closet is not walked into, so what it holds seals nothing off (RM9.35).
    const inWay = walkedRound(ctx, furniture);
    fileClosets(ctx);
    const allowance = pairAllowance(ctx.building.planSteps);
    const stairs = {
      verticals: ctx.verticals,
      minAreaM2: rules.minClearAreaM2,
      take: allowance.take,
      short: () => ctx.skip(allowance.stop === "plan-budget" ? "plan-budget" : "stair-budget"),
    };
    for (const rc of computeRoomClearances(rooms, inWay, doors, openings, ir.walls, rules.tolMm, stairs)) {
      if (
        rc.hasConnector &&
        rc.reachableClearAreaM2 < rules.minClearAreaM2 &&
        rc.totalClearAreaM2 >= rules.minClearAreaM2
      ) {
        const r = rooms.find((x) => x.id === rc.roomId)!;
        out.push(
          cite(rules, "minClearAreaM2", {
            severity: "warning",
            code: "W_ROOM_NO_CLEAR_PATH",
            ...at(r),
            message: `${capFirst(nameOf(r, "room"))} can't be entered — furniture and door swings seal off the floor by its door (only ${rc.reachableClearAreaM2} m² reachable).`,
            hints: ["Move or shrink the pieces nearest the door so there's a continuous walkable path into the room."],
          }),
        );
      }
    }
    return out;
  },
};
