/** Check repair trials through resolve and the drawing estimate before accepting a furniture edit. */
import { resolveParsed } from "./analyze.js";
import type { PlanNode, Statement } from "./ast.js";
import { capDiagnostics, type Diagnostic, type Span } from "./diagnostics.js";
import { drawBudgetDiagnostic } from "./draw-budget.js";
import { parseUnmemoised } from "./parser.js";
import { resolveAllUnmemoised } from "./ir.js";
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
 * input's own errors, spans in `input`'s source; the input resolved, so they can only be the
 * drawing estimate's (`E_DRAWING_LIMIT`, and the cap's marker beside it).
 *
 * - A trial that does not resolve has only new errors: its cap marker may stand for one it dropped.
 * - Otherwise a baseline error masks ONE trial error with the same code, file, level and instance
 *   whose span is the baseline span carried into the reprint ({@link spanMap}). A span in an
 *   imported file is compared as it is: repair edits only the compiled source.
 */
export function newRepairErrors(
  baseline: readonly Diagnostic[],
  input: PlanNode,
  trial: ReturnType<typeof repairErrors>,
): Diagnostic[] {
  if (!baseline.length || !trial.resolved || !trial.plan) return trial.errors;
  const map = spanMap(input, trial.plan);
  const key = (d: Diagnostic, to?: (s: Span) => string): string =>
    `${d.code}|${d.file ?? ""}|${d.level ?? ""}|${d.instance ?? ""}|` +
    (d.span ? (d.file || !to ? `${d.span.start}:${d.span.end}` : to(d.span)) : "");
  // No map: the reprint's statements do not line up with the input's, so nothing is masked.
  const left = map ? baseline.map((d) => key(d, map)) : [];
  return trial.errors.filter((d) => {
    const i = left.indexOf(key(d));
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
}

/** The header, every statement (nested bodies and component bodies included) and its kind, in walk order. */
function statementSites(plan: PlanNode): { span: Span; kind: string }[] {
  const out = plan.headerSpan ? [{ span: plan.headerSpan, kind: "plan" }] : [];
  const walk = (body: readonly Statement[], depth: number): void => {
    if (depth > 64) return;
    for (const st of body) {
      const {
        span,
        body: inner,
        then,
        else: otherwise,
      } = st as { span?: Span; body?: unknown; then?: unknown; else?: unknown };
      if (span) out.push({ span, kind: st.kind });
      for (const nested of [inner, then, otherwise]) if (Array.isArray(nested)) walk(nested, depth + 1);
    }
  };
  walk(plan.body, 0);
  for (const def of plan.components.values()) {
    if (def.span) out.push({ span: def.span, kind: `component ${def.name}` });
    walk(def.body, 1);
  }
  return out;
}

/**
 * Carry a span of `from`'s source into `to`'s, where `to` reprints `from` with some furniture
 * placements edited: the n-th statement of one is the n-th of the other, or there is no map.
 * An offset inside a statement keeps its distance from the innermost statement's start (its end
 * maps to that statement's end); an offset between statements keeps its distance from the end of
 * the last statement before it.
 */
function spanMap(from: PlanNode, to: PlanNode): ((s: Span) => string) | undefined {
  const a = statementSites(from);
  const b = statementSites(to);
  if (a.length !== b.length || a.some((s, i) => s.kind !== b[i]!.kind)) return undefined;
  const at = (p: number): number => {
    let inner = -1;
    let before = -1;
    for (let i = 0; i < a.length; i++) {
      const s = a[i]!.span;
      if (s.start <= p && p <= s.end && (inner < 0 || s.start >= a[inner]!.span.start)) inner = i;
      if (s.end <= p && (before < 0 || s.end > a[before]!.span.end)) before = i;
    }
    if (inner >= 0) {
      const [s, t] = [a[inner]!.span, b[inner]!.span];
      return p === s.end ? t.end : Math.min(t.start + p - s.start, t.end);
    }
    return before < 0 ? p : b[before]!.span.end + p - a[before]!.span.end;
  };
  return (s) => `${at(s.start)}:${at(s.end)}`;
}
