/**
 * Element registry: the single extension point. Each element type is one module
 * exporting an {@link ElementDef}; parse/resolve/render iterate the registry
 * rather than a hard-coded switch. Adding an element = one new module + one
 * `register` line in `elements/index.ts`.
 */

import type { Token } from "./lexer.js";
import type { AstElement, ElementKind, ExprPoint, NorthDir, Point, RouteKind } from "./ast.js";
import type { Expr, ParseExprOpts, Value } from "./expr.js";
import type { Diagnostic, FixSuggestion, Span } from "./diagnostics.js";
import type { ResolvedElement, RWall, RRoom } from "./ir.js";
import type { Bounds, WallSegment } from "./geometry.js";
import type { Theme } from "./theme.js";
import type { GeometryBackend } from "./geometry/backend.js";
import type { HatchDef } from "./hatches.js";
import type { CadPart, RenderPass, RenderSizes, Paint, ScenePrim, SceneNode, Scene } from "./scene.js";
import type { Frame } from "./frame.js";
import type { Arc } from "./geometry/arc.js";
import type { Side } from "./algebra/d4.js";
import type { DatumAccess } from "./opening-run.js";
import type { Standing } from "./host-spot.js";
import type { SheetText } from "./sheet-text.js";
import type { WallsToCome } from "./room-clear.js";
import { BUILTIN_DEFS } from "./elements/defs.js";

// The layer ordering + Scene types now live in `scene.ts` (the backend-neutral
// IR). Re-exported here so existing element/render imports keep working.
export { RENDER_PASSES } from "./scene.js";
export type { RenderPass, RenderSizes, Paint, ScenePrim, SceneNode, Scene };

/** Parser facade handed to `ElementDef.parse` — the existing recursive-descent helpers. */
export interface ParseCtx {
  peek(o?: number): Token;
  next(): Token;
  eat(type: Token["type"]): Token;
  eatKeyword(kw: string): Token;
  eatIdent(): Token;
  eatNumber(): number;
  eatString(): string;
  isKeyword(kw: string, o?: number): boolean;
  isType(type: Token["type"]): boolean;
  /** Is `value` a keyword that begins a plan/body statement (for parse recovery)? */
  isStatementStart(value: string): boolean;
  /** Parse a `(expr, expr)` point. */
  parsePoint(): ExprPoint;
  /** Parse an arithmetic expression. `opts` tunes the shared Pratt parser for one
   *  slot — see {@link import("./expr.js").ParseExprOpts}; there is deliberately no
   *  second expression grammar. */
  parseExpr(opts?: ParseExprOpts): Expr;
  /** Parse a size: either a `WxH` dimension literal or `<expr> x <expr>`. */
  parseDimensions(): { w: Expr; h: Expr };
  /** Parse a string literal as an expression (a string-interpolation template),
   *  evaluated to text at resolve via {@link ResolveCtx.evalStr}. */
  parseStringExpr(): Expr;
  parseIdOpt(): string;
  /** The span from UTF-16 offset `start` to the end of the last token read. */
  spanFrom(start: number): Span;
  /** Report a fatal parse error at `t` (defaults to the current token); never returns. */
  fail(msg: string, t?: Token): never;
  /** A catalogued fatal error at the current token. Older contexts fall back to fail. */
  failCode?(code: string, msg: string): never;
  /** {@link fail} reported at `span` (a whole statement), with the current token's hints. */
  failAt(msg: string, span: Span): never;
  /** {@link fail} where `t` (the current token by default) should have been one of `near`,
   *  reported at `span` (`t`'s own by default): a misspelling of one of them gets a did-you-mean
   *  hint and a fix that rewrites `t` alone (AF2). Optional, so a caller's own `ParseCtx` stays
   *  valid; the built-in elements fall back to `fail`/`failAt` without it. */
  failNear?(msg: string, near: readonly string[], t?: Token, span?: Span): never;
  /** {@link fail} with what the grammar would have read at `at.t` (the current token by default;
   *  AF4, `Diagnostic.expected`): words as written, punctuation as typed and token classes as
   *  `TOKEN_TEXT` writes them (`src/grammar/tokens.ts`). `at.span` is reported (the token's own by
   *  default), and `at.near` gives {@link failNear}'s did-you-mean. Optional, as `failNear` is:
   *  `failExpected` (`src/clause-order.ts`) falls back to `fail`/`failAt`/`failNear` without it. */
  failExpected?(
    msg: string,
    expected: readonly string[],
    at?: { t?: Token; span?: Span; near?: readonly string[] },
  ): never;
  /** Report a catalogued diagnostic and keep parsing (a duplicate clause, `E_DUP_CLAUSE`). */
  diag(d: Diagnostic): void;
  /** Is `word` a word of the language or of this registry: a keyword of any category, a statement
   *  start, an element keyword (a contextual one included), a room use, a relational direction, a
   *  furniture or fixture kind, a material? Optional, as `failNear` is: without it a caller reads
   *  every word as one it knows (`wallClauseAt`, `src/attach.ts`). */
  isLanguageWord?(word: string): boolean;
  /** Is `word` the keyword of an element of this registry, a contextual one (`section`) included? {@link isStatementStart}
   *  leaves those out. Optional, as `failNear` is: without it a caller knows the words of `isStatementStart` alone. */
  isElementKeyword?(word: string): boolean;
}

