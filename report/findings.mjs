// node --import tsx report/findings.mjs
import { cli } from "./cli.mjs";
import { isolated } from "./temporary.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const plans = new Map();
function record(id, source, problem) {
  assert.ok(!plans.has(source), source);
  plans.set(source, problem ? id : null);
}
const room = "room at (0,0) size 3000x3000";
const examples = [
  ["M1", "site { ground -100 } " + room],
  ["M2", "level 1 { height 2700 " + room + " }"],
  [
    "L2",
    "wall id=w exterior thickness 200 height 2700 status new { (0,0) (4000,0) } window on w at center width 1200 head 2000 sill 800",
  ],
  ["L3", "height 0 " + room],
];
for (const [id, body] of examples) {
  const source = 'plan "P" { ' + body + " }";
  const { status, out } = await cli(["describe", "-", "--json"], source);
  const { heights, windows, diagnostics } = JSON.parse(out);
  record(id, source, true);
  console.log(
    id,
    source,
    status,
    JSON.stringify({ heights, windows, diagnostics: diagnostics.map((d) => [d.code, d.message]) }),
  );
  if (id === "M1") {
    const plan = await cli(["compile", "-", "-f", "json", "-o", "-"], source);
    console.log("storey_height in Plan JSON", Object.hasOwn(JSON.parse(plan.out), "storey_height"));
  }
}

import { validateIntent } from "../dist/index.js";
for (const kind of ["door", "window", "opening"]) {
  const line = kind + " at (2000,500) width 900";
  for (const change of [line, line + " wall w", line + " wall exterior", kind + " on w at center width 900"]) {
    const src = 'plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } ' + change + " }";
    const r = await cli(["describe", "-", "--json"], src);
    record(
      "M3",
      src,
      change.includes(" wall ") &&
        JSON.parse(r.out).diagnostics.some((d) => d.code === "W_" + kind.toUpperCase() + "_OFF_WALL"),
    );
    console.log(
      "M3",
      src,
      r.status,
      JSON.parse(r.out).diagnostics.map((d) => d.code),
    );
  }
}
const facts = { adjacency: { requiredEdges: { hall: ["bathroom"] }, source: "hall to bath" } };
const single = "room id=a at (0,0) size 3000x3000";
const two = single + " uses hall room id=b right-of a size 3000x3000 uses bath";
const walls = " walls from rooms exterior 200 partition 100 ";
for (const [prefix, changes] of [
  [
    single,
    [
      "door on a.top width 900",
      "opening on a.top width 900",
      "window on a.top width 900",
      "door on a.top at center width 900",
      "opening on a.top at center width 900",
    ],
  ],
  [two, ["", "door between a and b", "door between a and b width 900", "door between a and b at center width 900"]],
])
  for (const change of changes) {
    const src = 'plan "P" { ' + prefix + walls + change + " }";
    const r = await cli(["describe", "-", "--json"], src);
    record("M4", src, !!change && r.status === 2);
    console.log(
      "M4",
      change,
      r.status,
      JSON.parse(r.out).diagnostics.map((d) => d.code),
      prefix === two && !r.status ? validateIntent(src, facts).violations.map((d) => d.code) : "",
    );
  }

for (const use of ["living", "dining", "bedroom"]) {
  const source =
    'plan "P" { site { street north } room id=a at (0,0) size 4000x4000 uses ' +
    use +
    " walls from rooms exterior 200 partition 100 door on a.left at center width 900 swing outward }";
  const result = await cli(["lint", "-", "--json"], source);
  record(
    "L5",
    source,
    JSON.parse(result.out).diagnostics.some((d) => d.code === "W_HABITABLE_NO_WINDOW"),
  );
  console.log(
    "L5",
    use,
    result.status,
    JSON.parse(result.out).diagnostics.map((d) => d.code),
  );
}

