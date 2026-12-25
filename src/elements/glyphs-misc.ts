/**
 * The remaining plan symbols: the workspace pieces, the two that belong to no room at
 * all (a plant, a parked car), and the one that belongs outdoors (a sun lounger).
 *
 * `car` earns its place for the same reason a `bench` does: it is drawn on real plans (a
 * carport, a driveway, a garage) and a model asked for one will write the word whether or
 * not the catalog knows it. Catalogued, it is free-standing and unsized-by-default, so it
 * behaves exactly like any other unlisted word until someone draws it.
 *
 * Symbols draw with their "back" (the side placed against a wall) along the TOP edge of the
 * footprint; `furniture.render()` quarter-turns the result about the footprint centre. Two of
 * the five here have no back to speak of — `plant` is drawn fully rotation-symmetric, and
 * `bookshelf` reads off its own long axis rather than off the page — so a turn moves them and
 * changes nothing, which is the honest drawing for a pot and for a run of shelving.
 *
 * ## The drawing language
 *
 * The same one the pilot symbols speak (`glyphs-living.ts`, `glyphs-bedroom.ts`): the OUTLINE is a
 * `thin` stroke in the derived symbol ink, filled with the body tint; every interior line is
 * `extraThin`; soft or inner surfaces (a seat, a pane of glass, a cloth, a cushion) take the white
 * `basin` fill. Curves are true arcs (`roundedRectPath`, `bulgeArc`), never facets. Hard furniture
 * (a desk, a cabinet, a counter) is nearly square-cornered, an upholstered or moulded piece is
 * eased. A DASH means one thing only — above the cut plane or hidden inside a closed piece — so the
 * desk's drawer pedestal (under the top) and the office chair's star base (under the seat) are
 * dashed and nothing else is.
 *
 * Every measure below is a FRACTION of `r.w`/`r.h`, never an absolute millimetre, so a piece
 * sized by hand and one sized from `defaultFootprint` draw the same symbol at two scales, and
 * a degenerate aspect (the fuzz feeds 10000x10) still lands inside its own footprint. Every
 * repeat count that could run away — shelf bays, door bays, chairs, pockets — is clamped.
 *
 * Pure and deterministic: closed-form arithmetic and fixed angles; the only trigonometry is the
 * plant's polar lobes (a fixed 45 degree pitch, the same as the planting symbols), and the
 * office chair's five spokes are exact `sqrt` constants rather than `cos`/`sin` calls.
 */

import type { Point } from "../ast.js";
import type { PathEdge, PathLoop, SceneNode } from "../scene.js";
import type { ChairSpot, GlyphCtx, Rect, SeatBack } from "./glyph-lib.js";
import { rectRing } from "../geometry/polygon.js";
import {
  bulgeArc,
  centerOf,
  clamp,
  clampCount,
  dashedPoly,
  drawChairs,
  insetRect,
  polar,
  rectPoly,
  roundedRectPath,
  scallopPath,
  shortSide,
} from "./glyph-lib.js";

/**
 * The desk: the top with its edge bevel, the modesty panel across its back, the drawer pedestal
 * HIDDEN under the top at the right-hand end (dashed), and the monitor standing at the back.
 *
 * The modesty line sits at 0.12 of the depth from the BACK (top) edge, which is where the
 * panel actually is — so the drawing says which way the user sits without needing a label.
 *
 * **The pedestal is what makes it a desk rather than a `table`**, and it is DASHED because it is
 * under the top: the box of drawers and its two drawer lines are hidden, and a hidden edge is the
 * one thing a dash means here. It is on the RIGHT (the handed choice every asymmetric symbol in
 * this repository makes, and the one `place … mirror` will not flip — turn it with `rotate`), and
 * the monitor bar stands over the knee space beside it, where the user is looking.
 *
 * Prim count: 7.
 */
export function drawDesk(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.01), g.body);
  const top = insetRect(r, 0.035);
  g.path(roundedRectPath(top, s * 0.008), "none", "extraThin");
  const my = r.y + r.h * 0.12;
  g.seg({ x: top.x, y: my }, { x: top.x + top.w, y: my }, "extraThin");
  // The drawer pedestal: under the top, so hidden, so dashed; clear of the bevel on all its sides.
  const ped = { x: r.x + r.w * 0.7, y: r.y + r.h * 0.2, w: r.w * 0.25, h: r.h * 0.72 };
  dashedPoly(g, rectPoly(ped), "none", "extraThin");
  for (const f of [1 / 3, 2 / 3]) {
    const y = ped.y + ped.h * f;
    g.seg({ x: ped.x, y }, { x: ped.x + ped.w, y }, "extraThin", true);
  }
  // The monitor: a slim bar at the back of the working surface, over the knee space.
  const mw = r.w * 0.28;
  const mh = r.h * 0.07;
  g.path(
    roundedRectPath({ x: r.x + r.w * 0.35 - mw / 2, y: r.y + r.h * 0.19, w: mw, h: mh }, mh * 0.35),
    g.basin,
    "extraThin",
  );
  return g.nodes;
}

// The five-pointed star of the office chair's base, as exact constants: cos/sin of 18/36/54/72
// degrees are algebraic in sqrt(5), and `Math.sqrt` is correctly rounded on every platform where
// `Math.cos` is not, so the spokes are the same bytes everywhere.
const SQ5 = Math.sqrt(5);
const COS72 = (SQ5 - 1) / 4;
const COS36 = (SQ5 + 1) / 4;
const SIN72 = Math.sqrt(10 + 2 * SQ5) / 4;
const SIN36 = Math.sqrt(10 - 2 * SQ5) / 4;
/** Unit directions of the five spokes in the page's frame (+y down): one straight to the front. */
const STAR_SPOKES: readonly (readonly [number, number])[] = [
  [0, 1],
  [SIN72, COS72],
  [-SIN72, COS72],
  [SIN36, -COS36],
  [-SIN36, -COS36],
];

