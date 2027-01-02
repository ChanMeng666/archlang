/**
 * Which bindings changed between two plans, and which of them an element reads (card RM2.3, PS4.7).
 * `impact` used to keep one entry per NAME; here a binding is one variable of one scope
 * (`src/scope-trace.ts`), so a component's `let` is one per placed instance and a block's `let W` is not
 * the plan's `W`, and what is compared is the VALUE each held: `let x = 0 * W` does not change with `W`.
 *
 * Both plans are resolved once more with the trace on, outside every memo: what is compared here is one
 * resolution's own scopes. An element is found in the trace by its storey and id, since the two
 * resolutions of one source are the same.
 *
 * A function has no value to compare: it changed when its text did or when a binding it reads did.
 *
 * Bounds: the trace grows with the steps spent (at most `MAX_EVAL_STEPS` a side). Pairing the bindings of
 * one statement is linear in them; each pair is settled once, over its values and its reads. Comparing two
 * values stops at the first difference and draws on one count of `MAX_EVAL_STEPS` for the whole report;
 * past it two arrays are read as different, which can only add an element to `held` or a name to `lets`. The
 * expressions of the elements that stayed are read on the same count ({@link timesZero}), and past it no
 * name is left out for being multiplied by zero. Reading an element's names goes on counting the trace's own
 * work, so a side can run out here too ({@link BindingChanges.exhausted}): the report is then made again
 * without the bindings. Looking for a name that is given another way ({@link StoreyBindings.redefined})
 * counts there as well, and settles each pair once a storey.
 */
import type { PlacementRules } from "./analyze/placement-rule.js";
import type { ComponentDef, LetNode, PlanNode, Statement } from "./ast.js";
import { callReader } from "./analyze/depends.js";
import { statementBodies } from "./cursor-walk.js";
import { type Env, type Expr, MAX_EVAL_STEPS, type Value } from "./expr.js";
import { keyOf } from "./id-deltas.js";
import { type Calls, calledIn } from "./import.js";
import type { ImpactLet } from "./impact.js";
import {
  type Binding,
  exprReads,
  readsOfBinding,
  type ScopeAt,
  type ScopeTrace,
  type TracedStorey,
} from "./scope-trace.js";

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The bindings one place of the source makes under one name: a name of one block or one component. */
interface Group {
  name: string;
  /** Every expression bound to it there, in source order. */
  key: string;
  /** Each is a written number. */
  plain: boolean;
  topText: string;
  anyText: string;
}

/** One side: its source's bindings, and the trace of its resolution. */
export interface BindingSide {
  groups: Map<string, Group>;
  /** Source file first: two identical modules share the parser's statements, including their calls. */
  groupOf: Map<string | undefined, Map<Statement, Map<string, string>>>;
  texts: Map<Statement, string>;
  trace: ScopeTrace;
  /** The storeys, by number (`undefined`: a plan with no `level`). */
  storeys: Map<number | undefined, TracedStorey>;
}

/** One binding on both sides. */
export interface BindingPair {
  key: string;
  name: string;
  a?: Binding;
  b?: Binding;
}

/** The expression text of a `let NAME = <expr>` statement as written. */
function letText(source: string, s: LetNode): string {
  if (!s.span) return "";
  const text = source.slice(s.span.start, s.span.end);
  const eq = text.indexOf("=");
  return eq < 0 ? text : text.slice(eq + 1).trim();
}

/** A component's definition in one plan: where its body's calls are looked up, and its key. */
interface Defined {
  def: ComponentDef;
  calls: Calls;
  /** The components each name its body calls runs, from every place it is called. */
  runs: Map<string, Set<ComponentDef>>;
  /** Its name, and for one of several of that name also its file and its turn there. */
  key: string;
}

/** Every component definition two plans can reach, each side's by definition. One of a name that neither
 *  plan defines twice is known by the name alone, so moving it to another file is no change of its own;
 *  two of one name are told apart by their files. Undefined when a plan was not read whole. */
