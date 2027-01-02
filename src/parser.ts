/** Recursive-descent parser: tokens -> PlanNode. Registry-driven element dispatch. */

import { expectationTargetHint } from "./expectation-hint.js";
import { type Expectation, MAX_EXPECTATIONS } from "./expectation-prefixes.js";
import { EXPECTABLE_CODES, expectationTargets, INELIGIBLE_WARNINGS, NON_ELEMENT_CODES } from "./expectation-targets.js";
import { echoName } from "./element-name.js";
import { COMPONENT_KEEP_REFUSED, mayStandInComponent } from "./keep-forms.js";
import type { LexResult, Token } from "./lexer.js";
import { describeToken as describe, IMPERIAL_FORMS, lex, lexUnmemoised, requireText } from "./lexer.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import {
  commitRefSpans,
  drawsNothing,
  recordIdSpan,
  recordRoofClause,
  recordWordSpan,
  takeRefSpans,
} from "./id-spans.js";
import { LEVEL_MIX_FIX, STRIP_PLACE } from "./level-mix-fix.js";
import { capDiagnostics, isLimitClass, MAX_DIAGNOSTICS, ParseError } from "./diagnostics.js";
import type {
  AssignNode,
  AxesNode,
  ComponentDef,
  ExprPoint,
  ForNode,
  IfNode,
  ImportItem,
  ImportNode,
  InstanceNode,
  LetNode,
  LevelNode,
  NorthDir,
  PlaceNode,
  PlaceRotate,
  PlanNode,
  SetNode,
  SetOverride,
  Statement,
  StripNode,
  StripRoomChild,
  TitleNode,
  WhileNode,
  ZoneNode,
} from "./ast.js";
import type {
  AutoDimsMode,
  CompassWord,
  Hemisphere,
  NorthCardinal,
  RepeatedSettingSlot,
  RouteKind,
  SiteDatum,
  SiteField,
  SiteTerrain,
  TerrainPoint,
  TerrainTri,
  StripDir,
} from "./ast.js";
import {
  AUTO_DIMS_MODES,
  COMPASS_DIRECTIONS,
  HEMISPHERES,
  LEVEL_SHARED_KINDS,
  NORTH_DIRS,
  ROUTE_KINDS,
  SCHEDULE_SUBJECTS,
  SITE_FIELDS,
  STRIP_DIRS,
  REL_DIRS,
  TITLE_FIELD_KEY,
  USE_KINDS,
} from "./ast.js";
import { furnitureKinds } from "./elements/furniture.js";
import { BOARDS_MATERIAL, FLOOR_MATERIALS, KNOWN_MATERIALS } from "./hatches.js";
import type { Expr } from "./expr.js";
import type { ExprTokens } from "./expr.js";
import {
  closest,
  exprContinuations,
  isBooleanLiteral,
  literalOf,
  MAX_NEST_DEPTH,
  numberAtom,
  parseExpr as parseExprPratt,
  spelling,
} from "./expr.js";
import { fixesFrom, spellingFix } from "./fix-producers.js";
import type { Theme } from "./theme.js";
import {
  DEFAULT_THEME,
  isNumericThemeKey,
  resolveThemeKey,
  resolveStyleKey,
  STYLE_KEYS,
  THEME_ALIASES,
  THEMES,
} from "./theme.js";
import { fmt3, MAX_ANGLE_DEG, MODEL_RANGE_MM, outOfRangeDiagnostic, plainDigits } from "./num-format.js";
import { isDisallowedConfigValue } from "./sanitize.js";
import { fnv1a } from "./hash.js";
import { idToken } from "./identity.js";
import type { ElementDef, ParseCtx, Registry } from "./registry.js";
import { BUILTIN_REGISTRY, pluginDefOf } from "./registry.js";
import { floorClause, roomUsesOutdoorHint, USE_SET, usesClause } from "./elements/room.js";
import { floorOffsetClause } from "./floor-offset.js";
import {
  ALLOW_NO_KIND,
  missingClause,
  readClauses,
  refuseClauseExpectation,
  ROOF_CLAUSE_EXAMPLES,
  type TailClause,
} from "./clause-order.js";
import {
  ATTRIBUTE_KEYWORDS,
  OUTDOOR_STEPS_WORDS,
  REVEAL_CLAUSE_WORDS,
  ROOF_CLAUSE_WORDS,
  KEEP_GRADES,
  KEEP_WORDS,
  KEYWORDS,
  STATEMENT_STARTS,
  SCHEDULE_MODIFIERS,
  TITLE_FIELDS,
  TOKEN_TEXT,
  type TitleField,
  UNRESERVED_KEYWORDS,
} from "./grammar/tokens.js";
import type { KeepForm, KeepGrade, KeepNode, KeepRef } from "./ast.js";
import { splitDatum } from "./room-datums.js";
import type { PaperOrientation, PaperSize } from "./grammar/tokens.js";
import { PAPER_ORIENTATIONS, PAPER_SIZES } from "./grammar/tokens.js";
import { type ChromeHide, PLAN_SETTING_KEYWORDS, type SheetTextNode } from "./ast.js";
import { isSheetTextKey, MAX_SHEET_WORD, type SheetTextEntry, sheetTextKeys, sheetTextRefusal } from "./sheet-text.js";
import { checkWhileDeprecation, pluginStatements } from "./while-deprecation.js";
import { MAX_HEIGHT } from "./datum.js";
import { siteBlock } from "./site-block.js";

/** What `parse()` returns: the syntax tree, and every lex and parse diagnostic. */
export interface ParseResult {
  /** The parsed plan; when `diagnostics` hold an error, what the parser recovered around it. */
  plan?: PlanNode;
  /** Every lex and parse diagnostic, errors included (an error in the source is never thrown). */
  diagnostics: Diagnostic[];
}

/** Keywords that begin a plan-body statement (registry element keywords are added
 *  per-parse, so recovery is plugin-aware). Sourced from the one grammar file
 *  (`src/grammar/tokens.ts`) so the parser and the editor grammars stay in sync. */
const FIXED_STATEMENT_STARTS: readonly string[] = STATEMENT_STARTS;

/** The words that begin a statement for the whole plan: the settings (`sheet` of `sheet text`), a default,
 *  the route shown and the storey heights count from. */
const PLAN_WIDE = new Set([...PLAN_SETTING_KEYWORDS.map((k) => k.split(" ")[0]), "set", "show", "datum"]);

/** The longest word {@link glued} splits: a number written out longer is no slip (AF4). */
const MAX_GLUED_WORD = 40;

/**
 * A word of `near` glued to the number after it (`x3000` where `x` belongs, `width900`, and a
 * size, `size3000x3000`): the lexer reads the two as one name. The split is the suggestion, never
 * unique: the name may be meant. A word past {@link MAX_GLUED_WORD} letters is never split, so a
 * hint and a fix never repeat a huge word.
 */
function glued(word: string, near: readonly string[]): { word: string; unique: boolean } | null {
  if (word.length > MAX_GLUED_WORD) return null;
  for (const w of near) {
    const rest = word.slice(w.length);
    if (!rest || !word.startsWith(w)) continue;
    const toks = lexUnmemoised(rest).tokens;
    const one = toks[0]!.type;
    if (toks.length === 2 && (one === "number" || one === "dimension")) return { word: `${w} ${rest}`, unique: false };
  }
  return null;
}

/**
 * The did-you-mean for a word that should have been one of `near` (AF2): {@link spelling}, then
 * {@link swapped}, then {@link glued}; a word ending in a digit tries the split first (AF4), so `width90` reads as
 * `width 90`, not as a respelling that drops the number.
 */
function suggestion(word: string, near: readonly string[]): { word: string; unique: boolean } | null {
  if (/[0-9]$/.test(word)) return glued(word, near) ?? spelling(word, near);
  return spelling(word, near) ?? swapped(word, near) ?? glued(word, near);
}

/** The words of `near` that two neighbouring letters of `word` changed places in. One slip, but a letter dropped
 *  and one added to {@link spelling}, which a word of three or four letters has no room for (`wlal`, SR.5). */
function swapped(word: string, near: readonly string[]): { word: string; unique: boolean } | null {
  if (word.length < 3 || word.length > 4) return null;
  const w = word.toLowerCase();
  const turned = [...w].slice(1).map((c, i) => w.slice(0, i) + c + w[i] + w.slice(i + 2));
  const hits = near.filter((n) => n !== word && turned.includes(n));
  return hits.length ? { word: hits[0]!, unique: new Set(hits).size === 1 } : null;
}

/**
 * The most entries a site's own closed list gives a parse error's `expected` (AF4): a longer list
 * (such as the `sheet text` keys) keeps its first {@link EXPECTED_PREFIX}, and `expectedMore` counts
 * the rest. The statement position's list (about 50 words) stays whole.
 */
const EXPECTED_MAX = 64;
const EXPECTED_PREFIX = 16;

/** Where a parse error stands and what it knows (AF4): its `span` (the failing token's own by
 *  default), the words the token may be a slip of (`near`, AF2), and what the position takes
 *  (`expected`, `near` by default). */
interface FailAt {
  code?: string;
  span?: Span;
  near?: readonly string[];
  expected?: readonly string[];
  /** The hint to give in place of {@link Parser.parseHints}'s. */
  hint?: string | undefined;
  /** `t` stands where a statement begins, so a `near` word written there can begin one. */
  statement?: boolean;
}

/** What a parse error says was expected (AF4): the list, how many entries were cut from it, and the
 *  offset of the token the parser was looking at when that is not where the error is spanned. */
interface Expected {
  list: string[];
  more: number;
  at?: number;
}

/** A scope a body statement stands in (AF4): inside a block (a `level`, `zone`, control-flow or
 *  `component` body), and inside a component. */
interface BodyScope {
  block: boolean;
  component: boolean;
}

/** Whether element `def` begins a statement of its own in `scope` (AF4): a plan-level element
 *  does not in a block, nor a `roof` in a component; there each is read only to be refused. */
export function elementOpens(def: ElementDef, scope: BodyScope): boolean {
  if (def.planLevelOnly !== undefined && scope.block) return false;
  return !((def.keyword === "roof" || def.keyword === "roof_window") && scope.component);
}

/**
 * A fixed statement word the body-statement parser dispatches on (AF4): how it is read, and whether
 * it can begin a statement inside a block. Otherwise `read` refuses it where it stands,
 * as for `level`, so a parse error's `expected` leaves it out there.
 */
interface BodyForm {
  read(t: Token, components: Map<string, ComponentDef>, selfName?: string): Statement;
  opens: boolean;
}

/**
 * Clause words agents write where a statement must start (live runs): each names the
 * form it belongs to. Message unchanged; only the hint is added.
 */
const STRAY_CLAUSE_HINTS: ReadonlyMap<string, string> = new Map([
  [
    "height",
    "`height <mm>` at plan level or `level <n> height <mm> { … }`. Use `height` before `{` for a wall, `head` for a door or opening, `sill` and `head` for a window.",
  ],
  [
    "offset",
    "`offset` is not a statement: it is a clause of `furniture … against wall <id> offset <mm>` or " +
      "`furniture … against <room>.<edge> offset <mm>` (mm along the wall to the piece's centre) and " +
      "`dim … offset <mm>`, and follows `keep` in `keep offset <d|id> from <d> <mm>`. Place an opening " +
      "along its wall with `at <mm> from start|end`; pull an anchored piece in from its edge with " +
      "`in <room> anchor <a> inset <mm>`",
  ],
  [
    "hinged",
    "`hinged` is a door kind, not a statement: it comes straight after `door` " +
      "(`door hinged on <room>.<edge> at <pos> width <mm>`), and a door with no kind is already hinged; " +
      "the hinge side is the clause `hinge left|right`",
  ],
  ...REVEAL_CLAUSE_WORDS.map((word): [string, string] => [
    word,
    `\`${word}\` is not a statement: it is a clause of \`window\` (\`window … width <mm> reveal outside 100 frame 70\`), ` +
      "written on the window's own line. Only a window takes it for now: not a door, a cased opening or a roof window",
  ]),
]);

/** Whether a clause word can go on from a statement whose names and words so far are these, in order. */
type GoesOnFrom = (words: readonly string[]) => boolean;
/** The clause is written once, and `word` says it was. */
const unwritten =
  (word: string): GoesOnFrom =>
  (words) =>
    !words.includes(word);
/** The last of the words `among` the statement wrote is one of `ok`. */
const follows =
  (among: ReadonlySet<string>, ...ok: readonly string[]): GoesOnFrom =>
  (words) => {
    for (let i = words.length - 1; i >= 0; i--) if (among.has(words[i]!)) return ok.includes(words[i]!);
    return false;
  };
/** What ends the reach of a zone's `allow`: a furniture clause, or the other `clear behind`, which takes none. */
const AFTER_ZONE: ReadonlySet<string> = new Set([...ALLOW_NO_KIND, "behind", "sections"]);

/**
 * The clause words each statement reads only on the line of the word before them, since the next line may begin a
 * statement or the reference keeps them there: written on a line of their own they are an unknown statement, whose
 * hint says so where the joined lines read. A window's have one in {@link STRAY_CLAUSE_HINTS}; a kind word begins the
 * next statement by design, and a roof's clauses are refused as they always were (pinned by its byte-identity law).
 */
const OWN_LINE_CLAUSES: Readonly<Record<string, Readonly<Record<string, GoesOnFrom>>>> = {
  room: { faces: () => true },
  door: {
    lift: unwritten("lift"),
    leaf: unwritten("leaf"),
    clear: unwritten("clear"),
    on: (words) => !words.some((w) => w.endsWith("landing")),
  },
  furniture: {
    allow: follows(AFTER_ZONE, "clear", "allow", "within"),
    within: follows(AFTER_ZONE, "allow"),
  },
  stair: { rail: unwritten("rail") },
  roof_window: { status: unwritten("status") },
  outdoor: { steps: unwritten("steps"), drop: follows(new Set(OUTDOOR_STEPS_WORDS), "going") },
  dims: { clear: (words) => words[words.length - 1] === "rooms" },
  height: { clear: unwritten("clear") },
  scale: { hidden: unwritten("hidden") },
  north: { hidden: unwritten("hidden") },
};

/** The plan body's own scope (AF4). */
const PLAN_SCOPE: BodyScope = { block: false, component: false };

/** A clause of a setting statement that a later statement of the same setting may leave in force
 *  (`W_SETTING_REPEATED`): `key` tells two statements' clauses apart, `text` is how the source
 *  wrote it where that is not the key, `span` is the statement that wrote it where it is not always the last (a `title`). */
interface SettingClause {
  key: string;
  text?: string;
  span?: Span;
}
/** One write of a {@link REPEATED_SETTING_SLOTS} slot: where, and the clauses it set. */
interface SettingWrite {
  span: Span;
  clauses: readonly SettingClause[];
}
/** A trailing `hidden`, which no later statement of the setting turns off. */
const HIDDEN_CLAUSE: readonly SettingClause[] = Object.freeze([{ key: "hidden" }]);

/** A diagnostic's `expected`, `expectedAt` and `expectedMore` (AF4), in that order. */
function expectedFields(e: Expected | undefined): Pick<Diagnostic, "expected" | "expectedAt" | "expectedMore"> {
  if (!e || e.list.length === 0) return {};
  return {
    expected: e.list,
    ...(e.at !== undefined ? { expectedAt: e.at } : {}),
    ...(e.more ? { expectedMore: e.more } : {}),
  };
}

/** What a `theme` or `style` key takes when its key is unknown (AF4). */
const KEY_VALUE = [TOKEN_TEXT.string, TOKEN_TEXT.number];

/** Copy just the offsets. Neither the AST nor a diagnostic should retain the token. */
const tokenSpan = ({ start, end }: Token): Span => ({ start, end });

// Stage memo: parsing is a pure function of (source, registry). Keyed by content
// hash + registry identity (a plugin changes parse output), source verified on
// hit. The cached PlanNode is never mutated downstream (link clones before
// merging; resolve reads only), so sharing it is safe.
const parseCache = new Map<string, { src: string; out: ParseResult }>();
const PARSE_CACHE_MAX = 32;

export { isPluginStatement } from "./while-deprecation.js";

/** Clear the parse stage memo (called by `clearCache`). */
export function clearParseCache(): void {
  parseCache.clear();
}

export function parse(src: string, registry: Registry = BUILTIN_REGISTRY): ParseResult {
  requireText(src);
  const key = `${fnv1a(src)}|${idToken(registry)}`;
  const hit = parseCache.get(key);
  if (hit && hit.src === src) return hit.out;
  const out = parseImpl(src, registry);
  if (parseCache.size >= PARSE_CACHE_MAX) {
    const oldest = parseCache.keys().next().value;
    if (oldest !== undefined) parseCache.delete(oldest);
  }
  parseCache.set(key, { src, out });
  return out;
}

/**
 * {@link parse} with neither stage memo: for a probe that parses many small throwaway sources
 * (Plan JSON's position check) and must not evict a real source from the 32-entry caches.
 * Internal: not re-exported from the package root.
 */
export function parseUnmemoised(src: string, registry: Registry = BUILTIN_REGISTRY): ParseResult {
  return parseImpl(src, registry, lexUnmemoised);
}

/**
 * {@link parse} over a caller's lexer, unmemoised: the seam a test uses to count how many
 * times the parser reads a token (a proxied token array). Internal: not re-exported from
 * the package root.
 */
export function parseWithLexer(src: string, lexer: (src: string) => LexResult): ParseResult {
  return parseImpl(src, BUILTIN_REGISTRY, lexer);
}

function parseImpl(src: string, registry: Registry, lexer: (src: string) => LexResult = lex): ParseResult {
  const { tokens, errors: lexErrors, comments, imperial } = lexer(src);
  const lexDiags: Diagnostic[] = lexErrors.map((e) => ({
    severity: "error" as const,
    message: e.message,
    code: e.code ?? "E_PARSE",
    span: e.span,
    ...(e.hints ? { hints: e.hints } : {}),
  }));

  // parsePlan recovers a partial plan from header and statement errors.
  // Plugin input validation below can still prevent returning the plan.
  let p = new Parser(tokens, registry, src, false);
  let plan = p.parsePlan();
  // AF4: a parse that raised an error with an `expected` list runs again, recording what it
  // looked for at each token (`Parser.probe`), and that second parse is the one returned. A
  // source that parses records nothing. The parser reads only its tokens and its own fields, so
  // the second parse is the first one, but for the lists.
  if (p.wantsProbes) {
    p = new Parser(tokens, registry, src, true);
    plan = p.parsePlan();
  }
  plan.comments = comments;
  if (imperial) plan.imperial = imperial;
  // W7: `while`/reassignment soft-deprecation — purely syntactic, over the plan body
  // and every locally-declared component; see `src/while-deprecation.ts`'s header.
  const invalid = checkWhileDeprecation(plan, p.diag);
  if (invalid) p.diagnostics.push(invalid);
  // The lexer needs no such flag: its diagnostics are all errors, so one that dropped any
  // has kept errors, and the cap sees them.
  const diagnostics = capDiagnostics([...lexDiags, ...p.diagnostics], src.length, p.droppedError, invalid);
  return invalid ? { diagnostics } : { plan, diagnostics };
}

// Keep the parsed delimiters beside the AST. A rejected statement can have no
// span, and its closing brace can be the last token of an unfinished outer block.
const BLOCK_SPANS = new WeakMap<Statement[], Span>();

export function blockBodySpan(body: Statement[]): Span | undefined {
  return BLOCK_SPANS.get(body);
}

/** How a zone's colour is written, quoted by both refusals of one. */
const ZONE_COLOUR = /^#[0-9a-f]{6}$/i;
const ZONE_FILL_HINT = 'write it quoted, with six hex digits: `fill "#b9d9fa"`';

/** The hint naming the key of `keys` that a misspelt `word` of a `theme` or `style` block is nearest to (RM9.793). */
const nearKey = (word: string, keys: object): string[] | undefined => {
  const near = spelling(word, Object.keys(keys).sort());
  return near ? [`did you mean \`${near.word}\`?`] : undefined;
};