/**
 * The swivel office chair: a rounded white seat, a crescent backrest at the back, an armrest each
 * side, and the five-star base HIDDEN under the seat (dashed spokes round a hub).
 *
 * The seat is the outline, drawn first; the dashed spokes are drawn LAST, over the white seat,
 * because a hidden line is shown through the thing that hides it. The backrest is a crescent
 * built of two minor arcs (`bulgeArc`) meeting at its tips, so the CAD export gets native curves
 * and no zoom finds the facets. Every mark is placed symmetrically about the vertical axis, with
 * one spoke straight to the front, so the symbol has no hand.
 *
 * Prim count: 10.
 */
export function drawOfficeChair(r: Rect, g: GlyphCtx): SceneNode[] {
  const c = centerOf(r);
  const m = Math.max(0, shortSide(r));
  const hub: Point = { x: c.x, y: c.y + m * 0.07 };
  g.path(roundedRectPath({ x: hub.x - m * 0.29, y: hub.y - m * 0.27, w: m * 0.58, h: m * 0.54 }, m * 0.14), g.basin);
  // The crescent backrest: two arcs between the same pair of tips, the outer one the deeper.
  const tipY = c.y - m * 0.12;
  const a: Point = { x: c.x - m * 0.31, y: tipY };
  const b: Point = { x: c.x + m * 0.31, y: tipY };
  g.path({ start: a, edges: [...bulgeArc(a, b, m * 0.2), ...bulgeArc(b, a, -m * 0.11)] }, g.body);
  for (const side of [-1, 1]) {
    const x = side < 0 ? c.x - m * 0.42 : c.x + m * 0.33;
    g.path(roundedRectPath({ x, y: c.y - m * 0.02, w: m * 0.09, h: m * 0.3 }, m * 0.045), g.body, "extraThin");
  }
  // The star base, hidden under the seat.
  for (const [dx, dy] of STAR_SPOKES) {
    g.seg(hub, { x: hub.x + dx * m * 0.25, y: hub.y + dy * m * 0.25 }, "extraThin", true);
  }
  g.dot(hub, m * 0.035, undefined, "extraThin");
  return g.nodes;
}

/**
 * The bookshelf: a carcass, the back panel, a divider between bays, and a block of three book
 * spines in each bay.
 *
 * The run reads off the footprint's own LONG axis, not off the page, so a stack turned 90 degrees
 * draws the same bays rather than a grid. The divider count is derived from the aspect — one per
 * 1.5 depths of length — and clamped (8 along a wall, 5 for a stack stood on end), because a 10000x1
 * fuzz rect would otherwise ask for six thousand lines.
 *
 * **Two constructions, and both are mirror-symmetric** — a bookshelf has no hand, and `place …
 * mirror` must not flip one. A run drawn the usual way (wider than deep) is a wall unit: the back
 * panel is a line `0.14` of the depth in from the TOP edge, and the books stand in front of it. A
 * run stood on end (deeper than wide) has no wall to stand against, so it is read as a free-standing
 * DOUBLE-SIDED stack: the back panel is the long centre line, and a block of books stands on each side of it, the
 * two sides mirror images of one another. Putting the back on the left edge instead would make the
 * drawing handed, which `describe --facts symmetry` would report as a change of hand.
 *
 * Prim count: `2 + dividers + 3 x sides x (dividers + 1)` with `sides` 1 along a wall and 2 stood on
 * end, i.e. 13 at the catalogued 900x300, and at most 37 (wall) or 43 (stack) at the clamps.
 */
export function drawBookshelf(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.01), g.body);
  const horizontal = r.w >= r.h;
  const long = horizontal ? r.w : r.h;
  const short = horizontal ? r.h : r.w;
  const n = clamp(Math.floor(long / short / 1.5), 1, horizontal ? 8 : 5);
  // (u, v): u along the run; v across it from the back panel — for a stack, signed from the centre line.
  const cx = r.x + r.w / 2;
  const at = (u: number, v: number): Point => (horizontal ? { x: r.x + u, y: r.y + v } : { x: cx + v, y: r.y + u });
  const back = horizontal ? short * 0.14 : 0;
  g.seg(at(0, back), at(long, back), "extraThin");
  for (let i = 1; i <= n; i++) {
    const u = (long * i) / (n + 1);
    if (horizontal) g.seg(at(u, 0), at(u, short), "extraThin");
    else g.seg({ x: r.x, y: r.y + u }, { x: r.x + r.w, y: r.y + u }, "extraThin");
  }
  // The books: one block per bay on each side of the back panel, a gap in from the dividers, split
  // into three spines. Along a wall the block runs from the panel to half the depth; on a stack it
  // runs 0.29 of the width out from the centre line on both sides.
  const bay = long / (n + 1);
  const gap = short * 0.07;
  const sides: readonly (readonly [number, number, number])[] = horizontal
    ? [[1, back + gap, back + short * 0.5]]
    : [
        [-1, gap, gap + short * 0.29],
        [1, gap, gap + short * 0.29],
      ];
  for (let i = 0; i <= n; i++) {
    const u0 = bay * i + gap;
    const u1 = bay * (i + 1) - gap;
    for (const [side, v0, v1] of sides) {
      const a = at(u0, side * v0);
      const b = at(u1, side * v1);
      g.path(
        roundedRectPath(
          { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) },
          short * 0.015,
        ),
        g.basin,
        "extraThin",
      );
      for (const f of [1 / 3, 2 / 3]) {
        const u = u0 + (u1 - u0) * f;
        g.seg(at(u, side * v0), at(u, side * v1), "extraThin");
      }
    }
  }
  return g.nodes;
}

/**
 * The potted plant: a scalloped crown of foliage over its pot, the pot ring, and the leaf ribs.
 *
 * - **Foliage** (outline pen, filled with `theme.lawn`, as a tree's crown is): eight lobes
 *   alternating the full radius and 0.88 of it (the tree's alternation), so the crown reads as
 *   foliage and not as a gear.
 * - **Pot**: a ring at 0.42 of the crown radius, with the stem dot at the centre.
 * - **Ribs**: eight `extraThin` strokes from the pot out to just short of the lobe cusps, one on each
 *   of the eight bearings.
 *
 * Every mark is on the eight bearings of the square (or a circle about the centre), so the whole
 * symbol maps onto itself under every quarter-turn and mirror — the catalog's `symmetric: true`
 * for this category is a fact about the drawing (`test/glyphs-misc.test.ts` proves it).
 *
 * Prim count: 11.
 */
