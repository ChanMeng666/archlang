/**
 * Replace a root room's literal width or its named integer binding, checking both drafts against the compiler
 * and then once against each other with `impact`, whose verdict on the requested locks decides the edit.
 * The edit's step meters pay for text passes, copies, tokens, node visits, locks and report rows before the
 * work. The compiles and the comparison run outside them, under their own budgets.
 */
import { resolve } from "./resolve-full.js";
import type { LetNode, PlanNode, RoomNode, Statement, StripNode } from "./ast.js";
import { exprChildren } from "./cursor.js";
import { eachStatement, statementBodies, statementExprs } from "./cursor-walk.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, type Expr, withoutStepMeter, withStepMeter } from "./expr.js";
import { Data } from "./fix-apply.js";
import { idSpanOf } from "./id-spans.js";
import { compileForLint, impactOf, type ImpactReport } from "./impact.js";
import { geometryChange, hatchDetail, wallWordsDetail } from "./impact-geometry.js";
import { utf8ByteLength } from "./input-limit.js";
import { drawnView, type ResolvedPlan, type RRoom, type RWall } from "./ir.js";
import { lex, type Token } from "./lexer.js";
import { MODEL_RANGE_MM } from "./num-format.js";
import { siteBlock } from "./site-block.js";

export interface EditRequest {
  room: string;
  set: string;
  old: string;
  via?: string;
  /** Written ids that must not change, in any order. Omit it for no lock: an empty list is refused.
   *  A room's lock covers the room's own fields (its outline, `floor`, `uses` and label position, not its label),
   *  never the doors, windows or furniture in it: name those too. */
  lock?: readonly string[];
}

/** What became of each requested id, deduplicated and in the order asked for. "Unchanged" is about
 *  the fields a lock reads: a new label is no change. `impact.lock` says how one changed or why it was not
 *  checked. */
type LockColumns =
  | { requested: false }
  | {
      requested: true;
      /** The comparison ran to its end. When false every id is in `unchecked`. */
      checked: boolean;
      unchanged: string[];
      changed: string[];
      unchecked: string[];
    };

type Side = "parent" | "candidate";
interface ParameterRead {
  /** Half-open UTF-8 bytes in the parent, including inside interpolated strings. Unlike a diagnostic's
   *  {@link Span}, which counts UTF-16 code units, `edit` measures the bytes of the file. */
  span: Span;
  line: number;
  /** `unknown`: the name is written there, but no walk of the syntax tree reached it (see `unread-word`). */
  kind: Statement["kind"] | "axes" | "site" | "height" | "clear" | "unknown";
  /** impact shows what changing it does to its statement. In a refusal without `impact` nothing was
   *  compared yet: it is then the kind of read that impact has a row for. */
  reported: boolean;
}

type Rejection = {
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
    // The compiler stopped listing its warnings, so an unlisted one could hide a read of the parameter.
    | "diagnostic-limit"
    | "unreported-read"
    // `word` is written at `line` where nothing is known to read the parameter: as a keyword, an id, a
    // component's or an instance's name. Nothing proves that it is not a read, so the edit is refused.
    | "unread-word"
    | "expression"
    | "unexpected-via"
    | "changed-number"
    | "invalid-literal"
    | "out-of-range"
    | "unchanged"
    | "grid-snapped"
    | "compile-error"
    | "empty-lock"
    | "invalid-lock"
    | "comparison-failed"
    | "lock-changed"
    | "lock-unchecked"
    | "unreported-wall"
    | "step-limit";
  /** `unsupported-shape`: what can be edited, in a sentence. */
  error?: string;
  parameter?: string;
  /** `unread-word`: the word that spells the parameter's name. The read of kind `unknown` at `line` has its span. */
  word?: string;
  /** `unreported-wall`: the wall that changed. impact.changed does not say so, or not how. */
  wall?: string;
  reads?: ParameterRead[];
  line?: number;
  side?: Side;
  diagnostics?: Diagnostic[];
};

interface Draft {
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
}

