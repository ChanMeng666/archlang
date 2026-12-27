// Run from the repository root with a built dist/. No private parser or LSP imports.
import assert from "node:assert/strict";
import { isDeepStrictEqual as same } from "node:util";
import * as api from "../dist/index.js";

const seed = 0x5eed0505;
let state = seed;
function random(n) {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) % n;
}
const pick = (xs) => xs[random(xs.length)];
const counts = {},
  failures = {},
  seen = new Set();
const examples = new Map();
const preferred = { arc: 0, height: 0 };
function input(family, s) {
  assert(!seen.has(s), "duplicate input");
  seen.add(s);
  counts[family] = (counts[family] ?? 0) + 1;
  return s;
}
function check(ok, key, s, detail) {
  if (ok) return;
  failures[key] = (failures[key] ?? 0) + 1;
  if (!examples.has(key)) examples.set(key, { s, detail });
}
function apply(s, edits) {
  let right = s.length;
  for (const {
    span: { start, end },
    newText,
  } of [...edits].sort((x, y) => y.span.start - x.span.start)) {
    assert(0 <= start && start <= end && end <= right);
    s = s.slice(0, start) + newText + s.slice(end);
    right = start;
  }
  return s;
}
const codes = (s) =>
  api
    .compile(s)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code);
const ok = (s) => assert.deepEqual(codes(s), [], s);
const all = (s) => ({ start: 0, end: s.length });
const header = (i) => 'plan "户型🧭' + i + '" {';
const nl = (i, lines) => lines.join(i % 2 ? "\r\n" : "\n");
const span = (start, word) => ({ start, end: start + word.length });

// Apply signs to the extents of a rectangle. One quarter turn maps (x,y) to (-y,x).
function box(w, h, x0, y0, turn, mirror) {
  let x = mirror === "x" ? -w : w,
    y = mirror === "y" ? -h : h;
  for (let j = 0; j < turn; j++) [x, y] = [-y, x];
  return { x: x0 + Math.min(0, x), y: y0 + Math.min(0, y), w: Math.abs(x), h: Math.abs(y) };
}
function placement(i, name, width, depth, x, y) {
  const turn = i % 4,
    mirror = ["", "x", "y"][Math.floor(i / 4) % 3];
  return {
    text:
      " place wing(" +
      width +
      ") as " +
      name +
      " at (" +
      x +
      "," +
      y +
      ") rotate " +
      turn * 90 +
      (mirror ? " mirror " + mirror : ""),
    bbox: box(width, depth, x, y, turn, mirror),
  };
}

function geometry(i) {
  const w = 2200 + random(3201),
    h = 2000 + random(2401),
    x = random(500);
  const west = placement(i, "west", w, h, x, 0),
    east = placement(i + 5, "east", w + 100, h, 14000, x);
  const label = pick(["", "客房", "🦉"]);
  // The generator knows exactly which tokens belong to each declaration.
  function make(id = "bay", by = "width", wing = "wing") {
    return nl(i, [
      header(i),
      "component " + wing + "(" + by + ") {",
      " room id=" + id + " at (0,0) size " + by + " x " + h + ' label "' + label + '"',
      "}",
      'level 1 "一层" {',
      west.text.replace("wing(", wing + "("),
      east.text.replace("wing(", wing + "("),
      " furniture desk in west." + id + " centered size 1000x400",
      " furniture desk at (east." + id + ".cx,east." + id + ".cy) size 900x300 in east." + id,
      "}",
      'level 2 "二层" {',
      ' room id=bay at (0,0) size 3000x3000 label "bay"',
      " furniture desk in bay centered size 1000x400 # bay",
      "}",
      "}",
    ]);
  }
  const s = input("geometry", make());
  ok(s);
  for (const [word, first, last, to, expected] of [
    ["bay", "bay at", "bay.cy", "alcove", make("alcove")],
    ["width", "width)", "width x", "side", make(undefined, "side")],
    ["wing", "wing(", "wing(", "suite", make(undefined, undefined, "suite")],
  ]) {
    const cursor = s.lastIndexOf(last) + (i % (word.length + 1));
    const actual = api.definition(s, cursor);
    check(same(actual, span(s.indexOf(first), word)), "target", s, { word, actual });
    if (word !== "bay") {
      const h = api.hover(s, cursor);
      check(
        h?.span?.start === s.lastIndexOf(last) && h.span.end === s.lastIndexOf(last) + word.length,
        "hover span",
        s,
        h,
      );
    }
    const out = api.renameOutcome(s, cursor, to);
    const t = out?.edits && apply(s, out.edits);
    check(t === expected, "edit sites", s, { word, out });
    if (!t) continue;
    ok(t);
    const rooms = api.describe(t).levels?.flatMap((l) => l.rooms.map((r) => [r.id, r.bbox]));
    const id = word === "bay" ? to : "bay";
    check(
      same(rooms, [
        ["west." + id, west.bbox],
        ["east." + id, east.bbox],
        ["bay", { x: 0, y: 0, w: 3000, h: 3000 }],
      ]),
      "placed geometry",
      s,
      rooms,
    );
  }
  check(!api.rename(s, s.indexOf("bay at"), "客厅"), "non-identifier", s);
  check(api.completion(s, s.indexOf("# bay") + 3).length === 0, "comment", s);
  check(api.completion(s, s.indexOf('"bay"') + 2).length === 0, "label", s);
}

