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
 * ## The two absolutes in this file
 *
 * Every measure below is a FRACTION of the footprint, so a symbol survives any size the
 * catalogue or an author gives it. {@link CABINET_PITCH_MM} is the first exception, and it
 * has to be: base cabinets come in 600 mm units, and the division ticks that make a counter
 * read as cabinetry rather than a plank are spaced by that real-world module, not by a
 * fraction of however long the run happens to be. It is guarded — see {@link drawCounter} —
 * so a legend swatch or any run under two modules simply has no ticks, rather than a dense
 * hatch of them. The island's hob keeps the second, borrowed: the pan landing
 * (`HOB_LANDING_MM`, the lint's own figure) at the island's end, guarded the same way
 * ({@link hobEndGap}).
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

import type { Point } from "../ast.js";
import { HOB_LANDING_MM } from "../fixtures-catalog.js";
import { weightWidth } from "../scene.js";
import type { SceneNode } from "../scene.js";
import type { GlyphCtx, GlyphWeight, Rect } from "./glyph-lib.js";
import {
  centerOf,
  clamp,
  clampCount,
  dashedPattern,
  dashedPoly,
  insetRect,
  insetRectSides,
  rectPoly,
  roundedRectPath,
  shortSide,
} from "./glyph-lib.js";

/**
 * The base-cabinet module, in millimetres — one of the two sanctioned absolutes in this file.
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
  g.seg({ x: r.x, y }, { x: r.x + r.w, y }, weight, dashed);
}

/**
 * A DASHED circle. {@link GlyphCtx.ring} has no dashed form, and a dashed ring is the one thing a
 * hood's fan needs, so this builds the node the way `dashedPoly` builds a polygon: it names the
 * line type AND hands the same pattern as `paint.dash`, so the SVG (which follows the name) and
 * the PDF (which follows the number) draw one dash between them.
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
    const c: Point = { x: area.x + cw * i, y: area.y + ch * j };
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
  g.path(roundedRectPath(bowl, m * 0.1), g.basin);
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
  g.seg({ x: base.x, y: base.y + radius }, { x: base.x, y: spoutTo }, "extraThin");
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

  for (let k = 0; k < bowls; k++) sinkBowl(g, { x: bx0 + k * (bw + gap), y: top, w: bw, h: bh });

  if (drainer) {
    for (const x of [x0, x0 + total - dw]) {
      const board: Rect = { x, y: top, w: dw, h: bh };
      g.path(roundedRectPath(board, shortSide(board) * 0.08), "none", "extraThin");
      for (let k = 1; k <= 4; k++) {
        const y = board.y + (bh * k) / 5;
        g.seg({ x: board.x + dw * 0.12, y }, { x: board.x + dw * 0.88, y }, "extraThin");
      }
    }
  }

  const base = { x: r.x + r.w / 2, y: r.y + r.h * 0.105 };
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
      g.seg({ x, y: upstandY }, { x, y: edgeY }, "extraThin");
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
  const plate: Rect = { x: r.x + s * 0.06, y: r.y + s * 0.06, w: r.w - s * 0.12, h: r.h * 0.74 - s * 0.06 };
  g.path(roundedRectPath(plate, s * 0.025), "none", "extraThin");
  drawBurners(g, insetRect(plate, 0.03), true);
  for (const f of [0.2, 0.4, 0.6, 0.8]) g.dot({ x: r.x + r.w * f, y: r.y + r.h * 0.895 }, s * 0.03);
  return g.nodes;
}

/**
 * A fridge-freezer: the carcass, the door's face line near the front, and the handle bar.
 *
 * The door is the front band of the plan — a fridge's door face stands a few centimetres proud of
 * the carcass and carries the handle — so the symbol is a box with a line across its front and a
 * bar on that line. A compartment split is drawn only where the footprint says one is visible:
 * a **side-by-side** (aspect 1.4 or over, written `r.w * 10 >= r.h * 14`) is two doors, a freezer
 * a third of the width on the left and the fridge the rest, so a vertical split runs through the
 * door band. The integer form is the one the basin's double-bowl rule uses, for the same reason:
 * `1.4 * h` is not representable, so the round number an author types at the boundary would fall
 * on the wrong side of its own rule. An upright fridge-freezer's freezer drawer is behind one
 * door and is not seen from above, so it adds nothing.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Door face** (detail pen): a line across the whole width at 86% of the depth.
 * - **Split** (detail pen): side-by-side only, from the door face to the front edge.
 * - **Handle** (outline pen): a bar over the front band, a third of the width, off-centre toward
 *   the opening side of a side-by-side's larger door.
 *
 * Prim count: 3, or 4 when wide.
 */
export function drawFridge(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.02), g.body);
  const faceY = r.y + r.h * 0.86;
  across(g, r, faceY);
  const barY = r.y + r.h * 0.93;
  if (r.w * 10 >= r.h * 14) {
    const x = r.x + r.w * 0.3;
    g.seg({ x, y: faceY }, { x, y: r.y + r.h });
    g.seg({ x: r.x + r.w * 0.5, y: barY }, { x: r.x + r.w * 0.82, y: barY });
  } else {
    g.seg({ x: r.x + r.w * 0.34, y: barY }, { x: r.x + r.w * 0.66, y: barY });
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
  g.path(roundedRectPath(r, s * 0.02), g.body);

  if (range) {
    drawBurners(g, { x: r.x + r.w * 0.1, y: r.y + s * 0.08, w: r.w * 0.8, h: r.h * 0.4 }, false);
  }

  const knobR = Math.min(s * 0.028, r.w * 0.04, r.h * 0.04);
  const knobY = range ? r.y + r.h * 0.57 : r.y + s * 0.1;
  for (const f of [0.34, 0.5, 0.66]) g.dot({ x: r.x + r.w * f, y: knobY }, knobR);

  const win = range ? insetRectSides(r, 0.14, 0.14, 0.64, 0.16) : insetRectSides(r, 0.14, 0.14, 0.3, 0.2);
  g.path(roundedRectPath(win, shortSide(win) * 0.1), g.basin, "extraThin");
  const barY = r.y + r.h * 0.93;
  g.seg({ x: r.x + r.w * 0.2, y: barY }, { x: r.x + r.w * 0.8, y: barY });
  return g.nodes;
}