/** Semantic-analysis facade handed to `ElementDef.resolve`. */
export interface ResolveCtx {
  grid: number;
  snap(v: number): number;
  snapPt(p: Point): Point;
  /**
   * Evaluate an expression against the current binding environment. A context the compiler
   * builds sets this and the deprecated member below to one function; the built-in elements
   * call whichever of the two a wrapping plugin replaced (`evaluatorOf`, `src/evaluator.ts`).
   * Code that builds a `ResolveCtx` itself provides it (or spreads a context it was given).
   */
  evaluate(e: Expr): number;
  /**
   * @deprecated Use {@link ResolveCtx.evaluate}, the same function on every context the
   * compiler builds. Kept for third-party plugins (ADR 0018, the surface is append-only); removed
   * only at a MAJOR. A method, as it always was (its parameter checks bivariantly); the name is
   * quoted so the declaration holds no `eval` call pattern for code scanners to flag
   * (`test/no-dynamic-code.test.ts`), and the formatter is told to keep the quotes.
   */
  // biome-ignore format: the quotes keep the scanned call pattern out of the source
  "eval"(e: Expr): number;
  /** Evaluate an expression to a string (for interpolated labels/text). */
  evalStr(e: Expr): string;
  /** Evaluate an expression-point to a concrete point. */
  evalPt(p: ExprPoint): Point;
  /** Resolved id of the element currently being resolved. */
  id: string;
  /**
   * This storey's floor-to-floor height in mm (the vertical datum layer) — the
   * `level`'s own `height`, else the plan's, else `STOREY_HEIGHT` (`src/datum.ts`).
   *
   * It is on the context rather than looked up per element because the fallback chain must
   * have exactly one implementation: a wall with no `height` clause is this tall, and an
   * element that re-derived it would be the second place to get it wrong.
   */
  storeyHeight: number;
  /** Resolved walls, ready before openings resolve (walls resolve first). */
  walls: RWall[];
  /** Built lazily once in each resolution scope that uses ordered roof selectors. */
  roofWallIndex?(): ReadonlyMap<string, RWall>;
  /** Resolved rooms (absolute ones carry final coords; relational ones are placed
   *  after resolve, so their `at` is still a placeholder here). */
  rooms: RRoom[];
  hostSegment(at: Point, ref?: string): WallSegment | null;
  isOnWall(at: Point, ref?: string): boolean;
  /**
   * Is a span measured in `file` (another element's `_file`; absent = the compiled source)
   * measured in the same source as the statement now resolving? A related span is read in
   * its diagnostic's source, so one pointing at another element is offered only when this
   * holds: a wall carried in from an imported component's instance has offsets into that
   * module, not into the importer (card AF1).
   */
  sameFile(file: string | undefined): boolean;
  /** Module of the statement now resolving, for elements it derives with their own spans. */
  readonly file?: string;
  /**
   * Does the statement being resolved draw more than one element: a loop's body, a component
   * placed or called twice, a component two storeys call? A fix that writes this element's own
   * numbers into it would write them into the others too (`ownStatement`, `src/fix-producers.ts`).
   * Optional (append-only); absent: one element.
   */
  sharedStatement?(): boolean;
  /** Active `set <kind>(…)` overrides for the element being resolved (by attr
   *  name), or undefined when none are in scope. Elements apply these only to
   *  attributes the user left unspecified. */
  defaults?: ReadonlyMap<string, Value>;
  /** Current time from the {@link import("./world.js").World} seam, when provided.
   *  Absent unless the caller supplied a World with `now` — so time-dependent
   *  output is always injectable (never a hidden `Date.now()`) and stays
   *  deterministic in tests. */
  now?(): Date;
  diag(d: Diagnostic): void;
  /** Report a mistake read off the source text, not off an evaluated value (arithmetic on a
   *  declared axis): it stands as a root cause when its element is dropped for reading the
   *  error value (AF3), where a {@link diag} report goes with the element. Absent: `diag`. */
  rootDiag?(d: Diagnostic): void;
  /**
   * Report `d` now, as {@link diag} does, and give it the `fixes` or `hints` `answer` works out once
   * every opening of the group has resolved: a place on a wall is free only of the openings that stand
   * there, and some are written later (RM9.564). `openings` are the group's own, those of the instances
   * it places, and each one an earlier `answer` of the group placed (`stands`); `inInstance`: the group
   * is a placed component, which sees nothing of the plan round it. A context of the declared
   * members alone hands `answer` on as it was given: the compiler passes it more than these two. One
   * that spreads the compiler's own may pass it only these. In a context of the declared members alone, the places offered for an opening refused
   * `between` two rooms or `on` a room's edge are not checked for what only `lint` reports there, a column
   * in front among them. Optional (append-only).
   */
  diagWithOpenings?(
    d: Diagnostic,
    answer: (
      openings: readonly Standing[],
      inInstance: boolean,
    ) => { fixes?: FixSuggestion[]; hints?: string[]; stands?: Standing } | undefined,
  ): void;
  /** Report now, but decide whether to offer a fix only after all parent
   * openings have registered on the placed walls. Absent: report without a fix. */
  diagAfterHosting?(d: Diagnostic, answer: () => Pick<Diagnostic, "fixes"> | undefined): void;
  /**
   * Record `d`, an error already reported with which a wall-deriving statement (`walls from rooms`)
   * refused to derive any wall from `rooms` (RM9.4), as the root of what follows from it in this
   * group ({@link refusedDerivation}); `overlaps` are the pairs of rooms it refused for overlapping,
   * as `"a b"`. Optional (append-only).
   */
  derivationRefused?(d: Diagnostic, rooms: ReadonlySet<string>, overlaps?: ReadonlySet<string>): void;
  /**
   * The root, as a {@link Diagnostic.cause}, of an opening with no wall to stand in on an edge of one
   * of `rooms`: the first refusal {@link derivationRefused} recorded in this group whose rooms hold
   * one; with `overlap`, of two rooms that share no edge: the first that refused `rooms[0]` and
   * `rooms[1]` for overlapping. Undefined when there is none. Optional (append-only).
   */
  refusedDerivation?(rooms: readonly string[], overlap?: boolean): NonNullable<Diagnostic["cause"]> | undefined;
  /**
   * The elements of the group being resolved (the root plan, or one `place`d instance) that
   * have resolved so far, in source order, in the group's own frame: its own statements
   * only, never a descendant's (ADR 0016). Optional because this interface is append-only;
   * the resolver behind `compile()` always provides it.
   */
  group?(): readonly ResolvedElement[];
  /**
   * The thicknesses the group's wall-deriving statement (`walls from rooms`) will give its walls,
   * read before it resolves, for a room written by its clear size (ADR 0039); undefined when the
   * group holds no such statement. Read silently: the statement reports its own values when it
   * resolves. Optional (append-only).
   */
  wallsToCome?(): WallsToCome | undefined;
  /**
   * Set where the plan passed its element budget (`E_ELEMENT_LIMIT`) as it was expanded: a statement
   * {@link wallsToCome} does not find may be one the expansion never reached, so that none is here says
   * nothing about the plan. Optional (append-only).
   */
  pastElementLimit?: true;
  /**
   * Count `n` elements the statement being resolved is about to DERIVE toward the plan's
   * element budget (`MAX_ELEMENTS`), beyond what was charged for it at expansion. Returns false
   * once the budget is crossed: the statement must then derive nothing and report
   * `E_ELEMENT_LIMIT`. Optional (append-only); absent means no budget.
   */
  elementBudget?(n: number): boolean;
  /**
   * The group's frozen datum table and a read of a datum name through the group's own reader
   * (ADR 0028 §2), for the relational openings of §5 (`between <A> and <B>`, `on
   * <room>.<edge>`, `from <room>.<edge>`, `axis <label>`). Present for every statement that
   * resolves after the group's rooms. Optional (append-only).
   */
  datums?: DatumAccess;
  /**
   * Is `ref` the id of a wall this group sees that a pairwise form (`wall … between|around`,
   * ADR 0028 §4) refused? Such a wall has no points and is in no wall list, so a reference to
   * it says the wall could not be placed rather than that no wall has that id. Optional
   * (append-only).
   */
  unplacedWall?(ref: string): boolean;
  /**
   * Does a room of this storey, in any component of it, write `floor_offset`? Optional (append-only); absent
   * means no.
   */
  floorsVary?(): boolean;
  /**
   * The plan's `north`, for an element that turns a compass word into a page direction (a
   * `section`'s `look`). Optional (append-only); absent means `up`.
   */
  north?: NorthDir;
  /**
   * The route kinds the plan shows (`show route <kind>`, RM9.79), for a `route` that draws only
   * when its kind is shown. Optional (append-only); absent means none.
   */
  shownRoutes?: readonly RouteKind[];
  /**
   * The binding a length expression squares (`W*W`, or a name bound to a value `W*W` made), read
   * off the current environment without evaluating anything (`squaredName`, `src/expr.ts`); for
   * `W_AREA_AS_LENGTH` (AF10 step 2, first slice). Optional (append-only); absent means never.
   */
  squaredName?(e: Expr): string | undefined;
  /**
   * The dimension the value `e` last evaluated to is PROVEN to have (`src/dimension.ts`: a length,
   * an area, a ratio, a mixed sum; what counts is a plain number or that many millimetres), recorded by the compiler's own evaluator as it
   * evaluated `e`; undefined when nothing is proven (a bare number). Read right after evaluating
   * `e`, for the dimension check (AF10 step 2). Optional (append-only); absent means never.
   */
  dimOf?(e: Expr): number | undefined;
  /**
   * How many imperial literals (`12ft`, `6in`) the plan's source and the modules it imports hold,
   * each rounded to a whole millimetre on its own: a relational opening's line that misses a wall by
   * at most half a millimetre per literal (5 mm at most) is then said to be maybe that rounding
   * (UF.13). Optional (append-only); absent means none.
   */
  imperial?: number;
  /** What a refused `units ft` or `units in` meant ({@link import("./ast.js").PlanNode.unitMeant}, RM9.33).
   *  Optional (append-only); absent means the plan wrote none. */
  unitMeant?: { unit: "ft" | "in"; src: string };
}

