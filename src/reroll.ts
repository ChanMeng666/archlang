/**
 * `reroll(source)` — detect a run of ≥3 CONSECUTIVE statements in arithmetic
 * progression and offer a proven-equivalent `for` loop (Szalinski, PLDI 2020,
 * `uwplse/szalinski` `src/solve.rs`, minus the e-graph — fit an AP over sorted
 * instances). ADR 0005: never rewrite silently — this is an explicit, opt-in
 * refactor a caller applies (or not).
 *
 * Detection walks every statement list in the plan (the plan body, a component
 * body, a `for`/`if`/`while` body, a `level`, a `zone`) for a maximal run where:
 *  - every statement has the same `kind` and the same STRUCTURE, compared on the
 *    AST with spans/line numbers ignored;
 *  - every differing slot is a numeric literal (`Expr` `{ t: "num" }`), and the
 *    literals form an EXACT (binary, not printed-form) arithmetic progression in
 *    statement order: `vals[0] + j*d === vals[j]` for every `j` — so the public
 *    `scene`/SVG built from the substituted `loopVar*d` expression is
 *    byte-identical to the one built from the original literals, not merely
 *    equal once rounded for display;
 *  - every other token is identical, including strings/labels (v1: a string slot
 *    must be identical, not just its printed form — no numeric interpolation
 *    inside a string may vary across the run);
 *  - no statement carries an explicit `id=` (auto-ids only — an id can't be
 *    generated inside a loop);
 *  - no `#` comment falls inside the run, or trails its last statement (the
 *    formatter preserves comments; a refactor must never be lossier than it).
 *
 * Each surviving candidate is gated by a PROOF OBLIGATION (apply the edit, compile
 * the twin, and require: no new error, byte-identical SVG per page, deep-equal
 * `describe()` MODULO its own `diagnostics` — compared separately as a
 * `{code,severity,message}` multiset, exactly like lint/compile diagnostics, so a
 * warning ON the run does not fail the proof over a UTF-16 span that legitimately
 * shifted — and a token-count gate (the loop must be genuinely shorter, by the
 * lexer's own count) before it is offered. Pure and synchronous — no I/O, no
 * mutation of the parsed `PlanNode`.
 *
 * The proof obligation calls `compileUncached` (`compile-uncached.ts`, over `pipeline.ts`) — the SAME
 * pipeline `compile()` wraps with its memoization cache — rather than
 * re-deriving parse→link→resolve→render here, so the two can never drift
 * apart (one compile pipeline). `reroll` never calls itself while proving a
 * twin (no recursion).
 *
 * PERFORMANCE (the LSP calls this on every code-action request): detection
 * (structural matching + printing a replacement) is cheap; PROVING a candidate
 * — compiling, describing and linting the twin — is not. `detectCandidates`
 * therefore never proves; {@link reroll} proves every candidate it found,
 * while `rerollInRange` (used by `refactorActions`) filters candidates to those
 * touching a UTF-16 range FIRST and proves only the survivors. The ORIGINAL
 * source's own compile (`getBaseline`, with the describe/lint `describedBaseline` and
 * `analysedBaseline` add on demand) is memoized in a single
 * slot keyed by source text (+ `world`/`plugins` identity), so repeat requests
 * on an unchanged document (an editor re-asking on every selection change)
 * recompute nothing. A FAILED baseline (a parse error or any error diagnostic)
 * is never memoized — the failure may live in an imported module the same
 * `world` will read fixed on the next call — and `clearCache()` empties the
 * slot (`resetRerollCache`), as it does the compile cache.
 *
 * BOUNDED (card AF25): detection and every proof are charged, before the work, to one budget of
 * steps per call ({@link MAX_REROLL_PROOF_STEPS}); past it the call returns the suggestions proven
 * so far, and {@link rerollChecked} says it stopped early.
 *
 * It backs `arch reroll`, `reroll()` and the LSP's `refactorActions`; its twin-compile proof calls
 * `pipeline.ts`.
 */

import { resolveAll } from "./resolve-full.js";
import type { PlanNode, Statement } from "./ast.js";
import { type Diagnostic, onlyTrivia, sourceLineAt, type Span } from "./diagnostics.js";
import type { Expr } from "./expr.js";
import { fmtSource } from "./num-format.js";
import { compileUncached } from "./compile-uncached.js";
import type { CompileOptions, CompileResult } from "./types.js";
import type { SceneSummary } from "./describe.js";
import { describe } from "./describe-full.js";
import { lint } from "./lint.js";
import { statementBodies } from "./cursor-walk.js";
import { concat, type Doc, hardline, indent, printDoc } from "./doc.js";
import { withOriginalLiterals } from "./expr-source.js";
import { statementText, type LeafStatement } from "./statement-print.js";
import { lex } from "./lexer.js";
import { evaluationSteps } from "./ir/side-table-reads.js";
import { link } from "./import.js";
// The memoised internal parse (it returns the shared tree `compile()` caches), not the public `parse()`.
import { isPluginStatement, parse } from "./parser.js";
import { reserveStatement } from "./id-deltas.js";
import { checkedOptions } from "./plugin-input.js";
import { BUILTIN_REGISTRY, createRegistry } from "./registry.js";
import { NULL_WORLD } from "./world.js";
import { MAX_EVAL_STEPS, withStepMeter } from "./expr.js";
import { countAnalysisSteps, countAnalysisWithin } from "./analysis-steps.js";

/** One offered `for` loop, replacing a run of `count` consecutive statements. */
export interface RerollSuggestion {
  /** UTF-16 span of the run being replaced (first statement's start to the last's end). */
  span: Span;
  /** The `for … { … }` source text to splice in, printed at the run's own nesting depth. */
  replacement: string;
  /** How many statements the loop replaces. */
  count: number;
  /** The chosen loop variable (the first of `i, j, k, n, idx` free in scope and unused in the run). */
  loopVar: string;
  /** Lexer token count of the original run (excluding `eof`). */
  tokensBefore: number;
  /** Lexer token count of {@link replacement} (excluding `eof`). */
  tokensAfter: number;
}

/** Options `reroll` shares with `compile()` — append-only. */
export interface RerollOptions {
  /**
   * Environment seam for `import` resolution (and `now`), exactly as
   * `compile(src, { world })` takes it — so a plan whose statements come from
   * an `import`ed module can still be proven. Default: a no-op World (nothing
   * readable), matching `compile()`'s own default.
   */
  world?: CompileOptions["world"];
  /** Third-party element definitions, as `compile(src, { plugins })` takes them. */
  plugins?: CompileOptions["plugins"];
}

// Matches format.ts's own print width — the pretty-printer's fixed point.
const PRINT_WIDTH = 80;

