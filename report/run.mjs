import { calc, decimal, printed, inches } from "./decimal.mjs";

import { isDeepStrictEqual } from "node:util";
import { compile, describe } from "../dist/index.js";

const selected = process.argv[2];
const seen = new Set();
const totals = {};
const seed = 33;
let state = seed;
function next(limit) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state % limit;
}

function probe(id, body, expected, issue, comparison) {
  if (selected && !id.startsWith(selected)) return;
  const src = 'plan "P" { ' + body + " }";
  if (seen.has(src)) throw Error("Duplicate plan " + id);
  seen.add(src);
  const result = compile(src, { noCache: true });
  const errors = result.diagnostics
    .filter((d) => d.severity === "error")
    .map((d) => ({
      code: d.code,
      message: d.message,
      span: d.span ?? null,
      text: d.span ? src.slice(d.span.start, d.span.end) : null,
      hints: d.hints,
    }));
  const rooms = errors.length ? [] : describe(src).rooms.map((r) => ({ id: r.id, label: r.label, box: r.bbox }));
  const actual = {
    errors,
    warnings: result.diagnostics.filter((d) => d.severity === "warning").map((w) => w.code),
    rooms,
  };
  const validSpans = errors.every(
    (e) => /^E_/.test(e.code) && e.span && 0 <= e.span.start && e.span.start < e.span.end && e.span.end <= src.length,
  );
  const problem = !validSpans || !expected(actual, src);
  const key = problem ? (issue ?? "UNEXPECTED") : id.startsWith("U") ? "OBSERVED" : "OK";
  totals[key] = (totals[key] ?? 0) + 1;
  if (selected || key !== "OK") console.log(JSON.stringify({ id, key, src, ...actual, comparison }));
  if (key === "UNEXPECTED") process.exitCode = 1;
}
const clean = (a) => !a.errors.length;
const label = (value) => (a) =>
  clean(a) &&
  isDeepStrictEqual(
    a.rooms.map((r) => r.label),
    [value],
  );
const located = (code) => (a, s) =>
  a.errors.length === 1 &&
  a.errors.every(
    (e) => e.code === code && e.span && 0 <= e.span.start && e.span.start < e.span.end && e.span.end <= s.length,
  );
const room = "room at (0,0) size 1mx1m";
const show = (expr) => room + ' label "{' + expr + '}"';
const noRoom = (a) => clean(a) && !a.rooms.length;
const reserved = (a, s) =>
  noRoom(a) || (a.errors.length === 1 && a.errors[0].text === "true" && a.errors[0].span.start === s.indexOf("true"));
probe("F1.let", "let true = false if true { " + room + " }", reserved, "F1");
probe("F1.let-control", "let flag = false if flag { " + room + " }", noRoom);
probe(
  "F1.param",
  "let f(false) = false " + show("f(10)"),
  (a, s) => label("10")(a) || (a.errors[0]?.text === "false" && a.errors[0].span.start === s.indexOf("false")),
  "F1",
);
probe("F1.param-control", "let f(n) = n " + show("f(10)"), label("10"));
probe(
  "F1.hint",
  "let true = 1000 room at (0,0) size tre x 2000",
  (a) => !a.errors.some((e) => e.hints?.includes('did you mean "true"?')),
  "F1",
);
probe(
  "F1.retry",
  "let true = 1000 room at (0,0) size true x 2000",
  (a, s) =>
    (clean(a) && a.rooms[0]?.box.w === 1000) ||
    (a.errors[0]?.text === "true" && a.errors[0].span.start === s.indexOf("true")),
  "F1",
);
probe("F1.retry-control", "let w = 1000 room at (0,0) size w x 2000", (a) => clean(a) && a.rooms[0]?.box.w === 1000);
probe("F2.write", "max = 1 " + show("max"), located("E_ASSIGN_UNDEF"), "F2");
probe("F2.control", "let max = 1 " + show("max"), label("1"));
probe("F2.other", "other = 1", located("E_ASSIGN_UNDEF"));
probe("F3.if", "if 1 {}", located("E_TYPE"), "F3");
probe("F3.while", "while 0 {}", located("E_TYPE"), "F3");
probe("F3.coord", "room at (true,0) size 1mx1m", located("E_TYPE"), "F3");
probe("F3.size", "room at (0,0) size true x 1m", located("E_TYPE"), "F3");
probe("F3.if-control", "if false {}", clean);
probe("F3.while-control", "while false {}", clean);
probe("F3.coord-control", room, clean);
probe("F3.size-control", "room at (0,0) size 1000 x 1m", clean);
const inString = (a, s) =>
  located("E_PARSE")(a, s) &&
  a.errors[0].span.start >= s.indexOf('="') + 2 &&
  a.errors[0].span.end <= s.lastIndexOf('"');
