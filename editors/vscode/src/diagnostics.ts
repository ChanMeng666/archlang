/**
 * Maps ArchLang's compiler diagnostics to LSP-shaped diagnostics.
 *
 * Pure and dependency-injected (the compile function is passed in) so it carries
 * no `vscode-languageserver` import — the core test suite can exercise it
 * directly, and the LSP server (server.ts) adapts the result to the real
 * `Diagnostic` type (structurally identical).
 */

import { TextDocument } from "vscode-languageserver-textdocument";

/** LSP DiagnosticSeverity numeric codes. */
export const Severity = { Error: 1, Warning: 2, Information: 3, Hint: 4 } as const;

export interface LspPosition {
  line: number; // 0-based
  character: number; // 0-based
}
export interface LspRange {
  start: LspPosition;
  end: LspPosition;
}
/** An LSP `DiagnosticRelatedInformation`: a location in a document, and what it says there. */
export interface LspRelatedInformation {
  location: { uri: string; range: LspRange };
  message: string;
}
export interface LspDiagnostic {
  range: LspRange;
  /** One of {@link Severity}: the LSP `DiagnosticSeverity` codes, so the result IS an LSP `Diagnostic`. */
  severity: (typeof Severity)[keyof typeof Severity];
  message: string;
  code?: string;
  source: string;
  codeDescription?: { href: string };
  /** Opaque LSP data. As in the core, edits use UTF-16 offsets into this version of the document. */
  data?: { fixes: Fixes };
  /**
   * The diagnostic's related spans (`Diagnostic.relatedSpans`: an id's first declaration, the
   * `place` behind an instance), each a location in the document `uri` names. Present only when
   * a `uri` was passed and the diagnostic carries a related span measured in this document; a
   * span that names another `file` is left out, since it addresses that module's bytes.
   */
  relatedInformation?: LspRelatedInformation[];
}

/**
 * The core's `compile`, typed from the core's own declarations (a type-only reference from this
 * CJS module into the ESM core), so a renamed or reshaped field of its `Diagnostic` (`span`,
 * `severity`, `file`, …) is a compile error here, not a silent miss. `file` is the module `span`
 * is measured in when that is NOT the compiled source (the defect lives inside an `import`ed
 * component); `handlers.ts` reads it to refuse a quickfix whose edits address another file (see
 * its `foreignDiagnostics`).
 */
export type CompileFn = typeof import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }}).compile;

/**
 * The core's `lint`, typed from its declarations like {@link CompileFn}: the default ruleset's
 * warnings, the second half of what `archlang validate` reports (RM9.53).
 */
export type LintFn = typeof import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }}).lint;

type Fixes = NonNullable<ReturnType<CompileFn>["diagnostics"][number]["fixes"]>;

type DisplayReason = typeof import("@chanmeng666/archlang", { with: {
  "resolution-mode": "import",
}}).displayExpectationReason;

interface DiagnosticOptions {
  displayReason?: DisplayReason;
  codeDescriptionSupport?: boolean;
  dataSupport?: boolean;
}

/**
 * Built-in compile and lint codes are catalogued by contract. The site publishes docs/error-codes.md
 * at /errors and VitePress turns underscores into hyphens. Keep other text out of the URL.
 */
export function codeDescription(code: string | undefined, support?: DiagnosticOptions) {
  if (support?.codeDescriptionSupport && code && /^[EW]_[A-Z0-9]+(?:_[A-Z0-9]+)*$/.test(code))
    return { href: `https://archlang.uk/errors#${code.toLowerCase().replaceAll("_", "-")}` };
  return undefined;
}

/**
 * Fix data travels both ways on the wire. Bound the extra metadata across one publication,
 * charging each alternative and edit before attaching anything. Never send a partial choice,
 * a partial multi-edit fix or offsets from another file. Quick fixes use server results
 * for the current document, even when the client sends back stale or modified data.
 */
export function publishableFixes(documentLength: number, displayReason?: DisplayReason) {
  let items = 1024;
  let units = 32_768;
  return (fixes: Fixes, marker?: Marker): boolean => {
    // A rejected group leaves both allowances available to later diagnostics.
    let groupItems = fixes.length;
    let groupUnits = 0;
    if (groupItems > items) return false;
    // Each action echoes the marker. Diagnostic data itself only adds the fixes.
    if (marker) {
      let length = marker.message.length + expectationLabel(marker, displayReason).length;
      for (const hint of marker.hints ?? []) length += "\nhelp: ".length + hint.length;
      groupUnits += length * fixes.length;
    }
    for (const fix of fixes) {
      groupItems += fix.edits.length;
      groupUnits += fix.title.length + (fix.fixId?.length ?? 0);
      if (fix.file !== undefined || !fix.edits.length || groupItems > items || groupUnits > units) return false;
      for (const { span, newText } of fix.edits) {
        groupUnits += newText.length;
        if (groupUnits > units || !(span.start >= 0 && span.start <= span.end && span.end <= documentLength))
          return false;
      }
    }
    items -= groupItems;
    units -= groupUnits;
    return true;
  };
}

