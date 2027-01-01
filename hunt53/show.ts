/** tsx hunt53/show.ts <file.arch> [part…]: what one trip changes, in full. */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { compile, describe as d, lint, planJsonToArch } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { renderArtifact } from "../src/cli/serialize.js";
import { firstDiff } from "./rt.js";
import { extractArchBlocks } from "../src/markdown.js";
const [f0, ...keys] = process.argv.slice(2);
const [f, n] = f0!.split("#");
let src = readFileSync(f!, "utf8"); if (n !== undefined) src = (extractArchBlocks(src) as any[])[+n].source;
const world = makeNodeWorld(dirname(f!));
const out: any = await renderArtifact(src, "json", { _: [] } as any, dirname(f!), "first");
console.log("dropped", JSON.stringify(out.dropped));
const conv = planJsonToArch(JSON.parse(out.bytes));
console.log(conv.source, conv.diagnostics.map((x) => x.message));
if (conv.source) {
  const A: any = d(src, { world }), B: any = d(conv.source);
  for (const k of keys.length ? keys : Object.keys(A)) { const x = firstDiff(A[k], B[k], k); if (x) console.log("FACT", x); }
  const t = (l: any[]) => l.map((x) => `${x.code} ${x.message} | ${x.hint ?? x.hints ?? ""} | ${(x.fixes ?? []).map((y: any) => y.title + "=>" + y.edits.map((e: any) => e.newText)).join("; ")}`);
  const a = t(lint(src, { world })), b = t(lint(conv.source));
  for (const x of a) if (!b.includes(x)) console.log("LINT-", x); for (const x of b) if (!a.includes(x)) console.log("LINT+", x);
  const c = t(compile(src, { world }).diagnostics), e = t(compile(conv.source).diagnostics);
  for (const x of c) if (!e.includes(x)) console.log("COMP-", x); for (const x of e) if (!c.includes(x)) console.log("COMP+", x);
}
