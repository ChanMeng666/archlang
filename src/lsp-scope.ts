/**
 * Which binding every name of a plan means, for the language services (`src/lsp.ts`): one walk of
 * the AST in the order `src/ir/expand.ts` runs it (RM9.560). Its rules, each the compiler's:
 *
 * - a `let` is visible after itself: its own value reads the outer binding of the same name, and
 *   so do a `for`'s range, an `if`'s and a `while`'s condition;
 * - each block has a scope of its own (`if` and `else` are two), and a `zone` has none;
 * - a function's parameters hide what is outside it, and its body sees the function itself;
 * - a second `let` of a name in one scope binds nothing (`E_REDEF`): the first one is read;
 * - a storey runs after the plan-level statements, in the plan's own scope, and a component's body,
 *   a plan setting and a storey header read that scope as it stands at the end, so a name may mean
 *   one binding per storey there: those are joined, and renamed together;
 * - components are a namespace of their own.
 *
 * The one file is all it knows: an `import`ed component's body reads the importing plan's names
 * first, so a `let` renamed here may be one it reads, which nothing says.
 */

import type { ComponentDef, PlanNode, Statement } from "./ast.js";
import { exprChildren } from "./cursor.js";
import { eachExpr, statementBodies } from "./cursor-walk.js";
import type { Span } from "./diagnostics.js";
import { type Expr, exprSpan } from "./expr.js";
import type { Token } from "./lexer.js";
import { blockBodySpan, isPluginStatement } from "./parser.js";

export interface Binding {
  name: string;
  nameSpan: Span;
  kind: "let" | "fn" | "component" | "param" | "loopvar";
  detail: string;
  /** Parameters of a value-function or component, in declaration order. */
  params?: string[];
  /** Block this binding is visible in; undefined = plan-wide (global). */
  scope?: Span;
  /** The binding this one is renamed with: one read may mean either ({@link rootOf}). */
  twin?: Binding;
  /** A plan or storey let (including a function) can supply a component's free read. */
  planOrStorey?: boolean;
  /** The whole group must keep its name if a caller or the binding is uncertain. */
  componentRisk?: "builtin" | "incomplete";
}

/** A written name and the binding it means. A binding's own name is one too. */
export interface Occurrence {
  span: Span;
  to: Binding;
}

export interface Names {
  bindings: Binding[];
  occurrences: Occurrence[];
  /** Component reads with neither a caller binding nor a local declaration. */
  unresolved: Set<string>;
  /** Bindings before this index have already run when the completion cursor's pass starts. */
  orderedFrom: number;
  /** A value cannot read its own name while being initialized. */
  initializing?: Binding;
}

/** One scope: what it binds so far, and the scope around it. */
interface Block {
  vars: Map<string, Binding | null>;
  up?: Block;
}

export const fnSig = (name: string, params: string[]): string => `${name}(${params.join(", ")})`;

/** The binding that stands for every one renamed with `b`. */
export function rootOf(b: Binding): Binding {
  while (b.twin) {
    if (b.twin.twin) b.twin = b.twin.twin;
    b = b.twin;
  }
  return b;
}

/** The statements whose own words hold a name: a binding, its target, or a component's use. */
const NAMING = new Set(["let", "for", "assign", "instance", "place"]);

