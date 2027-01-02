/**
 * `furniture [id=] <category> [id=] at (x,y) size WxH [label "…"]` — outlined fill + label; the
 * clauses after the placement come in any order (`src/clause-order.ts`).
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): the wall searches are charged before they read,
 * per wall and wall point scanned (`anchor`, `against`, an edge against the walls), the copy of
 * the standing walls per wall, and `facing` per element of its group it reads.
 * The hint for a side that cannot be inferred charges its reads first and is left out without steps.
 */

import { demolishedWallPhrase } from "../wall-phrase.js";
import { an } from "../article.js";
import { determinant, innerProduct, pointAt, translated } from "../algebra/coordinates.js";
import type {
  ClearZone,
  FurnitureAgainstEdge,
  FurnitureAllow,
  FurnitureAnchor,
  FurnitureClear,
  FurnitureNode,
  FurniturePlace,
  Point,
} from "../ast.js";
import { SEATING_SIDES, CLEAR_ZONES, FURNITURE_ANCHORS } from "../ast.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { CadPart, CadTurn, RenderSizes, SceneNode, ScenePrim } from "../scene.js";
import { inkExtent, textExtent } from "../text-layout.js";
import type { FurnitureAuthored, RClearAllow, ResolvedElement, RFurniture, RRoom, RWall } from "../ir.js";
import {
  rectCorners,
  segmentLength,
  segmentPointAlong,
  segmentsOfWall,
  unit,
  normal,
  add,
  mul,
  sub,
  length,
  type WallSegment,
} from "../geometry.js";
import type { BBox } from "../geometry/rect.js";
import {
  clipHalfPlane,
  effectiveVertices,
  pointInPolygon,
  polygonBounds,
  polygonLabelPoint,
  polygonSelfIntersects,
  rectInsidePolygon,
} from "../geometry/polygon.js";
import { outlinePoint } from "../geometry/outline-point.js";
import {
  defaultFootprint,
  drawingSpec,
  FAMILY_OF,
  FIXTURE_CATEGORIES,
  fixtureGlyph,
  orientationMatters,
} from "./fixtures-glyphs.js";
import { type ClearEntry, clearByFamily } from "../ir/side-tables.js";
import { noteDimension, noteFurnitureSize, noteSnap } from "../ir/silent-accepts.js";
import { fixesFrom, furnitureCategoryFix } from "../fix-producers.js";
import { noteIdUse, notingIds, pendRefSpan, recordWordSpan, wordSpanOf } from "../id-spans.js";
import { mirrorGlyph } from "./glyph-chirality.js";
import { dashedPattern, mapSceneNode } from "./glyph-lib.js";
import { drawSeating, readSeating, resolveSeating, seatingOf, settleSeating, symbolCabinet } from "./seating.js";
import { chargeSteps, indelDistance, tryChargeAdvice } from "../expr.js";
import { alongHost, OUTSIDE_UNREAD, type Standing, type Stretch } from "../host-spot.js";
import { JUNCTION_EPS, openBoundaryIds, sameSeg } from "../opening-junctions.js";
import { COMPASS_DATUM_ALIASES, edgeOfRoom, splitDatum } from "../room-datums.js";
import { rectilinear, rectInRing, runRect } from "../room-tiling.js";
import { parseSegmentSelect, segmentSelectText, selectSegment } from "../segment-select.js";
import { fmt3, fmtMessage, MODEL_RANGE_MM } from "../num-format.js";
import { facingTurn, openingBody, outlineRaySteps, TURNS } from "../furniture-facing.js";
import {
  ANCHOR_BACK_EDGES,
  anchoredAt,
  anchorRuns,
  backCandidateEdges,
  backEdgeForRotate,
  backingWallForRoomEdge,
  FIXTURE_WALL_TOL_MM,
  innerFaceOfRoomEdge,
  type RectEdge,
  rotateForBackEdge,
  type SegmentGap,
} from "../fixture-orientation.js";
import { writtenGapOf } from "../written-faces.js";
import { mod360 } from "../algebra/d4.js";
import { DEFAULT_THEME } from "../theme.js";
import {
  ALLOW_KEPT,
  ALLOW_NO_KIND,
  failNear,
  startsStatement,
  idAfterKind,
  isClause,
  parseIdWithSpan,
  readClauses,
} from "../clause-order.js";
import { maxOf, minOf } from "../many.js";

/** Canonical pens for counting a glyph's primitives: a count never depends on the pens, so
 *  any will do. A literal, so the element layer stays out of the sheet layer's load graph. */
const COUNT_SIZES: RenderSizes = {
  refDim: 1000,
  wallStroke: 2.8,
  thin: 1.6,
  roomFont: 30,
  areaFont: 22,
  dimFont: 20,
  furnFont: 17,
  margin: 170,
  hatchGap: 13,
};

const ANCHOR_SET: ReadonlySet<string> = new Set<FurnitureAnchor>(FURNITURE_ANCHORS);

/** `mirror` as a clause, on the piece's line: a statement that starts with the word (`mirror = 2`, `mirror()`) stays one.
 *  The line first, so the word is looked for only where it would be the clause (AF4, `expected`). */
function isMirrorClause(ctx: ParseCtx): boolean {
  if (ctx.peek().line !== ctx.peek(-1).line || !ctx.isKeyword("mirror")) return false;
  const after = ctx.peek(1).type;
  return after !== "equals" && after !== "lparen";
}

function resolveFootprint(
  n: FurnitureNode,
  points: NonNullable<FurnitureNode["polygon"]>,
  ctx: ResolveCtx,
): RFurniture {
  chargeSteps(points.length * 4);
  const ring = points.map((p) => ctx.snapPt(ctx.evalPt(p)));
  const poly = effectiveVertices(ring);
  if (poly.length < 3 || polygonSelfIntersects(poly))
    ctx.diag({
      severity: "error",
      code: "E_FURN_POLYGON",
      message: `Furniture "${ctx.id}" needs three or more corners and no crossing edges`,
      span: n.span,
    });
  const outline = poly.length < 3 ? ring : poly;
  const b = polygonBounds(outline);
  return {
    kind: "furniture",
    id: ctx.id,
    category: n.category,
    at: pointAt(b.x, b.y),
    size: { w: b.w, h: b.h },
    poly: outline,
    label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
    ...(n.room ? { room: n.room } : {}),
    span: n.span,
  };
}

/** `f` with the `seating` clause of `n` checked. A `facing` piece has yet to turn, so its sizes wait for `settle`. */
function seated(n: FurnitureNode, f: RFurniture, ctx: ResolveCtx): RFurniture {
  if (n.seating) {
    resolveSeating(n, f, ctx);
    if (f._facing === undefined) settleSeating(f, (d) => ctx.diag(d));
  }
  return f;
}

/**
 * The outline of the kind's own symbol, when that symbol is drawn as something hung above the cut
 * plane: dashed and unfilled (a hood, a wall cabinet). An outline of such a kind takes the same
 * pen, so it does not paint over the hob beneath it (RM-D482). Only for the {@link HUNG_KINDS}; the
 * pen is read off the symbol, on the sheet's own theme and sizes; `null` for every other kind.
 */
function hungOutline(f: RFurniture, theme: RenderCtx["theme"], sizes: RenderCtx["sizes"]): SceneNode | null {
  const box = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  const head = HUNG_KINDS.has(f.category) ? fixtureGlyph(f.category, box, theme, sizes)?.[0] : undefined;
  return head && isHung(head) ? head : null;
}

/**
 * The kinds hung on a wall above the cut plane, over what stands on the floor beneath them. A roof
 * on posts (`pergola`, `gazebo`) and a wall unit (`wall_ac`) also draw a dashed first line, and keep
 * the solid filled outline: theirs is not all the symbol draws, and nothing stands under it to hide.
 */
const HUNG_KINDS: ReadonlySet<string> = new Set(["range_hood", "wall_cabinet", "upper_cabinet", "wall_art"]);
const isHung = (head: SceneNode | undefined): boolean => head?.lineType === "dashed" && head.paint.fill === "none";

/** An outline in the pens of a piece that draws no symbol. */
const footprintNode = (pts: Point[], { theme, sizes }: RenderCtx): SceneNode => ({
  layer: "furniture",
  prim: { t: "polygon", pts },
  paint: { fill: theme.furnitureFill, stroke: theme.furnitureStroke, width: sizes.thin },
});

function renderFootprint(f: RFurniture, points: Point[], centre: Point, ctx: RenderCtx): SceneNode[] {
  const { theme, sizes } = ctx;
  const hung = f.poly ? hungOutline(f, theme, sizes) : null;
  const nodes: SceneNode[] = [
    hung ? { ...hung, prim: { t: "polygon", pts: points } } : footprintNode(points, ctx),
  ];
  const labelAt = (at: Point) => (f.label ? furnitureLabelPrim(f.label, at, f.size, sizes.furnFont, f.poly) : null);
  // A label too long for an outline's own point still draws where the sheet's scan finds it room.
  const label = labelAt(centre) ?? (f.poly ? labelAt(polygonLabelPoint(f.poly)) : null);
  if (label) nodes.push({ layer: "furniture", prim: label, paint: { fill: theme.furnitureLabel } });
  return nodes;
}

/**
 * A catalogued piece as its plain box (`CompileOptions.plainFurniture`): {@link renderFootprint}'s, but
 * with no fill where that would hide what stands there: a rug, a piece above the cut plane (also dashed),
 * and an `open` one (a pergola, an L-sofa). `points` starts with the two ends of the back.
 */
function renderPlain(f: RFurniture, points: Point[], centre: Point, ctx: RenderCtx): SceneNode[] {
  const nodes = renderFootprint(f, points, centre, ctx);
  const { overhead, underlay, open } = drawingSpec(f.category) ?? {};
  if (!overhead && !underlay && !open) return nodes;
  const box = nodes[0]!;
  const paint = { ...box.paint, fill: "none" };
  nodes[0] = overhead
    ? { ...box, paint: { ...paint, dash: dashedPattern(ctx.sizes) }, lineType: "dashed" }
    : { ...box, paint };
  return nodes;
}

/** Consume an optional `flush` modifier, recording its own UTF-16 span (so the
 *  "flush on a centred piece" diagnostic can point at the word, not the statement).
 *  Returns a spreadable partial so an absent `flush` adds no keys at all. */
function eatFlushOpt(ctx: ParseCtx): { flush?: true; flushSpan?: Span } {
  if (!ctx.isKeyword("flush")) return {};
  const t = ctx.next();
  return { flush: true, flushSpan: { start: t.start, end: t.end } };
}

