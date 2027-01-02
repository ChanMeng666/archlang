/** `room [id=] (at (x,y) | DIR ref [align E] [gap n]) size WxH [label "…"]`
 *  or `room [id=] polygon (x,y) (x,y) (x,y) … [label "…" [at (x,y)]]`
 *  or `room [id=] circle at (cx,cy) radius R [label "…"]`
 *  — floor fill + label + computed area. The absolute `at` path is the default;
 *  the relational clause is resolved to absolute coords in `placeRelational`; the
 *  `polygon` form carries its own vertex ring and derives `at`/`size` as the
 *  ring's bounding box, so every rect-shaped consumer still sees a sane extent; the
 *  `circle` form adds an exact centre+radius, a tessellated ring for the grid
 *  layer, and that same derived bounding box. A `polygon` ring with `arc` edges (card ARC2)
 *  carries its exact edges beside its tessellation, whose vertices it charges to the step meter
 *  (one step each) before it builds them. */

import { drawnLabelPoint } from "../label-anchor.js";
import type {
  ExprPoint,
  FloorBoards,
  FloorClause,
  Point,
  RelAlign,
  RelDir,
  RoomEdge,
  RoomFaceClass,
  RoomNode,
  UseKind,
  WallArcNode,
} from "../ast.js";
import {
  AXIS_ALIGNS,
  REL_ALIGNS,
  REL_DIR_AXIS,
  OUTDOOR_KINDS,
  REL_DIRS as REL_DIR_LIST,
  ROOM_EDGES,
  ROOM_FACE_CLASSES,
  USE_KINDS,
  relAlignCounterpart,
} from "../ast.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import type { Expr } from "../expr.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, RenderCtx, ResolveCtx, TransformCtx } from "../registry.js";
import { failExpected, failNear, missingClause, readClauses, type TailClause } from "../clause-order.js";
import { PLAIN_SHEET_TEXT, type SheetText } from "../sheet-text.js";
import type { RenderSizes, SceneNode, ScenePrim } from "../scene.js";
import type { RBoards, RelConstraint, RRoom } from "../ir.js";
import { chargeSteps, closest, MAX_EVAL_STEPS } from "../expr.js";
import { fixesFrom, ownStatement, roomAlignAxisFix, roomAlignFix } from "../fix-producers.js";
import { noteIdUse, recordWordSpan, wordSpanOf } from "../id-spans.js";
import { type ClearEdge, type ClearInput, recordClearInput, refuseClear, SHARED_EDGE } from "../room-clear.js";
import {
  ARC_STEP_DEG,
  type Arc,
  arcExtremes,
  arcFromChord,
  arcParamAt,
  distPointToArc,
  minArcRadius,
} from "../geometry/arc.js";
import { type EdgeLoop, edgeEnd, edgeIsNull, edgeStart, loopAreaFrom, loopBBox } from "../geometry/band.js";
import { toPathLoop } from "../geometry/joinery.js";
import {
  ringArcMaxChordAngle,
  ringArcVertexCount,
  ringOfCircle,
  ringOfEdges,
  roomRing,
} from "../geometry/room-ring.js";
import { boxesMeet, curveCrossings, curvesOfLoop, netAreaPairWork, ON_MM } from "../analyze/net-area.js";
import { onFace } from "../analyze/connectors.js";
import { ROOM_CONTAINMENT_SLACK_MM } from "../analyze/rooms.js";
import { arcRadiusAdvice, readArcClause } from "./wall.js";
import { distPointToSegment, effectiveVertices, polygonBounds, polygonSelfIntersects } from "../geometry/polygon.js";
import { roomStamp, type StampContext } from "../room-stamp.js";
import { fmt3, fmtMessage, fmtOutOfRange, MODEL_RANGE_MM, outOfRangeDiagnostic, plainDigits } from "../num-format.js";
import {
  noteMetres,
  noteRingMetres,
  notePointSnap,
  noteSnap,
  noteSnapLength,
  noteSnapSummary,
  noteSquare,
  parseSnapLength,
  roomSizeLooksMetric,
  type VertexSnap,
} from "../ir/silent-accepts.js";
import {
  BOARDS_CLAUSE_WORDS,
  BOARDS_MATERIAL,
  BOARDS_SIZE_STOP_WORDS,
  boardsPatternId,
  boardsPitchPrints,
  boardsSeamCount,
  boardsSeamPoint,
  FLOOR_MATERIALS,
  type FloorMaterial,
  floorHatch,
  hatchId,
  isFloorMaterial,
  MAX_HATCH_SEGMENTS,
  MIN_BOARDS_PITCH_MM,
} from "../hatches.js";
import { LABEL_AREA_DROP, LABEL_LINE_PITCH, LABEL_NAME_RISE } from "../text-layout.js";
import { floorOffsetClause, resolveFloorOffset } from "../floor-offset.js";
import type { Theme } from "../theme.js";
import type { FixtureMaterial } from "./fixtures-glyphs.js";
import { parseHexColor, splitAlpha } from "./glyph-lib.js";

const REL_DIRS: ReadonlySet<string> = new Set<RelDir>(REL_DIR_LIST);

/** A point of a room's shape, its written span kept beside it: what a lint fix rewrites to move an edge. */
function shapePoint(ctx: ParseCtx): ExprPoint {
  const { start } = ctx.peek();
  const p = ctx.parsePoint();
  recordWordSpan(p, ctx.spanFrom(start));
  return p;
}

/**
 * The material whose tint a room's floor is washed in when its author wrote one of these floor
 * words (card RM8.7, ruling RM-D28, ADR 0023's 2026-11-12 amendment): a theme with `materialTints`
 * (only `rendered` ships one) paints the floor polygon in that material's tint moved
 * {@link FLOOR_TINT_MIX} of the way from `roomFill`. The four older words take no wash, so no plan
 * written before them changes under any theme; a theme without tints draws `roomFill` as before.
 * The words name the materials `rendered` already colours furniture in: one material, one hue.
 */
export const FLOOR_TINT_MATERIAL: Readonly<Partial<Record<FloorMaterial, FixtureMaterial>>> = {
  timber: "wood",
  carpeting: "wool",
  stone: "stone",
};

/**
 * How far a floor's wash moves from `roomFill` toward its material's tint, as an exact fraction
 * `[p, q]`. RM-D28's hard condition is that the floor pattern's ink (`pocheHatch`) keeps at least
 * 2.0:1 against the wash; the full tints give 1.66 to 1.87:1 under `rendered`, a third of the way
 * gives `timber` #f8f2e7 at 2.063:1, `stone` #f7f5f1 at 2.111:1 and `carpeting` #faf6f0 at 2.135:1.
 * `test/room-floor.test.ts` measures it for every shipped theme that has tints, so a theme given
 * `materialTints` later is held to the same floor. An odd denominator, as `SYMBOL_INK_MIX`'s, so
 * the per-channel rounding has no tie to break.
 */
export const FLOOR_TINT_MIX: readonly [number, number] = [1, 3];

/**
 * A room's floor colour: `roomFill`, or under a theme with tints the wash of its `floor` word's
 * material ({@link FLOOR_TINT_MATERIAL}). A colour with alpha digits (`#rgba`, `#rrggbbaa`) mixes by
 * its red, green and blue, and the wash keeps the alpha digits of `roomFill`, as `symbolInk` keeps
 * its stroke's. Either colour unparseable (an author's room colour by name, a tint that is no hex)
 * or wholly transparent keeps `roomFill`: nothing to mix, and no guess.
 */
