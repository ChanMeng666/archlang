/** Bounded, independent compiles of ordinary language limits and one-step corrections. */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compile, makeVirtualWorld } from "../dist/index.js";
const plan = (s) => 'plan "界" { units mm\n' + s + "\n}";
const cases = [];
const room = "room at (0,0) size 1000x1000";
const c = "component c() { " + room + " }\n";
const base = "place c() as a at ";
const add = (id, s, errors = [], files = {}) => cases.push({ id, s: plan(s), errors, files });
for (const sign of [1, -1]) {
  for (const over of [-1, 0, 1]) {
    const origin = sign * (33554432 - 1000 + over);
    add(
      "edge " + sign + " " + over,
      c + base + "(" + origin + ",0)" + (sign < 0 ? " mirror x" : ""),
      over > 0 ? ["E_OUT_OF_RANGE"] : [],
    );
  }
}
add("bad turn", c + base + "(0,0) rotate 45", ["E_PARSE"]);
add("correct turn", c + base + "(0,0) rotate 90");
add("bad reflection", c + base + "(0,0) mirror z", ["E_PARSE"]);
add("correct reflection", c + base + "(0,0) mirror y");
add("dotted place", c + "place c() as a.b at (0,0)", ["E_DOTTED_DECL"]);
add("dotted loop", "for a.b in [1] { " + room + " }", ["E_DOTTED_DECL"]);
add("duplicate place", c + "for i in 0..2 { " + base + "(2000*i,0) }", ["E_DUP_INSTANCE"]);
add("reuse across levels", c + 'level 0 "底层" { ' + base + '(0,0) } level 1 "上层" { ' + base + "(0,0) }");
add("same scope", "let w=1 let w=2 " + room, ["E_REDEF"]);
add("parameter redeclared", "component f(w) { let w=2 " + room + " } f(1)", ["E_REDEF"]);
add("block shadow", "let w=1 if true { let w=2 " + room + " }");
add("caller local hidden", "component f() { room at (0,0) size w x 1000 } for w in [2000] { f() }", ["E_UNKNOWN_REF"]);
add("repeated loop var", "for i in [1] { let i=2 " + room + " }", ["E_REDEF"]);
add("non-list", "for i in 3 { " + room + " }", ["E_TYPE"]);
add("no iterations", "for i in 0..0 { absent() } " + room);
add("bad arity", c + "place c(1) as a at (0,0)", ["E_ARGCOUNT"]);
add("name conflict", c + 'import "m.arch": c\n' + room, ["E_IMPORT_CONFLICT"], { "m.arch": plan(c) });
add("cycle", 'import "m.arch": *\n' + room, ["E_IMPORT_CYCLE"], {
  "m.arch": plan('import "n.arch": *'),
  "n.arch": plan('import "m.arch": *'),
});
add("not exported", 'import "m.arch": bad\n' + room, ["E_IMPORT_NOT_EXPORTED"], { "m.arch": plan(c) });
add("bad module", 'import "m.arch": *\n' + room, ["E_IMPORT_PARSE"], { "m.arch": plan("room at") });
add("recursive place", "component f(){place f() as q at (0,0)} place f() as p at (0,0)", ["E_RECURSION"]);
for (const n of [64, 65]) {
  const chain = Array.from(
    { length: n },
    (_, i) => "component c" + i + "() { " + (i ? "place c" + (i - 1) + "() as a at (0,0)" : room) + " }",
  );
  add(
    n + " components",
    chain.join("\n") + "\nplace c" + (n - 1) + "() as root at (0,0)",
    n > 64 ? ["E_RECURSION"] : [],
  );
}
for (const n of [5000, 5001]) {
  add(
    n + " elements",
    "component line() { for i in 0.." + n + " { column at (i*200,0) size 100x100 } } place line() as col at (0,0)",
    n > 5000 ? ["E_ELEMENT_LIMIT"] : [],
  );
}
for (const n of [100000, 100001]) {
  add(n + " range", "for i in 0.." + n + " {} " + room, n > 100000 ? ["E_RANGE_LIMIT"] : []);
}
add("nested step cap", "for i in 0..3000 { for j in 0..3000 {} } " + room, ["E_STEP_LIMIT"]);
if (process.argv[2] !== undefined) {
  const { s, files } = cases[Number(process.argv[2])];
  const { diagnostics } = compile(s, { world: makeVirtualWorld(files), noCache: true });
  console.log(
    JSON.stringify({
      errors: diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
      rssKiB: process.resourceUsage().maxRSS,
    }),
  );
} else {
  let bad = 0,
    rss = 0;
  for (const [i, t] of cases.entries()) {
    const r = spawnSync(process.execPath, ["--max-old-space-size=384", fileURLToPath(import.meta.url), String(i)], {
      encoding: "utf8",
      timeout: 12000,
      killSignal: "SIGKILL",
    });
    if (r.status !== 0) {
      console.log(t.id, r.error?.code, r.status, r.signal, r.stderr.slice(0, 350));
      bad++;
      continue;
    }
    const data = JSON.parse(r.stdout);
    rss = Math.max(rss, data.rssKiB);
    if (JSON.stringify(data.errors) !== JSON.stringify(t.errors)) {
      console.log(t.id, "expected", t.errors, "got", data.errors);
      bad++;
    }
  }
  console.log({ cases: cases.length, bad, peakChildRSSKiB: rss });
  if (bad) process.exitCode = 1;
}