probe("F4.brace", 'let a="}" let b=2', inString, "F4");
probe("F4.brace-control", 'let a="\\}" let b=2', clean);
probe("F4.lex", 'let a="中{1 @}"', inString, "F4");
probe("F4.parse", 'let a="中{1+}" ' + room, inString, "F4");
probe("F4.parse-control", 'let a="中{1+2}" ' + room, clean);
probe("F4.eval-control", 'let a="中{1/0}"', (a, s) => located("E_DIV_ZERO")(a, s) && a.errors[0].text === "1/0");

// Variable end points are chosen independently of compiler output.
for (const [id, lo, hi] of [
  ["F5.positive", "9007199254740994", "9007199254740996"],
  ["F5.negative", "-9007199254740994", "-9007199254740992"],
  ["bounds.empty", "0", "0"],
  ["bounds.reverse", "1", "-1"],
  ["bounds.cross", "-3", "2"],
  ["bounds.safe", "9007199254740989", "9007199254740991"],
  ["bounds.cap", "0", "100000"],
]) {
  const count = BigInt(hi) - BigInt(lo);
  probe(
    id,
    show("len(" + lo + ".." + hi + ")"),
    label(String(count > 0n ? count : 0n)),
    id.startsWith("F") ? "F5" : undefined,
  );
}
const twoRooms = (a) =>
  clean(a) &&
  isDeepStrictEqual(
    a.rooms.map((r) => r.box.x),
    [0, 1000],
  );
probe(
  "F5.loop",
  "for i in 9007199254740994..9007199254740996 { room at ((i-9007199254740994)*1000,0) size 1mx1m }",
  twoRooms,
  "F5",
);
probe("F5.control", "for i in 0..2 { room at (i*1000,0) size 1mx1m }", twoRooms);
probe("bounds.over", "let a=len(0..100001)", located("E_RANGE_LIMIT"));
for (const end of [0, 1, 9999, 10000, 10001]) {
  const body = "let i=0 while i<" + end + " {i=i+1} " + show("i");
  probe("while." + end, body, end > 10000 ? located("E_WHILE_LIMIT") : label(String(end)));
}

for (const n of ["150000000000002", "-150000000000002"]) {
  probe("F6.literal." + n, show(n), label(printed(decimal(n))), "F6");
  probe("F6.str." + n, show("str(" + n + ")"), label(printed(decimal(n))), "F6");
}
probe("F6.control", show("150000000000002 - 150000000000000"), label("2"));
const fraction = (a, s) =>
  a.errors.some((e) => e.code === "E_IMPERIAL_FORM" && e.text === "1/2in") &&
  a.errors.every((e) => e.span && e.span.end <= s.length);
probe("F7.height", "room at (0,0) size 1mx1/2in", fraction, "F7");
probe("F7.width", "room at (0,0) size 1/2inx1m", fraction);
probe("F7.spaced", "room at (0,0) size 1m x 1/2in", fraction);
probe("F7.fixed", "room at (0,0) size 1mx0.5in", (a) => clean(a) && String(a.rooms[0].box.h) === inches("0", "0.5"));