export function definitionsOf(...plans: readonly PlanNode[]): Array<Map<ComponentDef, Defined>> | undefined {
  let whole = true;
  const sides = plans.map((plan) => {
    const namesFrom = callReader();
    const out = new Map<ComponentDef, Defined>();
    const todo: Array<[Calls, ReadonlyMap<string, ComponentDef>]> = [[{ comps: plan.components }, plan.components]];
    for (const [at, names] of todo)
      for (const [name, def] of names) {
        const { calls } = calledIn(name, at)!;
        const d = out.get(def) ?? { def, calls, runs: new Map(), key: def.name };
        out.set(def, d);
        const called = namesFrom(def, calls);
        if (!called) {
          whole = false;
          return out;
        }
        if (called.size) todo.push([calls, called]);
        if (def.scope) continue;
        for (const [n, c] of called) d.runs.set(n, (d.runs.get(n) ?? new Set()).add(c));
      }
    return out;
  });
  if (!whole) return undefined;
  // One module body per file on both sides, independent of which alias was declared first.
  // Its lazy fallback uses the very same statements. Only executed calls split by import path.
  const modules = new Map<string, number>();
  const many = new Set<string>();
  for (const side of sides) {
    const seen = new Set<string>();
    for (const { name } of side.keys()) (seen.has(name) ? many : seen).add(name);
  }
  for (const side of sides) {
    const turns = new Map<string, number>();
    for (const d of side.values()) {
      if (d.def.wholeFile && d.def.file !== undefined) {
        if (!modules.has(d.def.file)) modules.set(d.def.file, modules.size);
        d.key = `module:${modules.get(d.def.file)}`;
        continue;
      }
      if (!many.has(d.def.name)) continue;
      const at = `${d.def.name}\u0001${d.def.file ?? ""}`;
      const n = turns.get(at) ?? 0;
      turns.set(at, n + 1);
      d.key = n === 0 ? at : `${at}\u0001${n}`;
    }
  }
  return sides;
}

/** Read the bindings a plan writes: each statement once, each component body once. Undefined when the trace
 *  has no room left for a call that can run more than one component. */
export function bindingSide(
  source: string,
  plan: PlanNode,
  defs: ReadonlyMap<ComponentDef, Defined>,
  trace: ScopeTrace,
  storeys: Map<number | undefined, TracedStorey>,
): BindingSide | undefined {
  const side: BindingSide = { groups: new Map(), groupOf: new Map(), texts: new Map(), trace, storeys };
  const bind = (
    file: string | undefined,
    s: Statement,
    at: string,
    name: string,
    part: string,
    text: string,
    top: boolean,
    value?: Expr,
  ): void => {
    const id = `${at}\u0000${name}`;
    const prev = side.groups.get(id);
    side.groups.set(id, {
      name,
      key: prev ? `${prev.key};${part}` : part,
      plain: value?.t === "num" && prev?.plain !== false,
      topText: prev?.topText || (top ? text : ""),
      anyText: prev?.anyText || text,
    });
    let statements = side.groupOf.get(file);
    if (!statements) {
      statements = new Map();
      side.groupOf.set(file, statements);
    }
    const of = statements.get(s) ?? new Map<string, string>();
    statements.set(s, of.set(name, id));
  };
  // `at` is the path of the block a statement stands in; `up` the paths round it, innermost first.
  const walk = (body: readonly Statement[], at: string, up: readonly string[], within?: Defined): void => {
    const file = within?.def.file;
    const calls = within?.calls ?? { comps: plan.components };
    const count = new Map<string, number>();
    for (const s of body) {
      if (s.kind === "let") {
        const text = file === undefined ? letText(source, s) : "";
        side.texts.set(s, text);
        bind(file, s, at, s.name, `let:${keyOf(s.value)}`, text, at === "", s.value);
      } else if (s.kind === "assign") {
        const owner = up.find((p) => side.groups.has(`${p}\u0000${s.name}`)) ?? at;
        bind(file, s, owner, s.name, `assign:${keyOf(s.value)}`, "", false, s.value);
      } else if (s.kind === "place" || s.kind === "instance") {
        const one = calledIn(s.name, calls)?.def;
        const runs = within?.runs.get(s.name) ?? new Set(one ? [one] : []);
        if (runs.size === 0) continue;
        // Each argument is written out once. Another component it can go to costs its text once more.
        const args = s.args.map((a) => `arg:${keyOf(a)}`);
        let length = 0;
        for (const a of args) length += a.length;
        let steps = (runs.size - 1) * length;
        for (const def of runs) steps += def.params.length;
        if (!trace.spend(steps)) return;
        for (const def of runs)
          def.params.forEach((p, k) => {
            bind(file, s, `args:${defs.get(def)!.key}`, p, args[k] ?? "arg:", "", false, s.args[k]);
          });
      }
      // A `zone` opens no scope: its bindings are those of the block it stands in.
      const zone = s.kind === "zone";
      for (const b of statementBodies(s)) {
        const kind = s.kind === "level" ? `level ${s.level}` : s.kind;
        const n = (count.get(kind) ?? 0) + (zone ? 0 : 1);
        count.set(kind, n);
        const inner = zone ? at : `${at}/${kind}#${n}`;
        if (s.kind === "for") bind(file, s, inner, s.varName, `for:${keyOf(s.iter)}`, "", false);
        walk(b, inner, zone ? up : [inner, ...up], within);
      }
    }
  };
  walk(plan.body, "", [""]);
  const walked = new Set<string>();
  for (const d of defs.values()) {
    if (d.def.wholeFile) {
      if (walked.has(d.key)) continue;
      walked.add(d.key);
    }
    walk(d.def.body, `component ${d.key}`, [`component ${d.key}`], d);
  }
  return trace.exhausted ? undefined : side;
}

