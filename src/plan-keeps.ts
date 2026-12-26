/**
 * The keeps of a source as measured, for {@link NextInput.keeps}: what `archlang validate` hands
 * `nextDiagnostic`, for a caller that holds only the source (the MCP `validate` tool, PS4.10).
 *
 * Reads the resolve `lint()` and `describe()` share, so it adds no resolve of its own beside them.
 */
import type { AnalyzeOptions } from "./analyze.js";
import { keepResultsOf } from "./ir/side-table-reads.js";
import type { KeepResult } from "./keep.js";
import { resolvePlan } from "./resolve-full.js";

/** Every keep the plan declares, measured, by storey and then the plan's; `undefined` for a plan
 *  that declares none or does not resolve. */
export function measuredKeeps(source: string, opts: AnalyzeOptions = {}): readonly KeepResult[] | undefined {
  const { ir, levels } = resolvePlan(source, opts);
  return ir ? keepResultsOf(ir, levels) : undefined;
}