/**
 * A dishwasher: the carcass, the tub's inset panel with its two rack rails, the control strip
 * and a handle bar across the front.
 *
 * It used to be a box with a dial in the middle of it, which is a washing machine's drawing
 * and not a dishwasher's — the two stand side by side under the same worktop. What separates them
 * is where the detail SITS: a dishwasher's is a panel with racks behind a door on the front edge,
 * a washer's is a drum about its own centre.
 *
 * The door is on the FRONT (the bottom edge), which is the side a dishwasher opens to and
 * the opposite of the wall its services run in. Under this module's back-on-top convention
 * the wall is the top edge, so the leaf falls where a plan draws it and the derived
 * quarter-turn from `against wall` aims it into the room.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Panel** (white, detail pen): the tub's top inset 8% of the short side, ending at 78%.
 * - **Rails** (detail pen): two lines across the panel at 30% and 50% of the depth.
 * - **Control strip** (detail pen): a line across the door at 83% of the depth.
 * - **Handle** (outline pen): a bar centred on the front, 28% of the width.
 *
 * Prim count: 6.
 */
export function drawDishwasher(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.02), g.body);
  const panel: Rect = { x: r.x + s * 0.08, y: r.y + s * 0.08, w: r.w - s * 0.16, h: r.h * 0.78 - s * 0.08 };
  g.path(roundedRectPath(panel, s * 0.02), g.basin, "extraThin");
  for (const f of [0.3, 0.5]) {
    const y = r.y + r.h * f;
    g.seg({ x: r.x + r.w * 0.18, y }, { x: r.x + r.w * 0.82, y }, "extraThin");
  }
  across(g, r, r.y + r.h * 0.83);
  const cx = r.x + r.w / 2;
  const handleY = r.y + r.h * 0.93;
  g.seg({ x: cx - r.w * 0.14, y: handleY }, { x: cx + r.w * 0.14, y: handleY });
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
 * Prim count: 11 (long), 6 (compact).
 */