/**
 * Render facade handed to `ElementDef.render`. Elements emit positioned
 * primitives ({@link SceneNode}) — no string building — so they need only the
 * resolved theme (colours), derived sizes (font/stroke numbers), and the drawing
 * bounds. Number formatting + XML escaping now live in the backends.
 */
export interface RenderCtx {
  theme: Theme;
  sizes: RenderSizes;
  bounds: Bounds;
  /**
   * Deterministic millimetre formatter for *computed label text* (e.g. a
   * dimension's measured length when no explicit `text` is given). Rounds to 2
   * decimals and strips trailing zeros, so the value an element bakes into a
   * `text` primitive reads identically in every backend (SVG, DXF, …).
   */
  fmt(n: number): string;
  /**
   * `true` when the wall lowering will **subtract every opening from the wall
   * solid** — i.e. the wall lowering has already opened a real hole at each
   * door/opening, jamb end-caps included, with the floor continuous through it.
   *
   * **`toScene` always sets it.** The joinery pass (`wall-lowering.ts`) cuts every
   * opening on every host — straight, angled and curved alike — so there is no shape of
   * plan whose passages are unvoided.
   *
   * The field stays because {@link RenderCtx} is append-only, and it stays OPTIONAL
   * because absent must keep meaning "assume nothing was voided" — a hand-built
   * `RenderCtx` (a plugin, a unit test) then keeps the safe opaque behaviour rather
   * than silently drawing a passage over solid wall.
   */
  openingsVoided?: boolean;
  /**
   * Is `p` INSIDE the building on the storey being drawn — on a room's floor, or in a
   * `void` (a stair well or double-height space has no floor here, but it is not outside)?
   * Asked of every room's own shape (its ring when it has one) and every void's rectangle,
   * after relational placement and after every `place` frame — the drawing's rooms, not
   * the partial list a resolver sees.
   *
   * A window asks it one wall thickness off its wall's CENTRELINE on each side (half a
   * thickness clear of each face), and on a thick wall also 1 mm past each face, to find its EXTERIOR side — the side where the answer is
   * no — the probe `windowFacingPage` (`src/site.ts`) makes. Optional because this
   * interface is append-only: absent means "unknown", and an element must then draw
   * nothing that depends on the answer.
   */
  floorAt?(p: Point): boolean;
  /** Net room area (m², before display rounding). Without a measurement the room draws its own outline area. */
  netAreaOf?(id: string): number | undefined;
  /** The stamp's qualifier, including its spacing. An explicit net schedule retains its named stamps. */
  areaSuffixOf?(id: string): string;
  /**
   * The plan's `sheet text`: the words and the decimal mark an element's drawn text takes. Absent
   * (a hand-built context) means the English, as `fmt` above carries the mark for a measured
   * length. Optional because this interface is append-only.
   */
  text?: SheetText;
  /**
   * The colour (`#rrggbb`) a `zone … fill` gives the ground surfaces written in the zone at this dotted
   * path (RM9.80b), or undefined for the theme's own tint. Absent on a drawing with none.
   */
  groundFillOf?(zone: string): string | undefined;
  /** `CompileOptions.plainFurniture`: a piece of furniture draws its box, not its symbol. */
  plainFurniture?: boolean;
}