for (const [tag, body, code] of [
  ["width0", "room at (0,0) size 0x1m", "E_ROOM_SIZE"],
  ["negative", "room at (0,0) size -1 x 1m", "E_ROOM_SIZE"],
  ["min", "room at (-33554432,0) size 1mx1m"],
  ["max", "room at (33553432,0) size 1mx1m"],
  ["over", "room at (33553433,0) size 1mx1m", "E_OUT_OF_RANGE"],
  ["under", "room at (-33554433,0) size 1mx1m", "E_OUT_OF_RANGE"],
  ["grid0", "grid 0 " + room],
  ["grid-minus", "grid -1", "E_PARSE"],
  ["overflow", "let n=" + "9".repeat(310), "E_NON_FINITE"],
  ["product", "let n=" + "9".repeat(200) + " * " + "9".repeat(200), "E_NON_FINITE"],
  ["exponent", "let n=2E-3", "E_NUMBER_EXPONENT"],
  ["plain", "let n=0.002"],
  ["short", "let n=false && (1/0==1)"],
  ["shortOr", "let n=true || (1%0==0)"],
  ["index", "let n=[1,2][-1]", "E_INDEX"],
  ["indexEnd", "let n=[1,2][2]", "E_INDEX"],
  ["fractionalIndex", show("[1,2][-0.9]")],
])
  probe("number." + tag, body, tag === "fractionalIndex" ? label("1") : code ? located(code) : clean);
for (const op of ["/", "%"]) {
  for (const rhs of ["0", "-0", "(2-2)", "0.0mm", "0.001in"]) {
    const expr = "4 " + op + " " + rhs;
    probe("zero." + op + rhs, "let n=" + expr, (a, s) => located("E_DIV_ZERO")(a, s) && a.errors[0].text === expr);
  }
  probe("nonzero." + op, show("4 " + op + " 2"), label(printed(calc(decimal("4"), op, decimal("2")))));
}
for (const part of ["0.5", "2.5", "2." + "4" + "9".repeat(80), "2.5" + "0".repeat(80) + "1", "0.0001"]) {
  probe("imperial." + part, show(part + "in"), label(inches("0", part)));
}
for (const places of [6, 40, 200, 300]) {
  const tiny = "0." + "0".repeat(places - 1) + "1";
  probe("tiny." + places, show(tiny + " / " + tiny), label(printed(calc(decimal(tiny), "/", decimal(tiny)))));
}
for (let i = 0; i < 80; i++) {
  // Three different source families. Operations use terminating binary operands
  // with a decimal oracle. Decimal thirds and ties are checked separately.
  const feet = String(1 + next(99)) + "." + String(next(1000)).padStart(3, "0");
  const part = String(next(12)) + "." + String(next(100000)).padStart(5, "0");
  probe("feet." + i, show(feet + "ft" + part + "in"), label(inches(feet, part)));
  const raw = String(i) + "." + String(next(1000000)).padStart(6, "0");
  const [unit, factor] = [
    ["mm", "1"],
    ["cm", "10"],
    ["m", "1000"],
  ][i % 3];
  probe(
    "metric." + i,
    show(raw + unit + " * 1000000"),
    label(printed(calc(calc(decimal(raw), "*", decimal(factor)), "*", decimal("1000000")))),
  );
  const a = (i % 2 ? "-" : "") + String(i + 1) + "." + ["125", "25", "5", "875"][next(4)];
  const b = ["2", "-4", "0.5", "-0.25", "1.25"][i % 5];
  const op = ["+", "-", "*", "/", "%"][Math.floor(i / 5) % 5];
  probe("arithmetic." + i, show(a + " " + op + " " + b), label(printed(calc(decimal(a), op, decimal(b)))));
}

