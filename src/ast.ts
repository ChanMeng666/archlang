/** Abstract syntax tree for an ArchLang `plan`. All distances are in millimetres.
 *
 * The AST is the raw, immutable output of parsing: `resolve()` (see ir.ts) reads
 * it and produces a separate IR — nothing here is mutated after parse.
 */

import type {
  DoorHinge,
  DoorHingeNear,
  DoorKind,
  DoorLift,
  DoorSlideDir,
  DoorSwingBuilding,
  DoorSwingDir,
  RetainingSide,
  RoofEdgeWord,
  TitleField,
  WallStatus,
  WindowKind,
} from "./grammar/tokens.js";
import type { Span } from "./diagnostics.js";
import type { Comment } from "./lexer.js";
import type { Expr } from "./expr.js";
import type { PaperSpec } from "./sheet.js";
import type { SheetTextEntry } from "./sheet-text.js";
import type { Theme } from "./theme.js";
import type { REPEATED_SETTING_SLOTS } from "./setting-slots.js";

export interface Point {
  x: number;
  y: number;
}

/** A point whose coordinates are expressions (evaluated during resolve). */
export interface ExprPoint {
  x: Expr;
  y: Expr;
}

/**
 * The four page directions `north <dir>` accepts as a word (the other form is a bare
 * bearing in degrees). Canonical order — parser, diagnostic message and `spec.llm.md`
 * all render THIS array rather than retyping it, because a set typed a second time
 * inside a generator reproduces the same wrong text forever while `check:drift` stays
 * green (the standing "a generator's TEMPLATE can go stale" law).
 */
export const NORTH_DIRS = Object.freeze(["up", "down", "left", "right"] as const);
/** A `north <word>` page direction — the non-numeric half of {@link NorthDir}. */
export type NorthCardinal = (typeof NORTH_DIRS)[number];

/** North orientation: a cardinal keyword or an explicit bearing in degrees. */
export type NorthDir = NorthCardinal | { deg: number };

/**
 * `dims auto [<mode>]` — which chains the automatic dimensioning pass draws. Canonical
 * order; `all` is the default when the mode word is omitted. One source for the
 * parser's accept-list, Plan JSON and the spec. `rooms clear` keeps the rooms chain and adds clear sizes.
 */
export const AUTO_DIMS_MODES = Object.freeze(["overall", "rooms", "walls", "all", "rooms clear"] as const);
/** A `dims auto <mode>` selector. */
export type AutoDimsMode = (typeof AUTO_DIMS_MODES)[number];

/** Discriminant identifying an element's type (also its registry keyword). */
export type ElementKind =
  | "wall"
  | "room"
  | "door"
  | "window"
  | "opening"
  | "furniture"
  | "dim"
  | "column"
  | "stair"
  | "elevator"
  | "escalator"
  | "roof"
  | "void"
  | "outdoor"
  | "fence"
  | "walls"
  | "section"
  | "route"
  | "roof_window";

/** Fields every element AST node carries. */
export interface NodeBase {
  /** Source prefix outside the element's edit span. Expanded copies share this value. */
  expectation?: { code: string; reason: string; span: Span };
  /** The prefixes after the first, in source order. Absent when there is at most one. */
  moreExpectations?: NonNullable<NodeBase["expectation"]>[];
  id: string;
  line: number;
  /** UTF-16 span from the leading keyword to the last consumed token. */
  span?: Span;
}

export interface WallNode extends NodeBase {
  kind: "wall";
  /** Free-form category, e.g. "exterior" or "partition". Also a door/window ref. */
  category: string;
  /** Wall thickness in mm. */
  thickness: Expr;
  /** The written thickness expression, for `W_GRID_SNAPPED` (RM1.4). No semantics. */
  thicknessSpan?: Span;
  /** Optional hatch material (e.g. "brick"); defaults to the poché hatch. */
  material?: string;
  /** Optional hatch tile-size multiplier (`material … scale <n>`); defaults to 1. */
  materialScale?: Expr;
  /** Optional extra hatch rotation in degrees (`material … angle <n>`); defaults to 0. */
  materialAngle?: Expr;
  /** Polyline vertices in order. */
  points: ExprPoint[];
  /**
   * Curved edges (`arc (x,y) radius R [cw|ccw] [major]`), indexed by SEGMENT
   * index: entry `k` describes the edge from `points[k]` to `points[k+1]`. Absent for
   * an all-straight polyline — that absence is what keeps a straight wall's geometry and
   * bytes identical to a plan with no arcs at all.
   */
  arcs?: Array<WallArcNode | undefined>;
  /**
   * `height <expr>` — how tall this wall stands, in mm (the vertical datum layer).
   *
   * Absent unless the author wrote it, in which case the wall inherits its storey's
   * height, then the plan's, then {@link import("./datum.js").STOREY_HEIGHT}. **It draws
   * nothing**: a floor plan is a horizontal cut, so no 2D byte moves either way. It is a
   * FACT — read by `describe()` and Plan JSON, and the number an opening's `head` is
   * checked against (`E_OPENING_ABOVE_WALL`).
   */
  height?: Expr;
  /** UTF-16 span of the `height` clause, for `E_HEIGHT_RANGE`. */
  heightSpan?: Span;
  /**
   * `status existing|demolish|new` — what becomes of the wall in a remodel (preview-and-remodel
   * B3a). Absent unless written, and absent means `existing`. A `demolish` wall is drawn dashed
   * (B3b) but encloses nothing, hosts nothing and counts in no area (`ResolvedPlan.drawn`); a `new`
   * wall is drawn solid in the wall pen (SR7.32).
   */
  status?: WallStatus;
  /**
   * `retaining left|right` (BW15.4), before or after `status`: the side of the wall's drawn direction (first
   * point toward the next) on which earth lies. An annotation the author writes, not a structural or
   * retaining-capacity check: the compiler infers nothing from it and no lint reads it; `describe()`
   * echoes it and the drawing shows a soil band on that side (BW15.5). Absent unless written with a
   * side (`E_RETAINING_SIDE` otherwise, and on a `between`/`around` wall).
   */
  retaining?: { side: RetainingSide; span: Span };
  /** The surveyed support line, in written order. Only the resolved wall holds the axis. */
  face?: { side: RetainingSide; span: Span };
  /**
   * `load_bearing` (RM9.63): the author's annotation that this wall is load-bearing, written once
   * between the head clauses. An annotation only, not a structural check: the compiler
   * infers nothing from it, and `describe()` and `lint()` never read it. The wall draws a core band,
   * the legend gains a row, and a DXF files it on its own layer on request. Absent unless written.
   */
  loadBearing?: true;
  /** Whether the polyline closes back to its first vertex. */
  closed: boolean;
  /**
   * The pairwise forms (ADR 0028 §4): `between <A> and <B>` (the two rooms' shared run) or
   * `around [<A> …]` (the outline of their union, one closed ring), written in place of the
   * point list, which is then empty. Absent on a wall typed as points, so such a wall parses
   * to the node it always did.
   */
  relation?: WallRelationNode;
}

/** A wall's pairwise form (ADR 0028 §4); `span` covers the clause from its keyword. */
export type WallRelationNode =
  | { kind: "between"; a: WallsPairRoom; b: WallsPairRoom; span: Span }
  | { kind: "around"; rooms: WallsPairRoom[]; span: Span };

/** The two rotational directions an `arc` clause may name, as the reader sees them on
 *  the sheet. Canonical order — the wall parser, `geometry/arc.ts`'s `ArcDir` and the
 *  spec's `wall` grammar line all derive from this one array. */
export const ARC_DIRS = Object.freeze(["cw", "ccw"] as const);
/** Which way round the plan an `arc` edge travels. */
export type ArcDirWord = (typeof ARC_DIRS)[number];

/**
 * One `arc … radius R [cw|ccw] [major]` clause, attached to the vertex it arrives at.
 * `dir` is the turn as the reader sees it on the sheet (default `ccw`), and `major`
 * takes the long way round. Together they pick which of the two circles of radius `R`
 * through the two endpoints is meant — see `src/geometry/arc.ts`.
 */
export interface WallArcNode {
  radius: Expr;
  dir?: ArcDirWord;
  major?: boolean;
  /** UTF-16 span of the `arc …` clause, for `E_ARC_RADIUS` (a wall) or `E_ROOM_ARC_RADIUS` (a room ring). */
  span?: Span;
}

/** Relational-placement direction: the side of the reference room to sit on.
 *  Canonical order — the parser's accept-set, the element's own parameter doc and the
 *  spec's `room` grammar line all read this array. */
export const REL_DIRS = Object.freeze(["right-of", "left-of", "below", "above"] as const);
/** Relational-placement direction: the side of the reference room to sit on. */
export type RelDir = (typeof REL_DIRS)[number];

/**
 * The three alignment edges of each cross AXIS, in **leading → centre → trailing**
 * order. This table is the owner: {@link REL_ALIGNS} is concatenated from it, so the
 * six-word set and its per-axis partition cannot drift apart.
 *
 * The positional ordering is load-bearing, not cosmetic. Index `i` of one axis is the
 * exact counterpart of index `i` of the other — `left`(h,leading) ↔ `top`(v,leading),
 * `right`(h,trailing) ↔ `bottom`(v,trailing) — which is what lets
 * {@link relAlignCounterpart} answer an axis mismatch with a TRANSLATION rather than a
 * guess. Reorder a row and that correspondence silently breaks.
 */
export const AXIS_ALIGNS = Object.freeze({
  /** Vertical cross axis — used by the HORIZONTAL relations `right-of`/`left-of`. */
  v: Object.freeze(["top", "middle", "bottom"] as const),
  /** Horizontal cross axis — used by the VERTICAL relations `below`/`above`. */
  h: Object.freeze(["left", "center", "right"] as const),
} as const);

/** The cross axis each relational direction aligns ON. A horizontal relation
 *  (`right-of`/`left-of`) offsets its room vertically, so its alignment edge is a
 *  vertical one, and vice versa. Read by `elements/room.ts`'s `E_ROOM_ALIGN_AXIS`
 *  check; it mirrors the `"v"`/`"h"` argument `rel-place.ts`'s `relativeAt()` passes to
 *  `alignOffset`, and the two are pinned equal by test. */
export const REL_DIR_AXIS = Object.freeze({
  "right-of": "v",
  "left-of": "v",
  below: "h",
  above: "h",
} as const);

/**
 * The centring edge of each axis. `rel-place.ts`'s `alignOffset` honours **both spellings
 * on both axes** (`if (align === "middle" || align === "center")`), so a centring word
 * is never an axis mismatch — it is the one place the two rows of {@link AXIS_ALIGNS}
 * deliberately overlap, and the reason the per-direction accept-sets are 4/4 rather
 * than a clean 3/3 split.
 */
export const REL_ALIGN_CENTERS: readonly string[] = Object.freeze([AXIS_ALIGNS.v[1], AXIS_ALIGNS.h[1]]);

/** Every {@link RelAlign}, canonical order — one source for the element's parameter
 *  doc, the spec's grammar line, and the parser's ACCEPT-SET (`E_ROOM_ALIGN`).
 *  Concatenated from {@link AXIS_ALIGNS} so the set has exactly one owner. */
export const REL_ALIGNS = Object.freeze([...AXIS_ALIGNS.v, ...AXIS_ALIGNS.h] as const);

/** Edge to align with the reference room. Horizontal placement
 *  (`right-of`/`left-of`) uses `top|middle|bottom`; vertical placement
 *  (`below`/`above`) uses `left|center|right` (`center`≡`middle`, honoured on both). */
export type RelAlign = (typeof REL_ALIGNS)[number];

/**
 * The edge `dir` should have been given instead of `word`, or `null` when `word` is
 * already legal for `dir`.
 *
 * This is the predicate behind `E_ROOM_ALIGN_AXIS`. An **in-set word on the wrong
 * axis** — `right-of a align left`, `below a align top` — passed the membership check
 * `1213e08` added and then matched no branch of `alignOffset`, falling through to the
 * leading edge: the same silent-wrong-position defect one level down, and a likelier
 * one, because the offending words are VALID SPELLINGS rather than typos.
 *
 * The answer is a translation, not a suggestion. A mismatched word is always the
 * leading or trailing edge of the *other* axis (the centring words are legal on both),
 * so its counterpart is the same index on this axis, and the author's evident intent —
 * leading, or trailing — is carried across exactly. That is what earns the fix
 * `machine-applicable` without the edit-distance hedging `roomAlignFix` needs.
 */
export function relAlignCounterpart(dir: RelDir, word: RelAlign): RelAlign | null {
  const axis = REL_DIR_AXIS[dir];
  const own: readonly RelAlign[] = AXIS_ALIGNS[axis];
  if (own.includes(word)) return null;
  if (REL_ALIGN_CENTERS.includes(word)) return null;
  const other: readonly RelAlign[] = AXIS_ALIGNS[axis === "v" ? "h" : "v"];
  // `word` is one of the six, is not on this axis and is not a centring word, so it is
  // the other axis's leading or trailing edge — index 0 or 2, never absent.
  return own[other.indexOf(word)] ?? null;
}

/**
 * A room's declared function(s). Explicit `uses` make the analysis layer's room
 * classification authored intent instead of a label-regex guess (see `roomUses` in
 * analyze.ts); a room may have several (a studio is `living kitchen`). Classification
 * only — it does not imply physical enclosure.
 */