/**
 * Frame facade handed to `ElementDef.transform` — the rigid map a `place`d instance
 * applies to its resolved elements, so an element module (or a plugin) carries its own
 * fields across without importing `frame.ts`.
 *
 * The frame is a signed permutation plus a translation: exact, no trig, no float
 * introduced. Every method maps LOCAL (instance) coordinates to PLAN coordinates. Handed
 * facts — a door's swing, a dim's signed offset, a symbol's chirality — are the element's
 * own business: flip them when {@link TransformCtx.reflected} is true.
 */
export interface TransformCtx {
  /** The instance frame (read it; never mutate it). */
  readonly frame: Readonly<Frame>;
  /** The element's id, already namespaced by the instance path (`west.main`). */
  readonly id: string;
  /** Does the frame reverse orientation (`det < 0`)? */
  readonly reflected: boolean;
  /** Does the frame swap the x and y axes (a 90°/270° turn)? Then a centred `w`/`h` swap. */
  readonly swapsAxes: boolean;
  /** Map a point. */
  point(p: Point): Point;
  /** Map an axis-aligned rectangle given as TOP-LEFT + size (re-cornered, extents swapped). */
  rect(at: Point, size: { w: number; h: number }): { at: Point; size: { w: number; h: number } };
  /** Map a solved arc (sweep reverses under a reflection). */
  arc(a: Arc): Arc;
  /** Map a wall segment (a hosted opening's resolved host), namespacing its wall id. */
  segment(s: WallSegment): WallSegment;
  /** Carry a fixture's quarter-turn through the frame (the rotation part only). */
  quarterTurn(d?: number): 0 | 90 | 180 | 270;
  /** The side a rectangle side becomes (its outward normal pushed through the frame). */
  side(s: Side): Side;
  /** Namespace an id with the instance prefix (`main` → `west.main`). */
  nsId(id: string): string;
}

