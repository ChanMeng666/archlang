/** `wall <category> thickness N { (x,y)… [close] }` — poché fill + crisp faces. */

import type { ArcDirWord, ExprPoint, Point, WallArcNode, WallNode, WallRelationNode, WallsPairRoom } from "../ast.js";
import { refusedArcs } from "../attach.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { recordWordSpan, wordSpanOf } from "../id-spans.js";
import { heightRangeDiagnostic, isDrawableHeight } from "../datum.js";
import { ARC_DIRS } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import { ownStatement } from "../fix-producers.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import { failExpected, failNear, idAfterKind, parseIdWithSpan } from "../clause-order.js";
import type { SceneNode } from "../scene.js";
import type { RWall } from "../ir.js";
import { segmentFaceExtremes, segmentsOfWall } from "../geometry.js";
import type { Arc } from "../geometry/arc.js";
import { arcExtremes, arcFromChord, jambsFit, minArcRadius, smallestSpanningRadius } from "../geometry/arc.js";
import { PointInterner, wallBand } from "../geometry/band.js";
import { DEFAULT_MATERIAL, hatchedWalls, hatchesUsed, isKnownMaterial, KNOWN_MATERIALS } from "../hatches.js";
import { lowerWallSet } from "../wall-lowering.js";
import { fmt3, MAX_ANGLE_DEG, outOfRangeDiagnostic } from "../num-format.js";
import { noteSquare, noteThickness } from "../ir/silent-accepts.js";
import { describeToken } from "../lexer.js";
import { exprSpan } from "../expr.js";
import { resolveWallRelation } from "../wall-relation.js";
import { holdsSoil, soilBandNodes, soilBands } from "./wall-soil-band.js";
import {
  enumList,
  RETAINING_SIDES,
  type RetainingSide,
  TOKEN_TEXT,
  WALL_STATUSES,
  type WallStatus,
  LOAD_BEARING,
} from "../grammar/tokens.js";
import { pushAll } from "../many.js";

