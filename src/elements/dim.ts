/** `dim [faces|clear] (x,y)->(x,y) [offset N] [text "…"]` — dimension line with ticks + length,
 *  or `dim radius <wallId> [segment <n>]` / `dim diameter <roomId>` — a GB/T curve call-out
 *  whose geometry and text are DERIVED from the referenced element unless text is overridden.
 *  A written call-out shares an automatic one only on the same storey, in the same instance,
 *  with the same target, segment, ordered stations, text and text side, at zero offset.
 *  The step meter charges one step per resolved curve target and one per matching key
 *  plus the lengths of its target ID, instance path and text, before key construction.
 *  Fitting a `paper` sheet runs under the meter; the drawing passes make the same keys outside it. */

import type { DimNode, DimRef, ExprPoint, Point, SegmentSelect, SheetTextNode } from "../ast.js";
import { DIM_REFS } from "../ast.js";
import type { Expr } from "../expr.js";
import { chargeSteps, standingWalls } from "../expr.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { CadPart, SceneNode } from "../scene.js";
import { DIM_TICK } from "../scene.js";
import type { RDim, ResolvedElement, RRoom, RWall } from "../ir.js";
import { add, length, mul, normal, projectToWallFace, segmentsOfWall, sub, unit } from "../geometry.js";
import { type Arc, arcPointAt, diameterText, radiusText } from "../geometry/arc.js";
import { printDoc } from "../doc.js";
import { statementText } from "../statement-print.js";
import { reprint } from "./reprint.js";
import { fmt2 } from "../num-format.js";
import { type SheetText, sheetText } from "../sheet-text.js";
import { parseSegmentSelect, segmentSelectText } from "../segment-select.js";
import { DIM_TEXT_GAP, textWidth } from "../text-metrics.js";

/**
 * Does a dim's number ride the RIGHT normal of from→to? A negative offset draws the line
 * there. A ZERO offset has no side of its own, so it takes the frame's handedness
 * (`_mirror`): the mirror image of a call-out's number is on the other side.
 */
function pointsRight(dm: RDim): boolean {
  return dm.offset < 0 || (dm.offset === 0 && dm._mirror === true);
}

/**
 * How far PAST the far station the number must be pushed, along the dimension line's own
 * direction — `0` when it fits between the two stations and stays where it always was.
 *
 * A measurement can be smaller than the number that names it. A 100 mm partition lettered
 * at a 2.5 mm dimension font needs ~4.6 mm of paper for "100" and has 0.5 mm of wall to put
 * it in, so the digits are drawn straight through the poché they are measuring — legible
 * nowhere, and the reason `dims auto walls` looked broken on every plan that used it.
 * ISO 129-1 and GB/T 50001 both answer this the same way: **where the space between the
 * stations cannot hold the value, the value is written outside them**, beyond an extension
 * line, still aligned with its own dimension line.
 *
 * Three deliberate restrictions keep this from moving anything that was already right:
 *
 *  - **Zero-offset dims only.** A dim drawn ON the feature it measures — the canonical
 *    wall-thickness call-out — is the one whose number lands in fabric; it is also exactly
 *    the dim `W_DIM_INSIDE` and `W_DIM_OVERLAP` both decline to model (`hasDrawnBand`
 *    requires `offset !== 0`), so moving its text can never put the renderer and the lint
 *    rules into disagreement about what collides.
 *  - **Never a chain span.** A `dims auto` chain runs at a non-zero slot offset, so it is
 *    already excluded: the space outside one span's stations belongs to its NEIGHBOUR, and
 *    a crowded chain's remedy is the stagger (`staggerChain` in `scene-build.ts`) instead.
 *  - **Strictly too small.** The predicate is the same shape the stagger rule uses — the
 *    number's estimated width plus a clear {@link DIM_TEXT_GAP} at each end, against the
 *    measured length — read through the ONE shared {@link textWidth} estimate, so the two
 *    crowding decisions in the tree can never diverge. Strict `>`, so an exact fit stays
 *    put and every dimension that already had room emits byte-identical geometry.
 */
