/**
 * Expansion, the first stage of `resolve()`: a plan body (`let`, assignment, `set`, `for`/`if`/
 * `while`, component calls, `place`d instances, `strip`, `zone`, `keep`) flattened into the
 * element stream ({@link Entry}) the resolver works on, in fixed source order.
 *
 * Invariant: expansion is expand-time and pure. It reads the parse-stage AST and never mutates
 * it (a `strip` yields new room nodes), and every element it emits counts toward
 * {@link MAX_ELEMENTS}. Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): one step per statement
 * executed and per loop iteration, `DIAGNOSTIC_STEPS` per diagnostic raised, and one per binding
 * a {@link Scope} copies when it flattens, each charged before the work it pays for.
 */

import type {
  AstElement,
  ComponentDef,
  ElementKind,
  InstanceNode,
  PlaceNode,
  RoomNode,
  Statement,
  StripNode,
  ZoneNode,
} from "../ast.js";
import { moduleBindings, nearest } from "../import.js";
import { type Registry, setReads } from "../registry.js";
import { beforeRoomsReader } from "../room-datums.js";
import { clauseWordCallHint } from "../clause-order.js";
import { drawsNothing, roofClauseOf, wordSpanOf } from "../id-spans.js";
import { scopeTrace } from "../scope-trace.js";
import type { Frame } from "../frame.js";
import { composeFrame, makeFrame } from "../frame.js";
import { type Diagnostic, MAX_DIAGNOSTICS, type Span } from "../diagnostics.js";
import type { Env, EnvFallback, EvalReport, Expr, Value } from "../expr.js";
import { idSpanOf, noteReached, recordIdSpan } from "../id-spans.js";
import {
  asBool,
  asNum,
  atStackRoot,
  BUDGET_SUBSTITUTE,
  chargeSteps,
  currentStepSite,
  DIAGNOSTIC_STEPS,
  enterStack,
  EXPAND_RESERVE,
  EXPAND_UNITS,
  evalExpr,
  firstOverflow,
  leaveStack,
  nameHints,
  noteAliasSlot,
  POISON,
  resetOverflowReports,
  setEnvFallback,
  stepSite,
  typeSpan,
  withDatumReader,
} from "../expr.js";
import { expandKeep, type KeepPlace, type KeepSink } from "../keep.js";
import type { RZone, ResolvedElement } from "./types.js";
import { pushAll } from "../many.js";
import { type PlacedRect, relativeAt } from "../rel-place.js";

/** Max component-instantiation nesting depth before bailing out. */
const MAX_DEPTH = 64;
/** Safety cap on `while` iterations (deterministic guard against runaway loops). */
const MAX_ITERATIONS = 10_000;
/**
 * Cap on the elements ONE resolution expands (the root plan plus every `place`d instance
 * and component call it contains; each storey is its own resolution, so it is per storey).
 * Every element statement and every room a `strip` yields counts one, however it got
 * there (loop body, component, `place`); `let`/`set`/control flow count none. Past it
 * `E_ELEMENT_LIMIT` is raised once and expansion stops, so a runaway `for`/`while` yields
 * a diagnostic instead of an out-of-memory crash.
 *
 * Measured curve (identical overlapping rooms, after the room-overlap fix; compile +
 * describe + lint; loaded machine, 4 GB heap):
 *   1k rooms 0.43 + 0.12 + 0.40 s, 73 MB;  2k 1.3 + 0.3 + 0.7 s, 91 MB;
 *   5k 11 + 1.8 + 2.4 s, 187 MB;  10k: compile alone > 300 s (killed).
 * The cost is superlinear (label relocation is quadratic in rooms sharing space), not
 * memory — so the cap sits where a runaway still finishes in seconds (~5x the bench plan).
 * The corpus maximum is ~130 per storey and the bench plan ~1004.
 */
export const MAX_ELEMENTS = 5_000;

/** An element flattened out of the body, paired with the env its exprs use. */
export interface Entry {
  node: AstElement;
  env: Env;
  id: string;
  /** True when `node.id` was author-declared (vs an assigned positional auto-id);
   *  copied onto the resolved wall/room as {@link RWall._idAuthored}/{@link RRoom._idAuthored}. */
  idAuthored?: boolean;
  /** Active `set` overrides for this element's kind, captured at expansion. */
  defaults?: ReadonlyMap<string, Value>;
  resolved?: ResolvedElement;
  /** True when this room was expanded from a `strip` block (it looks absolute in
   *  the AST, so the origin has to be remembered for `describe().freedom`). */
  fromStrip?: boolean;
  /** Dotted path of the innermost `zone` this element was written inside, copied onto
   *  the resolved element as {@link RBase._zone}. Absent outside every zone. */
  zone?: string;
  /**
   * The `place`d instance frame this element belongs to, or absent for the root plan
   * (which includes every LEGACY bare component call — those splice into the caller's
   * coordinate space by design and must stay byte-identical). Entries sharing a frame
   * share an object identity, which is what groups them into one sub-resolution.
   */
  frame?: Frame;
  /**
   * The `.arch` file this element's `node.span` is measured in, when it came in through
   * an `import`. Stamped onto every diagnostic the element raises as
   * {@link Diagnostic.file}. Absent = the compiled source.
   */
  file?: string;
  /**
   * The element read the error value (`POISON`, AF3): a `place` origin or a `strip` position it
   * stands at, or (set by the resolver) a value it evaluated. `resolve()` drops it with every
   * diagnostic it raised but the evaluator's own. Absent on every plan without an error.
   */
  poisoned?: true;
}

