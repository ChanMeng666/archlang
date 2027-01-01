/**
 * A diagnostic as text with its source line, and `--strict`'s reading of a list.
 * Apart because the playground's compiler chunk takes whole files (`src/compile-path.ts`), and no compile reads this.
 */
import { lineStartsOf, offsetToLineCol } from "./diagnostics.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { ECHO_NAME_MAX, echoName } from "./element-name.js";
import { clusterEnd, cutBack } from "./text-metrics.js";
import { lex, type Token } from "./lexer.js";
import { canAddExpectation, expectationTargets } from "./expectation-targets.js";
import { ownerOfSpan } from "./diagnostic-owner.js";

/** Lint offers only the prefix, safe to paste on the same line as the element.
 * Explain has no plan and describes the allowed kinds for the code in general. */
export function expectationExample(code: string, finding?: Diagnostic): string | undefined {
  const targets = expectationTargets(code);
  if (!targets || (finding && !canAddExpectation(code, ownerOfSpan(finding.span)))) return;
  const prefix = `expect ${code} reason "Explain why"`;
  return finding
    ? prefix
    : `${prefix}  # If intentional, write it before the flagged standalone ${targets.join(" or ")}. An element takes at most four, one per code.`;
}

/** Display only. Count matches in the requested slice, never in a different stage or filter. */
export function diagnosticsForDisplay(
  diags: Diagnostic[],
  hideExpected?: boolean,
  select?: (d: Diagnostic) => boolean,
) {
  if (!hideExpected) return { shown: select ? diags.filter(select) : diags, hidden: undefined };
  let hidden = 0;
  const shown = diags.filter((d) => {
    if (select && !select(d)) return false;
    if (!d.expectation || d.severity !== "warning" || !d.code || !expectationTargets(d.code)) return true;
    hidden++;
    return false;
  });
  return { shown, hidden };
}

/** Strip authored bidi controls before applying the display context's own direction. */
export const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Keep word boundaries, script joiners and emoji tags. Drop non-whitespace
 * controls and invisible direction/spacing controls before folding whitespace.
 * JSON keeps the decoded excerpt. An empty result still means Expected. */
export function displayExpectationReason(reason = ""): string {
  return echoName(reason)
    .replaceAll(BIDI_CONTROLS, "")
    .replaceAll(/[^\P{Cc}\s\x85]|[\u200b\u2060-\u2065\u206a-\u206f\ufeff]/gu, "")
    .replace(/[\s\x85]+/gu, " ")
    .trim();
}

/** Use the diagnostic's own line table for the excerpt, including in a CR-only file. */
function lineBounds(source: string, line: number, offset: number): [number, number] {
  const starts = lineStartsOf(source);
  const start = starts[line - 1]!;
  const end = line < starts.length ? starts[line]! - 1 : source.length;
  // The excerpt of line 1 leaves out a leading byte-order mark, as `offsetToLineCol`'s `col` does.
  return [start === 0 && offset >= 1 && source.charCodeAt(0) === 0xfeff ? 1 : start, end];
}

function isReason(token: Token, i: number, tokens: Token[]): boolean {
  return (
    token.type === "string" &&
    tokens[i - 1]?.type === "ident" &&
    tokens[i - 1]!.value === "reason" &&
    tokens[i - 2]?.type === "ident" &&
    tokens[i - 3]?.type === "ident" &&
    tokens[i - 3]!.value === "expect"
  );
}

