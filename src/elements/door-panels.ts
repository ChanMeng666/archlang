/**
 * How each NON-HINGED door kind is drawn in its reveal.
 *
 * A door kind changes two things and only two: whether a swing arc exists (that is
 * `doorSwing`'s two-line early return in `src/geometry.ts`) and what is drawn between
 * the jambs — this file. The opening cover polygon, the wall boolean, `describe()`
 * adjacency and the walk-through landing are all kind-INDEPENDENT and live elsewhere;
 * nothing here may grow an opinion about them.
 *
 * **The primitive budget is a hard constraint, and it is met.** Every kind below emits
 * only `polygon`, `line` and `circle`, which all four backends (SVG, DXF, PDF, ASCII)
 * already serialize generically from {@link import("../scene.js").ScenePrim} — so this
 * feature adds **no per-backend code and no new primitive**. In particular a `bifold`
 * is drawn as two thin rectangles plus a small circle at the fold, NOT as the round-
 * capped 3-point polyline the reference (arch-plotter `Arch.typ:329-341`) uses: that
 * would need a `polyline` primitive plus a wider `Paint.linecap`/`linejoin`, and the
 * trick does not survive the trip anyway — DXF has no stroke caps, so the hinge glyph
 * would vanish in the CAD export while looking right in SVG.
 *
 * **Every offset is a fraction of the wall thickness `t`, never an absolute.** The
 * conventions are borrowed from arch-plotter, whose constants are hardcoded FEET
 * (`f = 0.05` at `Arch.typ:265`) and irrational in millimetres, and cross-checked
 * against planscript-rust's pocket geometry, whose offsets are divided by a render
 * scale and so are screen-space. Neither transcribes into a plan-millimetre drawing
 * that has to survive `paper`/`scale`; both were re-derived here against `t`.
 *
 * Handedness: `slide` is measured along the host wall's TRAVERSAL direction, exactly
 * as `hinge` is, so a mirrored `place` carries it correctly with no flip (`frame.ts`
 * transforms the segment, and the direction rides along). `swing` — which face a
 * `barn` panel hangs on, a `bifold` folds toward, or a `garage` panel projects INTO —
 * is measured off the wall normal and DOES flip under a reflection, which
 * `transformElement` already does. A `sliding` door's track choice is neither: it is
 * `slide` times the normal, so it reads `RDoor._mirror` (see that case).
 *
 * ## The drawing language — the same as a hinged door's
 *
 * - **A panel is a leaf**: a slab (a thin closed rectangle) filled with the page colour and
 *   stroked at the leaf pen, `doorLeafPen` (`thin × 1.3`) — the pen `door.render` draws a hinged leaf with.
 * - **A visible guide is solid and fine**: a bypass door's floor tracks take the extra-thin
 *   pen a hinged door's swing does. A jamb tick is `thin`.
 * - **DASHED MEANS ABOVE THE CUT PLANE, OR HIDDEN** — the convention the rest of the drawing
 *   follows (`upper_cabinet`, `roof`, `void`). Here that is a `garage` panel's overhead
 *   projection, a `barn` door's top-hung track and a `bifold`'s head track (both above the
 *   cut), and a `pocket`'s cavity (inside the wall). A dash is never decoration: a hinged
 *   door's swing at floor level is drawn solid for the same reason.
 * - **Glass is the window's**: a `glazed_sliding` panel is a leaf drawn as two glass lines closed
 *   at their ends, in the window's pane ink, `GLAZING_GAP` of the wall apart.
 *
 * Every dashed node draws with {@link dashedPattern} and sets `lineType: "dashed"` AND the
 * matching `paint.dash`: all three serializers follow the name (a raw dash with no name read as a
 * solid line in CAD), and the number is the same pattern for a reader of `paint` alone.
 */

import { midpointOf, pointAt, translated } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import type { SceneNode } from "../scene.js";
import type { Theme } from "../theme.js";
import type { RenderSizes } from "../scene.js";
import type { RDoor } from "../ir.js";
import { add, arcCutJambs, hungAt, hungOff, mul, normal, sub } from "../geometry.js";
import { doorLeafPen, weightWidth } from "../scene.js";
import { arrowHead, dashedPattern } from "./glyph-lib.js";
import { frameFace } from "./reveal.js";
import { GLAZING_GAP } from "./window.js";

