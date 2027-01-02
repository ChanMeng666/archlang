/**
 * Kitchen and utility plan symbols: the sink run, the worktop, the hob, the fridge, the
 * built-in appliances and the overhead cabinet.
 *
 * Every symbol is drawn in the visual-polish language the pilot symbols set:
 *
 * - **A pen hierarchy that is also a tone hierarchy.** The OUTLINE of a piece is `thin` (drawn
 *   in the derived symbol ink); anything *inside* it — a worktop edge, a burner, a drain, a
 *   groove, a handle's seat — is `extraThin` (drawn in the lighter detail tone). A hard carcass
 *   is `g.body`; a sunk or glazed surface — a bowl, an oven window — is `g.basin`
 *   (`theme.opening`, or the family's secondary tint under `rendered`), and a control strip is
 *   `g.blank`, the untinted `theme.opening` on every theme.
 * - **Round things are round.** A burner, a knob and a drain is a true `circle`; a bowl, a
 *   drum and a door window is a `roundedRectPath` or a circle, never a tessellated polygon.
 *   Every backend already serializes `circle` and `path` natively.
 * - **Dashes only for what is above the cut plane.** The overhead cabinet and the extract hood
 *   are dashed all the way round; nothing else here dashes anything.
 *
 * ## The three absolutes in this file
 *
 * Every measure below is a FRACTION of the footprint, so a symbol survives any size the
 * catalogue or an author gives it. {@link CABINET_PITCH_MM} is the first exception, and it
 * has to be: base cabinets come in 600 mm units, and the division ticks that make a counter
 * read as cabinetry rather than a plank are spaced by that real-world module, not by a
 * fraction of however long the run happens to be. It is guarded — see {@link drawCounter} —
 * so a legend swatch or any run under two modules simply has no ticks, rather than a dense
 * hatch of them. The island's hob keeps the second, borrowed: the pan landing
 * (`HOB_LANDING_MM`, the lint's own figure) at the island's end, guarded the same way
 * ({@link hobEndGap}). The condenser's is the third: its intake lines keep a 30 mm pitch, so a
 * narrow side gap takes fewer of them ({@link drawCondenser}).
 *
 * ## Handedness
 *
 * A redraw changes drawings, never facts: `describe --facts symmetry` reads whether a symbol has
 * a mirror axis, so a symbol that was mirror-symmetric stays so. The sink, the stove, the oven
 * (range included), the dishwasher, the dryer and the rest are drawn symmetric about their centre
 * line at EVERY aspect — a hob's two large burners stand side by side on the back row, a sink's
 * drainers come in pairs, one either side of the bowls; the fridge is symmetric as an upright
 * and handed as a side-by-side, whose handle sits off-centre on the larger door. The three that were
 * handed before stay handed: a washer with its dial, a microwave with its keypad and an island
 * with its hob or bowl at one end say which end the feature is on, and a mirrored `place`
 * mirrors them.
 *
 * Symbols draw with their back (the side placed against a wall) along the TOP edge;
 * `furniture.render()` quarter-turns the result about the footprint centre. Every function
 * is a pure, deterministic function of (rect, theme, sizes) — no clock, no randomness — and
 * every one must survive a degenerate footprint (the `hasFixtureGlyph` probe asks with a
 * 1×1 rect, and the fuzz asks with 10000×10) without throwing or producing a NaN.
 */

import { pointAt, rectangle } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { HOB_LANDING_MM } from "../fixture-dimensions.js";
import { weightWidth } from "../scene.js";
import type { SceneNode } from "../scene.js";
import type { GlyphCtx, GlyphWeight, Rect } from "./glyph-lib.js";
import {
  bulgeArc,
  centerOf,
  clamp,
  clampCount,
  dashedPattern,
  dashedPoly,
  insetRect,
  insetRectSides,
  rectPoly,
  shortSide,
} from "./glyph-lib.js";

/**
 * The base-cabinet module, in millimetres — one of the three sanctioned absolutes in this file.
 *
 * 600 mm is the near-universal carcass width (GB/T, DIN and the trade all land on it), and
 * a worktop's division ticks are only truthful at that pitch: they say "this run is five
 * cabinets", which a fractional spacing cannot.
 */
export const CABINET_PITCH_MM = 600;

/**
 * Hard ceiling on the number of division ticks any one run may draw.
 *
 * A counter longer than 64 modules (38.4 m) is not a kitchen; it is a fuzz sample or a typo.
 * The cap keeps the primitive count bounded for any footprint rather than trusting the
 * caller's arithmetic — the same reason the repeat count is derived and clamped instead of
 * looped to the rect's edge.
 */
const MAX_DIVISIONS = 64;

/** A straight run across the full width of `r` at height `y`. */
function across(g: GlyphCtx, r: Rect, y: number, weight: GlyphWeight = "extraThin", dashed = false): void {
  g.seg(pointAt(r.x, y), pointAt(r.x + r.w, y), weight, dashed);
}

/**
 * A DASHED circle. {@link GlyphCtx.ring} has no dashed form, and a dashed ring is the one thing a
 * hood's fan needs, so this builds the node the way `dashedPoly` builds a polygon: it names the
 * line type, which the backends follow, AND hands the same pattern as `paint.dash`
 * (`glyph-lib.ts`, the dash convention).
 */
function dashedRing(g: GlyphCtx, center: Point, r: number, weight: GlyphWeight = "extraThin"): void {
  g.nodes.push({
    layer: "furniture",
    prim: { t: "circle", center, r },
    paint: { fill: "none", stroke: g.tone(weight), width: weightWidth(weight, g.sizes), dash: dashedPattern(g.sizes) },
    lineWeight: weight,
    lineType: "dashed",
  });
}

/**
 * Four burners on a 2 × 2 grid inside `area`: the LARGE pair along the back row and the SMALL
 * pair along the front row, each a ring — or, drawn `double`, two concentric rings, the outer the
 * pan support and the inner the flame.
 *
 * Large at the back and small at the front is how a four-zone hob is laid out for the cook (the
 * big pans stay clear of the knobs), and, side by side in a row, no two sizes can make the hob
 * handed: the arrangement is mirror-symmetric about the centre line. The radii are keyed to the
 * smaller half-cell, so the burners clear one another and the area's edge at any aspect.
 *
 * Prim count: 4, or 8 when `double`.
 */