import { compile } from "../dist/index.js";
import { extractKnobs } from "../playground/src/knobs.ts";
const slider = 'plan "P" { grid 100 let D = 100 let N = 2 let W = 3000 room at (0,0) size W x 3000 }';
record("M7", slider, extractKnobs(slider, compile(slider).ast).length === 2);
console.log(
  "M7",
  compile(slider).diagnostics,
  extractKnobs(slider, compile(slider).ast).map((k) => [k.name, k.min, k.max, k.step]),
);
const wall = "wall id=w exterior thickness 200 { (0,0) (4000,0) } ";
for (const [id, body] of [
  ...[0, 200, 300, 301, 500].map((y) => [
    "M6",
    wall + "door at (1000," + y + ") width 900 window at (3000," + y + ") width 900",
  ]),
  ["M6", room + " door at (6000,6000) width 900 window at (7500,7500) width 900"],
  ...["vertical", "standard", "high 300"].map((k) => ["L6", wall + "door garage on w at center width 2400 lift " + k]),
  ...[-90, 270, 360, 450, 45].map((n) => ["L7", "furniture wc at (0,0) rotate " + n]),
  ...[-30, -33554433, 33554432, 33554433].map((n) => ["L8", "north " + n + " " + room]),
]) {
  const src = 'plan "P" { ' + body + " }";
  const r = await cli(["describe", "-", "--json"], src);
  const d = JSON.parse(r.out);
  const contradicts = {
    M6: !body.includes("1000,0)") && !d.diagnostics.length,
    L6: r.status === 0,
    L7: /rotate (-90|360|450)$/.test(body) && r.status === 0,
    L8: body.startsWith("north -") && d.diagnostics[0]?.code === "E_PARSE",
  };
  record(id, src, contradicts[id]);
  console.log(
    id,
    body,
    r.status,
    d.diagnostics.map((d) => d.code),
    d.furniture[0]?.rotate ?? d.doors[0]?.lift ?? "",
  );
}
import { formatDiagnostic } from "../dist/index.js";
const badSize = 'plan "P" {\nroom id=a at (0,0) size 0x4000\n}';
record("L9", badSize, !compile(badSize).diagnostics[0].hints);
console.log("L9", formatDiagnostic(badSize, compile(badSize).diagnostics[0]));
for (const name of ["wc", "sofa"]) {
  const src = 'plan "P" { furniture ' + name + " at (0,0) }";
  const r = await cli(["compile", "-", "-f", "json", "-o", "-"], src);
  record("L10", src, r.status === 0);
  console.log("L10", src, r.status, r.status ? r.err.slice(0, 130) : JSON.parse(r.out).furniture);
}
for (const s of ['\ufeffplan "P" { height 0 }', 'plan "房" { for i in 0..501 { let a = 1 / 0 } }']) {
  const ds = compile(s).diagnostics;
  const d = ds.find((d) => d.code === "E_DIAGNOSTIC_LIMIT") ?? ds[0];
  record("M8", s, d.span.start !== Buffer.byteLength(s.slice(0, d.span.start)));
  console.log("M8", d.code, d.span, "UTF-8 start", Buffer.byteLength(s.slice(0, d.span.start)));
}

await isolated(async () => {
  mkdirSync("local");
  writeFileSync("lib.arch", 'plan "Lib" { component p() { room at (0,0) size 3000x3000 } }');
  const s = 'plan "P" { import "lib.arch": p p() }';
  const r = await cli(["describe", "-", "--import-root", "local", "--json"], s);
  const d = JSON.parse(r.out);
  record("M5", s, r.status === 0 && d.totals.rooms === 1);
  console.log("M5", r.status, d.ok, d.totals.rooms, d.diagnostics);
});
import { lex } from "../src/lexer.ts";
import { parse } from "../src/parser.ts";
import { idSpanOf } from "../src/id-spans.ts";
const unicode = 'plan "房" { room id=a at (0,0) size 3000x3000 }';
const annotated = await cli(["compile", "-", "--annotate", "-o", "-"], unicode);
const help = await cli(["compile", "--help"]);
const stamp = annotated.out.match(/data-span="(\d+:\d+)" data-arch-id="a"/)?.[1];
const bytes = (s, start, end) => [start, end].map((i) => Buffer.byteLength(s.slice(0, i))).join(":");
const token = lex(unicode).tokens[3];
const nameSpan = idSpanOf(parse(unicode).plan.body[0]);
record("M8", unicode, help.out.includes("source byte span") && stamp === "11:44");
console.log("M8", stamp, "UTF-8", bytes(unicode, 11, 44), "token", token.start, token.end, "id", nameSpan);
const win = 'plan "房" { window fixed at (0,0) width 900 hinge left }';
const editSpan = compile(win).diagnostics[0].fixes[0].edits[0].span;
record("M8", win, editSpan.start === 11 && editSpan.end === 53);
console.log("M8 fix", editSpan, "UTF-8", bytes(win, editSpan.start, editSpan.end));
const hits = [...plans.values()].filter(Boolean);
console.log({
  plans: plans.size,
  counterexamples: hits.length,
  byFinding: Object.fromEntries([...new Set(hits)].sort().map((id) => [id, hits.filter((h) => h === id).length])),
});
