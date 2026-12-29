/**
 * `roof overhang <mm> [verge <mm>] [wall <id>]` — or `roof polygon (x,y) (x,y) (x,y) …` — the eaves
 * projection line.
 *
 * ## What it is, and what it deliberately is not
 *
 * A roof here is ONE dashed outline on the annotation layer: the line a plan draws to say
 * "this much oversails the walls". The outline is drawing-only, by decision and not by
 * omission — there is no `describe()` key, no lint rule, no Plan JSON projection and no
 * schedule row, because a plan view of an overhang carries no pitch, no ridge, no fall and
 * no gutter line, so a `roof` that appeared in `describe()` would invite a reader to compute
 * a roof area from a horizontal projection. The one thing it DOES join is {@link ElementDef.bounds}, which is
 * correct and load-bearing: an overhang is part of the drawing's extent, so the page has to
 * contain it. On a `paper` plan the auto-fit scale is still chosen on the building's outer
 * wall faces (`chooseScaleDenominator`, `src/sheet.ts`), and `W_DRAWING_OVERFLOW` reports
 * eaves that then do not fit the sheet.
 *
 * ## The two spellings
 *
 * The `polygon` form takes its ring verbatim, implicitly closed — the roof whose edge is
 * not the building's (a hip cut back over a terrace, a porch canopy, a monopitch that
 * oversails one facade only).
 *
 * The `overhang` sugar derives that same ring from a CLOSED wall ring, which is the
 * common case and the one nobody should be re-typing: it pushes each face out
 * `thickness/2 + overhang` along that face's own **outward normal** and re-corners by
 * exact line–line intersection (a mitre). Closed form at any angle — no tolerance loop, no
 * trig beyond the two hypotenuses that normalise a direction — so an oblique or a hexagonal
 * plan gets a true parallel outline rather than a fitted approximation. Collinear
 * neighbours merge (`effectiveVertices`), because two offset faces that were straight
 * through are still straight through and a vertex between them is not a corner.
 *
 * ## Refuse, never approximate
 *
 * An `arc` edge is `E_ROOF_CURVED`: offsetting a curve is a different construction
 * (concentric radii, and a whole second set of corner cases where the offset radius goes
 * through zero), and faceting it would put a 48-gon in the one place a reader is entitled
 * to read a true parallel. A ring whose offset crosses itself is `E_ROOF_SELF_INTERSECT`:
 * a 900 mm overhang on a 600 mm-wide light well eats the well, and the honest answer is
 * that the shape is not a simple polygon rather than a self-overlapping outline drawn
 * anyway. Both follow the `room polygon` precedent.
 *
 * ## Declared planes (data only)
 *
 * A trailing `ridge x|y` (gable) or `rise up|down|left|right` (mono-pitch), then
 * `pitch <deg> [eaves <mm>] [ceiling <mm> [slope <rise/run>] [flat <mm>]]`, records `RRoof.surfaces`: each plane's
 * rectangle, its corner heights, its datum (height and the line it is measured on) and that
 * datum's source. It draws nothing, joins no `describe()` height, and moves no byte of the outline;
 * two lint rules read it: against each opening's written head (`src/lint/rules/opening-head.ts`), and against
 * another roof on the same ring (`src/lint/rules/roof-conflict.ts`). Only an axis-aligned rectangle takes planes (`E_ROOF_PITCH`
 * otherwise, and for a pitch outside (0, 90)); `ceiling` needs the wall of the `overhang`
 * form (`E_ROOF_CEILING`). The clauses are read only on the roof's line and never before `=` or `(`.
 * Step meter: one step per roof that declares planes, charged before its work (a pass over the
 * outline's vertices, then at most five four-corner patches). A derived height over 100 m or under −100 m (terrain's
 * lower bound) is `E_HEIGHT_RANGE` at the `pitch` (a lining's own rise, at its `slope`); a clause's own refusal points at that clause; a ring stays in its corner order under a `place` frame.
 *
 * ## A flat roof's height
 *
 * `eaves <mm>` straight after either outline, with no pitch (card RM9.464, RM-D416), is the height of the level roof's
 * top: `RRoof.eaves`, and no `surfaces`, so a reader that asks for planes finds none. It draws nothing and joins no
 * measurement; `diffPlans` and the 3D preview read it.
 *
 * ## Wall dormers
 *
 * `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]` after a `ridge`'s values, any number of them:
 * `RRoof.dormers` (`src/elements/roof-dormers.ts`, `E_ROOF_DORMER`). They draw nothing, and `surfaces` stays as declared.
 *
 * ## Faces by edge
 *
 * `roof … edges eave|verge|wall… pitch <deg> [eaves <mm>]` names each outline edge, one word
 * per polygon point or wall segment: an `eave` carries a face rising inward at `pitch` from `eaves`, a `verge` (gable or
 * open side) and a `wall` (where the roof meets a wall) carry none. The faces are `RRoof.surfaces` of kind
 * `roof` (`src/elements/roof-edges.ts`: hips only; a valley, an eave behind another's line or a face in
 * pieces is `E_ROOF_EDGES`). Unlike the rectangle's planes these draw: every segment two faces share
 * (`RRoof.hips`) is dashed and thin like the outline (design H1), outline geometry that depends on no
 * pitch and no height. A roof without `edges` draws byte for byte as before.
 */

import {
  listedRing,
  openExterior,
  suggestedRing,
  shortWallId,
  transformRing,
  halfWidths,
  type RoofSupport,
} from "../roof-ring.js";
import { noteIdUse, pendRefSpan } from "../id-spans.js";
import { wallPhraseOf } from "../wall-phrase.js";
import { wallClauseAt } from "../attach.js";
import { isClause } from "../clause-order.js";
import type { ExprPoint, Point, RoofDormer, RoofEdges, RoofNode, RoofSide, RoofSlope } from "../ast.js";
import type { Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { noteDimension } from "../ir/silent-accepts.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { RenderSizes, SceneNode } from "../scene.js";
import { weightWidth } from "../scene.js";
import type { Theme } from "../theme.js";
import type { RRoof, RRoofSurface, RWall } from "../ir.js";
import { MAX_HEIGHT, heightRangeDiagnostic, isDrawableHeight } from "../datum.js";
import { chargeSteps, MAX_EVAL_STEPS, tryChargeAdvice, withStepMeter, type Expr } from "../expr.js";
import { axisRectangle } from "../geometry/roof-plane.js";
import { hasClosingSegment, wallHasArc } from "../geometry.js";
import {
  clipHalfPlane,
  cross3,
  effectiveVertices,
  polygonSelfIntersects,
  polygonSignedArea2,
} from "../geometry/polygon.js";
import { atDblDig, fmtMessage, MODEL_RANGE_MM } from "../num-format.js";
import { dashedPattern } from "./glyph-lib.js";
import { ROOF_CLAUSE_WORDS, ROOF_EDGE_WORDS, type RoofEdgeWord } from "../grammar/tokens.js";
import { resolveDormers, transformDormer } from "./roof-dormers.js";
import { canonicalHips, deriveEdgeFaces, ringTurns, wallCorners, type EdgeFace, type WallRuns } from "./roof-edges.js";
import { parseWallStatus } from "./wall.js";
import { maxOf, minOf, pushAll } from "../many.js";

/**
 * The CAD layer a roof projection lands on.
 *
 * Exported because `src/label-placement.ts` must skip it. Every other node on a drawn pass
 * is an obstacle a room name may not sit under, and that rule is right for furniture, door
 * leaves and dimension numbers — but a roof outline ENCLOSES the whole building, so its
 * bounding box buries every label in the plan and the relocation pass would shove all of
 * them at once. One name, read in both places, rather than a string typed twice.
 */
export const ROOF_LAYER = "A-ROOF";

/**
 * One dashed line of a roof: its outline, a hip, or the ridge `src/overlays/headroom.ts` draws. The fields
 * keep the order the outline's always had (the Scene is hashed as JSON).
 */
export const roofLine = (prim: SceneNode["prim"], theme: Theme, sizes: RenderSizes): SceneNode => ({
  layer: "annotations",
  layerName: ROOF_LAYER,
  prim,
  // The long-dash convention `glyph-lib.ts` documents: name the line type, which the
  // backends follow, AND hand the same pattern as a raw `dash`.
  lineType: "dashed",
  lineWeight: "thin",
  paint: {
    fill: "none",
    stroke: theme.annotationMuted,
    width: weightWidth("thin", sizes),
    dash: dashedPattern(sizes),
  },
});

/**
 * Two faces whose directions differ by less than this SINE are parallel. Scale-free by
 * construction — the test divides the cross product by both lengths — so a 60 mm jog and
 * a 60 m facade are judged by the same angle rather than by an absolute area.
 */
const PARALLEL_SIN = 1e-12;

/** One offset face: a point on the pushed-out line, and the ORIGINAL edge's direction. */
interface OffsetLine {
  p: Point;
  dx: number;
  dy: number;
}

/**
 * Where two offset faces meet — the mitred corner, in closed form.
 *
 * Solved as a 2×2 linear system by Cramer's rule (each line as `a·x + b·y = c`) rather
 * than parametrically. The two are algebraically identical, and the difference is
 * arithmetic: the parametric form computes a ratio and then multiplies it back out, so an
 * axis-aligned rectangle's corner comes out at −5700.000000000001 instead of −5700. Every
 * quantity here is a product of the inputs divided once, so a rectilinear plan — which is
 * most plans — gets its corners EXACT.
 *
 * Parallel lines (two collinear neighbours, or a ring that doubles back) have no
 * intersection, and the honest corner there is the offset of the shared vertex itself,
 * which is exactly `b.p`: `b`'s line was built starting from that vertex.
 *
 * Deliberately NOT `meetLines`: its exact rectilinear shortcut moves fmt2-rounded output for non-integer rings.
 */
function meet(a: OffsetLine, b: OffsetLine): Point {
  const la = Math.hypot(a.dx, a.dy);
  const lb = Math.hypot(b.dx, b.dy);
  const cross = a.dx * b.dy - a.dy * b.dx;
  if (la === 0 || lb === 0 || Math.abs(cross) / (la * lb) < PARALLEL_SIN) return { ...b.p };
  const a1 = a.dy;
  const b1 = -a.dx;
  const c1 = a.dy * a.p.x - a.dx * a.p.y;
  const a2 = b.dy;
  const b2 = -b.dx;
  const c2 = b.dy * b.p.x - b.dx * b.p.y;
  const det = a1 * b2 - a2 * b1;
  return { x: (c1 * b2 - c2 * b1) / det, y: (a1 * c2 - a2 * c1) / det };
}

/**
 * Push a closed ring out by `d` along each face's outward normal, re-cornering by mitre.
 *
 * Orientation comes from the SHOELACE SIGN, never from a bounding box or a "topmost
 * vertex" heuristic: `polygonSignedArea2 > 0` is clockwise on screen (+x right, +y down),
 * whose outward normal for an edge `a→b` is `(dy, −dx)`, and a counter-clockwise ring
 * takes the negation. That is the whole rule, and it is exact for a ring at any angle.
 *
 * Exported for `test/roof.test.ts`, which checks the derivation directly rather than
 * through a rendered SVG.
 */
export function offsetRingOutward(
  pts: readonly Point[],
  distance: number | ((i: number) => number),
  keepSegments = false,
): Point[] {
  const sign = polygonSignedArea2(pts) > 0 ? 1 : -1;
  const lines: OffsetLine[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue; // a repeated vertex contributes no face
    const nx = (sign * dy) / len;
    const ny = (-sign * dx) / len;
    const d = typeof distance === "number" ? distance : distance(i);
    lines.push({ p: { x: a.x + nx * d, y: a.y + ny * d }, dx, dy });
  }
  if (lines.length < 3) return lines.map((l) => ({ ...l.p }));
  const out: Point[] = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(meet(lines[(i - 1 + lines.length) % lines.length]!, lines[i]!));
  }
  if (keepSegments) return out;
  // Two faces that ran straight through each other still do after the offset, so the
  // point between them was never a corner.
  const merged = effectiveVertices(out);
  return merged.length >= 3 ? merged : out;
}

