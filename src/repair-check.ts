/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import { resolveParsed } from "./analyze.js";
import { capDiagnostics, type Diagnostic } from "./diagnostics.js";
import { drawBudgetDiagnostic } from "./draw-budget.js";
import { parseUnmemoised } from "./parser.js";
import { resolveAllUnmemoised } from "./ir.js";
import { NULL_WORLD } from "./world.js";
import { BUILTIN_REGISTRY } from "./registry.js";

/** Default compilation up to the drawing boundary. Trials never render or enter the compile result memo. */
export function repairErrors(source: string, world = NULL_WORLD) {
  const parsed = parseUnmemoised(source);
  const resolved = resolveParsed(source, parsed, BUILTIN_REGISTRY, world, resolveAllUnmemoised, parseUnmemoised);
  return { errors: resolvedRepairErrors(source, resolved), plan: parsed.plan };
}

/** The input to a repair pass has already been resolved. Only the drawing estimate remains. */
export function resolvedRepairErrors(
  source: string,
  { ir, levels, diagnostics, plan }: ReturnType<typeof resolveParsed>,
): Diagnostic[] {
  if (!ir) return diagnostics.filter((d) => d.severity === "error");
  const limit = drawBudgetDiagnostic(levels.length ? levels : [{ ir }], BUILTIN_REGISTRY, plan?.headerSpan);
  return limit ? capDiagnostics([...diagnostics, limit], source.length).filter((d) => d.severity === "error") : [];
}
