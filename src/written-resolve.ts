/**
 * A parsed plan linked and resolved, and where its rounded feet and inches mislead what it asked of a wall,
 * resolved again by the lengths as written (`src/written-reading.ts`, RM9.945): what `flush`, a derived turn, a
 * swing and the ROOM(S) cells read off it. `compile()` and every analysis come through here. Pure.
 */
import type { PlanNode } from "./ast.js";
import { link } from "./import.js";
import type { PlanResolution } from "./ir.js";
import { parse, type ParseResult } from "./parser.js";
import { BUILTIN_REGISTRY, type Registry } from "./registry.js";
import type { World } from "./world.js";
import { asksReading, isError } from "./written-faces.js";
import { onWrittenFaces } from "./written-reading.js";

/** What a plan is resolved by. `parse` and `link` too, so that `src/written-reading.ts` loads apart from them. */
export interface ResolvedBy {
  registry: Registry;
  world: World;
  /** `unread`: a statement of the source, or of a file it imports, does not parse and is not in `ast`. */
  resolve: (ast: PlanNode, registry: Registry, world: World, unread?: boolean) => PlanResolution;
  parse: typeof parse;
  link: typeof link;
  /** Whether the registry holds more than the core's own, whose code may throw. */
  plugins: boolean;
}

export const resolvedBy = (
  registry: Registry,
  world: World,
  resolve: ResolvedBy["resolve"],
  parseModule = parse,
): ResolvedBy => ({ registry, world, resolve, parse: parseModule, link, plugins: registry !== BUILTIN_REGISTRY });

export function resolveWritten(
  source: string,
  { plan, diagnostics }: ParseResult,
  by: ResolvedBy,
): { linked: ReturnType<typeof link> | null; resolved: PlanResolution | null } {
  const linked = plan ? link(plan, by.world, by.registry, by.parse) : null;
  const unread = [...diagnostics, ...(linked?.diagnostics ?? [])].some(
    ({ code }) => code === "E_PARSE" || code === "E_IMPORT_PARSE",
  );
  let resolved = linked && by.resolve(linked.plan, by.registry, by.world, unread);
  if (
    linked &&
    resolved &&
    ![...diagnostics, ...linked.diagnostics].some(isError) &&
    asksReading(linked.plan, resolved)
  )
    resolved = onWrittenFaces(source, linked.plan, resolved, by);
  return { linked, resolved };
}
