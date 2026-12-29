import assert from "node:assert/strict";
import { cliProject, inspect, project } from "./common.mjs";

const enter = 'import "a.arch": *';
const back = 'import "main.arch": *';
const pad = "\n  ";
const a = "a.arch",
  main = "main.arch";
const missing = 'import "missing.arch": *';
const other = 'import "lib/b.arch": *';
const close = 'import "../a.arch": *';
const cell = "component cell() {}";
const clash = 'import "a.arch": cell';
const projects = [
  ["entry cycle", project(enter + "\n" + cell, { [a]: pad + back }), "E_IMPORT_CYCLE", a, back],
  ["inner cycle", project(enter, { [a]: other, "lib/b.arch": pad + close }), "E_IMPORT_CYCLE", "lib/b.arch", close],
  ["self cycle", project(enter, { [a]: pad + enter }), "E_IMPORT_CYCLE", a, enter],
  ["missing", project(missing), "E_IMPORT_NOT_FOUND", main, missing],
  ["nested miss", project(enter, { [a]: "# 文 🏠\n  " + missing }), "E_IMPORT_NOT_FOUND", a, missing],
  [
    "parse",
    project(enter, { [a]: pad + other, "lib/b.arch": "\n\nroom at (0,0) size XXX" }),
    "E_IMPORT_PARSE",
    a,
    other,
  ],
  ["clash", project(cell + "\n" + clash, { [a]: cell }), "E_IMPORT_CONFLICT", main, clash],
  [
    "alias clash",
    project(cell + '\nimport "a.arch": box as cell', { [a]: "component box() {}" }),
    "E_IMPORT_CONFLICT",
    main,
    'import "a.arch": box as cell',
  ],
  [
    "whole clash",
    project(cell + '\nimport "a.arch" as cell', { [a]: "column at (0,0) size 300x300" }),
    "E_IMPORT_CONFLICT",
    main,
    'import "a.arch" as cell',
  ],
  ["star clash", project(cell + "\n" + enter, { [a]: cell }), "E_IMPORT_CONFLICT", main, enter],
  ["no export", project(clash, { [a]: "" }), "E_IMPORT_NOT_EXPORTED", main, clash],
  [
    "duplicate alias",
    project(clash + "\nplace cell() as u at (0,0)\nplace cell() as u at (0,0)", { [a]: cell }),
    "E_DUP_INSTANCE",
    main,
    "u",
  ],
  [
    "arguments",
    project(clash + "\nplace cell(7) as u at (0,0)", { [a]: cell }),
    "E_ARGCOUNT",
    main,
    "place cell(7) as u at (0,0)",
  ],
];
let bad = 0;
for (const [name, files, code, file, text] of projects) {
  const { c } = inspect(files);
  const d = c.diagnostics.find((x) => x.code === code);
  assert.ok(d?.span, name);
  const start = files[file].lastIndexOf(text);
  assert.notEqual(start, -1);
  const prefix = files[file].slice(0, start).split("\n");
  const legacy = c.errors.find((x) => x.message === d.message);
  const failed =
    (d.file ?? main) !== file ||
    d.span.start !== start ||
    d.span.end !== start + text.length ||
    (legacy.file ?? main) !== file ||
    legacy.line !== prefix.length ||
    legacy.col !== prefix.at(-1).length + 1;
  bad += Number(failed);
  if (name === "parse") assert.match(d.message, /lib\/b\.arch:5:1/);
  console.log(name, JSON.stringify({ actual: d, legacy, expected: [file, start, start + text.length], failed }));
  if (!["entry cycle", "inner cycle", "nested miss", "parse"].includes(name)) continue;
  cliProject(files, (run) => {
    for (const verb of ["ast", "fmt", "describe", "finish"]) {
      const { exit, out } = run(verb, main, "--json", ...(verb === "finish" ? ["--dry-run"] : []));
      if (verb === "ast" || verb === "fmt") {
        assert.equal(exit, 0);
        if (verb === "ast") {
          assert.equal(out.ast.imports[0].spec, a);
          assert.equal(out.ast.components.length, name === "entry cycle" ? 1 : 0);
        } else assert.ok(out.formatted.includes(enter));
      } else {
        assert.equal(exit, 2);
        const item = out.diagnostics.find((x) => x.code === code);
        assert.deepEqual(item.span, [d.span.start, d.span.end]);
        assert.equal(item.file, d.file);
        if (verb === "finish") {
          assert.equal(out.changed, false);
          assert.equal(out.source, files[main]);
        }
      }
      console.log(
        verb,
        exit,
        out.diagnostics?.map((x) => x.code),
      );
    }
  });
}
console.log("graphs:", bad, "affected of", projects.length);
