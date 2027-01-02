/**
 * What the library says of a plan whose plugin hands back a statement nothing can read (RM9.862).
 *
 * The parser refuses what is no statement at all. A built-in statement without its fields (a `let`
 * with no value) or of a kind nobody registered is found here, by the check the editor and the
 * dependency facts use (`statementReads`, `src/cursor-reads.ts`), and only once the plan could not
 * be resolved: such a statement in a branch never taken did no harm and still does none, and a
 * plan that resolves is read exactly once, with the plugins as they were given.
 *
 * The list itself is read first and once ({@link checkedOptions}, RM9.1004), and what is no element definition is
 * reported where the plan comes to need it ({@link withPluginInput}). The other options of `compile()` are read by
 * {@link readCompileOptions} (RM9.1068).
 *
 * Apart from the parser because the playground's compiler chunk takes no plugins and carries none of
 * this. It comes in where `PLUGIN_CHECKS` does (`src/plugin-shape-check.ts`).
 */
import { an } from "./article.js";
import type { AstElement, KeepNode, KeepRef, OpeningAttach, Statement } from "./ast.js";
import { hasStatementRow, statementReads } from "./cursor-reads.js";
import { type Diagnostic, ParseError } from "./diagnostics.js";
import { echoName } from "./element-name.js";
import { closest, StepLimitSignal } from "./expr.js";
import { BUILTIN_REGISTRY, type ElementDef, pluginDefOf } from "./registry.js";
import { ELEMENT_METHODS, OPTIONAL_METHODS, undrawable } from "./plugin-shape-check.js";
import type { CompileOptions } from "./types.js";
import { pluginStatements } from "./while-deprecation.js";

const MESSAGE = "Invalid plugin statement";

/** A statement no definition begins: read as a call (`post (0,0)`), or refused by the parser. */
const isUnknownWord = (d: Diagnostic): boolean =>
  d.code === "E_UNKNOWN_COMPONENT" || d.message.startsWith("Unknown statement ");

/** At most this many entries are reported, and that many which cannot even be listed end the reading. */
const MAX_REFUSED = 10;
/** No more entries than this are read: a proxy can claim any length. */
const MAX_ENTRIES = 100_000;
/** How far up a chain of prototypes a member is looked for: a proxy can make the chain endless. */
const MAX_PROTOTYPES = 64;

/** The other functions a definition may have, which the core calls wherever one is given. */
const HOOKS = [
  "contextual",
  "settle",
  "yieldsWalls",
  "yieldsElements",
  "rewall",
  "authoredChildIds",
  "expansionCharge",
  "auditGroup",
  "wallsToCome",
  "nameOf",
  "cadPart",
  "annotationFootprint",
] as const;

/** The overlays `compile()` draws. */
const OVERLAYS = ["circulation", "headroom", "woflv"] as const satisfies CompileOptions["overlays"];

const HINT = `Write each entry as \`{ kind, keyword, ${ELEMENT_METHODS.join(", ")} }\`: two strings, then functions. \`registerElement(def)\` checks one.`;
const SPREAD = "Spread the inner array: `plugins: [...defs]`.";

/** One entry of `plugins`, as it was read. */
interface PluginEntry {
  /** What the registry is built from: the entry itself, or its copy ({@link withMembers}). */
  def: ElementDef;
  /** What is wrong with it, for its report; undefined when nothing is. */
  fault?: { message: string; hint: string };
  /** No registry can be built with it: it is refused whatever the source says. */
  fatal?: true;
  /** It has no keyword, so no statement is its own: the fault of a plan with a word nobody defines. */
  nameless?: true;
  /** It has no `kind`: its statements find no definition but a built-in's. */
  kindless?: true;
}

interface CheckedList {
  defs: ElementDef[];
  entries: PluginEntry[];
  /** What is wrong with the option as a whole. */
  option?: { message: string; hint: string };
  /** The option is no list, and nothing but `compile()` ever minded: like a nameless entry, its report waits for a
   *  word nobody defines. */
  ignorable?: boolean;
  /** The reading stopped before the end. */
  cut?: boolean;
}

/** The lists {@link checkedOptions} made, so that no function it hands one to reads the entries again. */
const checkedLists = new WeakMap<object, CheckedList>();

/** Thrown where a part a definition lacks is called (the call threw before, too). */
class PluginFault extends TypeError {
  constructor(readonly entry: PluginEntry) {
    super(entry.fault!.message);
  }
}

