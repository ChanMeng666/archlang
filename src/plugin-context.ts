/**
 * The compiler's own context behind one that a plugin built (RM9.1004).
 *
 * A plugin may resolve a door, a window or an opening in a context made from the members `ResolveCtx` declares. What
 * measures `from … to jamb` is not declared, so it is found here, by any function of the compiler's that the plugin
 * handed on. Library only, with the other plugin checks (`src/plugin-shape-check.ts`).
 */
import { pluginContext } from "./evaluator.js";

type Loose = Record<string, unknown>;

/** The compiler's context by each function it made for it: a plugin's hands on at least one of them. */
const madeFor = new WeakMap<object, Loose>();
const MADE = [
  "diag",
  "rootDiag",
  "diagWithOpenings",
  "diagAfterHosting",
  "hostSegment",
  "isOnWall",
  "sameFile",
  "sharedStatement",
  "evaluate",
  "eval",
  "evalStr",
  "evalPt",
  "snap",
  "snapPt",
  "elementBudget",
  "derivationRefused",
  "refusedDerivation",
  "squaredName",
  "dimOf",
];

/** What the measuring of a jamb reads of the context, and the two it writes. */
const MEASURED = ["diag", "diagWithOpenings", "sameFile", "grid", "snapPt", "datums", "tape"];

/** Note `ctx` as the compiler's own, once per storey of a plan with plugins. */
export function markCompilerContext(ctx: object): void {
  for (const k of MADE) madeFor.set((ctx as Loose)[k] as object, ctx as Loose);
  pluginContext.ready = ready;
}

/**
 * Give `rel`, which inherits from `ctx`, what the measuring needs as members of its own. They are defined and never
 * assigned, since a plugin's context may be frozen, and read on `ctx` itself, since a getter over a private field
 * works on nothing that inherits it.
 */
function ready(given: object, rel: object): void {
  const ctx = given as Loose;
  let own: Loose | undefined;
  for (const k of MADE) own ??= typeof ctx[k] === "function" ? madeFor.get(ctx[k]) : undefined;
  if (own === ctx) return;
  const from = ctx.measureOpening ? ctx : own;
  if (!from?.measureOpening) return;
  const set = (k: string, value: unknown) =>
    Object.defineProperty(rel, k, { value, writable: true, configurable: true });
  for (const k of MEASURED) set(k, ctx[k]);
  for (const k of ["jambs", "measureOpening"]) set(k, from[k]);
}
