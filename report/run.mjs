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

function probe(id, body, expected, issue) {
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
  const problem = !expected(actual, src);
  const key = problem ? (issue ?? "UNEXPECTED") : "OK";
  totals[key] = (totals[key] ?? 0) + 1;
  if (selected || problem) console.log(JSON.stringify({ id, key, src, ...actual }));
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

if (!seen.size) throw Error("No case matched");
console.log(JSON.stringify({ seed, plans: seen.size, problems: seen.size - (totals.OK ?? 0), totals }));