export function roomFloorFill(theme: Theme, floor: FloorMaterial | undefined): string {
  const material = floor === undefined ? undefined : FLOOR_TINT_MATERIAL[floor];
  const raw: unknown = theme.materialTints;
  if (material === undefined || typeof raw !== "object" || raw === null || !Object.hasOwn(raw, material))
    return theme.roomFill;
  const tint = (raw as Record<string, unknown>)[material];
  const [tRgb, tintAlpha] = splitAlpha(typeof tint === "string" ? tint : "");
  const [fRgb, alpha] = splitAlpha(theme.roomFill);
  const t = parseHexColor(tRgb);
  const f = parseHexColor(fRgb);
  if (!t || !f || tintAlpha === "00" || alpha === "00") return theme.roomFill;
  const [p, q] = FLOOR_TINT_MIX;
  const hex = (i: 0 | 1 | 2): string =>
    Math.round((f[i] * (q - p) + t[i] * p) / q)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(0)}${hex(1)}${hex(2)}${alpha}`;
}

/**
 * The wash a room floored in `floor` really takes under `theme`, or `undefined` when it takes none:
 * {@link roomFloorFill} where that differs from `roomFill`. Only then may a flat stand-in for the
 * floor's pattern show the room's colour instead of its pattern (card RM8.7b: the PDF and the legend
 * swatch); with no wash (every theme but `rendered`, an older word) they draw it as they always did.
 */
export function floorWash(theme: Theme, floor: string): string | undefined {
  if (!isFloorMaterial(floor)) return undefined;
  const fill = roomFloorFill(theme, floor);
  return fill === theme.roomFill ? undefined : fill;
}
const REL_ALIGN_SET: ReadonlySet<string> = new Set<RelAlign>(REL_ALIGNS);
export const USE_SET: ReadonlySet<string> = new Set<UseKind>(USE_KINDS);

/**
 * Words an author reaches for after `uses` that name ground OUTSIDE the building, which
 * ArchLang draws as an `outdoor <kind>` surface rather than as a room (backlog U.6). Every
 * {@link OUTDOOR_KINDS} word maps to itself (derived, so a new kind joins without an edit);
 * a synonym that is not a kind maps to the kind `docs/language-reference.md` draws it as
 * (its outdoor example: `outdoor lawn … label "Garden"`, `outdoor balcony … label "Terrace"`),
 * and a word with no such source gets no hint (backlog RR.5). Read case-blind. Exported so a
 * test ties each synonym (an entry whose word is not its kind) to that example.
 */
export const OUTDOOR_USE_NEAR_MISS: ReadonlyMap<string, string> = new Map<string, string>([
  ...OUTDOOR_KINDS.map((k): [string, string] => [k, k]),
  ["terrace", "balcony"],
  ["garden", "lawn"],
]);

/**
 * The one wording of the "no valid room use after `uses`" parse error. When the offending word is
 * an outdoor surface (`uses balcony`), the message names the element that draws it.
 */
function roomUsesExpected(type: string, found: string): string {
  const base = `Expected one or more room uses (${USE_KINDS.join("|")}) after "uses" but found ${found ? `"${found}"` : "end of input"}`;
  const outdoor = roomUsesOutdoorHint(type, found, `"${found}"`);
  return outdoor ? `${base}; ${outdoor}` : base;
}

/**
 * `uses <kind> [<kind> …]`, in a strip or out of one: contiguous use words, which never collide
 * with a following statement keyword, at least one. A wrong first word is reported, and the line is
 * skipped up to a clause of the room, the next statement or a brace, so the room stays: a dropped
 * room would make every later mention of it an error of its own, each with advice for a name that
 * was never declared (RM9.832).
 */
export const usesClause = (ctx: ParseCtx, node: { uses?: UseKind[] }): TailClause => ({
  word: "uses",
  rank: 2,
  read: (keep) => {
    let { line } = ctx.next();
    const uses: UseKind[] = [];
    let t = ctx.peek();
    for (; t.type === "ident" && USE_SET.has(t.value); t = ctx.peek()) uses.push(ctx.next().value as UseKind);
    if (uses.length) {
      if (keep) node.uses = uses;
      return;
    }
    try {
      failNear(ctx, roomUsesExpected(t.type, t.value), USE_KINDS);
    } catch (e) {
      ctx.diag((e as { diagnostic: Diagnostic }).diagnostic);
    }
    // A wrong word wrapped onto the next line goes too, unless that line assigns or calls it.
    if (!/equals|lparen/.test(ctx.peek(1).type)) line = t.line;
    for (
      ;
      t.line === line &&
      !/curly|eof/.test(t.type) &&
      !(t.type === "ident" && (/^(label|floor|size|clear|faces)$/.test(t.value) || ctx.isStatementStart(t.value)));
      t = ctx.peek()
    )
      ctx.next();
  },
});

/**
 * The hint for an outdoor word that directly follows a valid `uses` list (`uses living
 * balcony`), else `undefined`. The list simply ends before such a word, so the room is kept;
 * the parser adds this only to the error the word ALREADY raises where the next statement
 * (or a strip's next `room`) should start (backlog RR.5). The same word anywhere else (an
 * assignment, a component call, a plugin keyword) parses as before.
 */
export function roomUsesOutdoorHint(type: string, found: string, what = `"${found}" after "uses"`): string | undefined {
  const kind = type === "ident" ? OUTDOOR_USE_NEAR_MISS.get(found.toLowerCase()) : undefined;
  return kind && `${what} is not a room use: draw it as its own \`outdoor ${kind}\` surface outside the room`;
}

/** The axis sentence both `align` diagnostics end on, rendered from {@link AXIS_ALIGNS}
 *  rather than retyped per branch — the rule and its two prose spellings have one owner,
 *  so adding an edge or an axis cannot leave a hint quietly out of date. */
const axisHint = (dir: RelDir): string => {
  const axis = REL_DIR_AXIS[dir];
  const [places, cross] = axis === "v" ? ["horizontal", "vertical"] : ["vertical", "horizontal"];
  return `\`${dir}\` places on the ${places} axis, so the cross axis is ${cross}: \`${AXIS_ALIGNS[axis].join("|")}\`.`;
};

/**
 * Where a room's label + area text are anchored, before any obstacle-aware
 * relocation: the author's `label … at (x,y)` when written (it always wins), else the
 * room centre for a rectangle, the circle's centre, or the area CENTROID for a polygon
 * — via {@link polygonLabelPoint}, which returns the centroid itself whenever the
 * centroid is legal, so a convex ring's bytes are untouched. While a storey is drawn the search is
 * charged to the drawing's meter (`drawnLabelPoint`, `src/label-anchor.ts`).
 *
 * Exported because the label-relocation post-pass (`src/label-placement.ts`) must know
 * the exact incumbent point in order to measure the translation it applies, and a second
 * copy of this expression would be a silent divergence: the anchor and the thing that
 * moves it have to agree about where the label started.
 */
export function roomLabelAnchor(r: RRoom): Point {
  return (
    r.labelAt ??
    (r.circle ? r.circle.c : r.poly ? drawnLabelPoint(r.poly) : { x: r.at.x + r.size.w / 2, y: r.at.y + r.size.h / 2 })
  );
}

/** The area and optional clear size move as one label. Sheet fit measures the added
 * line at the same anchor and type size, leaving the existing area out of its width. */
export function roomStampPrim(
  r: RRoom,
  centre: Point,
  sizes: RenderSizes,
  text: SheetText,
  stamp: string,
): Extract<ScenePrim, { t: "text" }> {
  const size = sizes.areaFont;
  const clear = r._clearSize;
  const pitch = size * LABEL_LINE_PITCH;
  const line = clear && `${text.num(clear[0])} × ${text.num(clear[1])} mm`;
  const y = centre.y + (r.label ? sizes.roomFont * LABEL_AREA_DROP : 0);
  return {
    t: "text",
    at: { x: centre.x, y: line && r.label ? y + pitch / 2 : y },
    value: line ? `${stamp} ${line}` : stamp,
    size,
    anchor: "middle",
    baseline: "central",
    ...(line ? { block: { lines: [stamp, line], pitch } } : {}),
  };
}

/**
 * The one wording of `W_ROOM_LABEL_OUTSIDE`, shared by all three room shapes. Only the
 * containment TEST differs between them (a rectangle's four half-planes, a circle's
 * radius, a polygon's crossing count); the advisory itself must read identically, since
 * an agent keys off the code and a human off the sentence.
 */
export function labelOutsideDiag(id: string, labelAt: Point, span: Span | undefined): Diagnostic {
  return {
    severity: "warning",
    message: `Room "${id}" pins its label at (${fmtMessage(labelAt.x)}, ${fmtMessage(labelAt.y)}), which is outside the room`,
    code: "W_ROOM_LABEL_OUTSIDE",
    span,
  };
}

/**
 * `W_ROOM_LABEL_OUTSIDE` for a RECTANGULAR room whose author pinned the label off its own
 * floor — or `undefined` when there is nothing to report.
 *
 * Exported because a rectangle is the one room form whose floor is not known when the
 * element resolves: a relational room (`right-of kitchen`) carries a placeholder `at`
 * until {@link import("../layout.js").placeRelational} computes the real one, so that
 * pass is the earliest moment the test can be honest. Both call sites go through this
 * function rather than each writing the comparison, so the absolute and relational forms
 * cannot drift into disagreeing about what "outside" means.
 *
 * The boundary counts as INSIDE, matching the circle (`> rr`) and the polygon
 * (`pointInPolygon`, which admits its own edge): a pin on a wall face is a legitimate
 * drafting choice, not a mistake. A room that already failed `E_ROOM_SIZE` is skipped —
 * a zero-extent rectangle would report every pin as outside, which is one diagnostic
 * about a problem the author has already been told about.
 */
export function rectLabelOutsideDiag(r: RRoom): Diagnostic | undefined {
  const at = r.labelAt;
  if (!at || r.poly || r.circle) return undefined;
  if (!(r.size.w > 0 && r.size.h > 0)) return undefined;
  const outside = at.x < r.at.x || at.x > r.at.x + r.size.w || at.y < r.at.y || at.y > r.at.y + r.size.h;
  return outside ? labelOutsideDiag(r.id, at, r._labelAtSpan ?? r.span) : undefined;
}

/**
 * The clauses after a room's placement, which every room form shares, in any order and each once
 * (`src/clause-order.ts`): a rectangle's `size` (when `sized`), `label "…" [at (x,y)]`,
 * `floor <pattern>` and `uses <kind> …`. Each key lands on `node` as its clause is read, so a
 * plan in the old order (`size`, `label`, then `floor` and `uses` either way round) has the tree
 * it always had. Factored out so the rect and polygon forms can never drift apart.
 */
