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
 * {@link MODULE_CAP_BYTES} bounds; the proof is two compiles, two `describe()`s and two `lint()`s, each
 * under its own step and drawing budgets.
 */
import type { AnalyzeOptions } from "./analyze.js";
import type { LetNode, PlanNode, Statement } from "./ast.js";
import { compileUncached } from "./compile-uncached.js";
import { describe as describePlan } from "./describe-full.js";
import type { Diagnostic } from "./diagnostics.js";
import { KEYWORDS } from "./grammar/tokens.js";
import { MODULE_CAP_BYTES, utf8ByteLength } from "./input-limit.js";
import { isLexWord, lex, type Token } from "./lexer.js";
import { lint as lintPlan } from "./lint.js";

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

/** The refactorings, as `arch fix --refactor` spells them. */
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
}

export type RefactorResult = RefactorDone | RefactorRefusal;

const refuse = (reason: RefactorReason, message: string, more: Partial<RefactorRefusal> = {}): RefactorRefusal => ({
  ok: false,
  reason,
  message,
  ...more,
});

/**
 * Read `--refactor`'s value. The forms are {@link REFACTOR_FORMS}; anything else is an error message.
 */
export function parseRefactor(spec: string): RefactorRequest | { error: string } {
  const colon = spec.indexOf(":");
  const kind = colon < 0 ? spec : spec.slice(0, colon);
  const rest = colon < 0 ? "" : spec.slice(colon + 1);
  const forms = `one of ${REFACTOR_FORMS.map((f) => `\`${f}\``).join(", ")}`;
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
function eachNode(root: unknown, visit: (node: Record<string, unknown>) => void): void {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== "object") continue;
    if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      continue;
    }
    if (node instanceof Map) {
      for (const v of node.values()) stack.push(v);
      continue;
    }
    const obj = node as Record<string, unknown>;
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

const lineOf = (source: string, offset: number): number => {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) if (source[i] === "\n") line++;
  return line;
};

/** {@link lineOf} for many offsets: one pass over the text, then a binary search each. */
function lineIndex(source: string): (offset: number) => number {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === "\n") starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]! <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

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

const lineStartOf = (source: string, offset: number): number => source.lastIndexOf("\n", offset - 1) + 1;
const lineEndOf = (source: string, offset: number): number => {
  const i = source.indexOf("\n", offset);
  return i < 0 ? source.length : i;
};
const blank = (s: string): boolean => /^[ \t\r]*$/.test(s);

// ── inline-let ───────────────────────────────────────────────────────────────

interface Proposal {
  edits: RefactorEdit[];
  replaced: number;
  mentions?: number[];
}

function inlineLet(source: string, plan: PlanNode, tokens: Token[], name: string): Proposal | RefactorRefusal {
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
  if ((plan.comments ?? []).some((c) => c.span.start >= valueStart && c.span.start < span.end))
    return refuse(
      "comment-inside",
      `a comment is written inside the value of \`${name}\`; it would be copied to every read`,
      {
        line,
      },
    );

  // A name the value reads must mean the same thing wherever the value is written again.
  let captured: string | undefined;
  eachNode(binding.value, (n) => {
    const read = n.t === "ref" ? n.name : n.t === "call" ? n.callee : undefined;
    if (typeof read !== "string" || captured !== undefined) return;
    if ((names.bound.get(read) ?? 0) > 1 || names.assigned.has(read)) captured = read;
  });
  if (captured !== undefined)
    return refuse(
      "captured",
      `the value of \`${name}\` reads \`${captured}\`, which is bound or assigned more than once: it may not mean the same at every read`,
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
  const lineStart = lineStartOf(source, span.start);
  const lineEnd = lineEndOf(source, span.end);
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
  const lineAt = lineIndex(source);
  const mentions = (plan.comments ?? []).filter((c) => word.test(c.text)).map((c) => lineAt(c.span.start));
  return { edits, replaced: reads.size, mentions };
}

// ── extract-let ──────────────────────────────────────────────────────────────