const BLOCK_KINDS = new Set<Statement["kind"]>(["for", "if", "while", "level", "zone"]);
const LOOP_VAR_CANDIDATES = ["i", "j", "k", "n", "idx"];

/** Do two UTF-16 spans touch (share ≥1 code unit, or a shared endpoint)? Mirrors
 *  `lsp.ts`'s own `spansTouch` — duplicated rather than imported (`lsp.ts`
 *  already imports THIS module; importing it back would be a cycle). */
const spansTouch = (a: Span, b: Span): boolean => a.start <= b.end && a.end >= b.start;

// ---- generic, span-blind structural diff over a run of statements --------

/** Any key never compared for equality: UTF-16 spans (and their many `…Span`
 *  siblings) and the source LINE number — everything the parser records for
 *  diagnostics, none of it semantic to what a statement DRAWS. */
function skipKey(k: string): boolean {
  return k === "span" || k === "line" || k.endsWith("Span");
}

function isExprNum(v: unknown): v is { t: "num"; value: number } {
  return (
    v !== null &&
    typeof v === "object" &&
    (v as { t?: unknown }).t === "num" &&
    typeof (v as { value?: unknown }).value === "number"
  );
}

function isExprStr(v: unknown): v is { t: "str" } {
  return v !== null && typeof v === "object" && (v as { t?: unknown }).t === "str";
}

function stripKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stripKeys);
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (skipKey(k)) continue;
      out[k] = stripKeys(val);
    }
    return out;
  }
  return v;
}

const deepEqual = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Walk `nodes` (one value per statement in a candidate run) in lockstep, driven
 * by `nodes[0]`'s own key order (so a caller re-walking the template alone in
 * the same order — {@link buildReplacement} — sees the same slot sequence).
 * Pushes one entry per matched numeric-literal slot (`Expr { t: "num" }`), each
 * entry the slot's value across the whole run, in run order — EVERY numeric
 * slot, constant or varying: the `isExprNum` branch is checked before any
 * reference/primitive shortcut, so a constant literal is recorded the same way
 * a varying one is, and {@link buildReplacement}'s identical ordering (it also
 * checks `isExprNum` first) stays in lockstep BY CONSTRUCTION rather than by
 * the two traversals happening to agree. Returns `null` the moment the
 * statements are NOT the same shape modulo numeric literals: a differing key
 * set, a differing non-numeric primitive, or a differing string (a `str`
 * `Expr` is opaque — required byte-for-byte, per v1).
 *
 * @internal Exported for `test/reroll-findrun-oracle.test.ts` (the pairwise
 * lemma {@link findRun} relies on) — not part of the public surface.
 */
export function collectSlots(nodes: unknown[]): number[][] | null {
  const slots: number[][] = [];
  function visit(vs: unknown[]): boolean {
    const v0 = vs[0];
    if (isExprNum(v0)) {
      if (!vs.every(isExprNum)) return false;
      slots.push(vs.map((v) => (v as { value: number }).value));
      return true;
    }
    if (isExprStr(v0)) {
      const s0 = stripKeys(v0);
      return vs.every((v) => isExprStr(v) && deepEqual(stripKeys(v), s0));
    }
    if (Array.isArray(v0)) {
      if (!vs.every((v) => Array.isArray(v) && v.length === v0.length)) return false;
      for (let i = 0; i < v0.length; i++) if (!visit(vs.map((v) => (v as unknown[])[i]))) return false;
      return true;
    }
    if (v0 !== null && typeof v0 === "object") {
      if (!vs.every((v) => v !== null && typeof v === "object" && !Array.isArray(v))) return false;
      const keys = Object.keys(v0 as object).filter((k) => !skipKey(k));
      for (const v of vs.slice(1)) {
        const vk = new Set(Object.keys(v as object).filter((k) => !skipKey(k)));
        if (vk.size !== keys.length || !keys.every((k) => vk.has(k))) return false;
      }
      for (const k of keys) if (!visit(vs.map((v) => (v as Record<string, unknown>)[k]))) return false;
      return true;
    }
    // A true primitive (string/number/boolean/undefined) — never a `num`/`str`
    // Expr node (those are handled above), so this must be exactly equal.
    return vs.every((v) => v === v0);
  }
  return visit(nodes) ? slots : null;
}

/** EXACT binary arithmetic progression: `vals[0] + j*d === vals[j]` for every
 *  `j`, no rounding. A progression that only agrees once printed (`100.1,
 *  100.2, 100.3` — IEEE-754 doubles a fraction of a unit apart) is refused: the
 *  substituted `a + loopVar*d` expression must reproduce the exact `scene`
 *  values the literals did, not merely their displayed form.
 *
 *  @internal Exported for `test/reroll-findrun-oracle.test.ts` (prefix
 *  closure, which {@link findRun} relies on) — not part of the public surface. */
export function isArithmeticProgression(vals: number[]): boolean {
  if (vals.every((v) => v === vals[0])) return true; // constant — trivially fine, not "differing"
  const d = vals[1]! - vals[0]!;
  for (let j = 0; j < vals.length; j++) {
    if (vals[0]! + j * d !== vals[j]!) return false;
  }
  return true;
}

/** `a + loopVar * d`, simplified when `a === 0` or `d === 1`. */
function slotExpr(a: Expr & { t: "num" }, d: number, loopVar: string): Expr {
  const mul: Expr =
    d === 1
      ? { t: "ref", name: loopVar }
      : { t: "bin", op: "*", l: { t: "ref", name: loopVar }, r: { t: "num", value: d } };
  return a.value === 0 ? mul : { t: "bin", op: "+", l: a, r: mul };
}

/**
 * Rebuild the first statement of the run with each VARYING slot (a
 * non-constant entry of `slots`, in the same order {@link collectSlots} found
 * them) replaced by its `a + loopVar * d` formula; a constant slot keeps its
 * original literal untouched. Walks the template alone, in the identical
 * deterministic key order `collectSlots` used, so the Nth `num` leaf it meets
 * is always the Nth slot.
 */
function buildReplacement(template: Statement, slots: number[][], loopVar: string): LeafStatement | undefined {
  let index = 0;
  let collapsed = false;
  function build(node: unknown): unknown {
    if (isExprNum(node)) {
      const vals = slots[index++]!;
      if (vals.every((v) => v === vals[0])) return node;
      // Only the step is computed. A rounded zero would erase variation
      // even when the drawing is too coarse for the proof to notice.
      const step = Number(fmtSource(vals[1]! - vals[0]!));
      if (step === 0) collapsed = true;
      return slotExpr(node, step, loopVar);
    }
    if (isExprStr(node)) return node;
    if (Array.isArray(node)) return node.map(build);
    if (node !== null && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = skipKey(k) ? v : build(v);
      return out;
    }
    return node;
  }
  const body = build(template) as LeafStatement;
  return collapsed ? undefined : body;
}