export type UseKind =
  | "living"
  | "kitchen"
  | "dining"
  | "bedroom"
  | "bath"
  | "wc"
  | "hall"
  | "circulation"
  | "storage"
  | "utility"
  | "office"
  | "entry"
  | "garage";

/** Every {@link UseKind}, in canonical order — the parser/formatter/grammar source. */
export const USE_KINDS: readonly UseKind[] = Object.freeze([
  "living",
  "kitchen",
  "dining",
  "bedroom",
  "bath",
  "wc",
  "hall",
  "circulation",
  "storage",
  "utility",
  "office",
  // Appended, not slotted in beside `storage`: this list is the parser's accept order, the
  // formatter's print order and the alternation both generators render, so inserting in the
  // middle re-orders a published grammar for nothing.
  "entry",
  "garage",
]);

/** `DIR REF [align EDGE] [gap EXPR]` — a room's position relative to another room.
 *  Resolved to absolute coordinates by pure arithmetic in dependency order. */
export interface RoomRel {
  dir: RelDir;
  /** Id of the reference room this one is placed against. */
  ref: string;
  align?: RelAlign;
  /**
   * UTF-16 span of the alignment WORD itself (not the `align` keyword, not the clause),
   * recorded whenever {@link align} is set so resolve can raise `E_ROOM_ALIGN_AXIS`
   * against the offending word and its fix can rewrite exactly that word.
   *
   * Separate from {@link alignBad} because an axis mismatch is a LEGAL word: `align`
   * stays a real {@link RelAlign}, so `format.ts` and `layout.ts` need no branch for it.
   */
  alignSpan?: Span;
  /**
   * An `align <word>` whose word is NOT in {@link REL_ALIGNS}, recorded verbatim with
   * its own UTF-16 span so resolve can raise `E_ROOM_ALIGN` against the OFFENDING WORD
   * (and `format.ts` can re-emit the source it was given rather than deleting it).
   *
   * Without it the parser would have to cast the word to `RelAlign` unchecked, and
   * `align sideways` would match no branch of `rel-place.ts`'s `alignOffset` and fall
   * through to the leading edge — the plan drawing itself as `align top` with **zero
   * diagnostics**, a silent wrong position.
   * Mutually exclusive with {@link align} — a legal word sets that and leaves this
   * undefined.
   */
  alignBad?: { word: string; span: Span };
  /** Spacing (mm) between the two rooms along the placement axis; default 0. */
  gap?: Expr;
  span?: Span;
}

/** `floor <pattern>` on a room, the word as written: resolve holds it to the patterns. */
export interface FloorClause {
  word: string;
  span: Span;
  /** `floor boards <w>x<l> …`: the board field's measures, as written. */
  boards?: FloorBoards;
}

/**
 * `floor boards <width>x<length> [joint <gap>] [along x|y|<degrees>] [origin (x,y)]`: straight
 * boards set out in plan millimetres, one seam line per joint
 * (`docs/plans/product-roadmap/design/floor-boards.md`). The clauses after the size come in any
 * order, each once.
 */
export interface FloorBoards {
  /** Board face width x stock length, mm. */
  size: { w: Expr; h: Expr };
  sizeSpan: Span;
  /** Clear gap between long edges, mm (default 0). */
  joint?: Expr;
  jointSpan?: Span;
  /** The board direction: an axis, or degrees clockwise from +x (default x). */
  along?: "x" | "y" | Expr;
  alongSpan?: Span;
  /** A point on a board's centre line (default (0,0)). */
  origin?: ExprPoint;
  originSpan?: Span;
}

/** The four edges of a rectangular room, in the order its `faces` clauses and reports name them. */
export const ROOM_EDGES = Object.freeze(["left", "right", "top", "bottom"] as const);
export type RoomEdge = (typeof ROOM_EDGES)[number];
/** The two classes `walls from rooms` derives, which a `clear` room's `faces` clause names. */
export const ROOM_FACE_CLASSES = Object.freeze(["partition", "exterior"] as const);
export type RoomFaceClass = (typeof ROOM_FACE_CLASSES)[number];
/** One `faces <edge> <class>` clause of a `clear` room; `span` covers it from its keyword. */
export interface RoomFace {
  edge: RoomEdge;
  as: RoomFaceClass;
  span: Span;
}

export interface RoomNode extends NodeBase {
  kind: "room";
  /** `floor tile`: a hatch over the room's floor. A drawing fact. */
  floor?: FloorClause;
  floorOffset?: Expr;
  floorOffsetSpan?: Span;
  /** One shape per room: at, rel, polygon, circle or seed. The seed is never a corner. */
  seed?: { point: ExprPoint; span: Span; clauseSpan: Span };
  /** Absolute top-left corner. */
  at?: ExprPoint;
  /** Relational placement clause (when `at` is absent). */
  rel?: RoomRel;
  /**
   * `room polygon (x,y) (x,y) (x,y) …` — an explicit, implicitly-closed simple polygon.
   * Mutually exclusive with `at`/`rel`, and it replaces `size` (the room's
   * extent IS its vertex ring).
   */
  polygon?: ExprPoint[];
  /**
   * The ring's curved edges (card ARC2), indexed as a wall's: `arcs[k]` is the edge from
   * `polygon[k]` to `polygon[k + 1]`, written `arc (x,y) radius R [cw|ccw] [major]` on the vertex
   * it arrives at. A ring that ends `arc (x0,y0) …` back on its first vertex curves its closing
   * edge (the resolver drops the repeated vertex). Absent on a ring with no `arc`, so every
   * straight ring parses to the node it always did.
   */
  arcs?: Array<WallArcNode | undefined>;
  /**
   * `room circle at (cx,cy) radius R` — a circular floor. Mutually exclusive
   * with `at`/`rel`/`polygon`, and it replaces `size`. Its area is measured in CLOSED
   * FORM (πR²), never from the tessellation the grids use.
   */
  circle?: { c: ExprPoint; r: Expr };
  /** Width × height of an explicitly sized rectangle. */
  size?: { w: Expr; h: Expr };
  /** The written `size`, for `W_GRID_SNAPPED` and `W_LENGTH_IN_METRES` (RM1.4). No semantics. */
  sizeSpan?: Span;
  /**
   * `clear <W>x<D>` in place of `size` (ADR 0039): the room's clear width and depth, face to
   * face, as a tape reads them. Input only: the resolver adds half of each edge's wall and from
   * there the room is the one `size` would have written. Absent unless written.
   */
  clear?: { w: Expr; h: Expr };
  /** The written `clear` value, for its diagnostics. */
  clearSpan?: Span;
  /** `faces <edge> partition|exterior` clauses, in source order: the class a `clear` room takes
   *  an edge's wall to be, where the default is wrong. Absent unless written. */
  faces?: RoomFace[];
  /** Label as a string-interpolation template, evaluated at resolve. */
  label?: Expr;
  /** Explicit label/area anchor (`label "…" at (x,y)`) — for a concave polygon whose
   *  centroid falls outside the floor. Absent = the derived centre. */
  labelAt?: ExprPoint;
  /** UTF-16 span of the `label … at (x,y)` override, for its own diagnostic. */
  labelAtSpan?: Span;
  /** Declared function(s) — explicit room classification (`uses bedroom`, …). */
  uses?: UseKind[];
}

/** Where along a named wall an opening attaches (`… on <wall> at <pos>`). The
 *  position walks the wall polyline: a percentage of its total length, an
 *  absolute millimetre distance from its start, or its midpoint. Resolved to an
 *  absolute point + host segment in `src/attach.ts` (bypasses nearest-wall
 *  search, so an attached opening can never be "off wall"). Append-only optional. */
export interface OpeningAttach {
  /** Host wall id (or category) whose polyline is walked. */
  wall: string;
  /** The position along the wall. `value` is a full {@link Expr}, not a literal, so a
   *  `for`-generated run of openings can place itself (`door on w1 at bay * i + 600`);
   *  `center` carries none. A literal evaluates to the number it always did, which is
   *  what keeps every pre-existing plan byte-identical. */
  pos: AttachPos;
  span?: Span;
  /** The UTF-16 span of the {@link wall} name, and of the `at <pos>` clause when one is written
   *  (from `at` to the position's end): where a fix rewrites one without touching the rest
   *  (card AF9). No semantics. */
  wallSpan?: Span;
  posSpan?: Span;
}

/**
 * Where a datum offset is measured from (ADR 0028 §5): an end of the run (`from start|end`,
 * in the direction of ADR 0028 §3), a room edge or an opening jamb (the dotted name as
 * written, with its UTF-16 span).
 */
export type AttachFrom = { word: "start" | "end" } | { datum: string; span: Span };

/**
 * An opening's position along its run. The first three are the original `on <wall> at`
 * forms; the rest are ADR 0028 §5's datum forms: `<mm> from start|end|<room>.<edge>`,
 * `axis <label>` (a positioning axis crossing the run), `corner <room>.<edge>` (a window run
 * out to the corner that edge makes, `src/opening-relation.ts`) and `default` (no `at` written,
 * the `on <room>.<edge>` form only).
 */
export type AttachPos =
  | { kind: "percent" | "mm" | "center"; value?: Expr }
  | {
      kind: "from";
      value: Expr;
      from: AttachFrom;
      jamb?: { face: boolean; opening?: string; gapSpan: Span; span: Span };
    }
  | { kind: "axis"; label: string; span: Span }
  | { kind: "corner"; edge: string; span: Span }
  | { kind: "default" };

/**
 * `door|opening … between <A> and <B> [at <pos>]` (ADR 0028 §5): the opening is hosted on
 * the one wall body on the shared edge run of two rooms, derived or authored,
 * at a position measured along that run. Exclusive with `at (x,y)` and `on <wall>`.
 */
export interface OpeningBetween {
  a: WallsPairRoom;
  b: WallsPairRoom;
  pos: AttachPos;
  /** From `between` to the end of the position. */
  span: Span;
  /** The `at <pos>` clause, when one is written: see {@link OpeningAttach.posSpan}. */
  posSpan?: Span;
}

export interface DoorNode extends NodeBase {
  kind: "door";
  /**
   * The leading kind word (`door pocket on w1 …`), when one was written. `hinged`
   * is the default and the resolver drops it, so an omitted word and an explicit
   * `hinged` are indistinguishable downstream — the byte-identity law.
   */
  doorKind?: DoorKind;
  /** Absolute hinge/center position. Absent when {@link DoorNode.attach} is used. */
  at?: ExprPoint;
  /** The written `(x, y)` of {@link DoorNode.at}, for `W_GRID_SNAPPED` (RM1.4). No semantics. */
  atSpan?: Span;
  /** Wall-attached placement (`on <wall> at <pos>`). Exclusive with `at`. */
  attach?: OpeningAttach;
  /** Relational placement (`between <A> and <B> at <pos>`). Exclusive with `at`/`attach`. */
  between?: OpeningBetween;
  width: Expr;
  /** Optional wall (id or category) the door is hosted by (in `at` mode). */
  wall?: string;
  /** Hinge/swing are explicit-only here; the default (and any `set door(...)`
   *  override) is applied at resolve so user-specified values always win. */
  hinge?: DoorHinge;
  swing?: DoorSwingDir;
  /** `swing into <room>` — resolve chooses in/out so the leaf opens toward that
   *  room's side of the host wall. Exclusive with `swing`. */
  swingInto?: string;
  /** `swing inward|outward` — resolve chooses in/out so the leaf opens toward (`inward`) or
   *  away from (`outward`) the one face of the host wall that has floor. Exclusive with
   *  `swing` and `swingInto`; `swingBuildingSpan` is the value word's span (`E_SWING_SIDE`). */
  swingBuilding?: DoorSwingBuilding;
  swingBuildingSpan?: Span;
  /** `hinge near start|end` — hinge at the door-segment end nearer the wall's
   *  start/end point, independent of traversal wording. Exclusive with `hinge`. */
  hingeNear?: DoorHingeNear;
  /** `on <stair>.landing [<n>]` — the door stands on that landing of a turning stair, not on the
   *  floor (card RM9.478). `n` as written, counted from 1 as a person climbs; `span` is the
   *  clause's (`E_DOOR_LANDING`). */
  landing?: { stair: string; n?: number; span: Span };
  /** `slide left|right` — which way the panel travels to open, measured along the
   *  host wall's traversal direction exactly as `hinge` is. Sliding family only. */
  slide?: DoorSlideDir;
  /**
   * UTF-16 span of the authored `slide` clause, or the zero-width point where one can
   * be inserted (the end of the placement or of `width`/`wall`/`hinge`/`swing`, whichever is
   * latest: a clause boundary, so the inserted clause parses in any order) —
   * the `fixtureRotateFix` precedent, so `W_POCKET_RUN`'s reverse-slide fix can
   * rewrite exactly that clause instead of the whole statement.
   */
  slideSpan?: Span;
  /** `open <0..1>` — how far the panel is DRAWN open. A drawing fact only: nothing
   *  measured (lint, `describe()`, the intent channel) may ever read it. */
  open?: Expr;
  /** `lift standard|high <mm>|vertical`: where a `garage` door's panel goes when it opens.
   *  `liftHigh` is the length after `high`, from the head up; `liftSpan` the clause (`E_DOOR_LIFT`). */
  lift?: DoorLift;
  liftHigh?: Expr;
  liftSpan?: Span;
  /** `leaf <mm>`: one leaf's own width, in a doorway `width` wide. Never on the grid. */
  leaf?: Expr;
  /** `clear opening <mm>`: what the door leaves to walk through, as its maker or designer states it. */
  clearOpening?: Expr;
  /** UTF-16 spans of the two clauses above (`E_DOOR_LEAF`). */
  leafSpan?: Span;
  clearOpeningSpan?: Span;
  /**
   * `head <expr>` — the top of the doorway above this storey's floor, in mm.
   * Absent unless authored, in which case it defaults to
   * {@link import("./datum.js").DOOR_HEAD}. Draws nothing; a fact for `describe()` and
   * Plan JSON, refused above its host wall's height (`E_OPENING_ABOVE_WALL`).
   */
  head?: Expr;
  /** UTF-16 span of the `head` clause, for its two refusals. */
  headSpan?: Span;
}