// Exercise the same authored id in references with and without a dotted suffix.
const ids = [
  "wall",
  "Wall",
  "WALL",
  "room",
  "door",
  "opening",
  "window",
  "furniture",
  "column",
  "stair",
  "floor",
  "height",
  "width",
  "for",
  "while",
  "if",
  "else",
  "let",
  "min",
  "max",
  "true",
  "false",
  "axis",
  "axes",
  "id",
  "at",
  "in",
  "label",
  "level",
  "plan",
  "route",
  "above",
  "below",
  "edge",
  "left",
  "right",
  "top",
  "bottom",
  "center",
  "end",
  "start",
  "align",
  "gap",
  "size",
  "scale",
  "exterior",
  "partition",
  "walls",
  "from",
  "rooms",
  "set",
  "uses",
  "facing",
  "into",
  "anchor",
  "entry",
  "ground",
  "zone",
  "fill",
  "keep",
  "section",
  "roof",
  "look",
  "slab",
  "x",
  "X",
  "_",
];
const hyphen = ["left-of", "right-of", "top-left", "top-right", "bottom-left", "bottom-right"];
for (const id of [...ids, ...hyphen]) {
  const prefix = "room id=" + id + " at (0,0) size 3mx3m ";
  const suffixes = [
    ["relative", "room id=b right-of " + id + " size 3mx3m"],
    ["datum", "column at (" + id + ".cx,0) size 100x100"],
    ["inside", "furniture chair in " + id + " centered size 400x400"],
    ["edge", "walls from rooms exterior 200 partition 100 window on " + id + ".top at center width 800"],
  ];
  for (const [tag, tail] of suffixes) {
    const suspect = hyphen.includes(id) && (tag === "datum" || tag === "edge");
    probe(
      (suspect ? "F8." : "id.") + tag + "." + id,
      prefix + tail,
      (a) => clean(a) && a.rooms[0]?.id === id && (tag !== "relative" || a.rooms[1]?.box.x === 3000),
      suspect ? "F8" : undefined,
    );
  }
}
for (const id of ["top_left", "right_of"]) {
  probe("F8.control." + id, "room id=" + id + " at (0,0) size 3mx3m column at (" + id + ".cx,0) size 100x100", clean);
}
for (const [a, b] of [
  ["wall", "Wall"],
  ["room", "ROOM"],
  ["X", "x"],
  ["aB", "Ab"],
  ["max", "maX"],
]) {
  const p =
    "room id=" +
    a +
    " at (0,0) size 1mx1m room id=" +
    b +
    " right-of " +
    a +
    " size 1mx1m room id=c right-of " +
    b +
    " size 1mx1m";
  probe(
    "case." + a,
    p,
    (r) =>
      clean(r) &&
      isDeepStrictEqual(
        r.rooms.map((v) => [v.id, v.box.x]),
        [
          [a, 0],
          [b, 1000],
          ["c", 2000],
        ],
      ),
  );
}
probe("case.duplicate", "room id=a at (0,0) size 1mx1m room id=a at (1000,0) size 1mx1m", located("E_DUP_ID"));
probe(
  "case.miss",
  "room id=wall at (0,0) size 1mx1m room id=b right-of Wall size 1mx1m",
  (a, s) => located("E_LAYOUT_REF")(a, s) && a.errors[0].text === "Wall" && a.errors[0].hints?.[0]?.includes("wall"),
);
probe("case.repaired", "room id=wall at (0,0) size 1mx1m room id=b right-of wall size 1mx1m", twoRooms);