function parseTail(ctx: ParseCtx, node: RoomNode, start: number, sized = false): void {
  const clauses: TailClause[] = [
    {
      word: "label",
      rank: 1,
      read(keep) {
        ctx.next();
        const label = ctx.parseStringExpr();
        // `label "Gallery" at (x,y)` — an explicit anchor for the label + area text. Only
        // reachable after a label (the room's own `at` was consumed before the clauses).
        let labelAt: ExprPoint | undefined;
        let labelAtSpan: Span | undefined;
        if (ctx.isKeyword("at")) {
          const kw = ctx.next();
          labelAt = ctx.parsePoint();
          labelAtSpan = { start: kw.start, end: ctx.peek(-1).end };
        }
        if (!keep) return;
        node.label = label;
        if (labelAt) {
          node.labelAt = labelAt;
          node.labelAtSpan = labelAtSpan;
        }
      },
    },
    floorClause(ctx, 2, node),
    floorOffsetClause(ctx, 2, node),
    usesClause(ctx, node),
  ];
  // A word at the cursor that this room cannot take (`clear` beside `size` or on a ring, `faces`
  // without `clear`) is still read, so it is refused by name, but it is not looked for: a parse
  // error on the line lists only what the room could still have read.
  const wordAt = (w: string): boolean => ctx.peek().type === "ident" && ctx.peek().value === w;
  // `clear <W>x<D>` (ADR 0039) stands where `size` does, on the room's own line with its value, so
  // a `clear(…)` call or a `clear = …` on the next line stays that statement. A rectangle without
  // `size` never parsed, so the word is free there; on a ring or a circle it reads only before a
  // `WxD` literal.
  clauses.unshift(
    {
      word: "clear",
      rank: 0,
      at: () =>
        (sized && node.size === undefined ? ctx.isKeyword("clear") : wordAt("clear")) &&
        ctx.peek(-1).line === ctx.peek().line &&
        ctx.peek(1).line === ctx.peek().line &&
        // Beside a `size`, on a ring or on a circle the line parsed before: only a `WxD` literal
        // makes the word the clause there, so `size 4000x3000 clear(2000)` stays a call.
        (sized && node.size === undefined ? ctx.peek(1).type !== "equals" : ctx.peek(1).type === "dimension"),
      startsStatement: () => ctx.isStatementStart("clear"),
      read(keep) {
        ctx.next();
        const clearStart = ctx.peek().start;
        const clear = ctx.parseDimensions();
        const clearSpan = ctx.spanFrom(clearStart);
        if (!keep) return;
        node.clear = clear;
        node.clearSpan = clearSpan;
      },
    },
    {
      // `faces <edge> partition|exterior`: all three words on the room's line, so `faces = 2`,
      // a component named `faces` and a `dim faces …` on the next line stay what they were.
      word: "faces",
      rank: 0,
      repeats: true,
      at: () =>
        (node.clear !== undefined ? ctx.isKeyword("faces") : wordAt("faces")) &&
        ctx.peek(-1).line === ctx.peek().line &&
        ctx.peek(1).line === ctx.peek().line &&
        ctx.peek(2).line === ctx.peek().line &&
        (ROOM_EDGES as readonly string[]).includes(ctx.peek(1).value) &&
        (ROOM_FACE_CLASSES as readonly string[]).includes(ctx.peek(2).value),
      startsStatement: () => false,
      read() {
        const kw = ctx.next();
        const edge = ctx.next().value as RoomEdge;
        const as = ctx.next();
        node.faces ??= [];
        node.faces.push({ edge, as: as.value as RoomFaceClass, span: { start: kw.start, end: as.end } });
      },
    },
  );
  if (sized) {
    clauses.unshift({
      word: "size",
      rank: 0,
      // Owed until `clear` stands in for it.
      get required() {
        return node.clear === undefined;
      },
      read(keep) {
        ctx.next();
        const sizeStart = ctx.peek().start;
        const size = ctx.parseDimensions();
        const sizeSpan = ctx.spanFrom(sizeStart);
        if (!keep) return;
        node.size = size;
        node.sizeSpan = sizeSpan;
      },
    });
  }
  readClauses(ctx, "room", clauses);
  // A rectangle cannot leave its `size` out, unless `clear` gives it.
  if (sized && node.size === undefined && node.clear === undefined) {
    // `clear <W>x<D>` on the line below reads as a statement: say where the clause goes.
    if (wordAt("clear") && ctx.peek(1).type === "dimension")
      failNear(
        ctx,
        `Room "${node.id}" has no \`size <W>x<H>\`, and the \`clear\` on the next line is not read as its clause: write \`clear <W>x<D>\` on the room's own line`,
        ["size", "clear"],
        ctx.peek(),
        { start, end: ctx.peek(-1).end },
      );
    missingClause(ctx, { what: "room", id: node.id, start }, "size", "size <W>x<H>");
  }
}

/**
 * `floor <pattern>`, a clause of a room. The word may start a line, but its value stands on the word's line, so a
 * statement that starts with the word (`floor = 2`, `floor()`, `floor` alone) stays that statement.
 */
export function floorClause(ctx: ParseCtx, rank: number, node: { floor?: FloorClause }): TailClause {
  return {
    word: "floor",
    rank,
    at: () => ctx.isKeyword("floor") && ctx.peek(1).type === "ident" && ctx.peek(1).line === ctx.peek().line,
    read(keep) {
      ctx.next();
      const value = ctx.next();
      const boards = value.value === "boards" && boardsSizeAt(ctx, value.line) ? readBoards(ctx) : undefined;
      if (keep)
        node.floor = { word: value.value, span: { start: value.start, end: value.end }, ...(boards ? { boards } : {}) };
    },
  };
}

/** What joins a name to the rest of a size (`BW*2 x 7000`): no statement begins with a name and one of these. */
const SIZE_GOES_ON: ReadonlySet<string> = new Set(["star", "slash", "percent", "plus", "minus"]);

/**
 * `floor boards` goes on with a board size, on its own line: a number, a `WxL` literal, a
 * parenthesised or negated expression, or a name that is no clause word, no statement keyword and
 * not the start of an assignment. Anything else leaves `boards` the bare word it always was (an
 * unknown floor, `W_UNKNOWN_MATERIAL`), so `… floor boards room id=b …` still reads two rooms. The size may
 * also start the next line, where a name is one only with an `x` or an operator after it, and is no
 * element's keyword: any other name there begins a statement.
 */
function boardsSizeAt(ctx: ParseCtx, line: number): boolean {
  const t = ctx.peek();
  if (t.type === "number" || t.type === "dimension" || t.type === "lparen" || t.type === "minus") return true;
  // The room's own `clear <W>x<D>` and `faces <edge> <class>` (neither could follow as a board size:
  // a name there goes on with `x`), so a binding of either name is still a board's width.
  const after = ctx.peek(1);
  if (
    t.value === "clear" &&
    (after.type === "dimension" || after.type === "number" || (after.type === "ident" && after.value !== "x"))
  )
    return false;
  if (t.value === "faces" && (ROOM_EDGES as readonly string[]).includes(ctx.peek(1).value)) return false;
  if (t.line !== line) {
    // `section x (…)` is the section named x: its keyword is contextual, so no statement start.
    if (ctx.isElementKeyword?.(t.value)) return false;
    if (!(after.type === "ident" && after.value === "x") && !SIZE_GOES_ON.has(after.type)) return false;
  }
  return (
    t.type === "ident" &&
    !BOARDS_SIZE_STOP_WORDS.has(t.value) &&
    !ctx.isStatementStart(t.value) &&
    ctx.peek(1).type !== "equals"
  );
}

/** `<w>x<l> [joint <gap>] [along x|y|<degrees>] [origin (x,y)]`, the cursor on the size. */
function readBoards(ctx: ParseCtx): FloorBoards {
  const sizeStart = ctx.peek().start;
  const size = ctx.parseDimensions();
  const out: FloorBoards = { size, sizeSpan: ctx.spanFrom(sizeStart) };
  const first = new Map<string, Span>();
  for (;;) {
    const kw = ctx.peek();
    const word = BOARDS_CLAUSE_WORDS.find((w) => ctx.isKeyword(w));
    if (word === undefined) return out;
    ctx.next();
    const valueStart = ctx.peek().start;
    let along: FloorBoards["along"];
    let joint: Expr | undefined;
    let origin: ExprPoint | undefined;
    if (word === "joint") joint = ctx.parseExpr();
    else if (word === "origin") origin = ctx.parsePoint();
    else if (ctx.isKeyword("x") || ctx.isKeyword("y")) along = ctx.next().value as "x" | "y";
    else along = ctx.parseExpr();
    const valueSpan = ctx.spanFrom(valueStart);
    const span = { start: kw.start, end: ctx.peek(-1).end };
    const firstSpan = first.get(word);
    if (firstSpan !== undefined) {
      ctx.diag({
        severity: "error",
        code: "E_DUP_CLAUSE",
        message: `\`${word}\` is written twice on this floor: each clause is written once`,
        span,
        relatedSpans: [{ span: firstSpan, message: `\`${word}\` first written here` }],
        hints: ["delete one of the two"],
      });
      continue;
    }
    first.set(word, span);
    if (joint !== undefined) {
      out.joint = joint;
      out.jointSpan = valueSpan;
    } else if (origin !== undefined) {
      out.origin = origin;
      out.originSpan = valueSpan;
    } else if (along !== undefined) {
      out.along = along;
      out.alongSpan = valueSpan;
    }
  }
}

/**
 * A rectangle room's written `size`, said out loud when it is not what is drawn (RM1.4): sides
 * that read as metres (`size 4x3`, `W_LENGTH_IN_METRES`), else a side `grid` moved
 * (`W_GRID_SNAPPED`); first, a side that is a binding times itself (`W_AREA_AS_LENGTH`, AF10 step
 * 2). Reports only; the room keeps the snapped size it always had.
 */
function noteRoomSize(
  ctx: ResolveCtx,
  id: string,
  exprs: { w: Expr; h: Expr },
  written: { w: number; h: number },
  word: "size" | "clear",
  span: Span | undefined,
): boolean {
  noteSquare(ctx, `Room "${id}"`, "a room's size", exprs.w, written.w, span, true);
  noteSquare(ctx, `Room "${id}"`, "a room's size", exprs.h, written.h, span, true);
  return (
    roomSizeLooksMetric([written.w, written.h]) &&
    noteMetres(ctx, `Room "${id}"`, word, [written.w, written.h], span, roomSizeLooksMetric)
  );
}

/**
 * A rectangle room's centreline size: its written `size`, or, for a room written `clear <W>x<D>`
 * (ADR 0039), the clear size plus half the wall each edge is taken to carry. The edge classes are
 * fixed here, before any geometry: an edge a relational placement names (the room's own, or
 * another room's that names this one) is a partition, every other one is exterior, and a `faces`
 * clause overrides either. The thicknesses are the ones the group's
 * `walls from rooms` will use ({@link ResolveCtx.wallsToCome}); it holds each assumption to the
 * wall it derives. The pair clauses are read from an index built once a group; each read is
 * charged before it runs.
 */