function outsideStations(dm: RDim, label: string, dimFont: number): number {
  if (dm.offset !== 0) return 0;
  const span = length(sub(dm.to, dm.from));
  // A zero-length dim has no direction to push along (a failed `dim radius` reference
  // collapses to one); it keeps the placement it always had.
  if (!(span > 0)) return 0;
  const w = textWidth(label, dimFont);
  const gap = DIM_TEXT_GAP * dimFont;
  if (!(w + 2 * gap > span)) return 0;
  // Centre of the number, measured from the station: a clear gap, then half the number.
  return gap + w / 2;
}

/** Re-emit a dim statement with its two endpoints SWAPPED — the machine-applicable
 *  fix for `W_DIM_INSIDE` (endpoint order is what chooses the offset side, so
 *  swapping flips the dimension line to the outside). Delegates to the one shared
 *  leaf-statement printer (`statement-print.ts`) rather than re-enumerating `dim`'s
 *  clauses a second time, so a rebuild can never silently drop one that `arch fmt`
 *  still prints. */
function emitSwapped(n: DimNode): string {
  const swapped = statementText({ ...n, from: n.to, to: n.from });
  // Every leaf kind except `wall`/`strip` prints flat text (no `group`/`line` — `dim`
  // has no point list to wrap), and `dim` is the one this call site actually uses, so
  // this never takes the `printDoc` branch; it exists only so the TYPE admits what is
  // already true at runtime, without an unsound cast.
  return typeof swapped === "string" ? swapped : printDoc(swapped, 80);
}

/**
 * Consume the optional `offset <expr>` clause and record the byte span it occupies —
 * the authored run, or the **zero-width** point where one can be inserted, which is
 * HERE (the grammar puts the optional trailing `text "…"` last). Shared by both parse
 * branches so the curve call-out records it identically. The span exists only so
 * {@link import("../fix-producers.js").dimBumpFix} can re-tier a colliding dimension
 * with correct original-source offsets; see {@link DimNode.offsetSpan}.
 */
function eatOffset(node: DimNode, ctx: ParseCtx): void {
  const offsetAt = ctx.peek(-1).end;
  if (ctx.isKeyword("offset")) {
    const offKw = ctx.next();
    node.offset = ctx.parseExpr();
    node.offsetSpan = { start: offKw.start, end: ctx.peek(-1).end };
  } else {
    node.offsetSpan = { start: offsetAt, end: offsetAt };
  }
}

/**
 * The NUMBER a dimension draws: its value, where it sits, its size and its turn — the text
 * primitive {@link dim}'s `render` emits, factored out so a reader of the drawing that does not
 * build a Scene node by node (the annotation-collision lint, `src/lint/rules/annotations.ts`)
 * places it with this very arithmetic rather than a copy of it. `fmt` is the render context's
 * number formatter (`fmtMm` in `toScene`).
 */