/**
 * Documentation for one element parameter — the single source consumed by the
 * LSP (hover, completion, signature help) and the docs. `optional` params render
 * in `[brackets]` in the synthesized signature.
 */
export interface ParamDoc {
  name: string;
  /** A short type hint, e.g. "point", "number", "string", "left|right". */
  type: string;
  /** Whether the parameter may be omitted. */
  optional?: boolean;
  /** Default applied at resolve when omitted (shown in hover). */
  default?: string;
  /** One-line human description. */
  doc: string;
}

/**
 * What one statement of a plugin's element reads ({@link ElementDef.reads}, AF27), for the
 * dependency facts (`describe(…, { facts: ["depends"] })`, `impact`) and the resolver's sweep
 * of what an element dropped for an error value takes with it.
 */
export interface ElementReads {
  /** Every expression the statement evaluates, in source order: the bound names they read
   *  become its `params`, the rooms of the datums (`a.right`) its `on`, the axes its `axes`. An
   *  `undefined` entry (an optional clause not written) is skipped, a repeated one read once.
   *  Anything else that is not a well-formed expression tree as the parser builds it (a node
   *  missing a field, a node reached twice, as in a cycle), or a `reads` that throws, makes the
   *  whole declaration invalid (`reason: "reads-invalid"`). The same reason applies when a
   *  built-in reader fails input validation on a plugin statement without calling `reads`.
   *  The editor also refuses to edit through a statement whose expressions carry a span
   *  outside it. */
  exprs: readonly (Expr | undefined)[];
  /** The element ids it names outside an expression (a host, a reference), as written in its
   *  frame. One that names no element of the storey makes the declaration invalid. */
  ids?: readonly string[];
}

/**
 * One element type. `TNode`/`TResolved` are the concrete node/IR types; the
 * registry stores these widened to the unions, and each module narrows via the
 * `kind` discriminant.
 */
