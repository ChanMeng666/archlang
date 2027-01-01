/**
 * Where one letter a reader sees ends: an emoji, a flag or a letter with its marks is one.
 *
 * A copy of the core's `clusterEnd` (`src/text-metrics.ts` in the repository), which is not a public
 * export of the core and so cannot be imported here (the seam, ADR 0031). The repository holds the two
 * in lockstep: `test/workspace-seams.test.ts` compares the rule and runs both over every code point.
 */
const CLUSTER =
  / |(?:[\u0915-\u0939\u0958-\u095f](?:\u093c?\u094d\u200d?[\u0915-\u0939\u0958-\u095f]){1,3}|\u{1f3f4}[\u{e0020}-\u{e007f}]{1,6}|[\u{1f1e6}-\u{1f1ff}]{2}|[\u2194\u2195\u2600-\u27bf\u2b1b\u{1f000}-\u{1faff}](?:[\ufe0f\u{1f3fb}-\u{1f3ff}]?\u200d[\u2194\u2195\u2600-\u27bf\u2b1b\u{1f000}-\u{1faff}]){0,7}|.)[\ufe00-\ufe0f\u{1f3fb}-\u{1f3ff}\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f\u3099\u309a\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7\u0610-\u061a\u064b-\u065f\u0670\u0900-\u0903\u093a-\u093c\u093e-\u094f\u0e31\u0e33-\u0e3a\u0e47-\u0e4e\u1160-\u11ff\ud7b0-\ud7ff\u200c\u200d]{0,4}/gsuy;

/** End of the cluster that starts at `start`, a code-point boundary in `text`. */
export function clusterEnd(text: string, start: number): number {
  CLUSTER.lastIndex = start;
  CLUSTER.test(text);
  return CLUSTER.lastIndex;
}