// A diagnostic on any statement can echo a reason on the same line, including
// an invalid target or a different warning. Locate the actual string tokens so
// comments and labels that look like prefixes remain untouched. Share the lexer
// result across a batch and only visit tokens overlapping the printed line.
function excerpt(source: string, line: number, span: Span, tokens?: Token[]) {
  // A 60k reason in a loop must not turn into a 60k source line per copy.
  // Keep at most one name's worth of context on either side of the location.
  const [start, end] = lineBounds(source, line, span.start);
  // A letter across either edge is kept whole.
  let ls = start;
  let le = end;
  if (tokens) {
    if (span.start - ECHO_NAME_MAX > start) ls = cutBack(source, span.start - ECHO_NAME_MAX, start);
    const edge = span.start + ECHO_NAME_MAX;
    if (edge < end) {
      le = cutBack(source, edge, ls);
      if (le < edge) le = Math.min(end, clusterEnd(source, le));
    }
  }
  let text = ls > start ? "…" : "";
  let caretStart = text.length + span.start - ls;
  let caretEnd = text.length + Math.min(span.end, le) - ls;
  let cursor = ls;
  if (tokens) {
    let lo = 3;
    let hi = tokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (tokens[mid]!.end <= ls) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < tokens.length && tokens[i]!.start < le; i++) {
      const token = tokens[i]!;
      if (!isReason(token, i, tokens)) continue;
      const from = Math.max(token.start + 1, ls);
      const to = Math.min(token.start + 1 + token.raw!.length, le);
      const shown = displayExpectationReason(source.slice(from, to));
      text += source.slice(cursor, from) + shown;
      cursor = to;
      const cut = (offset: number) => Math.max(0, Math.min(offset, to) - from - shown.length);
      caretStart -= cut(span.start);
      caretEnd -= cut(span.end);
    }
  }
  text += source.slice(cursor, le);
  if (le < end) text += "…";
  return { text, caretStart, caretLen: Math.max(1, caretEnd - caretStart) };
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
 * error[E_ROOM_SIZE]: Room "a" must have a positive size
 *   --> 2:1
 *   |
 * 2 | room id=a at (0,0) size 0x4000
 *   | ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
 * ```
 *
 * With no `span`, only the header line is produced.
 *
 * A diagnostic carrying `file` is measured in ANOTHER module's source (an imported
 * component's body — see {@link Diagnostic.file}), so `source` — the string this
 * function was handed — cannot be indexed for line/col or a source excerpt without
 * confidently pointing at the wrong text. That case prints `--> <file> [start..end]`
 * instead, no excerpt, matching the JSON projection's rule
 * ({@link import("./diagnostic-json.js").diagnosticToJson}: `file` present means no
 * `line`/`col`).
 */
export function formatDiagnostic(source: string, d: Diagnostic): string {
  return diagnosticFormatter(source)(d);
}

/** Share the token lookup for all the diagnostics of a CLI command. */
export function diagnosticFormatter(source: string): (d: Diagnostic) => string {
  const tokens = source.includes("expect") ? lex(source).tokens : undefined;
  const annotated = tokens?.some(isReason) ? tokens : undefined;
  return (d) => framedDiagnostic(source, d, annotated);
}

function framedDiagnostic(source: string, d: Diagnostic, tokens?: Token[]): string {
  const codeTag = d.code ? `[${d.code}]` : "";
  const header = `${d.severity}${codeTag}${d.expectation ? " (expected)" : ""}: ${d.message}`;
  const lines: string[] = [header];
  const reason = displayExpectationReason(d.expectation?.reason);
  if (reason) lines.push(`  = reason: ${reason}`);

  if (d.span && d.file !== undefined) {
    lines.push(` --> ${d.file} [${d.span.start}..${d.span.end}]`);
    for (const hint of d.hints ?? []) {
      lines.push(` = help: ${hint}`);
    }
  } else if (d.span) {
    const { line, col } = offsetToLineCol(source, d.span.start);
    const { text: srcLine, caretStart, caretLen } = excerpt(source, line, d.span, tokens);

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
    const { text: srcLine, caretStart, caretLen } = excerpt(source, line, rel.span, tokens);
    const gutter = String(line);
    const pad = " ".repeat(gutter.length);
    lines.push(`${pad} --> ${line}:${col}`);
    lines.push(`${gutter} | ${srcLine}`);
    lines.push(`${pad} | ${" ".repeat(caretStart)}${"-".repeat(caretLen)} note: ${rel.message}`);
  }

  return lines.join("\n");
}
