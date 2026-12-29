import assert from "node:assert/strict";
import { cliProject, inspect, project } from "./common.mjs";

const root = 'import "a.arch": c\nplace c() as u at (0,0)';
const first = "room id=r at (0,0) size 2000x3000";
const cases = [
  ["E_DUP_ID", "room id=r at (3000,0) size 1000x2000"],
  ["W_ROOM_OVERLAP", "room id=t at (0,0) size 1000x2000"],
  ["E_FURN_ROOM", "furniture bed at (0,0) in r"],
  ["E_UNKNOWN_REF", "room id=t at (3000,0) size bad x 2000"],
];

let bad = 0;
for (const [code, second] of cases) {
  const files =
    code === "E_FURN_ROOM"
      ? project('import "a.arch" as c\nplace c() as u at (0,0)', { "a.arch": "\n" + second })
      : project(root, { "a.arch": "component c() {\n" + first + "\n" + second + "\n}" });
  const { c } = inspect(files);
  const d = c.diagnostics.find((x) => x.code === code);
  assert.ok(d?.span, code);
  const token = code === "E_UNKNOWN_REF" ? "bad" : second;
  const start = files["a.arch"].indexOf(token);
  const prefix = files["a.arch"].slice(0, start).split("\n");
  const expected = { file: "a.arch", line: prefix.length, col: prefix.at(-1).length + 1 };
  const legacy = [...c.errors, ...c.warnings].find((x) => x.message === d.message);
  assert.ok(legacy);
  const failed =
    d.file !== expected.file ||
    d.span.start !== start ||
    d.span.end !== start + token.length ||
    Object.entries(expected).some(([k, v]) => legacy[k] !== v);
  console.log(code, JSON.stringify({ actual: d, legacy, expected, start, failed }));
  bad += Number(failed);
  cliProject(files, (run) => {
    for (const verb of ["compile", "describe", "lint", "finish"]) {
      const { exit, out } = run(verb, "main.arch", "--json", ...(verb === "finish" ? ["--dry-run"] : []));
      const found = out.diagnostics?.find((x) => x.code === code);
      console.log(verb, exit, JSON.stringify(found ?? null));
    }
  });
}
console.log("locations:", bad, "affected of", cases.length);