/** The bindings of two plans, compared. */
export class BindingChanges {
  /** The changed bindings, as the report's `lets` lists them: one for each place that binds a name. */
  readonly lets: ImpactLet[];
  private left = MAX_EVAL_STEPS;
  private ids = new Map<Binding, number>();
  private pairs = new Map<string, BindingPair>();
  private settled = new Map<string, boolean>();
  private readsMemo = new Map<string, BindingPair[]>();
  private exprKeys = new WeakMap<Expr, string>();
  /** The first changed binding of each name, for an element the trace does not hold. */
  private byName = new Map<string, BindingPair>();

  constructor(
    private readonly A: BindingSide,
    private readonly B: BindingSide,
  ) {
    this.lets = this.listLets();
  }

  /** Whether `n` more units of the report's one count are left. */
  spend = (n: number): boolean => {
    this.left -= n;
    return this.left > 0;
  };

  /** A side's trace ran out, while its plan resolved or in a read since: what was read is a part. */
  get exhausted(): boolean {
    return this.A.trace.exhausted || this.B.trace.exhausted;
  }

  private readonly storeyPairs = new Map<string, StoreyBindings>();

  /** The two sides' storeys numbered `level`, one object for each pair: what it looked up is kept. */
  storeys(a: number | undefined, b: number | undefined): StoreyBindings {
    const key = `${a}:${b}`;
    let s = this.storeyPairs.get(key);
    if (!s) {
      s = new StoreyBindings(this, this.A, this.B, this.A.storeys.get(a), this.B.storeys.get(b));
      this.storeyPairs.set(key, s);
    }
    return s;
  }

  private anotherWay: boolean | undefined;

  /** Whether any binding may be given another way at all: not when only written numbers changed. */
  get redefinable(): boolean {
    this.anotherWay ??= [this.A, this.B].some((side, k) => {
      const other = (k === 0 ? this.B : this.A).groups;
      for (const [id, g] of side.groups) {
        const o = other.get(id);
        if (o?.key !== g.key && !(o?.plain && g.plain)) return true;
      }
      return false;
    });
    return this.anotherWay;
  }

  private pair(name: string, a: Binding | undefined, b: Binding | undefined): BindingPair {
    const id = (x: Binding | undefined): string => {
      if (!x) return "";
      let n = this.ids.get(x);
      if (n === undefined) {
        n = this.ids.size;
        this.ids.set(x, n);
      }
      return String(n);
    };
    const key = `let\u0000${name}\u0000${id(a)}:${id(b)}`;
    let p = this.pairs.get(key);
    if (!p) {
      p = { key, name, ...(a ? { a } : {}), ...(b ? { b } : {}) };
      this.pairs.set(key, p);
    }
    return p;
  }

  of(key: string): BindingPair {
    return this.pairs.get(key)!;
  }