export const furniture: ElementDef = {
  kind: "furniture",
  keyword: "furniture",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): FurnitureNode {
    const kw = ctx.eatKeyword("furniture");
    const lead = parseIdWithSpan(ctx);
    const kindTok = ctx.eatIdent();
    const category = kindTok.value;
    const id = idAfterKind(ctx, "furniture", lead.id, lead.idSpan);
    const placeStart = ctx.peek().start;
    // Position: absolute `at (x,y)`, wall-anchored `against wall <id> …`, or
    // room-relative `in <room> centered|anchor …`.
    let at: FurnitureNode["at"];
    let polygon: FurnitureNode["polygon"];
    const straightOnly = () =>
      ctx.fail("A furniture polygon takes straight edges, and only label, seating and in <room>");
    let against: FurnitureNode["against"];
    let place: FurnitureNode["place"];
    let room: string | undefined;
    /** The `in <room>` of a room-relative placement: a trailing `in` says it again. */
    let roomSpan: Span | undefined;
    let againstEdge: FurnitureAgainstEdge | undefined;
    if (ctx.isKeyword("polygon")) {
      ctx.next();
      polygon = [];
      do polygon.push(ctx.parsePoint());
      while (ctx.isType("lparen"));
      if (ctx.isKeyword("arc") && ctx.peek(1).type !== "equals") straightOnly();
    } else if (ctx.isKeyword("against") && !ctx.isKeyword("wall", 1)) {
      // `against <room>.<edge> [offset <mm>]` (ADR 0028 §5a, ADR 0029 §2): the edge is read
      // through the group's datum reader at resolve, which refuses anything else.
      const agTok = ctx.next();
      const t = ctx.eatIdent();
      pendRefSpan("againstEdge", t);
      againstEdge = { edge: t.value, span: { start: agTok.start, end: t.end } };
      if (ctx.isKeyword("offset")) {
        ctx.next();
        againstEdge.offset = ctx.parseExpr();
        againstEdge.span = { start: agTok.start, end: ctx.peek(-1).end };
      }
    } else if (ctx.isKeyword("against")) {
      ctx.next();
      ctx.eatKeyword("wall");
      const wallTok = ctx.eatIdent();
      const a: NonNullable<FurnitureNode["against"]> = {
        wall: wallTok.value,
        wallSpan: { start: wallTok.start, end: wallTok.end },
      };
      if (ctx.isKeyword("segment")) {
        ctx.next();
        const sel = parseSegmentSelect(ctx);
        if (sel) a.segmentSelect = sel;
        else a.segment = ctx.parseExpr();
      }
      if (ctx.isKeyword("offset")) {
        ctx.next();
        a.offset = ctx.parseExpr();
      }
      if (ctx.isKeyword("side")) {
        ctx.next();
        a.side = ctx.eatIdent().value as "left" | "right";
      }
      against = a;
    } else if (ctx.isKeyword("in")) {
      // `in <room> centered` | `in <room> anchor <a> [flush] [inset N]` — the `in`
      // room both positions and owns the fixture. `flush` comes before `inset`
      // because it re-bases it (room centerline → wall face), and the canonical
      // order is what the formatter emits.
      const inTok = ctx.next();
      const roomTok = ctx.eatIdent();
      room = roomTok.value;
      pendRefSpan("room", roomTok);
      roomSpan = { start: inTok.start, end: roomTok.end };
      if (ctx.isKeyword("centered")) {
        ctx.next();
        // A centred piece is anchored to no edge, so `flush` has nothing to be
        // flush with — accepted here only so resolve can say so (E_FURN_FLUSH).
        place = { mode: "centered", ...eatFlushOpt(ctx) };
      } else if (ctx.isKeyword("anchor")) {
        ctx.next();
        const at = ctx.eatIdent();
        const a = at.value;
        if (!ANCHOR_SET.has(a))
          failNear(ctx, `Expected an anchor (${FURNITURE_ANCHORS.join("|")}) but found "${a}"`, FURNITURE_ANCHORS, at);
        const p: Extract<FurniturePlace, { mode: "anchor" }> = {
          mode: "anchor",
          anchor: a as FurnitureAnchor,
          ...eatFlushOpt(ctx),
        };
        if (ctx.isKeyword("inset")) {
          ctx.next();
          p.inset = ctx.parseExpr();
          if (ctx.isKeyword("flush"))
            ctx.fail(`\`flush\` comes before \`inset\` — write \`anchor ${a} flush inset <mm>\``);
        }
        place = p;
      } else {
        failNear(ctx, `Expected "centered" or "anchor" after \`in ${room}\``, ["centered", "anchor"]);
      }
    } else {
      ctx.eatKeyword("at");
      at = ctx.parsePoint();
    }
    const placeEnd = ctx.peek(-1).end;
    if (at || place) pendRefSpan("placement", { start: placeStart, end: placeEnd });
    // The clauses after the placement, in any order, each once (`src/clause-order.ts`). Each is
    // read into its own slot and the node is built after, in the order the grammar used to
    // require, so a plan written in that order has the tree, keys in order, it always had.
    // `size` is optional only for a fixture with a catalogued default footprint, under any
    // placement; resolve enforces that and errors otherwise.
    let size: FurnitureNode["size"];
    let sizeSpan: Span | undefined;
    let sizeValueSpan: Span | undefined;
    let label: FurnitureNode["label"];
    /** Where each of `size` and `label` ends: the `rotate` insertion point is the later. */
    let sizeEnd = placeEnd;
    let labelEnd = placeEnd;
    // `rotate` and `facing` (ADR 0029 §3) both state the turn. Either order parses, and the
    // pair parses too, so resolve can refuse it with a span (`E_FACING_CONFLICT`). `mirror` stands
    // among them: it says nothing about the turn. Their keys land in the order they were written.
    const turn: Pick<FurnitureNode, "mirror" | "rotate" | "rotateSpan" | "facing"> = {};
    let clear: FurnitureClear | undefined;
    let trailingRoom: string | undefined;
    let seating: FurnitureNode["seating"];
    const clauses: Parameters<typeof readClauses>[2] = [
      {
        word: "size",
        rank: 1,
        read(keep) {
          ctx.next();
          const sizeStart = ctx.peek().start;
          const dimSpan = ctx.isType("dimension") ? { start: sizeStart, end: ctx.peek().end } : undefined;
          const v = ctx.parseDimensions();
          if (!keep) return;
          size = v;
          sizeSpan = dimSpan;
          sizeValueSpan = ctx.spanFrom(sizeStart);
          sizeEnd = sizeValueSpan.end;
        },
      },
      {
        word: "label",
        rank: 2,
        read(keep) {
          ctx.next();
          const v = ctx.parseStringExpr();
          if (!keep) return;
          label = v;
          labelEnd = ctx.peek(-1).end;
        },
      },
      {
        word: "mirror",
        rank: 3,
        at: () => isMirrorClause(ctx),
        read(keep) {
          const m = ctx.next();
          if (keep) turn.mirror = true;
          const axis = ctx.peek();
          if (axis.line === m.line && (ctx.isKeyword("x") || ctx.isKeyword("y")) && ctx.peek(1).type !== "equals")
            ctx.fail(
              `\`mirror\` on a piece takes no axis: it swaps the piece's left and right and its back stays. \`place … mirror x|y\` reflects a whole instance`,
              axis,
            );
        },
      },
      {
        word: "rotate",
        rank: 3,
        read(keep) {
          const rotKw = ctx.next();
          const v = ctx.parseExpr();
          if (!keep) return;
          turn.rotate = v;
          turn.rotateSpan = { start: rotKw.start, end: ctx.peek(-1).end };
        },
      },
      {
        word: "facing",
        rank: 3,
        read(keep) {
          const kw = ctx.next();
          const t = ctx.eatIdent();
          if (!keep) return;
          pendRefSpan("facing", t);
          turn.facing = { target: t.value, span: { start: kw.start, end: t.end } };
        },
      },
      {
        // `clear front|sides|left|right <mm>` and `clear corners` (ADR 0029 §4): declarations, each at most once,
        // a repeat recorded for resolve (`dupSpan`). `allow <kind> [within <mm>]` belongs to the zone it follows.
        word: "clear",
        rank: 4,
        repeats: true,
        read() {
          const kw = ctx.next();
          const z = ctx.eatIdent();
          if (z.value === "corners") {
            const after = ctx.peek();
            if (after.line === z.line && !["ident", "rcurly", "equals", "eof"].includes(after.type))
              ctx.fail(
                "`clear corners` takes no depth: each corner is as deep as `clear front` and the side beside it. Write `clear front <mm> clear sides <mm> clear corners`",
                after,
              );
            const span = { start: kw.start, end: z.end };
            const allow = eatAllows(ctx);
            clear ??= {};
            if (clear.corners) clear.dupSpan ??= span;
            else {
              clear.corners = { span };
              if (allow.length > 0) clear.cornersAllow = allow;
            }
            return;
          }
          const zone = CLEAR_ZONES.find((w) => w === z.value);
          if (!zone)
            return failNear(
              ctx,
              `Expected \`front\`, \`sides\`, \`left\`, \`right\` or \`corners\` after \`clear\` but found "${z.value}"`,
              [...CLEAR_ZONES, "corners"],
              z,
            );
          const v = ctx.parseExpr();
          const span = { start: kw.start, end: ctx.peek(-1).end };
          const allow = eatAllows(ctx);
          const c: FurnitureClear = clear ?? {};
          if (c[zone] !== undefined) c.dupSpan ??= span;
          else {
            c[zone] = v;
            c[`${zone}Span`] = span;
            if (allow.length > 0) c[`${zone}Allow`] = allow;
          }
          clear = c;
        },
      },
      {
        // `seating <edge> stools <n> overhang <mm> [clear behind <mm>]`, on its own line or the piece's. A second one
        // is recorded for resolve (`dupSpan`).
        word: "seating",
        rank: 4,
        repeats: true,
        at: () => ctx.isKeyword("seating") && !startsStatement(ctx, "seating"),
        read() {
          const s = readSeating(ctx);
          if (seating) seating.dupSpan ??= s.span;
          else seating = s;
        },
      },
      {
        // Optional trailing `in <roomId>` — declare the owning room (for the absolute
        // `at`/`against` forms; the room-relative form already set it above).
        word: "in",
        rank: 5,
        ...(roomSpan ? { given: roomSpan } : {}),
        read(keep) {
          ctx.next();
          const r = ctx.eatIdent();
          if (!keep) return;
          trailingRoom = r.value;
          if (room === undefined) pendRefSpan("room", r);
        },
      },
    ];
    // An outline has its own size and no front, so every other clause is refused at its word.
    readClauses(
      ctx,
      "furniture",
      polygon
        ? clauses.map((c) => (["label", "in", "seating"].includes(c.word) ? c : { ...c, read: straightOnly }))
        : clauses,
    );
    // A word that begins no statement here, so nothing that parsed is refused.
    if (isClause(ctx, "allow") && !ctx.isStatementStart("allow"))
      ctx.fail("`allow` follows the depth of a `clear` zone, e.g. `clear sides <mm>`, on the same line");
    const node: FurnitureNode = {
      kind: "furniture",
      id,
      category,
      ...(at ? { at } : {}),
      ...(polygon ? { polygon } : {}),
      ...(against ? { against } : {}),
      ...(againstEdge ? { againstEdge } : {}),
      ...(place ? { place } : {}),
      ...(room ? { room } : {}),
      ...(size ? { size } : {}),
      ...(sizeSpan ? { sizeSpan } : {}),
      ...(sizeValueSpan ? { sizeValueSpan } : {}),
      line: kw.line,
    };
    if (label !== undefined) node.label = label;
    Object.assign(node, turn);
    // `rotate <degrees>` quarter-turns the drawn symbol. Its UTF-16 span, or the zero-width
    // point where one could be inserted (the end of the placement, `size` or `label`, whichever
    // is later), is recorded on the node so an orientation fix can rewrite the clause; see
    // FurnitureNode.rotateSpan.
    if (node.rotateSpan === undefined) {
      const rotateAt = Math.max(sizeEnd, labelEnd);
      node.rotateSpan = { start: rotateAt, end: rotateAt };
    }
    if (clear) node.clear = clear;
    if (seating) node.seating = seating;
    if (node.room === undefined && trailingRoom !== undefined) node.room = trailingRoom;
    recordWordSpan(node, { start: kindTok.start, end: kindTok.end });
    return node;
  },

  idPrefix: (node) => (node as FurnitureNode).category || "furniture",

  resolve(node, ctx: ResolveCtx): RFurniture {
    const n = node as FurnitureNode;
    noteIdUse("room", n.room, n, "room");
    noteIdUse("wall", n.against?.wall, n.against?.wallSpan);
    noteIdUse("", n.facing?.target, n, "facing");
    // `against r.top offset r.cx`: the edge is read through the clause's span, which may write the
    // room again, so the edge's own name is noted here.
    const backed = notingIds() ? n.againstEdge?.edge : undefined;
    if (backed !== undefined)
      noteIdUse("room", backed.slice(0, Math.max(0, backed.lastIndexOf("."))), n, "againstEdge");
    const id = ctx.id;
    if (n.polygon) {
      // The word still decides which checks read an outline, so a slip in it is said (HUNT-59, item 12).
      noteUnknownCategory(ctx, id, n);
      return seated(n, resolveFootprint(n, n.polygon, ctx), ctx);
    }
    // Authored dims: plan w×h for `at`/`in`, wall-relative along×depth for `against`. When
    // `size` is omitted, a fixture with a catalogued footprint takes it under every placement
    // (closed-form, never a guess); a kind with none is the E_FURN_SIZE error. `against` reads
    // it as along×depth, as it reads a written size. `at`/`in` turn it to plan axes: back
    // north at rotate 0 (along across, depth down), its sides swapped under `rotate 90|270`,
    // and under `in … anchor` onto the one walled edge the anchor names (`placeInRoom`).
    let dw: number;
    let dh: number;
    /** The size came from the catalogue, so a room-relative placement may still turn it. */
    let defaulted = false;
    /** That catalogued footprint as written in the catalogue, before the grid snapped it. */
    let footprint: { along: number; depth: number } | null = null;
    if (n.size) {
      const ww = evaluateIn(ctx, n.size.w);
      dw = ctx.snap(ww);
      const wh = evaluateIn(ctx, n.size.h);
      dh = ctx.snap(wh);
      noteFurnitureSize(ctx, `Furniture "${id}"`, [n.size.w, n.size.h], [ww, wh], [dw, dh], n.sizeValueSpan ?? n.span);
    } else {
      const fp = defaultFootprint(n.category);
      if (!fp) {
        ctx.diag(missingSizeDiagnostic(id, n.category, n.span));
        dw = 0;
        dh = 0;
      } else {
        dw = ctx.snap(fp.along);
        dh = ctx.snap(fp.depth);
        defaulted = true;
        footprint = fp;
        // `against` reads it as along × depth, as a written size, so its note goes where a written
        // size's does (the same diagnostic order as its twin).
        if (n.against || n.againstEdge) noteAgainstFootprint(ctx, id, [fp.along, fp.depth], [dw, dh], n.span);
      }
    }
    if (dw <= 0 || dh <= 0) {
      if (n.size)
        ctx.diag({
          severity: "error",
          message: `Furniture "${id}" must have a positive size`,
          code: "E_FURN_SIZE",
          span: n.span,
        });
    }
    let rotate: number | undefined;
    if (n.rotate !== undefined) {
      const turn = evaluateIn(ctx, n.rotate);
      noteDimension(ctx, `Furniture "${id}"`, "a furniture `rotate`", n.rotate, turn, n.span, true);
      rotate = mod360(turn); // normalize to [0,360)
      if (rotate !== 0 && rotate !== 90 && rotate !== 180 && rotate !== 270) {
        ctx.diag({
          severity: "error",
          message: `Furniture "${id}" rotate must be a multiple of 90`,
          code: "E_FURN_ROTATE",
          span: n.span,
        });
        rotate = 0;
      }
    }
    // A catalogued footprint under `at`/`in` turns with a written quarter-turn, so the symbol
    // keeps its catalogued along × depth. A written size is plan W×H already, and `against`
    // derives its own turn.
    const quarter = rotate === 90 || rotate === 270;
    if (defaulted && !n.against && !n.againstEdge && quarter) [dw, dh] = [dh, dw];
    // The same footprint unsnapped, in the same plan axes, so a grid that moved it is reported as
    // a written size is. `against` reported its own above (`noteAgainstFootprint`).
    const plain: [number, number] | null =
      footprint && !n.against && !n.againstEdge
        ? quarter
          ? [footprint.depth, footprint.along]
          : [footprint.along, footprint.depth]
        : null;
    // Under `at` it is reported here, where a written size is. `in` reports it once placed: an
    // anchor may lay it along a walled edge, and the note names it in the axes it is drawn in.
    if (plain && !n.place) noteDefaultSize(ctx, id, plain, [dw, dh], n.span);

    let at: Point;
    let size = { w: dw, h: dh };
    let roomOut = n.room;
    /** The wall an `against wall` piece backs onto, by id (`describe --facts depends`). */
    let againstWall: string | undefined;
    // The authored placement clause, with its expressions evaluated — recorded so a
    // projection can hand back the STATEMENT rather than the coordinate it resolved
    // to. Only the absolute `at (x,y)` form leaves it absent, because there the
    // coordinate IS what the author wrote. See {@link FurnitureAuthored}.
    let authored: FurnitureAuthored | undefined;
    // `facing` (ADR 0029 §3) is settled once the whole group has resolved (`settle` below);
    // here it is only checked against the other ways of stating a turn.
    let facing: string | undefined;
    if (n.facing) {
      const other =
        n.rotate !== undefined
          ? "`rotate`"
          : n.against
            ? "`against wall`"
            : n.againstEdge
              ? "`against <room>.<edge>`"
              : undefined;
      if (other) {
        ctx.diag({
          severity: "error",
          message: `Furniture "${id}" states its turn twice, by \`facing\` and by ${other}; keep one`,
          code: "E_FACING_CONFLICT",
          span: n.facing.span,
        });
      } else if (drawingSpec(n.category)?.symmetric === true) {
        ctx.diag({
          severity: "error",
          message: `${an(n.category, "A")} has no front, so it cannot face anything; drop \`facing\``,
          code: "E_FACING_SYMMETRIC",
          span: n.facing.span,
        });
      } else facing = n.facing.target;
    }
    const clear = n.clear ? resolveClear(id, n.clear, ctx) : undefined;
    if (n.againstEdge) {
      if (rotate !== undefined) {
        ctx.diag({
          severity: "error",
          message: `Furniture "${id}" rotation is derived from the room edge in \`against\` mode — drop \`rotate\``,
          code: "E_FURN_AGAINST",
          span: n.span,
        });
      }
      const offset = n.againstEdge.offset !== undefined ? evaluateIn(ctx, n.againstEdge.offset) : undefined;
      authored = { mode: "against-edge", edge: n.againstEdge.edge, ...(offset !== undefined ? { offset } : {}) };
      const placed = placeAgainstEdge(id, n.againstEdge, offset, dw, dh, n.room, ctx);
      at = placed ? placed.at : pointAt(0, 0);
      if (placed) {
        size = placed.size;
        rotate = placed.rotate;
        roomOut = placed.room;
      }
    } else if (n.against) {
      if (rotate !== undefined) {
        ctx.diag({
          severity: "error",
          message: `Furniture "${id}" rotation is derived from the wall in \`against\` mode — drop \`rotate\``,
          code: "E_FURN_AGAINST",
          span: n.span,
        });
      }
      // A selector resolves inside the placement (it needs the wall); the clause then carries
      // the index it aliases, exactly as its numeric twin's does, plus the words as written.
      const picked: { segment?: number; wall?: string } = {};
      const sel = n.against.segmentSelect;
      authored = {
        mode: "against",
        wall: n.against.wall,
        ...(n.against.segment !== undefined ? { segment: Math.floor(evaluateIn(ctx, n.against.segment)) } : {}),
        ...(n.against.offset !== undefined ? { offset: evaluateIn(ctx, n.against.offset) } : {}),
        ...(n.against.side !== undefined ? { side: n.against.side } : {}),
      };
      // NOT grid-snapped — see the note on the `place` branch below.
      const placed = placeAgainst(id, n.against, dw, dh, n.room, ctx, n.span, picked);
      if (sel && authored.mode === "against") {
        const { mode, wall, ...rest } = authored;
        authored = {
          mode,
          wall,
          ...(picked.segment !== undefined ? { segment: picked.segment } : {}),
          ...rest,
          segmentSelect: segmentSelectText(sel),
        };
      }
      at = placed ? placed.at : pointAt(0, 0);
      if (placed) {
        size = placed.size;
        rotate = placed.rotate;
        againstWall = picked.wall;
      }
    } else if (n.place) {
      authored =
        n.place.mode === "centered"
          ? { mode: "centered" }
          : {
              mode: "anchor",
              anchor: n.place.anchor,
              ...(n.place.inset !== undefined ? { inset: evaluateIn(ctx, n.place.inset) } : {}),
            };
      // Room-relative: closed-form corner/edge/centre placement inside the room box.
      // The anchor also names which room edge the piece backs onto, so for a fixture
      // whose facing means something and that the author did not turn by hand, the
      // rotation is derived from the wall on that edge — closed-form, and only when
      // exactly one candidate edge is walled (ADR 0005: no guess among alternatives).
      const placed = placeInRoom(
        id,
        n.place,
        n.room!,
        n.category,
        dw,
        dh,
        ctx,
        n.span,
        rotate === undefined && facing === undefined && orientationMatters(n.category),
        defaulted,
      );
      // NOT grid-snapped. A coordinate the RESOLVER derived from wall geometry is not a
      // number the author wrote, and the grid is a drafting aid for the numbers they do
      // write. Snapping it undid the derivation: `flush` against a 100 mm partition lands
      // the piece on a `…50` coordinate, which `grid 100` rounded straight back INTO the
      // wall — raising `W_FURNITURE_WALL_COLLISION` on a correct plan, and making the one
      // clause that exists so nobody writes a half-thickness by hand useless at the most
      // ordinary grid there is. The absolute `at (x,y)` path below
      // still snaps, which is where the grid belongs. `describe().freedom` already draws
      // this same line between authored-absolute and resolver-derived placement.
      at = placed ? placed.at : pointAt(0, 0);
      if (placed?.size) size = placed.size;
      if (plain) {
        const [pw, ph] = placed?.turned ? [plain[1], plain[0]] : plain;
        noteDefaultSize(ctx, id, [pw, ph], [size.w, size.h], n.span);
      }
      if (placed?.rotate !== undefined) rotate = placed.rotate;
      if (!placed) roomOut = undefined; // room ref invalid — don't double-report via E_FURN_ROOM
    } else {
      at = ctx.snapPt(ctx.evalPt(n.at!));
    }
    noteUnknownCategory(ctx, id, n);
    const piece: RFurniture = {
      kind: "furniture",
      id,
      category: n.category,
      at,
      size,
      label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
      ...(rotate ? { rotate } : {}),
      ...(n.mirror ? { _mirror: true as const } : {}),
      ...(n.place?.flush ? { flush: true } : {}),
      ...(roomOut ? { room: roomOut } : {}),
      ...(authored ? { _authored: authored } : {}),
      ...(n.rotateSpan ? { _rotateSpan: n.rotateSpan } : {}),
      // The swap is written from the SNAPPED size (what is drawn), never the literal: on a grid
      // the two can differ, and the fix quotes the size it proves.
      ...(n.sizeSpan ? { _sizeSwap: { span: n.sizeSpan, text: `${fmt3(dh)}x${fmt3(dw)}` } } : {}),
      ...(n.againstEdge ? { _relation: againstText(n.againstEdge.edge, authored) } : {}),
      ...(facing !== undefined ? { _facing: facing, _facingSpan: n.facing!.span } : {}),
      ...(clear ? { _clear: clear } : {}),
      ...(againstWall !== undefined ? { _againstWall: againstWall } : {}),
      span: n.span,
    };
    return seated(n, piece, ctx);
  },

  /** `facing <id>` (ADR 0029 §3), once every statement of the group has resolved. */
  settle(resolved, own, diag): void {
    const f = resolved as RFurniture;
    if (f._facing === undefined) return;
    settleFacing(f, own, diag);
    if (f._seating) settleSeating(f, diag);
  },

  bounds(resolved): Point[] {
    const f = resolved as RFurniture;
    const own = f.poly ?? rectCorners(f.at.x, f.at.y, f.size.w, f.size.h);
    return f._seating ? [...own, ...seatingOf(f)!.stools.flat()] : own;
  },

  /**
   * The primitives this piece draws, for the drawing budget (`MAX_DRAW_UNITS`): its symbol is
   * drawn once into a throwaway list, at its own footprint, by the very `fixtureGlyph` that
   * `render` calls, and counted. A glyph's count depends on the footprint (cabinet
   * divisions, a hedge's shrubs) and never on the pens, so canonical pens are used. The
   * count is at most 67 (a cabinet run's 64 divisions); an uncatalogued word draws its
   * labelled rectangle (2), or the rectangle alone when its label fits the piece in neither
   * direction ({@link furnitureLabelPrim}), which 2 still bounds.
   */
  drawCost(resolved): number {
    const f = resolved as RFurniture;
    // A stool is two circles, and the cabinets' face one line in place of the symbol's own.
    const seats = f._seating ? 1 + 2 * f._seating.stools : 0;
    if (f.poly) return f.poly.length + 2 + seats;
    const deg = f.rotate ?? 0;
    const swap = deg === 90 || deg === 270;
    const pw = swap ? f.size.h : f.size.w;
    const ph = swap ? f.size.w : f.size.h;
    const rect = { x: f.at.x, y: f.at.y, w: pw, h: ph };
    // At most: a hob or sink that does not fit a seated island's cabinets is not drawn.
    return (fixtureGlyph(f.category, rect, DEFAULT_THEME, COUNT_SIZES)?.length ?? 2) + seats;
  },

  render(resolved, ctx: RenderCtx): SceneNode[] {
    const f = resolved as RFurniture;
    const { theme, sizes } = ctx;
    const plain = ctx.plainFurniture === true;
    const whole = (own: SceneNode[]): SceneNode[] =>
      !f._seating
        ? own
        : plain
          ? [...own, ...seatingOf(f)!.stools.map((s) => footprintNode(s, ctx))]
          : drawSeating(f, own, theme, sizes);
    if (f.poly) return whole(renderFootprint(f, f.poly, outlinePoint(f.poly), ctx));
    const deg = f.rotate ?? 0;
    const cx = f.at.x + f.size.w / 2;
    const cy = f.at.y + f.size.h / 2;
    // Draw the symbol in its "back-on-top" frame, then quarter-turn it about the
    // footprint centre. For 90/270 the pre-rotation footprint has swapped dims so
    // the rotated symbol exactly fills the declared WxH (and bounds() stays right).
    const swap = deg === 90 || deg === 270;
    const pw = swap ? f.size.h : f.size.w;
    const ph = swap ? f.size.w : f.size.h;
    const rect = { x: cx - pw / 2, y: cy - ph / 2, w: pw, h: ph };

    // Every CATALOGUED kind draws a real plan symbol — the plumbing and kitchen fixtures
    // and the room furniture alike, since the glyph layer landed. An uncatalogued word
    // (`furniture hammock …`) falls back to the labelled rectangle below, which is now the
    // ONLY path that renders a furniture `label` at all.
    let nodes = plain
      ? null
      : fixtureGlyph(f.category, rect, theme, sizes, f._seating && symbolCabinet(f._seating, rect));
    // A REFLECTED piece (its own `mirror`, or `place … mirror`) draws the symbol's mirror image,
    // about the footprint's own vertical centre line and BEFORE the quarter-turn — the two together
    // are the exact factorisation of the frame (`elements/glyph-chirality.ts`). A symbol
    // with a vertical mirror axis is returned untouched, so a mirrored `table` keeps its
    // exact bytes; the fallback rectangle below is symmetric and its label is centred, so
    // it is deliberately outside this branch and mirrors to itself by construction. A turned
    // label is no exception: text is never mirrored, so it reads bottom to top on the plain
    // piece and on its reflection alike (`test/glyph-chirality.test.ts` pins both).
    if (nodes && f._mirror) nodes = mirrorGlyph(nodes, cx);
    nodes ??= (plain ? renderPlain : renderFootprint)(
      f,
      rectCorners(rect.x, rect.y, rect.w, rect.h),
      pointAt(cx, cy),
      ctx,
    );
    return whole(deg === 0 ? nodes : nodes.map((n) => rotateNode(n, pointAt(cx, cy), deg)));
  },
  /**
   * A catalogued symbol is a block at the middle of its footprint, which a quarter-turn keeps, in
   * the frame it was drawn in. `rotate` turns clockwise on the sheet. An uncatalogued word draws
   * its own label in a box, so it stays flat. So does an island with its stools, which are no part of its box.
   */
  cadPart(resolved): CadPart | undefined {
    const f = resolved as RFurniture;
    if (f.poly || f._seating || drawingSpec(f.category) === null) return undefined;
    const deg = f.rotate ?? 0;
    const swap = deg === 90 || deg === 270;
    const name = `FURN-${f.category}-${swap ? f.size.h : f.size.w}x${swap ? f.size.w : f.size.h}`;
    const at = pointAt(f.at.x + f.size.w / 2, f.at.y + f.size.h / 2);
    return { t: "block", name, at, turn: ((360 - deg) % 360) as CadTurn };
  },
  /** The frame's action on a piece of furniture (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): RFurniture {
    const el = resolved as RFurniture;
    const { id, reflected } = t;
    const r = t.rect(el.at, el.size);
    const out: RFurniture = { ...el, id, at: r.at, size: r.size };
    if (el.room !== undefined) out.room = t.nsId(el.room);
    if (el.poly) {
      chargeSteps(el.poly.length);
      out.poly = el.poly.map((p) => t.point(p));
      return out;
    }
    const deg = t.quarterTurn(el.rotate);
    if (deg) out.rotate = deg;
    else delete out.rotate;
    // TWO handed facts cross here, and they are INDEPENDENT — different fields,
    // opposite answers, no ordering between them. Backlog G.4 and 5.4 landed them
    // separately and `test/glyph-chirality.test.ts`'s pairing case is the fixture
    // neither could produce alone: a plan whose piece carries an authored clause AND
    // a handed symbol, asserting the position lands at the MIRRORED corner while the
    // marks become the mirror IMAGE.
    // The authored placement clause names LOCAL ids in LOCAL coordinates (`anchor
    // top-right` is a corner of the instance's own room, and a reflection turns it
    // into a different corner), so it does not survive the crossing into plan space.
    // Dropping it leaves a placed instance projecting its resolved `at (x,y)`, which
    // is what it has always done.
    delete out._authored;
    // The symbol's own CHIRALITY — the handed rule this module used to miss. A
    // quarter-turn carries a fixture's facing (that is `transformDeg` above), but a
    // reflection also swaps the drawing's left and right, and nothing said so: a
    // mirrored wing drew a left-handed `sofa_l` in a right-handed room, every number
    // right and the picture wrong.
    //
    // `M · R(l) = R(m − l) · Fx` for any reflecting frame — see the derivation in
    // `elements/glyph-chirality.ts` — so `transformDeg` above is already the whole
    // rotation, and what is left over is exactly ONE reflection of the glyph in its own
    // frame. Which axis the author wrote does not survive the factorisation and must
    // not: `mirror x` and `mirror y` differ only in the quarter-turn.
    //
    // XORed rather than assigned: `transformElement` is applied once per element with the
    // FULLY COMPOSED frame, and `el._mirror` is the piece's own `mirror`, so a mirrored piece in a
    // reflecting `place` composes back to the plain symbol.
    if (reflected !== (el._mirror === true)) out._mirror = true;
    else delete out._mirror;
    if (el._facing !== undefined) out._facing = t.nsId(el._facing);
    if (el._againstWall !== undefined) out._againstWall = t.nsId(el._againstWall);
    return out;
  },
};

/** Where {@link besideRoom} would stand a piece: `side` only where both faces are in the room. */
interface Beside {
  offset: number;
  side?: "left" | "right";
}

