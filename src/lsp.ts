/**
 * Pure language-services core for the ArchLang LSP (T5.3).
 *
 * Every function takes `(source, offset, registry?)` and returns plain data —
 * no `vscode-languageserver` types — so it is zero-dependency, isomorphic, and
 * unit-testable. The VS Code server (`editors/vscode/src/server.ts`) is a thin
 * adapter that converts byte offsets ↔ LSP ranges and these results ↔ LSP types.
 *
 * It is built on `parse()` + `lex()` (both memoized), the AST cursor
 * ({@link import("./cursor.js")}), the registry's parameter schemas (`src/element-docs.ts`), and a
 * lexical-scope walk that mirrors `ir.ts`. Hover, completion, go-to-definition,
 * rename, and signature help are all derived from the same symbol model. A room's or a wall's id
 * is the exception (RM9.53): its definition and rename come from the resolver's reference index
 * (`src/lsp-ids.ts`), so those two requests resolve the plan when the word could be an id.
 */

import type { PlanNode, Statement } from "./ast.js";
import type { FixEdit, Span } from "./diagnostics.js";
import { type Expr, exprSpan } from "./expr.js";
import type { ParamDoc, Registry } from "./registry.js";
import { BUILTIN_REGISTRY } from "./element-docs.js";
import { pluginDefOf } from "./registry.js";
import { lex, type Token } from "./lexer.js";
import { parse } from "./parser.js";
import { eachExpr, eachStatement, exprChildren, statementBodies, statementExprs, statementReads } from "./cursor.js";
import { resolvePlan } from "./analyze.js";
import { diagnosticToJson, type DiagnosticJson } from "./diagnostic-json.js";
import { rankFixes } from "./fix-apply.js";
import { canonicalFixture, FIXTURE_CATEGORIES, hasFixtureGlyph } from "./elements/fixtures-glyphs.js";
import { defaultFootprint, fixtureSpec } from "./fixtures-catalog.js";
// `rerollInRange`, not the public `reroll`: it filters candidate runs to those
// touching the request's range BEFORE proving any of them — see its own doc
// comment in reroll.ts. `refactorActions` is called on selection changes, so
// proving a candidate the request doesn't even overlap would be wasted work
// on a large plan (library.arch, museum.arch).
import { rerollInRange, type RerollOptions } from "./reroll.js";
import { SCHEDULE_MODIFIERS, TITLE_FIELDS } from "./grammar/tokens.js";
import { idDefinition, renameId, type RenameOutcome } from "./lsp-ids.js";
import { idSpanOf } from "./id-spans.js";

// ---- keyword catalog (one place; T5.4 will source this from grammar/tokens) ----

const SETTING_KW: Record<string, string> = {
  units: "Drawing units (only `mm`).",
  grid: "Snap module in mm; 0 disables snapping.",
  scale: "Drawing scale, e.g. `scale 1:50`.",
  north: "North orientation: up | down | left | right | <degrees>.",
  title: `Title block (${TITLE_FIELDS.join(" / ")}).`,
  axes: "Positioning axes (定位轴线): `axes { x at 0, 6000  y at 0, 8000 }`. Labels ①/Ⓐ are derived from position.",
  accTitle: "Accessible title for the `--accessible` SVG `<title>` (overrides the plan name).",
  accDescr: "Accessible description for the `--accessible` SVG `<desc>` (overrides the derived caption).",
  sheet: 'The sheet\'s fixed words, by key, and its decimal mark: `sheet text { decimal "," total "SUMME" }`.',
  theme: 'Theme: a named base, `{ key: value }` overrides, or `from "#color"`.',
  style: "Per-element-kind style overrides (`style room { fill … }`).",
  let: "Bind a value or define a value-function: `let NAME = …` / `let f(a) = …`.",
  component: "Define a reusable parameterised sub-plan.",
  import: 'Import components from a module: `import "lib.arch": a, b`.',
};
const CONTROL_KW: Record<string, string> = {
  for: "Expand a body once per item: `for x in <array|range> { … }`.",
  if: "Conditionally expand a body: `if <cond> { … } else { … }`.",
  while: "Expand a body while a condition holds (bounded).",
  set: "Scoped default overrides for an element kind: `set door(swing: out)`.",
  place:
    "Instantiate a component as an addressable instance: `place wing() as west at (0,0) [rotate 90] [mirror x]`. " +
    "The body is authored in LOCAL coordinates from (0,0); ids inside become `west.<id>`.",
  else: "The alternative branch of an `if`.",
  in: "Separates the loop variable from its iterable in a `for`.",
};
const ENUM_KW = new Set(["up", "down", "left", "right", "out", "mm", "true", "false", "from", "as", "close", "id"]);

const BUILTIN_SIGS: Record<string, string> = {
  min: "min(a, b, …) → number",
  max: "max(a, b, …) → number",
  abs: "abs(x) → number",
  sqrt: "sqrt(x) → number",
  floor: "floor(x) → number",
  ceil: "ceil(x) → number",
  round: "round(x) → number",
  len: "len(array) → number",
  str: "str(x) → string",
};

// ---- public result shapes ----

export interface HoverResult {
  /** Markdown contents. */
  contents: string;
  /** The span the hover applies to (the token under the cursor). */
  span?: Span;
}
/** Every completion kind the core can emit — editors map these to their icon
 *  enums; typing that map `Record<CompletionKind, …>` (or checking coverage
 *  against this list) catches a newly added kind at build time instead of a
 *  silent icon fallback. */
export const COMPLETION_KINDS = ["keyword", "element", "variable", "function", "component", "enum"] as const;
export type CompletionKind = (typeof COMPLETION_KINDS)[number];
export interface CompletionItem {
  label: string;
  kind: CompletionKind;
  detail?: string;
  doc?: string;
}
/** A single text replacement (span → newText). Unified with — and an alias of —
 *  the core {@link FixEdit}; both names name one shape so an LSP `TextEdit` and a
 *  diagnostic `FixEdit` are interchangeable. */