export function drawPlant(r: Rect, g: GlyphCtx): SceneNode[] {
  const c = centerOf(r);
  const rad = Math.max(0, shortSide(r) * 0.48);
  g.path(
    scallopPath(c, 8, rad * 0.78, (j) => (j % 2 === 0 ? rad : rad * 0.88)),
    g.fillFor(g.material?.primary, g.theme.lawn),
  );
  g.ring(c, rad * 0.42, "extraThin");
  for (let i = 0; i < 8; i++) g.seg(polar(c, rad * 0.42, i * 45), polar(c, rad * 0.7, i * 45), "extraThin");
  g.dot(c, rad * 0.06, undefined, "thin");
  return g.nodes;
}

/**
 * The car in plan, as a CAD block draws it: the body, the bonnet and boot panels, the windscreen
 * and rear window, the roof, the door pillars, and a mirror each side.
 *
 * The long axis is the driving direction, drawn top-to-bottom like every other symbol's
 * depth, with the BONNET at the top, so `rotate 90` parks it across a garage the same way it
 * turns a bed. Lateral measures are fractions of the width and longitudinal ones of the length:
 *
 * - **Body** (outline pen): a rounded rectangle 91% of the width, its nose corners eased more
 *   (36% of the body width) than its tail corners (26%), centred so the mirrors have room.
 * - **Bonnet and boot**: rounded panels inset 9% of the body width from the nose and the tail, so
 *   the panel gap stays an even band round the curved ends whatever the length.
 * - **Glass**: the windscreen and the rear window are white trapezoids, widest where they meet the
 *   bonnet and the boot and narrower where they meet the roof panel, which is a rounded rectangle
 *   between them.
 * - **Doors**: one pillar line each side at the middle of the roof, from the body's flank to the
 *   roof's edge.
 * - **Mirrors**: a small rounded pod each side at the foot of the windscreen, standing off the
 *   body and **inside the footprint** — a fixture's footprint is what every clearance and
 *   collision rule measures, and a symbol that drew outside it would make the drawing and the
 *   lint disagree about where the car is.
 *
 * Symmetric about its long axis, so it is not handed. Prim count: 10.
 */
export function drawCar(r: Rect, g: GlyphCtx): SceneNode[] {
  const bw = r.w * 0.91;
  const x0 = r.x + (r.w - bw) / 2;
  const H = r.h;
  const y = (f: number): number => r.y + H * f;
  const bx = (f: number): number => x0 + bw * f;
  const noseR = bw * 0.36;
  const tailR = bw * 0.26;
  g.path(roundedRectPath({ x: x0, y: r.y, w: bw, h: H }, [noseR, noseR, tailR, tailR]), g.body);

  // The bonnet and boot panels, an even gap in from the curved nose and tail.
  const gap = Math.min(bw * 0.09, H * 0.05);
  g.path(
    roundedRectPath({ x: x0 + gap, y: r.y + gap, w: bw - 2 * gap, h: H * 0.235 - gap }, [
      noseR - gap,
      noseR - gap,
      bw * 0.03,
      bw * 0.03,
    ]),
    "none",
    "extraThin",
  );
  g.path(
    roundedRectPath({ x: x0 + gap, y: y(0.765), w: bw - 2 * gap, h: H * 0.235 - gap }, [
      bw * 0.03,
      bw * 0.03,
      tailR - gap,
      tailR - gap,
    ]),
    "none",
    "extraThin",
  );

  // The glass: widest at the bonnet / boot, narrower at the roof.
  g.poly(
    [
      { x: bx(0.12), y: y(0.245) },
      { x: bx(0.88), y: y(0.245) },
      { x: bx(0.81), y: y(0.355) },
      { x: bx(0.19), y: y(0.355) },
    ],
    g.basin,
    "extraThin",
  );
  g.path(roundedRectPath({ x: bx(0.19), y: y(0.37), w: bw * 0.62, h: H * 0.25 }, bw * 0.05), g.body, "extraThin");
  g.poly(
    [
      { x: bx(0.19), y: y(0.635) },
      { x: bx(0.81), y: y(0.635) },
      { x: bx(0.86), y: y(0.745) },
      { x: bx(0.14), y: y(0.745) },
    ],
    g.basin,
    "extraThin",
  );

  // The pillar line of each door, from the flank to the roof's edge.
  for (const [a, b] of [
    [0.03, 0.19],
    [0.81, 0.97],
  ] as const) {
    g.seg({ x: bx(a), y: y(0.495) }, { x: bx(b), y: y(0.495) }, "extraThin");
  }
  // A mirror each side at the foot of the windscreen, standing off the body, inside the footprint.
  const mw = r.w * 0.07;
  const mh = Math.min(H * 0.028, r.w * 0.09);
  for (const x of [r.x, r.x + r.w - mw]) {
    g.path(roundedRectPath({ x, y: y(0.285), w: mw, h: mh }, mh * 0.4), g.body, "extraThin");
  }
  return g.nodes;
}

/**
 * The sun lounger: the frame, and on it the three cushions of a reclining lounger — the RAISED
 * BACK at the head with a headrest on it, the seat, and the leg rest — each a white rounded panel
 * with a small gap between them, so the splits between the sections are what say "lounger".
 *
 * The head is the TOP edge, which is this module's back-on-top convention doing its usual
 * work — `rotate 90` lays the lounger along an east wall with its head to the east, and
 * `in <room> anchor …` never derives a turn for it, because the catalog leaves it neither
 * `requiresWall` nor `directional`: a lounger is aimed at the sun, and ArchLang has no sun
 * model (the `site` layer names an aspect, not a daylight measurement). So which way it
 * faces is the author's to state and nothing here will second-guess it.
 *
 * Symmetric about its long axis. Prim count: 5.
 */
