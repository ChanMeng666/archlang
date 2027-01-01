/**
 * Module linking — the `import` system.
 *
 * Between parse and resolve, `link()` walks a plan's `import` statements,
 * resolves each spec to a module path, reads it through the {@link World},
 * parses it, and merges the requested **components** into the importing plan.
 * This is the compiler's only file-reading phase; parse and resolve stay pure.
 *
 * Spec shapes (borrowed from Typst): a relative `.arch` path (`"lib/x.arch"`,
 * `"./x.arch"`) resolved against the importer's directory, or a namespaced
 * package `@local/name:major.minor.patch`. Named items may be renamed with
 * `as`; `*` brings in every component. Cyclic imports yield a diagnostic rather
 * than looping; a plan with no imports is a strict no-op (same PlanNode back).
 */

import type { ComponentDef, ImportNode, PlanNode, Statement } from "./ast.js";
import { LEVEL_SHARED_KINDS } from "./ast.js";
import type { Diagnostic, FixEdit } from "./diagnostics.js";
import type { Registry } from "./registry.js";
import type { World } from "./world.js";
import { offsetToLineCol } from "./diagnostics.js";
import { plainDigits } from "./num-format.js";
import { literalOf } from "./expr.js";
import { parse } from "./parser.js";
import { pluginStatements } from "./while-deprecation.js";
import { setReads } from "./registry.js";
import { pushAll } from "./many.js";

/** Directory portion of a forward-slash path ("" for a bare filename). */
function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

/** Join + normalize a base dir with a relative spec into a canonical path (pure; no node:path). */
function joinPath(base: string, rel: string): string {
  const out: string[] = [];
  for (const seg of (base ? base.split("/") : []).concat(rel.split("/"))) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length && out[out.length - 1] !== "..") out.pop();
      else out.push(seg);
    } else out.push(seg);
  }
  return out.join("/");
}

/** A namespaced package spec: `@namespace/name:major.minor.patch`. */
const PKG_SPEC = /^@([a-z0-9_-]+)\/([a-z0-9_./-]+):(\d+\.\d+\.\d+)$/i;

/** Resolve an import spec to a canonical module path, or an error message. */
function resolveSpec(spec: string, baseDir: string): { path: string } | { error: string } {
  if (spec.startsWith("@")) {
    const m = PKG_SPEC.exec(spec);
    if (!m) return { error: `Malformed package spec "${spec}" (expected @namespace/name:major.minor.patch)` };
    const [, ns, name, ver] = m;
    if (ns !== "local")
      return { error: `Unknown package namespace "@${ns}" in "${spec}" (only "@local" is supported)` };
    return { path: `@local/${name}/${ver}/index.arch` };
  }
  return { path: joinPath(baseDir, spec) };
}

type CompMap = Map<string, ComponentDef>;

/**
 * The statements that bind a module's plan-level names, keyed by each component the module
 * DECLARES (see {@link moduleBindings}). A side table rather than a field, so a linked
 * `ComponentDef` keeps exactly the keys it had; it is filled once per link, from the parsed
 * module, and read by the resolver.
 */
const bindingsByDef = new WeakMap<ComponentDef, ModuleBindings>();

/** See {@link moduleBindings}. One object per module, shared by the components it declares. */
export interface ModuleBindings {
  /** The statements that bind a name or a default, in source order; empty when none does. */
  body: Statement[];
  /** What must run before a component of the module expands: nothing without a plan-level `set`
   *  that does something, its `set`s alone when they write literals, else the whole `body`. */
  sets: Statement[];
  /** The components a body written in the module calls, by the name it calls them. */
  comps: Map<string, ComponentDef>;
}

/**
 * The plan-level binding statements of the module `def` was declared in, when it came in
 * through an `import` and that module binds anything: its top-level `let`s and
 * reassignments, its `set` rules, the control flow that can reach a binding, and those inside a
 * top-level `zone` (a zone is not a scope). Its body falls back to the names they bind, evaluated in the
 * module's own scope (`ir.ts` `moduleFallback`), and starts from the
 * module's `set` defaults (`enterComponent`) — "the plan" an imported component was
 * written against is its own module. Undefined for a component declared in the compiled
 * source and for the synthetic whole-file component, whose body runs those statements itself.
 */
export function moduleBindings(def: ComponentDef): ModuleBindings | undefined {
  return bindingsByDef.get(def);
}