/** The single-wall arithmetic stays scalar. A listed edge owns its own offset. */
export function offsetSupport(w: RoofSupport, projection = 0, inside = false, keep = false): Point[] {
  const by = (t: number) => (inside ? -t / 2 : t / 2) + projection;
  if ("thickness" in w) return offsetRingOutward(w.points, by(w.thickness), keep);
  chargeSteps(3 * w.points.length);
  return offsetRingOutward(w.points, (i) => by(w.segments[i]!.thickness), keep);
}

function listHint(n: RoofNode, walls: readonly RWall[], overhang: number, verge: number): string {
  if (walls.length < 2 || !tryChargeAdvice(walls.length)) return "";
  let paths = 0;
  let missing = false;
  for (const w of walls) {
    if (!openExterior(w) || w.arcs) continue;
    if (!w._idAuthored) missing = true;
    if (++paths >= 2 && (missing || n.wall !== undefined)) break;
  }
  if (paths < 2) return "";

  // The nested meter pays for the walk, both polygon checks and the projection
  // out of the reservation. At most 30 trials per plan.
  let ids = "<id>,<id>,…";
  let first = "";
  if (n.wall === undefined && tryChargeAdvice(8192))
    withStepMeter(MAX_EVAL_STEPS - 8192, () => {
      // Trial only: a derived exterior is spellable (also under a place), unlike
      // exterior~2 or exterior#2. Stand-ins for unnamed statements must never be
      // printed. Ask for ids only if these paths really form a usable circuit.
      let unnamed = false;
      let trial = walls;
      if (missing) {
        chargeSteps(walls.length);
        trial = walls.map((w) => {
          if (w._idAuthored || !openExterior(w)) return w;
          if (!w._derived) unnamed = true;
          else if (w.id !== "exterior" && !w.id.endsWith(".exterior")) return w;
          return { ...w, _idAuthored: true };
        });
      }
      const w = suggestedRing(trial);
      if (!w) return;
      // A distinct verge also visits the vertices to move the two gable ends.
      chargeSteps((verge === overhang ? 1 : 7) * w.points.length + w.ids.length);
      const ring = project(w, n, overhang, verge);
      if (ring?.every((p) => Math.max(Math.abs(p.x), Math.abs(p.y)) <= MODEL_RANGE_MM)) {
        if (unnamed) first = "First add a unique `id=` after `wall` on each unnamed exterior wall and recompile. ";
        else ids = w.ids.join(",");
      }
    });
  return `. ${first}List open exterior walls in order with \`wall (${ids})\` instead`;
}

// A refused roof's empty ring survives the shallow copies for eaves and status.
// Keep the error in source order and pay for it immediately. Only its optional
// detail waits for later elements (e.g. voids) to resolve in the same group.
const roofAdvice = new WeakMap<Point[], () => void>();

const wallName = (w: RWall) => (w._derived ? wallPhraseOf(w) : `"${shortWallId(w.id)}"`);

/** Pick the wall ring the `overhang` sugar follows, or report why it cannot. */
function selectRing(n: RoofNode, ctx: ResolveCtx, overhang: number, verge: number): RWall | RRoof {
  const { id, walls } = ctx;
  const diag = (code: string, why: string, detail?: () => string, tail = ""): RRoof => {
    const ring: Point[] = [];
    const start = `Roof "${id}" ${why}`;
    // The built-in resolver returns the stamped report. A custom context
    // returning void still receives the complete refusal without the hint.
    const out: unknown = ctx.diag({ severity: "error", message: start + tail, code, span: n.span });
    if (detail && out && typeof out === "object" && "message" in out)
      roofAdvice.set(ring, () => {
        const extra = detail();
        if (extra) out.message = start + extra + tail;
      });
    return { kind: "roof", id, ring, span: n.span };
  };
  const list = () => listHint(n, walls, overhang, verge);
  if (n.wall !== undefined) {
    noteIdUse("wall", n.wall, n, "wall");
    const named = walls.find((w) => w.id === n.wall);
    if (named && named.status !== "demolish" && hasClosingSegment(named)) return named;
    const ref = `wall "${shortWallId(n.wall)}"`;
    if (!named) return diag("E_ROOF_WALL", `names ${ref}, which this plan does not declare`);
    const follows = `follows ${ref}, which is `;
    if (named.status === "demolish")
      return diag("E_ROOF_WALL", follows + "marked `status demolish`. Name a wall that stays.");
    const why = follows + "not a closed ring — an overhang is offset from a loop, so ";
    return named.closed
      ? diag("E_ROOF_WALL", why + "use at least three points")
      : diag("E_ROOF_WALL", why + "the wall needs `close` (or use `roof polygon …` to state the outline)", list);
  }
  // A courtyard ring `walls from rooms` derived is not a candidate: only the outer ring is
  // the building's eaves line (ADR 0028 §3).
  // A `status demolish` ring (B3a) is not one either: the eaves are those of the walls that stay.
  const rings = walls.filter((w) => hasClosingSegment(w) && w.category === "exterior" && w._derived?.ring !== "inner");
  const candidates = rings.filter((w) => w.status !== "demolish");
  const count = candidates.length;
  if (count === 1) return candidates[0]!;
  const how =
    walls.length > 1 || n.verge
      ? "Use `wall <id>` after `overhang` and any `verge` for a closed wall"
      : "Name the wall to offset (`roof overhang <mm> wall <id>`)";
  const tail = ", or state the outline with `roof polygon …`.";
  if (count) {
    // Retain only three references per refusal. Prepay the preview before building it.
    const [a, b, c] = candidates;
    const preview = () =>
      tryChargeAdvice(9) ? ` (e.g. ${wallName(a!)}, ${wallName(b!)}${c ? ", " + wallName(c) : ""})` : "";
    return diag("E_ROOF_AMBIGUOUS", `has ${count} closed \`exterior\` walls`, preview, `. ${how}${tail}`);
  }
  const why = `has no ring to follow — the plan declares no closed \`exterior\` wall${rings.length ? " that stays" : ""}`;
  return diag("E_ROOF_AMBIGUOUS", `${why}. ${how}`, list, tail);
}