const reportOf = ({ message, hint }: { message: string; hint: string }): Diagnostic => ({
  severity: "error",
  code: "E_PLUGIN_SHAPE",
  message,
  span: { start: 0, end: 0 },
  hints: [hint],
});

/** The report of a missing part that was called, or undefined: `e` is something else. */
export const pluginFaultOf = (e: unknown): Diagnostic | undefined =>
  e instanceof PluginFault ? reportOf(e.entry.fault!) : undefined;

/**
 * `opts` with its `plugins` read once and checked; `opts` itself when it has none. Every function that takes
 * `plugins` and reads them more than once starts here. `strict`: what is no list is an error whatever the plan says.
 */
export function checkedOptions<O extends { plugins?: ElementDef[] | undefined }>(opts: O, strict = false): O {
  const list = pluginList(opts.plugins);
  if (list && strict) list.ignorable = false;
  if (!list || list.defs === opts.plugins) return opts;
  // `for…in`, not a spread: an option may be inherited.
  const copy = {} as O;
  for (const k in opts) if (k !== "plugins") copy[k] = opts[k];
  copy.plugins = list.defs;
  return copy;
}

/** What each option of `compile()` holds, in words, and whether a value is one. `plugins` has its own reading above. */
const COMPILE_OPTIONS: { [K in Exclude<keyof CompileOptions, "plugins">]-?: OptionRule } = {
  width: { wants: "a number", ok: (v) => typeof v === "number" },
  noCache: flag(),
  annotate: flag(),
  overlays: {
    wants: `an array of ${OVERLAYS.map((o) => `"${o}"`).join(", ")}`,
    among: OVERLAYS,
    ok: (v) => Array.isArray(v) && v.every((o) => (OVERLAYS as readonly unknown[]).includes(o)),
  },
  drawingOnly: flag(),
  plainFurniture: flag(),
  onError: { wants: '"svg"', ok: (v) => v === "svg" },
  accessible: { wants: "`true`, `false` or an object", ok: (v) => typeof v === "boolean" || isObject(v) },
  view: { wants: '"iso" or "axon"', ok: (v) => v === "iso" || v === "axon" },
  theme: {
    wants: "an object of theme colours and sizes",
    ok: isObject,
    hint: "For a built-in theme, import `THEMES` and pass `theme: THEMES.blueprint`, or write `theme blueprint` in the plan.",
    drop: true,
  },
  backend: { wants: "a geometry backend object", ok: isObject, drop: true },
  hatches: { wants: "an array of hatch definitions", ok: Array.isArray, drop: true },
  themes: { wants: "an array of theme definitions", ok: Array.isArray, drop: true },
  world: { wants: "a `World` object", ok: isObject, drop: true },
};

interface OptionRule {
  wants: string;
  ok(v: unknown): boolean;
  hint?: string;
  /** What a list may hold. */
  among?: readonly unknown[];
  /** A wrong value is left out: it could only be passed over, or break the compile. */
  drop?: true;
}

function flag(): OptionRule {
  return { wants: "`true` or `false`", ok: (v) => typeof v === "boolean" };
}

