/**
 * A diagnostic as text with its source line, and `--strict`'s reading of a list.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { offsetToLineCol } from "./diagnostics.js";
import type { Diagnostic } from "./diagnostics.js";

/** Offset (UTF-16 code units) of the start of the line containing `offset`. */
function lineStart(source: string, offset: number): number {
  let k = Math.max(0, Math.min(offset, source.length));
  while (k > 0 && source[k - 1] !== "\n") k--;
  // The excerpt of line 1 leaves out a leading byte-order mark, as `offsetToLineCol`'s `col` does.
  return k === 0 && offset >= 1 && source.charCodeAt(0) === 0xfeff ? 1 : k;
}

/** Offset (UTF-16 code units) just past the end of the line containing `offset` (excludes `\n`). */
function lineEnd(source: string, offset: number): number {
  let k = Math.max(0, Math.min(offset, source.length));
  while (k < source.length && source[k] !== "\n") k++;
  return k;
}

/**
 * The diagnostics a strict run reports (`archlang compile|validate --strict`, the MCP `validate`
 * tool's `strict:true`): `W_ROOM_OVERLAP` keeps its code and is labelled an error, every other one
 * is as it was. Only the label moves: a strict run already fails on any warning. Without `strict`
 * the list itself comes back. `compile()`, `describe()` and `lint()` never call it.
 */
export function strictDiagnostics(diags: Diagnostic[], strict?: boolean): Diagnostic[] {
  return strict ? diags.map((d) => (d.code === "W_ROOM_OVERLAP" ? { ...d, severity: "error" } : d)) : diags;
}

/**
 * Render a diagnostic as a framed source snippet:
 *
 * ```text
 * error[E_ROOM_SIZE]: room "bed" must have a positive size
 *   --> 4:30
 *    |
 *  4 | room id=bed at (0,0) size 0x4000
 *    |                           ^^^^^^ width is 0
 *    = help: did you mean 3000x4000?
 * ```
 *
 * With no `span`, only the header line is produced.
 *
 * A diagnostic carrying `file` is measured in ANOTHER module's source (an imported
 * component's body — see {@link Diagnostic.file}), so `source` — the string this
 * function was handed — cannot be indexed for line/col or a source excerpt without
 * confidently pointing at the wrong bytes. That case prints `--> <file> [start..end]`
 * instead, no excerpt, matching the JSON projection's rule
 * ({@link import("./diagnostic-json.js").diagnosticToJson}: `file` present means no
 * `line`/`col`).
 */
export function formatDiagnostic(source: string, d: Diagnostic): string {
  const codeTag = d.code ? `[${d.code}]` : "";
  const header = `${d.severity}${codeTag}${d.expectation ? " (expected)" : ""}: ${d.message}`;
  const lines: string[] = [header];

  if (d.span && d.file !== undefined) {
    lines.push(` --> ${d.file} [${d.span.start}..${d.span.end}]`);
    for (const hint of d.hints ?? []) {
      lines.push(` = help: ${hint}`);
    }
  } else if (d.span) {
    const { line, col } = offsetToLineCol(source, d.span.start);
    const ls = lineStart(source, d.span.start);
    const le = lineEnd(source, d.span.start);
    const srcLine = source.slice(ls, le);
    // Underline within this one line; multi-line spans underline to line end.
    const caretStart = d.span.start - ls;
    const caretEnd = Math.min(d.span.end, le) - ls;
    const caretLen = Math.max(1, caretEnd - caretStart);

    const gutter = String(line);
    const pad = " ".repeat(gutter.length);
    lines.push(`${pad} --> ${line}:${col}`);
    lines.push(`${pad} |`);
    lines.push(`${gutter} | ${srcLine}`);
    lines.push(`${pad} | ${" ".repeat(caretStart)}${"^".repeat(caretLen)}`);
    for (const hint of d.hints ?? []) {
      lines.push(`${pad} = help: ${hint}`);
    }
  } else {
    for (const hint of d.hints ?? []) {
      lines.push(`  = help: ${hint}`);
    }
  }

  // Related locations: a small framed snippet per secondary span. Each is measured in its
  // OWN `file` (`RelatedSpan.file`, absent = the compiled source), not the owning
  // diagnostic's: a defect inside an imported component's body carries `file`, while the
  // "placed here" span `stampProvenance` adds points at the `place` statement in the
  // compiled source. The same "cannot index the wrong file" rule as the primary span above
  // applies: `file` present means `--> <file> [start..end]`, no excerpt.
  for (const rel of d.relatedSpans ?? []) {
    if (rel.file !== undefined) {
      lines.push(` --> ${rel.file} [${rel.span.start}..${rel.span.end}] note: ${rel.message}`);
      continue;
    }
    const { line, col } = offsetToLineCol(source, rel.span.start);
    const ls = lineStart(source, rel.span.start);
    const le = lineEnd(source, rel.span.start);
    const srcLine = source.slice(ls, le);
    const caretStart = rel.span.start - ls;
    const caretLen = Math.max(1, Math.min(rel.span.end, le) - ls - caretStart);
    const gutter = String(line);
    const pad = " ".repeat(gutter.length);
    lines.push(`${pad} --> ${line}:${col}`);
    lines.push(`${gutter} | ${srcLine}`);
    lines.push(`${pad} | ${" ".repeat(caretStart)}${"-".repeat(caretLen)} note: ${rel.message}`);
  }

  return lines.join("\n");
}
