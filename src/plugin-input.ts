/**
 * What the library says of a plan whose plugin hands back a statement nothing can read (RM9.862).
 *
 * The parser refuses what is no statement at all. A built-in statement without its fields (a `let`
 * with no value) or of a kind nobody registered is found here, by the check the editor and the
 * dependency facts use (`statementReads`, `src/cursor-reads.ts`), and only once the plan could not
 * be resolved: such a statement in a branch never taken did no harm and still does none, and a
 * plan that resolves is read exactly once, with the plugins as they were given.
 *
 * Apart from the parser because the playground's compiler chunk takes no plugins and carries none of
 * this. It comes in where `PLUGIN_CHECKS` does (`src/plugin-shape-check.ts`).
 */
import type { AstElement, KeepNode, KeepRef, OpeningAttach, Statement } from "./ast.js";
import { hasStatementRow, statementReads } from "./cursor-reads.js";
import type { Diagnostic } from "./diagnostics.js";
import { echoName } from "./element-name.js";
import { StepLimitSignal } from "./expr.js";
import { ParseError } from "./parser.js";
import { BUILTIN_REGISTRY, type ElementDef, pluginDefOf } from "./registry.js";
import { undrawable } from "./plugin-shape-check.js";
import { pluginStatements } from "./while-deprecation.js";

const MESSAGE = "Invalid plugin statement";

/**
 * `run` with `plugins`. When it reports a plugin's statement as invalid it runs again to say what
 * the plugin threw, and when it throws, again with each statement checked: what the check refuses
 * is an error at the statement, and with nothing refused the throw stands.
 */
export function withPluginInput<T extends { diagnostics: Diagnostic[] }>(
  plugins: ElementDef[] | undefined,
  run: (plugins: ElementDef[] | undefined) => T,
): T {
  if (!plugins?.length) return run(plugins);
  let first: T | undefined;
  let thrown: unknown;
  try {
    first = run(plugins);
    if (!first.diagnostics.some((d) => d.message === MESSAGE)) return first;
  } catch (e) {
    if (e instanceof StepLimitSignal) throw e;
    thrown = e;
  }
  const byKind = new Map<string, ElementDef>(plugins.map((d) => [d.kind, d]));
  let refused = false;
  const parse = (def: ElementDef): ElementDef["parse"] => {
    return (ctx) => {
      const t = ctx.peek();
      let node: unknown;
      let hint: string | undefined;
      try {
        node = def.parse(ctx);
      } catch (e) {
        if (e instanceof ParseError || e instanceof StepLimitSignal) throw e;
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
      refused = true;
      const span = { start: t.start, end: t.end };
      throw new ParseError({ severity: "error", code: "E_PARSE", message: MESSAGE, span, hints: [hint] });
    };
  };
  try {
    const second = run(plugins.map((d) => withParse(d, parse(d))));
    if (refused) return second;
  } catch {
    // The first run's outcome is the one to give.
  }
  if (first) return first;
  throw thrown;
}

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
  furniture: ["category", "at|against|againstEdge|place|polygon"],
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

/** `def` with another `parse`. Every other member is the plugin's own, called on the plugin's own
 *  object, and a built-in's that it kept is the same function (`pluginDefOf` compares them). */
function withParse(def: ElementDef, parse: ElementDef["parse"]): ElementDef {
  const builtin = BUILTIN_REGISTRY.byKind.get(def.kind);
  if (def.parse === BUILTIN_REGISTRY.byKeyword.get(def.keyword)?.parse) return def;
  return new Proxy({} as ElementDef, {
    has: (_, k) => k in def,
    get(_, k) {
      if (k === "parse") return parse;
      const v = def[k as keyof ElementDef] as unknown;
      return typeof v === "function" && v !== builtin?.[k as keyof ElementDef] ? v.bind(def) : v;
    },
  });
}