export interface WindowNode extends NodeBase {
  kind: "window";
  /** The leading kind word (`window fixed on a.top …`), when one was written. */
  windowKind?: WindowKind;
  at?: ExprPoint;
  attach?: OpeningAttach;
  width: Expr;
  wall?: string;
  /** `hinge left|right`, as a door's: relative to the host wall's traversal direction. Written
   *  or absent, never defaulted; only a kind that hangs on a jamb takes it. */
  hinge?: DoorHinge;
  /**
   * `sill <expr>` — the bottom of the glazing above this storey's floor, in mm.
   * Absent unless authored, in which case it defaults to
   * {@link import("./datum.js").WINDOW_SILL} — 900, which is GB 50352-2019's minimum for a
   * residential external window rather than a taste. `0` is legal and means a
   * floor-length window; a negative sill is `E_HEIGHT_RANGE`.
   */
  sill?: Expr;
  /** UTF-16 span of the `sill` clause, for `E_HEIGHT_RANGE`/`E_SILL_ABOVE_HEAD`. */
  sillSpan?: Span;
  /** `head <expr>` — the top of the glazing, in mm; defaults to
   *  {@link import("./datum.js").WINDOW_HEAD}. Must sit above {@link WindowNode.sill}
   *  (`E_SILL_ABOVE_HEAD`) and no higher than the host wall (`E_OPENING_ABOVE_WALL`). */
  head?: Expr;
  /** UTF-16 span of the `head` clause. */
  headSpan?: Span;
  /** `reveal outside|inside|<room> <mm>`: from that face of the host wall to the near side of the frame, and the
   *  clause's span (`E_REVEAL_SIDE`, `E_REVEAL_DEPTH`). Read on the statement's own line only. */
  reveal?: { from: string; mm: Expr };
  revealSpan?: Span;
  /** `frame <mm>`: the frame's depth across the wall, drawn where written. */
  frame?: Expr;
  frameSpan?: Span;
  /** The two clauses as one span, where they stand side by side. */
  bothSpan?: Span;
}

/** `opening [id=] (at (x,y) [wall ref] | on <wall> at <pos>) width N` — a leaf-less
 *  cased opening: a gap in the wall (no door, no glazing) that still connects the
 *  two spaces. */
export interface OpeningNode extends NodeBase {
  kind: "opening";
  at?: ExprPoint;
  attach?: OpeningAttach;
  /** Relational placement (`between <A> and <B> at <pos>`). */
  between?: OpeningBetween;
  width: Expr;
  wall?: string;
  /**
   * `head <expr>` — the top of the cased opening, in mm. Absent unless authored,
   * and its default is **the host wall's own height** rather than a constant: a leaf-less
   * opening is drawn full height unless the author says otherwise
   * ({@link import("./datum.js").CASED_OPENING_HEAD} is only what that rule evaluates to
   * in a default storey).
   */
  head?: Expr;
  /** UTF-16 span of the `head` clause. */
  headSpan?: Span;
}

/**
 * A segment selector, written where `segment <n>` is: `segment north|south|east|west` (the one
 * straight segment of a closed ring whose outward face looks that way) or `segment containing
 * <room>.<edge>` (the one straight segment lying on that room edge's line). It aliases the
 * number it resolves to (`src/segment-select.ts`); `span` covers the selector's words.
 */
export type SegmentSelect =
  | { kind: "compass"; dir: "north" | "south" | "east" | "west"; span: Span }
  | { kind: "containing"; edge: string; span: Span };

/** `against wall <id> [segment <n>] [offset <d>] [side left|right]` — anchor a fixture
 *  flush to a wall face. The renderer position + quarter-turn are computed from it
 *  at resolve (closed-form). Mutually exclusive with {@link FurnitureNode.at}. */
export interface FurnitureAgainst {
  /** Host wall id to back onto. */
  wall: string;
  /** The UTF-16 span of the {@link wall} reference token, for a diagnostic about that wall. */
  wallSpan?: Span;
  /** Which segment of a multi-segment wall (0-based); required when the wall has >1. */
  segment?: Expr;
  /** `segment north|south|east|west` / `segment containing <room>.<edge>` in place of the
   *  number (never both); resolves to the index the number would name. */
  segmentSelect?: SegmentSelect;
  /** Distance (mm) along the segment from its start to the fixture's along-wall centre; default = segment midpoint. */
  offset?: Expr;
  /** Which face of the wall — left/right of the segment's start→end direction. */
  side?: "left" | "right";
  span?: Span;
}

/** Anchor position inside a room box for `furniture … in <room> anchor <a>`. */
export type FurnitureAnchor =
  "top-left" | "top" | "top-right" | "left" | "center" | "right" | "bottom-left" | "bottom" | "bottom-right";

/** Every {@link FurnitureAnchor}, canonical order — parser/formatter/grammar source. */
export const FURNITURE_ANCHORS: readonly FurnitureAnchor[] = Object.freeze([
  "top-left",
  "top",
  "top-right",
  "left",
  "center",
  "right",
  "bottom-left",
  "bottom",
  "bottom-right",
]);

/**
 * `in <room> centered` | `in <room> anchor <a> [flush] [inset N]` — closed-form
 * placement of a fixture inside a resolved room's box. The `in <room>` also owns the
 * fixture (sets {@link FurnitureNode.room}). Exclusive with `at`/`against`.
 *
 * `flush` changes what `inset` is measured **from**: the room rectangle's edges are
 * wall *centerlines*, so `inset 0` alone leaves the piece half a wall thickness inside
 * the solid. With `flush`, each anchored edge that has a wall behind it is referenced
 * from that wall's **inner face** instead (centerline + thickness/2, toward the room),
 * so `inset` starts at the plaster. It is carried on the `centered` variant too only so
 * resolve can report the meaningless combination (`E_FURN_FLUSH`) instead of a bare
 * parse error; `flushSpan` is the `flush` keyword's own UTF-16 span, for that diagnostic.
 */
export type FurniturePlace =
  | { mode: "centered"; flush?: boolean; flushSpan?: Span }
  | { mode: "anchor"; anchor: FurnitureAnchor; inset?: Expr; flush?: boolean; flushSpan?: Span };

export interface FurnitureNode extends NodeBase {
  /**
   * `mirror`: the symbol's left and right swap, in its own frame and before its quarter-turn, so
   * its back stays where `rotate`, `facing` or `against` put it. The same bit a reflecting `place` sets.
   */
  mirror?: true;
  kind: "furniture";
  /** Free-form category, e.g. "bed" or "sofa". */
  category: string;
  /** An absolute, implicitly closed footprint in place of rectangular placement. */
  polygon?: ExprPoint[];
  /** Absolute top-left corner. Mutually exclusive with {@link FurnitureNode.against}. */
  at?: ExprPoint;
  /** Wall-anchored placement (computes at/size/rotation). Exclusive with `at`. */
  against?: FurnitureAgainst;
  /** Room-relative placement (`in <room> centered|anchor …`). Exclusive with `at`/`against`. */
  place?: FurniturePlace;
  /** In `at`/`in` mode: plan-axis width×height. In `against` mode: wall-relative along×depth.
   *  Optional, under any placement, for a fixture that has a catalogued default footprint. */
  size?: { w: Expr; h: Expr };
  /**
   * UTF-16 span of the `size` clause's value when it is ONE literal dimension token
   * (`900x2200`), absent for an expression pair (`w x h`). Recorded so `W_FOOTPRINT_TRANSPOSED`
   * can offer to swap the two numbers. It carries no semantics and never reaches the drawing,
   * `describe()` or Plan JSON; like {@link rotateSpan} it does appear in `archlang ast --json`.
   */
  sizeSpan?: Span;
  /** The written `size` (a literal or an expression pair), for `W_GRID_SNAPPED` (RM1.4). */
  sizeValueSpan?: Span;
  /** Label as a string-interpolation template, evaluated at resolve. */
  label?: Expr;
  /** Rotation in multiples of 90 degrees, normalized modulo 360 at resolve. */
  rotate?: Expr;
  /**
   * UTF-16 span the `rotate` clause occupies in the ORIGINAL source — the authored
   * `rotate <expr>` run, or the **zero-width** point where one can be inserted
   * (`start === end`, the end of the placement, `size` or `label`, whichever is later: a
   * clause boundary, so the inserted clause parses in any order). Recorded by the parser purely so a diagnostic
   * fix can rewrite the fixture's orientation with correct offsets
   * ({@link import("../lint-fix-producers.js").fixtureRotateFix}); it carries no
   * semantics and never affects output.
   */
  rotateSpan?: Span;
  /** Declared owning room id (`in <roomId>`) — the room this fixture belongs to. */
  room?: string;
  /** `against <room>.<edge> [offset <mm>]` (ADR 0028 §5a, ADR 0029 §2): back the piece onto a
   *  room's own edge. Exclusive with `at`/`against`/`place`. */
  againstEdge?: FurnitureAgainstEdge;
  /** `facing <id>` (ADR 0029 §3): the quarter-turn is derived from the target. */
  facing?: { target: string; span: Span };
  /** `clear front|sides|left|right <mm>` (ADR 0029 §4): declared free depths and what may stand
   *  in them, read by lint and `describe()` only. */
  clear?: FurnitureClear;
  /** `seating <edge> stools <n> overhang <mm> [clear behind <mm>]`: stools along one side of an island. */
  seating?: FurnitureSeating;
  /** `drain channel <edge> [offset <mm>] [length <mm>]`: where the floor of a level shower drains. */
  drain?: FurnitureDrain;
  /** `back (x,y) (x,y)… depth <mm> [side left|right]`: the line its back runs on, in place of every other placement. */
  back?: FurnitureBack;
  /** `sections height <mm> { <kind> height <mm> … }`: what a tall cabinet holds, from the floor up. */
  sections?: FurnitureSections;
}

/** The back line of a piece, as written. */
export interface FurnitureBack {
  points: ExprPoint[];
  depth: Expr;
  /** The value of `depth`, for a message about it. */
  depthSpan: Span;
  /** The side of the line the piece stands on, as after `against wall`. Absent: the left. */
  side?: "left" | "right";
  /** From `back` to the end of the form. */
  span: Span;
}

/** What a tall cabinet can hold, one above another: the words a `sections` block takes. */
export const SECTION_KINDS = Object.freeze(["drawer", "oven", "microwave", "cabinet"] as const);
/** One of {@link SECTION_KINDS}. */
export type SectionKind = (typeof SECTION_KINDS)[number];

/** The `sections` block of a tall cabinet, as written. */
export interface FurnitureSections {
  height: Expr;
  /** `sections height <mm>`, for a message about the total. */
  headSpan: Span;
  /** From the floor up. */
  items: FurnitureSection[];
  span: Span;
}

/** One line of a `sections` block. */
export interface FurnitureSection {
  kind: SectionKind;
  height: Expr;
  span: Span;
}

/** The sides of a rectangle a `seating` clause names, in the order `rectRing` walks them from the top left. */
export const SEATING_SIDES = Object.freeze(["top", "right", "bottom", "left"] as const);
/** One of {@link SEATING_SIDES}, the piece's own side: read before `mirror` and `rotate`. */
export type SeatingSide = (typeof SEATING_SIDES)[number];

/** The `seating` clause of an island, as written: a rectangle's `side`, or the two corners (`from`, `to`) of an
 *  outline's straight edge, in either order. */
export interface FurnitureSeating {
  side?: SeatingSide;
  from?: ExprPoint;
  to?: ExprPoint;
  stools: Expr;
  /** `stools <n>`, for a message about the count. */
  stoolsSpan: Span;
  overhang: Expr;
  /** `clear behind <mm>`. */
  behind?: Expr;
  span: Span;
  /** The span of a second `seating` clause, refused at resolve. */
  dupSpan?: Span;
}

/** The `drain channel` clause of a shower, as written. */
export interface FurnitureDrain {
  /** The piece's own side the channel runs along, read before `mirror` and `rotate`. */
  edge: SeatingSide;
  /** From that edge to the near side of the grate; none is 0. */
  offset?: Expr;
  /** The grate's length; none is the edge less 100 mm at each end. */
  length?: Expr;
  span: Span;
}

/** `against <room>.<edge> [offset <mm>]`, as written. */
export interface FurnitureAgainstEdge {
  /** The dotted room-edge datum (`r_bed.left`), read through the group's datum reader. */
  edge: string;
  /** Along the edge, from its start corner to the piece's centre; default the midpoint. */
  offset?: Expr;
  span: Span;
}