function rectSize(n: RoomNode, id: string, ctx: ResolveCtx): { size: { w: number; h: number }; clear?: ClearInput } {
  const exprs = n.size ?? n.clear!;
  const span = (n.size ? n.sizeSpan : n.clearSpan) ?? n.span;
  const c = { w: evaluateIn(ctx, exprs.w), h: evaluateIn(ctx, exprs.h) };
  const snapped = (w = c.w, h = c.h) => ({ w: ctx.snap(w), h: ctx.snap(h) });
  const invalid = ({ w, h }: typeof c): boolean => {
    if (w > 0 && h > 0) return false;
    ctx.diag({
      severity: "error",
      message: `Room "${id}" must have a positive size`,
      code: "E_ROOM_SIZE",
      span: n.span,
    });
    return true;
  };
  // The tape must be positive, but only the centreline size belongs on the grid.
  const size = n.size ? snapped() : c;
  const bad = invalid(size);
  const metres = noteRoomSize(ctx, id, exprs, c, n.size ? "size" : "clear", span);
  if (n.size) {
    if (!metres) noteSnap(ctx, `Room "${id}"`, "size", [c.w, c.h], [size.w, size.h], span);
    const extra = n.clearSpan ?? n.faces?.[0]?.span;
    if (extra) refuseClear(ctx, id, n.clear ? "it also has a `size`" : "`faces` needs `clear`", extra, true);
    return { size };
  }
  if (bad) return { size: snapped() };
  const walls = ctx.wallsToCome?.();
  // The plan's one `E_ELEMENT_LIMIT` says why there is no statement to read: not once more for each room (RM9.594).
  if (!walls && ctx.pastElementLimit) return { size: snapped() };
  if (!walls) {
    refuseClear(ctx, id, "it needs the wall thicknesses of a `walls from rooms` statement beside it", span);
    return { size: snapped() };
  }
  const named = walls.named?.get(id);
  chargeSteps(4 + (named?.size ?? 0) + (n.faces?.length ?? 0));
  const edges = {} as Record<RoomEdge, ClearEdge>;
  for (const e of ROOM_EDGES) edges[e] = { as: "exterior", thickness: walls.exterior };
  // An edge a placement names carries a partition: the pair's own thickness where every room
  // that names the edge agrees on one, else the statement's.
  const shared = (e: RoomEdge, others: readonly string[]): void => {
    chargeSteps(others.length);
    const ts = others.map((o) => walls.pairs.get(`${id} ${o}`) ?? walls.partition);
    edges[e] = { as: "partition", thickness: ts.every((t) => t === ts[0]) ? ts[0]! : walls.partition };
  };
  const own = n.rel && SHARED_EDGE[n.rel.dir];
  for (const [e, by] of named ?? []) shared(e, e === own ? [...by, n.rel!.ref] : by);
  if (own && !named?.has(own)) shared(own, [n.rel!.ref]);
  for (const f of n.faces ?? []) {
    const was = edges[f.edge];
    if (was.span) {
      refuseClear(ctx, id, `its ${f.edge} edge has two \`faces\` clauses`, f.span, true);
      continue;
    }
    edges[f.edge] = {
      as: f.as,
      thickness: f.as === "exterior" ? walls.exterior : was.as === f.as ? was.thickness : walls.partition,
      span: f.span,
    };
  }
  for (const e of ROOM_EDGES) {
    const t = edges[e].thickness;
    // A thickness that reads a room datum is not known before the rooms are placed.
    if (Number.isNaN(t)) {
      refuseClear(
        ctx,
        id,
        `the ${edges[e].as} thickness of \`walls from rooms\` for its ${e} edge is not known before the rooms are placed`,
        span,
      );
      return { size: snapped() };
    }
    // One the statement itself refuses (its own report) adds nothing here.
    if (!(t > 0)) edges[e].thickness = 0;
  }
  const written = [
    c.w + (edges.left.thickness + edges.right.thickness) / 2,
    c.h + (edges.top.thickness + edges.bottom.thickness) / 2,
  ] as const;
  const centre = snapped(written[0], written[1]);
  if (invalid(centre)) return { size: centre };
  noteSnap(ctx, `Room "${id}"`, "centreline size", written, [centre.w, centre.h], span);
  return { size: centre, clear: { edges, span } };
}

/** A written `floor_offset`, resolved onto the room; omitted stays absent. */
export function offsetOf(n: RoomNode, id: string, ctx: ResolveCtx): Pick<RRoom, "floorOffset"> {
  const v = resolveFloorOffset(n, id, ctx);
  return v === undefined ? {} : { floorOffset: v };
}

/** A room's `floor` word held to the patterns; another is `W_UNKNOWN_MATERIAL` and draws none. */
export function floorOf(n: RoomNode, ctx: ResolveCtx): Pick<RRoom, "floor" | "boards"> {
  if (n.floor === undefined) return {};
  if (n.floor.boards !== undefined) {
    const boards = boardsOf(n.floor.boards, ctx);
    return boards ? { boards } : {};
  }
  if (isFloorMaterial(n.floor.word)) return { floor: n.floor.word };
  const hint = closest(n.floor.word, [...FLOOR_MATERIALS]);
  ctx.diag({
    severity: "warning",
    message: `Unknown floor "${n.floor.word}" (known: ${FLOOR_MATERIALS.join(", ")}); drawing no pattern`,
    code: "W_UNKNOWN_MATERIAL",
    span: n.floor.span,
    ...(hint ? { hints: [`Did you mean "${hint}"?`] } : {}),
  });
  return {};
}

/**
 * A `floor boards` field's measures, evaluated and held to their domains: a positive width and
 * length, a joint of zero or more, a finite direction. A measure out of its domain is
 * `E_FLOOR_BOARDS` at its own span, and the room then draws no boards. The origin's range is
 * the room's {@link RoomDef.measures}, so `checkNumberDomain` holds it with every other point.
 */
function boardsOf(b: FloorBoards, ctx: ResolveCtx): RBoards | undefined {
  const width = ctx.evaluate(b.size.w);
  const length = ctx.evaluate(b.size.h);
  const joint = b.joint === undefined ? 0 : ctx.evaluate(b.joint);
  const along = b.along === undefined ? 0 : b.along === "x" ? 0 : b.along === "y" ? 90 : ctx.evaluate(b.along);
  const origin = b.origin === undefined ? { x: 0, y: 0 } : ctx.evalPt(b.origin);
  const bad = (what: string, value: number, span: Span): undefined => {
    ctx.diag({
      severity: "error",
      code: "E_FLOOR_BOARDS",
      message: `Floor boards: ${what} is ${value > MODEL_RANGE_MM ? fmtOutOfRange(value) : fmtMessage(value)}`,
      span,
    });
    return undefined;
  };
  const limit = MODEL_RANGE_MM;
  if (!(width > 0)) return bad("the board width, which must be positive,", width, b.sizeSpan);
  if (width > limit) return bad(`the board width, which must be at most ${fmt3(limit)} mm,`, width, b.sizeSpan);
  if (!(length > 0)) return bad("the board length, which must be positive,", length, b.sizeSpan);
  if (length > limit) return bad(`the board length, which must be at most ${fmt3(limit)} mm,`, length, b.sizeSpan);
  if (!(joint >= 0)) return bad("the joint, which must be zero or more,", joint, b.jointSpan ?? b.sizeSpan);
  if (joint > limit)
    return bad(`the joint, which must be at most ${fmt3(limit)} mm,`, joint, b.jointSpan ?? b.sizeSpan);
  if (!Number.isFinite(along))
    return bad("the direction, which must be a finite angle,", along, b.alongSpan ?? b.sizeSpan);
  // A pitch the SVG's two or the DXF's four decimals print as 0 draws no field.
  if (!boardsPitchPrints(width + joint))
    return bad(`the pitch, which must be at least ${MIN_BOARDS_PITCH_MM} mm to print,`, width + joint, b.sizeSpan);
  // A half-turn draws the same parallel lines: one angle in [0, 180).
  const angle = ((along % 180) + 180) % 180;
  // The origin, and the seam the DXF lays its lines from half a pitch off it, stay in the range
  // here, in the room's own frame: a component placed back into range does not excuse them.
  const seam = boardsSeamPoint({ angle, origin }, width + joint);
  const inRange = (p: Point): boolean => Math.abs(p.x) <= limit && Math.abs(p.y) <= limit;
  if (!inRange(origin) || !inRange(seam)) {
    const off = [origin.x, origin.y, seam.x, seam.y].reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    ctx.diag(
      outOfRangeDiagnostic(
        `Floor boards: the origin, or the seam half a pitch beside it, reaches ${fmtOutOfRange(off)} mm, outside the modelling range of ±${fmt3(limit)} mm`,
        b.originSpan ?? b.sizeSpan,
      ),
    );
    return undefined;
  }
  return { width, length, joint, angle, origin };
}

/**
 * A board field that would draw more seams over its room than a DXF reader takes in one HATCH
 * (`MAX_HATCH_SEGMENTS`) is refused, `E_FLOOR_BOARDS` at its size, never thinned: the room then draws
 * no boards. The count is the ring's extent across the boards over the pitch, so a relational room,
 * whose corner is not yet known, is counted the same. Returns the room it was given.
 */
export function boardsWithinBound(room: RRoom, n: RoomNode, ctx: ResolveCtx): RRoom {
  const b = room.boards;
  if (b === undefined) return room;
  const pitch = b.width + b.joint;
  const ring = roomRing(room);
  // The count reads every vertex of the ring: charged to the step meter before it runs.
  chargeSteps(ring.length);
  const seams = boardsSeamCount(b, ring);
  if (seams <= MAX_HATCH_SEGMENTS) return room;
  ctx.diag({
    severity: "error",
    code: "E_FLOOR_BOARDS",
    message: `Floor boards: a pitch of ${fmtMessage(pitch)} mm draws about ${fmtMessage(Math.ceil(seams))} seams over room "${room.id}", more than the ${MAX_HATCH_SEGMENTS} one hatch may hold`,
    span: n.floor?.boards?.sizeSpan ?? n.span,
  });
  delete room.boards;
  return room;
}

/**
 * A board direction (degrees clockwise from +x, y down) carried through a frame: the frame's linear
 * part read off two unit steps (a frame is an integer isometry, so they are exact), the direction's
 * cosine and sine exact on the quarter turns, and the image back in [0, 180).
 */
function boardsAngleThrough(angle: number, t: TransformCtx): number {
  const o = t.point({ x: 0, y: 0 });
  const ex = t.point({ x: 1, y: 0 });
  const ey = t.point({ x: 0, y: 1 });
  const q = ((angle % 360) + 360) % 360;
  const [c, s] = q === 0 ? [1, 0] : q === 90 ? [0, 1] : [Math.cos((q * Math.PI) / 180), Math.sin((q * Math.PI) / 180)];
  const dx = c * (ex.x - o.x) + s * (ey.x - o.x);
  const dy = c * (ex.y - o.y) + s * (ey.y - o.y);
  const deg = dy === 0 ? 0 : dx === 0 ? 90 : (Math.atan2(dy, dx) * 180) / Math.PI;
  return ((deg % 180) + 180) % 180;
}