interface Occurrence {
  start: number;
  end: number;
  line: number;
  col: number;
  /** The `dimension` token (`4000x3000`) this number is half of. */
  dimension?: Token;
}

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
  for (const t of tokens) {
    const text = source.slice(t.start, t.end);
    if (t.type === "number" && text === literal)
      occurrences.push({ start: t.start, end: t.end, line: t.line, col: t.col });
    else if (t.type === "dimension") {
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
    const onLine = new Map<number, Occurrence[]>();
    for (const o of occurrences) onLine.set(o.line, [...(onLine.get(o.line) ?? []), o]);
    const picked = new Set<Occurrence>();
    for (const place of request.at) {
      const hits = (onLine.get(place.line) ?? []).filter((o) => place.col === undefined || o.col === place.col);
      if (hits.length === 0)
        return refuse(
          "no-occurrence",
          `\`${literal}\` is not written at ${place.line}${place.col === undefined ? "" : `:${place.col}`}`,
          { line: place.line, occurrences: places },
        );
      for (const h of hits) picked.add(h);
    }
    chosen = occurrences.filter((o) => picked.has(o));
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
  let at = lineStartOf(source, anchor.span!.start);
  const indent = source.slice(at, anchor.span!.start);
  if (!blank(indent))
    return refuse("no-place", `the statement on line ${lineOf(source, anchor.span!.start)} does not start its line`, {
      line: lineOf(source, anchor.span!.start),
    });
  // Stay above the comment lines that sit directly on the statement: they are about it.
  while (at > 0) {
    const previous = lineStartOf(source, at - 1);
    if (!/^[ \t]*#/.test(source.slice(previous, at))) break;
    at = previous;
  }
  const eol = source.includes("\r\n") ? "\r\n" : "\n";
  const edits: RefactorEdit[] = [{ start: at, end: at, text: `${indent}let ${name} = ${literal}${eol}` }];

  const halves = new Map<Token, Occurrence[]>();
  for (const o of chosen) {
    if (!o.dimension) edits.push({ start: o.start, end: o.end, text: name });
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
  return s.length > 120 ? `${s.slice(0, 117)}...` : s;
};

/** The first place two values part, comparing key order too, with `span`s into this file moved by the
 *  edits. Iterative for the same reason as {@link eachNode}. */
function firstDifference(
  before: unknown,
  after: unknown,
  moved: Mover,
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
      for (let i = a.length - 1; i >= 0; i--) stack.push([a[i], b[i], `${path}[${i}]`, own]);
      continue;
    }
    const x = a as Record<string, unknown>;
    const y = b as Record<string, unknown>;
    const keys = Object.keys(x).filter((k) => x[k] !== undefined);
    const other = Object.keys(y).filter((k) => y[k] !== undefined);
    if (keys.length !== other.length || keys.some((k, i) => k !== other[i])) return differs();
    // A diagnostic raised in an imported file measures its spans there, where nothing moved.
    const here = own && typeof x.file !== "string";
    for (let i = keys.length - 1; i >= 0; i--) {
      const k = keys[i]!;
      const s = x[k] as { start?: unknown; end?: unknown } | null;
      if (here && k === "span" && s && typeof s.start === "number" && typeof s.end === "number") {
        const to = { start: moved(s.start, "start"), end: moved(s.end, "end") };
        const t = y[k] as { start?: unknown; end?: unknown } | null;
        if (to.start === undefined || to.end === undefined || t?.start !== to.start || t?.end !== to.end)
          return { path: `${path}.span`, before: shown(s), after: shown(t) };
        continue;
      }
      stack.push([x[k], y[k], `${path}.${k}`, here]);
    }
  }
  return undefined;
}

function svgDifference(before: string, after: string, page: number): RefactorDifference {
  let i = 0;
  while (i < before.length && i < after.length && before[i] === after[i]) i++;
  const from = Math.max(0, i - 30);
  return {
    surface: "svg",
    path: `page ${page + 1}, character ${i}`,
    before: before.slice(from, i + 30),
    after: after.slice(from, i + 30),
  };
}

const errorsOf = (ds: readonly Diagnostic[]): Diagnostic[] => ds.filter((d) => d.severity === "error");

/**
 * Apply one named refactoring to `source`, or say why not. The result's `source` draws the same pages
 * byte for byte and gives the same `describe()`, `lint()` and compiler diagnostics; `opts` are the
 * compile's own (`world` resolves an `import`).
 */
export function refactor(source: string, request: RefactorRequest, opts: AnalyzeOptions = {}): RefactorResult {
  if (utf8ByteLength(source) > MODULE_CAP_BYTES)
    return refuse("too-large", `the plan is over ${MODULE_CAP_BYTES} bytes, more than a refactoring reads`);
  const original = compileUncached(source, opts);
  if (!original.ast || errorsOf(original.diagnostics).length > 0)
    return refuse("compile-error", "the plan does not compile, so there is nothing to keep the same", {
      side: "before",
      diagnostics: errorsOf(original.diagnostics),
    });

  const tokens = lex(source).tokens;
  const proposed =
    request.kind === "inline-let"
      ? inlineLet(source, original.ast, tokens, request.name)
      : extractLet(source, original.ast, tokens, request);
  if ("ok" in proposed) return proposed;
  const edits = [...proposed.edits].sort((a, b) => a.start - b.start || a.end - b.end);
  const candidate = applyEdits(source, edits);

  const twin = compileUncached(candidate, opts);
  if (!twin.ast || errorsOf(twin.diagnostics).length > 0)
    return refuse("compile-error", "the rewritten plan does not compile", {
      side: "after",
      diagnostics: errorsOf(twin.diagnostics),
    });

  const pagesOf = (r: typeof original): string[] => (r.pages ? r.pages.map((p) => p.svg) : [r.svg]);
  const [was, is] = [pagesOf(original), pagesOf(twin)];
  const differs = (difference: RefactorDifference): RefactorRefusal =>
    refuse(
      "output-differs",
      `the rewritten plan is not the same plan: ${difference.surface} differs at ${difference.path} (${difference.before} → ${difference.after})`,
      { difference },
    );
  if (was.length !== is.length)
    return differs({ surface: "pages", path: "count", before: String(was.length), after: String(is.length) });
  for (let p = 0; p < was.length; p++) if (was[p] !== is[p]) return differs(svgDifference(was[p]!, is[p]!, p));

  const surfaces: Array<[RefactorDifference["surface"], (text: string) => unknown]> = [
    ["diagnostics", (text) => (text === source ? original : twin).diagnostics],
    ["describe", (text) => describePlan(text, opts)],
    ["lint", (text) => lintPlan(text, opts)],
  ];
  const moved = mover(edits);
  for (const [surface, read] of surfaces) {
    const d = firstDifference(read(source), read(candidate), moved);
    if (d) return differs({ surface, ...d });
  }

  return {
    ok: true,
    kind: request.kind,
    name: request.name,
    source: candidate,
    edits,
    replaced: proposed.replaced,
    pages: was.length,
    ...(proposed.mentions?.length ? { mentions: proposed.mentions } : {}),
  };
}
