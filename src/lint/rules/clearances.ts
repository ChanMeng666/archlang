/**
 * The clearance family of plan-soundness PS2.11, beyond the seat check: a WC whose centreline
 * stands too near a side obstacle (PS2.11a) and a tall unit standing in front of a window
 * (PS2.11b). Both measure the drawn shapes — a fixture's footprint (a quarter-turned rectangle,
 * so its rectangle IS its shape), a straight wall's body, a window's span on its host — never a
 * bounding box, through the measures `../clearance-measure.ts` states once for these rules and
 * for the placement check every quoted position passes.
 *
 * The WC side rule charges a step meter per storey for preparing the obstacles, measuring
 * the two sides and rechecking the opposite side before quoting a slide.
 */

import { an } from "../../article.js";
import { backEdgeOfDeg } from "../../algebra/d4.js";
import { rectOf } from "../../analyze/size-rect.js";
import { takeOutline } from "../outline-steps.js";
import { backingWallForRoomEdge } from "../../fixture-orientation.js";
import { rectInRoomBox } from "../../analyze/room-kind-checks.js";
import { intoColumn } from "../../analyze/column-inside.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { chargeSteps, elementSite, MAX_EVAL_STEPS } from "../../expr.js";
import { isTallUnit } from "../../fixtures-catalog-facts.js";
import type { DeclaredObstacle, DeclaredWorld } from "../../furniture-relation.js";
import { measureStripToColumns } from "../../furniture-strips.js";
import type { GridBox } from "../../geometry/grid-index.js";
import type { BBox } from "../../geometry/rect.js";
import type { RColumn, RFurniture, RRoom } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { snapToGrid } from "../../num-format.js";
import { wallRef } from "../../wall-ref.js";
import {
  cooksOn,
  footprintOf,
  curvedNear,
  hobName,
  hobSideGap,
  isCookingSurface,
  bandsByFloor,
  floorLengthFor,
  isFloorLength,
  isLowUnit,
  isShort,
  isSquatWc,
  isWc,
  lowUnitCover,
  labelSaysAccessible,
  measureWcSides,
  nearerSideWall,
  pieceHobCover,
  roomOf,
  SIDE_WALL_REACH_MM,
  type WcSide,
  type WcSides,
  wcHalf,
  wcWorld,
  type WindowBand,
  type WindowCover,
  windowCover,
} from "../clearance-measure.js";
import { isVerifying, pasteSet, withClearances } from "../defining.js";
import { FURNISH_TABLE } from "../../furnish-table.js";
import { judgesAsDwelling, type LintContext, type LintRule } from "../context.js";
import { type HobLandingSide, hobLandings, isLandingCounter } from "../hob-landing.js";
import {
  chargeFixtureReads,
  meteredFixtureCheck,
  nearbyFurniture,
  pasteLandingCounters,
  sameFootprint,
} from "../fixture-paste.js";
import { deficitMm, mm } from "../measure.js";
import { offsetSearch } from "./furniture.js";
import { drawStorey, MAX_LINT_PLAN_STEPS } from "../plan-steps.js";
import { floorColumns } from "../standing-columns.js";
import { pairReads } from "../pair-steps.js";
import { VERTEX_EPS } from "../../geometry/polygon.js";
import { cite } from "../rule-ref.js";
import { citeValues, obstacleCited } from "../values-ref.js";
import { echoLabel, pieceName } from "../../element-name.js";

/**
 * The subject of a message: "The fridge in Kitchen" when the piece's room has a label, else
 * "A fridge" (iron law: a message never quotes an element id, and an unlabelled room has only
 * one). The piece is named by its own label, else by its category word.
 */
function subject(f: RFurniture, name: string, ctx: LintContext): string {
  const room = roomOf(f, ctx);
  if (room?.label) return `The ${name} in ${echoLabel(room)}`;
  return an(name, "A");
}

/** A WC named as a person would: its label, else "WC" (or "toilet", the word the plan used). */
const wcName = (f: RFurniture): string => echoLabel(f) ?? (f.category === "toilet" ? "toilet" : "WC");

/** What stands beside a WC, in prose (no id) and in a hint (with one). */
function obstaclePhrase(o: DeclaredObstacle, ctx: LintContext): { prose: string; hint: string } {
  switch (o.kind) {
    case "furniture":
      return { prose: `the ${pieceName(o.piece)}`, hint: `"${o.piece.id}"` };
    case "wall":
      return {
        prose: `${an(o.seg.category)} wall`,
        get hint() {
          return wallRef(ctx.ir.walls, o.seg);
        },
      };
    case "column":
      return { prose: "a column", hint: `column "${o.column.id}"` };
    case "swing":
      return { prose: "a door's swing", hint: `the swing of door "${o.door.id}"` };
  }
}

/**
 * A WC whose centreline is closer than {@link LintRuleset.wcSideClearanceMm} to a side
 * obstacle (plan-soundness PS2.11a): the face of a straight wall, a column, or a fixture or piece of
 * furniture standing at the cut plane beside the pan (an overhead piece such as a mirror, and a
 * rug, are not obstacles; nor is a door's swing, which the door clears by closing and
 * `W_SWING_OBSTRUCTED` judges). The pan's sides are the two edges beside its back (its
 * `rotate`); each is measured square to the centreline over the pan's depth, as `clear sides`
 * measures (ADR 0029 §4), so the gap runs from the drawn footprint to the drawn shape beside
 * it. A curved wall is not measured. One warning per WC, on its nearer short side; hint only,
 * no fix (see {@link wcHint}).
 */
