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
 * Resolution keeps its original step count. The trace records its work separately
 * ({@link ScopeTrace.work}). After resolution the furniture comparison pays for walks
 * of the recorded scopes and bindings on its own step meter.
 * The names of one expression are looked up together, a scope read by the shorter of its variables and those
 * names, and a scope that binds nothing is passed over in one step whatever its depth; so an ordinary
 * lookup reads no more than the copy the evaluation beside it charged. What can pass that is an expression
 * of many names in a branch never taken: past {@link MAX_TRACE_WORK} the trace stops and is `exhausted`,
 * and `impact` says the elements were not compared, whether that was while the plan resolved or in a read
 * of its report ({@link ScopeTrace.read}), which counts on. The maps are held by the caller of
 * {@link traceScopes} alone and go with it.
 */
import type { InstanceNode, Statement } from "./ast.js";
import { exprChildren } from "./cursor.js";
import { chargeSteps, type Env, type Expr, MAX_EVAL_STEPS, type Value } from "./expr.js";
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
  /** The file of that statement (the caller for an argument). Equal sources share a parsed statement. */
  file: string | undefined;
  /** The import name under which the binding ran, including a parameter of that import. */
  alias: string | undefined;
  /** Every expression that gave it a value. */
  exprs: Set<Expr>;
  /** The values it held, in order. */
  values: Value[];
  /** When it took each value after the first; absent when it held one. */
  later?: number[];
  /** Of a `for`: which turn this is, from 0. */
  turn?: number;
  /** The variables those expressions read, once for each time they were not the last ones
   *  ({@link readsOfBinding}): plain lists, since a loop of thousands of turns keeps one a turn. */
  sources: Array<readonly Binding[]>;
  /** When it was made. */
  seq: number;
}

/** The variables a binding's expressions read, by name, in the order met. */
export function readsOfBinding(b: Binding): Map<string, Set<Binding>> {
  const out = new Map<string, Set<Binding>>();
  for (const found of b.sources)
    for (const r of found) {
      const of = out.get(r.name);
      if (of) of.add(r);
      else out.set(r.name, new Set([r]));
    }
  return out;
}

/** The one expression a binding was given, if it was given one. */
const onlyExpr = (b: Binding | undefined): Expr | undefined =>
  b?.exprs.size === 1 ? b.exprs.values().next().value : undefined;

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
 *  Linear in the expression. Returns whether it contains a subscript. */
export function exprReads(e: Expr, out: Set<string>, bound: ReadonlySet<string> = new Set()): boolean {
  let indexed = e.t === "index";
  if (e.t === "ref" && !e.name.includes(".") && !bound.has(e.name)) out.add(e.name);
  else if (e.t === "call" && !bound.has(e.callee)) out.add(e.callee);
  const inner = e.t === "fnlit" ? new Set([...bound, ...e.params]) : bound;
  for (const c of exprChildren(e)) if (exprReads(c, out, inner)) indexed = true;
  return indexed;
}

/** The most work one resolution's trace may do, over all it notes. */
export const MAX_TRACE_WORK = 2 * MAX_EVAL_STEPS;