export const wall: ElementDef = {
  kind: "wall",
  keyword: "wall",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): WallNode {
    const kw = ctx.eatKeyword("wall");
    const lead = parseIdWithSpan(ctx);
    const category = ctx.eatIdent().value;
    // An `id=` may follow the category too (`wall exterior id=w1 …`).
    const id = idAfterKind(ctx, "wall", lead.id, lead.idSpan);
    ctx.eatKeyword("thickness");
    const thicknessStart = ctx.peek().start;
    const thickness = ctx.parseExpr();
    const thicknessSpan = ctx.spanFrom(thicknessStart);
    // `load_bearing` (RM9.63): a bare annotation word, once, between the head clauses.
    const mark = loadBearingReader(ctx);
    mark.read();
    let material: string | undefined;
    let materialScale: ReturnType<ParseCtx["parseExpr"]> | undefined;
    let materialAngle: ReturnType<ParseCtx["parseExpr"]> | undefined;
    if (ctx.isKeyword("material")) {
      ctx.next();
      material = ctx.eatIdent().value;
      // Optional, in either order: `scale <n>` (tile size) and `angle <n>` (degrees).
      for (let i = 0; i < 2; i++) {
        if (ctx.isKeyword("scale")) {
          ctx.next();
          materialScale = ctx.parseExpr();
        } else if (ctx.isKeyword("angle")) {
          ctx.next();
          materialAngle = ctx.parseExpr();
        } else break;
      }
    }
    // A wall without a height clause inherits its storey's height.
    mark.read();
    let height: ReturnType<ParseCtx["parseExpr"]> | undefined;
    let heightSpan: Span | undefined;
    if (ctx.isKeyword("height")) {
      const hk = ctx.next();
      height = ctx.parseExpr();
      heightSpan = { start: hk.start, end: ctx.peek(-1).end };
    }
    mark.read();
    // Only these two annotations can trade places. The earlier material and
    // height clauses keep their order, and the body cannot begin with either word.
    let status: WallStatus | undefined;
    let retaining: ReturnType<typeof parseRetaining>;
    let statusSpan: Span | undefined;
    let retainingSpan: Span | undefined;
    while (ctx.isKeyword("status") || ctx.isKeyword("retaining")) {
      const { start } = ctx.peek();
      if (ctx.isKeyword("status")) {
        const value = parseWallStatus(ctx);
        const span = ctx.spanFrom(start);
        if (statusSpan) duplicateWallClause(ctx, "status", span, statusSpan);
        else {
          status = value;
          statusSpan = span;
        }
      } else {
        const value = parseRetaining(ctx);
        const span = ctx.spanFrom(start);
        if (retainingSpan) duplicateWallClause(ctx, "retaining", span, retainingSpan);
        else {
          retaining = value;
          retainingSpan = span;
        }
      }
      mark.read();
    }
    const loadBearing = mark.written();
    let face: WallNode["face"];
    const invalidFace = (): never => {
      const message =
        "Write `face left` or `face right` once, just before two points on one horizontal or vertical run";
      return ctx.failCode ? ctx.failCode("E_WALL_FACE", message) : ctx.fail(message);
    };
    const word = ctx.peek();
    if (
      word.type === "ident" &&
      word.value === "face" &&
      ctx.peek(-1).line === word.line &&
      ctx.peek(1).line === word.line &&
      ctx.peek(1).type !== "equals" &&
      ctx.peek(1).type !== "lparen"
    ) {
      ctx.next();
      if (!ctx.isKeyword("left") && !ctx.isKeyword("right")) invalidFace();
      face = { side: ctx.next().value as RetainingSide, span: ctx.spanFrom(word.start) };
      if (!ctx.isType("lcurly")) invalidFace();
    }
    // The pairwise forms (ADR 0028 §4) stand where the point list would: the wall's points
    // are derived from the rooms at resolve.
    if (ctx.isKeyword("between") || ctx.isKeyword("around")) {
      // Their drawn direction comes from a rule the author never sees, so a side of it would be a
      // guess: refused, and the marker set on nothing.
      if (retaining) {
        ctx.diag({
          severity: "error",
          code: "E_RETAINING_SIDE",
          message: `\`retaining\` cannot mark a \`${ctx.peek().value}\` wall: its points come from the rooms, so the drawn direction its side is read against is not written in the source`,
          span: retaining.span,
        });
      }
      return {
        kind: "wall",
        id,
        category,
        thickness,
        thicknessSpan,
        material,
        materialScale,
        materialAngle,
        ...(height !== undefined ? { height } : {}),
        ...(heightSpan !== undefined ? { heightSpan } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(loadBearing ? { loadBearing } : {}),
        points: [],
        closed: false,
        relation: parseRelation(ctx),
        line: kw.line,
      };
    }
    misspeltLoadBearing(ctx);
    ctx.eat("lcurly");
    const points: ExprPoint[] = [];
    // Segment-indexed curve clauses: `arcs[k]` is the edge from points[k] to points[k+1].
    // Stays `undefined` for a wall with no `arc` at all, so an all-straight polyline
    // resolves through exactly the code it always did.
    const arcs: Array<WallArcNode | undefined> = [];
    let closed = false;
    while (!ctx.isType("rcurly") && !ctx.isType("eof")) {
      if (face && (points.length === 2 || !ctx.isType("lparen"))) invalidFace();
      if (ctx.isKeyword("close")) {
        ctx.next();
        closed = true;
        break;
      }
      // `arc (x,y) radius R [cw|ccw] [major]` — a CURVED edge from the previous vertex
      // to this one. The clause is written on the vertex it arrives at (there is no
      // previous vertex for the first one, so `arc` cannot lead the list).
      if (ctx.isKeyword("arc")) {
        const { to, arc } = readArcClause(ctx, points.length === 0);
        arcs[points.length - 1] = arc;
        points.push(to);
        continue;
      }
      if (ctx.isType("lparen")) {
        const start = ctx.peek().start;
        const point = ctx.parsePoint();
        recordWordSpan(point, ctx.spanFrom(start));
        points.push(point);
        continue;
      }
      failExpected(
        ctx,
        `Expected a point "(x,y)", "arc (x,y) radius R" or "close" in wall body but found ${describeToken(ctx.peek())}`,
        POLYLINE_BODY,
      );
    }
    if (face && points.length !== 2) invalidFace();
    ctx.eat("rcurly");
    if (points.length < 2) ctx.fail("A wall needs at least two points", kw);
    return {
      kind: "wall",
      id,
      category,
      thickness,
      thicknessSpan,
      material,
      materialScale,
      materialAngle,
      ...(height !== undefined ? { height } : {}),
      ...(heightSpan !== undefined ? { heightSpan } : {}),
      ...(status !== undefined ? { status } : {}),
      ...(loadBearing ? { loadBearing } : {}),
      ...(retaining !== undefined ? { retaining } : {}),
      ...(face ? { face } : {}),
      points,
      ...(arcs.some((a) => a !== undefined) ? { arcs } : {}),
      closed,
      line: kw.line,
    };
  },

  idPrefix: (node) => (node as WallNode).category || "wall",

  /** An `around` ring counts its vertex upper bound, 4 per listed room, toward the element
   *  budget at expansion (ADR 0028 §3, §4); every other wall counts as itself only. */
  expansionCharge(node) {
    const rel = (node as WallNode).relation;
    if (rel?.kind !== "around") return undefined;
    const n = rel.rooms.length;
    return { count: 4 * n, what: `\`wall … around\` over ${n} rooms may draw a ring of up to ${4 * n} vertices` };
  },

  resolve(node, ctx: ResolveCtx): RWall {
    const n = node as WallNode;
    const id = ctx.id;
    let points = n.points.map((p) => ctx.snapPt(ctx.evalPt(p)));
    n.points.forEach((p, i) => {
      noteSquare(ctx, `Wall "${id}"`, "a wall's point", p.x, points[i]!.x, n.span);
      noteSquare(ctx, `Wall "${id}"`, "a wall's point", p.y, points[i]!.y, n.span);
    });
    const tv = evaluateIn(ctx, n.thickness);
    const thickness = ctx.snap(tv) || tv;
    if (thickness <= 0) {
      ctx.diag({
        severity: "error",
        message: `Wall "${id}" must have a positive thickness`,
        code: "E_WALL_THICKNESS",
        span: n.span,
      });
    }
    noteSquare(ctx, `Wall "${id}"`, "a wall's thickness", n.thickness, tv, n.thicknessSpan ?? n.span);
    noteThickness(ctx, `Wall "${id}"`, tv, thickness, n.thicknessSpan ?? n.span);
    let material = DEFAULT_MATERIAL as string;
    if (n.material !== undefined) {
      if (isKnownMaterial(n.material)) material = n.material;
      else
        ctx.diag({
          severity: "warning",
          message: `Unknown wall material "${n.material}" (known: ${KNOWN_MATERIALS.join(", ")}); using the default hatch`,
          code: "W_UNKNOWN_MATERIAL",
          span: n.span,
        });
    }
    let hatchScale = n.materialScale !== undefined ? evaluateIn(ctx, n.materialScale) : 1;
    if (!(hatchScale > 0)) {
      if (n.materialScale !== undefined)
        ctx.diag({
          severity: "warning",
          message: `Wall "${id}" hatch scale must be positive; using 1`,
          code: "W_HATCH_SCALE",
          span: n.span,
        });
      hatchScale = 1;
    }
    // A positive scale is held by the TILE it draws, which depends on the whole drawing's
    // size, so that check runs after resolve (`checkDrawnSizes`, `src/ir/checks.ts`); this is where
    // it points when the scale was an expression with a span of its own.
    const hatchScaleSpan = n.materialScale ? exprSpan(n.materialScale) : undefined;
    let hatchAngle = n.materialAngle !== undefined ? evaluateIn(ctx, n.materialAngle) : 0;
    if (Math.abs(hatchAngle) > MAX_ANGLE_DEG) {
      ctx.diag(
        outOfRangeDiagnostic(
          `Wall "${id}" hatch \`angle\` ${fmt3(hatchAngle)} degrees is outside ±${fmt3(MAX_ANGLE_DEG)} (2^25, so its sine and cosine stay finite)`,
          (n.materialAngle && exprSpan(n.materialAngle)) ?? n.span,
        ),
      );
      hatchAngle = 0;
    }
    // The vertical datum: the authored clause, else the storey's height. NOT
    // grid-snapped — `grid` snaps plan coordinates so rooms line up with each other, and a
    // height shares no axis with them.
    const height = n.height !== undefined ? evaluateIn(ctx, n.height) : ctx.storeyHeight;
    if (n.height !== undefined && !isDrawableHeight(height)) {
      ctx.diag(
        heightRangeDiagnostic(`Wall "${id}"`, "height", height, n.heightSpan ?? n.span, ownStatement(ctx, [n.height])),
      );
    }
    // A pairwise form's points come from the rooms, once the thickness is known (a shared
    // run shorter than the wall is thick is refused). Refused, the wall has no points.
    const related = n.relation ? resolveWallRelation(n.relation, id, thickness, ctx) : undefined;
    if (n.relation) points = related?.points ?? [];
    const arcs = n.arcs ? resolveArcs(n, id, points, thickness, ctx) : undefined;
    return {
      kind: "wall",
      id,
      category: n.category,
      thickness,
      material,
      hatchScale,
      hatchAngle,
      height: isDrawableHeight(height) ? height : ctx.storeyHeight,
      // Whether that number is the wall's own or the storey's — read only by
      // `E_OPENING_ABOVE_WALL`, so it can name the clause the author actually has to edit.
      ...(n.height !== undefined && isDrawableHeight(height) ? { _heightAuthored: true } : {}),
      ...(hatchScaleSpan ? { _hatchScaleSpan: hatchScaleSpan } : {}),
      // Only when written, so an IR without the clause is the IR it always was.
      ...(n.status !== undefined ? { status: n.status } : {}),
      // An annotation (BW15.4): echoed by `describe()` and drawn as the soil band (BW15.5), read by nothing else.
      ...(n.retaining !== undefined ? { retaining: n.retaining.side } : {}),
      ...(n.loadBearing ? { loadBearing: true as const } : {}),
      points,
      ...(arcs ? { arcs } : {}),
      closed: related?.closed ?? n.closed,
      openings: [],
      span: n.span,
      ...(related ? { _relation: related.relation } : {}),
    };
  },

  /**
   * The page must contain what is actually DRAWN, which is the wall's band — its two
   * offset faces, its end caps and its MITRED corners — not a box per segment.
   *
   * The per-segment rule this replaces took `segmentRectangle`, which SQUARE-CAPS both
   * ends of every segment. At a corner those caps are phantom: the segment is mitred into
   * its neighbour there, not capped. Which way the extent moves therefore depends on the
   * angle, and it moves in BOTH directions:
   *
   *  - **Obtuse corner (θ > 90°): the extent SHRINKS.** A cap corner sits `√2 · h` from
   *    the vertex; the real mitre sits `h / sin(θ/2)`, which is less. `gallery-l` (a 45°
   *    facade) loses 61 mm each way and `hexagon-pavilion` (120° corners) 45 × 120 mm.
   *  - **Acute corner (θ < 90°): the extent GROWS**, up to the `MITER_LIMIT · h` at which
   *    `wallBand` bevels — so the outermost point of an acute facade used to fall outside
   *    the frame.
   *  - **Right angle: exactly equal** (both `√2 · h`), which is why no rectilinear plan's
   *    extent moves, and why only those two shipped examples are affected.
   *
   * On a plan with no `paper` that changes `refDim`, and so every derived line weight and
   * font size — a real behaviour change, small and in the honest direction.
   *
   * A curve contributes the closed-form extremes of its offset arcs, never the
   * tessellation: the page must contain the BULGE, which the chord does not reach.
   */
  bounds(resolved): Point[] {
    const w = resolved as RWall;
    const loops = wallBand(w, new PointInterner());
    // A wall of non-positive thickness, or with no non-degenerate segment, has no band.
    // It still occupies its centreline, so fall back rather than contributing nothing.
    const pts: Point[] =
      loops.length === 0 ? segmentsOfWall(w).flatMap((s) => segmentFaceExtremes(s, s.thickness)) : [];
    for (const loop of loops) {
      for (const e of loop) {
        if (e.t === "line") pts.push(e.a, e.b);
        else pushAll(pts, arcExtremes(e.arc));
      }
    }
    // A `retaining` wall's soil band (BW15.5), out to 1.5 thicknesses off the centreline.
    for (const b of soilBands(w)) pushAll(pts, b.extent);
    return pts;
  },

  /** Check the outer radius even when a short arc keeps every point near the origin.
   *  A retaining wall's soil already reaches farther, measured from the same centreline. */
  measures(resolved): number[] {
    const w = resolved as RWall;
    const out = [w.thickness];
    const soil = holdsSoil(w);
    const reach = (soil ? 1.5 : 0.5) * Math.max(0, w.thickness);
    if (soil) out.push(w.thickness + reach);
    for (const a of w.arcs ?? []) if (a) out.push(a.r + reach);
    return out;
  },

  /**
   * One wall, drawn through the same joinery every wall set goes through.
   *
   * `scene-build.ts` lowers the plan's whole wall list in ONE call, so this is not on the
   * compile path at all — nothing in `src/` reaches it. It exists because the registry is
   * a public seam: a plugin or a test holding this `ElementDef` must get the drawing the
   * compiler would make, not the retired per-segment one. Delegating is what keeps those
   * two answers the same.
   *
   * What it retires: per-segment poché rectangles plus two untrimmed face lines per
   * segment. Those drew a face straight through the wall's own corners, and through any
   * neighbouring wall's solid, and subtracted no opening. See ADR 0018.
   */
  /** At most 2 primitives (the drawing budget, `MAX_DRAW_UNITS`): a wall shares the plan's one poche pass, so at most its material's fill and the face line;
   *  a `retaining` wall adds each soil band it draws, two and a unit per point of its fill ring (BW15.5),
   *  a demolished one none; a `load_bearing` wall adds its core band's two nodes (RM9.63, `coreBandNodes`). */
  drawCost: (resolved) =>
    2 +
    soilBands(resolved as RWall).reduce((n, b) => n + 2 + b.ring.length, 0) +
    ((resolved as RWall).loadBearing ? 2 : 0),

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const w = resolved as RWall;
    return [...lowerWallSet([w], hatchesUsed(hatchedWalls([w])), ctx), ...soilBandNodes(w, ctx)];
  },
  /** The frame's action on a wall (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): RWall {
    const el = resolved as RWall;
    const { id } = t;
    const w: RWall = {
      ...el,
      id,
      points: el.points.map((p) => t.point(p)),
      // A frame moves the opening's POINT and nothing else: its width is along the wall
      // and a frame is an isometry, and its vertical facts (`kind`/`ownerId`/`sill`/
      // `head`) are heights — a rotation in PLAN cannot touch them, and a
      // reflection about a vertical axis cannot either. `...o` first, then the moved
      // point, so a field added to `Opening` later rides through by default rather than
      // being silently dropped the way these four would have been.
      openings: el.openings.map((o) => ({ ...o, at: t.point(o.at) })),
    };
    const refused = refusedArcs.get(el.points);
    if (refused) refusedArcs.set(w.points, refused);
    // A reflection reverses the drawn direction's sense, so the earth, on the same face of the same
    // wall, lies on the other side of it (BW15.4).
    if (el.retaining && t.reflected) w.retaining = el.retaining === "left" ? "right" : "left";
    // Curved edges ride along exactly (see `transformArc`): a placed component's
    // curved facade is the same curve, turned or mirrored, never a re-fitted one.
    if (el.arcs) w.arcs = el.arcs.map((arc) => (arc ? t.arc(arc) : undefined));
    // A pairwise wall's rooms are named as the plan names them (`west.a`).
    if (el._relation) {
      w._relation =
        "between" in el._relation
          ? { between: [t.nsId(el._relation.between[0]), t.nsId(el._relation.between[1])] }
          : { around: el._relation.around.map((r) => t.nsId(r)) };
    }
    return w;
  },
};

/** A shared radius edit may only be offered if every instance and storey that reports it
 * agrees. The capped report may be missing a refusal. Never modify a memoised diagnostic. */