export const wcSideClearance: LintRule = {
  name: "wc-side-clearance",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_WC_SIDE_CLEARANCE"],
  check: meteredFixtureCheck("WC side clearances", (ctx, offer) => {
    const need = ctx.rules.wcSideClearanceMm;
    if (need === null) return [];
    chargeSteps(ctx.furniture.length);
    if (ctx.furniture.some((f) => isSquatWc(f.category))) ctx.skip("squat-pan");
    const wcs = ctx.furniture.filter((f) => !f.poly && isWc(f.category) && wcHalf(rectOf(f), f.rotate) < need);
    if (wcs.length === 0) return [];
    elementSite(wcs[0]!);
    const all = wcWorld(ctx.furniture, ctx, chargeSteps);
    if (all.columns.length < ctx.columns.length) ctx.skip("unsized-column");
    const nearby = nearbyFurniture(all.furniture);
    chargeSteps(ctx.rooms.length);
    const roomReads = ctx.rooms.reduce((n, r) => n + (r.poly?.length ?? 4), 0);
    let clear: { rect: BBox; turn?: number } | undefined;
    const out: Diagnostic[] = [];
    for (const f of wcs) {
      elementSite(f);
      chargeSteps(1);
      const rect = rectOf(f);
      // Exchanging two coincident pans leaves the same occupied shapes. Only
      // reuse a clear result, never a named obstacle or a curved-wall skip.
      if (clear && clear.turn === f.rotate && sameFootprint(rect, clear.rect)) continue;
      chargeSteps(ctx.wallSegs.length);
      // The suggested slide can double the other strip's depth. Include contact and
      // rounding at the model limit. Only the original strip clips decide the gap.
      const pad = 2 * (need - wcHalf(rect, f.rotate)) + VERTEX_EPS;
      const furniture = nearby({
        minX: rect.x - pad,
        minY: rect.y - pad,
        maxX: rect.x + rect.w + pad,
        maxY: rect.y + rect.h + pad,
      });
      // W_FURNITURE_OVERLAP names a column the pan is drawn into: it stands in the pan, not beside it (RM9.503).
      const drawn = drawnInto(rect, ctx);
      const world = { ...all, furniture, columns: all.columns.filter((c) => !drawn.has(c)) };
      const m = measureWcSides(rect, f.rotate, need, world, f, chargeSteps);
      if (m === null) continue;
      // A curved wall near either side is not measured: decline the pan and say so.
      if (curvedNear(ctx.wallSegs, [m.sides[0].strip, m.sides[1].strip])) {
        ctx.skip("curved-wc-wall");
        continue;
      }
      const short = m.sides.filter((s) => isShort(s, m.depth));
      if (short.length === 0) {
        clear = { rect, turn: f.rotate };
        continue;
      }
      const near = short.reduce((a, b) => (b.m.measured < a.m.measured ? b : a));
      const by = near.m.by!;
      chargeSteps(roomReads);
      const o = obstaclePhrase(by, ctx);
      const d = deficitMm(need, m.half + near.m.measured);
      const found = cite(ctx.rules, "wcSideClearanceMm", {
        severity: "warning",
        code: "W_WC_SIDE_CLEARANCE",
        ...ctx.at(f),
        message: `${subject(f, wcName(f), ctx)} has its centreline ${d.available} mm from ${o.prose} beside it; a WC needs ${d.required} mm to each side (${d.short} mm short).`,
        hints: offer(`Move "${f.id}" to a wider run with clearance on both sides.`, () => {
          // The slide would be promised without that column, which stands on one side of it.
          if (drawn.size > 0) return `Move "${f.id}" to a wider run with clearance on both sides.`;
          if (by.kind === "wall") chargeSteps(ctx.ir.walls.length);
          return wcHint(f, m, near, need, world, ctx, o.hint, by.kind === "furniture");
        }),
      });
      const other = obstacleCited(ctx.ir.walls, by);
      out.push(citeValues(found, { subject: f, measured: d.available, limit: d.required, residual: d.short, other }));
    }
    return out;
  }),
};

/** The columns footprint `rect` is drawn into, as `W_FURNITURE_OVERLAP` reads them: none where they were too many. */
function drawnInto(rect: BBox, ctx: LintContext): ReadonlySet<RColumn> {
  if (ctx.columns.length === 0) return new Set();
  const { parts, stop } = floorColumns(ctx);
  chargeSteps(pairReads(parts.length));
  return new Set(stop ? [] : parts.filter((p) => intoColumn(rect, p)).map((p) => p.column));
}

/**
 * A WC in an accessible room whose centreline is farther than
 * {@link LintRuleset.wcAccessibleSideWallMaxMm} (500 mm) from the face of every side wall
 * (plan-soundness PS2.74): no grab rail can be fixed within reach of the pan and there is no wall
 * to transfer against. Source: Approved Document M Vol 1 (2015) M4(2) Diagram 2.5, WC centreline
 * 400–500 mm from the adjacent wall, and M4(3) Diagrams 3.11 and 3.16, 450–500 mm [V]; the ADA
 * 2010 Standards 604.2, 16–18 in (406–457 mm) from the side wall [S]. `W_WC_SIDE_CLEARANCE`
 * judges the low end; this rule the high end, and only where the room's label says accessible
 * ({@link labelSaysAccessible}), since a general WC may stand clear of both walls. Only a straight
 * wall's body counts (a fixture beside the pan carries no rail), measured as
 * `W_WC_SIDE_CLEARANCE` measures: square to the centreline over the pan's depth, from the drawn
 * footprint to the drawn body, a doorway in the wall a gap to its jamb. A curved wall near either
 * side declines the pan (`curved-wc-wall`), as does a pan more than twice the figure wide
 * (`wide-wc-pan`). One warning per WC; hint only, no fix (the edit
 * depends on how the pan was placed, as for {@link wcHint}).
 */
export const accessibleWcSideWall: LintRule = {
  name: "accessible-wc-side-wall",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_ACCESSIBLE_WC_SIDE_WALL"],
  check(ctx: LintContext): Diagnostic[] {
    const max = ctx.rules.wcAccessibleSideWallMaxMm;
    if (max === null) return [];
    const wcs = ctx.furniture.filter((f) => !f.poly && isWc(f.category) && labelSaysAccessible(roomOf(f, ctx)?.label));
    if (wcs.length === 0) return [];
    // Walls only: a basin or a cistern duct beside the pan holds no grab rail.
    const world = wcWorld([], ctx);
    const out: Diagnostic[] = [];
    for (const f of wcs) {
      const side = nearerSideWall(ctx, world, f, max);
      if (typeof side === "string") {
        ctx.skip(side);
        continue;
      }
      const { half, far } = side;
      if (far !== null && half + far.measured <= max + VERTEX_EPS) continue;
      const name = subject(f, wcName(f), ctx);
      const limit = mm(max);
      const figure = `the ruleset's \`wcAccessibleSideWallMaxMm\` is ${limit} mm, centreline to a side wall's face`;
      if (far === null) {
        const none = cite(ctx.rules, "wcAccessibleSideWallMaxMm", {
          severity: "warning",
          code: "W_ACCESSIBLE_WC_SIDE_WALL",
          ...ctx.at(f),
          message: `${name} has no side wall within ${mm(SIDE_WALL_REACH_MM)} mm of its centreline; an accessible WC needs one within ${limit} mm, for a grab rail and a side transfer.`,
          hints: [
            `"${f.id}" has no wall beside it (${figure}): move it into a corner, its centreline ${limit} mm or less from the side wall.`,
          ],
        });
        out.push(citeValues(none, { subject: f, limit }));
        continue;
      }
      // Rounded up, so the message never prints a wall at the figure as too far.
      const at = Math.ceil(half + far.measured - VERTEX_EPS);
      const wall = obstaclePhrase(far.by, ctx).hint;
      const [measured, residual] = [mm(at), mm(at - max)];
      const found = cite(ctx.rules, "wcAccessibleSideWallMaxMm", {
        severity: "warning",
        code: "W_ACCESSIBLE_WC_SIDE_WALL",
        ...ctx.at(f),
        message: `${name} has its centreline ${measured} mm from the nearer side wall; an accessible WC needs one within ${limit} mm, for a grab rail and a side transfer (${residual} mm too far).`,
        hints: [
          `"${f.id}"'s centreline is ${measured} mm from ${wall} (${figure}): slide it at least ${residual} mm along its back wall toward ${wall}, its centreline no nearer that wall than \`wcSideClearanceMm\`.`,
        ],
      });
      out.push(
        citeValues(found, { subject: f, measured, limit, residual, other: obstacleCited(ctx.ir.walls, far.by) }),
      );
    }
    return out;
  },
};