/** The `clear` clauses of a furniture statement, as written. */
export interface FurnitureClear {
  front?: Expr;
  frontSpan?: Span;
  sides?: Expr;
  sidesSpan?: Span;
  /** One side only, the piece's own left or right (its symbol's at `rotate 0`). */
  left?: Expr;
  leftSpan?: Span;
  right?: Expr;
  rightSpan?: Span;
  /** The `allow` clauses after each zone's depth, in source order. */
  frontAllow?: FurnitureAllow[];
  sidesAllow?: FurnitureAllow[];
  leftAllow?: FurnitureAllow[];
  rightAllow?: FurnitureAllow[];
  /** `clear corners`: where `front` meets each written side. Its depths are theirs, so it is no {@link CLEAR_ZONES} word. */
  corners?: { span: Span };
  cornersAllow?: FurnitureAllow[];
  /** The span of a repeated `clear` zone, refused at resolve. */
  dupSpan?: Span;
}

/** `allow <kind> [within <mm>]` after a `clear` zone: a kind of piece that may stand in it. */
export interface FurnitureAllow {
  /** The kind as written; it is matched by catalogue family. */
  kind: string;
  /** How far from the piece's back edge, towards its front, an allowed piece may reach. */
  within?: Expr;
  span: Span;
}

/** The `clear` zones, canonical order. `left` and `right` are the piece's own; `sides` is both. */
export const CLEAR_ZONES = Object.freeze(["front", "sides", "left", "right"] as const);
export type ClearZone = (typeof CLEAR_ZONES)[number];

/** The two endpoint-reference words a `dim` may lead with, canonical order — one source
 *  for the `dim` parser and the spec's grammar line. */
export const DIM_REFS = Object.freeze(["faces", "clear"] as const);

/** How a `dim`'s endpoints are referenced to the walls they touch.
 *  Absent = the written points are used verbatim (the historical behaviour). */
export type DimRef = (typeof DIM_REFS)[number];

/**
 * A `dim radius <wallId> [segment <n>]` / `dim diameter <roomId>` call-out — the
 * GB/T form for a round thing, which a linear chain cannot express. The measured geometry
 * is looked up from the referenced element at resolve, so the author never retypes a
 * radius the compiler already knows (and the two can never disagree).
 */
export interface DimCurve {
  what: "radius" | "diameter";
  /** Wall id (for `radius`) or room id (for `diameter`). */
  ref: string;
  /** Which arc edge of a multi-segment wall — required only when it has several. */
  segment?: Expr;
  /** A selector written in place of the number: always refused here, since a selector
   *  picks a straight segment and `dim radius` measures an arc. */
  segmentSelect?: SegmentSelect;
  span?: Span;
}

export interface DimNode extends NodeBase {
  kind: "dim";
  /**
   * `dim radius|diameter <ref>` — a curve call-out instead of two written endpoints.
   * When present, `from`/`to` are DERIVED at resolve (centre → arc midpoint for a radius,
   * the horizontal diameter for a circle) and the text is `R<r>` / `phi<d>`.
   */
  curve?: DimCurve;
  /** `dim faces …` / `dim clear …` — push each endpoint OUTWARD onto the hosting
   *  wall's outer face (an outside-to-outside span), or INWARD onto its inner face
   *  (a clear width), instead of measuring the written centerline points. */
  ref?: DimRef;
  /** Written start point. A placeholder on the {@link DimNode.curve} form, which derives it. */
  from: ExprPoint;
  /** Written end point. A placeholder on the {@link DimNode.curve} form, which derives it. */
  to: ExprPoint;
  /** Perpendicular offset of the dimension line from the measured segment, mm. */
  offset: Expr;
  /**
   * UTF-16 span the `offset` clause occupies in the ORIGINAL source — the authored
   * `offset <expr>` run, or the **zero-width** point where one can be inserted
   * (`start === end`, always *before* the optional trailing `text "…"`, which the
   * grammar requires to come last). Recorded by the parser purely so a diagnostic
   * fix can re-tier the dimension with correct offsets
   * ({@link import("../lint-fix-producers.js").dimBumpFix}); it carries no semantics and
   * never affects output.
   */
  offsetSpan?: Span;
  /** Override text (string-interpolation template); defaults to measured length. */
  text?: Expr;
}

export interface ColumnNode extends NodeBase {
  kind: "column";
  at: ExprPoint;
  size: { w: Expr; h: Expr };
}

/**
 * Which way a run of vertical circulation goes **from the storey it is drawn on**:
 * `up` rises toward the next level (the plan symbol reads UP), `down` descends toward
 * the previous one (DN). It is declared PER STOREY and never inferred across levels —
 * the only cross-level inference ArchLang makes is identity (same id ⇒ same shaft), see
 * ADR 0005.
 */
export const VERTICAL_DIRS = Object.freeze(["up", "down"] as const);
/** See {@link VERTICAL_DIRS}. */
export type VerticalDir = (typeof VERTICAL_DIRS)[number];

/**
 * `stair [id=] at (x,y) size WxH dir up|down [width <expr>]` — a straight flight of
 * stairs, drawn as the conventional plan symbol (tread lines, a mid-flight break line,
 * a direction arrow labelled UP/DN).
 *
 * `at` is the footprint's TOP-LEFT corner (as for `room`/`furniture`, not `column`'s
 * centre). `width` is the FLIGHT width across the run; it defaults to the footprint's
 * cross-axis extent and may not exceed it (`E_STAIR_WIDTH`). A narrower `width` leaves the
 * rest of the footprint as an un-drawn return/void.
 *
 * The block form, `stair [id=] dir up|down width <expr> { flight … landing … flight … }`, is one
 * stair of authored rectangles in climbing order (issue #362). It has `pieces` and no `at` or
 * `size`; the straight form has exactly the reverse, and the word after the id decides which.
 * Either may end its head with `rail <sides>`.
 */
export interface StairNode extends NodeBase {
  kind: "stair";
  /** Top-left of the footprint; absent on the block form. */
  at?: ExprPoint;
  /** The footprint; absent on the block form. */
  size?: { w: Expr; h: Expr };
  dir: VerticalDir;
  /** Flight width across the run (mm); defaults to the footprint's cross extent. The block form
   *  requires it (`E_STAIR_PIECES`). */
  width?: Expr;
  /** The block form's flights and landings, in climbing order. */
  pieces?: StairPiece[];
  /** `rail <sides>` — which sides of the PAGE may carry a balustrade, in source order without repeats, on either form. A
   *  fact for readers of the plan (the 3D preview): the symbol draws none. Absent = not stated. */
  rail?: RailEdge[];
  /** UTF-16 span of the `rail` clause itself, for `E_STAIR_RAIL`. */
  railSpan?: Span;
}

/** The word of a last winder landing's `turn` clause: the sense of `describe`'s `turn`. */
export type StairTurnWord = "left" | "right";

/** One rectangle of a block `stair`: `flight at (x,y) size WxH [risers <n>]` or
 *  `landing at (x,y) size WxH [winders <n> [turn left|right]]`. */
export interface StairPiece {
  kind: "flight" | "landing";
  at: ExprPoint;
  size: { w: Expr; h: Expr };
  /** On a flight only: its risers, the one onto the landing or floor at its head included, so it has
   *  one tread fewer. Absent, its treads are drawn from its run. */
  risers?: Expr;
  /** On a landing only: the tapered steps (winders) it is divided into, instead of a level
   *  landing. A quarter turn of `width` × `width`; a winder is never a true helix. */
  winders?: Expr;
  /** On the winder landing a stair ends on: which way it turns, as a person climbing turns. Nothing
   *  else in the statement says it, because no flight follows. */
  turn?: StairTurnWord;
  span: Span;
}

/** `elevator [id=] at (x,y) size WxH` — a lift shaft: the car rectangle with the
 *  conventional crossed diagonals. No `dir` — a lift serves every storey it appears on. */
export interface ElevatorNode extends NodeBase {
  kind: "elevator";
  at: ExprPoint;
  size: { w: Expr; h: Expr };
}

/** `escalator [id=] at (x,y) size WxH dir up|down` — a moving stair: parallel chevrons
 *  along the run plus a direction arrow labelled UP/DN. */
export interface EscalatorNode extends NodeBase {
  kind: "escalator";
  at: ExprPoint;
  size: { w: Expr; h: Expr };
  dir: VerticalDir;
}

/**
 * `roof overhang <mm> [wall <id>]` — or `roof polygon (x,y) (x,y) (x,y) …` — the eaves
 * projection line: the outline of what oversails the plan, drawn dashed and measured by
 * nothing.
 *
 * Two spellings of ONE element, exactly as `room` has `at`+`size` / `polygon` / `circle`.
 * The sugar derives its ring from a CLOSED wall ring — the named `wall <id>`, or the
 * plan's single closed `exterior` wall when there is exactly one — by pushing each face
 * out `thickness/2 + overhang` along its own outward normal and re-cornering by exact
 * line–line intersection. The explicit form takes the ring verbatim, implicitly closed,
 * for the roof whose edge is not the building's (a hip cut back over a terrace, a canopy).
 * Never both: the parser takes whichever word follows `roof`.
 */
export interface RoofNode extends NodeBase {
  /** Ordered open paths in a roof selector, with one rename site per id. */
  walls?: { id: string; span: Span }[];

  kind: "roof";
  /** Projection past the wall's OUTER face, in mm (`roof overhang <mm>`). */
  overhang?: Expr;
  /** `verge <mm>`: a `ridge` roof's own projection past its two gable walls. Absent = {@link overhang}. */
  verge?: Expr;
  /** The `verge` clause, word to value, for `E_ROOF_SIDE`/`E_ROOF_OVERHANG`. */
  vergeSpan?: Span;
  /** The closed wall ring to derive from; absent = infer the one closed `exterior` wall. */
  wall?: string;
  /** An explicit, implicitly-closed ring (`roof polygon …`) — mutually exclusive with
   *  {@link RoofNode.overhang}. */
  polygon?: ExprPoint[];
  /**
   * The declared planes (sloped-ceilings design, RM-D188): `ridge x|y` a gable whose
   * ridge runs along that axis, `rise up|down|left|right` a mono-pitch rising toward that page
   * side. Absent = the outline alone, as before. Data only: they draw nothing.
   */
  slope?: RoofSlope;
  /** `eaves <mm>` after the outline, with neither {@link slope} nor {@link edges}: a flat roof's top (card RM9.464). */
  eaves?: Expr;
  /** The `eaves` clause, word to value, for its `E_HEIGHT_RANGE`. */
  eavesSpan?: Span;
  /**
   * The faces of a roof by edge (card RM9.140, `edges eave|verge|wall … pitch <deg>
   * [eaves <mm>]`): one word per written point, edge `i` running from point `i` to `i + 1`. Absent =
   * no such faces. Never together with {@link slope}. Data, plus the hips drawn dashed.
   */
  edges?: RoofEdges;
  /** `dormer …` after the planes, in written order (card RM9.430). Absent unless written. */
  dormers?: RoofDormer[];
  /**
   * `status existing|demolish|new`, the statement's last clause: what becomes of the
   * roof in a remodel, as a wall's {@link WallNode.status}. Absent unless written. It draws
   * nothing; a `demolish` roof is no ceiling and hosts only a `demolish` `roof_window`.
   */
  status?: WallStatus;
}

/** The clauses after `roof … edges`, in their one written order. */
export interface RoofEdges extends Omit<RoofSlope, "dir"> {
  /** One word per written outline point, edge `i` from point `i` to `i + 1`. */
  words: RoofEdgeWord[];
  /** The `edges` clause, word to its last edge word: its `E_ROOF_EDGES` points here. */
  span: Span;
}

/** The clauses after `roof … ridge x|y` / `rise <side>`, in their one written order. */
export interface RoofSlope {
  /** `x`/`y` for a gable's ridge axis, or the page side a mono-pitch rises toward. */
  dir: "x" | "y" | "up" | "down" | "left" | "right";
  /** Degrees from horizontal, `0 < pitch < 90`. */
  pitch: Expr;
  /** Where {@link pitch} was written: a refusal of the height it derives points here. */
  pitchSpan?: Span;
  /** Height of the plane at its support line (an outer wall face, or a `polygon`'s own edge),
   *  mm above this storey's finished floor. Absent = the storey height. */
  eaves?: Expr;
  /** The `eaves` clause, word to value, for its `E_HEIGHT_RANGE`. */
  eavesSpan?: Span;
  /** The finished ceiling: its height at the inner face of the bearing wall (the kneewall), mm. */
  ceiling?: Expr;
  /** The `ceiling` clause, word to value, for `E_HEIGHT_RANGE`/`E_ROOF_CEILING`. */
  ceilingSpan?: Span;
  /** The lining's own rise over run (`slope 3/4`), only after `ceiling`. Absent = parallel to the roof. */
  slope?: Expr;
  /** The `slope` clause, word to value, for `E_HEIGHT_RANGE`/`E_ROOF_CEILING`. */
  slopeSpan?: Span;
  /** A flat collar ceiling cutting the lining at this height, mm. Only after `ceiling`. */
  flat?: Expr;
  /** The `flat` clause, word to value, for `E_HEIGHT_RANGE`/`E_ROOF_CEILING`. */
  flatSpan?: Span;
  /** `up|down|left|right` after a `ridge`'s common values, in written order: what that side has of its own. */
  sides?: RoofSide[];
}

