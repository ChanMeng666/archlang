/**
 * `window [id=] [<kind>] at (x,y) width N [wall ref] [hinge <side>] [reveal <face> <mm>] [frame <mm>]` — opening + double glazing +
 * exterior sill, plus the kind's mark (see {@link kindMarks}).
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): a corner window's settle pass is charged five
 * steps per element of its group, plus one, before its first pass over the group.
 */

import { distanceBetween, innerProduct, pointAt, translated } from "../algebra/coordinates.js";
import { noteIdUse, recordWordSpan, wordSpanOf } from "../id-spans.js";
import type { Point, WindowNode } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { CadPart, SceneNode } from "../scene.js";
import type { ResolvedElement, RWindow } from "../ir.js";
import type { Diagnostic } from "../diagnostics.js";
import type { RenderSizes } from "../scene.js";
import type { Theme } from "../theme.js";
import { add, length, mul, normal, offCurve, segmentDirAt, sub } from "../geometry.js";
import { openingSides } from "../analyze/connectors.js";
import type { WallSegment } from "../geometry.js";
import { standingPoint } from "../geometry/band.js";
import {
  eatEnumValue,
  percentOf,
  parseAttachTarget,
  placedBy,
  resolveOpeningLead,
  strayWallClause,
  wallClause,
} from "../attach.js";
import { idAfterKind, kindClause, missingClause, parseIdWithSpan, readClauses } from "../clause-order.js";
import {
  fixesFrom,
  noteOpeningLines,
  offWallFix,
  settleOffWall,
  openingWidthFix,
  windowKindClauseFix,
} from "../fix-producers.js";
import { canAttach, offWallHint, reprint } from "./reprint.js";
import { notePointSnap, noteWidth, noteSquare, parseSnapLength } from "../ir/silent-accepts.js";
import {
  heightsInOrder,
  type OpeningHeightClauses,
  openingHeightClauses,
  resolveOpeningHeights,
  WINDOW_HEAD,
  WINDOW_SILL,
} from "../datum.js";
import { chargeSteps } from "../expr.js";
import { DOOR_ENUMS, WINDOW_KIND_HINGED, WINDOW_KINDS } from "../grammar/tokens.js";
import { sameSeg } from "../opening-junctions.js";
import { cornerBlock } from "../opening-run.js";
import { COMPASS_DATUM_ALIASES, splitDatum } from "../room-datums.js";
import { cadTurnOf, weightWidth } from "../scene.js";
import { arcPrims, arrowHead, spanSectorLoop } from "./glyph-lib.js";
import { type Arc, type ArcOpeningSpan, arcOpeningSpan, arcPieceCount, polarPoint, spanArc } from "../geometry/arc.js";
import { hasColumnBox } from "../plugin-shape.js";
import { pushAll } from "../many.js";
import { fmtMessage } from "../num-format.js";
import { placedReveal, resolveReveal, type RevealClauses, revealClauses, revealInOrder, sameReveal } from "./reveal.js";

/**
 * How far apart the two glass lines are, as a fraction of the host wall's thickness: 50 mm
 * in a 200 mm wall, 75 mm in a 300 mm one. That reads as a glazing band at 1:50 (several pens
 * of white between the panes) and, at 1:100 or in a small unscaled drawing where the pens
 * widen, closes into one firm blue band rather than into a smudge against the wall faces,
 * which stay four times as far out.
 */
export const GLAZING_GAP = 0.25;

/**
 * The exterior sill, as fractions of the wall thickness: how far its nose stands proud of
 * the outside face (40 mm on a 200 mm wall) and how far it runs past each jamb (the
 * "horns" a sill is cut with, the same 40 mm).
 */
export const SILL_PROJECTION = 0.2;
const SILL_HORN = 0.2;
/** A written frame's width along the wall, mm (the 3D preview's `FRAME_WIDTH_MM`), and at most a tenth of the window. */
const FRAME_WIDTH_MM = 40;

/**
 * The hinge mark, as fractions of the wall thickness: a chevron with its point on the hinged jamb
 * and its arms `HINGE_MARK_REACH` along the wall, `HINGE_MARK_SPREAD` off the centreline each way
 * (three quarters of the way to the wall face). Neither is more than half the half-width, so two
 * hinge marks and a tilt mark stay apart on a narrow window, and a thick wall draws no fan.
 */
const HINGE_MARK_REACH = 0.75;
const HINGE_MARK_SPREAD = 0.375;
/** The tilt mark's radius, a fraction of the wall thickness, and at most a quarter of the
 *  half-width. */
const TILT_MARK_RADIUS = 0.2;
/** The sliding mark's half-length, a fraction of the wall thickness, at most this share of the
 *  half-width, and its heads' length and half-width, the second never more than the first. */
const SLIDE_MARK_REACH = 1.5;
const SLIDE_MARK_SHARE = 0.6;
const SLIDE_HEAD_LENGTH = 0.3;
const SLIDE_HEAD_SPREAD = 0.2;

