import assert from "node:assert/strict";
import { cliProject, inspect, project } from "./common.mjs";

const comment = "# " + "0123456789".repeat(8) + "\n";
const middle = "dim (1000,0)->(3500,0) offset 500";
const tail = "\nplace mid() as u at (0,0)\ndim (0,0)->(2000,0) offset 500\ndim (2500,0)->(4500,0) offset 500";
const one = project("component mid() {\n" + comment + middle + "\n}" + tail);
const root = 'import "a.arch" as mid' + tail;
const many = project(root, { "a.arch": comment + middle });
const plain = project(root, { "a.arch": middle });
const formatted = cliProject(many, (run) =>
  Object.fromEntries(
    Object.keys(many).map((path) => {
      const { exit, out } = run("fmt", path, "--json");
      assert.equal(exit, 0);
      return [path, out.formatted];
    }),
  ),
);
const reference = inspect(one);
assert.ok(reference.c.svg);
const counts = [];
for (const [name, files] of Object.entries({ one, many, plain, formatted })) {
  const x = inspect(files);
  assert.equal(x.c.svg, reference.c.svg);
  assert.equal(JSON.stringify(x.desc), JSON.stringify(reference.desc));
  cliProject(files, (run) => {
    const { exit, out } = run("lint", "main.arch", "--json");
    assert.equal(exit, 0);
    const rows = out.diagnostics.filter((d) => d.code === "W_DIM_OVERLAP");
    assert.equal(rows.length, x.lint.filter((d) => d.code === "W_DIM_OVERLAP").length);
    counts.push(rows.length);
    console.log(name, JSON.stringify(rows.map((d) => [d.file ?? "main.arch", d.span, d.fixes?.[0].title])));
  });
}
console.log("dimensions:", new Set(counts).size > 1 ? 1 : 0, "affected of 1");
