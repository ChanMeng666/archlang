/** Emit only a canonical integer, never arbitrary Markdown in a Vue template. Keep an invalid
 * request distinct from an absent one so the widget can explain why it has no drawing. */
export function liveLevelAttr(level: string | undefined): string {
  if (level === undefined) return "";
  const n = Number(level);
  return ` level="${Number.isInteger(n) && String(n) === level ? level : ""}"`;
}

/** Draw and describe the same storey. Without a selection use the original top-level value. */
export function livePage<T, P extends { level: number }>(
  first: T,
  pages: readonly P[] | undefined,
  level?: number | string,
): T | P | undefined {
  return level === undefined ? first : pages?.find((p) => String(p.level) === String(level));
}
