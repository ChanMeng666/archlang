/**
 * Replace a root room's literal width or its named integer binding, checking both drafts against the compiler.
 * The edit's step meter pays for text passes, copies, tokens and node visits before the work.
 */
import type { FloorClause, LetNode, PlanNode, RoomNode, Statement } from "./ast.js";
import { compile } from "./compile.js";
import { eachStatement, exprChildren, statementBodies, statementExprs } from "./cursor.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, type Expr, withStepMeter } from "./expr.js";
import { Data } from "./fix-apply.js";
import { idSpanOf } from "./id-spans.js";
import { utf8ByteLength } from "./input-limit.js";
import { resolve, type ResolvedPlan, type RRoom } from "./ir.js";
import { lex, type Token } from "./lexer.js";
import { MODEL_RANGE_MM } from "./num-format.js";
import { siteBlock } from "./site-block.js";

export interface EditRequest {
  room: string;
  set: string;
  old: string;
  via?: string;
}

type Side = "parent" | "candidate";
interface ParameterRead {
  /** Half-open UTF-8 bytes in the parent, including inside interpolated strings. */
  span: Span;
  line: number;
  /** `unknown`: the name is written there, but no walk of the syntax tree reached it. */
  kind: Statement["kind"] | "axes" | "site" | "height" | "clear" | "unknown";
  /** Eligible for an element row in impact.changed/held. A particular change may still be silent. */
  reported: boolean;
}

type Refusal = {
  ok: false;
  written: false;
  reason:
    | "changed-draft"
    | "invalid-text"
    | "unsupported-field"
    | "room-id"
    | "not-root"
    | "imports"
    | "levels"
    | "unsupported-shape"
    | "duplicate-clause"
    | "parameter"
    | "via-mismatch"
    | "ambiguous-parameter"
    | "unreported-read"
    | "expression"
    | "unexpected-via"
    | "changed-number"
    | "invalid-literal"
    | "out-of-range"
    | "unchanged"
    | "grid-snapped"
    | "compile-error"
    | "step-limit";
  parameter?: string;
  reads?: ParameterRead[];
  line?: number;
  side?: Side;
  diagnostics?: Diagnostic[];
};

export type EditResult =
  | Refusal
  | {
      ok: true;
      written: false;
      target: { room: string; field: "size.w"; via?: string };
      reads?: ParameterRead[];
      /** Half-open [start, end) in the parent's UTF-8 bytes. Diagnostics keep their own coordinates. */
      span: { start: number; end: number };
      span_unit: "utf8-byte";
      old: string;
      replacement: string;
      source: string;
      before_mm: number;
      after_mm: number;
    };

function refuse(reason: Refusal["reason"]): Refusal {
  return { ok: false, written: false, reason };
}

// A component need never be called and a branch need never run. Distinguish their
// declarations from a missing id even when the resolver emitted no such room.
function nestedRoom(plan: PlanNode, id: string): boolean {
  function inside(body: Statement[]): boolean {
    chargeSteps(body.length);
    for (const s of body) {
      if (s.kind === "room") {
        chargeSteps(s.id.length);
        if (s.id === id) return true;
      }
      if (statementBodies(s).some(inside)) return true;
    }
    return false;
  }
  chargeSteps(plan.components.size + plan.body.length);
  for (const c of plan.components.values()) if (inside(c.body)) return true;
  return plan.body.some((s) => statementBodies(s).some(inside));
}

// The parser elides parentheses, normalises units and drops trivia. Require the
// original four tokens and only horizontal space between '=' and the digits.
function bindingNumber(source: string, tokens: Token[], binding: LetNode): Span | undefined {
  const { span, name, value } = binding;
  if (!span || value.t !== "num") return;
  chargeSteps(tokens.length + name.length + 4);
  const i = tokens.findIndex((t) => t.start === span.start);
  const eq = tokens[i + 2];
  const n = tokens[i + 3];
  if (
    tokens[i]?.value !== "let" ||
    tokens[i + 1]?.value !== name ||
    eq?.type !== "equals" ||
    n?.type !== "number" ||
    n.end !== span.end ||
    n.num !== value.value
  )
    return;
  chargeSteps(2 * (n.end - eq.end));
  if (!/^[ \t]*[0-9]+$/.test(source.slice(eq.end, n.end)) || value.value <= 0) return;
  return { start: n.start, end: n.end };
}

