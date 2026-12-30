import { read, roots, rc, api } from "./pair.mjs";
import { createRequire } from "node:module";
const ts = createRequire(rc + "/package.json")("typescript");
const printer = ts.createPrinter({ removeComments: true });
function declarations(file) {
  const f = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true);
  const names = new Map(),
    defs = new Map();
  for (const s of f.statements) {
    if (ts.isExportDeclaration(s)) {
      for (const el of s.exportClause.elements) names.set(el.name.text, (el.propertyName ?? el.name).text);
      continue;
    }
    const name = s.name?.text ?? s.declarationList?.declarations[0]?.name?.text;
    if (!name) throw Error(s.getText(f).slice(0, 100));
    let parts;
    if (s.members && ts.isInterfaceDeclaration(s)) {
      parts = s.members.map((m) => printer.printNode(ts.EmitHint.Unspecified, m, f));
      parts.push("extends " + (s.heritageClauses?.map((c) => c.getText(f)).join(" ") || ""));
    } else parts = [printer.printNode(ts.EmitHint.Unspecified, s, f)];
    defs.set(name, [...(defs.get(name) ?? []), ...parts]);
  }
  return { names, defs };
}
for (const file of ["index", "share", "cli/link"]) {
  const [a, b] = roots.map((root) => declarations(root + "/dist/" + file + ".d.ts"));
  console.log(file, a.names.size, b.names.size);
  for (const [tag, from, to] of [
    ["removed", a, b],
    ["added", b, a],
  ]) {
    for (const [name, local] of from.names) if (to.names.get(name) !== local) console.log(tag, name, local);
    for (const [name, parts] of from.defs)
      for (const p of parts)
        if (!to.defs.get(name)?.includes(p))
          console.log(from.names.has(name) ? "export" : "support", tag, name, p.slice(0, 320));
  }
}
for (const [key, v] of Object.entries(api[1].ERROR_CATALOG)) {
  const prior = api[0].ERROR_CATALOG[key];
  const fields = Object.keys({ ...v, ...prior }).filter((k) => JSON.stringify(prior?.[k]) !== JSON.stringify(v[k]));
  if (fields.length) console.log("catalog", key, fields.join(","));
}
const compat = await import(rc + "/scripts/compat-check.mjs");
for (const file of ["index", "share", "cli/link"]) {
  const both = roots.map((root) => compat.typeSurface(root + "/dist/" + file + ".d.ts"));
  console.log("variance", file, compat.compareTypeSurfaces(...both));
}
for (const root of roots) {
  const path = root + "/consumer.mts";
  const source = 'import { formatChecked } from "./dist/index.js";\n[\'plan "P" {}\'].map(formatChecked);';
  const opts = {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    module: ts.ModuleKind.NodeNext,
    target: ts.ScriptTarget.ES2022,
    types: [],
  };
  const host = ts.createCompilerHost(opts);
  const base = host.getSourceFile;
  host.getSourceFile = (f, ...args) =>
    f === path ? ts.createSourceFile(f, source, ts.ScriptTarget.Latest, true) : base(f, ...args);
  const program = ts.createProgram([path], opts, host);
  console.log(
    "consumer",
    program.getSemanticDiagnostics().map((d) => [d.code, ts.flattenDiagnosticMessageText(d.messageText, " ")]),
  );
}