/** One side of a gable: the clauses written for it. One not written keeps the common value. */
export interface RoofSide extends Pick<RoofSlope, "pitchSpan" | "eaves" | "eavesSpan" | "ceiling" | "ceilingSpan"> {
  side: "up" | "down" | "left" | "right";
  /** The side word, for `E_ROOF_SIDE`. */
  span: Span;
  pitch?: Expr;
}

/** `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`: a wall dormer on one eave of a gable. */
export interface RoofDormer extends Pick<RoofSlope, "pitch" | "pitchSpan" | "eavesSpan" | "ceiling" | "ceilingSpan"> {
  side: RoofSide["side"];
  /** Where its two cheeks stand, along the eave, in the plan's coordinates. */
  from: Expr;
  to: Expr;
  /** The two coordinates, for `E_ROOF_DORMER`. */
  rangeSpan: Span;
  /** `dormer` and its side, for `E_ROOF_DORMER`. */
  span: Span;
  /** Height of its plane at the wall's outer face, mm above this storey's finished floor. */
  eaves: Expr;
}

/**
 * `void [id=] at (x,y) size WxH` — a hole in THIS storey's floor plate: a stair well, a
 * double-height living room, an atrium.
 *
 * Drawn as the conventional dashed rectangle with both diagonals, and it OBSTRUCTS
 * circulation (you cannot walk across a hole) while leaving the room's area alone — the
 * area a schedule reports is the floor area of the *room*, and subtracting the well would
 * make the drawing and the table disagree about a number neither of them measured. Two
 * spellings, the `outdoor` pair: `at`+`size`, or a `polygon` ring whose every edge is
 * horizontal or vertical (an L, a U); a slanted ring is refused (`E_VOID_POLY`).
 */
export interface VoidNode extends NodeBase {
  kind: "void";
  /** Top-left corner; absent exactly when {@link VoidNode.polygon} is present. */
  at?: ExprPoint;
  /** Width × height; absent exactly when {@link VoidNode.polygon} is present. */
  size?: { w: Expr; h: Expr };
  /** An explicit, implicitly-closed rectilinear ring — mutually exclusive with `at`+`size`. */
  polygon?: ExprPoint[];
  /** `rail <edges>` — which edges carry a railing, as written: side words (and `all`/`none`)
   *  on the rectangle, `all`/`none` or 0-based edge numbers on the ring. Absent = no railing. */
  rail?: (RailEdge | number)[];
  /** UTF-16 span of the `rail` clause itself, for `E_VOID_RAIL`. */
  railSpan?: Span;
}

/**
 * The ground surfaces `outdoor <kind>` draws, in canonical order.
 *
 * A closed value set, so it lives here once and INTERPOLATES into every description of
 * itself (the spec line, the GBNF production, the parser's accept-list, the diagnostic
 * that refuses an unknown word). `test/closed-vocabularies.test.ts` discovers it by
 * walking this module's exports, so every value must also appear in `KEYWORDS.enum` or
 * that test goes red — which is the point: a word the parser accepts and no renderer
 * highlights is the `dims auto overall` defect.
 *
 * `balcony` is deliberately IN this list rather than an element of its own. It is a
 * ground surface like the rest — it takes the same `at`/`size`, the same label, the same
 * `describe()` row — and differs only in carrying a railing and a plain tint instead of a
 * material hatch. A separate keyword would have duplicated the whole statement grammar to
 * express one extra clause.
 */
export const OUTDOOR_KINDS = Object.freeze([
  "lawn",
  "planting",
  "paving",
  "deck",
  "gravel",
  "water",
  "driveway",
  "patio",
  "balcony",
  "sand",
  "soil",
] as const);
/** One `outdoor <kind>` ground surface. */
export type OutdoorKind = (typeof OUTDOOR_KINDS)[number];

/**
 * The edges a `rail <edges>` clause may name, canonical order.
 *
 * `all` and `none` are the two whole-rectangle answers and are mutually exclusive with a
 * per-edge list; the other four are the rectangle's sides in page terms (`top` is the
 * smaller-y edge), which is what every other rectangle clause in the language means by
 * them. Under a `place … rotate`/`mirror` they are remapped by the frame — see
 * `src/frame.ts` — because an edge name is a page fact and a frame turns the page.
 */
export const RAIL_EDGES = Object.freeze(["top", "bottom", "left", "right", "all", "none"] as const);
/** One `rail` edge word. */
export type RailEdge = (typeof RAIL_EDGES)[number];

/** The four sides of a balcony rectangle, the subset {@link RAIL_EDGES} that names an
 *  actual edge (`all`/`none` are quantifiers over these four, not members of them). */
export const RAIL_SIDES = Object.freeze(["top", "bottom", "left", "right"] as const);
/** One side of a balcony rectangle. */
export type RailSide = (typeof RAIL_SIDES)[number];

/**
 * `outdoor … steps down|up <side> risers <n> going <mm> [drop <mm>]`: a flight of outside steps off one side of a
 * rectangular surface. `side` is a side of the page, as `rail`'s are.
 */
export interface OutdoorSteps {
  /** Which way the steps go from the surface. */
  dir: "down" | "up";
  /** The side of the page they leave the surface on. */
  side: RailSide;
  /** How many risers: `n` have `n - 1` treads between them. */
  risers: Expr;
  /** The depth of one tread, in mm. */
  going: Expr;
  /** The whole height, always positive: data, never printed. */
  drop?: Expr;
  /** UTF-16 span of the clause, for `E_OUTDOOR_STEPS`. */
  span: Span;
}

/**
 * `outdoor [id=] <kind> (at (x,y) size WxH | polygon (x,y) …) [label "…"] [rail <edges>] [steps …]`
 * — a ground surface OUTSIDE the building: lawn, paving, a deck, a pool, a balcony.
 *
 * Two spellings of one element, exactly as `room` has `at`+`size` / `polygon`: `at`+`size`
 * for the rectangle that most terraces are, `polygon` for the ring that a garden edge
 * usually is. Never both — the parser takes whichever word follows the kind.
 *
 * `rail` is `balcony`-only and rectangle-only; every other kind refuses it
 * (`E_OUTDOOR_RAIL`) rather than ignoring it, the `E_DOOR_KIND_CLAUSE` precedent.
 */
export interface OutdoorNode extends NodeBase {
  kind: "outdoor";
  /** Which ground surface this is — decides the hatch, the tint and the CAD layer. */
  surface: OutdoorKind;
  /** Top-left corner; absent exactly when {@link OutdoorNode.polygon} is present. */
  at?: ExprPoint;
  /** Width × height; absent exactly when {@link OutdoorNode.polygon} is present. */
  size?: { w: Expr; h: Expr };
  /** An explicit, implicitly-closed ring — mutually exclusive with `at`+`size`. */
  polygon?: ExprPoint[];
  /** Label as a string-interpolation template, evaluated at resolve. */
  label?: Expr;
  /** `rail <edges>` — which edges of a balcony carry a railing. Absent = derived (every
   *  edge with no wall behind it). An empty-meaning `none` is stored as the literal word
   *  so `arch fmt` can re-emit what the author wrote. */
  rail?: RailEdge[];
  /** UTF-16 span of the `rail` clause itself, for `E_OUTDOOR_RAIL`. */
  railSpan?: Span;
  /** `steps down|up <side> …`: the steps that leave a rectangle. */
  steps?: OutdoorSteps;
}

/**
 * The three fence styles, canonical order. Default `picket`.
 *
 * They are NOT called `rail`: `rail` is the balcony clause introducer above and lives in
 * `KEYWORDS.attribute`, and no word in `src/grammar/tokens.ts` may appear in two
 * categories (the generators build flat alternations and would have to learn about
 * duplicates). `post` names what the style draws — posts at a derived pitch carrying one
 * line — so the drawing and the word agree.
 */
export const FENCE_STYLES = Object.freeze(["picket", "panel", "post"] as const);
/** One `fence <style>` word. */
export type FenceStyle = (typeof FENCE_STYLES)[number];

/**
 * `fence [id=] [<style>] { (x,y) (x,y) … [close] }` — a boundary line on the ground.
 *
 * The style word LEADS, like a door kind and like `room polygon`, rather than trailing as
 * `… style picket`: a trailing `style` word is ambiguous with the `style <kind> { … }`
 * plan statement, and a fence parser that consumed it greedily would eat the next
 * statement.
 *
 * A fence is emphatically NOT a thin wall: it hosts no opening, has no poché, never
 * appears in `describe().walls`, and takes no part in the access graph or the room
 * boolean. It draws and it measures, and that is all.
 */
export interface FenceNode extends NodeBase {
  kind: "fence";
  /** How it draws; `picket` when the word is omitted (stored resolved). */
  style: FenceStyle;
  /** Polyline vertices in order (at least two). */
  points: ExprPoint[];
  /** Whether the run closes back to its first vertex. */
  closed: boolean;
  /**
   * UTF-16 span of the FIRST `arc … radius …` clause written in the body, when one was.
   *
   * The clause is fully CONSUMED at parse (a point, a radius and up to two modifier
   * words) and refused at resolve with `E_FENCE_CURVED`, rather than failed at parse.
   * Two reasons, and both matter: a parse failure would carry `E_PARSE` and so could not
   * be selected with `arch lint --code` or explained with `arch explain`; and skipping
   * the clause without consuming it would leave the radius to be read as the next
   * vertex, which turns one clear refusal into a cascade of shapeless ones.
   */
  arcSpan?: Span;
}

/**
 * The `route` kinds (DS16, RM9.79): a pedestrian, vehicle, fire-access or service route. A kind is
 * data: it picks the line type, the CAD layer and the legend row, and `show route <kind>` names it.
 */
export const ROUTE_KINDS = Object.freeze(["ped", "veh", "fire", "service"] as const);
/** One `route <kind>` word. */
export type RouteKind = (typeof ROUTE_KINDS)[number];

/**
 * `roof_window [id=…] at (x,y) width <mm> length <mm> [roof <id>]` — a window in a declared roof
 * plane (RM9.146): `at` its centre in plan, `width` along the plane's level line, `length` up the
 * slope as true length in the plane, `roof` the host when written.
 */
export interface RoofWindowNode extends NodeBase {
  kind: "roof_window";
  at: ExprPoint;
  width: Expr;
  length: Expr;
  /** `roof <id>`: the host roof, when written. */
  roof?: string;
  roofSpan?: Span;
  /** `status existing|demolish|new`, the last clause. Absent unless written. Data only. */
  status?: WallStatus;
}

/**
 * `route [id=…] <ped|veh|fire|service> (x,y) (x,y) … [label "…"]` — a route across the plan
 * (DS16; RM9.79). Hidden by default: it draws only when the plan writes `show route <kind>` for
 * its kind ({@link PlanNode.showRoutes}), and `describe().routes[]` reports it either way. It is
 * a line and nothing else: it hosts nothing, joins no graph and implies no right, capacity or
 * other fact beyond its points.
 */
export interface RouteNode extends NodeBase {
  kind: "route";
  /** The kind word, which leads (as a `fence` style does). */
  routeKind: RouteKind;
  /** Polyline vertices in order (at least two). */
  points: ExprPoint[];
  /**
   * UTF-16 span of each written point, `(` to `)`, in {@link points} order: `W_ROUTE_ZERO_LENGTH` points at a repeat.
   * Named `…Span` though it is a list: every reader that compares statements (`impact`, `reroll`, the print
   * round-trip) drops a key ending in `Span` as position, not content.
   */
  pointsSpan?: Span[];
  /** `label "…"`: the route's printed name, drawn along its longest segment (a string expression). */
  label?: Expr;
}

/** One room child of a `strip` block. It carries its main-axis extent and an
 *  optional cross-axis override; the strip supplies the shared cross dimension
 *  when the child omits it. Expanded into an ordinary absolute {@link RoomNode}
 *  during resolve. */
export interface StripRoomChild {
  /** `floor <pattern>`, carried to the room the strip expands to. */
  floor?: FloorClause;
  /** `floor_offset <mm>`, carried to the room the strip expands to. */
  floorOffset?: Expr;
  floorOffsetSpan?: Span;
  id: string;
  /** Main-axis extent (width for a right/left strip, height for a down/up strip). */
  main: Expr;
  /** Optional cross-axis extent — overrides the strip's shared `height`/`width`. */
  cross?: Expr;
  label?: Expr;
  uses?: UseKind[];
  line: number;
  span?: Span;
}

/** The four fill axes a `strip` may run along, canonical order — one source for the
 *  parser's accept-list, its diagnostic and the spec's grammar line. */
export const STRIP_DIRS = Object.freeze(["right", "left", "down", "up"] as const);
/** A `strip <dir>` fill axis. */
export type StripDir = (typeof STRIP_DIRS)[number];

/**
 * `strip <dir> at (x,y) gap G (height|width) H { room … }` — a row/column of rooms
 * laid out end to end. `dir` is the fill axis (`right`/`left`/`down`/`up`); each
 * room's main-axis offset is the running sum of prior extents plus `gap`, and the
 * shared cross dimension is the strip's `height` (horizontal) or `width` (vertical),
 * overridable per room. Expanded to ordinary absolute-placed rooms in resolve, so
 * everything downstream is unchanged. A top-level block only (no nesting).
 */