  named(name: string): BindingPair | undefined {
    return this.byName.get(name);
  }

  /** Whether two values are the same; undefined when they hold a function, which its text answers for. */
  private same(p: Value, q: Value): boolean | undefined {
    let fn = false;
    const seen = new Map<Value, Set<Value>>();
    const todo: Array<[Value, Value]> = [[p, q]];
    while (todo.length > 0) {
      const [x, y] = todo.pop()!;
      if (x.t !== y.t || this.left-- <= 0) return false;
      if (x.t === "fn") fn = true;
      else if (x.t === "arr") {
        const [xs, ys] = [x.v, (y as typeof x).v];
        if (xs.length !== ys.length) return false;
        const of = seen.get(x);
        if (of?.has(y)) continue;
        if (of) of.add(y);
        else seen.set(x, new Set([y]));
        this.left -= xs.length;
        if (this.left <= 0) return false;
        for (let i = 0; i < xs.length; i++) todo.push([xs[i]!, ys[i]!]);
      } else if (x.t === "builtin") {
        if (x.name !== (y as typeof x).name) return false;
      } else if (x.v !== (y as typeof x).v && !Object.is(x.v, (y as typeof x).v)) return false; // 0 is -0
    }
    return fn ? undefined : true;
  }

  private exprsOf(x: Binding | undefined): string {
    const part = (e: Expr): string => {
      let k = this.exprKeys.get(e);
      if (k === undefined) {
        k = keyOf(e);
        this.exprKeys.set(e, k);
      }
      return k;
    };
    return x ? [...x.exprs].map(part).join(";") : "";
  }

  /** Whether what gives a binding its value is written differently, or it is on one side only. */
  rewritten(p: BindingPair): boolean {
    return !p.a || !p.b || this.exprsOf(p.a) !== this.exprsOf(p.b);
  }

  /** Whether the value the element read changed, for a binding on both sides. */
  valueChanged(p: BindingPair, a: Value | undefined, b: Value | undefined): boolean {
    const same = a && b ? this.same(a, b) : undefined;
    return same === undefined ? this.changed(p) : !same;
  }

  changed(p: BindingPair): boolean {
    if (!this.settled.has(p.key)) this.settle(p, false);
    return this.settled.get(p.key)!;
  }

  /** Suspend the name and pair cursors at each unresolved read. Only the top frame
   * runs, so the order of value charges and the provisional false on a back edge
   * are the same as in a depth-first comparison. */
  private settle(p: BindingPair, readsOnly: boolean): void {
    const stack = [this.compare(p, readsOnly)];
    let changed = false;
    while (stack.length) {
      const step = stack[stack.length - 1]!.next(changed);
      if (step.done) {
        changed = step.value;
        stack.pop();
      } else {
        const known = this.settled.get(step.value.key);
        if (known === undefined) stack.push(this.compare(step.value, false));
        else changed = known;
      }
    }
  }

  private *compare(p: BindingPair, readsOnly: boolean): Generator<BindingPair, boolean, boolean> {
    if (readsOnly) return (yield* this.scanReads(p)).length > 0;
    const { a, b } = p;
    if (!a || !b) {
      this.settled.set(p.key, true);
      return true;
    }
    let out = a.values.length !== b.values.length;
    let byText = false;
    for (let i = 0; !out && i < a.values.length; i++) {
      const s = this.same(a.values[i]!, b.values[i]!);
      if (s === false) out = true;
      else if (s === undefined) byText = true;
    }
    if (!out && byText) {
      this.settled.set(p.key, false); // on this path: a function that calls itself
      out = this.rewritten(p) || (yield* this.scanReads(p)).length > 0;
    }
    this.settled.set(p.key, out);
    return out;
  }

  /** The changed bindings this one reads: of each name the first, in name order. */
  reads(p: BindingPair): BindingPair[] {
    if (!this.readsMemo.has(p.key)) this.settle(p, true);
    return this.readsMemo.get(p.key) ?? [];
  }

