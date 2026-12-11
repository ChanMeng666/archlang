/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import { type AnalyzeOptions, resolvePlan } from "./analyze.js";
import { capDiagnostics, type Diagnostic } from "./diagnostics.js";
import { drawBudgetDiagnostic } from "./draw-budget.js";
import { BUILTIN_REGISTRY } from "./registry.js";

/** Default compilation up to the drawing boundary. Trials never render or enter the compile result memo. */
export function repairErrors(source: string, world?: AnalyzeOptions["world"]): Diagnostic[] {
  const { ir, levels, diagnostics, plan } = resolvePlan(source, { world });
  if (!ir) return diagnostics.filter((d) => d.severity === "error");
  const limit = drawBudgetDiagnostic(levels.length ? levels : [{ ir }], BUILTIN_REGISTRY, plan?.headerSpan);
  return limit ? capDiagnostics([...diagnostics, limit], source.length).filter((d) => d.severity === "error") : [];
}
