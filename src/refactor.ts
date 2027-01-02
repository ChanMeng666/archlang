/**
 * Named refactorings that keep what a plan means (card AF16): a rewrite of the text that is kept only
 * when the drawing, `describe()`, `lint()` and the compiler's diagnostics come out the same.
 *
 * Each refactoring proposes edits from the syntax tree and the tokens; {@link refactor} then compiles the
 * plan before and after and refuses unless every page's SVG is byte-identical and `describe()`, `lint()`
 * and `compile().diagnostics` are equal value for value, in the same key order. One thing is allowed to
 * move: a `span` into this file, and only to where the edits themselves moved that text. A span that
 * starts or ends inside rewritten text has no such place, so a diagnostic that points there is a refusal.
 *
 * The shape checks before the proof are there for what the proof cannot see: a component that this file
 * never calls, a branch that never runs. They refuse rather than guess. A file that other plans import
 * is proved only as itself: its importers are not read.
 *
 * Nothing here is reached from `compile()`. The work before the proof is linear in the source, which
 * {@link MODULE_CAP_BYTES} bounds, and in the modules it imports, each read once however many names
 * import it; the value of an inlined `let` is compared once per read, which the cap on the rewritten
 * text bounds. The proof is two compiles, two `describe()`s and two `lint()`s, each under its own step
 * and drawing budgets. The CLI's strict comparison charges its step meter for each item
 * pushed onto the comparison stack. The let refactorings still map spans through their edits.
 */
import type { AnalyzeOptions } from "./analyze.js";
import type { LetNode, PlanNode, Statement } from "./ast.js";
import { compileUncached } from "./compile-uncached.js";
import { describe as describePlan } from "./describe-full.js";
import { type Diagnostic, offsetToLineCol, sourceLineAt, sourceLineBreak } from "./diagnostics.js";
import { chargeSteps } from "./expr.js";
import { KEYWORDS } from "./grammar/tokens.js";
import { walkComponents } from "./analyze/depends.js";
import { link } from "./import.js";
import { MODULE_CAP_BYTES, utf8ByteLength } from "./input-limit.js";
import { lex, type Token } from "./lexer.js";
import { isLexWord } from "./lex-word.js";
import { lint as lintPlan } from "./lint.js";
import { checkedOptions } from "./plugin-input.js";
import { BUILTIN_REGISTRY, createRegistry } from "./registry.js";
import { clusterCut, clusterEnd, cutBack } from "./text-metrics.js";
import { NULL_WORLD } from "./world.js";

/** One occurrence of a number in the text, 1-based as an editor shows it. */
export interface RefactorPlace {
  line: number;
  col?: number;
}

export type RefactorRequest =
  /** Replace every read of a plan-level `let` by the value written for it, and remove the `let`. */
  | { kind: "inline-let"; name: string }
  /** Name a number: add `let <name> = <literal>` and read it at the chosen places (`at`), at every
   *  place the number is written (`"all"`), or at its only place when `at` is omitted. */
  | { kind: "extract-let"; name: string; literal: string; at?: readonly RefactorPlace[] | "all" };

/** The library's refactorings, as `arch fix --refactor` spells them. */
export const REFACTOR_FORMS = ["inline-let:<name>", "extract-let:<name>=<number>[@<line>[:<col>],…|@all]"] as const;

/** Which output moved, where in it, and the two values there. */
export interface RefactorDifference {
  surface: "pages" | "svg" | "describe" | "lint" | "diagnostics";
  /** Where the two first part: a path into the value, or for `svg` the page and the character index. */
  path: string;
  before: string;
  after: string;
}

export type RefactorReason =
  | "too-large"
  | "compile-error"
  | "unknown-name"
  | "not-top-level"
  | "function"
  | "rebound"
  | "captured"
  | "unlocated-read"
  | "unread-word"
  | "unsupported-shape"
  | "comment-inside"
  | "comment-lost"
  | "imported-name"
  | "tree-differs"
  | "invalid-name"
  | "name-taken"
  | "invalid-literal"
  | "no-occurrence"
  | "ambiguous-occurrences"
  | "outside-plan-body"
  | "no-place"
  | "output-differs";

export interface RefactorRefusal {
  ok: false;
  reason: RefactorReason;
  /** One sentence for a person. */
  message: string;
  /** The line the refusal is about, in the text given. */
  line?: number;
  /** `captured`, `unread-word`: the word in question. */
  word?: string;
  /** `ambiguous-occurrences`, `no-occurrence`: every place the number is written. */
  occurrences?: RefactorPlace[];
  /** `compile-error`: which text did not compile. */
  side?: "before" | "after";
  /** `compile-error`: the errors. Those of `after` are measured in a text that is not handed back. */
  diagnostics?: Diagnostic[];
  /** `output-differs`: the first difference found. */
  difference?: RefactorDifference;
}

/** A replacement of `[start, end)` of the text given, in UTF-16 code units as the compiler's spans are. */
export interface RefactorEdit {
  start: number;
  end: number;
  text: string;
}