/** What {@link renderDoorPanels} needs from the render context and the host geometry. */
export interface PanelCtx {
  theme: Theme;
  sizes: RenderSizes;
  /** Unit direction along the host wall at the doorway (its tangent on a curve). */
  dir: Point;
  /** Host wall thickness, mm — every offset below is a fraction of it. */
  thickness: number;
}

/**
 * How deep a `garage` door's overhead projection is drawn, as a fraction of the opening
 * width, and the millimetre ceiling that fraction is clamped to.
 *
 * A sectional panel really does park across roughly half its own height, so the fraction is
 * the honest shape of the thing. The ceiling is a DRAWING decision and is stated as one:
 * the projection exists to say "the door goes up here", and past about a metre it stops
 * adding information and starts covering the cars. A 5000 mm double door clamps to 1200
 * instead of reaching 2500.
 */
const PANEL_PROJECTION_DEPTH = 0.5;
const PANEL_PROJECTION_MAX_MM = 1200;

/**
 * The rectangle a `garage` door's open panel is drawn as: from the inner wall face, as wide as the door.
 * With `lift` its depth is the written one, uncapped, so it may cross the wall opposite; `lift vertical` has none.
 * A named exception to "heights draw nothing" (owner ruling RM-D397): this rectangle, on a door that writes `lift`.
 */
export function overheadPanel(dr: RDoor, dir: Point, thickness: number): Point[] | null {
  const depth = dr.lift ? dr.lift.depth : Math.min(dr.width * PANEL_PROJECTION_DEPTH, PANEL_PROJECTION_MAX_MM);
  if (dr.lift && depth === 0) return null;
  const face = dr.swing === "in" ? normal(dir) : mul(normal(dir), -1);
  return orientedRect(translated(dr.at, face, thickness / 2 + depth / 2), dir, dr.width / 2, depth / 2);
}

/** The slide arrow on a `glazed_sliding` door's moving panel, as fractions of the wall thickness:
 *  its half-length (at most half the panel) and its head's length. Its head is as wide as the panel,
 *  and never wider than it is long. */
const SLIDE_MARK_REACH = 1.5;
const SLIDE_HEAD_LENGTH = 0.5;

/** An oriented rectangle as a closed polygon: centre, unit long axis, half-extents. */
function orientedRect(c: Point, along: Point, halfLen: number, halfThick: number): Point[] {
  const across = normal(along);
  const a = mul(along, halfLen);
  const b = mul(across, halfThick);
  return [translated(sub(c, a), b, -1), translated(add(c, a), b, -1), add(add(c, a), b), add(sub(c, a), b)];
}

/**
 * How far a `barn` panel is longer than its leaf at each end, as a share of the leaf: fully open, a panel
 * ends this much past its track. A `slide both` leaf has both ends' overlap at its jamb (`lap`).
 */
export const BARN_LAP = 0.05;

/** The two leaves of a `slide both` pair, each as a one-leaf door: half the width, sliding off the centre.
 *  A `glazed_sliding` half is a fixed panel at the jamb and a moving one that closes on the centre. */
const slidingPair = (dr: RDoor, d: Point): RDoor[] =>
  ([-1, 1] as const).map((s) => ({
    ...dr,
    at: translated(dr.at, d, (s * dr.width) / 4),
    width: dr.width / 2,
    slide: s < 0 ? "left" : "right",
  }));

/** The most of its wall's thickness any kind but `barn` and `garage` takes across it: a glazed door's two panels. */
const PANELS_DEEP = 0.6;

/** What the panels of `dr` are drawn from: the door and its wall's thickness, or, where `reveal` or `frame` places a
 *  frame, the same door at that frame and the thickness of a wall whose panels are as deep as it. */
export function panelsIn(dr: RDoor, d: Point, t: number): [door: RDoor, thickness: number] {
  const r = dr._reveal;
  return r?.off === undefined ? [dr, t] : [{ ...dr, at: hungAt(dr, d) }, Math.min(t, r.frame / PANELS_DEEP)];
}