/**
 * A room labelled accessible ({@link labelSaysAccessible}) whose only WC is a squat pan: a person who
 * uses a wheelchair moves across onto a seat, and a squat pan has none. Reads which pieces the room
 * holds, never a distance. One warning per room, on its first squat pan; hint only, no fix (a seated WC
 * needs a place of its own, {@link seatHint}).
 */
export const accessibleWcNoSeat: LintRule = {
  name: "accessible-wc-no-seat",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_ACCESSIBLE_WC_NO_SEAT"],
  check(ctx: LintContext): Diagnostic[] {
    const pans = new Map<RRoom, RFurniture>();
    for (const f of ctx.furniture) {
      if (!isSquatWc(f.category)) continue;
      chargeSteps(ctx.rooms.length);
      const room = roomOf(f, ctx);
      if (room && labelSaysAccessible(room.label) && !pans.has(room)) pans.set(room, f);
    }
    if (pans.size === 0) return [];
    for (const f of ctx.furniture) {
      if (!isWc(f.category)) continue;
      chargeSteps(ctx.rooms.length);
      const room = roomOf(f, ctx);
      if (room) pans.delete(room);
    }
    if (pans.size > MAX_SEAT_HINTS) ctx.skip("hint-budget");
    return [...pans].map(([room, f], i) => ({
      severity: "warning",
      code: "W_ACCESSIBLE_WC_NO_SEAT",
      ...ctx.at(f),
      message: `${echoLabel(room)} is labelled accessible but holds only a squat WC, which has no seat to transfer onto.`,
      hints: [i < MAX_SEAT_HINTS ? seatHint(ctx, room, f) : SEAT_UNTRIED],
    }));
  },
};

/** The rooms of a storey {@link seatHint} looks for a place in: each look reads the storey's walls and pieces. */
const MAX_SEAT_HINTS = 16;
const SEAT_UNTRIED =
  "Add a seated `wc` to the room, or put one in place of the squat WC. This lint run has looked for a place in as many rooms as it may, so none is quoted. Its footprint is not the squat WC's: decide its size and position anew.";

/**
 * A statement that stands a seated WC in `room`, checked as `W_ROOM_NO_FIXTURE`'s are ({@link pasteSet}): beside the
 * squat pan `f`, else in its place. The pan is offered for removal only when its statement draws it alone and nothing
 * faces it. Where neither is quoted the hint says what is left to decide. At most two sets are tried for a room, out of
 * the run's allowance for quoted placements.
 */
function seatHint(ctx: LintContext, room: RRoom, f: RFurniture): string {
  const item = FURNISH_TABLE.wc!.find((i) => i.category === "wc")!;
  const quoted = (c: LintContext) => withClearances(c, room, [item], pasteSet(c, room, [item]));
  const beside = quoted(ctx);
  if ("stmts" in beside) return `Add a seated WC (nothing to import), e.g. \`${beside.stmts[0]}\`.`;
  chargeSteps(ctx.furniture.length);
  const tied = ctx.furniture.some((g) => g !== f && (g._facing === f.id || g.span?.start === f.span?.start));
  const instead = tied ? beside : quoted({ ...ctx, furniture: ctx.furniture.filter((g) => g !== f) });
  if ("stmts" in instead) return `Remove "${f.id}" and add a seated WC in its stead, e.g. \`${instead.stmts[0]}\`.`;
  const size = beside.footprint
    ? ` (${mm(beside.footprint.along)} mm along its wall, ${mm(beside.footprint.depth)} deep)`
    : "";
  return `No place for a seated \`wc\`${size} passed the checks in "${room.id}", so none is quoted: decide its size and position anew, or make room first. Its footprint is not the squat WC's, so the word alone is not enough to change.`;
}

/**
 * The remedy for a short WC side, measured rather than guessed. Sliding the pan along its back
 * wall away from the obstacle by the shortfall works only when the OTHER side then still keeps
 * the figure: that side is re-measured to the depth it would need, and the hint says which.
 *
 * No machine-applicable fix: the edit depends on how the pan was placed (`at`, `against wall …
 * offset`, `in <room> anchor <edge>` or a relation), an anchored pan has no offset to write, and
 * a slide can trade this warning for another (a door's swing, a basin's front) that only the
 * full placement check sees — the author places it.
 */
function wcHint(
  f: RFurniture,
  m: WcSides,
  near: WcSide,
  need: number,
  world: DeclaredWorld,
  ctx: LintContext,
  obstacle: string,
  movable: boolean,
): string {
  const d = deficitMm(need, m.half + near.m.measured);
  const shift = m.depth - near.m.measured;
  const farSide = m.sides[0] === near ? m.sides[1] : m.sides[0];
  const reach = m.depth + shift;
  chargeSteps(world.furniture.length + world.segments.length + pairReads(world.columns.length));
  const far = measureStripToColumns({ ...farSide.strip, depth: reach }, world, f);
  const figure = `the ruleset's \`wcSideClearanceMm\` is ${d.required} mm, centreline to a side wall or fixture`;
  const orMove = movable ? `; or move ${obstacle}` : "";
  if (far.measured >= reach)
    return `"${f.id}"'s centreline is ${d.available} mm from ${obstacle} (${figure}): slide it ${d.short} mm along its back wall, away from ${obstacle}, and its other side still keeps ${d.required} mm${orMove}.`;
  const width = 2 * m.half + near.m.measured + far.measured;
  if (far.by?.kind === "wall") chargeSteps(ctx.ir.walls.length);
  const other = far.by !== null ? obstaclePhrase(far.by, ctx).hint : "its other side";
  return `"${f.id}"'s centreline is ${d.available} mm from ${obstacle} (${figure}), and the space across it, from ${obstacle} to ${other}, is ${mm(width)} mm, under the ${mm(2 * need)} mm a WC needs: move it to a wider run${movable ? `, or move ${obstacle}` : ""}.`;
}

