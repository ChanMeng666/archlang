/**
 * The ArchLang language server's HANDLER LOGIC, extracted from the connection
 * wiring (`server.ts`) so it can be unit-tested without an LSP transport.
 *
 * Same dependency-injection shape as `diagnostics.ts`: every core language
 * service is passed in ({@link CoreLsp}) rather than imported, so a test can
 * hand in the real (ESM-only) core through vitest's alias — or a stub, to drive
 * a branch the real core cannot reach. LSP *types and enums* are imported (they
 * are plain data from `vscode-languageserver-protocol`), but nothing here knows
 * about a `Connection`, a `TextDocuments` store, or a process: a handler takes
 * the open document or its text (plus its uri for edits) and returns the
 * LSP payload. `server.ts` is then pure plumbing.
 *
 * The one job of this layer is the conversion the core deliberately does not do:
 * source offsets ↔ LSP line/character positions. Everything semantic lives in
 * the core (`src/lsp.ts`).
 */
import {
  CodeActionKind,
  CodeActionTriggerKind,
  CompletionItemKind,
  LSPErrorCodes,
  MarkupKind,
  ResponseError,
  TextDocumentSyncKind,
  type CodeAction,
  type CompletionItem,
  type Definition,
  type Hover,
  type Position,
  type Range,
  type ServerCapabilities,
  type SignatureHelp,
  type TextDocumentClientCapabilities,
  type TextEdit,
  type WorkspaceEdit,
} from "vscode-languageserver-protocol";
import type { TextDocument } from "vscode-languageserver-textdocument";
import {
  codeDescription,
  documentOf,
  type LspDiagnostic,
  lspDiagnostics,
  messageWithHints,
  publishableFixes,
  spanToRange,
} from "./diagnostics.js";

// Type-only references into the (ESM) core from this CJS module. The adapter's view of the core
// is DERIVED from the core's own declarations, never retyped: `CoreLsp` here and `CompileFn` in
// `diagnostics.ts` (whose `Diagnostic` is the core's), so a changed core signature or a renamed
// field is a compile error here and in `server.ts`, which hands the real module in uncast. No
// cast is left on this seam in src/; the one cast is the `compileReturning` stub helper in
// `test/handlers.test.ts`, whose stubs return only `diagnostics`. Typing the icon map
// Record<CompletionKind, …> likewise makes a newly added completion kind a compile error, not a
// silent fallback-to-Text icon.
type Core = typeof import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }});
type CoreCompletionKind = import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }}).CompletionKind;

/** A UTF-16 span in the source (the core's `Span`). */
export type Span = import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }}).Span;
/** The slice of `@chanmeng666/archlang` this adapter uses: services and room-edge vocabulary. */
export type CoreLsp = Pick<
  Core,
  | "ROOM_EDGES"
  | "COMPASS_DIRECTIONS"
  | "compile"
  | "hover"
  | "completion"
  | "definition"
  | "rename"
  | "renameOutcome"
  | "formatChecked"
  | "signatureHelp"
  | "codeActions"
  | "refactorActions"
  | "lint"
  | "displayExpectationReason"
>;
/** A core quickfix code action (what the core `codeActions` returns). */
export type CoreCodeAction = ReturnType<CoreLsp["codeActions"]>[number];
/** A core refactor action (what the core `refactorActions` returns): a `reroll` suggestion,
 *  bound to no diagnostic. */
export type CoreRefactorAction = ReturnType<CoreLsp["refactorActions"]>[number];

/** Core completion kind → the editor's icon enum. Total by construction. */
export const COMPLETION_KIND: Record<CoreCompletionKind, CompletionItemKind> = {
  keyword: CompletionItemKind.Keyword,
  element: CompletionItemKind.Class,
  variable: CompletionItemKind.Variable,
  function: CompletionItemKind.Function,
  component: CompletionItemKind.Module,
  enum: CompletionItemKind.EnumMember,
};

/** What the server advertises in its `initialize` response. */
export const SERVER_CAPABILITIES: ServerCapabilities = {
  textDocumentSync: TextDocumentSyncKind.Incremental,
  hoverProvider: true,
  definitionProvider: true,
  renameProvider: true,
  documentFormattingProvider: true,
  completionProvider: { resolveProvider: false, triggerCharacters: [" "] },
  signatureHelpProvider: { triggerCharacters: ["(", ","] },
  codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix, CodeActionKind.RefactorRewrite] },
};

