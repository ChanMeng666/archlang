/**
 * What a change did to the original agreement: a receipt with one record for the next program and
 * one text for a person, both about the same parent plan. No DOM and no React.
 */

/** One thing that was agreed, kept apart from every plan and never read back out of one. */
export interface Condition {
  id: string;
  /** The person's own words. */
  words: string;
  /** What the compiler can measure for it; absent, nothing here can check it. */
  measure?: { basis: "shorter-clear-span"; room: string; minMm: number };
}
