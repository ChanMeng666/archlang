/**
 * What bound each name an element read, recorded beside one resolution (card RM2.3, PS4.7). Only
 * `impact` asks ({@link traceScopes}); in any other resolution every site is one comparison and
 * allocates nothing.
 *
 * One {@link Binding} stands for one variable of one scope: a `let` run in two placed instances is
 * two, one in a loop body is one per turn, and a reassignment adds a value to the variable it writes.
 * An element keeps its scope and the moment it was written, so a name is read as the element read it:
 * the nearest variable of that name that existed by then.
 *
 * Step meter: charges nothing. Each note follows an evaluation in the same scope, which has copied and
 * charged every binding the lookup here walks past, so the record grows with the steps spent. The
 * maps are held by the caller of {@link traceScopes} alone and go with it.
 */
import type { Statement } from "./ast.js";
import { exprChildren } from "./cursor.js";
import type { Env, Expr, Value } from "./expr.js";
import type { ResolvedPlan } from "./ir.js";

/** What the resolver's `Scope` gives this module of itself. */
interface ScopeLike {
  readonly parent?: ScopeLike | undefined;
  readonly fallback?: object | undefined;
}

/** One variable of one scope. */
export interface Binding {
  name: string;
  /** A parameter of a `place`d component: it stands for what the `place`'s argument reads. */
  placed: boolean;
  /** The statement that made it: its `let`, `for`, `place` or call. */
  stmt: Statement;
  /** Every expression that gave it a value. */
  exprs: Set<Expr>;
  /** The values it held, in order. */
  values: Value[];
  /** The variables those expressions read, by name, in the order met. */
  reads: Map<string, Set<Binding>>;
  /** When it was made. */
  seq: number;
}

/** Where a statement stands: its scope, and when it ran. */
export interface ScopeAt {
  scope: ScopeLike;
  env: Env;
  seq: number;
  /** What it wrote: the element's statement, or the `at` of a `place`. */
  node?: object;
}

/** A name as a statement read it. */
export interface Reading {
  binding: Binding;
  value: Value | undefined;
}

/** One resolved storey's elements and instances. */
export interface TracedStorey {
  elements: Map<string, ScopeAt>;
  /** Each `walls from rooms`, by the instance it stands in (`""` for the plan). */
  walls: Map<string, ScopeAt>;
  /** Each placed instance's `at`, by its path. */
  places: Map<string, { at: ScopeAt; reads: ReadonlySet<string> }>;
  bindings: Binding[];
}

/** Names an expression reads (a `ref` without a dot, a called name), its own `fnlit` parameters excluded.
 *  Linear in the expression. */
export function exprReads(e: Expr, out: Set<string>, bound: ReadonlySet<string> = new Set()): void {
  if (e.t === "ref" && !e.name.includes(".") && !bound.has(e.name)) out.add(e.name);
  else if (e.t === "call" && !bound.has(e.callee)) out.add(e.callee);
  const inner = e.t === "fnlit" ? new Set([...bound, ...e.params]) : bound;
  for (const c of exprChildren(e)) exprReads(c, out, inner);
}

export class ScopeTrace {
  readonly storeys = new Map<ResolvedPlan, TracedStorey>();
  private seq = 0;
  private vars = new WeakMap<ScopeLike, Map<string, Binding>>();
  private modules = new WeakMap<object, () => ScopeLike | undefined>();
  private names = new WeakMap<Expr, ReadonlySet<string>>();
  private entries = new WeakMap<object, ScopeAt>();
  private open: Pick<TracedStorey, "places" | "bindings"> = { places: new Map(), bindings: [] };

  /** One plan's expansion starts (a storey's is one). */
  start(): void {
    this.open = { places: new Map(), bindings: [] };
  }

  private readsOf(e: Expr): ReadonlySet<string> {
    let known = this.names.get(e);
    if (!known) {
      const out = new Set<string>();
      exprReads(e, out);
      known = out;
      this.names.set(e, out);
    }
    return known;
  }