/** Ambient state threaded down {@link expandScope} — everything a `place` needs. */
interface ExpandCtx {
  /** The frame in force (absent at the root). */
  frame?: Frame;
  /** The file the statements being expanded were written in (absent = compiled source). */
  file?: string;
  /** The name that brought this file in, through calls to its own helpers. */
  alias?: string | undefined;
  /** Grid snap, so a `place` origin lands on the module like every other coordinate. */
  snap(v: number): number;
  /** Successful placements in source order. Their paths also guard against duplicate aliases. */
  placements: Map<string, Frame>;
  /** A frame with an element already pays for its instance through the geometry group. */
  grouped: WeakSet<Frame>;
  /**
   * `while` statements that ran at least one iteration in THIS expansion, keyed by
   * {@link whileSpanKey} — shared by reference across every recursive `expandScope` call
   * in one `resolveImpl`, so it ends up recording every `while` this compile actually
   * reached and entered, wherever it sits (plan level, a `for`/`if`/`zone` body, or a
   * component's — including one never instantiated here, whose body is simply never
   * visited). Read by `src/while-fix.ts`'s non-vacuity gate; never serialized (see
   * {@link ResolvedPlan._executedWhileSpans}).
   */
  executedWhiles: Set<string>;
  /** The calls `W_ROOF_WORD_PLACED` has reported, shared BY REFERENCE. */
  roofCalls: Set<InstanceNode>;
  /** The element budget, shared BY REFERENCE across every recursive call (components,
   *  `place`d instances, loop bodies) of one resolution. See {@link MAX_ELEMENTS}. */
  budget: ElementBudget;
  /** Imported modules' plan-level `let`s and `set`s, shared BY REFERENCE across one resolution. */
  modules: ModuleEnvs;
  /** The imported file the statements were written in and the plan-level `set` defaults they start
   *  from (absent: the compiled source and its global scope). See {@link enterComponent}. */
  plan?: PlanSets | undefined;
  /** The keeps one resolution expands (ADR 0033), shared BY REFERENCE across every call. */
  keeps: KeepSink;
  /** Where a `keep` met here stands: a component body refuses the plan's own forms (`E_KEEP_PLACEMENT`). */
  keepPlace: KeepPlace;
  /** Set, shared BY REFERENCE, when a `for`, `if` or `while` expanded nothing because its
   *  iterable or condition was the error value (AF3), or when a statement did not parse (U.5): what it
   *  would have written is missing for that root cause alone, so no "nothing to draw" follows it. Absent: not recorded. */
  errorValue?: { skipped: boolean };
}

/**
 * The plan-level bindings of every imported module one resolution has needed so far (see
 * {@link moduleFallback}), keyed by the module's binding statements, plus the built-in
 * scope a module's own scope sits on (the same one the plan's sits on).
 */
interface ModuleEnvs {
  builtins: Scope;
  /** Which `set` keys and words an element reads ({@link setReads}). */
  registry: Registry;
  envs: Map<Statement[], { env: Env; sets: Scope["sets"]; scope: Scope }>;
}

/** One imported file being expanded. */
interface PlanSets {
  file: string | undefined;
  /** The components a body written in the file calls, by name. */
  comps: ReadonlyMap<string, ComponentDef>;
  /** Where its components read their plan-level `set` defaults from. */
  scope: Scope;
  /** The file that imports it, on this path (absent: the compiled source). */
  up: PlanSets | undefined;
}

/**
 * The fallback an imported component's body looks a name up in when no parameter, no `let`
 * of its own, no root plan `let` and no built-in binds it: its own module's plan-level
 * `let`s (and value-functions), evaluated in the module's own scope — "the plan" a component
 * was written against is its module. Undefined for a component of the compiled source and
 * for one whose module binds nothing.
 *
 * Additive by construction: it is consulted only by a lookup that would otherwise report
 * `E_UNKNOWN_REF` / `E_UNKNOWN_FN` (`src/expr.ts`), so the root's `let` still wins over the
 * module's, and the importer's own statements — which carry no fallback — never see it.
 *
 * The module's binding statements (`moduleBindings`, `src/import.ts`: its top level less
 * everything that draws) run LAZILY, on the first such lookup and once per resolution,
 * through the same `expandScope` that runs them when the module is compiled or imported
 * whole: so each step is charged before its work, and a `let` that fails reports the same
 * catalogued diagnostic it does in the module, with the module's `file` and a span in it.
 * A module nobody looks into costs nothing and reports nothing. The `set` defaults the statements
 * leave are returned beside the names: {@link enterComponent} runs a module's `set`s through here
 * too, on their own when they write literals (`ModuleBindings.sets`).
 */
function moduleFallback(body: Statement[], file: string | undefined, diagnostics: Diagnostic[], ectx: ExpandCtx) {
  const { modules } = ectx;
  let env = modules.envs.get(body);
  if (env === undefined) {
    // The statement that needed the module stays the site a step-budget crossing is
    // reported at once the module has run (a crossing INSIDE it names the module's `let`).
    const site = currentStepSite();
    const scope = new Scope(modules.builtins);
    // The module's `let`s are expansion, whoever looks a name up first: the first lookup
    // may come from an element expression in some instance's wall pass, where that
    // instance's datum table is being read, and the env is cached for every later caller.
    // So a datum in a module `let` always refuses (ADR 0028 §2), never reads a table.
    withDatumReader(beforeRoomsReader("expand"), () =>
      expandScope(
        body,
        scope,
        scope,
        new Map(),
        diagnostics,
        0,
        {
          // Binding statements place, draw and keep nothing, so the other sinks are never read.
          ...ectx,
          frame: undefined,
          alias: undefined,
          file,
          executedWhiles: new Set<string>(),
          budget: { count: 0, capped: false },
          errorValue: undefined,
        },
        rootZoneFrame(),
      ),
    );
    env = { env: scope.flatten(), sets: scope.sets, scope };
    modules.envs.set(body, env);
    if (site) stepSite(site.span, site.file, site.frame);
  }
  return env;
}

/**
 * The scope one instance of `comp` expands in, and the state its body expands under. Names: the
 * plan's globals and the parameters, then the module's own `let`s ({@link moduleFallback}).
 *
 * `set` defaults (RM9.555): a component starts from those of the file it is WRITTEN in, over those
 * of the file that imports it, up to the compiled source's. Which file that is on this path is the
 * nearest open one whose own components hold it under the name called: a component of the compiled
 * source, or of a second module the caller's file never imported, takes nothing from the caller.
 * An imported module's `set`s are read as they stand at its end. A whole-file component
 * (`import … as`) runs its own in order, and a component of that file it calls reads them as they
 * stand at the call, as when the file is compiled alone.
 */
