/**
 * The scope trace a resolution may write (`src/scope-trace.ts`). The resolver reads this
 * hook and never imports the trace itself: only `impact` asks for one, and the playground's
 * compiler chunk takes whole files (`src/compile-path.ts`).
 */

import type { ScopeTrace } from "./scope-trace.js";

let active: ScopeTrace | undefined;

/** The trace the resolution running now writes, when one was asked for. */
export const scopeTrace = (): ScopeTrace | undefined => active;

/** Install `trace` (or none) and return the one it replaced. */
export function setScopeTrace(trace: ScopeTrace | undefined): ScopeTrace | undefined {
  const before = active;
  active = trace;
  return before;
}