interface Marker {
  message: string;
  hints?: readonly string[];
  expectation?: { reason?: string };
}

function expectationLabel(d: Marker, displayReason?: DisplayReason): string {
  if (!d.expectation) return "";
  const reason = displayReason?.(d.expectation.reason);
  return `Expected${reason ? ` (${reason})` : ""} — `;
}

/**
 * A diagnostic's message as the editor shows it: the message, then each hint on its own line,
 * `help: <hint>`, the words `archlang validate` prints after `= ` (`formatDiagnostic`), so an
 * `E_UNKNOWN_REF` carries the CLI's "did you mean" (RM9.53).
 */
export function messageWithHints(d: Marker, displayReason?: DisplayReason): string {
  return [expectationLabel(d, displayReason) + d.message, ...(d.hints ?? []).map((h) => `help: ${h}`)].join("\n");
}

/** The server already has a line index. A standalone request builds one at most once. */
export function documentOf(source: string | TextDocument): TextDocument {
  return typeof source === "string" ? TextDocument.create("", "arch", 0, source) : source;
}

export function offsetToPosition(text: string, offset: number): LspPosition {
  return documentOf(text).positionAt(offset);
}

/** LSP range for a UTF-16 span. */
export function spanToRange(doc: TextDocument, span: { start: number; end: number }): LspRange {
  return { start: doc.positionAt(span.start), end: doc.positionAt(span.end) };
}

/** Widen a point only when there is another character on this line. */
function visibleRange(doc: TextDocument, span: { start: number; end: number } | undefined): LspRange {
  const { start, end } = spanToRange(doc, span ?? { start: 0, end: 0 });
  if (
    end.line === start.line &&
    end.character === start.character &&
    start.character < doc.getLineRange(start.line).end.character
  )
    return { start, end: { ...start, character: start.character + 1 } };
  return { start, end };
}

/**
 * Compile `text` and return its diagnostics in LSP shape. With the document's `uri`, a diagnostic's
 * related spans become `relatedInformation` (card AF1); without it there is no location to name.
 * With `lint`, the default ruleset's warnings follow the compile's, in the order `archlang
 * validate` lists them (compile, then lint); `lint()` is silent on a plan that does not resolve, as
 * there. Each message carries its hints ({@link messageWithHints}).
 */
export function lspDiagnostics(
  compile: CompileFn,
  source: string | TextDocument,
  uri?: string,
  lint?: LintFn,
  options?: DiagnosticOptions,
): LspDiagnostic[] {
  const doc = documentOf(source);
  const text = doc.getText();
  const { diagnostics } = compile(text, { noCache: true });
  const all = lint
    ? [...diagnostics, ...lint(text).filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? ""))]
    : diagnostics;
  const canSend = options?.dataSupport && publishableFixes(text.length);
  return all.map((d) => {
    const out: LspDiagnostic = {
      range: visibleRange(doc, d.span),
      severity: d.severity === "error" ? Severity.Error : d.expectation ? Severity.Hint : Severity.Warning,
      message: messageWithHints(d, options?.displayReason),
      code: d.code,
      source: "archlang",
    };
    const link = codeDescription(d.code, options);
    if (link) out.codeDescription = link;
    if (canSend && !d.expectation && d.file === undefined && d.fixes?.length && canSend(d.fixes))
      out.data = { fixes: d.fixes };
    if (uri !== undefined) {
      // A span naming another `file` (`RelatedSpan.file`) addresses that module's bytes, not this
      // document's. Read through `in`, so the adapter also typechecks against a built core older than
      // the field (a worktree whose `node_modules` is a junction resolves the primary's `dist/`).
      const related = (d.relatedSpans ?? [])
        .filter((r) => !("file" in r && r.file !== undefined))
        .map((r) => ({ location: { uri, range: visibleRange(doc, r.span) }, message: r.message }));
      if (related.length) out.relatedInformation = related;
    }
    return out;
  });
}