/** A refusal carries no patch and no new source. Its `impact` is there once the two drafts were compared. */
export type EditResult =
  | (Rejection & { impact?: ImpactReport; locks: LockColumns })
  | (Draft & { impact: ImpactReport; locks: LockColumns });

/** Which rooms have a width of their own to edit: the bare reason did not say it to an MCP caller (RM9.548). */
const EDITABLE = "only a rectangle with its own `at` and `size` can be edited";

function refuse(reason: Rejection["reason"]): Rejection {
  return { ok: false, written: false, reason, ...(reason === "unsupported-shape" ? { error: EDITABLE } : {}) };
}

// As the caller's own `compile()`: drawing charges a few steps too, and they are not the edit's.
// `impact` is handed what it reports, and its lint reads what it drew.
const compiled = (source: string) => withoutStepMeter(() => compileForLint(source, {}, 1));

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

// `place cell() as a` written twice draws the first `a` only. Its room `a.r` is an instance's room,
// as it is when `a` is placed once: the room to blame, not some other fault in the plan.
function placedTwice(plan: PlanNode, id: string, diagnostics: Diagnostic[]): boolean {
  chargeSteps(diagnostics.length);
  const twice = diagnostics.filter((d) => d.code === "E_DUP_INSTANCE");
  if (!twice.length || !id.includes(".")) return false;
  chargeSteps(twice.length * (id.length + 1));
  const own = twice.some(({ message }) => {
    const name = message.slice(message.indexOf('"') + 1).split('"', 1)[0]!;
    return id.startsWith(`${name}.`);
  });
  if (!own) return false;
  const { elements } = resolve(plan).ir;
  chargeSteps(elements.length);
  return elements.some((e) => {
    if (e.kind !== "room") return false;
    chargeSteps(e.id.length);
    return e.id === id && e._instance !== undefined;
  });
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
// name. The earlier spans for these settings are disjoint. Past the diagnostic
// limit a repeated setting may go unlisted, so finding none proves nothing.
function lostExpression(tokens: Token[], diagnostics: Diagnostic[], name: string): "read" | "unlisted" | undefined {
  chargeSteps(2 * diagnostics.length);
  const earlier = new Map<number, number>();
  let none: "unlisted" | undefined;
  for (const d of diagnostics) {
    if (d.code === "W_DIAGNOSTIC_LIMIT") none = "unlisted";
    if (d.code !== "W_SETTING_REPEATED") continue;
    const span = d.relatedSpans?.[0]?.span;
    if (span) earlier.set(span.start, span.end);
  }
  if (!earlier.size) return none;
  chargeSteps(2 * tokens.length);
  let end = 0;
  for (const t of tokens) {
    chargeSteps(t.value.length);
    const stop = earlier.get(t.start);
    if (stop && (t.value === "height" || t.value === "boundary")) end = stop;
    else if (t.start < end && (t.type === "string" || (t.type === "ident" && t.value === name))) return "read";
  }
  return none;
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
  newline: "\n" | "\r",
): Pick<Location, "reads" | "walls"> | undefined {
  chargeSteps(2 * (ir.elements.length + ir.walls.length));
  const rows = new Map<number, string>();
  for (const e of ir.elements) {
    if (e.span && e.kind !== "wall" && e.kind !== "walls") rows.set(e.span.start, e.kind);
  }
  const wallIds = new Map<number, string[]>();
  for (const w of ir.walls) {
    if (!w.span || w._derived) continue;
    rows.set(w.span.start, "wall");
    const ids = wallIds.get(w.span.start);
    if (ids) ids.push(w.id);
    else wallIds.set(w.span.start, [w.id]);
  }

  type Kind = ParameterRead["kind"];
  const uses = new Map<number, { kind: Kind; reported: boolean }>();
  // Reads of the walls that stand, each with the ids its statement made.
  const wallReads = new Map<number, string[]>();
  let wall: string[] | undefined;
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
      else {
        uses.set(s.start, { kind, reported });
        if (reported && wall) wallReads.set(s.start, wall);
      }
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
    wall = reported && s.kind === "wall" ? wallIds.get(s.span!.start) : undefined;
    const read = (e: Expr) => visit(e, s.kind, reported);
    // Avoid spreading an unbounded argument list into the cursor's sink.
    if (s.kind === "instance" || s.kind === "place") {
      for (const arg of s.args) read(arg);
      if (s.kind === "place") {
        read(s.at.x);
        read(s.at.y);
      }
    } else if (s.kind === "strip") visitStrip(s);
    else for (const e of statementExprs(s)) read(e);
  });
  if (ambiguous || !uses.has(widthStart)) return;

  // Each room of a strip has a row, and what the strip gives a room is reported on that room: `gap`
  // on the rooms after the first, the shared cross size on a room that writes none.
  function visitStrip(s: StripNode): void {
    chargeSteps(s.rooms.length);
    const hasRow = (r: StripNode["rooms"][number]) => !!r.span && rows.get(r.span.start) === "room";
    const rowed = s.rooms.filter(hasRow);
    const shared: [Expr | undefined, boolean][] = [
      [s.at.x, rowed.length > 0],
      [s.at.y, rowed.length > 0],
      [s.gap, rowed.length > 1],
      [s.cross, rowed.some((r) => r.cross === undefined)],
    ];
    for (const [e, reported] of shared) if (e) visit(e, "strip", reported);
    const zero: Expr = { t: "num", value: 0 };
    const { cross: _shared, ...rest } = s;
    for (const r of s.rooms) {
      const own: StripNode = { ...rest, at: { x: zero, y: zero }, gap: zero, rooms: [r] };
      for (const e of statementExprs(own)) visit(e, "strip", hasRow(r));
    }
  }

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
  const walls: Location["walls"] = new Map();
  const length = utf8ByteLength(binding.name);
  let line = 1,
    start = 0,
    previous = 0;
  for (let i = 0; i < source.length; i++) {
    if (source[i] === newline) line++;
    const use = uses.get(i);
    if (!use) continue;
    start += utf8ByteLength(source.slice(previous, i));
    previous = i;
    const ids = wallReads.get(i);
    if (ids) walls.set(reads.length, ids);
    reads.push({ ...use, line, span: { start, end: start + length } });
  }
  return { reads, walls };
}

