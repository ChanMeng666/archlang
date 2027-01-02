/**
 * The move `W_DOORWAY_BLOCKED` offers as a fix (card AF9): the door or cased opening moved along its
 * own wall until its landing misses every piece. Lint-only, so it stays off the compiler path (the
 * rules import it; no compile module does).
 *
 * The search is the opening rules' own ({@link keepouts}, {@link clearMove}, `src/lint/rules/openings.ts`):
 * the run's ends, each meeting wall grown by the nib, each other opening on the run grown by a mullion
 * and a door's corner nib, plus one keep-out per piece that reaches into the landing band on either
 * face, its extent along the run. The move stays in the opening's bay (it crosses no wall that meets
 * the run) and serves the same rooms. At each moved position the warning's own predicate is asked
 * again, and for a door `W_SWING_OBSTRUCTED`'s too (every leaf clear of every piece, column and every other
 * door's swing). No column may stand in the moved doorway or its approach either (RM9.491). A door on a
 * stair landing keeps to the landing's edge and is read against what stands at its level: not the furniture
 * on the floor, nor a leaf at another level, but the flights that meet the landing. A direction is offered only when both are clear there, because a fix that leaves a
 * warning standing makes `arch fix` ping-pong (`dimSwapFix`'s lesson). The nearer direction is
 * offered, both on a tie.
 *
 * Openings measured from the one that moves go with it (RM9.911), each held to the same checks where it
 * lands, and the title names them.
 *
 * Rewrite a literal `_lead` on a wall or a room relation, or just the editable gap
 * of a `to jamb` position. Skip one placed `at (x,y)`, one `open between` derives, one
 * a placed component draws (its edit belongs in the component's frame), or a double door's pair.
 * Bounded by `clearMove`'s own count: `2 × keep-outs + 4` steps per direction.
 */

import { rectOf } from "../analyze/size-rect.js";
import type { FixSuggestion } from "../diagnostics.js";
import { doorLeaves, segmentLength } from "../geometry.js";
import { sectorIntersectsRect, swingsCollide } from "../geometry/swing-overlap.js";
import { DOORWAY_WIDTH_MM, doorLandingRect, openingBlock } from "../geometry/door-rects.js";
import type { BBox } from "../geometry/rect.js";
import type { RDoor, RFurniture, ROpening, RStair, RWindow } from "../ir.js";
import { fmt3 as numStr } from "../num-format.js";
import { jambText } from "../opening-measure.js";
import { relationText } from "../opening-relation.js";
import { verticalRect } from "../vertical.js";
import { sameStanding } from "./run-standing.js";
import { relationalClause } from "./relational-clause.js";
import { carriedNames } from "./carried.js";
import { blockedApproach, isServiceCounter, columnsInApproach } from "./clearance-measure.js";
import type { LintContext } from "./context.js";
import { outlinesUnread } from "./outline-steps.js";
import { mm } from "./measure.js";
import {
  carriedKeepouts,
  carriedRuns,
  carriedServe,
  clearMove,
  doorwayAllowance,
  movedJamb,
  junctionLookup,
  type Keepout,
  keepouts,
  moveUnit,
  openingsOnRuns,
  servesSame,
  wallPosition,
} from "./rules/openings.js";
import { behindCloset, storedBehind } from "./reach-in-closet.js";
import { approachColumns, leafColumns } from "./standing-columns.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** One move: the edit over the opening's lead clause, and how far it goes. */
export interface DoorwayMove {
  span: { start: number; end: number };
  text: string;
  clause?: string;
  shift: number;
  /** The openings measured from it, which move as far. */
  carried?: string;
  /** Their own gaps, kept as written: {@link doorwayMoveFix} claims them. */
  holds?: { span: { start: number; end: number }; newText: string }[];
}

/**
 * The checked moves for a blocked doorway, nearer first; empty when none clears. `blocked` is the
 * rule's own predicate, asked of the opening moved there; `counts` the pieces the rule reads.
 */