function enterComponent(
  comp: ComponentDef,
  call: InstanceNode | PlaceNode,
  evalIn: (e: Expr) => Value,
  global: Scope,
  diagnostics: Diagnostic[],
  ectx: ExpandCtx,
): { scope: Scope; ctx: ExpandCtx } {
  const { file } = comp;
  const scope = new Scope(global);
  // The arguments are evaluated in the caller's scope.
  comp.params.forEach((p, i) => {
    const arg = call.args[i];
    scope.vars.set(p, arg !== undefined ? evalIn(arg) : POISON); // error value: E_ARGCOUNT
  });
  let plan = ectx.plan;
  while (plan && plan.comps.get(call.name) !== comp) plan = plan.up;
  let from = plan?.scope ?? global;
  const module = moduleBindings(comp);
  if (module) {
    const run = (body: Statement[]) => moduleFallback(body, file, diagnostics, ectx);
    if (module.body.length > 0) {
      const fallback: EnvFallback = (name) => run(module.body).env.get(name);
      // What the module bound, if it has run: never runs it (`squaredName`, `src/expr.ts`).
      fallback.peek = (name) => ectx.modules.envs.get(module.body)?.env.get(name);
      scope.fallback = fallback;
      scopeTrace()?.module(fallback, () => ectx.modules.envs.get(module.body)?.scope);
    }
    if (plan?.file !== file) {
      if (module.sets.length > 0) {
        from = new Scope(from);
        from.sets = run(module.sets).sets;
      }
      plan = { file, comps: module.comps, scope: from, up: plan };
    }
    // A whole file calls its own components only.
  } else if (comp.scope) plan = { file, comps: comp.scope, scope, up: undefined };
  if (from !== global) scope.setParent = from;
  const alias =
    file === undefined ? undefined : file === ectx.file ? ectx.alias : scopeTrace()?.importPath(ectx.alias, call.name);
  return { scope, ctx: { ...ectx, file, alias, plan, keepPlace: "component" } };
}

/**
 * The component a call of `name` runs: the nearest one among the imported files being expanded, the file
 * the call is written in first (RM9.935), else one of `components`, the plan's or the whole file's. The
 * readers of the source look it up by `calledIn` (`src/import.ts`).
 */
function componentOf(
  name: string,
  components: ReadonlyMap<string, ComponentDef>,
  ectx: ExpandCtx,
): ComponentDef | undefined {
  return (nearest(name, ectx.plan)?.comps ?? components).get(name);
}

/** The error of a call of no component: its did-you-mean reads the names of the file it is written in first. */
const unknownComponent = (
  { name, span }: InstanceNode | PlaceNode,
  components: ReadonlyMap<string, ComponentDef>,
  ectx: ExpandCtx,
  clause?: string,
): Diagnostic => ({
  severity: "error",
  message: `Unknown component "${name}"`,
  code: "E_UNKNOWN_COMPONENT",
  span,
  hints: nameHints(name, [...(ectx.plan?.comps.keys() ?? []), ...components.keys()]) ?? (clause ? [clause] : undefined),
});

/** Elements counted so far in one resolution, and whether the cap was hit (sticky: once
 *  set, every loop and statement list stops expanding). */
export interface ElementBudget {
  count: number;
  capped: boolean;
}

/** The key {@link ExpandCtx.executedWhiles} records a `while` statement under — its own
 *  span, qualified by the file it was written in (absent = the compiled source), so two
 *  different files' statements at coincidentally equal offsets never collide. Exported so
 *  `src/while-fix.ts`'s non-vacuity gate computes the SAME key rather than a lookalike
 *  (a second copy of this formatting rule is exactly how the two would silently drift). */
export function whileSpanKey(stmt: { span?: Span }, file: string | undefined): string {
  return `${file ?? ""}\u0000${stmt.span?.start ?? -1}\u0000${stmt.span?.end ?? -1}`;
}

/**
 * The zone frame threaded through {@link expandScope}: which `zone` blocks are currently
 * open, and the ledger of every zone declared so far.
 *
 * This is the ONE place membership is decided, and it is decided lexically — an element
 * belongs to the zone whose braces it was written inside, full stop (ADR 0005: no spatial
 * inference). It is also the insertion point for any future construct that wants to stamp
 * an implicit frame onto the elements it expands (see the `instance` case below).
 */
interface ZoneFrame {
  /** The first declaration at the current path. Absent at plan level. */
  readonly current?: RZone;
  /** Header and source file, once per written site on this storey, for compile-only advice. */
  readonly hints: Map<ZoneNode, string | undefined>;
  /** Every zone declared so far, keyed by dotted path; first declaration wins. */
  readonly declared: Map<string, RZone>;
  /** Where each path's `fill` was first written (RM9.80b). Empty on a plan that writes none. */
  readonly fills: Map<string, ZoneFillSite>;
}

/** The first `fill` of a zone path: the compiled source's when `file` is absent. */
interface ZoneFillSite {
  span?: Span;
  file?: string;
  /** The later, different fills already reported, so a loop reports each written one once. */
  readonly told: Set<string>;
}

/** A fresh, empty zone frame (plan level, nothing declared). */
export const rootZoneFrame = (): ZoneFrame => ({ hints: new Map(), declared: new Map(), fills: new Map() });

/** `{ zone: "a.b" }`, or `{}` at plan level — spread onto an {@link Entry}. */
const zoneOf = (z: ZoneFrame): { zone?: string } => (z.current ? { zone: z.current.path } : {});

// Keep the first declaration's label and schedule grouping even if a later block
// adds members. Only the export needs to know that the implicit zone was reopened.
const reopened = new WeakSet<RZone>();
export const hasZoneBlock = (zone: RZone): boolean => !zone.instance || reopened.has(zone);

/**
 * Open a nested zone named `id` on top of `frame`, recording the declaration the first
 * time that path is seen. This is the ONE way a zone segment is pushed: a `zone` block
 * uses it, and so does a `place`d instance — which is why an instance is a zone with no
 * second declaration and no duplicated bookkeeping. `label` is what the grouped schedule
 * and `describe().zones` print.
 */
function declareZone(frame: ZoneFrame, id: string, label?: string, instance = false): ZoneFrame {
  const key = frame.current ? `${frame.current.path}.${id}` : id;
  // First declaration wins — a zone re-opened (by a loop, or written twice) merges its
  // members rather than declaring a second, identically-named group.
  let first = frame.declared.get(key);
  if (first) {
    if (first.instance && !instance) reopened.add(first);
  } else {
    first = {
      id,
      path: key,
      ...(label !== undefined ? { label } : {}),
      // Spread, so a written `zone` carries no key at all and its IR is byte-identical.
      ...(instance ? { instance: true } : {}),
    };
    frame.declared.set(key, first);
  }
  return { ...frame, current: first };
}