export function reconcileArcFixes(ds: Diagnostic[]): void {
  const key = (d: Diagnostic) => `${d.file ?? ""}:${d.span?.start}`;
  let refused: Set<string> | undefined;
  for (const d of ds)
    if (d.code === "E_ARC_RADIUS" && !d.fixes) {
      refused ??= new Set();
      refused.add(key(d));
    }
  const capped = ds.some((d) => d.code === "E_DIAGNOSTIC_LIMIT");
  if (!refused && !capped) return;
  for (let i = 0; i < ds.length; i++) {
    const d = ds[i]!;
    if (d.code === "E_ARC_RADIUS" && d.fixes && (capped || refused?.has(key(d)))) {
      const { fixes: _removed, ...rest } = d;
      ds[i] = rest;
    }
  }
}

/**
 * Solve every `arc` clause into a concrete {@link Arc} (centre, radius, signed sweep),
 * at RESOLVE time so nothing downstream re-solves it and every consumer reads the same
 * curve. Segment-indexed, matching `WallSegment.index`.
 *
 * A radius smaller than half the chord describes no circle through the two endpoints:
 * that is `E_ARC_RADIUS`. Offer the minimum workable radius only after the openings
 * are known: a longer run can also move a percentage position onto the curve. The offending edge then stays STRAIGHT, so
 * the rest of the plan still draws and the author sees exactly one crisp error rather
 * than a cascade.
 */