export function drawSunLounger(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.08), g.body);
  const inset = s * 0.09;
  const x = r.x + inset;
  const w = r.w - 2 * inset;
  const panel = (f0: number, f1: number): void =>
    g.path(roundedRectPath({ x, y: r.y + r.h * f0, w, h: r.h * (f1 - f0) }, s * 0.04), g.basin, "extraThin");
  panel(0.035, 0.31); // the raised back
  panel(0.325, 0.56); // the seat
  panel(0.575, 0.965); // the leg rest
  // The headrest, a small bolster on the raised back.
  g.path(
    roundedRectPath({ x: x + w * 0.18, y: r.y + r.h * 0.06, w: w * 0.64, h: r.h * 0.05 }, s * 0.02),
    g.body,
    "extraThin",
  );
  return g.nodes;
}

// ---------------------------------------------------------------------------
// ── office & commercial ──
//
// Six families that take the drawing out of a house and into a workplace: the table a meeting
// happens round, the counter someone is met at, the two boxes an office stores things in, and
// the two large objects a room is given over to. Appended at the foot of the file for the same
// reason they are appended to `FIXTURE_FAMILIES`: that table's order is the LEGEND's order.

/** The chair-zone band of a meeting table, as a fraction of the footprint's short side. */
const MEETING_BAND = 0.22;
/** The spacing of the chairs along a side, in chair-zone bands (the pilot dining table's pitch). */
const CHAIR_PITCH = 2.2;
/** The fraction of a chair's depth tucked under the table top. */
const CHAIR_TUCK = 0.3;

/**
 * The meeting table: an eased boardroom top inside a chair-zone band, with the pilot dining
 * chairs tucked under it, backrests out.
 *
 * It is `drawDiningTable`'s construction with two deliberate differences, and both carry meaning.
 * The top is eased (a boardroom table is drawn rounded, and it is what tells the two apart on a
 * plan that has both), and the run takes up to SIX chairs a side rather than four, since a
 * meeting table is the long one. The chairs are the dining chairs, because a chair is a chair:
 * a seat and a backrest bar, tucked 30% under the top so each meets the table instead of floating
 * beside it.
 *
 * **The declared footprint is the whole meeting zone, chairs included**, exactly as
 * `dining_table`'s is: the dimension a plan needs to check is the one you cannot pull a chair
 * out of, so a 2400 mm table is authored as roughly 3000 mm of footprint. The top is drawn FIRST —
 * it is the symbol's outline — then its bevel, then each chair's visible part. Chairs per LONG
 * side: one per 2.2 chair bands of top length, `[1, 6]` (the pitch the dining table uses, which
 * makes a SQUARE footprint seat one a side and keeps `symmetric: true` honest); plus one at each
 * end.
 *
 * Prim count: `2 + 2 x chairs`, i.e. 18 at the catalogued 2400x1200 (3 a side and 2 ends).
 */
export function drawMeetingTable(r: Rect, g: GlyphCtx): SceneNode[] {
  const band = shortSide(r) * MEETING_BAND;
  const top: Rect = { x: r.x + band, y: r.y + band, w: r.w - 2 * band, h: r.h - 2 * band };
  const st = shortSide(top);
  g.path(roundedRectPath(top, st * 0.14), g.body);
  g.path(roundedRectPath(insetRect(top, 0.04), st * 0.1), "none", "extraThin");
  drawChairs(g, meetingChairs(r));
  return g.nodes;
}

/**
 * The chairs {@link drawMeetingTable} draws at footprint `r`, in draw order, from the footprint
 * alone: the drawer draws them and `W_SEAT_DRAWN_TWICE` reads them (`familySeats`), one layout.
 * Chairs per long side: one per 2.2 chair bands of top length, `[1, 6]`; one at each end.
 */
export function meetingChairs(r: Rect): ChairSpot[] {
  const band = shortSide(r) * MEETING_BAND;
  const top: Rect = { x: r.x + band, y: r.y + band, w: r.w - 2 * band, h: r.h - 2 * band };
  const horizontal = r.w >= r.h;
  const runLen = horizontal ? top.w : top.h;
  const perSide = clampCount(runLen / (CHAIR_PITCH * band), 1, 6);
  const cw = band * 0.9;
  const vis = band * (1 - CHAIR_TUCK); // a chair is a band deep; this much shows
  // Every chair is placed by its centre's OFFSET from the footprint centre, exactly as the dining
  // table does: counterpart chairs get exactly negated or swapped offsets (`along(n-1-i)` is
  // `-along(i)`, an integer numerator negating), and the two sides share one `+-(half + vis/2)`. So
  // a mirror, a half-turn and, on a square, a quarter-turn carry each chair onto a chair built from
  // the very same numbers, not onto one that took a different rounding path.
  const C = centerOf(r);
  const out = (half: number): number => half + vis / 2;
  const along = (i: number): number => (runLen * (2 * i + 1 - perSide)) / (2 * perSide);
  const spots: ChairSpot[] = [];
  const at = (off: Point, back: SeatBack): void => void spots.push({ c: C, off, back, w: cw, vis, tuck: CHAIR_TUCK });
  for (let i = 0; i < perSide; i++) {
    const u = along(i);
    if (horizontal) {
      at({ x: u, y: -out(top.h / 2) }, "top");
      at({ x: u, y: out(top.h / 2) }, "bottom");
    } else {
      at({ x: -out(top.w / 2), y: u }, "left");
      at({ x: out(top.w / 2), y: u }, "right");
    }
  }
  if (horizontal) {
    at({ x: -out(top.w / 2), y: 0 }, "left");
    at({ x: out(top.w / 2), y: 0 }, "right");
  } else {
    at({ x: 0, y: -out(top.h / 2) }, "top");
    at({ x: 0, y: out(top.h / 2) }, "bottom");
  }
  return spots;
}