/** Where a body's calls are looked up: its own file's components, then those of the body that called it. */
export interface Calls {
  comps: ReadonlyMap<string, ComponentDef>;
  up?: Calls;
  /** {@link calledIn} already made for a component called from here, by the components of its file. */
  made?: Map<ReadonlyMap<string, ComponentDef>, Calls>;
  /** What {@link calledIn} answered here, by name: a lookup walks every file on the way to the plan. */
  found?: Map<string, { def: ComponentDef; calls: Calls } | undefined>;
}

/** The nearest of `at` and those above it whose components have `name`. */
export function nearest<T extends { comps: Calls["comps"]; up?: T }>(name: string, at: T | undefined): T | undefined {
  while (at && !at.comps.has(name)) at = at.up;
  return at;
}

const wholeFiles = new WeakMap<ReadonlyMap<string, ComponentDef>, Calls>();

/**
 * The component a call of `name` runs and where the calls of ITS body are looked up, as `expandScope`
 * (`src/ir/expand.ts`) finds them. A component of an imported file looks in that file first, then where it
 * was called from; one of the compiled source looks where it was found; a whole file looks nowhere else.
 */
export function calledIn(name: string, from: Calls): { def: ComponentDef; calls: Calls } | undefined {
  from.found ??= new Map();
  if (!from.found.has(name)) from.found.set(name, lookUp(name, from));
  return from.found.get(name);
}

function lookUp(name: string, from: Calls): { def: ComponentDef; calls: Calls } | undefined {
  const at = nearest(name, from);
  if (!at) return undefined;
  const def = at.comps.get(name)!;
  const own = def.scope ?? bindingsByDef.get(def)?.comps;
  if (!own || own === at.comps) return { def, calls: at };
  // One object for one answer, so that a reader can tell a body it has read from there.
  at.made ??= new Map();
  const made = def.scope ? wholeFiles : at.made;
  const calls = made.get(own) ?? { comps: own, up: def.scope ? undefined : at };
  made.set(own, calls);
  return { def, calls };
}

/**
 * {@link moduleBindings} of one module body — the body the whole-file component is built
 * from, less every statement that draws or places: what is left is what binds a plan-level
 * name or a plan-level default, in source order. A `set` inside a `for`, `while` or `if`
 * ends with its block, as in the module itself; a key no element reads is left out, so its value
 * is never evaluated. A `level` block is dropped as it is for
 * the whole-file component (its `let`s are the storey's, not the plan's).
 */
function bindingsOf(body: Statement[], registry: Registry): Statement[] {
  const out: Statement[] = [];
  for (const s of body) {
    let copy: Statement;
    switch (s.kind) {
      case "let":
      case "assign":
        out.push(s);
        continue;
      case "set": {
        const over = s.over.filter((o) => setReads(registry, s.target, o.key));
        if (!over.length) continue;
        copy = { ...s, over };
        break;
      }
      case "zone":
        pushAll(out, bindingsOf(s.body, registry));
        continue;
      case "for":
      case "while": {
        const inner = bindingsOf(s.body, registry);
        if (!inner.length) continue;
        copy = { ...s, body: inner };
        break;
      }
      case "if": {
        const then = bindingsOf(s.then, registry);
        const els = s.else && bindingsOf(s.else, registry);
        if (!then.length && !els?.length) continue;
        copy = { ...s, then, ...(els && { else: els }) };
        break;
      }
      default:
        continue;
    }
    if (pluginStatements.has(s)) pluginStatements.add(copy);
    out.push(copy);
  }
  return out;
}

/** Does a module's top-level statement join its whole-file component? Not a `level`, and not a
 *  plan-level-only element (`ElementDef.planLevelOnly`, the `section` mark). */
const inWholeFile =
  (registry: Registry) =>
  (s: Statement): boolean =>
    s.kind !== "level" && registry.byKind.get(s.kind)?.planLevelOnly === undefined;

/** Potential drawing, independent of whether a branch runs. A call may draw through a helper. */
function canDraw(s: Statement): boolean {
  switch (s.kind) {
    case "error":
      // A statement the parser could not read might have drawn something.
      return true;
    case "zone":
    case "for":
    case "while":
      return s.body.some(canDraw);
    case "if":
      return s.then.some(canDraw) || (s.else?.some(canDraw) ?? false);
    case "strip":
      return s.rooms.length > 0;
    default:
      // The non-drawing statements allowed beside levels (including bindings and keeps).
      return !LEVEL_SHARED_KINDS.includes(s.kind);
  }
}

/** A module's top-level statements its whole-file component leaves out and no other rule says so: the
 *  plan-level-only elements, each as its author names it (`section A`). */
