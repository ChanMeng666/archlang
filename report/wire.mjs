import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { TextDocument } from "vscode-languageserver-textdocument";
import protocol from "vscode-languageserver-protocol/node.js";

export function fixture(id) {
  const url = new URL("./cases/" + id + ".arch", import.meta.url);
  return document(readFileSync(url, "utf8").replaceAll("\r\n", "\n").trimEnd(), url.href);
}
export function document(text, uri = "file:///p.arch") {
  return TextDocument.create(uri, "arch", 1, text);
}
export async function withServer(run) {
  const child = spawn(process.execPath, ["editors/vscode/dist/server.js", "--stdio"], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  const exit = once(child, "exit");
  const rpc = protocol.createProtocolConnection(
    new protocol.StreamMessageReader(child.stdout),
    new protocol.StreamMessageWriter(child.stdin),
  );
  const diagnostics = new Map();
  rpc.onNotification("textDocument/publishDiagnostics", (p) => diagnostics.set(p.uri, p.diagnostics));
  rpc.listen();
  const open = (d) =>
    rpc.sendNotification("textDocument/didOpen", {
      textDocument: {
        uri: d.uri,
        languageId: d.languageId,
        version: d.version,
        text: d.getText(),
      },
    });
  const close = (d) => rpc.sendNotification("textDocument/didClose", { textDocument: { uri: d.uri } });
  const ask = (doc, method, params) =>
    rpc.sendRequest("textDocument/" + method, { textDocument: { uri: doc.uri }, ...params });
  try {
    const init = await rpc.sendRequest("initialize", {
      processId: process.pid,
      rootUri: new URL("./cases/", import.meta.url).href,
      capabilities: { textDocument: { publishDiagnostics: { dataSupport: true } } },
    });
    await rpc.sendNotification("initialized", {});
    const change = (uri, version, contentChanges) =>
      rpc.sendNotification("textDocument/didChange", { textDocument: { uri, version }, contentChanges });
    await run({ ask, open, close, change, diagnostics, init });
    await rpc.sendRequest("shutdown");
    await rpc.sendNotification("exit");
    await exit;
  } finally {
    rpc.dispose();
    if (child.exitCode === null) child.kill();
  }
}
export function describeRange(d, range) {
  return range ? [d.offsetAt(range.start), d.offsetAt(range.end)] : null;
}
export const apply = (d, edits) => TextDocument.applyEdits(d, edits);