function inferred(i) {
  const bare = pick(["kitchen", "bath", "hall", "bedroom", "garage"]);
  const marked = "x_" + bare;
  const [from, to] = i % 2 ? [bare, marked] : [marked, bare];
  const label = i % 3 === 0 ? ' label "室"' : i % 3 === 1 ? ' label ""' : "";
  const s = input(
    "roomUse",
    nl(i, [
      header(i),
      "component wing(w) {",
      " room id=" + from + " at (0,0) size w x 3000" + label,
      "}",
      placement(i, "west", 3000 + i, 3000, 0, 0).text,
      placement(i + 1, "east", 4000, 3000, 10000, 0).text,
      "}",
    ]),
  );
  ok(s);
  const out = api.renameOutcome(s, s.indexOf("id=") + 3, to);
  // The dot survives normalization. Only the underscore starts a fresh vocabulary word.
  const expected = (id) => (label.includes("室") || id === bare ? [] : [bare]);
  const reading = (t, id) => {
    const uses = api.describe(t).rooms.map((r) => r.uses);
    assert.deepEqual(uses, [expected(id), expected(id)], t);
    return uses;
  };
  const was = reading(s, from);
  const t = s.replace("id=" + from, "id=" + to);
  ok(t);
  const now = reading(t, to);
  check(same(was, now) ? !!out?.edits && apply(s, out.edits) === t : !!out?.refused, "room use changed", s, {
    out,
    was,
    now,
  });
}

function arc(i) {
  // The semicircle has centre (r,0). At (r,-d), 2d+50 < r, the arc is farther
  // away than the straight wall y=-(2d+50). Its chord is closer than that wall.
  const r = 2000 + 2 * random(2001),
    d = 300 + random(300);
  const s = input(
    "arc",
    nl(i, [
      header(i),
      "wall id=w exterior thickness 200 { (0,0) arc (" + 2 * r + ",0) radius " + r + " cw }",
      "wall id=y partition thickness 100 { (0," + (-2 * d - 50) + ") (" + 2 * r + "," + (-2 * d - 50) + ") }",
      "door sliding at (" + r + "," + -d + ") width 900",
      "}",
    ]),
  );
  assert(r - d > d + 50);
  ok(s);
  const a = api.codeActions(s, all(s)).find((a) => a.diagnostic.code === "W_DOOR_OFF_WALL");
  const safe = s.replace("at (" + r + "," + -d + ")", "on y at 50%");
  ok(safe);
  if (a?.isPreferred) {
    preferred.arc++;
    const t = apply(s, a.edits);
    const errors = codes(t);
    check(!errors.length && api.resolvePlan(t).ir.elements.at(-1).host.wallId === "y", "preferred arc attachment", s, {
      title: a.title,
      errors,
    });
  }
}