export interface RefactorDone {
  ok: true;
  kind: RefactorRequest["kind"];
  name: string;
  /** The rewritten plan. */
  source: string;
  /** What was replaced, in order, none overlapping. */
  edits: RefactorEdit[];
  /** How many reads now spell the value (`inline-let`) or the name (`extract-let`). */
  replaced: number;
  /** The proof compared this many pages, each byte for byte. */
  pages: number;
  /** `inline-let`: lines, in the text given, of the comments that still spell the name. They are kept. */
  mentions?: number[];
  /** `inline-let`: the value is written in parentheses at each read. */
  wrapped?: boolean;
}

export type RefactorResult = RefactorDone | RefactorRefusal;

export const refuse = (
  reason: RefactorReason,
  message: string,
  more: Partial<RefactorRefusal> = {},
): RefactorRefusal => ({
  ok: false,
  reason,
  message,
  ...more,
});

/**
 * Read `--refactor`'s value. The forms are {@link REFACTOR_FORMS}; anything else is an error message.
 */
export function parseRefactor(spec: string): RefactorRequest | { error: string } {
  return parseLetRefactor(spec, REFACTOR_FORMS);
}

/** The CLI also offers a room edit. Let it supply the full list for usage errors. */
export function parseLetRefactor(spec: string, helpForms: readonly string[]): RefactorRequest | { error: string } {
  const colon = spec.indexOf(":");
  const kind = colon < 0 ? spec : spec.slice(0, colon);
  const rest = colon < 0 ? "" : spec.slice(colon + 1);
  const forms = `one of ${helpForms.map((f) => `\`${f}\``).join(", ")}`;
  if (kind === "inline-let") {
    if (!rest) return { error: `inline-let needs the name of a \`let\`: ${forms}` };
    return { kind, name: rest };
  }
  if (kind === "extract-let") {
    const eq = rest.indexOf("=");
    if (eq <= 0) return { error: `extract-let needs a name and a number, e.g. \`extract-let:WALL=200\`: ${forms}` };
    const name = rest.slice(0, eq);
    const value = rest.slice(eq + 1);
    const at = value.indexOf("@");
    const literal = at < 0 ? value : value.slice(0, at);
    if (!literal) return { error: `extract-let needs the number to name, e.g. \`extract-let:${name}=200\`` };
    if (at < 0) return { kind, name, literal };
    const where = value.slice(at + 1);
    if (where === "all") return { kind, name, literal, at: "all" };
    const places: RefactorPlace[] = [];
    for (const part of where.split(",")) {
      const m = /^([1-9][0-9]{0,8})(?::([1-9][0-9]{0,8}))?$/.exec(part);
      if (!m) return { error: `\`${part}\` is not a place: write a line, \`<line>:<col>\`, or \`all\` after the @` };
      places.push(m[2] === undefined ? { line: Number(m[1]) } : { line: Number(m[1]), col: Number(m[2]) });
    }
    return { kind, name, literal, at: places };
  }
  return { error: `unknown refactoring \`${kind}\`: ${forms}` };
}

// ── Reading the tree ─────────────────────────────────────────────────────────

/** Every object under `root`, depth first, without recursion: a tree as deep as the source is long
 *  must not overflow the stack. Comments are trivia and are skipped. */
function eachNode(
  root: unknown,
  visit: (node: Record<string, unknown>) => void,
  // An imported component's `scope` can hold the component itself. Handed in, it also keeps several
  // roots that share nodes to one visit of each.
  seen: Set<object> = new Set(),
): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    if (node instanceof Map) {
      for (const v of node.values()) stack.push(v);
      continue;
    }
    const obj = node as Record<string, unknown>;
    refactorWork.nodes++;
    visit(obj);
    for (const k in obj) if (Object.hasOwn(obj, k) && k !== "comments") stack.push(obj[k]);
  }
}

interface Names {
  /** How many times each name is bound: a `let`, a `for` variable, a parameter of a component or function. */
  bound: Map<string, number>;
  /** Names some statement assigns to. */
  assigned: Set<string>;
  /** Names called as a function. */
  called: Set<string>;
}

function namesOf(plan: PlanNode): Names {
  const bound = new Map<string, number>();
  const bind = (name: unknown): void => {
    if (typeof name === "string") bound.set(name, (bound.get(name) ?? 0) + 1);
  };
  const assigned = new Set<string>();
  const called = new Set<string>();
  eachNode(plan, (n) => {
    if (n.kind === "let") bind(n.name);
    else if (n.kind === "assign" && typeof n.name === "string") assigned.add(n.name);
    else if (n.kind === "for") bind(n.varName);
    if (n.t === "fnlit" && Array.isArray(n.params)) n.params.forEach(bind);
    if (n.t === "call" && typeof n.callee === "string") called.add(n.callee);
    // A component: its parameters are names in its body.
    if (Array.isArray(n.params) && Array.isArray(n.body) && n.t === undefined) n.params.forEach(bind);
  });
  return { bound, assigned, called };
}