function drawBurners(g: GlyphCtx, area: Rect, double: boolean): void {
  const cw = area.w / 2;
  const ch = area.h / 2;
  const m = Math.min(cw, ch);
  const burners: readonly (readonly [number, number, number])[] = [
    [0.5, 0.5, 0.4],
    [1.5, 0.5, 0.4],
    [0.5, 1.5, 0.29],
    [1.5, 1.5, 0.29],
  ];
  for (const [i, j, k] of burners) {
    const c: Point = pointAt(area.x + cw * i, area.y + ch * j);
    g.ring(c, m * k, "extraThin");
    if (double) g.ring(c, m * k * 0.55, "extraThin");
  }
}

/**
 * A sunk bowl: a rounded rectangle (corners 10% of its short side) in the basin fill with its
 * waste on the centre — a white disc in the detail pen, so it reads as a ring in the bowl and
 * not as a spot. The bowl of a kitchen sink, a laundry tub and an island's prep sink.
 *
 * Prim count: 2.
 */
function sinkBowl(g: GlyphCtx, bowl: Rect): void {
  const m = shortSide(bowl);
  g.rounded(bowl, m * 0.1, g.basin);
  g.dot(centerOf(bowl), m * 0.065, g.basin, "extraThin");
}

/**
 * A tap seen from above: its base (a ring) and the spout swung out from it (a short stroke)
 * toward the bowl. Both are detail.
 *
 * Prim count: 2.
 */
function tap(g: GlyphCtx, base: Point, radius: number, spoutTo: number): void {
  g.ring(base, radius, "extraThin");
  g.vertical(base.x, base.y + radius, spoutTo);
}

// ---------------------------------------------------------------------------
// Kitchen

/**
 * A sink unit: the worktop, one bowl or two with a waste each, a **drainer board** with its
 * grooves on each side once the run is wide enough, and the tap with its spout at the back.
 *
 * **Mirror-symmetric at every aspect**, so a redraw cannot move `describe --facts symmetry`: the
 * bowls are centred as a group, a second bowl joins at aspect 2 or over, and drainers come in
 * PAIRS, one either side — the double-drainer sink, which is what a symmetric sink with a board is.
 * A bowl is never wider than 1.25 times its own depth, so a long run is never one trough: the
 * width the bowls do not take goes to a drainer on each side once that is at least 35% of the
 * bowl's depth, and to plain worktop either side of the group until then (at most 90% of the
 * depth, so a very long run keeps worktop at its ends rather than a plank of grooves).
 *
 * The layout is read off the footprint, on the evidence-not-guess rule the range and the island
 * follow. On the 600-deep run: 600 and 800 wide is one bowl on a worktop (the catalogued 800 x 600
 * is 1.33), about 1010 to 1199 wide is one bowl between two drainers, 1200 to about 1590 is two
 * bowls, and a longer run is two bowls between two drainers.
 *
 * - **Worktop** (body fill, outline pen): the first node.
 * - **Bowls** (white, outline pen): rounded rectangles, corners 10% of the bowl, inside a rim 7%
 *   of the short side wide and below a tap deck 20% of the depth, each with a waste disc.
 * - **Drainers** (detail pen): a recessed board each side, with four grooves running toward the
 *   bowls.
 * - **Tap** (detail pen): a base ring on the deck, centred over the group, and its spout.
 *
 * Every measure is a fraction of a footprint axis or of the short side, and every inset is a
 * multiple of the short side, so nothing escapes a 10000 x 10 rect.
 *
 * Prim count: 5 (one bowl), 7 (two), 15 (one between drainers), 17 (two between drainers).
 */
export function drawKitchenSink(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.poly(rectPoly(r), g.body);

  const bowls = r.w * 10 >= r.h * 20 ? 2 : 1;
  const m = s * 0.07;
  const gap = s * 0.06;
  const iw = r.w - 2 * m;
  const top = r.y + r.h * 0.2;
  const bh = r.y + r.h - m - top;
  const bw = Math.min(bh * 1.25, (iw - (bowls - 1) * gap) / bowls);
  const used = bowls * bw + (bowls - 1) * gap;
  const room = (iw - used) / 2 - gap;
  const drainer = room >= bh * 0.35;
  const dw = drainer ? Math.min(room, bh * 0.9) : 0;
  const total = used + (drainer ? 2 * (dw + gap) : 0);
  const x0 = r.x + (r.w - total) / 2;
  const bx0 = x0 + (drainer ? dw + gap : 0);

  for (let k = 0; k < bowls; k++) sinkBowl(g, rectangle(bx0 + k * (bw + gap), top, bw, bh));

  if (drainer) {
    for (const x of [x0, x0 + total - dw]) {
      const board: Rect = rectangle(x, top, dw, bh);
      g.roundedDetail(board, shortSide(board) * 0.08);
      for (let k = 1; k <= 4; k++) {
        const y = board.y + (bh * k) / 5;
        g.horizontal(y, board.x + dw * 0.12, board.x + dw * 0.88);
      }
    }
  }

  const base = pointAt(r.x + r.w / 2, r.y + r.h * 0.105);
  tap(g, base, s * 0.035, bowls === 1 ? top + bh * 0.2 : r.y + r.h * 0.19);
  return g.nodes;
}

/**
 * A worktop: the slab, an `extraThin` upstand line near the back and an `extraThin` front-edge
 * line near the front, and one division tick per base-cabinet module between the two.
 *
 * The two lines are what make a slab read as a worktop: the back one is the splashback's face,
 * the front one the edge of the top where it overhangs the doors. The ticks are what distinguish
 * a run of cabinetry from a plank, and they are the one place this file measures in real
 * millimetres ({@link CABINET_PITCH_MM}). The guard is the point of the design: a run shorter
 * than TWO modules gets none, so a legend swatch — which is drawn at whatever size the legend
 * cell is — degrades to the plain symbol instead of turning into a comb. Tick `k` sits strictly
 * inside the run, so the last one never lands on the front-right corner and doubles the outline.
 *
 * Prim count: 3, plus one per module boundary (at most 64).
 */