/**
 * What a window kind adds in the reveal (issue #369). Every mark lies inside the wall's
 * thickness and the opening's width, so `measures()` already covers it, `bounds()` stays empty
 * and nothing else on the plan has anything new to avoid. No mark reads a sill or a head: heights
 * draw nothing. `fixed` is not here: its mark is the one glass line `render` draws instead of two.
 *
 * - `casement`, `tilt_turn`: the hinge mark. A hinge side is a handed fact, so it stands only on
 *   the side the source wrote. With none written it stands on BOTH jambs, which states no hand.
 *   `hinge` is read along the wall's direction, as a door's, so it rides a `place` frame with the
 *   carried segment (`transform` has nothing to flip), and the chevron is symmetric across the
 *   wall, so a reflection has no face to choose.
 * - `tilt`, `tilt_turn`: a small circle at mid-span. A sash hung along its foot has no side.
 * - `sliding`: a two-headed arrow at mid-span. Which pane slides is not stated, so it is symmetric.
 *
 * A polygon here always carries a stroke: the ASCII backend finds the opening by its one
 * unstroked polygon, the cover.
 *
 * `at` and `hw` are the span the marks stand in. A window run to a corner has no second jamb to
 * hang on, so `free` names the one it has, and its marks stand in its clear span
 * ({@link cornerMitre}), so none reaches the mitre.
 */
function kindMarks(
  wn: RWindow,
  run:
    | { at: Point; d: Point; n: Point; free: number | undefined }
    | {
        span: ArcOpeningSpan;
        rOf: (off: number) => number;
        strokes: (a: Arc, stroke: string, lineWeight?: "extraThin") => SceneNode[];
      },
  hw: number,
  t: number,
  theme: Theme,
  sizes: RenderSizes,
): SceneNode[] {
  const kind = wn.windowKind;
  const nodes: SceneNode[] = [];
  const stroke = (a: Point, b: Point): SceneNode => ({
    layer: "windows",
    prim: { t: "line", a, b },
    paint: { stroke: theme.windowPane, width: weightWidth("extraThin", sizes) },
    lineWeight: "extraThin",
  });
  if (kind === "casement" || kind === "tilt_turn") {
    const reach = Math.min(HINGE_MARK_REACH * t, hw / 2);
    const spread = Math.min(HINGE_MARK_SPREAD * t, hw / 2);
    const free = "span" in run ? undefined : run.free;
    const sides = wn.hinge ? [wn.hinge === "left" ? -1 : 1] : free !== undefined ? [free] : [-1, 1];
    for (const s of sides) {
      if ("span" in run) {
        const { span, rOf } = run;
        const { center: c, r, thc, dir } = span;
        const jamb = polarPoint(c, s < 0 ? span.th0 : span.th1, r);
        const th = thc + s * dir * Math.min(span.half, (hw - reach) / r);
        nodes.push(stroke(jamb, polarPoint(c, th, rOf(spread))), stroke(jamb, polarPoint(c, th, rOf(-spread))));
      } else {
        const { at, d, n } = run;
        const jamb = translated(at, d, s * hw);
        const foot = translated(at, d, s * (hw - reach));
        nodes.push(stroke(jamb, translated(foot, n, spread)), stroke(jamb, translated(foot, n, -spread)));
      }
    }
  }
  if (kind === "tilt" || kind === "tilt_turn") {
    const center = "span" in run ? polarPoint(run.span.center, run.span.thc, run.span.r) : run.at;
    nodes.push({
      layer: "windows",
      prim: { t: "circle", center, r: Math.min(TILT_MARK_RADIUS * t, hw / 4) },
      paint: { fill: theme.opening, stroke: theme.windowPane, width: sizes.thin },
    });
  }
  if (kind === "sliding") {
    const reach = Math.min(SLIDE_MARK_REACH * t, SLIDE_MARK_SHARE * hw);
    const head = Math.min(SLIDE_HEAD_LENGTH * t, reach / 2);
    const arrow = (tip: Point, along: Point) => {
      nodes.push({
        layer: "windows",
        prim: { t: "polygon", pts: arrowHead(tip, along, head, Math.min(SLIDE_HEAD_SPREAD * t, head)) },
        paint: { fill: theme.windowPane, stroke: theme.windowPane, width: sizes.thin },
      });
    };
    if ("span" in run) {
      const { span, strokes } = run;
      const { center: c, r, dir } = span;
      const slide = withHalf(span, Math.min(span.half, reach / r));
      const { th0, th1 } = slide;
      pushAll(nodes, strokes(spanArc(slide, r), theme.windowPane, "extraThin"));
      // Each head points outward along the tangent at its tip.
      arrow(polarPoint(c, th0, r), pointAt(dir * Math.sin(th0), -dir * Math.cos(th0)));
      arrow(polarPoint(c, th1, r), pointAt(-dir * Math.sin(th1), dir * Math.cos(th1)));
    } else {
      const { at, d } = run;
      const a = translated(at, d, -reach);
      const b = translated(at, d, reach);
      nodes.push(stroke(a, b));
      arrow(a, mul(d, -1));
      arrow(b, d);
    }
  }
  return nodes;
}