export function dimTextPrim(
  dm: RDim,
  sizes: RenderCtx["sizes"],
  fmt: RenderCtx["fmt"],
): Extract<SceneNode["prim"], { t: "text" }> {
  const dir = unit(sub(dm.to, dm.from));
  const n = normal(dir);
  const off = mul(n, dm.offset);
  const p1 = add(dm.from, off);
  const p2 = add(dm.to, off);
  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  let angle = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  if (angle > 90) angle -= 180;
  if (angle < -90) angle += 180;
  // No explicit text → the measured length |to−from|, formatted once via the
  // shared mm formatter so SVG and DXF show the same value (T3.6).
  const label = dm.text ?? fmt(length(sub(dm.to, dm.from)));
  // The number rides `dimFont * 0.7` off its own line, on the side the offset points
  // (away from the building, for an auto chain, whose offsets are never negative).
  // `stagger` flips it to the other side — the GB/T remedy for a chain of narrow spans,
  // decided per span in `scene-build.ts` and never set on a hand-written `dim`. `W_DIM_OVERLAP`
  // models the same side (`Band.m` in `lint/rules/dims.ts`). Flipping INWARD (rather than out to a second row)
  // is what keeps the annotation band exactly as deep as `DIM_BAND_FONTS` reserves.
  //
  // …unless the number cannot fit BETWEEN the stations at all, in which case it goes
  // past them ({@link outsideStations}) — the ISO 129-1 / GB/T 50001 remedy for a
  // measurement too small to letter, and the one that keeps a wall-thickness call-out
  // out of its own poché.
  // Pushed out, the number sits ON the dimension line's own extension rather than
  // standing off it: past the station nothing is drawn, so there is no line to clear, and
  // aligning it with the line is what makes `|↔| 100` read as one call-out. WHICH station
  // is `calloutFrom`'s job — chosen by the caller, never by swapping the endpoints, whose
  // order also decides the text's reading direction (a vertical number reads bottom-to-top
  // in one order and top-to-bottom in the other).
  const push = outsideStations(dm, label, sizes.dimFont);
  // "The side the offset points" is `sign(offset) · n`: a NEGATIVE offset draws its line on
  // the right normal, and its number must ride outside that line too, never between the
  // line and what it measures.
  const side = pointsRight(dm) !== (dm.stagger === true) ? -1 : 1;
  const tp =
    push === 0
      ? add(mid, mul(n, side * sizes.dimFont * 0.7))
      : add(dm.calloutFrom ? p1 : p2, mul(dir, dm.calloutFrom ? -push : push));
  return {
    t: "text",
    at: tp,
    value: label,
    size: sizes.dimFont,
    anchor: "middle",
    baseline: "central",
    rotate: angle,
  };
}

/**
 * What the figure of a `dims auto` dimension says aloud (backlog A.1): a screen reader met a bare
 * `3400` with nothing saying it is a measurement, or in what. `figure` is the drawn text, which
 * `dims auto` always composes itself: a length through the millimetre formatter, a radius as
 * {@link radiusText} writes it (`R6000`) or a diameter as {@link diameterText} does (`φ12000`).
 * The model's unit is the millimetre (`units mm` is the only one the language takes). Any other
 * text is said as it is drawn.
 */
export function dimSpoken(figure: string): string {
  const mm = (n: string): string => `${n} millimetres`;
  if (figure.startsWith(radiusText(0, () => ""))) {
    const n = figure.slice(radiusText(0, () => "").length);
    if (isFigure(n)) return `Radius ${mm(n)}`;
  }
  if (figure.startsWith(diameterText(0, () => ""))) {
    const n = figure.slice(diameterText(0, () => "").length);
    if (isFigure(n)) return `Diameter ${mm(n)}`;
  }
  return isFigure(figure) ? `Dimension ${mm(figure)}` : `Dimension ${figure}`;
}

/** A plain decimal number as a sheet prints one: digits, with at most one decimal mark between
 *  them, a point or the comma a sheet's `decimal` setting writes (`4199,75`). */
function isFigure(s: string): boolean {
  let marks = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    if (ch === 46 || ch === 44) {
      if (i === 0 || i === s.length - 1) return false;
      marks++;
    } else if (ch < 48 || ch > 57) return false;
  }
  return s !== "" && marks <= 1;
}

/** One straight stroke of a dimension, from `a` to `b`. */
export interface DimStroke {
  a: Point;
  b: Point;
}

/**
 * The STROKES a dimension draws, in the order {@link dim}'s `render` emits them: its two witness
 * (extension) lines, none for a zero offset; the dimension line; and the tick at each end of it.
 * Factored out, as {@link dimTextPrim} is for the number, so the annotation-collision lint
 * (`src/lint/rules/annotations.ts`, card SR7.74) reads a `dims auto` chain's line where the
 * drawing puts it, with this very arithmetic rather than a copy of it.
 */
