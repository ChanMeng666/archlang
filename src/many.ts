/**
 * Array operations for lists of any length (card RM9.508).
 *
 * `Math.min(...xs)`, `out.push(...xs)` and `xs.splice(i, n, ...ys)` pass every item as one argument,
 * and an engine throws a `RangeError` past its argument limit (about 120,000 in Node, 65,536 in
 * Safari). A plan decides how long most lists here are, and a plan may never make the compiler
 * throw. These read the items one by one and give the same results: `-0`, `NaN` and an empty list
 * (`Infinity`, `-Infinity`) included. `test/no-argument-spread.test.ts` keeps the spread forms out.
 */

/** `Math.min(...xs)` for a list of any length. */
export function minOf(xs: readonly number[]): number {
  let m = Infinity;
  for (const x of xs) m = Math.min(m, x);
  return m;
}

/** `Math.max(...xs)` for a list of any length. */
export function maxOf(xs: readonly number[]): number {
  let m = -Infinity;
  for (const x of xs) m = Math.max(m, x);
  return m;
}

/** `out.push(...xs)` for a list of any length; `xs` may be `out` itself. */
export function pushAll<T>(out: T[], xs: readonly T[]): void {
  const n = xs.length;
  for (let i = 0; i < n; i++) out.push(xs[i]!);
}

/** `list.splice(at, remove, ...xs)` for a list of any length. */
export function spliceAll<T>(list: T[], at: number, remove: number, xs: readonly T[]): void {
  const tail = list.splice(at);
  pushAll(list, xs);
  pushAll(list, tail.slice(remove));
}