/**
 * Identity of the diagnostic a core code action was built from. `code + span` is
 * enough: the core builds one action per fix of one diagnostic, and two
 * diagnostics sharing a code AND a span are the same finding.
 */
const diagnosticKey = (code: string | undefined, start: number, end: number): string =>
  `${code ?? ""}\u0000${start}\u0000${end}`;

/**
 * The set of diagnostics whose spans are measured in ANOTHER file.
 *
 * A component's body statements carry spans into the module they were WRITTEN
 * in, so a diagnostic raised inside an `import`ed component — and every
 * `fixes[].edits[].span` on it — indexes the text of that module, not of the
 * document the editor has open. The core's `applyFixes` refuses such a fix for
 * exactly this reason (before v1.22 it did not, and an imported component's
 * off-wall-door fix rewrote the middle of the importer's `wall` statement); the
 * adapter checks the original compile diagnostics even if a projection omits
 * `file`. The core also checks diagnostic and fix provenance before projection.
 *
 * Today this can never fire: the core's `codeActions(source, range)` takes no
 * `World`, so an `import` never links and no `file`-bearing diagnostic reaches
 * it. It is a guard on the seam, not a workaround — the day the language server
 * learns to resolve imports, a quickfix must not splice another file's offsets
 * into the open one.
 */
function foreignDiagnostics(core: CoreLsp, text: string): Set<string> {
  const foreign = new Set<string>();
  for (const d of core.compile(text).diagnostics) {
    if (d.file !== undefined && d.span) foreign.add(diagnosticKey(d.code, d.span.start, d.span.end));
  }
  return foreign;
}

/** Does every edit of `action` address bytes of THIS document? */
const editsAddressThisDocument = (action: CoreCodeAction | CoreRefactorAction, text: string): boolean =>
  action.edits.every((e) => e.span.start >= 0 && e.span.start <= e.span.end && e.span.end <= text.length);

/** Is `kind` requested by an LSP `CodeActionContext.only` list? Absent `only`
 *  wants everything. An entry matches `kind` exactly, or as an ANCESTOR in the
 *  dotted hierarchy (`"refactor"` wants `"refactor.rewrite"`), as LSP defines it. */
const kindWanted = (kind: string, only: readonly string[] | undefined): boolean =>
  only === undefined || only.some((o) => o === kind || kind.startsWith(`${o}.`));

/** Does `only` explicitly ask for a refactor kind (`"refactor"` or a
 *  `"refactor."`-prefixed one, e.g. `"refactor.rewrite"`)? */
const asksForRefactor = (only: readonly string[] | undefined): boolean =>
  !!only && only.some((o) => o === "refactor" || o.startsWith("refactor."));

/**
 * Does this request earn a call to the core's `refactorActions`?
 *
 * `reroll` (behind the `refactor.rewrite` kind) is the expensive call: it
 * compiles/describes/lints a twin for every candidate touching the range, so
 * an AUTOMATIC request — VS Code's lightbulb re-asking on every cursor/
 * selection move, with no user action — must never trigger it, or the
 * single-threaded server stalls on a large plan for exactly the case that
 * happens on every keystroke. Only two things earn a reroll call, and only
 * when `only` admits `refactor.rewrite` at all: the user explicitly INVOKED
 * code actions (Ctrl+. / the refactor menu — `triggerKind === Invoked`), or
 * the request's own `only` already names a refactor kind (an explicit ask,
 * honoured regardless of trigger). Anything else — an Automatic trigger, or
 * no trigger kind at all (a client that doesn't send one, which this treats as
 * the safe default) — never calls `refactorActions`, rather than running it
 * and filtering the result away afterward.
 */
function wantsRefactor(only: readonly string[] | undefined, triggerKind: number | undefined): boolean {
  if (!kindWanted(CodeActionKind.RefactorRewrite, only)) return false;
  return triggerKind === CodeActionTriggerKind.Invoked || asksForRefactor(only);
}

/** How much of a line is read on each side of the caret for the name there. */
const NAME_REACH = 250;