export type TextEdit = FixEdit;
export interface SignatureResult {
  label: string;
  params: string[];
  activeParameter: number;
}

// ---- token helpers ----

const inTok = (t: Token, off: number): boolean => off >= t.start && off <= t.end;

function identAt(tokens: Token[], offset: number): Token | undefined {
  return tokens.find((t) => t.type === "ident" && inTok(t, offset));
}

/** First identifier token named `name` at or after `from` (a binding's name). */
function findNameSpan(tokens: Token[], from: number, name: string): Span | undefined {
  const t = tokens.find((tk) => tk.start >= from && tk.type === "ident" && tk.value === name);
  return t ? { start: t.start, end: t.end } : undefined;
}

// ---- symbol model ----

type BindKind = "let" | "fn" | "component" | "param" | "loopvar";
interface Binding {
  name: string;
  nameSpan: Span;
  kind: BindKind;
  detail: string;
  /** Block this binding is visible in; undefined = plan-wide (global). */
  scope?: Span;
}

const fnSig = (name: string, params: string[]): string => `${name}(${params.join(", ")})`;

/** Collect every binding (lets, functions, components, params, loop vars). */
function collectBindings(plan: PlanNode, tokens: Token[]): Binding[] {
  const out: Binding[] = [];
  const letDetail = (s: Extract<Statement, { kind: "let" }>): string =>
    s.value.t === "fnlit" ? `let ${fnSig(s.name, s.value.params)} = …` : `let ${s.name} = …`;

  const visit = (stmts: Statement[], scope?: Span): void => {
    for (const s of stmts) {
      if (s.kind === "let") {
        const nameSpan = findNameSpan(tokens, s.span!.start, s.name);
        if (nameSpan)
          out.push({ name: s.name, nameSpan, kind: s.value.t === "fnlit" ? "fn" : "let", detail: letDetail(s), scope });
      } else if (s.kind === "for") {
        const nameSpan = findNameSpan(tokens, s.span!.start, s.varName);
        if (nameSpan)
          out.push({ name: s.varName, nameSpan, kind: "loopvar", detail: `for ${s.varName} in …`, scope: s.span });
      }
      // Every block kind recurses through the one shared `statementBodies` (`cursor.ts`):
      // `if`'s `then`/`else` and `for`/`while`/`level`'s single body all inherit THIS
      // statement's span as their scope — except `zone`, which is NOT a scope (see
      // `expandScope`): a `let` inside one is visible after the closing brace exactly as
      // if it were not written, so its bindings are collected with no `scope` narrowing.
      const childScope = s.kind === "zone" ? undefined : s.span;
      for (const body of statementBodies(s)) visit(body, childScope);
    }
  };
  visit(plan.body, undefined);

  for (const comp of plan.components.values()) {
    const cstart = comp.span?.start ?? 0;
    const nameSpan = findNameSpan(tokens, cstart, comp.name);
    if (nameSpan)
      out.push({
        name: comp.name,
        nameSpan,
        kind: "component",
        detail: `component ${fnSig(comp.name, comp.params)}`,
        scope: undefined,
      });
    for (const p of comp.params) {
      const ps = findNameSpan(tokens, nameSpan ? nameSpan.end : cstart, p);
      if (ps)
        out.push({ name: p, nameSpan: ps, kind: "param", detail: `parameter ${p} of ${comp.name}`, scope: comp.span });
    }
    visit(comp.body, comp.span);
  }
  return out;
}

const inSpan = (s: Span | undefined, off: number): boolean => s !== undefined && off >= s.start && off <= s.end;

/** The binding a name resolves to at `offset` (innermost enclosing scope wins). */
function resolveBinding(bindings: Binding[], name: string, offset: number): Binding | undefined {
  let best: Binding | undefined;
  for (const b of bindings) {
    if (b.name !== name) continue;
    if (b.scope === undefined) {
      if (!best) best = b; // global — a fallback if no local matches
    } else if (inSpan(b.scope, offset)) {
      // Prefer the innermost (smallest) enclosing local scope.
      if (!best || best.scope === undefined || spanLen(b.scope) < spanLen(best.scope!)) best = b;
    }
  }
  // A local binding always shadows a global of the same name at this offset.
  const local = bindings.find((b) => b.name === name && b.scope !== undefined && inSpan(b.scope, offset));
  return local ?? best;
}
const spanLen = (s: Span): number => s.end - s.start;

// ---- reference occurrences (for rename / definition) ----

interface Ref {
  name: string;
  span: Span;
}

/** Every name *use* in the plan: variable refs, component calls, function calls; a plugin
 *  statement's through its declared `reads` (`exprsOf`, AF27). */
function collectRefs(plan: PlanNode, tokens: Token[], exprsOf: (s: Statement) => readonly Expr[]): Ref[] {
  const refs: Ref[] = [];
  eachExpr(
    plan,
    (e: Expr) => {
      if (e.t === "ref" && e.span) refs.push({ name: e.name, span: e.span });
      if (e.t === "call" && e.span) {
        const s = findNameSpan(tokens, e.span.start, e.callee);
        if (s) refs.push({ name: e.callee, span: s });
      }
    },
    exprsOf,
  );
  eachStatement(plan, (s) => {
    if (s.kind === "instance") {
      const sp = findNameSpan(tokens, s.span!.start, s.name);
      if (sp) refs.push({ name: s.name, span: sp });
    } else if (s.kind === "assign" && s.span) {
      // `NAME = expr` writes the binding it names, so the target is a use for rename.
      const sp = findNameSpan(tokens, s.span.start, s.name);
      if (sp) refs.push({ name: s.name, span: sp });
    }
  });
  return refs;
}

interface Analysis {
  plan: PlanNode;
  tokens: Token[];
  bindings: Binding[];
  refs: Ref[];
  /** The spans of the plugin statements whose expressions are unknown (no `reads`, a malformed
   *  one, one naming an id no statement of the plan writes, or one with a span outside its
   *  statement, which an edit must never reach): a rename whose name is written in one is
   *  refused (AF27). */
  opaque: Span[];
}