/**
 * The unit normal pointing OUT of the building at a window, or `null` when the plan does
 * not say which way that is.
 *
 * Outside is the side with no floor on it, found by the probe `windowFacingPage`
 * (`src/site.ts`) uses: on each side at the usual distance or just past a thick face,
 * asked of every room's own shape (and every `void`'s, which is inside the building
 * though it has no floor on this storey). Never a bounding box or a centroid, which name
 * the wrong face on a courtyard or an L.
 *
 * Inside on BOTH sides is an interior window and on NEITHER a free-standing wall: neither
 * has an outside, so neither gets a sill. Nor does a window drawn by a caller that cannot
 * answer the question (`RenderCtx.floorAt` absent).
 */
function exteriorNormal(
  seg: WallSegment,
  at: Point,
  n: Point,
  floorAt: ((p: Point, exact: boolean) => boolean) | undefined,
): Point | null {
  if (!floorAt) return null;
  const { plus, minus } = openingSides(seg, at, floorAt);
  return plus === minus ? null : plus ? mul(n, -1) : n;
}

/**
 * Where a window run to a corner stops, at `off` across its wall along `n`: the point on the line
 * from the two walls' inner corner to their outer one. Every line of the window, and of the window
 * on the other wall, ends on that line, so the two meet vertex to vertex and neither paints over
 * the other, whatever the two thicknesses are. Read from the shape: the corner, and the way the
 * other wall leaves it. Null for a window that stands at no corner.
 *
 * Past the free jamb that line has nothing to meet: a window barely wider than the other wall is
 * thick reaches it within the cover's pen of overhang. `pinched` says an `off` is that far, and
 * `cap` is where the line and the jamb meet. A pen is the sheet's, so the resolver cannot refuse it.
 *
 * `clear` is the span a kind's marks stand in, from the free jamb to the other wall's inner face.
 * The whole mitre lies at or past that face, at any depth across the wall and any two thicknesses,
 * so a mark in it cannot reach the line, on a leg of any width.
 */
function cornerMitre(
  wn: RWindow,
  seg: WallSegment,
  d: Point,
  n: Point,
): {
  at: (off: number) => Point;
  atEnd: boolean;
  pinched: (off: number) => boolean;
  cap: (off: number) => number;
  clear: { at: Point; hw: number; free: number };
} | null {
  const corner = wn._corner;
  if (!corner) return null;
  const { at: c, other } = corner;
  const far = other.a.x === c.x && other.a.y === c.y ? other.b : other.a;
  const length = distanceBetween(far, c);
  const away = pointAt((far.x - c.x) / length, (far.y - c.y) / length);
  const atEnd = (c.x - wn.at.x) * d.x + (c.y - wn.at.y) * d.y > 0;
  // `off` along `n` is that far along `away`, up to a sign, and the same share of the other wall.
  const side = innerProduct(away, n);
  const share = other.thickness / seg.thickness;
  const toCorner = atEnd ? d : mul(d, -1);
  const jamb = (wn.width - other.thickness / 2) / share;
  const pinched = (off: number): boolean => off * side >= jamb;
  return {
    at: (off) => translated(add(c, mul(toCorner, -off * side * share)), away, off * side),
    atEnd,
    pinched,
    cap: (off) => (pinched(off) ? side * jamb : off),
    clear: {
      at: translated(wn.at, toCorner, -other.thickness / 2),
      hw: (wn.width - other.thickness) / 2,
      free: atEnd ? -1 : 1,
    },
  };
}

/** Does a written `hinge` name a window's corner end? `right` is the jamb ahead along the wall. */
function hingesOnCorner(hinge: string, at: Point, host: WallSegment, corner: Point): boolean {
  const d = segmentDirAt(host, at);
  return (hinge === "right") === (corner.x - at.x) * d.x + (corner.y - at.y) * d.y > 0;
}

/** An edge as a corner compares it: `a.north` is `a.top` where a compass word may stand for it. */
function edgeKey(name: string): string {
  const d = splitDatum(name);
  return d ? `${d.room}.${COMPASS_DATUM_ALIASES[d.word] ?? d.word}` : name;
}

/**
 * A window run to a corner, once its group has resolved: it needs the window on the other wall, and
 * the two must make one corner. A second leg on one wall, or none on the other, leaves a window
 * running into the side of a wall. Different heights leave wall at the corner above or below one of
 * them, so the two must share theirs. What the two windows share is reported once, on the later.
 */
