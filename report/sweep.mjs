// Run from the repository root after npm run build. No fixture files or network access.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compile, describe, formatChecked, lint, offsetToLineCol } from "../dist/index.js";

// An independent rectangle model. Mirror in the component frame, then use
// an integer rotation matrix about its origin and translate the four corners.
function bounds(w, h, { x, y, turn, mirror }) {
  const [c, s] = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ][turn];
  const u = mirror === "x" ? -w : w;
  const v = mirror === "y" ? -h : h;
  const corners = [
    [0, 0],
    [u, 0],
    [u, v],
    [0, v],
  ];
  const xs = corners.map(([i, j]) => x + c * i - s * j);
  const ys = corners.map(([i, j]) => y + s * i + c * j);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
}

const seed = 0x71c0de;
let state = seed;
function draw(n) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return Math.floor((state / 2 ** 32) * n);
}
const nl = (i) => (i % 2 ? "\r\n" : "\n");
const bom = (i) => (i % 5 === 0 ? "\uFEFF" : "");
const R = 2 ** 25;
const units = (s) => Buffer.byteLength(s, "utf16le") / 2;
const unique = new Set();
let pages = 0;
let fixes = 0;

// These plans use no multiline strings. Match quoted strings before comments,
// including a quoted "#" and escaped quotes. No compiler lexer in this oracle.
function comments(src) {
  return Array.from(src.matchAll(/"(?:\\.|[^"\\])*"|#[^\r\n]*/g), (m) => m[0])
    .filter((x) => x.startsWith("#"))
    .map((x) => x.trimEnd());
}
function remember(src) {
  if (unique.has(src)) throw Error("duplicate input");
  unique.add(src);
}
function canonical(src) {
  const f = formatChecked(src);
  assert.equal(f.parsed, true, JSON.stringify(f.diagnostics));
  const g = formatChecked(f.formatted);
  assert.equal(g.parsed, true, JSON.stringify(g.diagnostics));
  assert.equal(g.formatted, f.formatted);
  return f.formatted;
}
const warnings = (ds) => ds.map(({ code, severity, level, message }) => [code, severity, level, message]);