export interface ElementDef {
  /** Discriminant used for id-assignment, resolve, and scene dispatch. Built-ins
   *  use the {@link ElementKind} union; third-party plugins may introduce a new
   *  string kind (dispatch is by string equality, so any unique value works). */
  kind: ElementKind | (string & {});
  keyword: string;
  /**
   * A CONTEXTUAL keyword: the statement starts here only when this answers true, with the keyword
   * as the current token. Otherwise the word is read as it always was (a binding, an assignment, a
   * macro call), and it is never a statement start for parse recovery, so `room id=<keyword>` keeps
   * parsing. Absent: the keyword is reserved, and every statement it begins is this element's.
   */
  contextual?(ctx: ParseCtx): boolean;
  /**
   * A plan-level statement only: written in a `level`, `zone`, `component` or control-flow body it
   * is consumed and refused with this catalogued `code`. Absent: legal wherever a statement is.
   */
  planLevelOnly?: { code: string };
  /**
   * What a message or a report calls a resolved element of this kind, when that is not its element
   * id: a `section` mark's own name (`A`), where its id is an auto-id. Absent: its id.
   */
  nameOf?(resolved: ResolvedElement): string;
  parse(ctx: ParseCtx): AstElement;
  /** Auto-id prefix (e.g. "room", or a wall/furniture's category). */
  idPrefix(node: AstElement): string;
  /**
   * Resolve one statement. Every expression it evaluates through `ctx` is charged to the
   * plan's evaluation-step budget (`MAX_EVAL_STEPS`, `E_STEP_LIMIT`). A plugin that calls
   * `compile()` (or `resolve()`) from in here starts a nested resolution with a FRESH budget
   * of its own: its work is not charged to the outer plan, and the outer budget resumes when
   * it returns. A step-limit crossing in the outer plan unwinds through this method; do not
   * catch what you did not throw.
   */
  resolve(node: AstElement, ctx: ResolveCtx): ResolvedElement;
  /** Points this element contributes to the drawing bounds. */
  bounds(resolved: ResolvedElement): Point[];
  /**
   * Every resolved coordinate and length of this element that {@link bounds} does not
   * already list (an opening's centre and width, a wall's thickness and arc radii, a
   * dimension's offset, a room's label anchor). The resolver holds these and the bounds to
   * the modelling range (`MODEL_RANGE_MM`, `E_OUT_OF_RANGE`). Optional: without it only the
   * bounds are checked.
   */
  measures?(resolved: ResolvedElement): number[];
  /**
   * An upper bound on the drawing primitives {@link render} emits for this element (a room
   * 3, a run its treads plus its arrow, a fixture its glyph). `compile()` sums every
   * element's estimate, plus one unit per point it reports in {@link bounds}, over the whole
   * building and refuses a plan past the drawing budget before anything is drawn
   * (`MAX_DRAW_UNITS`, `E_DRAWING_LIMIT`, `src/draw-budget.ts`). Optional: without it an
   * element is estimated at `DEFAULT_DRAW_COST` (72), which covers a fixed-size glyph; a kind
   * whose drawing grows with its size must declare it.
   */
  drawCost?(resolved: ResolvedElement): number;
  /** Emit positioned drawing primitives for this element (the Scene IR). */
  render(resolved: ResolvedElement, ctx: RenderCtx): SceneNode[];
  /**
   * What the annotation passes read in place of {@link render}'s nodes, when the drawing departs
   * from the geometry those passes are built on (card ARC-W1: an opening on a curved wall is drawn
   * on the curve, while the label, tag and north-arrow placement keep reading the tangent drawing
   * and the model's swing). No more nodes than {@link render} draws for the same element; the
   * drawing is put back once those passes are done. Optional: without it, or when it returns
   * `undefined`, the passes read the drawing itself.
   */
  annotationFootprint?(resolved: ResolvedElement, ctx: RenderCtx): SceneNode[] | undefined;
  /**
   * What this element is to a CAD file ({@link Scene.parts}): a block, or a dimension. It only says
   * how the nodes {@link render} drew are grouped, and adds none. Optional: without it, or when it
   * returns `undefined`, the element's nodes are written as flat entities.
   */
  cadPart?(resolved: ResolvedElement): CadPart | undefined;
  /** Parameter schema — one source for the LSP (hover/completion/signature) and
   *  the docs. Optional so third-party plugins need not provide it. A built-in's is
   *  written in `src/element-docs.ts`, off the path every compile loads. */
  params?: readonly ParamDoc[];
  /** Keys `set <kind>(…)` refuses, each with why: a fact only the element's own statement may
   *  state. Every other key parses, whether or not anything reads it. */
  setRefuses?: Readonly<Record<string, string>>;
  /** The bare words `set <kind>(key: word)` reads, by key: the defaults the element applies.
   *  A bare word for any other key, or outside its list, is read as text and does nothing, and
   *  the parser says so (`W_SET_VALUE_WORD`). Every built-in declares it (`{}` when its resolver
   *  reads no bare word from `ctx.defaults`). Absent: a plugin kind, which may read any word, so
   *  its bare words are not checked. */
  setWords?: Readonly<Record<string, readonly string[]>>;
  /** One-line summary of what the element draws (for hover). A built-in's is with its {@link params}. */
  doc?: string;
  /**
   * What a statement of this kind reads (AF27): its expressions and the ids it names. A plugin's
   * node is opaque to the core, a built-in kind's replacement with its own `resolve` included, so
   * a plugin without it depends on nothing anyone can prove: the dependency facts list it as
   * unknown (`depends.unknown`, `impact`'s `unknown`), never with an empty dependency list, the
   * LSP refuses a rename that could reach into it, and the error-value sweep takes nothing from
   * it. Given, it is the whole truth for the statement. `node` is the shared parse node: read it,
   * never mutate it. The core's own kinds, and a wrapper that keeps a built-in's `resolve`
   * (`pluginDefOf`), are read by the core, which never calls this for them.
   */
  reads?(node: Readonly<AstElement>): ElementReads;
  /**
   * Carry a resolved element from a `place`d instance's local frame into plan
   * coordinates, returning a NEW element (never mutate `el`: a door's `host` aliases its
   * wall's points). Use `t.id` as the new id; `transformElement` stamps `_instance` /
   * `_component` afterwards. Optional for a plugin: a plugin that replaces a built-in
   * kind inherits the built-in's action, and a new kind without one is refused inside a
   * `place` with `E_INSTANCE_NO_TRANSFORM` (the element is dropped, never drawn
   * untransformed). An inherited action reads the BUILT-IN's resolved shape (its `at`,
   * `size`, `points`, …), so a replacement whose `resolve` returns a different shape must
   * provide its own `transform`.
   */
  transform?(el: ResolvedElement, t: TransformCtx): ResolvedElement;
  /**
   * The walls this element DERIVES (`walls from rooms`, ADR 0028 §3), or none. A kind that
   * declares it changes its group's resolve order, and only in a group that holds one: the
   * rooms (and their relational placement), then the {@link ElementDef.dependsOn} kinds,
   * then the authored walls, then this kind — whose derived walls join the group's wall
   * list at once, so every opening hosts against the final set — then every other kind in
   * registry order. A group without one resolves exactly as before. Derived walls enter
   * `ResolvedPlan.walls`, never `elements`.
   */
  yieldsWalls?(resolved: ResolvedElement): readonly RWall[];
  /** The kinds a {@link ElementDef.yieldsWalls} kind reads, resolved before the walls in a
   *  group that holds it (`void` and `outdoor`, the hole covers). */
  dependsOn?: readonly string[];
  /**
   * Refresh what this element derived from the group's walls, once a
   * {@link ElementDef.yieldsWalls} kind has added its walls. Called only for a kind that
   * resolved EARLY (a {@link ElementDef.dependsOn} kind) in a group that derives walls, so
   * it sees the final wall set as it would have resolving in registry order (a balcony's
   * derived rail). It may update `resolved` in place: it was made in this resolution.
   */
  rewall?(resolved: ResolvedElement, walls: readonly RWall[]): void;
  /**
   * The ELEMENTS this element derives (the openings of `walls from rooms`' `open between`
   * clauses, ADR 0028 §3), or none. They enter `ResolvedPlan.elements` right after it, as
   * ordinary elements of their own kinds (drawn, counted toward the drawing budget, read by
   * `describe()` and `lint()`), and are carried by this element's own `transform`.
   */
  yieldsElements?(resolved: ResolvedElement): readonly ResolvedElement[];
  /** The authored ids (`open id=<name> between …`) the {@link ElementDef.yieldsElements} of
   *  this statement will carry, with their spans: checked for duplicates with every other id
   *  (`E_DUP_ID`, on the later name) when ids are assigned. */
  authoredChildIds?(node: AstElement): ReadonlyArray<{ id: string; span: Span }>;
  /**
   * For a wall-deriving statement (`yieldsWalls`): the thicknesses it will give its walls, read
   * off its node before it resolves ({@link ResolveCtx.wallsToCome}). `read` evaluates in the
   * statement's own environment and reports nothing (`NaN` for a value it cannot read).
   */
  wallsToCome?(node: AstElement, read: (e: Expr) => number, snap: (v: number) => number): WallsToCome;
  /**
   * Judge the rest of the group once every kind has resolved: called for a
   * {@link ElementDef.yieldsWalls} kind with the group's own resolved elements (source order,
   * its own frame), after the last pass. `walls from rooms` refuses an authored door, window
   * or opening hosted on a run its `open between` clause voids (`E_WALL_BETWEEN_OPEN`). Its
   * diagnostics are reported with this kind's own.
   */
  auditGroup?(resolved: ResolvedElement, own: readonly ResolvedElement[], diag: (d: Diagnostic) => void): void;
  /**
   * Settle what this element derives from OTHER elements of its group once every kind has
   * resolved (`furniture … facing <id>`, ADR 0029 §3, reads its target's rectangle, which may
   * come later in source). Called for each element of the kind, in source order, with the
   * group's own resolved elements (its own frame), after the last pass and before the group
   * crosses its frame. It charges its own steps and may update `resolved` in place: it was
   * made in this resolution. Its diagnostics are reported with this kind's own.
   *
   * A plugin that resolves to a different kind and declares its own `yieldsWalls`
   * also gets a preparation call before openings resolve. It receives a shallow
   * copy and the group's elements resolved before the first such alias in this
   * pass (including its declared dependencies). Only the walls derived from
   * that copy are kept. Diagnostics come from the full call on the original.
   */
  settle?(resolved: ResolvedElement, own: readonly ResolvedElement[], diag: (d: Diagnostic) => void): void;
  /**
   * Wall ids a {@link ElementDef.yieldsWalls} kind gives its derived walls that an identifier
   * CAN spell (`exterior`). In a group that holds the kind, an authored wall with one of these
   * ids is refused (`E_WALL_ID_RESERVED`), so a wall id names one wall there.
   */
  reservedIds?: readonly string[];
  /**
   * What a statement that DERIVES geometry from rooms counts toward the plan's element budget
   * (`MAX_ELEMENTS`) beyond itself, charged at expansion before anything resolves, with the
   * phrase the `E_ELEMENT_LIMIT` refusal quotes (`wall … around`: a ring of up to 4 vertices
   * per listed room, ADR 0028 §4). A statement past the cap is removed, as a
   * {@link ElementDef.yieldsWalls} statement is. Absent or `undefined`: nothing beyond itself.
   */
  expansionCharge?(node: AstElement): { count: number; what: string } | undefined;
}