/** Straight pieces a curved wall is read as by {@link wallIn}, each widened by how far the curve leaves it. */
const ARC_PIECES = 32;

/**
 * The stretch of the line `o + t·d` along which the body of `s` stands between `n0` and `n1` off it
 * (`n` its normal), or nothing: the straight body cut to that strip, a curve piece by piece.
 */
function wallIn(s: WallSegment, o: Point, d: Point, n: Point, n0: number, n1: number): Stretch[] {
  const out: Stretch[] = [];
  const pieces = s.arc ? ARC_PIECES : 1;
  const run = segmentLength(s);
  const half = s.thickness / 2 + (s.arc ? s.arc.r * (1 - Math.cos(s.arc.sweep / (2 * pieces))) : 0);
  for (let i = 0; i < pieces; i++) {
    const a = s.arc ? segmentPointAlong(s, (run * i) / pieces) : s.a;
    const b = s.arc ? segmentPointAlong(s, (run * (i + 1)) / pieces) : s.b;
    if (a.x === b.x && a.y === b.y) continue;
    const m = mul(normal(unit(sub(b, a))), half);
    const off = (p: Point): number => (p.x - o.x) * n.x + (p.y - o.y) * n.y;
    const body = clipHalfPlane(
      clipHalfPlane([add(a, m), add(b, m), sub(b, m), sub(a, m)], (p) => off(p) - n0),
      (p) => n1 - off(p),
    );
    if (body.length === 0) continue;
    const ts = body.map((p) => (p.x - o.x) * d.x + (p.y - o.y) * d.y);
    out.push({ lo: minOf(ts), hi: maxOf(ts) });
  }
  return out;
}