/** Whether every span in `e`, a checked plugin expression (`statementReads`), lies in `sp`,
 *  and a `ref`'s span holds its name as written in `source` (an edit replaces exactly that). */
const within = (e: Expr, sp: Span, source: string): boolean => {
  const x = exprSpan(e);
  return (
    (!x ||
      (Number.isInteger(x.start) &&
        Number.isInteger(x.end) &&
        sp.start <= x.start &&
        x.start <= x.end &&
        x.end <= sp.end &&
        (e.t !== "ref" || source.slice(x.start, x.end) === e.name))) &&
    exprChildren(e).every((c) => within(c, sp, source))
  );
};

function analyze(source: string, registry: Registry): Analysis | undefined {
  // The parse memo is keyed by registry, and `compile()` uses the core's own built-in one: passing the
  // documented copy would parse every version of the text twice.
  const { plan } = registry === BUILTIN_REGISTRY ? parse(source) : parse(source, registry);
  if (!plan) return undefined;
  const tokens = lex(source).tokens;
  const ids = new Set<unknown>();
  eachStatement(plan, (s) => ids.add((s as { id?: unknown }).id));
  // A plugin statement's expressions are read through its `reads` (`pluginDefOf`), and none of
  // an opaque one's are: its span is refused instead (`rename`).
  const plugged = new Map<Statement, readonly Expr[]>();
  const opaque: Span[] = [];
  eachStatement(plan, (s) => {
    const p = pluginDefOf(registry, s.kind);
    if (!p) return;
    const r = statementReads(s, p);
    const sp = s.span;
    const ok = r && sp && !r.ids.some((id) => !ids.has(id)) && r.exprs.every((e) => within(e, sp, source));
    plugged.set(s, ok ? r.exprs : []);
    if (!ok && sp) opaque.push(sp);
  });
  const exprsOf = (s: Statement): readonly Expr[] => plugged.get(s) ?? statementExprs(s);
  return { plan, tokens, bindings: collectBindings(plan, tokens), refs: collectRefs(plan, tokens, exprsOf), opaque };
}

// ---- element signature synthesis (from the param schema) ----

function elementSignature(keyword: string, params: readonly ParamDoc[] | undefined): string {
  if (!params) return keyword;
  const parts = params.map((p) => {
    const core = p.type === "point" ? `${p.name} (x, y)` : p.type === "WxH" ? `${p.name} WxH` : `${p.name} <${p.type}>`;
    return p.optional ? `[${core}]` : core;
  });
  return `${keyword} ${parts.join(" ")}`;
}

// ---- features ----

/** Hover info for the token at `offset`, or null. */
export function hover(source: string, offset: number, registry: Registry = BUILTIN_REGISTRY): HoverResult | null {
  const a = analyze(source, registry);
  if (!a) return null;
  const tok = identAt(a.tokens, offset);
  if (!tok) return null;
  const span = { start: tok.start, end: tok.end };
  const word = tok.value;

  const def = registry.byKeyword.get(word);
  if (def) {
    const lines = [`\`\`\`arch\n${elementSignature(def.keyword, def.params)}\n\`\`\``];
    if (def.doc) lines.push(def.doc);
    for (const p of def.params ?? [])
      lines.push(`- \`${p.name}\` — ${p.doc}${p.default ? ` (default ${p.default})` : ""}`);
    return { contents: lines.join("\n\n"), span };
  }
  if (word in SETTING_KW) return { contents: `**${word}** — ${SETTING_KW[word]}`, span };
  if (word in CONTROL_KW) return { contents: `**${word}** — ${CONTROL_KW[word]}`, span };
  if (word in BUILTIN_SIGS)
    return { contents: `\`\`\`arch\n${BUILTIN_SIGS[word]}\n\`\`\`\n\nBuilt-in function.`, span };

  const b = resolveBinding(a.bindings, word, offset);
  if (b) return { contents: `\`\`\`arch\n${b.detail}\n\`\`\``, span };

  if (ENUM_KW.has(word)) return { contents: `**${word}** — a keyword value.`, span };
  return null;
}

// ---- the fixture category slot (the one position-sensitive completion) ----

/**
 * `furniture <category>` is the ONE slot in the language whose legal content is a word from a
 * named vocabulary rather than an expression, an id or a keyword — the parser reads it with a
 * bare `ctx.eatIdent()`, so no `let`, loop variable or component is usable there. That cuts
 * both ways, and both halves are the point: the whole-language item list {@link completion}
 * otherwise returns is noise in this position, and offering every category word
 * UNCONDITIONALLY would flood every other completion in the language and make the feature
 * worse than nothing.
 *
 * Detection is over the TOKEN stream, never a regex on the raw text, for three reasons the
 * lexer has already settled: it has classified comments and string literals out (a
 * `label "furniture "` cannot match), it knows exactly where an identifier begins and ends —
 * so "the cursor is inside the word being typed" is a span test rather than a second
 * implementation of the identifier rule — and it survives an unparseable statement, which is
 * the normal state of the line a completion is requested on.
 */
const isIdentTok = (t: Token | undefined, value?: string): boolean =>
  t !== undefined && t.type === "ident" && (value === undefined || t.value === value);

/**
 * Does the token at `j` close a `furniture …` prefix — is the NEXT word the category? Two
 * shapes, mirroring `furniture.parse()`: `furniture ▸` and `furniture id = <name> ▸`, since
 * `parseIdOpt()` consumes the optional id BEFORE the category. `set furniture(…)` is excluded:
 * `furniture` there names the element kind whose defaults are being set, not a statement.
 */
function closesFurniturePrefix(tokens: Token[], j: number): boolean {
  if (j < 0) return false;
  if (isIdentTok(tokens[j], "furniture")) return !isIdentTok(tokens[j - 1], "set");
  return (
    isIdentTok(tokens[j]) &&
    tokens[j - 1]?.type === "equals" &&
    isIdentTok(tokens[j - 2], "id") &&
    isIdentTok(tokens[j - 3], "furniture") &&
    !isIdentTok(tokens[j - 4], "set")
  );
}