/**
 * A tall unit ({@link isTallUnit}: a fridge, wardrobe, bookcase or locker) standing in front of
 * a window (plan-soundness PS2.11b). The window's band is its span along its straight host
 * wall, at most {@link LintRuleset.fixtureWallTolMm} either side of the wall's centreline: the
 * same "against the wall" measure `W_FIXTURE_FLOATING` uses, so the rule judges a unit standing
 * against the window's wall, on either side of it, not one across the room. The unit warns when
 * its footprint overlaps that band with positive area. A window whose sill is at or above a door
 * head (2100 mm, `DOOR_HEAD`) is a high window over full-height storage and is not judged; a
 * window on a curved wall files a `curved-window-host` coverage skip. One warning per unit and
 * window it covers, in source order; hint only, no fix (the author chooses which to move).
 *
 * A window that reaches the floor ({@link isFloorLength}: `sill 0`) has no sill to stand a low unit
 * under, so any piece standing against it is reported too ({@link isLowUnit}, {@link lowUnitCover}).
 * A window with no `sill` clause is not one: it takes the 900 mm default, so a plan that authors no
 * heights never reaches this arm.
 */
export const furnitureOverWindow: LintRule = {
  name: "furniture-over-window",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_FURNITURE_OVER_WINDOW"],
  check: meteredFixtureCheck("windows behind furniture", (ctx, offer) => {
    const reached = floorLengthFor(ctx, chargeSteps);
    const pieces = ctx.furniture.filter((f) => isTallUnit(f.category) || (isLowUnit(f.category) && reached(f)));
    if (pieces.length === 0 || ctx.windows.length === 0) return [];
    const bandsFor = bandsByFloor(ctx, chargeSteps, () => ctx.skip("curved-window-host"));
    const tol = ctx.rules.fixtureWallTolMm;
    const slide = slideSearch(ctx);
    const take = takeOutline(ctx);
    const out: Diagnostic[] = [];
    for (const f of pieces) {
      const tall = isTallUnit(f.category);
      // One slide is worked out per piece, on its first window: each reads every other piece, so
      // a pile of windows in one place would otherwise cost a cube of the plan.
      let slideOwed = !f.poly;
      for (const band of bandsFor(f)) {
        const { w } = band;
        if (!tall && !isFloorLength(band)) continue;
        const cover = (tall ? windowCover : lowUnitCover)(band, footprintOf(f), tol, take);
        if (cover === null) continue;
        const name = pieceName(f);
        const covered = mm(cover.covered);
        const values = { subject: f, measured: covered, other: w };
        /** The hint with the general advice, and with the slide in its place when one fits. */
        const hints = (general: string, hint: (move: string) => string): string[] => {
          if (!slideOwed) return [hint(general)];
          slideOwed = false;
          return offer(hint(general), () => hint(slide(f, band, cover) ?? general));
        };
        if (!tall) {
          const low: Diagnostic = {
            severity: "warning",
            code: "W_FURNITURE_OVER_WINDOW",
            ...ctx.at(f),
            message: `${subject(f, name, ctx)} stands against ${covered} mm of ${an(mm(w.width))} mm floor-length window, so the glass is not clear to the floor there.`,
            hints: hints(
              "stand it away from the glass",
              (move) =>
                `${capFirst(pieceRef(f, ctx))} stands against ${covered} mm of ${w._idAuthored === true ? `window "${w.id}"` : `the ${mm(w.width)} mm window`} on ${wallRef(ctx.ir.walls, w.host!)}: ${move}, or raise the window's \`sill\` above it, or move the window.`,
            ),
          };
          out.push(citeValues(low, values));
          continue;
        }
        const found: Diagnostic = {
          severity: "warning",
          code: "W_FURNITURE_OVER_WINDOW",
          ...ctx.at(f),
          message: `${subject(f, name, ctx)} stands in front of ${covered} mm of ${an(mm(w.width))} mm window: a tall unit against the glass blocks its light and view.`,
          hints: hints(
            "stand it on a stretch of wall with no window",
            (move) =>
              `"${f.id}" covers ${covered} mm of window "${w.id}" on ${wallRef(ctx.ir.walls, w.host!)}: ${move}, or move the window${isFloorLength(band) ? "" : `, or stand a unit no higher than the sill (${mm(band.sill)} mm${band.sill === w.sill ? "" : " above this floor"}) there instead`}.`,
          ),
        };
        out.push(citeValues(found, values));
      }
    }
    return out;
  }),
};

/** Does every hob that has its landing keep it ({@link shortLanding}) with piece `f` moved to where `moved` is? The
 *  pieces are indexed once, and a hob is read as it stands once. Every read is charged before it is made. */
export function keepsLandings(ctx: LintContext): (f: RFurniture, moved: RFurniture) => boolean {
  const need = Math.max(ctx.rules.hobLandingMm ?? 0, ctx.rules.hobLandingLongMm ?? 0);
  // A worktop further out than the longer landing changes neither side's verdict.
  const reach = need + 1;
  const around = (f: RFurniture): GridBox => {
    const { x, y, w, h } = rectOf(f);
    return { minX: x - reach, minY: y - reach, maxX: x + w + reach, maxY: y + h + reach };
  };
  let near: { counters: ReturnType<typeof nearbyFurniture>; hobs: ReturnType<typeof nearbyFurniture> } | undefined;
  const nearby = () => {
    if (near === undefined) {
      chargeSteps(2 * ctx.furniture.length);
      near = {
        counters: nearbyFurniture(ctx.furniture.filter((c) => isLandingCounter(c.category))),
        hobs: nearbyFurniture(ctx.furniture.filter((h) => !h.poly && isCookingSurface(h.category))),
      };
    }
    return near;
  };
  /** Is hob `f` short of its landing, once worktop `from` stands as `to`? */
  const short = (f: RFurniture, from?: RFurniture, to?: RFurniture): boolean => {
    const by = nearby()
      .counters(around(f))
      .map((c) => (c === from ? to! : c));
    const found = shortLanding(ctx, f, by, chargeSteps) !== null;
    ctx.work.hobLandingTests = (ctx.work.hobLandingTests ?? 0) + 2 * by.length;
    return found;
  };
  const shortNow = new Map<RFurniture, boolean>();
  const landed = (hob: RFurniture): boolean => {
    const was = shortNow.get(hob) ?? short(hob);
    shortNow.set(hob, was);
    return !was;
  };
  const landings = need > 0 && judgesAsDwelling(ctx);
  return (f, moved) => {
    if (!landings) return true;
    if (isCookingSurface(f.category)) return f.poly !== undefined || !landed(f) || !short(moved);
    if (!isLandingCounter(f.category)) return true;
    return nearby()
      .hobs(around(f))
      .every((h) => !landed(h) || !short(h, f, moved));
  };
}