export function dimStrokes(
  dm: RDim,
  sizes: RenderCtx["sizes"],
): { witnesses: DimStroke[]; line: DimStroke; ticks: DimStroke[] } {
  const dir = unit(sub(dm.to, dm.from));
  const n = normal(dir);
  const off = mul(n, dm.offset);
  const p1 = add(dm.from, off);
  const p2 = add(dm.to, off);
  const tick = sizes.refDim * DIM_TICK;
  // A zero offset puts the dimension line ON the measured segment, so both witness lines would be
  // zero-length degenerate strokes — skipped (a wall-thickness call-out is the canonical
  // zero-offset dim and legitimately has no witness lines).
  //
  // A witness line must END on the dimension line and START on the wall. For a written `dim` those
  // are the same point, but a `dims auto` CHAIN measures along one straight baseline, so on a
  // stepped or angled facade its endpoint is a projection and the wall is elsewhere; the
  // synthesizer then supplies the true facade point in `witness` (`RDim.witness`) and only this
  // start moves.
  const witnesses: DimStroke[] =
    dm.offset !== 0
      ? [
          { a: dm.witness?.from ?? dm.from, b: p1 },
          { a: dm.witness?.to ?? dm.to, b: p2 },
        ]
      : [];
  const ticks = [p1, p2].map((p) => ({
    a: add(p, mul(unit({ x: dir.x + n.x, y: dir.y + n.y }), tick)),
    b: add(p, mul(unit({ x: dir.x + n.x, y: dir.y + n.y }), -tick)),
  }));
  return { witnesses, line: { a: p1, b: p2 }, ticks };
}

/**
 * The strokes of a `dims auto` CHAIN span that a label can be printed across: its dimension line
 * and the tick at each end of it, from {@link dimStrokes}; `null` for a zero-offset call-out (a
 * wall thickness, an `R`, a `φ`), whose line lies on the wall it measures or across the curve by
 * convention. Not the witness lines: each starts on the facade point it measures, so it crosses
 * whatever stands against the facade there by construction. The one source of what a chain's line
 * is for the label placer, which keeps an `outdoor` surface's label off it (card SR7.74b), and for
 * `W_ANNOTATION_OVERLAP`, which reports what is still printed across it (card SR7.74).
 */
export function chainStrokes(dm: RDim, sizes: RenderCtx["sizes"]): DimStroke[] | null {
  if (dm.offset === 0) return null;
  const s = dimStrokes(dm, sizes);
  return [s.line, ...s.ticks];
}

