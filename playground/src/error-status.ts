/**
 * The status line of a plan with errors, which the page and the embed both show. Apart from the
 * notice's rules (notice-core.ts), which only the page reads (card RM9.598, `embedPathBudget`).
 */

/** Keep the error count and, in an embed, the diagnostic beside the drawing it describes. */
export function compileErrorStatus(count: number, hasDrawing: boolean, detail?: string): string {
  const error = `${count} error${count > 1 ? "s" : ""}${detail ? `: ${detail}` : ""}`;
  if (!hasDrawing) return error;
  const stop = /[.!?…]$/.test(error) ? "" : ".";
  return `${error}${stop}${detail ? " " : "\n"}Showing the previous plan.`;
}
