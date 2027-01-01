/** An element's `expect` prefixes (ADR 0041), in source order. A leaf shared by the parser and what reads its tree. */
import type { NodeBase, Statement } from "./ast.js";

export type Expectation = NonNullable<NodeBase["expectation"]>;

/** One element's most prefixes. The owner's cap: a pile of them would hide real problems. */
export const MAX_EXPECTATIONS = 4;

const NONE: readonly Expectation[] = [];

export function expectationsOf(s: Statement): readonly Expectation[] {
  if (!("expectation" in s) || !s.expectation) return NONE;
  return s.moreExpectations ? [s.expectation, ...s.moreExpectations] : [s.expectation];
}