export function drawCounter(r: Rect, g: GlyphCtx): SceneNode[] {
  g.poly(rectPoly(r), g.body);
  const upstandY = r.y + r.h * 0.045;
  const edgeY = r.y + r.h * 0.94;
  across(g, r, upstandY);
  across(g, r, edgeY);

  if (Number.isFinite(r.w) && r.w / CABINET_PITCH_MM >= 2) {
    const count = Math.min(Math.ceil(r.w / CABINET_PITCH_MM) - 1, MAX_DIVISIONS);
    for (let k = 1; k <= count; k++) {
      const x = r.x + k * CABINET_PITCH_MM;
      g.vertical(x, upstandY, edgeY);
    }
  }
  return g.nodes;
}

/**
 * A hob: the slab, the glass plate let into it, four burners — the large pair along the back, the
 * small pair in front — and the row of control knobs along the front. Mirror-symmetric.
 *
 * - **Slab** (body fill, outline pen): the cooker — the first node.
 * - **Plate** (detail pen): the cooking surface, a rounded rectangle 6% of the short side in from
 *   the sides and the back and ending at 74% of the depth.
 * - **Burners** (detail pen): {@link drawBurners} with two concentric rings each.
 * - **Knobs** (detail pen): four discs along the front band, evenly spread.
 *
 * Prim count: 14.
 */
export function drawStove(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.poly(rectPoly(r), g.body);
  const plate: Rect = rectangle(r.x + s * 0.06, r.y + s * 0.06, r.w - s * 0.12, r.h * 0.74 - s * 0.06);
  g.roundedDetail(plate, s * 0.025);
  drawBurners(g, insetRect(plate, 0.03), true);
  for (const f of [0.2, 0.4, 0.6, 0.8]) g.dot(pointAt(r.x + r.w * f, r.y + r.h * 0.895), s * 0.03);
  return g.nodes;
}

/**
 * A fridge-freezer with five ventilation slots behind the top and a recessed pull
 * on the front. A compartment split appears only where the footprint supports it:
 * a **side-by-side** (aspect 1.4 or over, written `r.w * 10 >= r.h * 14`) is two doors, a freezer
 * taking 30% of the width on the left and the fridge the rest. A vertical split runs through the
 * door band. The integer form is the one the basin's double-bowl rule uses, for the same reason:
 * `1.4 * h` is not representable, so the round number an author types at the boundary would fall
 * on the wrong side of its own rule. An upright fridge-freezer's freezer drawer is behind one
 * door and is not seen from above, so it adds nothing.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Door face** (detail pen): a line across the whole width at 86% of the depth.
 * - **Split** (detail pen): side-by-side only, from the door face to the front edge.
 * - **Handle** (detail pen): centred on the upright or offset on the larger leaf.
 *
 * Prim count: 8, or 9 when wide.
 */
export function drawFridge(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.02);
  const faceY = r.y + r.h * 0.86;
  across(g, r, faceY);
  const wide = r.w * 10 >= r.h * 14;
  if (wide) {
    const x = r.x + r.w * 0.3;
    g.seg(pointAt(x, faceY), pointAt(x, r.y + r.h));
  }
  // Leave room for the two strokes of the recess and for white on both sides.
  const pull = rectangle(r.x + r.w * (wide ? 0.66 : 0.5) - 0.24 * s, r.y + r.h * 0.93 - 0.022 * s, 0.48 * s, 0.044 * s);
  g.roundedDetail(pull, pull.h / 2, g.blank);
  for (const i of [-2, -1, 0, 1, 2]) {
    const x = r.x + r.w / 2 + i * s * 0.1;
    g.vertical(x, r.y + s * 0.085, r.y + s * 0.215);
  }
  return g.nodes;
}

/**
 * An oven: the carcass, a control band across the back with three knobs, and the door — its
 * window and its handle bar — **plus a hob when the footprint is wide enough to be a range**
 * rather than a built-under single.
 *
 * The wide branch is not decoration. A 600 mm oven and a 900 mm range cooker are different
 * appliances, they are drawn differently on a real plan, and the footprint is the one thing
 * that tells them apart in a language where the fixture word does not. `r.w * 10 >= r.h * 16`
 * (aspect 1.6) is the threshold; below it the piece is an oven and the back band carries the
 * knobs alone, above it the hob takes the back half and the knobs move to a rail between the
 * hob and the door.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Knobs** (detail pen): three discs on the control band.
 * - **Window** (white, detail pen): the door's glass, a rounded rectangle.
 * - **Handle** (outline pen): a bar across the front.
 * - **Hob** (detail pen), range only: {@link drawBurners} with one ring each, back half. The range is
 *   mirror-symmetric, like the oven, so a redraw leaves `describe --facts symmetry` where it was.
 *
 * Every offset from an edge is a fraction of the SHORT side, never of the axis it sits on —
 * so a knob 0.1 of the short side down from the back edge cannot escape a 10000 x 10
 * footprint, which keying it to `r.h` would not survive.
 *
 * Prim count: 6 for an oven, 10 for a range.
 */
export function drawOven(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const range = r.w * 10 >= r.h * 16;
  g.rounded(r, s * 0.02);

  if (range) {
    drawBurners(g, rectangle(r.x + r.w * 0.1, r.y + s * 0.08, r.w * 0.8, r.h * 0.4), false);
  }

  const knobR = Math.min(s * 0.028, r.w * 0.04, r.h * 0.04);
  const knobY = range ? r.y + r.h * 0.57 : r.y + s * 0.1;
  for (const f of [0.34, 0.5, 0.66]) g.dot(pointAt(r.x + r.w * f, knobY), knobR);

  const win = range ? insetRectSides(r, 0.14, 0.14, 0.64, 0.16) : insetRectSides(r, 0.14, 0.14, 0.3, 0.2);
  g.roundedDetail(win, shortSide(win) * 0.1, g.basin);
  const barY = r.y + r.h * 0.93;
  g.seg(pointAt(r.x + r.w * 0.2, barY), pointAt(r.x + r.w * 0.8, barY));
  return g.nodes;
}

/**
 * A dishwasher with a four-tooth plate rack and a recessed pull.
 *
 * The door is on the FRONT (the bottom edge), which is the side a dishwasher opens to and
 * the opposite of the wall its services run in. Under this module's back-on-top convention
 * the wall is the top edge, so the leaf falls where a plan draws it and the derived
 * quarter-turn from `against wall` aims it into the room.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Panel** (white, detail pen): the tub's top inset 8% of the short side, ending at 78%.
 * - **Plate rack** (detail pen): four upright teeth crossing two rails.
 * - **Control strip** (detail pen): a line across the door at 83% of the depth.
 * - **Pull** (detail pen): a broad recess centred in the front band.
 *
 * Prim count: 10.
 */