  private *scanReads(p: BindingPair): Generator<BindingPair, BindingPair[], boolean> {
    const known = this.readsMemo.get(p.key);
    if (known) return known;
    const out: BindingPair[] = [];
    // One on one side only is a change of its own: what it reads has no partner to compare with.
    if (!p.a || !p.b) return out;
    const [was, now] = [readsOfBinding(p.a), readsOfBinding(p.b)];
    for (const name of [...now.keys()].sort(cmp)) {
      const [as, bs] = [[...(was.get(name) ?? [])], [...now.get(name)!]];
      const n = Math.max(1, Math.min(as.length, bs.length));
      for (let i = 0; i < n; i++) {
        const q = this.pair(name, as[i], bs[i]);
        if (!(yield q)) continue;
        out.push(q);
        break;
      }
    }
    this.readsMemo.set(p.key, out);
    return out;
  }

  /** A binding as the report words it: rewritten, or the changed names it reads. */
  letOf(p: BindingPair): ImpactLet {
    const text = (side: BindingSide, x: Binding | undefined): string | undefined =>
      (x && side.texts.get(x.stmt)) || undefined;
    const [before, after] = [text(this.A, p.a), text(this.B, p.b)];
    const reads = this.rewritten(p) ? [] : this.reads(p).map((q) => q.name);
    return {
      name: p.name,
      ...(before !== undefined ? { before } : {}),
      ...(after !== undefined ? { after } : {}),
      ...(reads.length > 0 ? { reads } : {}),
    };
  }

  /**
   * Pair the same number of calls by position, even if one alias took the other's place.
   * With insertions or removals keep surviving aliases first, then pair leftovers in order.
   */
  private align(xs: Binding[], ys: Binding[]): Array<Binding | undefined> {
    if (xs.length === ys.length) return ys;
    // Pay before retaining each index, match and used entry, including unmatched calls.
    if (!this.A.trace.spend(xs.length) || !this.B.trace.spend(2 * ys.length)) return [];
    const queues = new Map<Binding["alias"], { calls: Binding[]; next: number }>();
    for (const y of ys) {
      const q = queues.get(y.alias);
      if (q) q.calls.push(y);
      else queues.set(y.alias, { calls: [y], next: 0 });
    }
    const used = new Set<Binding>();
    const matches = xs.map((x) => {
      const q = queues.get(x.alias);
      const y = q?.calls[q.next++];
      if (y) used.add(y);
      return y;
    });
    let next = 0;
    for (let k = 0; k < matches.length && next < ys.length; k++) {
      if (matches[k]) continue;
      while (next < ys.length && used.has(ys[next]!)) next++;
      matches[k] = ys[next++];
    }
    return matches;
  }

  private listLets(): ImpactLet[] {
    const { A, B } = this;
    // Keep execution order within each group on each storey, even across import names.
    const made = (side: BindingSide): Map<string, Map<number, Binding[]>> => {
      const out = new Map<string, Map<number, Binding[]>>();
      let k = 0;
      for (const [, storey] of [...side.storeys].sort(([p], [q]) => (p ?? 0) - (q ?? 0))) {
        for (const x of storey.bindings) {
          const id = side.groupOf.get(x.file)?.get(x.stmt)?.get(x.name);
          if (id === undefined) continue;
          let levels = out.get(id);
          if (!levels) {
            levels = new Map();
            out.set(id, levels);
          }
          const here = levels.get(k);
          if (here) here.push(x);
          else levels.set(k, [x]);
        }
        k++;
      }
      return out;
    };
    const [as, bs] = [made(A), made(B)];
    const rows: ImpactLet[] = [];
    for (const id of [...new Set([...A.groups.keys(), ...B.groups.keys()])].sort(cmp)) {
      const [a, b] = [A.groups.get(id), B.groups.get(id)];
      const name = (b ?? a)!.name;
      const text = (g: Group | undefined): string | undefined => g?.topText || g?.anyText || undefined;
      const [before, after] = [text(a), text(b)];
      const row = {
        name,
        ...(before !== undefined ? { before } : {}),
        ...(after !== undefined ? { after } : {}),
      };
      const [of, to] = [as.get(id), bs.get(id)];
      // Each alias pair contributes at most one row across all placements and storeys.
      const changes = new Map<Binding["alias"], Map<Binding["alias"], Set<string>>>();
      for (const [k, xs] of of ?? []) {
        const calls = to?.get(k);
        if (!calls) continue;
        const ys = this.align(xs, calls);
        for (let i = 0; i < Math.min(xs.length, ys.length); i++) {
          const x = xs[i]!;
          const y = ys[i];
          if (!y) continue;
          const p = this.pair(name, x, y);
          if (!this.changed(p)) continue;
          if (!this.byName.has(name)) this.byName.set(name, p);
          const imported = x.alias !== undefined || y.alias !== undefined;
          let targets = changes.get(x.alias);
          if (!targets) {
            targets = new Map();
            changes.set(x.alias, targets);
          }
          let reads = targets.get(y.alias);
          if (!reads) {
            if (imported && !B.trace.spend(name.length)) return [];
            reads = new Set();
            targets.set(y.alias, reads);
          }
          for (const q of this.reads(p)) {
            if (imported && !reads.has(q.name) && !B.trace.spend(q.name.length)) return [];
            reads.add(q.name);
          }
        }
      }
      for (const targets of changes.values())
        for (const reads of targets.values())
          rows.push(a?.key === b?.key && reads.size > 0 ? { ...row, reads: [...reads].sort(cmp) } : row);
      if (changes.size === 0 && a?.key !== b?.key) rows.push(row);
    }
    return rows.sort((x, y) => cmp(x.name, y.name));
  }

