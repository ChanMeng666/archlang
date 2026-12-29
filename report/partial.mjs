import { plans } from "./corpus.mjs";
import { document, withServer } from "./wire.mjs";

const snippets = new Set();
for (const { source } of plans()) {
  // Include each distinct truncated source. Do not split an emoji or a CRLF.
  for (let i = 0; i < source.length; i++)
    if (!/[\uDC00-\uDFFF]/.test(source[i]) && !(source[i - 1] === "\r" && source[i] === "\n"))
      snippets.add(source.slice(0, i));
}
const reasons = new Map();
const counts = { prefixes: 0, requests: 0, referencesUnsupported: 0, refusals: 0, unexpected: 0 };
await withServer(async ({ open, close, ask }) => {
  for (const s of snippets) {
    const d = document(s);
    await open(d);
    const position = d.positionAt(s.length);
    const check = async (method, params) => {
      counts.requests++;
      try {
        await ask(d, method, params);
      } catch (e) {
        if (method === "references" && e.code === -32601) counts.referencesUnsupported++;
        else if ((method === "rename" || method === "formatting") && e.code === -32803) {
          counts.refusals++;
          const reason = method + " " + e.message;
          reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
        } else {
          counts.unexpected++;
          console.error("Unexpected response", counts.prefixes, method, e.code);
        }
      }
    };
    await Promise.all([
      check("hover", { position }),
      check("completion", { position }),
      check("definition", { position }),
      check("references", { position, context: { includeDeclaration: true } }),
      check("rename", { position, newName: "q" }),
      check("formatting", { options: { tabSize: 2, insertSpaces: true } }),
      check("codeAction", {
        range: { start: position, end: position },
        context: { diagnostics: [], only: ["quickfix"], triggerKind: 1 },
      }),
    ]);
    await close(d);
    counts.prefixes++;
  }
});
console.log(counts);
for (const [reason, count] of reasons) console.log(count, reason);
if (counts.unexpected) process.exitCode = 1;
