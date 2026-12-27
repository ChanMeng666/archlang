// These are witnesses for the audited revision. An assertion failure after a
// fix calls for re-checking the actual output against the control in REPORT.md.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compile, describe, formatChecked, makeVirtualWorld, parse } from "../dist/index.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const room = "room id=r at (0,0) size 2000x3000";
const plan = (...lines) => ['plan "P" {', ...lines, "}"].join("\n");
const show = (name, value) => console.log(name, JSON.stringify(value));
const errors = (src) => parse(src).diagnostics.filter((d) => d.severity === "error");
const ranges = (src) =>
  errors(src).map(({ code, message, span: { start, end } }) => [code, message, start, end, src.slice(start, end)]);
function runCLI(command, src, status) {
  const p = spawnSync(process.execPath, [cli, command, "-", "--json"], {
    input: src,
    encoding: "utf8",
    timeout: 10000,
  });
  if (p.error) throw p.error;
  assert.equal(p.status, status, p.stderr);
  const json = JSON.parse(p.stdout);
  if (command === "fmt") show("fmt", { exit: p.status, ok: json.ok, parsed: json.parsed, formatted: json.formatted });
  return json;
}
function clean(src, options = {}) {
  const result = compile(src, { noCache: true, ...options });
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.svg.length > 0);
  return result.svg;
}
function formatCLI(src) {
  const f = runCLI("fmt", src, 0);
  assert.ok(f.ok && f.parsed);
  assert.equal(f.formatted, formatChecked(src).formatted);
  return f.formatted;
}

function keepBoundary(src) {
  const out = formatCLI(src);
  const before = clean(src);
  const facts = describe(src).keeps;
  assert.equal(facts[0].grade, "hard");
  assert.equal(facts[0].residual_mm, 0);
  const control = src.replace("\nnorth up", " hard\nnorth up");
  const safe = formatChecked(control).formatted;
  assert.equal(clean(safe), before);
  assert.deepEqual(describe(safe).keeps, facts);
  const second = runCLI("fmt", out, 2);
  assert.equal(second.parsed, false);
  assert.equal(second.formatted, out);
  assert.equal(compile(out).svg, "");
  show("second parse", ranges(out));
  show(
    "compile codes",
    compile(out).diagnostics.map((d) => d.code),
  );
  show("explicit grade control", facts);
  assert.equal(errors(out)[0].message, 'Expected a statement but found "("');
}