function resolveArcs(
  n: WallNode,
  id: string,
  points: Point[],
  thickness: number,
  ctx: ResolveCtx,
): Array<Arc | undefined> | undefined {
  const out: Array<Arc | undefined> = [];
  let any = false;
  for (let k = 0; k < (n.arcs?.length ?? 0); k++) {
    const spec = n.arcs![k];
    if (!spec) continue;
    const a = points[k];
    const b = points[k + 1];
    if (!a || !b) continue;
    const rv = evaluateIn(ctx, spec.radius);
    const r = ctx.snap(rv) || rv;
    const arc = arcFromChord(a, b, r, spec.dir ?? "ccw", spec.major === true);
    if (!arc) {
      const { problem, hint, min, span } = arcRadiusAdvice(a, b, r, spec, ctx);
      const candidate = { r: min ? ctx.snap(Number(min)) || Number(min) : 0 };
      const guard = refusedArcs.get(points) ?? { r: Infinity, widest: 0 };
      guard.r = Math.min(guard.r, candidate.r);
      refusedArcs.set(points, guard);
      const from = n.points[k]!;
      const to = n.points[k + 1]!;
      const d: Diagnostic = {
        severity: "error",
        message: `Wall "${id}" has an arc edge ${problem}`,
        code: "E_ARC_RADIUS",
        span: spec.span ?? n.span,
        hints: [hint],
      };
      if (!ctx.diagAfterHosting || !span || !min || !ownStatement(ctx, [spec.radius, from.x, from.y, to.x, to.y]))
        ctx.diag(d);
      else {
        ctx.diagAfterHosting(d, () => {
          if (guard.widest !== 0 && !jambsFit(candidate, guard.widest, thickness, "parallel")) return undefined;
          return {
            code: "E_ARC_RADIUS",
            fixes: [
              {
                title: `use the minimum radius ${min}`,
                applicability: "machine-applicable",
                fixId: "arc-radius-min",
                edits: [{ span, newText: min }],
              },
            ],
          };
        });
      }
      continue;
    }
    out[k] = arc;
    any = true;
  }
  return any ? out : undefined;
}