/** Last completed token before the word being typed, for contextual completions. */
function completionAnchor(tokens: Token[], offset: number): number {
  // The last token that CLOSED before the cursor. A token the cursor sits inside (or at either
  // end of) is the word being TYPED: it stops the scan without ever becoming the anchor, which
  // is what separates `furniture be|d` (the slot) from `furniture bed |` (the `at` after it).
  let anchor = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "eof" || t.start > offset) break;
    if (inTok(t, offset)) break;
    anchor = i;
  }
  return anchor;
}

/** `1700 × 700 mm`, or null when the family has no conventional footprint. */
function footprintText(category: string): string | null {
  const fp = defaultFootprint(category);
  return fp ? `${fp.along} × ${fp.depth} mm` : null;
}

/**
 * The fixture vocabulary as completion items, DERIVED from {@link FIXTURE_CATEGORIES} and the
 * catalog rather than retyped — a hardcoded copy of a language fact reproduces the same wrong
 * list forever however green the drift gate is.
 *
 * `kind` is the existing `"enum"` rather than a new {@link COMPLETION_KINDS} member: a category
 * is a word from a named value vocabulary, which is what `enum` already means here, and
 * appending to that exported array is a permanent public-surface commitment (three total icon
 * maps and their tests) bought for nothing but a different icon. It also gives that kind its
 * first producer — `enum` was declared and emitted by nothing.
 *
 * The list is a suggestion, not a closed set, and every item's doc says so in its last line:
 * the slot accepts any identifier, and an uncatalogued word deliberately falls back to a
 * labelled rectangle.
 */
function fixtureCategoryItems(): CompletionItem[] {
  return FIXTURE_CATEGORIES.map((word) => {
    const canon = canonicalFixture(word);
    const alias = canon !== undefined && canon !== word ? canon : null;
    const spec = fixtureSpec(word);
    const fp = footprintText(word);
    const facts: string[] = [];
    if (alias) facts.push(`another name for \`${alias}\` — one family, one symbol`);
    if (fp) facts.push(`default footprint ${fp}, so any placement may omit \`size\``);
    if (spec?.requiresWall) facts.push("needs a wall behind it (supply / waste / venting)");
    if (spec?.directional) facts.push("has a back worth turning to a wall");
    if (spec?.underlay) facts.push("lies flat and is walked over rather than round");
    if (spec?.overhead) facts.push("hangs above the plan's cut plane, and draws dashed");
    if (spec?.clearanceMm) facts.push(`wants ${spec.clearanceMm} mm of clear floor in front`);
    for (const zone of spec?.zones ?? []) facts.push(`counts as the ${zone} fixture such a room needs`);
    if (hasFixtureGlyph(word)) facts.push("drawn as a plan symbol, so a `label` on it is not drawn");
    const detail = [alias ? `= ${alias}` : null, fp].filter((x): x is string => x !== null).join(" · ");
    return {
      label: word,
      kind: "enum" as const,
      detail: detail === "" ? undefined : detail,
      doc: [
        `**${word}** — a catalogued fixture category.`,
        facts.map((f) => `- ${f}`).join("\n"),
        "Any word is legal here; an uncatalogued one draws as a labelled rectangle.",
      ].join("\n\n"),
    };
  });
}

/** The two words a block `stair` holds: statements are not legal there. */
const STAIR_PIECE_ITEMS: readonly CompletionItem[] = [
  {
    label: "flight",
    kind: "keyword",
    detail: "flight at (x, y) size WxH [risers n]",
    doc: "A flight of a block stair: treads along its run. The first piece of the block is a flight, and so is the last unless the stair ends on winders. `risers n` counts its steps, the one onto the landing or floor at its head included, so it draws n - 1 treads; without it the treads come from the run.",
  },
  {
    label: "landing",
    kind: "keyword",
    detail: "landing at (x, y) size WxH [winders n [turn left|right]]",
    doc: "A landing between two flights of a block stair: its footprint, no treads. It replaces one going. `winders n` makes a quarter turn of n tapered steps; with `turn left` or `turn right` after it, as a person climbs, the stair ends there.",
  },
];

/** Does the `{` at `i` open a block `stair`, `stair [id=<name>] dir …`? A straight stair has no
 *  block, and the walk stops at the previous brace, so a whole source costs one pass. */
function opensStairBlock(tokens: Token[], i: number): boolean {
  for (let j = i - 1; j >= 0; j--) {
    const t = tokens[j]!;
    if (t.type === "lcurly" || t.type === "rcurly") return false;
    if (!isIdentTok(t, "stair") || isIdentTok(tokens[j - 1], "set")) continue;
    if (isIdentTok(tokens[j + 1], "dir")) return true;
    return isIdentTok(tokens[j + 1], "id") && tokens[j + 2]?.type === "equals" && isIdentTok(tokens[j + 4], "dir");
  }
  return false;
}

/**
 * Where `offset` stands in a block `stair`: `piece`, where a `flight` or `landing` goes next (just
 * inside the `{`, or after a piece's dimensions, or in the word that starts one); `clause`, inside
 * a piece, where only an expression's words are of use; `null` outside a block. Its own scan of the
 * tokens, because `inTok` reads a cursor just after any token as still typing it, and just after a
 * `{` or a dimension nothing is being typed.
 */