/**
 * The slide along the wall that takes a piece clear of a window's span, in words, or `null`
 * when neither way works: a sofa longer than the wall beside the window has nowhere to go, and a
 * hint must not send it through the corner. The shorter way first; each is rounded up to where the
 * plan's `grid` keeps it ({@link slideMm}), stays on the piece's room's floor, passes the placement
 * check, keeps the piece's back on a wall when it is on one, and leaves no hob short of
 * the landing it has now ({@link shortLanding}). A hob that is short already is not measured again: its
 * `W_HOB_NO_LANDING` is reported where it stands. The walk round the moved piece is not measured.
 *
 * One search serves a rule's run on a storey: the pieces, the worktops and the hobs are indexed once,
 * and whether a hob is short as the plan stands is read once a hob. A slide then re-measures only the
 * hobs near the piece, each against the worktops near it. Every read is charged before it is made
 * (`meteredFixtureCheck`); past the budget the hint stays the general one.
 */
export function slideSearch(
  ctx: LintContext,
): (f: RFurniture, band: Pick<WindowBand, "w" | "d">, cover: Pick<WindowCover, "lo" | "hi">) => string | null {
  const { clear } = offsetSearch(ctx);
  const roomReads = ctx.rooms.reduce((n, r) => n + (r.poly?.length ?? 4), 0);
  const lands = keepsLandings(ctx);
  return (f, { w, d }, cover) => {
    chargeFixtureReads(2 * roomReads);
    const fr = rectOf(f);
    const room = roomOf(f, ctx);
    const box = room === null ? undefined : ctx.roomRects.get(room.id);
    const back = backEdgeOfDeg(f.rotate ?? 0);
    const backed = (r: BBox): boolean => {
      chargeSteps(ctx.wallSegs.length);
      return backingWallForRoomEdge(r, back, ctx.ir.walls, ctx.rules.fixtureWallTolMm, ctx.wallSegs) !== null;
    };
    const fits = (way: 1 | -1, by: number): boolean => {
      const { x, y } = slidTo(f, { x: d.x * way, y: d.y * way }, by, ctx.ir.grid);
      const moved = { x, y, w: fr.w, h: fr.h };
      if (box?.poly) chargeFixtureReads(8 * box.poly.length);
      return (
        (box === undefined || rectInRoomBox(moved, box)) &&
        clear(moved, f) &&
        (backed(moved) || !backed(fr)) &&
        lands(f, { ...f, at: { x, y } })
      );
    };
    const toStart = slideMm(f, { x: -d.x, y: -d.y }, cover.hi + w.width / 2, ctx.ir.grid);
    const toEnd = slideMm(f, d, w.width / 2 - cover.lo, ctx.ir.grid);
    const ways: Array<[1 | -1, number, string]> = [
      [-1, toStart, "start (its end nearer the wall's first point)"],
      [1, toEnd, "end (its end nearer the wall's last point)"],
    ];
    if (toEnd < toStart) ways.reverse();
    const fit = ways.find(([way, by]) => fits(way, by));
    return fit ? `slide it ${mm(fit[1])} mm along the wall past the window's ${fit[2]}` : null;
  };
}

/** Is the piece placed by `at (x,y)`, whose numbers snap to the plan's grid where they are written? */
const placedAt = (f: RFurniture): boolean => f._placement === undefined || f._placement === "absolute";

/**
 * The least slide of `f`, at least `by` mm in direction `d`, that the plan's `grid` keeps, so that a
 * figure a hint gives is the one that is drawn: whole steps from where a piece written `at (x,y)` stands,
 * and up to the next grid line for one a wall or an anchor places, which may stand off the grid. Whole
 * millimetres, rounded up: a piece at 2410.6 bound for 2700 is sent 290, never 289.
 */
function slideMm(f: RFurniture, d: Point, by: number, grid: number): number {
  if (!(grid > 0)) return Math.ceil(by);
  const steps = (v: number): number => Math.ceil(v / grid - 1e-9) * grid;
  const whole = (v: number): number => Math.ceil(v - 1e-9);
  if (placedAt(f)) return whole(steps(by));
  if (d.x !== 0 && d.y !== 0) return Math.ceil(by);
  const from = d.x !== 0 ? f.at.x * d.x : f.at.y * d.y;
  return whole(steps(from + by) - from);
}

/** Where `f` is drawn once slid `by` mm in direction `d`: on an oblique wall `at (x,y)` snaps off the line. */
function slidTo(f: RFurniture, d: Point, by: number, grid: number): Point {
  const step = (v: number): number => (grid > 0 && placedAt(f) ? snapToGrid(v, grid) : v);
  return { x: f.at.x + step(d.x * by), y: f.at.y + step(d.y * by) };
}

/**
 * A cooking surface (`stove`, `hob`, `cooktop`) standing under a window (plan-soundness PS2.46):
 * its footprint overlaps, with positive area, a window's span along its straight host within
 * {@link LintRuleset.fixtureWallTolMm} of the host's centreline, the band `W_FURNITURE_OVER_WINDOW`
 * reads ({@link windowBands}, {@link windowCover}), and stands against that host: its side nearest
 * the host lies on the wall's face ({@link hobWindowCover}, PS2.64), so a hob on a return wall,
 * clear of the window wall with a corner in the band, is beside the window and not under it. A
 * long `island` draws a hob plate into itself and is read as one: the span covered is the plate's,
 * where it is drawn, and the side against the host is the island's ({@link pieceHobCover}); against
 * a floor-length window the island's outline is also `W_FURNITURE_OVER_WINDOW`'s low unit, a
 * different span and defect. Its own code, not that rule's second set: a
 * hob is a low unit and blocks no light, and the defect is a different one. Source: the NKBA
 * Kitchen Planning Guidelines with Access Standards, guideline 20 (cooking surface safety): "Do
 * not locate the cooking surface under an operable window", and window treatments above it
 * should not use flammable materials (read in the NKBA guidelines PDF [V]): a curtain or blind
 * over the flames, and the reach across the burners to open the window. ArchLang does not model
 * whether a window opens, so every window is judged; a window whose sill is at or above a door
 * head (2100 mm) is out of reach and is not, as for the tall unit; one on a curved host files the
 * `curved-window-host` skip. Every plan is read, a café's kitchen as a dwelling's: the hazard is
 * the hob's, whoever cooks on it. One warning per hob and window, in source order; no fix (the
 * author chooses which to move).
 */