  pairOf(name: string, a: Binding | undefined, b: Binding | undefined): BindingPair {
    return this.pair(name, a, b);
  }
}

/**
 * The names a statement reads only where a zero multiplies them, on every side it is on; none when `spend`
 * refuses. Each expression is asked once whether it is zero, the answer kept for the products round it, so
 * the walk is linear in the statement; `spend` counts it.
 *
 * @internal Exported for its work-count test.
 */
export function timesZero(
  spend: (n: number) => boolean,
  ...sides: readonly (Pick<ScopeAt, "node" | "env"> | undefined)[]
): ReadonlySet<string> {
  const all = new Set<string>();
  const live = new Set<string>();
  let ran = true;
  /** Whether an expression is zero whatever the names it does not find zero are. */
  const zeroIn = (env: Env): ((e: Expr) => boolean) => {
    const known = new Map<Expr, boolean>();
    const isZero = (e: Expr): boolean => {
      const was = known.get(e);
      if (was !== undefined) return was;
      ran &&= spend(1);
      let out = false;
      if (!ran) out = false;
      else if (e.t === "num") out = e.value === 0;
      else if (e.t === "ref") {
        const v = env.get(e.name);
        out = v?.t === "num" && v.v === 0;
      } else if (e.t === "unary") out = e.op !== "!" && isZero(e.e);
      else if (e.t === "bin" && e.op === "*") {
        const l = isZero(e.l);
        out = isZero(e.r) || l;
      } else if (e.t === "bin" && (e.op === "+" || e.op === "-")) out = isZero(e.l) && isZero(e.r);
      known.set(e, out);
      return out;
    };
    return isZero;
  };
  const read = (v: unknown, isZero: (e: Expr) => boolean): void => {
    if (typeof v !== "object" || v === null) return;
    ran &&= spend(1);
    if (!ran) return;
    const e = v as Expr;
    if (e.t === "bin" && e.op === "*") {
      const [l, r] = [isZero(e.l), isZero(e.r)];
      for (const [side, other] of [
        [e.l, r],
        [e.r, l],
      ] as const)
        if (other) exprReads(side, all);
        else read(side, isZero);
      return;
    }
    if (e.t === "ref") live.add(e.name);
    if (e.t === "call") live.add(e.callee);
    for (const c of Object.values(v)) read(c, isZero);
  };
  for (const s of sides) if (s?.node) read(s.node, zeroIn(s.env));
  return ran ? new Set([...all].filter((n) => !live.has(n))) : new Set();
}

/** `west.inner` → `west`; `west` → `` (the root). */
const parentPath = (path: string): string => {
  const k = path.lastIndexOf(".");
  return k < 0 ? "" : path.slice(0, k);
};