/** The two jambs of a written `frame`, each a block as deep as it, standing where it does. On a curve each is square to
 *  the doorway and its depth is measured along the radius. */
export function frameJambs(dr: RDoor, d: Point, curved: boolean): Point[][] {
  const { _reveal: r, host, width } = dr;
  if (!r?.drawn || r.off === undefined || !host) return [];
  const inner = width - 2 * frameFace(width);
  const ends = (w: number, off: number): Point[] =>
    (curved && arcCutJambs(host, dr.at, w, dr.jambs, off)) ||
    [-1, 1].map((s) => translated(translated(dr.at, d, (s * w) / 2), normal(d), off));
  const [near, far] = [hungOff(dr) - r.frame / 2, hungOff(dr) + r.frame / 2];
  const corners = [ends(width, near), ends(width, far), ends(inner, far), ends(inner, near)];
  return [0, 1].map((end) => corners.map((c) => c[end]!));
}

/** The side of the wall line a bypass door's fixed panel stands on, along the left normal: 1 or -1. */
function fixedTrack(dr: RDoor, paired: boolean): 1 | -1 {
  // Both moving panels of a `slide both` pair share the track on the `swing` face, the side towards
  // the inside of the building, so the pair has no hand along the wall.
  if (paired) return dr.swing === "in" ? -1 : 1;
  // A reflection reverses the left normal against the carried traversal but not slide.
  return (dr.slide === "right") !== (dr._mirror === true) ? 1 : -1;
}

/** Which face a hung or folded panel sits on. `swing in` is the wall's +normal side, matching
 *  `doorSwing`'s own leaf direction, so the two words never disagree. */
const panelFace = (dr: RDoor, d: Point): Point => (dr.swing === "in" ? normal(d) : mul(normal(d), -1));

/** The fraction a panel stands open when the door does not say. */
const openOf = (dr: RDoor): number => dr.open ?? 0.5;

/** One `barn` leaf: the two ends of its track, then the panel's corners. */
function barnLeaf(dr: RDoor, d: Point, t: number, lap: number): { track: [Point, Point]; panel: Point[] } {
  const w = dr.width;
  const sd = dr.slide === "right" ? 1 : -1;
  const pt = 0.35 * t;
  const hung = mul(panelFace(dr, d), t / 2 + 0.1 * t + pt / 2);
  const panelC = translated(add(dr.at, hung), d, sd * (w * openOf(dr) + lap));
  return {
    track: [add(translated(dr.at, d, (-sd * w) / 2), hung), add(translated(dr.at, d, sd * (w / 2 + w)), hung)],
    panel: orientedRect(panelC, d, (1.1 * w) / 2, pt / 2),
  };
}

/** The pivot, two leaves and head track of a bifold. The fold itself is a circle. */
function bifold(dr: RDoor, d: Point, t: number) {
  const hw = dr.width / 2;
  const sd = dr.slide === "right" ? 1 : -1;
  const open = openOf(dr);
  const face = panelFace(dr, d);
  const pt = 0.2 * t;
  const theta = (open * Math.PI) / 2;
  const L = hw; // each of the two leaves is half the opening
  const a = translated(dr.at, d, sd * hw); // the fixed pivot
  const along = mul(d, -sd); // toward the other jamb
  const f = add(a, translated(mul(along, L * Math.cos(theta)), face, L * Math.sin(theta)));
  const g = translated(a, along, 2 * L * Math.cos(theta));
  const mid = (p: Point, q: Point): Point => midpointOf(p, q);
  const unit = (p: Point, q: Point): Point => {
    const v = sub(q, p);
    const len = Math.hypot(v.x, v.y) || 1;
    return pointAt(v.x / len, v.y / len);
  };
  return {
    track: [translated(dr.at, d, -hw), translated(dr.at, d, hw)] as const,
    first: orientedRect(mid(a, f), unit(a, f), L / 2, pt / 2),
    second: orientedRect(mid(f, g), unit(f, g), L / 2, pt / 2),
    fold: f,
    radius: 0.25 * t,
  };
}