const lineOf = (source: string, offset: number): number => offsetToLineCol(source, offset).line;

const isWordChar = (c: string | undefined): boolean => c !== undefined && /[\w.]/.test(c);

/** Whole-word spellings of `name` inside the `{…}` of a string token, as offsets into the source. */
function wordsInString(t: Token, name: string): number[] {
  const raw = t.raw ?? "";
  const base = t.start + 1;
  const found: number[] = [];
  let depth = 0;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c === "\\") i++;
    else if (c === "{") depth++;
    else if (c === "}") depth = Math.max(0, depth - 1);
    else if (depth > 0 && raw.startsWith(name, i) && !isWordChar(raw[i - 1]) && !isWordChar(raw[i + name.length]))
      found.push(base + i);
  }
  return found;
}

const blank = (s: string): boolean => /^[ \t\r]*$/.test(s);

// ── inline-let ───────────────────────────────────────────────────────────────

interface Proposal {
  edits: RefactorEdit[];
  replaced: number;
  mentions?: number[];
  /** `inline-let`: the value is written in parentheses at each read. */
  wrapped?: boolean;
}

function inlineLet(
  source: string,
  plan: PlanNode,
  tokens: Token[],
  name: string,
  imported: ImportedNames,
): Proposal | RefactorRefusal {
  const names = namesOf(plan);
  const top = plan.body.filter((s): s is LetNode => s.kind === "let" && s.name === name);
  const count = names.bound.get(name) ?? 0;
  if (count === 0) return refuse("unknown-name", `no \`let ${name}\` is written in this plan`);
  if (top.length === 0)
    return refuse(
      "not-top-level",
      `\`${name}\` is bound inside a component, a loop, a branch or a zone; only a \`let\` directly in the plan can be inlined`,
    );
  const binding = top[0]!;
  const span = binding.span;
  const line = span ? lineOf(source, span.start) : undefined;
  if (count > 1 || names.assigned.has(name))
    return refuse("rebound", `\`${name}\` is bound or assigned more than once, so no one value stands for it`, {
      line,
    });
  if (binding.value.t === "fnlit")
    return refuse("function", `\`${name}\` is a function; only a value can be inlined`, { line });
  if (names.called.has(name)) return refuse("function", `\`${name}\` is called as a function`, { line });
  if (!span) return refuse("unsupported-shape", `the \`let ${name}\` has no position in this text`);

  // The words of the `let`, as written: `let`, the name, `=`, then the value up to the statement's end.
  const i = tokens.findIndex((t) => t.start === span.start);
  const head = tokens[i];
  const nameToken = tokens[i + 1];
  const equals = tokens[i + 2];
  if (head?.value !== "let" || nameToken?.value !== name || equals?.type !== "equals")
    return refuse("unsupported-shape", `the \`let ${name}\` is not written as \`let ${name} = <value>\``, { line });
  const valueTokens: Token[] = [];
  for (let k = i + 3; k < tokens.length && tokens[k]!.type !== "eof" && tokens[k]!.end <= span.end; k++)
    valueTokens.push(tokens[k]!);
  const last = valueTokens[valueTokens.length - 1];
  if (!last || last.end !== span.end)
    return refuse("unsupported-shape", `the value of \`${name}\` could not be read off the text`, { line });
  const valueStart = valueTokens[0]!.start;
  // Anywhere in the statement: after `let`, after the name or after `=` it would be deleted with the
  // statement, and inside the value it would be copied to every read.
  if ((plan.comments ?? []).some((c) => c.span.start >= span.start && c.span.start < span.end))
    return refuse(
      "comment-inside",
      `a comment is written inside \`let ${name}\`; it would be lost, or copied to every read`,
      { line },
    );

  // A name the value reads must mean the same thing wherever the value is written again.
  let captured: string | undefined;
  let byImport: string | undefined;
  // Read once, not once for each name the value reads.
  const planLets = new Set(walked(plan.body).flatMap((s) => (s.kind === "let" ? [s.name] : [])));
  eachNode(binding.value, (n) => {
    const read = n.t === "ref" ? n.name : n.t === "call" ? n.callee : undefined;
    if (typeof read !== "string" || captured !== undefined) return;
    // Nothing binds it (a built-in), or one `let` directly in the plan does, and nothing else: not a
    // parameter, a loop variable or a second `let`, any of which gives the word another meaning there.
    const bindings = names.bound.get(read) ?? 0;
    if (names.assigned.has(read) || bindings > 1 || (bindings === 1 && !planLets.has(read))) captured = read;
    // An imported component's body runs against this plan's names: assigning one changes it here.
    else if (imported.assigned.has(read)) byImport = read;
  });
  if (captured === undefined && byImport !== undefined)
    return refuse(
      "captured",
      `the value of \`${name}\` reads \`${byImport}\`, which an imported component assigns: after a call of it the value is another, so it may not mean the same at every read`,
      { line, word: byImport },
    );
  if (captured !== undefined)
    return refuse(
      "captured",
      `the value of \`${name}\` reads \`${captured}\`, which a parameter, a loop, an assignment or another \`let\` also binds: it may not mean the same at every read`,
      { line, word: captured },
    );

  const text = source.slice(valueStart, span.end);
  const wrapped =
    valueTokens.length === 1 && ["number", "ident", "string"].includes(valueTokens[0]!.type) ? text : `(${text})`;

  // The reads the tree knows, each spelled exactly as the name.
  const reads = new Set<number>();
  let unlocated = false;
  eachNode(plan, (n) => {
    if (n.t !== "ref" || n.name !== name) return;
    const s = n.span as { start: number; end: number } | undefined;
    if (!s || source.slice(s.start, s.end) !== name) unlocated = true;
    else reads.add(s.start);
  });
  if (unlocated) return refuse("unlocated-read", `a read of \`${name}\` has no exact position in this text`, { line });

  // Fail closed: every other spelling of the name must be one of those reads.
  for (const t of tokens) {
    const starts =
      t.type === "string" ? wordsInString(t, name) : t.type === "ident" && t.value === name ? [t.start] : [];
    for (const start of starts) {
      if (start === nameToken.start || reads.has(start)) continue;
      return refuse(
        "unread-word",
        `\`${name}\` is also written on line ${lineOf(source, start)} where nothing proves that it reads the \`let\``,
        { line: lineOf(source, start), word: name },
      );
    }
  }

  // Remove the statement: its whole line when nothing else is on it, and never a comment.
  const newline = sourceLineBreak(source);
  const lineStart = source.lastIndexOf(newline, span.start - 1) + 1;
  const next = source.indexOf(newline, span.end);
  const lineEnd = next < 0 ? source.length : next;
  const before = source.slice(lineStart, span.start);
  const after = source.slice(span.end, lineEnd);
  let removal: RefactorEdit;
  if (blank(before) && blank(after))
    removal = { start: lineStart, end: lineEnd < source.length ? lineEnd + 1 : lineEnd, text: "" };
  else {
    const gap = /^[ \t]*/.exec(after)![0].length;
    removal = { start: span.start, end: span.end + gap, text: "" };
  }
  const edits: RefactorEdit[] = [removal];
  for (const start of reads) edits.push({ start, end: start + name.length, text: wrapped });
  // Comments are kept as written, so one may still speak of the name: say where.
  const word = new RegExp(`(?<![\\w.])${name}(?![\\w])`);
  const mentions = (plan.comments ?? []).filter((c) => word.test(c.text)).map((c) => lineOf(source, c.span.start));
  return { edits, replaced: reads.size, mentions, wrapped: wrapped !== text };
}