/**
 * A closed ring through the rectilinear polygon `pts` (drawn CLOCKWISE on the page) as a `path`:
 * a TRUE quarter-circle fillet of radius `rad[i]` at each vertex whose radius is positive, a sharp
 * corner at each whose radius is 0. Every radius is held to half of the shorter incident edge, so
 * a fillet never overruns its edges, and every corner must be a right angle — the fillet centre is
 * `v + (u_prev + u_next) x rad`, which is only `rad` from both edges when they meet square.
 *
 * The curved counterpart of `glyph-poly.ts`'s `easedRing`, which tessellates the same corner. The
 * reception counter is its only caller, so it stays here; the one sharp corner it needs is the
 * reflex vertex of the L, which is a seam in the real joinery rather than a radius.
 */
function orthoRing(pts: readonly Point[], rad: readonly number[]): PathLoop {
  const n = pts.length;
  const at = (i: number): Point => pts[((i % n) + n) % n]!;
  const info = (i: number): { entry: Point; exit: Point; center: Point; rr: number } => {
    const v = at(i);
    const p = at(i - 1);
    const q = at(i + 1);
    const lp = Math.hypot(p.x - v.x, p.y - v.y);
    const lq = Math.hypot(q.x - v.x, q.y - v.y);
    const rr = clamp(rad[((i % n) + n) % n] ?? 0, 0, Math.min(lp, lq) / 2);
    const up = lp > 0 ? { x: (p.x - v.x) / lp, y: (p.y - v.y) / lp } : { x: 0, y: 0 };
    const uq = lq > 0 ? { x: (q.x - v.x) / lq, y: (q.y - v.y) / lq } : { x: 0, y: 0 };
    return {
      entry: { x: v.x + up.x * rr, y: v.y + up.y * rr },
      exit: { x: v.x + uq.x * rr, y: v.y + uq.y * rr },
      center: { x: v.x + (up.x + uq.x) * rr, y: v.y + (up.y + uq.y) * rr },
      rr,
    };
  };
  const first = info(0);
  const start = first.exit;
  const edges: PathEdge[] = [];
  let cur = start;
  const line = (to: Point): void => {
    if (to.x !== cur.x || to.y !== cur.y) edges.push({ t: "line", to });
    cur = to;
  };
  for (let i = 1; i <= n; i++) {
    const k = info(i);
    line(k.entry);
    if (k.rr > 0) {
      edges.push({ t: "arc", to: k.exit, center: k.center, r: k.rr, sweep: 1 });
      cur = k.exit;
    }
  }
  return { start, edges };
}

/**
 * The reception desk: an L-shaped counter — a run along the back with a return down the left —
 * with the raised transaction ledge along its two outer faces, the nosing line on each of its two
 * working faces, and the staff chair inside the L.
 *
 * The L is what makes it a reception desk rather than a `desk`: you are met ACROSS a counter,
 * and the return is what turns a table into one. It is built with {@link orthoRing}, a `path`
 * whose five outer corners are true fillets and whose reflex corner is left sharp — that corner
 * is a seam in the real joinery, not a radius. The ledge runs along the visitor side (the top and
 * the left), the nosings along the staff side.
 *
 * **The chair is in the BOTTOM-RIGHT quadrant, which is the inside of the L**, with its back to
 * the open side and its seat toward the counter, so the drawing says which side the staff are on
 * and therefore which way the counter faces. That is what the catalog's `directional: true` rests
 * on. The handedness is fixed (the return is on the left) and carries the same known limitation
 * every asymmetric symbol here does: `place … mirror` transforms a resolved element's position,
 * not the glyph, so turn it with `rotate`.
 *
 * Prim count: 7.
 */
export function drawReceptionDesk(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const x0 = r.x;
  const y0 = r.y;
  const x1 = r.x + r.w;
  const y1 = r.y + r.h;
  const runY = y0 + r.h * 0.42; // the front face of the back run
  const retX = x0 + r.w * 0.3; // the inner face of the left-hand return
  const e = s * 0.05;
  g.path(
    orthoRing(
      [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: runY },
        { x: retX, y: runY }, // the reflex corner: a seam, not a radius
        { x: retX, y: y1 },
        { x: x0, y: y1 },
      ],
      [e, e, e, 0, e, e],
    ),
    g.body,
  );
  // The transaction ledge, a step in from the two outer (visitor) faces, held clear of the fillets.
  const led = s * 0.12;
  g.seg({ x: x0 + led, y: y0 + led }, { x: x1 - led, y: y0 + led }, "extraThin");
  g.seg({ x: x0 + led, y: y0 + led }, { x: x0 + led, y: y1 - led }, "extraThin");
  // The nosing on each working face (the staff side).
  const nose = s * 0.06;
  g.seg({ x: retX + led, y: runY - nose }, { x: x1 - led, y: runY - nose }, "extraThin");
  g.seg({ x: retX - nose, y: runY + led }, { x: retX - nose, y: y1 - led }, "extraThin");
  // The staff chair, in the open quadrant, its back to the far side.
  drawChairs(g, [receptionChair(r)]);
  return g.nodes;
}

/**
 * The staff chair {@link drawReceptionDesk} draws at footprint `r`, from the footprint alone: in
 * the open quadrant inside the L, its back to the far side. The drawer draws it and
 * `W_SEAT_DRAWN_TWICE` reads it (`familySeats`), one layout.
 */
export function receptionChair(r: Rect): ChairSpot {
  const runY = r.y + r.h * 0.42; // the front face of the back run
  const y1 = r.y + r.h;
  const cs = Math.max(0, Math.min(r.h * 0.34, r.w * 0.14));
  const cc = { x: r.x + r.w * 0.62, y: runY + (y1 - runY) * 0.58 };
  return { c: cc, off: { x: 0, y: 0 }, back: "bottom", w: cs, vis: cs, tuck: 0 };
}

/**
 * The filing cabinet: a narrow carcass, the top's edge bevel, three drawer lines across it, and
 * the pull on the front edge.
 *
 * The drawer lines run ACROSS the piece and the pull is on the FRONT (bottom) edge, which is
 * the whole orientation claim — a filing cabinet you cannot open is one drawn with its drawers
 * into the wall, and the catalogued 600 mm `clearanceMm` is what reserves the room to pull one
 * out. Three lines rather than a derived count: a filing cabinet is a two-, three- or
 * four-drawer object at one depth, so there is no aspect worth reading and a fixed count is the
 * honest drawing. The pull is a small pill, the way a drawer handle is drawn in plan.
 *
 * Prim count: 6.
 */