/** The fix changes only the radius expression. Check the printed, re-snapped value
 *  against the original resolved chord, including endpoints finer than 0.001 mm. */
export function arcRadiusAdvice(a: Point, b: Point, r: number, spec: WallArcNode, ctx: ResolveCtx) {
  const half = minArcRadius(a, b);
  if (!(half > 0))
    return {
      problem: "with coincident endpoints",
      hint: "Move one endpoint so the endpoints stay distinct after grid snapping.",
    };
  const printed = (v: number): number => {
    const p = Number(fmt3(v));
    return ctx.snap(p) || p;
  };
  const min = fmt3(smallestSpanningRadius(a, b, Math.max(ctx.grid, 0.001), printed));
  return {
    problem:
      r > 0
        ? `of radius ${fmt3(r)} spanning a ${fmt3(half * 2)} mm chord — no circle of that radius passes through both endpoints (the minimum is ${min})`
        : "with a non-positive radius",
    hint: `The radius must be at least half the chord: ${min}.`,
    min,
    span: wordSpanOf(spec.radius),
  };
}

/**
 * One `arc (x,y) radius R [cw|ccw] [major]` clause, from its `arc` word: the vertex it arrives at
 * and the edge's node. Shared by a wall's body and a `room polygon` ring (card ARC2), so the two
 * read one grammar; `first` (no vertex before it to curve away from) is the parse error both raise.
 */
