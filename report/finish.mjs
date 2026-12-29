import assert from "node:assert/strict";
import { cliProject, project } from "./common.mjs";

const wall = (n) => "wall exterior thickness 200 { (0,0) (" + n + ",0) }";
const root = 'import "a.arch" as c\nplace c() as u at (0,0)';
const cases = [undefined, 50000, 5000];
let bad = 0;
for (const target of cases) {
  const files = project(root, { "a.arch": wall(5000), ...(target ? { "out/a.arch": wall(target) } : {}) });
  cliProject(files, (run) => {
    const before = run("describe", "main.arch", "--json");
    const lint = run("lint", "main.arch", "--json");
    assert.equal(before.exit, 0);
    assert.equal(lint.exit, 0);
    const result = run("finish", "main.arch", "-o", "out/main.arch", "--json");
    const { ok, changed, wrote, unresolved } = result.out;
    console.log(
      target ?? "missing",
      "input",
      before.out.bbox,
      "lint",
      lint.out.diagnostics,
      "finish",
      result.exit,
      JSON.stringify({ ok, changed, wrote, unresolved }),
    );
    if (!wrote) return;
    const after = run("describe", "out/main.arch", "--json");
    const failed = ok && (after.exit !== 0 || after.out.bbox.w !== before.out.bbox.w);
    console.log(
      "output",
      after.exit,
      after.out.bbox,
      after.out.diagnostics?.map((d) => d.code),
      { failed },
    );
    bad += Number(failed);
  });
}
console.log("finish:", bad, "affected of", cases.length);