export function drawIsland(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.015), g.body);
  across(g, r, r.y + r.h * 0.76);
  const plate = islandHobPlate(r);
  if (plate !== null) {
    g.path(roundedRectPath(plate, s * 0.02), "none", "extraThin");
    drawBurners(g, insetRect(plate, 0.06), true);
  } else {
    const bowl: Rect = { x: r.x + r.w * 0.1, y: r.y + r.h * 0.22, w: r.w * 0.38, h: r.h * 0.46 };
    sinkBowl(g, bowl);
    tap(g, { x: bowl.x + bowl.w / 2, y: r.y + r.h * 0.1 }, s * 0.03, bowl.y + bowl.h * 0.15);
  }
  return g.nodes;
}

/**
 * The hob plate {@link drawIsland} draws into an island of footprint `r` (the frame the symbol is
 * drawn in, before its turn or mirror), or `null` when the island draws a sink
 * ({@link islandFitting}). The one rectangle the drawing and the kitchen rules share: the plate is
 * the island's cooking surface, so `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP`, the hob facts and the
 * placement check measure it (`drawnHobPlate`, `elements/furniture.ts`, carries it to the plan as
 * the symbol is carried), never the island's whole footprint.
 */
export function islandHobPlate(r: Rect): Rect | null {
  if (islandFitting(r) !== "stove") return null;
  const ah = r.h * 0.6;
  const pw = Math.min(r.w * 0.34, ah * 1.15);
  return { x: r.x + hobEndGap(r.w, pw), y: r.y + r.h * 0.08, w: pw, h: ah };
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
 * centred and the symbol stays handed at every footprint.
 */
function hobEndGap(w: number, pw: number): number {
  const end = Math.max(w * 0.06, HOB_LANDING_MM);
  return w - pw - end > HOB_LANDING_MM ? end : w * 0.06;
}

/**
 * The kitchen family whose fitting {@link drawIsland} draws into an island of footprint `r` (the
 * frame the symbol is drawn in, before its turn): a hob (`stove`) on a long island, aspect 1.8 or
 * over (`r.w * 10 >= r.h * 18`), else a sink (`kitchen_sink`). The one predicate the drawing and
 * the lint's reading of it share, so the two cannot disagree.
 */
export function islandFitting(r: { w: number; h: number }): "stove" | "kitchen_sink" {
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
      g.seg({ x, y: r.y }, { x, y: r.y + r.h }, "extraThin", true);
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
  const strip: Rect = { x: r.x + s * 0.07, y: r.y + s * 0.07, w: r.w - s * 0.14, h: r.h * 0.14 };
  g.path(roundedRectPath(strip, s * 0.02), g.blank, "extraThin");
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
  g.path(roundedRectPath(r, s * 0.02), g.body);

  const strip = controlStrip(g, r);
  const sy = strip.y + strip.h / 2;
  const dialR = Math.min(strip.h * 0.3, s * 0.04);
  g.ring({ x: r.x + r.w * 0.78, y: sy }, dialR, "extraThin");
  g.dot({ x: r.x + r.w * 0.28, y: sy }, dialR * 0.45);

  const drum = Math.min(s * 0.31, r.h * 0.34, r.w * 0.45);
  const c: Point = { x: r.x + r.w / 2, y: r.y + r.h * 0.6 };
  g.ring(c, drum);
  g.dot(c, drum * 0.62, g.basin, "extraThin");
  return g.nodes;
}

/**
 * A tumble dryer: the washer's carcass and control strip — with the dial on the centre line —
 * the drum with its door ring, and the lint-filter slot across the front.
 *
 * The two appliances are the same box at the same size and sit side by side in most utility
 * rooms, so they need to differ by SHAPE — a glyph carries no text (the fixture label is drawn by
 * the caller, and only when there is no symbol), so a letter is not available to tell them apart
 * even if it were good drafting. The dryer's tells are the centred dial, a drum that is an EMPTY
 * ring with a second ring close inside it (the washer's is a white disc), and the slot.
 *
 * - **Carcass** (body fill, outline pen): corners eased 2% of the short side — the first node.
 * - **Strip** (white, detail pen): {@link controlStrip}, with one dial ring in its centre.
 * - **Drum** (outline pen + detail pen): a ring 29% of the short side in radius at 55% of the
 *   depth, and the gasket ring at 80% of it.
 * - **Filter slot** (detail pen): a short rounded slot centred on the front band, clear of the
 *   drum ring by at least 3% of the short side — at 93% of the depth, where the first draft's 92%
 *   left a 6 mm sliver between two lines.
 *
 * Mirror-symmetric about the centre line. Prim count: 6.
 */
export function drawDryer(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.02), g.body);

  const strip = controlStrip(g, r);
  g.ring({ x: r.x + r.w / 2, y: strip.y + strip.h / 2 }, Math.min(strip.h * 0.3, s * 0.04), "extraThin");

  const drum = Math.min(s * 0.29, r.h * 0.3, r.w * 0.45);
  const c: Point = { x: r.x + r.w / 2, y: r.y + r.h * 0.55 };
  g.ring(c, drum);
  g.ring(c, drum * 0.8, "extraThin");
  const slotW = r.w * 0.3;
  const slotH = s * 0.04;
  g.path(
    roundedRectPath({ x: r.x + (r.w - slotW) / 2, y: r.y + r.h * 0.93 - slotH / 2, w: slotW, h: slotH }, slotH / 2),
    "none",
    "extraThin",
  );
  return g.nodes;
}