interface Location {
  ok: true;
  newline: "\n" | "\r";
  declaration: Span;
  span: Span;
  width: number;
  binding?: Span;
  reads?: ParameterRead[];
  /** For each read (by its index) of a wall that stands: the ids of the walls its statement made. */
  walls?: Map<number, string[]>;
  ir: ResolvedPlan;
  /** What compiling this draft reported. */
  diagnostics: Diagnostic[];
  fail: (reason: Rejection["reason"]) => Rejection;
}

function locate(source: string, id: string, side: Side, via?: string): Location | Rejection {
  const { ast, diagnostics, errors } = compiled(source);
  const fail = (reason: Rejection["reason"]): Rejection => ({ ...refuse(reason), side, diagnostics });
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
    if (placedTwice(ast, id, diagnostics)) return fail("not-root");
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
  // A point selecting an enclosure owns neither a corner nor a writable width.
  if (node.seed || !node.at || !size || !sizeSpan) return fail("unsupported-shape");

  // sizeSpan starts AFTER the keyword. Parentheses disappear from the AST, so
  // a numeric expression alone cannot establish that the width was one token.
  const { start, end } = sizeSpan;
  if (start < span.start || start >= end || end > span.end || span.end > source.length) return fail("expression");
  chargeSteps(3 * source.length + 1); // lex key, source check and at most one token per unit plus EOF
  const { tokens, crOnly } = lex(source);
  const newline = crOnly ? "\r" : "\n";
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
      const lost = lostExpression(tokens, diagnostics, via);
      if (lost === "read") return fail("ambiguous-parameter");
      const found = parameterReads(source, ast, ir, binding, start, tokens, newline);
      if (!found?.reads) return fail("ambiguous-parameter");
      if (lost) return fail("diagnostic-limit");
      const { reads, walls } = found;
      chargeSteps(reads.length);
      const hidden = reads.find((r) => !r.reported);
      const reject = (reason: Rejection["reason"]): Rejection =>
        side === "parent" ? { ...fail(reason), parameter: via, reads } : fail(reason);
      if (hidden?.kind === "unknown") return { ...reject("unread-word"), word: via, line: hidden.line };
      if (hidden) return { ...reject("unreported-read"), line: hidden.line };
      return {
        ok: true,
        newline,
        declaration: span,
        binding: binding.span,
        reads,
        walls,
        ir,
        span: number,
        width: room.size.w,
        diagnostics,
        fail: reject,
      };
    }
    if (t.type !== "number") return fail("expression");
  }
  if (size.w.t !== "num" || t.num !== size.w.value) return fail("expression");
  if (via !== undefined) return fail("unexpected-via");
  return {
    ok: true,
    newline,
    declaration: span,
    span: { start, end: stop },
    width: room.size.w,
    ir,
    diagnostics,
    fail,
  };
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