// ---- loop-var selection ----------------------------------------------------

/** Every name bound anywhere in the plan (`let`, `for`, a component's own name
 *  and params) — a global, conservative superset of "in scope": never wrongly
 *  picks a name that IS bound somewhere, occasionally more cautious than a
 *  precise scope walk would be, never unsound. */
function collectBoundNames(plan: PlanNode): Set<string> {
  const names = new Set<string>();
  const visit = (stmts: Statement[]): void => {
    for (const s of stmts) {
      if (s.kind === "let") names.add(s.name);
      if (s.kind === "for") names.add(s.varName);
      for (const body of statementBodies(s)) visit(body);
    }
  };
  visit(plan.body);
  for (const comp of plan.components.values()) {
    names.add(comp.name);
    for (const p of comp.params) names.add(p);
    visit(comp.body);
  }
  return names;
}

/** The first of `i, j, k, n, idx` neither bound anywhere in the plan nor used
 *  (as any identifier token) inside the run's own source text, or `undefined`
 *  if all five are taken. */
function pickLoopVar(bound: Set<string>, runSource: string): string | undefined {
  const used = new Set(
    lex(runSource)
      .tokens.filter((t) => t.type === "ident")
      .map((t) => t.value),
  );
  return LOOP_VAR_CANDIDATES.find((c) => !bound.has(c) && !used.has(c));
}

// ---- replacement printing (at the run's own nesting depth, source EOL) ---

function indentBy(n: number, doc: Doc): Doc {
  let out = doc;
  for (let i = 0; i < n; i++) out = indent(out);
  return out;
}

/** `for <loopVar> in 0..<count> { <stmt> }`, printed through the shared leaf
 *  printer and the Doc pretty-printer — never hand-concatenated — with `depth`
 *  extra indent levels so the loop's body and closing brace land at the same
 *  column `format()` would put them at (the opening `for … {` line needs none:
 *  it is spliced in at the first statement's own column, already correct).
 *  `printDoc` emits LF. The replacement uses the break before the run. */
function printForLoop(loopVar: string, count: number, body: LeafStatement, depth: number, eol: string): string {
  const block = concat([
    "{",
    indent(concat([hardline, withOriginalLiterals(() => statementText(body))])),
    hardline,
    "}",
  ]);
  const text = printDoc(indentBy(depth, concat([`for ${loopVar} in 0..${count} `, block])), PRINT_WIDTH);
  return eol === "\n" ? text : text.replaceAll("\n", eol);
}

// ---- token counting (the shortening gate) ---------------------------------

const tokenCount = (text: string): number => lex(text).tokens.filter((t) => t.type !== "eof").length;

// ---- comment-loss guard (MAJOR 2) -----------------------------------------

/** Does any `#` comment fall inside `[start, end)`, or trail the code unit AT
 *  `end` (same source line, so it visually trails the run's last statement)?
 *  The formatter (`format.ts`) preserves every comment by weaving it back in
 *  by position; a refactor that deletes one by silently overwriting its span
 *  would be lossier than `format`, which this project never accepts. */
function commentInOrTrailingRun(comments: readonly { span: Span }[], start: number, lastLineEnd: number): boolean {
  return comments.some((c) => c.span.start >= start && c.span.start < lastLineEnd);
}

// ---- the proof obligation --------------------------------------------------

interface ProofPipeline {
  ok: boolean;
  diagnostics: Diagnostic[];
  pages: string[];
}

/** A `describe()` result split into its diagnostics (compared separately, as a
 *  multiset — see {@link Baseline}) and everything else (compared deep-equal). */
type DescribeFacts = Omit<SceneSummary, "diagnostics">;

/** Project a full `compile()` result down to what the proof obligation
 *  compares: whether it errored, its diagnostics, and one SVG string per page
 *  (a single-storey result's own `svg` is its one page). */
function toProofPipeline(result: CompileResult): ProofPipeline {
  return {
    ok: result.errors.length === 0,
    diagnostics: result.diagnostics,
    pages: result.pages ? result.pages.map((p) => p.svg) : [result.svg],
  };
}

/**
 * Compile `source` through the SAME pipeline `compile()` uses — see this
 * module's header — carrying `pipelineOpts` (the `world`/`plugins` `reroll`
 * was given) so an `import`-bearing plan proves against the same modules
 * `compile()` would resolve.
 *
 * @internal Exported for `test/reroll.test.ts` to drive the proof obligation
 * directly (a deliberately WRONG replacement, to prove each of its checks
 * actually rejects something) — not part of the package's public surface
 * (`src/index.ts` does not re-export it).
 */
export function compileForProof(source: string, pipelineOpts: CompileOptions): ProofPipeline {
  return toProofPipeline(compileUncached(source, pipelineOpts));
}

const diagTriples = (ds: Diagnostic[]): string[] =>
  ds.map((d) => JSON.stringify([d.code, d.severity, d.message])).sort();