/** A room's resolved relational clause, its reference id's span kept beside it (AF2), so the
 *  resolved room (and `resolve()`'s output) carries no new key. */
function relConstraint(rel: NonNullable<RoomNode["rel"]>, gap: number, span: Span | undefined): RelConstraint {
  const out: RelConstraint = { dir: rel.dir, ref: rel.ref, align: rel.align, gap, span };
  const refSpan = wordSpanOf(rel);
  noteIdUse("room", rel.ref, refSpan);
  if (refSpan) recordWordSpan(out, refSpan);
  return out;
}

export const room: ElementDef = {
  kind: "room",
  keyword: "room",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): RoomNode {
    const kw = ctx.eatKeyword("room");
    const id = ctx.parseIdOpt();
    let at: RoomNode["at"];
    let rel: RoomNode["rel"];
    // —— `polygon (x,y) (x,y) (x,y) …` — the explicit-ring form (no `size`). ——
    if (ctx.isKeyword("polygon")) {
      ctx.eatKeyword("polygon");
      const polygon: ExprPoint[] = [];
      // `arc (x,y) radius R [cw|ccw] [major]` (card ARC2): the wall body's own clause, read by
      // the wall's reader, written on the vertex the curved edge arrives at, so it cannot lead
      // the ring. `arcs[k]` is the edge from `polygon[k]` to `polygon[k + 1]`, as a wall's.
      const arcs: Array<WallArcNode | undefined> = [];
      while (ctx.isType("lparen") || ctx.isKeyword("arc")) {
        if (ctx.isType("lparen")) {
          polygon.push(shapePoint(ctx));
          continue;
        }
        const { to, arc } = readArcClause(ctx, polygon.length === 0);
        arcs[polygon.length - 1] = arc;
        polygon.push(to);
      }
      // A ring needs three written vertices, or two joined by an arc (a segment of a circle:
      // an `arc` always follows a vertex, so a curved ring has two).
      const curved = arcs.length > 0;
      if (!curved && polygon.length < 3) {
        ctx.fail(`A polygon room needs at least three vertices but found ${polygon.length}`, kw);
      }
      const node: RoomNode = { kind: "room", id, polygon, ...(curved ? { arcs } : {}), line: kw.line };
      parseTail(ctx, node, kw.start);
      return node;
    }
    // —— `circle at (cx,cy) radius R` — the circular-floor form (no `size`). ——
    if (ctx.isKeyword("circle")) {
      ctx.eatKeyword("circle");
      ctx.eatKeyword("at");
      const c = ctx.parsePoint();
      ctx.eatKeyword("radius");
      const r = parseSnapLength(ctx);
      const node: RoomNode = { kind: "room", id, circle: { c, r }, line: kw.line };
      parseTail(ctx, node, kw.start);
      return node;
    }
    // —— `from walls at (x,y)`: a room without a shape is an error, so the three words
    // together are this clause on whichever lines they stand. ——
    const from = ctx.peek();
    if (from.type === "ident" && from.value === "from" && ctx.peek(1).value === "walls" && ctx.peek(2).value === "at") {
      ctx.next();
      ctx.eatKeyword("walls");
      const clause = ctx.spanFrom(from.start);
      ctx.eatKeyword("at");
      const start = ctx.peek().start;
      const point = ctx.parsePoint();
      const node: RoomNode = {
        kind: "room",
        id,
        seed: { point, span: ctx.spanFrom(start), clauseSpan: clause },
        line: kw.line,
      };
      parseTail(ctx, node, kw.start);
      // Only an `at` on the same line: on the next one it may call a component of that name.
      if (node.clear || node.faces || (ctx.isKeyword("at") && ctx.peek().line === ctx.peek(-1).line))
        ctx.fail("A room from walls takes only one shape", from);
      return node;
    }
    if (ctx.isKeyword("at")) {
      ctx.eatKeyword("at");
      at = shapePoint(ctx);
    } else {
      // Relational clause: DIR REF [align EDGE] [gap EXPR].
      const dirTok = ctx.next();
      if (!REL_DIRS.has(dirTok.value)) {
        failExpected(
          ctx,
          `Expected "at" or a relational direction (${REL_DIR_LIST.join("|")}) but found "${dirTok.value}"`,
          // In the order the statement tries its placements (AF4).
          ["polygon", "circle", "at", ...REL_DIR_LIST],
          { t: dirTok, near: ["at", ...REL_DIR_LIST] },
        );
      }
      const refTok = ctx.eatIdent();
      const ref = refTok.value;
      let align: RelAlign | undefined;
      let alignSpan: Span | undefined;
      let alignBad: { word: string; span: Span } | undefined;
      let gap: Expr | undefined;
      if (ctx.isKeyword("align")) {
        ctx.next();
        // CHECKED, not cast. Every other closed value set on this statement already
        // refuses an unknown word (`REL_DIRS` just above, `USE_KINDS` in `parseTail`);
        // `align` was the one that did not, and an out-of-set word silently drew the
        // plan as `align top`. Refusal is DEFERRED to resolve rather than raised here
        // as a parse error, because that is what buys the offending word a catalogued
        // code, a `fix`, and `file` provenance — the same shape as `E_DOOR_KIND_CLAUSE`.
        const t = ctx.eatIdent();
        // Membership is only HALF the check. A legal word can still belong to the other
        // axis (`right-of … align left`), which `alignOffset` also drops on the floor —
        // so the word's span is kept even when it passes, because that second, direction-
        // dependent judgement can only be made at resolve, and `E_ROOM_ALIGN_AXIS` needs
        // these bytes to underline and to rewrite.
        if (REL_ALIGN_SET.has(t.value)) {
          align = t.value as RelAlign;
          alignSpan = { start: t.start, end: t.end };
        } else alignBad = { word: t.value, span: { start: t.start, end: t.end } };
      }
      if (ctx.isKeyword("gap")) {
        ctx.next();
        gap = ctx.parseExpr();
      }
      rel = { dir: dirTok.value as RelDir, ref, align, alignSpan, alignBad, gap };
      recordWordSpan(rel, { start: refTok.start, end: refTok.end });
    }
    // `size` is read with the other clauses, so it may follow them; its key keeps its place.
    const node: RoomNode = { kind: "room", id, at, rel, size: undefined, sizeSpan: undefined, line: kw.line };
    parseTail(ctx, node, kw.start, true);
    return node;
  },

  idPrefix: () => "room",

  resolve(node, ctx: ResolveCtx): RRoom {
    const n = node as RoomNode;
    const id = ctx.id;
    const extra = n.circle || n.polygon ? (n.clearSpan ?? n.faces?.[0]?.span) : undefined;
    if (extra) refuseClear(ctx, id, "`clear` and `faces` need a rectangle", extra, true);
    if (n.circle) return resolveCircle(n, id, ctx);
    if (n.polygon) return resolvePolygon(n, id, ctx);
    if (n.at) {
      // —— Absolute / "manual" path — no constraint, never moved by the solver. ——
      const at = ctx.snapPt(ctx.evalPt(n.at));
      const { size, clear } = rectSize(n, id, ctx);
      // An explicit `label … at (x,y)` is recorded here exactly as the `polygon` and
      // `circle` forms record theirs. Parsing the clause and then dropping it would make
      // the anchor silently do nothing and leave `W_ROOM_LABEL_OUTSIDE` unable to fire on
      // the commonest room form in the language.
      const labelAt = n.labelAt ? ctx.snapPt(ctx.evalPt(n.labelAt)) : undefined;
      const room: RRoom = {
        kind: "room",
        id,
        at,
        size,
        ...(labelAt ? { labelAt, _labelAtSpan: n.labelAtSpan } : {}),
        label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
        ...(n.uses ? { uses: n.uses } : {}),
        ...floorOf(n, ctx),
        ...offsetOf(n, id, ctx),
        span: n.span,
      };
      boardsWithinBound(room, n, ctx);
      if (clear) recordClearInput(room, clear);
      // The floor is known right here, so the advisory is raised at resolve like the
      // other two shapes' — and, being a resolve diagnostic, it gets `file` provenance.
      const outside = rectLabelOutsideDiag(room);
      if (outside) ctx.diag(outside);
      return room;
    }
    // —— Relational path: position computed later by placeRelational(), in
    //    dependency order. `at` is a placeholder until then. ——
    const rel = n.rel!;
    // An out-of-set `align <word>`. Raised HERE rather than at parse so it carries a
    // catalogued code, a `fix` and `file` provenance — and spanned on the OFFENDING
    // WORD, which is both what the reader needs to see underlined and the exact bytes
    // the fix rewrites. `closest()` is the CLI's own did-you-mean helper, reused rather
    // than reimplemented; it declines beyond a small edit distance, and the fix declines
    // with it (see `roomAlignFix`).
    if (rel.alignBad) {
      const guess = closest(rel.alignBad.word, [...REL_ALIGNS]) as RelAlign | null;
      const hint = guess === null ? null : (relAlignCounterpart(rel.dir, guess) ?? guess);
      ctx.diag({
        severity: "error",
        message:
          `Room "${id}" has \`align ${rel.alignBad.word}\`, which is not an alignment edge` +
          `${hint ? ` — did you mean "${hint}"?` : ""}`,
        code: "E_ROOM_ALIGN",
        span: rel.alignBad.span,
        hints: [`Available: ${REL_ALIGNS.join(", ")}.`, axisHint(rel.dir)],
        ...fixesFrom(roomAlignFix(rel.alignBad, hint)),
      });
    }
    // The OTHER half of the same defect: a word that IS in `REL_ALIGNS` but belongs to
    // the other axis. `1213e08` closed the typo case and left this one, and this one is
    // the likelier of the two — the offending words are valid spellings, so nothing about
    // the source looks wrong. `alignOffset` matches no branch for them and returns the
    // leading edge, which is why `right-of a align left` and `right-of a align top` drew
    // byte-identical plans with zero diagnostics.
    //
    // `relAlignCounterpart` both decides and answers, so the two can never disagree: it
    // returns null for a legal word (including a centring word, legal on BOTH axes) and
    // the positional counterpart otherwise. Unlike the typo case there is no guess and so
    // no declining branch — the fix is always offered.
    const counterpart = rel.align !== undefined ? relAlignCounterpart(rel.dir, rel.align) : null;
    if (counterpart !== null && rel.alignSpan) {
      ctx.diag({
        severity: "error",
        message:
          `Room "${id}" has \`${rel.dir} … align ${rel.align}\`, but \`${rel.align}\` is an edge of the other axis` +
          ` — did you mean "${counterpart}"?`,
        code: "E_ROOM_ALIGN_AXIS",
        span: rel.alignSpan,
        hints: [
          axisHint(rel.dir),
          `\`${rel.align}\` was silently ignored before v1.26, drawing the room against \`${AXIS_ALIGNS[REL_DIR_AXIS[rel.dir]][0]}\`.`,
        ],
        ...fixesFrom(roomAlignAxisFix(rel.alignSpan, counterpart)),
      });
    }
    const gap = rel.gap !== undefined ? evaluateIn(ctx, rel.gap) : 0;
    const { size, clear } = rectSize(n, id, ctx);
    // The anchor is an absolute plan coordinate even here — `label … at` says WHERE the
    // name is drawn, it is not an offset from a room whose corner is not yet known. So it
    // is recorded now and CHECKED later: `placeRelational` calls `rectLabelOutsideDiag`
    // once it has computed this room's real `at`, which is why `_labelAtSpan` travels
    // with it (a diagnostic raised there must still blame the `at (x,y)` clause).
    const labelAt = n.labelAt ? ctx.snapPt(ctx.evalPt(n.labelAt)) : undefined;
    const placed = boardsWithinBound(
      {
        kind: "room",
        id,
        at: { x: 0, y: 0 },
        size,
        ...(labelAt ? { labelAt, _labelAtSpan: n.labelAtSpan } : {}),
        label: n.label !== undefined ? ctx.evalStr(n.label) : undefined,
        ...(n.uses ? { uses: n.uses } : {}),
        ...floorOf(n, ctx),
        ...offsetOf(n, id, ctx),
        span: n.span,
        _rel: relConstraint(rel, gap, n.span),
      },
      n,
      ctx,
    );
    if (clear) recordClearInput(placed, clear);
    return placed;
  },

  bounds(resolved): Point[] {
    const r = resolved as RRoom;
    // An arc edge's floor reaches its closed-form extremes, past its chord (card ARC2).
    if (r.edges) return r.edges.flatMap((e) => (e.t === "line" ? [e.a] : arcExtremes(e.arc)));
    // The label anchor is a model point. The scale-dependent ink is measured by
    // sheetExtents and, after label placement, by dimReach via marginInk.
    return r._clearSize ? [...roomRing(r), roomLabelAnchor(r)] : roomRing(r);
  },

  /** Its authored label anchor, the one coordinate a room carries outside its floor, each arc
   *  edge's centre and radius, which no drawn point carries, and a board field's origin and pitch. */
  measures(resolved): number[] {
    const r = resolved as RRoom;
    const out = r.labelAt ? [r.labelAt.x, r.labelAt.y] : [];
    for (const e of r.edges ?? []) if (e.t === "arc") out.push(e.arc.center.x, e.arc.center.y, e.arc.r);
    // A board field's origin need not lie on the floor, and its pitch is a length no point carries.
    // The seam the DXF lays its lines from is a point the field writes, half a pitch off the origin.
    if (r.boards) {
      const seam = boardsSeamPoint(r.boards, r.boards.width + r.boards.joint);
      out.push(r.boards.origin.x, r.boards.origin.y, seam.x, seam.y, r.boards.width + r.boards.joint);
    }
    if (r.floorOffset !== undefined) out.push(r.floorOffset);
    return out;
  },

  /**
   * At most 7 units including the optional second line of the stamp: its floor (a polygon or a true
   * circle), its `floor` hatch, its name and its area, and, when its label is led off its floor
   * (card AL3b, `src/label-fit.ts`), the leader's line and dot. Only a named room whose label is not
   * pinned can be led, so only it is charged the two.
   */
  drawCost: (resolved) => {
    const r = resolved as RRoom;
    const leader = r.label && r.labelAt === undefined ? 2 : 0;
    return (r.floor || r.boards ? 4 : 3) + leader + (r._clearSize ? 1 : 0);
  },

  render(resolved, ctx: RenderCtx & StampContext): SceneNode[] {
    const r = resolved as RRoom;
    const { theme, sizes } = ctx;
    const nodes: SceneNode[] = [];
    // `roomFill`, or under `rendered` the wash of a newer floor word's material (`roomFloorFill`).
    const fill = roomFloorFill(theme, r.floor);
    // A circular floor is drawn as a TRUE `circle` primitive (an SVG `<circle>`, a DXF
    // `CIRCLE`), so its edge is never faceted — the tessellated `poly` it also carries
    // exists for the grid/adjacency layer, not for the drawing.
    if (r.circle) {
      nodes.push({
        layer: "floor",
        prim: { t: "circle", center: r.circle.c, r: r.circle.r },
        paint: { fill },
      });
    } else if (r.edges) {
      // An arc-edged ring (card ARC2) is drawn as a `path` with TRUE arcs (each cut into minor
      // pieces, `toPathLoop`), so its curve is never faceted either.
      nodes.push({ layer: "floor", prim: { t: "path", loops: [toPathLoop(r.edges)] }, paint: { fill } });
    } else {
      const c = roomRing(r);
      nodes.push({ layer: "floor", prim: { t: "polygon", pts: c }, paint: { fill } });
    }
    // `floor <pattern>`: over the tint, from the room's own ring (a circle's 48-gon, an arc
    // ring's tessellation, which its walls cover). A drawing fact: no measure reads it. The paint carries the pattern reference,
    // as `wall-lowering.ts` and the ground's do.
    if (r.floor) {
      const spec = floorHatch(r.floor);
      const ring = roomRing(r);
      nodes.push({
        layer: "floor",
        prim: { t: "hatch", region: [ring.map((p) => ({ ...p }))], material: spec.material, scale: 1, angle: 0 },
        paint: { fill: `url(#${hatchId(spec)})`, fillRule: "nonzero" },
      });
    }
    // `floor boards …`: the seams, from the same ring, in a pattern laid in plan mm.
    if (r.boards) {
      const { width, joint, angle, origin } = r.boards;
      const boards = { width, joint, angle, origin: { x: origin.x, y: origin.y } };
      nodes.push({
        layer: "floor",
        prim: {
          t: "hatch",
          region: [roomRing(r).map((p) => ({ ...p }))],
          material: BOARDS_MATERIAL,
          scale: 1,
          angle,
          boards,
        },
        paint: { fill: `url(#${boardsPatternId(boards)})`, fillRule: "nonzero" },
      });
    }

    // Label/area anchor: the room centre for a rectangle, the circle's centre, the area
    // CENTROID for a polygon (closed form) — or, for the concave ring whose centroid lands
    // off its own floor, that ring's pole of inaccessibility (`polygonLabelPoint`, which
    // returns the centroid itself whenever the centroid is legal, so a convex ring's bytes
    // are untouched) — or the author's `label … at (x,y)`, which always wins.
    const centre = roomLabelAnchor(r);
    const cx = centre.x;
    const cy = centre.y;
    // Only custom contexts start in m². Shift their decimal point before reading the
    // number: multiplying 8.245 by 1e6 gives slightly less than 8,245,000 mm².
    const custom = ctx.netMm2 ? undefined : ctx.netAreaOf?.(r.id);
    const net = custom === undefined ? ctx.netMm2?.(r) : Number(`${plainDigits(custom)}e6`);
    const text = ctx.text ?? PLAIN_SHEET_TEXT;
    const suffix = ctx.areaSuffixOf?.(r.id) ?? (net === undefined ? "" : ` ${text.word("net")}`);
    // The figure is `roomStamp` (`src/room-stamp.ts`): net where a wall was deducted, else the outline. A
    // circle's outline is πR², exact, never the 48-gon the grid layer uses (0.29% short).
    const stamp = `${text.num(roomStamp(r, net))} m²${suffix}`;
    // The name, then the area figure: `wrapLabels` (`src/label-placement.ts`) reads a
    // room's two text nodes in this order when the name is too wide for one line.
    if (r.label) {
      nodes.push({
        layer: "labels",
        prim: {
          t: "text",
          at: { x: cx, y: cy - sizes.roomFont * LABEL_NAME_RISE },
          value: r.label,
          size: sizes.roomFont,
          anchor: "middle",
          baseline: "central",
          weight: 600,
        },
        paint: { fill: theme.roomLabel },
      });
    }
    nodes.push({
      layer: "labels",
      prim: roomStampPrim(r, centre, sizes, text, stamp),
      ...(r._clearSize ? { marginInk: true } : {}),
      paint: { fill: theme.areaLabel },
    });
    return nodes;
  },
  /** The frame's action on a room (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): RRoom {
    const el = resolved as RRoom;
    const { id } = t;
    const r = t.rect(el.at, el.size);
    const out: RRoom = { ...el, id, at: r.at, size: r.size };
    // A polygon room's ring is carried through vertex by vertex — a frame is an
    // integer isometry, so the turned/mirrored ring is EXACT (same area, same shape,
    // no float drift) and its bbox above still bounds it. Ring ORDER is preserved,
    // which flips the winding under a reflection; nothing downstream reads winding
    // (area is taken absolute, containment is a crossing count).
    if (el.poly) out.poly = el.poly.map((p) => t.point(p));
    // An arc ring's exact edges ride along as a wall's do (`t.arc`, which flips a sweep under a
    // reflection), so the turned floor is the same curve, never a re-fitted one.
    if (el.edges)
      out.edges = el.edges.map((e) =>
        e.t === "line" ? { t: "line", a: t.point(e.a), b: t.point(e.b) } : { t: "arc", arc: t.arc(e.arc) },
      );
    // A circle is invariant under an isometry apart from where its centre lands, so
    // the radius carries over untouched and the area stays EXACTLY πR².
    if (el.circle) out.circle = { c: t.point(el.circle.c), r: el.circle.r };
    if (el.labelAt) out.labelAt = t.point(el.labelAt);
    // A board field's origin goes where its point goes, and its direction turns and mirrors with the
    // frame, so a placed component's seams are its own seams, moved.
    if (el.boards) {
      const o = el.boards.origin;
      out.boards = { ...el.boards, origin: t.point(o), angle: boardsAngleThrough(el.boards.angle, t) };
    }
    // The relational constraint is DISCHARGED by the instance's own placement pass
    // (which ran in the local frame, where `right-of` means the component's right).
    // Keeping it would let the plan-level pass re-place the room in global terms.
    delete out._rel;
    return out;
  },
};

/**
 * The `circle` form. The resolved room carries THREE views of the same floor,
 * each for the consumer that needs it:
 *
 *  - `circle` — the exact centre + radius. `describe()` measures πR² from this, and the
 *    drawing emits a true `circle` primitive, so neither is ever a facet count.
 *  - `poly` — the 48-gon tessellation, so every ring-shaped consumer written for
 *    polygon rooms (occupancy grid, circulation flood-fill, adjacency, containment,
 *    overlap) works VERBATIM on a curve with no second code path.
 *  - `at`/`size` — the bounding box, so every older rect-shaped consumer still reads a
 *    truthful extent.
 *
 * The one thing a consumer must not do is compute the AREA from `poly`: that is the
 * documented exact-vs-chordal split (docs/analysis.md).
 */
