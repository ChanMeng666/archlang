import ts from "typescript";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const files = execFileSync("git", ["ls-files", "-z", "src", "packages", "playground/src"], { encoding: "utf8" })
  .split("\0")
  .filter((f) => /\.[mc]?[tj]sx?$/.test(f));
const groups = new Map(),
  names = new Map();
let n = 0,
  bytes = 0;
for (const f of files) {
  const text = readFileSync(f, "utf8");
  bytes += Buffer.byteLength(text);
  const file = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
  function visit(t) {
    if (
      (ts.isFunctionDeclaration(t) ||
        ts.isMethodDeclaration(t) ||
        ts.isArrowFunction(t) ||
        ts.isFunctionExpression(t)) &&
      t.body
    ) {
      n++;
      const name = (t.name ?? t.parent.name)?.getText(file);
      const start = t.getStart(file);
      const site =
        f +
        ":" +
        (file.getLineAndCharacterOfPosition(start).line + 1) +
        " " +
        name +
        " " +
        Buffer.byteLength(t.getText(file)) +
        " B";
      const body = t.body.getText(file).replace(/\s+/g, " ");
      if (name && /^(src\/|packages\/[^/]+\/src\/|playground\/src\/)/.test(f)) {
        for (const [map, key] of [
          [names, name],
          [groups, body],
        ]) {
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(site);
        }
      }
    }
    ts.forEachChild(t, visit);
  }
  visit(file);
}
console.log({ files: files.length, bytes, functions: n });
for (const [key, sites] of process.argv[2] === "names" ? names : groups)
  if (sites.length > 1 && (process.argv[2] || key.length >= 45)) console.log(sites.join(" | "));
