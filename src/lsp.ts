/**
 * Pure language-services core for the ArchLang LSP (T5.3).
 *
 * Every function takes `(source, offset, registry?)` and returns plain data —
 * no `vscode-languageserver` types — so it is zero-dependency, isomorphic, and
 * unit-testable. The VS Code server (`editors/vscode/src/server.ts`) is a thin
 * adapter that converts UTF-16 offsets ↔ LSP ranges and these results ↔ LSP types.
 *
 * It is built on `parse()` + `lex()` (both memoized), the AST cursor
 * ({@link import("./cursor.js")}), the registry's parameter schemas (`src/element-docs.ts`), and the
 * scope walk of `src/lsp-scope.ts`, which binds names as `src/ir/expand.ts` does. Hover, completion,
 * go-to-definition, rename, and signature help are all derived from the same symbol model. A room's
 * or a wall's id is the exception (RM9.53): its definition and rename come from the resolver's
 * reference index (`src/lsp-ids.ts`), so those two requests resolve the plan when the word could be
 * an id.
 */

import { resolvePlan } from "./resolve-full.js";
import { AUTO_DIMS_MODES, CLEAR_ZONES, SCHEDULE_SUBJECTS, type PlanNode, type Statement } from "./ast.js";
import { ALLOW_KINDS } from "./allow-kinds.js";
import { type Diagnostic, type FixEdit, sourceLineBreak, type Span } from "./diagnostics.js";
import { type Expr, exprContinuations, exprSpan, StepLimitSignal, withStepMeter } from "./expr.js";
import type { ParamDoc, Registry } from "./registry.js";
import { BUILTIN_REGISTRY } from "./element-docs.js";
import { pluginDefOf } from "./registry.js";
import { lex, type Token } from "./lexer.js";
import { elementOpens, parse, parseUnmemoised } from "./parser.js";
import { PLAN_SETTING_KEYWORDS } from "./ast.js";
import { sheetTextKeys } from "./sheet-text.js";
import { STYLE_KEYS, themeKeys } from "./theme.js";
import { exprChildren } from "./cursor.js";
import { statementReads } from "./cursor-reads.js";
import { eachStatement, nodeAt, statementBodies, statementExprs } from "./cursor-walk.js";
import {
  type Binding,
  errorTokens,
  fnSig,
  type Names,
  type Occurrence,
  resolveNames,
  rootOf,
  tokenFrom,
  unread,
} from "./lsp-scope.js";
import { diagnosticToJson, type DiagnosticJson, type DiagnosticJsonOptions } from "./diagnostic-json.js";
import { rankFixes } from "./fix-apply.js";
import { BODY_CLAUSES } from "./elements/walls-from-rooms.js";
import { FIXTURE_CATEGORIES, hasFixtureGlyph } from "./elements/fixtures-glyphs.js";
import { canonicalFixture } from "./elements/fixture-families.js";
import { defaultFootprint, fixtureSpec } from "./fixtures-catalog.js";
// `rerollInRange`, not the public `reroll`: it filters candidate runs to those
// touching the request's range BEFORE proving any of them — see its own doc
// comment in reroll.ts. `refactorActions` is called on selection changes, so
// proving a candidate the request doesn't even overlap would be wasted work
// on a large plan (library.arch, museum.arch).
import { rerollInRange, type RerollOptions } from "./reroll.js";
import {
  ATTRIBUTE_KEYWORDS,
  SCHEDULE_MODIFIERS,
  STATEMENT_STARTS,
  TITLE_FIELDS,
  TOKEN_TEXT,
} from "./grammar/tokens.js";
import { eachIdName, idDefinition, jambNames, renameId, type RenameOutcome } from "./lsp-ids.js";

// ---- keyword catalog (one place; T5.4 will source this from grammar/tokens) ----

