/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import { resolveAllUnmemoised } from "./resolve-full.js";
import { resolveParsed } from "./resolve-plan.js";
import { capDiagnostics, type Diagnostic } from "./diagnostics.js";
import { drawBudgetDiagnostic } from "./draw-budget.js";
import { parseUnmemoised } from "./parser.js";
import { NULL_WORLD } from "./world.js";
import { BUILTIN_REGISTRY } from "./registry.js";

/** Default compilation up to the drawing boundary. Trials never render or enter the compile result memo.
 * `resolved`: the candidate resolved, so its errors are the drawing estimate's alone. */
export function repairErrors(source: string, world = NULL_WORLD) {
  const parsed = parseUnmemoised(source);
  const resolved = resolveParsed(source, parsed, BUILTIN_REGISTRY, world, resolveAllUnmemoised, parseUnmemoised);
  return { errors: resolvedRepairErrors(source, resolved), plan: parsed.plan, resolved: !!resolved.ir };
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

/**
 * The errors of a trial reprint that the input did not already have (RM9.94). `baseline` is the
 * input's own errors. The input resolved, so they can only be the drawing estimate's
 * (`E_DRAWING_LIMIT`, and the cap's marker beside it), each at most once.
 *
 * - A trial that does not resolve has only new errors: its cap marker may stand for one it dropped.
 * - A trial that resolves has only those two codes too. Each baseline error masks ONE trial error
 *   of its code. Not its span: the reprint moves both (a respaced statement moves the marker), and
 *   the drawing limit names whichever element crosses the budget.
 */
export function newRepairErrors(baseline: readonly Diagnostic[], trial: ReturnType<typeof repairErrors>): Diagnostic[] {
  if (!trial.resolved) return trial.errors;
  const left = baseline.map((d) => d.code);
  return trial.errors.filter((d) => {
    const i = left.indexOf(d.code);
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}