function resolveCircle(n: RoomNode, id: string, ctx: ResolveCtx): RRoom {
  const c = ctx.snapPt(ctx.evalPt(n.circle!.c));
  const rv = evaluateIn(ctx, n.circle!.r);
  noteSquare(ctx, `Room "${id}"`, "a circle room's radius", n.circle!.r, rv, n.span);
  const r = ctx.snap(rv) || rv;
  noteSnapLength(ctx, "Room", n.circle!.r, rv, r, n.span);
  const label = n.label !== undefined ? ctx.evalStr(n.label) : undefined;
  if (!(r > 0)) {
    ctx.diag({
      severity: "error",
      message: `Room "${id}" must have a positive radius`,
      code: "E_ROOM_RADIUS",
      span: n.span,
    });
  }
  const rr = Math.max(0, r);
  const labelAt = n.labelAt ? ctx.snapPt(ctx.evalPt(n.labelAt)) : undefined;
  if (labelAt && rr > 0 && Math.hypot(labelAt.x - c.x, labelAt.y - c.y) > rr) {
    ctx.diag(labelOutsideDiag(id, labelAt, n.labelAtSpan ?? n.span));
  }
  return boardsWithinBound(
    {
      kind: "room",
      id,
      at: { x: c.x - rr, y: c.y - rr },
      size: { w: 2 * rr, h: 2 * rr },
      circle: { c, r: rr },
      // Its 48-gon from the ring seam, the points an arc-edged room along the same circle stands on.
      poly: ringOfCircle(c, rr),
      ...(labelAt ? { labelAt } : {}),
      label,
      ...(n.uses ? { uses: n.uses } : {}),
      ...floorOf(n, ctx),
      ...offsetOf(n, id, ctx),
      span: n.span,
    },
    n,
    ctx,
  );
}