// ── kitchen & bath ──
//
// Five more kitchen and utility symbols. They are appended at the END of the module for the
// same reason `FIXTURE_FAMILIES` appends: reading order here follows the table's order, which
// is the LEGEND's order, and slotting a range hood in beside the wall cabinet it hangs above
// would put the two lists out of step for nothing.

/**
 * A laundry tub: the slab, ONE deep bowl with its step and waste, and the tap with its spout.
 *
 * The whole difference from {@link drawKitchenSink} is the count and the depth. A kitchen sink
 * has a drainer and may have two bowls; a laundry sink is one deep one, and the second line
 * inside it — the step down to the floor of the tub — is what says "deep" in a drawing that has
 * no elevation to say it in. Both take a tap at the back, because both are plumbed against a wall.
 *
 * - **Slab** (body fill, outline pen): the first node.
 * - **Bowl** (white, outline pen): {@link sinkBowl}, inset 10% from the sides, from 26% of the
 *   depth to 8% from the front.
 * - **Step** (white, detail pen): the bowl's floor, drawn in by 8% of its short side.
 * - **Tap** (detail pen): a ring and its spout at the back.
 *
 * Mirror-symmetric about the centre line. Prim count: 6.
 */
export function drawLaundrySink(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const cx = r.x + r.w / 2;
  g.poly(rectPoly(r), g.body);

  const bowl = insetRectSides(r, 0.1, 0.1, 0.26, 0.08);
  sinkBowl(g, bowl);
  const step = insetRect(bowl, 0.08);
  g.path(roundedRectPath(step, shortSide(step) * 0.08), g.basin, "extraThin");
  tap(g, { x: cx, y: r.y + r.h * 0.11 }, s * 0.035, bowl.y + shortSide(bowl) * 0.12);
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
  const c: Point = { x: r.x + r.w / 2, y: r.y + r.h - s * 0.5 };
  g.dot(c, rad, g.body, "thin");
  g.ring(c, rad * 0.8, "extraThin");
  for (const f of [-0.3, 0.3]) {
    const x = c.x + rad * f;
    g.seg({ x, y: r.y }, { x, y: c.y - rad * Math.sqrt(1 - f * f) }, "extraThin");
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
      { x: c.x + rad * 0.22 * ca, y: c.y + rad * 0.22 * sa },
      { x: c.x + rad * ca, y: c.y + rad * sa },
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
  g.path(roundedRectPath(r, s * 0.03), g.body);
  const frame = insetRectSides(r, 0.07, 0.28, 0.1, 0.1);
  g.path(roundedRectPath(frame, shortSide(frame) * 0.05), "none", "extraThin");
  const win = insetRect(frame, 0.1);
  g.path(roundedRectPath(win, shortSide(win) * 0.08), g.basin, "extraThin");
  const keypad = insetRectSides(r, 0.77, 0.07, 0.1, 0.1);
  g.path(roundedRectPath(keypad, shortSide(keypad) * 0.1), "none", "extraThin");
  const btnR = Math.min(s * 0.035, keypad.w * 0.25, r.h * 0.06);
  for (const k of [-1, 0, 1]) g.dot({ x: keypad.x + keypad.w / 2, y: r.y + r.h / 2 + k * s * 0.17 }, btnR);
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
  const top: Rect = { x: r.x, y: r.y, w: r.w, h: r.h * 0.62 };
  g.poly(rectPoly(top), g.body);
  across(g, r, r.y + r.h * 0.42);
  for (const st of barStools(r)) g.dot(st.c, st.r, g.basin, "thin");
  return g.nodes;
}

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
  for (let k = 0; k < stools; k++) out.push({ c: { x: r.x + (r.w * (k + 0.5)) / stools, y: cy }, r: seat });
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
  g.seg({ x: r.x, y: frontY }, { x: r.x + r.w, y: frontY }, "extraThin");
  g.seg({ x: r.x, y: r.y }, { x: r.x + r.w, y: frontY }, "extraThin");
  g.seg({ x: r.x + r.w, y: r.y }, { x: r.x, y: frontY }, "extraThin");
  const doors = clampCount(r.w / (r.h * 0.9), 1, 4);
  for (let i = 1; i < doors; i++) {
    const x = r.x + (r.w * i) / doors;
    g.seg({ x, y: frontY }, { x, y: r.y + r.h }, "extraThin");
  }
  const pullY = r.y + r.h * 0.94;
  const half = (r.w / doors) * 0.16;
  for (let i = 0; i < doors; i++) {
    const cx = r.x + (r.w * (i + 0.5)) / doors;
    g.seg({ x: cx - half, y: pullY }, { x: cx + half, y: pullY }, "extraThin");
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
  g.seg({ x: r.x + inset, y }, { x: r.x + r.w - inset, y }, "extraThin", true);
  across(g, r, r.y + r.h * 0.18, "extraThin", true);
  return g.nodes;
}

/**
 * A condenser (an air conditioner's outdoor unit, a heat pump): the casing, the coil face along
 * its back, and the fan grille in the middle — a ring, four guard spokes on the diagonals and the
 * hub. The fan is drawn centred (a real unit's is often to one side, which would make the symbol
 * handed), so the symbol is its own mirror image; the coil line says which side is the back.
 *
 * Prim count: 8.
 */
export function drawCondenser(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.04), g.body);
  across(g, r, r.y + r.h * 0.12);
  const c = centerOf(r);
  const fan = { x: c.x, y: r.y + r.h * 0.56 };
  const rad = Math.max(0, Math.min(r.w * 0.4, r.h * 0.38));
  g.ring(fan, rad, "extraThin");
  const d = rad * Math.SQRT1_2;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    g.seg(
      { x: fan.x + sx * d * 0.22, y: fan.y + sy * d * 0.22 },
      { x: fan.x + sx * d, y: fan.y + sy * d },
      "extraThin",
    );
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
  g.path(roundedRectPath(r, s * 0.05), g.body);
  g.path(roundedRectPath(insetRect(r, 0.05), s * 0.03), g.body, "extraThin");
  across(g, r, r.y + r.h * 0.12);
  const hw = Math.min(r.w * 0.16, s * 0.3);
  const hh = Math.min(r.h * 0.025, s * 0.025);
  const c = centerOf(r);
  const hy = r.y + r.h * 0.9;
  g.path(roundedRectPath({ x: c.x - hw, y: hy - hh, w: 2 * hw, h: 2 * hh }, hh), g.blank, "extraThin");
  return g.nodes;
}

/**
 * A wine cooler, built in under a worktop: the cabinet top, the glass door along its front with
 * its handle bar, and the three bottle shelves inside, dashed because the top hides them.
 *
 * Prim count: 6.
 */
export function drawWineFridge(r: Rect, g: GlyphCtx): SceneNode[] {
  g.path(roundedRectPath(r, shortSide(r) * 0.02), g.body);
  g.poly(rectPoly({ x: r.x, y: r.y + r.h * 0.86, w: r.w, h: r.h * 0.12 }), g.basin, "extraThin");
  const c = centerOf(r);
  const hw = r.w * 0.3;
  g.seg({ x: c.x - hw, y: r.y + r.h * 0.92 }, { x: c.x + hw, y: r.y + r.h * 0.92 }, "thin");
  for (const f of [0.28, 0.48, 0.68]) across(g, r, r.y + r.h * f, "extraThin", true);
  return g.nodes;
}