function planLevelMarks(body: readonly Statement[], registry: Registry): string[] {
  return body.flatMap((s) => {
    const def = registry.byKind.get(s.kind);
    if (def?.planLevelOnly === undefined) return [];
    const { name } = s as { name?: string };
    return [name === undefined ? def.keyword : `${def.keyword} ${name}`];
  });
}

/**
 * `W_IMPORT_SECTION`: the marks each module the compiled plan imports whole (`import … as`) writes at
 * its plan level and the plan does not write itself. A mark the plan writes under the same name is
 * taken as the module's, copied: a module that draws alone keeps its own. Only the plan's own imports
 * are read, and only those that bound (`whole`); a module that imports another whole is told so when it is compiled itself, as the
 * module's other warnings are. One scan of each module's top level, however many times it is imported.
 */
function reportMarksLeftOut(
  plan: PlanNode,
  whole: readonly ImportNode[],
  registry: Registry,
  modules: ReadonlyMap<string, Module | null>,
  diagnostics: Diagnostic[],
): void {
  let own: Set<string> | undefined;
  const lostOf = new Map<Module, string[]>();
  for (const imp of whole) {
    const r = resolveSpec(imp.spec, "");
    const mod = "path" in r ? modules.get(r.path) : undefined;
    if (!mod) continue;
    let lost = lostOf.get(mod);
    if (!lost) {
      own ??= new Set(planLevelMarks(plan.body, registry));
      lost = planLevelMarks(mod.body, registry).filter((m) => !own!.has(m));
      lostOf.set(mod, lost);
    }
    if (lost.length === 0) continue;
    const more = lost.length > 1 ? ` and ${plainDigits(lost.length - 1)} more` : "";
    diagnostics.push({
      severity: "warning",
      code: "W_IMPORT_SECTION",
      message: `\`import … as ${imp.wholeAs}\` leaves out \`${lost[0]!}\`${more} of module "${(r as { path: string }).path}": it marks the whole building, so the plan that is compiled writes it`,
      span: imp.span,
      hints: [`write \`${lost[0]!}\` in this plan, at this plan's coordinates`],
    });
  }
}

/** Source trivia belongs to the file that provided the statement. Keep the
 * linker's existing index beside the linked plan, off the memoised parse tree. */
export const modulesOf = new WeakMap<PlanNode, ReadonlyMap<string, Module | null>>();

/** Look up an overlapping lexer comment. A quoted # is ordinary text. */
export function coversComment(comments: NonNullable<PlanNode["comments"]>, { span: { start, end } }: FixEdit): boolean {
  if (start === end) return false;
  let lo = 0;
  let hi = comments.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (comments[mid]!.span.end <= start) lo = mid + 1;
    else hi = mid;
  }
  return lo < comments.length && comments[lo]!.span.start < end;
}

/** One loaded module: the components it exports, plus the whole-file body it *is*. */
interface Module {
  /** The source actually parsed, for legacy diagnostic positions without another World read. */
  src: string;
  comments?: PlanNode["comments"];
  comps: CompMap;
  /** The module's own top-level statements — the body of its implicit whole-file component. */
  body: Statement[];
  /** Checked once per linked module, however many whole-file aliases it has. */
  drawable?: boolean;
  /** How many imperial literals the module's source holds ({@link PlanNode.imperial}). */
  imperial?: number;
}

/**
 * Build the implicit zero-parameter component a `import "<path>" as <name>` names: the
 * module's own top-level DRAWABLE statements, in source order.
 *
 * Two deliberate rules, both because ONE drawing is issued on ONE sheet at ONE scale:
 *
 *  - the module's plan-level **settings** (`PLAN_SETTING_KEYWORDS`, `src/ast.ts`) are IGNORED — they are not body statements, so
 *    they simply never reach here; the root plan's settings govern;
 *  - a module's `level` blocks are DROPPED (a storey is a page, and a component is a
 *    piece of one page, so a multi-storey file cannot be a component), and so are its
 *    plan-level-only elements (`ElementDef.planLevelOnly`, the `section` mark, RM6.1): a mark cuts the whole building and is the root plan's, as the
 *    settings are, and in a component it would be drawn once per copy. Everything else —
 *    elements, `let`/`set`, control flow, `strip`, nested `place` — comes through.
 *
 * `scope` is the module's OWN component map, so a file that calls its private helpers
 * still expands when the importer knows only the file's name.
 */