function settleCorner(w: RWindow, own: readonly ResolvedElement[], diag: (d: Diagnostic) => void): void {
  // At most five passes over the group, on any one path: the peers, then the refused legs or their
  // partner, each window's place, and the columns. Charged whole, before the first.
  chargeSteps(5 * own.length + 1);
  const corner = w._corner!;
  const refuse = (message: string, hints?: string[]): void =>
    diag({
      severity: "error",
      message: `Window "${w.id}" ${message}`,
      code: "E_WINDOW_CORNER",
      ...(w.span ? { span: w.span } : {}),
      ...(hints ? { hints } : {}),
    });
  const peers = own.filter(
    (e): e is RWindow =>
      e !== w && e.kind === "window" && e._corner?.at.x === corner.at.x && e._corner.at.y === corner.at.y,
  );
  const named = w._relation?.at?.replace(/^corner /, "") ?? "<room>.<edge>";
  if (peers.length === 0) {
    // The window on the other wall was written if it was refused at this corner: its own error is
    // the one to read. A leg refused at any other corner says nothing about this one.
    const [mine, theirs] = [edgeKey(w._relation?.edge ?? ""), edgeKey(named)];
    const written = own.some(
      (e) =>
        e.kind === "window" &&
        e._cornerRefused !== undefined &&
        edgeKey(e._cornerRefused.on) === theirs &&
        edgeKey(e._cornerRefused.to) === mine,
    );
    if (written) return;
    refuse(
      "runs to a corner alone: no window runs to it along the other wall, so it would end in the side of that wall",
      [`Add \`window on ${named} at corner ${w._relation?.edge ?? "<room>.<edge>"} width <mm>\`.`],
    );
    return;
  }
  const partner = peers.find((p) => p.host !== null && sameSeg(p.host, corner.other));
  if (partner === undefined || peers.length > 1) {
    refuse(`is one of ${peers.length + 1} windows at one corner: a corner takes one window on each of its two walls`);
    return;
  }
  corner.with = partner.id;
  if (own.indexOf(partner) > own.indexOf(w)) return;
  if (partner.sill !== w.sill || partner.head !== w.head) {
    refuse(`and "${partner.id}" meet at a corner with different heights: they must share their \`sill\` and \`head\``, [
      "Give both windows the same `sill` and `head`, or take one off the corner.",
    ]);
    return;
  }
  if (!sameReveal(partner._reveal, w._reveal)) {
    refuse(
      `and "${partner.id}" meet at a corner with different frames: they must share their \`reveal\` and \`frame\``,
      ["Give both windows the same `reveal` and `frame`, or take one off the corner."],
    );
    return;
  }
  if (w._reveal?.from !== undefined && w.host?.thickness !== partner.host!.thickness) {
    refuse(
      `and "${partner.id}" are measured from one face, in walls ${fmtMessage(partner.host!.thickness)} and ${fmtMessage(w.host?.thickness ?? 0)} mm thick, so their glass does not meet at the corner`,
      [
        `Leave \`reveal\` out of both: \`frame ${fmtMessage(w._reveal.frame)}\` alone puts each frame in the middle of its wall.`,
      ],
    );
    return;
  }
  const box = w.host ? cornerBlock(corner.at, w.host, corner.other) : null;
  const column = own.find(
    (e) =>
      box !== null &&
      e.kind === "column" &&
      hasColumnBox(e) &&
      e.at.x < box.x1 &&
      box.x0 < e.at.x + e.size.w &&
      e.at.y < box.y1 &&
      box.y0 < e.at.y + e.size.h,
  );
  if (column) {
    refuse(`and "${partner.id}" meet at a corner where column "${column.id}" stands`, [
      "Move the column, or take the windows off the corner.",
    ]);
  }
}

/**
 * The arc a window is drawn along, or null to draw it straight. A window on a curved run is drawn
 * on the curve whenever the joinery cuts it there (`openingCut`, `src/geometry/band.ts`: the
 * centreline radius exceeds half the thickness, and the window is not off the wall). A window run to a corner keeps the straight
 * drawing: its mitre is a straight construction.
 */
function arcHost(wn: RWindow): Arc | null {
  const arc = wn.host?.arc;
  return arc && !wn._corner && arc.r > wn.host!.thickness / 2 && !offCurve(wn.host!, wn.at) ? arc : null;
}

/**
 * A window on a curved wall ({@link arcHost}): the drawing `render` makes on a straight one, with
 * every line along the wall a concentric arc about the wall's centre and every jamb radial, on the
 * cut's own jambs ({@link arcOpeningSpan}). A line `off` across the wall along `n` (the normal
 * `render` reads, toward the centre on a clockwise arc) lies on radius `r − dir·off`, so the two
 * face arcs are the cut's two faces exactly. The sill's horns run along the arc, measured on the
 * centreline as the width is.
 */