export function drawDishwasher(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.02);
  const panel: Rect = rectangle(r.x + s * 0.08, r.y + s * 0.08, r.w - s * 0.16, r.h * 0.78 - s * 0.08);
  g.roundedDetail(panel, s * 0.02, g.basin);
  const cx = r.x + r.w / 2;
  for (const offset of [-0.27, -0.09, 0.09, 0.27]) {
    const x = cx + offset * s;
    g.vertical(x, r.y + r.h * 0.2, r.y + r.h * 0.65);
  }
  for (const f of [0.29, 0.56]) {
    const y = r.y + f * r.h;
    g.horizontal(y, cx - s * 0.35, cx + s * 0.35);
  }
  across(g, r, r.y + r.h * 0.83);
  const pull = rectangle(r.x + r.w * 0.28, r.y + r.h * 0.88, r.w * 0.44, r.h * 0.07);
  g.roundedDetail(pull, s * 0.035, g.blank);
  return g.nodes;
}

/**
 * A kitchen island: the worktop, the line the seating overhang starts at along the front, and —
 * **by aspect** — either a hob or a sink at one end.
 *
 * The old symbol was a slab with a nosing on all four sides, which is a box inside a box:
 * at plan scale it read as an empty table, and nothing about it said kitchen. The two things
 * that do say kitchen are here instead. The **overhang on one long side** is what an island is
 * for — the side you sit at — and it is what distinguishes this from {@link drawCounter}, which
 * has a wall behind it. The **end fitting** follows the footprint, on the same evidence-not-guess
 * rule {@link drawOven}'s range branch follows: a long island (aspect 1.8 or over, written
 * `r.w * 10 >= r.h * 18`) is a run with a hob dropped into it; a compact one is the prep island
 * with a bowl and its tap. Neither is invented — the alternative is one drawing that is wrong for
 * the other half of the islands anyone draws.
 *
 * - **Worktop** (body fill, outline pen): corners eased 1.5% of the short side — the first node.
 * - **Overhang line** (detail pen): across the whole width at 76% of the depth, the front of
 *   the cabinets under the top.
 * - **Hob** (detail pen), long: a plate and {@link drawBurners} (two rings each), at the left-hand
 *   end, a pan landing ({@link hobEndGap}) clear of it.
 * - **Bowl** (outline pen), compact: {@link sinkBowl} left of centre with its {@link tap}.
 *
 * **This symbol is not rotation-symmetric, and the catalog says so.** `island` used to carry
 * `symmetric: true` and the four-sided nosing made that true. A seating side is a
 * distinguishable front, so the flag came off. Nothing observable moved with it:
 * `orientationMatters` reads `(requiresWall || directional) && !symmetric`, and an island is
 * neither wall-requiring nor directional, so it still derives no rotation and still never
 * trips `W_FIXTURE_BACK_TO_ROOM` — pinned by `test/fixture-orientation.test.ts`.
 *
 * The fitting it draws is a kitchen's sink or hob, so the lint credits it as one
 * ({@link islandFitting}, read by `W_ROOM_MISSING_DEFINING` through `drawnFittings`), and its hob
 * is cooked on where it is drawn: the kitchen rules measure the plate ({@link islandHobPlate}), not
 * the island.
 *
 * Under a `seating` clause the cabinets stop short of one side, and `cabinet` is what is left of `r`. The
 * hob or the sink stands there whole ({@link ontoCabinet}), or is not drawn.
 *
 * Prim count: 11 (long), 6 (compact), 2 with no fitting.
 */
export function drawIsland(r: Rect, g: GlyphCtx, cabinet?: Rect): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.015);
  across(g, r, r.y + r.h * 0.76);
  const plate = islandHobPlate(r, cabinet);
  const sink = islandSink(r, cabinet);
  if (plate) {
    g.roundedDetail(plate, s * 0.02);
    drawBurners(g, insetRect(plate, 0.06), true);
  } else if (sink) {
    const { bowl, base } = sink;
    sinkBowl(g, bowl);
    tap(g, base, s * 0.03, bowl.y + bowl.h * 0.15);
  }
  return g.nodes;
}

/** What float noise may add to a length that fits exactly, in mm. */
const FIT_EPS_MM = 1e-6;

/**
 * How far to move `fitting`, drawn in a worktop whose back is at `back`, so that all of it stands on `cabinet`: not at
 * all where it does already, else just past the edge it crossed, by the gap it keeps from the back or half of what is
 * spare. `null` where the cabinet is too small for it: a fitting is never drawn smaller than it is.
 */
function ontoCabinet(fitting: Rect, back: number, cabinet: Rect | undefined): Point | null {
  if (!cabinet) return pointAt(0, 0);
  const gap = fitting.y - back;
  const move = (at: number, size: number, from: number, room: number): number | null => {
    const spare = room - size;
    if (spare < -FIT_EPS_MM) return null;
    if (at >= from - FIT_EPS_MM && at + size <= from + room + FIT_EPS_MM) return 0;
    const margin = Math.min(gap, Math.max(0, spare) / 2);
    return (at < from ? from + margin : from + room - margin - size) - at;
  };
  const x = move(fitting.x, fitting.w, cabinet.x, cabinet.w);
  const y = move(fitting.y, fitting.h, cabinet.y, cabinet.h);
  return x === null || y === null ? null : pointAt(x, y);
}

/** The bowl and the tap's base {@link drawIsland} draws into a compact island, moved as one; `null` with no sink. */
function islandSink(r: Rect, cabinet?: Rect): { bowl: Rect; base: Point } | null {
  if (islandKind(r) !== "kitchen_sink") return null;
  const bowl: Rect = rectangle(r.x + r.w * 0.1, r.y + r.h * 0.22, r.w * 0.38, r.h * 0.46);
  const base = pointAt(bowl.x + bowl.w / 2, r.y + r.h * 0.1);
  const top = base.y - shortSide(r) * 0.03;
  const by = ontoCabinet(rectangle(bowl.x, top, bowl.w, bowl.y + bowl.h - top), r.y, cabinet);
  return (
    by && {
      bowl: rectangle(bowl.x + by.x, bowl.y + by.y, bowl.w, bowl.h),
      base: pointAt(base.x + by.x, base.y + by.y),
    }
  );
}