function stairBlockPlace(tokens: Token[], offset: number): "piece" | "clause" | null {
  const stack: boolean[] = [];
  let open = -1;
  let anchor = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "eof" || t.end > offset || (t.type === "ident" && t.end === offset)) break;
    anchor = i;
    if (t.type === "lcurly") {
      stack.push(opensStairBlock(tokens, i));
      open = i;
    } else if (t.type === "rcurly") stack.pop();
  }
  if (stack[stack.length - 1] !== true) return null;
  let piece = -1;
  let size = -1;
  let parens = 0;
  for (let i = open + 1; i <= anchor; i++) {
    const t = tokens[i]!;
    if (isIdentTok(t, "flight") || isIdentTok(t, "landing")) [piece, size, parens] = [i, -1, 0];
    else if (isIdentTok(t, "size")) size = i;
    else if (size >= 0 && t.type === "lparen") parens++;
    else if (size >= 0 && t.type === "rparen") parens--;
  }
  if (piece < 0) return anchor === open ? "piece" : "clause";
  if (size < 0 || parens !== 0 || anchor === size) return "clause";
  if (tokens[size + 1]!.type === "dimension") return "piece";
  // `size <expr> x <expr>`: complete once something stands after the `x`.
  for (let i = size + 1; i < anchor; i++) if (isIdentTok(tokens[i], "x")) return "piece";
  return "clause";
}

// ---- reference slots: the room and wall ids a position names (RM9.53) ----

/** An authored room or wall id, a wall category word, or the id of a stair a door can stand on a
 *  landing of (a turning one, not `dir down` here), read off the tokens. */
interface Declared {
  name: string;
  what: "room" | "wall" | "category" | "stair";
  line: number;
  /** Index of the `{` opening the `component` or `level` body it is declared in; -1 at plan level. */
  scope: number;
  /** Index of its statement's `room`/`wall`/`walls`/`landing` token. */
  at: number;
}

/** `id = <name>` starting at `tokens[i]`: the name token's index, or -1. */
const idAt = (tokens: Token[], i: number): number =>
  isIdentTok(tokens[i], "id") && tokens[i + 1]?.type === "equals" && isIdentTok(tokens[i + 2]) ? i + 2 : -1;

/** The categories `walls from rooms` gives the walls it derives. */
const DERIVED_WALL_CATEGORIES = ["exterior", "partition"] as const;

/**
 * Every authored room and wall id and every wall category word in `tokens`, with the body it is
 * visible in, and the body enclosing `offset`. Read off the TOKENS, not the AST: completion runs on
 * the source being typed, which mostly does not parse. A `component` body and a `level` body are
 * each their own id space: a `{` owned by a statement starting with that word, where the owner is
 * the head of the `{`'s line, of the line before for a `{` opening its line, or of the line of the
 * `(` a `)` just before the `{` closes (a signature split over lines). A declaration is the
 * statement's shape, wherever it stands on its line: `room id=<a>`, `wall id=<w>`, `wall <category>
 * id=<w>` or `wall <category> thickness`, the category on the `wall`'s own line; never after `set`
 * or `against`. One pass, so the cost is linear in the tokens.
 */
function declaredNames(tokens: Token[], offset: number): { names: Declared[]; scope: number } {
  const names: Declared[] = [];
  const stack: number[] = []; // per open `{`: the body it belongs to, or -1
  const heads: number[] = []; // per token: the first token of its line
  let stair = -1; // the id of the last stair statement a door may name a landing of, until one is seen
  const parens: number[] = []; // open `(`
  const opener = new Map<number, number>(); // `)` → its `(`
  let scope = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "eof") break;
    heads.push(i > 0 && t.line === tokens[i - 1]!.line ? heads[i - 1]! : i);
    const current = stack[stack.length - 1] ?? -1;
    const prev = tokens[i - 1];
    if (t.type === "lparen") parens.push(i);
    else if (t.type === "rparen") {
      const o = parens.pop();
      if (o !== undefined) opener.set(i, o);
    } else if (t.type === "lcurly") {
      const before = opener.get(i - 1);
      const owner = before !== undefined ? heads[before]! : heads[i] === i ? (i > 0 ? heads[i - 1]! : -1) : heads[i]!;
      const opens = owner >= 0 && (isIdentTok(tokens[owner], "component") || isIdentTok(tokens[owner], "level"));
      stack.push(opens ? i : current);
    } else if (t.type === "rcurly") stack.pop();
    else if (heads[i] === i && isIdentTok(t, "stair")) {
      stair = idAt(tokens, i + 1);
    } else if (isIdentTok(t, "down") && isIdentTok(prev, "dir")) stair = -1;
    else if (stair >= 0 && isIdentTok(t, "landing") && tokens[i + 1]?.type === "ident") {
      const { value: name, line } = tokens[stair]!;
      names.push({ name, what: "stair", line, scope: current, at: i });
      stair = -1;
    } else if (
      (isIdentTok(t, "room") || isIdentTok(t, "wall")) &&
      !isIdentTok(prev, "set") &&
      !isIdentTok(prev, "against")
    ) {
      const what = t.value as "room" | "wall";
      const lead = idAt(tokens, i + 1);
      const cat = what === "wall" && lead < 0 ? i + 1 : what === "wall" ? lead + 1 : -1;
      const word = tokens[cat];
      const isCategory =
        cat >= 0 &&
        isIdentTok(word) &&
        word!.line === t.line &&
        (isIdentTok(tokens[cat + 1], "thickness") || idAt(tokens, cat + 1) >= 0);
      const id = lead >= 0 ? lead : isCategory ? idAt(tokens, cat + 1) : -1;
      if (id >= 0) names.push({ name: tokens[id]!.value, what, line: t.line, scope: current, at: i });
      if (isCategory) names.push({ name: word!.value, what: "category", line: t.line, scope: current, at: i });
    } else if (isIdentTok(t, "walls") && isIdentTok(tokens[i + 1], "from") && isIdentTok(tokens[i + 2], "rooms"))
      for (const c of DERIVED_WALL_CATEGORIES)
        names.push({ name: c, what: "category", line: t.line, scope: current, at: i });
    if (t.end <= offset) scope = stack[stack.length - 1] ?? -1;
  }
  return { names, scope };
}

/** Index of the first token on the line of `tokens[i]`: the statement's head word. */
function lineHead(tokens: Token[], i: number): number {
  let j = i;
  while (j > 0 && tokens[j - 1]!.line === tokens[i]!.line) j--;
  return j;
}