function renderOnArc(wn: RWindow, arc: Arc, out: Point | null, n: Point, ctx: RenderCtx): SceneNode[] {
  const { theme, sizes } = ctx;
  const t = wn.host!.thickness;
  const h = t / 2;
  const he = h + sizes.wallStroke;
  const span = arcOpeningSpan(arc, wn.at, wn.width);
  const rOf = (off: number): number => Math.max(0, arc.r - span.dir * off);
  const strokes = (a: Arc, stroke: string, lineWeight?: "extraThin"): SceneNode[] =>
    arcPrims(a).map((prim) => ({
      layer: "windows",
      prim,
      paint: { stroke, width: lineWeight ? weightWidth(lineWeight, sizes) : sizes.thin },
      ...(lineWeight ? { lineWeight } : {}),
    }));
  const nodes: SceneNode[] = [
    {
      layer: "windows",
      prim: { t: "path", loops: [spanSectorLoop(span, rOf(he), rOf(-he))] },
      paint: { fill: theme.opening },
    },
  ];
  for (const off of [h, -h]) pushAll(nodes, strokes(spanArc(span, rOf(off)), theme.wallStroke));
  const { off: o0, depth, frame } = frameLine(wn, t);
  if (frame !== undefined) {
    const half = Math.min(FRAME_WIDTH_MM, wn.width / 10) / arc.r / 2;
    for (const s of [-1, 1]) {
      const block = withHalf({ ...span, thc: span.thc + s * (span.half - half) }, half);
      nodes.push({
        layer: "windows",
        prim: { t: "path", loops: [spanSectorLoop(block, rOf(o0 + frame / 2), rOf(o0 - frame / 2))] },
        paint: { fill: theme.opening, stroke: theme.wallStroke, width: sizes.thin },
      });
    }
  }
  for (const off of glassLines(wn, t)) pushAll(nodes, strokes(spanArc(span, rOf(off)), theme.windowPane));
  if (out) {
    const side = innerProduct(out, n) > 0 ? 1 : -1;
    const sill = withHalf(span, Math.min(Math.PI, span.half + (SILL_HORN * t) / arc.r));
    // One `path`: true arcs along the face and the nose (each piece at most 120°), radial ends.
    nodes.push({
      layer: "windows",
      prim: { t: "path", loops: [spanSectorLoop(sill, rOf(side * h), rOf(side * (h + SILL_PROJECTION * t)))] },
      paint: { fill: "none", stroke: theme.wallStroke, width: sizes.thin },
    });
  }
  if (wn.windowKind)
    pushAll(
      nodes,
      kindMarks(
        wn,
        { span: { ...span, r: rOf(o0) }, rOf: (off) => rOf(o0 + off), strokes },
        // Measured along the radius the marks stand on, as the jambs run to it.
        (o0 ? rOf(o0) / arc.r : 1) * (wn.width / 2),
        depth,
        theme,
        sizes,
      ),
    );
  return nodes;
}

/**
 * The line across a wall `t` thick a window's glass and marks stand about: `off` its centreline, which is where they
 * stand unless `reveal` puts the frame elsewhere. `depth` is the thickness of a wall centred there that stays within
 * this one, which the marks take their size from; `frame` the written frame's depth, which is drawn.
 */
function frameLine(wn: RWindow, t: number): { off: number; depth: number; frame?: number } {
  const r = wn._reveal;
  if (r?.off === undefined) return { off: 0, depth: t };
  return { off: r.off, depth: t - 2 * Math.abs(r.off), ...(r.drawn ? { frame: r.frame } : {}) };
}

/** Where a window's glass lines stand, off the centreline: a {@link GLAZING_GAP} apart and at most half the frame,
 *  or one line for a `fixed` window, which has no sash and nothing that opens. At a corner the gap is the same share of
 *  each wall, by the frame's in the thicker one: the two walls' lines meet on the mitre only then. */
function glassLines(wn: RWindow, t: number): number[] {
  const { off } = frameLine(wn, t);
  const r = wn._reveal;
  const thicker = Math.max(t, wn._corner?.other.thickness ?? 0);
  const g = (t * (r?.off === undefined ? GLAZING_GAP : Math.min(GLAZING_GAP, r.frame / (2 * thicker)))) / 2;
  return wn.windowKind === "fixed" ? [off] : [off + g, off - g];
}

/** `span` about the same centre angle with half-angle `half`. */
function withHalf(span: ArcOpeningSpan, half: number): ArcOpeningSpan {
  return { ...span, half, th0: span.thc - span.dir * half, th1: span.thc + span.dir * half };
}

/** How many pieces past one each line along a curved window's span is cut into (`arcPieces`). */
function extraArcPieces(wn: RWindow): number {
  const arc = arcHost(wn);
  return arc ? arcPieceCount(2 * arcOpeningSpan(arc, wn.at, wn.width).half) - 1 : 0;
}

/**
 * A window's drawing: on a curved host ({@link arcHost}) when `curved`, {@link renderOnArc}'s; else, and
 * on every straight host, the drawing along the tangent at the window's centre, which is what the
 * annotation passes read for a window on a curve (`annotationFootprint`, card ARC-W1).
 */