/**
 * The middle of the longest stretch of `seg` that `room` lies beside and that takes a piece `along` by
 * `depth`, or `undefined` when there is none (RM9.564). Each face is judged by itself, as the resolver
 * judges a side: `room` holds the piece's centre and its front, and no wall stands in the strip the
 * piece takes along that face, wherever it meets the segment or does not. The `openings` in the segment
 * are left out on both faces. A stretch with the room on one side only comes first; where both faces are
 * in it, the side has to be written too. Other pieces and columns are not looked at. Only for the
 * refusal's hint: each scan is charged to the advice allowance, and `"unread"` says it had no room.
 */
function besideRoom(
  seg: WallSegment,
  room: RRoom,
  along: number,
  depth: number,
  ctx: ResolveCtx,
  openings: readonly Standing[],
): Beside | undefined | "unread" {
  const { x, y } = room.at;
  const { w, h } = room.size;
  const ring = room.poly ?? [{ x, y }, pointAt(x + w, y), pointAt(x + w, y + h), pointAt(x, y + h)];
  if (!tryChargeAdvice(ctx.walls.length)) return "unread";
  let pieces = 1;
  for (const wall of ctx.walls) pieces += wall.points.length * (wall.arcs ? ARC_PIECES : 1);
  if (!tryChargeAdvice(8 * pieces + openings.length)) return "unread";
  const len = length(sub(seg.b, seg.a));
  const d = unit(sub(seg.b, seg.a));
  const voided = openBoundaryIds(ctx.walls);
  const bodies = ctx.walls
    .filter((wall) => !voided.has(wall.id))
    .flatMap((wall) => segmentsOfWall(wall))
    .filter((s) => !sameSeg(s, seg));
  const cutOut: Stretch[] = [];
  for (const o of openings) {
    const at = alongHost(seg, o.at, seg.thickness / 2);
    const u = o.host && unit(sub(o.host.b, o.host.a));
    // Of an opening in another wall on this line too, which is cut through both; never of one across it.
    if (at !== undefined && u && Math.abs(innerProduct(d, u)) > 0.5)
      cutOut.push({ lo: at - o.width / 2, hi: at + o.width / 2 });
  }
  const face = seg.thickness / 2;
  const line = (side: 1 | -1, out: number): Point => translated(seg.a, normal(d), side * out);
  let best: (Stretch & { side: 1 | -1; both: boolean }) | undefined;
  for (const side of [1, -1] as const) {
    const n = mul(normal(d), side);
    const taken = [
      ...cutOut,
      ...bodies.flatMap((s) => wallIn(s, seg.a, d, n, face + JUNCTION_EPS, face + depth - JUNCTION_EPS)),
    ];
    // The piece's centre, 1 mm short of its front (or it would stand in the wall opposite), and where its
    // centre would be behind the other face.
    const rows = [
      line(side, face + depth / 2),
      line(side, face + depth - 1),
      line(side === 1 ? -1 : 1, face + depth / 2),
    ];
    // Where the outline, a wall or an opening cuts a row: between two neighbours nothing changes.
    const cuts = [0, len, ...taken.flatMap((j) => [j.lo, j.hi])];
    for (const row of rows)
      for (let i = 0; i < ring.length; i++) {
        const p = sub(ring[i]!, row);
        const q = sub(ring[(i + 1) % ring.length]!, row);
        const [pf, qf] = [determinant(d, p), determinant(d, q)];
        const [pt, qt] = [innerProduct(d, p), innerProduct(d, q)];
        if (pf !== qf && Math.min(pf, qf) <= 0 && Math.max(pf, qf) >= 0) cuts.push(pt + ((qt - pt) * pf) / (pf - qf));
      }
    const stops = [...new Set(cuts.filter((t) => t >= 0 && t <= len))].sort((p, q) => p - q);
    if (!tryChargeAdvice(stops.length * (3 * ring.length + taken.length + 1))) return "unread";
    let cur: NonNullable<typeof best> | undefined;
    for (let i = 1; i < stops.length; i++) {
      const [lo, hi] = [stops[i - 1]!, stops[i]!];
      const mid = (lo + hi) / 2;
      const [centre, front, behind] = rows.map((row) => {
        const p = translated(row, d, mid);
        return pointInPolygon(p.x, p.y, ring);
      });
      if (!centre || !front || taken.some((j) => j.lo < mid && mid < j.hi)) {
        cur = undefined;
        continue;
      }
      // A cut where nothing changed (a corner of the outline on the row) does not end the stretch.
      if (cur && cur.both === behind) cur.hi = hi;
      else cur = { lo, hi, side, both: behind === true };
      if (cur.hi - cur.lo < along) continue;
      const wins = !best || (cur.both === best.both ? cur.hi - cur.lo > best.hi - best.lo : best.both);
      if (wins) best = { ...cur };
    }
  }
  if (!best) return undefined;
  const mid = (best.lo + best.hi) / 2;
  const whole = Math.round(mid);
  const offset = whole - along / 2 >= best.lo && whole + along / 2 <= best.hi ? whole : mid;
  return best.both ? { offset, side: best.side === 1 ? "left" : "right" } : { offset };
}

/**
 * Resolve a wall-anchored `against wall …` placement to a concrete plan footprint:
 * top-left `at`, plan-axis `size` (w×h), and a derived quarter-turn `rotate` so the
 * symbol's back is flush against the chosen wall face. Pure & closed-form; pushes a
 * catalogued `E_FURN_AGAINST` and returns `null` on any ambiguity (never guesses).
 */