// Try the actual did-you-mean text, replacing just the mistyped word.
// The source that offered the bad hint is the finding. A correctly diagnosed retry
// is a negative control. The last run in each group tests an alternative that works.
for (const [tag, body, word, good] of [
  ["arity", "let n=sqr(4,9)", "sqr", "let n=sqrt(4)"],
  ["variadic", "let n=mx()", "mx", "let n=max(1)"],
  ["custom", "let near(a,b)=a let nears(x)=x let z=nearx(1)", "nearx", "let near(a,b)=a let nears(x)=x let z=nears(1)"],
  ["argument", "let x=1 let y=len(xx)", "xx", 'let x="a" let y=len(x)'],
]) {
  const key = "F9." + tag;
  const code = tag === "argument" ? "E_UNKNOWN_REF" : "E_UNKNOWN_FN";
  if (selected && !key.startsWith(selected) && !selected.startsWith(key)) continue;
  const src = 'plan "P" { ' + body + " }";
  const diag = compile(src).diagnostics.find((d) => d.code === code);
  const replacement = /^did you mean "([^"]+)"\?$/.exec(diag?.hints?.[0] ?? "")?.[1];
  const retry = replacement && body.replace(word, replacement);
  const retryCode = tag === "argument" ? "E_TYPE" : "E_ARITY";
  const usable = !retry || !compile('plan "P" { ' + retry + " }").errors.length;
  probe(key + ".hint", body, (a, s) => located(code)(a, s) && usable, "F9");
  if (retry && retry !== good) probe(key + ".retry", retry, usable ? clean : located(retryCode));
  probe(key + ".control", good, clean);
}
const placed = " place C() as p at (0,0)";
probe(
  "F10.hint",
  "component C() { let a.x=1 }" + placed,
  (a, s) => located("E_DOTTED_DECL")(a, s) && !a.errors[0].hints?.some((h) => h.includes("<instance>.x")),
  "F10",
);
probe("F10.retry", "component C() { let x=1 }" + placed + " let n=p.x", located("E_UNKNOWN_REF"));
probe("F10.control", "component C() { let x=1 let n=x }" + placed, clean);

probe("F11.array", "if [1/0] == [0] { let x=1%0 }", located("E_DIV_ZERO"), "F11");
probe("F11.nested", "if [[missing]] == [[0]] { let x=1/0 }", located("E_UNKNOWN_REF"), "F11");
probe("F11.other", "if [missing] != [0] {} else { let x=1/0 }", located("E_UNKNOWN_REF"), "F11");
probe("F11.scalar", "if 1/0 == 0 { let x=1%0 }", located("E_DIV_ZERO"));
probe("F11.control", "if [1/1] == [0] { let x=1%0 }", clean);
probe("F12.string", 'if "a" {} else {let n=1/0}', located("E_TYPE"), "F12");
probe("F12.named", "let n=1 if n {} else {let x=1/0}", located("E_TYPE"), "F12");
probe("F12.expression", "let n=1 let y=if n {1} else {1/0}", located("E_TYPE"));
probe("F12.control", "if true {} else {let n=1/0}", clean);

const texts = [
  "中文房间",
  "غرفة",
  "חדר",
  "東 A غرب",
  "é",
  "e\u0301",
  "A\u200bB",
  "A\u200cB",
  "A\u200dB",
  "A\ufeffB",
  "🧭",
  "👩\u200d🔧",
  "室".repeat(2048),
  "N".repeat(8192),
  "room ".repeat(256) + "end",
];
for (const [i, text] of texts.entries()) {
  const prefix = room + ' label "' + text;
  probe("text." + i, prefix + ' {2+3}"', label(text + " 5"));
  probe("literal." + i, prefix + ' \\{2+3\\}"', label(text + " {2+3}"));
  probe(
    "unicodeSpan." + i,
    prefix + ' {12%0}"',
    (a, s) =>
      located("E_DIV_ZERO")(a, s) && a.errors[0].text === "12%0" && a.errors[0].span.start === s.indexOf("12%0"),
  );
}
for (const [i, ch] of ["中", "ش", "א", "\u0301", "\u200b", "\u200c", "\u200d", "\ufeff"].entries()) {
  probe(
    "badId." + i,
    "room id=a" + ch + " at (0,0) size 1mx1m",
    (a, s) => located("E_PARSE")(a, s) && a.errors[0].text === ch,
  );
}
probe("nested.holes", show("if true {len([2,3])} else {1/0}"), label("2"));
probe("nested.call", 'let s="abc" ' + show("len(s)"), label("3"));
probe("nested.escaped", room + ' label "\\{中\\} {len([1,2])} \\}"', label("{中} 2 }"));