function bindings(i) {
  const s = input(
    "bindings",
    nl(i, [
      header(i),
      " let n = " + (1 + random(3)),
      " let f(a) = a",
      " for i in 0..n {",
      "  let f(x,y) = x+y",
      '  room at (i*7000,0) size f(1000,2000) x 3000 label "房 {f(i,' + (i + 1) + ')}"',
      " }",
      "}",
    ]),
  );
  ok(s);
  const use = s.indexOf("f(1000");
  const expected = span(s.indexOf("f(x"), "f");
  check(same(api.definition(s, use), expected), "inner function", s);
  const sig = api.signatureHelp(s, s.indexOf("2000)"));
  check(same(sig?.params, ["x", "y"]) && sig.activeParameter === 1, "signature", s, sig);
  const list = api.completion(s, s.indexOf("..n") + 2);
  check(
    !list.some((c) => c.label === "i"),
    "loop header",
    s,
    list.filter((c) => c.label === "i"),
  );
  const r = api.renameOutcome(s, use, "sum");
  const t = s.replace("f(x", "sum(x").replace("f(1000", "sum(1000").replace("f(i", "sum(i");
  check(r?.edits && apply(s, r.edits) === t, "function rename", s, r);
  const labels = api.describe(t).rooms.map((r) => r.label);
  check(
    labels.every((v, j) => v === "房 " + (j + i + 1)) && labels.length === Number(s.match(/n = (\d)/)[1]),
    "labels",
    s,
    labels,
  );
}
function straight(i) {
  const len = 3000 + random(2000),
    width = 2 * (300 + random(250));
  const s = input(
    "straight",
    nl(i, [
      header(i),
      "wall id=w exterior thickness 200 { (0,0) (" + len + ",0) }",
      "window at (" + len / 2 + ",500) width " + width,
      "}",
    ]),
  );
  ok(s);
  const fix = api.codeActions(s, all(s)).find((a) => a.diagnostic.code === "W_WINDOW_OFF_WALL");
  const t = fix && apply(s, fix.edits);
  check(
    fix?.isPreferred &&
      !codes(t).length &&
      !api.compile(t).diagnostics.some((d) => d.code === "W_WINDOW_OFF_WALL") &&
      same(api.resolvePlan(t).ir.elements.at(-1).at, { x: len / 2, y: 0 }),
    "straight midpoint",
    s,
    fix,
  );
}
function partial(i, s) {
  input("editing", s);
  const cursor = i % 2 === 0 ? s.length : random(s.length + 1);
  function bounds(x) {
    return !x || (0 <= x.start && x.start <= x.end && x.end <= s.length);
  }
  try {
    const h = api.hover(s, cursor),
      d = api.definition(s, cursor);
    check(bounds(h?.span) && bounds(d), "cursor bounds", s, { cursor, h, d });
    api.completion(s, cursor, undefined, (start, end) =>
      check(bounds({ start, end }) && start <= cursor && cursor <= end, "replacement bounds", s, {
        cursor,
        start,
        end,
      }),
    );
    api.signatureHelp(s, cursor);
    const r = api.renameOutcome(s, cursor, "nextName");
    if (r?.edits) apply(s, r.edits);
    const range = { start: cursor, end: cursor };
    for (const a of [...api.codeActions(s, range), ...api.refactorActions(s, range)]) apply(s, a.edits);
    const ds = api.compile(s).diagnostics;
    if (process.argv.includes("--spans") && ds.some((d) => !bounds(d.span)))
      console.log(
        s.length,
        JSON.stringify(s.slice(-36)),
        ds.filter((d) => !bounds(d.span)).map((d) => [d.code, d.span]),
      );
    check(
      ds.every((d) => bounds(d.span)),
      "diagnostic bounds",
      s,
      ds.filter((d) => !bounds(d.span)).map((d) => [d.code, d.span]),
    );
  } catch (e) {
    check(false, "exception", s, { cursor, error: String(e) });
  }
}