/** Look back through blank and comment lines. A quoted label on the
 * selector's line can contain its own # or an escaped quote. */
function followsEdgeSelector(text: string, end: number): boolean {
  while (end > 0) {
    let start = end;
    while (start > 0 && text[start - 1] !== "\n" && text[start - 1] !== "\r") start--;
    let quoted = false;
    let i = start;
    for (; i < end; i++) {
      if (quoted && text[i] === "\\") i++;
      else if (text[i] === '"') quoted = !quoted;
      else if (!quoted && text[i] === "#") break;
    }
    const line = text.slice(start, i).trimEnd();
    if (line) return /\b(?:against|on)$/.test(line);
    end = start - 1;
  }
  return false;
}

/** The whole dotted name (`s1.landing`) at `offset`: what an accepted completion replaces, since the
 *  editor's own word stops at the dot. Undefined for any other word, which the editor finds itself. */
function dottedNameAt(text: string, offset: number): { start: number; end: number } | undefined {
  const before = /(?:[A-Za-z_]\w*\.)*\w*$/.exec(text.slice(Math.max(0, offset - NAME_REACH), offset))![0];
  const after = /^\w*(?:\.[A-Za-z_]\w*)*/.exec(text.slice(offset, offset + NAME_REACH))![0];
  if (!`${before}${after}`.includes(".") || before.length === NAME_REACH || after.length === NAME_REACH)
    return undefined;
  return { start: offset - before.length, end: offset + after.length };
}

type Source = string | TextDocument;
type LintDiagnostics = ReturnType<CoreLsp["lint"]>;

/** The LSP request handlers, closed over the core language services. */
export interface Handlers {
  /** Advertised in the `initialize` response. */
  capabilities: ServerCapabilities;
  /**
   * With the document's `uri`, related spans come back as `relatedInformation` in that document.
   * `lint` (default true: the `archlang.lint.enabled` setting) adds the default ruleset's warnings,
   * so Problems lists what `archlang validate` lists.
   */
  diagnostics(source: Source, uri?: string, opts?: { lint?: boolean }): LspDiagnostic[];
  hover(source: Source, position: Position): Hover | null;
  completion(source: Source, position: Position): CompletionItem[];
  definition(source: Source, uri: string, position: Position): Definition | null;
  /** Null when nothing at `position` can be renamed; a `newName` that cannot stand there, or a
   *  room's or a wall's id whose rename the core refuses, throws the `ResponseError` that carries
   *  the reason to the editor. */
  rename(source: Source, uri: string, position: Position, newName: string): WorkspaceEdit | null;
  formatting(source: Source): TextEdit[];
  signatureHelp(source: Source, position: Position): SignatureHelp | null;
  codeAction(
    source: Source,
    uri: string,
    range: Range,
    only?: readonly string[],
    triggerKind?: number,
    opts?: { lint?: boolean },
  ): CodeAction[];
}

