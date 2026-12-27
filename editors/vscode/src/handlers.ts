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
 * the document's TEXT (plus its uri, where an edit needs one) and returns the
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
  InlineCompletionTriggerKind,
  LSPErrorCodes,
  MarkupKind,
  ResponseError,
  TextDocumentSyncKind,
  type CodeAction,
  type CompletionItem,
  type Definition,
  type Hover,
  type InlineCompletionContext,
  type InlineCompletionItem,
  type Position,
  type Range,
  type ServerCapabilities,
  type SignatureHelp,
  type TextDocumentClientCapabilities,
  type TextEdit,
  type WorkspaceEdit,
} from "vscode-languageserver-protocol";
import { TextDocument } from "vscode-languageserver-textdocument";
import {
  codeDescription,
  type LspDiagnostic,
  lspDiagnostics,
  messageWithHints,
  positionToOffset,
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

/** A byte span in the source (the core's `Span`). */
export type Span = import("@chanmeng666/archlang", { with: { "resolution-mode": "import" }}).Span;
/** The slice of `@chanmeng666/archlang` this adapter uses: the core's own functions, by name. */
export type CoreLsp = Pick<
  Core,
  | "compile"
  | "hover"
  | "completion"
  | "definition"
  | "rename"
  | "renameOutcome"
  | "format"
  | "signatureHelp"
  | "codeActions"
  | "refactorActions"
  | "lint"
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
  codeActionProvider: { codeActionKinds: [CodeActionKind.QuickFix] },
};