const SETTING_KW: Record<string, string> = {
  units: "Drawing units (only `mm`).",
  grid: "Snap module in mm; 0 disables snapping.",
  height: "The building's default floor-to-floor storey height in mm. A `level` may override it.",
  strip: "Lay out a row of rooms, e.g. `strip right at (0,0) gap 0 height 3000 { room size 3000 }`.",
  level: "One storey, with its own complete drawing of walls, rooms, dimension chains, axes, schedule and title block.",
  scale: "Drawing scale, e.g. `scale 1:50`.",
  north: "North orientation: up | down | left | right | <degrees>.",
  title: `Title block (${TITLE_FIELDS.join(" / ")}).`,
  dims: `Automatic dimensions (\`dims auto ${AUTO_DIMS_MODES.join("|")}\`). Add \`clear\` to rooms for face-to-face sizes.`,
  axes: "Positioning axes (定位轴线): `axes { x at 0, 6000  y at 0, 8000 }`. Labels ①/Ⓐ are derived from position.",
  accTitle: "Accessible title for the `--accessible` SVG `<title>` (overrides the plan name).",
  accDescr: "Accessible description for the `--accessible` SVG `<desc>` (overrides the derived caption).",
  schedule: `Draw a derived sheet table (\`schedule ${SCHEDULE_SUBJECTS.join("|")}\`).`,
  sheet: 'The sheet\'s fixed words, by key, and its decimal mark: `sheet text { decimal "," total "SUMME" }`.',
  theme: 'Theme: a named base, `{ key: value }` overrides, or `from "#color"`.',
  style: "Per-element-kind style overrides (`style room { fill … }`).",
  let: "Bind a value or define a value-function: `let NAME = …` / `let f(a) = …`.",
  component: "Define a reusable parameterised sub-plan.",
  import: 'Import components from a module: `import "lib.arch": a, b`.',
  paper: "The sheet the drawing is issued on, e.g. `paper A3 landscape`. Annotations then keep one size on paper.",
  legend:
    "Draw a table of the hatches, wall statuses, window kinds, glazed sliding doors and zone colours the plan uses. `legend all` adds the furniture symbols.",
  site: "The plot: `site { street south boundary (0,0) (20000,0) (20000,15000) (0,15000) }`.",
  notes: 'General notes, numbered in a table on the sheet: `notes "Check sizes on site"`.',
  keep: "A relation to hold as the plan changes, e.g. `keep align hall.top bath.top`.",
  expect: 'Accept one lint warning on the next element: `expect W_ROOM_TOO_SMALL reason "Meter cupboard"`.',
};
const CONTROL_KW: Record<string, string> = {
  zone: 'Group statements in `zone wing "Wing" { … }`. Use `fill "#b9d9fa"` before the body for outdoor surfaces.',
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
  /** Literal replacement for the entire word, including any required arguments. */
  insertText?: string;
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

const inSpan = (s: Span | undefined, off: number): boolean => s !== undefined && off >= s.start && off <= s.end;

const isBuiltin = (name: string): boolean => Object.hasOwn(BUILTIN_SIGS, name);

interface Analysis extends Names {
  plan: PlanNode;
  tokens: Token[];
  /** The text whose names are not all known: what the parser refused or read past ({@link dropped}),
   *  and the plugin statements whose expressions are unknown (no `reads`, a malformed one, one
   *  naming an id no statement of the plan writes, or one with a span outside its statement, which
   *  an edit must never reach). A rename whose name is written in it, beyond the uses found there,
   *  is refused (AF27). */
  opaque: Span[];
  /** The ids plugin statements declare they read (`reads().ids`), each with the first one's kind. */
  declared: Map<string, string>;
}

/** Whether every span in `e`, a checked plugin expression (`statementReads`), lies in `sp`,
 *  and a `ref`'s span holds its name as written in `source`, and a `call`'s begins with its
 *  callee (an edit replaces exactly that). */
const within = (e: Expr, sp: Span, source: string): boolean => {
  const x = exprSpan(e);
  return (
    (!x ||
      (Number.isInteger(x.start) &&
        Number.isInteger(x.end) &&
        sp.start <= x.start &&
        x.start <= x.end &&
        x.end <= sp.end &&
        (e.t !== "ref" || source.slice(x.start, x.end) === e.name) &&
        (e.t !== "call" || source.startsWith(e.callee, x.start)))) &&
    exprChildren(e).every((c) => within(c, sp, source))
  );
};

/** Whether the names a plugin's statement binds or uses stand at the tokens `resolveNames` takes them
 *  from: an edit at any other would rewrite other text. */
function namesWritten(s: Statement, tokens: Token[]): boolean {
  if (s.kind !== "let" && s.kind !== "for" && s.kind !== "assign" && s.kind !== "instance" && s.kind !== "place")
    return true;
  const at = s.span ? tokenFrom(tokens, s.span.start) : 0;
  const is = (i: number, name: string) => tokens[i]?.value === name;
  if (s.kind === "assign" || s.kind === "instance") return is(at, s.name);
  return (
    is(at + 1, s.kind === "for" ? s.varName : s.name) &&
    (s.kind !== "let" || s.value.t !== "fnlit" || s.value.params.every((p, i) => is(at + 3 + 2 * i, p)))
  );
}

/** The errors that leave their statement in the tree, so every name of it is read. */
const KEPT_WITH_ERROR = new Set(["E_LEVEL_MIX", "E_LEVEL_DUP", "E_CLEAR_SCOPE"]);

/** The text of `source` that is in no statement of the plan, or may not be: what the parser's
 *  errors stand on, and each setting a later one overrides. */
function dropped(source: string, tokens: Token[], diagnostics: readonly Diagnostic[]): Span[] {
  const out: Span[] = [];
  for (const d of diagnostics) {
    // Past the cap the rest is not named: nothing is known of the whole text.
    if (d.code === "E_DIAGNOSTIC_LIMIT") return [{ start: 0, end: source.length }];
    const [near] = d.relatedSpans ?? [];
    if (d.code === "W_SETTING_REPEATED" && near) out.push(near.span);
    if (d.severity !== "error" || !d.span || KEPT_WITH_ERROR.has(d.code ?? "")) continue;
    let { end } = d.span;
    // Nothing after the plan's own `}` is read (`expected` names the end of the file alone), and
    // none of a block nested too deep, whose error stands on its `{`.
    if (near && source[near.span.start] === "}") end = source.length;
    else if (source.slice(d.span.start, end) === "{") {
      let depth = 0;
      let i = tokenFrom(tokens, d.span.start);
      do {
        if (tokens[i]!.type === "lcurly") depth++;
        else if (tokens[i]!.type === "rcurly") depth--;
        end = tokens[i++]!.end;
      } while (depth > 0 && i < tokens.length);
    }
    out.push({ start: d.span.start, end });
  }
  return out;
}

// The parse memo keys on registry identity. Use the same built-ins as compile() instead
// of the editor's documented copy, but keep a caller's own registry for plugin syntax.
function parseForEditor(source: string, registry: Registry) {
  return registry === BUILTIN_REGISTRY ? parse(source) : parse(source, registry);
}

function analyze(source: string, registry: Registry, cursor?: Span, tokens = lex(source).tokens): Analysis | undefined {
  const { plan, diagnostics } = parseForEditor(source, registry);
  if (!plan) return undefined;
  const ids = new Set<unknown>();
  eachStatement(plan, (s, pluginSpan) => {
    try {
      ids.add((s as { id?: unknown }).id);
    } catch (e) {
      if (!pluginSpan) throw e;
    }
  });
  // Input validation applies to both built-in and declared reads of plugin statements.
  // An opaque statement's span is refused by `rename`. One that fails it (`null`) is not read at
  // all, the names it binds included.
  const plugged = new Map<Statement, readonly Expr[] | null>();
  const declared = new Map<string, string>();
  const opaque = dropped(source, tokens, diagnostics);
  // One step budget for the request, not one per statement: past it the rest is opaque.
  let spent: StepLimitSignal | undefined;
  withStepMeter(0, () =>
    eachStatement(plan, (s, pluginSpan) => {
      const sp = pluginSpan ?? s.span;
      if (s.kind === "error" && sp) opaque.push(sp);
      const p = pluginDefOf(registry, s.kind);
      if (!p && !pluginSpan) return;
      let read: readonly Expr[] | null = null;
      let ok = false;
      try {
        if (spent) throw spent;
        const r = statementReads(s, p);
        if (p) for (const id of r?.ids ?? []) if (!declared.has(id)) declared.set(id, s.kind);
        if (r !== null && namesWritten(s, tokens)) {
          ok = !!r && !!sp && !r.ids.some((id) => !ids.has(id)) && r.exprs.every((e) => within(e, sp, source));
          read = ok ? r!.exprs : [];
        }
      } catch (e) {
        // The budget ran out, and no later statement is asked, or a span threw.
        if (e instanceof StepLimitSignal) spent = e;
      }
      plugged.set(s, read);
      if (!ok && sp) opaque.push(sp);
    }),
  );
  const names = () =>
    resolveNames(
      plan,
      tokens,
      (s) => {
        const read = plugged.get(s);
        return read === undefined ? statementExprs(s) : read;
      },
      isBuiltin,
      cursor,
    );
  try {
    return { plan, tokens, opaque, declared, ...names() };
  } catch (e) {
    if (plugged.size === 0) throw e;
    // A plugin's value that passed and then threw when it was read again: read none of them.
    for (const s of plugged.keys()) plugged.set(s, null);
    eachStatement(plan, (s, sp) => {
      if (plugged.has(s) && (sp ?? s.span)) opaque.push((sp ?? s.span)!);
    });
    return { plan, tokens, opaque, declared, ...names() };
  }
}

/** The name written at `offset` and what it means: an id, a label or a keyword spelt like a
 *  binding is none. The cursor just after a name is on it. */
const occurrenceAt = (a: Analysis, offset: number): Occurrence | undefined => {
  const near = a.occurrences.filter((o) => inSpan(o.span, offset));
  return near.find((o) => offset < o.span.end) ?? near[0];
};

/** The word around `offset` in a string, whose names are no tokens. */
function wordAt(source: string, offset: number): { value: string; start: number; end: number } | undefined {
  let [start, end] = [offset, offset];
  while (/\w/.test(source[start - 1] ?? "")) start--;
  while (/\w/.test(source[end] ?? "")) end++;
  return start < end ? { value: source.slice(start, end), start, end } : undefined;
}

/** The enclosing string is a single token, but the resolver indexes the
 * exact spans of ids it read inside interpolations. */
function nameAt(tokens: Token[], source: string, offset: number) {
  return identAt(tokens, offset) ?? (textAt(tokens, offset) === "expr" && wordAt(source, offset));
}

/** Visibility for a completion or a call that the parser has not finished reading.
 * Earlier passes can bind a name written below the cursor. */
function visible(a: Analysis, i: number, caret: number, offset = caret): boolean {
  const b = a.bindings[i]!;
  if (i >= a.orderedFrom && (b.kind === "let" || b.kind === "fn") && b.nameSpan.end >= caret) return false;
  return b !== a.initializing && (!b.scope || inSpan(b.scope, offset));
}

const scopeSize = (b: Binding): number => (b.scope ? b.scope.end - b.scope.start : Infinity);

/** Whether the `x` at token `i` is a size's sign: two values never stand side by side, so an `x` after one
 *  (`1500x`, `w x`) is no name (RM9.931). */
function isSizeSign(a: Analysis, i: number): boolean {
  // In a run of `x`, every second one is a sign: count back to the word before the run.
  let first = i;
  while (isIdentTok(a.tokens[first - 1], "x")) first--;
  const before = a.tokens[first - 1];
  if (!isIdentTok(a.tokens[i], "x") || !before) return false;
  const value =
    ["number", "rparen", "rbracket"].includes(before.type) ||
    (before.type === "ident" &&
      !RECOVERY_PREFIXES.has(before.value) &&
      a.bindings.some((b) => b.name === before.value));
  return (i - first) % 2 === (value ? 0 : 1);
}

/** What the word at `offset` means, to show it. In text that was not read (a statement being typed),
 *  the binding of its name in the innermost block around it; an id is still none. */
function bindingAt(a: Analysis, source: string, offset: number): Occurrence | undefined {
  const found = occurrenceAt(a, offset);
  if (found || !a.opaque.some((sp) => inSpan(sp, offset))) return found;
  const tok = nameAt(a.tokens, source, offset);
  if (!tok) return undefined;
  const i = tokenFrom(a.tokens, tok.start);
  if (isSizeSign(a, i)) return undefined;
  if (a.tokens[i - 1]?.type === "equals" && isIdentTok(a.tokens[i - 2], "id")) return undefined;
  let to: Binding | undefined;
  for (const [index, b] of a.bindings.entries())
    if (b.name === tok.value && visible(a, index, offset) && (!to || scopeSize(b) < scopeSize(to))) to = b;
  return to && { span: { start: tok.start, end: tok.end }, to };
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
  const a = analyze(source, registry, { start: offset, end: offset });
  if (!a) return null;
  const named = bindingAt(a, source, offset);
  if (named) return { contents: `\`\`\`arch\n${named.to.detail}\n\`\`\``, span: named.span };
  const tok = identAt(a.tokens, offset);
  if (!tok) return null;
  const span = { start: tok.start, end: tok.end };
  const word = tok.value;

  if (word === "from" || word === "walls") {
    const { stmt } = nodeAt(a.plan, tok.start);
    const clause = stmt?.kind === "room" && stmt.seed?.clauseSpan;
    if (clause && tok.start >= clause.start && tok.end <= clause.end)
      return {
        contents: "**from walls at (x, y)** · Pick a point inside a floor enclosed by horizontal and vertical walls.",
        span: clause,
      };
  }
  if (word === "face" || word === "to" || word === "jamb") {
    const { stmt } = nodeAt(a.plan, tok.start);
    const lead = openingLead(stmt);
    const pos = lead?.pos;
    if (pos?.kind === "from" && pos.jamb && tok.start >= pos.jamb.span.start && tok.end <= (lead?.posSpan?.end ?? 0))
      return { contents: JAMB_HELP, span };
  }
  if (word === "face" || word === "left" || word === "right") {
    const { stmt } = nodeAt(a.plan, tok.start);
    if (stmt?.kind === "wall" && stmt.face && tok.start >= stmt.face.span.start && tok.end <= stmt.face.span.end) {
      const left = stmt.face.side === "left";
      const edge = "━━━━ measured face";
      const run = "→ → → wall direction";
      return {
        contents: `**face ${stmt.face.side}** · Walk from the first point to the second.\n\n\`\`\`\n${left ? edge : run}\n${left ? run : edge}\n\`\`\``,
        span: stmt.face.span,
      };
    }
  }
  const def = registry.byKeyword.get(word);
  if (def) {
    const lines = [`\`\`\`arch\n${elementSignature(def.keyword, def.params)}\n\`\`\``];
    if (def.doc) lines.push(def.doc);
    for (const p of def.params ?? [])
      lines.push(`- \`${p.name}\` — ${p.doc}${p.default ? ` (default ${p.default})` : ""}`);
    return { contents: lines.join("\n\n"), span };
  }
  if (word === "in" || word === "height" || word === "level" || word === "strip" || word === "zone") {
    const { stmt } = nodeAt(a.plan, tok.start);
    // A plan setting is outside the statement list. A wall's height and an id named
    // `level` are not plan keywords.
    if (word === "height" && stmt && (stmt.kind !== "error" || stmt.span?.start !== tok.start)) return null;
    if ((word === "level" || word === "strip" || word === "zone") && stmt?.span?.start !== tok.start) return null;
    let start = stmt?.span ? tokenFrom(a.tokens, stmt.span.start) : -1;
    // Recovery at an invalid zone header can absorb the indented body.
    if (word === "in" && stmt?.kind === "error" && isIdentTok(a.tokens[start], "zone"))
      start = referenceHead(
        a.tokens,
        tokenFrom(a.tokens, tok.start),
        furniturePrefixes(a.tokens, () => a.plan),
        start,
      ).at;
    if (
      word === "in" &&
      (stmt?.kind === "furniture" || (stmt?.kind === "error" && isIdentTok(a.tokens[start], "furniture")))
    ) {
      // Only the first placement word can be a positioning `in`. The optional
      // id may stand on either side of the category, even on a partial line.
      const lead = idAt(a.tokens, start + 1);
      const category = lead >= 0 ? lead + 1 : start + 1;
      const after = idAt(a.tokens, category + 1);
      const placement = a.tokens[(after >= 0 ? after : category) + 1];
      const doc =
        placement === tok
          ? "With `centered` or `anchor`, the room named by `in <room>` both positions and owns the fixture."
          : "`in <room>` declares the room that owns the fixture.";
      return { contents: `**in** — ${doc}`, span };
    }
  }
  // `legend` and `site` are common names and values too: explain a statement's word only where the parser begins
  // one. An `if` can also stand in an expression.
  if (STATEMENTS.has(word) && word !== "if") {
    const i = tokenFrom(a.tokens, tok.start);
    if (a.tokens[i + 1]?.type === "equals" || !probe(source.slice(0, tok.start), registry)?.begins) return null;
  }
  if (Object.hasOwn(SETTING_KW, word)) return { contents: `**${word}** — ${SETTING_KW[word]}`, span };
  if (Object.hasOwn(CONTROL_KW, word)) return { contents: `**${word}** — ${CONTROL_KW[word]}`, span };
  if (isBuiltin(word) && a.tokens[tokenFrom(a.tokens, tok.end)]?.type === "lparen")
    return { contents: `\`\`\`arch\n${BUILTIN_SIGS[word]}\n\`\`\`\n\nBuilt-in function.`, span };

  if (ENUM_KW.has(word)) return { contents: `**${word}** — a keyword value.`, span };
  return null;
}

// ---- fixture category slots ----

/**
 * `furniture <category>` and `allow <kind>` both take an identifier from an open vocabulary.
 * The parser reads the first with a bare `ctx.eatIdent()`, so no `let`, loop variable
 * or component is usable there. That cuts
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
function furniturePrefixes(tokens: Token[], getPlan: () => PlanNode | undefined) {
  // Build this index at most once per request, only for a candidate prefix.
  // A setting expression such as `height furniture` has no statement here.
  let heads: Set<number> | undefined;
  return (j: number): boolean => {
    if (j < 0) return false;
    const start = j >= 3 && idAt(tokens, j - 2) === j ? j - 3 : j;
    if (!isIdentTok(tokens[start], "furniture") || isIdentTok(tokens[start - 1], "set")) return false;
    if (!heads) {
      const plan = getPlan();
      if (!plan) return true;
      const starts = new Set<number>();
      eachStatement(plan, (s) => {
        if (!s.span) return;
        if (s.kind === "furniture") starts.add(s.span.start);
        if (s.kind === "error") {
          // A failed header can swallow several statements. Recover inner
          // heads too, except where a clause or operator takes a value.
          for (const i of errorTokens(tokens, s.span)) {
            const t = tokens[i]!;
            if (!isIdentTok(t, "furniture")) continue;
            const prev = tokens[i - 1];
            if (
              t.start === s.span.start ||
              !prev ||
              prev.type === "string" ||
              !RECOVERY_PREFIXES.has(prev.value) ||
              (isIdentTok(prev, "in") && !isNamed(tokens, i, NAMING))
            )
              starts.add(t.start);
          }
        }
      });
      heads = starts;
    }
    return heads.has(tokens[start]!.start);
  };
}

const JAMB_HELP =
  "Measure from the named mark to the near jamb. The hinge can be at either end. With `face`, start at the wall face towards the opening. With an opening id, measure outwards from its .start or .end in the target run.";

function openingLead(s: Statement | null | undefined) {
  if (s?.kind === "door" || s?.kind === "opening" || s?.kind === "window")
    return s.attach ?? ("between" in s ? s.between : undefined);
}

/** Probe the proposed phrase in the actual opening slot. This keeps a length
 * expression, a datum, and an unrelated use of `from` distinct. */
function jambItem(
  items: CompletionItem[],
  source: string,
  tokens: Token[],
  i: number,
  offset: number,
  registry: Registry,
): CompletionItem | undefined {
  const origin = isIdentTok(tokens[i], "from");
  const to = isIdentTok(tokens[i], "to");
  const mark = i - (to ? 1 : 0);
  const from = origin ? i : mark - (isIdentTok(tokens[mark - 1], "face") ? 2 : 1);
  if (!isIdentTok(tokens[from], "from")) return;
  const next = tokens[i + 1];
  const after = next?.type === "ident" && inTok(next, offset) ? tokens[i + 2] : next;
  if (isIdentTok(after, "to") || isIdentTok(after, "jamb") || isIdentTok(after, "face")) return;
  const label = origin ? "face" : to ? "jamb" : "to jamb";
  const extra = origin ? "probe.start to jamb" : label;
  const end = tokens[i]!.end;
  const probe =
    source.slice(0, end) +
    " " +
    extra +
    (isIdentTok(after, "width") ? "" : " width 800") +
    " " +
    source.slice(after?.start ?? source.length);
  const { plan } = parseUnmemoised(probe, registry);
  const at = tokens[from]!.start;
  const pos = plan && openingLead(nodeAt(plan, at).stmt)?.pos;
  if (!plan || pos?.kind !== "from" || pos.jamb?.span.start !== at) return;
  if (origin) {
    for (const id of jambNames(plan, pos, registry))
      for (const end of ["start", "end"]) {
        const name = `${id}.${end}`;
        items.push({ label: name, kind: "variable", insertText: name + " to jamb" });
      }
  }
  return { label, kind: "keyword", doc: JAMB_HELP };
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

/** The optional colour follows the id or label on its line. A string already after the
 * word under the caret supplies the colour. Never insert a second clause or overwrite a label. */
function zoneFillItem(
  source: string,
  tokens: Token[],
  anchor: number,
  offset: number,
  registry: Registry,
  open: Token | undefined,
): CompletionItem | undefined {
  // At a closing quote the label is complete, unlike an identifier touching the caret.
  const touching = tokens[anchor + 1];
  if (touching?.type === "string" && touching.end === offset) anchor++;
  const last = tokens[anchor];
  const id = last?.type === "string" ? anchor - 1 : anchor;
  if (!last || !isIdentTok(tokens[id - 1], "zone") || !isIdentTok(tokens[id])) return;
  if (tokens[id]!.value.includes(".") || source.slice(last.end, offset).includes(sourceLineBreak(source))) return;
  const next = tokens[anchor + 1];
  const typing = next?.type === "ident" && inTok(next, offset);
  if (!typing && next && next.start < offset) return;
  const after = typing ? tokens[anchor + 2] : next;
  if (isIdentTok(after, "fill") || after?.type === "equals" || after?.type === "lparen") return;
  if (after?.type === "string" && !/^#[0-9a-f]{6}$/i.test(after.value)) return;
  // A line break can precede a room id in `door between … zone and`, and two statements
  // can share a line. Prefer the statement start, even for an unfinished zone header.
  const before = tokens[id - 2];
  if (before && before.type !== "lcurly" && before.type !== "rcurly") {
    const { plan } = parseForEditor(source, registry);
    const zone = tokens[id - 1]!;
    const stmt = plan && nodeAt(plan, zone.start).stmt;
    if (stmt?.span?.start !== zone.start) {
      // A broken outer header can swallow a whole block. Fall back to the line boundary
      // only if the error contains the opener. Even then, `between` or `and` can name a room.
      if (stmt?.kind !== "error" || !stmt.span || !open || stmt.span.start >= open.start) return;
      if (before.line === zone.line || isNamed(tokens, id - 1, NAMING)) return;
    }
  }
  const clause = 'fill "#b9d9fa"';
  return {
    label: "fill",
    kind: "keyword",
    detail: clause,
    doc: 'Quote # and six hex digits, as in `fill "#b9d9fa"`. Only the innermost written zone controls an `outdoor` surface. Wrap `place` in the zone to include its surfaces outside nested zones.',
    insertText: (last.end === offset ? " " : "") + (after?.type === "string" ? "fill" : clause),
  };
}

/** `1700 × 700 mm`, or null when the family has no conventional footprint. */
function footprintText(category: string): string | null {
  const fp = defaultFootprint(category);
  return fp ? `${fp.along} × ${fp.depth} mm` : null;
}

/** Probe the clause with a word in place of the unfinished kind. The parser distinguishes a
 *  real `allow` from a binding, a depth expression or the piece's own category. */
function allowItems(
  source: string,
  tokens: Token[],
  anchor: number,
  offset: number,
  registry: Registry,
): { items: CompletionItem[]; beforeWithin: boolean } | undefined {
  const kw = tokens[anchor];
  if (!kw || !isIdentTok(kw, "allow") || /[\r\n]/.test(source.slice(kw.end, offset))) return;
  const next = tokens[anchor + 1];
  if (next?.type === "equals" || next?.type === "lparen") return;
  // In `allow |within 600` the keyword starts the limit and must survive both the probe and the edit.
  const beforeWithin = next?.start === offset && isIdentTok(next, "within");
  const end = !beforeWithin && next?.type === "ident" && inTok(next, offset) ? next.end : offset;
  const probe = source.slice(0, kw.end) + " _ " + source.slice(end);
  const { plan } = parseForEditor(probe, registry);
  const stmt = plan && nodeAt(plan, kw.start).stmt;
  if (stmt?.kind !== "furniture" || !stmt.clear) return;
  for (const zone of [...CLEAR_ZONES, "corners"] as const) {
    const list = stmt.clear[`${zone}Allow`];
    if (!list?.some((a) => a.span.start === kw.start)) continue;
    const used = new Set<string>();
    for (const a of list) {
      const family = canonicalFixture(a.kind);
      if (family && a.span.start !== kw.start) used.add(family);
    }
    return { items: fixtureCategoryItems(used, beforeWithin), beforeWithin };
  }
}

/** What each word after a furniture `clear` asks to keep free. */
const CLEAR_DOCS = {
  front: "A depth in mm in front: `clear front 750`.",
  sides: "A depth in mm at each side: `clear sides 750`.",
  left: "A depth in mm on the piece's own left: `clear left 750`.",
  right: "A depth in mm on the piece's own right: `clear right 750`.",
  corners: "Where `front` meets each side written. It takes no depth of its own.",
} as const;

/** The words that may follow a furniture's `clear`, less those the statement has. A word that parses stands in for
 *  the unfinished one, so a binding `clear` or a room's `clear` opens no slot. */
function clearItems(
  source: string,
  tokens: Token[],
  anchor: number,
  offset: number,
  registry: Registry,
): CompletionItem[] | undefined {
  const kw = tokens[anchor];
  const next = tokens[anchor + 1];
  if (!kw || !isIdentTok(kw, "clear") || next?.type === "equals" || next?.type === "lparen") return;
  if (/[\r\n]/.test(source.slice(kw.end, offset))) return;
  const rest = source.slice(next?.type === "ident" && inTok(next, offset) ? next.end : offset);
  const word = /^[ \t]*[\d(]/.test(rest) ? "front" : "corners";
  const { plan } = parseForEditor(`${source.slice(0, kw.end)} ${word} ${rest}`, registry);
  const stmt = plan && nodeAt(plan, kw.start).stmt;
  const c = stmt?.kind === "furniture" ? stmt.clear : undefined;
  const mine = (span: Span | undefined): boolean => span?.start === kw.start;
  if (!c || !(mine(c.dupSpan) || mine(c.corners?.span) || mine(c.frontSpan))) return;
  const has = (w: keyof typeof CLEAR_DOCS): boolean =>
    w === "corners" ? c.corners !== undefined && !mine(c.corners.span) : c[w] !== undefined && !mine(c[`${w}Span`]);
  return ([...CLEAR_ZONES, "corners"] as const)
    .filter(
      (w) =>
        !has(w) && !(w === "sides" ? has("left") || has("right") : w !== "front" && w !== "corners" && has("sides")),
    )
    .map((label) => ({ label, kind: "enum", doc: CLEAR_DOCS[label] }));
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
 * The list is a suggestion. After `allow`, omit reserved words and families already named in this zone.
 */
function fixtureCategoryItems(used?: ReadonlySet<string>, beforeWithin = false): CompletionItem[] {
  const words = used ? ALLOW_KINDS.filter((word) => !used.has(canonicalFixture(word) ?? word)) : FIXTURE_CATEGORIES;
  return words.map((word) => {
    const canon = canonicalFixture(word);
    const alias = canon !== undefined && canon !== word ? canon : null;
    const spec = fixtureSpec(word);
    const fp = footprintText(word);
    const facts: string[] = [];
    if (alias) facts.push(`another name for \`${alias}\` — one family, one symbol`);
    if (fp) facts.push(`default footprint ${fp}, so any placement may omit \`size\``);
    if (spec?.requiresWall) facts.push("needs a wall behind it (supply / waste / venting)");
    if (spec?.directional)
      facts.push(
        spec.servedAtBack
          ? "drawn with the side visitors come to along its back"
          : "has a back worth turning to a wall",
      );
    if (spec?.underlay) facts.push("lies flat and is walked over rather than round");
    if (spec?.overhead) facts.push("hangs above the plan's cut plane, and draws dashed");
    if (spec?.clearanceMm) facts.push(`wants ${spec.clearanceMm} mm of clear floor in front`);
    for (const zone of spec?.zones ?? []) facts.push(`counts as the ${zone} fixture such a room needs`);
    if (hasFixtureGlyph(word)) facts.push("drawn as a plan symbol, so a `label` on it is not drawn");
    const detail = [alias ? `= ${alias}` : null, fp].filter((x): x is string => x !== null).join(" · ");
    return {
      label: word,
      kind: "enum" as const,
      ...(used ? { insertText: beforeWithin ? `${word} ` : word } : {}),
      detail: detail === "" ? undefined : detail,
      doc: [
        `**${word}** — a catalogued fixture category.`,
        facts.map((f) => `- ${f}`).join("\n"),
        used
          ? "Allow this family in the clear zone. You can also name a custom furniture kind."
          : "Any word is legal here; an uncatalogued one draws as a labelled rectangle.",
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

type CompletionPlace = "piece" | "clause" | { open: Token; blocks: number[] } | null;

/**
 * In a block `stair`: `piece`, where a `flight` or `landing` goes next (just inside the `{`,
 * after a piece's dimensions or in the word that starts one), or `clause`, where only an
 * expression goes. Otherwise the innermost opening brace and whether it is nested, or null outside a block.
 * Scan the tokens directly because `inTok` reads a cursor just after any token as still typing it, and just after a
 * `{` or a dimension nothing is being typed.
 */
function completionPlace(tokens: Token[], offset: number): CompletionPlace {
  const stack: number[] = [];
  let anchor = -1;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "eof" || t.end > offset || (t.type === "ident" && t.end === offset)) break;
    anchor = i;
    if (t.type === "lcurly") stack.push(i);
    else if (t.type === "rcurly") stack.pop();
  }
  const open = stack.at(-1);
  if (open === undefined) return null;
  if (!opensStairBlock(tokens, open)) return { open: tokens[open]!, blocks: stack };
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

const STATEMENTS = new Set(STATEMENT_STARTS);
const OPERATORS = new Set(exprContinuations(true));
const VALUE_PREFIXES = new Set(["=", "(", ",", "!", ...OPERATORS]);
const NAME_PREFIXES = new Set(["datum", "let", "for", "if", "while", "in", "on", "against", "place"]);

/** Whether the word at `i` is the name or value the word before it takes: `on <wall>`, `in <room>`. The
 *  `in` of a door's `swing in` takes none, so what follows it begins a clause or a statement (RM9.931).
 *  A loop variable, a category and an id can be called `swing` too. */
function isNamed(tokens: Token[], i: number, prefixes: ReadonlySet<string>): boolean {
  const before = tokens[i - 1];
  if (before?.type !== "ident" || !prefixes.has(before.value)) return false;
  if (before.value !== "in" || !isIdentTok(tokens[i - 2], "swing")) return true;
  const lead = tokens[i - 3];
  return (
    lead?.type === "equals" ||
    isIdentTok(lead, "for") ||
    isIdentTok(lead, "furniture") ||
    isIdentTok(tokens[idAt(tokens, i - 5) - 3], "furniture")
  );
}

/** An unfinished declaration can lack its name, number or parameter list.
 * Exclude uses as values, including `if level - 1`, but keep negative storeys. */
function idHeader(tokens: Token[], i: number): boolean {
  const prev = tokens[i - 1];
  if (prev && prev.type !== "string" && (VALUE_PREFIXES.has(prev.value) || isNamed(tokens, i, NAME_PREFIXES)))
    return false;
  const next = tokens[i + 1]!;
  if (next.type === "minus" && isIdentTok(tokens[i], "level") && tokens[i + 2]?.type === "number") return true;
  return next.type === "string" || (next.type !== "equals" && next.type !== "lparen" && !OPERATORS.has(next.value));
}

/**
 * Every authored room and wall id and every wall category word in `tokens`, with the body it is
 * visible in, and the body enclosing `offset`. Read off the TOKENS, not the AST: completion runs on
 * the source being typed, which mostly does not parse. A `component` body and a `level` body are
 * each their own id space. A declaration is the
 * statement's shape, wherever it stands on its line: `room id=<a>`, `wall id=<w>`, `wall <category>
 * id=<w>` or `wall <category> thickness`, the category on the `wall`'s own line; never after `set`
 * or `against`. One pass, so the cost is linear in the tokens.
 */
function declaredNames(
  source: string,
  tokens: Token[],
  offset: number,
  blocks: number[],
): { names: Declared[]; scope: number } {
  // In a mixed file the lexer counts LF, while LSP counts lone CR too.
  // Walk those extra breaks once, in declaration order.
  const breaks = source.includes("\n") ? source.matchAll(/\r(?!\n)/g) : undefined;
  let nextCR = breaks?.next().value;
  let extra = 0;
  const lineOf = (t: Token) => {
    while (nextCR && nextCR.index < t.start) {
      extra++;
      nextCR = breaks?.next().value;
    }
    return t.line + extra;
  };
  const names: Declared[] = [];
  const stack: number[] = []; // per open `{`: the body it belongs to, or -1
  let header: { level: boolean; depth: number; arms: number } | undefined;
  let stair = -1; // the id of the last stair statement a door may name a landing of, until one is seen
  let scope = -1;
  const enclosing = new Set(blocks);
  let inactiveDepth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t.type === "eof") break;
    const current = stack[stack.length - 1] ?? -1;
    const prev = tokens[i - 1];
    if (t.type === "ident") {
      const next = tokens[i + 1]!;
      // Keywords are legal as component names and parameters. Neither a
      // parameter nor a value in a level clause starts another statement.
      const parameter =
        header &&
        !header.level &&
        (isIdentTok(prev, "component") || prev?.type === "lparen" || prev?.type === "comma") &&
        (next.type === "lparen" || next.type === "comma" || next.type === "rparen" || next.type === "lcurly");
      const value =
        header?.level &&
        prev &&
        prev.type !== "string" &&
        (VALUE_PREFIXES.has(prev.value) ||
          prev.type === "lcurly" ||
          ["height", "slab", "clear", "if"].includes(prev.value));
      if (header && value) {
        if (t.value === "if") header.arms += 2;
      } else if (!parameter) {
        if ((t.value === "component" || t.value === "level") && idHeader(tokens, i))
          header = { level: t.value === "level", depth: stack.length, arms: 0 };
        else if (
          header &&
          !(header.level && t.value === "height") &&
          (STATEMENTS.has(t.value) || BUILTIN_REGISTRY.byKeyword.has(t.value))
        )
          header = undefined;
      }
    }
    if (t.type === "lcurly") {
      // Authors still need the declarations of the false arms they are editing.
      if (!inactiveDepth && isIdentTok(prev, "false") && isIdentTok(tokens[i - 2], "if") && !enclosing.has(i))
        inactiveDepth = stack.length + 1;
      if (header && header.arms > 0) {
        header.arms--;
        stack.push(current);
      } else {
        stack.push(header ? i : current);
        header = undefined;
      }
    } else if (t.type === "rcurly") {
      if (header && stack.length <= header.depth) header = undefined;
      if (stack.length === inactiveDepth) inactiveDepth = 0;
      stack.pop();
    } else if (inactiveDepth) continue;
    else if (isIdentTok(t, "stair") && prev?.type !== "equals") {
      stair = idAt(tokens, i + 1);
    } else if (isIdentTok(t, "down") && isIdentTok(prev, "dir")) stair = -1;
    else if (stair >= 0 && isIdentTok(t, "landing") && tokens[i + 1]?.type === "ident") {
      const id = tokens[stair]!;
      names.push({ name: id.value, what: "stair", line: lineOf(id), scope: current, at: i });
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
      if (id >= 0) names.push({ name: tokens[id]!.value, what, line: lineOf(t), scope: current, at: i });
      if (isCategory) names.push({ name: word!.value, what: "category", line: t.line, scope: current, at: i });
    } else if (isIdentTok(t, "walls") && isIdentTok(tokens[i + 1], "from") && isIdentTok(tokens[i + 2], "rooms"))
      for (const c of DERIVED_WALL_CATEGORIES)
        names.push({ name: c, what: "category", line: t.line, scope: current, at: i });
    if (t.end <= offset) scope = stack[stack.length - 1] ?? -1;
  }
  return { names, scope };
}

/** Find the statement owning a reference slot even after other statements on
 * this line. A room, wall or category named `door` is still a value. */
const REFERENCE_HEADS = new Set(["room", "roof", "door", "window", "opening", "furniture", "for", "keep"]);
const NAMING = new Set(["wall", "on", "into", "between", "and", "in", "against"]);
// Words and punctuation before a value or name inside a recovered statement.
const RECOVERY_PREFIXES = new Set([...VALUE_PREFIXES, ...NAME_PREFIXES, ...NAMING, ...ATTRIBUTE_KEYWORDS, ":", "x"]);

/** The opening token of each completed group before a reference. Missing
 * parentheses are common during editing and must not hide a statement head. */
function groupOpeners(tokens: Token[], start: number, end: number): Map<number, number> {
  const stack: number[] = [];
  const pairs = new Map<number, number>();
  for (let i = start; i <= end; i++) {
    const type = tokens[i]!.type;
    if (type === "lparen" || type === "lbracket" || type === "lcurly") stack.push(i);
    else if (type === "rparen" || type === "rbracket" || type === "rcurly") {
      const open = stack.at(-1);
      if (open === undefined) continue;
      const left = tokens[open]!.type;
      if (
        (type === "rparen" && left === "lparen") ||
        (type === "rbracket" && left === "lbracket") ||
        (type === "rcurly" && left === "lcurly")
      ) {
        pairs.set(i, open);
        stack.pop();
      }
    }
  }
  return pairs;
}

function referenceHead(
  tokens: Token[],
  anchor: number,
  closesFurniturePrefix: (j: number) => boolean,
  zoneStart?: number,
): { at: number; placed: boolean } {
  let placed = false;
  let pairs: Map<number, number> | undefined;
  let line = tokens[anchor]!.line;
  const first = (zoneStart ?? -1) + 1;
  for (let i = anchor - 1; i >= first; i--) {
    const t = tokens[i]!;
    if (zoneStart === undefined && t.line !== line) break;
    if (t.type === "lcurly") break;
    if (t.type === "rcurly" || t.type === "rparen" || t.type === "rbracket") {
      pairs ??= groupOpeners(tokens, first, i);
      const open = pairs.get(i);
      // A bare closing block ends the preceding statement. A pair of
      // conditional arms can instead stand directly in a width or size.
      if (
        t.type === "rcurly" &&
        (open === undefined || !(isIdentTok(tokens[open - 1], "else") || isIdentTok(tokens[i + 1], "else")))
      )
        break;
      if (open !== undefined) {
        i = open;
        line = tokens[open]!.line;
      }
      continue;
    }
    if (t.type !== "ident") continue;
    const before = tokens[i - 1];
    if (
      before?.type === "equals" ||
      isIdentTok(before, "for") ||
      closesFurniturePrefix(i - 1) ||
      isNamed(tokens, i, NAMING)
    )
      continue;
    if (REFERENCE_HEADS.has(t.value)) return { at: i, placed };
    placed ||= ["on", "at", "between", "width"].includes(t.value);
  }
  return { at: -1, placed };
}

/**
 * What the word at `offset` names when it is a reference to a room or a wall of this file, or null:
 * `rooms`; `walls` (a wall id or category); `roofWalls` (wall ids only); `on` (a wall, or a
 * room for `<room>.<edge>`); `landings` (a door's `on <stair>.landing`); or `against` (the `wall` keyword, then the rooms). `anchor` is the last
 * token closed before the cursor. A blank new line ends the slot, but an edge
 * or a second room written on the next line still belongs to its selector.
 */
function referenceSlot(
  tokens: Token[],
  anchor: number,
  { at, placed }: ReturnType<typeof referenceHead>,
): "rooms" | "walls" | "roofWalls" | "on" | "landings" | "against" | null {
  const t = tokens[anchor]!;
  const head = tokens[at];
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
      // A door's second `on` names a stair landing.
      return placed && isIdentTok(head, "door") ? "landings" : opening ? "on" : null;
    case "wall":
      if (isIdentTok(head, "roof") && isIdentTok(tokens[at + 1], "overhang")) return "roofWalls";
      return isIdentTok(tokens[anchor - 1], "against") || opening ? "walls" : null;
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

/** The `around` or `except` whose list of rooms goes on after the token at `anchor`, or undefined. A
 *  bracket ends the list of `around`; that of `except` ends at the body's next clause or its line. */
function roomList(tokens: Token[], anchor: number): number | undefined {
  let i = anchor;
  while (isIdentTok(tokens[i]) && !(BODY_CLAUSES as readonly string[]).includes(tokens[i]!.value)) i--;
  if (tokens[i]?.type === "lbracket") return isIdentTok(tokens[i - 1], "around") ? i - 1 : undefined;
  return i < anchor && isIdentTok(tokens[i], "except") && tokens[i]!.line === tokens[anchor]!.line ? i : undefined;
}

/**
 * The completion list of a reference slot (see {@link referenceSlot}): the room and wall ids this
 * file declares where the cursor can see them (a `component` or `level` body its own, the plan its
 * own), wall ids first after `on`, and after a `wall` clause the wall categories the file uses; the
 * room a relational `room` statement declares is not its own neighbour. An id is a `variable` (a name
 * the plan binds) and a category an `enum` (a word from a vocabulary): a new {@link COMPLETION_KINDS}
 * member is a public-surface commitment bought for an icon.
 */
function referenceItems(
  source: string,
  tokens: Token[],
  anchor: number,
  offset: number,
  blocks: number[],
  closesFurniturePrefix: (j: number) => boolean,
): CompletionItem[] | null {
  // An unfinished list belongs to its wall selector. A comma or opening
  // parenthesis touching the caret is already complete, even without a space.
  const next = tokens[anchor + 1];
  let start = next?.end === offset && (next.type === "comma" || next.type === "lparen") ? anchor + 1 : anchor;
  while (tokens[start]?.type === "comma" && tokens[start - 1]?.type === "ident") start -= 2;
  const list = tokens[start]?.type === "lparen" && isIdentTok(tokens[start - 1], "wall");
  const rooms = list ? undefined : roomList(tokens, anchor);
  const selector = list ? start - 1 : (rooms ?? anchor);
  const t = tokens[selector];
  if (t?.type !== "ident") return null;
  const wrapped = !list && rooms === undefined && /[\r\n]/.test(source.slice(t.end, offset));
  if (wrapped && !(["against", "on", "and"].includes(t.value) && next?.type === "ident" && inTok(next, offset)))
    return null;
  let head = referenceHead(tokens, selector, closesFurniturePrefix);
  // The selector itself can start a new line after the overhang.
  if (t.value === "wall" && head.at < 0) {
    const wrapped = referenceHead(tokens, selector, closesFurniturePrefix, -1);
    if (isIdentTok(tokens[wrapped.at], "roof")) head = wrapped;
  }
  const slot = referenceSlot(tokens, selector, head);
  if (slot === null || (list && slot !== "roofWalls")) return null;
  const { names, scope } = declaredNames(source, tokens, offset, blocks);
  // `room id=study right-of ▸`: the room being declared is not its own neighbour.
  const relational = ["right-of", "left-of", "below", "above"].includes(t.value);
  const own = relational ? names.find((d) => d.what === "room" && d.at === head.at)?.name : undefined;
  const exclude = t.value === "and" ? tokens[selector - 1]?.value : own;
  const listed = new Set([
    exclude,
    ...tokens.slice(selector + 1, rooms === undefined ? 0 : anchor + 1).map((r) => r.value),
  ]);
  const visible = names.filter((d) => d.scope === scope && !(d.what === "room" && listed.has(d.name)));
  const of = (what: Declared["what"]): CompletionItem[] =>
    visible
      .filter((d) => d.what === what)
      .map((d) =>
        what === "category"
          ? { label: d.name, kind: "enum" as const, detail: "wall category" }
          : { label: d.name, kind: "variable" as const, detail: `${what} · line ${d.line}` },
      );
  const items =
    slot === "rooms" || (slot === "against" && wrapped && next?.value.includes("."))
      ? of("room")
      : slot === "roofWalls"
        ? of("wall")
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

/** Where `offset` stands in a string: `text`, its own words; `expr`, inside a `{…}` of it; null
 *  outside one. `\\{` and `\\}` are the characters themselves. */
function textAt(tokens: Token[], offset: number): "text" | "expr" | null {
  // Inside an unterminated string is everywhere after its quote.
  const t = tokens.find((t) => t.type === "string" && offset > t.start && offset <= t.start + 1 + (t.raw?.length ?? 0));
  if (!t) return null;
  let depth = 0;
  let start = 0;
  const raw = t.raw!.slice(0, offset - t.start - 1);
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "\\" && depth === 0) i++;
    else if (raw[i] === "{") {
      if (depth === 0) start = i + 1;
      depth++;
    } else if (raw[i] === "}" && depth > 0) depth--;
  }
  if (depth === 0) return "text";
  // Match parseTemplate's fragment lexer, with the caret as the end of input.
  if (raw.includes("#", start) && lex(raw.slice(start), true).comments.at(-1)?.span.end === raw.length - start)
    return "text";
  return "expr";
}

/**
 * What the parser would read after `before` (RM9.931): two words that are in no list stand there instead,
 * and the report on the first says. `begins`: a statement begins there. `expected`: the words and tokens that
 * may stand there, undefined where the report lists none or cuts its list. Null where the first word was
 * read as a name or a value.
 */
function probe(before: string, registry: Registry): { begins: boolean; expected?: string[]; code?: string } | null {
  const at = before.length + 1;
  const d = parseUnmemoised(`${before} _ _ `, registry).diagnostics.find((d) => (d.expectedAt ?? d.span?.start) === at);
  if (!d) return null;
  return {
    begins: d.message === 'Unknown statement "_"',
    ...(d.expected && !d.expectedMore ? { expected: d.expected } : {}),
    ...(d.code ? { code: d.code } : {}),
  };
}

/** Where the word at the caret begins, or the caret itself. */
function wordStart(tokens: Token[], anchor: number, offset: number): number {
  const typed = tokens[anchor + 1];
  return typed?.type === "ident" && inTok(typed, offset) ? typed.start : offset;
}

/** The words that begin a statement in the block at the caret, a contextual element's (`route`) too: the
 *  parser lists it nowhere, for its word alone begins nothing. Undefined where no statement begins. */
function statementsAt(before: string, registry: Registry): ReadonlySet<string> | undefined {
  const expected = probe(before, registry)?.expected;
  if (!expected?.includes("room")) return undefined;
  const starts = new Set(expected);
  // A strip takes rooms alone.
  if (!starts.has("let")) return starts;
  const scope = { block: true, component: !starts.has("roof") };
  for (const def of registry.order) if (def.contextual && elementOpens(def, scope)) starts.add(def.keyword);
  return starts;
}

/** The index of the word that leads the setting whose own braces open at `open` (`title {`, `style room {`,
 *  `sheet text {`), or -1. The caller has ruled out a block of statements. */
function settingLead(tokens: Token[], open: number): number {
  for (let i = open - 1; i >= open - 2; i--)
    if (isIdentTok(tokens[i]) && SETTING_BLOCKS.has(tokens[i]!.value) && tokens[i - 1]?.type !== "equals") return i;
  return -1;
}
const SETTING_BLOCKS = new Set(PLAN_SETTING_KEYWORDS.map((k) => k.split(" ")[0]!));
const TOKENS = new Set<string>(Object.values(TOKEN_TEXT));

/** What a setting's own block takes after `before`, its text up to the caret: its fields, or the words of a
 *  field's closed list; null where a value goes that an expression may give. */
function fieldsAt(tokens: Token[], lead: number, before: string, registry: Registry): string[] | null {
  const setting = tokens[lead]!.value;
  const found = probe(`plan "" { ${before}`, registry);
  if (!found) return null;
  // These three report an unknown key, or cut their list, so the keys come from the table the parser reads.
  if (found.code === "W_UNKNOWN_THEME_KEY") return themeKeys();
  if (found.code === "W_UNKNOWN_STYLE_KEY") return Object.keys(STYLE_KEYS[tokens[lead + 1]!.value] ?? {});
  if (setting === "sheet" && !found.expected) return [...sheetTextKeys()];
  const { expected } = found;
  const words = expected?.filter((w) => !TOKENS.has(w));
  if (!expected || !words) return null;
  const closed =
    expected.includes(TOKEN_TEXT.rcurly) || expected.every((w) => !TOKENS.has(w) || w === TOKEN_TEXT.string);
  return closed ? words : null;
}

/** The parameters of the value function whose body is being typed at `anchor`: until its first value is
 *  complete the parser keeps no `let` to read them from (RM9.931). Whether the body goes on at the caret is
 *  asked of the parser, by a name written there: read as a part of the `let`, or as the next statement. */
function bodyParams(a: Analysis, tokens: Token[], anchor: number, source: string): Binding[] {
  let i = anchor;
  const closers: string[] = [];
  let depth = 0;
  for (; i >= 0 && !isIdentTok(tokens[i], "let"); i--) {
    const { type } = tokens[i]!;
    if (type === "rparen" || type === "rbracket" || type === "rcurly") depth++;
    else if (type === "lparen" || type === "lbracket" || type === "lcurly") {
      if (depth > 0) depth--;
      // An `if` without its `else` is no value.
      else closers.push(type === "lparen" ? ")" : type === "lbracket" ? "]" : "} else { 0 }");
    }
  }
  const [head, name] = [tokens[i], tokens[i + 1]];
  if (!head || !isIdentTok(name) || tokens[i + 2]?.type !== "lparen") return [];
  const { stmt } = nodeAt(a.plan, head.start);
  if (stmt?.kind === "let" && (stmt.span?.end ?? 0) < tokens[anchor]!.start) return [];
  const params: Token[] = [];
  let j = i + 3;
  for (; isIdentTok(tokens[j]); j += tokens[j + 1]?.type === "comma" ? 2 : 1) params.push(tokens[j]!);
  if (tokens[j]?.type !== "rparen" || tokens[j + 1]?.type !== "equals" || anchor <= j) return [];
  const before = `plan "" { ${source.slice(head.start, tokens[anchor]!.end)} `;
  const body = parseUnmemoised(`${before}_ ${closers.join("")} }`).plan?.body[0];
  if (body?.kind !== "let" || (body.span?.end ?? 0) <= before.length) return [];
  return params.map((p) => ({
    name: p.value,
    nameSpan: { start: p.start, end: p.end },
    kind: "param",
    detail: `parameter ${p.value} of ${name!.value}`,
  }));
}

/**
 * Completion items in scope at `offset`: none in a comment or a string's own text, and in its
 * `{…}` the words of an expression alone.
 *
 * Where a reference to a room or a wall goes (`door between ▸`, `window on ▸`, `swing into ▸`,
 * `furniture … in ▸`, `against wall ▸`, …) it returns this file's ids and nothing else (see
 * {@link referenceItems}).
 *
 * A zone header offers `fill` with a quoted colour after the id or label.
 * A furniture's `clear` offers the zones it has not written yet.
 * A schedule subject offers its optional modifier alongside the next statement. In a `furniture` or `allow` slot it
 * returns the fixture vocabulary and nothing else (see {@link furniturePrefixes}), and in a
 * block `stair` its two pieces, or inside a piece the words of an expression, and no statement
 * (see {@link completionPlace}). The full set is returned mid-word too — both shipped clients
 * filter by the typed prefix themselves (VS Code's handler maps items 1:1 with no `filterText`,
 * and the playground's CodeMirror source anchors the popup at the matched word's start with a
 * `validFor` pattern), so narrowing here would only fight them. An editor can request the
 * identifier span with `onWord`, reusing this same tokenization for its replacement range.
 */
export function completion(
  source: string,
  offset: number,
  registry: Registry = BUILTIN_REGISTRY,
  onWord?: (start: number, end: number) => void,
): CompletionItem[] {
  offset = Math.min(offset, source.length);
  const { tokens, comments } = lex(source);
  if (comments.some((c) => offset > c.span.start && offset <= c.span.end)) return [];
  const text = textAt(tokens, offset);
  if (text === "text") return [];
  const caret = offset;
  // `s1.` with nothing after its dot is still the word `s1.landing` begins.
  if (source[offset - 1] === "." && tokens.some((t) => t.type === "ident" && t.end === offset - 1)) offset--;
  // Zone, fixture and stair slots replace the general list. A schedule modifier is optional, so it adds one item.
  const anchor = completionAnchor(tokens, offset);
  const allowed = text ? undefined : allowItems(source, tokens, anchor, offset, registry);
  if (onWord) {
    const token = tokens[anchor + 1];
    const word = text ? wordAt(source, caret) : token?.type === "ident" && inTok(token, offset) ? token : undefined;
    if (allowed?.beforeWithin) onWord(caret, caret);
    else if (word) onWord(word.start, Math.max(word.end, caret));
  }
  if (allowed) return allowed.items;
  const place = text ? "clause" : completionPlace(tokens, offset);
  const scope = typeof place === "object" ? place : null;
  const isSchedule = (i: number) => isIdentTok(tokens[i], "schedule") && tokens[i - 1]?.type !== "equals";
  if (!text) {
    const clear = clearItems(source, tokens, anchor, offset, registry);
    if (clear) return clear;
    const fill = zoneFillItem(source, tokens, anchor, offset, registry, scope?.open);
    if (fill) return [fill];
    if (isSchedule(anchor)) return SCHEDULE_SUBJECTS.map((label) => ({ label, kind: "keyword" }));
    const closesFurniturePrefix = furniturePrefixes(tokens, () => parseForEditor(source, registry).plan);
    if (closesFurniturePrefix(anchor)) return fixtureCategoryItems();
    if (place === "piece") return [...STAIR_PIECE_ITEMS];
    const refs = referenceItems(source, tokens, anchor, offset, scope?.blocks ?? [], closesFurniturePrefix);
    if (refs !== null) return refs;
  }

  const items: CompletionItem[] = [];
  const head =
    isIdentTok(tokens[anchor]) && tokens[anchor - 1]?.type === "equals" && isIdentTok(tokens[anchor - 2], "id")
      ? anchor - 3
      : anchor;
  if (
    !text &&
    isIdentTok(tokens[head], "room") &&
    tokens[head - 1]?.type !== "equals" &&
    !source.slice(tokens[anchor]!.end, offset).includes(sourceLineBreak(source))
  ) {
    items.push({
      label: "from walls at",
      insertText: "from walls at (1000, 1000)",
      kind: "keyword",
      doc: "Put a point inside a room enclosed by horizontal and vertical walls.",
    });
  }
  const jamb = !text && jambItem(items, source, tokens, anchor, offset, registry);
  if (jamb) items.push(jamb);
  const dims = (i: number) => isIdentTok(tokens[i], "dims") && tokens[i - 1]?.type !== "equals";
  if (!text && dims(anchor)) items.push({ label: "auto", kind: "keyword" });
  if (!text && dims(anchor - 1) && isIdentTok(tokens[anchor], "auto"))
    for (const mode of AUTO_DIMS_MODES) items.push({ label: mode, kind: "keyword" });
  if (
    !text &&
    dims(anchor - 2) &&
    isIdentTok(tokens[anchor - 1], "auto") &&
    isIdentTok(tokens[anchor], "rooms") &&
    !source.slice(tokens[anchor]!.end, offset).includes(sourceLineBreak(source))
  )
    items.push({ label: "clear", kind: "keyword", doc: "Add face-to-face sizes to rectangular room labels." });
  if (isSchedule(anchor - 1)) {
    for (const [subject, label] of Object.entries(SCHEDULE_MODIFIERS))
      if (isIdentTok(tokens[anchor], subject)) items.push({ label, kind: "keyword" });
  }

  // A recovered statement ends at its last token. Keep the gap to the caret on this line.
  let start = caret;
  while (source[start - 1] === " " || source[start - 1] === "\t") start--;
  const a = analyze(source, registry, { start, end: caret }, tokens);
  // An element's own braces (e.g. a wall path) keep the general list. Only a nested
  // statement body has its own scope. Its opener stays in the tree even at an unfinished EOF.
  const block = a && scope && scope.blocks.length > 1 ? nodeAt(a.plan, scope.open.start) : undefined;
  const nested = block && (block.component || block.path.some((s) => statementBodies(s).length > 0));
  const at = wordStart(tokens, anchor, offset);
  let lead = block && !nested ? settingLead(tokens, scope!.blocks[1]!) : -1;
  // A setting is no statement of the tree, but for an unfinished one. `strip … height 3000 {` is.
  if (lead >= 0 && block!.stmt && block!.stmt.span?.start !== tokens[lead]!.start) lead = -1;
  if (lead >= 0) {
    const fields = fieldsAt(tokens, lead, source.slice(tokens[lead]!.start, at), registry);
    if (fields) return [...new Set(fields)].map((label) => ({ label, kind: "keyword" }));
  }
  const asked = nested || block?.stmt?.kind === "strip" || block?.stmt?.kind === "error";
  const starts = lead >= 0 ? new Set<string>() : asked ? statementsAt(source.slice(0, at), registry) : undefined;
  // `else` and a loop's `in` begin no statement, and `sheet text` is the plan's alone.
  // A strip reads `strip` only to refuse it.
  const begins = (word: string): boolean =>
    !((nested || starts) && (word === "height" || word === "level" || word === "strip")) &&
    (!starts || starts.has(word) || (lead < 0 && !STATEMENTS.has(word) && word !== "sheet"));
  const docs: Record<string, string> = { ...SETTING_KW, ...CONTROL_KW };
  for (const kw of new Set([...Object.keys(docs), ...STATEMENT_STARTS]))
    if (begins(kw)) items.push({ label: kw, kind: "keyword", doc: docs[kw] });
  for (const def of registry.order)
    if (!starts || starts.has(def.keyword))
      items.push({
        label: def.keyword,
        kind: "element",
        detail: elementSignature(def.keyword, def.params),
        doc: def.doc,
      });
  for (const [name, sig] of Object.entries(BUILTIN_SIGS)) items.push({ label: name, kind: "function", detail: sig });

  if (a) {
    const locals = new Map<string, Binding>();
    for (let i = 0; i < a.bindings.length; i++) {
      const b = a.bindings[i]!;
      if (!visible(a, i, caret, offset)) continue;
      const previous = locals.get(b.name);
      if (!previous || scopeSize(b) < scopeSize(previous)) locals.set(b.name, b);
    }
    for (const b of text ? [] : bodyParams(a, tokens, anchor, source)) locals.set(b.name, b);
    for (const b of locals.values()) {
      const kind: CompletionKind = b.kind === "component" ? "component" : b.kind === "fn" ? "function" : "variable";
      items.push({ label: b.name, kind, detail: b.detail });
    }
  }
  // De-dup by label (in-scope bindings can repeat keyword names harmlessly), among what may stand
  // here: a parameter `title` is no keyword where only an expression goes.
  const seen = new Set<string>();
  return items.filter(
    (i) =>
      (place !== "clause" || i.kind === "variable" || i.kind === "function") && !seen.has(i.label) && seen.add(i.label),
  );
}

/** The defining occurrence's span for the symbol at `offset`, or null. */
export function definition(source: string, offset: number, registry: Registry = BUILTIN_REGISTRY): Span | null {
  const a = analyze(source, registry, { start: offset, end: offset });
  if (!a) return null;
  // A room's or a wall's id, on its declaration or a reference that resolved to it (RM9.53).
  const tok = nameAt(a.tokens, source, offset);
  const id = tok && mayNameId(a.plan, tok) ? idDefinition(source, offset, registry) : undefined;
  if (id) return id;
  return bindingAt(a, source, offset)?.to.nameSpan ?? null;
}

/**
 * Could `tok` hold an authored element id: is one of its dotted segments (`west.main.left`) a
 * name some statement declares with `id=`? Only then is the plan resolved for the reference
 * index, so a request on any other word costs what it did.
 */
function mayNameId(plan: PlanNode, tok: { value: string }): boolean {
  const parts = new Set(tok.value.split("."));
  let found = false;
  eachIdName(plan, (n) => {
    if (parts.has(n.node.id ?? "")) found = true;
  });
  return found;
}

/**
 * All edit sites to rename the symbol at `offset` to `newName`, or null: nothing that can be
 * renamed is named there, `newName` cannot be a name in every place it would be written (`if`,
 * `my width`, a word a clause reads there), or a use may stand where it cannot be seen. For a
 * `let`, a function, a parameter, a loop variable or a component a `newName` already in use is the
 * author's call; for a room's or a wall's id it is refused (RM9.53, {@link renameOutcome}).
 */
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
 * {@link rename} with reasons for id and component-scope refusals. The resolver's reference
 * index (`src/lsp-ids.ts`) handles room and wall ids. {@link renameBinding} handles bindings.
 * Returns null if no target was found or no specific reason is available.
 */
export function renameOutcome(
  source: string,
  offset: number,
  newName: string,
  registry: Registry = BUILTIN_REGISTRY,
): RenameOutcome | null {
  const a = analyze(source, registry);
  if (!a) return null;
  const tok = nameAt(a.tokens, source, offset);
  if (tok && mayNameId(a.plan, tok)) {
    const id = renameId(source, offset, newName, registry);
    if (id && "edits" in id) {
      const old = source.slice(id.edits[0]!.span.start, id.edits[0]!.span.end);
      const why = pluginHolds(a, source, old) ?? pluginHolds(a, source, newName);
      if (why !== undefined) return { refused: why };
    }
    if (id) return id;
  }
  const binding = renameBinding(a, source, offset, newName, registry);
  if (binding) return binding;
  // In a string's `{…}` on a word resembling an id with no recorded lookup.
  if (textAt(a.tokens, offset) === "expr") {
    let [start, end] = [offset, offset];
    while (/[\w.]/.test(source[start - 1] ?? "")) start--;
    while (/[\w.]/.test(source[end] ?? "")) end++;
    const word = source.slice(start, end);
    const dot = word.lastIndexOf(".");
    if (dot > 0 && offset > start + dot) {
      const decl = idDefinition(source, start + dot - 1, registry);
      if (decl)
        return {
          refused: `place the cursor on the id "${source.slice(decl.start, decl.end)}" in this expression to rename it`,
        };
    }
    const parts = new Set(word.split("."));
    let id: string | undefined;
    eachIdName(a.plan, (n) => {
      if (n.node.id !== undefined && parts.has(n.node.id)) id = n.node.id;
    });
    if (id !== undefined)
      return {
        refused: `"${id}" inside a string's \`{…}\` is not followed to the element it names; rename the id at its \`id=\` or at a reference outside a string`,
      };
  }
  return null;
}

/** Literal whole-word matches, even inside a string's interpolation. Compiling the name
 * into a regexp can throw for a long identifier. Ids also respect Unicode word boundaries
 * in plugin text, where an adjacent code point can occupy two UTF-16 units. */
function* wordStarts(text: string, name: string, unicode = false): Generator<number> {
  if (!name) return;
  const left = unicode ? /[\p{L}\p{N}_]$/u : /\w$/;
  const right = unicode ? /^[\p{L}\p{N}_]/u : /^\w/;
  for (let i = text.indexOf(name); i >= 0; i = text.indexOf(name, i + name.length)) {
    const end = i + name.length;
    if (!left.test(text.slice(Math.max(0, i - 2), i)) && !right.test(text.slice(end, end + 2))) yield i;
  }
}

/**
 * Why an element id `name` cannot be renamed for the plan's plugin statements: one declares it
 * among the ids it reads (`reads().ids`, which carry no position to edit), or it is written in
 * text whose names are not all known ({@link Analysis.opaque}: a plugin statement whose references
 * are unknown, AF27, and what the parser refused or read past).
 */
function pluginHolds(a: Analysis, source: string, name: string): string | undefined {
  const declared = a.declared.get(name);
  if (declared !== undefined)
    return `the plugin statement \`${declared}\` reads the id "${name}", and where it writes it is not known`;
  return a.opaque.some((sp) => !wordStarts(source.slice(sp.start, sp.end), name, true).next().done)
    ? `"${name}" is written in text that is not read: a statement that does not parse, a setting a later one overrides, or a plugin statement whose references are unknown`
    : undefined;
}

/** The rename of a binding: a `let`, function, parameter, loop variable or component (RM9.560). */
function renameBinding(
  a: Analysis,
  source: string,
  offset: number,
  newName: string,
  registry: Registry,
): RenameOutcome | null {
  const target = occurrenceAt(a, offset)?.to;
  if (!target || !/^[A-Za-z_]\w*$/.test(newName) || /^(if|true|false)$/.test(newName)) return null;
  const root = rootOf(target);
  // An unfinished or commented-out call can leave a free read without a
  // storey. Renaming the declaration alone would break it when the call returns.
  if (root.componentRisk === "incomplete")
    return { refused: `an incomplete component call may also read "${target.name}"` };
  if (root.componentRisk === "builtin")
    return { refused: `a component may also use the built-in function "${target.name}"` };
  if (target.planOrStorey && a.unresolved.has(target.name))
    return { refused: `a component reads "${target.name}" without a known binding` };
  // The name written in text that was not read, or in a plugin statement whose expressions are
  // unknown (a string's `{…}` included), and no use found there, may be a use that cannot be
  // edited: refuse the whole rename rather than leave one bound to nothing (AF27).
  if (a.opaque.length > 0) {
    const read = new Set(a.occurrences.map((o) => o.span.start));
    for (const at of wordStarts(source, target.name))
      if (!read.has(at) && a.opaque.some((sp) => sp.start <= at && at < sp.end)) return null;
  }

  const starts = new Set<number>();
  for (const o of a.occurrences) if (rootOf(o.to) === root) starts.add(o.span.start);
  const edits = [...starts].map((start) => ({ span: { start, end: start + target.name.length }, newText: newName }));

  // Read the renamed statements back: each site must still be a name there. Only the grammar knows
  // which words an expression, a call or a clause takes for its own at each place. (A second
  // component of one name is not read at all, and is a name in use.)
  if (target.kind === "component" && a.plan.components.has(newName)) return { edits };
  const sites = [...starts].sort((x, y) => x - y);
  let out = "";
  let from = 0;
  const wanted: number[] = [];
  let k = 0;
  // An `if` in place of each run left out: it begins a statement everywhere, so the one before
  // never reads on into the one after.
  let apart = false;
  // Removing an otherwise unrelated call can disconnect a storey's
  // binding from its read in the component during the reparse.
  const keepCalls = a.plan.components.size > 0 && a.plan.body.some((s) => s.kind === "level");
  const cuts = keepCalls ? [] : unread(a.plan, source, a.tokens, sites);
  for (const cut of [...cuts, { start: source.length, end: source.length }]) {
    for (; k < sites.length && sites[k]! < cut.start; k++) {
      out += source.slice(from, sites[k]);
      wanted.push(out.length);
      out += newName;
      apart = false;
      from = sites[k]! + target.name.length;
    }
    while (k < sites.length && sites[k]! < cut.end) k++;
    const between = source.slice(from, cut.start);
    out += between;
    if (between.trim() !== "") apart = false;
    if (cut.end > cut.start && !apart) out += "if 0 {}";
    apart = true;
    from = cut.end;
  }
  const named = new Set(analyze(out, registry)?.occurrences.map((o) => o.span.start));
  return wanted.every((at) => named.has(at)) ? { edits } : null;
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

/** Do a diagnostic span and a request range touch (share ≥1 code unit, or a shared endpoint)? */
const spansTouch = (a: Span, b: Span): boolean => a.start <= b.end && a.end >= b.start;

/**
 * Quickfix code actions for the diagnostics overlapping `range` — one action per
 * {@link import("./diagnostics.js").FixSuggestion} on those diagnostics. Pure: it
 * re-resolves the source (the fixes are attached during resolve) and projects each
 * suggestion's edits (already in original-source UTF-16 offsets) to
 * {@link TextEdit}s. `isPreferred` is set only when exactly one machine-applicable
 * action is produced, so the editor never auto-elevates an ambiguous choice.
 * Editors can include trusted lint diagnostics for this exact source. Both sets
 * then participate in the same range, file, and preferred-action decisions.
 * `options` is passed to `diagnosticToJson` for each action's `diagnostic`, so an editor that wants
 * a lint warning's `rule` or `values` asks for it there.
 */
export function codeActions(
  source: string,
  range: Span,
  lintDiagnostics: readonly Diagnostic[] = [],
  options?: DiagnosticJsonOptions,
): CodeAction[] {
  const { diagnostics } = resolvePlan(source);
  // Build each action, remembering its applicability so a lone machine-applicable
  // one can be marked preferred afterward.
  const built: Array<{ action: CodeAction; machine: boolean }> = [];
  function project(d: Diagnostic): void {
    if (d.file !== undefined || !d.span || !d.fixes?.length || !spansTouch(d.span, range)) return;
    // A partial set of alternatives could make an ambiguous choice look preferred.
    if (
      d.fixes.some(
        (f) =>
          f.file !== undefined ||
          !f.edits.length ||
          f.edits.some(({ span }) => !(span.start >= 0 && span.start <= span.end && span.end <= source.length)),
      )
    )
      return;
    const dj = diagnosticToJson(source, d, options);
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
  for (const d of diagnostics) project(d);
  for (const d of lintDiagnostics) project(d);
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
  let found: ReturnType<typeof rerollInRange> = [];
  try {
    found = rerollInRange(source, range, opts);
  } catch (e) {
    // A plugin that throws while the plan is compiled leaves nothing to offer.
    if (!opts.plugins?.length) throw e;
  }
  return found.map((s) => ({
    title: `Re-roll ${s.count} statements into a \`for\` loop`,
    kind: "refactor.rewrite",
    edits: [{ span: s.span, newText: s.replacement }],
  }));
}

/** A parsed call has an occurrence in the correct namespace. During recovery only
 * a statement call or `place NAME(` can name a component. In an expression take the
 * innermost visible binding, including a non-function that hides an outer function. */
function calleeBinding(a: Analysis, token: Token): Binding | undefined {
  const found = occurrenceAt(a, token.start);
  if (found || !a.opaque.some((sp) => inSpan(sp, token.start))) return found?.to;
  const { stmt } = nodeAt(a.plan, token.start);
  const before = a.tokens[tokenFrom(a.tokens, token.start) - 1];
  // Recovery can absorb a whole zone. A call directly after its opening
  // brace or a previous call starts a statement. Nested arguments do not.
  const component =
    stmt?.span?.start === token.start ||
    isIdentTok(before, "place") ||
    ((before?.type === "lcurly" || before?.type === "rparen") &&
      stmt?.kind === "error" &&
      stmt.span !== undefined &&
      isIdentTok(a.tokens[tokenFrom(a.tokens, stmt.span.start)], "zone"));
  let nearest: Binding | undefined;
  for (let i = 0; i < a.bindings.length; i++) {
    const b = a.bindings[i]!;
    if (b.name !== token.value || (b.kind === "component") !== component || !visible(a, i, token.start)) continue;
    if (!nearest || scopeSize(b) < scopeSize(nearest)) nearest = b;
  }
  return nearest;
}

/** Signature help for an enclosing `callee(…)` at `offset`, or null. */
export function signatureHelp(
  source: string,
  offset: number,
  registry: Registry = BUILTIN_REGISTRY,
): SignatureResult | null {
  // Walk tokens before the cursor, tracking open calls and the active argument.
  // A comma inside an array (`lists` open) parts its items, not the arguments.
  const stack: { callee?: Token; commas: number; lists: number }[] = [];
  let prev: Token | undefined;
  const tokens = lex(source).tokens;
  for (const t of tokens) {
    if (t.start >= offset) break;
    const top = stack[stack.length - 1];
    if (t.type === "lparen") stack.push({ callee: prev?.type === "ident" ? prev : undefined, commas: 0, lists: 0 });
    else if (t.type === "rparen") stack.pop();
    else if (top && t.type === "lbracket") top.lists++;
    else if (top && t.type === "rbracket" && top.lists > 0) top.lists--;
    else if (top && t.type === "comma" && top.lists === 0) top.commas++;
    if (t.type !== "eof") prev = t;
  }
  const top = stack[stack.length - 1];
  if (!top?.callee) return null;

  const a = analyze(source, registry, top.callee, tokens);
  if (!a) return null;
  const binding = calleeBinding(a, top.callee);
  if (binding) {
    const { params } = binding;
    if (!params) return null;
    const kind = binding.kind === "component" ? "component" : "let";
    return { label: `${kind} ${fnSig(binding.name, params)}`, params: [...params], activeParameter: top.commas };
  }
  // Recovery can lose the entire enclosing block (e.g. a zone with no
  // id). Its calls have no occurrence, but the component is still declared.
  const component = a.plan.components.get(top.callee.value);
  if (component && !isBuiltin(top.callee.value))
    return {
      label: `component ${fnSig(component.name, component.params)}`,
      params: [...component.params],
      activeParameter: top.commas,
    };
  if (isBuiltin(top.callee.value)) {
    const sig = BUILTIN_SIGS[top.callee.value]!;
    const m = /\(([^)]*)\)/.exec(sig);
    const params = m?.[1] ? m[1].split(",").map((s) => s.trim()) : [];
    return { label: sig, params, activeParameter: Math.min(top.commas, Math.max(0, params.length - 1)) };
  }
  return null;
}