function wholeFileComponent(
  name: string,
  path: string,
  body: Statement[],
  comps: CompMap,
  registry: Registry,
): ComponentDef {
  return {
    name,
    params: [],
    body: body.filter(inWholeFile(registry)),
    line: 1,
    file: path,
    scope: comps,
    wholeFile: true,
  };
}

type ImportSite = [target: CompMap, imp: ImportNode, importer: string];

/**
 * Load a module's component set (its own components plus those it imports),
 * memoized per canonical path. Returns `null` (and emits a diagnostic at the
 * import site) on a missing module or a cycle.
 */
function* loadModule(
  path: string,
  world: World,
  registry: Registry,
  diagnostics: Diagnostic[],
  diag: (code: string, message: string) => void,
  stack: Set<string>,
  cache: Map<string, Module | null>,
  parseModule: typeof parse,
): Generator<ImportSite, Module | null> {
  const cached = cache.get(path);
  if (cached !== undefined) return cached;
  if (stack.has(path) || world.isEntry?.(path)) {
    diag("E_IMPORT_CYCLE", `Cyclic import of module "${path}"`);
    return null;
  }
  const src = world.read(path);
  if (src == null) {
    // A World that REFUSED the module (outside its root, not `.arch`, too large) says so with
    // its own catalogued code; every other miss is "not found".
    const refused = world.refusal?.(path);
    if (refused) diag(refused.code, refused.message);
    else diag("E_IMPORT_NOT_FOUND", `Cannot resolve imported module "${path}"`);
    cache.set(path, null);
    return null;
  }
  stack.add(path);
  const { plan, diagnostics: pdiags } = parseModule(src, registry);
  // Module spans don't map onto the importing source, so surface parse *errors* at the
  // import site as the module's own code and `<path>:<line>:<col>`. Never the module's
  // message: a parse message quotes the offending token, and a file the import reached is
  // not necessarily one the importer may read, so the token was an oracle on its content.
  // (Most warnings are dropped — see below for the language deprecations.)
  for (const d of pdiags) {
    if (d.severity === "error") {
      const at = d.span ? offsetToLineCol(src, d.span.start) : undefined;
      const where = at ? `${path}:${plainDigits(at.line)}:${plainDigits(at.col)}` : path;
      const code = d.code ?? "E_PARSE";
      diag("E_IMPORT_PARSE", `In module "${path}": ${code} at ${where} (run \`archlang explain ${code}\`)`);
    } else if (
      d.code === "W_WHILE_DEPRECATED" ||
      d.code === "W_REASSIGN_DEPRECATED" ||
      d.code === "W_BOOLEAN_NAME_DEPRECATED"
    ) {
      // W7: forwarded (unlike every other module warning) because the deprecation is
      // about the LANGUAGE FORM, not this plan's own content — an importer should still
      // learn a library it pulled in uses a construct scheduled for removal. Tagged with
      // the module's own `file` (its span is already measured in THAT source, unchanged)
      // and never carries a `fixes` array to begin with (parse-time never attaches one;
      // `applyFixes` refuses a suggestion with `file` besides). No other module warning
      // is forwarded: that would move `compile().diagnostics` for every plan that merely
      // imports a library, which is exactly the byte-identity law this deprecation must
      // not break.
      diagnostics.push({ ...d, file: path });
    }
  }
  // Tag every component DECLARED here with its file. Its body's spans are offsets into
  // THIS source, not the importer's, and that provenance is what stops a diagnostic (and
  // its machine-applicable fix) from being applied to the wrong file — see
  // `Diagnostic.file` and `applyFixes`.
  const comps: CompMap = new Map();
  const body = plan ? bindingsOf(plan.body, registry) : [];
  const sets = body.filter((s) => s.kind === "set");
  const bindings: ModuleBindings = {
    body: sets.length > 0 || body.some((s) => s.kind === "let") ? body : [],
    sets: sets.some((s) => s.over.some((o) => literalOf(o.value) === undefined)) ? body : sets,
    comps,
  };
  for (const [k, def] of plan?.components ?? []) {
    const linked: ComponentDef = { ...def, file: path };
    bindingsByDef.set(linked, bindings);
    comps.set(k, linked);
  }
  for (const imp of plan?.imports ?? []) yield [comps, imp, path];
  stack.delete(path);
  const mod: Module = {
    src,
    comments: plan?.comments,
    comps,
    body: plan?.body ?? [],
    imperial: plan?.imperial,
  };
  cache.set(path, mod);
  return mod;
}

