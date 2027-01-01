/** Offset before the closing brace of the `level` block holding `pos`, else of the plan. */
export function ownerLevel(s, pos) {
  for (const m of s.matchAll(/^ {2}level \d+ \{[\s\S]*?^ {2}\}/gm)) if (pos >= m.index && pos < m.index + m[0].length) return m.index + m[0].length - 3;
  return s.lastIndexOf("}");
}