/** A pocket extends a full leaf past the jamb, even with the door shut. */
function pocketLeaf(dr: RDoor, d: Point, t: number) {
  const w = dr.width;
  const sd = dr.slide === "right" ? 1 : -1;
  const n = normal(d);
  const pt = 0.25 * t;
  const jamb = translated(dr.at, d, sd * (w / 2));
  const far = translated(jamb, d, sd * w);
  const panelC = translated(dr.at, d, sd * w * openOf(dr));
  return {
    left: [translated(jamb, n, pt / 2), translated(far, n, pt / 2)] as const,
    right: [translated(jamb, n, -pt / 2), translated(far, n, -pt / 2)] as const,
    panel: orientedRect(panelC, d, w / 2 - 0.05 * t, pt / 2),
  };
}

/** Two overlapping panels. The moving one travels behind the fixed one. Only
 *  the opaque door draws full tracks. The glass door draws a slide arrow instead.
 *  `paired`: one half of a `slide both` pair. */
function bypass(dr: RDoor, d: Point, t: number, paired: boolean) {
  const glazed = dr.doorKind === "glazed_sliding";
  const w = dr.width;
  const hw = w / 2;
  const n = normal(d);
  const sd = dr.slide === "right" ? 1 : -1;
  const pt = (glazed ? GLAZING_GAP : 0.2) * t;
  const pl = hw + 0.05 * w; // panel length — the 0.1w overlap when closed
  const off = pt / 2 + 0.05 * t; // each track's offset from the centreline (0.1t clear between)
  const travel = w - pl;
  const track = fixedTrack(dr, paired);
  const fixedC = translated(add(dr.at, mul(d, sd * (hw - pl / 2))), n, off * track);
  const movingRest = translated(add(dr.at, mul(d, -sd * (hw - pl / 2))), n, -off * track);
  const movingC = translated(movingRest, d, sd * travel * openOf(dr));
  const fixed = orientedRect(fixedC, d, pl / 2, pt / 2);
  const moving = orientedRect(movingC, d, pl / 2, pt / 2);
  if (!glazed) {
    const guide = (offset: number) =>
      [translated(add(dr.at, mul(d, -hw)), n, offset), translated(add(dr.at, mul(d, hw)), n, offset)] as const;
    return { fixed, moving, tracks: [guide(off), guide(-off)] as const };
  }
  const reach = Math.min(SLIDE_MARK_REACH * t, pl / 4);
  const way = mul(d, sd);
  const tip = translated(movingC, way, reach);
  const head = Math.min(SLIDE_HEAD_LENGTH * t, reach);
  return {
    fixed,
    moving,
    arrow: { start: translated(movingC, way, -reach), tip, head: arrowHead(tip, way, head, Math.min(pt / 2, head)) },
  };
}

/** The two garage jamb ticks enclose the closed leaf. */
function garageTicks(dr: RDoor, d: Point, t: number) {
  const offset = mul(normal(d), 0.25 * t);
  const tick = (jamb: Point) => [sub(jamb, offset), add(jamb, offset)] as const;
  return [tick(translated(dr.at, d, -dr.width / 2)), tick(translated(dr.at, d, dr.width / 2))] as const;
}

/** The points the range check needs, using the drawing's geometry at the settled centre.
 *  At most two leaves, or a glazed pair's four panels and two arrows. A garage with a lift
 *  already reports its open panel through bounds(). */
export function panelReach(dr: RDoor, d: Point, t: number): Point[] {
  const pair = dr.slide === "both";
  const leaves = pair ? slidingPair(dr, d) : [dr];
  if (dr.doorKind === "sliding" || dr.doorKind === "glazed_sliding") {
    return leaves.flatMap((leaf) => {
      const { fixed, moving, tracks, arrow } = bypass(leaf, d, t, pair);
      return tracks
        ? [...fixed, ...moving, ...tracks[0], ...tracks[1]]
        : [...fixed, ...moving, arrow.start, arrow.tip, ...arrow.head];
    });
  }
  if (dr.doorKind === "garage") {
    const [a, b] = garageTicks(dr, d, t);
    return [...a, ...b, ...(dr.lift ? [] : (overheadPanel(dr, d, t) ?? []))];
  }
  if (dr.doorKind === "bifold") {
    const { track, first, second, fold, radius } = bifold(dr, d, t);
    return [
      ...track,
      ...first,
      ...second,
      pointAt(fold.x - radius, fold.y - radius),
      pointAt(fold.x + radius, fold.y + radius),
    ];
  }
  if (dr.doorKind !== "barn" && dr.doorKind !== "pocket") return [];
  return leaves.flatMap((leaf) => {
    if (dr.doorKind === "pocket") {
      const { left, right, panel } = pocketLeaf(leaf, d, t);
      return [...left, ...right, ...panel];
    }
    const { track, panel } = barnLeaf(leaf, d, t, pair ? BARN_LAP * leaf.width : 0);
    return [...track, ...panel];
  });
}

