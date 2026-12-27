// Read the examples directly out of the report. Assertions pin observed behavior
// at the audited commit. A future correction should make the corresponding pin fail.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { applyFixes, compile, finish, lint, repair, resolvePlan } from "../dist/index.js";

const report = readFileSync(new URL("../REPORT.md", import.meta.url), "utf8");
const diagnostics = (s) => [...compile(s, { noCache: true }).diagnostics, ...lint(s)];
const codes = (s) => diagnostics(s).map((d) => d.code);
const clean = (s) => assert.deepEqual(codes(s), []);
const element = (s, k) => resolvePlan(s).ir.elements.find((e) => e.kind === k);
function cli(s, ...opts) {
  const p = spawnSync(process.execPath, ["dist/cli.js", "fix", "-", ...opts], {
    input: s,
    encoding: "utf8",
    timeout: 10000,
  });
  if (p.error) throw p.error;
  assert([0, 2].includes(p.status), p.stderr);
  return p;
}
function preview(s) {
  const p = cli(s, "--dry-run", "--json");
  const { ok, passes, applied, unresolved, diff, source_hash, output_hash } = JSON.parse(p.stdout);
  const log = {
    exit: p.status,
    ok,
    passes,
    applied: applied.map((f) => f.code),
    unresolved,
    unchanged: source_hash === output_hash,
    hasDiff: !!diff,
  };
  console.log("CLI", log);
  return log;
}
function output(s) {
  const t = cli(s, "-o", "-", "--quiet").stdout;
  assert(t.includes('plan "P"'));
  assert.equal(cli(t, "-o", "-", "--quiet").stdout, t);
  return t;
}
function paste(s, code) {
  const d = diagnostics(s).find((d) => d.code === code);
  const [f] = d.fixes;
  assert.equal(f.applicability, "machine-applicable");
  const { output: t, applied } = applyFixes(s, [f]);
  assert.equal(applied.length, 1);
  const [{ span, newText }] = f.edits;
  assert.equal(t, s.slice(0, span.start) + newText + s.slice(span.end));
  console.log(
    code,
    "=>",
    newText,
    diagnostics(t).map((d) => [d.code, d.message]),
  );
  return t;
}
function transform(s, fn = repair, opts = {}) {
  const r = fn(s, opts);
  assert.equal(fn(r.source, opts).source, r.source);
  console.dir(
    {
      before: codes(s),
      after: codes(r.source),
      changed: r.changed,
      changes: r.changes.map((c) => (c.stage ? c.text : [c.id, c.from, c.to, c.reason])),
      unresolved: r.unresolved,
    },
    { depth: null },
  );
  return r;
}
const off = "W_DOOR_OFF_WALL";
const high = "E_OPENING_ABOVE_WALL";
const sill = "E_SILL_ABOVE_HEAD";
const cases = {
  "01"(s) {
    assert.deepEqual(codes(s), ["W_FURNITURE_OVERLAP"]);
    const r = transform(s);
    assert.deepEqual(r.changes[0].to, { x: 2000, y: 50 });
    assert.deepEqual(r.unresolved, []);
    clean(r.source);
    // The centre crosses y=0. The other run has y=1000 throughout.
    assert.equal(element(s, "opening").at.y, 1000);
    for (const w of [1999, 2000, 2001]) {
      const q = repair(s.replace("width 2000", "width " + w));
      assert.equal(q.changed, w >= 2000);
      if (w < 2000) assert.match(q.unresolved[0].reason, /through wall/);
    }
  },
  "02"(s) {
    const r = transform(s);
    assert.deepEqual(r.changes[0].to, { x: 1000, y: 1500 });
    assert.deepEqual(r.unresolved, []);
    assert.deepEqual(codes(r.source), ["W_ROOM_DISCONNECTED", "W_NO_ENTRANCE"]);
    const b = resolvePlan(r.source).ir.elements.find((e) => e.id === "b");
    assert.equal((1800 - 1200) * (b.at.y + b.size.h - 100 - 2000), 240000);
    const filled = s.replace("furniture id=a", "room at (1200,2000) size 600x2000\nfurniture id=a");
    assert.deepEqual(repair(filled).changes[0].to, { x: 1000, y: 1500 });
  },
  "03"(s) {
    assert.deepEqual(codes(s), [off]);
    const t = paste(s, off);
    assert.deepEqual(codes(t), [high]);
    assert.match(t, /door on p at 50%/);
    clean(t.replace("door on p", "door on w"));
    const log = preview(s);
    assert.equal(log.passes, 0);
    assert.deepEqual(log.unresolved, [off]);
    assert.equal(output(s), s);
    const full = s.replace("height 1800 ", "");
    assert.match(output(full), /door on p/);
  },
  "04"(s) {
    const t = paste(s, "W_WINDOW_OFF_WALL");
    assert.equal(output(s), t);
    clean(t);
    const u = t.replace("20%", "25%");
    clean(u);
    const p = element(t, "window").at,
      q = element(u, "window").at;
    const radial = 2500 / Math.SQRT2;
    assert(Math.hypot(q.x - 2500 + radial, q.y + radial) < 0.001);
    assert(Math.hypot(p.x - q.x, p.y - q.y) > 390);
    console.log({ actual: p, radial: q });
  },
  "05"(s) {
    const alt = s.replace("(0,0) (4000,0) (4000,4000) (0,4000)", "(4000,0) (4000,4000) (0,4000) (0,0)");
    const points = [s, alt].map((x) => {
      const t = paste(x, off);
      assert.equal(output(x), t);
      clean(t);
      return element(t, "door").at;
    });
    console.log(points);
    assert.deepEqual(points, [
      { x: 2000, y: 0 },
      { x: 4000, y: 2000 },
    ]);
  },
  "06"(s) {
    const t = paste(s, off);
    assert.equal(output(s), t);
    assert.deepEqual(codes(t), ["W_OPENING_PAST_WALL_END"]);
    assert(Math.abs(element(t, "door").at.x - 335.54) < 1e-6);
    clean(t.replace("0.001%", "450"));
    const end = s.replace("33554000", "5000").replace("450,1000", "0,1000");
    assert.deepEqual(codes(paste(end, off)), ["W_OPENING_PAST_WALL_END"]);
  },
  "07"(s) {
    const t = paste(s, off);
    const log = preview(s);
    assert(log.ok && !log.unresolved.length);
    assert.equal(output(s), t);
    assert.deepEqual(codes(t), ["W_OPENING_OVERLAP"]);
    assert.deepEqual(element(t, "door").at, element(t, "window").at);
    clean(output(s.replace("window on w at 50%", "window on w at 20%")));
  },
  "08"(s) {
    const t = paste(s, "E_ARC_RADIUS");
    assert.equal(output(s), t);
    clean(t);
    const actual = t.replace("L = 4000", "L = 3000");
    const expected = s.replace("radius 500", "radius 2000").replace("L = 4000", "L = 3000");
    clean(actual);
    clean(expected);
    const xs = [actual, expected].map((plan) => element(plan, "wall").points[1].x);
    assert.deepEqual(xs, [4000, 3000]);
    console.log("after changing L", xs);
    const room = s.replace("wall exterior thickness 200 {", "room polygon").replace("cw }", "cw (L,4000) (0,4000)");
    assert.match(paste(room, "E_ROOM_ARC_RADIUS"), /arc \(4000,/);
  },
  "09"(s) {
    assert.deepEqual(codes(s), [high]);
    const t = paste(s, high);
    assert.deepEqual(codes(t), [sill]);
    assert.equal(output(s), t);
    clean(paste(s.replace("sill 3000", "sill 2999"), high));
    const low = s.replace("200 {", "200 height 900 {").replace("sill 3000 head 3100", "head 2100");
    assert.deepEqual(codes(paste(low, high)), [sill, high]);
    assert.equal(output(low), low);
  },
  10(s) {
    assert.deepEqual(codes(s), [sill, high]);
    assert.match(diagnostics(s).find((d) => d.code === high).message, /2100/);
    assert.equal(paste(s, high), s);
    const log = preview(s);
    assert.deepEqual(log.applied, Array(4).fill(high));
    assert(log.passes === 4 && log.exit === 2 && log.unchanged && !log.hasDiff);
    clean(s.replace("head 900", "sill 0 head 900"));
  },
  11(s) {
    const t = paste(s, "E_ROOM_ALIGN");
    assert.deepEqual(codes(t), ["E_ROOM_ALIGN_AXIS"]);
    const u = s.replace("align lef", "align top");
    assert(!compile(u).diagnostics.some((d) => d.severity === "error"));
    assert.equal(output(s), u);
    assert.equal(preview(s).passes, 2);
  },
  12(s) {
    const opt = { only: "sheet", reissue: true };
    const r = transform(s, finish, opt);
    clean(r.source);
    assert(!r.source.includes("# 留下"));
    const from = r.changes.find((c) => c.statement === "scale").from;
    assert.equal(from, "scale 1: # 留下\n 10");
    console.log({ from });
    assert.match(r.source, /paper A1 landscape\nscale 1:50/);
    clean(r.source.replace("scale 1:50", "scale 1: # 留下\n 50"));
    const paper = s.replace(from, "paper A4 # 留下\n landscape\nscale 1:50");
    const alt = finish(paper, opt);
    assert(alt.changed && !alt.source.includes("# 留下"));
  },
  13(s) {
    clean(s);
    const r = transform(s, finish);
    assert.deepEqual(r.unresolved, []);
    assert.deepEqual(codes(r.source), ["W_OPENING_NOT_DIMENSIONED"]);
    clean(r.source.replace("dims auto all", "dims auto overall"));
  },
  14(s) {
    const [d] = diagnostics(s);
    assert.equal(d.code, "W_POCKET_RUN");
    assert(!d.fixes);
    const phrase = d.hints[0].match(/slide right/)[0];
    const t = s.replace("slide left", phrase);
    console.log(d.hints[0], diagnostics(t)[0].message);
    assert.deepEqual(codes(t), ["W_POCKET_RUN"]);
    assert.match(diagnostics(t)[0].message, /200 mm short/);
    assert.deepEqual(codes(t.replace("2000", "2199")), ["W_POCKET_RUN"]);
    clean(t.replace("2000", "2200"));
  },
  15() {
    const newText = 'plan "P" {}';
    const f = {
      title: "insert",
      applicability: "machine-applicable",
      edits: [{ span: { start: 0, end: 0 }, newText }],
    };
    const r = applyFixes("", [f]);
    const result = [r.output, r.applied.length, r.skipped.length];
    console.log(JSON.stringify(result));
    assert.deepEqual(result, ["", 1, 0]);
    assert.equal(applyFixes("客", [f]).output, newText + "客");
  },
};
let checked = 0;
for (const [id, test] of Object.entries(cases).sort(([a], [b]) => a.localeCompare(b))) {
  if (process.argv[2] && process.argv[2] !== id) continue;
  console.log("\nCase", id);
  const section = report.split("## " + id + ". ")[1].split("\n## ")[0];
  const s = section.match(/```arch\n([\s\S]+?)```/)?.[1];
  if (id !== "15") assert(s);
  test(s);
  checked++;
}
assert(checked > 0, "Use a case number from 01 to 15");
console.log("\nReproduced", checked, "cases.");