/** The words of an opening's statement that a room's, a wall's or a category's name follows. */
const NAMING = ["wall", "on", "into", "between", "and"];

/**
 * What the word at `offset` names when it is a reference to a room or a wall of this file, or null:
 * `rooms`; `walls` (a wall id or a category, the `wall <id|category>` clause); `on` (a wall, or a
 * room for `<room>.<edge>`); `landings` (a door's `on <stair>.landing`); or `against` (the `wall` keyword, then the rooms). `anchor` is the last
 * token closed before the cursor, which must stand on the cursor's line: a word that ended the
 * line before is a finished statement, not a slot.
 */
function referenceSlot(
  source: string,
  tokens: Token[],
  anchor: number,
  offset: number,
): "rooms" | "walls" | "on" | "landings" | "against" | null {
  const t = tokens[anchor];
  if (!t || t.type !== "ident" || source.slice(t.end, offset).includes("\n")) return null;
  const head = tokens[lineHead(tokens, anchor)]!;
  const opening = isIdentTok(head, "door") || isIdentTok(head, "window") || isIdentTok(head, "opening");
  const furniture = isIdentTok(head, "furniture");
  switch (t.value) {
    case "between":
    case "except":
    case "around":
      return "rooms";
    case "and":
      return isIdentTok(tokens[anchor - 2], "between") ? "rooms" : null;
    case "into":
      return isIdentTok(tokens[anchor - 1], "swing") ? "rooms" : null;
    case "on":
      // A door's `on` after its placement names a stair landing, not the wall it is in. The walk back
      // ends at the statement's own word: a line may hold several.
      if (opening)
        for (let i = anchor - 1, placed = false; i >= 0 && tokens[i]!.line === t.line; i--) {
          const before = tokens[i - 1];
          // A room, wall or category of such a name is a value, not a clause or a statement.
          if (before?.type === "equals" || NAMING.some((w) => isIdentTok(before, w))) continue;
          if (["door", "window", "opening"].some((w) => isIdentTok(tokens[i], w)))
            return placed && isIdentTok(tokens[i], "door") ? "landings" : "on";
          placed ||= ["on", "at", "between", "width"].some((w) => isIdentTok(tokens[i], w));
        }
      return opening ? "on" : null;
    case "wall":
      return isIdentTok(tokens[anchor - 1], "against") || (opening && head !== t) ? "walls" : null;
    case "in":
      return furniture ? "rooms" : null;
    case "against":
      return furniture ? "against" : null;
    case "right-of":
    case "left-of":
    case "below":
    case "above":
      return isIdentTok(head, "room") ? "rooms" : null;
    default:
      return null;
  }
}

/**
 * The completion list of a reference slot (see {@link referenceSlot}): the room and wall ids this
 * file declares where the cursor can see them (a `component` or `level` body its own, the plan its
 * own), wall ids first after `on`, and after a `wall` clause the wall categories the file uses; the
 * room a relational `room` statement declares is not its own neighbour. An id is a `variable` (a name
 * the plan binds) and a category an `enum` (a word from a vocabulary): a new {@link COMPLETION_KINDS}
 * member is a public-surface commitment bought for an icon.
 */
function referenceItems(source: string, tokens: Token[], anchor: number, offset: number): CompletionItem[] | null {
  const slot = referenceSlot(source, tokens, anchor, offset);
  if (slot === null) return null;
  const { names, scope } = declaredNames(tokens, offset);
  // `room id=study right-of ▸`: the room being declared is not its own neighbour.
  const relational = ["right-of", "left-of", "below", "above"].includes(tokens[anchor]!.value);
  const statement = lineHead(tokens, anchor);
  const own = relational ? names.find((d) => d.what === "room" && d.at === statement) : undefined;
  const visible = names.filter((d) => d.scope === scope && !(d.what === "room" && d.name === own?.name));
  const of = (what: Declared["what"]): CompletionItem[] =>
    visible
      .filter((d) => d.what === what)
      .map((d) =>
        what === "category"
          ? { label: d.name, kind: "enum" as const, detail: "wall category" }
          : { label: d.name, kind: "variable" as const, detail: `${what} · line ${d.line}` },
      );
  const items =
    slot === "rooms"
      ? of("room")
      : slot === "walls"
        ? [...of("wall"), ...of("category")]
        : slot === "landings"
          ? of("stair").map((i) => ({ ...i, label: `${i.label}.landing` }))
          : slot === "on"
            ? [...of("wall"), ...of("room")]
            : [
                { label: "wall", kind: "keyword" as const, doc: "`against wall <id|category>`: back onto a wall." },
                ...of("room"),
              ];
  const seen = new Set<string>();
  return items.filter((i) => !seen.has(i.label) && seen.add(i.label));
}

/**
 * Completion items in scope at `offset`.
 *
 * Where a reference to a room or a wall goes (`door between ▸`, `window on ▸`, `swing into ▸`,
 * `furniture … in ▸`, `against wall ▸`, …) it returns this file's ids and nothing else (see
 * {@link referenceItems}).
 *
 * A schedule subject offers its optional modifier alongside the next statement. In a `furniture` category slot it
 * returns the fixture vocabulary and nothing else (see {@link closesFurniturePrefix}), and in a
 * block `stair` its two pieces, or inside a piece the words of an expression, and no statement
 * (see {@link stairBlockPlace}). The full set is returned mid-word too — both shipped clients
 * filter by the typed prefix themselves (VS Code's handler maps items 1:1 with no `filterText`,
 * and the playground's CodeMirror source anchors the popup at the matched word's start with a
 * `validFor` pattern), so narrowing here would only fight them.
 */