export const dim: ElementDef = {
  kind: "dim",
  keyword: "dim",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): DimNode {
    const kw = ctx.eatKeyword("dim");
    // Optional wall-face reference, before the points (`dim faces (…)->(…)`).
    let ref: DimRef | undefined;
    if (DIM_REFS.some((r) => ctx.isKeyword(r))) {
      ref = ctx.next().value as DimRef;
    }
    // `dim radius <wall> [segment <n>]` / `dim diameter <room>` — no written points; the
    // measured geometry comes from the referenced element at resolve.
    let node: DimNode;
    if (!ref && (ctx.isKeyword("radius") || ctx.isKeyword("diameter"))) {
      const whatTok = ctx.next();
      const what = whatTok.value as "radius" | "diameter";
      const target = ctx.eatIdent().value;
      let segment: Expr | undefined;
      let segmentSelect: SegmentSelect | undefined;
      if (what === "radius" && ctx.isKeyword("segment")) {
        ctx.next();
        segmentSelect = parseSegmentSelect(ctx);
        if (!segmentSelect) segment = ctx.parseExpr();
      }
      const zero: ExprPoint = { x: { t: "num", value: 0 }, y: { t: "num", value: 0 } };
      node = {
        kind: "dim",
        id: "",
        from: zero,
        to: zero,
        offset: { t: "num", value: 0 },
        curve: {
          what,
          ref: target,
          ...(segment ? { segment } : {}),
          ...(segmentSelect ? { segmentSelect } : {}),
          span: { start: whatTok.start, end: ctx.peek(-1).end },
        },
        line: kw.line,
      };
    } else {
      const from = ctx.parsePoint();
      ctx.eat("arrow");
      const to = ctx.parsePoint();
      node = { kind: "dim", id: "", from, to, offset: { t: "num", value: 300 }, line: kw.line };
      if (ref) node.ref = ref;
    }
    eatOffset(node, ctx);
    if (ctx.isKeyword("text")) {
      ctx.next();
      node.text = ctx.parseStringExpr();
    }
    return node;
  },

  idPrefix: () => "dim",

  resolve(node, ctx: ResolveCtx): RDim {
    const n = node as DimNode;
    // A dimension ANNOTATES coordinates rather than building geometry, so its
    // endpoints are measured verbatim — never grid-snapped. (Snapping them silently
    // mis-measured an off-grid span, and half a wall thickness is legitimately
    // off-grid: 150 for a 300 wall on a 100 grid. It also made the Plan JSON
    // round-trip lossy, since the emitted source is re-resolved with the same grid.)
    const from = ctx.evalPt(n.from);
    const to = ctx.evalPt(n.to);
    const measured = n.curve && measureCurve(n, ctx);
    const r: SheetDim = measured ?? mkDim(from, to, 0);
    if (n.ref) {
      const dir = unit(sub(to, from));
      // Each endpoint is pushed along the measurement axis, AWAY from the other one.
      const standing = standingWalls(ctx.walls);
      const pf = projectToWallFace(standing, from, mul(dir, -1), n.ref);
      const pt = projectToWallFace(standing, to, dir, n.ref);
      if (!pf || !pt) {
        const which = !pf && !pt ? "Both endpoints" : !pf ? "The start endpoint" : "The end endpoint";
        ctx.diag({
          severity: "warning",
          code: "W_DIM_NO_WALL",
          message: `${which} of this \`dim ${n.ref}\` has no wall across the measurement axis — the written point is measured as-is.`,
          hints: [
            "Put the endpoint on the centerline of the wall the measurement runs into, or drop the `" +
              n.ref +
              "` keyword.",
          ],
          ...(n.span ? { span: n.span } : {}),
        });
      }
      if (pf) r.from = pf.at;
      if (pt) r.to = pt.at;
    }
    r.id = ctx.id;
    // Fold negative zero and let explicit text override a curve's derived value.
    r.offset = evaluateIn(ctx, n.offset) + 0;
    if (n.text !== undefined) {
      r.text = ctx.evalStr(n.text);
      if (r._curve) r._curveTextOverride = true;
    }
    r.span = n.span;
    if (measured === null) return r;
    // Carried for the `W_DIM_INSIDE` lint fix (which sees the IR, not the AST):
    // the whole statement re-emitted with its endpoints swapped. A CURVE call-out has no
    // written endpoints to swap (they are derived), so it gets no fix text — the lint
    // warning, if it ever fires, stands on its own rather than offering an edit that
    // would replace `dim radius w1` with a pair of literal points.
    // Built for every dim, whether or not the warning fires, and as long as the statement's
    // source, so it goes through the shared reprint memo (backlog RR.24): the text varies only by
    // the parse node, so a looped dim, whose iterations share the node, prints it once per storey
    // instead of once per iteration.
    if (n.span && !n.curve) r._swapText = reprint(ctx, n, "swap", "swap", () => emitSwapped(n));
    // Carried for the `W_DIM_OVERLAP` lint fix: where to write a re-tiered `offset`.
    // Unlike the swap this is a sub-span edit, so a CURVE call-out gets it too — the
    // `offset` clause means the same thing on both forms.
    if (n.offsetSpan) r._offsetSpan = n.offsetSpan;
    // Carried for the `W_DIM_TEXT_MISMATCH` lint fix: where the written text literal is. Only a
    // single literal part qualifies — replacing an interpolated `"{L / 1000} m"` with the
    // number it evaluated to would silently cut the dimension loose from the plan's `let`s.
    if (n.text?.t === "str" && n.text.span && n.text.parts.every((p) => typeof p === "string")) {
      r._textSpan = n.text.span;
    }
    return r;
  },

  bounds(resolved) {
    const dm = resolved as RDim;
    return [dm.from, dm.to];
  },

  /** Its offset, which moves the drawn line off the measured points. */
  measures(resolved): number[] {
    return [(resolved as RDim).offset];
  },

  /** At most 6 primitives (the drawing budget, `MAX_DRAW_UNITS`): two witness lines, the dimension line, two ticks and the value. */
  drawCost: () => 6,

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const dm = resolved as RDim;
    const { theme, sizes, fmt } = ctx;
    const strokes = dimStrokes(dm, sizes);
    const thinPaint = { stroke: theme.dim, width: sizes.thin };
    const nodes: SceneNode[] = [];
    // Extension (witness) lines (lighter), then the dimension line and its two ticks.
    for (const w of strokes.witnesses)
      nodes.push({ layer: "dims", prim: { t: "line", ...w }, paint: { stroke: theme.dim, width: sizes.thin * 0.7 } });
    nodes.push({ layer: "dims", prim: { t: "line", ...strokes.line }, paint: thinPaint });
    for (const t of strokes.ticks) nodes.push({ layer: "dims", prim: { t: "line", ...t }, paint: thinPaint });
    nodes.push({ layer: "dims", prim: dimTextPrim(dm, sizes, fmt), paint: { fill: theme.dim } });
    return nodes;
  },
  /**
   * A rotated dimension, which measures along the line it stands on: a `dims auto` chain's witness
   * lines start on a stepped facade, and what it reports is the run along its baseline. A dimension
   * of nothing has no direction, so it stays flat.
   */
  cadPart(resolved): CadPart | undefined {
    const dm = resolved as RDim;
    const run = sub(dm.to, dm.from);
    if (!(length(run) > 0)) return undefined;
    const angle = (Math.atan2(-run.y, run.x) * 180) / Math.PI;
    return {
      t: "dimension",
      a: dm.witness?.from ?? dm.from,
      b: dm.witness?.to ?? dm.to,
      line: add(dm.to, mul(normal(unit(run)), dm.offset)),
      angle: angle < 0 ? angle + 360 : angle,
      ...(dm.text !== undefined ? { text: dm.text } : {}),
    };
  },
  /** The frame's action on a dimension (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): RDim {
    const el = resolved as RDim;
    const { id, reflected } = t;
    // `0 - offset`, never `-offset`: a reflected zero stays `0`, not `-0`. Its handedness
    // rides `_mirror` (XORed, so a nested reflection composes back to the identity).
    const out: RDim = {
      ...el,
      id,
      from: t.point(el.from),
      to: t.point(el.to),
      offset: reflected ? 0 - el.offset : el.offset,
    };
    if (el._curve) out._curve = { ...el._curve, target: t.nsId(el._curve.target) };
    if (reflected !== (el._mirror === true)) out._mirror = true;
    else delete out._mirror;
    return out;
  },
};

/**
 * Look up the geometry a `dim radius|diameter` measures, from the element it references.
 *
 * `radius <wallId>` takes an ARC edge of that wall (the only one, or the `segment <n>`
 * named) and returns a leader from the circle's centre out to the arc's midpoint —
 * exactly what the radius is — labelled `R<r>`. `diameter <roomId>` returns the
 * horizontal diameter of that circular room, labelled `φ<d>`.
 *
 * Every failure is a catalogued `E_DIM_CURVE_REF` and returns null; the caller then keeps
 * the dim's written (zero) points so the rest of the plan still draws. Nothing is guessed:
 * an ambiguous multi-arc wall is an error, not a pick.
 */