/** Build the handler set over an injected core. No I/O or connection. */
export function createHandlers(core: CoreLsp, client?: TextDocumentClientCapabilities): Handlers {
  const support = { ...client?.publishDiagnostics, displayReason: core.displayExpectationReason };
  const edges = new Set<string>([...core.ROOM_EDGES, ...core.COMPASS_DIRECTIONS]);
  // The server updates a document in place. Never trust fixes echoed by the client or
  // reuse a report after a change or a close/reopen, even if the URI is identical.
  const published = new WeakMap<TextDocument, { version: number; text: string; fixes: LintDiagnostics }>();
  return {
    capabilities: SERVER_CAPABILITIES,

    diagnostics(source, uri, opts) {
      const doc = documentOf(source);
      const lint = (text: string) => {
        const diagnostics = core.lint(text, { includeExpectationReason: true });
        published.set(doc, {
          version: doc.version,
          text,
          fixes: diagnostics.filter((d) => !d.expectation && d.fixes?.length),
        });
        return diagnostics;
      };
      if (opts?.lint === false) published.delete(doc);
      return lspDiagnostics(core.compile, doc, uri, opts?.lint === false ? undefined : lint, support);
    },

    hover(source, position) {
      const doc = documentOf(source);
      const text = doc.getText();
      const h = core.hover(text, doc.offsetAt(position));
      if (!h) return null;
      return {
        contents: { kind: MarkupKind.Markdown, value: h.contents },
        range: h.span ? spanToRange(doc, h.span) : undefined,
      };
    },

    completion(source, position) {
      const doc = documentOf(source);
      const text = doc.getText();
      const offset = doc.offsetAt(position);
      // Use the core's token span even when the old suffix extends beyond NAME_REACH.
      let word: Span | undefined;
      let reference: Span | undefined;
      let edge: number | undefined;
      const items = core.completion(text, offset, undefined, (start, end) => {
        word = { start, end };
        const dot = text.slice(start, end).lastIndexOf(".");
        if (dot < 0 || !followsEdgeSelector(text, start)) return;
        reference = { start, end };
        if (edges.has(text.slice(start + dot + 1, end))) edge = start + dot;
      });
      // Keep the editor's existing handling of other names, including dotted
      // expressions in string interpolations where the core sees only one word.
      const name = reference ?? dottedNameAt(text, offset);
      const range = name && spanToRange(doc, name);
      // Only a real edge splits a dotted name. A wall in the same list and a
      // stair's entire `s1.landing` still replace the full reference.
      const suffix = name && edge !== undefined ? text.slice(edge, name.end) : "";
      const roomRange =
        name && edge !== undefined && offset <= edge && spanToRange(doc, { start: name.start, end: edge });
      return items.map((c) => {
        const item: CompletionItem = {
          label: c.label,
          kind: COMPLETION_KIND[c.kind] ?? CompletionItemKind.Text,
          detail: c.detail,
          documentation: c.doc,
        };
        // A complete clause replaces the entire word even when the caret is in its middle.
        if (c.insertText) {
          if (word) item.textEdit = { range: spanToRange(doc, word), newText: c.insertText };
          else item.insertText = c.insertText;
        } else if (range && name) {
          // The core distinguishes room and wall ids by their declaration detail.
          // An LSP completion edit must contain the caret, even inside the suffix.
          if (edge !== undefined && c.detail?.startsWith("room · ")) {
            item.textEdit = roomRange ? { range: roomRange, newText: c.label } : { range, newText: c.label + suffix };
          } else item.textEdit = { range, newText: c.label };
        }
        return item;
      });
    },

    definition(source, uri, position) {
      const doc = documentOf(source);
      const text = doc.getText();
      const span = core.definition(text, doc.offsetAt(position));
      return span ? { uri, range: spanToRange(doc, span) } : null;
    },

    rename(source, uri, position, newName) {
      const doc = documentOf(source);
      const text = doc.getText();
      const offset = doc.offsetAt(position);
      // A room's or a wall's id is refused with the core's own reason (RM9.53).
      const out = core.renameOutcome(text, offset, newName);
      if (out && "refused" in out) throw new ResponseError(LSPErrorCodes.RequestFailed, `Not renamed: ${out.refused}.`);
      const edits = out?.edits;
      if (!edits) {
        // The symbol takes its own name back, so the new name is what was refused: say why.
        const own = /\w*$/.exec(text.slice(0, offset))![0] + /^\w*/.exec(text.slice(offset))![0];
        if (own === "" || !core.rename(text, offset, own)) return null;
        throw new ResponseError(
          LSPErrorCodes.RequestFailed,
          `"${newName}" cannot be a name here: a name is letters, digits and _, does not start with a digit, and is no word ArchLang reads for itself where "${own}" is written.`,
        );
      }
      return {
        changes: { [uri]: edits.map((e) => ({ range: spanToRange(doc, e.span), newText: e.newText })) },
      };
    },

    formatting(source) {
      const doc = documentOf(source);
      const text = doc.getText();
      const {
        formatted: newText,
        refusal,
        diagnostics,
        lineEndingConflict,
      } = core.formatChecked(text, {
        preserveLineEndings: true,
      });
      if (lineEndingConflict) return [];
      // Syntax errors already appear in Problems. A valid document has no
      // such diagnostic when its formatted text would be read differently.
      if (refusal === "readback") throw new ResponseError(LSPErrorCodes.RequestFailed, diagnostics[0]!.message);
      if (newText === text) return [];
      const end = doc.positionAt(text.length);
      return [{ range: { start: { line: 0, character: 0 }, end }, newText }];
    },

    signatureHelp(source, position) {
      const doc = documentOf(source);
      const text = doc.getText();
      const sig = core.signatureHelp(text, doc.offsetAt(position));
      if (!sig) return null;
      return {
        signatures: [{ label: sig.label, parameters: sig.params.map((p) => ({ label: p })) }],
        activeSignature: 0,
        activeParameter: sig.activeParameter,
      };
    },

    codeAction(source, uri, range, only, triggerKind, opts) {
      const doc = documentOf(source);
      const text = doc.getText();
      // The request range → source offsets (the conversion shared with rename).
      const span: Span = {
        start: doc.offsetAt(range.start),
        end: doc.offsetAt(range.end),
      };
      const editOf = (edits: { span: Span; newText: string }[]): WorkspaceEdit => ({
        changes: { [uri]: edits.map((e) => ({ range: spanToRange(doc, e.span), newText: e.newText })) },
      });
      const quickfixes: CodeAction[] = [];
      if (kindWanted(CodeActionKind.QuickFix, only)) {
        const foreign = foreignDiagnostics(core, text);
        // An automatic lightbulb never runs lint. An explicit request may arrive
        // before publication, in which case it can check this version once.
        let findings: LintDiagnostics | undefined;
        if (opts?.lint !== false) {
          const cached = published.get(doc);
          if (cached?.version === doc.version && cached.text === text) findings = cached.fixes;
          else if (triggerKind === CodeActionTriggerKind.Invoked)
            findings = core.lint(text, { includeExpectationReason: true });
        }
        // Charge only groups in this selection. A long file must still offer its
        // last fix, even if the diagnostic data allowance ran out on the first page.
        const fits = publishableFixes(text.length, support.displayReason);
        let omitted = false;
        const lint = findings?.filter((d) => {
          // An explicit request can run lint before we have a cached publication.
          if (d.expectation) return false;
          if (d.file !== undefined || !d.fixes?.length || !d.span || d.span.start > span.end || d.span.end < span.start)
            return false;
          if (fits(d.fixes, d)) return true;
          omitted = true;
          return false;
        });
        for (const a of core.codeActions(text, span, lint)) {
          // NEVER offer an edit measured in another file (see foreignDiagnostics).
          const s = a.diagnostic.span;
          if (a.diagnostic.file !== undefined || (s && foreign.has(diagnosticKey(a.diagnostic.code, s[0], s[1]))))
            continue;
          // Second net: an out-of-range span is proof the edit was measured somewhere
          // else, whatever its provenance says.
          if (!editsAddressThisDocument(a, text)) continue;
          quickfixes.push({
            title: a.title,
            kind: CodeActionKind.QuickFix,
            isPreferred: a.isPreferred && !omitted,
            diagnostics: a.diagnostic.span
              ? [
                  {
                    range: spanToRange(doc, { start: a.diagnostic.span[0], end: a.diagnostic.span[1] }),
                    // As published (`lspDiagnostics`), so a client tying the fix to its marker by message still can.
                    message: messageWithHints(a.diagnostic, support.displayReason),
                    code: a.diagnostic.code,
                    codeDescription: codeDescription(a.diagnostic.code, support),
                    severity: a.diagnostic.severity === "error" ? 1 : 2,
                  },
                ]
              : undefined,
            edit: editOf(a.edits),
          });
        }
      }
      // `wantsRefactor` decides whether the core's expensive `refactorActions` runs at
      // all, so an AUTOMATIC trigger (the lightbulb re-asking on every cursor move)
      // never calls `reroll`; see its own doc comment. A refactor carries no diagnostic
      // (it cannot be a foreign-module quickfix), so only the in-document guard applies,
      // and it is never preferred — nothing is WRONG with the source it rewrites.
      const refactors: CodeAction[] = [];
      if (wantsRefactor(only, triggerKind)) {
        for (const a of core.refactorActions(text, span)) {
          if (!editsAddressThisDocument(a, text)) continue;
          refactors.push({
            title: a.title,
            kind: CodeActionKind.RefactorRewrite,
            isPreferred: false,
            edit: editOf(a.edits),
          });
        }
      }
      return [...quickfixes, ...refactors];
    },
  };
}