/**
 * Draw the panel(s), track(s) and cavity of one non-hinged door.
 *
 * Returns the nodes that go AFTER the opening cover polygon (which `door.render`
 * always emits first, for every kind — the ASCII backend locates the doorway by it, so
 * dropping it for any kind would break `-f txt` with no diagnostic). Returns `[]` for a hinged door: that path stays exactly where it was.
 *
 * `paired`: `dr` is one half of a `slide both` pair.
 */
export function renderDoorPanels(dr: RDoor, ctx: PanelCtx, paired = false): SceneNode[] {
  const kind = dr.doorKind;
  if (kind === undefined) return [];
  const { theme, sizes, dir: d, thickness: t } = ctx;
  const hw = dr.width / 2;
  // `slide both` (card RM9.144): on a `barn` or `pocket` door, each leaf is the kind's one-leaf drawing
  // for a door `w/2` wide centred `w/4` off the centre, sliding away from it. A barn pair's two tracks
  // meet at the centre and run one leaf past each jamb; a pocket pair's cavities run `w/2` past each.
  // A barn panel is 10 % longer than its leaf: the pair keeps that overlap at the jambs (`lap`), so the
  // closed panels meet at the centre. Were they to overlap there, the one painted last would hide the
  // other's end and the pair would have a hand.
  // A glazed pair is a `glazed_sliding` door of `w/2` either side of the centre, both moving
  // panels on the inner track (`fixedTrack`). They too meet at the centre and never cross it.
  if (dr.slide === "both") return slidingPair(dr, d).flatMap((one) => renderDoorPanels(one, ctx, true));

  // A panel is a leaf, so it takes the hinged leaf's pen (`door.render`'s slab).
  const leaf = (pts: Point[]): SceneNode => ({
    layer: "doors",
    prim: { t: "polygon", pts },
    paint: { fill: theme.opening, stroke: theme.doorLeaf, width: doorLeafPen(sizes) },
  });
  // A visible edge that is not a leaf: a jamb tick.
  const rule = (a: Point, b: Point): SceneNode => ({
    layer: "doors",
    prim: { t: "line", a, b },
    paint: { stroke: theme.doorLeaf, width: sizes.thin },
  });
  // A guide at floor level (a bypass door's tracks): visible, so solid, and the finest pen
  // — the same weight as a hinged door's swing.
  const guide = (a: Point, b: Point): SceneNode => ({
    layer: "doors",
    prim: { t: "line", a, b },
    paint: { stroke: theme.doorLeaf, width: weightWidth("extraThin", sizes) },
    lineWeight: "extraThin",
  });
  // Above the cut plane or hidden inside the wall: dashed, NAMED, and handed the matching
  // pattern — every serializer follows the name.
  const unseen = (a: Point, b: Point): SceneNode => ({
    layer: "doors",
    prim: { t: "line", a, b },
    paint: { stroke: theme.doorLeaf, width: sizes.thin, dash: dashedPattern(sizes) },
    lineType: "dashed",
  });

  switch (kind) {
    case "sliding":
    case "glazed_sliding": {
      const { fixed, moving, tracks, arrow } = bypass(dr, d, t, paired);
      if (tracks) {
        const [a, b] = tracks;
        return [guide(a[0], a[1]), guide(b[0], b[1]), leaf(fixed), leaf(moving)];
      }
      // Two glass panels in the pane ink, with an arrow on the moving panel.
      const glass = (pts: Point[]): SceneNode => ({
        layer: "doors",
        prim: { t: "polygon", pts },
        paint: { fill: theme.opening, stroke: theme.windowPane, width: doorLeafPen(sizes) },
      });
      return [
        glass(fixed),
        glass(moving),
        rule(arrow.start, arrow.tip),
        {
          layer: "doors",
          prim: { t: "polygon", pts: arrow.head },
          paint: { fill: theme.doorLeaf, stroke: theme.doorLeaf, width: doorLeafPen(sizes) },
        },
      ];
    }
    // A surface-slider: the leaf hangs OUTSIDE the wall on the `swing` face from a track
    // that overshoots the far jamb by a full door width (the room it needs to park).
    //
    // The track is top-hung, above the cut plane: dashed, and drawn on the panel's own axis
    // (the panel hangs from it), BEFORE the panel, whose fill masks the stretch the panel
    // hangs on. What shows is the track either side of the panel — the run it travels.
    // Nothing bridges the reveal: the wall is severed here exactly as at every other
    // doorway, and a dashed head line across it (this kind once drew one at each face)
    // re-closed the gap — the reason a cased `opening` dropped its own.
    case "barn": {
      const { track, panel } = barnLeaf(dr, d, t, paired ? BARN_LAP * dr.width : 0);
      return [unseen(track[0], track[1]), leaf(panel)];
    }
    // Two folding leaves pivoting off the jamb on the slide side. Exact kinematics:
    // panel 1 turns `open × 90°` off the wall about the fixed pivot A, the fold point
    // F is one panel length along it, and panel 2 returns from F to the point G on the
    // wall line at `2L·cos θ` — so `open 0` lies flat across the opening and `open 1`
    // stacks both panels on the pivot.
    case "bifold": {
      const { track, first, second, fold, radius } = bifold(dr, d, t);
      return [
        unseen(track[0], track[1]),
        leaf(first),
        leaf(second),
        {
          layer: "doors",
          prim: { t: "circle", center: fold, r: radius },
          paint: { fill: theme.opening, stroke: theme.doorLeaf, width: sizes.thin },
        },
      ];
    }
    // A pocket: the panel is IN the wall, and the cavity it disappears into is drawn
    // as two hidden (dashed) lines running one full door width past the slide-side jamb. The
    // wall has to be long enough to hold it — that is `W_POCKET_RUN`, which measures
    // exactly this run and is the only soundness fact this feature ships.
    case "pocket": {
      const { left, right, panel } = pocketLeaf(dr, d, t);
      return [unseen(left[0], left[1]), unseen(right[0], right[1]), leaf(panel)];
    }
    // A sectional/roller door. Two statements, and they are different in kind: the panel
    // is IN the reveal (a thin closed leaf across the wall centreline, ticked at each
    // jamb — it fills the opening, it does not slide within it), and where it goes when
    // it opens is UP, which a plan can only say with the dashed overhead projection.
    //
    // The projection reaches `PANEL_PROJECTION_MAX_MM` at most, because it is drawn to be
    // read and not measured: a 5-metre double door would otherwise throw a 2.5-metre dashed
    // band across the middle of the garage and bury the cars parked under it. A door that writes
    // `lift` asks for the panel's own depth instead, whole ({@link overheadPanel}).
    case "garage": {
      const pt = 0.25 * t;
      const [a, b] = garageTicks(dr, d, t);
      const nodes: SceneNode[] = [leaf(orientedRect(dr.at, d, hw, pt / 2)), rule(a[0], a[1]), rule(b[0], b[1])];
      const over = overheadPanel(dr, d, t);
      if (over)
        nodes.push({
          layer: "doors",
          prim: { t: "polygon", pts: over },
          paint: { fill: "none", stroke: theme.doorLeaf, width: sizes.thin, dash: dashedPattern(sizes) },
          lineType: "dashed",
        });
      return nodes;
    }
    // `hinged` and `double` never reach here (the caller draws their leaves and arcs from
    // `doorLeaves`), but the switch stays exhaustive so a kind added to the table without a
    // rendering fails to compile.
    case "hinged":
    case "double":
      return [];
  }
}
