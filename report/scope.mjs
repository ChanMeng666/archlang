import assert from "node:assert/strict";
import { cliProject, inspect, project } from "./common.mjs";

const room = (value) => "room id=r at (0,0) size " + value + " x 3000";
const call = "place c() as u at (0,0)";
const named = 'import "a.arch": c';
const ref = "component c() { " + room("W") + " }";
const lib = "let W = 2000\n" + ref;
const defs = (body, params = "") => "component c(" + params + ") {\n" + body + "\n}";
const from = (body, prefix = "", place = call) => project(prefix + named + "\n" + place, { "a.arch": body });
const samples = [
  ["module constant", from(lib), 2000],
  ["entry takes precedence", from(lib, "let W = 3500\n"), 3500],
  ["parameter", from("let W = 2000\n" + defs(room("W"), "W"), "let W = 3500\n", "place c(W+750) as u at (0,0)"), 4250],
  ["local", from("let W = 2000\n" + defs("let W = 4500\n" + room("W")), "let W = 3500\n"), 4500],
  ["caller local hidden", from(lib, "component g(W) { c() }\n", "place g(3000) as u at (0,0)"), 2000],
  ["function closure", from("let W = 2000\nlet f(n) = W+n\n" + defs(room("f(250)")), "let W = 3500\n"), 2250],
  [
    "re-export",
    project('import "b.arch": c\n' + call, { "a.arch": lib, "b.arch": 'import "a.arch": c\nlet W = 7000' }),
    2000,
  ],
  [
    "private whole-file helper",
    project('import "a.arch" as c\ncomponent h() { ' + room(5000) + " }\n" + call, {
      "a.arch": "component h() { " + room(2000) + " }\nh()",
    }),
    2000,
  ],
];
for (const [name, files, expected] of samples) {
  const { c, desc } = inspect(files);
  assert.deepEqual(c.errors, [], name);
  assert.equal(desc.rooms[0].bbox.w, expected, name);
  console.log(name, desc.rooms[0].bbox.w);
}
const door = defs("wall id=w exterior thickness 200 { (0,0) (5000,0) }\ndoor id=d on w at 1200 width 900");
const mirrored = call + " rotate 90 mirror x";
const one = project("set door(hinge: right, swing: out)\n" + door + "\n" + mirrored);
const many = from("set door(swing: out)\n" + door, "set door(hinge: right, swing: in)\n", mirrored);
const x = inspect(one),
  y = inspect(many);
assert.ok(x.c.svg);
assert.equal(x.c.svg, y.c.svg);
assert.deepEqual(x.desc, y.desc);
assert.deepEqual(x.lint, y.lint);
console.log("scope controls:", samples.length + 1, "passed");

const valid = project('import "a.arch": c as cell\nplace cell(3200) as u at (0,0) rotate 90 mirror y', {
  "a.arch": "component c(w) { room id=r at (100,200) size w x 3000 }",
});
cliProject(valid, (run) => {
  const ast = run("ast", "main.arch", "--json").out.ast;
  assert.deepEqual(ast.imports[0].items, [{ name: "c", alias: "cell" }]);
  assert.equal(ast.components.length, 0);
  const place = ast.body[0];
  assert.equal(valid["main.arch"].slice(place.span.start, place.span.end), valid["main.arch"].split("\n")[2]);
  assert.deepEqual(
    [place.name, place.args[0].value, place.alias, place.rotate, place.mirror],
    ["cell", 3200, "u", 90, "y"],
  );
  const desc = run("describe", "main.arch", "--json").out;
  assert.deepEqual(desc.rooms[0].bbox, { x: 200, y: 100, w: 3000, h: 3200 });
  const fmt = run("fmt", "main.arch", "--json").out;
  const finish = run("finish", "main.arch", "--dry-run", "--json").out;
  assert.ok(fmt.parsed && finish.ok && finish.changed && !finish.wrote);
  for (const source of [fmt.formatted, finish.source]) {
    const after = inspect({ ...valid, "main.arch": source });
    assert.deepEqual(after.c.errors, []);
    assert.deepEqual(after.desc.rooms, desc.rooms);
  }
  console.log("valid CLI: ast, describe, fmt and finish passed", desc.rooms[0].bbox);
});