export const hobUnderWindow: LintRule = {
  name: "hob-under-window",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_HOB_UNDER_WINDOW"],
  check: meteredFixtureCheck("windows over hobs", (ctx, offer) => {
    const hobs = ctx.furniture.filter(cooksOn);
    if (hobs.length === 0 || ctx.windows.length === 0) return [];
    const bandsFor = bandsByFloor(ctx, chargeSteps, () => ctx.skip("curved-window-host"));
    const tol = ctx.rules.fixtureWallTolMm;
    const slide = slideSearch(ctx);
    const out: Diagnostic[] = [];
    for (const f of hobs) {
      let slideOwed = !f.poly; // One slide per hob, as for `furnitureOverWindow`.
      for (const band of bandsFor(f)) {
        const cover = pieceHobCover(band, f, tol, takeOutline(ctx));
        if (cover === null) continue;
        const { w } = band;
        /** The hint with the general advice, and with the slide in its place when one fits. */
        const hints = (general: string, hint: (move: string) => string): string[] => {
          if (!slideOwed) return [hint(general)];
          slideOwed = false;
          return offer(hint(general), () => hint(slide(f, band, cover) ?? general));
        };
        const name = hobName(f);
        const covered = mm(cover.covered);
        const found: Diagnostic = {
          severity: "warning",
          code: "W_HOB_UNDER_WINDOW",
          ...ctx.at(f),
          message: `${subject(f, name, ctx)} stands under ${covered} mm of ${an(mm(w.width))} mm window: a cooking surface under a window puts its curtain or blind over the flames, and the reach to open it across the burners.`,
          hints: hints(
            "stand it on a stretch of wall with no window",
            (move) =>
              `${capFirst(pieceRef(f, ctx))} stands under ${covered} mm of ${w._idAuthored === true ? `window "${w.id}"` : `the ${mm(w.width)} mm window`} on ${wallRef(ctx.ir.walls, w.host!)}: ${move} and stand the sink or a worktop under the window, or move the window.`,
          ),
        };
        out.push(citeValues(found, { subject: f, measured: covered, other: w }));
      }
    }
    return out;
  }),
};

/**
 * A cooking surface (an island's drawn hob plate included, as for {@link hobUnderWindow}) with a
 * fridge or other tall unit ({@link isTallUnit}) beside it, nearer than
 * {@link LintRuleset.hobLandingMm} (plan-soundness PS2.11e, the hob-to-fridge gap). Each side of
 * the hob (the two edges beside its back, its `rotate`, as `clear sides` reads them, ADR 0029 §4)
 * is a strip the figure deep over the hob's depth; a tall unit whose footprint overlaps it with
 * positive area stands that near. Source: the NKBA Kitchen Planning Guidelines with Access
 * Standards, guideline 17 (cook surface landing area): "a minimum of 12" of landing area on one
 * side of a cooking surface and 15" on the other side" (read in the NKBA guidelines PDF and the
 * NKBA consumer checklist [V]); a tall unit inside 12 in leaves that side less than the lesser
 * landing, whichever side it is on. The strip is measured against the walls too, so a fridge
 * behind a partition is not beside the hob, and rooms do not enter it: an open-plan join has no
 * wall ({@link hobSideGap}). A wall beside the hob is not judged here (the landing rule
 * would read it too: card PS2.59). Every plan is read, as for {@link hobUnderWindow}. One warning
 * per hob, on its nearer short side; no fix (which piece moves, or whether a worktop goes
 * between, is the author's).
 */
export const hobFridgeGap: LintRule = {
  name: "hob-fridge-gap",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_HOB_FRIDGE_GAP"],
  check(ctx: LintContext): Diagnostic[] {
    const need = ctx.rules.hobLandingMm;
    if (need === null) return [];
    const hobs = ctx.furniture.filter(cooksOn);
    if (hobs.length === 0) return [];
    const tall = ctx.furniture.filter((f) => isTallUnit(f.category));
    if (tall.length === 0) return [];
    const out: Diagnostic[] = [];
    const counters = ctx.furniture.filter((f) => isLandingCounter(f.category));
    for (const f of hobs) {
      const near = hobSideGap(ctx, f, tall, need);
      if (near === null) continue;
      const by = near.piece;
      const long = longLandingBeside(ctx, f, by, counters);
      const once =
        long === null
          ? ""
          : ` (${deficitMm(long, near.gap).short} mm leaves the ${deficitMm(long, 0).required} mm of worktop \`W_HOB_NO_LANDING\` asks for on one side)`;
      const d = deficitMm(need, near.gap);
      const byName = pieceName(by);
      const found = cite(ctx.rules, "hobLandingMm", {
        severity: "warning",
        code: "W_HOB_FRIDGE_GAP",
        ...ctx.at(f),
        message: `${subject(f, hobName(f), ctx)} stands ${d.available} mm from the ${byName} beside it; a cooking surface needs ${d.required} mm of worktop on each side before a tall unit (${d.short} mm short).`,
        hints: [
          `${capFirst(pieceRef(f, ctx))} is ${d.available} mm from ${pieceRef(by, ctx)} (the ruleset's \`hobLandingMm\` is ${d.required} mm): move one of them ${d.short} mm further along the run${once} and put a worktop in the gap, or stand the ${byName} at the far end of the run.`,
        ],
      });
      out.push(
        citeValues(found, { subject: f, measured: d.available, limit: d.required, residual: d.short, other: by }),
      );
    }
    return out;
  },
};

/**
 * What `W_HOB_NO_LANDING` reads of hob `f`: its two landings and the ways to give the pair its walls
 * allow, or `null` when it reports nothing: the pair is there, or the side walls leave no room for it.
 */