export class ScopeTrace {
  /** The scopes, names and variables read so far. */
  work = 0;
  /** The work passed {@link MAX_TRACE_WORK}: what is recorded is a part. */
  exhausted = false;
  readonly storeys = new Map<ResolvedPlan, TracedStorey>();
  private seq = 0;
  private vars = new WeakMap<ScopeLike, Map<string, Binding>>();
  /** The nearest scope round one that binds something, and the module of the nearest one passed over. */
  private ups = new WeakMap<ScopeLike, { up?: ScopeLike; fallback?: object }>();
  private modules = new WeakMap<object, () => ScopeLike | undefined>();
  private names = new WeakMap<Expr, ReadonlySet<string>>();
  /** A bare call has a lexical parent at the plan root. Keep its actual caller separately,
   *  including calls that bind no parameters. A named placement starts its own instance. */
  private calls?: WeakMap<ScopeLike, { call: InstanceNode; from: ScopeLike; file: string | undefined; seq: number }>;
  hasIndexedBindings = false;
  hasFormulas = false;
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
      if (exprReads(e, out)) this.hasIndexedBindings = true;
      known = out;
      this.names.set(e, out);
    }
    return known;
  }

  /** Whether `n` more units of work may be done; counted either way. */
  spend(n: number): boolean {
    this.work += n;
    if (this.work > MAX_TRACE_WORK) this.exhausted = true;
    return !this.exhausted;
  }

  /** Import paths separate two outer aliases even when they call the same nested import. */
  importPath(parent: string | undefined, name: string): string | undefined {
    if (parent === undefined) return name;
    return this.spend(parent.length + 1 + name.length) ? `${parent}\u0000${name}` : undefined;
  }

  /** The next scope outward that binds something. Whether one does is settled by then: a statement in a
   *  scope runs while every scope round it waits, so one that bound nothing before can only bind later,
   *  which the statement does not read. */
  private outward(scope: ScopeLike): { up?: ScopeLike; fallback?: object } {
    const passed = [scope];
    let end: { up?: ScopeLike; fallback?: object } | undefined = this.ups.get(scope);
    for (let s = scope; !end; ) {
      const up: ScopeLike | undefined = s.parent;
      this.spend(1);
      if (!up || this.vars.has(up)) end = up ? { up } : {};
      else {
        end = this.ups.get(up);
        if (!end) passed.push(up);
        s = up;
      }
    }
    for (let i = passed.length - 1; i >= 0; i--) {
      if (this.ups.has(passed[i]!)) continue;
      // What lies outside this one: the next scope out, its module first when it was passed over.
      const out: ScopeLike | undefined = passed[i]!.parent;
      const fallback: object | undefined = out && out !== end.up ? (out.fallback ?? end.fallback) : undefined;
      end = { ...(end.up ? { up: end.up } : {}), ...(fallback ? { fallback } : {}) };
      this.ups.set(passed[i]!, end);
    }
    return end;
  }

  /** The variables `names` mean in `scope` for what ran at `seq`. */
  find(scope: ScopeLike, names: ReadonlySet<string>, seq: number, comparison = false): Map<string, Binding> {
    const out = new Map<string, Binding>();
    if (names.size === 0) return out;
    const take = (vars: ReadonlyMap<string, Binding> | undefined, before: number): boolean => {
      if (!vars) return true;
      const work = 1 + Math.min(vars.size, names.size);
      if (comparison) chargeSteps(work);
      else if (!this.spend(work)) return false;
      if (vars.size < names.size) {
        for (const [n, b] of vars) if (b.seq < before && names.has(n) && !out.has(n)) out.set(n, b);
      } else
        for (const n of names) {
          const b = out.has(n) ? undefined : vars.get(n);
          if (b && b.seq < before) out.set(n, b);
        }
      return true;
    };
    let fallback: object | undefined;
    for (let s: ScopeLike | undefined = scope; s && out.size < names.size; ) {
      if (!take(this.vars.get(s), seq)) return out;
      fallback ??= s.fallback;
      if (comparison) {
        chargeSteps(1);
        s = s.parent;
        continue;
      }
      const next = this.outward(s);
      fallback ??= next.fallback;
      s = next.up;
    }
    if (out.size === names.size) return out;
    const module = fallback && this.modules.get(fallback)?.();
    if (module) take(this.vars.get(module), Number.POSITIVE_INFINITY);
    return out;
  }

  /** `scope` holds `name` = `value` now: `expr`, read in `from`, gave it (absent: a missing argument). */
  bind(
    scope: ScopeLike,
    name: string,
    value: Value,
    expr: Expr | undefined,
    stmt: Statement,
    from: ScopeLike,
    file: string | undefined,
    alias: string | undefined,
    turn?: number,
  ): void {
    if (this.exhausted) return;
    const seq = this.seq++;
    // Read before the variable is made: `let W = W + 1` in a block reads the outer one.
    const read = expr ? this.find(from, this.readsOf(expr), seq) : undefined;
    let vars = this.vars.get(scope);
    if (!vars) {
      vars = new Map();
      this.vars.set(scope, vars);
    }
    let b = vars.get(name);
    if (!b) {
      const placed = stmt.kind === "place";
      // One unit for the import-specific list entry the comparison will index this binding under.
      if (alias !== undefined && !this.spend(1)) return;
      b = { name, placed, stmt, file, alias, exprs: new Set(), values: [], sources: [], seq, turn };
      vars.set(name, b);
      this.open.bindings.push(b);
    } else {
      b.later ??= [];
      b.later.push(seq);
    }
    b.values.push(value);
    if (expr) b.exprs.add(expr);
    if (value.t === "fn" || (stmt.kind === "for" && expr?.t !== "arr")) this.hasFormulas = true;
    if (!read?.size) return;
    const found = [...read.values()].filter((r) => r !== b);
    if (stmt.kind === "let") this.hasFormulas = true;
    const last = b.sources.at(-1);
    if (found.length !== last?.length || found.some((r, i) => r !== last[i])) b.sources.push(found);
  }

  /** A component's parameters, bound in `scope` to arguments read in `from`. */
  args(
    scope: ScopeLike & { vars: ReadonlyMap<string, Value> },
    params: readonly string[],
    call: Statement & { args: readonly Expr[] },
    from: ScopeLike,
    file: string | undefined,
    alias: string | undefined,
  ): void {
    if (call.kind === "instance" && this.spend(1)) {
      this.calls ??= new WeakMap();
      this.calls.set(scope, { call, from, file, seq: this.seq });
    }
    for (const [i, p] of params.entries())
      this.bind(scope, p, scope.vars.get(p)!, call.args[i], call, from, file, alias);
  }

  get hasBareCalls(): boolean {
    return this.calls !== undefined;
  }

  /** The list written out that a loop runs over, here or behind names and parameters that only pass it on. */
  private writtenOut(loop: Binding): Extract<Expr, { t: "arr" }> | undefined {
    for (let b: Binding | undefined = loop; b; ) {
      chargeSteps(1);
      const e: Expr | undefined = b === loop && loop.stmt.kind === "for" ? loop.stmt.iter : onlyExpr(b);
      if (e?.t === "arr") return e;
      const read: readonly Binding[] | undefined = b.sources[0];
      b = e?.t === "ref" && b.sources.length === 1 && read?.length === 1 && !read[0]!.later ? read[0] : undefined;
    }
    return undefined;
  }

  /** Membership alone still distinguishes ordinary pieces when call comparison stops. */
  inBareCall(at: ScopeAt): boolean {
    if (!this.calls) return false;
    for (let s: ScopeLike | undefined = at.scope; s; s = s.parent) {
      if (!this.spend(1)) return false;
      if (this.calls.has(s)) return true;
    }
    return false;
  }

  /** Walk out from an element after resolution, on the comparison's meter. The first binding
   *  in a for-body scope is its iteration variable, before any assignments in the body. */
  *expansion(at: ScopeAt) {
    if (!this.calls) return;
    for (let s: ScopeLike | undefined = at.scope; s; ) {
      chargeSteps(1);
      const caller = this.calls.get(s);
      if (caller) {
        yield caller;
        s = caller.from;
      } else {
        const first = this.vars.get(s)?.values().next().value;
        if (first?.stmt.kind === "for") {
          const item = first.values[0]!;
          // A list literal keeps the actual value object of a reference. In [0,w],
          // only w's item can therefore follow w across a change of its value.
          const read = first.sources[0];
          const source = first.stmt.iter.t === "arr" && read?.length === 1 ? read[0] : undefined;
          const ref = source?.values.length === 1 && source.values[0] === item ? source.name : undefined;
          const list = first.stmt.iter.t === "ref" && read?.length === 1 ? read[0] : first;
          // Each turn of a list written out is known by what is written there, and a turn of a range by its count.
          const written = this.writtenOut(first);
          yield {
            name: first.name,
            item,
            ref,
            list: list?.values.length === 1 ? list.stmt : undefined,
            counted: !written,
            entry: written?.items[first.turn!],
          };
        }
        s = s.parent;
      }
    }
  }

  /** The scope an imported component's names fall back to, once its module has run. */
  module(fallback: object, scope: () => ScopeLike | undefined): void {
    this.modules.set(fallback, scope);
  }

  /** The instance at `path` is placed at `x`, `y`, read in `scope`. */
  place(path: string, x: Expr, y: Expr, scope: ScopeLike, envOf: () => Env): void {
    const [a, b] = [this.readsOf(x), this.readsOf(y)];
    if (!this.spend(1 + a.size + b.size)) return;
    const reads = new Set([...a, ...b]);
    // Only what it reads is kept: a plan's thousands of places would each hold every binding in sight.
    const all = reads.size > 0 ? envOf() : undefined;
    const env: Env = new Map();
    for (const n of reads) {
      const v = all?.get(n);
      if (v) env.set(n, v);
    }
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

  /** `names` as what stands at `at` read them; none for a built-in or an unknown name. */
  read(at: ScopeAt, names: ReadonlySet<string>): Map<string, Reading> {
    const out = new Map<string, Reading>();
    for (const [n, binding] of this.find(at.scope, names, at.seq))
      out.set(n, { binding, value: at.env.get(n) ?? binding.values.at(-1) });
    return out;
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