// ── extract-let ──────────────────────────────────────────────────────────────

interface Occurrence {
  start: number;
  end: number;
  line: number;
  col: number;
  /** Written where a bare word is text, not a value: the name goes in parentheses. */
  wrap?: boolean;
  /** The `dimension` token (`4000x3000`) this number is half of. */
  dimension?: Token;
}

/** Work done since the module loaded, for tests that hold it to the size of the request by count and not
 *  by the clock. `steps`: list items walked while choosing occurrences and reading the plan's own
 *  statements. `nodes`: tree nodes visited by {@link eachNode}. */
export const refactorWork = { steps: 0, nodes: 0 };
/** `list`, its length charged to {@link refactorWork}: every loop of the choosing goes through here, so
 *  a list walked again is counted again. */
const walked = <T>(list: readonly T[]): readonly T[] => {
  refactorWork.steps += list.length;
  return list;
};

const RESERVED: ReadonlySet<string> = new Set(Object.values(KEYWORDS).flat() as string[]);

function extractLet(
  source: string,
  plan: PlanNode,
  tokens: Token[],
  request: Extract<RefactorRequest, { kind: "extract-let" }>,
): Proposal | RefactorRefusal {
  const { name, literal } = request;
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || !isLexWord(name) || RESERVED.has(name))
    return refuse(
      "invalid-name",
      `\`${name}\` cannot name a \`let\`: use letters, digits and _ and no word of the language`,
    );
  const lexed = lex(literal, true);
  const [number, eof] = lexed.tokens;
  if (lexed.errors.length > 0 || lexed.tokens.length !== 2 || number?.type !== "number" || eof?.type !== "eof")
    return refuse("invalid-literal", `\`${literal}\` is not one number as the plan would write it (e.g. 200, 3.5m)`);

  const names = namesOf(plan);
  const spelled = tokens.some(
    (t) => (t.type === "ident" && t.value === name) || (t.type === "string" && wordsInString(t, name).length > 0),
  );
  if (spelled || names.bound.has(name) || names.assigned.has(name) || names.called.has(name))
    return refuse("name-taken", `\`${name}\` is already written in this plan: choose a name it does not use`, {
      word: name,
    });

  const occurrences: Occurrence[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k]!;
    const text = source.slice(t.start, t.end);
    if (t.type === "number" && text === literal) {
      // `set door(width: D)` takes a bare word as text; in parentheses it is the value.
      const bare = tokens[k - 1]?.type === "colon" && ["comma", "rparen"].includes(tokens[k + 1]?.type ?? "");
      occurrences.push({ start: t.start, end: t.end, line: t.line, col: t.col, ...(bare ? { wrap: true } : {}) });
    } else if (t.type === "dimension") {
      const x = text.search(/[xX×]/);
      if (x <= 0) continue;
      if (text.slice(0, x) === literal)
        occurrences.push({ start: t.start, end: t.start + x, line: t.line, col: t.col, dimension: t });
      if (text.slice(x + 1) === literal)
        occurrences.push({ start: t.start + x + 1, end: t.end, line: t.line, col: t.col + x + 1, dimension: t });
    }
  }
  const places = occurrences.map(({ line, col }) => ({ line, col }));
  if (occurrences.length === 0) return refuse("no-occurrence", `\`${literal}\` is not written in this plan`);
  let chosen: Occurrence[];
  if (request.at === "all") chosen = occurrences;
  else if (request.at === undefined) {
    if (occurrences.length > 1)
      return refuse(
        "ambiguous-occurrences",
        `\`${literal}\` is written ${occurrences.length} times: say which are this quantity with @<line>[:<col>], or @all`,
        { occurrences: places },
      );
    chosen = occurrences;
  } else {
    if (request.at.length === 0) return refuse("no-place", "no place is given after the @", { occurrences: places });
    // One pass to index the occurrences; each place is then one lookup, and a line is walked once
    // however many times it is asked for.
    const onLine = new Map<number, Occurrence[]>();
    const atColumn = new Map<string, Occurrence>();
    for (const o of walked(occurrences)) {
      const line = onLine.get(o.line);
      if (line) line.push(o);
      else onLine.set(o.line, [o]);
      atColumn.set(`${o.line}:${o.col}`, o);
    }
    const picked = new Set<Occurrence>();
    const wholeLines = new Set<number>();
    for (const place of walked(request.at)) {
      let hits: readonly Occurrence[];
      if (place.col !== undefined) {
        const hit = atColumn.get(`${place.line}:${place.col}`);
        hits = hit ? [hit] : [];
      } else {
        hits = onLine.get(place.line) ?? [];
        if (hits.length > 0 && wholeLines.has(place.line)) continue;
        wholeLines.add(place.line);
      }
      if (hits.length === 0)
        return refuse(
          "no-occurrence",
          `\`${literal}\` is not written at ${place.line}${place.col === undefined ? "" : `:${place.col}`}`,
          { line: place.line, occurrences: places },
        );
      for (const h of walked(hits)) picked.add(h);
    }
    chosen = walked(occurrences).filter((o) => picked.has(o));
  }

  // The new `let` goes before the first plan-level statement that reads it. A component may be called
  // from another file with nothing of this plan in scope, so a number written in one is left alone.
  // Both lists are in source order, so one pass pairs them.
  const body = plan.body.filter((s) => s.span);
  const holders: Statement[] = [];
  let b = 0;
  for (const o of chosen) {
    while (b < body.length && body[b]!.span!.end < o.end) b++;
    const at = body[b];
    const holder = at && at.span!.start <= o.start ? at : undefined;
    if (!holder)
      return refuse(
        "outside-plan-body",
        `the \`${literal}\` on line ${o.line} is not inside a statement of the plan's own body (a setting, or a component)`,
        { line: o.line },
      );
    holders.push(holder);
  }
  const anchor = holders[0]!;
  const newline = sourceLineBreak(source);
  const lineStartOf = (offset: number) => source.lastIndexOf(newline, offset - 1) + 1;
  const start = ("expectation" in anchor ? anchor.expectation?.span.start : undefined) ?? anchor.span!.start;
  let at = lineStartOf(start);
  const indent = source.slice(at, start);
  if (!blank(indent))
    return refuse("no-place", `the statement on line ${lineOf(source, anchor.span!.start)} does not start its line`, {
      line: lineOf(source, anchor.span!.start),
    });
  // Stay above the comment lines that sit directly on the statement: they are about it.
  while (at > 0) {
    const previous = lineStartOf(at - 1);
    if (!/^[ \t]*#/.test(source.slice(previous, at))) break;
    at = previous;
  }
  const eol = sourceLineAt(source, at).before;
  const edits: RefactorEdit[] = [{ start: at, end: at, text: `${indent}let ${name} = ${literal}${eol}` }];

  const halves = new Map<Token, Occurrence[]>();
  for (const o of chosen) {
    if (!o.dimension) edits.push({ start: o.start, end: o.end, text: o.wrap ? `(${name})` : name });
    else halves.set(o.dimension, [...(halves.get(o.dimension) ?? []), o]);
  }
  // `4000x3000` is one token; with a name in it the two halves are written apart.
  for (const [t, parts] of halves) {
    const text = source.slice(t.start, t.end);
    const x = text.search(/[xX×]/);
    const w = parts.some((o) => o.start === t.start) ? name : text.slice(0, x);
    const h = parts.some((o) => o.start !== t.start) ? name : text.slice(x + 1);
    edits.push({ start: t.start, end: t.end, text: `${w} x ${h}` });
  }
  return { edits, replaced: chosen.length };
}