/** One storey on each side: what its elements read. */
export class StoreyBindings {
  constructor(
    private readonly all: BindingChanges,
    private readonly A: BindingSide,
    private readonly B: BindingSide,
    private readonly a: TracedStorey | undefined,
    private readonly b: TracedStorey | undefined,
  ) {}

  /** The changed bindings behind `names`, read at `x` on the before side and `y` on the after side. A
   *  parameter of a placed component stands for what its argument reads, unless the argument itself
   *  is what was written differently. */
  private behind(
    names: ReadonlySet<string>,
    x: ScopeAt | undefined,
    y: ScopeAt | undefined,
    out: Map<string, BindingPair>,
  ): void {
    const [ps, qs] = [x && this.A.trace.read(x, names), y && this.B.trace.read(y, names)];
    for (const name of names) {
      const [p, q] = [ps?.get(name), qs?.get(name)];
      if (!p && !q) {
        // Not in the trace: the element's scope is not known, so any changed binding of the name may be it.
        const any = x || y ? undefined : this.all.named(name);
        if (any) out.set(any.key, any);
        continue;
      }
      const pair = this.all.pairOf(name, p?.binding, q?.binding);
      if (p && q && !this.all.valueChanged(pair, p.value, q.value)) continue;
      this.through(pair, out);
    }
  }

  private through(pair: BindingPair, out: Map<string, BindingPair>): void {
    const seen = new Set<BindingPair>();
    const todo = [pair];
    let found = false;
    while (todo.length) {
      const p = todo.pop()!;
      if (seen.has(p)) continue;
      if ((p.b ?? p.a)!.placed) {
        if (!this.B.trace.spend(1)) return;
        seen.add(p);
        const reads = this.all.reads(p);
        if (reads.length) {
          if (!this.B.trace.spend(reads.length)) return;
          for (let i = reads.length - 1; i >= 0; i--) todo.push(reads[i]!);
          continue;
        }
      }
      out.set(p.key, p);
      found = true;
    }
    // A closed group of reassigned parameters still explains the element's read.
    if (!found) out.set(pair.key, pair);
  }

  /**
   * The changed bindings an element reads, by name: those of `params`, then those the `at` of each `place`
   * round it reads. `from`/`to` are the ids it has on each side, `walls` says it is a derived wall or
   * opening, which reads what its `walls` statement does. `stayed` says the element did not change: a name
   * that only a zero multiplies (`i * W` on a loop's first turn) could not have moved it, and is left out.
   */
  readBy(
    params: readonly string[],
    from: string | undefined,
    to: string | undefined,
    instance: string,
    walls: boolean,
    stayed: boolean,
  ): BindingPair[] {
    const at = (s: TracedStorey | undefined, id: string | undefined): ScopeAt | undefined =>
      id === undefined ? undefined : walls ? s?.walls.get(instance) : s?.elements.get(id);
    const [x, y] = [at(this.a, from), at(this.b, to)];
    const out = new Map<string, BindingPair>();
    const idle = stayed && params.length > 0 ? timesZero(this.all.spend, x, y) : undefined;
    this.behind(new Set(params.filter((p) => !idle?.has(p))), x, y, out);
    for (let cur = instance; cur !== ""; cur = parentPath(cur)) {
      const [m, n] = [this.a?.places.get(cur), this.b?.places.get(cur)];
      const reads = (n ?? m)?.reads;
      if (!reads?.size) continue;
      const still = stayed ? timesZero(this.all.spend, m?.at, n?.at) : undefined;
      this.behind(new Set([...reads].filter((r) => !still?.has(r))), m?.at, n?.at, out);
    }
    return [...out.values()].sort((p, q) => cmp(p.name, q.name) || cmp(p.key, q.key));
  }