/**
 * A per-call element registry. Parsing dispatches by **keyword**; id assignment,
 * resolve, and scene-building look up by **kind**; `order` fixes id/resolve order
 * (walls first → openings host against them). Built via {@link createRegistry},
 * never mutated, so it is safe to key the compile cache on plugin identity.
 */
export interface Registry {
  byKeyword: ReadonlyMap<string, ElementDef>;
  byKind: ReadonlyMap<ElementKind | string, ElementDef>;
  order: readonly ElementDef[];
}

/**
 * Build a fresh registry from the static built-ins plus optional `plugins`. A
 * plugin whose `kind` matches a built-in **replaces it in the built-in's slot**
 * (so wall-first ordering is preserved and a kind is never resolved twice); a
 * plugin with a new kind appends after the built-ins. Always returns new objects
 * cloned from the frozen `BUILTIN_DEFS` — there is no global mutation.
 *
 * The core's own: its built-ins carry no `doc` or `params`. The library exports the one in
 * `src/element-docs.ts`, whose built-ins do.
 */
export function createRegistry(plugins: readonly ElementDef[] = []): Registry {
  const order: ElementDef[] = [...BUILTIN_DEFS];
  for (const p of plugins) {
    const i = order.findIndex((d) => d.kind === p.kind);
    if (i >= 0) order[i] = p;
    else order.push(p);
  }
  const byKeyword = new Map<string, ElementDef>();
  const byKind = new Map<ElementKind | string, ElementDef>();
  for (const d of order) {
    byKeyword.set(d.keyword, d);
    byKind.set(d.kind, d);
  }
  return { byKeyword, byKind, order };
}