// Repeated height and boundary settings can discard an entire expression
// before the AST walk. Decline if the discarded text could also read the
// name. The earlier spans for these settings are disjoint.
function lostExpression(tokens: Token[], diagnostics: Diagnostic[], name: string): boolean {
  chargeSteps(2 * diagnostics.length);
  const earlier = new Map<number, number>();
  for (const d of diagnostics) {
    if (d.code === "W_DIAGNOSTIC_LIMIT") return true;
    if (d.code !== "W_SETTING_REPEATED") continue;
    const span = d.relatedSpans?.[0]?.span;
    if (span) earlier.set(span.start, span.end);
  }
  if (!earlier.size) return false;
  chargeSteps(2 * tokens.length);
  let end = 0;
  for (const t of tokens) {
    chargeSteps(t.value.length);
    const stop = earlier.get(t.start);
    if (stop && (t.value === "height" || t.value === "boundary")) end = stop;
    else if (t.start < end && (t.type === "string" || (t.type === "ident" && t.value === name))) return true;
  }
  return false;
}

// Match the elements impact compares by the originating statement, not by id or
// a sampled 'why' chain. A demolished wall, a dormant branch and an uncalled
// component emit no such row. A generator's children are not the generator.
function parameterReads(
  source: string,
  plan: PlanNode,
  ir: ResolvedPlan,
  binding: LetNode,
  widthStart: number,
  tokens: Token[],
): ParameterRead[] | undefined {
  chargeSteps(2 * (ir.elements.length + ir.walls.length));
  const rows = new Map<number, string>();
  for (const e of ir.elements) {
    if (e.span && e.kind !== "wall" && e.kind !== "walls") rows.set(e.span.start, e.kind);
  }
  for (const w of ir.walls) if (w.span && !w._derived) rows.set(w.span.start, "wall");

  type Kind = ParameterRead["kind"];
  const uses = new Map<number, { kind: Kind; reported: boolean }>();
  let ambiguous = false;
  const matches = (name: string) => {
    chargeSteps(name.length);
    return name === binding.name;
  };
  function visit(e: Expr, kind: Kind, reported = false): void {
    chargeSteps(1);
    if (e.t === "fnlit") {
      chargeSteps(e.params.length);
      if (e.params.some(matches)) ambiguous = true;
    }
    if (e.t === "ref" && matches(e.name)) {
      const s = e.span;
      chargeSteps(2 * e.name.length + 1);
      if (!s || s.end - s.start !== e.name.length || source.slice(s.start, s.end) !== e.name) ambiguous = true;
      else uses.set(s.start, { kind, reported });
    }
    // A number cannot be a callee. Even a dormant call makes the binding suspect.
    if (e.t === "call" && matches(e.callee)) ambiguous = true;
    if (e.t === "str") chargeSteps(2 * e.parts.length);
    if (e.t === "if") {
      visit(e.cond, kind);
      visit(e.then, kind, reported);
      visit(e.else, kind, reported);
      return;
    }
    for (const child of exprChildren(e)) visit(child, kind, reported);
  }

  // Prepay statement visits and the cursor's expression lists together: each
  // statement and each written expression root consumes source of its own.
  chargeSteps(3 * source.length + plan.components.size);
  for (const c of plan.components.values()) {
    chargeSteps(c.params.length);
    if (c.params.some(matches)) ambiguous = true;
  }
  if (plan.height) visit(plan.height, "height");
  if (plan.clear) visit(plan.clear, "clear");
  if (plan.axes) for (const axis of [plan.axes.x, plan.axes.y]) for (const e of axis) visit(e, "axes");
  for (const p of siteBlock(plan)?.boundary ?? []) {
    visit(p.x, "site");
    visit(p.y, "site");
  }
  eachStatement(plan, (s) => {
    if (s !== binding && (s.kind === "let" || s.kind === "assign") && matches(s.name)) ambiguous = true;
    if (s.kind === "for" && matches(s.varName)) ambiguous = true;
    const reported = !!s.span && rows.get(s.span.start) === s.kind;
    const read = (e: Expr) => visit(e, s.kind, reported);
    // Avoid spreading an unbounded argument list into the cursor's sink.
    if (s.kind === "instance" || s.kind === "place") {
      for (const arg of s.args) read(arg);
      if (s.kind === "place") {
        read(s.at.x);
        read(s.at.y);
      }
    } else for (const e of statementExprs(s)) read(e);
    // These measures are absent from statementExprs.
    if (s.kind === "stair") for (const p of s.pieces ?? []) if (p.winders) read(p.winders);
    function floor(f: FloorClause | undefined) {
      const b = f?.boards;
      if (!b) return;
      read(b.size.w);
      read(b.size.h);
      if (b.joint) read(b.joint);
      if (typeof b.along === "object") read(b.along);
      if (b.origin) {
        read(b.origin.x);
        read(b.origin.y);
      }
    }
    if (s.kind === "room") floor(s.floor);
    if (s.kind === "strip") for (const r of s.rooms) floor(r.floor);
  });
  if (ambiguous || !uses.has(widthStart)) return;

  // Fail closed: the walk is only as complete as the field lists it reads. Every word spelling
  // the name outside its own `let` must be a read the walk found, or it is listed as unknown.
  chargeSteps(tokens.length);
  let own = false;
  for (const t of tokens) {
    if (t.type === "string") {
      unseenInString(t);
      continue;
    }
    if (t.type !== "ident" || t.value !== binding.name) continue;
    if (!own && binding.span && t.start >= binding.span.start && t.end <= binding.span.end) {
      own = true;
      continue;
    }
    if (!uses.has(t.start)) uses.set(t.start, { kind: "unknown", reported: false });
  }

  // A string is one token, and its interpolations read names too (`len("{p}")` is a number). The
  // spelling inside braces must likewise be a read the walk found. Whole words only, conservatively.
  function unseenInString(t: Token): void {
    const raw = t.raw ?? "";
    chargeSteps(2 * raw.length + 1);
    const base = t.start + 1;
    const word = (c: string | undefined) => c !== undefined && /[\w.]/.test(c);
    let depth = 0;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") depth = Math.max(0, depth - 1);
      else if (
        depth > 0 &&
        raw.startsWith(binding.name, i) &&
        !word(raw[i - 1]) &&
        !word(raw[i + binding.name.length]) &&
        !uses.has(base + i)
      ) {
        uses.set(base + i, { kind: "unknown", reported: false });
      }
    }
  }

  // Cursor order can differ from source order. One forward pass orders the
  // reads and counts lines and bytes, with disjoint slices even for many uses.
  chargeSteps(3 * source.length + 2 * uses.size + binding.name.length);
  const reads: ParameterRead[] = [];
  const length = utf8ByteLength(binding.name);
  let line = 1,
    start = 0,
    previous = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === "\n") line++;
    const use = uses.get(i);
    if (!use) continue;
    start += utf8ByteLength(source.slice(previous, i));
    previous = i;
    reads.push({ ...use, line, span: { start, end: start + length } });
  }
  return reads;
}