/**
 * Record a `zone` block's `fill` on the path it just opened (`frame`). The first one written on a path is
 * the whole group's, members of an earlier block included; the same colour again says nothing new, and a
 * different one is `E_ZONE_FILL_CONFLICT` at the later value.
 */
function recordZoneFill(frame: ZoneFrame, stmt: ZoneNode, ectx: ExpandCtx, diagnostics: Diagnostic[]): void {
  const zone = frame.current!;
  // The statement step pays for this index of existing references. Count before retaining one,
  // including one extra for capDiagnostics. A loop or a second placement shares the written header.
  const hints = frame.hints;
  if (hints.size <= MAX_DIAGNOSTICS && (stmt.fill ? zone.instance : wordSpanOf(stmt)) && !hints.has(stmt))
    hints.set(stmt, ectx.file);
  if (stmt.fill === undefined) return;
  chargeSteps(1);
  const key = zone.path;
  const fill = stmt.fill.toLowerCase();
  const first = frame.fills.get(key);
  if (!first) {
    zone.fill = fill;
    frame.fills.set(key, { span: stmt.fillSpan, file: ectx.file, told: new Set() });
    return;
  }
  if (zone.fill === fill) return;
  const site = `${stmt.fillSpan?.start} ${ectx.file ?? ""}`;
  if (first.told.has(site)) return;
  chargeSteps(DIAGNOSTIC_STEPS);
  first.told.add(site);
  const d = stampProvenance(
    {
      severity: "error",
      code: "E_ZONE_FILL_CONFLICT",
      message: `This zone is already filled "${zone.fill}": one zone path has one \`fill\``,
      span: stmt.fillSpan,
      hints: ["delete this `fill`, or give the block an id of its own"],
    },
    ectx.frame,
    ectx.file,
  );
  // Added after the stamp, which would file it where the later block stands: the two can be in different files.
  const at = first.span && {
    span: first.span,
    message: "the zone's `fill` first written here",
    ...(first.file !== undefined ? { file: first.file } : {}),
  };
  diagnostics.push({ ...d, relatedSpans: [...(at ? [at] : []), ...(d.relatedSpans ?? [])] });
}

/**
 * A lexical scope: its own bindings plus a link to the enclosing scope. `let`
 * declares in this scope (shadowing parents); assignment mutates the nearest
 * enclosing scope that owns the name; lookups walk up the chain. All of this is
 * expand-time and pure — there is no runtime.
 */
export class Scope {
  readonly vars = new Map<string, Value>();
  /** Active `set <kind>(…)` overrides declared in THIS scope. */
  sets = new Map<ElementKind, ReadonlyMap<string, Value>>();
  /** Where `set` defaults go on from when that is not {@link parent}: on the scope of a component
   *  reached through an import (see {@link enterComponent}). Names always go on from the parent. */
  setParent?: Scope;
  /** Where a name no scope of the chain binds is looked up (an imported component's
   *  module `let`s, see {@link moduleFallback}); the nearest one in the chain applies. */
  fallback?: EnvFallback;
  constructor(readonly parent?: Scope) {}

  /** The nearest scope (this or an ancestor) that declares `name`. */
  owner(name: string): Scope | undefined {
    for (let s: Scope | undefined = this; s; s = s.parent) if (s.vars.has(name)) return s;
    return undefined;
  }

  /** Flatten all visible bindings into a Map (child overrides parent). This is
   *  the per-element env snapshot `resolve` evaluates expressions against. `charge` is false only for the
   *  scope trace, which copies again what the resolution has just copied and charged. */
  flatten(charge = true): Env {
    const m: Env = new Map();
    const chain: Scope[] = [];
    let copied = 0;
    let fallback: EnvFallback | undefined;
    for (let s: Scope | undefined = this; s; s = s.parent) {
      chain.push(s);
      copied += s.vars.size;
      fallback ??= s.fallback;
    }
    // A binding copied is an evaluation step (`MAX_EVAL_STEPS`, `src/expr.ts`).
    if (charge) chargeSteps(copied);
    for (let i = chain.length - 1; i >= 0; i--) for (const [k, v] of chain[i]!.vars) m.set(k, v);
    if (fallback) setEnvFallback(m, fallback);
    return m;
  }

  /** Merge `set` overrides for `kind` down the scope chain (child wins). Past an imported component's
   *  own scope a value no element reads is passed over, so it cannot hide one that is read. */
  effectiveSet(kind: ElementKind, registry: Registry): ReadonlyMap<string, Value> | undefined {
    let merged: Map<string, Value> | undefined;
    let imported = false;
    for (let s: Scope | undefined = this; s; s = s.setParent ?? s.parent) {
      const m = s.sets.get(kind);
      if (m) {
        // Every module on the way adds its keys: charged as `flatten` charges a binding.
        if (imported) chargeSteps(m.size);
        merged ??= new Map();
        for (const [k, v] of m)
          if (!merged.has(k) && (!imported || setReads(registry, kind, k, (v as { v?: unknown }).v ?? null)))
            merged.set(k, v);
      }
      if (s.setParent) imported = true;
    }
    return merged;
  }
}

/**
 * Expand a statement list into a flat element stream: evaluate `let`s and
 * assignments into the scope, inline component instances, and expand `for`/`if`/
 * `while` — all in fixed source order, expand-time, with no runtime.
 *
 * Scoping is lexical with the plan as the global scope: a component body sees
 * the plan-level `let`s (`global`) plus its own params and local `let`s, but NOT
 * the caller's locals. `for`/`if`/`while` bodies are child scopes of the current
 * one, so loop-local `let`s don't collide across iterations and assignments can
 * reach an outer binding (which is what lets `while` terminate).
 */