export function drawFilingCabinet(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.015), g.body);
  const top = insetRect(r, 0.08);
  g.path(roundedRectPath(top, s * 0.01), "none", "extraThin");
  for (const f of [0.25, 0.5, 0.75]) {
    const y = r.y + r.h * f;
    g.seg({ x: top.x, y }, { x: top.x + top.w, y }, "extraThin");
  }
  const ph = Math.max(0, s * 0.045);
  g.path(
    roundedRectPath({ x: r.x + r.w * 0.34, y: r.y + r.h * 0.875 - ph / 2, w: r.w * 0.32, h: ph }, ph / 2),
    g.basin,
    "extraThin",
  );
  return g.nodes;
}

/**
 * The locker run: a carcass with its door-front line near the front face, split into narrow
 * doors, each with a pull on its front.
 *
 * A run of lockers is a repeat, so the door count is derived from the aspect — roughly one
 * 300 mm door per unit of depth — and clamped to `[2, 6]`: at the ceiling the doors are still
 * legible bays, and past it they close into a hatch at plan scale. A divider is the carcass's own
 * partition and runs the full depth. Every pull is on the FRONT (bottom) edge, which is the
 * orientation claim: lockers open into the room, never into the wall behind them.
 *
 * Prim count: `2 + (doors - 1) + doors`, i.e. 7 at the catalogued 1200x450 (3 doors).
 */
export function drawLocker(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.01), g.body);
  const frontY = r.y + r.h * 0.95;
  g.seg({ x: r.x, y: frontY }, { x: r.x + r.w, y: frontY }, "extraThin");
  const doors = clampCount(r.w / r.h, 2, 6);
  for (let i = 1; i < doors; i++) {
    const x = r.x + (r.w * i) / doors;
    g.seg({ x, y: r.y }, { x, y: r.y + r.h }, "extraThin");
  }
  for (let i = 0; i < doors; i++) {
    const cx = r.x + (r.w * (i + 0.5)) / doors;
    const half = (r.w / doors) * 0.14;
    g.seg({ x: cx - half, y: r.y + r.h * 0.82 }, { x: cx + half, y: r.y + r.h * 0.82 }, "extraThin");
  }
  return g.nodes;
}

/**
 * The pool table: the frame (the rail), the cushion band inside it, the playing cloth, and the
 * six pockets.
 *
 * The pockets are the symbol, and they are placed off the footprint's own LONG axis rather than
 * off the page — four at the corners of the cloth and two at the middle of the long rails, so a
 * table drawn portrait gets its middle pockets on its own long sides instead of on its ends.
 * That is the same long-axis reading `drawBookshelf` does, for the same reason: a piece turned
 * 90 degrees must draw the same object.
 *
 * Three nested outlines say what a pool table is made of: the rail (the outline, 6.5% of the
 * short side deep), the cushion rubber inside it (to 12%), and the cloth, which is `basin`-filled —
 * this vocabulary's "a distinct surface sitting inside the piece" convention — and is what stops
 * the symbol reading as a `rug` with dots on it. The pockets are solid discs on the cloth's
 * corners and rail midpoints.
 *
 * Prim count: 9.
 */
export function drawPoolTable(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.035), g.body);
  const cushion = insetRect(r, 0.065);
  g.path(roundedRectPath(cushion, s * 0.02), g.body, "extraThin");
  const cloth = insetRect(r, 0.12);
  g.path(roundedRectPath(cloth, s * 0.012), g.basin, "extraThin");
  const pocket = Math.max(0, s * 0.036);
  const cx = cloth.x + cloth.w / 2;
  const cy = cloth.y + cloth.h / 2;
  const mids: [number, number][] =
    r.w >= r.h
      ? [
          [cx, cloth.y],
          [cx, cloth.y + cloth.h],
        ]
      : [
          [cloth.x, cy],
          [cloth.x + cloth.w, cy],
        ];
  for (const [px, py] of [...rectRing(cloth).map((p): [number, number] => [p.x, p.y]), ...mids]) {
    g.dot({ x: px, y: py }, pocket, undefined, "extraThin");
  }
  return g.nodes;
}

/**
 * The treadmill: the frame, the console at the wall end with its display, the two side platforms
 * and the belt between them.
 *
 * The console is at the BACK (top) edge — this module's convention, and also where a treadmill's
 * console really is, because the machine is set with its motor end against a wall and you run
 * facing it. So `directional` is a fact the drawing shows, and the catalogued 900 mm
 * `clearanceMm` reserves the run-off space behind you, which is the one thing a gym plan can be
 * wrong about.
 *
 * The belt is a stadium (a rounded rectangle at half its width: the loop of the belt round its
 * two rollers) filled `basin`, and the platforms stand either side of it, so the three read as
 * the deck you stand on rather than as three parallel strips of nothing in particular.
 *
 * Prim count: 6.
 */
export function drawTreadmill(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.05), g.body);
  const con: Rect = { x: r.x + r.w * 0.1, y: r.y + r.h * 0.035, w: r.w * 0.8, h: r.h * 0.13 };
  g.path(roundedRectPath(con, s * 0.04), g.body, "extraThin");
  g.path(
    roundedRectPath({ x: con.x + con.w * 0.14, y: con.y + con.h * 0.22, w: con.w * 0.72, h: con.h * 0.5 }, s * 0.015),
    g.blank,
    "extraThin",
  );
  const deckTop = r.y + r.h * 0.21;
  const deckH = r.h * 0.74;
  for (const x of [r.x + r.w * 0.075, r.x + r.w * 0.795]) {
    g.path(roundedRectPath({ x, y: deckTop, w: r.w * 0.13, h: deckH }, s * 0.04), g.body, "extraThin");
  }
  const belt: Rect = { x: r.x + r.w * 0.255, y: deckTop, w: r.w * 0.49, h: deckH };
  g.path(roundedRectPath(belt, Math.min(belt.w, belt.h) / 2), g.basin, "extraThin");
  return g.nodes;
}