interface Location {
  ok: true;
  declaration: Span;
  span: Span;
  width: number;
  binding?: Span;
  reads?: ParameterRead[];
  fail: (reason: Refusal["reason"]) => Refusal;
}

function locate(source: string, id: string, side: Side, via?: string): Location | Refusal {
  const { ast, diagnostics, errors } = compile(source, { noCache: true });
  const fail = (reason: Refusal["reason"]): Refusal => ({ ...refuse(reason), side, diagnostics });
  if (!ast) return fail("compile-error");
  if (ast.imports.length) return fail("imports");
  chargeSteps(ast.body.length);
  if (ast.body.some((s) => s.kind === "level")) return fail("levels");
  if (errors.length) {
    // Blame the room only for a fault that is its own. The same error elsewhere is the plan's.
    chargeSteps(ast.body.length * (id.length + 1) + diagnostics.length * (id.length + 1));
    const own = ast.body.filter((s) => s.kind === "room" && s.id === id);
    const clash = `Duplicate id "${id}"`;
    if (diagnostics.some((d) => d.code === "E_DUP_ID" && d.message === clash)) {
      return fail(!own.length && nestedRoom(ast, id) ? "not-root" : "room-id");
    }
    const inside = (d: Span) => own.some(({ span: s }) => s && d.start >= s.start && d.end <= s.end);
    chargeSteps(diagnostics.length * own.length);
    if (diagnostics.some((d) => d.code === "E_DUP_CLAUSE" && d.span && inside(d.span))) return fail("duplicate-clause");
    return fail("compile-error");
  }

  // Without imports resolve reads the compiler's memoised plan. Match the actual
  // declaration, never an automatic id, a label or a suffix of an instance id.
  chargeSteps(ast.body.length);
  const { ir } = resolve(ast);
  const { elements } = ir;
  chargeSteps(elements.length);
  let room: RRoom | undefined;
  for (const e of elements) {
    if (e.kind !== "room") continue;
    chargeSteps(e.id.length);
    if (e.id !== id) continue;
    if (room || !e._idAuthored) return fail("room-id");
    room = e;
  }
  if (!room) return fail(id && nestedRoom(ast, id) ? "not-root" : "room-id");
  if (room._placement === "strip") return fail("unsupported-shape");
  chargeSteps(ast.body.length + source.length);
  const node = ast.body.find((s): s is RoomNode => s.kind === "room" && s.id === id);
  if (!node || room._instance || room._zone || room._file) return fail("not-root");
  const { span, sizeSpan, size } = node;
  if (!span || !idSpanOf(node) || room.span?.start !== span.start || room.span.end !== span.end) {
    return fail("room-id");
  }
  if (!node.at || !size || !sizeSpan) return fail("unsupported-shape");

  // sizeSpan starts AFTER the keyword. Parentheses disappear from the AST, so
  // a numeric expression alone cannot establish that the width was one token.
  const { start, end } = sizeSpan;
  if (start < span.start || start >= end || end > span.end || span.end > source.length) return fail("expression");
  chargeSteps(3 * source.length + 1); // lex key, source check and at most one token per unit plus EOF
  const { tokens } = lex(source);
  chargeSteps(tokens.length + 4);
  const i = tokens.findIndex((t) => t.start === start);
  const t = tokens[i];
  if (!t || t.end > end || tokens[i - 1]?.value !== "size") return fail("expression");
  let stop = t.end;
  if (t.type === "dimension") {
    chargeSteps(2 * t.value.length);
    const x = t.value.indexOf("x");
    if (t.end !== end || x <= 0 || x !== t.value.lastIndexOf("x")) return fail("expression");
    stop = start + x;
  } else {
    const sep = tokens[i + 1];
    if (sep?.type !== "ident" || sep.value !== "x" || sep.end >= end) return fail("expression");
    chargeSteps(tokens.length + t.value.length);
    if (!tokens.some((h) => h.end === end)) return fail("expression");
    if (t.type === "ident" && size.w.t === "ref" && t.value === size.w.name) {
      // An axis is one word too, and so is a built-in name. Only a `let` can be named as a parameter.
      chargeSteps(ast.body.length + source.length + t.value.length);
      const binding = ast.body.find((s): s is LetNode => s.kind === "let" && s.name === t.value);
      if (!binding) return fail("expression");
      if (via !== t.value) {
        return { ...fail(via === undefined ? "parameter" : "via-mismatch"), parameter: t.value };
      }
      const number = bindingNumber(source, tokens, binding);
      if (!number || !binding.span || binding.span.end > span.start) return fail("expression");
      if (lostExpression(tokens, diagnostics, via)) return fail("ambiguous-parameter");
      const reads = parameterReads(source, ast, ir, binding, start, tokens);
      if (!reads) return fail("ambiguous-parameter");
      chargeSteps(reads.length);
      const hidden = reads.find((r) => !r.reported);
      const reject = (reason: Refusal["reason"]): Refusal =>
        side === "parent" ? { ...fail(reason), parameter: via, reads } : fail(reason);
      if (hidden) return { ...reject("unreported-read"), line: hidden.line };
      return {
        ok: true,
        declaration: span,
        binding: binding.span,
        reads,
        span: number,
        width: room.size.w,
        fail: reject,
      };
    }
    if (t.type !== "number") return fail("expression");
  }
  if (size.w.t !== "num" || t.num !== size.w.value) return fail("expression");
  if (via !== undefined) return fail("unexpected-via");
  return { ok: true, declaration: span, span: { start, end: stop }, width: room.size.w, fail };
}

