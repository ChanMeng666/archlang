/**
 * Which statement the caret names (card RM9.64): the span, out of the drawing's `data-span`s
 * (`compile(…, { annotate: true })`), that the editor marks and the drawing outlines. Pure, so it is
 * tested without a browser (`playground/test/mark-span.test.ts`); source-mark.ts runs it in the editor.
 *
 * A span is `start:end` in UTF-16 code units of the source, the editor's own positions (the test
 * proves it with Chinese text and an emoji before the statement).
 */

/** The caret's line: where it starts in the document, and its text without the line break. */
export interface CaretLine {
  from: number;
  text: string;
}

/**
 * Where a `#` comment starts on `text` (one line), or -1. A `#` inside a string literal (`"…"`,
 * with `\"` and `\\` escapes, as the lexer reads it) starts none.
 */
export function commentStart(text: string): number {
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "#") return i;
  }
  return -1;
}

/**
 * The span to mark for a caret at document position `caret` on `line`, out of `spans` (`start:end`
 * strings; repeats allowed), or null.
 *
 * Null when `stale` (the drawing is not of the text in the editor, so its spans do not index it), on
 * a blank line, on a comment or in the comment after a statement. A caret in the line's indentation
 * or after its last character counts as on its first or last character, so a click in the margin of
 * a line names that line's statement. Otherwise the innermost span that holds the caret (start and
 * end inclusive, so a caret just after a statement is on it): the shortest, and of two equally short
 * the later one, the statement the caret is at the start of.
 */
export function spanAtCaret(caret: number, line: CaretLine, spans: Iterable<string>, stale: boolean): string | null {
  if (stale) return null;
  const { text, from } = line;
  const hash = commentStart(text);
  const code = hash < 0 ? text : text.slice(0, hash);
  const first = code.search(/\S/);
  if (first < 0) return null; // blank, or a comment line
  const last = code.trimEnd().length;
  const at = caret - from;
  if (hash >= 0 && at > hash) return null; // in the comment after a statement
  const pos = from + Math.min(Math.max(at, first), last);
  let best: string | null = null;
  let bestStart = 0;
  let bestLen = Infinity;
  for (const span of spans) {
    const [start, end] = spanRange(span);
    if (!(start <= pos && pos <= end)) continue;
    const len = end - start;
    if (len < bestLen || (len === bestLen && start > bestStart)) {
      best = span;
      bestStart = start;
      bestLen = len;
    }
  }
  return best;
}

/** The `[start, end]` of a span string. */
export function spanRange(span: string): [number, number] {
  return span.split(":").map(Number) as [number, number];
}