// ---------------------------------------------------------------------------
// ── the visual-assets tranche (V8): the office's equipment ──
//
// Four families appended at the foot of the file, for the reason they are appended to
// `FIXTURE_FAMILIES`: that table's order is the LEGEND's order. Each is its own mirror image.

/**
 * The whiteboard: the board against the wall, the frame's end caps, and the pen tray along its
 * foot with the groove in it.
 *
 * Wall-mounted, and drawn SOLID like the `tv` rather than dashed like the `mirror`: a whiteboard
 * hangs from about 900 mm to about 2000 mm, so the cut plane passes through it, and nothing stands
 * under it that a dashed outline would have to reveal. The board is the outline, against the
 * BACK (top) edge, which is the orientation the catalog's `directional` and `wallMounted` rest on;
 * the tray and the caps take the family's secondary material (`basin`: the metal frame).
 *
 * Prim count: 5.
 */
export function drawWhiteboard(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  const board: Rect = { x: r.x, y: r.y, w: r.w, h: r.h * 0.45 };
  g.path(roundedRectPath(board, s * 0.06), g.body);
  const cap = r.w * 0.012;
  for (const x of [r.x, r.x + r.w - cap]) {
    g.poly(rectPoly({ x, y: r.y, w: cap, h: board.h }), g.basin, "extraThin");
  }
  const tray: Rect = { x: r.x + r.w * 0.04, y: r.y + r.h * 0.5, w: r.w * 0.92, h: r.h * 0.46 };
  g.path(roundedRectPath(tray, Math.min(tray.w, tray.h) * 0.4), g.basin, "extraThin");
  const gy = tray.y + tray.h / 2;
  g.seg({ x: tray.x + tray.w * 0.03, y: gy }, { x: tray.x + tray.w * 0.97, y: gy }, "extraThin");
  return g.nodes;
}

/**
 * The printer (a copier): the machine, the scanner lid with its hinge line at the back, the paper
 * exit across the front of the lid, and the control panel at the front with its display.
 *
 * A floor-standing copier is approached from the front, where its panel is, so the panel on the
 * FRONT (bottom) edge is the orientation claim the catalog's `directional` rests on; it is centred,
 * so the machine has no hand. The panel is the untinted interior (`blank`), its display the
 * family's secondary material (`basin`: screen).
 *
 * Prim count: 6.
 */
export function drawPrinter(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.05), g.body);
  const lid: Rect = { x: r.x + r.w * 0.07, y: r.y + r.h * 0.06, w: r.w * 0.86, h: r.h * 0.6 };
  g.path(roundedRectPath(lid, s * 0.025), g.body, "extraThin");
  const hy = lid.y + lid.h * 0.1;
  g.seg({ x: lid.x, y: hy }, { x: lid.x + lid.w, y: hy }, "extraThin");
  const ey = r.y + r.h * 0.72;
  g.seg({ x: lid.x, y: ey }, { x: lid.x + lid.w, y: ey }, "extraThin");
  const panel: Rect = { x: r.x + r.w * 0.2, y: r.y + r.h * 0.78, w: r.w * 0.6, h: r.h * 0.15 };
  g.path(roundedRectPath(panel, Math.min(panel.w, panel.h) * 0.25), g.blank, "extraThin");
  const disp: Rect = { x: r.x + r.w * 0.36, y: panel.y + panel.h * 0.2, w: r.w * 0.28, h: panel.h * 0.6 };
  g.path(roundedRectPath(disp, Math.min(disp.w, disp.h) * 0.15), g.basin, "extraThin");
  return g.nodes;
}

/**
 * The server rack: a run of cabinets, each with its rear and front door lines, its pair of
 * mounting rails HIDDEN behind the doors (dashed), and a handle on its front door.
 *
 * A rack row is a repeat, so the cabinet count is derived from the aspect — one 0.6-depth cabinet
 * at a time, a 600 x 1000 rack and a 1200 x 1000 pair — clamped to `[1, 8]`. The rails are dashed
 * because they are inside a closed cabinet, which is the one thing besides "above the cut plane" a
 * dash means here. The handle is on the FRONT (bottom) door, centred on its cabinet: a rack is
 * worked from the front (the cold aisle), which is the catalog's `directional`.
 *
 * Prim count: `2 + 4 x cabinets`, i.e. 6 at the catalogued 600 x 1000.
 */
export function drawServerRack(r: Rect, g: GlyphCtx): SceneNode[] {
  const s = shortSide(r);
  g.path(roundedRectPath(r, s * 0.01), g.body);
  const frontY = r.y + r.h * 0.93;
  const rearY = r.y + r.h * 0.07;
  g.seg({ x: r.x, y: rearY }, { x: r.x + r.w, y: rearY }, "extraThin");
  g.seg({ x: r.x, y: frontY }, { x: r.x + r.w, y: frontY }, "extraThin");
  const racks = clampCount(r.w / (r.h * 0.6), 1, 8);
  for (let i = 1; i < racks; i++) {
    const x = r.x + (r.w * i) / racks;
    g.seg({ x, y: r.y }, { x, y: r.y + r.h }, "extraThin");
  }
  const bay = r.w / racks;
  for (let i = 0; i < racks; i++) {
    const cx = r.x + bay * (i + 0.5);
    for (const f of [-0.36, 0.36]) {
      g.seg({ x: cx + bay * f, y: rearY }, { x: cx + bay * f, y: frontY }, "extraThin", true);
    }
    g.seg({ x: cx - bay * 0.14, y: r.y + r.h * 0.965 }, { x: cx + bay * 0.14, y: r.y + r.h * 0.965 }, "extraThin");
  }
  return g.nodes;
}

/** The chair-zone band of a workstation pod, as a fraction of the footprint's short side. */
const POD_BAND = 0.26;
/** The fraction of a pod chair's depth tucked under the desk. */
const POD_TUCK = 0.3;