function measureCurve(n: DimNode, ctx: ResolveCtx): RDim | null {
  const c = n.curve!;
  const err = (message: string): null => {
    ctx.diag({
      severity: "error",
      message: `\`dim ${c.what} ${c.ref}\` ${message}`,
      code: "E_DIM_CURVE_REF",
      span: c.span ?? n.span,
    });
    return null;
  };
  if (c.what === "diameter") {
    const room = ctx.rooms.find((r) => r.id === c.ref);
    if (!room) return err("names no room in this plan");
    if (!room.circle) return err("names a room that is not circular — `diameter` measures a `room circle`");
    chargeSteps(1);
    const dm = diameterDim(room.circle, fmt2);
    dm._curve = { target: room.id };
    return dm;
  }
  const walls = standingWalls(ctx.walls).filter((w) => w.id === c.ref || w.category === c.ref);
  if (walls.length === 0) {
    const demolished = ctx.walls.some((w) => (w.id === c.ref || w.category === c.ref) && w.status === "demolish");
    return err(
      demolished
        ? "names a wall marked `status demolish`, and a wall coming out has no arc to measure"
        : ctx.unplacedWall?.(c.ref)
          ? `names wall "${c.ref}", which could not be placed (see its own error)`
          : "names no wall in this plan",
    );
  }
  if (walls.length > 1) return err(`matches ${walls.length} walls — reference a unique wall id`);
  // A selector picks a STRAIGHT segment (`src/segment-select.ts`) and this measures an arc, so
  // no selector can ever name what `dim radius` needs: refused at the selector, never guessed.
  if (c.segmentSelect) {
    const written = `segment ${segmentSelectText(c.segmentSelect)}`;
    ctx.diag({
      severity: "error",
      message: `\`dim radius ${c.ref} ${written}\`: a segment selector picks a straight segment, and \`dim radius\` measures an arc edge; write \`segment <n>\``,
      code: "E_SEGMENT_SELECT",
      span: c.segmentSelect.span,
    });
    return null;
  }
  const segs = segmentsOfWall(walls[0]!);
  const arcSegs = segs.filter((s) => s.arc);
  if (arcSegs.length === 0) return err("names a wall with no `arc` edge to measure");
  let seg = arcSegs[0]!;
  if (c.segment !== undefined) {
    const idx = Math.floor(evaluateIn(ctx, c.segment));
    const found = segs[idx];
    if (!found) return err(`segment ${idx} is out of range (0..${segs.length - 1})`);
    if (!found.arc) return err(`segment ${idx} is straight, not an arc`);
    seg = found;
  } else if (arcSegs.length > 1) {
    return err(`has ${arcSegs.length} arc edges — add \`segment <n>\` to say which one`);
  }
  chargeSteps(1);
  const dm = radiusDim(seg.arc!, fmt2);
  dm._curve = { target: seg.wallId, segment: seg.index };
  return dm;
}