/**
 * The `polygon` form. Vertices are grid-snapped like every other coordinate,
 * and the resolved room ALSO carries `at`/`size` = the ring's bounding box, so every
 * consumer written against a rectangle still reads a truthful extent (and the ones
 * that must not approximate a polygon check `poly` and either generalise or decline).
 *
 * Straight rings need three effective vertices after removing duplicates and
 * straight-through points. An arc and its chord can enclose a floor with two.
 * Both kinds must have a well-defined interior.
 */
function resolvePolygon(n: RoomNode, id: string, ctx: ResolveCtx): RRoom {
  const snaps: VertexSnap[] = [];
  const written: Point[] = [];
  let closes = false;
  const points = n.polygon!;
  const read = points.map((p) => ctx.evalPt(p));
  const metres = noteRingMetres(ctx, points, read, !!n.arcs, n.span);
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const point = read[i]!;
    const at = ctx.snapPt(point);
    // The arc back to the first corner uses that vertex once, in both the ring and its reports.
    if (i >= 2 && i === points.length - 1 && n.arcs?.[i - 1] !== undefined)
      closes = at.x === written[0]!.x && at.y === written[0]!.y;
    if (!closes && !metres) notePointSnap(ctx, "Room", i, point, at, wordSpanOf(p) ?? n.span, snaps);
    written.push(at);
  }
  noteSnapSummary(ctx, snaps, n.span);
  // A ring with an `arc` (card ARC2) carries its exact `edges` beside the tessellation `poly`;
  // a straight ring is the ring it always was.
  const curved = n.arcs ? resolveRingArcs(n, id, written, closes, ctx) : undefined;
  const poly = curved ? curved.poly : written;
  const effective = curved ? poly : effectiveVertices(poly);
  const label = n.label !== undefined ? ctx.evalStr(n.label) : undefined;
  let ringRefused = false;
  // Use the exact boundary for both validation and the label. A shallow arc
  // may enclose a floor with its chord without adding a single sample.
  const boundary = curved && validationEdges(curved.edges);
  if (
    boundary
      ? boundary.length > 2 && curvedSelfIntersects(boundary)
      : effective.length >= 3 && polygonSelfIntersects(effective)
  ) {
    ringRefused = true;
    ctx.diag({
      severity: "error",
      message: `Room "${id}" is a self-intersecting polygon — its edges cross, so it has no well-defined floor`,
      code: "E_ROOM_POLY_SELF_INTERSECT",
      span: n.span,
    });
  } else if (
    boundary ? boundary.length < 2 || loopAreaFrom(boundary, written[0]!.x, written[0]!.y) === 0 : effective.length < 3
  ) {
    ringRefused = true;
    // If no arc solved, the arc diagnostic already explains why the ring failed.
    if (boundary || !n.arcs) {
      ctx.diag({
        severity: "error",
        message: boundary
          ? `Room "${id}" is a degenerate polygon — a curved ring needs at least two vertices and nonzero area`
          : `Room "${id}" is a degenerate polygon — ${effective.length} effective vertices after removing duplicate and collinear points (3 are needed)`,
        code: "E_ROOM_POLY_DEGENERATE",
        span: n.span,
      });
    }
  }
  // The extent of the EXACT boundary: a bulge reaches past its chord's vertices.
  // A straight ring's is that of the floor: a point written out along an edge and back encloses
  // nothing, and the cleaned ring is the one every area and containment reads (card RM9.990).
  const bbox = curved ? edgeLoopBounds(curved.edges) : polygonBounds(effective.length >= 3 ? effective : poly);
  const labelAt = n.labelAt ? ctx.snapPt(ctx.evalPt(n.labelAt)) : undefined;
  if (
    labelAt &&
    (boundary || effective.length >= 3) &&
    !onFace(labelAt, { ...bbox, poly: effective, edges: boundary })
  ) {
    ctx.diag(labelOutsideDiag(id, labelAt, n.labelAtSpan ?? n.span));
  }
  return boardsWithinBound(
    {
      kind: "room",
      id,
      at: { x: bbox.x, y: bbox.y },
      size: { w: bbox.w, h: bbox.h },
      poly,
      ...(curved ? { edges: curved.edges } : {}),
      ...(ringRefused ? { _ringRefused: true as const } : {}),
      ...(labelAt ? { labelAt } : {}),
      label,
      ...(n.uses ? { uses: n.uses } : {}),
      ...floorOf(n, ctx),
      ...offsetOf(n, id, ctx),
      span: n.span,
    },
    n,
    ctx,
  );
}

/** arcFromChord accepts a micron-grid tie even when the raw half-chord is
 * slightly longer than the radius. Validate that clamped semicircle through
 * both written joints without changing the reported radius or widening ON_MM. */
function validationEdges(edges: EdgeLoop): EdgeLoop {
  chargeSteps(2 * edges.length); // filter and area, before allocating
  const boundary: EdgeLoop = [];
  for (const e of edges) {
    if (edgeIsNull(e)) continue;
    if (e.t === "arc") {
      const half = minArcRadius(e.arc.a, e.arc.b);
      if (half > e.arc.r) {
        boundary.push({ t: "arc", arc: { ...e.arc, r: half } });
        continue;
      }
    }
    boundary.push(e);
  }
  return boundary;
}

/** How far apart two edges on one tangent may come before they meet again and still count as one contact
 * (mm). An arc through rounded points stands a hair off the tangent it was drawn to, so it can cross that
 * tangent again a few millimetres on. The two are then far less than a micron apart, and about a hundredth
 * of a millimetre when every point is a whole millimetre. */
const TANGENT_GAP_MM = 0.01;

/** How far edge `e`, followed from its joint, bows to one side of the chord from there to `p`: 0 for a line,
 * negative to the other side, and up to the whole diameter where the arc reaches `p` the long way round. */
function bowFrom(e: EdgeLoop[number], atStart: boolean, p: Point): number {
  if (e.t === "line") return 0;
  const { r, sweep } = e.arc;
  // The parameter snaps to the nearer end, so a point a hair before the arc's start is not a turn past it.
  const t = arcParamAt(e.arc, p);
  const turned = (atStart ? t : 1 - t) * Math.abs(sweep);
  const bow = 2 * r * Math.sin(turned / 4) ** 2;
  return sweep > 0 === atStart ? bow : -bow;
}

const distToEdge = (p: Point, e: EdgeLoop[number]): number =>
  e.t === "arc" ? distPointToArc(p, e.arc) : distPointToSegment(p, e.a, e.b);

/** Whether the edge `into` a joint and the edge `out` of it meet again at `p` only because the points
 * were rounded: they come no further apart than {@link TANGENT_GAP_MM} before it, and the far end of
 * each lies further than that from the other. Where either ends within that limit, or both are lines, the
 * outline goes back along itself. The limit is all this tells apart: an arc that goes back beside another
 * for metres passes once its end is more than 0.01 mm off. */
