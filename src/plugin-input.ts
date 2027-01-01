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
import type { Statement } from "./ast.js";
import { hasStatementRow, statementReads } from "./cursor-reads.js";
import type { Diagnostic } from "./diagnostics.js";
import { echoName } from "./element-name.js";
import { StepLimitSignal } from "./expr.js";
import { ParseError } from "./parser.js";
import { BUILTIN_REGISTRY, type ElementDef, pluginDefOf } from "./registry.js";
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
      let hint: string | undefined;
      try {
        const node = def.parse(ctx);
        // Reading the id is part of the check: a getter that throws is the plugin's fault to name.
        void (node as { id?: unknown }).id;
        if (ctx.peek() === t) hint = `The plugin for \`${echoName(def.keyword)}\` read nothing of the source.`;
        else if (!first) hint = faultOf(node as Statement, byKind);
        if (hint === undefined) return node;
      } catch (e) {
        if (e instanceof ParseError || e instanceof StepLimitSignal) throw e;
        hint = `The plugin for \`${echoName(def.keyword)}\` threw: ${textOf(e)}`;
      }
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

/** Why the core cannot resolve `node`, or a statement inside it: undefined when it can. */
function faultOf(node: Statement, byKind: ReadonlyMap<string, ElementDef>): string | undefined {
  const all = new Set([node]);
  // A set's walk reaches what is added during it, and a statement inside itself once.
  for (const s of all) {
    // Its own def reads the node, whatever its fields are.
    if (pluginDefOf({ byKind: byKind as Map<string, ElementDef> }, s.kind)) continue;
    if (!hasStatementRow(s.kind)) return `No element of kind "${echoName(String(s.kind))}" is registered.`;
    pluginStatements.add(s);
    if (statementReads(s) === null)
      return `The \`${s.kind}\` statement the plugin returned lacks a field of its kind, or holds one that cannot be read.`;
    const missing = missingOf(s as unknown as Record<string, unknown>);
    if (missing !== undefined)
      return `The \`${s.kind}\` statement the plugin returned has no usable ${missing.replace(/\w+/g, "`$&`").replaceAll("|", ", ")}.`;
    // The blocks of a control-flow statement, by field: `compile()` does not carry the cursor's walk.
    const { body, then, else: other } = s as { body?: Statement[]; then?: Statement[]; else?: Statement[] };
    for (const block of [body, then, other]) for (const child of block ?? []) all.add(child);
  }
  return undefined;
}

/** The fields beside its expressions that the resolver reads of each kind without asking whether they
 *  are there (`src/ast.ts`); `a|b` is a placement with more than one spelling, of which one must be. */
const REQUIRED: { [K in Statement["kind"]]?: readonly string[] } = {
  wall: ["category", "points"],
  room: ["at|polygon|circle|rel|seed"],
  door: ["at|attach|between"],
  window: ["at|attach|between"],
  opening: ["at|attach|between"],
  furniture: ["category"],
  dim: ["from", "to"],
  column: ["at"],
  stair: ["dir", "at|pieces"],
  elevator: ["at"],
  escalator: ["at", "dir"],
  roof: ["overhang|polygon"],
  void: ["at|polygon"],
  outdoor: ["at|polygon", "surface"],
  fence: ["points"],
  walls: ["except"],
  section: ["name", "from", "to", "look"],
  route: ["routeKind", "points"],
  roof_window: ["at"],
  strip: ["at"],
  place: ["alias", "at"],
  keep: ["form", "refs|x|room|axis|target|datum|sides|max"],
};

/** The first required field `s` lacks. A chain of points with a hole in it lacks its points. */
function missingOf(s: Record<string, unknown>): string | undefined {
  for (const field of REQUIRED[s.kind as Statement["kind"]] ?? [])
    if (field.split("|").every((f) => s[f] === undefined || s[f] === null)) return field;
  // A storey's name is part of the key it is kept under.
  if (s.kind === "level" && s.name !== undefined && typeof s.name !== "string") return "name";
  return ["points", "polygon"].find((f) => {
    const chain = s[f];
    return Array.isArray(chain) && chain.some((p) => !p?.x || !p.y);
  });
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