export interface StripNode extends NodeBase {
  kind: "strip";
  dir: StripDir;
  /** Origin corner (top-left of the first room). */
  at: ExprPoint;
  /** Spacing (mm) between consecutive rooms along the fill axis. */
  gap: Expr;
  /** Shared cross-axis dimension (`height` for horizontal, `width` for vertical). */
  cross?: Expr;
  rooms: StripRoomChild[];
}

/**
 * `level <n> ["Name"] { … }` — one **storey** of a multi-storey building.
 *
 * A plan is either single-storey (no `level` block anywhere, the historical shape) or
 * entirely made of level blocks: a drawable statement sitting beside a level block is
 * `E_LEVEL_MIX`. Plan-level *settings* ({@link PLAN_SETTING_KEYWORDS}), the plan-global scope
 * (`let`/`set`/`component`/`import`), a `keep stacked` or `keep site` and a plan-level-only element (the
 * `section` mark) stay OUTSIDE the levels and apply to every one of them — one building, one
 * sheet spec, one set of components.
 *
 * `level` is an integer: `0` and negatives are legal (`level -1 "Basement"`). Numbers must
 * be unique (`E_LEVEL_DUP`) and are drawn in ASCENDING order — the lowest level is page 1
 * (`compile().svg`, `describe()`'s top-level facts). Ids are unique *within* a level, so
 * the same id on two levels is legal and means vertical identity (a stair, a riser).
 *
 * Everything stays expand-time (ADR 0003): each level's body resolves to its own
 * {@link import("./ir.js").ResolvedPlan} and its own Scene, so a storey is one drawing.
 */
export interface LevelNode extends NodeBase {
  kind: "level";
  /** The storey number as authored (integer; 0/negative legal). */
  level: number;
  /** Optional storey name (`level 1 "Ground floor"`) — a fact + a title-block row. */
  name?: string;
  /**
   * `level 2 ["Name"] height <expr> { … }` — this storey's floor-to-floor height, in mm.
   * It sits in the HEADER, before the block, because the body is an ordinary
   * statement list where a standalone `height` raises `E_PARSE`.
   *
   * Absent unless authored, in which case the storey takes the plan's `height`, then
   * {@link import("./datum.js").STOREY_HEIGHT}. It is what every wall on this storey
   * inherits, and what the storeys ABOVE it are elevated by — which is why elevation
   * accumulates rather than multiplying (see `elevationOf`).
   */
  height?: Expr;
  /** UTF-16 span of the `height` clause, for `E_HEIGHT_RANGE`. */
  heightSpan?: Span;
  /**
   * `slab <expr>` — the total depth of the floor construction UNDER this storey's floor, finish
   * included, in mm (MF-D1). It sits after `height` in the header. It draws nothing: it is what
   * the storey BELOW reads to derive its clear height.
   */
  slab?: Expr;
  /** UTF-16 span of the `slab` clause. */
  slabSpan?: Span;
  /** `clear <expr>` — this storey's clear height, floor to ceiling, in mm, after `slab` (RM-D17). */
  clear?: Expr;
  /** UTF-16 span of the `clear` clause. */
  clearSpan?: Span;
  body: Statement[];
}

/**
 * `zone <id> ["Label"] { … }` — a **wing / department / departmental grouping**: a purely
 * LEXICAL container that labels the statements written inside it.
 *
 * It has **zero geometric semantics**. Every statement in the body resolves *exactly* as
 * if the `zone … { }` wrapper were not written — same coordinates, same ids, same
 * auto-id numbering, same `let`/`set` visibility (a zone is deliberately **not** a scope,
 * which is what makes that law total), byte-identical Scene and SVG unless it writes a
 * {@link ZoneNode.fill}, which tints ground surfaces. The only other thing it
 * adds is metadata: every element born inside it records the zone's dotted **path**, and
 * `describe().zones` reports the grouping.
 *
 * Membership is by **DECLARATION, never by geometry** (ADR 0005 — facts, no invisible
 * architect): a room is in a wing because the author wrote it in that wing's block, not
 * because the compiler noticed it sits on the west side of the building.
 *
 * Zones **nest**: a `room` inside `zone west { zone galleries { … } }` records the path
 * `west.galleries`, and the innermost zone is the one it belongs to directly. A zone may
 * be written wherever a statement may (plan level, inside a `level` block, inside a
 * `for`/`if`/`while` body, inside a `component`); re-declaring the same path (a `zone` in
 * a `for` loop, say) MERGES — the first declaration's label wins.
 */
export interface ZoneNode extends NodeBase {
  kind: "zone";
  // The zone's own identifier is {@link NodeBase.id} — the last segment of its path.
  /** Optional printed name (`zone west "West wing"`), a fact + a schedule group heading. */
  label?: string;
  /** `fill "#rrggbb"` (RM9.80b), as written: the tint of the `outdoor` surfaces this zone is the innermost
   *  written one of. Drawing only. */
  fill?: string;
  /** UTF-16 span of the `fill` value (its string literal). */
  fillSpan?: Span;
  body: Statement[];
}

/** Discriminated union of all element AST nodes (registry-dispatchable). */
export type AstElement =
  | WallNode
  | RoomNode
  | DoorNode
  | WindowNode
  | OpeningNode
  | FurnitureNode
  | DimNode
  | ColumnNode
  | StairNode
  | ElevatorNode
  | EscalatorNode
  | RoofNode
  | VoidNode
  | OutdoorNode
  | FenceNode
  | WallsFromRoomsNode
  | SectionNode
  | RouteNode
  | RoofWindowNode;

/**
 * `section <id|int> (x,y)->(x,y) look <compass>` — a plan's section mark (RM6.1; design
 * `docs/plans/product-roadmap/design/slab-and-section.md` §2): where a section cuts the building and
 * which way it looks. A plan-level statement only, parsed into the lowest storey and drawn on that
 * page. `section` is no reserved word: the parser reads it only at a statement start, followed by a
 * name or a whole number and then `(`. The name is the mark's own (`describe().sections[].id`), in
 * a namespace of its own like an axis label, so the node's {@link NodeBase.id} stays empty and the
 * element takes an auto-id.
 */
export interface SectionNode extends NodeBase {
  kind: "section";
  /** The mark's name as written: an identifier, or a positive whole number printed by `fmt0`. */
  name: string;
  /** UTF-16 span of the name, for `E_SECTION_DUP`. */
  nameSpan: Span;
  /** The cut line's two ends, as written. */
  from: ExprPoint;
  to: ExprPoint;
  /** `look <compass>`: the compass direction the section looks in. */
  look: CompassWord;
  /** UTF-16 span of the `look` clause, for `E_SECTION_LOOK`. */
  lookSpan: Span;
}

/**
 * `walls from rooms exterior <t_ext> partition <t_int> [{ except <room> … }]` — one statement
 * that derives the whole wall set of the group it is written in from the rooms resolved there
 * (ADR 0028 §3): the exterior ring on the outline of the room union and a partition on every
 * shared edge run, less the pairs its clauses name: `open [id=<name>] between <A> and <B>
 * [width <mm>]` voids the pair's run with a derived leaf-less opening, and `between <A> and
 * <B> thickness <mm>` sets that one partition's thickness.
 */
export interface WallsFromRoomsNode extends NodeBase {
  kind: "walls";
  /** The exterior ring's thickness. */
  exterior: Expr;
  /** The written exterior thickness, for `W_GRID_SNAPPED` (RM1.4). No semantics. */
  exteriorSpan?: Span;
  /** The partitions' thickness. */
  partition: Expr;
  /** The written partition thickness, for `W_GRID_SNAPPED` (RM1.4). No semantics. */
  partitionSpan?: Span;
  /** The rooms left out of the derivation, in source order, each with its own span. */
  except: Array<{ id: string; span: Span }>;
  /** The `open between` / `between … thickness` clauses, in source order. Absent when the
   *  statement has none, so a statement without them parses to the node it always did. */
  pairs?: WallsPairClause[];
  /** `status <s>` after the thicknesses: the status of every wall the statement derives
   *  (preview-and-remodel B3a; {@link WallNode.status}). Absent unless written. */
  status?: WallStatus;
}

/** One room named by a `walls from rooms` pair clause, with its own span. */
export interface WallsPairRoom {
  id: string;
  span: Span;
}

/** A pair clause of `walls from rooms` (ADR 0028 §3); `span` covers the whole clause. */
export type WallsPairClause =
  | {
      kind: "open";
      /** The authored `id=` of the derived opening, with the name's span. */
      id?: { id: string; span: Span };
      a: WallsPairRoom;
      b: WallsPairRoom;
      width?: Expr;
      span: Span;
    }
  | { kind: "thickness"; a: WallsPairRoom; b: WallsPairRoom; thickness: Expr; span: Span };

/** `let NAME = <expr>` — a binding statement. */
export interface LetNode extends NodeBase {
  kind: "let";
  name: string;
  value: Expr;
}

/** `NAME(args)` — instantiate a component (expanded during resolve). */
export interface InstanceNode extends NodeBase {
  kind: "instance";
  name: string;
  args: Expr[];
}

/** A quarter-turn a `place` may apply to a component instance. */
export type PlaceRotate = 0 | 90 | 180 | 270;

/**
 * `place NAME(args) as <name> at (x,y) [rotate 0|90|180|270] [mirror x|y]` —
 * instantiate a component as an **addressable, transformed instance** (component v2).
 *
 * This is the counterpart of the bare call `NAME(args)`, which stays a **legacy macro**:
 * it splices the body into the caller's coordinate system and the caller's id space, with
 * global per-kind auto-id counters. `place` instead treats the component as a closed
 * world authored in LOCAL coordinates from `(0,0)`:
 *
 *  - `as <name>` is REQUIRED — the instance is addressable, and every id born inside it is
 *    namespaced `<name>.<id>` (auto-id counters restart per instance, so two instances are
 *    order-independent).
 *  - `at (x,y)` is REQUIRED — where the component's local origin lands. There is no
 *    implicit placement: a component that must be positioned by the caller says so.
 *  - `rotate`/`mirror` are a **rigid transform of the whole instance**, applied to the
 *    resolved sub-plan. Both are exact (quarter turns + axis reflections, integer
 *    arithmetic — never trig), so output stays byte-stable.
 *
 * `mirror x` flips the instance LEFT↔RIGHT (its x coordinates negate); `mirror y` flips it
 * TOP↔BOTTOM. A mirror is a real physical reflection: door swings come out mirror-image.
 */
export interface PlaceNode extends NodeBase {
  kind: "place";
  /** Component (or whole-file import alias) being instantiated. */
  name: string;
  args: Expr[];
  /** The `as <name>` instance name — required; also the id namespace prefix. */
  alias: string;
  /** UTF-16 span of the alias token, for the duplicate-instance diagnostic. */
  aliasSpan?: Span;
  /** Where the component's local origin lands in the caller's coordinates. */
  at: ExprPoint;
  /** Quarter-turn applied to the instance (default 0). */
  rotate?: PlaceRotate;
  /** Axis reflection applied to the instance before the rotation. */
  mirror?: "x" | "y";
}

/** `for NAME in <expr> { body }` — expanded over the iterable during resolve. */
export interface ForNode extends NodeBase {
  kind: "for";
  varName: string;
  iter: Expr;
  body: Statement[];
}

/** `if <expr> { then } [else { else }]` — control flow, expanded during resolve. */
export interface IfNode extends NodeBase {
  kind: "if";
  cond: Expr;
  then: Statement[];
  else?: Statement[];
}

/** `while <expr> { body }` — bounded loop, expanded during resolve. */
export interface WhileNode extends NodeBase {
  kind: "while";
  cond: Expr;
  body: Statement[];
}

/** `NAME = <expr>` — reassign an existing binding (expand-time, makes `while`
 *  loops terminate). Distinct from `let`, which declares. */
export interface AssignNode extends NodeBase {
  kind: "assign";
  name: string;
  value: Expr;
}

/** One `key: value` override inside a `set` rule. */
export interface SetOverride {
  key: string;
  value: Expr;
}

/** `set <kind>(key: value, …)` — override defaults for subsequent elements of
 *  that kind, scoped to the enclosing block. */
export interface SetNode extends NodeBase {
  kind: "set";
  target: ElementKind;
  over: SetOverride[];
}

/**
 * One target of a `keep` (ADR 0033, PS4.3): a datum or an element, as written.
 *
 * - `room`: `<room>.<word>`, a rectangular room's edge or centre (`a.right`, `west.main.left`), the
 *   word being a frame word or a compass alias (ADR 0028 §2);
 * - `axis`: `axis <label>`, a positioning axis;
 * - `el`: a bare id (`p`, `west.p`), optionally `segment <n>`: a straight wall read as its
 *   centreline, or, where the form allows one, a room, an opening, a piece of furniture or a
 *   vertical element. Which it is, is decided when the keep is measured.
 */
export type KeepRef =
  | { t: "room"; room: string; word: string; span: Span }
  | { t: "axis"; label: string; span: Span }
  | { t: "el"; id: string; segment?: number; span: Span };

/** The grade of a `keep` (the IFC `IfcConstraintEnum` ladder); `hard` is the default, and
 *  `advisory` for the forms that read the lot (ADR 0038; `keepGradeOf`, `src/keep.ts`). */
export type KeepGrade = "hard" | "soft" | "advisory";