  /** The variable `name` means in `scope` for what ran at `seq`. */
  find(scope: ScopeLike, name: string, seq: number): Binding | undefined {
    let fallback: object | undefined;
    for (let s: ScopeLike | undefined = scope; s; s = s.parent) {
      const b = this.vars.get(s)?.get(name);
      if (b && b.seq < seq) return b;
      fallback ??= s.fallback;
    }
    const module = fallback && this.modules.get(fallback)?.();
    return module && this.vars.get(module)?.get(name);
  }

  /** `scope` holds `name` = `value` now: `expr`, read in `from`, gave it (absent: a missing argument). */
  bind(scope: ScopeLike, name: string, value: Value, expr: Expr | undefined, stmt: Statement, from: ScopeLike): void {
    let vars = this.vars.get(scope);
    if (!vars) {
      vars = new Map();
      this.vars.set(scope, vars);
    }
    const seq = this.seq++;
    // Read before the variable is made: `let W = W + 1` in a block reads the outer one.
    const read = [...(expr ? this.readsOf(expr) : [])].map((n) => [n, this.find(from, n, seq)] as const);
    let b = vars.get(name);
    if (!b) {
      const placed = stmt.kind === "place";
      b = { name, placed, stmt, exprs: new Set(), values: [], reads: new Map(), seq };
      vars.set(name, b);
      this.open.bindings.push(b);
    }
    b.values.push(value);
    if (expr) b.exprs.add(expr);
    for (const [n, r] of read) {
      if (!r || r === b) continue;
      const of = b.reads.get(n);
      if (of) of.add(r);
      else b.reads.set(n, new Set([r]));
    }
  }

  /** A component's parameters, bound in `scope` to arguments read in `from`. */
  args(
    scope: ScopeLike & { vars: ReadonlyMap<string, Value> },
    params: readonly string[],
    call: Statement & { args: readonly Expr[] },
    from: ScopeLike,
  ): void {
    for (const [i, p] of params.entries()) this.bind(scope, p, scope.vars.get(p)!, call.args[i], call, from);
  }

  /** The scope an imported component's names fall back to, once its module has run. */
  module(fallback: object, scope: () => ScopeLike | undefined): void {
    this.modules.set(fallback, scope);
  }

  /** The instance at `path` is placed at `x`, `y`, read in `scope`. */
  place(path: string, x: Expr, y: Expr, scope: ScopeLike, env: Env): void {
    const reads = new Set([...this.readsOf(x), ...this.readsOf(y)]);
    this.open.places.set(path, { at: { scope, env, seq: this.seq++, node: { x, y } }, reads });
  }

  /** The entry an element statement expanded to. */
  entry(entry: { env: Env; node: object }, scope: ScopeLike): void {
    this.entries.set(entry, { scope, env: entry.env, seq: this.seq++, node: entry.node });
  }

  /** The plan is resolved: which entry each of its elements came from. */
  finish<E extends { id: string; kind: string; _instance?: string }>(
    ir: ResolvedPlan,
    elements: readonly E[],
    entryOf: (e: E) => object | undefined,
  ): void {
    const storey: TracedStorey = { elements: new Map(), walls: new Map(), ...this.open };
    for (const e of elements) {
      const entry = entryOf(e);
      const at = entry && this.entries.get(entry);
      if (!at) continue;
      if (e.kind === "walls") storey.walls.set(e._instance ?? "", at);
      else if (!storey.elements.has(e.id)) storey.elements.set(e.id, at);
    }
    this.storeys.set(ir, storey);
  }

  /** `name` as what stands at `at` read it; undefined for a built-in or an unknown name. */
  read(at: ScopeAt, name: string): Reading | undefined {
    const binding = this.find(at.scope, name, at.seq);
    return binding && { binding, value: at.env.get(name) ?? binding.values.at(-1) };
  }
}

let active: ScopeTrace | undefined;

/** The trace the resolution running now writes, when one was asked for. */
export const scopeTrace = (): ScopeTrace | undefined => active;

/** Run `resolve`, a resolution no memo answers, and record what bound its names. */
export function traceScopes<T>(resolve: () => T): { value: T; trace: ScopeTrace } {
  const before = active;
  const trace = new ScopeTrace();
  active = trace;
  try {
    return { value: resolve(), trace };
  } finally {
    active = before;
  }
}