/**
 * The hob plate {@link drawIsland} draws into an island of footprint `r` (the frame the symbol is
 * drawn in, before its turn or mirror), or `null` when the island draws a sink
 * ({@link islandFitting}). The one rectangle the drawing and the kitchen rules share: the plate is
 * the island's cooking surface, so `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP`, the hob facts and the
 * placement check measure it (`drawnHobPlate`, `elements/furniture.ts`, carries it to the plan as
 * the symbol is carried), never the island's whole footprint. On a seated island it stands on `cabinet`
 * ({@link ontoCabinet}), and is `null` where that is too small for it.
 */
export function islandHobPlate(r: Rect, cabinet?: Rect): Rect | null {
  if (islandKind(r) !== "stove") return null;
  const ah = r.h * 0.6;
  const pw = Math.min(r.w * 0.34, ah * 1.15);
  const plate = rectangle(r.x + hobEndGap(r.w, pw), r.y + r.h * 0.08, pw, ah);
  const by = ontoCabinet(plate, r.y, cabinet);
  return by && rectangle(plate.x + by.x, plate.y + by.y, pw, ah);
}

/**
 * How far (mm) {@link drawIsland}'s hob plate, `pw` long, stands from the island's end along its
 * length `w`: 6% of the length, or the pan landing {@link HOB_LANDING_MM} where that is more (every
 * island shorter than about 5.1 m), so a cook has worktop at the end to land a pan on. Only when the
 * far side of the plate then still keeps MORE than that landing too: an island too short to hold a
 * landing both sides of its hob (never one over about 0.92 m long: a legend swatch or a specimen
 * rather than a kitchen's island) keeps the 6% gap, the guard {@link CABINET_PITCH_MM}'s
 * ticks have, so the symbol degrades to its proportional drawing rather than centring the plate,
 * which would also drop the end it says the hob is at. Strictly more, so the plate is never exactly
 * centred and the symbol stays handed at every footprint. {@link ontoCabinet} may then move the plate of a
 * seated island, and keeps neither.
 */
function hobEndGap(w: number, pw: number): number {
  const end = Math.max(w * 0.06, HOB_LANDING_MM);
  return w - pw - end > HOB_LANDING_MM ? end : w * 0.06;
}

/**
 * The kitchen family whose fitting {@link drawIsland} draws into an island of footprint `r` (the
 * frame the symbol is drawn in, before its turn), or `null` where a seated island's `cabinet` is too small
 * for it, `cabinet` measured from the corner of `r`. The drawing and the lint's reading of it share this, so the two cannot disagree.
 */
export function islandFitting(size: { w: number; h: number }, cabinet?: Rect): "stove" | "kitchen_sink" | null {
  const r = rectangle(0, 0, size.w, size.h);
  if (islandHobPlate(r, cabinet)) return "stove";
  return islandSink(r, cabinet) && "kitchen_sink";
}

/**
 * Which of the two an island of footprint `r` takes, read off the whole worktop: a hob (`stove`) on a long island, aspect 1.8 or
 * over (`r.w * 10 >= r.h * 18`), else a sink (`kitchen_sink`).
 */
function islandKind(r: { w: number; h: number }): "stove" | "kitchen_sink" {
  return r.w * 10 >= r.h * 18 ? "stove" : "kitchen_sink";
}

/**
 * An upper (wall) cabinet — one of the two glyphs in this file whose every node is dashed, and
 * one that reads as cabinetry rather than as a hole in the drawing.
 *
 * A wall cabinet hangs above the horizontal cut a floor plan is taken at, so drafting
 * convention draws it dashed: present, but not cut. Every node carries `lineType: "dashed"`,
 * and the body is unfilled so the base cabinet or appliance it overhangs still reads through
 * it — which is the entire reason the convention exists.
 *
 * What makes it a cabinet: **the door face** — a dashed line across the front band at 84% of the
 * depth — and **door splits on {@link CABINET_PITCH_MM}** from back edge to front, guarded exactly as
 * {@link drawCounter}'s division ticks are (a run under two modules draws none, so a legend
 * swatch degrades to the outline and its door line instead of a comb). A dashed empty rectangle
 * on a plan is a `void`, and that is a different element.
 *
 * Prim count: 2, plus one per module boundary (at most 64).
 */
export function drawUpperCabinet(r: Rect, g: GlyphCtx): SceneNode[] {
  dashedPoly(g, rectPoly(r), "none");
  const faceY = r.y + r.h * 0.84;
  across(g, r, faceY, "extraThin", true);
  if (Number.isFinite(r.w) && r.w / CABINET_PITCH_MM >= 2) {
    const count = Math.min(Math.ceil(r.w / CABINET_PITCH_MM) - 1, MAX_DIVISIONS);
    for (let k = 1; k <= count; k++) {
      const x = r.x + k * CABINET_PITCH_MM;
      g.vertical(x, r.y, r.y + r.h, true);
    }
  }
  return g.nodes;
}

// ---------------------------------------------------------------------------
// Utility

/**
 * The control strip of a laundry appliance: a white band 14% of the depth across the back, inset
 * from the sides — the panel the dial and the buttons sit in. Returns the strip.
 */
function controlStrip(g: GlyphCtx, r: Rect): Rect {
  const s = shortSide(r);
  const strip: Rect = rectangle(r.x + s * 0.07, r.y + s * 0.07, r.w - s * 0.14, r.h * 0.14);
  g.roundedDetail(strip, s * 0.02, g.blank);
  return strip;
}

/**
 * A washing machine: the carcass, the control strip across the back with its dial, and the drum
 * — the door ring with the porthole in it.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Strip** (white, detail pen): {@link controlStrip}, with a dial ring at 78% of the width and
 *   a button disc at 28%. The dial is what makes the symbol handed, as a washer's panel is.
 * - **Door ring** (outline pen): a circle 31% of the short side in radius, centred at 60% of the
 *   depth, over the front of the carcass.
 * - **Porthole** (white, detail pen): the glass, a disc at 62% of the ring — a filled white
 *   centre against {@link drawDryer}'s empty ring, a difference you see without looking twice.
 *
 * Every radius is capped against BOTH axes, not just the short side, so the drum on a
 * 10000 x 10 footprint shrinks with the depth instead of escaping through the front edge.
 *
 * Prim count: 6.
 */