export function expandScope(
  body: Statement[],
  scope: Scope,
  global: Scope,
  components: Map<string, ComponentDef>,
  diagnostics: Diagnostic[],
  depth: number,
  ectx: ExpandCtx,
  zone: ZoneFrame = rootZoneFrame(),
): Entry[] {
  // Every block and component body is one frame of a recursion the JS stack must hold.
  // `MAX_DEPTH` bounds component nesting and the parser bounds block nesting, but their PRODUCT
  // (64 components x 256 blocks) is not bounded by either, so the frames also draw on the
  // evaluator's shared stack budget; past it the body is not expanded (one diagnostic).
  if (!enterStack(EXPAND_UNITS, EXPAND_RESERVE)) {
    if (firstOverflow("expand")) {
      diagnostics.push(
        stampProvenance(
          {
            severity: "error",
            message: "Blocks and component instances are nested too deeply to expand; the innermost was skipped",
            code: "E_RECURSION",
            span: body[0]?.span,
          },
          ectx.frame,
          ectx.file,
        ),
      );
    }
    return [];
  }
  try {
    return expandScopeFrame(body, scope, global, components, diagnostics, depth, ectx, zone);
  } finally {
    leaveStack(EXPAND_UNITS);
  }
}

function expandScopeFrame(
  body: Statement[],
  scope: Scope,
  global: Scope,
  components: Map<string, ComponentDef>,
  diagnostics: Diagnostic[],
  depth: number,
  ectx: ExpandCtx,
  zone: ZoneFrame,
): Entry[] {
  // Every diagnostic raised while expanding THIS body inherits the body's provenance:
  // which file its spans are measured in, and which placed instance it belongs to.
  const diag: EvalReport = (d, bodyFile) => {
    // A diagnostic is retained work: charged to the step budget, so a loop raising one per
    // iteration is stopped before its reports fill memory (`DIAGNOSTIC_STEPS`).
    chargeSteps(DIAGNOSTIC_STEPS);
    diagnostics.push(stampProvenance(d, ectx.frame, bodyFile === null ? undefined : (bodyFile ?? ectx.file)));
  };
  const out: Entry[] = [];
  const trace = scopeTrace();
  /** Element/statement entries carry the same provenance, for resolve-time diagnostics. */
  const prov = {
    ...(ectx.frame ? { frame: ectx.frame } : {}),
    ...(ectx.file !== undefined ? { file: ectx.file } : {}),
    ...zoneOf(zone),
  };
  /** Evaluate an expression against this scope's currently-visible bindings. */
  const evalIn = (e: Expr, want?: "num" | "bool" | "arr"): Value => evalExpr(e, scope.flatten(), diag, 0, want);

  /** Count one element toward the budget; false (after ONE E_ELEMENT_LIMIT at `at`) once
   *  the cap is crossed. */
  const spend = (at: { span?: Span }): boolean => {
    const b = ectx.budget;
    if (b.capped) return false;
    if (++b.count <= MAX_ELEMENTS) {
      if (ectx.frame) ectx.grouped.add(ectx.frame);
      return true;
    }
    b.capped = true;
    diag({
      severity: "error",
      message: `Plan expands to more than ${MAX_ELEMENTS} elements — expansion stopped (a loop that never ends, or far too many iterations?)`,
      code: "E_ELEMENT_LIMIT",
      ...(at.span ? { span: at.span } : {}),
    });
    return false;
  };

  for (const stmt of body) {
    if (ectx.budget.capped) break;
    // Each statement of the outermost body is an independent fault domain for the stack
    // budget's once-per-crossing report.
    if (atStackRoot()) resetOverflowReports();
    // A statement executed is an evaluation step, and the site a crossing is reported at
    // (`MAX_EVAL_STEPS`, `src/expr.ts`). A loop re-marks itself before each iteration, so
    // a crossing on an iteration names the loop, not the last statement of its body.
    stepSite(stmt.span, ectx.file, ectx.frame);
    chargeSteps(1);
    noteReached(stmt.span, ectx.file);
    switch (stmt.kind) {
      case "let": {
        if (scope.vars.has(stmt.name)) {
          diag({
            severity: "error",
            message: `"${stmt.name}" is already defined in this scope`,
            code: "E_REDEF",
            span: stmt.span,
          });
          break;
        }
        const v = evalIn(stmt.value);
        // Only a definition binds its own name for recursion. An alias shares the original
        // function object, including the names and source captured at its definition.
        if (v.t === "fn") {
          if (stmt.value.t === "fnlit") {
            v.file = ectx.file ?? null;
            v.closure.set(stmt.name, v);
          } else noteAliasSlot(v, stmt.name);
        }
        scope.vars.set(stmt.name, v);
        trace?.bind(scope, stmt.name, v, stmt.value, stmt, scope, ectx.file, ectx.alias);
        break;
      }
      case "assign": {
        const owner = scope.owner(stmt.name);
        // Only the built-in scope has no parent.
        if (!owner?.parent) {
          diag({
            severity: "error",
            message: `Cannot assign to undefined name "${stmt.name}" (declare it with "let" first)`,
            code: "E_ASSIGN_UNDEF",
            span: stmt.span,
            hints: nameHints(stmt.name, scope.flatten(), "assign"),
          });
          break;
        }
        const v = evalIn(stmt.value);
        owner.vars.set(stmt.name, v);
        trace?.bind(owner, stmt.name, v, stmt.value, stmt, scope, ectx.file, ectx.alias);
        break;
      }
      case "instance": {
        const comp = componentOf(stmt.name, components, ectx);
        if (!comp) {
          diag(unknownComponent(stmt, components, ectx, clauseWordCallHint(stmt.name)));
          break;
        }
        // Once per call written, however often a loop or a component runs it.
        const clause = roofClauseOf(stmt);
        if (clause && !ectx.roofCalls.has(stmt)) {
          ectx.roofCalls.add(stmt);
          diag({
            severity: "warning",
            message: `\`${stmt.name} (…)\` after a roof places the component "${stmt.name}"; the roof has no \`${stmt.name}\` from it`,
            code: "W_ROOF_WORD_PLACED",
            span: stmt.span,
            hints: [
              `for the roof's clause, write \`${clause}\` without parentheses, ${
                stmt.name === "verge"
                  ? "right after `roof overhang <mm>`, on a `ridge x|y` roof only"
                  : "right after the pitch (`eaves` right after the outline on a roof with no pitch), in the order `eaves`, `ceiling`, `slope`, `flat` (the last two need a `ceiling`)"
              }`,
              "to place the component, call it on a line of its own",
            ],
          });
        }
        if (depth >= MAX_DEPTH) {
          diag({
            severity: "error",
            message: `Component recursion too deep (limit ${MAX_DEPTH}) instantiating "${stmt.name}"`,
            code: "E_RECURSION",
            span: stmt.span,
          });
          break;
        }
        if (stmt.args.length !== comp.params.length) {
          diag({
            severity: "error",
            message: `Component "${stmt.name}" expects ${comp.params.length} argument(s) but got ${stmt.args.length}`,
            code: "E_ARGCOUNT",
            span: stmt.span,
          });
        }
        const { scope: childScope, ctx } = enterComponent(comp, stmt, evalIn, global, diagnostics, ectx);
        trace?.args(childScope, comp.params, stmt, scope, ectx.file, ctx.alias);
        // A LEGACY bare call is TRANSPARENT to zones as it is to coordinates and ids: it
        // splices its body into the caller verbatim, so it pushes no zone segment. Only
        // its statements' spans differ — they belong to the file the component was
        // WRITTEN in, which is what the `file` swap records.
        pushAll(
          out,
          expandScope(comp.body, childScope, global, comp.scope ?? components, diagnostics, depth + 1, ctx, zone),
        );
        break;
      }
      case "place": {
        // An origin that read the error value (AF3) puts every element of the instance nowhere.
        let originBad = false;
        const evalAt = (e: Expr): Value => {
          const v = evalIn(e, "num");
          if (v === POISON) originBad = true;
          return v;
        };
        const child = placeFrame(stmt, evalAt, diag, components, ectx, depth);
        if (!child) break;
        trace?.place(child.prefix, stmt.at.x, stmt.at.y, scope, () => scope.flatten(false));
        const first = out.length;
        const comp = componentOf(stmt.name, components, ectx)!;
        const { scope: childScope, ctx } = enterComponent(comp, stmt, evalIn, global, diagnostics, ectx);
        trace?.args(childScope, comp.params, stmt, scope, ectx.file, ctx.alias);
        // **A `place`d instance IS a zone.** `as west` already names an addressable group
        // of elements with its own id namespace, which is exactly what a `zone` block
        // declares — so the instance pushes its own segment onto the zone frame and every
        // element the component expands inherits membership through the identical
        // mechanism a hand-written `zone` uses. Composing by wing therefore GIVES you the
        // grouping: `describe().zones`, the grouped room schedule and `describe --zone
        // west` all work with no second declaration. (A bare call pushes nothing — it is
        // a macro, not a thing.) An explicit `zone` around a `place` still nests, so the
        // instance's path is `<outer>.<instance>`.
        pushAll(
          out,
          expandScope(
            comp.body,
            childScope,
            global,
            comp.scope ?? components,
            diagnostics,
            depth + 1,
            { ...ctx, frame: child },
            // No label: the instance NAME is already the heading a reader wants, and
            // inventing one ("wing instance") would print the same text for every
            // instance of a component. `describe().instances` says which component.
            // Marked `instance` so a TABLE does not group by it (see `RZone.instance`).
            declareZone(zone, stmt.alias, undefined, true),
          ),
        );
        // Only a frame without a group adds a new summary row. Pay for that
        // row and both repeated names before returning to the enclosing loop.
        if (!ectx.grouped.has(child)) {
          stepSite(stmt.span, ectx.file, ectx.frame);
          chargeSteps(1 + child.prefix.length + child.component.length);
        }
        if (originBad) for (let i = first; i < out.length; i++) out[i]!.poisoned = true;
        break;
      }
      case "for": {
        const it = evalIn(stmt.iter, "arr");
        // Already diagnosed: by the stack budget, or where the error value came from (AF3).
        if (it === BUDGET_SUBSTITUTE || it === POISON) {
          if (it === POISON && ectx.errorValue) ectx.errorValue.skipped = true;
          break;
        }
        if (it.t !== "arr") {
          diag({
            severity: "error",
            message: `"for" expects an array or range but got a ${it.t === "num" ? "number" : it.t}`,
            code: "E_TYPE",
            span: typeSpan(stmt.iter, stmt.span),
          });
          break;
        }
        let turn = 0;
        for (const item of it.v) {
          if (ectx.budget.capped) break;
          stepSite(stmt.span, ectx.file, ectx.frame);
          chargeSteps(1);
          const child = new Scope(scope);
          child.vars.set(stmt.varName, item);
          trace?.bind(child, stmt.varName, item, stmt.iter, stmt, scope, ectx.file, ectx.alias, turn++);
          pushAll(out, expandScope(stmt.body, child, global, components, diagnostics, depth, ectx, zone));
        }
        break;
      }
      case "if": {
        const cv = evalIn(stmt.cond, "bool");
        const cond = asBool(cv, diag, stmt.cond);
        // An error or type mismatch (AF3) leaves the condition unknown.
        if (cv.t !== "bool") {
          if (ectx.errorValue) ectx.errorValue.skipped = true;
          break;
        }
        const branch = cond ? stmt.then : stmt.else;
        if (branch) {
          pushAll(out, expandScope(branch, new Scope(scope), global, components, diagnostics, depth, ectx, zone));
        }
        break;
      }
      case "while": {
        let n = 0;
        while (!ectx.budget.capped) {
          // Each test of the condition starts an iteration (one step, at the loop).
          stepSite(stmt.span, ectx.file, ectx.frame);
          chargeSteps(1);
          const cv = evalIn(stmt.cond, "bool");
          if (cv === POISON && ectx.errorValue) ectx.errorValue.skipped = true;
          if (!asBool(cv, diag, stmt.cond)) break; // POISON reads false
          if (n++ >= MAX_ITERATIONS) {
            diag({
              severity: "error",
              message: `"while" exceeded ${MAX_ITERATIONS} iterations (possible infinite loop)`,
              code: "E_WHILE_LIMIT",
              span: stmt.span,
            });
            break;
          }
          pushAll(out, expandScope(stmt.body, new Scope(scope), global, components, diagnostics, depth, ectx, zone));
          // Recorded on every completed iteration, not just the first — a Set, so it
          // costs nothing beyond the first — because this only needs to answer "did it
          // run >= 1 time", which is exactly what reaching here at all proves.
          ectx.executedWhiles.add(whileSpanKey(stmt, ectx.file));
        }
        break;
      }
      case "set": {
        // Merge into this scope's overrides for the target kind; later elements
        // in this (and nested) scopes pick them up.
        const merged = new Map<string, Value>(scope.sets.get(stmt.target) ?? []);
        for (const o of stmt.over) merged.set(o.key, evalIn(o.value));
        scope.sets.set(stmt.target, merged);
        break;
      }
      case "strip": {
        // Expand the strip into ordinary absolute-placed room entries. Positions
        // are closed-form (each room against the snapped edge of the one before); the resulting rooms flow
        // through room.resolve exactly like hand-authored `room at (x,y) size WxH`.
        const bad = new Set<RoomNode>();
        for (const child of stripRooms(stmt, evalIn, diag, bad, ectx.snap)) {
          if (!spend(stmt)) break;
          out.push({
            node: child,
            env: scope.flatten(),
            id: "",
            defaults: scope.effectiveSet("room", ectx.modules.registry),
            fromStrip: true,
            ...prov,
            ...(bad.has(child) ? { poisoned: true as const } : {}),
          });
          trace?.entry(out[out.length - 1]!, scope);
        }
        break;
      }
      case "zone": {
        // A PURE metadata wrapper: no new scope, no new depth, no expansion of its own.
        // The body is expanded against the *same* Scope, so a `let`/`set` written inside a
        // zone behaves exactly as it would with the braces deleted — that is what makes
        // the byte-identity law (`test/zones.test.ts`) total rather than approximate.
        const opened = declareZone(zone, stmt.id, stmt.label);
        recordZoneFill(opened, stmt, ectx, diagnostics);
        pushAll(out, expandScope(stmt.body, scope, global, components, diagnostics, depth, ectx, opened));
        break;
      }
      case "keep":
        // A declared invariant (ADR 0033): its values are evaluated here, in this scope, and the
        // record is measured once the storey has resolved. It yields no element.
        expandKeep(stmt, ectx.keepPlace, (e) => keepValueOf(e, () => scope.flatten(), diag), diag, ectx.keeps, ectx);
        break;
      case "error":
        // A statement that failed to parse — already reported as a diagnostic at
        // parse time. It carries no geometry, so there is nothing to expand, and a plan left
        // empty by it is that error's (no `W_EMPTY_PLAN`, U.5).
        if (ectx.errorValue && !drawsNothing.has(stmt)) ectx.errorValue.skipped = true;
        break;
      case "level":
        // Storeys are partitioned OUT of the body before a level is resolved (see
        // `levelPlanFor`), so one can only reach here if a caller resolved a multi-storey
        // AST through the single-plan path. Skip it rather than treat it as an element:
        // the levels are drawn by `resolveAll`, and `E_LEVEL_MIX` already covers the
        // shape. Never a silent geometry change.
        break;
      default:
        // An element: snapshot the scope's visible bindings + active set-defaults.
        if (!spend(stmt)) break;
        // Reserve the declaration, unit, owner and group entries, export id, one
        // possible miss and a slot/mark in each of at most three explicit reports
        // (default, validation and taste), for each prefix. The source reason is shared.
        if (stmt.expectation) chargeSteps((1 + (stmt.moreExpectations?.length ?? 0)) * (5 + DIAGNOSTIC_STEPS + 3 * 2));
        out.push({
          node: stmt,
          env: scope.flatten(),
          id: "",
          defaults: scope.effectiveSet(stmt.kind, ectx.modules.registry),
          ...prov,
        });
        trace?.entry(out[out.length - 1]!, scope);
    }
  }
  return out;
}

