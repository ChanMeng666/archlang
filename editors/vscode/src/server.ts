/**
 * ArchLang language server (LSP). Publishes diagnostics and provides hover,
 * completion, go-to-definition, rename, formatting, and signature help for open .arch
 * documents. Runs as a separate Node process spawned by the extension client
 * (node-IPC), and also speaks `--stdio` — `createConnection` picks the transport
 * off argv, which is what lets an integration test drive the real bundle.
 *
 * This file is PLUMBING ONLY: it creates the connection, owns the document
 * store, and forwards each request to `handlers.ts` — where all the logic lives,
 * dependency-injected and unit-tested without a transport. The zero-dep core is
 * ESM-only, so it is pulled in via a dynamic import (CJS-safe).
 */
import {
  createConnection,
  TextDocuments,
  ProposedFeatures,
  type InitializeResult,
  type TextDocumentClientCapabilities,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { problems } from "./problems.js";
import { createHandlers, serverCapabilities, type Handlers } from "./handlers.js";

/**
 * The core version esbuild bundled into this file, injected by `esbuild.mjs` as
 * a `define` read from the resolved `@chanmeng666/archlang` package.json. It is
 * reported as `serverInfo.version` (so a client — or a test — can ask the running
 * server which core it carries) and is what proves a rebuilt bundle actually
 * picked up a new core, instead of shipping a stale one.
 *
 * This file only ever runs BUNDLED (it is the extension's LSP entry point), so
 * the define is always in force; there is deliberately no runtime fallback that
 * could mask a build which forgot to stamp one.
 */
declare const __CORE_VERSION__: string;
const ARCHLANG_CORE_VERSION: string = __CORE_VERSION__;

let client: TextDocumentClientCapabilities | undefined;
let handlers: Promise<Handlers> | null = null;
function getHandlers(): Promise<Handlers> {
  handlers ??= import("@chanmeng666/archlang").then((core) => createHandlers(core, client));
  return handlers;
}

const connection = createConnection(ProposedFeatures.all);
const documents = new TextDocuments(TextDocument);

/**
 * The `archlang.lint.enabled` setting (RM9.53): whether Problems carries the lint warnings
 * `archlang validate` reports, beside the compile's. On unless the client says otherwise: the
 * extension sends it as `initializationOptions.lint` and then as `didChangeConfiguration`
 * (`synchronize.configurationSection: "archlang"`), which re-publishes every open document.
 */
let lintEnabled = true;
const lintSetting = (v: unknown): boolean => v !== false;

// Synchronous on purpose: capabilities depend only on the client, so the
// handshake never waits on the core's dynamic import.
connection.onInitialize((params): InitializeResult => {
  client = params.capabilities.textDocument;
  const opts = params.initializationOptions as { lint?: unknown } | undefined;
  lintEnabled = lintSetting(opts?.lint);
  return {
    capabilities: serverCapabilities(client),
    serverInfo: { name: "archlang-language-server", version: ARCHLANG_CORE_VERSION },
  };
});

const { publish, clear } = problems(
  documents,
  async () => {
    const h = await getHandlers();
    return (text, uri) => h.diagnostics(text, uri, { lint: lintEnabled });
  },
  (params) => void connection.sendDiagnostics(params),
);

documents.onDidChangeContent((e) => {
  void publish(e.document);
});

documents.onDidClose((e) => clear(e.document));

connection.onDidChangeConfiguration((change) => {
  const settings = change.settings as { archlang?: { lint?: { enabled?: unknown } } } | undefined;
  // A notification without the section says nothing about it: keep the setting as it is.
  if (settings?.archlang === undefined) return;
  const next = lintSetting(settings.archlang.lint?.enabled);
  if (next === lintEnabled) return;
  lintEnabled = next;
  for (const doc of documents.all()) void publish(doc);
});

/** Run `fn` against the open document's text, or return `fallback` if it is gone. */
async function withDoc<T>(uri: string, fallback: T, fn: (h: Handlers, text: string) => T): Promise<T> {
  const doc = documents.get(uri);
  if (!doc) return fallback;
  return fn(await getHandlers(), doc.getText());
}

connection.onHover((p) => withDoc(p.textDocument.uri, null, (h, t) => h.hover(t, p.position)));

connection.onCompletion((p) => withDoc(p.textDocument.uri, [], (h, t) => h.completion(t, p.position)));

connection.languages.inlineCompletion.on((p, token) =>
  withDoc(p.textDocument.uri, [], (h, t) =>
    token.isCancellationRequested ? [] : h.inlineCompletion(t, p.position, p.context),
  ),
);

connection.onDefinition((p) =>
  withDoc(p.textDocument.uri, null, (h, t) => h.definition(t, p.textDocument.uri, p.position)),
);

connection.onRenameRequest((p) =>
  withDoc(p.textDocument.uri, null, (h, t) => h.rename(t, p.textDocument.uri, p.position, p.newName)),
);

connection.onDocumentFormatting((p) => withDoc(p.textDocument.uri, [], (h, t) => h.formatting(t)));

connection.onCodeAction((p) =>
  withDoc(p.textDocument.uri, [], (h, t) =>
    h.codeAction(t, p.textDocument.uri, p.range, p.context.only, p.context.triggerKind),
  ),
);

connection.onSignatureHelp((p) => withDoc(p.textDocument.uri, null, (h, t) => h.signatureHelp(t, p.position)));

documents.listen(connection);
connection.listen();