function drawWindow(wn: RWindow, ctx: RenderCtx, curved: boolean): SceneNode[] {
  const seg = wn.host;
  if (!seg) return [];
  const { theme, sizes } = ctx;
  // Tangent at the opening on a curved host: it reads the exterior side; the drawing is `renderOnArc`.
  const d = segmentDirAt(seg, wn.at);
  const n = normal(d);
  const h = seg.thickness / 2;
  const he = h + sizes.wallStroke;
  const hw = wn.width / 2;
  const jA = translated(wn.at, d, -hw);
  const jB = translated(wn.at, d, hw);
  const mitre = cornerMitre(wn, seg, d, n);
  // On a curve every line along the wall is a concentric arc and every jamb radial; the tangent
  // drawing below is what the annotation passes read there (`annotationFootprint`).
  const arc = curved ? arcHost(wn) : null;
  const out = exteriorNormal(seg, wn.at, n, ctx.floorAt);
  if (arc) return renderOnArc(wn, arc, out, n, ctx);
  // A line `off` across the wall, from jamb to jamb, or to the mitre at a corner.
  const across = (off: number): [Point, Point] => [
    mitre && !mitre.atEnd ? mitre.at(off) : translated(jA, n, off),
    mitre?.atEnd ? mitre.at(off) : translated(jB, n, off),
  ];
  // The cover overhangs by a pen. Past the point where the mitre meets the free jamb it would turn
  // itself inside out, so there it stops, and its jamb and its mitre share that one vertex.
  const [c0, c1] = across(mitre ? mitre.cap(he) : he);
  const [c3, c2] = across(mitre ? mitre.cap(-he) : -he);
  const pts = [c0, ...(mitre?.pinched(he) ? [] : [c1]), ...(mitre?.pinched(-he) ? [] : [c2]), c3];
  const nodes: SceneNode[] = [];
  nodes.push({ layer: "windows", prim: { t: "polygon", pts }, paint: { fill: theme.opening } });
  for (const off of [h, -h]) {
    const [a, b] = across(off);
    nodes.push({
      layer: "windows",
      prim: { t: "line", a, b },
      paint: { stroke: theme.wallStroke, width: sizes.thin },
    });
  }
  // A written frame's two jambs, then the glass (`glassLines`).
  const { off: o0, depth, frame } = frameLine(wn, seg.thickness);
  if (frame !== undefined) {
    const face = Math.min(FRAME_WIDTH_MM, wn.width / 10);
    for (const end of [-1, 1]) {
      // No jamb stands at a corner the window runs to.
      if (mitre && mitre.atEnd === end > 0) continue;
      const at = (along: number, across: number): Point =>
        translated(translated(wn.at, d, end * along), n, o0 + (across * frame) / 2);
      nodes.push({
        layer: "windows",
        prim: { t: "polygon", pts: [at(hw, -1), at(hw, 1), at(hw - face, 1), at(hw - face, -1)] },
        paint: { fill: theme.opening, stroke: theme.wallStroke, width: sizes.thin },
      });
    }
  }
  for (const off of glassLines(wn, seg.thickness)) {
    const [a, b] = across(off);
    nodes.push({
      layer: "windows",
      prim: { t: "line", a, b },
      paint: { stroke: theme.windowPane, width: sizes.thin },
    });
  }
  // The sill, on the EXTERIOR face only — and only when the plan says which face that is.
  if (out) {
    const t = seg.thickness;
    const a = translated(jA, d, -SILL_HORN * t);
    const b = translated(jB, d, SILL_HORN * t);
    // `depth` off the centreline on the outside: past the jamb by the horn, or on the mitre.
    const toward = innerProduct(out, n);
    const atA = (depth: number): Point =>
      mitre && !mitre.atEnd ? mitre.at(toward * depth) : translated(a, out, depth);
    const atB = (depth: number): Point => (mitre?.atEnd ? mitre.at(toward * depth) : translated(b, out, depth));
    nodes.push({
      layer: "windows",
      prim: {
        t: "polygon",
        pts: [atA(h), atA(h + SILL_PROJECTION * t), atB(h + SILL_PROJECTION * t), atB(h)],
      },
      paint: { fill: "none", stroke: theme.wallStroke, width: sizes.thin },
    });
  }
  if (wn.windowKind) {
    const { at, hw: half, free } = mitre?.clear ?? { at: wn.at, hw, free: undefined };
    pushAll(nodes, kindMarks(wn, { at: o0 ? translated(at, n, o0) : at, d, n, free }, half, depth, theme, sizes));
  }
  return nodes;
}