// A documented binary64 first reading is allowed to disagree with an exact decimal.
// Keep observations outside confirmed failures. The replay also checks their observed shape.
const exact = (a, op, b) => calc(decimal(a), op, decimal(b));
for (const [a, b] of [
  ["1", "0.1"],
  ["0.3", "0.1"],
  ["-0.3", "0.1"],
]) {
  probe(
    "U1.remainder." + a,
    show(a + " % " + b),
    label(a.startsWith("-") ? "-0.1" : "0.1"),
    undefined,
    printed(exact(a, "%", b)),
  );
}
const [num, den] = exact("0.3", "/", "0.1");
probe("U1.floor", show("floor(0.3 / 0.1)"), label("2"), undefined, String(num / den));
for (const raw of ["0.5005", "-0.5005"]) {
  probe("U1.tie." + raw, show(raw), label(raw.startsWith("-") ? "-0.5" : "0.5"), undefined, printed(decimal(raw)));
}
probe("U2.range", show("0.5..2.5"), label("[0.5, 1.5]"), undefined, "Fractional bounds unspecified");
for (const [id, s, n] of [
  ["combining", "e\u0301", "2"],
  ["joined", "👩\u200d🔧", "5"],
]) {
  probe("U3." + id, 'let s="' + s + '" ' + show("len(s)"), label(n), undefined, "One grapheme cluster");
}
const small = "0." + "0".repeat(324) + "1";
probe(
  "U4.underflow",
  "let n=" + small + " " + show("n == 0"),
  label("true"),
  undefined,
  String(decimal(small)[0] === 0n),
);
probe("U4.ratio", show(small + " / " + small), located("E_DIV_ZERO"), undefined, printed(exact(small, "/", small)));
// The syntax of inner quotes is unresolved. The misplaced location still counts once under F4.
probe(
  "F4.quote",
  show('len(\\"a\\")'),
  (a, s) => label("1")(a) || (located("E_PARSE")(a, s) && a.errors[0].span.start < s.lastIndexOf('"')),
  "F4",
);
probe("quote.control", 'let s="a" ' + show("len(s)"), label("1"));

for (const [id, expr, text] of [
  ["first", "0.1+0.2==0.3", "false"],
  ["sum", "(1+2)*4", "12"],
  ["precedence", "1+2*4", "9"],
  ["mod", "17%5*3", "6"],
  ["negative", "-17 % 5", "-2"],
  ["plus", "+4 / -2", "-2"],
  ["half", "round(-2.5)", "-2"],
  ["below", "floor(-2.5)", "-3"],
  ["above", "ceil(-2.5)", "-2"],
  ["zero", "-0", "0"],
  ["tiny", "0.0005m", "0.5"],
  ["tie", "0.0625", "0.063"],
  ["negativeTie", "-0.0625", "-0.063"],
  ["conditional", "if 2<3 {5%2} else {1/0}", "1"],
  ["deep", "[[1,2]]==[[1,2]]", "true"],
])
  probe("op." + id, show(expr), label(text));
for (let i = 0; i < 48; i++) {
  const a = (i % 2 ? "-" : "") + String(i + 1) + "." + String(next(10000)).padStart(4, "0");
  // Odd denominators include recurring decimals. Avoid exact display ties in this control.
  let b = ["3", "7", "11", "-13"][i % 4];
  let pair = exact(a, "/", b);
  const magnitude = pair[0] < 0n ? -pair[0] : pair[0];
  if (2n * ((magnitude * 1000n) % pair[1]) === pair[1]) {
    b = "17";
    pair = exact(a, "/", b);
  }
  probe("quotient." + i, show(a + " / " + b), label(printed(pair)));
}

if (!seen.size) throw Error("No case matched");
const problems = seen.size - (totals.OK ?? 0) - (totals.OBSERVED ?? 0);
console.log(JSON.stringify({ seed, plans: seen.size, problems, totals }));