// ── The proof ────────────────────────────────────────────────────────────────

function applyEdits(source: string, edits: readonly RefactorEdit[]): string {
  let out = "";
  let at = 0;
  for (const e of edits) {
    out += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + source.slice(at);
}

/** Where an offset of the old text is in the new one; `undefined` strictly inside rewritten text. A
 *  span's start sits after text inserted at it, a span's end before. */
type Mover = (offset: number, side: "start" | "end") => number | undefined;

/** `edits` in order, none overlapping. Each lookup is a binary search. */
function mover(edits: readonly RefactorEdit[]): Mover {
  // grown[k]: how much longer the text is after the first k edits.
  const grown = [0];
  for (const e of edits) grown.push(grown[grown.length - 1]! + e.text.length - (e.end - e.start));
  return (offset, side) => {
    const passed = (e: RefactorEdit): boolean =>
      e.start === e.end ? e.start < offset || (e.start === offset && side === "start") : e.end <= offset;
    let lo = 0;
    let hi = edits.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (passed(edits[mid]!)) lo = mid + 1;
      else hi = mid;
    }
    const next = edits[lo];
    if (next && next.start !== next.end && next.start < offset) return undefined;
    return offset + grown[lo]!;
  };
}

const shown = (v: unknown): string => {
  const s = v === undefined ? "nothing" : JSON.stringify(v);
  return s.length > 120 ? `${s.slice(0, clusterCut(s, 117))}...` : s;
};

