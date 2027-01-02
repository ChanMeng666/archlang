import { expect } from "vitest";
import type { Diagnostic } from "../../src/index.js";

/**
 * The plan with the statement of `d`, a warning that an opening is off its wall, naming the wall its edit
 * attaches to. Nearest alone is no proof (RM9.915), so a statement that names no wall must get the edit for
 * review, with a title that says what to confirm. One that names a wall is returned as it is.
 */
export function named(src: string, d: Diagnostic): string {
  const { start, end } = d.span!;
  if (/ wall [\w.]+/.test(src.slice(start, end))) return src;
  expect(d.fixes, src).toHaveLength(1);
  const fix = d.fixes![0]!;
  expect(fix.applicability, src).toBe("maybe-incorrect");
  expect(fix.title).toMatch(/, if that is the wall you meant$/);
  return `${src.slice(0, end)} wall ${/ on (\S+) at /.exec(fix.edits[0]!.newText)![1]}${src.slice(end)}`;
}