/** The default registry (built-ins only). Used whenever no `plugins` are supplied. */
export const BUILTIN_REGISTRY: Registry = createRegistry();

/**
 * The plugin def `registry` holds for `kind` whose statements the core cannot read itself (AF27):
 * a new kind, or a built-in kind replaced by a def with its own `resolve`. A def that keeps the
 * built-in's `resolve` (a wrapper such as `{ ...builtin, render }`) resolves the built-in's node,
 * so it is read as the built-in is, and this is `undefined`, as for the core's own def and for a
 * kind with no def. Decided by the identity of `resolve`, never by a list of kinds.
 */
export const pluginDefOf = (registry: Pick<Registry, "byKind">, kind: string): ElementDef | undefined => {
  const d = registry.byKind.get(kind);
  return d?.resolve === BUILTIN_REGISTRY.byKind.get(kind)?.resolve ? undefined : d;
};

/**
 * Whether `set <kind>(key: …)` does anything: a built-in reads the keys of its
 * {@link ElementDef.setWords} and, of a key, only its words (`word` absent: the key alone is asked).
 * What a plugin kind reads is its own to say, so it always answers yes.
 */
export const setReads = (registry: Pick<Registry, "byKind">, kind: string, key: string, word?: unknown): boolean => {
  const words = registry.byKind.get(kind)?.setWords;
  if (!words || pluginDefOf(registry, kind)) return true;
  return Object.hasOwn(words, key) && (word === undefined || (words[key] as readonly unknown[]).includes(word));
};

/**
 * Per-call extension context threaded into scene-building. Bundles the element
 * {@link Registry} with optional per-call overrides (geometry backend; named
 * hatches/themes are consumed by later stages). All optional fields default to
 * the existing global/built-in behavior, so an absent runtime is byte-identical.
 */
export interface Runtime {
  registry: Registry;
  /**
   * Per-call geometry backend; overrides the module-global `getGeometryBackend()`.
   *
   * **DEPRECATED: nothing reads it.** `toScene` does not look a backend up,
   * because `wall-lowering.ts` joins every wall in closed form. Setting it is a no-op for
   * rendering; the field stays because {@link Runtime} is append-only. See ADR 0018.
   */
  backend?: GeometryBackend | null;
  /** Per-call named themes, selectable via `theme <name>` (override built-in THEMES). */
  themes?: ThemePlugin[];
}

/** The default runtime (built-in registry, global backend). */
export const BUILTIN_RUNTIME: Runtime = { registry: BUILTIN_REGISTRY };

/** A named theme contributed per call; resolved by `theme <name> { … }` (T4.4). */
export interface ThemePlugin {
  readonly kind: "theme";
  readonly name: string;
  readonly theme: Partial<Theme>;
}

/** The shape a custom hatch supplies (mirrors the built-in hatch metadata). */
export interface HatchMetaInput {
  /** Natural rotation (deg) baked in before the user `angle`. */
  natural: number;
  /** DXF HATCH pattern name (group code 2) for CAD export. */
  dxfPattern: string;
  /** Builds the inner `<pattern>` markup. */
  build: HatchDef;
}

/** A named hatch contributed per call, selectable via `material <name>`. */
export interface HatchPlugin extends HatchMetaInput {
  readonly kind: "hatch";
  readonly name: string;
}