export function drawWasher(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.02);

  const strip = controlStrip(g, r);
  const sy = strip.y + strip.h / 2;
  const dialR = Math.min(strip.h * 0.3, s * 0.04);
  g.ring(pointAt(r.x + r.w * 0.78, sy), dialR, "extraThin");
  g.dot(pointAt(r.x + r.w * 0.28, sy), dialR * 0.45);

  const drum = Math.min(s * 0.31, r.h * 0.34, r.w * 0.45);
  const c: Point = pointAt(r.x + r.w / 2, r.y + r.h * 0.6);
  g.ring(c, drum);
  g.dot(c, drum * 0.62, g.basin, "extraThin");
  return g.nodes;
}

/**
 * A tumble dryer: the washer's carcass and control strip — with the dial on the centre line —
 * an empty drum ring with a horizontal lint filter inside its lower rim.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Strip** (white, detail pen): {@link controlStrip}, with one dial ring in its centre.
 * - **Drum** (outline pen): a ring 29% of the short side in radius at 55% of the depth.
 * - **Filter** (detail pen): three horizontal slots, above the front service recess.
 *
 * Mirror-symmetric about the centre line. Prim count: 8.
 */
export function drawDryer(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.02);

  const strip = controlStrip(g, r);
  g.ring(pointAt(r.x + r.w / 2, strip.y + strip.h / 2), s * 0.04, "extraThin");

  const drum = s * 0.29;
  const c: Point = pointAt(r.x + r.w / 2, r.y + r.h * 0.55);
  g.ring(c, drum);
  // Three horizontal slots shorten towards the lower edge of the drum.
  for (const [drop, half] of [
    [0.055, 0.215],
    [0.12, 0.185],
    [0.185, 0.125],
  ] as const) {
    const y = c.y + drop * s;
    g.horizontal(y, c.x - half * s, c.x + half * s);
  }
  const slotW = r.w * 0.3;
  const slotH = s * 0.04;
  g.roundedDetail(rectangle(r.x + (r.w - slotW) / 2, r.y + r.h * 0.93 - slotH / 2, slotW, slotH), slotH / 2);
  return g.nodes;
}

// ── kitchen & bath ──
//
// Five more kitchen and utility symbols. They are appended at the END of the module for the
// same reason `FIXTURE_FAMILIES` appends: reading order here follows the table's order, which
// is the LEGEND's order, and slotting a range hood in beside the wall cabinet it hangs above
// would put the two lists out of step for nothing.

/**
 * A laundry tub: one deep bowl with a tap, a waste and two wash ribs in front
 * of the waste. The ribs replace the inset step so the drain is visible.
 * The bowl stays 10% in from the sides, from 26% to 92% of the depth.
 *
 * Mirror-symmetric about the centre line. Prim count: 7.
 */
export function drawLaundrySink(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const cx = r.x + r.w / 2;
  g.poly(rectPoly(r), g.body);

  const bowl = insetRectSides(r, 0.1, 0.1, 0.26, 0.08);
  sinkBowl(g, bowl);
  for (const f of [0.7, 0.84]) {
    const y = bowl.y + f * bowl.h;
    g.horizontal(y, bowl.x + bowl.w * 0.14, bowl.x + bowl.w * 0.86);
  }
  tap(g, pointAt(cx, r.y + r.h * 0.11), s * 0.035, bowl.y + shortSide(bowl) * 0.12);
  return g.nodes;
}

/**
 * A water heater / boiler: the cylinder in plan, its jacket, and two pipe stubs running back to
 * the wall.
 *
 * A cylinder seen from above is a circle, and a circle alone is a `fire_pit` or a `stool`.
 * The pipes are what make it a service: two short runs from the vessel to the back edge, the
 * one thing on this drawing that says the piece is connected to something. They also give the
 * symbol a back, which is why the catalog leaves it un-`symmetric` even though its outline
 * would map onto itself — `against wall` then derives a quarter-turn that puts the pipes into
 * the wall rather than into the room.
 *
 * The vessel is pushed toward the FRONT (`r.h - s * 0.5` from the top) so the pipe run has
 * somewhere to be — but only just far enough. Keying that offset to the short side rather
 * than to `r.h` is what keeps the circle inside a footprint of any aspect: the centre is at
 * most `0.5 s` above the bottom edge and the radius is `0.4 s`, so the two cannot cross either
 * way.
 *
 * - **Vessel** (body fill, outline pen): a circle, the first node.
 * - **Jacket** (detail pen): the inner ring at 80% of it.
 * - **Pipes** (detail pen): two strokes, each a fitting-length from the vessel to the back edge,
 *   at 30% of the radius either side of the centre line.
 *
 * Mirror-symmetric about the centre line. Prim count: 4.
 */
export function drawWaterHeater(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const rad = s * 0.4;
  const c: Point = pointAt(r.x + r.w / 2, r.y + r.h - s * 0.5);
  g.dot(c, rad, g.body, "thin");
  g.ring(c, rad * 0.8, "extraThin");
  for (const f of [-0.3, 0.3]) {
    const x = c.x + rad * f;
    g.vertical(x, r.y, c.y - rad * Math.sqrt(1 - f * f));
  }
  return g.nodes;
}

/**
 * An extract hood over a hob: the canopy, the fan ring, four blade radials and the hub —
 * **every one of them dashed**, because a hood hangs above the cut plane exactly as
 * {@link drawUpperCabinet} does.
 *
 * A dashed outline means a thing above the cut plane, which `upper_cabinet`, `roof`, `void`, the
 * outdoor `pergola`/`shed` and the garage door's projection all already say. The two kitchen
 * pieces are told apart by what is INSIDE the outline — a cabinet's door line runs edge to edge,
 * a hood's fan is a ring about the centre — and the fan is a true circle, dashed through
 * {@link dashedRing} (the `ring` factory has no dashed form).
 *
 * - **Canopy** (dashed, outline pen): the footprint, unfilled so the hob under it reads through.
 * - **Fan** (dashed, detail pen): a ring 26% of the short side in radius, four blade radials
 *   running from the hub's ring to the fan's, and the hub ring (22% of the fan's).
 *
 * The first draft also drew the filter panel as an inset dashed rectangle; over a hob it put a
 * third dashed outline on the burners beneath, which is the clutter the dash convention exists
 * to avoid, so it is gone.
 *
 * Mirror-symmetric about the centre line and the centre across. Prim count: 7.
 */
