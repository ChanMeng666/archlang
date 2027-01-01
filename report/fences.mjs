// node report/fences.mjs: compile every `arch` block of every tracked Markdown file outside skills/ and the plugin copies.
// A block with a `plan` runs as written; any other block runs as the body of a plan. Lists the blocks with errors.
import { execFileSync } from "node:child_process"; import { readFileSync } from "node:fs"; import { arch, ROOT } from "./lib.mjs";
const files = execFileSync("git", ["ls-files", "*.md"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => f && !/(^|\/)skills\/|^plugins\/|^integrations\/|^docs\/plans\/|^CHANGELOG|^report\/|^REPORT/.test(f));
const n = { files: 0, whole: 0, wholeBad: 0, part: 0, partBad: 0 };
for (const f of files) { const t = readFileSync(`${ROOT}/${f}`, "utf8"); let any = 0; for (const m of t.matchAll(/^([ \t]*)(`{3,})arch\b([^\n]*)\n([\s\S]*?)^\1\2[ \t]*$/gm)) { any = 1; const whole = /^\s*plan\s/m.test(m[4]); const src = whole ? m[4] : `plan "P" {\n${m[4]}\n}`; const e = arch.compile(src).diagnostics.filter((d) => d.severity === "error"); n[whole ? "whole" : "part"]++; if (e.length) { n[whole ? "wholeBad" : "partBad"]++; if (whole || process.argv[2] === "--all") console.log(`${f}:${t.slice(0, m.index).split("\n").length} [${m[3].trim()}] ${e[0].code} ${e[0].message.slice(0, 110)}`); } } n.files += any; }
console.log(n);