function shortLanding(
  ctx: LintContext,
  f: RFurniture,
  counters: readonly RFurniture[],
  pay?: (steps: number) => void,
): { a: HobLandingSide; b: HobLandingSide; ways: { lo: HobLandingSide; hi: HobLandingSide }[] } | null {
  const one = ctx.rules.hobLandingMm ?? 0;
  const other = ctx.rules.hobLandingLongMm ?? 0;
  const [a, b] = hobLandings(ctx, f, counters, Math.max(one, other), pay);
  const room = (s: HobLandingSide, need: number): boolean => s.wall === null || s.wall >= need;
  // The two ways to give the pair: a's side the lesser figure and b's the greater, or the
  // other way round. Walls alone ruling out both is the end-of-run case (PS2.59).
  const ways = [
    { lo: a, hi: b },
    { lo: b, hi: a },
  ].filter((w) => room(w.lo, one) && room(w.hi, other));
  if (ways.length === 0) return null;
  return Math.min(a.landing, b.landing) >= one && Math.max(a.landing, b.landing) >= other ? null : { a, b, ways };
}

/**
 * The longer landing the gap to tall unit `by` has to make room for, when hob `f` has it on neither side and the walls leave
 * room for it on this one: `W_HOB_NO_LANDING` then asks for it, and one move answers both. Else null. Charged as that
 * rule charges a hob.
 */
function longLandingBeside(
  ctx: LintContext,
  f: RFurniture,
  by: RFurniture,
  counters: readonly RFurniture[],
): number | null {
  const [lesser, greater] = [ctx.rules.hobLandingMm ?? 0, ctx.rules.hobLandingLongMm];
  if (greater === null || greater <= lesser || !isCookingSurface(f.category) || !judgesAsDwelling(ctx)) return null;
  ctx.work.hobLandingTests = (ctx.work.hobLandingTests ?? 0) + 2 * counters.length;
  const sides = hobLandings(ctx, f, counters, greater);
  if (sides.some((s) => s.landing >= greater)) return null;
  const mid = { x: by.at.x + by.size.w / 2, y: by.at.y + by.size.h / 2 };
  const out = ({ strip: { u, face } }: HobLandingSide): number =>
    u.x !== 0 ? (mid.x - face) * u.x : (mid.y - face) * u.y;
  const [here, there] = out(sides[0]) >= out(sides[1]) ? sides : [sides[1], sides[0]];
  const room = (s: HobLandingSide, mm: number): boolean => s.wall === null || s.wall >= mm;
  return room(here, greater) && room(there, lesser) ? greater : null;
}

/**
 * Runs one hob's search for counters to quote under the storey's share of the plan's lint steps (card RM9.581).
 *
 * One search reads the pieces near two counters, and every wall, door and opening of the storey, so all of them
 * together grow as the hobs times the walls. The share is `MAX_LINT_PLAN_STEPS` over the storeys, at most one
 * storey's meter, as the demolished runs have theirs (`src/analyze/demolished-runs.ts`): the storeys together stay
 * under that total, and no other rule is left short by it. A search the share is short for quotes nothing and
 * files `hint-budget`, and none is tried after it. A copy of the storey that checks a quoted set (`isVerifying`)
 * reads the findings and never a hint, so nothing is searched there.
 */
function landingQuotes(
  ctx: LintContext,
): (search: (clear: ReturnType<typeof offsetSearch>["clear"]) => string[] | null) => string[] | null {
  if (isVerifying(ctx)) return () => null;
  const steps = { left: Math.min(MAX_EVAL_STEPS, Math.floor(MAX_LINT_PLAN_STEPS / (ctx.ir._storeyCount ?? 1))) };
  let near: ReturnType<typeof offsetSearch> | undefined;
  return (search) => {
    if (steps.left > 0) {
      const run = drawStorey(steps, 0, () => {
        near ??= offsetSearch(ctx);
        return search(near.clear);
      });
      if (!run.stop) return run.value;
      steps.left = 0;
    }
    ctx.skip("hint-budget");
    return null;
  };
}

/**
 * A cooking surface without the worktop a cook lands a pan on, either side of it (product roadmap
 * RM9.6, coverage class CV11). Source: the NKBA Kitchen Planning Guidelines with Access Standards,
 * guideline 17 (cook surface landing area): "a minimum of 12" of landing area on one side of a
 * cooking surface and 15" on the other side" [V]: {@link LintRuleset.hobLandingMm} (305 mm) on
 * one side and {@link LintRuleset.hobLandingLongMm} (381 mm) on the other. Each side's landing is
 * the run of counters (`counter`, `worktop`) abutting the hob's side face with no gap, each
 * abutting the one before ({@link hobLandings}); a sink, a fridge, a bar counter, an island or
 * bare floor lands nothing. The hob warns when the shorter of its two landings is under the first
 * figure or the longer under the second.
 *
 * Beside its neighbours:
 *  - a hob `W_HOB_FRIDGE_GAP` reports (a tall unit inside the lesser landing on a side) is judged here
 *    too (RM9.572): that rule names the tall unit to move, this one the worktop, and moving the unit alone
 *    leaves the hob with nowhere to land a pan;
 *  - a hob whose side walls alone leave no room for the pair (a straight wall body inside the
 *    lesser figure on a side, or inside the greater on both) is the hob's position at the end of
 *    a run, not a missing worktop, and is not judged here (card PS2.59 measures that case first).
 *
 * Only a plan that reads as a dwelling is judged ({@link judgesAsDwelling}, PS2.18): NKBA plans a
 * home's kitchen, so a café's or an office kitchenette's hob is declared `non-dwelling` instead
 * (`residential-basic` judges every plan). One warning per hob, at the hob. No machine fix: the
 * hint quotes the counters that land it where they can stand ({@link pasteLandingCounters}: one
 * against the hob's wall abutting each short side's run, re-measured with them standing before it
 * is quoted), and otherwise says what to stand where. Its work is charged to
 * `ctx.work.hobLandingTests` before it runs: per hob judged, one test per counter on each side;
 * per quoted fix tried, its two placement checks and the re-measure. The quoting is also held to a count of steps
 * ({@link landingQuotes}): past it every hob still warns, and the hint says what to stand where.
 */
