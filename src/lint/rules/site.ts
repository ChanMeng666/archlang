/**
 * `W_ROOM_NOT_EQUATOR_FACING` — the site layer's one advisory rule.
 *
 * A habitable room (bedroom / living / dining) has **at least one** window and **none**
 * of them faces the equator side the plan's `site` block derives. A glazed door to the outside is read as
 * a window here (`src/analyze/daylight.ts`), as the no-window rules read it.
 *
 * **The code is named for what it checks, not for an outcome.** It says the room's
 * windows do not face the equator; it does not say the room is dark. There is no sun
 * model, no latitude and no date anywhere in ArchLang — "habitable rooms want the
 * equator-facing aspect" is a drafting heuristic, and a heuristic is all this reports.
 *
 * Five conditions, each carrying its reason:
 *
 *  - **Fires only when the plan declares a `site` with a `street` or a `hemisphere`.** No
 *    `site`, or a `site` with only a `boundary`, a `ground` or a `datum` (RM-D144, no
 *    orientation) ⇒ the rule returns before it looks at anything ⇒ every existing plan lints
 *    byte-identically, order included.
 *  - **Requires ≥ 1 window.** A zero-window bedroom is already `W_BEDROOM_NO_WINDOW`'s
 *    report; double-reporting one defect under two codes makes a `--code`-filtered read
 *    misleading.
 *  - **Glass onto an open porch is not judged.** It lets in light, and how far is not worked out. So a room that
 *    looks to the equator side only across one is filed to the coverage report (RM9.1016).
 *  - **Exact test, no fuzz.** "None faces `equator_side`" — not "none faces it or an
 *    adjacent quarter". A quarter-tolerance would be a threshold with no derivation.
 *  - **No `FixSuggestion`.** The remedy is "move a window to the other facade", which is
 *    geometry the compiler must not choose (ADR 0005 — facts and advice, never an
 *    invisible architect). A hint naming the equator-facing letter is the whole
 *    affordance.
 *
 * The facing itself comes from `openingFacing` + `toCompass` in `src/site.ts` — the
 * SAME pair `describe()` uses, so this rule and `describe().windows[].facing` can never
 * disagree about which way a window looks.
 */

import { roomUses } from "../../analyze/room-uses.js";
import type { Diagnostic } from "../../diagnostics.js";
import type { RDoor, RRoom, RWindow } from "../../ir.js";
import { planCenterOfRooms, toCompass, openingFacing } from "../../site.js";
import { siteOrientation } from "../../site-orientation.js";
import { siteBlock } from "../../site-block.js";
import { northQuarterTurns } from "../../describe.js";
import type { LintContext, LintRule } from "../context.js";
import { windowRoomsOf, windowsLighting } from "../window-rooms.js";
import { capFirst } from "../../naming.js";

/**
 * Does the room read as HABITABLE — a space people occupy for long stretches, which is
 * the class the equator-aspect heuristic is about? Bedrooms and living/dining spaces;
 * never a bath, kitchen, hall, store or plant room.
 *
 * Read from {@link roomUses} alone: authored `uses` wins, and a room that declared none is
 * classified from its label by the one use vocabulary, which emits `living`/`dining` like
 * every other kind.
 */
function isHabitable(r: RRoom): boolean {
  const u = roomUses(r);
  return u.has("bedroom") || u.has("living") || u.has("dining");
}

export const roomNotEquatorFacing: LintRule = {
  name: "room-not-equator-facing",
  family: "orientation",
  layer: "validity",
  category: "pedantic",
  stage: "openings",
  codes: ["W_ROOM_NOT_EQUATOR_FACING"],
  check(ctx: LintContext): Diagnostic[] {
    // A site with neither a `street` nor a `hemisphere` (RM-D144) names no equator side: the
    // rule runs as with no site.
    const orientation = siteOrientation(siteBlock(ctx.ir));
    if (orientation === undefined) {
      // Declared only when the rule had something to judge: a habitable room with a window.
      const judgeable = ctx.rooms.some((r) => {
        const rect = ctx.roomRects.get(r.id);
        return (
          isHabitable(r) &&
          rect &&
          (windowsLighting(ctx, r.id).length > 0 ||
            windowRoomsOf(ctx).other.glazedDoors.has(r.id) ||
            windowRoomsOf(ctx).other.ontoPorch.has(r.id))
        );
      });
      // A declared `site` with neither a `street` nor a `hemisphere` is not "no site" (RM-D144).
      if (judgeable) ctx.skip(siteBlock(ctx.ir) ? "no-orientation" : "no-site");
      else if (ctx.rooms.some(isHabitable)) {
        const { stop } = windowRoomsOf(ctx);
        if (stop) ctx.skip(stop === "budget" ? "enclosure-budget" : stop);
      }
      return [];
    }

    const { equator_side: equator, hemisphere } = orientation;
    const turns = northQuarterTurns(ctx.ir.north);
    const planCenter = planCenterOfRooms(ctx.roomRects);
    const out: Diagnostic[] = [];

    for (const r of ctx.rooms) {
      if (roomUses(r).size === 0) ctx.skip("no-uses", r);
      if (!isHabitable(r)) continue;
      const rect = ctx.roomRects.get(r.id);
      if (!rect) continue;
      const { other, stop } = windowRoomsOf(ctx);
      if (stop) {
        ctx.skip(stop === "budget" ? "enclosure-budget" : stop, r);
        continue;
      }
      const wins = windowsLighting(ctx, r.id);
      const doors = other.glazedDoors.get(r.id) ?? [];
      const porch = other.ontoPorch.get(r.id) ?? [];
      if (wins.length + doors.length + porch.length === 0) continue;
      const facing = (w: RWindow | RDoor) =>
        toCompass(openingFacing(w, rect, planCenter, ctx.roomRects, ctx.rules.tolMm), turns);
      const facings = [...wins, ...doors].map(facing);
      if (facings.includes(equator)) continue;
      // Glass that looks that way across a porch may bring the light in: how far is not worked out.
      if (porch.some((w) => facing(w) === equator)) {
        ctx.skip("window-onto-open-porch", r);
        continue;
      }
      // No other glass: the no-window rules file the room.
      if (facings.length === 0) continue;
      out.push({
        severity: "warning",
        code: "W_ROOM_NOT_EQUATOR_FACING",
        ...ctx.at(r),
        message:
          `${capFirst(ctx.nameOf(r, "room"))} has ${[...(wins.length > 0 ? [`${wins.length} window(s)`] : []), ...(doors.length > 0 ? [`${doors.length} glazed door(s)`] : [])].join(" and ")}, none facing ${equator} ` +
          `(the equator side in the ${hemisphere}ern hemisphere) — they face ${[...new Set(facings)].join(", ")}.`,
        hints: [
          `A drafting heuristic, not a daylight measurement: it reports the aspect, not the light. Move a window onto the ${equator} facade, or accept it.`,
        ],
      });
    }
    return out;
  },
};