export const windowEl: ElementDef = {
  kind: "window",
  keyword: "window",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  setRefuses: {
    hinge: "`set` cannot supply a window's `hinge`: a side is stated on the window itself, or left unstated",
  },

  parse(ctx: ParseCtx): WindowNode {
    const kw = ctx.eatKeyword("window");
    const lead = parseIdWithSpan(ctx);
    // A bare KIND word may lead, after any `id=`, as on a `door`. The only other legal leads are
    // `at` and `on`, neither of them a kind, so a lookahead against the closed table decides it.
    // An `id=` may follow the kind word too (`window casement id=w1 …`), and the kind may instead
    // come among the clauses after the placement (`kindClause`, backlog EV.8).
    let windowKind = WINDOW_KINDS.find((k) => ctx.isKeyword(k));
    const kindTok = windowKind ? ctx.next() : undefined;
    const id = windowKind ? idAfterKind(ctx, "window", lead.id, lead.idSpan) : lead.id;
    const { at, atSpan, attach } = parseAttachTarget(ctx);
    // The clauses after the placement, in any order, each once (`src/clause-order.ts`), laid
    // out after in the old order, so a window written in that order keeps its tree.
    let width: WindowNode["width"] | undefined;
    const wall: Pick<WindowNode, "wall"> = {};
    const hinge: Pick<WindowNode, "hinge"> = {};
    const heights: OpeningHeightClauses = {};
    const reveal: RevealClauses = {};
    readClauses(ctx, "window", [
      kindClause(ctx, "window", WINDOW_KINDS, kindTok, (k) => (windowKind = k)),
      {
        word: "width",
        rank: 1,
        required: true,
        read(keep) {
          ctx.next();
          const v = parseSnapLength(ctx);
          if (keep) width = v;
        },
      },
      ...(at
        ? [wallClause(ctx, 2, (ref) => (wall.wall = ref))]
        : [strayWallClause(ctx, "window", placedBy(attach), WINDOW_KINDS)]),
      {
        word: "hinge",
        rank: 3,
        read(keep) {
          ctx.next();
          const v = eatEnumValue(ctx, DOOR_ENUMS.hinge, "hinge");
          if (keep) hinge.hinge = v;
        },
      },
      // The vertical datum: `sill` then `head`, last in the old order.
      ...openingHeightClauses(ctx, heights, { sill: true }, 4),
      ...revealClauses(ctx, reveal, 6),
    ]);
    if (width === undefined) missingClause(ctx, { what: "window", id, start: kw.start }, "width", "width <mm>");
    // A later grid or an importing plan can move this pair.
    if (at && atSpan) recordWordSpan(at, atSpan);
    const node: WindowNode = {
      kind: "window",
      id,
      ...(windowKind ? { windowKind } : {}),
      width,
      line: kw.line,
      ...(at ? { at } : {}),
      ...(attach ? { attach } : {}),
    };
    Object.assign(node, wall, hinge, heightsInOrder(heights), revealInOrder(reveal));
    return noteOpeningLines(node, ctx.peek(-1).line);
  },

  idPrefix: () => "window",

  resolve(node, ctx: ResolveCtx): RWindow {
    const n = node as WindowNode;
    noteIdUse("wall", n.wall, n, "wall");
    const id = ctx.id;
    const wv = evaluateIn(ctx, n.width);
    noteSquare(ctx, `Window "${id}"`, "a window's width", n.width, wv, n.span);
    const width = ctx.snap(wv) || wv;
    noteWidth(ctx, "Window", n.width, wv, width, n.span);
    if (width <= 0) {
      ctx.diag({
        severity: "error",
        message: `Window "${id}" must have a positive width`,
        code: "E_WINDOW_WIDTH",
        span: n.span,
        ...fixesFrom(reprint(ctx, n, "width", "width", () => openingWidthFix(n))),
      });
    }
    // A written kind and a written `hinge`, and nothing otherwise: a kind-free window carries no
    // field at all. `hinge` has no default, from a kind or from `set`: an unstated side stays one.
    const takesHinge = n.windowKind !== undefined && WINDOW_KIND_HINGED[n.windowKind];
    if (n.hinge !== undefined && !takesHinge) {
      const takers = WINDOW_KINDS.filter((k) => WINDOW_KIND_HINGED[k]).map((k) => `\`${k}\``);
      ctx.diag({
        severity: "error",
        message: `Window "${id}" is ${n.windowKind ? `a "${n.windowKind}" window` : "a window with no kind"}, which has no \`hinge\` clause`,
        code: "E_WINDOW_KIND_CLAUSE",
        span: n.span,
        hints: [
          "Delete the `hinge` clause — the fix does exactly that.",
          `Or make it one of the kinds that hang on a jamb: ${takers.join(", ")}.`,
        ],
        ...fixesFrom(reprint(ctx, n, "clause", "clause:hinge", () => windowKindClauseFix(n))),
      });
    }
    const kindFacts = {
      ...(n.windowKind ? { windowKind: n.windowKind } : {}),
      ...(n.hinge !== undefined && takesHinge ? { hinge: n.hinge } : {}),
    };
    const heights = (
      host: ReturnType<typeof ctx.hostSegment>,
    ): { sill: number; head: number; _head?: number; _sillAuthored?: true } => ({
      ...resolveOpeningHeights(
        ctx,
        `Window "${id}"`,
        n,
        { sill: WINDOW_SILL, head: WINDOW_HEAD },
        host,
        n.span,
        false,
        lead?.unplaced,
      ),
      ...(n.sill !== undefined ? { _sillAuthored: true as const } : {}),
    });
    const lead = resolveOpeningLead(n, "window", width, ctx, `Window "${id}"`, wv);
    const written = n.attach?.pos.kind === "corner" ? { on: n.attach.wall, to: n.attach.pos.edge } : undefined;
    const at0 = lead ? lead.at : ctx.evalPt(n.at!);
    const at = lead ? lead.at : ctx.snapPt(at0);
    if (!lead) {
      notePointSnap(ctx, "Window", "at", at0, at, wordSpanOf(n.at!) ?? n.span);
      offWallFix(ctx, n, at, percentOf, reprint, canAttach, offWallHint, WINDOW_HEAD);
    }
    const host = lead ? lead.host : ctx.hostSegment(at, n.wall);
    const corner = lead?.corner;
    const relation = lead?.relation;
    if (corner && host && kindFacts.hinge !== undefined && hingesOnCorner(kindFacts.hinge, at, host, corner.at)) {
      ctx.diag({
        severity: "error",
        message: `Window "${id}" cannot hang on the corner: \`hinge ${kindFacts.hinge}\` names the jamb at the corner, where no wall is left`,
        code: "E_WINDOW_CORNER",
        span: n.span,
        hints: [
          `Write \`hinge ${kindFacts.hinge === "left" ? "right" : "left"}\`, the free jamb, or leave \`hinge\` out: the mark then stands on the free jamb.`,
        ],
      });
    }
    return {
      kind: "window",
      id,
      at,
      width,
      host,
      ...kindFacts,
      ...(host?.arc ? { jambs: "radial" as const } : {}),
      ...heights(host),
      ...resolveReveal(n, ctx, host?.thickness),
      span: n.span,
      ...lead?.measured,
      ...lead?.attached,
      ...(relation ? { _placement: "relational" as const, _relation: relation } : {}),
      ...(corner ? { _corner: corner } : {}),
      ...(written && !corner ? { _cornerRefused: written } : {}),
    };
  },

  /** A window run to a corner, once the group has resolved ({@link settleCorner}). */
  settle(resolved, own, diag): void {
    const w = resolved as RWindow;
    if (w._corner) settleCorner(w, own, diag);
    settleOffWall(w, own);
  },

  // Empty on purpose: the sill stands only 0.2t proud of the wall face, which the page margin
  // already absorbs, and widening the bounds would move every page viewBox and sheet fit.
  bounds: () => [],
  /**
   * Its centre and width (see `door.measures`), plus how far it DRAWS from them — the wall
   * faces at t/2 and the sill nose at t/2 + `SILL_PROJECTION`·t off the centreline, the
   * horns `SILL_HORN`·t past each jamb — so the modelling-range check covers every drawn
   * coordinate. Project the two extents separately on a straight host. A window run to a
   * corner has no horn there, and its sill's nose runs out by
   * the other wall's thickness instead, so `along` reads the thicker of the two. (The cover's
   * pen-width overhang is a pen, held by `checkDrawnSizes`.)
   */
  measures(resolved): number[] {
    const w = resolved as RWindow;
    const t = w.host?.thickness ?? 0;
    const across = t / 2 + SILL_PROJECTION * t;
    const along = w.width / 2 + SILL_HORN * Math.max(t, w._corner?.other.thickness ?? 0);
    let at = w.at;
    let x = along + across;
    let y = x;
    if (w.host && !w.host.arc && !w._corner) {
      // Range validation runs before settleOnLine. Bound the drawn centre
      // even when the authored point is just beside the wall.
      at = standingPoint(w);
      const d = segmentDirAt(w.host, at);
      const u = Math.abs(d.x);
      const v = Math.abs(d.y);
      x = u * along + v * across;
      y = v * along + u * across;
    } else {
      // On an arc, also cover the radial distance to the drawn centreline.
      const arc = arcHost(w);
      if (arc) {
        x += Math.abs(length(sub(at, arc.center)) - arc.r);
        y = x;
      }
    }
    return [w.at.x, w.at.y, w.width, across, along, at.x - x, at.x + x, at.y - y, at.y + y];
  },

  /** At most 6 primitives (the drawing budget, `MAX_DRAW_UNITS`): the opening cover, the two wall-face lines, the two glazing lines and the exterior sill. A kind adds at most 5: two chevrons of two lines and a circle ({@link kindMarks}). On a curve each line along the wall is one arc per started 120° of its span, so each piece past the first adds one to each of those four lines, and to a sliding mark's run. A written `frame` adds its two jambs, one shape each. */
  drawCost: (resolved) => {
    const w = resolved as RWindow;
    return (
      (w.windowKind ? 11 : 6) + (w._reveal?.drawn ? 2 : 0) + extraArcPieces(w) * (w.windowKind === "sliding" ? 5 : 4)
    );
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    return drawWindow(resolved as RWindow, ctx, true);
  },
  /** On a curve, the tangent drawing: what the label, tag and north-arrow passes read (card ARC-W1). */
  annotationFootprint(resolved, ctx: RenderCtx): SceneNode[] | undefined {
    const wn = resolved as RWindow;
    return arcHost(wn) ? drawWindow(wn, ctx, false) : undefined;
  },
  /** A block at the window's centre, in the frame of its wall, one for each drawing of it. */
  cadPart(resolved): CadPart | undefined {
    const wn = resolved as RWindow;
    if (!wn.host) return undefined;
    const name = `WINDOW-${wn.windowKind ? `${wn.windowKind}-` : ""}${wn.width}`;
    return { t: "block", name, at: wn.at, turn: cadTurnOf(segmentDirAt(wn.host, wn.at)) };
  },
  /** The frame's action on a window (`frame.ts`'s `transformElement` calls this). `hinge` rides the
   *  traversal with the carried segment, as a door's does, and the marks are symmetric across the
   *  wall, so a reflection has nothing to flip. */
  transform(resolved, t: TransformCtx): RWindow {
    const el = resolved as RWindow;
    const { id } = t;
    const corner = el._corner;
    return {
      ...el,
      id,
      at: t.point(el.at),
      host: el.host ? t.segment(el.host) : null,
      ...(el._reveal ? { _reveal: placedReveal(el._reveal, t.nsId) } : {}),
      ...(corner
        ? {
            _corner: {
              at: t.point(corner.at),
              other: t.segment(corner.other),
              ...(corner.with !== undefined ? { with: t.nsId(corner.with) } : {}),
            },
          }
        : {}),
    };
  },
};