/** The first place two values part, comparing key order too, with `span`s into this file moved by the
 *  edits only when a mover is supplied. Iterative for the same reason as {@link eachNode}. */
export function firstDifference(
  before: unknown,
  after: unknown,
  moved?: Mover,
): Omit<RefactorDifference, "surface"> | undefined {
  const stack: Array<[unknown, unknown, string, boolean]> = [[before, after, "", true]];
  while (stack.length > 0) {
    const [a, b, path, own] = stack.pop()!;
    const differs = (): Omit<RefactorDifference, "surface"> => ({
      path: path || ".",
      before: shown(a),
      after: shown(b),
    });
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
      if (!Object.is(a, b)) return differs();
      continue;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return differs();
      // The CLI's strict comparison pays for every entry before pushing any.
      if (!moved) chargeSteps(a.length);
      for (let i = a.length - 1; i >= 0; i--) stack.push([a[i], b[i], `${path}[${i}]`, own]);
      continue;
    }
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keys = Object.keys(x).filter((k) => x[k] !== undefined);
    const other = Object.keys(y).filter((k) => y[k] !== undefined);
    if (keys.length !== other.length || keys.some((k, i) => k !== other[i])) return differs();
    if (!moved) chargeSteps(keys.length);
    // A diagnostic raised in an imported file measures its spans there, where nothing moved.
    const here = own && typeof x.file !== "string";
    for (let i = keys.length - 1; i >= 0; i--) {
      const k = keys[i]!;
      const s = x[k] as { start?: unknown; end?: unknown } | null;
      if (moved && here && k === "span" && s && typeof s.start === "number" && typeof s.end === "number") {
        const to = { start: moved(s.start, "start"), end: moved(s.end, "end") };
        const t = y[k] as { start?: unknown; end?: unknown } | null;
        if (to.start === undefined || to.end === undefined || t?.start !== to.start || t?.end !== to.end)
          return { path: `${path}.span`, before: shown(s), after: shown(t) };
        continue;
      }
      // Each related span says which file it is in: one without a `file` is in this text even on a
      // diagnostic raised in an imported file (the `place` that called it).
      stack.push([x[k], y[k], `${path}.${k}`, k === "relatedSpans" ? own : here]);
    }
  }
  return undefined;
}

export function svgDifference(before: string, after: string, page: number): RefactorDifference {
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  // 30 characters each side of the difference, whole letters, the one that differs always shown.
  const near = (s: string): string => {
    const from = i > 30 ? cutBack(s, i - 30) : 0;
    const to = cutBack(s, i + 30, from);
    return s.slice(from, to > i || to >= s.length ? to : clusterEnd(s, to));
  };
  return {
    surface: "svg",
    path: `page ${page + 1}, character ${i}`,
    before: near(before),
    after: near(after),
  };
}

const errorsOf = (ds: readonly Diagnostic[]): Diagnostic[] => ds.filter((d) => d.severity === "error");

// ── What the proof cannot see ────────────────────────────────────────────────

/** What the components brought in by `import` write, read off their bodies once. */
interface ImportedNames {
  /** Every name one reads, calls, assigns or binds. */
  spelled: Set<string>;
  /** Every name one assigns. */
  assigned: Set<string>;
  /** Not every component was read, so one may spell any name. */
  unread: boolean;
}

