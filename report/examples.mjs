import { files, read, scan } from "./docs.mjs";
import { compile, lint, describe, makeVirtualWorld } from "../dist/index.js";
const modules = Object.fromEntries(
  ["fixtures", "furniture", "doors"].map((n) => ["lib/" + n + ".arch", read("examples/lib/" + n + ".arch")]),
);
const world = makeVirtualWorld(modules);
const examples = files
  .filter((f) => f.endsWith(".arch"))
  .map((file) => ({ file, line: 1, body: read(file), kind: "file" }));
const tokens =
  /^(?:plan|units|grid|scale|north|paper|component|import|place|strip|room|wall|walls|door|window|opening|furniture|level|outdoor|fence|site|section|stair|escalator|elevator|void|roof|roof_window|column|route|theme|style|accTitle|accDescr|let|if|while|for|set|axes|title|schedule|legend|dims?|keep|notes|sheet text|height|zone|expect|datum|show|floor|diagram|open|slab|clear|access)\s/;
const stat = {};
for (const x of scan()) {
  if (x.file === "docs/error-codes.md") continue;
  const { kind, info, body } = x;
  if (kind === "block") stat[info || "plain"] = (stat[info || "plain"] ?? 0) + 1;
  if (process.argv.includes("--inventory") && kind === "block")
    console.log(x.file, x.line, info, body.split("\n")[0].slice(0, 75));
  if (/^(js|ts)$/.test(info)) {
    for (const m of body.matchAll(/\x60(plan "[^\x60]*?})\x60/g)) examples.push({ ...x, kind: "embedded", body: m[1] });
    continue;
  }
  const first = body.replace(/^(?:\s*#[^\n]*\n)*/, "").trim();
  if (
    info.startsWith("arch") ||
    ((!info || info === "text") &&
      (tokens.test(first) || /^door\|/.test(first)) &&
      (kind === "block" ||
        (!/[<>…]|\.\.\./.test(first) &&
          /\d|\{| at | in | on | against |from | auto |hidden| [a-z]+ [a-z]+/.test(first))))
  ) {
    examples.push(x);
  }
}
const counts = {};
let live = 0,
  broken = 0;
for (const { file, line, body, info, kind } of examples) {
  const full = /^(?:\s*#[^\n]*\n)*\s*plan\s*"/.test(body);
  const s = full ? body : 'plan "P" {\n' + body + "\n}";
  const r = compile(s, { world, noCache: true });
  const label = kind === "block" ? (full ? "plan" : "fragment") : kind;
  counts[label] ??= { runs: 0, errors: 0 };
  const d = counts[label];
  d.runs++;
  const e = r.diagnostics.find((d) => d.severity === "error");
  if (e) d.errors++;
  if (info === "arch" || info?.startsWith("arch level=")) {
    live++;
    if (e) broken++;
  }
  const result = { file, line, label, info, compile: r.diagnostics.map((d) => d.code) };
  if (e) result.first = e.message.slice(0, 100);
  else {
    result.lint = lint(s, { world }).map((d) => d.code);
    result.totals = describe(s, { world }).totals;
  }
  if (info?.includes("level=") && !r.pages?.some((p) => String(p.level) === info.split("=")[1]))
    result.missingPage = true;
  if (process.argv.includes("--json")) console.log(JSON.stringify(result));
  else if ((kind !== "span" && e) || result.missingPage || process.argv.includes("--all"))
    console.log(
      file.split("/").pop(),
      line,
      label,
      e?.code ?? "ok",
      e ? result.first : result.lint.join(","),
      body.replaceAll("\n", " ").slice(0, 50),
    );
}
console.error({ stat, counts, live, broken });