/** Index of the first token starting at or after `offset`. */
export function tokenFrom(tokens: Token[], offset: number): number {
  let lo = 0;
  let hi = tokens.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tokens[mid]!.start < offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Token indices inside one recovered statement, excluding the start of the next. */
export function* errorTokens(tokens: Token[], span: Span): Generator<number> {
  for (let i = tokenFrom(tokens, span.start); i < tokens.length && tokens[i]!.start < span.end; i++) yield i;
}

/** Every binding and every name read in `plan`; `exprsOf` gives a statement's expressions (`null`:
 *  a plugin's that failed its check, which is not read), and
 *  `isBuiltin` says whether a name nothing binds is a built-in's. */
export function resolveNames(
  plan: PlanNode,
  tokens: Token[],
  exprsOf: (s: Statement) => readonly Expr[] | null,
  isBuiltin: (name: string) => boolean,
  cursor?: Span,
): Names {
  const bindings: Binding[] = [];
  const occurrences: Occurrence[] = [];
  let orderedFrom = 0;
  let initializing: Binding | undefined;
  let deferredError = false;
  const atCursor = (span?: Span, includeGap = false) =>
    cursor !== undefined &&
    span !== undefined &&
    cursor.end >= span.start &&
    (includeGap ? cursor.start : cursor.end) <= span.end;
  // Capture the boundary here, in evaluation order. A header runs even later than its own body.
  const enter = (span?: Span, includeGap = false) => {
    if (atCursor(span, includeGap)) orderedFrom = bindings.length;
  };
  const root: Block = { vars: new Map() };
  /** What the storeys bind in the plan's scope, for the reads that come once they have run. */
  const storeyNames = new Map<string, Binding[]>();
  const components = new Map<string, Binding>();
  interface FreeRead {
    first?: Binding;
    incomplete?: boolean;
  }
  // Keep each site's own block for forward references in unfinished components.
  const early: [string, number, Block, FreeRead?][] = [];
  const unresolved = new Set<string>();
  /** Whether the plan's scope is read as it stands at the end (a component, a setting). */
  let late = false;
  // Collect written calls during the scope walk. Resolve free reads once the
  // whole graph is known, including calls to components declared later.
  const newCalls = () => ({ known: new Set<string>(), possible: new Set<string>() });
  type Calls = ReturnType<typeof newCalls>;
  interface Body {
    calls: Calls;
    free: Map<string, FreeRead>;
  }
  const bodies = new Map<string, Body>();
  const storeys = new Map<Block, Calls>();
  let calls: Calls | undefined;
  let component: Body | undefined;
  const join = (first: Binding, other: Binding) => {
    const a = rootOf(first);
    const b = rootOf(other);
    if (a !== b) {
      b.twin = a;
      a.componentRisk ??= b.componentRisk;
    }
  };

  /** A binding at token `i`. Recovery uses the final part of `west.main` and the full width of `axis_3` for `axis.3`. */
  const bind = (name: string, i: number, kind: Binding["kind"], detail: string, scope?: Span): Binding => {
    const end = tokens[i]!.end;
    return { name, nameSpan: { start: end - name.length, end }, kind, detail, scope };
  };
  const add = (b: Binding): Binding => {
    bindings.push(b);
    occurrences.push({ span: b.nameSpan, to: b });
    return b;
  };
  const params = (names: string[], open: number, of: string, scope?: Span): Map<string, Binding> =>
    new Map(names.map((p, i) => [p, add(bind(p, open + 1 + 2 * i, "param", `parameter ${p} of ${of}`, scope))]));

  const use = (to: Binding, name: string, start: number): void => {
    occurrences.push({ span: { start, end: start + name.length }, to });
  };
  const read = (name: string, start: number, from: Block, again = false): Binding | undefined => {
    let block: Block | undefined = from;
    while (block && !block.vars.has(name)) block = block.up;
    let to = block?.vars.get(name);
    if (to === null) return; // a plugin's own function parameter
    if (!to && late) {
      if (component) {
        const free = component.free.get(name) ?? {};
        component.free.set(name, free);
        early.push([name, start, from, free]);
        return;
      }
      const each = storeyNames.get(name);
      to = each?.[0];
      block = root;
      // Joined once: later reads find the first alone.
      if (to && each) for (const b of each.splice(1)) join(to, b);
    }
    if (to) {
      if (component && block === root && isBuiltin(name)) to.componentRisk = "builtin";
      use(to, name, start);
    } else if (!again && !isBuiltin(name)) early.push([name, start, from]);
    return to;
  };
  const readNode = (e: Expr, from: Block): void => {
    if (e.t === "ref" && e.span) read(e.name, e.span.start, from);
    else if (e.t === "call" && e.span) read(e.callee, e.span.start, from);
  };
  const expr = (e: Expr, from: Block): void => {
    readNode(e, from);
    const inner = e.t === "fnlit" ? { vars: new Map(e.params.map((p) => [p, null])), up: from } : from;
    for (const c of exprChildren(e)) expr(c, inner);
  };

  const levels = plan.body.filter((s) => s.kind === "level");
  const block = (up: Block, vars: Block["vars"] = new Map()): Block => ({ vars, up });
  const walk = (body: Statement[], from: Block, scope?: Span, storey = false): void => {
    for (const s of body) {
      const exprs = exprsOf(s);
      if (!exprs) continue;
      // Recovery leaves no setting expression or header to visit later. A zone shares the
      // plan's scope but its errors are still inside a block, so check the statement list.
      if (s.kind === "error" && body === plan.body && s.span && atCursor(s.span, true)) {
        const head = tokens[tokenFrom(tokens, s.span.start)]!;
        deferredError =
          head.type === "ident" &&
          (head.value === "height" ||
            head.value === "axes" ||
            head.value === "site" ||
            head.value === "level" ||
            (head.value === "keep" && levels.length > 0));
      }
      const at = s.span && NAMING.has(s.kind) ? tokenFrom(tokens, s.span.start) : 0;
      if (s.kind === "let") {
        const v = s.value;
        const isFn = v.t === "fnlit";
        const sig = isFn ? fnSig(s.name, v.params) : s.name;
        const b = add(bind(s.name, at + 1, isFn ? "fn" : "let", `let ${sig} = …`, scope));
        if (isFn) {
          b.params = v.params;
          expr(v.body, block(block(from, new Map([[s.name, b]])), params(v.params, at + 2, s.name, s.span)));
        } else {
          if (atCursor(s.span)) initializing = b;
          expr(v, from);
        }
        // A storey's `let` may not take a plan-level name either: it runs in the same scope.
        if (from.vars.has(s.name) || (storey && root.vars.has(s.name))) continue;
        if (from === root || storey) b.planOrStorey = true;
        from.vars.set(s.name, b);
        if (!storey) continue;
        const each = storeyNames.get(s.name);
        if (each) each.push(b);
        else storeyNames.set(s.name, [b]);
        continue;
      }
      // Storeys, and a plan-level `keep` beside them, are read once the plan-level statements have run.
      if (s.kind === "level") continue;
      if (s.kind === "keep" && from === root && levels.length > 0) {
        if (!late) continue;
        enter(s.span, true); // A stacked keep can take another level after the last complete expression.
      }
      if (s.kind === "assign") read(s.name, tokens[at]!.start, from);
      if (s.kind === "instance" || s.kind === "place") {
        const c = components.get(s.name);
        if (c) {
          use(c, s.name, tokens[s.kind === "place" ? at + 1 : at]!.start);
          calls?.known.add(s.name);
        }
      } else if (s.kind === "error" && s.span && calls && components.size) {
        // A partial call like `place c(` can still connect two storeys. Only
        // identifiers count, never the text of a comment or a string.
        for (const i of errorTokens(tokens, s.span)) {
          const t = tokens[i]!;
          if (t.type === "ident" && components.has(t.value)) calls.possible.add(t.value);
        }
      }
      for (const e of exprs) expr(e, from);
      if (s.kind === "zone") walk(s.body, from, scope, storey);
      else if (s.kind === "while") walk(s.body, block(from), blockBodySpan(s.body) ?? s.span);
      else if (s.kind === "for") {
        const body = blockBodySpan(s.body) ?? s.span;
        const b = add(bind(s.varName, at + 1, "loopvar", `for ${s.varName} in …`, body));
        walk(s.body, block(from, new Map([[s.varName, b]])), body);
      } else if (s.kind === "if" && s.span) {
        walk(s.then, block(from), blockBodySpan(s.then) ?? s.span);
        if (s.else) walk(s.else, block(from), blockBodySpan(s.else) ?? s.span);
      }
    }
  };

  for (const c of plan.components.values()) {
    const at = tokenFrom(tokens, c.span!.start) + 1;
    const b = bind(c.name, at, "component", `component ${fnSig(c.name, c.params)}`);
    b.params = c.params;
    components.set(c.name, b);
  }

  walk(plan.body, root);
  if (deferredError) orderedFrom = bindings.length;
  for (const l of levels) {
    const storey = block(root);
    calls = newCalls();
    storeys.set(storey, calls);
    // Header expressions run after this body and can read its locals. Keep
    // the header in scope, but stop at the start of the closing brace.
    const body = blockBodySpan(l.body);
    const scope = body && l.span ? { start: l.span.start, end: body.end } : (body ?? l.span);
    enter(scope);
    walk(l.body, storey, scope, true);
    // The clause includes the base of an index expression whose own span starts at "[".
    enter(l.heightSpan);
    enter(l.slabSpan);
    enter(l.clearSpan);
    for (const e of exprsOf(l) ?? []) expr(e, storey);
  }
  for (const [name, start, from] of early.splice(0)) read(name, start, from, true);
  late = true;
  for (const c of plan.components.values()) {
    const scope = blockBodySpan(c.body) ?? c.span;
    enter(scope);
    calls = newCalls();
    component = { calls, free: new Map() };
    bodies.set(c.name, component);
    const b = add(components.get(c.name)!);
    const open = tokenFrom(tokens, b.nameSpan.end);
    walk(c.body, block(root, params(c.params, open, c.name, scope)), scope);
  }
  calls = undefined;
  component = undefined;
  // Follow confirmed paths first. A path through an error can block a rename
  // on either side, but must never choose the destination of Go to Definition.
  // Each body is expanded at most once per storey, even in a cycle.
  for (const [storey, { known, possible }] of storeys) {
    if (!storey.vars.size) continue;
    for (const paths of [known, possible]) {
      for (const name of paths) {
        if (paths === possible && known.has(name)) continue;
        const body = bodies.get(name)!;
        for (const next of body.calls.known) paths.add(next);
        for (const next of body.calls.possible) possible.add(next);
        for (const [key, read] of body.free) {
          const b = storey.vars.get(key);
          if (!b) continue;
          if (paths === possible) {
            rootOf(b).componentRisk = "incomplete";
            read.incomplete = true;
          } else if (read.first) join(read.first, b);
          else {
            read.first = b;
            if (isBuiltin(key)) rootOf(b).componentRisk = "builtin";
          }
        }
      }
    }
  }
  // The plan's settings are expressions of no statement.
  eachExpr({ ...plan, body: [], components: new Map() }, (e) => {
    enter(exprSpan(e));
    readNode(e, root);
  });
  const keeps = levels.length > 0 ? plan.body.filter((s) => s.kind === "keep") : [];
  walk(keeps, root);
  // Only actual callers can supply a storey binding. Retry the remaining
  // reads locally, without the all-storeys fallback used for plan settings.
  late = false;
  for (const [name, start, from, free] of early) {
    const to = free?.first ?? read(name, start, from, true);
    if (free?.first) use(free.first, name, start);
    // Completing the call could also displace a forward reference to a local.
    if (free?.incomplete && to) rootOf(to).componentRisk = "incomplete";
    if (free && !to) unresolved.add(name);
  }
  return { bindings, occurrences, orderedFrom, initializing, unresolved };
}

/**
 * The statements of `plan`, at any depth and in source order, that a check of `sites` (sorted) need
 * not read: one that holds no site, and one written like another that is read ({@link shape}), since
 * the two parse alike (a `let` is always read: the names it binds are looked up). A statement just
 * before one that starts with a site is read too: how it ends may turn on that word.
 */
export function unread(plan: PlanNode, source: string, tokens: Token[], sites: number[]): Span[] {
  const out: Span[] = [];
  const seen = new Set<string>();
  // Backwards, so the sites still in `left` start before the end of the statement at hand.
  let k = sites.length;
  const walk = (body: readonly (Statement | ComponentDef)[]): void => {
    let kept = false;
    for (let i = body.length - 1; i >= 0; i--) {
      const s = body[i]!;
      const sp = s.span;
      if (!sp) continue;
      const next = kept;
      while (k > 0 && sites[k - 1]! >= sp.end) k--;
      const holds = k > 0 && sites[k - 1]! >= sp.start;
      const bodies = "kind" in s ? statementBodies(s) : [s.body];
      let read = holds || next;
      if (holds && !("kind" in s && isPluginStatement(s))) for (const b of [...bodies].reverse()) walk(b);
      while (k > 0 && sites[k - 1]! > sp.start) k--;
      kept = sites[k - 1] === sp.start;
      if (holds && !next && !kept && bodies.length === 0 && (s as Statement).kind !== "let") {
        const like = shape(source, tokens, sp);
        read = !seen.has(like);
        seen.add(like);
      }
      if (!read) out.push(sp);
    }
  };
  walk([...plan.body, ...plan.components.values()].sort((x, y) => (x.span?.start ?? 0) - (y.span?.start ?? 0)));
  return out.reverse();
}

/** A statement as the parser tells it from another: its tokens and its line breaks, without the
 *  value of a number, of an id or of a string that holds no expression. */
function shape(source: string, tokens: Token[], sp: Span): string {
  let out = "";
  let i = tokenFrom(tokens, sp.start);
  for (let end = sp.start; i < tokens.length && tokens[i]!.start < sp.end; end = tokens[i++]!.end) {
    const t = tokens[i]!;
    const plain =
      t.type === "number" ||
      t.type === "dimension" ||
      (t.type === "string" && !t.raw?.includes("{")) ||
      (tokens[i - 1]?.type === "equals" && tokens[i - 2]?.value === "id");
    out += t.start === end ? "" : tokens[i - 1]?.line === t.line ? " " : "\n";
    out += plain ? `'${t.type}` : source.slice(t.start, t.end);
  }
  return out;
}
