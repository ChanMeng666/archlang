/**
 * Locate and replace one root room's literal width, checking both drafts against the compiler.
 * The edit's step meter pays for text passes, copies, tokens and node visits before the work.
 */
import type { PlanNode, RoomNode, Statement } from "./ast.js";
import { compile } from "./compile.js";
import { statementBodies } from "./cursor.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import { Data } from "./fix-apply.js";
import { idSpanOf } from "./id-spans.js";
import { utf8ByteLength } from "./input-limit.js";
import { resolve, type RRoom } from "./ir.js";
import { lex } from "./lexer.js";
import { MODEL_RANGE_MM } from "./num-format.js";

export interface EditRequest {
  room: string;
  set: string;
  old: string;
  via?: string;
}

type Side = "parent" | "candidate";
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
  side?: Side;
  diagnostics?: Diagnostic[];
};

export type EditResult =
  | Refusal
  | {
      ok: true;
      written: false;
      target: { room: string; field: "size.w" };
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

interface Location {
  ok: true;
  declaration: Span;
  span: Span;
  width: number;
  fail: (reason: Refusal["reason"]) => Refusal;
}

function locate(source: string, id: string, side: Side): Location | Refusal {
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
  const { elements } = resolve(ast).ir;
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
      chargeSteps(ast.body.length * (t.value.length + 1));
      const named = ast.body.some((s) => s.kind === "let" && s.name === t.value);
      return named ? { ...fail("parameter"), parameter: t.value } : fail("expression");
    }
    if (t.type !== "number") return fail("expression");
  }
  if (size.w.t !== "num" || t.num !== size.w.value) return fail("expression");
  return { ok: true, declaration: span, span: { start, end: stop }, width: room.size.w, fail };
}

function attempt(current: string, expected: string, request: EditRequest): EditResult {
  chargeSteps(current.length + expected.length);
  if (current !== expected) return refuse("changed-draft");
  const { room, old, set, via } = request;
  chargeSteps(current.length + room.length + old.length + set.length + (via?.length ?? 0));
  if ([current, room, old, set, via ?? ""].some((s) => /[\uD800-\uDFFF]/u.test(s))) return refuse("invalid-text");
  // Before the old number: `old` for another field would otherwise read as a changed width.
  if (!set.startsWith("size.w=")) return refuse("unsupported-field");
  const before = locate(current, room, "parent");
  if (!before.ok) return before;
  const { start, end } = before.span;
  chargeSteps(2 * (end - start));
  if (current.slice(start, end) !== old) return before.fail("changed-number");
  if (via !== undefined) return before.fail("unexpected-via");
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
  const after = locate(source, room, "candidate");
  if (!after.ok) return after;
  if (
    after.declaration.start !== before.declaration.start ||
    after.declaration.end !== before.declaration.end + delta ||
    after.span.start !== start ||
    after.span.end !== end + delta
  ) {
    return after.fail("room-id");
  }
  if (after.width !== next) return after.fail("grid-snapped");
  chargeSteps(2 * start);
  const byte = utf8ByteLength(current.slice(0, start));
  return {
    ok: true,
    written: false,
    target: { room, field: "size.w" },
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