function valid(i) {
  const multi = i % 4 < 2;
  const label = ["", "东厢", "卧室 #1", '客厅 "南"'][draw(4)];
  const w = 1000 + 100 * draw(60);
  const h = 1000 + 100 * draw(60);
  const ground = [-100000, 0, 100000][draw(3)];
  const datum = [-10000000, 0.001, 10000000][draw(3)];
  const frames = ["a", "b"].map((name, j) => ({
    name,
    x: (j ? 1 : -1) * (10000 + draw(1000)),
    y: draw(2000) - 1000,
    turn: j ? draw(4) : Math.floor(i / 4) % 4,
    mirror: ["x", "y", ""][draw(3)],
  }));
  const place = (f) =>
    `place Unit(${w - 300}+300) as ${f.name} at (${f.x},${f.y}) rotate ${90 * f.turn}` +
    (f.mirror ? ` mirror ${f.mirror}` : "") +
    ` # ${f.name}`;
  const src =
    bom(i) +
    [
      `# 图 ${i}`,
      `plan "住宅🏠${i}" {`,
      `north ${[0, R, "up", 89.99999][draw(4)]}`,
      `site { ground ${ground} datum ${datum} "高程" }`,
      "component Unit(w) {",
      "# 内",
      `room id=r at (0,0) size w x ${h} label ${JSON.stringify(label)}`,
      "}",
      ...(multi ? ['level 0 "一层" {'] : []),
      place(frames[0]),
      i % 3 ? "" : " \t ",
      "# 隔断",
      place(frames[1]),
      ...(multi ? ["}", 'level 1 "二层" {room id=u at (0,0) size 2m x 3m label "上"}'] : []),
      "}",
    ].join(nl(i));
  remember(src);
  const out = canonical(src);
  assert.equal(out.startsWith("\uFEFF"), !!bom(i));
  assert.deepEqual(comments(out), [`# 图 ${i}`, "# 内", "# a", "# 隔断", "# b"]);
  assert.match(out, /# a\n\n +# 隔断\n/);

  function read(text) {
    const c = compile(text, { noCache: true });
    assert.deepEqual(c.errors, []);
    const drawings = c.pages?.map((p) => p.svg) ?? [c.svg];
    assert.equal(drawings.length, multi ? 2 : 1);
    assert.ok(drawings.every((s) => s.includes("<svg")));
    const d = describe(text);
    assert.ok(d.ok);
    assert.equal(d.rooms.length, 2);
    assert.equal(d.heights.ground, ground);
    assert.equal(d.heights.datum_absolute, datum);
    for (const [j, f] of frames.entries()) {
      const r = d.rooms[j];
      assert.equal(r.id, f.name + ".r");
      assert.equal(r.label, label);
      assert.deepEqual(r.bbox, bounds(w, h, f));
      assert.equal(r.area_m2, (w * h) / 1e6);
    }
    if (multi) {
      assert.deepEqual(
        d.levels.map((l) => l.level),
        [0, 1],
      );
      assert.deepEqual(d.levels[1].rooms[0].bbox, { x: 0, y: 0, w: 2000, h: 3000 });
    }
    // Full facts, no deletion of arbitrary fields. These fixtures have no
    // authored fixes. Diagnostic locations can move when whitespace changes.
    const { diagnostics, ...facts } = d;
    return { drawings, facts, messages: warnings(diagnostics), lint: warnings(lint(text)) };
  }
  const before = read(src);
  const after = read(out);
  assert.deepEqual(after, before);
  pages += before.drawings.length;
}

// A single bad fragment, bracketed by known strings. Compute positions from
// the prefix, including BOM, CRLF and astral characters. No search for the
// parser's chosen token. Each row also gives a legal replacement.
const faults = [
  ["north ", "rihgt", "", "E_PARSE", "right"],
  ["grid ", "33554433", "", "E_OUT_OF_RANGE", "33554432"],
  ["north ", "33554433", "", "E_OUT_OF_RANGE", "33554432"],
  ["site { ", "ground -100001", " }", "E_GROUND_RANGE", "ground -100000"],
  ["site { ", 'datum 10000000.001 "高"', " }", "E_SITE_DATUM", 'datum 10000000 "高"'],
  ["place C() as a at (0,0) rotate ", "45", "", "E_PARSE", "90"],
  ["place C() as a at (0,0) mirror ", "z", "", "E_PARSE", "x"],
  ["room ", "id foo", " at (0,0) size 2mx3m", "E_PARSE", "id=foo"],
  ["units ", "cm", "", "E_PARSE", "mm"],
  ["room id=", "west.r", " at (0,0) size 2mx3m", "E_DOTTED_DECL", "r"],
  ["site { terrain { tri ", "(0,0,100001)", " (1,0,0) (0,1,0) } }", "E_TERRAIN_POINT", "(0,0,100000)"],
  ["paper ", "A7", "", "E_PARSE", "A4"],
];
function invalid(i) {
  const [head, bad, tail, code, good] = faults[Math.floor(i / 2) % faults.length];
  const lines = [`plan "图🏠${i}" {`, "component C() {}", ...Array(draw(5)).fill("# 注释")];
  const indent = " ".repeat(draw(8)) + (draw(2) ? "\t" : "");
  const pre = bom(i) + lines.join(nl(i)) + nl(i) + indent + head;
  const post = tail + nl(i) + "}";
  const src = pre + bad + post;
  remember(src);
  const f = formatChecked(src);
  assert.equal(f.parsed, false);
  assert.equal(f.formatted, src);
  const err = f.diagnostics.find((d) => d.code === code);
  assert.ok(err);
  assert.deepEqual(err.span, { start: units(pre), end: units(pre + bad) });
  assert.deepEqual(offsetToLineCol(src, err.span.start), { line: lines.length + 1, col: units(indent + head) + 1 });
  assert.equal(formatChecked(pre + good + post).parsed, true);
  for (const fix of err.fixes ?? []) {
    if (fix.applicability !== "machine-applicable") continue;
    let next = src;
    for (const { span, newText } of [...fix.edits].sort((a, b) => b.span.start - a.span.start))
      next = next.slice(0, span.start) + newText + next.slice(span.end);
    assert.equal(next, pre + good + post);
    assert.equal(formatChecked(next).parsed, true);
    fixes++;
  }
}

// Bounded smoke probes for the parser and printer. The process limit is a
// harness precaution. A timeout would require investigation on its own.
function extremes() {
  for (const depth of [255, 256, 257]) {
    const src = 'plan "P" {' + "if true {".repeat(depth) + "let n=1" + "}".repeat(depth + 1);
    if (depth <= 256) canonical(src);
    else {
      const f = formatChecked(src);
      assert.equal(f.parsed, false);
      assert.equal(f.formatted, src);
      assert.equal(f.diagnostics[0].span.start, src.lastIndexOf("{"));
    }
  }
  const long = " ".repeat(100000);
  const s = `plan "A${long}B" { # 长${long}尾\r\n}`;
  const out = canonical(s);
  assert.ok(out.includes(`"A${long}B"`));
  assert.deepEqual(comments(out), [`# 长${long}尾`]);
  const notes = Array.from({ length: 2000 }, (_, j) => `# ${j}`);
  assert.deepEqual(comments(canonical(`plan "P" {\n${notes.join("\n")}\n}`)), notes);
  const bad = `plan "P" {\n${"grid 33554433\n".repeat(2000)}}`;
  const refused = formatChecked(bad);
  assert.equal(refused.parsed, false);
  assert.equal(refused.formatted, bad);
  assert.ok(refused.diagnostics.some((d) => d.code === "E_DIAGNOSTIC_LIMIT"));
  for (const x of [-R, R]) {
    const src = `plan "P" { axes { x at ${x} } }`;
    const out = canonical(src);
    for (const text of [src, out]) assert.equal(describe(text).axes.x[0].pos, x);
  }
}

if (process.argv[2] === "--extremes") {
  extremes();
  console.log("8 extreme cases passed");
} else {
  for (const [exercise, count] of [
    [valid, 2304],
    [invalid, 768],
  ]) {
    for (let i = 0; i < count; i++) {
      try {
        exercise(i);
      } catch (e) {
        console.error(`seed=${seed} ${exercise.name} i=${i}`);
        throw e;
      }
    }
    console.log(`${exercise.name}: ${count} passed`);
  }
  console.log(`${unique.size} distinct generated plans, ${pages} page pairs, ${fixes} automatic edits replayed`);
  const child = spawnSync(
    process.execPath,
    ["--max-old-space-size=256", fileURLToPath(import.meta.url), "--extremes"],
    { timeout: 15000, stdio: "inherit" },
  );
  if (child.error) throw child.error;
  assert.equal(child.status, 0, child.signal ?? "extreme case failure");
}