/** The forms of a `keep`, by their measure: the seven of ADR 0033, and the three that read the lot
 *  (ADR 0038): the author's own setbacks, site coverage (`max`, the percentage as written) and
 *  floor area ratio. */
export type KeepForm =
  | { form: "align"; refs: KeepRef[] }
  | { form: "equal"; measure: "width" | "depth"; refs: KeepRef[] }
  | { form: "offset"; x: KeepRef; from: KeepRef; mm: Expr }
  | { form: "min-clear"; room: KeepRef; mm: Expr }
  | { form: "on-axis"; axis: KeepRef; wall: KeepRef }
  | { form: "stacked"; target: KeepRef; levels: Expr[] }
  | { form: "fixed"; datum: KeepRef; mm: Expr }
  | { form: "site-setback"; sides: { side: "front" | "side" | "rear"; mm: Expr }[] }
  | { form: "site-coverage"; max: Expr }
  | { form: "site-far"; max: Expr };

/**
 * `keep <form> [hard|soft|advisory]` — a declared invariant `compile()` checks and never solves
 * (ADR 0033). A control statement, not an element: it has no id, draws nothing and moves
 * nothing. `grade` is the written grade, absent for the default `hard`.
 */
export type KeepNode = NodeBase & { kind: "keep"; grade?: KeepGrade } & KeepForm;

/**
 * A statement the parser could not parse. Instead of silently dropping the
 * broken region, the parser emits one of these (capturing the skipped span and
 * the diagnostic message), so the tree stays lossless and tooling can see the
 * hole. It carries no geometry; `resolve` skips it.
 */
export interface ErrorNode extends NodeBase {
  kind: "error";
  message: string;
}

/** A plan-body statement in source order. */
export type Statement =
  | AstElement
  | LetNode
  | InstanceNode
  | PlaceNode
  | ForNode
  | IfNode
  | WhileNode
  | AssignNode
  | SetNode
  | StripNode
  | LevelNode
  | ZoneNode
  | KeepNode
  | ErrorNode;

/**
 * Statement kinds that may sit at plan level in a MULTI-STOREY plan (beside the `level`
 * blocks): the plan-global scope only — `let` bindings, `set` defaults, an `assign`, and
 * an already-reported parse `error` — and a `keep`, which draws nothing: a `stacked` keep and
 * the `site` forms (ADR 0038) belong at the root, and any other form there is refused at resolve (`E_KEEP_PLACEMENT`, ADR
 * 0033), once for the plan rather than per storey. Anything else draws, so it belongs to exactly one
 * storey and mixing it with levels is `E_LEVEL_MIX`. (Settings, `component`s and
 * `import`s are not body statements at all — they are plan fields — so they are always
 * shared.)
 */
export const LEVEL_SHARED_KINDS: readonly Statement["kind"][] = Object.freeze([
  "let",
  "set",
  "assign",
  "error",
  "level",
  "keep",
]);

/**
 * The plan-level **settings**: every keyword the plan-body switch in `src/parser.ts` reads into a
 * plan field rather than a body statement, plus `sheet text`, read before that switch. They are
 * one per sheet, so they stay beside the `level` blocks and an imported module's are ignored.
 * `E_LEVEL_MIX`'s remedy is built from this list, and `test/levels.test.ts` fails when the
 * parser's switch reads a setting this list does not name.
 */
export const PLAN_SETTING_KEYWORDS = Object.freeze([
  "units",
  "grid",
  "paper",
  "scale",
  "height",
  "datum level",
  "north",
  "site",
  "dims",
  "title",
  "axes",
  "schedule",
  "legend",
  "notes",
  "accTitle",
  "accDescr",
  "theme",
  "style",
  "sheet text",
] as const);

/**
 * What may stay beside the `level` blocks, as one phrase: the settings ({@link PLAN_SETTING_KEYWORDS}),
 * the declarations, the plan-global scope ({@link LEVEL_SHARED_KINDS}), a `keep stacked` or `keep site` and the
 * plan-level-only element (the `section` mark). `E_LEVEL_MIX`'s catalogue remedy (`LEVEL_MIX_FIX`,
 * `src/level-mix-fix.ts`) reads it, and `test/levels.test.ts` fails when a plan-level form is missing from it.
 */
export const LEVEL_MIX_STAYS_OUTSIDE =
  `settings (${PLAN_SETTING_KEYWORDS.map((k) => `\`${k}\``).join("/")}), \`component\`/\`import\` declarations, ` +
  "the plan-global `let`/`set`, a `keep stacked` or `keep site`, and a plan-level `section` mark";

/** `component NAME(params) { body }` — a reusable parameterised sub-plan. */
export interface ComponentDef {
  name: string;
  params: string[];
  body: Statement[];
  line: number;
  span?: Span;
  /**
   * The module path this definition was parsed from, when it came in through an
   * `import`. Its `body`'s spans (and therefore every fix edit derived from them) are
   * offsets into THAT file, not into the compiled source — so every diagnostic raised
   * while expanding this body carries it as {@link import("./diagnostics.js").Diagnostic.file},
   * and `applyFixes` refuses to splice a foreign-file edit into the importer. Absent for
   * a component declared in the compiled source (the historical case).
   */
  file?: string;
  /**
   * The component map this body's calls resolve against, when it is not the importing
   * plan's. Set for the synthetic whole-file component built by `import "x.arch" as N`,
   * so a module that calls its OWN private helpers still expands after being imported by
   * name alone. Absent = its own file's components, then the caller's (`calledIn`, `src/import.ts`).
   */
  scope?: Map<string, ComponentDef>;
  /**
   * True for the synthetic component `import "<file>" as <name>` builds out of a
   * module's top-level drawable statements — the "one file authors one room/area"
   * form. Recorded for diagnostics only.
   */
  wholeFile?: boolean;
}

/** One named item in an `import` list, optionally renamed with `as`. */
export interface ImportItem {
  name: string;
  alias?: string;
}

/**
 * `import "<spec>" : a, b as c` (named items) or `import "<spec>" : *` (all).
 * `spec` is a module reference — a relative `.arch` path or a namespaced
 * `@local/name:1.0.0` — resolved through the {@link import("./world.js").World}
 * at link time. Imports bring the module's **components** into this plan.
 */
export interface ImportNode {
  kind: "import";
  spec: string;
  items: ImportItem[];
  /** `import "x": *` — bring in every exported component. */
  star: boolean;
  /**
   * `import "wing.arch" as wing` (no `:` item list) — **whole-file instantiation**: the
   * module's own top-level DRAWABLE statements become one implicit zero-parameter
   * component bound to this name, so a file that draws a room IS a component. The
   * module's plan-level settings (`units`/`grid`/`paper`/`scale`/`north`/`site`/`title`/…) are
   * deliberately IGNORED — settings come from the root plan, because one drawing is
   * issued on one sheet at one scale.
   */
  wholeAs?: string;
  line: number;
  span?: Span;
}

/** The {@link TitleNode} key each `title { … }` field word (`TITLE_FIELDS`) fills. */
export const TITLE_FIELD_KEY: Readonly<Record<TitleField, "project" | "drawnBy" | "date" | "number" | "revision">> =
  Object.freeze({
    project: "project",
    drawn_by: "drawnBy",
    date: "date",
    number: "number",
    revision: "revision",
  });

export interface TitleNode {
  project?: string;
  drawnBy?: string;
  date?: string;
  /** `number "A-101"` — the drawing number, a title-block row. Absent unless authored. */
  number?: string;
  /** `revision "B"` — the drawing's revision, a title-block row. Absent unless authored. */
  revision?: string;
  line: number;
  span?: Span;
}

/** A `sheet text { … }` block: its entries, in written order (`src/sheet-text.ts`). */
export interface SheetTextNode {
  entries: readonly SheetTextEntry[];
  line: number;
  span: Span;
}

/**
 * `axes { x at <expr>, … y at <expr>, … }` — the plan's **positioning axes**
 * (定位轴线, GB/T 50001): author-declared structural datum lines the whole drawing
 * is measured from. Two lists of positions in mm: `x` are vertical lines (read
 * left-to-right, numbered ①②③…), `y` are horizontal ones (read bottom-to-top,
 * lettered ⒶⒷⒸ…).
 *
 * Positions are {@link Expr}s so they evaluate at expand time like every other
 * coordinate (`let W = 6000` then `x at 0, W, 2*W` is legal). They are **datums the
 * author declares, never geometry the compiler derives from walls** (ADR 0005: facts,
 * no invisible architect) — and the labels are the reverse: always derived from
 * sorted position, never authored.
 *
 * Repeated `axes` blocks merge (both lists append), like `theme`.
 */
export interface AxesNode {
  /** Vertical axis positions (x coordinates), in source order. */
  x: Expr[];
  /** Horizontal axis positions (y coordinates), in source order. */
  y: Expr[];
  line: number;
  span?: Span;
}

/**
 * What a `schedule <subject>` statement tabulates: `rooms` (the ROOM SCHEDULE),
 * `openings` (door and window tags plus the DOOR & WINDOW SCHEDULE), `fixtures`
 * (the FIXTURE SCHEDULE) or `outdoor` (the OUTDOOR SCHEDULE of the named ground
 * surfaces). The keyword takes an
 * explicit subject so the surface grows without a second keyword or a respelling. An
 * unrecognised subject is a parse error with a did-you-mean over this list, never a
 * silently ignored word. The subjects are independent opt-ins: a plan may write any of them.
 */
export const SCHEDULE_SUBJECTS = Object.freeze(["rooms", "openings", "outdoor", "fixtures"] as const);
export type ScheduleSubject = (typeof SCHEDULE_SUBJECTS)[number];

/**
 * The four compass words a `site { street … }` may name. Source spells WORDS; every
 * machine surface keeps the LETTERS the tree already uses (`describe().windows[].facing`
 * is `"N"|"S"|"E"|"W"`), so one concept never gets two JSON spellings — the single
 * word→letter mapping is `compassLetter` in `src/site.ts`.
 *
 * Pinned against `KEYWORDS` by `test/site.test.ts`, which also pins that `north` is
 * deliberately NOT in `KEYWORDS.enum` (it already lives in `KEYWORDS.attribute`, because
 * `north up` is a statement — see that test for why the asymmetry is on purpose).
 */
export const COMPASS_DIRECTIONS = Object.freeze(["north", "south", "east", "west"] as const);
export type CompassWord = (typeof COMPASS_DIRECTIONS)[number];

/** Which hemisphere the building sits in — the ONE input that decides which way the
 *  equator lies (`south` in the north, `north` in the south). Not a latitude: no number
 *  here, and nothing downstream computes a sun path from it (see `src/site.ts`). */
export const HEMISPHERES = Object.freeze(["north", "south"] as const);
export type Hemisphere = (typeof HEMISPHERES)[number];

/** The field words of a `site { … }` block, in the order `arch fmt` prints them; the one list the
 *  parser reads them by and `W_SETTING_REPEATED` names them from (RM-D145). */
export const SITE_FIELDS = Object.freeze(["street", "hemisphere", "boundary", "ground", "datum", "terrain"] as const);
export type SiteField = (typeof SITE_FIELDS)[number];

export type RepeatedSettingSlot = (typeof REPEATED_SETTING_SLOTS)[number];

/**
 * `site { street north|south|east|west [hemisphere north|south] }` — where the building
 * sits relative to its street, so a brief can name a direction instead of a letter.
 *
 * A plan-level setting, like `north`, which it composes with: `street` is a TRUE compass
 * direction, and every name derived from it (`back`, `equator_side`, `sunrise_side`,
 * `sunset_side` — see `src/site.ts`) is a compass letter too. Declaring it draws NOTHING
 * and changes no geometry; a plan with no `site` is byte-identical everywhere.
 *
 * `hemisphere` defaults to `north` and is stored resolved, so nothing downstream carries
 * the default a second time.
 */
export interface SiteNode {
  /** The compass direction the building's street frontage faces. Required. */
  street: CompassWord;
  /** Which hemisphere the building sits in; `north` unless the source says otherwise. */
  hemisphere: Hemisphere;
  /**
   * `boundary (x,y) (x,y) …` — the LOT LINE: an implicitly-closed ring naming the piece
   * of ground the building sits on. The one part of `site` that DRAWS anything (a
   * dash-dot property line on `C-PROP`) and the one part that joins the page bounds.
   *
   * Absent unless written, which is what keeps the `site` byte-identity law intact: a
   * `site` block with only `street`/`hemisphere` still draws nothing at all.
   */
  boundary?: ExprPoint[];
  /** UTF-16 span of the `boundary` clause, for its two refusals. */
  boundarySpan?: Span;
  /**
   * `ground <mm>` (BW11) — one constant outdoor ground level, in mm relative to the datum
   * storey's finished floor (up is positive, so a ground below ±0 is negative). A signed
   * literal within ±{@link import("./datum.js").MAX_HEIGHT} (`E_GROUND_RANGE`). Reported on
   * every storey's `describe().heights.ground`; it draws nothing.
   */
  ground?: number;
  /** UTF-16 span of the `ground` clause. */
  groundSpan?: Span;
  /**
   * `datum <mm> "<system>"` (BW15.1) — the absolute elevation of ±0 in mm and the name of the
   * vertical datum it is measured in. A pure label: the core never adds it to any other number.
   * Reported on every storey's `describe().heights`; it draws nothing.
   */
  datum?: SiteDatum;
  /**
   * `terrain { tri (x,y,z) (x,y,z) (x,y,z) … }` (BW15.2) — the ground as the author's (or a
   * surveyor's) triangles, integer mm, z relative to ±0. Validated once by the resolver
   * (`checkTerrain`, `src/terrain.ts`); it draws nothing.
   */
  terrain?: SiteTerrain;
  line: number;
  /** UTF-16 span of the whole `site { … }` block, for the site diagnostics. */
  span?: Span;
}