function placeAgainst(
  id: string,
  ag: NonNullable<FurnitureNode["against"]>,
  along: number,
  depth: number,
  roomId: string | undefined,
  ctx: ResolveCtx,
  span: Span | undefined,
  picked: { segment?: number; wall?: string },
): { at: Point; size: { w: number; h: number }; rotate: number } | null {
  const err = (message: string): null => {
    ctx.diag({
      severity: "error",
      message: `Furniture "${id}" ${message}`,
      code: "E_FURN_AGAINST",
      span,
    });
    return null;
  };
  const named = ctx.walls.filter((w) => w.id === ag.wall || w.category === ag.wall);
  // A `status demolish` wall (B3a) holds nothing up: named by id it is refused; a category names
  // only the walls that stay, and is refused when every wall it names is coming out.
  const gone = named.find((w) => w.status === "demolish" && w.id === ag.wall);
  const matches = named.some((w) => w.status === "demolish") ? named.filter((w) => w.status !== "demolish") : named;
  if (gone || (matches.length === 0 && named.length > 0)) {
    const wall = gone ?? named[0]!;
    const segs = segmentsOfWall(wall);
    // Points at the wall reference (the word after `against wall`), the way `flush` points at its word.
    const at = ag.wallSpan ?? span;
    ctx.diag(demolishedBackDiagnostic(id, wall.id, wall.category, segs.length === 1 ? segs[0] : undefined, at));
    return null;
  }
  if (matches.length === 0) {
    return err(
      ctx.unplacedWall?.(ag.wall)
        ? `is placed \`against wall ${ag.wall}\`, but wall "${ag.wall}" could not be placed (see its own error)`
        : `is placed \`against wall ${ag.wall}\` but no wall has that id or category`,
    );
  }
  if (matches.length > 1)
    return err(`\`against wall ${ag.wall}\` matches ${matches.length} walls — reference a unique wall id`);
  const wall = matches[0]!;
  picked.wall = wall.id;
  const segs = segmentsOfWall(wall);
  let segIdx: number;
  if (ag.segmentSelect !== undefined) {
    const k = selectSegment(ag.segmentSelect, wall, ag.wall, ctx);
    if (k === null) return null;
    segIdx = picked.segment = k;
  } else if (ag.segment !== undefined) segIdx = Math.floor(evaluateIn(ctx, ag.segment));
  else if (segs.length === 1) segIdx = 0;
  else return err(`wall "${ag.wall}" has ${segs.length} segments — add \`segment <n>\``);
  if (segIdx < 0 || segIdx >= segs.length) return err(`segment ${segIdx} is out of range (0..${segs.length - 1})`);
  const seg = segs[segIdx]!;
  // A CURVED segment has no single back direction: a rectangular piece flush against it
  // would touch at one point and gap everywhere else, and the quarter-turn rotation this
  // derives has no meaning on a tangent that changes along the run. Decline crisply
  // rather than pick an angle (ADR 0005 — no invisible architect).
  if (seg.arc)
    return err(
      `segment ${segIdx} of wall "${ag.wall}" is an arc — a curved wall has no single back direction, so place the piece with \`at (x,y)\` + \`rotate\` instead`,
    );
  const d = unit(sub(seg.b, seg.a));
  const horiz = Math.abs(d.y) < 1e-9;
  const vert = Math.abs(d.x) < 1e-9;
  if (!horiz && !vert)
    return err(`segment ${segIdx} of wall "${ag.wall}" is not axis-aligned (placement supports quarter-turns only)`);
  const segLen = length(sub(seg.b, seg.a));
  const off = ag.offset !== undefined ? evaluateIn(ctx, ag.offset) : segLen / 2;
  if (off < 0 || off > segLen)
    return err(`offset ${fmtMessage(off)} is outside the segment run (0..${fmtMessage(segLen)})`);
  const nL = normal(d); // left normal of a→b (into the room for `side left`)

  // Which face to back onto: explicit `side`, else inferred from `in <room>` (the
  // side whose footprint falls inside that room) — avoids the wall-direction gotcha.
  let nSide: { x: number; y: number };
  if (ag.side !== undefined) {
    nSide = ag.side === "left" ? nL : mul(nL, -1);
  } else {
    const room = roomId ? ctx.rooms.find((r) => r.id === roomId) : undefined;
    if (!room) return err("needs `side left|right` (or `in <room>` to infer the wall face to back onto)");
    // Rooms resolve, and relational ones are placed, before any furniture (ADR 0028 §1), so
    // a relational room has its final box here; only one that could NOT be placed is refused.
    if (room._unplaced)
      return err(
        `can't infer \`side\` from room "${roomId}", which could not be placed (see its own error) — give \`side left|right\``,
      );
    // Not `wallFaceProbes`: it lands on the piece's footprint CENTRE (thickness/2 + depth/2), not past a face.
    const probe = (n: { x: number; y: number }) =>
      translated(add(seg.a, mul(d, off)), n, seg.thickness / 2 + depth / 2);
    // The probe is tested against the room's FLOOR, not its bounding box. For a
    // rectangle the two are the same and the arithmetic below is the historical one; for
    // a `polygon`/`circle` room they are not, and a bbox test reads the notch of an L as
    // "inside the room" — which silently backs the piece onto a wall the room does not
    // touch. An exact ring test instead lands on the refusal below, where the centre is
    // outside the room on either side (ADR 0005 — decline, never guess).
    const inRoom = (p: Point): boolean =>
      room.poly
        ? pointInPolygon(p.x, p.y, room.poly)
        : p.x >= room.at.x && p.x <= room.at.x + room.size.w && p.y >= room.at.y && p.y <= room.at.y + room.size.h;
    const leftIn = inRoom(probe(nL));
    const rightIn = inRoom(probe(mul(nL, -1)));
    if (leftIn && rightIn)
      return err(
        `can't infer \`side\` from \`in ${roomId}\` (both faces of the wall are inside it) — give \`side left|right\``,
      );
    if (!leftIn && !rightIn) {
      const place = ag.offset === undefined ? "the middle of the segment" : `\`offset ${fmtMessage(off)}\``;
      const segText =
        ag.segmentSelect !== undefined
          ? ` segment ${segmentSelectText(ag.segmentSelect)}`
          : ag.segment !== undefined
            ? ` segment ${segIdx}`
            : "";
      const report: Diagnostic = {
        severity: "error",
        message: `Furniture "${id}" is placed against ${place} (${fmtMessage(off)} mm along it), where its centre would lie outside room "${roomId}" on either side of wall "${ag.wall}"${ag.offset === undefined ? ": with no `offset` a piece stands at the middle" : ""}`,
        code: "E_FURN_AGAINST",
        span,
      };
      const plain = `Write an \`offset\` beside "${roomId}" (offsets run from the segment's start), or name another segment.`;
      const hint = (openings: readonly Standing[], inInstance: boolean): string => {
        const spot = besideRoom(seg, room, along, depth, ctx, openings);
        if (spot === "unread") return plain;
        if (spot === undefined)
          return `No clear stretch of this segment beside "${roomId}" takes the piece (${fmtMessage(along)} along the wall, ${fmtMessage(depth)} deep): name another segment of the wall, or back it onto the room's own edge, \`against ${roomId}.<edge>\`.`;
        const side = spot.side ? ` side ${spot.side}` : "";
        return `Write \`against wall ${ag.wall}${segText} offset ${fmtMessage(spot.offset)}${side}\`, the middle of the longest stretch beside "${roomId}" clear of walls and openings (offsets run from the segment's start).${inInstance ? OUTSIDE_UNREAD : ""}`;
      };
      if (ctx.diagWithOpenings)
        ctx.diagWithOpenings({ ...report, hints: [plain] }, (openings, inInstance) => ({
          hints: [hint(openings, inInstance)],
        }));
      else ctx.diag({ ...report, hints: [hint([], false)] });
      return null;
    }
    nSide = leftIn ? nL : mul(nL, -1);
  }
  const center = translated(add(seg.a, mul(d, off)), nSide, seg.thickness / 2 + depth / 2);
  const bw = horiz ? along : depth;
  const bh = horiz ? depth : along;
  // The wall sits on the −nSide face, so the symbol's back goes on that footprint
  // edge; the edge → quarter-turn mapping is the shared one (rotate 0 = back north),
  // so `against wall` and the room-anchored derivation can never disagree.
  const backEdge: RectEdge =
    Math.abs(nSide.x) < 1e-9 ? (nSide.y > 0 ? "top" : "bottom") : nSide.x < 0 ? "right" : "left";
  const rotate = rotateForBackEdge(backEdge);
  return { at: pointAt(center.x - bw / 2, center.y - bh / 2), size: { w: bw, h: bh }, rotate };
}

/**
 * `flush` is only meaningful when the placement pushes the piece onto an edge, since
 * an edge is the only thing that has a wall face to be flush with. A centred piece
 * (`centered`, or the equivalent `anchor center`) names none, so this reports the
 * combination as a usage error instead of silently ignoring the word. Points at the
 * `flush` keyword itself when the parser recorded its span. No-op when `flush` is absent.
 */
function flushWithoutEdge(
  id: string,
  place: NonNullable<FurnitureNode["place"]>,
  ctx: ResolveCtx,
  span: Span | undefined,
): void {
  if (!place.flush) return;
  const where = place.mode === "centered" ? "`centered`" : "`anchor center`";
  ctx.diag({
    severity: "error",
    message: `Furniture "${id}" is ${where}, which touches no edge — \`flush\` has no wall face to measure from`,
    code: "E_FURN_FLUSH",
    span: place.flushSpan ?? span,
  });
}

/**
 * Closed-form room-relative placement (`in <room> centered|anchor …`): the
 * fixture's top-left corner inside the resolved room box, plus — when `derive` is
 * set — the quarter-turn that puts the fixture's back against the wall the anchor
 * names. Pure; pushes a catalogued `E_PLACE_REF` and returns `null` when the room
 * is unknown or could not be placed. A relationally placed room (`right-of …`) that
 * IS placed works: rooms are placed before any furniture resolves (ADR 0028 §1).
 *
 * The derivation is deliberately narrow (ADR 0005 — no invisible architect): the
 * anchor must name a **unique** backed edge. `anchor bottom` on a room whose south
 * edge carries a wall is one unambiguous answer, so it is derived; a corner anchor
 * with walls on both of its edges, or an anchor whose edge has no wall at all, has
 * no unique answer, so nothing is derived and `lint` says so instead
 * (`W_FIXTURE_BACK_TO_ROOM`). `centered` names no edge, so it never derives.
 *
 * `flush` re-bases the `inset` of each anchored edge from the room rectangle (a wall
 * CENTERLINE) to that wall's inner face, per edge and independently — a corner anchor
 * can be flush on one edge and room-referenced on the other, and an edge with no wall
 * behind it keeps the room-rect reference (there is no face to measure from). It is a
 * *position* rule only: it runs before the rotation derivation and shares its
 * "is there a wall behind this edge?" question, so the two always agree about which
 * wall the piece is on.
 */
function placeInRoom(
  id: string,
  place: NonNullable<FurnitureNode["place"]>,
  roomId: string,
  category: string,
  w: number,
  h: number,
  ctx: ResolveCtx,
  span: Span | undefined,
  derive: boolean,
  turnable = false,
): { at: Point; rotate?: number; size?: { w: number; h: number }; turned?: boolean } | null {
  const room = ctx.rooms.find((r): r is RRoom => r.id === roomId);
  if (!room || room._unplaced) {
    ctx.diag({
      severity: "error",
      message: room
        ? `Furniture "${id}" is placed \`in ${roomId}\`, but room "${roomId}" could not be placed (see its own error)`
        : `Furniture "${id}" is placed \`in ${roomId}\`, but no room has that id`,
      code: "E_PLACE_REF",
      span,
    });
    return null;
  }
  // `in <room> anchor|centered` measures from the room RECTANGLE's corners, edges and
  // centre. A polygon room has none of those as a whole — its bounding box is not its
  // floor, so "anchor bottom-left" could land the piece in a notch that is outside the
  // room. A rectilinear ring reads its own corners and extreme runs instead.
  if (room.poly) return placeInRing(id, place, room, category, w, h, ctx, span, derive, turnable);
  const x0 = room.at.x;
  const y0 = room.at.y;
  const x1 = x0 + room.size.w;
  const y1 = y0 + room.size.h;
  const cx = x0 + room.size.w / 2;
  const cy = y0 + room.size.h / 2;
  if (place.mode === "centered") {
    flushWithoutEdge(id, place, ctx, span);
    return { at: pointAt(cx - w / 2, cy - h / 2), ...(turnable ? { size: { w, h } } : {}) };
  }
  const inset = place.inset !== undefined ? evaluateIn(ctx, place.inset) : 0;
  const a = place.anchor;
  const roomRect = { x: x0, y: y0, w: room.size.w, h: room.size.h };
  // `flush` re-bases the anchored edge(s) from the room rectangle (wall centerlines)
  // to the backing wall's inner face. `null` = keep the room-rect edge, either because
  // the author did not ask for `flush` or because that edge has no wall behind it.
  if (place.flush && ANCHOR_BACK_EDGES[a].length === 0) flushWithoutEdge(id, place, ctx, span);
  const walls = standingWalls(ctx);
  const gap = gapOf(ctx, room);
  let turned = false;
  if (turnable && derive)
    ({ w, h, turned } = footprintOntoBackedEdge(
      w,
      h,
      ANCHOR_BACK_EDGES[a],
      walls,
      (e) => backingWallForRoomEdge(roomRect, e, walls, FIXTURE_WALL_TOL_MM, undefined, gap) !== null,
    ));
  const face = (e: RectEdge): number | null =>
    place.flush && ANCHOR_BACK_EDGES[a].includes(e)
      ? innerFaceOfRoomEdge(roomRect, e, walls, FIXTURE_WALL_TOL_MM, undefined, gap)
      : null;
  let x: number;
  if (a === "top-left" || a === "left" || a === "bottom-left") x = (face("left") ?? x0) + inset;
  else if (a === "top-right" || a === "right" || a === "bottom-right") x = (face("right") ?? x1) - w - inset;
  else x = cx - w / 2; // top | center | bottom → horizontally centred
  let y: number;
  if (a === "top-left" || a === "top" || a === "top-right") y = (face("top") ?? y0) + inset;
  else if (a === "bottom-left" || a === "bottom" || a === "bottom-right") y = (face("bottom") ?? y1) - h - inset;
  else y = cy - h / 2; // left | center | right → vertically centred
  const at = { x, y };
  const sized = turnable ? { size: { w, h }, turned } : {};
  if (!derive) return { at, ...sized };
  // Two independent closed-form constraints: the anchor names the edge(s) the piece
  // is pushed against, and the footprint's aspect says which edges can physically be
  // its back. A single walled edge in both = one answer; anything else = no rotation.
  const shape = backCandidateEdges({ w, h }, defaultFootprint(category));
  const backed = ANCHOR_BACK_EDGES[a].filter(
    (e) =>
      shape.includes(e) && backingWallForRoomEdge(roomRect, e, walls, FIXTURE_WALL_TOL_MM, undefined, gap) !== null,
  );
  return backed.length === 1 ? { at, rotate: rotateForBackEdge(backed[0]!), ...sized } : { at, ...sized };
}