/**
 * The workstation (a desk pod): two rows of desks back to back with the privacy screen between
 * them, the desk splits, a monitor on each desk facing its user, and the chairs tucked under the
 * desks in the chair band each side.
 *
 * The meeting table's construction, turned to work: the footprint is the whole pod, chairs
 * included (a band `0.26` of the short side on each long side — a desk chair pulled out), and the chairs are the pilot dining
 * chairs placed by their offsets from the pod's centre, so counterpart chairs are built from the
 * very same numbers. Desks per side: one per 2.2 chair bands of run, clamped to `[1, 4]`. The screen
 * runs the long axis and takes the family's secondary material (`basin`: fabric), as the chair
 * seats do; the monitors are the untinted interior (`blank`).
 *
 * A pod is worked from both long sides, so it is neither `directional` nor `symmetric` (its ends
 * have no chairs); it is its own mirror image.
 *
 * Prim count: `8 x desks per side`, i.e. 16 for a two-a-side pod.
 */
export function drawWorkstation(r: Rect, g: GlyphCtx): SceneNode[] {
  const band = shortSide(r) * POD_BAND;
  const horizontal = r.w >= r.h;
  const top: Rect = horizontal
    ? { x: r.x, y: r.y + band, w: r.w, h: r.h - 2 * band }
    : { x: r.x + band, y: r.y, w: r.w - 2 * band, h: r.h };
  const st = Math.max(0, shortSide(top));
  g.path(roundedRectPath(top, st * 0.02), g.body);
  const C = centerOf(r);
  const runLen = horizontal ? top.w : top.h;
  const depth = horizontal ? top.h : top.w;
  const scr = depth * 0.025;
  g.path(
    roundedRectPath(
      horizontal
        ? { x: top.x + runLen * 0.01, y: C.y - scr, w: runLen * 0.98, h: 2 * scr }
        : { x: C.x - scr, y: top.y + runLen * 0.01, w: 2 * scr, h: runLen * 0.98 },
      scr,
    ),
    g.basin,
    "extraThin",
  );
  const perSide = clampCount(runLen / (2.2 * band), 1, 4);
  const along = (i: number): number => (runLen * (2 * i + 1 - perSide)) / (2 * perSide);
  const at = (u: number, v: number): Point => (horizontal ? { x: C.x + u, y: C.y + v } : { x: C.x + v, y: C.y + u });
  for (let i = 1; i < perSide; i++) {
    const u = (runLen * (2 * i - perSide)) / (2 * perSide);
    for (const sgn of [-1, 1]) g.seg(at(u, sgn * scr), at(u, sgn * (depth / 2)), "extraThin");
  }
  const mw = (runLen / perSide) * 0.38;
  const mh = depth * 0.04;
  const off = scr + depth * 0.06;
  for (let i = 0; i < perSide; i++) {
    const u = along(i);
    for (const sgn of [-1, 1]) {
      const m = at(u, sgn * (off + mh / 2));
      const half = horizontal ? { x: mw / 2, y: mh / 2 } : { x: mh / 2, y: mw / 2 };
      g.path(
        roundedRectPath({ x: m.x - half.x, y: m.y - half.y, w: 2 * half.x, h: 2 * half.y }, mh * 0.35),
        g.blank,
        "extraThin",
      );
    }
  }
  drawChairs(g, workstationChairs(r));
  return g.nodes;
}

/**
 * The desk chairs {@link drawWorkstation} draws at footprint `r`, in draw order, from the
 * footprint alone: one per desk along each long side, none at the ends. The drawer draws them and
 * `W_SEAT_DRAWN_TWICE` reads them (`familySeats`), one layout.
 */
export function workstationChairs(r: Rect): ChairSpot[] {
  const band = shortSide(r) * POD_BAND;
  const horizontal = r.w >= r.h;
  const top: Rect = horizontal
    ? { x: r.x, y: r.y + band, w: r.w, h: r.h - 2 * band }
    : { x: r.x + band, y: r.y, w: r.w - 2 * band, h: r.h };
  const C = centerOf(r);
  const runLen = horizontal ? top.w : top.h;
  const depth = horizontal ? top.h : top.w;
  const perSide = clampCount(runLen / (2.2 * band), 1, 4);
  const along = (i: number): number => (runLen * (2 * i + 1 - perSide)) / (2 * perSide);
  const cw = band * 0.9;
  const vis = band * (1 - POD_TUCK);
  const out = depth / 2 + vis / 2;
  const spots: ChairSpot[] = [];
  const at = (off: Point, back: SeatBack): void => void spots.push({ c: C, off, back, w: cw, vis, tuck: POD_TUCK });
  for (let i = 0; i < perSide; i++) {
    const u = along(i);
    if (horizontal) {
      at({ x: u, y: -out }, "top");
      at({ x: u, y: out }, "bottom");
    } else {
      at({ x: -out, y: u }, "left");
      at({ x: out, y: u }, "right");
    }
  }
  return spots;
}

// ---------------------------------------------------------------------------
// ── the new-families batch (product-roadmap RM8.9) ──

/**
 * A potted tree for indoors (a fiddle-leaf fig, an olive in a tub): the crown scalloped into
 * sixteen lobes, alternately full and short as the `tree`'s are, in the planting tint, the pot
 * seen through it (the family's secondary material, ceramic), four branches on the diagonals and
 * the trunk. It is what `plant` is not: a plant is a 1.1 m pot plant, this one stands about 2 m.
 * Every mark is on the D4 bearings or about the centre, so the symbol is `symmetric`.
 *
 * Prim count: 7.
 */
export function drawPottedTree(r: Rect, g: GlyphCtx): SceneNode[] {
  const c = centerOf(r);
  const rad = Math.max(0, shortSide(r) * 0.48);
  g.path(
    scallopPath(c, 16, rad * 0.82, (j) => (j % 2 === 0 ? rad : rad * 0.92)),
    g.fillFor(g.material?.primary, g.theme.lawn),
  );
  g.dot(c, rad * 0.3, g.basin);
  for (let i = 0; i < 4; i++) g.seg(polar(c, rad * 0.3, 45 + i * 90), polar(c, rad * 0.62, 45 + i * 90), "extraThin");
  g.dot(c, rad * 0.07, undefined, "thin");
  return g.nodes;
}