/**
 * Declared planes or undefined after a diagnostic. An edge envelope supplies its faces, a gable or
 * mono-pitch its direction (sloped-ceilings conventions C1–C10).
 *
 * On an axis-aligned rectangle a gable's two support lines are the faces parallel to
 * its ridge, which runs where the two planes meet: midway between them unless a side has values of its own;
 * a mono-pitch rises from the face opposite its side.
 * On the `overhang` form those faces are the bearing walls' outer faces (the outline inset by the
 * overhang, or on its two gable ends by the `verge`) and the ceiling's are their inner faces (one wall thickness further in), so a longer
 * overhang moves no interior height; on `polygon` they are the outline's own edges, and a
 * `ceiling` is refused there, having no wall to stand on (an entrance canopy is exterior only).
 * The lining is parallel to the roof (vertical build-up) unless `slope` gives its own rise over run,
 * used exactly as written (C7: `slope 3/4` is 36.87° with no degree round-off), and then it must stay
 * under the roof plane; a `flat` collar splits it into slopes and a level patch at the meeting lines
 * `d = (flat − ceiling)/s` (C6). Every `z` is mm above this storey's finished floor (C1); the roof's
 * `s = tan(pitch)` (C7).
 */
function planesOf(
  n: RoofNode,
  id: string,
  ctx: ResolveCtx,
  ring: Point[],
  wall?: RoofSupport,
  overhang = 0,
  verge = overhang,
): Partial<RRoof> | undefined {
  const sl = (n.edges ?? n.slope)!;
  const diag = (code: string, why: string, span = n.span): undefined => {
    ctx.diag({ severity: "error", message: `Roof "${id}" ${why}`, code, span });
    return undefined;
  };
  const pitch = evaluateIn(ctx, sl.pitch);
  noteDimension(ctx, `Roof "${id}"`, "a roof's `pitch`", sl.pitch, pitch, n.span, true);
  const eaves = sl.eaves ? evaluateIn(ctx, sl.eaves) : ctx.storeyHeight;
  // A polygon with edges refuses the ceiling clause itself, without evaluating it.
  const heights = n.edges && !wall ? undefined : sl;
  const h0 = heights?.ceiling && evaluateIn(ctx, heights.ceiling);
  // Side by side: `[the side at the smaller coordinate, the other]`, the common value where a side has none.
  const sided = sl.sides && sidesOf(n, id, ctx, { pitch, eaves, ceiling: h0 }, !!wall);
  if (sl.sides && !sided) return undefined;
  const flat = heights?.flat && evaluateIn(ctx, heights.flat);
  const lin = heights?.slope && evaluateIn(ctx, heights.slope);
  const clauseSpan = { eaves: sl.eavesSpan, ceiling: sl.ceilingSpan, flat: sl.flatSpan };
  // One step per roof that declares planes, charged before its own pass over the outline.
  chargeSteps(1);
  let v = n.edges ? ring : effectiveVertices(ring);
  for (const [p, span] of sided?.pitch ?? [[pitch, n.edges?.pitchSpan] as const])
    if (!(p > 0 && p < 90))
      return diag("E_ROOF_PITCH", `has a \`pitch\` of ${fmtMessage(p)} degrees: it must lie between 0 and 90`, span);
  if (!n.edges && !axisRectangle(v))
    return diag("E_ROOF_PITCH", "declares planes on an outline that is not an axis-aligned rectangle");
  const common = [
    ["eaves", eaves],
    ["ceiling", h0],
    ["flat", flat],
  ] as const;
  for (const [w, x, span] of sided ? [...sided.heights, common[2]] : common) {
    if (x !== undefined && !isDrawableHeight(x)) {
      ctx.diag({ ...heightRangeDiagnostic(`Roof "${id}"`, w, x), span: span ?? clauseSpan[w] ?? n.span });
      return undefined;
    }
  }
  if (sl.ceiling && !wall)
    return diag(
      "E_ROOF_CEILING",
      "has a `ceiling` but no wall to measure it from: use `roof overhang`",
      sl.ceilingSpan,
    );
  let dir = n.slope?.dir;
  let faces: EdgeFace[] | undefined;
  let hips: RRoof["hips"];
  let words = n.edges?.words;
  let runs: WallRuns | undefined;
  if (n.edges && words) {
    const refuse = (why: string) => diag("E_ROOF_EDGES", why, n.edges!.span);
    const points = ring.length;
    if (words.length !== points)
      return refuse(
        `has ${words.length} edge word${words.length === 1 ? "" : "s"} for ${points} ${wall ? "wall segments" : "points"}: ` +
          (wall
            ? "give one per nonzero segment, counting the closing segment once"
            : "give one per point, edge i running from point i to the next (the last back to the first)"),
      );
    if (wall) {
      // The drawn ring keeps its segment indices. The envelope, support and lining
      // use exactly the same uninterrupted runs, chosen before any offset.
      const corners = wallCorners(wall.points, words);
      if ("refused" in corners) return refuse(corners.refused);
      runs = corners;
      const joined = corners.points.length !== wall.points.length;
      if (joined) {
        if ("segments" in wall) {
          chargeSteps(wall.points.length + corners.points.length);
          const selected = wall;
          const byPoint = new Map(selected.points.map((p, i) => [p, selected.segments[i]!]));
          wall = { ...selected, points: corners.points, segments: corners.points.map((p) => byPoint.get(p)!) };
        } else wall = { ...wall, points: corners.points };
        words = corners.words;
      }
      // One step a corner for each ring offset here, before it is made: the support ring's, and the outline's
      // again when points in the middle of a straight wall went (card RM9.322).
      chargeSteps((joined ? 2 : 1) * wall.points.length);
      if (joined) v = offsetSupport(wall, overhang, false, true);
    }
    const result = deriveEdgeFaces(
      v,
      words,
      wall && offsetSupport(wall, 0, false, true),
      runs,
      wall ? undefined : ringTurns(v),
    );
    if ("refused" in result) return refuse(result.refused);
    hips = result.hips;
    const ridge = result.faces.length === 2 && result.faces[0]!.ridge;
    if (wall && ridge && axisRectangle(wall.points)) {
      const e = result.faces[0]!.edge;
      dir = wall.points[e]!.y === wall.points[(e + 1) % 4]!.y ? "x" : "y";
    } else faces = result.faces;
  }
  // Rise over run, its float noise dropped (`atDblDig`): 45° is exactly 1, so a 45° plane's heights
  // stay whole millimetres.
  const rise = (deg: number) => atDblDig(Math.tan((deg * Math.PI) / 180));
  const s = rise(pitch);
  const gable = dir === "x" || dir === "y";
  // `a`: the axis the heights vary along; `sg`: +1 rising toward its larger coordinate.
  const ay = dir === "x" || dir === "up" || dir === "down";
  const sg = dir === "up" || dir === "left" ? -1 : 1;
  const xs = v.map((p) => p.x);
  const ys = v.map((p) => p.y);
  const R = [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
  // `d` past the outline's own projection, which a `verge` may make another one along the ridge.
  const inset = (d: number) => {
    const [dx, dy] =
      dir === "x" ? [verge + d, overhang + d] : dir === "y" ? [overhang + d, verge + d] : [overhang + d, overhang + d];
    return [R[0]! + dx, R[1]! + dy, R[2]! - dx, R[3]! - dy];
  };
  const at = (c: number, b: number): Point => (ay ? { x: b, y: c } : { x: c, y: b });
  const out: RRoofSurface[] = [];
  /** The patches over rectangle `P` (x0, y0, x1, y1) whose support faces are `B`'s, `z0` high there. */
  const sheet = (
    kind: RRoofSurface["kind"],
    P: number[],
    B: number[],
    zs: Pair,
    ks: Pair,
    sources: Sources,
    fl?: number,
  ) => {
    // Along the height axis: the patch `p0..p1` and the faces `f0..f1`; across it: `b0..b1`, `g0..g1`.
    const [i, j] = ay ? [1, 0] : [0, 1];
    const [p0, p1, f0, f1, b0, b1, g0, g1] = [P[i]!, P[i + 2]!, B[i]!, B[i + 2]!, P[j]!, P[j + 2]!, B[j]!, B[j + 2]!];
    const m = ridgeAt(f0, f1, zs, ks);
    // Two unlike halves share one height where they meet, not each its own rounding of it.
    const zm = zs[0] === zs[1] && ks[0] === ks[1] ? undefined : atDblDig(zs[0] + ks[0] * (m - f0));
    let [q0, q1] = [p0, p1];
    // Clockwise on the page from the top-left corner.
    const patch = (lo: number, hi: number, z: (c: number) => number, more: Partial<RRoofSurface>) => {
      const ring = ay
        ? [at(lo, b0), at(lo, b1), at(hi, b1), at(hi, b0)]
        : [at(lo, b0), at(hi, b0), at(hi, b1), at(lo, b1)];
      out.push({ kind, ring, z: ring.map((p) => z(ay ? p.y : p.x)), datum: { z: zs[0] }, source: sources[0], ...more });
    };
    const runs: [number, number, number, number][] = gable
      ? [
          [f0, 1, p0, m],
          [f1, -1, m, p1],
        ]
      : [[sg > 0 ? f0 : f1, sg, p0, p1]];
    for (let [f, d, lo, hi] of runs) {
      const i = gable && d < 0 ? 1 : 0;
      const [z0, k] = [zs[i], ks[i]];
      // A side whose lining starts at the collar has no slope: the collar runs on to its wall.
      if (z0 === fl) continue;
      const more: Partial<RRoofSurface> = { datum: { z: z0, line: [at(f, g0), at(f, g1)] }, source: sources[i] };
      if (fl === undefined && gable) more.ridge = [at(m, b0), at(m, b1)];
      let c = Number.NaN;
      if (fl !== undefined) {
        // Where this slope reaches the collar: it keeps the side toward its face, the collar the rest.
        c = f + (d * (fl - z0)) / k;
        if (d > 0) hi = q0 = c;
        else lo = q1 = c;
      }
      // The meeting edge is the collar's height exactly, on both halves of a gable: `z0 + k·d·(c − f)`
      // need not give `fl` back once `c` is rounded.
      patch(lo, hi, (x) => (x === c ? fl! : x === m && zm !== undefined ? zm : z0 + k * d * (x - f)), more);
    }
    if (fl !== undefined) patch(q0, q1, () => fl, { source: "flat", datum: { z: fl } });
  };
  const face = wall ? inset(0) : R;
  const source = sl.eaves ? (wall ? "wall-face" : "edge") : "storey";
  const own = wall ? "wall-face" : "edge";
  // Each side's height and rise over run at its support line, `[smaller coordinate, larger]`.
  const eave: Pair = sided ? [sided.lo.eaves, sided.hi.eaves] : [eaves, eaves];
  const ss: Pair = sided ? [rise(sided.lo.pitch), rise(sided.hi.pitch)] : [s, s];
  const [f0, f1] = ay ? [face[1]!, face[3]!] : [face[0]!, face[2]!];
  const repeated = (["eaves", "ceiling"] as const).filter(
    (w) => sided && sided.lo[w] === sided.hi[w] && sl.sides!.some((d) => d[w]),
  );
  const again: Partial<RRoof> = repeated.length > 0 ? { _again: repeated } : {};
  if (sided) {
    const m = ridgeAt(f0, f1, eave, ss);
    if (!(m > f0 && m < f1))
      return diag(
        "E_ROOF_SIDE",
        `has sides that would meet outside its ${wall ? "walls" : "outline"}, so one of them would cover nothing: bring their \`eaves\` closer or change a \`pitch\``,
        sl.sides![0]!.span,
      );
  }
  if (faces) {
    for (const f of faces)
      out.push({
        kind: "roof",
        ring: f.ring,
        z: f.d.map((d) => (d === overhang ? eaves : eaves + s * (d - overhang))),
        datum: { z: eaves, line: f.line },
        source,
        ...(f.ridge ? { ridge: f.ridge } : {}),
      });
  } else
    sheet(
      "roof",
      R,
      face,
      eave,
      ss,
      sided ? [sided.lo.own ? own : source, sided.hi.own ? own : source] : [source, source],
    );
  // A derived height points at the pitch it comes from: of a gable's two sides, the one whose plane holds it, and
  // at the ridge they share the steeper.
  const pitchOf = (z: number): Span | undefined => {
    if (!sided) return sl.pitchSpan;
    const [lo, hi] = [out[0]!.z.includes(z), out[1]!.z.includes(z)];
    return sided.pitch[lo && hi ? (ss[0] >= ss[1] ? 0 : 1) : lo ? 0 : 1]![1];
  };
  // A steep pitch over a wide span derives a peak no storey has; the lining stays below the roof.
  const top = maxOf(out.flatMap((p) => p.z));
  if (top > MAX_HEIGHT)
    return diag(
      "E_HEIGHT_RANGE",
      `rises to ${fmtMessage(top)} mm at this \`pitch\`: a height must be no more than ${MAX_HEIGHT} mm (100 m)`,
      pitchOf(top),
    );
  // The plane runs on past its support line to the outline's edge: a long overhang at a steep pitch
  // derives a depth no building has, and terrain's ground is bounded at the same −100 m.
  const bottom = minOf(out.flatMap((p) => p.z));
  if (bottom < -MAX_HEIGHT)
    return diag(
      "E_HEIGHT_RANGE",
      `descends to ${fmtMessage(bottom)} mm at this \`pitch\`: a height must be no less than ${-MAX_HEIGHT} mm (−100 m)`,
      pitchOf(bottom),
    );
  if (h0 !== undefined) {
    // Use the low eave of a mono-pitch, both eaves of a gable, or each rising edge.
    const support = wall!;
    const halves = halfWidths(support);
    const k0 = ay ? 1 : 0;
    const low = 2 * halves[k0],
      high = 2 * halves[k0 + 2]!;
    const t =
      "thickness" in support
        ? support.thickness
        : faces
          ? minOf(faces.map((f) => support.segments[f.edge]!.thickness))
          : gable
            ? Math.min(low, high)
            : sg > 0
              ? low
              : high;
    const I = "thickness" in support ? inset(t) : face.map((x, i) => x + (i < 2 ? 2 : -2) * halves[i]!);
    if (!faces && (I[0]! >= I[2]! || I[1]! >= I[3]!))
      return diag("E_ROOF_CEILING", "has no room between the inner wall faces", sl.ceilingSpan);
    let inside: EdgeFace[] | undefined;
    if (faces) {
      chargeSteps(wall!.points.length);
      const inner = offsetSupport(support, 0, true, true);
      if (
        polygonSelfIntersects(inner) ||
        inner.some((p, i) => {
          const q = inner[(i + 1) % inner.length]!,
            a = v[i]!,
            b = v[(i + 1) % v.length]!;
          return (q.x - p.x) * (b.x - a.x) + (q.y - p.y) * (b.y - a.y) <= 0;
        })
      )
        return diag("E_ROOF_EDGES", "has no simple inner wall ring for its lining", n.edges!.span);
      const r = deriveEdgeFaces(inner, words!, undefined, runs);
      if ("refused" in r) return diag("E_ROOF_EDGES", r.refused, n.edges!.span);
      inside = r.faces;
    }
    const run = inside ? maxOf(inside.flatMap((f) => f.d)) : (gable ? 0.5 : 1) * (ay ? I[3]! - I[1]! : I[2]! - I[0]!);
    // The lining's rise over run: its own `slope` (C7, exact as written), else the roof's.
    const k = lin ?? s;
    if (lin !== undefined && !(lin > 0 && Number.isFinite(lin)))
      return diag(
        "E_ROOF_CEILING",
        `has a \`slope\` of ${fmtMessage(lin)}: a lining's rise over run must be more than 0`,
        sl.slopeSpan,
      );
    if (sided) {
      const [i0, i1] = ay ? [I[1]!, I[3]!] : [I[0]!, I[2]!];
      const why = sidedLining(sided, sl, [i0, i1], [f0, f1], eave, ss, lin, flat);
      if (why) return diag(...why);
      sheet("ceiling", I, I, [sided.lo.ceiling!, sided.hi.ceiling!], lin ? [lin, lin] : ss, IN, flat);
      return { surfaces: out, ...again };
    }
    if (h0 > eaves + s * t)
      return diag("E_ROOF_CEILING", "has a `ceiling` above the roof plane at the wall's inner face", sl.ceilingSpan);
    if (flat !== undefined && !(flat >= h0 && flat < h0 + k * run))
      return diag(
        "E_ROOF_CEILING",
        "has a `flat` collar outside the lining: it must lie no lower than `ceiling` and below its peak",
        sl.flatSpan,
      );
    if (lin !== undefined) {
      // Its highest point: the collar's meeting line, else the end of its run (the ridge, or a mono-pitch's
      // high inner face). Both planes are straight from the kneewall to there and the roof keeps rising
      // past it, so a lining under the roof at both ends is under it everywhere.
      const top = flat ?? h0 + lin * run;
      if (!(top <= MAX_HEIGHT))
        return diag(
          "E_HEIGHT_RANGE",
          `has a lining that rises past ${MAX_HEIGHT} mm (100 m) at this \`slope\``,
          sl.slopeSpan,
        );
      const d = flat === undefined ? run : (flat - h0) / lin;
      // A lining so steep it reaches the collar within a millimetre of the kneewall has no slope to speak of
      // (a collar's rule only: without one, a run under 1 mm is the room's own width).
      if (flat !== undefined && d < 1)
        return diag(
          "E_ROOF_CEILING",
          "has a `slope` that reaches the `flat` collar less than 1 mm from the wall's inner face",
          sl.slopeSpan,
        );
      if (!inside && top > eaves + s * (t + d))
        return diag("E_ROOF_CEILING", "has a `slope` that lifts the lining above the roof plane", sl.slopeSpan);
    }
    if (inside) {
      const lining = liningPatches(inside, h0, k, flat);
      if (!lining) return diag("E_ROOF_EDGES", "has a degenerate lining face", n.edges!.span);
      // Each exterior plane and each lining patch (including the collar) is affine.
      // The roof is their lower envelope, so compare every patch vertex to every
      // support line. The longest run need not belong to the thinnest wall.
      if (lin !== undefined && k > s) {
        for (const patch of lining) {
          chargeSteps(patch.ring.length * faces!.length);
          for (const {
            line: [a, b],
          } of faces!) {
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            if (patch.ring.some((p, i) => patch.z[i]! > eaves + s * (Math.abs(cross3(a, b, p)) / length)))
              return diag("E_ROOF_CEILING", "has a \`slope\` that lifts the lining above the roof plane", sl.slopeSpan);
          }
        }
      }
      pushAll(out, lining);
    } else sheet("ceiling", I, I, [h0, h0], [k, k], IN, flat);
  }
  return n.edges ? { surfaces: out, edges: [...n.edges.words], hips } : { surfaces: out, ...again };
}

/** One value per side of a gable: the side at the smaller coordinate, then the other. */
type Pair = readonly [number, number];
type Sources = readonly [RRoofSurface["source"], RRoofSurface["source"]];
const IN: Sources = ["inner-face", "inner-face"];

/** Where a gable's two planes meet, `z` high at `f0` and `f1` and rising `k` per mm toward each other: midway when they are alike. */
const ridgeAt = (f0: number, f1: number, z: Pair, k: Pair): number =>
  z[0] === z[1] && k[0] === k[1] ? (f0 + f1) / 2 : atDblDig((z[1] - z[0] + k[0] * f0 + k[1] * f1) / (k[0] + k[1]));

/** A side of a gable with the common values filled in; `own`: its `eaves` is written, not the storey's height. */
interface SideValues {
  pitch: number;
  eaves: number;
  ceiling: number | undefined;
  own: boolean;
  ceilingSpan: Span | undefined;
}

interface Sided {
  lo: SideValues;
  hi: SideValues;
  /** Every value to check, with the clause it comes from. */
  pitch: [number, Span | undefined][];
  heights: ["eaves" | "ceiling", number | undefined, Span | undefined][];
}

/** The side words merged with the common values, or undefined after a diagnostic. Only merged values are checked. */
function sidesOf(
  n: RoofNode,
  id: string,
  ctx: ResolveCtx,
  common: { pitch: number; eaves: number; ceiling: number | undefined },
  walled: boolean,
): Sided | undefined {
  const sl = (n.edges ?? n.slope)!;
  const refuse = (code: string, why: string, span: Span): undefined => {
    ctx.diag({ severity: "error", message: `Roof "${id}" ${why}`, code, span });
    return undefined;
  };
  const dir = n.slope?.dir;
  const across = dir === "x" ? (["up", "down"] as const) : dir === "y" ? (["left", "right"] as const) : undefined;
  const by = new Map<string, RoofSide>();
  for (const d of sl.sides!) {
    if (!across)
      return refuse(
        "E_ROOF_SIDE",
        `gives \`${d.side}\` values of its own, which only a \`ridge\` roof has: \`${n.edges ? "edges" : "rise"}\` takes one pitch and one eaves height`,
        d.span,
      );
    if (!across.some((w) => w === d.side))
      return refuse(
        "E_ROOF_SIDE",
        `has no side \`${d.side}\`: with \`ridge ${dir}\` its sides are \`${across[0]}\` and \`${across[1]}\``,
        d.span,
      );
    if (by.has(d.side)) return refuse("E_ROOF_SIDE", `gives the side \`${d.side}\` twice`, d.span);
    by.set(d.side, d);
    if (d.ceiling && !(walled && sl.ceiling))
      return refuse(
        "E_ROOF_CEILING",
        walled
          ? `has a \`ceiling\` on its \`${d.side}\` side only: give the common one too, before the side words`
          : "has a `ceiling` but no wall to measure it from: use `roof overhang`",
        d.ceilingSpan!,
      );
  }
  const side = (w: string): SideValues => {
    const d = by.get(w);
    return {
      pitch: d?.pitch ? evaluateIn(ctx, d.pitch) : common.pitch,
      eaves: d?.eaves ? evaluateIn(ctx, d.eaves) : common.eaves,
      ceiling: d?.ceiling ? evaluateIn(ctx, d.ceiling) : common.ceiling,
      own: !!d?.eaves,
      ceilingSpan: d?.ceilingSpan ?? sl.ceilingSpan,
    };
  };
  const [lo, hi] = [side(across![0]), side(across![1])];
  const each = [
    [lo, by.get(across![0])],
    [hi, by.get(across![1])],
  ] as const;
  return {
    lo,
    hi,
    pitch: each.map(([v, d]) => [v.pitch, d?.pitchSpan ?? sl.pitchSpan]),
    heights: each.flatMap(([v, d]) => [
      ["eaves", v.eaves, d?.eavesSpan ?? sl.eavesSpan],
      ["ceiling", v.ceiling, v.ceilingSpan],
    ]),
  };
}

/** Float noise allowed where a lining touches the roof plane it is parallel to, mm. */
const TOUCH = 1e-6;

/**
 * Why a gable's two unlike linings cannot stand, or undefined: `[code, words, span]`. Each corner of the
 * lining is held under BOTH planes. The roof is the lower of two straight planes, so between two corners
 * that lie under it nothing can cross it.
 */
function sidedLining(
  sided: Sided,
  sl: RoofSlope | RoofEdges,
  inner: Pair,
  outer: Pair,
  eave: Pair,
  ss: Pair,
  lin: number | undefined,
  flat: number | undefined,
): [string, string, Span | undefined] | undefined {
  const sides = [sided.lo, sided.hi] as const;
  const h: Pair = [sides[0].ceiling!, sides[1].ceiling!];
  const k: Pair = lin === undefined ? ss : [lin, lin];
  const over = (c: number, z: number) =>
    z > Math.min(eave[0] + ss[0] * (c - outer[0]), eave[1] + ss[1] * (outer[1] - c)) + TOUCH;
  for (const i of [0, 1] as const) {
    if (flat !== undefined && h[i] > flat)
      return ["E_ROOF_CEILING", "has a `ceiling` above its `flat` collar on one side", sides[i].ceilingSpan];
    if (over(inner[i], h[i]))
      return ["E_ROOF_CEILING", "has a `ceiling` above the roof plane at the wall's inner face", sides[i].ceilingSpan];
  }
  const m = ridgeAt(inner[0], inner[1], h, k);
  const ends: [number, number][] = [];
  if (flat === undefined) {
    if (!(m > inner[0] && m < inner[1]))
      return [
        "E_ROOF_CEILING",
        "has linings that would meet outside the walls' inner faces: bring the two `ceiling` heights closer, or add a `flat`",
        (h[0] > h[1] ? sides[0] : sides[1]).ceilingSpan,
      ];
    ends.push([m, h[0] + k[0] * (m - inner[0])]);
  } else {
    const run = [(flat - h[0]) / k[0], (flat - h[1]) / k[1]] as const;
    if (!(inner[0] + run[0] < inner[1] - run[1]))
      return [
        "E_ROOF_CEILING",
        "has a `flat` collar outside the lining: it must lie no lower than `ceiling` and below its peak",
        sl.flatSpan,
      ];
    if (lin !== undefined && (run.some((d) => d > 0 && d < 1) || run[0] + run[1] === 0))
      return [
        "E_ROOF_CEILING",
        "has a `slope` that reaches the `flat` collar less than 1 mm from the wall's inner face",
        sl.slopeSpan,
      ];
    ends.push([inner[0] + run[0], flat], [inner[1] - run[1], flat]);
  }
  if (lin !== undefined && !(ends[0]![1] <= MAX_HEIGHT))
    return ["E_HEIGHT_RANGE", `has a lining that rises past ${MAX_HEIGHT} mm (100 m) at this \`slope\``, sl.slopeSpan];
  // Parallel linings that start under their planes stay under them; one with a `slope` of its own may not.
  if (lin !== undefined && ends.some(([c, z]) => over(c, z)))
    return ["E_ROOF_CEILING", "has a `slope` that lifts the lining above the roof plane", sl.slopeSpan];
  return undefined;
}

/** A notch bounded by verges can leave a concave face. Peel ears only until the rest is convex,
 * charging the candidate triangles and their point tests before each search. */
export function convexParts(points: readonly Point[]): Point[][] {
  const parts: Point[][] = [];
  let r = effectiveVertices(points);
  while (r.length > 3) {
    const n = r.length;
    chargeSteps(n);
    const turn = (i: number) => cross3(r[(i + n - 1) % n]!, r[i]!, r[(i + 1) % n]!);
    if (!r.some((_, i) => turn(i) < 0)) break;
    chargeSteps(n * n);
    const i = r.findIndex((p, i) => {
      const a = r[(i + n - 1) % n]!,
        b = r[(i + 1) % n]!;
      return (
        turn(i) > 0 &&
        !r.some(
          (q) => q !== a && q !== b && q !== p && cross3(a, p, q) >= 0 && cross3(p, b, q) >= 0 && cross3(b, a, q) >= 0,
        )
      );
    });
    if (i < 0) return [];
    parts.push([r[(i + n - 1) % n]!, r[i]!, r[(i + 1) % n]!]);
    r = effectiveVertices(r.filter((_, j) => j !== i));
  }
  return r.length >= 3 ? [...parts, r] : [];
}

/** Each inner face rises by the perpendicular run from its own kneewall. Cut both sides
 * of the collar on the same line and keep its exact height at the new vertices. */
function liningPatches(faces: EdgeFace[], h: number, k: number, flat?: number): RRoofSurface[] | undefined {
  const out: RRoofSurface[] = [];
  for (const f of faces) {
    chargeSteps(2 * f.ring.length);
    const z = new Map(f.ring.map((p, i) => [p, h + k * f.d[i]!]));
    const parts = convexParts(f.earStart ? [...f.ring.slice(f.earStart), ...f.ring.slice(0, f.earStart)] : f.ring);
    if (!parts.length) return undefined;
    for (const part of parts) {
      const add = (pts: Point[], level: boolean) => {
        const v = effectiveVertices(pts);
        if (v.length < 3) return;
        const ring = faceOrder(v).map((i) => v[i]!);
        out.push({
          kind: "ceiling",
          ring,
          z: ring.map((p) => (level ? flat! : (z.get(p) ?? flat!))),
          ...(level
            ? { source: "flat", datum: { z: flat! } }
            : {
                source: "inner-face",
                datum: { z: h, line: f.line },
                ...(flat === undefined && f.ridge ? { ridge: f.ridge } : {}),
              }),
        });
      };
      if (flat === undefined) add(part, false);
      else {
        add(
          clipHalfPlane(part, (p) => flat - z.get(p)!),
          false,
        );
        add(
          clipHalfPlane(part, (p) => z.get(p)! - flat),
          true,
        );
      }
    }
  }
  return out;
}

/** One edge word per point of the polygon or wall ring. */
function edgesOf(ctx: ParseCtx, node: RoofNode): RoofNode | undefined {
  if (!isClause(ctx, "edges")) return undefined;
  const start = ctx.next().start;
  const words: RoofEdgeWord[] = [];
  const edgeWords: readonly string[] = ROOF_EDGE_WORDS;
  while (ctx.peek().line === ctx.peek(-1).line && ctx.isType("ident") && edgeWords.includes(ctx.peek().value))
    words.push(ctx.next().value as RoofEdgeWord);
  const span = ctx.spanFrom(start);
  const t = ctx.peek();
  const onLine = t.line === ctx.peek(-1).line;
  if ((words.length === 0 && node.polygon) || !onLine || !ctx.isKeyword("pitch")) {
    const msg =
      words.length === 0
        ? "`edges` takes one word per outline point (`eave`, `verge` or `wall`), then `pitch <degrees>`, on the roof's line"
        : "after the edge words (`eave`, `verge`, `wall`) comes `pitch <degrees>`, on the roof's line";
    if (onLine && t.type === "ident" && ctx.failNear) ctx.failNear(msg, [...ROOF_EDGE_WORDS, "pitch"], t);
    ctx.fail(msg, t);
  }
  ctx.eatKeyword("pitch");
  const at = ctx.peek().start;
  const edges: RoofEdges = {
    words,
    span,
    pitch: ctx.parseExpr(),
    pitchSpan: ctx.spanFrom(at),
  };
  readHeights(ctx, edges);
  readSides(ctx, edges);
  readDormers(ctx, node);
  const other = ctx.peek();
  if (other.line === ctx.peek(-1).line && other.type === "ident" && (other.value === "ridge" || other.value === "rise"))
    ctx.fail(
      `\`edges\` already declares this roof's faces: write \`edges …\` or \`${other.value} …\`, not both`,
      other,
    );
  node.edges = edges;
  return node;
}

/** The clauses after either spelling, on its line: `ridge x|y` or `rise <side>`, then `pitch`, `eaves`, `ceiling`, `slope`, `flat`. */
function slopeOf(ctx: ParseCtx, node: RoofNode): RoofNode {
  const gable = isClause(ctx, "ridge");
  if (!gable && !isClause(ctx, "rise")) {
    if (ctx.peek().value === "dormer" && isClause(ctx, "dormer"))
      ctx.fail("a `dormer` stands on a gable's eave: write `ridge x|y pitch <degrees>` before it", ctx.peek());
    levelOf(ctx, node);
    return node;
  }
  ctx.next();
  const t = ctx.peek();
  const dir = ctx.eatIdent().value as RoofSlope["dir"];
  const sides = gable ? ["x", "y"] : ["up", "down", "left", "right"];
  if (sides.includes(dir) && t.line !== ctx.peek(-2).line)
    ctx.fail(
      `\`${gable ? "ridge" : "rise"}\` and its \`${dir}\` belong on the same line: \`${dir}\` starts the next, so write ` +
        `\`${gable ? "ridge" : "rise"} ${dir} pitch <degrees>\` on the roof's line`,
      t,
    );
  if (!sides.includes(dir))
    ctx.fail(
      gable
        ? "`ridge` takes `x` or `y`: the axis the ridge runs along"
        : "`rise` takes `up`, `down`, `left` or `right`",
      t,
    );
  if (ctx.peek().line !== t.line) ctx.fail("`pitch <degrees>` follows on the roof's line");
  strayVerge(ctx, node);
  ctx.eatKeyword("pitch");
  const at = ctx.peek().start;
  const slope: RoofSlope = {
    dir,
    pitch: ctx.parseExpr(),
    pitchSpan: ctx.spanFrom(at),
  };
  readHeights(ctx, slope);
  readSides(ctx, slope);
  readDormers(ctx, node);
  node.slope = slope;
  return node;
}

/**
 * `eaves <mm>` straight after the outline: a flat roof's height. Contextual lookahead, as for the side words, so a bad
 * tail's expected list stays as it was. A roof clause after it is named; `status` may follow.
 */
function levelOf(ctx: ParseCtx, node: RoofNode): void {
  if (ctx.peek().value !== "eaves" || !isClause(ctx, "eaves")) return;
  const start = ctx.next().start;
  node.eaves = ctx.parseExpr();
  node.eavesSpan = ctx.spanFrom(start);
  strayVerge(ctx, node);
  const t = ctx.peek();
  if (t.value === "wall" && t.line === ctx.peek(-1).line && wallClauseAt(ctx))
    ctx.fail(
      node.polygon
        ? "a `roof polygon` takes no `wall`: its points already say where it runs"
        : node.wall !== undefined || node.walls !== undefined
          ? "`wall <id>` is written once, before `eaves`"
          : "`wall <id>` stands before `eaves`: `roof overhang <mm> wall <id> eaves <mm>`",
      t,
    );
  if ((ROOF_CLAUSE_WORDS as readonly string[]).includes(t.value) && isClause(ctx, t.value))
    ctx.fail(
      "`eaves <mm>` with no pitch before it is a flat roof's height, and no other roof clause follows it: a pitch comes first (`rise up pitch 1 eaves <mm>`), and a level ceiling is the storey's `clear`",
      t,
    );
}

function readHeights(ctx: ParseCtx, slope: RoofSlope | RoofEdges): void {
  for (const w of ["eaves", "ceiling", "slope", "flat"] as const) {
    if (w !== "eaves" && w !== "ceiling" && !slope.ceiling) break;
    if (isClause(ctx, w)) {
      const start = ctx.next().start;
      slope[w] = ctx.parseExpr();
      slope[`${w}Span`] = ctx.spanFrom(start);
    }
  }
}

const SIDES: readonly string[] = ["up", "down", "left", "right"];

/**
 * `up|down|left|right [pitch …] [eaves …] [ceiling …]`, each side's own values after the common ones. A side the
 * roof does not have is read too, so that `resolve` can name it (`E_ROOF_SIDE`). Contextual lookahead, as for
 * `edges`: the expected list of an unrelated bad tail stays as it was.
 */
function readSides(ctx: ParseCtx, slope: RoofSlope | RoofEdges): void {
  while (SIDES.includes(ctx.peek().value) && isClause(ctx, ctx.peek().value)) {
    const t = ctx.next();
    const d: RoofSide = { side: t.value as RoofSide["side"], span: ctx.spanFrom(t.start) };
    for (const w of ["pitch", "eaves", "ceiling"] as const) {
      if (!isClause(ctx, w)) continue;
      const start = ctx.next().start;
      d[w] = ctx.parseExpr();
      d[`${w}Span`] = ctx.spanFrom(start);
    }
    if (!d.pitch && !d.eaves && !d.ceiling)
      ctx.fail(
        `\`${d.side}\` takes at least one of \`pitch\`, \`eaves\` and \`ceiling\`, on the roof's line`,
        ctx.peek(),
      );
    if (slope.sides) slope.sides.push(d);
    else slope.sides = [d];
  }
  const t = ctx.peek();
  if (slope.sides && ["pitch", "eaves", "ceiling", "slope", "flat"].includes(t.value) && isClause(ctx, t.value))
    ctx.fail(
      "a side takes `pitch`, `eaves` and `ceiling` once each, in that order; the common values, `slope` and `flat` among them, come before the side words",
      t,
    );
}

/**
 * `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`…, after the planes. `rise` and `edges` read it
 * too, so that `resolve` can say why they take none (`E_ROOF_DORMER`). Contextual lookahead, as for the side words.
 */
function readDormers(ctx: ParseCtx, node: RoofNode): void {
  const onLine = () => ctx.peek().line === ctx.peek(-1).line;
  while (ctx.peek().value === "dormer" && isClause(ctx, "dormer")) {
    const start = ctx.next().start;
    if (!onLine() || !SIDES.includes(ctx.peek().value))
      ctx.fail(
        "`dormer` takes the side its eave is on, `up`, `down`, `left` or `right`, on the roof's line",
        ctx.peek(),
      );
    const side = ctx.eatIdent().value as RoofDormer["side"];
    const span = ctx.spanFrom(start);
    const at = ctx.peek().start;
    const both = (): void => {
      if (!onLine() || isClause(ctx, "eaves") || isClause(ctx, "pitch"))
        ctx.fail(
          `\`dormer ${side}\` takes the two coordinates its sides stand at, then \`eaves <mm> pitch <degrees>\`; put a negative second one in brackets, \`-3000 (-1000)\``,
          ctx.peek(),
        );
    };
    both();
    const from = ctx.parseExpr();
    both();
    const to = ctx.parseExpr();
    const rangeSpan = ctx.spanFrom(at);
    const clause = (w: "eaves" | "pitch" | "ceiling"): [Expr, Span] | undefined => {
      if (!isClause(ctx, w)) return undefined;
      const s = ctx.next().start;
      const e = ctx.parseExpr();
      return [e, ctx.spanFrom(s)];
    };
    const eaves = clause("eaves");
    const pitch = eaves && clause("pitch");
    if (!pitch)
      ctx.fail(
        "a `dormer`'s two coordinates are followed by `eaves <mm>`, `pitch <degrees>` and, for its lining, `ceiling <mm>`, in that order, on the roof's line",
        ctx.peek(),
      );
    const ceiling = clause("ceiling");
    node.dormers ??= [];
    node.dormers.push({
      side,
      span,
      from,
      to,
      rangeSpan,
      eaves: eaves![0],
      eavesSpan: eaves![1],
      pitch: pitch![0],
      pitchSpan: pitch![1],
      ...(ceiling ? { ceiling: ceiling[0], ceilingSpan: ceiling[1] } : {}),
    });
  }
  const t = ctx.peek();
  if (
    node.dormers &&
    [...SIDES, "eaves", "pitch", "ceiling", "slope", "flat"].includes(t.value) &&
    isClause(ctx, t.value)
  )
    ctx.fail(
      "a `dormer` takes `eaves`, `pitch` and `ceiling` once each, in that order; the roof's own values and its side words come before the first `dormer`",
      t,
    );
}

/** The roof's `status existing|demolish|new`: its last clause, on its line. */
function statusOf(ctx: ParseCtx, node: RoofNode): RoofNode {
  strayVerge(ctx, node);
  if (!isClause(ctx, "status")) return node;
  node.status = parseWallStatus(ctx);
  strayVerge(ctx, node);
  return node;
}

/** Name the place of a `verge` written anywhere but after the overhang; there it began an unknown statement. */
function strayVerge(ctx: ParseCtx, node: RoofNode): void {
  if (ctx.peek().value !== "verge" || !isClause(ctx, "verge") || ctx.isStatementStart("verge")) return;
  ctx.fail(
    node.polygon
      ? "a `roof polygon` takes no `verge`: its points already say how far it runs. Only `roof overhang <mm> verge <mm> … ridge x|y` has one"
      : node.verge
        ? "`verge` is written once, right after `roof overhang <mm>`"
        : "`verge <mm>` stands right after `roof overhang <mm>`, before `wall` and `ridge`: `roof overhang <mm> verge <mm> … ridge x|y`",
    ctx.peek(),
  );
}

/** Check the same offset for a written selector and a proposed one. */
function project(wall: RoofSupport, n: RoofNode, overhang: number, verge: number): Point[] | null {
  const edges = n.edges !== undefined;
  if (edges) chargeSteps(wall.points.length);
  const multi = "segments" in wall;
  let ring = offsetSupport(wall, overhang, false, edges || multi);
  let collapsed = false;
  if (multi) {
    chargeSteps(2 * ring.length);
    collapsed = ring.some((p, i) => {
      const j = (i + 1) % ring.length,
        q = ring[j]!,
        a = wall.points[i]!,
        b = wall.points[j]!;
      return (q.x - p.x) * (b.x - a.x) + (q.y - p.y) * (b.y - a.y) <= 0;
    });
    if (!edges) ring = effectiveVertices(ring);
    collapsed ||= ring.length < 3;
  }
  if (verge !== overhang && axisRectangle(effectiveVertices(ring))) {
    // The two edges across the ridge move to the verge. The ring has its four corners alone: a point written in the
    // middle of a wall went with the offset.
    const c = n.slope?.dir === "x" ? "x" : "y";
    const ends = ring.map((p) => p[c]);
    const [lo, hi] = [minOf(ends), maxOf(ends)];
    const by = verge - overhang;
    ring = ring.map((p) => ({ ...p, [c]: p[c] + (p[c] === lo ? -by : p[c] === hi ? by : 0) }));
  }
  return collapsed || polygonSelfIntersects(ring) ? null : ring;
}

/** The roof statement's outline and planes (both spellings); `resolve` adds the `status`. */
function resolveRoof(n: RoofNode, ctx: ResolveCtx): RRoof {
  const id = ctx.id;

  if (n.polygon) {
    const ring = n.polygon.map((p) => ctx.snapPt(ctx.evalPt(p)));
    const effective = effectiveVertices(ring);
    if (effective.length < 3) {
      ctx.diag({
        severity: "error",
        message:
          `Roof "${id}" is a degenerate outline — ${effective.length} effective vertices after removing ` +
          `duplicate and collinear points (3 are needed)`,
        code: "E_ROOF_POLY_DEGENERATE",
        span: n.span,
      });
    } else if (polygonSelfIntersects(effective)) {
      ctx.diag({
        severity: "error",
        message: `Roof "${id}" has a self-intersecting outline — its edges cross, so it encloses no single area`,
        code: "E_ROOF_SELF_INTERSECT",
        span: n.span,
      });
    } else if (n.edges || n.slope)
      return withDormers(n, ctx, { kind: "roof", id, ring, span: n.span, ...planesOf(n, id, ctx, ring) });
    else return { kind: "roof", id, ring, span: n.span };
    return { kind: "roof", id, ring, span: n.span, ...(n.edges || n.slope ? { _refused: "outline" as const } : {}) };
  }

  // A failed wall lookup has already reported its own diagnostic.
  const diag = (code?: string, why?: string, span = n.span): RRoof => {
    if (code) ctx.diag({ severity: "error", message: `Roof "${id}" ${why}`, code, span });
    return { kind: "roof", id, ring: [], span: n.span };
  };

  // `overhang` is a number the AUTHOR writes, so it snaps to the grid like every other
  // authored length. The RING it produces is resolver-derived and is deliberately NOT
  // snapped — the same rule that keeps `flush` from fighting `grid`.
  const overhang = ctx.snap(evaluateIn(ctx, n.overhang!));
  if (overhang <= 0)
    return diag("E_ROOF_OVERHANG", `must have a positive \`overhang\` (got ${fmtMessage(overhang)} mm)`);
  let verge = overhang;
  if (n.verge) {
    verge = ctx.snap(evaluateIn(ctx, n.verge));
    const dir = n.slope?.dir;
    if (dir !== "x" && dir !== "y")
      return diag(
        "E_ROOF_SIDE",
        "has a `verge` and no `ridge`: only a `ridge x|y` gable has two gable ends to project past",
        n.vergeSpan,
      );
    if (verge <= 0)
      return diag("E_ROOF_OVERHANG", `must have a positive \`verge\` (got ${fmtMessage(verge)} mm)`, n.vergeSpan);
  }

  const wall = n.walls ? listedRing(n.walls, ctx) : selectRing(n, ctx, overhang, verge);
  if (!wall) return diag();
  if ("ring" in wall) return wall;
  const multi = "segments" in wall;
  if (!multi && wallHasArc(wall))
    return diag("E_ROOF_CURVED", `follows ${wallName(wall)} with an arc. Use \`roof polygon …\`.`);

  const ring = project(wall, n, overhang, verge);
  if (!ring)
    return diag(
      "E_ROOF_SELF_INTERSECT",
      `self-intersects at ${fmtMessage(overhang)} mm of overhang on ${multi ? "these walls" : wallName(wall)}. Reduce the overhang or use \`roof polygon …\`.`,
    );
  const r: RRoof = { kind: "roof", id, ring, ...(multi ? { _wallRing: wall } : { _follows: wall.id }), span: n.span };
  return n.edges || n.slope
    ? withDormers(n, ctx, { ...r, ...planesOf(n, id, ctx, ring, wall, overhang, verge) }, wall)
    : r;
}

/** `r` with the dormers its statement writes; as it is with none, or when its planes were refused. */
function withDormers(n: RoofNode, ctx: ResolveCtx, r: RRoof, wall?: RoofSupport): RRoof {
  if (!n.dormers || !r.surfaces) return r;
  const dormers = resolveDormers(n, r.id, ctx, r, wall);
  return dormers.length > 0 ? { ...r, dormers } : r;
}

export const roof: ElementDef = {
  kind: "roof",
  keyword: "roof",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): RoofNode {
    const kw = ctx.eatKeyword("roof");
    // The word after `roof` picks the spelling, exactly as it does after `room`. Neither
    // is optional and there is no third form, so anything else is a shape error.
    if (ctx.isKeyword("polygon")) {
      ctx.eatKeyword("polygon");
      const polygon: ExprPoint[] = [];
      while (ctx.isType("lparen")) polygon.push(ctx.parsePoint());
      if (polygon.length < 3) {
        ctx.fail("A `roof polygon` needs at least 3 points — `roof polygon (x,y) (x,y) (x,y) …`", ctx.peek());
      }
      const node: RoofNode = { kind: "roof", id: "", polygon, line: kw.line };
      return statusOf(ctx, edgesOf(ctx, node) ?? slopeOf(ctx, node));
    }
    ctx.eatKeyword("overhang");
    const overhang = ctx.parseExpr();
    const node: RoofNode = { kind: "roof", id: "", overhang, line: kw.line };
    // Contextual lookahead, as for `edges` below: a bad tail's expected list stays as it was.
    if (ctx.peek().value === "verge" && isClause(ctx, "verge")) {
      const start = ctx.next().start;
      node.verge = ctx.parseExpr();
      node.vergeSpan = ctx.spanFrom(start);
    }
    if (wallClauseAt(ctx)) {
      ctx.next();
      const list = ctx.peek().type === "lparen";
      if (list) ctx.next();
      const ref = ctx.eatIdent();
      if (list && ctx.peek().type === "comma") {
        const member = ({ value: id, start, end }: typeof ref) => ({ id, span: { start, end } });
        node.walls = [member(ref)];
        while (ctx.peek().type === "comma") {
          ctx.next();
          node.walls.push(member(ctx.eatIdent()));
        }
      } else {
        pendRefSpan("wall", ref);
        node.wall = ref.value;
      }
      if (list) ctx.eat("rparen");
      if ((list || ctx.peek(1).type === "lparen") && wallClauseAt(ctx))
        ctx.fail("Use `wall (a,b,…)` once.", ctx.peek());
    }
    // Contextual lookahead keeps the expected list of unrelated bad overhang tails stable.
    if (ctx.peek().value === "edges" && edgesOf(ctx, node)) return statusOf(ctx, node);
    return statusOf(ctx, slopeOf(ctx, node));
  },

  idPrefix: () => "roof",

  resolve(node, ctx: ResolveCtx): RRoof {
    const n = node as RoofNode;
    let r = resolveRoof(n, ctx);
    if (n.eaves) {
      const eaves = evaluateIn(ctx, n.eaves);
      if (isDrawableHeight(eaves)) r = { ...r, eaves };
      else ctx.diag({ ...heightRangeDiagnostic(`Roof "${r.id}"`, "eaves", eaves), span: n.eavesSpan ?? n.span });
    }
    // Its planes were written and refused, by an error of their own: a roof window there does not report them too.
    if ((n.edges || n.slope) && !r.surfaces) r = { _refused: r.ring.length > 0 ? "planes" : "outline", ...r };
    // `status` rides on every outcome, a refused outline's too: data, it draws nothing.
    return n.status !== undefined ? { ...r, status: n.status } : r;
  },

  settle(resolved) {
    const { ring } = resolved as RRoof;
    const advise = roofAdvice.get(ring);
    if (advise) {
      roofAdvice.delete(ring);
      advise();
    }
  },

  bounds(resolved): Point[] {
    return (resolved as RRoof).ring.map((p) => ({ ...p }));
  },

  /** The declared planes' heights: their coordinates lie inside the outline {@link bounds} lists. */
  measures: (r) =>
    [...((r as RRoof).surfaces ?? []), ...((r as RRoof).dormers ?? []).flatMap((d) => d.surfaces)].flatMap((s) => s.z),

  /** At most 1 primitive (the drawing budget, `MAX_DRAW_UNITS`) for its dashed outline, plus one per hip (`edges`). */
  drawCost: (r) => 1 + ((r as RRoof).hips?.length ?? 0),

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const r = resolved as RRoof;
    if (r.ring.length < 3) return [];
    const { theme, sizes } = ctx;
    const dashed = (prim: SceneNode["prim"]) => roofLine(prim, theme, sizes);
    return [
      dashed({ t: "polygon", pts: r.ring.map((p) => ({ ...p })) }),
      // The hips of `edges` (RM9.140, H1): outline geometry, the bisectors the author chose by writing
      // `edges`, which depend on no pitch and no height, so drawing them draws no height (RM-D188).
      ...(r.hips ?? []).map(([a, b]) => dashed({ t: "line", a: { ...a }, b: { ...b } })),
    ];
  },
  /** The frame's action on a roof (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): RRoof {
    // A roof's ring rides through vertex by vertex, like a polygon room's: a frame is an
    // exact integer isometry, so the turned/mirrored outline is the same outline. Its
    // OFFSET was already discharged in the instance's own frame, which is the point — an
    // overhang is measured off the wall face, and a face is a face after a rotation.
    //
    // A `roof` inside a `component` body is refused at parse (`E_ROOF_PLACEMENT`), so the
    // only way to reach this arm is a whole-FILE `import "x.arch" as w` + `place w()`,
    // where the roof was written as a plan statement in the imported module. That case is
    // carried correctly rather than refused a second time, deeper, where the diagnostic
    // would have nowhere useful to point.
    const el = resolved as RRoof;
    const { id } = t;
    const surface = (s: RRoofSurface): RRoofSurface => {
      const pts = (ps: Point[]) => ps.map((p) => t.point(p)) as [Point, Point];
      const datum = s.datum.line ? { ...s.datum, line: pts(s.datum.line) } : s.datum;
      const ring: Point[] = pts(s.ring);
      const xs = ring.map((p) => p.x);
      const ys = ring.map((p) => p.y);
      const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
      const rect = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) => ring.findIndex((p) => p.x === x && p.y === y));
      // A face of `edges` (any simple polygon) is put back the same way: clockwise on the page,
      // its least-y (then least-x) corner first, which is a rectangle's least-x, least-y corner.
      const order = ring.length === 4 && !rect.includes(-1) ? rect : faceOrder(ring);
      return {
        ...s,
        ring: order.map((i) => ring[i]!),
        z: order.map((i) => s.z[i]!),
        datum,
        ...(s.ridge ? { ridge: pts(s.ridge) } : {}),
      };
    };
    return {
      ...el,
      id,
      ring: el.ring.map((p) => t.point(p)),
      ...(el._wallRing ? { _wallRing: transformRing(el._wallRing, t) } : {}),
      ...(el._follows !== undefined ? { _follows: t.nsId(el._follows) } : {}),
      // The ring keeps its written order, so each `edges` word stays with its edge; the hips ride through
      // and are put back in their canonical order (a turn or a mirror reorders their ends).
      ...(el.hips ? { hips: canonicalHips(el.hips.map(([a, b]) => [t.point(a), t.point(b)] as [Point, Point])) } : {}),
      // Heights are invariant; every plan point rides through the frame. A turn moves the ring's
      // start and a mirror reverses its winding, so the ring is put back in its order (least x and y
      // first, then clockwise on the page), each corner taking its height with it.
      ...(el.surfaces ? { surfaces: el.surfaces.map(surface) } : {}),
      ...(el.dormers ? { dormers: el.dormers.map((d) => transformDormer(d, t.point, surface)) } : {}),
    };
  },
};

/** The indices of `ring` clockwise on the page (positive shoelace, y down), its least-y, then least-x, vertex first. */
export function faceOrder(ring: readonly Point[]): number[] {
  const idx = ring.map((_, i) => i);
  if (polygonSignedArea2(ring) < 0) idx.reverse();
  const first = idx.reduce((b, i, k) => {
    const [p, q] = [ring[i]!, ring[idx[b]!]!];
    return p.y < q.y || (p.y === q.y && p.x < q.x) ? k : b;
  }, 0);
  return [...idx.slice(first), ...idx.slice(0, first)];
}
