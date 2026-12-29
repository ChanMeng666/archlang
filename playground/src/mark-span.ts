/**
 * Which statement the caret names (card RM9.64): the span, out of the wall paths and the drawing's `data-span`s
 * (`compile(…, { annotate: true })`), that the editor marks and the drawing outlines. Pure, so it is
 * tested without a browser (`playground/test/mark-span.test.ts`); source-mark.ts runs it in the editor.
 *
 * A span is `start:end` in UTF-16 code units of the source, the editor's own positions (the test
 * proves it with Chinese text and an emoji before the statement).
 */

import { parse } from "archlang";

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

/** The same indentation and comment rules narrow an on-demand wall lookup. */
export function markPosition(caret: number, line: CaretLine) {
  const { text, from } = line;
  const hash = commentStart(text);
  const code = hash < 0 ? text : text.slice(0, hash);
  const first = code.search(/\S/);
  const last = code.trimEnd().length;
  const at = caret - from;
  const commentOrBlank = first < 0 || (hash >= 0 && at > hash);
  const pos = commentOrBlank ? caret : from + Math.min(Math.max(at, first), last);
  return { pos, commentOrBlank };
}

/**
 * The span to mark for a caret at document position `caret` on `line`, out of `spans` (`start:end`
 * strings; repeats allowed), or null.
 *
 * Null when `stale` (the drawing is not of the text in the editor, so its spans do not index it), on
 * a blank line or in a comment, except inside a wall (every line between its braces counts).
 * A caret in the line's indentation or after its last character counts as on its first or last
 * character, so a click in the margin of a line names that line's statement.
 * Otherwise the innermost span that holds the caret (start and
 * end inclusive, so a caret just after a statement is on it): the shortest, and of two equally short
 * the later one, the statement the caret is at the start of.
 */
export function spanAtCaret(
  caret: number,
  line: CaretLine,
  spans: Iterable<string>,
  stale: boolean,
  walls?: ReadonlySet<string>,
): string | null {
  if (stale) return null;
  const { pos, commentOrBlank } = markPosition(caret, line);
  let best: string | null = null;
  let bestStart = 0;
  let bestLen = Infinity;
  for (const span of commentOrBlank ? (walls ?? []) : spans) {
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

/**
 * What the lexer reads as code on `text` (one line): its comment cut, and each string literal's
 * contents blanked (with `\` escapes, as `commentStart`; a string never spans lines).
 */
export function codeOf(text: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") {
        i++;
        out += "  ";
      } else if (c === '"') {
        inString = false;
        out += c;
      } else out += " ";
    } else if (c === '"') {
      inString = true;
      out += c;
    } else if (c === "#") return out;
    else out += c;
  }
  return out;
}

let scanned: { text: string; has: boolean } | undefined;
/**
 * Match the compile worker's sourceRanges decision. Even a bare `import` followed by
 * a string can be a name and label (zone import "West"), so ask the parser.
 * An imported component's shapes carry spans into its library file, not into `text`. The last
 * text's answer is kept: every caret move asks again of the same text.
 */
export function hasImport(text: string): boolean {
  if (scanned?.text !== text) scanned = { text, has: !!parse(text).plan?.imports.length };
  return scanned.has;
}

/** Source opens on LF text even when a shared drawing was made from CRLF. */
const editorText = (src: string) => src.replace(/\r\n?/g, "\n");

export const sameSource = (drawn: string, text: string): boolean => drawn === text || editorText(drawn) === text;

/** Pass the editor both the expected document and its range. It still rejects intervening edits. */
export function editorSelection(src: string, span: [number, number]) {
  const text = editorText(src);
  return { text, span: src === text ? span : editorRange(src, span) };
}

/**
 * `span`, an index into `src`, as an index into `text`, the editor's own document: the same span
 * when the texts are the same; mapped when they differ only by line endings (CodeMirror reads
 * `\r\n`, `\r` and `\n` each as one `\n`, so a `\r\n` before a position moves it one back); else
 * null, so a mark never lands on another statement.
 */
export function spanInText(span: string, src: string, text: string): string | null {
  if (src === text) return span;
  if (!sameSource(src, text)) return null;
  return editorRange(src, spanRange(span)).join(":");
}

function editorRange(src: string, [start, end]: [number, number]): [number, number] {
  const at = (n: number) => {
    let crlf = 0;
    for (let i = src.indexOf("\r\n"); i !== -1 && i < n; i = src.indexOf("\r\n", i + 2)) crlf++;
    return n - crlf;
  };
  return [at(start), at(end)];
}