function sameBinding(before: Location, after: Location, byte: number, delta: number): boolean {
  if (!before.binding) return !after.binding;
  if (after.binding?.start !== before.binding.start || after.binding.end !== before.binding.end + delta) return false;
  const reads = after.reads;
  if (!before.reads || !reads || before.reads.length !== reads.length) return false;
  chargeSteps(2 * reads.length);
  return before.reads.every((r, i) => {
    const next = reads[i]!;
    const shift = r.span.start < byte ? 0 : delta;
    return (
      r.kind === next.kind &&
      r.reported === next.reported &&
      r.span.start + shift === next.span.start &&
      r.span.end + shift === next.span.end
    );
  });
}

function attempt(current: string, expected: string, request: EditRequest): EditResult {
  chargeSteps(current.length + expected.length);
  if (current !== expected) return refuse("changed-draft");
  const { room, old, set, via } = request;
  chargeSteps(current.length + room.length + old.length + set.length + (via?.length ?? 0));
  if ([current, room, old, set, via ?? ""].some((s) => /[\uD800-\uDFFF]/u.test(s))) return refuse("invalid-text");
  // Before the old number: `old` for another field would otherwise read as a changed width.
  if (!set.startsWith("size.w=")) return refuse("unsupported-field");
  const before = locate(current, room, "parent", via);
  if (!before.ok) return before;
  const { start, end } = before.span;
  chargeSteps(2 * (end - start));
  if (current.slice(start, end) !== old) return before.fail("changed-number");
  chargeSteps(3 * set.length + 2 * old.length);
  const replacement = set.slice("size.w=".length);
  const w = Number(old);
  const next = Number(replacement);
  if (!/^[0-9]+$/.test(old) || !/^[0-9]+$/.test(replacement) || w <= 0 || next <= 0) {
    return before.fail("invalid-literal");
  }
  if (w > MODEL_RANGE_MM || next > MODEL_RANGE_MM) return before.fail("out-of-range");
  if (w === next) return before.fail("unchanged");
  if (before.width !== w) return before.fail("grid-snapped");

  // One edit in the fix applier's original UTF-16 coordinates. Only the
  // returned patch uses bytes. Its literal is ASCII, so its length is exact.
  const delta = replacement.length - old.length;
  chargeSteps(2 * current.length + delta);
  const data = new Data(current);
  data.replaceRange(start, end, replacement);
  const source = data.render();
  const after = locate(source, room, "candidate", via);
  const rejected = (failure: Refusal): Refusal =>
    before.reads ? { ...failure, parameter: via, reads: before.reads } : failure;
  if (!after.ok) return rejected(after);
  if (
    after.declaration.start !== before.declaration.start + (before.binding ? delta : 0) ||
    after.declaration.end !== before.declaration.end + delta ||
    after.span.start !== start ||
    after.span.end !== end + delta
  ) {
    return rejected(after.fail("room-id"));
  }
  if (after.width !== next) return rejected(after.fail("grid-snapped"));
  chargeSteps(2 * start);
  const byte = utf8ByteLength(current.slice(0, start));
  if (!sameBinding(before, after, byte, delta)) return rejected(after.fail("ambiguous-parameter"));
  return {
    ok: true,
    written: false,
    target: { room, field: "size.w", ...(via !== undefined ? { via } : {}) },
    ...(before.reads ? { reads: before.reads } : {}),
    span: { start: byte, end: byte + old.length },
    span_unit: "utf8-byte",
    old,
    replacement,
    source,
    before_mm: before.width,
    after_mm: after.width,
  };
}

export function edit(current: string, expectedSource: string, request: EditRequest): EditResult {
  const result = withStepMeter(0, () => attempt(current, expectedSource, request));
  return "signal" in result ? refuse("step-limit") : result.value;
}