export function completion(source: string, offset: number, registry: Registry = BUILTIN_REGISTRY): CompletionItem[] {
  // Fixture and stair slots replace the general list. A schedule modifier is optional, so it adds one item.
  const { tokens } = lex(source);
  const anchor = completionAnchor(tokens, offset);
  if (closesFurniturePrefix(tokens, anchor)) return fixtureCategoryItems();
  const place = stairBlockPlace(tokens, offset);
  if (place === "piece") return [...STAIR_PIECE_ITEMS];
  const refs = referenceItems(source, tokens, anchor, offset);
  if (refs !== null) return refs;

  const items: CompletionItem[] = [];
  if (isIdentTok(tokens[anchor - 1], "schedule")) {
    for (const [subject, label] of Object.entries(SCHEDULE_MODIFIERS))
      if (isIdentTok(tokens[anchor], subject)) items.push({ label, kind: "keyword" });
  }
  for (const kw of Object.keys(SETTING_KW)) items.push({ label: kw, kind: "keyword", doc: SETTING_KW[kw] });
  for (const kw of Object.keys(CONTROL_KW)) items.push({ label: kw, kind: "keyword", doc: CONTROL_KW[kw] });
  for (const def of registry.order)
    items.push({
      label: def.keyword,
      kind: "element",
      detail: elementSignature(def.keyword, def.params),
      doc: def.doc,
    });
  for (const [name, sig] of Object.entries(BUILTIN_SIGS)) items.push({ label: name, kind: "function", detail: sig });

  const a = analyze(source, registry);
  if (a) {
    for (const b of a.bindings) {
      if (b.scope === undefined || inSpan(b.scope, offset)) {
        const kind: CompletionKind = b.kind === "component" ? "component" : b.kind === "fn" ? "function" : "variable";
        items.push({ label: b.name, kind, detail: b.detail });
      }
    }
  }
  // De-dup by label (in-scope bindings can repeat keyword names harmlessly).
  const seen = new Set<string>();
  return items.filter((i) => {
    if (seen.has(i.label)) return false;
    seen.add(i.label);
    return place !== "clause" || i.kind === "variable" || i.kind === "function";
  });
}

/** The defining occurrence's span for the symbol at `offset`, or null. */
export function definition(source: string, offset: number, registry: Registry = BUILTIN_REGISTRY): Span | null {
  const a = analyze(source, registry);
  if (!a) return null;
  const tok = identAt(a.tokens, offset);
  if (!tok) return null;
  // A room's or a wall's id, on its declaration or a reference that resolved to it (RM9.53).
  const id = mayNameId(a.plan, tok) ? idDefinition(source, offset, registry) : undefined;
  if (id) return id;
  const b = resolveBinding(a.bindings, tok.value, offset);
  return b ? b.nameSpan : null;
}

/**
 * Could `tok` hold an authored element id: is one of its dotted segments (`west.main.left`) a
 * name some statement declares with `id=`? Only then is the plan resolved for the reference
 * index, so a request on any other word costs what it did.
 */
function mayNameId(plan: PlanNode, tok: Token): boolean {
  const parts = new Set(tok.value.split("."));
  let found = false;
  eachStatement(plan, (s) => {
    if (!found && idSpanOf(s) && parts.has((s as { id?: string }).id ?? "")) found = true;
  });
  return found;
}

/** All edit sites to rename the symbol at `offset` to `newName`, or null. */
export function rename(
  source: string,
  offset: number,
  newName: string,
  registry: Registry = BUILTIN_REGISTRY,
): TextEdit[] | null {
  const out = renameOutcome(source, offset, newName, registry);
  return out && "edits" in out ? out.edits : null;
}

export type { RenameOutcome };

/**
 * {@link rename} with its reason: the edits, why a rename of the name at `offset` is refused, or
 * null where `offset` is on nothing that can be renamed. A room's or a wall's id (RM9.53) is
 * renamed through the resolver's reference index (`src/lsp-ids.ts`) and refused rather than
 * guessed; a `let`, parameter, loop variable or component is renamed lexically, as before.
 */
export function renameOutcome(
  source: string,
  offset: number,
  newName: string,
  registry: Registry = BUILTIN_REGISTRY,
): RenameOutcome | null {
  const a = analyze(source, registry);
  if (!a) return null;
  const tok = identAt(a.tokens, offset);
  if (!tok) return null;
  if (mayNameId(a.plan, tok)) {
    const id = renameId(source, offset, newName, registry);
    if (id && "edits" in id) {
      // The old or the new name written in a plugin statement whose expressions are unknown may
      // be a reference nobody can see (AF27): refuse, as for a binding below.
      const old = source.slice(id.edits[0]!.span.start, id.edits[0]!.span.end);
      const written = (name: string): boolean =>
        a.opaque.some((sp) => new RegExp(`\\b${name}\\b`).test(source.slice(sp.start, sp.end)));
      if (written(old) || written(newName))
        return { refused: `"${old}" or "${newName}" is written in a plugin statement whose references are unknown` };
    }
    if (id) return id;
  }
  const edits = renameBinding(a, source, offset, tok, newName);
  return edits ? { edits } : null;
}