// Native private names let the browser build shorten the parser's internal vocabulary.
// Element parsers still see the same public ParseCtx.
class Parser {
  #pos = 0;
  /** How many `{ … }` statement blocks enclose the cursor (see {@link MAX_NEST_DEPTH}). */
  #blockDepth = 0;
  public diagnostics: Diagnostic[] = [];
  /** Sticky: an ERROR was discarded past the cap, so the limit must be `E_DIAGNOSTIC_LIMIT`
   *  even when every diagnostic kept is a warning (EH-D8 as amended). */
  public droppedError = false;
  /** Collect one diagnostic — at most one past {@link MAX_DIAGNOSTICS}, so a flood stops
   *  costing anything while `capDiagnostics` can still tell that some were dropped. */
  #report(d: Diagnostic): void {
    if (this.diagnostics.length <= MAX_DIAGNOSTICS || isLimitClass(d)) this.diagnostics.push(d);
    else if (d.severity === "error") this.droppedError = true;
  }
  readonly diag = (d: Diagnostic) => this.#report(d);
  /** Facade passed to element parse functions (see registry.ts). */
  readonly #ctx: ParseCtx & Pick<ExprTokens, "report" | "exprEnd">;
  /** Statement-start keywords for recovery resync — fixed keywords + this
   *  registry's element keywords (so plugin elements resync correctly). */
  readonly #statementStarts: ReadonlySet<string>;

  constructor(
    private toks: Token[],
    private readonly registry: Registry,
    /** The source the tokens came from — read only by {@link synchronize}, for the
     *  leading whitespace of a line (a token's `col` cannot tell a tab from a space). */
    private readonly src: string,
    /** Whether to record what the parser looks for at each token (AF4, {@link probe}). */
    private readonly recording: boolean,
  ) {
    // A contextual element keyword (`section`) is no statement start: `room id=section` keeps parsing.
    const reserved = [...registry.byKeyword.values()].filter((d) => !d.contextual).map((d) => d.keyword);
    this.#statementStarts = new Set<string>([...FIXED_STATEMENT_STARTS, ...reserved]);
    this.#ctx = {
      peek: (o) => this.#peek(o),
      next: () => this.#next(),
      eat: (type) => this.#eat(type),
      eatKeyword: (kw) => this.#eatKeyword(kw),
      eatIdent: () => this.#eatIdent(),
      eatNumber: () => this.#eatNumber(),
      eatString: () => this.#eatString(),
      isKeyword: (kw, o) => this.#isKeyword(kw, o),
      isType: (type) => this.#isType(type),
      isStatementStart: (v) => this.#startsStatement(v),
      parsePoint: () => this.#parsePoint(),
      parseExpr: (opts) => parseExprPratt(this.#ctx, opts),
      exprEnd: (noModulo) => {
        this.#exprStop = this.#pos;
        this.#exprStopModulo = !noModulo;
      },
      parseDimensions: () => this.#parseDimensions(),
      parseStringExpr: () => this.#parseStringExpr(),
      parseIdOpt: () => this.#parseIdOpt(),
      spanFrom: (start) => this.#spanFrom(start),
      fail: (msg, t) => this.#fail(msg, t),
      failCode: (code, msg) => this.#fail(msg, this.#peek(), { code }),
      failAt: (msg, span) => this.#fail(msg, this.#peek(), { span }),
      failNear: (msg, near, t, span) => this.#fail(msg, t, { span, near }),
      failExpected: (msg, expected, at) => this.#fail(msg, at?.t, { span: at?.span, near: at?.near, expected }),
      diag: this.diag,
      isLanguageWord: (word) => this.#isLanguageWord(word),
      isElementKeyword: (word) => this.registry.byKeyword.has(word),
      report: (code, message, span) => this.#report({ severity: "error", message, code, span }),
    };
  }

  // The token list always ends with EOF, so the clamped index is present.
  #sheetKeyHinted = false;

  #peek(o = 0): Token {
    return this.toks[Math.min(this.#pos + o, this.toks.length - 1)]!;
  }
  #next(): Token {
    return this.toks[Math.min(this.#pos++, this.toks.length - 1)]!;
  }
  /**
   * Throw a parse error at `t`. With `near`, the closed set of words that could stand at `t`, a
   * misspelling of one of them (AF2, {@link spelling}) adds a did-you-mean hint and a fix that
   * rewrites `t` alone, even when the error is spanned on a whole statement. The fix can become
   * machine-applicable only when `t` is no word of the language ({@link isLanguageWord}: a word
   * spelled right in the wrong place is never rewritten), its word stands nowhere else in the
   * source, `near` is a closed list of words, not the one word a position expected, and the word
   * written would not set something for the whole plan ({@link PLAN_WIDE}): a plan with one more setting
   * compiles, so nothing would report that a typo in one door's line had lowered the building (RM9.930).
   * `parse()` marks such a fix and leaves it a suggestion; the report's publisher tries the edit and
   * raises it where it holds (`proveSpelling`, `src/publish-fixes.ts`). Parsing is
   * not metered, so the search runs only while the error can still be reported: past
   * `MAX_DIAGNOSTICS` it is dropped, and so the work is bounded whatever the source's size.
   * A word of `near` glued to the number after it (`x3000`, which the lexer reads as one name) gets
   * the same hint and a `maybe-incorrect` fix that splits it (AF4, {@link suggestion}).
   *
   * `at.expected` (AF4, `Diagnostic.expected`) is what the position takes at `t` (`near` by
   * default); {@link expectedAt} adds what an earlier statement, clause or expression would still
   * have read there. A site that names no list gets none.
   */
  #fail(msg: string, t = this.#peek(), at: FailAt = {}): never {
    const span = at.span ?? tokenSpan(t);
    const near = at.near;
    const hints = at.hint ? [at.hint] : this.#parseHints(t);
    const live = this.#reportable();
    const s = near && t.type === "ident" && live ? suggestion(t.value, near) : null;
    const site = at.expected ?? near;
    const expected = expectedFields(site && live ? this.#expectedAt(t, span, site) : undefined);
    if (!s) {
      throw new ParseError({
        severity: "error",
        message: msg,
        code: at.code ?? "E_PARSE",
        span,
        ...(hints ? { hints } : {}),
        ...expected,
      });
    }
    const closed =
      near!.length > 1 &&
      !this.#isLanguageWord(t.value) &&
      !this.#elsewhere(t.value) &&
      !(at.statement && PLAN_WIDE.has(s.word));
    throw new ParseError({
      severity: "error",
      message: msg,
      code: "E_PARSE",
      span,
      hints: [...(hints ?? []), `did you mean \`${s.word}\`?`],
      ...fixesFrom(spellingFix(tokenSpan(t), s, closed)),
      ...expected,
    });
  }

  /**
   * The `expected` of a parse error at `t` (AF4): the site's own list (cut to its first
   * {@link EXPECTED_PREFIX} past {@link EXPECTED_MAX}), then every word or token the parser looked
   * for at `t` before it failed ({@link probe}: a clause the statement before would still have
   * read, `hidden` before a setting's value, `}` closing a block), then the operators that would
   * have continued an expression ending just before `t`. A did-you-mean word is listed only when
   * it is one of those: a hint is a guess at what was meant, not a word the grammar reads at `t`.
   * `at` is `t`'s offset when the error is spanned elsewhere. On a parse that is not recording
   * the probes, the list lacks them, so the source is parsed again ({@link wantsProbes}).
   */
  #expectedAt(t: Token, span: Span, site: readonly string[]): Expected {
    if (!this.recording) this.wantsProbes = true;
    const i = this.#indexOf(t);
    const more = site.length > EXPECTED_MAX ? site.length - EXPECTED_PREFIX : 0;
    const list = new Set(more ? site.slice(0, EXPECTED_PREFIX) : site);
    for (let k = 0; k < this.#probeAt.length; k++) if (this.#probeAt[k] === i) list.add(this.#probeWhat[k]!);
    // After a `uses` list a room reads one more use, on any line (its loop reads uses by value).
    if (t.type !== "eof" && this.#afterUses(t, false)) for (const u of USE_KINDS) list.add(u);
    if (this.#exprStop === i) {
      for (const op of exprContinuations(this.#exprStopModulo)) list.add(op);
      const before = this.toks[i - 1];
      if (before?.type === "ident" && !isBooleanLiteral(before.value)) list.add(TOKEN_TEXT.lparen);
    }
    const e: Expected = { list: [...list], more };
    if (span.start !== t.start || span.end !== t.end) e.at = t.start;
    return e;
  }

  /** The index of `t` in the token list: the cursor's own, else found by its offset. */
  #indexOf(t: Token): number {
    if (this.toks[this.#pos] === t) return this.#pos;
    let lo = 0;
    let hi = this.toks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.toks[mid]!.start < t.start) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /**
   * The words and tokens the parser looked for at each token index (AF4): every `isKeyword` at the
   * cursor (a word looked for at an offset is a lookahead, not an alternative at the cursor) and
   * every `isType` but `ident`'s and the end's (a name or the end is no alternative a list can
   * name). A failure at that token lists them, so an `expected` follows the parser's own branches.
   * Recorded only on a {@link recording} parse, the second parse of a source whose first raised an
   * error that lists them ({@link wantsProbes}), so a source that parses pays one boolean test a
   * look; and there only while an error can still be reported, for the tokens at or past the
   * cursor: two flat arrays (a token's index, the word), compacted when the cursor moves. At most
   * 256 are held.
   */
  readonly #probeAt: number[] = [];
  readonly #probeWhat: string[] = [];
  #probePos = -1;
  /** Set when an error's `expected` was built on a parse that was not recording: parse again, recording. */
  public wantsProbes = false;
  #probe(what: string): void {
    if (!this.#reportable()) return;
    const i = Math.min(this.#pos, this.toks.length - 1);
    if (this.#probePos !== this.#pos) {
      this.#probePos = this.#pos;
      let k = 0;
      for (let j = 0; j < this.#probeAt.length; j++)
        if (this.#probeAt[j]! >= this.#pos) {
          this.#probeAt[k] = this.#probeAt[j]!;
          this.#probeWhat[k++] = this.#probeWhat[j]!;
        }
      this.#probeAt.length = k;
      this.#probeWhat.length = k;
    }
    if (this.#probeAt.length < 256) {
      this.#probeAt.push(i);
      this.#probeWhat.push(what);
    }
  }
  /** Where the last expression the parser read stopped (AF4), and whether `%` would have continued it. */
  #exprStop = -1;
  #exprStopModulo = true;

  /**
   * What may begin a statement in `scope` (AF4): a statement keyword, a name (`x = …`, `part(…)`)
   * or the `}` that closes the block. At plan level, every statement keyword. In a block, only the
   * words that begin a statement there ({@link bodyForms}, {@link elementOpens}): the plan's
   * settings are unknown statements in a `component`, and a `level` or a
   * plan-level element is read only to be refused. Built only while the error can still be
   * reported, as {@link wordsAt} is: past `MAX_DIAGNOSTICS` a flood of failing statements costs no
   * list each.
   */
  #statementExpected(scope: BodyScope): string[] {
    if (!this.#reportable()) return [];
    return [...this.#statementWords(scope), TOKEN_TEXT.ident, TOKEN_TEXT.rcurly];
  }

  /** The statement keywords that begin a statement in `scope` (see {@link statementExpected}). */
  #statementWords(scope: BodyScope): string[] {
    // At plan level a contextual element (`section A (…`) begins a statement too, where its context holds.
    if (!scope.block) return [...new Set([...this.#statementStarts, ...this.registry.byKeyword.keys()])];
    return [...this.#statementStarts].filter((w) => {
      if (w === "expect") return true;
      const form = this.#bodyForms.get(w);
      if (form) return form.opens;
      const def = this.registry.byKeyword.get(w);
      return def !== undefined && elementOpens(def, scope);
    });
  }

  /** How many times each word stands in this source as a name, counted once off the tokens: a
   *  word written anywhere else (a parameter, an imported name, a binding, an id) is one the plan
   *  knows, so it is never machine-respelt (AF2). */
  #wordCounts: Map<string, number> | undefined;
  #elsewhere(word: string): boolean {
    if (!this.#wordCounts) {
      this.#wordCounts = new Map();
      for (const t of this.toks)
        if (t.type === "ident") this.#wordCounts.set(t.value, (this.#wordCounts.get(t.value) ?? 0) + 1);
    }
    return (this.#wordCounts.get(word) ?? 0) > 1;
  }

  /** Whether `word` is a word of the language: a keyword of any category, a statement start, a
   *  registry element, a room use, a relational direction, a furniture or fixture kind, a material. */
  #isLanguageWord(word: string): boolean {
    LANGUAGE_WORDS ??= new Set<string>([
      ...Object.values(KEYWORDS).flat(),
      ...STATEMENT_STARTS,
      ...USE_KINDS,
      ...REL_DIRS,
      ...furnitureKinds(),
      ...FLOOR_MATERIALS,
      ...KNOWN_MATERIALS,
    ]);
    return LANGUAGE_WORDS.has(word) || this.registry.byKeyword.has(word);
  }

  /**
   * Hints for two shapes agents keep writing. Each fires only on the exact token it
   * describes: a `-` glued to the `id=` name just read, or a `,` that directly follows the
   * use-kinds of a `uses` list. Any other `-` or `,` gets none.
   */
  #parseHints(t: Token): string[] | undefined {
    if (t.type === "minus" && this.#lastIdSpan && t.start === this.#lastIdSpan.end) {
      return ["ids are letters, digits and `_` (not `-`); write `my_room`, not `my-room`"];
    }
    // `floor` and its pattern on two lines: the word alone may begin a statement, so it is not the clause.
    if (t.type === "ident" && t.value === "floor" && this.toks[this.#indexOf(t) + 1]!.line !== t.line) {
      const [word, after] = [this.toks[this.#indexOf(t) + 1]!, this.toks[this.#indexOf(t) + 2]?.type];
      const pattern = word.value === BOARDS_MATERIAL || (FLOOR_MATERIALS as readonly string[]).includes(word.value);
      if (pattern && word.type === "ident" && after !== "equals" && after !== "lparen")
        return [`\`floor\` and its pattern stand on one line: join the two lines, \`floor ${word.value}\``];
    }
    if (t.type === "comma" && this.#afterUses(t, false)) {
      return ["separate uses with spaces: `uses living dining`"];
    }
    // An outdoor word after a `uses` list on its line (`uses living balcony`): the error it
    // raises (an unknown statement, a strip's expected `room`) names the `outdoor` surface
    // (backlog RR.5). The word is tested first, so any other failing token costs no walk; a
    // word on its own line after a `uses` list is the next statement and gets none.
    const outdoor = roomUsesOutdoorHint(t.type, t.value);
    return outdoor !== undefined && this.#afterUses(t, true) ? [outdoor] : undefined;
  }

  /**
   * Whether `t` directly follows the use-kinds of a `uses` list (`uses living dining`); with
   * `sameLine`, only when the token before `t` is on its line. `t` is found by a binary search
   * on `start` (tokens are in source order), never a scan: a hint may be for a token already
   * consumed (the comma's, as in `room ,id=r …`), so the cursor does not locate it, and a file of
   * many failing statements must format its hints in time linear in its tokens.
   */
  #afterUses(t: Token, sameLine: boolean): boolean {
    const toks = this.toks;
    let i = this.#indexOf(t) - 1;
    if (sameLine && toks[i]?.line !== t.line) return false;
    const end = i;
    while (i >= 0 && toks[i]!.type === "ident" && USE_SET.has(toks[i]!.value)) i--;
    return i < end && toks[i]?.type === "ident" && toks[i]!.value === "uses";
  }

  /**
   * The words an unknown statement word `t` may be a slip of (AF2), in order: on the line of the
   * token before it, where a statement ended early at a misspelt word, a room use (after a `uses`
   * list), a clause word and a value word (`dims auto roomss`); then a statement keyword, of those
   * that begin a statement in `scope` (AF4: the words its `expected` lists). Each set is read from
   * its one source. A word of the language out of place (`sheet`, `left`, `closet`) is spelled
   * right, so it has none.
   */
  #wordsAt(t: Token, scope: BodyScope): readonly string[] {
    if (!this.#reportable() || this.#isLanguageWord(t.value)) return [];
    if (this.toks[this.#pos - 1]?.line !== t.line) return this.#statementWords(scope);
    // A roof's plane clauses are read only on a `roof` line: elsewhere `sloped` is not rewritten to `slope`. So
    // are the words of a surface's `steps` on an `outdoor` line. `turn` belongs in a `stair` block, which reports
    // its own words, so it is offered nowhere here.
    const lead = this.#lead;
    const elsewhere: readonly string[] = [
      ...(lead === "roof" ? [] : ROOF_CLAUSE_WORDS),
      ...(lead === "outdoor" ? [] : OUTDOOR_STEPS_WORDS),
      ...(lead === "window" ? [] : REVEAL_CLAUSE_WORDS),
      "turn",
      "fill",
      "sections",
    ];
    return [
      ...(this.#afterUses(t, true) ? USE_KINDS : []),
      ...ATTRIBUTE_KEYWORDS.filter((w) => !elsewhere.includes(w)),
      ...KEYWORDS.enum,
      ...this.#statementWords(scope),
    ];
  }

  /** The word that began the statement last read in the block at the cursor (RM9.136), empty where the
   *  block has none yet. A line can hold several statements (`level 1 { roof … }`), and a statement
   *  several lines, so the first word of a line says neither. */
  #lead = "";
  /** Where that word stands among the tokens. */
  #leadAt = 0;

  /** Whether a diagnostic reported now is kept ({@link report}'s own test). */
  #reportable(): boolean {
    return this.diagnostics.length <= MAX_DIAGNOSTICS;
  }

  /** Span from a start offset to the end of the last consumed token. */
  #spanFrom(start: number): Span {
    const last = this.toks[Math.max(0, Math.min(this.#pos - 1, this.toks.length - 1))]!;
    return { start, end: last.end };
  }

  /**
   * Recover after a statement error: skip to the next statement start or block
   * end. `failStart` is the UTF-16 offset where the failed statement began; we
   * only stop at a statement-start keyword *past* it, which both (a) preserves a
   * next-statement keyword the expression recovery guard refused to consume, and
   * (b) guarantees forward progress (the failing token itself is always skipped),
   * so a hard-stuck token can't loop forever.
   *
   * When the failed statement starts its own line, recovery is guided by its
   * INDENTATION (as rustc locates an unclosed delimiter) — a local signal that no brace
   * far away in the file can move:
   *  - a statement keyword first on its line at the statement's indentation or left of
   *    it resumes parsing: the failed statement has ended, whether or not its `}` was
   *    written;
   *  - a `}` first on its line left of that indentation closes the ENCLOSING block (stop
   *    before it); at it, it is the failed statement's own closer if the statement left a
   *    `{` open (consume it and any `else` branches after it, then resume);
   *  - indentation is compared as whitespace strings ({@link compareIndent}); where a
   *    tab meets spaces there is no order, and that line stops recovery as before;
   *  - between those points, `{`/`}` are counted, so the `}` of the failed statement's own
   *    block on its own line (a wall's points, `theme { … }`) does not close the enclosing
   *    block, and a keyword inside that block is not parsed one scope too far out;
   *  - a `{` where a statement should start is stray and skipped alone.
   * A statement that does not start its line (one-line source, `room … {`) has no
   * indentation to read and recovers exactly as before: the next keyword or any `}`.
   */
  #synchronize(failStart: number): void {
    let s = Math.min(this.#pos, this.toks.length - 1);
    while (s > 0 && this.toks[s - 1]!.start >= failStart) s--;
    const first = this.toks[s]!;
    if (first.start !== failStart || !this.#startsLine(s)) {
      while (!this.#isType("rcurly") && !this.#isType("eof")) {
        const t = this.#peek();
        if (t.start > failStart && this.#isStatementKeyword(t)) return;
        this.#next();
      }
      return;
    }
    const indent = this.#indentOf(first);
    let depth = 0;
    for (let i = s; i < Math.min(this.#pos, this.toks.length); i++) {
      const type = this.toks[i]!.type;
      if (type === "lcurly") depth++;
      else if (type === "rcurly") depth--;
    }
    if (depth < 0) depth = 0;
    if (this.#pos === s && first.type === "lcurly") this.#next();
    while (!this.#isType("eof")) {
      const t = this.#peek();
      if (t.start > failStart && this.#startsLine(this.#pos)) {
        // Where this line starts relative to the failed statement's line; `undefined`
        // (mixed tabs/spaces) means no indentation to read, so the previous rule decides:
        // stop at any `}` or keyword.
        const rel = compareIndent(this.#indentOf(t), indent);
        if (t.type === "rcurly") {
          if (rel === undefined || rel < 0) return;
          if (rel === 0) {
            if (depth > 0) {
              this.#next();
              this.#skipElseChain();
            }
            return;
          }
        } else if ((rel === undefined || rel <= 0) && this.#isStatementKeyword(t)) {
          return;
        }
      }
      if (t.type === "rcurly") {
        if (depth === 0) return;
        depth--;
      } else if (t.type === "lcurly") {
        depth++;
      } else if (depth === 0 && t.start > failStart && this.#isStatementKeyword(t)) {
        return;
      }
      this.#next();
    }
  }

  /** The whitespace between the start of `t`'s line and `t` (`t` starts its line). */
  #indentOf(t: Token): string {
    let i = t.start;
    while (i > 0 && (this.src[i - 1] === " " || this.src[i - 1] === "\t")) i--;
    return this.src.slice(i, t.start);
  }

  /** After a failed `if` header's own `}`: its `else [if …] { … }` branches belong to the
   *  failed statement too — skip them, or `else` would be parsed as a statement and its
   *  block's `}` would close the enclosing block. */
  #skipElseChain(): void {
    while (this.#isKeyword("else")) {
      this.#next();
      while (!this.#isType("lcurly") && !this.#isType("rcurly") && !this.#isType("eof")) this.#next();
      if (!this.#isType("lcurly")) return;
      let depth = 0;
      do {
        if (this.#isType("lcurly")) depth++;
        else if (this.#isType("rcurly")) depth--;
        this.#next();
      } while (depth > 0 && !this.#isType("eof"));
    }
  }

  /** Token `i` is the first on its line. */
  #startsLine(i: number): boolean {
    return i === 0 || this.toks[i - 1]!.line < this.toks[i]!.line;
  }

  /** At a value or list boundary, `expect` can still be a board width or a
   * keep target. Only a prefix starts another statement there. */
  #startsStatement(word: string): boolean {
    return word === "expect"
      ? this.#peek(1).type === "ident" && this.#isKeyword("reason", 2) && this.#peek(3).type === "string"
      : this.#statementStarts.has(word);
  }

  #isStatementKeyword(t: Token): boolean {
    return t.type === "ident" && this.#statementStarts.has(t.value);
  }

  /** One `E_PARSE` for the `}`s still owed at end of input — they all share its span. */
  #missingClose(): void {
    const t = this.#peek();
    const message = `Expected rcurly but found ${describe(t)}`;
    if (this.diagnostics.some((d) => d.message === message && d.span?.start === t.start)) return;
    this.#report({
      severity: "error",
      message,
      code: "E_PARSE",
      span: tokenSpan(t),
      expected: [TOKEN_TEXT.rcurly],
    });
  }

  #isKeyword(kw: string, o = 0): boolean {
    // Only the current token's: a word looked for further on is a lookahead, no alternative here (AF4).
    if (this.recording && o === 0) this.#probe(kw);
    const t = this.#peek(o);
    return t.type === "ident" && t.value === kw;
  }
  #eatKeyword(kw: string): Token {
    const t = this.#peek();
    if (t.type !== "ident" || t.value !== kw)
      this.#fail(`Expected "${kw}" but found ${describe(t)}`, t, { near: [kw] });
    return this.#next();
  }
  #eat(type: Token["type"]): Token {
    const t = this.#peek();
    if (t.type !== type) this.#fail(`Expected ${type} but found ${describe(t)}`, t, { expected: [TOKEN_TEXT[type]] });
    return this.#next();
  }
  #eatIdent(): Token {
    return this.#eat("ident");
  }
  /** The span of the last theme `lineWeight` value read, handed to the plan by its caller. */
  #lineWeightSpan: Span | undefined;
  #eatNumber(): number {
    const t = this.#eat("number");
    return t.num!;
  }
  #eatString(): string {
    return this.#eat("string").value;
  }

  parsePlan(): PlanNode {
    const plan: PlanNode = {
      name: "",
      units: "mm",
      grid: 0,
      north: "up",
      components: new Map(),
      imports: [],
      body: [],
    };

    // Header recovery: a malformed `plan "name" {` is reported but does not bail —
    // we skip to the opening brace (or the first statement keyword) and parse the
    // body anyway, so a partial tree is still produced.
    try {
      const kw = this.#eatKeyword("plan");
      const name = this.#eat("string");
      plan.name = name.value;
      plan.headerSpan = { start: kw.start, end: name.end };
      plan.bodyStart = this.#eat("lcurly").end;
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      this.#report(e.diagnostic);
      while (!this.#isType("eof") && !this.#isType("lcurly")) {
        const t = this.#peek();
        if (t.type === "ident" && this.#statementStarts.has(t.value)) break;
        this.#next();
      }
      if (this.#isType("lcurly")) this.#next();
    }

    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const t = this.#peek();
      const at = this.#pos;
      const start = t.start;
      try {
        if (t.type !== "ident")
          this.#fail(`Expected a statement but found ${describe(t)}`, t, {
            expected: this.#statementExpected(PLAN_SCOPE),
          });
        if (this.#atSheetText()) {
          plan.sheetText = this.#parseSheetText(plan, start);
          continue;
        }
        if (this.#atDatum()) {
          this.#parseDatumSetting(plan, start);
          continue;
        }
        if (this.#atShowRoute()) {
          this.#parseShowRoute(plan);
          continue;
        }
        switch (t.value) {
          case "units":
            this.#parseUnitsSetting(plan);
            break;
          case "grid": {
            this.#next();
            const gt = this.#peek();
            const grid = this.#eatNumber();
            // A grid is a length: past the modelling range it would snap every coordinate
            // to 0 or past the range. Reported here (the setting has no later span) and
            // neutralised to "no grid".
            if (grid > MODEL_RANGE_MM) {
              this.#report(
                outOfRangeDiagnostic(
                  `The \`grid\` of ${fmt3(grid)} mm is outside the modelling range of ±${fmt3(MODEL_RANGE_MM)} mm (2^25 mm, about 33.5 km)`,
                  tokenSpan(gt),
                ),
              );
              plan.grid = 0;
            } else {
              plan.grid = grid;
              // A refused grid (above) is no write the warning could call the winner.
              this.#settingWritten("grid", this.#spanFrom(start));
            }
            break;
          }
          case "paper":
            this.#parsePaperSetting(plan, t);
            break;
          case "scale":
            this.#parseScaleSetting(plan, t);
            break;
          case "height":
            this.#parseHeightSetting(plan, t);
            break;
          case "north":
            this.#next();
            if (!this.#eatHidden(plan, "north")) {
              plan.north = this.#parseNorth();
              const hidden = this.#eatHidden(plan, "north");
              this.#settingWritten("north", this.#spanFrom(start), hidden ? HIDDEN_CLAUSE : []);
            }
            plan.northSpan = this.#spanFrom(start);
            break;
          case "site":
            this.#parseSiteSetting(plan, t);
            break;
          case "dims":
            this.#parseDimsSetting(plan);
            break;
          case "title": {
            // `title hidden = 3` was an error, and stays the error `parseTitle` reports. `title` is
            // read first, so `hidden` is looked for at the cursor, the token an error after
            // `title` stops at, and is listed in its `expected` (AF4).
            const kw = this.#next();
            if (this.#eatHidden(plan, "title")) break;
            const n = this.#parseTitle(kw);
            n.span = this.#spanFrom(start);
            // A second block merges field by field: one it does not write keeps the earlier value.
            plan.title = { ...plan.title, ...n };
            this.#settingWritten(
              "title",
              n.span,
              TITLE_FIELDS.filter((f) => TITLE_FIELD_KEY[f] in n).map((f) => ({ key: f, span: n.span })),
            );
            break;
          }
          case "axes": {
            const n = this.#parseAxes();
            n.span = plan.axes?.span ?? this.#spanFrom(start);
            // Repeated blocks merge (both lists append), like `theme`; the first
            // block's span is kept so the formatter re-emits one block in place.
            plan.axes = plan.axes ? { ...plan.axes, x: [...plan.axes.x, ...n.x], y: [...plan.axes.y, ...n.y] } : n;
            break;
          }
          case "schedule":
            this.#parseScheduleSetting(plan);
            break;
          case "legend":
            this.#parseLegendSetting(plan);
            break;
          case "notes":
            this.#parseNotesSetting(plan);
            break;
          case "accTitle":
            this.#next();
            if (plan.accTitle !== undefined) this.#warnDupAcc("accTitle", t);
            plan.accTitle = this.#eatString();
            break;
          case "accDescr":
            this.#next();
            if (plan.accDescr !== undefined) this.#warnDupAcc("accDescr", t);
            plan.accDescr = this.#eatString();
            break;
          case "theme": {
            const r = this.#parseTheme();
            if (r.base !== undefined)
              this.#settingWritten(
                "theme",
                this.#spanFrom(start),
                // Each key merges on its own: a later block's key overrides only that key.
                r.keyWords.map(([key, word]) => ({ key, text: word })),
              );
            if (r.from !== undefined) this.#settingWritten("theme from", this.#spanFrom(start));
            if (r.base !== undefined) {
              plan.themeBase = r.base;
              // Where a name that is no built-in theme was written, for `W_UNKNOWN_THEME` (RM1.4b),
              // which `compile()` raises once it knows the themes the call registers. A built-in
              // name records nothing, so its plan's AST is what it was.
              if (Object.hasOwn(THEMES, r.base) || !r.baseSpan) delete plan.themeBaseSpan;
              else plan.themeBaseSpan = r.baseSpan;
            }
            if (r.from !== undefined) plan.themeFrom = r.from;
            plan.theme = { ...plan.theme, ...r.theme };
            if (this.#lineWeightSpan) {
              plan.lineWeightSpan = this.#lineWeightSpan;
              this.#lineWeightSpan = undefined;
            }
            break;
          }
          case "style": {
            const { kind, style } = this.#parseStyle();
            plan.styles = { ...plan.styles, [kind]: { ...plan.styles?.[kind], ...style } };
            break;
          }
          case "component": {
            const def = this.#parseComponent(plan.components);
            def.span = this.#spanFrom(start);
            if (plan.components.has(def.name)) {
              this.#fail(`Component "${def.name}" is already defined`, t);
            }
            plan.components.set(def.name, def);
            break;
          }
          case "import": {
            const imp = this.#parseImport();
            imp.span = this.#spanFrom(start);
            plan.imports.push(imp);
            break;
          }
          case "strip":
          case "level": {
            const node = t.value === "strip" ? this.#parseStrip() : this.#parseLevel(plan.components);
            node.span = this.#spanFrom(start);
            plan.body.push(node);
            break;
          }
          // Elements, `let`, instances, control flow, and assignment all flow
          // through the shared body-statement parser.
          default:
            plan.body.push(this.#parseOneBodyStatement(plan.components));
        }
      } catch (e) {
        plan.body.push(this.#recover(e, t));
      } finally {
        this.#lead = t.value;
        this.#leadAt = at;
      }
    }
    // A missing closing brace is reported but the partial plan is still returned.
    try {
      const close = this.#eat("rcurly");
      // A file holds one plan and nothing after it: a stray `}` mid-body, or a second
      // `plan` block, would otherwise close the plan early and silently drop the tail.
      // One diagnostic on the first trailing token (comments are trivia, not tokens).
      this.#checkTrailing(close);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      if (this.#isType("eof")) this.#missingClose();
      else this.#report(e.diagnostic);
    }
    this.#checkLevels(plan);
    this.#checkDatum(plan);
    return plan;
  }

  /**
   * Does `datum level <n>` start here (BW11)? `datum` is contextual, never a `STATEMENT_STARTS`
   * word: it is a statement only when `level` and a number (or a `-`) follow it ON ITS LINE, so
   * `room id=datum`, `let datum = 1` and a macro call `datum()` keep parsing, and a stray `datum`
   * never swallows the `level <n> { … }` block on the next line.
   */
  #atDatum(): boolean {
    const [kw, level, n] = [this.#peek(), this.#peek(1), this.#peek(2)];
    return (
      kw.type === "ident" &&
      kw.value === "datum" &&
      level.type === "ident" &&
      level.value === "level" &&
      level.line === kw.line &&
      (n.type === "number" || n.type === "minus") &&
      n.line === kw.line
    );
  }

  /**
   * Does `show route` start here? `show` is contextual, never a `STATEMENT_STARTS` word: `room
   * id=show`, `let show = 1` and a macro call `show()` keep parsing. `route` must follow on the line.
   */
  #atShowRoute(): boolean {
    const [kw, route] = [this.#peek(), this.#peek(1)];
    return (
      kw.type === "ident" &&
      kw.value === "show" &&
      route.type === "ident" &&
      route.value === "route" &&
      route.line === kw.line
    );
  }

  /**
   * `show route <kind>` (RM9.79) — draw every `route` of that kind on the plan. The kind is closed
   * (`ROUTE_KINDS`); an unknown word fails with the list and a did-you-mean, on the word. Repeats
   * are idempotent, and each kind is its own switch, so `show route ped` and `show route fire`
   * compose. A drawing switch only: `lint()` never moves with it, and of `describe()` only the
   * sheet-fit verdict may (SR-D10).
   */
  #parseShowRoute(plan: PlanNode): void {
    this.#next();
    this.#next();
    const word = this.#peek();
    if (word.type !== "ident" || !(ROUTE_KINDS as readonly string[]).includes(word.value)) {
      const hint = word.type === "ident" ? closest(word.value, [...ROUTE_KINDS]) : undefined;
      this.#fail(
        `Expected a route kind after \`show route\` but found ${describe(word)}${hint ? ` — did you mean "${hint}"?` : ""}` +
          ` (available: ${ROUTE_KINDS.join(", ")})`,
        word,
        { expected: ROUTE_KINDS },
      );
    }
    this.#next();
    const kind = word.value as RouteKind;
    const shown = plan.showRoutes ?? [];
    if (!shown.includes(kind)) plan.showRoutes = [...shown, kind];
  }

  /** The storey number after `datum level`: a whole number, negative allowed, as `level <n>` reads it. */
  #datumLevelNumber(): number {
    this.#next();
    this.#next();
    return this.#levelNumber();
  }

  #numberSign(): 1 | -1 {
    if (!this.#isType("minus")) return 1;
    this.#next();
    return -1;
  }

  #levelNumber(): number {
    const sign = this.#numberSign();
    const numTok = this.#peek();
    const n = sign * this.#eatNumber();
    if (!Number.isInteger(n)) this.#fail(`Level number must be a whole number (got ${n})`, numTok);
    return n;
  }

  /**
   * `datum level <n>` (BW11) — which storey's finished floor is ±0. A plan setting like `height`,
   * and like it the last one written wins: it draws nothing, and only `describe().heights` reads
   * it. Whether `<n>` names a declared storey is checked once the body is parsed
   * ({@link checkDatum}), whatever the source order.
   */
  #parseDatumSetting(plan: PlanNode, start: number): void {
    const level = this.#datumLevelNumber();
    plan.datum = { level, span: this.#spanFrom(start) };
    this.#settingWritten("datum level", plan.datum.span);
  }

  /**
   * `E_DATUM_LEVEL` (BW11): a `datum level <n>` that names no declared storey is refused and
   * dropped, so the datum stays the lowest storey. A plan with no `level` block has one storey,
   * which is already its own datum, so any `datum` there is refused too.
   */
  #checkDatum(plan: PlanNode): void {
    const datum = plan.datum;
    if (!datum) return;
    const levels = plan.body.filter((s): s is LevelNode => s.kind === "level").map((l) => l.level);
    if (levels.includes(datum.level)) return;
    delete plan.datum;
    this.#report({
      severity: "error",
      code: "E_DATUM_LEVEL",
      message:
        levels.length === 0
          ? "`datum level` needs `level` blocks: a single-storey plan's one storey is already its datum"
          : `\`datum level ${plainDigits(datum.level)}\` names no storey of this plan (its levels: ${levels.map(plainDigits).join(", ")})`,
      span: datum.span,
      hints:
        levels.length === 0
          ? ["delete the `datum` line"]
          : [`name a declared storey, e.g. \`datum level ${plainDigits(levels[0]!)}\`, or delete the line`],
    });
  }

  /** `E_PARSE` on the first token after the plan's closing `}`, if any. The tail is
   *  not parsed: the plan is closed, so there is no scope it could belong to. */
  #checkTrailing(close: Token): void {
    const t = this.#peek();
    if (t.type === "eof") return;
    // The "closed early" hint only when a `}` after this token could have been the
    // plan's real close — not for, say, a `// note` written after the last `}`.
    let laterClose = false;
    for (let i = this.#pos + 1; i < this.toks.length && !laterClose; i++) laterClose = this.toks[i]!.type === "rcurly";
    const message =
      t.type === "ident" && t.value === "plan"
        ? `A second "plan" block after the plan was closed — a file holds one plan, and nothing after its closing "}" is read`
        : `Unexpected ${describe(t)} after the plan was closed — nothing after the plan's closing "}" is read` +
          (laterClose ? ` (an extra "}" may have closed it early)` : "");
    this.#report({
      severity: "error",
      message,
      code: "E_PARSE",
      span: tokenSpan(t),
      relatedSpans: [{ span: tokenSpan(close), message: "the plan was closed here" }],
      expected: [TOKEN_TEXT.eof],
    });
  }

  /**
   * Whole-plan checks for the multi-storey shape (`level <n> { … }`), run once the body
   * is parsed so they see every statement whatever the source order:
   *
   *  - **`E_LEVEL_DUP`** — a storey number declared twice. Reported on the *second*
   *    block, with the first as a related span.
   *  - **`E_LEVEL_MIX`** — a drawable statement sitting beside the level blocks. A plan
   *    is either single-storey or entirely levels; only the plan-global scope
   *    ({@link LEVEL_SHARED_KINDS}) may stay outside. Spanned on the offending statement,
   *    one diagnostic each, so a fix loop can move them one at a time.
   *
   * A plan with no `level` block returns immediately, so nothing about single-storey
   * parsing changes.
   */
  #checkLevels(plan: PlanNode): void {
    const levels = plan.body.filter((s): s is LevelNode => s.kind === "level");
    if (levels.length === 0) return;

    const seen = new Map<number, LevelNode>();
    for (const l of levels) {
      const first = seen.get(l.level);
      if (first) {
        this.#report({
          severity: "error",
          code: "E_LEVEL_DUP",
          message: `Level ${l.level} is already declared — each level number may appear once`,
          span: l.span,
          ...(first.span
            ? { relatedSpans: [{ span: first.span, message: `level ${l.level} first declared here` }] }
            : {}),
        });
      } else {
        seen.set(l.level, l);
      }
    }

    // A plan-level `height` is every storey's default; a default clear height is nothing the
    // author said about any one storey (RM-D17).
    if (plan.clearSpan) {
      this.#report({
        severity: "error",
        code: "E_CLEAR_SCOPE",
        message: "A multi-storey plan writes `clear` in each `level` header, not on the plan's `height` line",
        span: plan.clearSpan,
        hints: ['write it after the storey\'s own height: `level 2 "First" height 2750 clear 2400 { … }`'],
      });
    }

    for (const s of plan.body) {
      // A plan-level-only element (`ElementDef.planLevelOnly`, the `section` mark) belongs beside the
      // levels: `levelPlanFor` gives it to the lowest storey.
      if (LEVEL_SHARED_KINDS.includes(s.kind) || this.registry.byKind.get(s.kind)?.planLevelOnly) continue;
      this.#report({
        severity: "error",
        code: "E_LEVEL_MIX",
        message:
          s.kind === "strip"
            ? STRIP_PLACE
            : `"${s.kind}" cannot sit at plan level in a multi-storey plan. ${LEVEL_MIX_FIX}`,
        span: s.span,
      });
    }
  }

  /**
   * `level <int> ["Name"] { <statements> }` — one storey. The number may be negative
   * (`level -1 "Basement"`) and must be a whole number: a fractional storey is a parse
   * error rather than a silently truncated page. The body is an ordinary statement block,
   * so scripting inside a level works exactly as it does in a single-storey plan.
   */
  #parseLevel(components: Map<string, ComponentDef>): LevelNode {
    const kw = this.#eatKeyword("level");
    const n = this.#levelNumber();
    const name = this.#isType("string") ? this.#eatString() : undefined;
    // `level 2 ["Name"] height <expr> { … }` — the storey's floor-to-floor height, in the
    // HEADER and after the optional name. It cannot go in the body: the body is an
    // ordinary statement list, where a standalone `height` is `E_PARSE`.
    const height = this.#headerClause("height");
    // `slab <expr>` then `clear <expr>` (MF-D1, RM-D17), in that order after `height`. Both are
    // read only here, in the header before its `{`, so `slab` is no reserved word.
    const slab = this.#headerClause("slab");
    const clear = this.#headerClause("clear");
    const body = this.#parseBlockBody(components, undefined);
    return {
      kind: "level",
      id: "",
      level: n,
      ...(name !== undefined ? { name } : {}),
      ...(height ? { height: height.expr, heightSpan: height.span } : {}),
      ...(slab ? { slab: slab.expr, slabSpan: slab.span } : {}),
      ...(clear ? { clear: clear.expr, clearSpan: clear.span } : {}),
      body,
      line: kw.line,
    };
  }

  /**
   * `zone <id> ["Label"] [fill "#rrggbb"] { <statements> }` — a wing/department grouping. The body is an
   * ordinary statement block, so anything legal in a plan (including a nested `zone`) is
   * legal inside one; `level` is not, and `parseOneBodyStatement` already rejects it with
   * `E_LEVEL_NEST`.
   */
  #parseZone(components: Map<string, ComponentDef>, selfName?: string): ZoneNode {
    const kw = this.#eatKeyword("zone");
    const id = this.#declName(this.#eatIdent());
    const label = this.#isType("string") ? this.#eatString() : undefined;
    const fill = this.#zoneFill();
    // A possible missing id is still a legal label. Keep just the header span for the drawing's advice.
    const ambiguous = id === "fill" && !fill.fill && label && ZONE_COLOUR.test(label) && this.#spanFrom(kw.start);
    const body = this.#parseBlockBody(components, selfName);
    const zone: ZoneNode = {
      kind: "zone",
      id,
      ...(label !== undefined ? { label } : {}),
      ...fill,
      body,
      line: kw.line,
    };
    if (ambiguous) recordWordSpan(zone, ambiguous);
    return zone;
  }

  /**
   * The header's `fill "#rrggbb"` (RM9.80b), read only there and on the header's own line. A value that is
   * no six-digit colour is reported and dropped, and a second `fill` is `E_DUP_CLAUSE`; the zone still parses.
   */
  #zoneFill(): Pick<ZoneNode, "fill" | "fillSpan"> {
    let first: Span | undefined;
    let read: Pick<ZoneNode, "fill" | "fillSpan"> = {};
    while (this.#isTrailingWord("fill")) {
      const kw = this.#next();
      const t = this.#peek();
      if (t.type !== "string") {
        // An unquoted `#…` is a comment to the end of the line, so the token here may stand lines below.
        const at = t.line === kw.line ? t : kw;
        this.#fail("`fill` takes a colour in quotes", t, {
          span: tokenSpan(at),
          expected: [TOKEN_TEXT.string],
          hint: ZONE_FILL_HINT,
        });
      }
      this.#next();
      const span = { start: kw.start, end: t.end };
      const value = tokenSpan(t);
      const good = ZONE_COLOUR.test(t.value);
      if (!good) {
        this.#report({
          severity: "error",
          code: "E_PARSE",
          message: "`fill` takes one colour, `#` and exactly six hex digits",
          span: value,
          hints: [ZONE_FILL_HINT],
        });
      }
      if (first) {
        this.#report({
          severity: "error",
          code: "E_DUP_CLAUSE",
          message: "`fill` is written twice on this zone: each clause is written once",
          span,
          relatedSpans: [{ span: first, message: "`fill` first written here" }],
          hints: ["delete one of the two"],
        });
        continue;
      }
      first = span;
      if (good) read = { fill: t.value, fillSpan: value };
    }
    return read;
  }

  #isType(type: Token["type"]): boolean {
    if (this.recording && type !== "ident" && type !== "eof") this.#probe(TOKEN_TEXT[type]);
    return this.#peek().type === type;
  }

  // ---- plan-level settings (one method per `parsePlan` switch case) ----------

  /** Where each plan-level setting of {@link REPEATED_SETTING_SLOTS} was last written. */
  readonly #settingsWritten = new Map<RepeatedSettingSlot, SettingWrite>();

  /**
   * `W_SETTING_REPEATED` (RM-D145): a setting written a second time overrides the first's value (the
   * later one wins, as it always did), so the later statement is flagged and the earlier one is named
   * in `relatedSpans`. A clause of the earlier statement the later one does not reset still applies
   * (`clauses`: a `height`'s `clear`, a `scale`/`north` `hidden`, a `theme`'s `{ … }` keys and a
   * `title`'s fields, which merge), and the warning names it, so deleting the earlier line is never the
   * advice when it would change the plan. A `title` is nothing but its fields, so its warning also names
   * the ones overridden. A third statement is read against every clause still in force, not the second
   * one's alone. `seen` is the map the slot lives in: the plan's, or one `site`/`title` block's.
   */
  #settingWritten(
    slot: RepeatedSettingSlot,
    span: Span,
    clauses: readonly SettingClause[] = [],
    seen: Map<RepeatedSettingSlot, SettingWrite> = this.#settingsWritten,
  ): void {
    const earlier = seen.get(slot);
    const title = slot === "title";
    // A `theme`'s clauses are its keys, named together as "`wall`, `text` keys".
    const theme = slot === "theme";
    // What the earlier statement set that this one leaves alone: a clause, or a `theme` key, this
    // one does not write. A key both write is `lost`, overridden like the value.
    const left: SettingClause[] = [];
    const plain: string[] = [];
    const lost: string[] = [];
    // The last statement first, which editors read as the text this one replaced; then each block whose
    // fields were still in force.
    const at = new Set([earlier?.span]);
    for (const c of earlier?.clauses ?? []) {
      at.add(c.span);
      const again = clauses.some((x) => x.key === c.key);
      if (!again) left.push(c);
      (again ? lost : plain).push(`\`${c.text ?? c.key}\``);
    }
    seen.set(slot, { span, clauses: [...left, ...clauses] });
    if (!earlier) return;
    const many = left[1];
    const kept = plain[0] && (theme ? `${plain.join(", ")} key${many ? "s" : ""}` : plain.join(" and "));
    this.#report({
      severity: "warning",
      code: "W_SETTING_REPEATED",
      message:
        `\`${slot}\` is written again` +
        (title
          ? lost[0]
            ? `, overriding the earlier ${lost.join(", ")}`
            : ""
          : ": the earlier one's value is overridden by this one") +
        (kept ? `, and the earlier ${kept} still ${many ? "apply" : "applies"}` : ""),
      span,
      relatedSpans: [...at].flatMap((span) =>
        span ? { span, message: `the earlier \`${slot}\`${title ? "" : ", its value overridden"}` } : [],
      ),
      hints: [
        kept
          ? `keep one \`${slot}\` statement, moving ${kept} onto it: deleting the earlier line would drop ${many ? "them" : "it"}`
          : `keep one \`${slot}\` statement: delete the earlier ${title ? "" : "or the later "}one`,
      ],
    });
  }

  /** A repeated `accTitle`/`accDescr` at plan level: last value wins, but flag it
   *  (catalogued warning) since a duplicate metadata line is almost always a mistake. */
  #warnDupAcc(kw: string, t: Token): void {
    this.#report({
      severity: "warning",
      message: `Duplicate "${kw}" — the last one wins`,
      code: "W_DUP_ACC_METADATA",
      span: tokenSpan(t),
    });
  }

  #parseUnitsSetting(plan: PlanNode): void {
    const kw = this.#next();
    // Spanned on the unit word, the token the error's `expected` describes (AF4).
    const ut = this.#eatIdent();
    const u = ut.value;
    // Feet or inches (RM9.33): each length says so itself, here and in `W_LENGTH_IN_METRES`. The last
    // `units` line wins, as every setting's does.
    const imperial = /^(?:(ft|feet|foot|imperial)|in|inch|inches)$/i.exec(u);
    if (imperial) plan.unitMeant = { unit: imperial[1] ? "ft" : "in", src: this.src };
    else delete plan.unitMeant;
    if (u !== "mm") {
      this.#fail(`Unsupported units "${u}" (only "mm" is supported)`, ut, {
        expected: ["mm"],
        hint: imperial
          ? `write \`units mm\` (or leave the line out) and give each length its unit: ${IMPERIAL_FORMS}`
          : undefined,
      });
    }
    plan.units = "mm";
    this.#settingWritten("units", { start: kw.start, end: ut.end });
  }

  /**
   * `height <expr>` — the plan's default floor-to-floor storey height, in mm.
   *
   * A full EXPRESSION rather than a bare number, exactly as `thickness` is, so a plan can
   * write `let h = 3200` once and `height h` everywhere. The value is not checked here:
   * range refusals belong at resolve, where the expression has a number
   * (`E_HEIGHT_RANGE`).
   */
  #parseHeightSetting(plan: PlanNode, t: Token): void {
    this.#next();
    plan.height = parseExprPratt(this.#ctx);
    plan.heightSpan = this.#spanFrom(t.start);
    // `height <expr> clear <expr>`: a single-storey plan's clear height (RM-D17). On the same line
    // and never the first word of an assignment or a macro call, so a `clear` binding keeps its
    // meaning.
    const clear = this.#isTrailingWord("clear") ? this.#headerClause("clear") : undefined;
    if (clear) {
      plan.clear = clear.expr;
      plan.clearSpan = clear.span;
    }
    const clauses = clear ? [{ key: "clear", text: this.src.slice(clear.span.start, clear.span.end) }] : [];
    this.#settingWritten("height", this.#spanFrom(t.start), clauses);
  }

  /** `<word> <expr>` when the next token is `word`: the expression and the clause's span. */
  #headerClause(word: string): { expr: Expr; span: Span } | undefined {
    if (!this.#isKeyword(word)) return undefined;
    const k = this.#next();
    const expr = parseExprPratt(this.#ctx);
    return { expr, span: this.#spanFrom(k.start) };
  }

  /**
   * A trailing `hidden`: the mark goes, the fact stays. Read only where the clause can stand, on its
   * statement's line, and never when `=` or `(` follows: a statement that starts with the word stays one.
   */
  #eatHidden(plan: PlanNode, mark: keyof ChromeHide): boolean {
    if (!this.#isTrailingWord("hidden")) return false;
    this.#next();
    plan.hide = { ...plan.hide, [mark]: true };
    return true;
  }

  /** The word as a clause: not the first token of an assignment or a macro call. */
  #isTrailingWord(word: string): boolean {
    // The line first: a word on the next line is no trailing clause, so it is not looked for there (AF4).
    return this.#peek().line === this.#peek(-1).line && this.#isKeyword(word) && !this.#isTrailer(this.#peek(1));
  }

  /** Whether the next token is one of `words`, each looked for ({@link probe}, AF4). */
  #isOneOf(words: readonly string[]): boolean {
    return words.some((w) => this.#isKeyword(w));
  }

  #isTrailer(t: Token): boolean {
    return t.type === "equals" || t.type === "lparen";
  }

  #parseScaleSetting(plan: PlanNode, t: Token): void {
    this.#next();
    if (this.#eatHidden(plan, "scale")) return;
    const a = this.#eatNumber();
    this.#eat("colon");
    const b = this.#eatNumber();
    // `plainDigits` is `String` from 1e-6 to below 1e21, so every scale that was readable reads
    // the same; outside that range `String` wrote an exponent (`1e+21`, `1e-7`), which
    // `scaleDenominator` could not read (the scale was silently dropped) and `arch fmt` could not
    // re-parse, and `plainDigits` writes the digits out instead.
    plan.scale = `${plainDigits(a)}:${plainDigits(b)}`;
    plan.scaleSpan = this.#spanFrom(t.start);
    const hidden = this.#eatHidden(plan, "scale");
    this.#settingWritten("scale", this.#spanFrom(t.start), hidden ? HIDDEN_CLAUSE : []);
  }

  /**
   * `paper A4|A3|A2|A1|A0 [landscape|portrait]` — the sheet the drawing is issued on.
   * Orientation defaults to `landscape` (floor plans are wide). Declaring `paper` makes
   * `scale` operative; see `src/sheet.ts`.
   */
  #parsePaperSetting(plan: PlanNode, t: Token): void {
    this.#next();
    const sizeTok = this.#eatIdent();
    const size = sizeTok.value.toUpperCase();
    if (!(PAPER_SIZES as readonly string[]).includes(size)) {
      this.#fail(`Unknown paper size "${sizeTok.value}" (expected ${PAPER_SIZES.join("|")})`, sizeTok, {
        expected: PAPER_SIZES,
      });
    }
    let orientation: PaperOrientation = "landscape";
    if (this.#isOneOf(PAPER_ORIENTATIONS) && !this.#isTrailer(this.#peek(1))) {
      orientation = this.#eatIdent().value as PaperOrientation;
    }
    plan.paper = { size: size as PaperSize, orientation };
    plan.paperSpan = this.#spanFrom(t.start);
    this.#settingWritten("paper", plan.paperSpan);
  }

  #parseDimsSetting(plan: PlanNode): void {
    const kw = this.#next();
    // Spanned on the word after `dims`, the token the error's `expected` describes (AF4).
    const at = this.#eatIdent();
    const a = at.value;
    if (a !== "auto") this.#fail(`Expected "auto" after "dims" but found "${a}"`, at, { expected: ["auto"] });
    let mode: AutoDimsMode = "all";
    // `walls` is both a mode and a statement keyword (`walls from rooms`): a mode word that
    // starts a statement on the next line (`dims auto` then `walls from rooms …`) is left
    // to that statement.
    const startsStatement = this.#statementStarts.has(this.#peek().value) && this.#isKeyword("from", 1);
    if (this.#isOneOf(AUTO_DIMS_MODES) && !startsStatement && !this.#isTrailer(this.#peek(1))) {
      mode = this.#eatIdent().value as AutoDimsMode;
      if (mode === "rooms" && this.#isTrailingWord("clear")) {
        this.#next();
        mode = "rooms clear";
      }
    }
    plan.autoDims = mode;
    this.#settingWritten("dims auto", this.#spanFrom(kw.start));
  }

  /**
   * `schedule <subject>` — opt into a sheet schedule table. The subject is required and
   * closed (`SCHEDULE_SUBJECTS`) so the surface can grow without
   * a respelling; an unknown word fails with the available list plus a `closest()`
   * did-you-mean, spanned on the OFFENDING WORD rather than the keyword. Repeating the
   * statement is idempotent (declarative), never a duplicate error, and each subject is
   * its own flag, so the tables can be combined in any order.
   */
  #parseScheduleSetting(plan: PlanNode): void {
    this.#next();
    const subject = this.#eatVocab(SCHEDULE_SUBJECTS, "schedule subject");
    if (subject === "outdoor") {
      // No modifier: the next line's first word always starts the next statement.
      plan.outdoorSchedule = true;
    } else if (subject === "fixtures") {
      plan.fixtureSchedule = true;
    } else if (subject === "openings") {
      plan.openingSchedule = true;
      if (
        this.#isKeyword(SCHEDULE_MODIFIERS.openings) &&
        this.#peek(1).type !== "lparen" &&
        this.#peek(1).type !== "equals"
      ) {
        this.#next();
        plan.openingScheduleSizes = true;
      }
    } else {
      plan.schedule = "rooms";
      // A bare `net` may wrap, but a call or assignment starts a new statement.
      if (this.#isKeyword(SCHEDULE_MODIFIERS.rooms) && !this.#isTrailer(this.#peek(1))) {
        this.#next();
        plan.scheduleNet = true;
      }
    }
  }

  /**
   * `legend [all]` — opt into the sheet's LEGEND table; `all` adds a row per fixture symbol. A
   * word on the next line can also start a statement with `all`: a call of a component named
   * `all` (`all()`) or a reassignment of a binding named `all` (`all = …`), as `schedule rooms net`
   * guards `net`. So `all` is taken only when neither `(` nor `=` follows it.
   */
  #parseLegendSetting(plan: PlanNode): void {
    this.#next();
    plan.legend = true;
    if (this.#isKeyword("all") && this.#peek(1).type !== "lparen" && this.#peek(1).type !== "equals") {
      this.#next();
      plan.legendAll = true;
    }
  }

  /**
   * `notes "…" ["…" …]` — one or more general-note strings for the sheet's NOTES table.
   * At least one string is required; repeated statements APPEND in source order (as
   * `axes` rows do), so a long list may be written one note per line.
   */
  #parseNotesSetting(plan: PlanNode): void {
    this.#next();
    const notes = [this.#eatString()];
    while (this.#isType("string")) notes.push(this.#eatString());
    plan.notes = [...(plan.notes ?? []), ...notes];
  }

  /**
   * Does `sheet text {` start here? `sheet` is contextual, never a `STATEMENT_STARTS` word: `room
   * id=sheet` keeps parsing, and a macro call `sheet()` falls through to the body statements.
   */
  #atSheetText(): boolean {
    const [kw, text] = [this.#peek(), this.#peek(1)];
    return (
      kw.type === "ident" &&
      kw.value === "sheet" &&
      text.type === "ident" &&
      text.value === "text" &&
      this.#peek(2).type === "lcurly"
    );
  }

  /**
   * `sheet text { <key> "…" … }` — the words the sheet draws, in the plan's own language
   * (`src/sheet-text.ts`). One block, each key once, every string checked here: a mistyped key
   * or a second value would otherwise leave an English word on the sheet with no report, and a
   * block with no entry says nothing, which is a slip and not a sheet.
   */
  #parseSheetText(plan: PlanNode, start: number): SheetTextNode {
    const kw = this.#peek();
    if (plan.sheetText) this.#fail("`sheet text` is written twice: a plan has one", kw);
    this.#next();
    this.#next();
    this.#eat("lcurly");
    const entries: SheetTextEntry[] = [];
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const k = this.#peek();
      if (k.type !== "ident")
        // Build the key list only while the error can be reported. The loop's own `}` follows
        // the prefix kept in `expected` (AF4, `EXPECTED_PREFIX`).
        this.#fail(`Expected a sheet text key but found ${describe(k)}`, k, {
          expected: this.#reportable() ? sheetTextKeys() : [],
        });
      if (!isSheetTextKey(k.value)) {
        // One hint a parse, on a word a key's length: this search reads every key, and no step meter
        // runs here, so a source of a million bad keys must not pay for a million searches.
        const near = !this.#sheetKeyHinted && k.value.length <= MAX_SHEET_WORD;
        const hint = near ? closest(k.value, [...sheetTextKeys()]) : null;
        this.#sheetKeyHinted = true;
        this.#fail(`Unknown sheet text key "${k.value}"${hint ? ` — did you mean "${hint}"?` : ""}`, k, {
          expected: this.#reportable() ? sheetTextKeys() : [],
        });
      }
      if (entries.some((e) => e.key === k.value)) this.#fail(`\`${k.value}\` is written twice in \`sheet text\``, k);
      this.#next();
      const v = this.#peek();
      const value = this.#eatString();
      const refused = sheetTextRefusal(k.value, value);
      if (refused) this.#fail(refused, v);
      entries.push({ key: k.value, value, span: { start: k.start, end: v.end } });
    }
    this.#eat("rcurly");
    if (entries.length === 0) this.#fail("`sheet text` writes nothing: give it a key, or leave the block out", kw);
    return { entries, line: kw.line, span: this.#spanFrom(start) };
  }

  /**
   * One value from a closed vocabulary, spanned on the OFFENDING WORD with a `closest()`
   * did-you-mean: a `schedule`'s subject, and two `site` fields. `what` names the slot in the message
   * ("street direction").
   */
  #eatVocab<T extends string>(values: readonly T[], what: string): T {
    const t = this.#eatIdent();
    if (!(values as readonly string[]).includes(t.value)) {
      const hint = closest(t.value, [...values]);
      this.#fail(
        `Unknown ${what} "${t.value}"${hint ? ` — did you mean "${hint}"?` : ""} (available: ${values.join(", ")})`,
        t,
        { expected: values },
      );
    }
    return t.value as T;
  }

  /**
   * `site { street north|south|east|west [hemisphere north|south] }` — where the building
   * sits relative to its street. A plan-level setting, like the `north` it composes with;
   * it draws nothing and moves nothing.
   *
   * Two refusals rather than two defaults:
   *  - **`E_SITE_NO_STREET`** — a `site` that writes no field at all declares nothing, so it
   *    is an error, not an empty block. Any one field is enough (RM-D144): without a `street`
   *    the block names no `street` or `back`, and without a `hemisphere` too it has no
   *    orientation at all (`src/site.ts`). (`hemisphere` DOES default, to `north`, beside a
   *    `street`: it has a right answer for most of the world and both values derive the same
   *    shape of fact. Without a `street` it is the orientation, so it has no default.)
   *  - **`E_SITE_DUP`** — `axes` merges because two axis lists append; two `street` values
   *    CONTRADICT. Silently overwriting (what `paper` does) would hide an authoring
   *    mistake in the one statement whose whole job is to be the single source of
   *    orientation. The FIRST block wins so the rest of the parse stays deterministic.
   */
  #parseSiteSetting(plan: PlanNode, t: Token): void {
    this.#next();
    this.#eat("lcurly");
    let street: CompassWord | undefined;
    let hemisphere: Hemisphere = "north";
    let hemisphereWritten = false;
    // `boundary (x,y) (x,y) …` — the LOT LINE. The one field of `site` that draws
    // anything and the one that joins the page bounds; absent unless written, which is
    // what preserves the law that a `site` block moves nothing.
    let boundary: ExprPoint[] | undefined;
    let boundarySpan: Span | undefined;
    // `ground <mm>` (BW11): one constant outdoor ground level, relative to the datum. A signed
    // literal, checked here (`E_GROUND_RANGE`) and dropped when refused; it draws nothing.
    let ground: number | undefined;
    let groundSpan: Span | undefined;
    // A `ground` the range check refused was still written: the block is not empty for it.
    let groundWritten = false;
    // `datum <mm> "<system>"` (BW15.1): ±0's absolute elevation, a label nothing adds to. Refused
    // (`E_SITE_DATUM`) values set nothing; like a refused `ground`, they still make the block non-empty.
    let datum: SiteDatum | undefined;
    let datumWritten = false;
    // `terrain { tri … }` (BW15.2): the ground's triangles. A block always sets the field (a refused
    // point drops only its own `tri`), so a second block overrides the first (RM-D145).
    let terrain: SiteTerrain | undefined;
    const FIELDS: string[] = [...SITE_FIELDS];
    // A field written twice in one block: the later one wins (RM-D145).
    const fields = new Map<RepeatedSettingSlot, SettingWrite>();
    const written = (field: SiteField, from: Token): void =>
      this.#settingWritten(`site … ${field}`, this.#spanFrom(from.start), [], fields);
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const f = this.#peek();
      if (f.type !== "ident") {
        this.#fail(`Expected a site field (${FIELDS.map((x) => `"${x}"`).join(", ")}) but found ${describe(f)}`, f, {
          expected: [...FIELDS, TOKEN_TEXT.rcurly],
        });
      }
      if (f.value === "street") {
        this.#next();
        street = this.#eatVocab(COMPASS_DIRECTIONS, "street direction");
        written("street", f);
      } else if (f.value === "hemisphere") {
        this.#next();
        hemisphere = this.#eatVocab(HEMISPHERES, "hemisphere");
        hemisphereWritten = true;
        written("hemisphere", f);
      } else if (f.value === "boundary") {
        const kw = this.#next();
        const ring: ExprPoint[] = [];
        while (this.#isType("lparen")) ring.push(this.#parsePoint());
        if (ring.length < 3) {
          this.#fail("A `boundary` needs at least 3 points — `boundary (x,y) (x,y) (x,y) …`", this.#peek());
        }
        boundary = ring;
        boundarySpan = this.#spanFrom(kw.start);
        written("boundary", f);
      } else if (f.value === "ground") {
        const kw = this.#next();
        const sign = this.#numberSign();
        const g = sign * this.#eatNumber();
        const span = this.#spanFrom(kw.start);
        groundWritten = true;
        // A refused value (`E_GROUND_RANGE`, below) sets nothing, so it overrides nothing.
        if (Math.abs(g) <= MAX_HEIGHT) {
          written("ground", f);
          ground = g;
          groundSpan = span;
        } else {
          this.#wrong(
            kw,
            `The site's \`ground ${plainDigits(g)}\` is outside ±${plainDigits(MAX_HEIGHT)} mm (100 m) of the datum`,
            { code: "E_GROUND_RANGE" },
            ["write the ground level in millimetres relative to the datum storey's floor, e.g. `ground -450`"],
          );
        }
      } else if (f.value === "datum") {
        this.#next();
        datumWritten = true;
        const d = this.#parseSiteDatum(f);
        // A refused value (`E_SITE_DATUM`) sets nothing, so it overrides nothing (RM-D145).
        if (d !== undefined) {
          datum = d;
          written("datum", f);
        }
      } else if (f.value === "terrain") {
        this.#next();
        terrain = this.#parseTerrain(f);
        written("terrain", f);
      } else {
        const hint = closest(f.value, FIELDS);
        this.#fail(
          `Unknown site field "${f.value}"${hint ? ` — did you mean "${hint}"?` : ""} ` +
            `(available: ${FIELDS.join(", ")})`,
          f,
          { expected: FIELDS },
        );
      }
    }
    this.#eat("rcurly");
    const span = this.#spanFrom(t.start);
    // RM-D144: any one field makes a site; only an empty block declares nothing.
    if (
      street === undefined &&
      !hemisphereWritten &&
      boundary === undefined &&
      !groundWritten &&
      !datumWritten &&
      terrain === undefined
    ) {
      const choices = FIELDS.map((field) => `a \`${field}\``);
      const last = choices.pop();
      this.#wrong(
        t,
        `\`site\` declares nothing — write ${choices.join(", ")} or ${last}`,
        { code: "E_SITE_NO_STREET" },
        ["add `street north|south|east|west` inside the block, e.g. `site { street south }`"],
      );
      return;
    }
    const first = siteBlock(plan);
    if (first !== undefined) {
      this.#report({
        severity: "error",
        code: "E_SITE_DUP",
        message: "`site` is already declared — one building sits on one site",
        span,
        ...(first.span ? { relatedSpans: [{ span: first.span, message: "site first declared here" }] } : {}),
        hints: ["delete one of the two blocks, or merge their fields into a single `site { … }`"],
      });
      return;
    }
    const rest = {
      ...(boundary ? { boundary } : {}),
      ...(boundarySpan ? { boundarySpan } : {}),
      ...(ground !== undefined ? { ground, groundSpan } : {}),
      ...(datum !== undefined ? { datum } : {}),
      ...(terrain !== undefined ? { terrain } : {}),
      line: t.line,
      span,
    };
    // With no `street` the block is `siteWithoutStreet`, whose `hemisphere` is the written one or
    // none: without a street it is the orientation, so it is never defaulted.
    if (street === undefined) {
      plan.siteWithoutStreet = { ...(hemisphereWritten ? { hemisphere } : {}), ...rest };
      return;
    }
    // The same keys in the same order as before `rest` was shared (`boundary` … `span`).
    plan.site = { street, hemisphere, ...rest };
  }

  /**
   * The rest of a site's `datum <mm> "<system>"` clause (BW15.1), its `datum` word already read:
   * a signed number literal of millimetres and the vertical datum's name. Every refusal is one
   * `E_SITE_DATUM` on the clause, never thrown, and sets nothing: a value that is not a literal, one
   * beyond ±{@link SITE_DATUM_MAX_MM} mm or written finer than 0.001 mm, a missing or blank name, a
   * name longer than {@link SITE_DATUM_NAME_MAX} code points. Nothing here evaluates, so no step is
   * charged.
   */
  #parseSiteDatum(kw: Token): SiteDatum | undefined {
    const sign = this.#numberSign();
    const n = this.#peek();
    const after = this.#peek(1);
    const isField = (x: Token): boolean => x.type === "ident" && (SITE_FIELDS as readonly string[]).includes(x.value);
    // A literal is one number token that no operator, bracket, second operand or glued word (`1e3`,
    // `1_000`) continues. A separate word after it is the next field (or a misspelt one): the name
    // was left out.
    const literal =
      n.type === "number" &&
      (after.type === "string" ||
        after.type === "rcurly" ||
        after.type === "eof" ||
        after.line !== n.line ||
        (after.type === "ident" && after.start > n.end));
    const refuse = (message: string): undefined => {
      this.#wrong(kw, message, { code: "E_SITE_DATUM" }, [
        "write ±0's absolute elevation in millimetres, then its vertical datum's name: `datum 680960 \"DHHN2016\"`",
      ]);
      return undefined;
    };
    if (!literal) {
      // Skip the rest of the clause on its line, through its name if one is written, so the block
      // goes on at the next field. A field word ends the skip, unless it is the value itself and a
      // name follows it (`datum ground "X"` reads a binding named `ground`; `datum street south` is a
      // value left out before the next field).
      if (isField(n) && after.type === "string") this.#next();
      while (
        !this.#isType("rcurly") &&
        !this.#isType("eof") &&
        this.#peek().line === kw.line &&
        !isField(this.#peek())
      ) {
        if (this.#next().type === "string") break;
      }
      return refuse("A site's `datum` takes a literal number of millimetres, not an expression or a name");
    }
    this.#next();
    const mm = sign * n.num! + 0; // `+ 0` folds `-0` into 0
    const shown = `datum ${plainDigits(mm)}`;
    if (!this.#isType("string")) {
      return refuse(`The site's \`${shown}\` names no vertical datum: an absolute elevation needs its system's name`);
    }
    const system = this.#eatString();
    if (Math.abs(mm) > SITE_DATUM_MAX_MM) {
      return refuse(`The site's \`${shown}\` is outside ±${plainDigits(SITE_DATUM_MAX_MM)} mm (10 km)`);
    }
    if (mmDecimals(n.value, n.num!) > 3) {
      return refuse(
        `The site's \`datum ${sign < 0 ? "-" : ""}${n.value}\` is finer than 0.001 mm: write at most three decimals of a millimetre`,
      );
    }
    if (system.trim() === "") {
      return refuse(`The site's \`${shown}\` names no vertical datum: its name is blank`);
    }
    const chars = [...system].length;
    if (chars > SITE_DATUM_NAME_MAX) {
      return refuse(
        `The site's \`datum\` names a vertical datum of ${chars} code points: at most ${SITE_DATUM_NAME_MAX}`,
      );
    }
    return { mm, system, span: this.#spanFrom(kw.start) };
  }

  /**
   * The rest of a site's `terrain { tri (x,y,z) (x,y,z) (x,y,z) … }` (BW15.2), its `terrain` word
   * already read: one triangle per `tri`. A point that is not three whole-mm literals in range is
   * `E_TERRAIN_POINT` on that point and drops its `tri`. Nothing evaluates, so nothing is charged
   * here; what needs the whole set (degenerate, conflicting and overlapping triangles) is checked
   * once by the resolver, under the step meter (`checkTerrain`, `src/terrain.ts`).
   */
  #parseTerrain(kw: Token): SiteTerrain {
    this.#eat("lcurly");
    const tris: TerrainTri[] = [];
    let refused = false;
    if (this.#isType("rcurly")) this.#fail("A `terrain` block needs at least one `tri (x,y,z) (x,y,z) (x,y,z)`");
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const t = this.#peek();
      if (t.type !== "ident" || t.value !== "tri") {
        this.#fail(`Expected \`tri\` or \`}\` in a \`terrain\` block but found ${describe(t)}`, t, {
          near: ["tri"],
          expected: ["tri", TOKEN_TEXT.rcurly],
        });
      }
      this.#next();
      const a = this.#parseTerrainPoint();
      const b = this.#parseTerrainPoint();
      const c = this.#parseTerrainPoint();
      if (a && b && c) tris.push({ pts: [a, b, c], line: t.line, col: t.col, span: this.#spanFrom(t.start) });
      else refused = true;
    }
    this.#eat("rcurly");
    return { tris, span: this.#spanFrom(kw.start), ...(refused ? { refused: true as const } : {}) };
  }

  /** One `(x,y,z)` of a `tri` (BW15.2): three signed whole-mm literals, never an expression, a unit
   *  or a decimal, and never snapped or rounded. A refused point is reported and returns nothing. */
  #parseTerrainPoint(): TerrainPoint | undefined {
    const open = this.#peek();
    if (open.type !== "lparen")
      this.#fail("A `tri` takes three points `(x,y,z)`", open, { expected: [TOKEN_TEXT.lparen] });
    this.#next();
    const v: number[] = [];
    let literal = true;
    while (literal && v.length < 3) {
      if (v.length > 0 && !this.#isType("comma")) break;
      if (v.length > 0) this.#next();
      const neg = this.#isType("minus");
      if (neg) this.#next();
      const n = this.#peek();
      literal = n.type === "number" && /^\d+$/.test(n.value);
      if (literal) v.push((neg ? -this.#next().num! : this.#next().num!) + 0);
    }
    literal &&= v.length === 3 && this.#isType("rparen");
    // A refused point is skipped to its `)` on its line, so the block goes on at the next point.
    while (
      !this.#isType("rparen") &&
      !this.#isType("rcurly") &&
      !this.#isType("eof") &&
      this.#peek().line === open.line
    )
      this.#next();
    this.#eat("rparen");
    const span = this.#spanFrom(open.start);
    const [x = 0, y = 0, z = 0] = v;
    const message = !literal
      ? "A terrain point is `(x,y,z)`: three whole-mm number literals, no expression, unit or decimal"
      : Math.abs(x) > MODEL_RANGE_MM || Math.abs(y) > MODEL_RANGE_MM
        ? `A terrain point's x and y lie within ±${plainDigits(MODEL_RANGE_MM)} mm`
        : Math.abs(z) > MAX_HEIGHT
          ? `A terrain point's z lies within ±${plainDigits(MAX_HEIGHT)} mm (100 m) of ±0`
          : undefined;
    if (message === undefined) return { x, y, z, span };
    this.#wrong(open, message, { code: "E_TERRAIN_POINT" });
    return undefined;
  }

  /** Optional `id=<ident>` prefix; returns "" when absent. */
  #parseIdOpt(): string {
    if (this.#isKeyword("id")) {
      if (this.#missingIdEquals()) {
        const t = this.#next();
        this.#lastIdSpan = tokenSpan(t);
        return this.#declName(t);
      }
      this.#next();
      this.#eat("equals");
      const t = this.#eatIdent();
      this.#lastIdSpan = tokenSpan(t);
      return this.#declName(t);
    }
    return "";
  }
  /**
   * RM9.59: `room id living at …`, the `=` left out of `id=living`, a slip agents keep making.
   * With the cursor on a `room`'s `id`, fires only when a name and then a word follow it on its
   * line (`id living at`), the word beginning no statement. Only a `room`: a door's, window's,
   * wall's or furniture's next word after `id` may be its kind (`door id sliding on …`), where the
   * name, not the `=`, was left out, and a fix to `id=sliding` would compile into a hinged door
   * named `sliding`. Anything else (`id at (0,0)`, `id = x`) is left to {@link parseIdOpt}'s own
   * `E_PARSE`, as is a statement or clause word in the name's place (`id at right-of …`), save a
   * contextual one ({@link UNRESERVED_KEYWORDS}: `terrain`, `tri`, `retaining`, …), which a room's
   * head never reads and a name may spell (`id terrain at …` is `id=terrain` without its `=`). It
   * reports an `E_PARSE` whose fix writes `id=<name>`, consumes `id`, and leaves the name at the
   * cursor, so the statement parses on as if the `=` were there: one error, never a legal form.
   */
  #missingIdEquals(): boolean {
    const id = this.#peek();
    const name = this.#peek(1);
    const after = this.#peek(2);
    const kw = this.toks[this.#pos - 1];
    if (kw?.type !== "ident" || kw.value !== "room") return false;
    // One line (comments run to the line's end, so none stands between): the fix rewrites `id ` alone.
    if (name.type !== "ident" || name.line !== id.line) return false;
    if (after.type !== "ident" || after.line !== name.line) return false;
    if (this.#statementStarts.has(after.value)) return false;
    const w = name.value;
    // `id at right-of …`: the name is what was left out, not the `=`.
    if (
      this.#statementStarts.has(w) ||
      ((ATTRIBUTE_KEYWORDS as readonly string[]).includes(w) && !UNRESERVED_KEYWORDS.includes(w)) ||
      (REL_DIRS as readonly string[]).includes(w)
    )
      return false;
    this.#next();
    this.#report({
      severity: "error",
      code: "E_PARSE",
      message: `Expected "=" after \`id\` but found "${w}": a name is declared \`id=${w}\``,
      span: { start: id.start, end: name.end },
      hints: [`write \`id=${w}\`, not \`id ${w}\``],
      // The `spelling` producer's own edit (`src/fixable-codes.ts`): `id ` is rewritten `id=`, one
      // word of the one form the position reads, so machine-applicable.
      ...fixesFrom(spellingFix({ start: id.start, end: name.start }, { word: "id=", unique: true }, true)),
      expected: ["="],
      expectedAt: name.start,
    });
    return true;
  }
  /** The span of the last `id=` name {@link parseIdOpt} read (see {@link idSpanOf}). */
  #lastIdSpan: Span | undefined;

  /**
   * A name in a DECLARATION position. A dotted name (`west.main`) addresses an element
   * inside a `place`d instance — it can only ever be a REFERENCE, because the namespace
   * belongs to the `place`, not to the statement being declared. Report it (once, with
   * the undotted suggestion) and recover with a legal identifier. A numeric axis label
   * such as the 3 of `axis.3` cannot stand as an identifier by itself.
   */
  #declName(t: Token, role?: "local" | "alias" | "component"): string {
    if (role && isBooleanLiteral(t.value)) {
      this.#report({
        severity: "warning",
        code: "W_BOOLEAN_NAME_DEPRECATED",
        message: `On its own, "${t.value}" is a boolean literal in expressions. Rename this declaration and its references before ArchLang 2.0, which will reject this name.`,
        span: { start: t.start, end: t.end },
      });
    }
    const dot = t.value.lastIndexOf(".");
    if (dot < 0) return t.value;
    const local = role === "local";
    const tail = t.value.slice(dot + 1);
    const name = /^\d/.test(tail) || (role && isBooleanLiteral(tail)) ? t.value.replaceAll(".", "_") : tail;
    this.#report({
      severity: "error",
      code: "E_DOTTED_DECL",
      message: `"${local ? echoName(t.value) : t.value}" cannot be DECLARED — a dotted name addresses an element inside a \`place\`d instance, so it is a reference only`,
      span: tokenSpan(t),
      hints: [
        local
          ? `Use ${echoName(name) === name ? `"${name}" directly as a` : "a short"} local name without dots.`
          : `declare it as "${name}" and address it from outside as "<instance>.${name}"`,
      ],
    });
    return name;
  }

  #parseNorth(): NorthDir {
    const t = this.#peek();
    if (t.type === "number") {
      this.#next();
      // A numeric bearing starts with a number token. A leading minus is a separate token.
      if (Math.abs(t.num!) > MAX_ANGLE_DEG) {
        this.#report(
          outOfRangeDiagnostic(`\`north ${fmt3(t.num!)}\` must be 0 to ${fmt3(MAX_ANGLE_DEG)}`, tokenSpan(t)),
        );
        return "up";
      }
      return { deg: t.num! };
    }
    if (t.type === "ident" && (NORTH_DIRS as readonly string[]).includes(t.value)) {
      this.#next();
      return t.value as NorthCardinal;
    }
    this.#fail(`Expected a north direction (${NORTH_DIRS.join("|")}|<degrees>) but found ${describe(t)}`, t, {
      near: NORTH_DIRS,
      expected: [...NORTH_DIRS, TOKEN_TEXT.number],
    });
  }

  #parsePoint(): ExprPoint {
    this.#eat("lparen");
    const x = parseExprPratt(this.#ctx);
    this.#eat("comma");
    const y = parseExprPratt(this.#ctx);
    this.#eat("rparen");
    return { x, y };
  }

  /** A size: either a `WxH` literal dimension token or `<expr> x <expr>`. */
  #parseDimensions(): { w: Expr; h: Expr } {
    if (this.#isType("dimension")) {
      const [w, h] = dimensionSides(this.#eat("dimension"));
      return { w, h };
    }
    const w = parseExprPratt(this.#ctx);
    if (this.#isKeyword("x")) this.#next();
    else
      this.#fail(`Expected "x" between width and height but found ${describe(this.#peek())}`, undefined, {
        near: ["x"],
      });
    const h = parseExprPratt(this.#ctx);
    return { w, h };
  }

  /** `title { … }`, its keyword `kw` already read. */
  #parseTitle(kw: Token): TitleNode {
    this.#eat("lcurly");
    const node: TitleNode = { line: kw.line };
    // A field written twice in one block: the later one wins (RM-D145).
    const fields = new Map<RepeatedSettingSlot, SettingWrite>();
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const t = this.#peek();
      if (t.type !== "ident")
        this.#fail(`Expected a title field but found ${describe(t)}`, t, {
          expected: [...TITLE_FIELDS, TOKEN_TEXT.rcurly],
        });
      // One case per word of `TITLE_FIELDS`, each filling its `TitleNode` key.
      if (!(TITLE_FIELDS as readonly string[]).includes(t.value))
        this.#fail(`Unknown title field "${t.value}"`, t, { near: TITLE_FIELDS });
      this.#next();
      node[TITLE_FIELD_KEY[t.value as TitleField]] = this.#eatString();
      this.#settingWritten(`title … ${t.value as TitleField}`, this.#spanFrom(t.start), [], fields);
    }
    this.#eat("rcurly");
    return node;
  }

  /**
   * `axes { x at <expr>, <expr>, … y at <expr>, … }` — plan-level positioning axes
   * (定位轴线). One row per direction, each row a comma-separated expression list;
   * rows may repeat and appear in either order (they append). `at` is the existing
   * attribute keyword, so no new token enters the grammar beyond `axes` itself.
   */
  #parseAxes(): AxesNode {
    const kw = this.#eatKeyword("axes");
    this.#eat("lcurly");
    const node: AxesNode = { x: [], y: [], line: kw.line };
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const t = this.#peek();
      if (t.type !== "ident" || (t.value !== "x" && t.value !== "y")) {
        this.#fail(`Expected an axis direction ("x" or "y") but found ${describe(t)}`, t, {
          expected: ["x", "y", TOKEN_TEXT.rcurly],
        });
      }
      this.#next();
      this.#eatKeyword("at");
      const into = t.value === "x" ? node.x : node.y;
      into.push(parseExprPratt(this.#ctx));
      while (this.#isType("comma")) {
        this.#next();
        into.push(parseExprPratt(this.#ctx));
      }
    }
    this.#eat("rcurly");
    return node;
  }

  /**
   * Theme directive, in three shapes:
   *   - `theme { key: <value> … }`              — overrides only
   *   - `theme <name> [ { … } ]`                — named base + optional overrides
   *   - `theme from "#color"`                   — derive poché from one wall colour
   */
  #parseTheme(): {
    base?: string;
    baseSpan?: Span;
    from?: string;
    theme: Partial<Theme>;
    /** Each key the block set, `[resolved key, word as written]` (`W_SETTING_REPEATED`). */
    keyWords: [string, string][];
  } {
    this.#eatKeyword("theme");
    if (this.#isKeyword("from")) {
      const fromTok = this.#next();
      return { from: this.#sanitizedStringValue(fromTok, "theme"), theme: {}, keyWords: [] };
    }
    // A leading ident is a named base (`theme blueprint { … }` or just `theme blueprint`).
    const baseTok = this.#isType("ident") ? this.#eatIdent() : undefined;
    const base = baseTok?.value;
    const baseSpan = baseTok ? tokenSpan(baseTok) : undefined;
    const theme: Partial<Theme> = {};
    const keyWords = new Map<string, string>();
    if (this.#isType("lcurly")) {
      this.#eat("lcurly");
      while (!this.#isType("rcurly") && !this.#isType("eof")) {
        const keyTok = this.#eatIdent();
        if (this.#isType("colon")) this.#next();
        const resolved = resolveThemeKey(keyTok.value);
        if (resolved) keyWords.set(resolved, keyTok.value);
        if (!resolved) {
          this.#report({
            severity: "warning",
            message: `Unknown theme key "${keyTok.value}"`,
            code: "W_UNKNOWN_THEME_KEY",
            span: tokenSpan(keyTok),
            hints: nearKey(keyTok.value, { ...THEME_ALIASES, ...DEFAULT_THEME }),
          });
          if (this.#isType("string") || this.#isType("number")) this.#next();
          else this.#fail(`Expected a value for theme key "${keyTok.value}"`, undefined, { expected: KEY_VALUE });
          continue;
        }
        if (isNumericThemeKey(resolved)) {
          const vt = this.#peek();
          (theme as Record<string, unknown>)[resolved] = this.#eatNumber();
          // Where the value was written: the drawn pen it scales is held to the modelling
          // range after resolve (`checkDrawnSizes`, `src/ir/checks.ts`), which blames this literal.
          this.#lineWeightSpan = tokenSpan(vt);
        } else {
          (theme as Record<string, unknown>)[resolved] = this.#sanitizedStringValue(keyTok, "theme");
        }
      }
      this.#eat("rcurly");
    }
    return { base, ...(baseSpan ? { baseSpan } : {}), theme, keyWords: [...keyWords] };
  }

  /** Eat a string value, blanking it (with a diagnostic) if it carries a
   *  disallowed token — markup or any CSS URL (untrusted source config). */
  #sanitizedStringValue(keyTok: Token, what: string): string {
    const val = this.#eatString();
    if (isDisallowedConfigValue(val)) {
      this.#report({
        severity: "warning",
        message: `Disallowed value for ${what} key "${keyTok.value}" stripped`,
        code: "W_SANITIZED_CONFIG",
        span: tokenSpan(keyTok),
      });
      return "";
    }
    return val;
  }

  /**
   * `style <kind> { fill … stroke … }` — per-element-kind colour overrides
   * (resolved element → theme → default at lowering, kept out of the IR). Keys
   * are friendly attributes (`fill`/`stroke`/`label`) mapped per kind to a Theme key.
   */
  #parseStyle(): { kind: string; style: Partial<Theme> } {
    this.#eatKeyword("style");
    const kind = this.#eatIdent().value;
    const style: Partial<Theme> = {};
    this.#eat("lcurly");
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const keyTok = this.#eatIdent();
      if (this.#isType("colon")) this.#next();
      const resolved = resolveStyleKey(kind, keyTok.value);
      if (!resolved) {
        this.#report({
          severity: "warning",
          message: `Unknown style key "${keyTok.value}" for "${kind}"`,
          code: "W_UNKNOWN_STYLE_KEY",
          span: tokenSpan(keyTok),
          hints: nearKey(STYLE_KEYS[kind] ? keyTok.value : kind, STYLE_KEYS[kind] ?? STYLE_KEYS),
        });
        if (this.#isType("string") || this.#isType("number")) this.#next();
        else this.#fail(`Expected a value for style key "${keyTok.value}"`, undefined, { expected: KEY_VALUE });
        continue;
      }
      (style as Record<string, unknown>)[resolved] = this.#sanitizedStringValue(keyTok, "style");
    }
    this.#eat("rcurly");
    return { kind, style };
  }

  // ---- `keep` (ADR 0033) -------------------------------------------------------------

  /**
   * `keep <form> [hard|soft|advisory]` — a declared invariant (ADR 0033, PS4.3 design §2). Every
   * word after `keep` is contextual (`KEEP_WORDS`). Parsing rules (R14): a grade word is always
   * the grade, never a target, and ends the statement; a value (`<mm>`, a level) is the longest
   * complete expression; a target list ends at the first token that cannot be a target (a grade,
   * a statement keyword, `}`, or a name that starts an assignment or a call).
   */
  #parseKeep(): KeepNode {
    const line = this.#peek().line;
    try {
      return this.#parseKeepForm();
    } catch (e) {
      // A keep is one line: on a failure, skip the rest of it before recovery resyncs, so a form
      // word that is also a statement keyword (`level`, `height`) is not parsed as a statement.
      if (e instanceof ParseError) {
        while (!this.#isType("eof") && !this.#isType("rcurly") && this.#peek().line === line) this.#next();
      }
      throw e;
    }
  }

  #parseKeepForm(): KeepNode {
    const kw = this.#eatKeyword("keep");
    const w = this.#peek();
    const forms = KEEP_WORDS.forms;
    const base = { kind: "keep" as const, id: "", line: kw.line };
    let node: KeepNode;
    if (this.#isKeyword(forms.align[0])) {
      this.#next();
      node = { ...base, form: "align", refs: this.#parseKeepRefs("align", "datums") };
    } else if (this.#isKeyword(forms.equal[0])) {
      this.#next();
      const m = this.#peek();
      if (m.type !== "ident" || !(KEEP_WORDS.measures as readonly string[]).includes(m.value)) {
        this.#fail(
          `\`keep equal\` takes ${KEEP_WORDS.measures.join(" or ")} first, then the rooms or openings it compares (found ${describe(m)})`,
          m,
          { near: KEEP_WORDS.measures },
        );
      }
      this.#next();
      const measure = m.value as "width" | "depth";
      node = { ...base, form: "equal", measure, refs: this.#parseKeepRefs("equal", "extents") };
    } else if (this.#isKeyword(forms.offset[0])) {
      this.#next();
      const x = this.#parseKeepRef();
      this.#eatKeyword("from");
      const from = this.#parseKeepRef();
      node = { ...base, form: "offset", x, from, mm: parseExprPratt(this.#ctx) };
    } else if (this.#isKeyword(forms["min-clear"][0]) && this.#isKeyword(forms["min-clear"][1], 1)) {
      this.#next();
      this.#next();
      const room = this.#parseKeepRef();
      node = { ...base, form: "min-clear", room, mm: parseExprPratt(this.#ctx) };
    } else if (this.#isKeyword(forms["on-axis"][0]) && this.#isKeyword(forms["on-axis"][1], 1)) {
      this.#next();
      const axis = this.#parseKeepRef();
      node = { ...base, form: "on-axis", axis, wall: this.#parseKeepRef() };
    } else if (this.#isKeyword(forms.stacked[0])) {
      this.#next();
      const target = this.#parseKeepRef();
      this.#eatKeyword(KEEP_WORDS.levels[0]);
      this.#eatKeyword(KEEP_WORDS.levels[1]);
      const levels = [parseExprPratt(this.#ctx)];
      while (this.#keepValueFollows()) levels.push(parseExprPratt(this.#ctx));
      if (levels.length < 2) {
        this.#fail("`keep stacked … on levels` compares storeys, so it names at least two levels");
      }
      node = { ...base, form: "stacked", target, levels };
    } else if (this.#isKeyword(forms.fixed[0])) {
      this.#next();
      const datum = this.#parseKeepRef();
      this.#eatKeyword("at");
      node = { ...base, form: "fixed", datum, mm: parseExprPratt(this.#ctx) };
    } else if (this.#isKeyword(forms["site-setback"][0])) {
      this.#next();
      node = { ...base, ...this.#parseKeepSite() };
    } else {
      this.#fail(
        `Expected a keep form (align, equal, offset, min clear, on axis, stacked, fixed or site) after "keep" but found ${describe(w)}`,
        w,
        { near: Object.values(forms).map((f) => f[0]) },
      );
    }
    if (this.#isType("ident") && isKeepGrade(this.#peek().value)) node.grade = this.#next().value as KeepGrade;
    return node;
  }

  /**
   * `keep site setback [front <mm>] [side <mm>] [rear <mm>]`, `keep site coverage max <n>%` and
   * `keep site far max <n>` (ADR 0038), after `site`. A setback names each side at most once and at
   * least one. The coverage is a number, a name or a parenthesised expression, then `%`: `%` is
   * the remainder operator inside an expression, so the percentage is never read by the expression
   * parser bare.
   */
  #parseKeepSite(): KeepForm {
    const m = this.#peek();
    const forms = KEEP_WORDS.forms;
    const measures = [forms["site-setback"][1], forms["site-coverage"][1], forms["site-far"][1]];
    if (this.#isKeyword(forms["site-setback"][1])) {
      this.#next();
      const sides: { side: (typeof KEEP_WORDS.sides)[number]; mm: Expr }[] = [];
      for (;;) {
        const t = this.#peek();
        const side = KEEP_WORDS.sides.find((s) => t.type === "ident" && t.value === s);
        if (!side) break;
        // On a later line, a side word before `=` or `(` begins the next statement (an assignment
        // to a binding of that name, a component call): the clause stops. On the keep's own line
        // `side (expr)` is still a distance.
        if (t.line !== this.#peek(-1).line && this.#isTrailer(this.#peek(1))) break;
        if (sides.some((x) => x.side === side)) this.#fail(`\`keep site setback\` names \`${side}\` twice`, t);
        this.#next();
        sides.push({ side, mm: parseExprPratt(this.#ctx) });
      }
      if (sides.length === 0) {
        this.#fail(
          `\`keep site setback\` takes ${KEEP_WORDS.sides.join(", ")} (at least one), each with a distance in mm (found ${describe(this.#peek())})`,
          this.#peek(),
          { near: KEEP_WORDS.sides },
        );
      }
      return { form: "site-setback", sides };
    }
    if (this.#isKeyword(forms["site-coverage"][1])) {
      this.#next();
      this.#eatKeyword(KEEP_WORDS.limit);
      let max: Expr;
      if (this.#isType("lparen")) {
        this.#next();
        max = parseExprPratt(this.#ctx);
        this.#eat("rparen");
      } else {
        const t = this.#peek();
        if (t.type !== "number" && t.type !== "ident") {
          this.#fail(`\`keep site coverage max\` takes a percentage such as \`40%\` (found ${describe(t)})`, t);
        }
        this.#next();
        max = t.type === "number" ? { t: "num", value: t.num! } : { t: "ref", name: t.value, span: tokenSpan(t) };
      }
      const p = this.#peek();
      if (p.type !== "percent") {
        this.#fail(
          `\`keep site coverage max\` takes a percentage: write \`%\` after the number (found ${describe(p)})`,
          p,
        );
      }
      this.#next();
      return { form: "site-coverage", max };
    }
    if (this.#isKeyword(forms["site-far"][1])) {
      this.#next();
      this.#eatKeyword(KEEP_WORDS.limit);
      return { form: "site-far", max: parseExprPratt(this.#ctx) };
    }
    this.#fail(`\`keep site\` takes ${measures.join(", ")} (found ${describe(m)})`, m, { near: measures });
  }

  /** The element that would start at the cursor in statement position, including contextual forms. */
  #elementAt(keyword: string): ElementDef | undefined {
    // The dims mode `walls` can also name a binding or component. Neither trailer
    // can start the element's required `from rooms` clause.
    if (keyword === "walls" && this.#isTrailer(this.#peek(1))) return undefined;
    const def = this.registry.byKeyword.get(keyword);
    return def && (!def.contextual || def.contextual(this.#ctx)) ? def : undefined;
  }

  /** Whether the next token can be one more target of a keep's list (see {@link parseKeep}). */
  #keepRefFollows(): boolean {
    const t = this.#peek();
    if (t.type !== "ident" || isKeepGrade(t.value) || this.#startsStatement(t.value)) return false;
    if (this.#isTrailer(this.#peek(1)) || this.#atSheetText() || this.#atDatum()) return false;
    // `show route` alone can be two targets. Only a real route kind completes the setting.
    if (
      this.#atShowRoute() &&
      this.#peek(2).type === "ident" &&
      (ROUTE_KINDS as readonly string[]).includes(this.#peek(2).value) &&
      !this.#isTrailer(this.#peek(3))
    )
      return false;
    const def = this.#elementAt(t.value);
    if (!def) return true;
    // The contextual prefix alone can still be two targets (`route ped`), or a target and
    // a call (`route ped(1, 2)`). A route needs a second point, a section an arrow, and a
    // roof window a width. Allow for `id=name` before the kind, which can itself be an
    // assignment after a target. A numbered section is already unambiguous.
    if (this.#peek(1).type !== "ident") return false;
    const named = this.#peek(1).value === "id" && this.#peek(2).type === "equals";
    if (named) {
      const word = this.#peek(4);
      if (
        this.#peek(3).type !== "ident" ||
        word.type !== "ident" ||
        !(def.kind === "roof_window" ? word.value === "at" : (ROUTE_KINDS as readonly string[]).includes(word.value))
      )
        return true;
    }
    const point = named ? 5 : 2;
    if (this.#peek(point).type !== "lparen") return true;
    const after = this.#afterKeepParens(point);
    const next = this.#peek(after);
    if (next.type === "lparen" || next.type === "arrow") return false;
    if (def.kind !== "roof_window" || next.value !== "width") return true;
    const width = this.#peek(after + 1);
    if (width.type !== "lparen") return this.#isTrailer(width);
    // A call width(...) ends here. In a real window, a parenthesized width
    // continues with an operator or the required length clause.
    const tail = this.#afterKeepParens(after + 1);
    const end = this.#peek(tail);
    return (
      end.type === "rcurly" ||
      end.type === "eof" ||
      (end.type === "ident" && (end.value !== "length" || this.#peek(tail + 1).type === "equals"))
    );
  }

  /** The first token after a possible point or argument list, relative to the cursor. */
  #afterKeepParens(point: number): number {
    let depth = 1;
    for (let i = point + 1; ; i++) {
      const token = this.#peek(i);
      // Even a missing ')' cannot make successive keeps scan the same suffix. A new keep
      // head (two adjacent names) cannot occur inside a point or a call.
      if (token.type === "eof" || (token.value === "keep" && this.#peek(i + 1).type === "ident")) return i;
      if (token.type === "lparen") depth++;
      if (token.type === "rparen" && --depth === 0) return i + 1;
    }
  }

  /** Whether the next token can start one more level of a `stacked` keep's list. */
  #keepValueFollows(): boolean {
    const t = this.#peek();
    if (t.type === "number" || t.type === "minus" || t.type === "lparen") return true;
    return this.#keepRefFollows();
  }

  /** Two or more targets, then the end of the list. */
  #parseKeepRefs(form: string, what: string): KeepRef[] {
    const refs = [this.#parseKeepRef()];
    while (this.#keepRefFollows()) refs.push(this.#parseKeepRef());
    if (refs.length < 2) this.#fail(`\`keep ${form}\` compares ${what}, so it names at least two`);
    return refs;
  }

  /** One target: `<room>.<word>`, `axis <label>`, or an id with an optional `segment <n>`. */
  #parseKeepRef(): KeepRef {
    const t = this.#peek();
    if (t.type === "ident" && t.value === "axis") {
      const after = this.#peek(1);
      if (after.type === "number" || (after.type === "ident" && !isKeepGrade(after.value))) {
        this.#next();
        const l = this.#next();
        return { t: "axis", label: l.value, span: { start: t.start, end: l.end } };
      }
    }
    if (t.type !== "ident" || this.#startsStatement(t.value) || isKeepGrade(t.value)) {
      this.#fail(
        `Expected a keep target (a room datum such as \`a.left\`, \`axis <label>\`, or an authored id) but found ${describe(t)}`,
        t,
        { expected: [TOKEN_TEXT.ident, "axis"] },
      );
    }
    this.#next();
    const d = splitDatum(t.value);
    if (d) return { t: "room", room: d.room, word: d.word, span: tokenSpan(t) };
    if (this.#isKeyword("segment") && this.#peek(1).type === "number") {
      this.#next();
      const n = this.#next();
      if (!Number.isInteger(n.num) || n.num! < 0) {
        this.#fail(`\`segment\` takes a whole number counted from 0 (got ${n.value})`, n);
      }
      return { t: "el", id: t.value, segment: n.num!, span: { start: t.start, end: n.end } };
    }
    return { t: "el", id: t.value, span: tokenSpan(t) };
  }

  /** Component and function parameters share one local scope, independent of outer bindings. */
  #parseParams(): string[] {
    this.#eat("lparen");
    const params: string[] = [];
    const seen = new Set<string>();
    while (!this.#isType("rparen") && !this.#isType("eof")) {
      const t = this.#eatIdent();
      params.push(this.#declName(t, "local"));
      if (t.value !== "_" && seen.has(t.value)) {
        this.#wrong(t, `Parameter "${echoName(t.value, 48)}" is already defined in the same list`, { code: "E_REDEF" });
      }
      seen.add(t.value);
      if (this.#isType("comma")) this.#next();
      else break;
    }
    this.#eat("rparen");
    return params;
  }

  #parseLet(): LetNode {
    const kw = this.#eatKeyword("let");
    const name = this.#declName(this.#eatIdent(), "local");
    // `let NAME(params) = body` defines a value-function (closure).
    if (this.#isType("lparen")) {
      const params = this.#parseParams();
      this.#eat("equals");
      const body = parseExprPratt(this.#ctx);
      return { kind: "let", id: "", name, value: { t: "fnlit", params, body }, line: kw.line };
    }
    this.#eat("equals");
    const value = parseExprPratt(this.#ctx);
    return { kind: "let", id: "", name, value, line: kw.line };
  }

  /**
   * `place NAME(args) as <name> at (x,y) [rotate 0|90|180|270] [mirror x|y]` — the
   * component-v2 instantiation form.
   *
   * `as` and `at` are both REQUIRED, and the grammar says so rather than defaulting: an
   * instance that cannot be addressed is not a component, and one that lands wherever the
   * body's literals happen to point is the legacy macro (which is still spelled
   * `NAME(args)` and is unchanged). Rejecting the omission here, at parse time, is what
   * keeps the two forms from blurring into each other.
   */
  #parsePlace(): PlaceNode {
    const kw = this.#eatKeyword("place");
    const nameTok = this.#eatIdent();
    this.#eat("lparen");
    const args: Expr[] = [];
    while (!this.#isType("rparen") && !this.#isType("eof")) {
      args.push(parseExprPratt(this.#ctx));
      if (this.#isType("comma")) this.#next();
      else break;
    }
    this.#eat("rparen");
    if (!this.#isKeyword("as")) {
      this.#fail(
        `\`place ${nameTok.value}(…)\` needs \`as <name>\` — a placed instance is addressable (write \`${nameTok.value}(…)\` for the legacy inline macro)`,
        undefined,
        { near: ["as"] },
      );
    }
    this.#next();
    const aliasTok = this.#eatIdent();
    const alias = this.#declName(aliasTok, "alias");
    if (!this.#isKeyword("at")) {
      this.#fail(
        `\`place ${nameTok.value}(…) as ${alias}\` needs \`at (x, y)\` — a component is authored from (0,0)`,
        undefined,
        { near: ["at"] },
      );
    }
    this.#next();
    const at = this.#parsePoint();
    const node: PlaceNode = {
      kind: "place",
      id: "",
      name: nameTok.value,
      args,
      alias,
      aliasSpan: tokenSpan(aliasTok),
      at,
      line: kw.line,
    };
    if (this.#isKeyword("rotate")) {
      this.#next();
      const rt = this.#peek();
      const deg = this.#eatNumber();
      if (deg !== 0 && deg !== 90 && deg !== 180 && deg !== 270) {
        this.#fail(`\`place … rotate\` must be 0, 90, 180 or 270 (got ${deg})`, rt, {
          expected: ["0", "90", "180", "270"],
        });
      }
      node.rotate = deg as PlaceRotate;
    }
    if (this.#isKeyword("mirror")) {
      this.#next();
      const mt = this.#eatIdent();
      if (mt.value !== "x" && mt.value !== "y") {
        this.#fail(`\`place … mirror\` must be "x" (flip left↔right) or "y" (flip top↔bottom)`, mt, {
          expected: ["x", "y"],
        });
      }
      node.mirror = mt.value;
    }
    return node;
  }

  #parseInstance(): InstanceNode {
    const at = this.#pos;
    const nameTok = this.#eatIdent();
    const from = this.#eat("lparen").end;
    let to = from;
    const args: Expr[] = [];
    while (!this.#isType("rparen") && !this.#isType("eof")) {
      args.push(parseExprPratt(this.#ctx));
      to = this.toks[this.#pos - 1]!.end;
      if (this.#isType("comma")) this.#next();
      else break;
    }
    this.#eat("rparen");
    const node: InstanceNode = { kind: "instance", id: "", name: nameTok.value, args, line: nameTok.line };
    // A clause takes one value, and the calls after it on the roof's line may each be another clause.
    if (
      args.length === 1 &&
      (this.#lead === "roof" || this.#roofCallEnd === at) &&
      this.toks[at - 1]?.line === nameTok.line &&
      Object.hasOwn(ROOF_CLAUSE_EXAMPLES, nameTok.value)
    ) {
      const value = this.src.slice(from, to).trim();
      // A value on two lines, or one that opens a parenthesis itself, would not read as the clause.
      recordRoofClause(node, `${nameTok.value} ${/^\(|[\n\r]/.test(value) ? "<value>" : value}`);
      this.#roofCallEnd = this.#pos;
    }
    return node;
  }

  /** Where the last call given a roof clause ended, so that the next on its line is asked too. */
  #roofCallEnd = -1;

  /** `NAME = <expr>` — reassign an existing binding. */
  #parseAssign(): AssignNode {
    const nameTok = this.#eatIdent();
    this.#eat("equals");
    const value = parseExprPratt(this.#ctx);
    return { kind: "assign", id: "", name: nameTok.value, value, line: nameTok.line };
  }

  /**
   * The fixed statement words {@link parseOneBodyStatement} dispatches on (AF4), one handler each,
   * read by the dispatch and by {@link statementWords} alike. A word whose `opens` is false in a
   * scope is read there only to be refused (`E_ACC_PLACEMENT`, `E_LEVEL_NEST`, `E_STRIP_NEST`),
   * so a parse error's `expected` leaves it out. A fixed word wins over a
   * registry element of the same name.
   */
  readonly #bodyForms: ReadonlyMap<string, BodyForm> = new Map<string, BodyForm>([
    ["accTitle", { opens: false, read: (t) => this.#refuseAcc(t) }],
    ["accDescr", { opens: false, read: (t) => this.#refuseAcc(t) }],
    // `level` partitions the WHOLE plan into storeys, so it is a plan-level block only.
    // Reaching here means one appeared inside another level, a control-flow body, a strip,
    // or a component: consume it for clean recovery and report E_LEVEL_NEST.
    [
      "level",
      {
        opens: false,
        read: (t, components) => {
          this.#parseLevel(components);
          const msg = `"level" is only allowed at plan level, not inside a block, component, or another level`;
          return this.#refused(t, msg, { code: "E_LEVEL_NEST" });
        },
      },
    ],
    // `strip` is a plan-level block only. Inside a component/control-flow block (or
    // another strip, or a `level`, whose plan has no place for one), consume it for clean recovery and
    // report E_STRIP_NEST.
    [
      "strip",
      {
        opens: false,
        read: (t) => {
          this.#parseStrip();
          return this.#refused(t, STRIP_PLACE, { code: "E_STRIP_NEST" });
        },
      },
    ],
    // `zone` is legal wherever a statement is — plan level, inside a `level` block, inside
    // a control-flow body or a component — because it is a pure metadata wrapper with no
    // geometric semantics. Handled here (not in `parsePlan`'s switch) so all of those
    // positions get it from one place. `place` rides the same seam.
    ["zone", { opens: true, read: (_t, c, self) => this.#parseZone(c, self) }],
    ["place", { opens: true, read: () => this.#parsePlace() }],
    ["for", { opens: true, read: (_t, c, self) => this.#parseFor(c, self) }],
    ["if", { opens: true, read: (_t, c, self) => this.#parseIf(c, self) }],
    ["while", { opens: true, read: (_t, c, self) => this.#parseWhile(c, self) }],
    ["set", { opens: true, read: () => this.#parseSet() }],
    [
      "keep",
      {
        opens: true,
        read: (t, _c, self) => {
          const keep = this.#parseKeep();
          if (self === undefined || keep.kind !== "keep") return keep;
          // Every other form is checked once in each instance, in its own frame (PS4.8).
          if (mayStandInComponent(keep)) return keep;
          return this.#refused(t, COMPONENT_KEEP_REFUSED, { code: "E_KEEP_PLACEMENT" }, [
            "move the keep to the plan's root",
          ]);
        },
      },
    ],
    ["let", { opens: true, read: () => this.#parseLet() }],
  ]);

  /** Report the error `code` over the source read since `t`. */
  #wrong(t: Token, message: string, { code }: { code: string }, hints?: string[]): void {
    this.#report({ severity: "error", code, message, span: this.#spanFrom(t.start), ...(hints ? { hints } : {}) });
  }

  /** Report the consumed statement and keep its place in the body for recovery. */
  #refused(t: Token, message: string, { code } = { code: "E_PARSE" }, hints?: string[]): Statement {
    this.#report({ severity: "error", message, code, span: this.#spanFrom(t.start), ...(hints ? { hints } : {}) });
    return { kind: "error", id: "", line: t.line, message };
  }

  /** `accTitle`/`accDescr` are plan-level only. Reaching a body means one appeared inside a
   *  component or control-flow block: consume it (with its string arg, if present) and report a
   *  catalogued error so recovery is clean and the message is specific rather than a generic
   *  "unknown statement". */
  #refuseAcc(t: Token): Statement {
    this.#next();
    if (this.#isType("string")) this.#next();
    const msg = `"${t.value}" is only allowed at plan level, not inside a block or component`;
    return this.#refused(t, msg, { code: "E_ACC_PLACEMENT" });
  }

  /**
   * An element read where it does not begin a statement ({@link elementOpens}), consumed and refused.
   *
   * A `roof` belongs to a BUILDING, not to a reusable part of one. Its `overhang` sugar
   * asks "which closed exterior ring does this plan have?", and a component is authored
   * in its own local frame with no answer to that — two `place`d copies would each
   * derive their own outline and the plan would draw two roofs. `selfName` is set only
   * inside a `component` body (control-flow and `zone` bodies inherit it, which is
   * right: a `roof` in a loop inside a component is still inside the component), so it
   * is the precise test. Consumed for clean recovery, exactly as `E_ACC_PLACEMENT` does.
   *
   * A plan-level element inside a `level`, `zone`, `component` or block: consumed, then refused, as
   * `roof` is. The gate already read the statement as this element, so a malformed one is refused
   * for where it stands too (its shape is moot there), consumed to where the next statement starts.
   */
  #refuseElement(def: ElementDef, t: Token): Statement {
    if (def.planLevelOnly === undefined) {
      this.#parseElement(def, t);
      // A roof window sits in a roof's declared plane, and a roof is refused here, so it is too (RM9.146).
      const msg =
        def.keyword === "roof_window"
          ? `"roof_window" is only allowed at plan level (or inside a \`level\` block), not inside a component — ` +
            "it sits in a roof's declared plane, and a component has no roof"
          : `"roof" is only allowed at plan level (or inside a \`level\` block), not inside a component — ` +
            `an overhang is offset from the BUILDING's wall ring, which a component does not have`;
      return this.#refused(t, msg, { code: "E_ROOF_PLACEMENT" });
    }
    try {
      this.#parseElement(def, t);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
      this.#synchronize(t.start);
    }
    const msg =
      `"${def.keyword}" is a plan-level statement: write it outside any \`level\`, \`zone\`, ` +
      `\`component\` or block, once for the whole plan`;
    return this.#refused(t, msg, def.planLevelOnly);
  }

  /** Read one element. A plugin's parser that throws, or returns what is not a statement (one
   *  without a `kind`, or one that cannot take its span), or reads no token, is an error at the
   *  statement, for every caller of the parse: the loops over a body end only as tokens are read. A
   *  fault of the built-in parsers is still thrown. */
  #parseElement(def: ElementDef, t: Token): ReturnType<ElementDef["parse"]> {
    const plugin = def.parse !== BUILTIN_REGISTRY.byKeyword.get(t.value)?.parse;
    try {
      const node = def.parse(this.#ctx);
      if (plugin) {
        node.span = this.#spanFrom(t.start);
        if (!node.kind || this.#peek() === t) throw node;
        pluginStatements.add(node);
      }
      if (this.#lastIdSpan && (node as { id?: string }).id) recordIdSpan(node, this.#lastIdSpan);
      return node;
    } catch (e) {
      if (!plugin || e instanceof ParseError) throw e;
      this.#fail("Invalid plugin statement", t);
    }
  }

  /** An `expect` prefix starts here, not a call of or an assignment to a binding of that name. */
  #atExpectation(): boolean {
    const t = this.#peek();
    return t.type === "ident" && t.value === "expect" && !this.#isTrailer(this.#peek(1));
  }

  /** The next element's prefixes. A repeated code, or a prefix past the limit, is reported and left
   * out, and the element is still read. */
  #parseExpectations(): Expectation[] {
    const kept: Expectation[] = [];
    while (this.#atExpectation() && kept.length < MAX_EXPECTATIONS) this.#parseExpectation(kept);
    if (this.#atExpectation()) {
      this.#report({
        severity: "error",
        message: "An element takes at most four `expect` prefixes",
        code: "E_PARSE",
        span: tokenSpan(this.#peek()),
        hints: ["Keep four and delete the rest. A warning with no `expect` still fails strict validation."],
      });
      // Every prefix past the fourth goes, well formed or not, so one mistake is one error.
      while (this.#atExpectation())
        do this.#next();
        while (
          !this.#isStatementKeyword(this.#peek()) &&
          this.#peek().type !== "rcurly" &&
          this.#peek().type !== "eof"
        );
    }
    const target = this.#peek();
    const def = target.type === "ident" && this.registry.byKeyword.get(target.value);
    for (const { code } of kept)
      if (!def || !expectationTargets(code)!.includes(def.kind) || (def.contextual && !def.contextual(this.#ctx)))
        this.#fail(`Expected a valid target for ${code}`, target, { hint: expectationTargetHint(code) });
    return kept;
  }

  #parseExpectation(kept: Expectation[]): void {
    const start = this.#next().start;
    const code = this.#eatIdent();
    if (!expectationTargets(code.value)) {
      const name = `"${echoName(code.value)}"`;
      if (NON_ELEMENT_CODES.has(code.value)) {
        const scope = code.value === "W_NO_ENTRANCE" ? "the whole plan or storey" : "a feature of the plan or sheet";
        this.#fail(`${name} concerns ${scope} and does not target a single element`, code);
      }
      if (INELIGIBLE_WARNINGS.has(code.value) || code.value.startsWith("E_"))
        this.#fail(
          `Cannot expect ${name}. Only element lint warnings outside the correctness category are allowed`,
          code,
        );
      this.#fail(`Unknown warning code ${name}`, code, { near: EXPECTABLE_CODES });
    }
    this.#eatKeyword("reason");
    const reason = this.#eat("string");
    if (!reason.value.trim()) this.#fail("An expected warning needs a non-blank reason", reason);
    if (kept.some((p) => p.code === code.value))
      this.#report({
        severity: "error",
        message: `${code.value} is already expected on this element`,
        code: "E_PARSE",
        span: tokenSpan(code),
        hints: ["Delete this prefix, or name the element's other warning. Each code is written once per element."],
      });
    else kept.push({ code: code.value, reason: reason.value, span: this.#spanFrom(start) });
  }

  /**
   * Parse one body statement: an element, `let`, instance, `for`/`if`/`while`,
   * or assignment. Shared by the plan body, component bodies, and control-flow
   * blocks. `selfName` permits a component body to call itself recursively.
   */
  #parseOneBodyStatement(components: Map<string, ComponentDef>, selfName?: string): Statement {
    // Never carry a pending prefix across recovery.
    const prefixes = this.#atExpectation() ? this.#parseExpectations() : undefined;
    const t = this.#peek();
    const node = this.#readBodyStatement(t, components, selfName);
    if (prefixes && node.kind !== "error") {
      node.expectation = prefixes[0];
      if (prefixes.length > 1) node.moreExpectations = prefixes.slice(1);
    }
    node.span = this.#spanFrom(t.start);
    return node;
  }

  /** Every return, including a placement refusal, gets its consumed range from the caller. */
  #readBodyStatement(t: Token, components: Map<string, ComponentDef>, selfName?: string): Statement {
    const scope: BodyScope = { block: this.#blockDepth > 0, component: selfName !== undefined };
    if (t.type !== "ident")
      this.#fail(`Expected a statement but found ${describe(t)}`, t, { expected: this.#statementExpected(scope) });
    // `sheet text` words the whole sheet, so it is plan-level only. Reaching here means one appeared
    // inside a `level`, a component or a control-flow block: consumed to its `}` without reading its
    // entries, because a key such as `legend` would otherwise read as a statement of its own.
    if (this.#atSheetText()) {
      while (!this.#isType("rcurly") && !this.#isType("eof")) this.#next();
      if (this.#isType("rcurly")) this.#next();
      const msg = "`sheet text` is a plan-level statement: write it once, outside any `level`, `component` or block";
      return this.#refused(t, msg);
    }
    // `show route <kind>` switches the whole sheet's drawing (RM9.79), so it is plan-level only, as
    // `sheet text` is: inside a `level`, a component or a block it is read and refused.
    if (this.#atShowRoute()) {
      this.#next();
      this.#next();
      const kind = this.#peek();
      // A real kind may wrap. Keep a misspelling on the same line in this refusal too,
      // without consuming a following statement when the kind is missing.
      if (
        kind.type === "ident" &&
        !this.#isTrailer(this.#peek(1)) &&
        ((ROUTE_KINDS as readonly string[]).includes(kind.value) ||
          (kind.line === t.line && !this.#isStatementKeyword(kind) && !this.#elementAt(kind.value)))
      ) {
        this.#next();
      }
      const msg = "`show route` is a plan-level statement: write it outside any `level`, `component` or block";
      return this.#refused(t, msg);
    }
    // `datum level <n>` names a storey of the whole building (BW11), so it is plan-level only, as
    // `sheet text` is: inside a `level`, a component or a block it is read and refused.
    if (this.#atDatum()) {
      this.#datumLevelNumber();
      const msg = "`datum level` is a plan-level statement: write it once, beside the `level` blocks, not inside one";
      return this.#refused(t, msg);
    }
    // A fixed word (`for`, `zone`, `keep`, and the plan-level ones a block refuses): its handler
    // reads it, or refuses it where it stands (AF4, {@link bodyForms}).
    const form = this.#bodyForms.get(t.value);
    if (form) return form.read(t, components, selfName);
    const def = this.#elementAt(t.value);
    if (def && !elementOpens(def, scope)) return this.#refuseElement(def, t);
    if (def) {
      this.#lastIdSpan = undefined;
      const outerRefs = takeRefSpans();
      const node = this.#parseElement(def, t);
      commitRefSpans(node, outerRefs, this.src);
      return node;
    }
    // An ident immediately followed by "=" is an assignment.
    if (this.#peek(1).type === "equals") return this.#parseAssign();
    // Any ident followed by "(" is a component call. The component may be
    // defined later, recursively (`selfName`), or brought in by an `import`
    // (added at link time, after parse) — so an unknown name is validated at
    // expand (E_UNKNOWN_COMPONENT), not here. `components`/`selfName` retained
    // for clarity of intent.
    if (this.#peek(1).type === "lparen") return this.#parseInstance();
    const stray = STRAY_CLAUSE_HINTS.get(t.value) ?? this.#ownLineHint(t);
    // After a `uses` list on its line, a use is what the room would still have read (AF2, AF4).
    const expected = [...this.#statementExpected(scope), ...(this.#afterUses(t, true) ? USE_KINDS : [])];
    this.#fail(`Unknown statement "${t.value}"`, t, {
      near: stray === undefined ? this.#wordsAt(t, scope) : undefined,
      statement: true,
      hint: stray,
      expected,
    });
  }

  /** The hint for a clause word of the statement above that started a line ({@link OWN_LINE_CLAUSES}). */
  #ownLineHint({ line, value }: Token): string | undefined {
    const lead = this.#lead;
    if (!Object.hasOwn(OWN_LINE_CLAUSES, lead) || !Object.hasOwn(OWN_LINE_CLAUSES[lead]!, value)) return undefined;
    const closed = this.#peek(-1).type === "rcurly";
    if (!closed && this.#peek(-1).line === line) return undefined;
    const words: string[] = [];
    for (let i = this.#leadAt + 1; i < this.#pos; i++)
      if (this.toks[i]!.type === "ident") words.push(this.toks[i]!.value);
    if (!OWN_LINE_CLAUSES[lead]![value]!(words)) return undefined;
    const whose = `\`${value}\` belongs to the \`${lead}\` above it`;
    // After a block nothing of the statement can follow: a stair's `rail` goes before its `{`.
    if (closed) return lead === "stair" ? `${whose}: write it before the \`{\`, on the same line` : undefined;
    return `${whose} and is read only on the line of the word before it: join the two lines`;
  }

  /** Parse a `{ … }` block of body statements (with per-statement recovery). */
  #parseBlockBody(components: Map<string, ComponentDef>, selfName?: string): Statement[] {
    if (this.#blockDepth >= MAX_NEST_DEPTH && this.#isType("lcurly")) return this.#skipTooDeepBlock();
    this.#blockDepth++;
    try {
      return this.#parseBlockBodyInner(components, selfName);
    } finally {
      this.#blockDepth--;
    }
  }

  /** A block nested past {@link MAX_NEST_DEPTH}: one `E_PARSE` at its `{`, then the whole
   *  balanced block is skipped by counting braces — iteratively, so the cost is linear and
   *  the parser recurses no further however deep the source goes. */
  #skipTooDeepBlock(): Statement[] {
    const open = this.#next();
    this.#refused(open, `Blocks are nested too deeply (limit ${MAX_NEST_DEPTH}); this block was not read`);
    let depth = 1;
    while (depth > 0 && !this.#isType("eof")) {
      const t = this.#next();
      if (t.type === "lcurly") depth++;
      else if (t.type === "rcurly") depth--;
    }
    if (depth > 0) this.#missingClose();
    return [];
  }

  #recover(e: unknown, t: Token): Statement {
    if (!(e instanceof ParseError)) throw e;
    this.#report(e.diagnostic);
    this.#synchronize(t.start);
    const lost: Statement = {
      kind: "error",
      id: "",
      line: t.line,
      message: e.message,
      span: this.#spanFrom(t.start),
    };
    if (PLAN_WIDE.has(t.value) || t.value === "let" || t.value === "keep") drawsNothing.add(lost);
    return lost;
  }

  #parseBlockBodyInner(components: Map<string, ComponentDef>, selfName?: string): Statement[] {
    const open = this.#eat("lcurly");
    this.#lead = "";
    const body: Statement[] = [];
    while (!this.#isType("rcurly") && !this.#isType("eof")) {
      const stmtTok = this.#peek();
      const at = this.#pos;
      try {
        body.push(this.#parseOneBodyStatement(components, selfName));
      } catch (e) {
        body.push(this.#recover(e, stmtTok));
      } finally {
        this.#lead = stmtTok.value;
        this.#leadAt = at;
      }
    }
    BLOCK_SPANS.set(body, { start: open.end, end: this.#peek().start });
    // A block still open at end of input keeps what it parsed: the missing `}` is
    // reported (once, however many blocks owe one), and the statement holding this block
    // survives instead of turning the whole construct into one error node.
    if (this.#isType("eof")) {
      this.#missingClose();
      return body;
    }
    this.#eat("rcurly");
    return body;
  }

  /** `for NAME in <expr> { body }`. */
  #parseFor(components: Map<string, ComponentDef>, selfName?: string): ForNode {
    const kw = this.#eatKeyword("for");
    const varName = this.#declName(this.#eatIdent(), "local");
    this.#eatKeyword("in");
    const iter = parseExprPratt(this.#ctx);
    const body = this.#parseBlockBody(components, selfName);
    return { kind: "for", id: "", varName, iter, body, line: kw.line };
  }

  /** `if <expr> { then } [else { else }]`. */
  #parseIf(components: Map<string, ComponentDef>, selfName?: string): IfNode {
    const kw = this.#eatKeyword("if");
    const cond = parseExprPratt(this.#ctx);
    const then = this.#parseBlockBody(components, selfName);
    let els: Statement[] | undefined;
    if (this.#isKeyword("else")) {
      this.#next();
      els = this.#parseBlockBody(components, selfName);
    }
    return { kind: "if", id: "", cond, then, else: els, line: kw.line };
  }

  /**
   * `import "<spec>" : a, b as c` | `import "<spec>" : *` — bring a module's
   * components into this plan. Header-level (link-time), so it never interleaves
   * with draw order. Resolution + reading happen later via the World.
   */
  #parseImport(): ImportNode {
    const kw = this.#eatKeyword("import");
    const spec = this.#eatString();
    // `import "wing.arch" as wing` (no `:`) — WHOLE-FILE instantiation: the module's own
    // top-level drawable statements become one implicit zero-parameter component. It is
    // spelled without the item list precisely because there is no item to name: the file
    // itself is the component.
    if (this.#isKeyword("as")) {
      this.#next();
      const aliasTok = this.#eatIdent();
      return {
        kind: "import",
        spec,
        items: [],
        star: false,
        wholeAs: this.#declName(aliasTok, "alias"),
        line: kw.line,
      };
    }
    this.#eat("colon");
    const items: ImportItem[] = [];
    let star = false;
    if (this.#isType("star")) {
      this.#next();
      star = true;
    } else {
      for (;;) {
        const name = this.#eatIdent().value;
        let alias: string | undefined;
        if (this.#isKeyword("as")) {
          this.#next();
          alias = this.#declName(this.#eatIdent(), "alias");
        }
        items.push({ name, alias });
        if (this.#isType("comma")) {
          this.#next();
          continue;
        }
        break;
      }
    }
    return { kind: "import", spec, items, star, line: kw.line };
  }

  /** `set <kind>(key: value, …)` — scoped default overrides for an element kind. */
  #parseSet(): SetNode {
    const kw = this.#eatKeyword("set");
    const targetTok = this.#eatIdent();
    const def = this.registry.byKeyword.get(targetTok.value);
    if (!def)
      this.#fail(`Unknown element kind "${targetTok.value}" in "set" rule`, targetTok, {
        near: [...this.registry.byKeyword.keys()],
      });
    this.#eat("lparen");
    const over: SetOverride[] = [];
    while (!this.#isType("rparen") && !this.#isType("eof")) {
      const keyTok = this.#eatIdent();
      const key = keyTok.value;
      const refused = def.setRefuses?.[key];
      if (refused) this.#fail(refused, keyTok);
      this.#eat("colon");
      const valueTok = this.#peek();
      const value = this.#parseSetValue();
      over.push({ key, value });
      this.#warnSetWord(targetTok.value, keyTok, valueTok, value, def);
      if (this.#isType("comma")) this.#next();
      else break;
    }
    this.#eat("rparen");
    // `target` is keyed as a string at runtime (scope.sets / effectiveSet), so a
    // plugin's custom kind works here even though the field type is ElementKind.
    return { kind: "set", id: "", target: def.kind as SetNode["target"], over, line: kw.line };
  }

  /** Parse a string literal as a (possibly interpolated) template expression. */
  #parseStringExpr(): Expr {
    const t = this.#peek();
    if (t.type !== "string")
      this.#fail(`Expected a string but found ${describe(t)}`, t, { expected: [TOKEN_TEXT.string] });
    return parseExprPratt(this.#ctx);
  }

  /** A `set` value: a bare keyword (enum like `out`/`left`) is a string;
   *  anything else is a normal expression. */
  #parseSetValue(): Expr {
    const t = this.#peek();
    if (t.type === "ident" && (this.#peek(1).type === "comma" || this.#peek(1).type === "rparen")) {
      this.#next();
      return { t: "str", parts: [t.value] };
    }
    return parseExprPratt(this.#ctx);
  }

  /**
   * `W_SET_VALUE_WORD` (plan-soundness PS0.16, RM9.555): a key no element of the kind reads, or a
   * value written out (a bare word, a string, a number) that its key does not read
   * (`set door(swing: inward)`; a bare word is ruled a warning in 1.x, an error at 2.0: RM-D6).
   * Either does nothing. What a kind reads comes from its own `ElementDef.setWords`, never a list
   * kept here. A plugin kind may read any key as a value from `ctx.defaults`, so only a bare word is
   * judged there, and only where it declares its words. A value worked out at expansion is not judged.
   */
  #warnSetWord(kind: string, keyTok: Token, tok: Token, value: Expr, def: ElementDef): void {
    const key = keyTok.value;
    const plugin = pluginDefOf(this.registry, def.kind);
    if (!def.setWords || (plugin && (tok.type !== "ident" || this.#peek(-1) !== tok))) return;
    const words = Object.hasOwn(def.setWords, key) ? def.setWords[key] : undefined;
    const word = literalOf(value);
    if (words && (word === undefined || words.includes(`${word}`))) return;
    // The word in another case (`hinge: Left`): name the one the key reads.
    const folded = words?.find((w) => w === `${word}`.toLowerCase());
    const at = words || plugin ? tok : keyTok;
    const read = BUILTIN_REGISTRY.order.flatMap((d) =>
      Object.entries(d.setWords ?? {}).map(([name, ws]) => `\`set ${d.keyword}(${name}: ${ws.join("|")})\``),
    );
    this.#report({
      severity: "warning",
      code: "W_SET_VALUE_WORD",
      message: `\`set ${kind}\` does not read \`${at === tok ? `${key}: ${word}` : key}\`, so it does nothing`,
      span: tokenSpan(at),
      hints: [
        ...(folded ? [`Write \`set ${kind}(${key}: ${folded})\`: words match exactly.`] : []),
        `Built-in elements read only ${read.join(" and ")}; write any other value on each element.`,
      ],
    });
  }

  /** `while <expr> { body }`. */
  #parseWhile(components: Map<string, ComponentDef>, selfName?: string): WhileNode {
    const kw = this.#eatKeyword("while");
    const cond = parseExprPratt(this.#ctx);
    const body = this.#parseBlockBody(components, selfName);
    return { kind: "while", id: "", cond, body, line: kw.line };
  }

  /** `component NAME(p1, p2, …) { <statements> }`. */
  #parseComponent(components: Map<string, ComponentDef>): ComponentDef {
    const kw = this.#eatKeyword("component");
    const name = this.#declName(this.#eatIdent(), "component");
    const params = this.#parseParams();
    const body = this.#parseBlockBody(components, name);
    return { name, params, body, line: kw.line };
  }

  /**
   * `strip <dir> at (x,y) gap G (height|width) H { room … }` — a row/column of
   * rooms. `dir` is the fill axis; the cross keyword is `height` for a horizontal
   * strip, `width` for a vertical one. Children must be `room`s; each gives a
   * main-axis extent (and may override the shared cross with `size <main>x<cross>`).
   */
  #stripHeader(): StripNode {
    const kw = this.#eatKeyword("strip");
    const dirTok = this.#eatIdent();
    const dir = dirTok.value as StripDir;
    if (!(STRIP_DIRS as readonly string[]).includes(dir)) {
      this.#fail(`Expected a strip direction (${STRIP_DIRS.join("|")}) but found "${dirTok.value}"`, dirTok, {
        near: STRIP_DIRS,
      });
    }
    this.#eatKeyword("at");
    const at = this.#parsePoint();
    this.#eatKeyword("gap");
    const gap = parseExprPratt(this.#ctx);
    const horiz = dir === "right" || dir === "left";
    const crossKw = horiz ? "height" : "width";
    let cross: StripNode["cross"];
    if (this.#isKeyword(crossKw)) {
      this.#next();
      cross = parseExprPratt(this.#ctx);
    }
    return { kind: "strip", id: "", dir, at, gap, ...(cross ? { cross } : {}), rooms: [], line: kw.line };
  }

  #parseStrip(): StripNode {
    const strip = this.#stripHeader();
    this.#eat("lcurly");
    // Retain only the first tokens of rejected strips. Report each at its close,
    // innermost first, just as for a single nested strip.
    const nested: Token[] = [];
    for (;;) {
      if (this.#isType("rcurly") || this.#isType("eof")) {
        this.#eat("rcurly");
        const first = nested.pop();
        if (!first) return strip;
        this.#refused(first, STRIP_PLACE, { code: "E_STRIP_NEST" });
        continue;
      }
      if (this.#isKeyword("strip")) {
        const first = this.#peek();
        this.#stripHeader();
        if (nested.length + 1 >= MAX_NEST_DEPTH && this.#isType("lcurly")) this.#skipTooDeepBlock();
        else {
          this.#eat("lcurly");
          nested.push(first);
        }
        continue;
      }
      // A refusal, not a grammar alternative. isKeyword would add it to E_PARSE.expected.
      if (this.#peek().type === "ident" && this.#peek().value === "expect")
        refuseClauseExpectation(
          this.#ctx,
          'A room inside a strip cannot take an "expect" prefix. Write it as a standalone room.',
        );
      const room = this.#parseStripRoom();
      if (!nested.length) strip.rooms.push(room);
    }
  }

  /** One `room [id=] size <main>[x<cross>] [label "…"] [uses …] [floor …]` inside a strip; the
   *  clauses come in any order, each once (`src/clause-order.ts`). The child is built after, in
   *  the order the grammar used to require, so a room written in that order keeps its tree. */
  #parseStripRoom(): StripRoomChild {
    const kw = this.#eatKeyword("room");
    const start = kw.start;
    this.#lastIdSpan = undefined;
    const id = this.#parseIdOpt();
    const idSpan = this.#lastIdSpan;
    let main: StripRoomChild["main"] | undefined;
    let cross: StripRoomChild["cross"];
    const tail: Pick<StripRoomChild, "label" | "uses"> = {};
    const floor: Pick<StripRoomChild, "floor" | "floorOffset" | "floorOffsetSpan"> = {};
    // Inside a strip only a `room` (or a refused nested `strip`) may follow, so no clause word
    // here can begin the next item: every clause reads in any position.
    const inStrip = (c: TailClause): TailClause => ({ ...c, startsStatement: () => false });
    const clauses: TailClause[] = [
      {
        word: "size",
        rank: 0,
        required: true,
        read: (keep) => {
          this.#next();
          // `<main>` (cross inherited from the strip) or `<main>x<cross>` / `<main> x <cross>`.
          let m: StripRoomChild["main"];
          let c: StripRoomChild["cross"];
          if (this.#isType("dimension")) {
            [m, c] = dimensionSides(this.#eat("dimension"));
          } else {
            m = parseExprPratt(this.#ctx);
            if (this.#isKeyword("x")) {
              this.#next();
              c = parseExprPratt(this.#ctx);
            }
          }
          if (!keep) return;
          main = m;
          cross = c;
        },
      },
      {
        word: "label",
        rank: 1,
        read: (keep) => {
          this.#next();
          const v = this.#parseStringExpr();
          if (keep) tail.label = v;
        },
      },
      usesClause(this.#ctx, tail),
      floorClause(this.#ctx, 3, floor),
      floorOffsetClause(this.#ctx, 3, floor),
    ];
    readClauses(this.#ctx, "room", clauses.map(inStrip));
    // The one clause a strip room cannot leave out; a `size` still at the cursor begins a statement.
    if (main === undefined) missingClause(this.#ctx, { what: "room", id, start }, "size", "size <main>[x<cross>]");
    const child: StripRoomChild = { id, main, ...(cross ? { cross } : {}), line: kw.line };
    if (tail.label !== undefined) child.label = tail.label;
    if (tail.uses !== undefined) child.uses = tail.uses;
    if (floor.floor !== undefined) child.floor = floor.floor;
    if (floor.floorOffset !== undefined) {
      child.floorOffset = floor.floorOffset;
      child.floorOffsetSpan = floor.floorOffsetSpan;
    }
    child.span = this.#spanFrom(start);
    if (idSpan && id) recordIdSpan(child, idSpan);
    return child;
  }
}

/** The largest `|datum|` a site writes (BW15.1): 10 km, every land elevation, within `MODEL_RANGE_MM`. */
const SITE_DATUM_MAX_MM = 10_000_000;
/** The longest vertical datum name a site writes (BW15.1), in code points. */
const SITE_DATUM_NAME_MAX = 64;

/**
 * The two sides of a glued size (`4000x3000`, `4mx3m`, `12ft6x10ft`) as number literals. A side
 * written with a unit says so (`unit`), as the same literal written apart does (`4m x 3m`): the
 * dimension check reads it as a proven length (AF10 step 2).
 */
function dimensionSides(d: Token): [Expr & { t: "num" }, Expr & { t: "num" }] {
  const x = d.value.indexOf("x");
  return [numberAtom(d.num!, d.value.slice(0, x)), numberAtom(d.num2!, d.value.slice(x + 1))];
}

/**
 * How many decimals of a millimetre a number literal writes (BW15.1's `site datum`), read off its
 * source text so no float rounding decides it: `680960.125` has 3, `680.96m` has 0 (the `m` shifts
 * three places), `1.5000` has 1 (trailing zeros say nothing). A literal of another shape (an
 * imperial one, folded to whole mm by the lexer) counts 0 when its value is whole and 4 otherwise.
 */
function mmDecimals(raw: string, value: number): number {
  const m = /^\d*(?:\.(\d+))?(mm|cm|m)?$/.exec(raw);
  if (m === null) return Number.isInteger(value) ? 0 : 4;
  const digits = m[1] ?? "";
  let frac = digits.length;
  while (frac > 0 && digits[frac - 1] === "0") frac--;
  const shift = m[2] === "m" ? 3 : m[2] === "cm" ? 1 : 0;
  return Math.max(0, frac - shift);
}

/** Every word of the language, built on the first misspelling a parse reports (AF2). */
let LANGUAGE_WORDS: Set<string> | undefined;

/**
 * Line `a`'s indentation relative to line `b`'s, compared as whitespace STRINGS (Python's
 * rule): `0` same, `-1` left of (a proper prefix), `1` right of (extends it), `undefined`
 * when neither is a prefix of the other — a tab against spaces has no column order.
 */
function compareIndent(a: string, b: string): -1 | 0 | 1 | undefined {
  if (a === b) return 0;
  if (b.startsWith(a)) return -1;
  if (a.startsWith(b)) return 1;
  return undefined;
}

/** A `keep` grade word (`KEEP_GRADES`). */
function isKeepGrade(v: string): boolean {
  return (KEEP_GRADES as readonly string[]).includes(v);
}