/**
 * A keep's value (`<mm>`, a level), or `undefined` when evaluating it raised a diagnostic: that
 * report stands, and the keep is dropped rather than measured against the substitute value the
 * evaluator returns (ADR 0033).
 */
export function keepValueOf(e: Expr, env: () => Env, diag: EvalReport): number | undefined {
  let raised = false;
  const report: EvalReport = (d, bodyFile) => {
    raised = true;
    diag(d, bodyFile);
  };
  const x = evalExpr(e, env(), report, 0, "num");
  const v = asNum(x, report, e);
  // The error value (AF3) was diagnosed where it came from, a `let` the keep reads.
  return raised || x === POISON ? undefined : v;
}

/**
 * Stamp a diagnostic with the provenance of the statement that raised it: which FILE its
 * `span` (and every fix edit derived from it) is measured in, and which placed INSTANCE
 * it belongs to.
 *
 * Both are append-only fields, and both are absent for the root plan of the compiled
 * source — so a plan with no `place` and no `import` gets byte-identical diagnostics.
 *
 * The `file` stamp also travels onto `fixes[].file`, which is what stops `arch fix` from
 * splicing an imported component's edit into the importing file (before this existed it
 * did exactly that, corrupting the importer). When the `place` itself is in the compiled
 * source, a related span points at it, so a reader always has one location it can render.
 */