/**
 * The names the imported components spell. Their bodies are text of other files, expanded against this
 * plan's names: a `let` added here would be read there, a `let` removed here would be missed there, and an
 * assignment there changes a name here, each in a branch that may not run in this compile.
 */
function importedNames(plan: PlanNode, opts: AnalyzeOptions): ImportedNames {
  const spelled = new Set<string>();
  const assigned = new Set<string>();
  if (plan.imports.length === 0) return { spelled, assigned, unread: false };
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const linked = link(plan, opts.world ?? NULL_WORLD, registry).plan;
  const spell = (v: unknown): void => {
    if (typeof v === "string") spelled.add(v);
  };
  // One `seen` for all of them: two imported names can be one component, or share a `scope`.
  const seen = new Set<object>();
  const read = new Set<object>();
  const whole = walkComponents(linked.components, (def, key) => {
    if (read.has(def) || plan.components.get(key) === def) return;
    read.add(def);
    eachNode(
      def,
      (n) => {
        if (n.t === "ref" || n.kind === "let" || n.kind === "assign") spell(n.name);
        if (n.kind === "assign" && typeof n.name === "string") assigned.add(n.name);
        spell(n.callee);
        spell(n.varName);
        if (Array.isArray(n.params)) n.params.forEach(spell);
      },
      seen,
    );
  });
  return { spelled, assigned, unread: !whole };
}

/** Keys that say where a node is written, not what it is. */
const isPositionKey = (k: string): boolean => /^(?:span|line|col|comments)$|Spans?$/.test(k);

/**
 * Is `without` the tree `withLet` becomes when its plan-level `let <name>` is removed and every read of
 * the name is replaced by the value? Positions and comments are not compared. This is what shows that
 * each rewritten word reads the `let`: where the grammar takes a word as a label, an id or a callee
 * (`at axis BAY`, `levels L1 L2`) the trees part, whether or not that statement runs in this compile.
 * Returns the path where they part.
 */
function treeDifference(withLet: PlanNode, without: PlanNode, name: string): string | undefined {
  const binding = withLet.body.find((s): s is LetNode => s.kind === "let" && s.name === name);
  if (!binding) return ".body";
  const entries = (m: Map<unknown, unknown>): unknown[] => [...m.entries()];
  const stack: Array<[unknown, unknown, string]> = [[withLet, without, ""]];
  while (stack.length > 0) {
    let [a, b, path] = stack.pop()!;
    if (a === withLet.body) a = withLet.body.filter((s) => s !== binding);
    if (
      a !== null &&
      typeof a === "object" &&
      (a as { t?: unknown }).t === "ref" &&
      (a as { name?: unknown }).name === name
    )
      a = binding.value;
    if (a instanceof Map) a = entries(a);
    if (b instanceof Map) b = entries(b);
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") {
      if (!Object.is(a, b)) return path || ".";
      continue;
    }
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return path || ".";
      for (let i = a.length - 1; i >= 0; i--) stack.push([a[i], b[i], `${path}[${i}]`]);
      continue;
    }
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keysOf = (o: Record<string, unknown>): string[] =>
      Object.keys(o)
        // `imperial` on the plan counts the imperial literals written: a tally of the text, like a position.
        .filter(
          (k) =>
            o[k] !== undefined &&
            !isPositionKey(k) &&
            !(k === "imperial" && ((o as unknown) === withLet || (o as unknown) === without)),
        )
        .sort();
    const keys = keysOf(x);
    const other = keysOf(y);
    if (keys.length !== other.length || keys.some((k, i) => k !== other[i])) return path || ".";
    for (const k of keys) stack.push([x[k], y[k], `${path}.${k}`]);
  }
  return undefined;
}

// ── Putting it together ──────────────────────────────────────────────────────

type Compiled = ReturnType<typeof compileUncached>;
const pagesOf = (r: Compiled): string[] => (r.pages ? r.pages.map((p) => p.svg) : [r.svg]);

/** The same byte-for-byte page proof for the library refactorings and the CLI's room edit. */
export function drawingDifference(original: Compiled, twin: Compiled): RefactorDifference | undefined {
  const [was, is] = [pagesOf(original), pagesOf(twin)];
  if (was.length !== is.length)
    return { surface: "pages", path: "count", before: String(was.length), after: String(is.length) };
  for (let p = 0; p < was.length; p++) if (was[p] !== is[p]) return svgDifference(was[p]!, is[p]!, p);
  return undefined;
}

/**
 * The first difference between what two texts produce, `after` being `before` with `edits` applied (in
 * order, none overlapping): the number of pages, each page's SVG byte for byte, then
 * `compile().diagnostics`, `describe()` and `lint()` value for value with spans moved by the edits.
 * `undefined` when there is none. Both texts must compile.
 */
