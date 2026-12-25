/**
 * The lexicographic product of two ordered semirings, which `bestPaths` is proved over in the tests. Apart because the
 * playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile solves over a product.
 */

import type { OrderedSemiring } from "./semiring.js";

/**
 * The lexicographic product: rank by `s`, break ties by `t`. `times` works on each
 * component; `plus` picks the better pair.
 *
 * A pair whose first component is `s.zero` is not a path, whatever its second component,
 * so `times` returns `zero` for it. Such a pair is not `zero` under `compare`
 * (`[Infinity, 5]` beats `[Infinity, -Infinity]`), and it reaches `times` from an edge
 * weight that means "no edge", or from a `MIN_PLUS` sum that overflows to Infinity.
 * Without the rule, `bestPaths` would record it as a reached node.
 *
 * The product is a semiring only when `s`'s `times` preserves strict order, which
 * `MIN_PLUS` does on finite values. `lexicographic(MIN_PLUS, MAX_MIN)` (shortest, then
 * widest) is therefore isotone and {@link import("./paths.js").bestPaths} solves it.
 * `lexicographic(MAX_MIN, MIN_PLUS)` (widest, then shortest) is NOT: `min` ties unequal
 * widths, so a longer path can win after an edge is appended. `test/semiring.test.ts`
 * pins a counterexample. That problem needs two passes (the widest value first, then the
 * shortest path among edges at least that wide), not this engine.
 */
export function lexicographic<A, B>(s: OrderedSemiring<A>, t: OrderedSemiring<B>): OrderedSemiring<readonly [A, B]> {
  const zero: readonly [A, B] = [s.zero, t.zero];
  const compare = (a: readonly [A, B], b: readonly [A, B]): number => s.compare(a[0], b[0]) || t.compare(a[1], b[1]);
  return {
    zero,
    one: [s.one, t.one],
    plus: (a, b) => (compare(a, b) <= 0 ? a : b),
    times: (a, b) => {
      const first = s.times(a[0], b[0]);
      return s.compare(first, s.zero) === 0 ? zero : [first, t.times(a[1], b[1])];
    },
    compare,
  };
}
