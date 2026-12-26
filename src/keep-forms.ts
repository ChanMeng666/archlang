/**
 * Which keep forms are the whole plan's. A leaf, read by the parser and the resolver, so parsing one
 * never loads the measures (`src/keep-measure.ts`).
 */
import type { KeepNode } from "./ast.js";

/** Whether a keep reads the lot (ADR 0038): measured once for the plan, after its last storey. */
export const isSiteKeep = (n: KeepNode): boolean =>
  n.form === "site-setback" || n.form === "site-coverage" || n.form === "site-far";

/** Whether a component's body may write it: every form but the ones that compare storeys or read the
 *  lot, which belong to the plan. */
export const mayStandInComponent = (n: KeepNode): boolean => n.form !== "stacked" && !isSiteKeep(n);

/** Why a component's body refuses the others (`E_KEEP_PLACEMENT`). */
export const COMPONENT_KEEP_REFUSED =
  "A keep that compares storeys or reads the lot belongs to the whole plan, never to a component";