function attempt(
  current: string,
  expected: string,
  request: EditRequest,
  lock: readonly string[] | undefined,
): Rejection | { draft: Draft; before: Location; after: Location } {
  chargeSteps(current.length + expected.length);
  if (current !== expected) return refuse("changed-draft");
  const { room, old, set, via } = request;
  chargeSteps(current.length + room.length + old.length + set.length + (via?.length ?? 0));
  if ([current, room, old, set, via ?? ""].some((s) => /[\uD800-\uDFFF]/u.test(s))) return refuse("invalid-text");
  if (lock) {
    if (!lock.length) return refuse("empty-lock");
    for (const id of lock) {
      chargeSteps(id.length + 1);
      if (/[\uD800-\uDFFF]/u.test(id)) return refuse("invalid-text");
    }
  }
  // Before the old number: `old` for another field would otherwise read as a changed width.
  if (!set.startsWith("size.w=")) {
    return { ...refuse("unsupported-field"), side: "parent", diagnostics: compiled(current).diagnostics };
  }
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
  const rejected = (failure: Rejection): Rejection =>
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
  const draft: Draft = {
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
  return { draft, before, after };
}

/** Without its elements compared, an empty `changed` proves nothing, even in a report that is `ok`. */
const compared = (report: ImpactReport): boolean => report.ok && report.coverage.elements.status === "compared";

/** Sort the requested ids by impact's own verdict. Nothing it left unread counts as unchanged. */
function lockColumns(ids: readonly string[] | undefined, report?: ImpactReport): LockColumns {
  if (!ids) return { requested: false };
  const lock = report && compared(report) ? report.lock : undefined;
  const out = { requested: true as const, checked: false, unchanged: [], changed: [], unchecked: [...ids] };
  if (!lock?.checked) return out;
  chargeSteps(2 * ids.length + lock.violations.length + lock.refused.length);
  const changed = new Set(lock.violations.map((v) => v.id));
  const refused = new Set(lock.refused.map((v) => v.id));
  return {
    ...out,
    checked: true,
    unchanged: ids.filter((id) => !changed.has(id) && !refused.has(id)),
    changed: ids.filter((id) => changed.has(id)),
    unchecked: ids.filter((id) => refused.has(id)),
  };
}

// The authored walls that changed without impact saying so, in parent order. It has no row for a wall that
// moved by 10 mm or less or is to be demolished, and never says that a height, a hatch, a category, a `status`
// or a `retaining` side changed. Read each wall as its lock would, however its
// position is written.
function unreportedWalls(before: ResolvedPlan, after: ResolvedPlan, report: ImpactReport): Map<string, RWall> {
  const was = drawnView(before).walls;
  const now = drawnView(after).walls;
  chargeSteps(2 * (was.length + now.length) + report.changed.length);
  const rows = new Set<string | undefined>();
  for (const row of report.changed) if (row.kind === "wall") rows.add(row.id);
  const next = new Map(now.map((w) => [w.id, w]));
  const out = new Map<string, RWall>();
  for (const a of was) {
    if (a._derived) continue;
    const b = next.get(a.id);
    // A row says none of these, though a lock reads them all.
    const unsaid = b && (a.height !== b.height || hatchDetail(a, b) !== "" || wallWordsDetail(a, b) !== "");
    if (unsaid || (!rows.has(a.id) && (!b || geometryChange(a, b)))) out.set(a.id, a);
  }
  return out;
}

function lineOf(source: string, at: number, newline: "\n" | "\r"): number {
  chargeSteps(at);
  let line = 1;
  for (let i = 0; i < at; i++) if (source[i] === newline) line++;
  return line;
}

/** The most text impact builds for one lock it cannot check, besides the id it repeats. */
const LOCK_TEXT = 400;

/**
 * Change one room's centreline width in `current`, which must be the text `expectedSource` it was
 * chosen from. Returns the new source with impact's report on the pair, or a refusal without one.
 */
export function edit(current: string, expectedSource: string, request: EditRequest): EditResult {
  // Linear in a list the caller already holds. Every answer names these ids, a stopped edit's too.
  // A JavaScript caller can pass anything: a bare string would otherwise be read as one id per letter.
  const asked: unknown = request.lock;
  const listed: unknown[] | undefined = Array.isArray(asked) ? [...new Set(asked)] : undefined;
  if (asked !== undefined && !listed?.every((id) => typeof id === "string")) {
    return { ...refuse("invalid-lock"), locks: lockColumns([]) };
  }
  const ids = listed as string[] | undefined;
  const none = (rejection: Rejection): EditResult => ({ ...rejection, locks: lockColumns(ids) });
  const tried = withStepMeter(0, () => attempt(current, expectedSource, request, ids));
  if ("signal" in tried) return none(refuse("step-limit"));
  if (!("draft" in tried.value)) return none(tried.value);
  const { draft, before, after } = tried.value;
  const paid = withStepMeter(0, () => {
    for (const id of ids ?? []) chargeSteps(LOCK_TEXT + 3 * id.length);
  });
  if ("signal" in paid) return none(refuse("step-limit"));

  // Like the two compiles, the comparison owns its budgets. Its room index and outline reads
  // must not charge the caller's meter after the edit's own meters have returned.
  const diagnostics = { before: before.diagnostics, after: after.diagnostics };
  const report = withoutStepMeter(() => impactOf(current, draft.source, ids ? { lock: ids } : {}, diagnostics));
  const judged = withStepMeter(0, (): EditResult => {
    const locks = lockColumns(ids, report);
    const silent = unreportedWalls(before.ir, after.ir, report);
    // Every read of a wall statement answers for all the walls it made. Its reads share one list.
    const said = new Map<string[], boolean>();
    chargeSteps(draft.reads?.length ?? 0);
    const reads = draft.reads?.map((read, i) => {
      const made = before.walls?.get(i);
      if (!made) return read;
      let all = said.get(made);
      if (all === undefined) {
        chargeSteps(made.length);
        all = !made.some((id) => silent.has(id));
        said.set(made, all);
      }
      return all ? read : { ...read, reported: false };
    });
    const reject = (reason: Rejection["reason"], more: Partial<Rejection> = {}): EditResult => ({
      ...refuse(reason),
      ...(reads ? { parameter: draft.target.via, reads } : {}),
      ...more,
      impact: report,
      locks,
    });
    if (!compared(report)) return reject("comparison-failed");
    if (locks.requested) {
      if (locks.changed.length) return reject("lock-changed");
      if (locks.unchecked.length) return reject("lock-unchecked");
    }
    for (const [wall, { span }] of silent) {
      return reject("unreported-wall", {
        wall,
        ...(span ? { line: lineOf(current, span.start, before.newline) } : {}),
      });
    }
    return { ...draft, ...(reads ? { reads } : {}), impact: report, locks };
  });
  return "signal" in judged ? none(refuse("step-limit")) : judged.value;
}