export function outputDifference(
  before: string,
  after: string,
  edits: readonly RefactorEdit[],
  opts: AnalyzeOptions = {},
  compiled?: { before: Compiled; after: Compiled },
): RefactorDifference | undefined {
  const original = compiled?.before ?? compileUncached(before, opts);
  const twin = compiled?.after ?? compileUncached(after, opts);
  const drawing = drawingDifference(original, twin);
  if (drawing) return drawing;
  const surfaces: Array<[RefactorDifference["surface"], () => [unknown, unknown]]> = [
    ["diagnostics", () => [original.diagnostics, twin.diagnostics]],
    ["describe", () => [describePlan(before, opts), describePlan(after, opts)]],
    ["lint", () => [lintPlan(before, opts), lintPlan(after, opts)]],
  ];
  const moved = mover(edits);
  for (const [surface, read] of surfaces) {
    const [a, b] = read();
    const d = firstDifference(a, b, moved);
    if (d) return { surface, ...d };
  }
  return undefined;
}

const commentTexts = (text: string): string[] => lex(text).comments.map((c) => c.text);

/**
 * Apply one named refactoring to `source`, or say why not. The result's `source` draws the same pages
 * byte for byte and gives the same `describe()`, `lint()` and compiler diagnostics; `opts` are the
 * compile's own (`world` resolves an `import`).
 */
export function refactor(source: string, request: RefactorRequest, opts: AnalyzeOptions = {}): RefactorResult {
  if (utf8ByteLength(source) > MODULE_CAP_BYTES)
    return refuse("too-large", `the plan is over ${MODULE_CAP_BYTES} bytes, more than a refactoring reads`);
  opts = checkedOptions(opts);
  const original = compileUncached(source, opts);
  if (!original.ast || errorsOf(original.diagnostics).length > 0)
    return refuse("compile-error", "the plan does not compile, so there is nothing to keep the same", {
      side: "before",
      diagnostics: errorsOf(original.diagnostics),
    });
  const { name } = request;
  const imported = importedNames(original.ast, opts);
  if (imported.unread)
    return refuse("too-large", "the imported components call each other in more ways than a refactoring reads");
  if (imported.spelled.has(name))
    return refuse(
      "imported-name",
      `an imported component also writes \`${name}\`: it would read this plan's \`let\`, whether or not it runs here`,
      { word: name },
    );

  const lexed = lex(source);
  const proposed =
    request.kind === "inline-let"
      ? inlineLet(source, original.ast, lexed.tokens, name, imported)
      : extractLet(source, original.ast, lexed.tokens, request);
  if ("ok" in proposed) return proposed;
  const edits = [...proposed.edits].sort((a, b) => a.start - b.start || a.end - b.end);

  // The text may not outgrow what a refactoring reads: add the growth up before building anything.
  let length = source.length;
  for (const e of edits) length += e.text.length - (e.end - e.start);
  const tooLarge = (): RefactorRefusal =>
    refuse("too-large", `the rewritten plan would be over ${MODULE_CAP_BYTES} bytes, more than a refactoring writes`);
  if (length > MODULE_CAP_BYTES) return tooLarge();
  const candidate = applyEdits(source, edits);
  if (utf8ByteLength(candidate) > MODULE_CAP_BYTES) return tooLarge();

  // Every comment is still there, word for word and in order.
  const [had, has] = [lexed.comments.map((c) => c.text), commentTexts(candidate)];
  if (had.length !== has.length || had.some((c, i) => c !== has[i]))
    return refuse("comment-lost", "the rewrite would lose or change a comment");

  const twin = compileUncached(candidate, opts);
  if (!twin.ast || errorsOf(twin.diagnostics).length > 0)
    return refuse(
      "compile-error",
      proposed.wrapped
        ? `the rewritten plan does not compile: the value of \`${name}\` is more than one word, so it is written in parentheses at each read, and a read may stand where only a bare number or name is taken`
        : "the rewritten plan does not compile",
      { side: "after", diagnostics: errorsOf(twin.diagnostics) },
    );

  // Each rewritten word is a read of the `let`, and nothing else in the tree moved.
  const parted =
    request.kind === "inline-let"
      ? treeDifference(original.ast, twin.ast, name)
      : treeDifference(twin.ast, original.ast, name);
  if (parted !== undefined)
    return refuse(
      "tree-differs",
      `the rewritten plan does not parse as the same plan with \`${name}\` ${request.kind === "inline-let" ? "written out" : "named"}: the two part at ${parted}, where the word is not read as a value`,
    );

  const difference = outputDifference(source, candidate, edits, opts, { before: original, after: twin });
  if (difference)
    return refuse(
      "output-differs",
      `the rewritten plan is not the same plan: ${difference.surface} differs at ${difference.path} (${difference.before} → ${difference.after})`,
      { difference },
    );

  return {
    ok: true,
    kind: request.kind,
    name,
    source: candidate,
    edits,
    replaced: proposed.replaced,
    pages: pagesOf(original).length,
    ...(proposed.mentions?.length ? { mentions: proposed.mentions } : {}),
    ...(proposed.wrapped ? { wrapped: true } : {}),
  };
}