const cases = {
  F1() {
    const src = plan(
      'let out = "in"',
      "set door(swing: (out))",
      "wall id=w exterior thickness 100 { (0,0) (5000,0) }",
      "door on w at center width 800",
    );
    const out = formatCLI(src);
    const before = clean(src);
    const after = clean(out);
    // Explicitly set the door at its declaration, bypassing both set and its printer.
    const direct = (word) =>
      clean(src.replace("set door(swing: (out))\n", "").replace("width 800", `width 800 swing ${word}`));
    assert.equal(before, direct("in"));
    assert.equal(after, direct("out"));
    assert.notEqual(before, after);
    const arc = (svg) => svg.match(/<path d="([^"]* A 800 800 [^"]*)"/)[1];
    show("swing arc before/after", [arc(before), arc(after)]);
    show(
      "set expression before/after",
      [src, out].map((t) => parse(t).plan.body[1].over[0].value),
    );
  },

  F2() {
    const src = plan('theme from "#123456"', 'theme { background: "#ef1234" }', room);
    const out = formatCLI(src);
    const bg = (text) => clean(text).match(/<rect [^>]*fill="([^"]+)"/)[1];
    show("background before/after", [bg(src), bg(out)]);
    assert.equal(bg(src), "#ef1234");
    assert.equal(bg(out), "#ffffff");
    assert.equal(clean(src), clean(out, { theme: { bg: "#ef1234" } }));
    assert.deepEqual(describe(src), describe(out));
  },

  F3() {
    keepBoundary(plan("axes { x at 0 }", room, "keep align r.left axis 1", "north up", "route ped (0,0) (0,2000)"));
  },

  F4() {
    keepBoundary(plan("component soft() {}", room, "keep fixed r.left at 0", "north up", "soft()"));
  },

  P1() {
    const src = plan("let net = 1", "schedule rooms", "net = 2", "room at (0,0) size net * 1000 x 3000");
    const f = runCLI("fmt", src, 2);
    assert.equal(f.formatted, src);
    show("parse", ranges(src));
    assert.equal(ranges(src)[0][4], "=");
    const control = src.replace("schedule rooms\nnet = 2", "net = 2\nschedule rooms");
    const facts = describe(control);
    assert.ok(facts.ok);
    assert.equal(facts.rooms[0].bbox.w, 2000);
    show("control", [facts.rooms[0].bbox.w, facts.diagnostics.map((d) => d.code)]);
  },

  P2() {
    const src = 'plan "中🏠" {\r\nlevel 0 {\r\nshow route\r\nped\r\n}\r\n}';
    show("parse", ranges(src));
    assert.deepEqual(
      ranges(src).map((row) => row[4]),
      ["show route", "ped"],
    );
    const moved = 'plan "中🏠" {\r\nshow route\r\nped\r\nlevel 0 {}\r\n}';
    const single = src.replace("route\r\nped", "route ped");
    assert.deepEqual(parse(moved).plan.showRoutes, ["ped"]);
    assert.deepEqual(errors(moved), []);
    assert.deepEqual(
      ranges(single).map((row) => row[4]),
      ["show route ped"],
    );
    const start = Buffer.byteLength('plan "中🏠" {\r\nlevel 0 {\r\n', "utf16le") / 2;
    show("expected sole range", [start, start + "show route\r\nped".length]);
  },

  P3() {
    const src = 'plan "P" {level 0 { accTitle "X" }}';
    const { ast, diagnostics } = runCLI("ast", src, 2);
    const err = ast.body[0].body[0];
    show("error node", err);
    show("diagnostic", [diagnostics[0].code, diagnostics[0].span]);
    assert.equal(err.kind, "error");
    assert.equal(err.span, undefined);
    assert.equal(parse(src).plan.body[0].body[0].span, undefined);
    assert.deepEqual(diagnostics[0].span, [20, 32]);
    assert.equal(src.slice(20, 32), 'accTitle "X"');
    const other = 'plan "P" {level 0 { broken }}';
    const s = parse(other).plan.body[0].body[0].span;
    assert.equal(other.slice(s.start, s.end), "broken");
  },

  P4() {
    const options = { world: makeVirtualWorld({ "unit.arch": 'plan "U" {component C() {' + room + "}}" }) };
    const cases = [
      plan('import "unit.arch": C as west.main', "west.main()"),
      plan("component C(west.main) {room at (0,0) size west.main x 3000}", "C(2000)"),
      plan("let f(west.main) = west.main", "room at (0,0) size f(2000) x 3000"),
    ];
    for (const src of cases) {
      show("source", src);
      assert.equal(clean(src, options), clean(src.replaceAll("west.main", "main"), options));
      const width = describe(src, options).rooms[0].bbox.w;
      assert.equal(width, 2000);
      show("parse codes, width", [parse(src).diagnostics.map((d) => d.code), width]);
    }
    const control = plan('import "unit.arch" as west.main');
    show("whole-file alias control", ranges(control));
    assert.equal(errors(control)[0].code, "E_DOTTED_DECL");
  },

  P5() {
    const src = 'plan "P" {room id=axis.3 at (0,0) size 3000x3000}';
    const d = errors(src)[0];
    show("initial", [d.code, d.hints]);
    const name = d.hints[0].match(/declare it as "([^"]+)"/)[1];
    const next = src.slice(0, d.span.start) + name + src.slice(d.span.end);
    show("after hint", [next, ranges(next)]);
    assert.equal(name, "3");
    assert.equal(errors(next)[0].code, "E_PARSE");
    clean(src.replace("axis.3", "axis_3"));
  },

  P6() {
    const src = 'plan "P" {site {}}';
    show("parse", ranges(src));
    assert.equal(errors(src)[0].code, "E_SITE_NO_STREET");
    assert.doesNotMatch(errors(src)[0].message, /terrain/);
    const control = 'plan "P" {site {terrain {tri (0,0,0) (1,0,0) (0,1,0)}}}';
    show("terrain-only site parse", ranges(control));
    assert.deepEqual(errors(control), []);
    assert.equal(compile(control).errors.length, 0);
  },

  B1() {
    for (const eol of ["\n", "\r\n"]) {
      const src = plan("let a = 1", "# group", "", "let b = 2").replaceAll("\n", eol);
      const out = formatCLI(src);
      assert.equal((out.match(/# group/g) ?? []).length, 1);
      assert.ok(out.includes("# group\n  let b"));
      const control = src.replace(`# group${eol}${eol}`, `${eol}# group${eol}`);
      const other = formatChecked(control).formatted;
      assert.ok(other.includes("let a = 1\n\n  # group"));
      show("blank before comment control", other);
    }
  },
};

const requested = process.argv.slice(2);
for (const key of requested.length ? requested : Object.keys(cases)) {
  assert.ok(Object.hasOwn(cases, key), `unknown case ${key}`);
  console.log(`\n[${key}]`);
  cases[key]();
}
