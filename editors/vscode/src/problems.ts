/** What Problems shows of each open document. Apart from `server.ts`, which starts a connection when loaded. */

import type { Diagnostic, PublishDiagnosticsParams } from "vscode-languageserver/node";

interface OpenDocument {
  uri: string;
  version: number;
  getText(): string;
}

/**
 * `publish` checks a document and sends what it found; `clear` empties a closed one's list, since the
 * client keeps what was last sent. `check` may still be loading when the document closes, or is
 * closed and opened again: then nothing is sent for the document that is gone.
 */
export function problems<D extends OpenDocument>(
  documents: { get(uri: string): D | undefined },
  check: () => Promise<(text: string, uri: string) => Diagnostic[]>,
  send: (params: PublishDiagnosticsParams) => void,
): { publish(doc: D): Promise<void>; clear(doc: D): void } {
  return {
    async publish(doc) {
      const diagnostics = await check();
      if (documents.get(doc.uri) !== doc) return;
      // TextDocuments updates in place. Read the version and text together after the await
      // so the offsets in data.fixes always refer to the version we publish.
      send({ uri: doc.uri, version: doc.version, diagnostics: diagnostics(doc.getText(), doc.uri) });
    },
    clear: (doc) => send({ uri: doc.uri, version: doc.version, diagnostics: [] }),
  };
}
