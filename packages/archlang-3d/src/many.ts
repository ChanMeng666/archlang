/**
 * Array operations for lists of any length (card RM9.523): the core's `src/many.ts`, which it does not export.
 *
 * `Math.min(...xs)` and `out.push(...xs)` pass every item as one argument, and an engine throws a `RangeError` past its
 * own limit. A plan decides how long most lists here are, and no plan may make the package throw. These read the items
 * one by one and give the same results, `-0`, `NaN` and an empty list included. The core's
 * `test/no-argument-spread.test.ts` keeps the spread forms out of this package too.
 */

/** `Math.min(...xs)` for a list of any length. */
export function minOf(xs: readonly number[]): number {
  let m = Number.POSITIVE_INFINITY;
  for (const x of xs) m = Math.min(m, x);
  return m;
}

/** `Math.max(...xs)` for a list of any length. */
export function maxOf(xs: readonly number[]): number {
  let m = Number.NEGATIVE_INFINITY;
  for (const x of xs) m = Math.max(m, x);
  return m;
}

/** `out.push(...xs)` for a list of any length; `xs` may be `out` itself. */
export function pushAll<T>(out: T[], xs: readonly T[]): void {
  const n = xs.length;
  for (let i = 0; i < n; i++) out.push(xs[i] as T);
}