export function drawRangeHood(r: Rect, g: GlyphCtx): SceneNode[] {
  const c = centerOf(r);
  const s = shortSide(r);
  const rad = s * 0.26;
  dashedPoly(g, rectPoly(r), "none");
  dashedRing(g, c, rad);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const [ca, sa] = [Math.cos(a), Math.sin(a)];
    g.seg(
      pointAt(c.x + rad * 0.22 * ca, c.y + rad * 0.22 * sa),
      pointAt(c.x + rad * ca, c.y + rad * sa),
      "extraThin",
      true,
    );
  }
  dashedRing(g, c, rad * 0.22);
  return g.nodes;
}

/**
 * A microwave: the carcass, the door frame over the left three-quarters with its glass window,
 * and the keypad strip on the right with its three buttons.
 *
 * The asymmetry IS the symbol. A microwave is a small box, and a small box on a worktop is
 * indistinguishable from every other small box unless something says which end the door is —
 * so the window is set to one side and the buttons fill the other, which is what every one of
 * them actually looks like. That asymmetry is also what earns the `directional` flag: the
 * back has a vent and belongs against something.
 *
 * - **Carcass** (body fill, outline pen): corners eased 3% of the short side — the first node.
 * - **Door frame** (detail pen): a rounded rectangle from 7% to 72% of the width.
 * - **Window** (white, detail pen): the glass inside the frame.
 * - **Keypad** (detail pen): a strip from 77% to 93% of the width, with three buttons down it.
 *
 * The button radius is capped against BOTH axes and their spread is keyed to the SHORT side, so
 * the column stays on the panel at any aspect instead of running off the front edge.
 *
 * Prim count: 7.
 */
export function drawMicrowave(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.03);
  const frame = insetRectSides(r, 0.07, 0.28, 0.1, 0.1);
  g.roundedDetail(frame, shortSide(frame) * 0.05);
  const win = insetRect(frame, 0.1);
  g.roundedDetail(win, shortSide(win) * 0.08, g.basin);
  const keypad = insetRectSides(r, 0.77, 0.07, 0.1, 0.1);
  g.roundedDetail(keypad, shortSide(keypad) * 0.1);
  const btnR = Math.min(s * 0.035, keypad.w * 0.25, r.h * 0.06);
  for (const k of [-1, 0, 1]) g.dot(pointAt(keypad.x + keypad.w / 2, r.y + r.h / 2 + k * s * 0.17), btnR);
  return g.nodes;
}

/**
 * A bar counter: the top, the line the seating overhang starts at, and 1.2 stools per
 * counter-depth of run.
 *
 * The stools are the point. A bar drawn as a slab with a nosing is a `counter`, and the
 * language already has that word; what makes a bar a bar is that you sit at it. Deriving the
 * count from the run rather than fixing it means a 1.8 m bar draws four stools and a 4 m bar
 * draws eight, which is the arrangement in both cases — and it means an author who has not
 * placed individual `stool` pieces still gets a drawing that reads.
 *
 * `clamp((r.w / r.h) * 1.2, 1, 8)` is the count, and every part of it is load-bearing. The
 * ratio is the FRONT's length against the depth, so it is scale-free. The floor of 1 is what
 * a legend swatch and the `hasFixtureGlyph` 1x1 probe get. The ceiling of 8 is what keeps the
 * primitive budget bounded on a fuzz sample. And {@link clamp} resolves `NaN` to its low
 * bound, so a zero-by-zero footprint draws one stool rather than looping on a `NaN` count.
 *
 * The seat radius is capped at `0.4 * r.w / stools` as well as at the short side: at eight
 * stools the pitch is an eighth of the run, and a radius keyed to depth alone would have the
 * end seats hanging off the ends.
 *
 * - **Top** (body fill, outline pen): the BACK 62% of the footprint — the front band is the
 *   floor you stand a stool on, and filling the whole rect (the first draft) made the stools
 *   read as holes cut in the slab. The first node.
 * - **Overhang line** (detail pen): across the top at 42% of the depth.
 * - **Stools** (white, outline pen): a seat disc each, evenly spread on the front band.
 *
 * Mirror-symmetric about the centre line. Prim count: `2 + stools`, at most 10.
 */
export function drawBarCounter(r: Rect, g: GlyphCtx): SceneNode[] {
  g.poly(rectPoly(barTop(r)), g.body);
  across(g, r, r.y + r.h * 0.42);
  for (const st of barStools(r)) g.dot(st.c, st.r, g.basin, "thin");
  return g.nodes;
}

/** The top {@link drawBarCounter} draws at footprint `r`: all of it but the front band the stools stand on. */
export const barTop = (r: Rect): Rect => rectangle(r.x, r.y, r.w, r.h * 0.62);

/**
 * The stools {@link drawBarCounter} draws at footprint `r`, in draw order, each its seat disc's
 * centre and radius, from the footprint alone: the drawer draws them and `W_SEAT_DRAWN_TWICE`
 * reads them (`familySeats`, a stool sat at facing the top, its sitter's back to the front), one
 * layout.
 */
export function barStools(r: Rect): { c: Point; r: number }[] {
  const s = shortSide(r);
  const stools = Math.round(clamp((r.w / r.h) * 1.2, 1, 8));
  const seat = Math.min(s * 0.14, (r.w * 0.4) / stools);
  const cy = r.y + r.h - s * 0.2;
  const out: { c: Point; r: number }[] = [];
  for (let k = 0; k < stools; k++) out.push({ c: pointAt(r.x + (r.w * (k + 0.5)) / stools, cy), r: seat });
  return out;
}

// ---------------------------------------------------------------------------
// ── the visual-assets tranche (V8) ──