/** Both anchor questions count a wall the written lengths put behind the room's edge (RM9.945). */
function gapOf(ctx: ResolveCtx, room: RRoom): SegmentGap | undefined {
  const gap = writtenGapOf(ctx.rooms);
  return gap && ((s) => gap(room, s));
}

/**
 * Both anchor questions read the walls that stand (B3a): a `status demolish` wall backs nothing, so
 * an edge whose only wall is coming out measures `flush` from the room edge, as an unwalled one does,
 * and derives no turn. The same array when nothing is demolished (the copy is charged first).
 */
function standingWalls(ctx: ResolveCtx): RWall[] {
  if (!ctx.walls.some((wl) => wl.status === "demolish")) return ctx.walls;
  chargeSteps(ctx.walls.length);
  return ctx.walls.filter((wl) => wl.status !== "demolish");
}

/**
 * A catalogued footprint (`size` omitted) under `in … anchor <a>`, for a piece whose turn is
 * derived: when exactly one edge the anchor names has a wall behind it, the back goes on that
 * edge, so the footprint (`w` along, `h` deep, as at rotate 0) is laid along it, its sides
 * swapped on a left or right edge. Any other count leaves it as given, and the derivation that
 * follows reads its shape as it reads a written size. The scan is charged before it runs.
 */
function footprintOntoBackedEdge(
  w: number,
  h: number,
  edges: readonly RectEdge[],
  walls: readonly RWall[],
  backed: (e: RectEdge) => boolean,
): { w: number; h: number; turned: boolean } {
  let points = 0;
  for (const wl of walls) points += wl.points.length;
  chargeSteps(edges.length * (walls.length + points + 1));
  const hit = edges.filter(backed);
  if (hit.length !== 1) return { w, h, turned: false };
  return hit[0] === "left" || hit[0] === "right" ? { w: h, h: w, turned: true } : { w, h, turned: false };
}

/**
 * `E_FURN_SIZE` for a piece with no `size` whose kind has no catalogued footprint. Every
 * placement takes a catalogued footprint, so the reason is the kind, never the placement.
 */
function missingSizeDiagnostic(id: string, category: string, span: Span | undefined): Diagnostic {
  const why =
    drawingSpec(category) === null
      ? `"${category}" is not a catalogued fixture, so it has no footprint to default to`
      : `${an(category)} has no catalogued footprint to default to`;
  return {
    severity: "error",
    message: `Furniture "${id}" needs a \`size WxH\`: ${why}`,
    code: "E_FURN_SIZE",
    span,
    hints: [
      "Write `size <W>x<H>`: plan width × height under `at` and `in`, along × depth under `against`. Only a kind with a catalogued footprint may leave it out, under any placement.",
    ],
  };
}

/**
 * A catalogued footprint (`size` omitted) under `at`/`in` that the grid moved: `W_GRID_SNAPPED`,
 * as a written size is, and `E_FURN_SIZE` when a side snapped to nothing. `plain` and `drawn` are
 * the same plan W×H, before and after the snap.
 */
function noteDefaultSize(
  ctx: ResolveCtx,
  id: string,
  plain: readonly [number, number],
  drawn: readonly [number, number],
  span: Span | undefined,
): void {
  noteSnap(ctx, `Furniture "${id}"`, "catalogued size", plain, drawn, span);
  if (drawn[0] > 0 && drawn[1] > 0) return;
  ctx.diag({
    severity: "error",
    message: `Furniture "${id}" has no positive size: its catalogued ${fmt3(plain[0])}x${fmt3(plain[1])} snaps to ${fmt3(drawn[0])}x${fmt3(drawn[1])} on \`grid ${fmt3(ctx.grid)}\``,
    code: "E_FURN_SIZE",
    ...(span ? { span } : {}),
    hints: ["Write a `size <W>x<H>` whose sides stay positive on the grid, or set a finer `grid`."],
  });
}

/**
 * A catalogued footprint (`size` omitted) under `against` that the grid moved: `W_GRID_SNAPPED`,
 * as a written size is. A side the grid takes to 0 stays a warning that names the side, never
 * {@link noteDefaultSize}'s `E_FURN_SIZE`: such a plan compiled before the note existed, and still
 * does (RM-D56). A written `against` size that snaps to 0 is `E_FURN_SIZE`, as it always was.
 * `plain` and `drawn` are along × depth, before and after the snap.
 */
function noteAgainstFootprint(
  ctx: ResolveCtx,
  id: string,
  plain: readonly [number, number],
  drawn: readonly [number, number],
  span: Span | undefined,
): void {
  const side = drawn[1] <= 0 ? "depth" : drawn[0] <= 0 ? "along" : null;
  if (side === null) {
    noteSnap(ctx, `Furniture "${id}"`, "catalogued size", plain, drawn, span);
    return;
  }
  const i = side === "depth" ? 1 : 0;
  const g = fmt3(ctx.grid);
  ctx.diag({
    severity: "warning",
    code: "W_GRID_SNAPPED",
    message: `Furniture "${id}" catalogued size ${fmt3(plain[0])} x ${fmt3(plain[1])} was snapped to ${fmt3(drawn[0])} x ${fmt3(drawn[1])} by \`grid ${g}\`: its ${side} ${fmt3(plain[i])} snaps to 0`,
    hints: [
      `The drawing, \`describe()\` and \`lint()\` all use ${fmt3(drawn[0])} x ${fmt3(drawn[1])}. Set a finer \`grid\` to keep the catalogued size; a written \`size\` whose ${side} snaps to 0 is \`E_FURN_SIZE\`.`,
    ],
    ...(span ? { span } : {}),
  });
}

/**
 * `in <polygon> anchor <a>`: {@link placeInRoom} on a ring (design: the G10 addendum of 2026-11-02).
 * The anchor stands on the ring's own corners and extreme runs ({@link anchorRuns}); `flush` and the
 * derived turn hand each run to the wall scans, and the footprint must lie inside the ring. Anything
 * else is `E_PLACE_POLY`, naming the way out. The wall scans are charged before they run.
 */
function placeInRing(
  id: string,
  place: NonNullable<FurnitureNode["place"]>,
  room: RRoom,
  category: string,
  w: number,
  h: number,
  ctx: ResolveCtx,
  span: Span | undefined,
  derive: boolean,
  turnable: boolean,
): { at: Point; rotate?: number; size?: { w: number; h: number }; turned?: boolean } | null {
  const ring = room.poly!;
  const written = place.mode === "centered" ? "centered" : `anchor ${place.anchor}`;
  const refuse = (why: string): null => {
    ctx.diag({
      severity: "error",
      message: `Furniture "${id}" is placed \`in ${room.id}\` with \`${written}\`, but ${why}. Place it with \`at (x,y)\` (plus \`rotate\`) instead.`,
      code: "E_PLACE_POLY",
      span,
    });
    return null;
  };
  if (room._ringRefused) return refuse(`the outline of "${room.id}" was refused (see its own error)`);
  if (room.circle || !rectilinear(ring))
    return refuse(
      `"${room.id}" is ${room.circle ? "a circle room" : room.edges ? "a polygon room with an arc edge" : "a polygon room with an edge neither horizontal nor vertical"} — anchored placement needs a rectangular or rectilinear room`,
    );
  if (place.mode === "centered" || place.anchor === "center")
    return refuse(`the middle of polygon room "${room.id}" may not be floor — anchor it to a side or a corner`);
  const a = place.anchor;
  const runs = anchorRuns(ring, a);
  if (typeof runs === "string") return refuse(`on polygon room "${room.id}", ${runs}`);
  const inset = place.inset !== undefined ? evaluateIn(ctx, place.inset) : 0;
  const walls = standingWalls(ctx);
  const gapOfWall = gapOf(ctx, room);
  let met = false;
  const gap: SegmentGap | undefined =
    gapOfWall &&
    ((wl) => {
      const by = gapOfWall(wl);
      met ||= by !== undefined;
      return by;
    });
  const edges = ANCHOR_BACK_EDGES[a];
  let points = 0;
  for (const wl of walls) points += wl.points.length;
  chargeSteps(2 * edges.length * (walls.length + points + 1));
  const segs = walls.flatMap((wl) => segmentsOfWall(wl));
  let turned = false;
  if (turnable && derive)
    ({ w, h, turned } = footprintOntoBackedEdge(
      w,
      h,
      edges,
      walls,
      (e) => backingWallForRoomEdge(runRect(runs[e]!), e, walls, FIXTURE_WALL_TOL_MM, segs, gap) !== null,
    ));
  const face = (e: RectEdge): number | null =>
    place.flush ? innerFaceOfRoomEdge(runRect(runs[e]!), e, walls, FIXTURE_WALL_TOL_MM, segs, gap) : null;
  const at = anchoredAt(runs, w, h, inset, face);
  // On a face the floor is drawn short of (RM9.945), the piece is held to the floor from its drawn edge.
  const drawnFace = (e: RectEdge): number | null => {
    const [f, { c }] = [face(e), runs[e]!];
    return f === null ? null : e === "top" || e === "left" ? Math.max(f, c) : Math.min(f, c);
  };
  const held = met ? anchoredAt(runs, w, h, inset, drawnFace) : at;
  if (!rectInRing({ x: held.x, y: held.y, w, h }, ring))
    return refuse(`${an(fmt3(w))}x${fmt3(h)} piece there leaves the floor of polygon room "${room.id}"`);
  const sized = turnable ? { size: { w, h }, turned } : {};
  if (!derive) return { at, ...sized };
  const shape = backCandidateEdges({ w, h }, defaultFootprint(category));
  const backed = edges.filter(
    (e) =>
      shape.includes(e) && backingWallForRoomEdge(runRect(runs[e]!), e, walls, FIXTURE_WALL_TOL_MM, segs, gap) !== null,
  );
  return backed.length === 1 ? { at, rotate: rotateForBackEdge(backed[0]!), ...sized } : { at, ...sized };
}

/** Is the next word `seating` with a side after it on its line: the clause, where alone it is a kind of furniture? */
function startsSeating(ctx: ParseCtx): boolean {
  const [word, side, after] = [ctx.peek(), ctx.peek(1), ctx.peek(2).type];
  return (
    word.value === "seating" &&
    side.type === "ident" &&
    side.line === word.line &&
    (side.value === "edge" || (SEATING_SIDES as readonly string[]).includes(side.value)) &&
    after !== "equals" &&
    after !== "lparen"
  );
}

/** `[allow <kind> [within <mm>]]…` after a `clear` zone's depth. Each word is read only on the line of the
 *  token before it and never before `=` or `(` ({@link isClause}), so a statement that begins with it stays one. */
function eatAllows(ctx: ParseCtx): FurnitureAllow[] {
  const out: FurnitureAllow[] = [];
  while (isClause(ctx, "allow")) {
    const kw = ctx.next();
    const t = ctx.peek();
    if (t.type !== "ident" || t.line !== kw.line || ALLOW_NO_KIND.has(t.value) || startsSeating(ctx))
      ctx.fail("Expected a kind of furniture after `allow`, e.g. `allow bedside_table`");
    ctx.next();
    const a: FurnitureAllow = { kind: t.value, span: { start: kw.start, end: t.end } };
    if (isClause(ctx, "within")) {
      ctx.next();
      a.within = ctx.parseExpr();
      a.span = { start: kw.start, end: ctx.peek(-1).end };
    }
    out.push(a);
  }
  return out;
}

/** The `allow` clauses of one zone, evaluated: a kind each once by family, `within` positive and never on `front` or `corners`. */
function resolveAllows(
  zone: ClearZone | "corners",
  list: readonly FurnitureAllow[],
  ctx: ResolveCtx,
  refuse: (message: string, span: Span) => void,
): RClearAllow[] {
  chargeSteps(list.length);
  const out: RClearAllow[] = [];
  const seen = new Map<string, ClearEntry>();
  for (const a of list) {
    // Evaluated first, so an undefined name in it is reported whatever else is wrong.
    const within = a.within && evaluateIn(ctx, a.within);
    const family = FAMILY_OF.get(a.kind) ?? a.kind;
    const before = seen.get(family)?.kind;
    if (ALLOW_KEPT.has(a.kind))
      refuse(`cannot \`allow ${a.kind}\`: name one kind of furniture, e.g. \`allow bedside_table\``, a.span);
    else if (before !== undefined)
      refuse(
        before === a.kind
          ? `allows "${a.kind}" twice in \`clear ${zone}\`; keep one`
          : `allows "${before}" and "${a.kind}" in \`clear ${zone}\`, which are the same kind; keep one`,
        a.span,
      );
    else if (within !== undefined && (zone === "front" || zone === "corners"))
      refuse(`has \`within\` on \`clear ${zone}\`, which starts where the piece ends; drop it`, a.span);
    else if (within !== undefined && (!Number.isFinite(within) || within <= 0 || within > MODEL_RANGE_MM))
      refuse(`needs a positive distance in mm after \`within\`, at most ${MODEL_RANGE_MM}`, a.span);
    else {
      const entry = { kind: a.kind, ...(within !== undefined ? { within } : {}) };
      out.push(entry);
      seen.set(family, { ...entry, source: a.within });
    }
  }
  clearByFamily.set(out, seen);
  return out;
}