export function readArcClause(ctx: ParseCtx, first: boolean): { to: ExprPoint; arc: WallArcNode } {
  const arcKw = ctx.next();
  if (first) {
    ctx.fail("An `arc` edge needs a preceding point to curve away from", arcKw);
  }
  const start = ctx.peek().start;
  const to = ctx.parsePoint();
  recordWordSpan(to, ctx.spanFrom(start));
  ctx.eatKeyword("radius");
  const radiusStart = ctx.peek().start;
  const radius = ctx.parseExpr();
  recordWordSpan(radius, ctx.spanFrom(radiusStart));
  let dir: ArcDirWord | undefined;
  let major: boolean | undefined;
  // `cw|ccw` then `major`, each at most once, in the canonical order the
  // formatter re-emits.
  if (ARC_DIRS.some((d) => ctx.isKeyword(d))) dir = ctx.next().value as ArcDirWord;
  if (ctx.isKeyword("major")) {
    ctx.next();
    major = true;
  }
  return {
    to,
    arc: {
      radius,
      ...(dir ? { dir } : {}),
      ...(major ? { major } : {}),
      span: { start: arcKw.start, end: ctx.peek(-1).end },
    },
  };
}

/**
 * `status existing|demolish|new` when the next word is `status`, else undefined: shared by `wall`,
 * `walls from rooms`, `roof` and `roof_window`, whose statuses are one vocabulary ({@link WALL_STATUSES}).
 */
