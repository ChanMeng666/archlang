/**
 * Why a fix is right for the one element it was worked out for and not for all its statement draws
 * (RM9.538). Only a rule can tell: its proof reads where the OTHER elements stand, or it reports a
 * statement once. It files the reason here, beside the diagnostic so the public JSON is unchanged,
 * and `reconcileSharedFixes` (`src/lint.ts`) drops the fix where the statement draws two or more. A
 * statement that draws one element keeps its fix: the rule cannot see the other storeys.
 */
import type { Diagnostic } from "../diagnostics.js";

/** The reason, as a clause after "This statement draws 2 elements, and ". */
export const unfitForAll = new WeakMap<Diagnostic, string>();

/**
 * The findings, on a statement drawn on several storeys, whose fix the rule tried on EVERY element of it, on every storey, and found clean on
 * each (RM9.551): the fix is right for them all however many of them raise the finding, so `reconcileSharedFixes`
 * keeps one copy of it.
 */
export const provenForAll = new WeakSet<Diagnostic>();