/** `clear front|sides|left|right <mm>` evaluated (ADR 0029 §4): positive, finite, in range, each once,
 *  `sides` never beside the `left` or `right` it already states, and `corners` only where two of them meet. */
function resolveClear(id: string, c: FurnitureClear, ctx: ResolveCtx): RFurniture["_clear"] {
  const refuse = (message: string, span: Span | undefined): void =>
    ctx.diag({ severity: "error", code: "E_FURN_CLEAR", message: `Furniture "${id}" ${message}`, span });
  if (c.dupSpan) refuse("writes the same `clear` zone twice; keep one", c.dupSpan);
  const out: NonNullable<RFurniture["_clear"]> = {};
  const own = c.left !== undefined ? "left" : c.right !== undefined ? "right" : undefined;
  if (c.sides !== undefined && own) {
    const [both, one] = [c.sidesSpan, c[`${own}Span`]];
    const later = both && one && both.start > one.start ? both : one;
    refuse(`writes \`clear sides\` and \`clear ${own}\`, which ask for that side twice; keep one`, later);
  }
  for (const zone of CLEAR_ZONES) {
    const [e, span] = [c[zone], c[`${zone}Span`]];
    if (e === undefined) continue;
    const v = evaluateIn(ctx, e);
    const written = c[`${zone}Allow`];
    const allow = written && resolveAllows(zone, written, ctx, refuse);
    if (!Number.isFinite(v) || v <= 0 || v > MODEL_RANGE_MM) {
      refuse(`\`clear ${zone}\` needs a positive depth in mm, at most ${MODEL_RANGE_MM}`, span);
      continue;
    }
    out[zone] = v;
    if (allow?.length) out[`${zone}Allow`] = allow;
  }
  if (c.corners) {
    const allow = c.cornersAllow && resolveAllows("corners", c.cornersAllow, ctx, refuse);
    if (c.front === undefined || (c.sides === undefined && !own))
      refuse(
        "has `clear corners`, which needs `clear front` and a side (`clear sides`, `clear left` or `clear right`): a corner is where the two meet",
        c.corners.span,
      );
    else if (out.front !== undefined && (out.sides ?? out.left ?? out.right) !== undefined) {
      out.corners = true;
      if (allow?.length) out.cornersAllow = allow;
    }
  }
  return CLEAR_ZONES.some((zone) => out[zone] !== undefined) ? out : undefined;
}

/** `against <room>.<edge>[ offset <mm>]` as written, for `describe()`. */
function againstText(edge: string, a: FurnitureAuthored | undefined): string {
  const off = a?.mode === "against-edge" && a.offset !== undefined ? ` offset ${fmt3(a.offset)}` : "";
  return `against ${edge}${off}`;
}

/**
 * `E_FURN_AGAINST_DEMOLISHED_WALL`: a piece is backed onto a wall marked `status demolish` (B3a),
 * by `against wall <id|category>` or `against <room>.<edge>`. Named as a person would (the kind
 * of wall and, for one straight axis-aligned segment, the line it runs on); the ids are in the hint.
 */
function demolishedBackDiagnostic(
  pieceId: string,
  wallId: string,
  category: string,
  seg: WallSegment | undefined,
  span: Span | undefined,
): Diagnostic {
  return {
    severity: "error",
    code: "E_FURN_AGAINST_DEMOLISHED_WALL",
    message: `A piece of furniture backs onto the ${demolishedWallPhrase(category, seg?.arc ? undefined : seg)} holds nothing`,
    ...(span ? { span } : {}),
    hints: [
      `The piece is "${pieceId}" and the wall "${wallId}". Back it onto a wall that stays, place it \`at (x,y)\` or \`in <room> anchor <edge>\`, or keep the wall (\`status existing\`).`,
    ],
  };
}

/**
 * `against <room>.<edge> [offset <mm>]` (ADR 0028 §5a, ADR 0029 §2): back the piece onto a room's
 * own edge. The back face is the edge line, or the room-side face of the one wall body that
 * stands on the line over the piece's whole span; anything else is `E_FURN_AGAINST`. Closed
 * form; every scan is charged before it runs.
 */
function placeAgainstEdge(
  id: string,
  ae: FurnitureAgainstEdge,
  offset: number | undefined,
  along: number,
  depth: number,
  inRoom: string | undefined,
  ctx: ResolveCtx,
): { at: Point; size: { w: number; h: number }; rotate: number; room: string } | null {
  const span = ae.span;
  const err = (message: string): null => {
    ctx.diag({ severity: "error", message: `Furniture "${id}" ${message}`, code: "E_FURN_AGAINST", span });
    return null;
  };
  chargeSteps(1);
  const name = ae.edge;
  const d = splitDatum(name);
  const access = ctx.datums;
  const v = d && access ? access.read(name, span) : undefined;
  if (v === null) return null;
  if (d === undefined || v === undefined || access === undefined)
    return err(
      `is placed \`against ${name}\`, which is not a room edge: write \`against <room>.top|bottom|left|right\` or \`against wall <id>\``,
    );
  const word = COMPASS_DATUM_ALIASES[d.word] ?? d.word;
  if (word === "cx" || word === "cy")
    return err(
      `is placed \`against ${name}\`, a room's centre line, not an edge: back it onto \`${d.room}.top|bottom|left|right\``,
    );
  const edge = word as RectEdge;
  if (inRoom !== undefined && inRoom !== d.room)
    return err(
      `is placed \`against ${name}\`, an edge of "${d.room}", but written \`in ${inRoom}\`: the edge already names the room`,
    );
  // The read above took this side as one run or refused, so the accessor finds that same run.
  const { c, lo, hi } = edgeOfRoom(access.table, d.room, edge)!;
  const horiz = edge === "top" || edge === "bottom";
  const len = hi - lo;
  const off = offset ?? len / 2;
  if (!(off >= 0 && off <= len)) return err(`offset ${fmt3(off)} is outside the edge \`${name}\` (0..${fmt3(len)})`);
  const s0 = lo + off - along / 2;
  const s1 = lo + off + along / 2;
  // The walls near the edge line over the piece's span, derived or authored.
  let points = 0;
  for (const w of ctx.walls) points += w.points.length;
  chargeSteps(ctx.walls.length + points + 1);
  const near: { seg: WallSegment; open: boolean }[] = [];
  // A `status demolish` wall on the line (B3a) is coming out: it backs nothing, and when no wall
  // that stays is near the line either, nothing will stand there to back onto. One beside the
  // line (within the tolerance, off it) is ignored, as the plan with it deleted would be.
  let demolished: { seg: WallSegment; id: string } | undefined;
  for (const w of ctx.walls) {
    for (const s of segmentsOfWall(w)) {
      if (s.arc) continue;
      const parallel = horiz ? s.a.y === s.b.y : s.a.x === s.b.x;
      if (!parallel) continue;
      const line = horiz ? s.a.y : s.a.x;
      if (Math.abs(line - c) > FIXTURE_WALL_TOL_MM) continue;
      const a = horiz ? Math.min(s.a.x, s.b.x) : Math.min(s.a.y, s.b.y);
      const b = horiz ? Math.max(s.a.x, s.b.x) : Math.max(s.a.y, s.b.y);
      if (Math.min(b, s1) - Math.max(a, s0) <= 0) continue;
      // Only ON the edge line: a demolished wall beside it is ignored as if deleted.
      if (w.status === "demolish") {
        if (line === c) demolished ??= { seg: s, id: w.id };
        continue;
      }
      near.push({ seg: s, open: w._derived?.open !== undefined });
    }
  }
  if (near.length === 0 && demolished) {
    ctx.diag(demolishedBackDiagnostic(id, demolished.id, demolished.seg.category, demolished.seg, span));
    return null;
  }
  let back = c;
  if (near.length > 0) {
    if (near.some((n) => (horiz ? n.seg.a.y : n.seg.a.x) !== c))
      return err(`is placed \`against ${name}\`, but a wall stands beside that edge line, not on it`);
    if (near.some((n) => n.open))
      return err(`is placed \`against ${name}\`, a run declared \`open between\`: nothing stands there to back onto`);
    const t = near[0]!.seg.thickness;
    if (near.some((n) => n.seg.thickness !== t))
      return err(`is placed \`against ${name}\`, where walls of two thicknesses stand on its span`);
    const runs = near
      .map(
        (n) =>
          (horiz
            ? [Math.min(n.seg.a.x, n.seg.b.x), Math.max(n.seg.a.x, n.seg.b.x)]
            : [Math.min(n.seg.a.y, n.seg.b.y), Math.max(n.seg.a.y, n.seg.b.y)]) as [number, number],
      )
      .sort((p, q) => p[0] - q[0]);
    let reach = s0;
    for (const [a, b] of runs) {
      if (a > reach) break;
      reach = Math.max(reach, b);
    }
    if (reach < s1)
      return err(
        `is placed \`against ${name}\`, where a wall covers only part of its span: move it along the edge or place it \`at (x,y)\``,
      );
    back = edge === "top" || edge === "left" ? c + t / 2 : c - t / 2;
  }
  const mid = lo + off;
  const w = horiz ? along : depth;
  const h = horiz ? depth : along;
  let at: Point;
  switch (edge) {
    case "top":
      at = pointAt(mid - along / 2, back);
      break;
    case "bottom":
      at = pointAt(mid - along / 2, back - depth);
      break;
    case "left":
      at = pointAt(back, mid - along / 2);
      break;
    default:
      at = pointAt(back - depth, mid - along / 2);
  }
  // A rectangle's piece stays beside its edge; along a polygon's run it can reach the notch.
  const ring = access.table.rings.get(d.room);
  if (ring && !rectInRing({ x: at.x, y: at.y, w, h }, ring))
    return err(
      `is placed \`against ${name}\`, but ${an(fmt3(w))}x${fmt3(h)} piece there leaves the floor of "${d.room}"`,
    );
  return { at, size: { w, h }, rotate: rotateForBackEdge(edge), room: d.room };
}

/** What the rectangle of a `facing` target is, or why it has none (ADR 0029 §3). */
function facingTarget(t: ResolvedElement): BBox | readonly Point[] | string {
  switch (t.kind) {
    case "furniture":
      // An outline is its own shape: the empty corner of an L is not the piece (HUNT-59, item 2).
      if (t.poly) return t.poly;
      return { x: t.at.x, y: t.at.y, w: t.size.w, h: t.size.h };
    case "room":
      if (t._unplaced) return "could not be placed (see its own error)";
      if (t.poly) return `is a ${t.circle ? "circle" : "polygon"} room; a room target must be a rectangle`;
      return { x: t.at.x, y: t.at.y, w: t.size.w, h: t.size.h };
    case "door":
    case "window":
    case "opening":
      return openingBody(t) ?? "is not on a straight, axis-aligned wall, so it has no rectangle to face";
    default:
      return `is ${an(t.kind)}, not a piece, a room or an opening`;
  }
}

/**
 * Settle `facing <id>` (ADR 0029 §3): the quarter-turn whose front ray enters the target
 * nearest. A miss, a tie and a transposed footprint are refused; the piece then keeps no turn.
 * Charged before it reads anything: the target lookup and the four candidates.
 */
function settleFacing(f: RFurniture, own: readonly ResolvedElement[], diag: (d: Diagnostic) => void): void {
  chargeSteps(1 + own.length + TURNS.length);
  const target = f._facing!;
  const span = f._facingSpan ?? f.span;
  const t = own.find((e) => e.id === target);
  const rect =
    t === f ? "is the piece itself" : t === undefined ? "is not an element of this plan or component" : facingTarget(t);
  if (typeof rect === "string") {
    diag({
      severity: "error",
      code: "E_FACING_TARGET",
      message: `Furniture "${f.id}" faces "${target}", which ${rect}`,
      span,
    });
    return;
  }
  const self = { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h };
  const ring = "x" in rect ? null : rect;
  if (ring) chargeSteps(outlineRaySteps(ring.length));
  const res = facingTurn(self, rect);
  if (res.kind === "miss") {
    const box = ring ? polygonBounds(ring) : (rect as BBox);
    const inLine =
      (self.x < box.x + box.w && box.x < self.x + self.w) || (self.y < box.y + box.h && box.y < self.y + self.h);
    diag({
      severity: "error",
      code: "E_FACING_MISS",
      message: `No front of furniture "${f.id}" points at "${target}": its front ray misses it at every quarter-turn`,
      span,
      hints: [
        inLine
          ? `Move "${f.id}" so the middle of its front lines up with "${target}".`
          : `"${f.id}" is diagonal to "${target}": move it so it lies in line with "${target}" across x or y.`,
      ],
    });
    return;
  }
  if (res.kind === "tie") {
    // Two arms of an outline can be equally near a piece that stands clear of both.
    const apart = ring !== null && res.distance > 0;
    diag({
      severity: "error",
      code: "E_FACING_TIE",
      message: apart
        ? `${res.turns.length} fronts of furniture "${f.id}" point at "${target}" equally near, ${fmt3(res.distance)} mm away; move it nearer one side of its target, or write \`rotate\` in place of \`facing\``
        : `Furniture "${f.id}" overlaps "${target}", so ${res.turns.length} of its fronts point at it equally near; move it off its target`,
      span,
    });
    return;
  }
  const fp = defaultFootprint(f.category);
  const back = backEdgeForRotate(res.turn);
  if (fp && !backCandidateEdges(f.size, fp).includes(back)) {
    diag({
      severity: "error",
      code: "E_FACING_TRANSPOSED",
      message: `Facing "${target}" puts the back of ${f.category} "${f.id}" on the wrong side of its footprint; write \`size ${fmt3(f.size.h)}x${fmt3(f.size.w)}\``,
      span,
    });
    return;
  }
  if (res.turn) f.rotate = res.turn;
  else delete f.rotate;
}