export function parseWallStatus(ctx: ParseCtx): WallStatus | undefined {
  if (!ctx.isKeyword("status")) return undefined;
  ctx.next();
  const t = ctx.peek();
  if (t.type !== "ident" || !(WALL_STATUSES as readonly string[]).includes(t.value)) {
    failNear(
      ctx,
      `Expected ${enumList(WALL_STATUSES)} after \`status\` but found ${describeToken(t)}`,
      WALL_STATUSES,
      t,
    );
  }
  return ctx.next().value as WallStatus;
}

/**
 * `retaining left|right` when the next word is `retaining` (BW15.4), else undefined. The side is
 * required: without one, or with another word, it is `E_RETAINING_SIDE`, reported and parsing goes
 * on with the marker unset. A wrong word is read only on the clause's own line, and never a word that
 * starts the wall's pairwise form, so nothing after the clause is swallowed.
 */
function parseRetaining(ctx: ParseCtx): { side: RetainingSide; span: Span } | undefined {
  if (!ctx.isKeyword("retaining")) return undefined;
  const kw = ctx.next();
  const t = ctx.peek();
  if (t.type === "ident" && (RETAINING_SIDES as readonly string[]).includes(t.value)) {
    ctx.next();
    return { side: t.value as RetainingSide, span: { start: kw.start, end: t.end } };
  }
  const wrong =
    t.type === "ident" && t.line === kw.line && !["between", "around", "status", LOAD_BEARING].includes(t.value)
      ? ctx.next()
      : undefined;
  ctx.diag({
    severity: "error",
    code: "E_RETAINING_SIDE",
    message: `\`retaining\` needs the side the earth is on: \`left\` or \`right\` of the wall's drawn direction${wrong ? `, not \`${wrong.value}\`` : ""}`,
    span: { start: kw.start, end: (wrong ?? kw).end },
  });
  return undefined;
}

function duplicateWallClause(ctx: ParseCtx, word: string, span: Span, first: Span): void {
  ctx.diag({
    severity: "error",
    code: "E_DUP_CLAUSE",
    message: `\`${word}\` is written twice on this wall`,
    span,
    relatedSpans: [{ span: first, message: "first written here" }],
    hints: ["delete one of the two"],
  });
}