/**
 * The pantry (a tall cabinet, a larder): the carcass, the door-front line near the front face, the
 * door splits through the door band, a pull on each door, and the TALL-UNIT CROSS — two diagonals
 * over the carcass behind the doors.
 *
 * The cross is the drafting convention for a unit that rises through the cut plane to the ceiling
 * (full-height joinery is drawn crossed so it cannot be read as a worktop run), and it is what
 * tells a pantry from a `wardrobe` (a hanging rail) and a `sideboard` (a low carcass). It is
 * solid, not dashed: the cupboard is cut by the plane, not above it. Square-cornered, as tall
 * joinery is. The door count is one per 0.9 depths of width, clamped to `[1, 4]`, so a 600 mm
 * larder is one door and a 1200 mm run two; each pull is centred on its door, which keeps the
 * symbol its own mirror image.
 *
 * Prim count: `3 + 2 x doors`, i.e. 5 at the catalogued 600 x 600.
 */
export function drawPantry(r: Rect, g: GlyphCtx): SceneNode[] {
  g.poly(rectPoly(r), g.body);
  const frontY = r.y + r.h * 0.88;
  g.horizontal(frontY, r.x, r.x + r.w);
  g.seg(pointAt(r.x, r.y), pointAt(r.x + r.w, frontY), "extraThin");
  g.seg(pointAt(r.x + r.w, r.y), pointAt(r.x, frontY), "extraThin");
  const doors = clampCount(r.w / (r.h * 0.9), 1, 4);
  for (let i = 1; i < doors; i++) {
    const x = r.x + (r.w * i) / doors;
    g.vertical(x, frontY, r.y + r.h);
  }
  const pullY = r.y + r.h * 0.94;
  const half = (r.w / doors) * 0.16;
  for (let i = 0; i < doors; i++) {
    const cx = r.x + (r.w * (i + 0.5)) / doors;
    g.horizontal(pullY, cx - half, cx + half);
  }
  return g.nodes;
}

// ---------------------------------------------------------------------------
// ── the new-families batch (product-roadmap RM8.9) ──

/**
 * A split air-conditioner's indoor unit, hung high on its wall: the casing, the louvre line along
 * its front, the air outlet between the louvre and the front face, and the filter line behind.
 *
 * It hangs above the cut plane (its underside is about a door head), so it is drawn DASHED and
 * unfilled, for the reason `upper_cabinet` is: present, not cut, and whatever stands under it has
 * to read through. The back is the wall edge (top), the louvre and the outlet are on the front,
 * which is what the catalogue's `directional` rests on. Mirror-symmetric across its width.
 *
 * Prim count: 4.
 */
export function drawWallAc(r: Rect, g: GlyphCtx): SceneNode[] {
  dashedPoly(g, rectPoly(r), "none");
  across(g, r, r.y + r.h * 0.62, "extraThin", true);
  const inset = Math.min(r.w * 0.08, r.h * 0.4);
  const y = r.y + r.h * 0.82;
  g.horizontal(y, r.x + inset, r.x + r.w - inset, true);
  across(g, r, r.y + r.h * 0.18, "extraThin", true);
  return g.nodes;
}

/**
 * A condenser. Four lenticular blades follow the two diagonals of the fan,
 * reflected in pairs without a direction of rotation. The air intakes occupy
 * the space between the fan and each end of the casing.
 *
 * Prim count: 8 to 14, including up to three intake lines on each side.
 */
export function drawCondenser(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.04);
  across(g, r, r.y + r.h * 0.12);
  const c = centerOf(r);
  const fan = pointAt(c.x, r.y + r.h * 0.56);
  const rad = Math.min(r.w * 0.4, r.h * 0.38);
  g.ring(fan, rad, "extraThin");
  const gap = r.w / 2 - rad;
  // Reserve one more interval than there are lines. A 30 mm pitch leaves
  // 14.5 mm clear even beside the heavier casing at 1:100. The count is
  // geometric, independent of the current sheet scale and pen settings.
  const vents = clampCount(Math.floor(gap / 30) - 1, 0, 3);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const at = (d: number) => pointAt(fan.x + sx * d * rad, fan.y + sy * d * rad);
      const a = at(0.1);
      const b = at(0.59);
      const bow = rad * 0.15;
      g.path({ start: a, edges: [...bulgeArc(a, b, bow), ...bulgeArc(b, a, bow)] }, g.blank, "extraThin");
    }
    for (let i = 1; i <= vents; i++) {
      const x = fan.x + sx * (rad + (gap * i) / (vents + 1));
      g.vertical(x, fan.y - rad * 0.68, fan.y + rad * 0.68);
    }
  }
  g.dot(fan, rad * 0.16, g.fillFor(g.material?.secondary));
  return g.nodes;
}

/**
 * A chest freezer: the cabinet, its lid inset from it, the hinge line along the back, and the
 * lid's handle on the front edge. The handle is what says which side the lid lifts from.
 *
 * Prim count: 4.
 */
export function drawChestFreezer(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.rounded(r, s * 0.05);
  g.roundedDetail(insetRect(r, 0.05), s * 0.03, g.body);
  across(g, r, r.y + r.h * 0.12);
  const hw = Math.min(r.w * 0.16, s * 0.3);
  const hh = Math.min(r.h * 0.025, s * 0.025);
  const c = centerOf(r);
  const hy = r.y + r.h * 0.9;
  g.roundedDetail(rectangle(c.x - hw, hy - hh, 2 * hw, 2 * hh), hh, g.blank);
  return g.nodes;
}

/**
 * A wine cooler, built in under a worktop: the cabinet top, the glass door along its front with
 * its handle bar, and the three bottle shelves inside, dashed because the top hides them.
 *
 * Prim count: 6.
 */
export function drawWineFridge(r: Rect, g: GlyphCtx): SceneNode[] {
  g.rounded(r, shortSide(r) * 0.02);
  g.poly(rectPoly(rectangle(r.x, r.y + r.h * 0.86, r.w, r.h * 0.12)), g.basin, "extraThin");
  const c = centerOf(r);
  const hw = r.w * 0.3;
  g.seg(pointAt(c.x - hw, r.y + r.h * 0.92), pointAt(c.x + hw, r.y + r.h * 0.92), "thin");
  for (const f of [0.28, 0.48, 0.68]) across(g, r, r.y + r.h * f, "extraThin", true);
  return g.nodes;
}