function sameContact(into: EdgeLoop[number], out: EdgeLoop[number], p: Point): boolean {
  if (into.t === "line" && out.t === "line") return false;
  if (Math.abs(bowFrom(into, false, p) - bowFrom(out, true, p)) > TANGENT_GAP_MM) return false;
  return Math.min(distToEdge(edgeStart(into), out), distToEdge(edgeEnd(out), into)) > TANGENT_GAP_MM;
}

/** A repeated vertex or any interior contact (including a tangency) makes
 * the ring non-simple. Adjacent edges may meet again away from their joint:
 * a crossing too, unless {@link sameContact} puts it down to rounding.
 * Two edges already share both ends, so only a retrace could cross, ruled
 * out by the zero-area check. */
function curvedSelfIntersects(edges: EdgeLoop): boolean {
  const n = edges.length;
  const all = netAreaPairWork(n);
  const small = n + all <= MAX_EVAL_STEPS / 2;
  chargeSteps(small ? n + all : n);
  const curves = curvesOfLoop(edges);
  type Interval = { i: number; low: number; high: number };
  let order: Interval[] | undefined;
  if (!small) {
    // Prepay the broad phase in two instalments. Projection and counting
    // come first, then the balance of the cheaper of a sweep and the
    // original all-pairs check. Neither choice can cost more than the latter.
    const planning = 4 * (4 * n + 2 * Math.ceil(n * Math.log2(n)));
    chargeSteps(planning);
    let work = all;
    for (const [x, y] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ] as const) {
      // A diagonal can lose ON_MM on each axis, plus rounding at model scale.
      const pad = x && y ? 2 * ON_MM + 1e-7 : ON_MM;
      const starts = curves
        .map(({ box: b }, i) => ({
          i,
          low: x * b.minX + y * (y < 0 ? b.maxY : b.minY),
          high: x * b.maxX + y * (y < 0 ? b.minY : b.maxY) + pad,
        }))
        .sort((a, b) => a.low - b.low);
      const ends = starts.map((s) => s.high).sort((a, b) => a - b);
      let expired = 0;
      let cost = planning + n;
      for (let k = 0; k < n; k++) {
        while (ends[expired]! < starts[k]!.low) expired++;
        cost += k - expired;
      }
      if (cost < work) {
        work = cost;
        order = starts;
      }
    }
    chargeSteps(work - planning);
  }
  let joint: Point | undefined;
  // The two edges at `joint`: the one that ends there, and the one that starts there.
  let into = edges[0]!;
  let out = edges[0]!;
  let hit = false;
  const cut = (p: Point) => {
    chargeSteps(1);
    if (!joint || (Math.hypot(p.x - joint.x, p.y - joint.y) > ON_MM && !sameContact(into, out, p))) hit = true;
  };
  for (let k = 0; k < n; k++) {
    const first = order ? order[k]!.i : k;
    for (let l = k + 1; l < n; l++) {
      if (order && order[l]!.low > order[k]!.high) break;
      const second = order ? order[l]!.i : l;
      // Preserve argument order and adjacency in the original ring.
      const i = Math.min(first, second);
      const j = Math.max(first, second);
      if (!boxesMeet(curves[i]!.box, curves[j]!.box, ON_MM)) continue;
      const a = edgeStart(edges[i]!);
      const b = edgeStart(edges[j]!);
      // curveCrossings only records interior cuts, not endpoint-to-endpoint hits.
      if (a.x === b.x && a.y === b.y) return true;
      joint = j === i + 1 ? b : i === 0 && j === n - 1 ? a : undefined;
      [into, out] = j === i + 1 ? [edges[i]!, edges[j]!] : [edges[j]!, edges[i]!];
      curveCrossings(curves[i]!, curves[j]!, cut, cut, ON_MM, true);
      if (hit) return true;
    }
  }
  return false;
}

/** The `{x, y, w, h}` box of an exact boundary (`loopBBox`: a bulge's closed-form extremes). */
function edgeLoopBounds(edges: EdgeLoop): { x: number; y: number; w: number; h: number } {
  const b = loopBBox(edges);
  return { x: b.minX, y: b.minY, w: b.maxX - b.minX, h: b.maxY - b.minY };
}

/**
 * A `room polygon` ring with `arc` edges (card ARC2): its exact
 * boundary `edges` (one per edge, closing edge last) and its discretised ring `poly` (every vertex
 * plus each arc's canonical interior points, `ringOfEdges` in `src/geometry/room-ring.ts`: at the
 * absolute angles k·7.5° about its centre, so rooms sharing a curve share its vertices), or
 * `undefined` when no arc solved.
 *
 * A ring is implicitly closed and stores no repeated vertex, so a ring that ENDS with an arc back
 * onto its first vertex curves its closing edge and drops the repeat; a repeat reached by a
 * straight edge keeps its old meaning (a duplicate `effectiveVertices` removes). Each clause is
 * solved as a wall's (`arcFromChord`); a radius below half the chord is `E_ROOM_ARC_RADIUS`, with
 * the wall's minimum-radius fix, and that edge stays straight. The tessellation is charged to the
 * step meter before it is built.
 */
function resolveRingArcs(
  n: RoomNode,
  id: string,
  written: Point[],
  closes: boolean,
  ctx: ResolveCtx,
): { edges: EdgeLoop; poly: Point[] } | undefined {
  const specs = n.arcs!;
  const ring = closes ? written.slice(0, -1) : written;
  const m = ring.length;
  const edges: EdgeLoop = [];
  let any = false;
  for (let k = 0; k < m; k++) {
    const a = ring[k]!;
    const b = ring[(k + 1) % m]!;
    const spec = specs[k];
    // A closing arc still owns the last written point, even if this instance snaps it onto the first.
    const solved = spec ? solveRingArc(spec, a, b, [n.polygon![k]!, n.polygon![k + 1]!], id, n, ctx) : null;
    const arc = solved && spec && sagWithin(solved, spec, id, n, ctx) ? solved : null;
    if (arc) any = true;
    edges.push(arc ? { t: "arc", arc } : { t: "line", a, b });
  }
  if (!any) return undefined;
  // Every vertex the ring will hold, charged before it is allocated (a non-finite arc, which the
  // number-domain check then drops, holds its start alone).
  let vertices = 0;
  for (const e of edges) vertices += e.t === "arc" ? ringArcVertexCount(e.arc) : 1;
  chargeSteps(vertices);
  return { edges, poly: ringOfEdges(edges) };
}

/**
 * The most a room ring's tessellation chord may stand off its arc (mm): the room containment slack
 * (`ROOM_CONTAINMENT_SLACK_MM`, `src/analyze/rooms.ts`), the smallest tolerance a reader of the
 * discretised ring `poly` allows (grids, adjacency, containment, overlap). Within it those readers
 * are right on the tessellation, as they are on a `room circle`'s 48-gon.
 *
 * A chord's sagitta is `r(1 − cos(θ/2))` for the angle θ it spans, at most 7.5° (the canonical
 * step) or the whole sweep if that is less (`ringArcMaxChordAngle`), so an arc keeps inside 100 mm
 * up to R = 100 / (1 − cos 3.75°) ≈ 46,705 mm, and an arc under 7.5° further. `MODEL_RANGE_MM` does
 * not bound it.
 */
export const ROOM_ARC_MAX_SAG_MM = ROOM_CONTAINMENT_SLACK_MM;

/** The largest radius whose full-step (7.5°) tessellation stays within {@link ROOM_ARC_MAX_SAG_MM}. */
export const ROOM_ARC_FULL_STEP_RADIUS_MM = Math.floor(
  ROOM_ARC_MAX_SAG_MM / (1 - Math.cos((ARC_STEP_DEG / 2) * (Math.PI / 180))),
);

/**
 * Whether a solved ring arc's tessellation stays within {@link ROOM_ARC_MAX_SAG_MM} of the curve;
 * if not, `E_ROOM_ARC_SAG` (the edge then stays straight). A non-finite sag (a radius past the
 * number range) is left to the number-domain check, which drops the room.
 */
function sagWithin(arc: Arc, spec: WallArcNode, id: string, n: RoomNode, ctx: ResolveCtx): boolean {
  const sag = arc.r * (1 - Math.cos(ringArcMaxChordAngle(arc) / 2));
  if (!Number.isFinite(sag) || sag <= ROOM_ARC_MAX_SAG_MM) return true;
  ctx.diag({
    severity: "error",
    message: `Room "${id}" has an arc edge of radius ${fmt3(arc.r)} whose drawn ring stands up to ${fmt3(sag)} mm off the curve, more than the ${fmt3(ROOM_ARC_MAX_SAG_MM)} mm a room's containment and adjacency tests allow`,
    code: "E_ROOM_ARC_SAG",
    span: spec.span ?? n.span,
    hints: [
      `An arc of ${fmt3(ARC_STEP_DEG)}° or more stays within it up to radius ${fmt3(ROOM_ARC_FULL_STEP_RADIUS_MM)}; write a curve this large as straight edges.`,
    ],
  });
  return false;
}

/** A ring arc uses the same radius check and repair as a wall. */
function solveRingArc(
  spec: WallArcNode,
  a: Point,
  b: Point,
  [from, to]: readonly [ExprPoint, ExprPoint],
  id: string,
  n: RoomNode,
  ctx: ResolveCtx,
): Arc | null {
  const rv = evaluateIn(ctx, spec.radius);
  const r = ctx.snap(rv) || rv;
  const arc = arcFromChord(a, b, r, spec.dir ?? "ccw", spec.major === true);
  if (arc) return arc;
  const { problem, hint, min, span } = arcRadiusAdvice(a, b, r, spec, ctx);
  ctx.diag({
    severity: "error",
    message: `Room "${id}" has an arc edge ${problem}`,
    code: "E_ROOM_ARC_RADIUS",
    span: spec.span ?? n.span,
    hints: [hint],
    ...(span && min && ownStatement(ctx, [spec.radius, from.x, from.y, to.x, to.y])
      ? {
          fixes: [
            {
              title: `use the minimum radius ${min}`,
              applicability: "machine-applicable" as const,
              fixId: "arc-radius-min",
              edits: [{ span, newText: min }],
            },
          ],
        }
      : {}),
  });
  return null;
}