/**
 * `load_bearing` (RM9.63) between a wall's head clauses: `read` takes the word wherever it
 * stands, and a second one is `E_DUP_CLAUSE`, reported and read past. The word was a parse error at
 * each of these places before (a wall's head ends at `{`, `between` or `around`), so no plan that
 * parsed reads differently. An annotation only: nothing is checked or inferred from it.
 */
function loadBearingReader(ctx: ParseCtx): { read(): void; written(): true | undefined } {
  let first: Span | undefined;
  return {
    read() {
      while (ctx.isKeyword(LOAD_BEARING)) {
        const t = ctx.next();
        const span = { start: t.start, end: t.end };
        if (!first) first = span;
        else duplicateWallClause(ctx, LOAD_BEARING, span, first);
      }
    },
    written: () => (first ? true : undefined),
  };
}

/**
 * Where a wall's body should start and a word stands instead. `load-bearing` and `load bearing`
 * (three tokens and two) are a parse error that names the one spelling; any other word is the
 * body's own error (`Expected lcurly …`, as before), now with a did-you-mean and its fix when the
 * word is a slip from `load_bearing` (`loadbearing`, `load_bearin`). A word that is no slip
 * (`shear`, `fire-rated`) gets neither: a wall takes no other tag.
 */
function misspeltLoadBearing(ctx: ParseCtx): void {
  const t = ctx.peek();
  if (t.type !== "ident") return;
  if (t.value.toLowerCase() === "load") {
    const dash = ctx.peek(1).type === "minus";
    const b = ctx.peek(dash ? 2 : 1);
    if (b.type === "ident" && b.value.toLowerCase() === "bearing") {
      ctx.failAt(`Write \`${LOAD_BEARING}\`, with an underscore`, { start: t.start, end: b.end });
    }
  }
  failExpected(ctx, `Expected lcurly but found ${describeToken(t)}`, [TOKEN_TEXT.lcurly], { t, near: [LOAD_BEARING] });
}

/** `between <A> and <B>` or `around [<A> <B> …]` (at least one room), from the keyword. */
function parseRelation(ctx: ParseCtx): WallRelationNode {
  const kw = ctx.next();
  const room = (): WallsPairRoom => {
    const t = ctx.eatIdent();
    return { id: t.value, span: { start: t.start, end: t.end } };
  };
  if (kw.value === "between") {
    const a = room();
    ctx.eatKeyword("and");
    const b = room();
    return { kind: "between", a, b, span: { start: kw.start, end: b.span.end } };
  }
  ctx.eat("lbracket");
  const rooms: WallsPairRoom[] = [];
  while (ctx.isType("ident")) rooms.push(room());
  if (rooms.length === 0) ctx.fail("`around` needs at least one room id inside `[ ]`");
  const close = ctx.eat("rbracket");
  return { kind: "around", rooms, span: { start: kw.start, end: close.end } };
}

/** What a `wall`'s or a `fence`'s `{ … }` body reads next (AF4): a point, an `arc`, `close`, or its `}`. */
export const POLYLINE_BODY = [TOKEN_TEXT.lparen, "arc", "close", TOKEN_TEXT.rcurly];