// Written and automatic call-outs measure the same ordered stations. In a placed instance the
// written one is moved with its frame and the automatic one measured on the moved curve, so the two
// can differ in the last bits.
function radiusDim(arc: Arc, fmt: (n: number) => string): RDim {
  return mkDim(arc.center, arcPointAt(arc, 0.5), 0, radiusText(arc.r, fmt));
}

function diameterDim({ c, r }: NonNullable<RRoom["circle"]>, fmt: (n: number) => string): RDim {
  return mkDim({ x: c.x - r, y: c.y }, { x: c.x + r, y: c.y }, 0, diameterText(r, fmt));
}

// _textSpan only records a plain literal. Interpolated text is just as much the author's.
type SheetDim = RDim & { _curveTextOverride?: true };

/** Keep the measured text in the model. Only a derived figure takes the sheet decimal mark,
 * before matching, measuring ink or drawing the dimension and its CAD part. */
export function curveOnSheet(dm: SheetDim, wording: SheetText): RDim {
  if (!dm._curve || dm._curveTextOverride || dm.text === undefined) return dm;
  const text = wording.num(dm.text);
  return text === dm.text ? dm : { ...dm, text };
}

/** One storey at a time. No segment means a room diameter. A literal two-point dim has no such target. */
function curveKey(dm: RDim, instance: string | undefined, target: string, segment?: number): string {
  chargeSteps(1 + target.length + (instance?.length ?? 0) + (dm.text?.length ?? 0));
  return JSON.stringify([instance, target, segment, dm.text]);
}