for (let i = 0; i < 256; i++) {
  geometry(i);
  inferred(i);
  arc(i);
  bindings(i);
  straight(i);
}
const fragments = [
  'component pair(a,b) { room id=q at (0,0) size a x b label "休息室 {b}" }\nplace pair(3000,4000) as west at (0,0) rotate 270 mirror y',
  "let f(x) = if x == 0 { 2 } else { x+1 }\nlet n = f(2)\nfor k in 0..n { let z = [1,2][k] }",
  'level 1 "上层" { wall id=w exterior thickness 100 { (0,0) (3000,0) } door on w at 50% width 900 }',
  'room id=卧室 at (0,0) size 2000x2500 label "居室"\n# 备注',
  'room id=hall at (0,0) size 3000x3000 label ""\nfurniture chair against hall.top offset hall.cx size 400x400',
  "stair id=s dir up width 900 { flight at (0,0) size 900x2500 landing at (0,2500) size 900x900 winders 3 turn left }",
  'let p = 3000\nroom id=a at (0,0) size p x 3000 label "🙃 {p}"\nroom id=b right-of a size p x 3000',
];
for (let i = 0; i < 1280; i++) {
  const f = pick(fragments);
  const cut = random(f.length + 1);
  const added = pick(["", "{", "}", ")", "..", "#", "\\", '"', "(", "]", "⚡", "网格", "0%", " a "]);
  partial(i, nl(i, [header(i), f.slice(0, cut) + added + (i % 3 ? "" : f.slice(cut + 1) + "\n}")]));
}
for (const n of [0, 1, 249, 250, 251, 255, 256, 257, 1024]) {
  partial(0, header(n) + "\nlet k = " + "(".repeat(n) + "1" + ")".repeat(n));
  partial(0, header(n) + "\nlet k = 7\nroom id=" + "a".repeat(n) + ' at (0,0) size k x 400 label "{k');
}
for (const n of [-33554433, -33554432, -33554431, 33554431, 33554432, 33554433])
  partial(0, 'plan "界" { column at (' + n + ",0) size 100x100 }");
partial(0, 'plan "大" {\nlet wide = 4000\n#' + "x".repeat(120000) + '\nroom at (0,0) size wide x 3000 label "{wide');

// A positive sill-to-head gap must survive a preferred edit, even at an exact tie.
// Include both explicit sills and the 900 mm default.
function height(i) {
  const sill = i % 2 === 0 ? 900 : 100 + random(1500);
  const wall = sill + (i % 3) - 1;
  const s = input(
    "height",
    nl(i, [
      header(i),
      "wall id=w exterior thickness 200 height " + wall + " { (0,0) (" + (4000 + i) + ",0) }",
      "window on w at center width 900 " + (i % 2 === 0 ? "" : "sill " + sill + " ") + "head 2100",
      "}",
    ]),
  );
  assert.deepEqual(codes(s), ["E_OPENING_ABOVE_WALL"]);
  const first = api.codeActions(s, all(s)).find((a) => a.isPreferred);
  if (!first) return;
  preferred.height++;
  const t = apply(s, first.edits);
  const after = codes(t);
  check(after.length === 0, "head fix still invalid", s, { sill, wall, after });
  const next = api.codeActions(t, all(t)).find((a) => a.isPreferred);
  if (next) check(apply(t, next.edits) !== t, "head fix is now a no-op", s, { sill, wall, after });
}
for (let i = 0; i < 192; i++) height(i);

// Count distinct bodies again without titles and line-ending differences.
const bodies = new Set([...seen].map((s) => s.replace(/^plan "[^"]*" /, "").replaceAll("\r", "")));
assert(bodies.size >= 2000);
console.log(
  JSON.stringify({ seed, inputs: seen.size, distinctBodies: bodies.size, counts, preferred, failures }, null, 2),
);
if (process.argv.includes("--examples"))
  for (const [key, { s, detail }] of examples) console.log(key, JSON.stringify(detail), s.slice(0, 900));