export function doorwayMoves(
  ctx: LintContext,
  el: RDoor | ROpening,
  blocked: (moved: RDoor | ROpening) => boolean,
  counts: (f: RFurniture) => boolean = () => true,
): DoorwayMove[] {
  const lead = el._jamb?.editable ? { span: el._jamb.gapSpan, from: undefined } : el._lead;
  const seg = el.host;
  // Not an imported module's statement: its offsets are that module's (design §3; red team N6).
  if (!lead || !seg || seg.arc || el._instance !== undefined || ctx.at(el).file !== undefined) return [];
  const all = openingsOnRuns(ctx);
  const o = all.find((r) => r.el === el);
  if (!o) return [];
  const u = moveUnit(o, all);
  if (u.leaves.length > 1) return [];
  const js = junctionLookup(ctx)(o);
  const work = doorwayAllowance(ctx);
  if (el._jambAnchor && !work.take(3 * all.length)) return [];
  const carried = el._jambAnchor ? carriedRuns(ctx, u.leaves, all) : undefined;
  const runs = carried?.runs ?? [];
  if (carried?.runs === null) return [];
  if (
    runs.length &&
    !work.take(
      runs.length * (all.length + 2 * ctx.wallSegs.length + ctx.rooms.length + ctx.furniture.length + ctx.doors.length),
    )
  )
    return [];
  // A door on a stair landing is checked at its own level, which this search does not read twice.
  if (runs.some((p) => p.el.kind === "door" && p.el.on)) return [];
  const still = runs.length ? all.filter((p) => p !== o && !runs.includes(p)) : all;
  const ks: Keepout[] = keepouts(ctx, o, u, still, js);
  const horiz = seg.a.y === seg.b.y;
  const len = segmentLength(seg);
  const reach = ctx.rules.doorwayLandingMm + seg.thickness / 2;
  const across = horiz ? el.at.y : el.at.x;
  const on = el.kind === "door" ? el.on : undefined;
  const along = (p: number): number =>
    horiz ? (p - seg.a.x) * Math.sign(seg.b.x - seg.a.x) : (p - seg.a.y) * Math.sign(seg.b.y - seg.a.y);
  const spanOf = (r: BBox): Keepout => {
    const [p, q] = (horiz ? [r.x, r.x + r.w] : [r.y, r.y + r.h]).map(along) as [number, number];
    return { lo: Math.min(p, q), hi: Math.max(p, q) };
  };
  const furniture = on ? [] : ctx.furniture;
  // Wherever it is moved to, what a reach-in closet behind it holds is not in its way.
  const inWay = furniture.filter((f) => counts(f) && !storedBehind(ctx, el, rectOf(f)));
  const columns = approachColumns(ctx).standing();
  if (columns === null) return [];
  const inApproach = (c: RDoor | ROpening, pieces: readonly RFurniture[]): Keepout[] =>
    [...pieces.map(rectOf), ...columns.map((x) => x.rect).filter((r) => !behindCloset(ctx, c, r))]
      .filter((r) => {
        const [c0, c1] = horiz ? [r.y, r.y + r.h] : [r.x, r.x + r.w];
        return c0 < across + reach && c1 > across - reach;
      })
      .map(spanOf);
  pushAll(ks, inApproach(el, inWay));
  /** Is a carried opening one whose whole approach the warning reads? A wider cased opening keeps a
   *  doorway's width of it clear ({@link openingBlock}), asked where it lands. */
  const walked = (c: RDoor | RWindow | ROpening): c is RDoor | ROpening =>
    c.kind === "door" ? c.doorKind !== "garage" : c.kind === "opening" && c.width <= DOORWAY_WIDTH_MM;
  /** What the warning reads in front of a carried opening: a service counter blocks a door alone. */
  const before = (c: RDoor | ROpening): RFurniture[] =>
    ctx.furniture.filter(
      (f) => (c.kind === "door" || !isServiceCounter(f.category)) && !storedBehind(ctx, c, rectOf(f)),
    );
  const stopped = (c: RDoor | RWindow | ROpening): boolean => {
    if (c.kind !== "opening" || walked(c))
      return walked(c) && blockedApproach(c, ctx, (f) => c.kind === "door" || !isServiceCounter(f.category)) !== null;
    const depth = ctx.rules.doorwayLandingMm;
    const landing = doorLandingRect(c, depth);
    const parts = landing ? columnsInApproach(ctx, c, landing) : null;
    const rects = [...before(c).map(rectOf), ...(parts ?? []).map((x) => x.rect)];
    return openingBlock(c, depth, rects)?.blocked === true;
  };
  pushAll(
    ks,
    carriedKeepouts(ctx, u, runs, still, (p) => {
      const c = p.el;
      return walked(c) ? inApproach(c, before(c)) : [];
    }),
  );
  /** The flights that meet the landing the door stands on, taken in by 1 mm as `W_SWING_OVER_STAIR` reads them. */
  let flights: BBox[] = [];
  if (on) {
    const stair = ctx.verticals.find((v): v is RStair => v.kind === "stair" && v.id === on.stair);
    const landing = stair?.landings?.[on.landing - 1];
    if (!landing) return [];
    const edge = spanOf(verticalRect(landing));
    ks.push({ lo: -Infinity, hi: edge.lo }, { lo: edge.hi, hi: Infinity });
    flights = (stair?.flights ?? []).slice(on.landing - 1, on.landing + 1).map((f) => {
      const r = verticalRect(f);
      return { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
    });
  }
  // The bay: between the nearest meeting walls either side, or the run's ends.
  const mid = (o.lo + o.hi) / 2;
  const bayLo = Math.max(0, maxOf(js.filter((j) => j.hi <= mid).map((j) => j.hi)));
  const bayHi = Math.min(len, minOf(js.filter((j) => j.lo >= mid).map((j) => j.lo)));
  const same = servesSame(ctx);
  const clr = ctx.rules.swingClearanceMm;
  const swings = ctx.doors
    .filter((d) => d !== el && !runs.some((p) => p.el === d) && sameStanding(d, el.kind === "door" ? el : {}))
    .flatMap((d) => doorLeaves(d));
  const standing = leafColumns(ctx);
  // A carried doorway can have a fix of its own, worked out from where it stands now. Claiming its gap
  // makes the two conflict, so one pass never applies both.
  const holds = runs.flatMap(({ el: c }) => {
    const text = c.kind !== "window" && c._jamb?.editable && jambGapText(c);
    return text ? [{ span: c._jamb!.gapSpan, newText: text }] : [];
  });
  const found: DoorwayMove[] = [];
  for (const dir of [-1, 1] as const) {
    const m = clearMove(ctx, u, ks, dir);
    if (!m || m.lo < bayLo - 1e-6 || m.hi > bayHi + 1e-6) continue;
    const { at, s } = m.placed[0]!;
    const moved = { ...el, at };
    if (!carriedServe(ctx, seg, runs, m.lo - u.lo)) continue;
    const by = { x: at.x - el.at.x, y: at.y - el.at.y };
    const taken = runs.map(({ el: c }) => ({ ...c, at: { x: c.at.x + by.x, y: c.at.y + by.y } }));
    if (taken.some((c) => stopped(c) || (c.kind !== "window" && !standing.offDoorway(c)))) continue;
    if (blocked(moved) || same([{ el, at }]) === null || !standing.offDoorway(moved)) continue;
    if (
      [moved, ...taken].some(
        (c) =>
          c.kind === "door" &&
          !doorLeaves(c).every(
            (sw) =>
              !furniture.some((f) => sectorIntersectsRect(sw, rectOf(f), clr)) &&
              !flights.some((r) => sectorIntersectsRect(sw, r, 0)) &&
              standing.clears(sw.hinge, sw.radius, 1)(sw) &&
              swings.every((t) => !swingsCollide(sw, t, clr)),
          ),
      )
    )
      continue;
    const also = runs.length ? { carried: carriedNames(carried!.els), holds } : {};
    // The position alone (`at <pos>`), so the rest of the statement keeps its bytes (red team N9).
    let text: string | undefined;
    if (el._jamb) {
      const gap = movedJamb(ctx, el, at);
      if (gap) found.push({ span: lead.span, text: gap.split(" ")[0]!, clause: `at ${gap}`, shift: m.shift, ...also });
      continue;
    }
    if (el._relation) {
      const clause = relationalClause(el._relation, ctx.rooms, at);
      const lead = `${relationText({ ...el._relation, at: undefined })} `;
      text = clause?.startsWith(lead) ? clause.slice(lead.length) : undefined;
    } else {
      const pos = wallPosition(ctx, seg, s);
      const total = ctx.wallSegs.filter((t) => t.wallId === seg.wallId).reduce((a, t) => a + segmentLength(t), 0);
      text = `at ${numStr(lead.from === "end" ? total - pos : pos)}${lead.from ? ` from ${lead.from}` : ""}`;
    }
    if (text !== undefined) found.push({ span: lead.span, text, shift: m.shift, ...also });
  }
  // A piece that went unread may stand where the move lands.
  if (outlinesUnread(ctx)) return [];
  const near = minOf(found.map((f) => f.shift));
  return found.filter((f) => f.shift === near);
}

/** The gap of a measured opening as its source writes it, or nothing where the spelling differs. */
function jambGapText(c: RDoor | ROpening): string | undefined {
  const r = c._jamb!;
  const text = jambText(r, r.hook + r.direction * (r.gap + c.width / 2), c.width)?.split(" ")[0];
  return text?.length === r.gapSpan.end - r.gapSpan.start ? text : undefined;
}

/**
 * The fix for `W_DOORWAY_BLOCKED`: each of {@link doorwayMoves}' moves. Always `maybe-incorrect`: the
 * piece could move instead (`arch repair`'s remedy, ADR 0011 §5), and moving a door moves where the
 * author placed it. `piece` is what stands in the way, as the sentence names it.
 */
export function doorwayMoveFix(moves: readonly DoorwayMove[], what: string, piece: string): FixSuggestion[] | null {
  return moves.length === 0
    ? null
    : moves.map(
        (m): FixSuggestion => ({
          title: `move the ${what} ${mm(m.shift)} mm along its wall (\`${m.clause ?? m.text}\`), so its landing misses ${piece}${m.carried ? `; this also moves ${m.carried}, measured from its jamb` : ""}`,
          applicability: "maybe-incorrect",
          fixId: "doorway-move",
          edits: [{ span: m.span, newText: m.text }, ...(m.holds ?? [])],
        }),
      );
}