function renameBinding(a: Analysis, source: string, offset: number, tok: Token, newName: string): TextEdit[] | null {
  const target = resolveBinding(a.bindings, tok.value, offset);
  if (!target) return null;
  // The name written anywhere in a plugin statement whose expressions are unknown (a string's
  // `{…}` included) may be a use that cannot be edited: refuse the whole rename rather than
  // leave one bound to nothing (AF27). An identifier is word characters, so `\b` bounds it.
  const word = new RegExp(`\\b${target.name}\\b`);
  if (a.opaque.some((sp) => word.test(source.slice(sp.start, sp.end)))) return null;

  const spans: Span[] = [target.nameSpan];
  for (const r of a.refs) {
    if (r.name !== target.name) continue;
    const b = resolveBinding(a.bindings, r.name, r.span.start);
    if (b && b.nameSpan.start === target.nameSpan.start && b.nameSpan.end === target.nameSpan.end) spans.push(r.span);
  }
  // De-dup spans (a def site may also be collected as a ref).
  const seen = new Set<string>();
  const edits: TextEdit[] = [];
  for (const s of spans) {
    const key = `${s.start}:${s.end}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edits.push({ span: s, newText: newName });
  }
  return edits;
}

// ---- code actions (quickfix) ----

/**
 * An editor quickfix derived from a {@link import("./diagnostics.js").FixSuggestion}:
 * a titled bundle of {@link TextEdit}s the editor applies as one. Structurally what
 * an LSP `CodeAction` of kind `quickfix` needs (the VS Code server maps it to a
 * `WorkspaceEdit`); `diagnostic` is the JSON projection of the diagnostic it
 * resolves, so the adapter can echo it back on the action.
 */
export interface CodeAction {
  title: string;
  kind: "quickfix";
  /** The diagnostic this action resolves (agent-facing JSON projection). */
  diagnostic: DiagnosticJson;
  edits: TextEdit[];
  /** True only when this is the single machine-applicable fix on offer — the
   *  editor may then apply it with one keystroke. */
  isPreferred: boolean;
}

/** Do a diagnostic span and a request range touch (share ≥1 byte, or a shared endpoint)? */
const spansTouch = (a: Span, b: Span): boolean => a.start <= b.end && a.end >= b.start;

/**
 * Quickfix code actions for the diagnostics overlapping `range` — one action per
 * {@link import("./diagnostics.js").FixSuggestion} on those diagnostics. Pure: it
 * re-resolves the source (the fixes are attached during resolve) and projects each
 * suggestion's edits (already in original-source byte coordinates) to
 * {@link TextEdit}s. `isPreferred` is set only when exactly one machine-applicable
 * action is produced, so the editor never auto-elevates an ambiguous choice.
 */
export function codeActions(source: string, range: Span): CodeAction[] {
  const { diagnostics } = resolvePlan(source);
  // Build each action, remembering its applicability so a lone machine-applicable
  // one can be marked preferred afterward.
  const built: Array<{ action: CodeAction; machine: boolean }> = [];
  for (const d of diagnostics) {
    if (!d.span || !d.fixes?.length || !spansTouch(d.span, range)) continue;
    const dj = diagnosticToJson(source, d);
    // Present a diagnostic's mutually-exclusive alternatives in one canonical
    // order (identity on today's singleton arrays).
    for (const fix of rankFixes(d.fixes)) {
      built.push({
        machine: fix.applicability === "machine-applicable",
        action: {
          title: fix.title,
          kind: "quickfix",
          diagnostic: dj,
          edits: fix.edits.map((e) => ({ span: e.span, newText: e.newText })),
          isPreferred: false,
        },
      });
    }
  }
  // A lone machine-applicable fix is the preferred action; otherwise none is, so
  // the editor never elevates an ambiguous/placeholder choice to a one-key apply.
  const machine = built.filter((b) => b.machine);
  if (machine.length === 1) machine[0]!.action.isPreferred = true;
  return built.map((b) => b.action);
}

// ---- refactor actions (re-roll) ----

/**
 * An editor refactor derived from a `reroll` suggestion: a titled bundle of
 * {@link TextEdit}s that rewrites a run of statements in arithmetic progression as one
 * proven-equivalent `for` loop. Structurally what an LSP `CodeAction` of kind
 * `refactor.rewrite` needs. It carries no diagnostic — nothing is WRONG with the source
 * it offers to restructure (ADR 0005) — so it is never preferred and is a separate type
 * from the diagnostic-bound {@link CodeAction}.
 */
export interface RefactorAction {
  title: string;
  kind: "refactor.rewrite";
  edits: TextEdit[];
}

/**
 * Refactor actions touching `range`: one `refactor.rewrite` per `reroll`
 * suggestion whose span touches it. Pure and synchronous. Candidates are filtered to
 * `range` BEFORE any of them is proven (`rerollInRange`), since the proof — compiling,
 * describing and linting each candidate's twin — is the expensive part and an editor
 * asks on selection changes. `opts.world`/`opts.plugins` are threaded through as
 * `reroll` takes them. `[]` on a plan that fails to parse or carries any error.
 */
export function refactorActions(source: string, range: Span, opts: RerollOptions = {}): RefactorAction[] {
  return rerollInRange(source, range, opts).map((s) => ({
    title: `Re-roll ${s.count} statements into a \`for\` loop`,
    kind: "refactor.rewrite",
    edits: [{ span: s.span, newText: s.replacement }],
  }));
}

/** Signature help for an enclosing `callee(…)` at `offset`, or null. */
export function signatureHelp(
  source: string,
  offset: number,
  registry: Registry = BUILTIN_REGISTRY,
): SignatureResult | null {
  const a = analyze(source, registry);
  if (!a) return null;
  // Walk tokens before the cursor, tracking open calls and the active argument.
  const stack: { callee?: string; commas: number }[] = [];
  let prev: Token | undefined;
  for (const t of a.tokens) {
    if (t.start >= offset) break;
    if (t.type === "lparen") stack.push({ callee: prev && prev.type === "ident" ? prev.value : undefined, commas: 0 });
    else if (t.type === "rparen") stack.pop();
    else if (t.type === "comma" && stack.length) stack[stack.length - 1]!.commas++;
    if (t.type !== "eof") prev = t;
  }
  const top = stack[stack.length - 1];
  if (!top?.callee) return null;

  const comp = a.plan.components.get(top.callee);
  if (comp)
    return { label: `component ${fnSig(comp.name, comp.params)}`, params: comp.params, activeParameter: top.commas };
  const fn = a.bindings.find((b) => b.name === top.callee && b.kind === "fn");
  if (fn) {
    const m = /\(([^)]*)\)/.exec(fn.detail);
    const params = m?.[1] ? m[1].split(",").map((s) => s.trim()) : [];
    return { label: fn.detail.replace(/ = …$/, ""), params, activeParameter: top.commas };
  }
  if (top.callee in BUILTIN_SIGS) {
    const sig = BUILTIN_SIGS[top.callee]!;
    const m = /\(([^)]*)\)/.exec(sig);
    const params = m?.[1] ? m[1].split(",").map((s) => s.trim()) : [];
    return { label: sig, params, activeParameter: Math.min(top.commas, Math.max(0, params.length - 1)) };
  }
  return null;
}