function isObject(v: unknown): boolean {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * The options of `compile()` it cannot use: a name it does not know, or a value of the wrong kind (RM9.1068). Each is
 * a warning at offset 0, as a wrong `plugins` is an error there, and the plan is still drawn. `compile()` used to
 * pass over most of them in silence. At most {@link MAX_REFUSED} are reported, and no more names are read.
 */
export function readCompileOptions(given: CompileOptions): { opts: CompileOptions; wrong: Diagnostic[] } {
  const wrong: Diagnostic[] = [];
  const warn = (message: string, hint?: string) =>
    wrong.push({
      severity: "warning",
      code: "W_COMPILE_OPTION",
      message,
      span: { start: 0, end: 0 },
      ...(hint ? { hints: [hint] } : {}),
    });
  if (!isObject(given)) {
    warn(
      `The options of \`compile()\` must be an object, not ${sortOf(given)}.`,
      "Write `compile(source, { width: 900 })`.",
    );
    return { opts: {}, wrong };
  }
  const dropped = new Set<string>();
  for (const name in given) {
    if (name === "plugins") continue; // Read once, by `checkedOptions`.
    const rule = Object.hasOwn(COMPILE_OPTIONS, name)
      ? COMPILE_OPTIONS[name as keyof typeof COMPILE_OPTIONS]
      : undefined;
    if (!rule) {
      // By its name alone: reading the value of an option nobody reads could throw.
      const near = closest(name, [...Object.keys(COMPILE_OPTIONS), "plugins"]);
      warn(`\`compile()\` has no option \`${echoName(name, 80)}\`.`, near ? `Did you mean \`${near}\`?` : undefined);
    } else {
      const value = given[name as keyof CompileOptions] as unknown;
      if (nil(value) || rule.ok(value)) continue;
      // A list is named by its first wrong entry.
      const { among } = rule;
      const list = among && Array.isArray(value);
      const what = list ? `one with ${shown(value.find((entry) => !among.includes(entry)))}` : shown(value);
      warn(`The option \`${name}\` must be ${rule.wants}, not ${what}.`, rule.hint);
      if (rule.drop) dropped.add(name);
    }
    if (wrong.length === MAX_REFUSED) break;
  }
  if (!dropped.size) return { opts: given, wrong };
  const opts: Record<string, unknown> = {};
  // `for…in`, not a spread: an option may be inherited.
  for (const name in given) if (!dropped.has(name)) opts[name] = given[name as keyof CompileOptions];
  return { opts, wrong };
}

/** A wrong value as a message names it: a short text itself, else its sort. */
const shown = (v: unknown): string => {
  if (typeof v === "string") return JSON.stringify(echoName(v, 40));
  return sortOf(v);
};

/** May a result made with this list be kept by the identity of its definitions? Not when one of them is wrong,
 *  for the caller may put it right in place, nor when one was copied. */
export function keepsIdentity(plugins: ElementDef[] | undefined): boolean {
  const list = plugins && checkedLists.get(plugins);
  return !list || (!list.option && list.entries.every((e) => !e.fault && !copies.has(e.def)));
}

/** The `plugins` option as a list, or undefined when it names none. Never throws and calls no part of an entry. */
function pluginList(plugins: unknown): CheckedList | undefined {
  if (plugins === undefined || plugins === null) return undefined;
  const known = checkedLists.get(plugins as object);
  if (known) return known;
  const list: CheckedList = { defs: [], entries: [] };
  checkedLists.set(list.defs, list);
  const given = plugins as readonly unknown[];
  let length = 0;
  try {
    if (Array.isArray(plugins)) length = given.length;
    else {
      list.ignorable = typeof plugins === "string" || !given.length;
      list.option = {
        message: `The option \`plugins\` must be an array of element definitions, not ${sortOf(plugins)}.`,
        hint: "Write `compile(source, { plugins: [def] })`, with each definition an entry of the array.",
      };
    }
  } catch (e) {
    list.option = { message: `The option \`plugins\` cannot be read: ${textOf(e)}.`, hint: "Pass a plain array." };
  }
  for (let i = 0, fatal = 0; i < length && fatal < MAX_REFUSED; i++) {
    if (i === MAX_ENTRIES) {
      list.option = {
        message: `The option \`plugins\` has more than ${MAX_ENTRIES} entries.`,
        hint: "Pass only the definitions the plan needs.",
      };
      break;
    }
    const entry = entryAt(given, i);
    if (entry.fatal) fatal++;
    else list.defs.push(entry.def);
    list.entries.push(entry);
    list.cut = i + 1 < length;
  }
  return list;
}

/** Entry `i`, each of its members read once. */
function entryAt(given: readonly unknown[], i: number): PluginEntry {
  const wrongBy = (what: string, hint = HINT) => ({
    message: `\`plugins[${i}]\` is not an element definition: ${what}`,
    hint,
  });
  let v: unknown;
  try {
    v = given[i];
    if (Array.isArray(v)) return { def: v as never, nameless: true, fault: wrongBy("it is an array.", SPREAD) };
  } catch (e) {
    return { def: v as never, fatal: true, fault: wrongBy(`it cannot be read: ${textOf(e)}.`) };
  }
  if (nil(v)) return { def: v as never, fatal: true, fault: wrongBy(`it is ${sortOf(v)}.`) };
  if (typeof v !== "object" && typeof v !== "function")
    return { def: v as never, nameless: true, fault: wrongBy(`it is ${sortOf(v)}.`) };

  const entry: PluginEntry = { def: v as ElementDef };
  const lacks: string[] = [];
  const wrong: string[] = [];
  const own = new Map<PropertyKey, unknown>();
  const unread = new Set<string>();
  const read = (k: string): unknown => {
    try {
      const value = (v as Record<string, unknown>)[k];
      if (!isPlain(v as object, k, value)) own.set(k, value);
      return value;
    } catch (e) {
      wrong.push(`reading its \`${k}\` threw: ${textOf(e)}`);
      unread.add(k);
      return undefined;
    }
  };
  for (const k of ["kind", "keyword"] as const) {
    const value = read(k);
    if (unread.has(k)) entry.fatal = true;
    else if (typeof value === "string" && value) continue;
    else if (nil(value)) lacks.push(k);
    else wrong.push(`its \`${k}\` is ${value === "" ? "empty" : `${sortOf(value)}, not a string`}`);
    if (k === "kind") entry.kindless = true;
    else entry.nameless = true;
  }
  const missing = (): never => {
    throw new PluginFault(entry);
  };
  for (const k of ELEMENT_METHODS) {
    const value = read(k);
    if (typeof value === "function") continue;
    if (nil(value) && !unread.has(k)) lacks.push(k);
    else if (!unread.has(k)) wrong.push(`its \`${k}\` is ${sortOf(value)}, not a function`);
    own.set(k, missing);
  }
  for (const k of [...OPTIONAL_METHODS, ...HOOKS]) {
    const value = read(k);
    // An empty value stands for none, and `?.()` would call any but `null` and `undefined`. A wrong `reads`
    // is left: the `depends` fact lists its element under `unknown` as `reads-invalid`.
    if (unread.has(k)) own.set(k, missing);
    else if (!value && !nil(value)) own.set(k, undefined);
    else if (value && typeof value !== "function" && k !== "reads") {
      wrong.push(`its \`${k}\` is ${sortOf(value)}, not a function`);
      own.set(k, missing);
    }
  }
  if (lacks.length || wrong.length) {
    const all = [...(lacks.length ? [`it has no ${listed(lacks)}`] : []), ...wrong].join("; ");
    const found = lacks.includes("kind") && lacks.includes("keyword") ? namesOf(v as object) : [];
    entry.fault = wrongBy(`${all}.${found.length ? ` It holds ${listed(found)}.` : ""}`);
  }
  if (own.size && !entry.fatal) entry.def = withMembers(entry.def, own);
  return entry;
}

const listed = (names: readonly string[]): string => names.map((n) => `\`${n}\``).join(", ");

/** What sort of value `v` is, with its article. */
const sortOf = (v: unknown): string =>
  v === null ? "`null`" : v === undefined ? "`undefined`" : an(Array.isArray(v) ? "array" : typeof v);

/** The first names `v` holds, for a reader who passed the wrong thing (a module, a package). */
function namesOf(v: object): string[] {
  try {
    return Object.keys(v)
      .filter((n) => n.trim())
      .slice(0, 4)
      .map(textOf);
  } catch {
    return [];
  }
}

/** Is `value` what a data property of `v`, or of what it inherits from, holds (or is there none), so that the next
 *  read is the same? */
function isPlain(v: object, k: string, value: unknown): boolean {
  try {
    let o: object | null = v;
    for (let n = 0; o && n < MAX_PROTOTYPES; n++) {
      const own = Object.getOwnPropertyDescriptor(o, k);
      if (own) return "value" in own && own.value === value;
      o = Object.getPrototypeOf(o);
    }
    return !o && value === undefined;
  } catch {
    return false; // A proxy may refuse to say. What was read still stands.
  }
}

/**
 * `runWith` the definitions of `given`. An entry that is none is reported, and only where it matters: a plan that
 * never needed what is missing is drawn as if nothing were wrong (RM9.1004).
 *
 * - A list, or an entry, no registry can be made of is refused whatever the plan says.
 * - A part a definition lacks is reported when it is called.
 * - An entry with no keyword is reported when the plan has a word nobody defines.
 *
 * When the run reports a plugin's statement as invalid it runs again to say what
 * the plugin threw, and when it throws, again with each statement checked: what the check refuses
 * is an error at the statement, and with nothing refused the throw stands.
 */
export function withPluginInput<T extends { diagnostics: Diagnostic[] }>(
  given: ElementDef[] | undefined,
  runWith: (plugins: ElementDef[] | undefined, refused: readonly Diagnostic[]) => T,
): T {
  const list = pluginList(given);
  if (!list) return runWith(given ?? undefined, []);
  const { entries } = list;
  /** The run without what is `found` wrong, which it reports. A part missed on the way joins it. */
  const report = (found: Set<PluginEntry>): T => {
    for (;;) {
      const wrong = entries.filter((e) => found.has(e));
      const refused = [...(list.option ? [list.option] : []), ...wrong.map((e) => e.fault!)]
        .slice(0, MAX_REFUSED)
        .map(reportOf);
      if (wrong.length > MAX_REFUSED || (list.cut && wrong.length === MAX_REFUSED))
        refused[refused.length - 1]!.message += " Others after it may be wrong too.";
      try {
        return runWith(list.option ? [] : entries.filter((e) => !found.has(e) && !e.fatal).map((e) => e.def), refused);
      } catch (e) {
        if (e instanceof StepLimitSignal) throw e;
        // Without any plugin nothing of theirs can throw.
        if (!(e instanceof PluginFault) || found.has(e.entry) || found.size >= MAX_REFUSED) return runWith([], refused);
        found.add(e.entry);
      }
    }
  };
  const nameless = entries.filter((e) => e.nameless);
  if ((list.option && !list.ignorable) || entries.some((e) => e.fatal))
    return report(new Set(entries.filter((e) => e.fatal || e.nameless)));

  const run = (defs: ElementDef[]): T => runWith(defs, []);
  let first: T | undefined;
  let thrown: unknown;
  try {
    first = run(list.defs);
    if ((nameless.length || list.option) && first.diagnostics.some(isUnknownWord)) return report(new Set(nameless));
    if (!first.diagnostics.some((d) => d.message === MESSAGE)) return first;
  } catch (e) {
    if (e instanceof StepLimitSignal) throw e;
    if (e instanceof PluginFault && entries.includes(e.entry)) return report(new Set([e.entry]));
    thrown = e;
  }
  const named = entries.filter((e) => !e.nameless);
  if (nameless.length && !first) {
    try {
      run(named.map((e) => e.def));
      return report(new Set(nameless));
    } catch (e) {
      if (e instanceof StepLimitSignal) throw e;
      // It throws without them too.
    }
  }
  const byKind = new Map<string, ElementDef>(named.map(({ def }) => [def.kind, def]));
  const found = new Set<PluginEntry>();
  let refused = false;
  const parse = (entry: PluginEntry): ElementDef["parse"] => {
    const { def } = entry;
    return (ctx) => {
      const t = ctx.peek();
      let node: unknown;
      let hint: string | undefined;
      try {
        node = def.parse(ctx);
      } catch (e) {
        if (e instanceof ParseError || e instanceof StepLimitSignal) throw e;
        if (e instanceof PluginFault) found.add(entry);
        hint = `The plugin for \`${echoName(def.keyword)}\` threw: ${textOf(e)}`;
      }
      if (hint === undefined && ctx.peek() === t)
        hint = `The plugin for \`${echoName(def.keyword)}\` read nothing of the source.`;
      try {
        hint ??= faultOf(node, byKind, first !== undefined);
      } catch (e) {
        if (e instanceof StepLimitSignal) throw e;
        hint = `The statement the plugin returned cannot be read: ${textOf(e)}`;
      }
      if (hint === undefined) return node as AstElement;
      if (entry.kindless) found.add(entry);
      refused = true;
      const span = { start: t.start, end: t.end };
      throw new ParseError({ severity: "error", code: "E_PARSE", message: MESSAGE, span, hints: [hint] });
    };
  };
  try {
    const second = run(named.map((e) => withParse(e.def, parse(e))));
    if (refused && !found.size) return second;
  } catch {
    // The first run's outcome is the one to give.
  }
  if (found.size) return report(found);
  if (first) return first;
  throw thrown;
}

/** `def` with another `parse`, unless it kept the built-in's. */
const withParse = (def: ElementDef, parse: ElementDef["parse"]): ElementDef =>
  def.parse === BUILTIN_REGISTRY.byKeyword.get(def.keyword)?.parse
    ? def
    : withMembers(def, new Map<PropertyKey, unknown>([["parse", parse]]));

/** What a thrown value says, on one line and cut as a name is. */
function textOf(e: unknown): string {
  try {
    const text = String(e instanceof Error ? e.message : e).slice(0, 1000);
    return echoName(text.replace(/[\s\p{Cc}]+/gu, " ").trim()) || "no message";
  } catch {
    return "a value that cannot be read";
  }
}

/**
 * Why the core cannot read `node`, or a statement inside it: undefined when it can. With `parsing`,
 * only what the parse itself refuses: the plan was not resolved, so a statement that lacks a field
 * may be one that is never run.
 */
function faultOf(node: unknown, byKind: ReadonlyMap<string, ElementDef>, parsing: boolean): string | undefined {
  const all = new Set([node]);
  // A set's walk reaches what is added during it, and a statement inside itself once.
  for (const value of all) {
    if (typeof value !== "object" || value === null || Array.isArray(value) || !(value as Statement).kind)
      return "The plugin returned something that is not a statement: an object with a `kind`.";
    const s = value as Statement & Record<string, unknown>;
    // The parser writes the span of the statement on it.
    if (value === node && !(Object.getOwnPropertyDescriptor(s, "span")?.writable ?? Object.isExtensible(s)))
      return "The statement the plugin returned is frozen, and the parser cannot write its span.";
    // Reading the id is part of the check: a getter can throw.
    void s.id;
    const missing = (fields: readonly string[] = []) =>
      fields.find((field) => field.split("|").every((f) => nil(s[f])));
    const blocks = hasStatementRow(s.kind) ? BLOCKS[s.kind] : undefined;
    let field = missing(blocks) ?? blocks?.find((f) => f !== "cond" && !Array.isArray(s[f]));
    // Its own def reads the node, whatever its fields are.
    if (!parsing && field === undefined && !pluginDefOf({ byKind: byKind as Map<string, ElementDef> }, s.kind)) {
      if (!hasStatementRow(s.kind)) return `No element of kind "${textOf(s.kind)}" is registered.`;
      pluginStatements.add(s);
      field = missing(requiredOf(s)) ?? undrawable(s) ?? within(s);
      if (field === undefined && statementReads(s) === null)
        return `The \`${s.kind}\` statement the plugin returned lacks a field of its kind, or holds one that cannot be read.`;
    }
    if (field !== undefined)
      return `The \`${s.kind}\` statement the plugin returned has no usable ${field
        .split("|")
        .map((f) => `\`${f}\``)
        .join(", ")}.`;
    for (const f of blocks ?? []) if (f !== "cond") for (const child of s[f] as unknown[]) all.add(child);
    if (s.kind === "if") for (const child of s.else ?? []) all.add(child);
  }
  return undefined;
}

/** What the parse reads of a control-flow statement (`checkWhileDeprecation`): its blocks, and the
 *  condition of a `while`. By field: `compile()` does not carry the cursor's walk. */
const BLOCKS: { [K in Statement["kind"]]?: readonly string[] } = {
  for: ["body"],
  while: ["cond", "body"],
  if: ["then"],
  level: ["body"],
  zone: ["body"],
};

/** The fields the resolver reads of each kind without asking whether they are there (`src/ast.ts`):
 *  `a|b` is a choice, of which one must be. What a statement is drawn by is {@link undrawable}'s, and a
 *  field left to neither is an expression ({@link statementReads}). */
const REQUIRED: { [K in Statement["kind"]]?: readonly string[] } = {
  wall: ["category", "points"],
  room: ["at|polygon|circle|rel|seed", "size|clear|polygon|circle|seed"],
  door: ["at|attach|between"],
  window: ["at|attach"],
  opening: ["at|attach|between"],
  furniture: ["category", "at|against|againstEdge|place|polygon|back"],
  dim: ["from", "to"],
  column: ["at", "size"],
  stair: ["at|pieces", "size|pieces"],
  elevator: ["at", "size"],
  escalator: ["at", "size"],
  roof: ["overhang|polygon"],
  void: ["at|polygon", "size|polygon"],
  outdoor: ["at|polygon", "size|polygon"],
  fence: ["points"],
  walls: ["exterior", "partition", "except"],
  section: ["from", "to", "look"],
  route: ["routeKind", "points"],
  roof_window: ["at", "width", "length"],
  strip: ["at", "gap", "rooms"],
  let: ["name", "value"],
  assign: ["name", "value"],
  for: ["varName", "iter"],
  if: ["cond"],
  instance: ["name", "args"],
  place: ["name", "args", "alias", "at"],
  set: ["over"],
};

/** The same for a `keep`, by its form. */
const KEEPS: { [F in KeepNode["form"]]: readonly string[] } = {
  align: ["refs"],
  equal: ["measure", "refs"],
  offset: ["x", "from", "mm"],
  "min-clear": ["room", "mm"],
  "on-axis": ["axis", "wall"],
  stacked: ["target", "levels"],
  fixed: ["datum", "mm"],
  "site-setback": ["sides"],
  "site-coverage": ["max"],
  "site-far": ["max"],
};
const requiredOf = (s: Statement): readonly string[] | undefined =>
  s.kind === "keep" ? (Object.hasOwn(KEEPS, s.form) ? KEEPS[s.form] : ["form"]) : REQUIRED[s.kind];

/** The same inside a clause, asked only where the clause is written; `*` is each entry of a list. */
const WITHIN: readonly string[] = [
  "points.*",
  "polygon.*",
  "back.points",
  "back.points.*",
  "back.depth",
  "circle.c",
  "seed.point",
  "rel.dir",
  "attach.wall",
  "attach.pos",
  "between.pos",
  "againstEdge.edge",
  "slope.pitch",
  "pieces.*.at",
  "refs.*",
];

const nil = (v: unknown): boolean => v === undefined || v === null;

/** Does `s` lack what `path` leads to? A clause on the way that is not there lacks nothing. */
function lacks(s: object, path: string): boolean {
  const keys = path.split(".");
  let found: unknown[] = [s];
  for (const key of keys) {
    // `Array.from` makes a hole in a list an entry.
    found = found.flatMap((v) => (key === "*" ? Array.from(v as unknown[]) : [(v as Record<string, unknown>)[key]]));
    if ((key === "*" || key === keys[keys.length - 1]) && found.some(nil)) return true;
    found = found.filter((v) => !nil(v));
  }
  return false;
}

/** Does a keep's target write the names of its form? */
const named = (r: KeepRef): boolean =>
  (r.t === "room" ? [r.room, r.word] : [r.t === "axis" ? r.label : r.id]).every((n) => typeof n === "string");

/** What a clause of `s` lacks, by its path; or a storey's name (part of the key it is kept under) that
 *  is no text. */
function within(s: Statement & Record<string, unknown>): string | undefined {
  if (s.kind === "level" && s.name !== undefined && typeof s.name !== "string") return "name";
  const clause = WITHIN.find((path) => lacks(s, path));
  if (clause !== undefined) return clause.replaceAll(".*", "[]");
  if (s.kind === "keep")
    for (const key of ["refs", "x", "from", "room", "axis", "wall", "target", "datum"]) {
      const refs = s[key] === undefined ? [] : Array.isArray(s[key]) ? s[key] : [s[key]];
      if (!refs.every(named)) return key;
    }
  // `at <n> from <end>`: the one position whose value and end are both always written.
  const host = s.kind === "door" || s.kind === "opening" ? "between" : "attach";
  const pos = (s[host] as OpeningAttach | undefined)?.pos;
  if (pos?.kind !== "from") return undefined;
  return nil(pos.value)
    ? `${host}.pos.value`
    : !pos.from || !("word" in pos.from ? pos.from.word : pos.from.datum)
      ? `${host}.pos.from`
      : undefined;
}

/** `def` with the members of `own` in place of its own. Every other member is the plugin's own, called on the plugin's own
 *  object, and a built-in's that it kept is the same function (`pluginDefOf` compares them). */
function withMembers(def: ElementDef, own: ReadonlyMap<PropertyKey, unknown>): ElementDef {
  const copy = new Proxy({} as ElementDef, {
    has: (_, k) => own.has(k) || k in def,
    get(_, k) {
      const v = own.has(k) ? own.get(k) : (def[k as keyof ElementDef] as unknown);
      return typeof v === "function" && !builtinParts().has(v) ? v.bind(def) : v;
    },
  });
  copies.add(copy);
  return copy;
}

/** The definitions {@link withMembers} made. */
const copies = new WeakSet<object>();

/** Every function of a built-in definition: the core knows a built-in part that a plugin kept by its identity. */
let parts: ReadonlySet<unknown> | undefined;
const builtinParts = (): ReadonlySet<unknown> =>
  (parts ??= new Set(BUILTIN_REGISTRY.order.flatMap((d) => Object.values(d)).filter((v) => typeof v === "function")));