  /**
   * The first binding behind `names` that is given another way, whatever its value (RM9.917): `2000` and
   * `W / 2` are one length until `W` changes. Two definitions that read nothing are no other way, and
   * `rules` says which two writings are one. `names` are the before side's; `at` picks the scope they are
   * read in on each side.
   *
   * Each pair of bindings is looked behind once for the storey, whatever number of elements read it; what a
   * look copies or walks is paid for first.
   */
  redefined(
    names: ReadonlySet<string>,
    rules: PlacementRules,
    at: (s: TracedStorey, side: 0 | 1) => ScopeAt | undefined,
  ): BindingPair | undefined {
    if (names.size === 0 || !this.all.redefinable) return undefined;
    const [x, y] = [this.a && at(this.a, 0), this.b && at(this.b, 1)];
    if (!this.B.trace.spend(names.size)) return undefined;
    const now = new Map([...names].map((n) => [n, rules.nameAfter(n)]));
    const ps = x && this.A.trace.read(x, names);
    const qs = y && this.B.trace.read(y, new Set(now.values()));
    for (const [was, is] of now) {
      const [a, b] = [ps?.get(was)?.binding, qs?.get(is)?.binding];
      const found = (a || b) && this.lookBehind(this.all.pairOf(is, a, b), rules);
      if (found) return found;
    }
    return undefined;
  }

  /** What {@link lookBehind} found behind a pair; null for nothing. */
  private readonly behindPair = new Map<BindingPair, BindingPair | null>();

  private lookBehind(root: BindingPair, rules: PlacementRules): BindingPair | undefined {
    const known = this.behindPair;
    const seen = new Set<BindingPair>();
    const stack: { p: BindingPair; next: Iterator<BindingPair>; open: boolean }[] = [];
    /** Clean but for a pair still being looked behind: settled with the whole look. */
    const waiting: BindingPair[] = [];
    let p: BindingPair | undefined = root;
    for (;;) {
      if (p) {
        let bad = known.get(p);
        if (bad === undefined && seen.has(p)) stack.at(-1)!.open = true;
        else if (bad === undefined) {
          seen.add(p);
          const behind = this.givenAnotherWay(p, rules) ? p : this.readsOfPair(p, rules);
          if (!behind) return undefined; // the work ran out, which the trace says
          if (Array.isArray(behind)) stack.push({ p, next: behind.values(), open: false });
          else {
            bad = behind;
            known.set(p, bad);
          }
        }
        if (bad) {
          for (const f of stack) known.set(f.p, bad);
          return bad;
        }
      }
      const top = stack.at(-1);
      if (!top) break;
      const step = top.next.next();
      p = step.done ? undefined : step.value;
      if (!step.done) continue;
      stack.pop();
      if (!top.open) known.set(top.p, null);
      else {
        waiting.push(top.p);
        if (stack.length) stack.at(-1)!.open = true;
      }
    }
    for (const q of waiting) known.set(q, null);
    return undefined;
  }

  private givenAnotherWay({ a, b }: BindingPair, rules: PlacementRules): boolean {
    if (!a || !b) return true;
    if (!this.B.trace.spend(a.exprs.size + b.exprs.size)) return false;
    const bs = b.exprs.values();
    let differs = a.exprs.size !== b.exprs.size;
    let literal = !differs && a.sources.length + b.sources.length === 0;
    for (const e of a.exprs) {
      const was = rules.definition(0, e);
      const other = bs.next();
      const is = other.done ? undefined : rules.definition(1, other.value);
      differs ||= was.key !== is?.key;
      literal &&= was.literal && is?.literal === true;
    }
    return differs && !literal;
  }

  /** The pairs the definitions of a pair read: by name, each side's in the order met. */
  private readsOfPair({ a, b }: BindingPair, rules: PlacementRules): BindingPair[] | undefined {
    const spend = (n: number): boolean => this.B.trace.spend(n);
    for (const { sources } of [a!, b!]) {
      if (!spend(1 + sources.length)) return undefined;
      for (const found of sources) if (!spend(found.length)) return undefined;
    }
    const [was, is] = [readsOfBinding(a!), readsOfBinding(b!)];
    const out: BindingPair[] = [];
    const pair = (name: string, as: ReadonlySet<Binding> | undefined, bs: ReadonlySet<Binding> | undefined): void => {
      const [i, j] = [as?.values(), bs?.values()];
      for (;;) {
        const [x, y] = [i?.next().value, j?.next().value];
        if (!x && !y) return;
        out.push(this.all.pairOf(name, x, y));
      }
    };
    for (const [name, as] of was) {
      const now = rules.nameAfter(name);
      pair(now, as, is.get(now));
      is.delete(now);
    }
    for (const [name, bs] of is) pair(name, undefined, bs);
    return out;
  }
}