export const hobNoLanding: LintRule = {
  name: "hob-no-landing",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_HOB_NO_LANDING"],
  // A quoted defining set that stands a hob with no worktop beside it raises this code: the set
  // is re-linted against it, and the landed set quoted in its place (`withClearances`).
  readsFurniture: true,
  check(ctx: LintContext): Diagnostic[] {
    const lesser = ctx.rules.hobLandingMm;
    const greater = ctx.rules.hobLandingLongMm;
    if (lesser === null && greater === null) return [];
    // A free-standing cooking surface only, not an island's drawn hob plate (`cooksOn`, which the
    // two rules above judge): the plate stands on the island's own worktop, so the island is its
    // landing (PR #1092 round 2). How much worktop is left beside it is not read. The symbol keeps
    // `HOB_LANDING_MM` at the island's end where it has the length (`hobEndGap`,
    // `elements/glyphs-kitchen.ts`), but a plate moved onto the cabinets of a seated island
    // (`ontoCabinet`) can stand nearer: 244 mm on `size 1200x600 seating right stools 1 overhang 500`.
    // One drawn by its outline has no back, so no side to land a pan on.
    const hobs = ctx.furniture.filter((f) => !f.poly && isCookingSurface(f.category));
    if (hobs.length === 0) return [];
    // NKBA's guidelines plan a home's kitchen: an office kitchenette or a café's is not judged.
    if (!judgesAsDwelling(ctx)) {
      ctx.skip("non-dwelling");
      return [];
    }
    const counters = ctx.furniture.filter((f) => isLandingCounter(f.category));
    const one = lesser ?? 0;
    const other = greater ?? 0;
    const out: Diagnostic[] = [];
    const quoted = landingQuotes(ctx);
    for (const f of hobs) {
      ctx.work.hobLandingTests = (ctx.work.hobLandingTests ?? 0) + 2 * counters.length;
      const short = shortLanding(ctx, f, counters);
      if (short === null) continue;
      const { a, b, ways } = short;
      const [lo, hi] = a.landing <= b.landing ? [a, b] : [b, a];
      // The hint's way: the one that adds the least worktop; on a tie, the shorter side takes the
      // lesser figure. Its text names each side by the worktop it has, never by a direction, so
      // it does not depend on which side a turn of the frame lists first.
      const cost = (w: { lo: HobLandingSide; hi: HobLandingSide }): number =>
        Math.max(0, one - w.lo.landing) + Math.max(0, other - w.hi.landing);
      const way = ways.reduce((p, q) => (cost(q) < cost(p) || (cost(q) === cost(p) && q.lo === lo) ? q : p));
      const has = (s: HobLandingSide): string => deficitMm(0, s.landing).available;
      const bare = has(a) === "0" && has(b) === "0";
      const adds = [
        { side: way.lo, need: one, where: "one side" },
        { side: way.hi, need: other, where: "the other" },
      ].flatMap(({ side, need, where }) => {
        const d = deficitMm(need, side.landing);
        if (d.short === "0") return [];
        if (bare) return [`${d.short} mm of counter against ${where}`];
        return [
          d.available === "0"
            ? `${d.short} mm of counter against the side with none`
            : `${d.short} mm more counter on the side with ${d.available} mm`,
        ];
      });
      // The fix, quoted where it can be: a counter against the hob's wall abutting each short side's
      // run, the hint's way first, then the other. Kept only when the hob, re-measured with them
      // standing, lands the pair. Each try is charged before it runs: two placement checks, then
      // one test per counter on each side.
      const paste = quoted((clear) => {
        chargeSteps(1 + pairReads(ctx.rooms.length));
        const home = roomOf(f, ctx);
        if (home === null) return null;
        for (const w of [way, ...ways.filter((q) => q !== way)]) {
          ctx.work.hobLandingTests = (ctx.work.hobLandingTests ?? 0) + 2 + 2 * (counters.length + 2);
          const got = pasteLandingCounters(
            ctx,
            home,
            f,
            [
              { ...w.lo, need: one },
              { ...w.hi, need: other },
            ],
            clear,
          );
          if (got === null) continue;
          chargeSteps(1 + pairReads(2 * counters.length) + 2 * ctx.wallSegs.length);
          const [p, q] = hobLandings(ctx, f, [...counters, ...got.pieces], Math.max(one, other));
          if (Math.min(p.landing, q.landing) >= one && Math.max(p.landing, q.landing) >= other) return got.stmts;
        }
        return null;
      });
      const [loMm, hiMm] = [has(lo), has(hi)];
      const lesserMm = lesser === null ? "" : deficitMm(lesser, 0).required;
      const greaterMm = greater === null ? "" : deficitMm(greater, 0).required;
      const needs =
        lesser === null
          ? `${greaterMm} mm of counter abutting one side`
          : greater === null
            ? `${lesserMm} mm of counter abutting each side`
            : `${lesserMm} mm of counter abutting one side and ${greaterMm} mm the other`;
      const figures = [
        ...(lesser === null ? [] : [`\`hobLandingMm\` is ${lesserMm} mm`]),
        ...(greater === null ? [] : [`\`hobLandingLongMm\` ${greaterMm} mm`]),
      ].join(" and ");
      const byLesser = lesser !== null && lo.landing < lesser;
      const found = cite(ctx.rules, byLesser ? "hobLandingMm" : "hobLandingLongMm", {
        severity: "warning",
        code: "W_HOB_NO_LANDING",
        ...ctx.at(f),
        message: `${subject(f, pieceName(f), ctx)} has ${loMm} mm of worktop on one side and ${hiMm} mm on the other; a cooking surface needs ${needs} to land a pan on.`,
        hints: [
          `${capFirst(pieceRef(f, ctx))} lands on ${loMm} mm and ${hiMm} mm of worktop (the ruleset's ${figures}, NKBA guideline 17): ${
            paste === null
              ? `stand ${adds.join(" and ")}, each run abutting the hob with no gap (move the hob along its run first where a piece beside it stands in the way)`
              : `add ${paste.map((q) => `\`${q}\``).join(" and ")}, ${paste.length === 1 ? "which abuts" : "each abutting"} its run with no gap`
          }. A sink, a fridge or bare floor is not a landing.`,
        ],
      });
      // The shorter run is held to the lesser figure and the longer to the greater, or both to the lesser alone.
      const readings = [
        { measured: loMm, limit: lesser === null ? undefined : lesserMm },
        { measured: hiMm, limit: greater === null ? lesserMm : greaterMm },
      ];
      out.push(citeValues(found, { subject: f, ...readings[byLesser ? 0 : 1], readings }));
    }
    return out;
  },
};

/** A piece in a hint: its id when the author wrote one, else its name and the room it is in. */
function pieceRef(f: RFurniture, ctx: LintContext): string {
  if (f._idAuthored === true) return `"${f.id}"`;
  const room = roomOf(f, ctx);
  return `the ${pieceName(f)}${room ? ` in "${ctx.labelOf(room)}"` : ""}`;
}