export function stampProvenance(d: Diagnostic, frame: Frame | undefined, file: string | undefined): Diagnostic {
  if (!frame && file === undefined) return d;
  const out: Diagnostic = { ...d };
  if (file !== undefined) {
    out.file = file;
    if (d.fixes) out.fixes = d.fixes.map((f) => ({ ...f, file }));
    // The body's own related spans are measured where its primary span is; the "placed here"
    // span below is not, so each related span names its file (`RelatedSpan.file`).
    if (d.relatedSpans) out.relatedSpans = d.relatedSpans.map((r) => (r.file === undefined ? { ...r, file } : r));
  }
  if (frame) {
    out.instance = frame.prefix;
    out.component = frame.component;
    // A related span is rendered against the COMPILED source, so only offer one when the
    // `place` statement actually lives there.
    if (frame.span && frame.file === undefined) {
      out.relatedSpans = [
        ...(out.relatedSpans ?? []),
        { span: frame.span, message: `in instance "${frame.prefix}" placed here` },
      ];
    }
  }
  return out;
}

/**
 * Validate one `place` statement and build the frame its body expands in, or return
 * `null` (after a catalogued diagnostic) when it cannot be placed.
 *
 * The origin is evaluated in the CALLER's scope and grid-snapped exactly like any other
 * coordinate, then composed with the caller's own frame — which is what makes a `place`
 * inside a placed component body work (the frames simply multiply).
 */