/** The same ordered stations, but for the arithmetic: 0.01 mm. A turn can reverse a diameter. */
const sameStation = (a: Point, b: Point): boolean => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.y - b.y) < 0.01;

/**
 * `dims auto` for CURVES — the GB/T 50104 convention for anything round: a linear chain
 * cannot describe an arc, so a curve is dimensioned by its RADIUS and a circle by its
 * DIAMETER.
 *
 * One `R<r>` leader per distinct arc edge, drawn from the centre out to the arc's
 * midpoint (so it reads as the radius it measures), and one `phi<d>` across every circular
 * room through its centre. Deduplicated by (centre, radius) so a full circle written as
 * two semicircles gets one call-out. The shared line still counts for sheet fit and
 * annotation lint. A mirrored written figure has its text on the opposite side and stays.
 */
export function synthCurveDims(
  ir: { walls: readonly RWall[]; elements: readonly ResolvedElement[]; sheetText?: SheetTextNode },
  dims: RDim[],
  keepShared = false,
): void {
  const wording = sheetText(ir.sheetText?.entries);
  const { mm } = wording;
  // Index only possible matches. Auto call-outs have zero offset and the unreflected
  // text side. Missing provenance (e.g. literal points from Plan JSON) keeps both.
  let written: Map<string, RDim> | undefined;
  for (const el of ir.elements) {
    if (el.kind !== "dim" || !el._curve || el.offset !== 0 || el._mirror) continue;
    const drawn = curveOnSheet(el, wording);
    const key = curveKey(drawn, el._instance, el._curve.target, el._curve.segment);
    written ??= new Map();
    written.set(key, drawn);
  }
  function emit(dm: RDim, target?: RWall | RRoom, segment?: number): void {
    let match = target && written?.get(curveKey(dm, target._instance, target.id, segment));
    if (match && !(sameStation(match.from, dm.from) && sameStation(match.to, dm.to))) match = undefined;
    // Drawing retains the written reference for lint. Fit and cost need only the new dimensions.
    if (!match || keepShared) dims.push(match ?? dm);
  }
  const seen = new Set<string>();
  function arcLeader(arc: Arc, wall?: RWall, segment?: number): void {
    const key = `${fmt2(arc.center.x)}|${fmt2(arc.center.y)}|${fmt2(arc.r)}`;
    if (seen.has(key)) return;
    // Claim the automatic arc first, even when the author already drew this leader.
    seen.add(key);
    emit(radiusDim(arc, mm), wall, segment);
  }
  for (const w of ir.walls) {
    for (const s of segmentsOfWall(w)) if (s.arc) arcLeader(s.arc, w, s.index);
  }
  for (const el of ir.elements) {
    if (el.kind !== "room") continue;
    // Room-ring arcs share the auto policy with walls, but cannot be named by a written radius.
    for (const e of el.edges ?? []) if (e.t === "arc") arcLeader(e.arc);
    if (el.circle && el.circle.r > 0) emit(diameterDim(el.circle, mm), el);
  }
}

export const mkDim = (from: Point, to: Point, offset: number, text?: string): RDim => ({
  kind: "dim",
  id: "",
  from,
  to,
  offset,
  text,
});