/** Rotate a point a quarter-turn about centre `c` (screen y-down, clockwise) using
 *  exact arithmetic — no trig, so output stays byte-stable. */
export function rotatePoint(p: Point, c: Point, deg: number): Point {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  switch (deg) {
    case 90:
      return pointAt(c.x - dy, c.y + dx);
    case 180:
      return pointAt(c.x - dx, c.y - dy);
    case 270:
      return pointAt(c.x + dy, c.y - dx);
    default:
      return p;
  }
}

/**
 * Rotate a scene node's geometry about `c`. Fixture glyphs draw with
 * polygon/line/text/circle/arc; text at the centre is rotation-invariant so labels stay
 * put and upright, and a circle only moves its centre.
 *
 * An **`arc` moves all three of its defining points** — centre, start and end. It used to
 * fall through the `default` arm unrotated, which is the silent kind of wrong: the glyph
 * would draw its straight linework turned and its curve still facing north, and nothing
 * would fail. No shipped glyph emitted an arc when that arm was written, so it was
 * unreachable rather than broken — but `elements/glyph-lib.ts` hands every future glyph an
 * `arcSeg` factory, so it is reachable now. `r` and `sweep` are invariant under a rotation:
 * the radius is a length, and a rotation preserves orientation so the sense of travel from
 * start to end is unchanged.
 *
 * The traversal is `glyph-lib.ts`'s `mapSceneNode` — shared with the reflection
 * `mirrorNode` — whose switch is **exhaustive with no `default`** on purpose, the same guard
 * `pdf.ts`'s `drawNode` grew after poché fell through its missing one. A new `ScenePrim`
 * variant fails the typecheck there instead of being silently passed through unrotated.
 *
 * Exported for `test/furniture-rotate.test.ts` only — it is NOT on `src/index.ts`, so this
 * is not a public-surface change. The test needs it directly because no shipped glyph emits
 * an arc yet, and asserting the arc rule through a glyph that does not draw one is how the
 * gap survived in the first place.
 */
/**
 * An uncatalogued piece's label (card AL4): the text centred on the piece at the furniture-label
 * size, or `null` when it fits the piece in no direction. "Fits" means within the piece's footprint
 * as the sheet draws it (`size`, already quarter-turned), at the WIDER of the two widths a text is
 * measured by: the shared estimate the label passes and `W_ANNOTATION_OVERLAP` box a text with
 * ({@link textExtent}, 0.62 em a character) and the width it can draw ({@link inkExtent}, the faces'
 * own advances, a full em for a CJK character), by the size. So both the box every pass reads and
 * the ink stay inside the piece: `MMWW` is wider in ink than estimated, CJK wider still.
 *
 *  1. Upright, when it fits so: the label as it was always drawn, byte for byte.
 *  2. Else turned a quarter along the piece, when the piece is taller than it is wide and the
 *     label fits along its length. It reads bottom to top (`rotate -90`), the way a drawing's
 *     vertical text reads from the sheet's right-hand edge, whatever the piece's `rotate` or
 *     `mirror`: text is never mirrored, so a reflected piece draws the same label (no glyph gains
 *     handedness, `test/glyph-chirality.test.ts`).
 *  3. Else nothing: the label is never set below the furniture-label size, the smallest lettering
 *     the sheet draws (ruling AL-D2). It stays in `describe()`, which reads the plan, not the
 *     drawing.
 *
 * Either text stands wholly inside the footprint, so the ink stays within `bounds()`.
 */
export function furnitureLabelPrim(
  label: string,
  centre: Point,
  size: { w: number; h: number },
  furnFont: number,
  ring?: readonly Point[],
): Extract<ScenePrim, { t: "text" }> | null {
  const prim: Extract<ScenePrim, { t: "text" }> = {
    t: "text",
    at: centre,
    value: label,
    size: furnFont,
    anchor: "middle",
    baseline: "central",
  };
  const { w: estimate, h } = textExtent(prim);
  const w = Math.max(estimate, inkExtent(prim).w);
  const fits = (width: number, height: number): boolean =>
    width <= size.w &&
    height <= size.h &&
    (!ring || rectInsidePolygon({ x: centre.x - width / 2, y: centre.y - height / 2, w: width, h: height }, ring));
  if (fits(w, h)) return prim;
  if (size.h > size.w && fits(h, w)) return { ...prim, rotate: -90 };
  return null;
}

export function rotateNode(n: SceneNode, c: Point, deg: number): SceneNode {
  const rp = (p: Point): Point => rotatePoint(p, c, deg);
  // A rotation preserves orientation: every `sweep` (an arc prim's, a path's arc edges')
  // is unchanged, and only the POINTS move.
  return mapSceneNode(n, rp, false);
}

/** The furthest a misspelt furniture word may be from the kind it names, in added or dropped
 *  characters: the most {@link nearEdits} ever allows, and what the index below is built for. */
const NEAR_EDITS = 2;

/** The longest word that is reported only as a kind in another case (`WC`), never as near one. */
const TINY_WORD = 4;

/** The longest word that may be only one added or dropped character from the kind it names. */
const SHORT_WORD = 6;

/**
 * How far `word` may be from a kind and still be reported (RM1.4 review M2), relative to its
 * length, counted in added or dropped characters ({@link indelDistance}, so a changed letter costs
 * two): none for a word of {@link TINY_WORD} characters or fewer, one up to {@link SHORT_WORD},
 * {@link NEAR_EDITS} for a longer one. A changed letter turns an ordinary short word into a kind
 * (`rack`/`rock`, `ladder`/`larder`), and so does one added letter on a word of four (`cart`/`car`),
 * which says nothing about a slip; one dropped or doubled letter on a longer word is one (`tables`,
 * `bath_tub`, `grand_pianno`).
 */
const nearEdits = (word: string): number => (word.length <= TINY_WORD ? 0 : word.length <= SHORT_WORD ? 1 : NEAR_EDITS);

/**
 * Every word `furniture` knows (the drawn families and the catalogue, aliases included), and an
 * index from each string reached by deleting at most {@link NEAR_EDITS} characters from one of them
 * to the words it came from, in catalogue order. Two words within `NEAR_EDITS` edits always share
 * such a string, so a lookup finds every candidate. Built once, on first use, from the catalogue
 * alone (never at module load: the two tables are imported, and import order is not this
 * module's to rely on); no source reaches it.
 */
interface KnownFurniture {
  set: ReadonlySet<string>;
  /** Each word's place in catalogue order, which breaks a tie between two equally near words. */
  rank: ReadonlyMap<string, number>;
  byDeletion: ReadonlyMap<string, readonly string[]>;
  maxLen: number;
}
let knownFurniture: KnownFurniture | undefined;

/** `w` and every string reached from it by deleting up to `n` characters, each once. */
function deletions(w: string, n: number): Set<string> {
  let level = new Set([w]);
  const out = new Set([w]);
  for (let k = 0; k < n; k++) {
    const next = new Set<string>();
    for (const s of level) for (let i = 0; i < s.length; i++) next.add(s.slice(0, i) + s.slice(i + 1));
    for (const s of next) out.add(s);
    level = next;
  }
  return out;
}

/** Every catalogued furniture and fixture kind (the parser's did-you-mean asks, AF2). */
export function furnitureKinds(): ReadonlySet<string> {
  return known().set;
}

function known(): KnownFurniture {
  if (!knownFurniture) {
    const set = new Set(FIXTURE_CATEGORIES);
    const byDeletion = new Map<string, string[]>();
    let maxLen = 0;
    for (const w of set) {
      maxLen = Math.max(maxLen, w.length);
      for (const d of deletions(w, NEAR_EDITS)) {
        const at = byDeletion.get(d);
        if (at) at.push(w);
        else byDeletion.set(d, [w]);
      }
    }
    knownFurniture = { set, rank: new Map([...set].map((w, i) => [w, i])), byDeletion, maxLen };
  }
  return knownFurniture;
}

/**
 * The catalogued word nearest `word` within {@link nearEdits} added or dropped characters (the
 * first in catalogue order on a tie), or null. A word allowed none, or longer than the longest
 * catalogued one by more than it is allowed, is near none and is not searched. Otherwise the search is charged to the step
 * meter BEFORE it runs, at the number of deletion strings it may look up (at most 1 + L, or
 * 1 + L + L(L-1)/2, for a word of L characters), which bounds the lookups and the distances that
 * follow.
 */
function nearestFurniture(word: string): string | null {
  const k = known();
  const limit = nearEdits(word);
  if (limit === 0 || word.length > k.maxLen + limit) return null;
  const n = word.length;
  chargeSteps(limit === 1 ? 1 + n : 1 + n + (n * (n - 1)) / 2);
  let best: string | null = null;
  let bestD = limit + 1;
  const seen = new Set<string>();
  for (const d of deletions(word, limit))
    for (const w of k.byDeletion.get(d) ?? []) {
      if (seen.has(w)) continue;
      seen.add(w);
      const dist = indelDistance(word, w);
      if (dist < bestD || (dist === bestD && best !== null && k.rank.get(w)! < k.rank.get(best)!)) {
        best = w;
        bestD = dist;
      }
    }
  return bestD <= limit ? best : null;
}

/**
 * `W_UNKNOWN_FURNITURE` (RM1.4, backlog U.3): an unlabelled piece whose word is no catalogued
 * kind but is one in another case or within {@link nearEdits} edits of one (`WC`,
 * `grand_pianno`). Furniture is open on purpose, so an unknown word stays legal and still draws
 * its rectangle; this only says so when the word looks like a slip. A piece with a `label` is a
 * custom one by intent and is never reported. Spanned on the kind word, it offers the nearest kind
 * as a rewrite of that word alone ({@link furnitureCategoryFix}, AF2), never auto-applied.
 */
function noteUnknownCategory(ctx: ResolveCtx, id: string, n: FurnitureNode): void {
  if (n.label !== undefined) return;
  const { set } = known();
  const category = n.category;
  if (set.has(category)) return;
  const lower = category.toLowerCase();
  const near = set.has(lower) ? lower : nearestFurniture(category);
  if (near === null) return;
  const span = wordSpanOf(n) ?? n.span;
  ctx.diag({
    severity: "warning",
    code: "W_UNKNOWN_FURNITURE",
    message: n.polygon
      ? `Furniture "${id}" is ${an(`"${category}"`)}, which is not a catalogued kind, so the checks that go by kind leave its outline out — did you mean "${near}"?`
      : `Furniture "${id}" is ${an(`"${category}"`)}, which is not a catalogued kind, so it draws as a blank rectangle — did you mean "${near}"?`,
    hints: [
      n.polygon
        ? `Write \`furniture ${near} polygon …\` so the checks for ${an(near)} read it, or add a \`label\` if "${category}" is a piece of your own.`
        : `Write \`furniture ${near} …\` for the catalogued symbol, or add a \`label\` if "${category}" is a piece of your own.`,
    ],
    ...(span ? { span } : {}),
    ...fixesFrom(categoryFix(ctx, n, near)),
  });
}

/**
 * Built once per parse node per storey's {@link ResolveCtx} (a looped piece shares its node, so a
 * loop does not multiply it) and charged to the step meter by its statement's source length before
 * it is built. The fix was a reprint of the statement when that charge was set; it is the kind word
 * alone since AF2, and the charge, an upper bound, is kept so no plan's step count moves. Keyed on
 * the ctx, so the charge never depends on an earlier compile.
 */
const CATEGORY_FIXES = new WeakMap<ResolveCtx, Map<FurnitureNode, ReturnType<typeof furnitureCategoryFix>>>();

function categoryFix(ctx: ResolveCtx, n: FurnitureNode, near: string): ReturnType<typeof furnitureCategoryFix> {
  let byNode = CATEGORY_FIXES.get(ctx);
  if (!byNode) {
    byNode = new Map();
    CATEGORY_FIXES.set(ctx, byNode);
  }
  const cached = byNode.get(n);
  if (cached !== undefined) return cached;
  chargeSteps(1 + (n.span ? n.span.end - n.span.start : 0));
  const fix = furnitureCategoryFix(wordSpanOf(n), near);
  byNode.set(n, fix);
  return fix;
}
