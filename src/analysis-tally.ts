/** The compiler reports work. Keep opening, closing and stopping a tally
 * in analysis-steps so the read-only embed does not load proof code. */
export const analysis: { current?: { steps: number; note(steps: number): void } | undefined } = {};