function placeFrame(
  stmt: PlaceNode,
  evalIn: (e: Expr) => Value,
  diag: (d: Diagnostic) => void,
  components: Map<string, ComponentDef>,
  ectx: ExpandCtx,
  depth: number,
): Frame | null {
  const comp = componentOf(stmt.name, components, ectx);
  if (!comp) {
    diag(unknownComponent(stmt, components, ectx));
    return null;
  }
  if (depth >= MAX_DEPTH) {
    diag({
      severity: "error",
      message: `Component recursion too deep (limit ${MAX_DEPTH}) placing "${stmt.name}"`,
      code: "E_RECURSION",
      span: stmt.span,
    });
    return null;
  }
  if (stmt.args.length !== comp.params.length) {
    diag({
      severity: "error",
      message: `Component "${stmt.name}" expects ${comp.params.length} argument(s) but got ${stmt.args.length}`,
      code: "E_ARGCOUNT",
      span: stmt.span,
    });
  }
  const path = ectx.frame?.prefix ? `${ectx.frame.prefix}.${stmt.alias}` : stmt.alias;
  if (ectx.placements.has(path)) {
    diag({
      severity: "error",
      message: `Instance name "${path}" is already used — every \`place … as <name>\` must be unique (it is the id namespace)`,
      code: "E_DUP_INSTANCE",
      span: stmt.aliasSpan ?? stmt.span,
    });
    return null;
  }
  const num = (e: Expr): number => ectx.snap(asNum(evalIn(e), diag, e));
  const local = makeFrame({
    origin: { x: num(stmt.at.x), y: num(stmt.at.y) },
    ...(stmt.rotate !== undefined ? { rotate: stmt.rotate } : {}),
    ...(stmt.mirror ? { mirror: stmt.mirror } : {}),
    prefix: path,
    component: stmt.name,
    ...(stmt.span ? { span: stmt.span } : {}),
    ...(ectx.file !== undefined ? { file: ectx.file } : {}),
  });
  const frame = ectx.frame ? { ...composeFrame(ectx.frame, local), parent: ectx.frame, local } : local;
  ectx.placements.set(path, frame);
  return frame;
}

/** The relational direction a strip's fill direction is: each room stands that side of the one before. */
const STRIP_REL = { right: "right-of", left: "left-of", down: "below", up: "above" } as const;

/**
 * Lower a `strip` block to a list of absolute-placed {@link RoomNode}s. The first room stands at
 * the strip's grid-snapped origin and each later one against the SNAPPED far edge of the room
 * before it, `gap` away, by the arithmetic of a relational room ({@link relativeAt}, RM9.562): a
 * strip is exactly its rooms written `right-of`/`left-of`/`below`/`above` one another, whatever the
 * grid does to their sizes. The cross axis is the strip origin, and the cross dimension is the
 * strip's shared `height`/`width` (overridable per room). Deterministic pure arithmetic: the
 * emitted rooms are byte-identical to hand-authored `room at (x,y) size WxH`.
 */
function stripRooms(
  strip: StripNode,
  evalIn: (e: Expr, want: "num") => Value,
  diag: (d: Diagnostic) => void,
  /** Receives each room whose position or size read the error value (`POISON`, AF3). */
  bad: Set<RoomNode>,
  /** The plan's grid snap, the one a room's `at` and `size` meet at resolve. */
  snap: (v: number) => number,
): RoomNode[] {
  let hit = false;
  const num = (e: Expr): number => {
    const v = evalIn(e, "num");
    if (v === POISON) hit = true;
    return asNum(v, diag, e);
  };
  const numE = (v: number): Expr => ({ t: "num", value: v });
  const originX = num(strip.at.x);
  const originY = num(strip.at.y);
  /** The error value reaches every room's position from here on (the origin, a `gap`, an extent). */
  let carried = hit;
  hit = false;
  const gap = num(strip.gap);
  const gapBad = hit;
  hit = false;
  const horiz = strip.dir === "right" || strip.dir === "left";
  const stripCross = strip.cross !== undefined ? num(strip.cross) : undefined;
  const crossBad = hit;
  const rooms: RoomNode[] = [];
  const dir = STRIP_REL[strip.dir];
  // What the next room stands against: the room before it, as resolve will snap it. The first
  // stands against the origin itself (no extent, no gap), so `left`/`up` end ON the origin.
  let ref: PlacedRect = { at: { x: snap(originX), y: snap(originY) }, size: { w: 0, h: 0 } };
  let first = true;
  for (const child of strip.rooms) {
    hit = false;
    const mainExt = num(child.main);
    const mainBad = hit;
    hit = child.cross === undefined && crossBad;
    const crossExt = child.cross !== undefined ? num(child.cross) : stripCross;
    if (crossExt === undefined) {
      diag({
        severity: "error",
        message: `Room "${child.id || "(unnamed)"}" in a strip needs a cross-axis size — give the strip a \`${horiz ? "height" : "width"}\`, or the room its own \`size <main>x<cross>\``,
        code: "E_STRIP_SIZE",
        span: child.span,
      });
      continue;
    }
    const w = horiz ? mainExt : crossExt;
    const h = horiz ? crossExt : mainExt;
    const size = { w: snap(w), h: snap(h) };
    const at = relativeAt(dir, ref, size, first ? 0 : gap);
    const atx = snap(at.x);
    const aty = snap(at.y);
    ref = { at: { x: atx, y: aty }, size };
    first = false;
    rooms.push({
      kind: "room",
      id: child.id,
      at: { x: numE(atx), y: numE(aty) },
      size: { w: numE(w), h: numE(h) },
      ...(child.label !== undefined ? { label: child.label } : {}),
      ...(child.uses ? { uses: child.uses } : {}),
      ...(child.floor ? { floor: child.floor } : {}),
      ...(child.floorOffset !== undefined
        ? { floorOffset: child.floorOffset, floorOffsetSpan: child.floorOffsetSpan }
        : {}),
      line: child.line,
      span: child.span,
    });
    // The child's `id=` name, for a diagnostic about the id and for go to definition (RM9.53).
    const named = idSpanOf(child);
    if (named) recordIdSpan(rooms[rooms.length - 1]!, named);
    if (carried || mainBad || hit) bad.add(rooms[rooms.length - 1]!);
    carried ||= mainBad || gapBad;
  }
  return rooms;
}