export function serverCapabilities(client?: TextDocumentClientCapabilities): ServerCapabilities {
  return client?.inlineCompletion ? { ...SERVER_CAPABILITIES, inlineCompletionProvider: true } : SERVER_CAPABILITIES;
}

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
 * `fixes[].edits[].span` on it — addresses bytes of that module, not of the
 * document the editor has open. The core's `applyFixes` refuses such a fix for
 * exactly this reason (before v1.22 it did not, and an imported component's
 * off-wall-door fix rewrote the middle of the importer's `wall` statement); the
 * core's `codeActions`/`DiagnosticJson` projection, however, does NOT carry
 * `file`, so this adapter recovers it from `compile()`, which does.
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

/** How much of a name to read on either side of the caret, or offer inline. */
const NAME_REACH = 250;

// Inline requests can follow every keystroke. Bound the extra core analysis, candidate scan
// and response independently. Larger plans still have the regular completion list.
const MAX_INLINE_SOURCE = 32_768;
const MAX_INLINE_CANDIDATES = 1024;
const MAX_INLINE_MATCHES = 8;

/** The whole dotted name (`s1.landing`) at `offset`: what an accepted completion replaces, since the
 *  editor's own word stops at the dot. Undefined for any other word, which the editor finds itself. */
function dottedNameAt(text: string, offset: number): { start: number; end: number } | undefined {
  const before = /(?:[A-Za-z_]\w*\.)*\w*$/.exec(text.slice(Math.max(0, offset - NAME_REACH), offset))![0];
  const after = /^\w*(?:\.[A-Za-z_]\w*)*/.exec(text.slice(offset, offset + NAME_REACH))![0];
  if (!`${before}${after}`.includes(".") || before.length === NAME_REACH || after.length === NAME_REACH)
    return undefined;
  return { start: offset - before.length, end: offset + after.length };
}

/** The LSP request handlers, closed over the core language services. */
export interface Handlers {
  /** Advertised in the `initialize` response. */
  capabilities: ServerCapabilities;
  /**
   * With the document's `uri`, related spans come back as `relatedInformation` in that document.
   * `lint` (default true: the `archlang.lint.enabled` setting) adds the default ruleset's warnings,
   * so Problems lists what `archlang validate` lists.
   */
  diagnostics(text: string, uri?: string, opts?: { lint?: boolean }): LspDiagnostic[];
  hover(text: string, position: Position): Hover | null;
  completion(text: string, position: Position): CompletionItem[];
  inlineCompletion(text: string, position: Position, context: InlineCompletionContext): InlineCompletionItem[];
  definition(text: string, uri: string, position: Position): Definition | null;
  /** Null when nothing at `position` can be renamed; a `newName` that cannot stand there, or a
   *  room's or a wall's id whose rename the core refuses, throws the `ResponseError` that carries
   *  the reason to the editor. */
  rename(text: string, uri: string, position: Position, newName: string): WorkspaceEdit | null;
  formatting(text: string): TextEdit[];
  signatureHelp(text: string, position: Position): SignatureHelp | null;
  codeAction(text: string, uri: string, range: Range, only?: readonly string[], triggerKind?: number): CodeAction[];
}

/** Build the handler set over an injected core. Pure — no I/O, no connection. */
export function createHandlers(core: CoreLsp, client?: TextDocumentClientCapabilities): Handlers {
  const support = client?.publishDiagnostics;
  return {
    capabilities: serverCapabilities(client),

    diagnostics(text, uri, opts) {
      return lspDiagnostics(core.compile, text, uri, opts?.lint === false ? undefined : core.lint, support);
    },

    hover(text, position) {
      const h = core.hover(text, positionToOffset(text, position));
      if (!h) return null;
      return {
        contents: { kind: MarkupKind.Markdown, value: h.contents },
        range: h.span ? spanToRange(text, h.span) : undefined,
      };
    },

    completion(text, position) {
      const offset = positionToOffset(text, position);
      const name = dottedNameAt(text, offset);
      const range = name && spanToRange(text, name);
      return core.completion(text, offset).map((c) => ({
        label: c.label,
        ...(range ? { textEdit: { range, newText: c.label } } : {}),
        kind: COMPLETION_KIND[c.kind] ?? CompletionItemKind.Text,
        detail: c.detail,
        documentation: c.doc,
      }));
    },

    inlineCompletion(text, position, context) {
      // A selected popup item would need an extension of its own text with the same range.
      // We only finish a typed word. Leave the popup alone and avoid a second analysis of big files.
      if (!client?.inlineCompletion || context.selectedCompletionInfo || text.length > MAX_INLINE_SOURCE) return [];
      const doc = TextDocument.create("", "arch", 0, text);
      const offset = doc.offsetAt(position);
      if (!/[\w.]/.test(text[offset - 1] ?? "") || /[\w.]/.test(text[offset] ?? "")) return [];
      const end = doc.positionAt(offset);
      if (end.line !== position.line || end.character !== position.character) return [];

      // Use the core's token, including the dot in `s1.l`. Never eat the rest of a word.
      let from = offset;
      const items = core.completion(text, offset, undefined, (start, stop) => {
        if (stop === offset) from = start;
      });
      if (from === offset || offset - from >= NAME_REACH || items.length > MAX_INLINE_CANDIDATES) return [];
      const prefix = text.slice(from, offset);
      const automatic = context.triggerKind !== InlineCompletionTriggerKind.Invoked;
      const range = { start: doc.positionAt(from), end };
      const matches: InlineCompletionItem[] = [];
      for (const { label } of items) {
        if (!label.startsWith(prefix)) continue;
        // Automatic ghost text must be unambiguous. On explicit invocation allow cycling.
        if (automatic && (matches.length || label === prefix || label.length > NAME_REACH)) return [];
        if (label !== prefix && label.length <= NAME_REACH) matches.push({ insertText: label, range });
        if (matches.length === MAX_INLINE_MATCHES) break;
      }
      return matches;
    },

    definition(text, uri, position) {
      const span = core.definition(text, positionToOffset(text, position));
      return span ? { uri, range: spanToRange(text, span) } : null;
    },

    rename(text, uri, position, newName) {
      const offset = positionToOffset(text, position);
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
        changes: { [uri]: edits.map((e) => ({ range: spanToRange(text, e.span), newText: e.newText })) },
      };
    },

    formatting(text) {
      const formatted = core.format(text);
      // The formatter returns invalid source verbatim. Diagnostics already explain the error.
      if (formatted === text) return [];
      const newText = text.includes("\r\n") ? formatted.replace(/\n/g, "\r\n") : formatted;
      if (newText === text) return [];
      const end = TextDocument.create("", "arch", 0, text).positionAt(text.length);
      return [{ range: { start: { line: 0, character: 0 }, end }, newText }];
    },

    signatureHelp(text, position) {
      const sig = core.signatureHelp(text, positionToOffset(text, position));
      if (!sig) return null;
      return {
        signatures: [{ label: sig.label, parameters: sig.params.map((p) => ({ label: p })) }],
        activeSignature: 0,
        activeParameter: sig.activeParameter,
      };
    },

    codeAction(text, uri, range, only, triggerKind) {
      // The request range → source offsets (the conversion shared with rename).
      const span: Span = {
        start: positionToOffset(text, range.start),
        end: positionToOffset(text, range.end),
      };
      const editOf = (edits: { span: Span; newText: string }[]): WorkspaceEdit => ({
        changes: { [uri]: edits.map((e) => ({ range: spanToRange(text, e.span), newText: e.newText })) },
      });
      const quickfixes: CodeAction[] = [];
      if (kindWanted(CodeActionKind.QuickFix, only)) {
        const foreign = foreignDiagnostics(core, text);
        for (const a of core.codeActions(text, span)) {
          // NEVER offer an edit measured in another file (see foreignDiagnostics).
          const s = a.diagnostic.span;
          if (s && foreign.has(diagnosticKey(a.diagnostic.code, s[0], s[1]))) continue;
          // Second net: an out-of-range span is proof the edit was measured somewhere
          // else, whatever its provenance says.
          if (!editsAddressThisDocument(a, text)) continue;
          quickfixes.push({
            title: a.title,
            kind: CodeActionKind.QuickFix,
            isPreferred: a.isPreferred,
            diagnostics: a.diagnostic.span
              ? [
                  {
                    range: spanToRange(text, { start: a.diagnostic.span[0], end: a.diagnostic.span[1] }),
                    // As published (`lspDiagnostics`), so a client tying the fix to its marker by message still can.
                    message: messageWithHints(a.diagnostic),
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