/**
 * A `site` block that writes no `street` (RM-D144): at least one of `hemisphere`, `boundary` and
 * `ground`. It is `PlanNode.siteWithoutStreet`, never `PlanNode.site`, so {@link SiteNode} keeps its
 * required `street` and every reader of `site` keeps its promise. It names no direction in
 * `describe()`; its `hemisphere`, when written, orients the plan for the orientation rules only
 * (`siteOrientation`, `src/site.ts`). The fields mean what they mean on {@link SiteNode}.
 */
export interface SiteNodeWithoutStreet {
  /** The hemisphere, present only when written (no default: with no street it is the orientation). */
  hemisphere?: Hemisphere;
  boundary?: ExprPoint[];
  boundarySpan?: Span;
  ground?: number;
  groundSpan?: Span;
  datum?: SiteDatum;
  terrain?: SiteTerrain;
  line: number;
  span?: Span;
}

/** One point of a `tri` (BW15.2): whole mm as written, `|x|, |y| ≤ MODEL_RANGE_MM`, `|z| ≤ MAX_HEIGHT`. */
export interface TerrainPoint {
  x: number;
  y: number;
  z: number;
  /** UTF-16 span of the `(x,y,z)`. */
  span: Span;
}

/** One `tri` line (BW15.2): its three points in the order written. */
export interface TerrainTri {
  pts: [TerrainPoint, TerrainPoint, TerrainPoint];
  /** The line its `tri` word stands on, which a diagnostic about another triangle names. */
  line: number;
  /** The column its `tri` word starts at (1-based, as a diagnostic's `col`): an overlap names it
   *  with the line, so a `tri` is told from another written on the same line. */
  col: number;
  /** UTF-16 span from `tri` to its third point. */
  span: Span;
}

/**
 * A site's `terrain { … }` block (BW15.2): the triangles whose points all passed
 * `E_TERRAIN_POINT`, in source order. Nothing re-triangulates, snaps or rounds them.
 */
export interface SiteTerrain {
  tris: TerrainTri[];
  /** UTF-16 span of the `terrain { … }` field. */
  span: Span;
  /** Some point was refused (`E_TERRAIN_POINT`) and its `tri` dropped: the surface is incomplete, so
   *  no wall's ground is read off it (BW15.3). Absent otherwise. */
  refused?: true;
}

/**
 * A site's `datum <mm> "<system>"` (BW15.1): ±0's absolute elevation and its vertical datum's name,
 * both as written. A literal within ±10 000 000 mm (10 km) with at most three decimals, and a name of
 * 1–64 code points (`E_SITE_DATUM`).
 */
export interface SiteDatum {
  /** The absolute elevation of ±0, in mm. */
  mm: number;
  /** The vertical datum's name, free text (`"DHHN2016"`, an EPSG code). */
  system: string;
  /** UTF-16 span of the `datum` clause. */
  span: Span;
}

/**
 * Which marks of a sheet a plan does not draw. The fact stays: a hidden north keeps its bearing and a
 * hidden scale stays operative. Each key is present only when written.
 */
export interface ChromeHide {
  north?: true;
  scale?: true;
  title?: true;
}

export interface PlanNode {
  name: string;
  /** Only "mm" is supported. */
  units: "mm";
  /** Snap module in mm; 0 disables snapping. */
  grid: number;
  /**
   * `paper A1 [landscape|portrait]` — the sheet the drawing is issued on. Declaring it
   * makes {@link scale} **operative**: every annotation size becomes a fixed number of
   * millimetres on that sheet instead of a fraction of the drawing's own size. Absent
   * (the default) → the historical reference-dimension sizing, byte-for-byte.
   */
  paper?: PaperSpec;
  /** UTF-16 span of the `paper` statement, for the sheet diagnostics. */
  paperSpan?: Span;
  /**
   * e.g. "1:50". Without paper the title block reads NOT TO SCALE; with {@link paper} it
   * is the operative drawing scale every size is derived from.
   */
  scale?: string;
  /** UTF-16 span of the `scale` statement, for the sheet diagnostics. */
  scaleSpan?: Span;
  /**
   * `height <expr>` — the building's default floor-to-floor height, in mm (the vertical
   * datum layer). A plan-level SETTING beside `units`/`grid`/`paper`/`scale`, so
   * it applies to every storey; a `level` may override it and a `wall` may override that.
   *
   * Absent unless authored, in which case the datum is
   * {@link import("./datum.js").STOREY_HEIGHT}. **Nothing here draws.** A floor plan is a
   * horizontal cut, so declaring a height moves no 2D byte; it makes the number readable
   * from `describe()` and Plan JSON, and it is the prerequisite for the views that do use
   * it.
   */
  height?: Expr;
  /** UTF-16 span of the `height` statement, for `E_HEIGHT_RANGE`. */
  heightSpan?: Span;
  /**
   * `height <expr> clear <expr>` — a single-storey plan's clear height, floor to ceiling, in mm
   * (RM-D17). Absent unless written. In a multi-storey plan it is `E_CLEAR_SCOPE`: each `level`
   * writes its own in its header. Like every height, it draws nothing.
   */
  clear?: Expr;
  /** UTF-16 span of the `clear` clause. */
  clearSpan?: Span;
  /** A synthetic per-level plan's `level … slab <expr>` (`levelPlanFor`, `src/ir.ts`); never parsed. */
  slab?: Expr;
  /** UTF-16 span of that `slab` clause. */
  slabSpan?: Span;
  /** Set on a synthetic per-level plan (`levelPlanFor`) of a plan that writes a `slab` or a `clear`:
   *  the storey resolves its own clauses, and its clear height is completed once every storey has
   *  resolved (`deriveCeilings`, `src/datum.ts`). Never parsed. */
  _storey?: { ownHeight: boolean };
  north: NorthDir;
  /** UTF-16 span of the plan's `north` statement (`north <dir>`, `north … hidden`), the last one written;
   *  absent when it writes none, and the sheet's arrow then takes the default `up` (read by the
   *  `validate --stage drafting` hint, RM1.2a). Nothing draws, describes or lints from it. */
  northSpan?: Span;
  /** The sheet marks the plan hides (`north … hidden`, `scale … hidden`, `title hidden`). Absent unless written. */
  hide?: ChromeHide;
  /**
   * `site { street … [hemisphere …] }` — the building's relation to its street, and the
   * hemisphere the derived direction names are read in. Absent unless the plan declares
   * it, so an existing plan is byte-identical (nothing here draws or moves anything). A block
   * with no `street` (RM-D144) is {@link siteWithoutStreet} instead; at most one of the two is set.
   */
  site?: SiteNode;
  /** A `site` block that writes no `street` (RM-D144); absent unless written, and never beside {@link site}. */
  siteWithoutStreet?: SiteNodeWithoutStreet;
  /**
   * `datum level <n>` (BW11) sets the finished floor of a declared `level` to ±0.
   * `describe().heights.elevation` reports the lowest storey's elevation relative to that floor.
   * `describe().levels[i].heights.elevation` reports each declared storey's elevation on the same
   * scale. Storeys below the datum have negative elevations. The default is the lowest storey.
   * The last declaration wins, as for `height`. An undeclared storey raises `E_DATUM_LEVEL`.
   * This setting draws nothing. The 3D preview still measures the resolved storeys' own
   * `elevation` from the lowest floor.
   */
  datum?: { level: number; span: Span };
  /** `dims auto [overall|rooms [clear]|walls|all]` — synthesize dimension strings at render. */
  autoDims?: AutoDimsMode;
  /** `axes { x at … y at … }` — author-declared positioning axes (定位轴线). */
  axes?: AxesNode;
  /**
   * `schedule rooms` — draw the ROOM SCHEDULE table in the sheet's bottom band.
   * Absent unless the plan opts in, so an existing drawing is byte-identical.
   * Only ever `"rooms"`: `schedule openings` is its own flag, {@link PlanNode.openingSchedule},
   * so the two subjects compose rather than overwrite each other.
   */
  schedule?: "rooms";
  /**
   * `schedule rooms net` — name the measured net figure on the room stamp. Only set with {@link PlanNode.schedule}.
   */
  scheduleNet?: boolean;
  /**
   * `schedule openings` — tag every door (`D01`…) and window (`W01`…) beside it and draw
   * the DOOR & WINDOW SCHEDULE table in the sheet's bottom band. Presentation only; absent
   * unless the plan opts in, so an existing drawing is byte-identical.
   */
  openingSchedule?: boolean;
  /** Show the width in centimetres on the opening tags. */
  openingScheduleSizes?: true;
  /**
   * `schedule outdoor` — draw the OUTDOOR SCHEDULE: one row per `outdoor` with a written id or
   * label, grouped by zone. Presentation only; absent unless the plan opts in, so an existing
   * drawing is byte-identical.
   */
  outdoorSchedule?: boolean;
  /** Draw the per-room FIXTURE SCHEDULE. */
  fixtureSchedule?: boolean;
  /**
   * `legend` — draw the LEGEND table, derived closed-form from the plan: the conventions the
   * drawing needs explained (its hatches, the `status` walls, the window kinds and a
   * `glazed_sliding` door), never the furniture, whose symbols explain themselves. Absent unless
   * the plan opts in.
   */
  legend?: boolean;
  /**
   * `legend all` — the LEGEND also lists every fixture symbol the drawing uses. Only ever set
   * together with {@link PlanNode.legend}; absent unless written.
   */
  legendAll?: boolean;
  /**
   * `show route <kind>` — draw every `route` of that kind on the plan (RM9.79), in the order the
   * kinds were first written; a repeat is idempotent. A drawing switch only: `lint()` never moves
   * with it, and of `describe()` only the sheet-fit verdict may (SR-D10). Absent unless written, so
   * a plan without it is byte-identical.
   */
  showRoutes?: RouteKind[];
  /**
   * `notes "…" ["…" …]` — the sheet's general NOTES, one entry per string in source
   * order (repeated statements append). Drawn as a numbered NOTES table in the sheet's
   * bottom band; presentation only, never read by `describe()` or `lint()`. Absent
   * unless authored.
   */
  notes?: string[];
  /**
   * `sheet text { … }` — the words the sheet draws and the decimal mark of its numbers, as the
   * plan writes them (`src/sheet-text.ts`). Presentation only, never read by `describe()`; absent
   * unless authored, so an existing drawing is byte-identical.
   */
  sheetText?: SheetTextNode;
  title?: TitleNode;
  /** Explicit accessible title (`accTitle "…"`) — overrides the plan name in the
   *  accessible-SVG `<title>` (`compile(src, { accessible: true })`). Metadata only. */
  accTitle?: string;
  /** Explicit accessible description (`accDescr "…"`) — overrides the derived
   *  caption in the accessible-SVG `<desc>`. Metadata only. */
  accDescr?: string;
  /** Theme overrides from the `theme { … }` directive. */
  theme?: Partial<Theme>;
  /** UTF-16 span of the authored theme `lineWeight` value, for the drawn-pen range check. */
  lineWeightSpan?: Span;
  /** UTF-16 span of the `plan "…"` header: where a plan-level fact with no source span of its
   *  own is reported (a `lineWeight` passed through the compile options). */
  headerSpan?: Span;
  /** Named theme base from `theme <name> { … }` (resolved at lowering). */
  themeBase?: string;
  /** UTF-16 span of the `theme <name>` word, present only when that name is no built-in theme
   *  (`W_UNKNOWN_THEME`, raised by `compile()`, which knows the themes the call registers). */
  themeBaseSpan?: Span;
  /** Wall colour for `theme from "#color"` — opt-in poché derivation. */
  themeFrom?: string;
  /** Per-element style overrides (`style <kind> { … }`), by kind → Theme partial. */
  styles?: Record<string, Partial<Theme>>;
  /** Component definitions, by name. */
  components: Map<string, ComponentDef>;
  /** Module imports (header-level), resolved at link time before resolve. */
  imports: ImportNode[];
  /** All statements (elements, `let`s, instances), in source order. */
  body: Statement[];
  /** Line comments captured as trivia (for the formatter / LSP); not semantic. */
  comments?: Comment[];
  /** How many imperial literals the source holds, and after `link` the modules it imports too
   *  ({@link import("./lexer.js").LexResult.imperial}); absent when none. Read only by a near-miss
   *  hint (UF.13). Not carried by `arch fmt`, which writes millimetres, nor by `astToJson`. */
  imperial?: number;
  /** The suffix a refused `units ft` or `units in` (`feet`, `inches`, …) meant, and the source, whose
   *  text at a length's span says whether it is a bare number: for the hint of `W_LENGTH_IN_METRES`
   *  (RM9.33). Absent on every plan that parses; `astToJson` never carries it. */
  unitMeant?: { unit: "ft" | "in"; src: string };
  /** UTF-16 offset just past the body's opening `{` — lets the formatter tell
   *  file-header comments (before it) from in-body comments. */
  bodyStart?: number;
}