/** Resolve one import statement and merge its components into `target`. True when it bound a whole
 *  file (`import … as`). */
function* mergeImport(
  target: CompMap,
  imp: ImportNode,
  importer: string | undefined,
  world: World,
  registry: Registry,
  diagnostics: Diagnostic[],
  stack: Set<string>,
  cache: Map<string, Module | null>,
  parseModule: typeof parse,
): Generator<ImportSite, boolean> {
  // These offsets identify the statement in its importer, even if the target cannot be read.
  const site = { span: imp.span, ...(importer !== undefined ? { file: importer } : {}) };
  const diag = (code: string, message: string) => {
    diagnostics.push({ severity: "error", code, message, ...site });
    return false;
  };
  const conflict = (name: string) =>
    diag("E_IMPORT_CONFLICT", `Imported name "${name}" conflicts with an existing component`);
  const r = resolveSpec(imp.spec, importer === undefined ? "" : dirOf(importer));
  if ("error" in r) return diag("E_IMPORT_BAD_SPEC", r.error);
  const mod = yield* loadModule(r.path, world, registry, diagnostics, diag, stack, cache, parseModule);
  if (!mod) return false;

  // `import "<path>" as <name>` — the whole file becomes one component (see
  // `wholeFileComponent`). A name clash is the same conflict error as a named import.
  if (imp.wholeAs !== undefined) {
    if (target.has(imp.wholeAs)) return conflict(imp.wholeAs);
    const component = wholeFileComponent(imp.wholeAs, r.path, mod.body, mod.comps, registry);
    mod.drawable ??= component.body.some(canDraw);
    if (!mod.drawable) {
      diagnostics.push({
        severity: "warning",
        code: "W_IMPORT_EMPTY_FILE",
        message: `Module "${r.path}" has no drawable top-level statements, so \`import … as ${imp.wholeAs}\` binds an empty component`,
        ...site,
        hints: [`draw in the module's plan body, or import a named \`component\` with \`import "…": <name>\``],
      });
    }
    target.set(imp.wholeAs, component);
    return true;
  }

  const bind = (name: string, as: string): void => {
    const def = mod.comps.get(name);
    if (!def) diag("E_IMPORT_NOT_EXPORTED", `Module "${r.path}" has no exported component "${name}"`);
    else if (target.has(as)) conflict(as);
    else target.set(as, def);
  };

  if (imp.star) {
    for (const name of mod.comps.keys()) bind(name, name);
  } else {
    for (const it of imp.items) bind(it.name, it.alias ?? it.name);
  }
  return false;
}

/**
 * Resolve a plan's imports, returning a plan whose `components` map is augmented
 * with the imported ones. A no-import plan is returned **unchanged** (same
 * reference), guaranteeing byte-identical output for every import-free source.
 */
export function link(
  plan: PlanNode,
  world: World,
  registry: Registry,
  parseModule = parse,
): { plan: PlanNode; diagnostics: Diagnostic[]; modules?: ReadonlyMap<string, Module | null> } {
  const diagnostics: Diagnostic[] = [];
  if (plan.imports.length === 0) return { plan, diagnostics };

  // Clone the components map so the (possibly stage-cached) parsed AST is never mutated.
  const merged: CompMap = new Map(plan.components);
  const stack = new Set<string>();
  if (world.entry !== undefined) stack.add(world.entry);
  const cache = new Map<string, Module | null>();
  // Suspend one importer at a time. Finish its child (including the
  // cache insertion and name bindings) before reading the next sibling.
  const whole = plan.imports.filter((imp) => {
    const frame = (target: CompMap, item: ImportNode, from?: string) =>
      mergeImport(target, item, from, world, registry, diagnostics, stack, cache, parseModule);
    const frames = [frame(merged, imp)];
    for (;;) {
      const next = frames[frames.length - 1]!.next();
      if (!next.done) {
        const [target, item, from] = next.value;
        frames.push(frame(target, item, from));
      } else {
        frames.pop();
        if (!frames.length) return next.value;
      }
    }
  });
  reportMarksLeftOut(plan, whole, registry, cache, diagnostics);

  // The imperial literals of every module loaded count with the plan's own (UF.13).
  let imperial = plan.imperial ?? 0;
  for (const m of cache.values()) imperial += m?.imperial ?? 0;
  const linked = { ...plan, components: merged, ...(imperial ? { imperial } : {}) };
  modulesOf.set(linked, cache);
  return { plan: linked, diagnostics, modules: cache };
}