const lintPairs = (ds: Diagnostic[]): string[] => ds.map((d) => JSON.stringify([d.code, d.message])).sort();
const sameMultiset = (a: string[], b: string[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Split a `describe()` result into its diagnostics (own multiset comparison)
 *  and the rest of the facts (deep-equal, diagnostics removed so a warning's
 *  UTF-16 SPAN shifting because the run's length changed never fails the proof
 *  over bytes nothing downstream reads a diagnostic's span to redraw). */
function describeFacts(s: SceneSummary): DescribeFacts {
  const { diagnostics: _diagnostics, ...rest } = s;
  return rest;
}

/** The whole-plan baseline a candidate's twin is compared against: the
 *  original's own compile/describe/lint, computed once per source text (see
 *  {@link getBaseline}'s memo). */
interface Baseline {
  pipeline: ProofPipeline;
  describeFacts: DescribeFacts;
  describeDiagTriples: string[];
  lintPairs: string[];
}

/**
 * Does applying `replacement` over `[span.start, span.end)` of `source` prove
 * fully equivalent to `baseline`? See the module doc's proof-obligation list.
 * `pipelineOpts` (`reroll`'s own `world`/`plugins`) is threaded through every
 * stage so an `import`-bearing plan's twin resolves the same modules the
 * original did.
 *
 * @internal Exported for `test/reroll.test.ts` to call directly with a
 * deliberately wrong `replacement` (proving each check — SVG, describe, lint,
 * diagnostics — actually rejects a mismatch, not just happening to pass on
 * `reroll`'s own always-correct replacements). Not part of the public surface.
 */
export function proves(
  source: string,
  span: Span,
  replacement: string,
  pipelineOpts: CompileOptions,
  baseline: Baseline,
): boolean {
  const twin = source.slice(0, span.start) + replacement + source.slice(span.end);
  const twinPipeline = compileForProof(twin, pipelineOpts);
  if (!twinPipeline.ok) return false;
  if (twinPipeline.pages.length !== baseline.pipeline.pages.length) return false;
  if (twinPipeline.pages.some((svg, i) => svg !== baseline.pipeline.pages[i])) return false;
  if (!sameMultiset(diagTriples(twinPipeline.diagnostics), diagTriples(baseline.pipeline.diagnostics))) return false;
  const twinDescribe = describe(twin, pipelineOpts);
  if (!deepEqual(describeFacts(twinDescribe), baseline.describeFacts)) return false;
  if (!sameMultiset(diagTriples(twinDescribe.diagnostics), baseline.describeDiagTriples)) return false;
  if (!sameMultiset(lintPairs(lint(twin, pipelineOpts)), baseline.lintPairs)) return false;
  return true;
}

// ---- run detection (cheap: no compile) -------------------------------------

function isEligible(s: Statement): boolean {
  return !BLOCK_KINDS.has(s.kind) && s.kind !== "error" && "id" in s && s.id === "";
}

/** @internal Exported only for `test/reroll-findrun-oracle.test.ts`. */
export interface RunFound {
  length: number;
  slots: number[][];
}

/** @internal The shape of {@link findRun}, so a test can drive {@link rerollWith}
 *  with an oracle finder (which may ignore the meter). */
export type RunFinder = (stmts: Statement[], start: number, meter?: RerollMeter) => RunFound | null;

/**
 * One reroll run's counter against its budget ({@link MAX_REROLL_PROOF_STEPS}), shared by
 * detection and the proofs. Once a charge does not fit it is `exhausted` and every later charge
 * is refused, so the run stops where it was rather than trying cheaper work further on.
 *
 * @internal Not part of the public surface.
 */
export interface RerollMeter {
  used: number;
  readonly limit: number;
  exhausted: boolean;
}

/** Charge `n` steps to `meter` BEFORE the work they pay for; `false` (and exhausted) when they do
 *  not fit. No meter charges nothing. */
function charge(meter: RerollMeter | undefined, n: number): boolean {
  if (!meter) return true;
  if (meter.exhausted || n > meter.limit - meter.used) {
    meter.exhausted = true;
    return false;
  }
  meter.used += n;
  return true;
}

/** Would `n` steps fit `meter`? Charges nothing; when they do not, `meter` is exhausted, as a refused
 *  {@link charge} leaves it. */
function fits(meter: RerollMeter, n: number): boolean {
  if (meter.exhausted || n > meter.limit - meter.used) {
    meter.exhausted = true;
    return false;
  }
  return true;
}

/** A statement's source length, what comparing or printing it is charged (one step a code unit). */
const spanLength = (s: Statement): number => (s.span ? s.span.end - s.span.start : 0);

/**
 * The longest AP-valid, structurally-uniform run starting exactly at `start`,
 * or `null` if none of length ≥ 3 qualifies. The contract is "the LONGEST
 * length `len` in `[3, W]` (W = the maximal window of eligible same-kind
 * statements) for which `collectSlots(run)` is non-null and every slot passes
 * {@link isArithmeticProgression}", with that run's `collectSlots` as `slots`
 * — exactly what trying every length from W down to 3 returns.
 * `test/reroll-findrun-oracle.test.ts` pins that equality against the old
 * shrinking search (kept verbatim there as the oracle) on generated sources
 * and synthetic trees; lemmas 1–3 below are checked there separately, on
 * the synthetic generator (1, 2) and on generated number lists (3). That is
 * sampling evidence, not a proof — the argument below is the proof.
 *
 * It is found in ONE forward pass, because the valid lengths are
 * downward-closed (valid at `len` ⇒ valid at every `len' ∈ [2, len]`):
 *  1. `collectSlots([n0 … nL])` is non-null iff every `collectSlots([n0, ni])`
 *     is: each check in its `visit` is `n0` vs `ni` (a key set, a string, an
 *     array length, a primitive `===`, "is a num"), and which branch runs — so
 *     how the walk descends — is chosen by `n0`'s node alone.
 *  2. For the same reason the slot SEQUENCE (how many, in what order) is fixed
 *     by `n0` alone, so slot `k` of the whole run is `[v0, v1, …]` where `vi`
 *     is slot `k`'s second entry in `collectSlots([n0, ni])`.
 *  3. {@link isArithmeticProgression} is prefix-closed: a constant list's
 *     prefix is constant, and a non-constant one's prefix of length ≥ 2 has the
 *     same `d = v1 − v0` and checks a subset of the same `v0 + j*d === vj`
 *     terms (or is constant, which also passes).
 * So each slot keeps two running flags — "constant so far" (`vj === v0`) and
 * "progression so far" (`v0 + j*d === vj`, the same operands and operation
 * order as {@link isArithmeticProgression}, `j = 0` included) — and the run
 * extends one statement at a time until the window ends, a pair fails
 * structurally, or some slot has neither flag left. The token-count gate and
 * the comment guard are NOT part of this contract: they run afterwards in
 * {@link buildCandidate}, which never asks for a shorter run, exactly as
 * before. Cost: O(run length × statement size) per start, where the shrinking
 * search was cubic on long non-progression windows. Each pair is charged to `meter` before it is
 * compared (the two statements' source lengths); when the charge does not fit, the meter is
 * exhausted and the result is `null`, never a shorter run.
 *
 * @internal Exported for `test/reroll-findrun-oracle.test.ts`.
 */
export function findRun(stmts: Statement[], start: number, meter?: RerollMeter): RunFound | null {
  const first = stmts[start]!;
  if (!isEligible(first)) return null;
  // Per slot k: the values seen so far, the step d (fixed at j = 1) and the two
  // running flags. Allocated at j = 1, when the slot sequence is first known.
  let slots: number[][] = [];
  let steps: number[] = [];
  let constant: boolean[] = [];
  let progression: boolean[] = [];
  let len = 1;
  for (let i = start + 1; i < stmts.length; i++) {
    const s = stmts[i]!;
    if (!isEligible(s) || s.kind !== first.kind) break;
    if (!charge(meter, spanLength(first) + spanLength(s))) return null;
    // Source length alone cannot pay for plugin fields. Check both trees
    // before comparing slots, including strings and the replacement template.
    if (isPluginStatement(first) || isPluginStatement(s)) {
      const check = withStepMeter(0, () => {
        reserveStatement(first);
        reserveStatement(s);
      });
      if (!charge(meter, check.used)) return null;
      if ("signal" in check) break;
    }
    const pair = collectSlots([first, s]);
    if (!pair) break;
    const j = i - start;
    if (j === 1) {
      slots = pair.map(([v0, v1]) => [v0!, v1!]);
      steps = pair.map(([v0, v1]) => v1! - v0!);
      // `every(v => v === vals[0])` over [v0, v1]: its `v0 === v0` term is implied by
      // `v1 === v0` (both are false only for NaN), so it is left out.
      constant = pair.map(([v0, v1]) => v1 === v0);
      // The j = 0 term is not trivially true: `0 * d` is NaN when d is ±Infinity or NaN.
      progression = pair.map(([v0, v1], k) => v0! + 0 * steps[k]! === v0 && v0! + 1 * steps[k]! === v1);
    } else {
      const next = pair.map(([v0, vj], k) => ({
        vj: vj!,
        c: constant[k]! && vj === v0,
        p: progression[k]! && v0! + j * steps[k]! === vj,
      }));
      // Length j+1 (≥ 3 here) is invalid, and (downward-closed) so is every longer one.
      if (!next.every((n) => n.c || n.p)) break;
      next.forEach((n, k) => {
        slots[k]!.push(n.vj);
        constant[k] = n.c;
        progression[k] = n.p;
      });
    }
    len = j + 1;
  }
  return len >= 3 ? { length: len, slots } : null;
}

/** A structurally-detected, UNPROVEN run: everything {@link RerollSuggestion}
 *  carries, before the (expensive) proof obligation runs. */
type Candidate = RerollSuggestion;

/** Build the candidate for a matched run, or `undefined` if it fails the
 *  source preservation checks, has no free loop variable, or fails the token-shortening
 *  gate. Does NOT prove — see {@link proves} — so this is cheap enough to run
 *  over every run in the plan regardless of what the caller ends up proving.
 *  Charged to `meter` before it reads anything: the comments it scans and twice the run's
 *  source (lexed for the loop variable and the token count, then printed and counted again).
 *  Charge each gap and its text separately before checking for other declarations.
 *  Return `undefined` with the meter exhausted when that does not fit. */
function buildCandidate(
  source: string,
  comments: readonly { span: Span }[],
  stmts: Statement[],
  start: number,
  run: RunFound,
  depth: number,
  bound: Set<string>,
  meter?: RerollMeter,
): Candidate | undefined {
  const spanStart = stmts[start]!.span!.start;
  const spanEnd = stmts[start + run.length - 1]!.span!.end;
  if (!charge(meter, comments.length + 2 * (spanEnd - spanStart))) return undefined;
  if (commentInOrTrailingRun(comments, spanStart, sourceLineAt(source, spanEnd).end)) return undefined;
  for (let i = start + 1; i < start + run.length; i++) {
    const from = stmts[i - 1]!.span!.end;
    const to = stmts[i]!.span!.start;
    if (!charge(meter, 1 + to - from) || !onlyTrivia(source, from, to)) return undefined;
  }
  const runSource = source.slice(spanStart, spanEnd);

  const loopVar = pickLoopVar(bound, runSource);
  if (!loopVar) return undefined;

  const bodyStmt = buildReplacement(stmts[start]!, run.slots, loopVar);
  if (!bodyStmt) return undefined;
  const replacement = printForLoop(loopVar, run.length, bodyStmt, depth, sourceLineAt(source, spanStart).before);

  const tokensBefore = tokenCount(runSource);
  const tokensAfter = tokenCount(replacement);
  if (tokensAfter >= tokensBefore) return undefined;

  return {
    span: { start: spanStart, end: spanEnd },
    replacement,
    count: run.length,
    loopVar,
    tokensBefore,
    tokensAfter,
  };
}

/** Detect every candidate run in `plan` — the plan body, every component body,
 *  and every nested `for`/`if`/`while`/`level`/`zone` body. Pure detection,
 *  no proof (see this module's header on why the two are split). Charged to `meter` as it goes
 *  ({@link findRun}, {@link buildCandidate}); once it is exhausted the scan stops and returns
 *  the candidates found before. */
function detectCandidates(
  plan: PlanNode,
  source: string,
  bound: Set<string>,
  find: RunFinder,
  meter?: RerollMeter,
): Candidate[] {
  const comments = lex(source).comments;
  const out: Candidate[] = [];
  function scan(stmts: Statement[], depth: number): void {
    let i = 0;
    while (i < stmts.length) {
      if (meter?.exhausted) return;
      const run = find(stmts, i, meter);
      if (run) {
        const candidate = buildCandidate(source, comments, stmts, i, run, depth + 1, bound, meter);
        if (candidate) {
          out.push(candidate);
          i += run.length;
          continue;
        }
      }
      for (const body of statementBodies(stmts[i]!)) scan(body, depth + 1);
      i++;
    }
  }
  scan(plan.body, 0);
  for (const comp of plan.components.values()) scan(comp.body, 1);
  return out;
}

// ---- baseline memo (one slot; see the module header) -----------------------

interface BaselineContext {
  source: string;
  plan: PlanNode;
  bound: Set<string>;
  pipelineOpts: CompileOptions;
  pipeline: ProofPipeline;
  /** The part of every proof's charge the baseline's compile alone gives
   *  ({@link MAX_REROLL_PROOF_STEPS}): its evaluation steps at {@link REROLL_STEPS_PER_EVAL_STEP},
   *  the room-label relocation its drawing noted at {@link REROLL_STEPS_PER_ANALYSIS_STEP}, and its
   *  drawing (the summed length of its SVG pages) at {@link REROLL_STEPS_PER_UNIT} steps a code unit. */
  compileSteps: number;
  /** The baseline's `describe()` and the steps its metered analysis noted: made only when a proof
   *  is about to be charged ({@link describedBaseline}). */
  described?: { result: SceneSummary; steps: number };
  /** What a `describe()` or a `lint()` stopped part-way had noted ({@link BaselineRoom}): a lower
   *  bound of its steps, so a later call with no more room refuses without making it again. */
  describedAtLeast?: number;
  lintedAtLeast?: number;
  /** With its `lint()` too, the steps that noted and the whole per-proof charge
   *  ({@link analysedBaseline}). */
  analysed?: { baseline: Baseline; proofSteps: number; lintSteps: number };
}

/** The evaluation steps the baseline's resolution spent. An import-free, plugin-free plan is read
 *  back from the parse and resolve memos the baseline's compile just filled, so it resolves
 *  nothing again; a plan with an `import` or a plugin resolves once more here, once per baseline. */
function baselineSteps(source: string, opts: CompileOptions): number {
  const registry = opts.plugins?.length ? createRegistry(opts.plugins) : BUILTIN_REGISTRY;
  const world = opts.world ?? NULL_WORLD;
  const { plan } = parse(source, registry);
  if (!plan) return 0;
  return evaluationSteps(resolveAll(link(plan, world, registry).plan, registry, world));
}

/** The one memo slot: a SUCCESSFUL baseline and the key it was computed under. */
let cached:
  | { source: string; world: CompileOptions["world"]; plugins: CompileOptions["plugins"]; ctx: BaselineContext }
  | undefined;

/**
 * Empty the baseline memo. `clearCache()` (`src/index.ts`) calls it, so an embedder that
 * clears the compile cache after an imported module changed under the same `World`
 * never gets a stale baseline back.
 *
 * @internal Not part of the public surface (`src/index.ts` does not re-export it).
 */
export function resetRerollCache(): void {
  cached = undefined;
}

/** The original source's own compile, needed by every candidate's proof — computed
 *  once and kept in a SINGLE slot keyed by source text (and `world`/`plugins`
 *  identity, compared by reference: the LSP always passes the same `undefined`, so
 *  its repeat requests on an unchanged document hit this every time); its
 *  `describe()` and `lint()` join it once a proof needs them ({@link analysedBaseline}).
 *  Returns `null` when the source fails to parse or carries any error diagnostic —
 *  nothing is ever offered against a broken plan — and that `null` is never memoized
 *  (the error may be in an imported module that the same `world` reads fixed next time).
 *  `onErrors`, when given, receives that compile's error diagnostics on the `null` path. */
function getBaseline(
  source: string,
  opts: RerollOptions,
  onErrors?: (errors: Diagnostic[]) => void,
): BaselineContext | null {
  if (cached && cached.source === source && cached.world === opts.world && cached.plugins === opts.plugins) {
    return cached.ctx;
  }
  cached = undefined;

  const pipelineOpts: CompileOptions = checkedOptions({ world: opts.world, plugins: opts.plugins });
  // The room-label relocation the drawing counted (`src/draw-meter.ts`), in steps: the one analysis
  // a compile notes, which every proof's twin compile repeats.
  const { value: compiled, steps: drawnLabels } = countAnalysisSteps(() => compileUncached(source, pipelineOpts));
  if (!compiled.ast || compiled.errors.length > 0) {
    onErrors?.(compiled.diagnostics.filter((d) => d.severity === "error"));
    return null;
  }
  const plan = compiled.ast;
  const pipeline = toProofPipeline(compiled);
  const drawn = pipeline.pages.reduce((n, svg) => n + svg.length, 0);
  const compileSteps =
    baselineSteps(source, pipelineOpts) * REROLL_STEPS_PER_EVAL_STEP +
    drawnLabels * REROLL_STEPS_PER_ANALYSIS_STEP +
    drawn * REROLL_STEPS_PER_UNIT;
  const ctx: BaselineContext = { source, plan, bound: collectBoundNames(plan), pipelineOpts, pipeline, compileSteps };
  cached = { source, world: opts.world, plugins: opts.plugins, ctx };
  return ctx;
}

/**
 * How many analysis steps one proof's charge still has room for beside `known` steps of it, the
 * room the baseline's own `describe()` or `lint()` may use: the first proof is charged each step
 * they note, at {@link REROLL_STEPS_PER_ANALYSIS_STEP}, so once they note more than this it cannot
 * fit and what is left of them would be made for nothing.
 */
type BaselineRoom = (known: number) => number;

const ANY_ROOM: BaselineRoom = () => Infinity;

/** `ctx`'s `describe()`, made once, and the steps its metered analysis noted (room adjacency;
 *  `src/analysis-steps.ts`); `null` when they pass `room`, at the note that passes it. */
function describedBaseline(ctx: BaselineContext, room: BaselineRoom): { result: SceneSummary; steps: number } | null {
  const limit = room(ctx.compileSteps);
  if (!ctx.described) {
    if ((ctx.describedAtLeast ?? 0) > limit) return null;
    const run = countAnalysisWithin(limit, () => describe(ctx.source, ctx.pipelineOpts));
    if (run.stopped) {
      ctx.describedAtLeast = run.steps;
      return null;
    }
    ctx.described = { result: run.value, steps: run.steps };
  }
  return ctx.described.steps > limit ? null : ctx.described;
}

/** `ctx` with its `describe()` and `lint()` made (once) and its whole per-proof charge: the
 *  compile's part ({@link BaselineContext.compileSteps}) plus the steps their metered analysis
 *  spent (room adjacency, `W_BOUNDARY_NO_WALL`, the relocation of the storeys `lint()` draws;
 *  `src/analysis-steps.ts`) at {@link REROLL_STEPS_PER_ANALYSIS_STEP}, which every proof's twin
 *  spends again. Each is held to `room` as it runs: `stopped` names the one that passed it. */
function analysedBaseline(
  ctx: BaselineContext,
  room: BaselineRoom,
): { baseline: Baseline; proofSteps: number } | { stopped: "describe" | "lint" } {
  const described = describedBaseline(ctx, room);
  if (!described) return { stopped: "describe" };
  const known = ctx.compileSteps + described.steps * REROLL_STEPS_PER_ANALYSIS_STEP;
  const limit = room(known);
  if (ctx.analysed) return ctx.analysed.lintSteps > limit ? { stopped: "lint" } : ctx.analysed;
  if ((ctx.lintedAtLeast ?? 0) > limit) return { stopped: "lint" };
  const linted = countAnalysisWithin(limit, () => lint(ctx.source, ctx.pipelineOpts));
  if (linted.stopped) {
    ctx.lintedAtLeast = linted.steps;
    return { stopped: "lint" };
  }
  const baseline: Baseline = {
    pipeline: ctx.pipeline,
    describeFacts: describeFacts(described.result),
    describeDiagTriples: diagTriples(described.result.diagnostics),
    lintPairs: lintPairs(linted.value),
  };
  const proofSteps = known + linted.steps * REROLL_STEPS_PER_ANALYSIS_STEP;
  ctx.analysed = { baseline, proofSteps, lintSteps: linted.steps };
  return ctx.analysed;
}

/**
 * What every proof of `source` is charged besides its twin's length
 * ({@link analysedBaseline}), or `null` when no candidate is ever proven (the plan
 * does not compile cleanly).
 *
 * @internal Exported for `test/analysis-meter-byte-identity.test.ts`, which pins each term.
 */
export function rerollProofSteps(source: string, opts: RerollOptions = {}): number | null {
  const ctx = getBaseline(source, opts);
  if (!ctx) return null;
  const analysed = analysedBaseline(ctx, ANY_ROOM);
  return "stopped" in analysed ? null : analysed.proofSteps;
}

/**
 * What {@link rerollChecked} returns: the suggestions it proved, and whether it tried every
 * candidate.
 */
export interface RerollResult {
  /**
   * The proven suggestions, exactly what {@link reroll} returns: the plan body's runs in source
   * order, then each component body's. Sort by `span.start` before applying several.
   */
  suggestions: RerollSuggestion[];
  /**
   * `false` when the work budget ran out (`MAX_REROLL_PROOF_STEPS`, `src/reroll.ts`) before every
   * candidate was found and proven: `suggestions` then holds those proven before it ran out, the
   * leading part, in that order, of what an unbounded search offers (so component bodies are the
   * last tried); the rest were never tried. `true` otherwise, also when nothing was offered and
   * when the plan does not compile.
   */
  complete: boolean;
  /**
   * Present only when the plan does not parse or carries an error diagnostic: those errors, as
   * `compile()` reports them, from the one compile the call made. Nothing is offered then.
   */
  diagnostics?: Diagnostic[];
}

/**
 * The work one {@link reroll} may spend finding and proving its candidates, in evaluation steps:
 * eight times {@link MAX_EVAL_STEPS}, what eight resolutions at the evaluator's own limit may
 * spend. Each candidate's proof is charged BEFORE its twin is built: the baseline's evaluation
 * steps (the twin evaluates the same plan) at {@link REROLL_STEPS_PER_EVAL_STEP} a step, the steps
 * its metered analysis noted (room adjacency in `describe()`, `W_BOUNDARY_NO_WALL` in `lint()`,
 * and the room-label relocation its compile and its `lint()` drew; `src/analysis-steps.ts`) at
 * {@link REROLL_STEPS_PER_ANALYSIS_STEP} a step, plus {@link REROLL_STEPS_PER_UNIT} steps for each
 * code unit of the twin's source and of the baseline's drawing (the summed length of its SVG
 * pages), which is what the twin's compile, `describe()` and `lint()` read and draw. Detection is
 * charged one step per code unit of each statement it compares, twice each run it prints,
 * and one step per gap plus its length for the source checks. Once the budget runs out,
 * {@link RerollResult.complete} is `false` and detection stops.
 *
 * The baseline (the plan's own compile, `describe()` and `lint()`, which every proof compares its
 * twin against) is not charged: it is made before the first proof, and only as far as a proof
 * can still fit. Its compile's part of the charge is known first; its `describe()` and then its
 * `lint()` are counted as they run, each analysis step at the rate the first proof is charged for
 * it. At the first note that leaves no room for that proof (with its twin's length), the call stops
 * there, `complete: false`, and the rest of the baseline is never made. So the baseline's own
 * noted analysis is under this budget too, but for the one storey's analysis that crossed it. A
 * plan with no candidate is only compiled.
 *
 * The rates are set so that a proof is charged at least one step for each 50 ns or so it takes,
 * and the whole budget, spent on one proof and the baseline it repeats, about 4 s on one machine.
 * They are proxies, not meters: a proof's unmetered work (`lint()`'s other rules, whose own caps
 * are counts not calibrated to steps) is covered only as far as it grows with what is counted.
 * The metered analyses run under a step meter of their own PER STOREY and note when they end, so a
 * storey's may pass the room left by up to `MAX_EVAL_STEPS` before the baseline stops; the storeys
 * after it are not analysed. The plan's one compile is not cut. No wall-clock bound, hosted or
 * local, follows from this budget.
 *
 * Measured, one machine (times for information): 300 overlapping round rooms, 3,000 overlapping
 * rectangles in two rows, walls whose run lookups walk many cells of a small grid, and 200 rooms
 * with arc edges were each proven once, 2 to 13 s a call, and 2,000 small rooms whose long names
 * bury one another made their whole baseline and no proof, about 8 s; now no proof of any of them
 * fits the budget, and each call ends with its baseline or part of it, in 1 to 3.5 s. Each of
 * those shapes, at the size where one proof just fits the budget, takes under 2 s; runs of small
 * unwalled rooms (4 KiB to 16 KiB) spend the budget in 2 to 3 s, and a 64 KiB plan of three-room,
 * -wall or -window runs in under 3.5 s. Over `examples/` the costliest (`showcase/riverside-house.arch`,
 * three proofs) spends 25,847,019 of the 40,000,000, so every example is complete and offers
 * exactly what the unbounded search did; `test/reroll-budget.test.ts` pins both.
 */
export const MAX_REROLL_PROOF_STEPS = 8 * MAX_EVAL_STEPS;

/**
 * The steps one code unit of a proof's source or drawing is charged ({@link MAX_REROLL_PROOF_STEPS}).
 * Set from the costliest of the shapes measured for this card, runs of unwalled square rooms
 * (about 3.6 µs a unit at 4 KiB, where the evaluator spends about 0.13 µs a step). It is a
 * proxy for the work a proof's compile, `describe()` and `lint()` do, not a meter of it: a shape
 * whose unmetered work grows faster than its source and drawing costs far more time per charged
 * step. The room-label relocation, which did (thousands of small labelled rooms), is charged as
 * its own count ({@link MAX_REROLL_PROOF_STEPS}).
 */
export const REROLL_STEPS_PER_UNIT = 32;

/**
 * The steps a proof is charged for each evaluation step the baseline's resolution spent
 * ({@link MAX_REROLL_PROOF_STEPS}). A resolution step is calibrated to the evaluator (about
 * 140 ns, `src/expr.ts`), but the overlap tests of round rooms charged to it took about 230 ns a
 * step, and a proof's charge is set to about 50 ns a step, so that the whole budget spent on one
 * proof and the baseline it repeats takes about 4 s.
 */
export const REROLL_STEPS_PER_EVAL_STEP = 5;

/**
 * The steps a proof is charged for each step a metered analysis noted while the baseline was
 * compiled, described and linted ({@link MAX_REROLL_PROOF_STEPS}): the room-label relocation,
 * room adjacency and `W_BOUNDARY_NO_WALL` (`src/analysis-steps.ts`). Their steps are calibrated
 * to about 140 ns (`RING_READS_PER_STEP`, `src/geometry/polygon.ts`), but a proof spent 250 to
 * 340 ns for each one its plan noted (300 overlapping round rooms, 3,000 overlapping rectangles,
 * 2,000 small labelled rooms, walls whose run lookups walk many cells, rooms with arc edges), the
 * unmetered work of `lint()` that grows with them included, and the relocation of the labels of
 * runs of small unwalled rooms about 700 ns a step (its floor tests). At 14 a step, a proof of
 * those shapes is charged about 50 ns a step or less.
 */
export const REROLL_STEPS_PER_ANALYSIS_STEP = 14;

/** @internal What {@link rerollWithin} returns: the result and what it spent, for the tests. */
export interface RerollRun extends RerollResult {
  /** The steps charged, detection and proofs together; at most the limit it was given. */
  steps: number;
  /** The candidates proven (each a twin compile, `describe()` and `lint()`), held or not. */
  proofs: number;
  /**
   * Where the run stopped, present only when it is not `complete`: finding the candidates, after
   * the plan's compile, in its `describe()` or its `lint()` (no proof made), or before a proof.
   */
  stoppedAt?: RerollStop;
}

/** @internal See {@link RerollRun.stoppedAt}. */
export type RerollStop = "detection" | "compile" | "describe" | "lint" | "proof";

/**
 * Prove `candidates` in order against `ctx`'s baseline, charging each proof to `meter` before its
 * twin is built (see {@link MAX_REROLL_PROOF_STEPS}); stop at the first that does not fit.
 */
function proveWithin(
  source: string,
  ctx: BaselineContext,
  candidates: Candidate[],
  meter: RerollMeter,
): { suggestions: RerollSuggestion[]; proofs: number; stoppedAt?: RerollStop } {
  const suggestions: RerollSuggestion[] = [];
  let proofs = 0;
  for (const c of candidates) {
    const twinLength = source.length - (c.span.end - c.span.start) + c.replacement.length;
    const twinSteps = twinLength * REROLL_STEPS_PER_UNIT;
    // The compile's part of the charge is a lower bound of the whole: when it does not fit, the
    // proof would not either, so the baseline's `describe()` and `lint()` are not made for it.
    if (!fits(meter, ctx.compileSteps + twinSteps))
      return { suggestions, proofs, stoppedAt: proofs ? "proof" : "compile" };
    const analysed = analysedBaseline(ctx, (known) =>
      Math.floor((meter.limit - meter.used - twinSteps - known) / REROLL_STEPS_PER_ANALYSIS_STEP),
    );
    if ("stopped" in analysed) {
      meter.exhausted = true;
      return { suggestions, proofs, stoppedAt: proofs ? "proof" : analysed.stopped };
    }
    const { baseline, proofSteps } = analysed;
    if (!charge(meter, proofSteps + twinSteps)) return { suggestions, proofs, stoppedAt: "proof" };
    proofs++;
    if (proves(source, c.span, c.replacement, ctx.pipelineOpts, baseline)) suggestions.push(c);
  }
  return { suggestions, proofs };
}

/**
 * {@link reroll} under a caller's step limit and run finder, optionally only for candidates
 * touching `range` (filtered before any is proven).
 *
 * @internal Exported for `test/reroll-budget.test.ts` (a small `limit` runs out on a small plan;
 * the steps spent are its margins). Not part of the public surface (`src/index.ts` does not
 * re-export it).
 */
export function rerollWithin(
  source: string,
  opts: RerollOptions,
  limit: number,
  find: RunFinder = findRun,
  range?: Span,
): RerollRun {
  const failed: { diagnostics?: Diagnostic[] } = {};
  const ctx = getBaseline(source, opts, (d) => {
    failed.diagnostics = d;
  });
  if (!ctx) return { suggestions: [], complete: true, steps: 0, proofs: 0, ...failed };
  const meter: RerollMeter = { used: 0, limit, exhausted: false };
  const found = detectCandidates(ctx.plan, source, ctx.bound, find, meter);
  if (meter.exhausted)
    return { suggestions: [], complete: false, steps: meter.used, proofs: 0, stoppedAt: "detection" };
  const candidates = range ? found.filter((c) => spansTouch(c.span, range)) : found;
  const { suggestions, proofs, stoppedAt } = proveWithin(source, ctx, candidates, meter);
  return { suggestions, complete: !stoppedAt, steps: meter.used, proofs, ...(stoppedAt ? { stoppedAt } : {}) };
}

/**
 * {@link reroll}, and whether it tried every candidate: `complete` is `false` when its work budget
 * ran out first, and `suggestions` then holds those proven before it did. Pure, synchronous, and
 * bounded in the number of proofs it runs. A plan that fails to parse or carries any error diagnostic gives
 * `{ suggestions: [], complete: true, diagnostics }` with those errors: errors in the source are never
 * thrown, and a caller that must tell a broken plan from a clean one need not compile it again.
 */
export function rerollChecked(source: string, opts: RerollOptions = {}): RerollResult {
  const { suggestions, complete, diagnostics } = rerollWithin(source, opts, MAX_REROLL_PROOF_STEPS);
  return { suggestions, complete, ...(diagnostics ? { diagnostics } : {}) };
}

/**
 * Detect runs of ≥3 consecutive statements in arithmetic progression across
 * every statement list in `source` (the plan body, a component body, a
 * `for`/`if`/`while` body, a `level`, a `zone`) and offer a proven-equivalent
 * `for` loop for each. Pure and synchronous; returns `[]` on a plan that fails
 * to parse or carries any error diagnostic (compile or resolve) — nothing is
 * ever offered against a broken plan. `opts.world`/`opts.plugins` are threaded
 * through detection AND the proof obligation, exactly as `compile()` takes
 * them, so a plan whose statements come from an `import`ed module can still be
 * proven equivalent through the same modules. Bounded: past its work budget it
 * returns the suggestions proven so far, and {@link rerollChecked} says whether that happened.
 */
export function reroll(source: string, opts: RerollOptions = {}): RerollSuggestion[] {
  return rerollWithin(source, opts, MAX_REROLL_PROOF_STEPS).suggestions;
}

/**
 * {@link reroll} with the run finder supplied by the caller.
 *
 * @internal Exported for `test/reroll-findrun-oracle.test.ts`, which runs the
 * whole pipeline once with {@link findRun} and once with the old shrinking
 * search (its oracle) and requires identical suggestions. Not part of the
 * public surface (`src/index.ts` does not re-export it).
 */
export function rerollWith(source: string, opts: RerollOptions, find: RunFinder): RerollSuggestion[] {
  return rerollWithin(source, opts, MAX_REROLL_PROOF_STEPS, find).suggestions;
}

/**
 * `reroll`, filtered to candidates whose span touches `range` BEFORE the
 * (expensive) proof obligation runs — a candidate outside the request's range
 * is never compiled/described/linted at all. Used by `lsp.ts`'s `refactorActions`,
 * which an editor calls on every selection change; a candidate far from the
 * cursor costs nothing here beyond the cheap structural detection every
 * `refactorActions` call already needs to decide what touches the range.
 * Bounded by the same budget as {@link reroll}.
 *
 * @internal Not part of the public surface (`src/index.ts` does not re-export
 * it) — `lsp.ts` is a sibling module in `src/` and imports it directly.
 */
export function rerollInRange(source: string, range: Span, opts: RerollOptions = {}): RerollSuggestion[] {
  return rerollWithin(source, opts, MAX_REROLL_PROOF_STEPS, findRun, range).suggestions;
}
