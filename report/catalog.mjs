// node --import tsx report/catalog.mjs [--all]
import { compile, lint, makeVirtualWorld, planFromJson, ERROR_CODES } from "../dist/index.js";
import { cli } from "./cli.mjs";
import { read } from "./docs.mjs";
import assert from "node:assert/strict";
const src = read("docs/error-codes.md");
const world = makeVirtualWorld({
  "@local/name/1.0.0/index.arch": 'plan "L" { component a() { room at (0,0) size 3000x3000 } }',
  "wing.arch": 'plan "W" { section A (500,-900)->(500,1900) look east room id=r at (0,0) size 1000x1000 }',
});
function test(body, profile, overlays) {
  if (body.startsWith("{")) return planFromJson(JSON.parse(body.split("   # ")[0])).diagnostics;
  const source = /^\s*plan\b/.test(body) ? body : 'plan "P" {\n units mm\n' + body + "\n}";
  const result = compile(source, { world, noCache: true, overlays });
  return [...result.diagnostics, ...lint(source, { world, profile })];
}
const codes = (ds) => [...new Set(ds.map((d) => d.code))];
const rows = src.split(/^## /m).slice(1);
assert.deepEqual(
  rows.map((x) => x.split("\n")[0]),
  ERROR_CODES,
);
let pairs = 0,
  clean = 0;
for (const row of rows) {
  const code = row.split("\n")[0],
    [_, severity, message] = row.match(/^\*(error|warning)\* — (.*)/m);
  const field = (k) => row.split("**" + k + ".** ")[1]?.split("\n\n")[0];
  const [example, fixed] = [...row.matchAll(/\x60{3}arch static\n([\s\S]*?)\n\x60{3}/g)].map((m) => m[1]);
  const a = await cli(["explain", code]),
    b = await cli(["explain", code, "--json"]);
  assert.equal(a.status + b.status, 0);
  const { entry, category } = JSON.parse(b.out);
  assert.deepEqual(entry, {
    code,
    severity,
    message,
    cause: field("Cause"),
    fix: field("Fix"),
    example,
    ...(fixed ? { fixed } : {}),
  });
  assert.equal(category, field("Category"));
  const indent = (s) => "  " + s.replaceAll("\n", "\n  ");
  let expected =
    code +
    "  (" +
    severity +
    ")\n  " +
    message +
    "\n\nCause:\n" +
    indent(entry.cause) +
    "\n\nFix:\n" +
    indent(entry.fix) +
    "\n\nExample:\n" +
    indent(example);
  if (fixed) expected += "\n\nFixed:\n" + indent(fixed);
  if (category)
    expected +=
      "\n\nCategory:\n  " +
      category +
      ": " +
      src
        .split("**" + category + "** (")[1]
        .split("): ")[1]
        .split(".\n")[0];
  if (severity === "warning")
    expected +=
      "\n\n" +
      field("Expect").replace(
        /^Write .(expect .*?). before the flagged standalone /,
        "$1  # If intentional, use as the only prefix on the flagged standalone ",
      );
  assert.equal(a.out.trimEnd(), expected);
  const profile = example.match(/# lint --profile ([a-z-]+)/)?.[1],
    overlays = example.includes("# compile --overlay headroom") ? ["headroom"] : undefined;
  const before = codes(test(example, profile, overlays));
  if (!fixed) {
    if (process.argv.includes("--all")) console.log(code, "context", before.join(","));
    continue;
  }
  const after = codes(test(fixed, profile, overlays));
  pairs++;
  const added = after.filter((c) => !before.includes(c));
  const pass = before.includes(code) && !after.includes(code) && !after.some((c) => c.startsWith("E_"));
  if (pass) clean++;
  else process.exitCode = 1;
  if (!pass || added.length || process.argv.includes("--all"))
    console.log(code, pass ? "ok" : "REVIEW", before.join(","), "->", after.join(","), "new", added.join(","));
}
console.log({ explained: rows.length, pairs, clean });
