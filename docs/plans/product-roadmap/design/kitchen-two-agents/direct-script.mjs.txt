// The baseline: the same command written straight on the public package, without the example's code.
import { readFileSync, writeFileSync } from "node:fs";
import { compile, describe, lint } from "@chanmeng666/archlang";

const LIMIT = 600;
const LINE = /^( *furniture id=dw dishwasher at \()(\d+)(,\d+\) size 600x600 rotate 180[ \t]*\r?)$/gm;

function refuse(message) {
  console.error(message);
  process.exit(1);
}

const [, , input, wanted, output] = process.argv;
if (!input || !output || !/^\d+$/.test(wanted ?? "")) refuse("node target.mjs INPUT.arch TARGET OUTPUT.arch");
const target = Number(wanted);
const source = readFileSync(input, "utf8");
const first = compile(source).errors[0];
if (first) refuse(`${input}: ${first.message}`);
const lines = [...source.matchAll(LINE)];
const facts = describe(source);
if (lines.length !== 1 || facts.rooms.length !== 1) refuse("One room and one literal dw line are needed.");
const from = Number(lines[0][2]);
const last = facts.rooms[0].bbox.w - 100 - 600;
if (target < 100 || target > last) refuse(`The target must be from 100 to ${last}.`);

const candidates = new Set([from]);
for (let x = 100; x <= last; x += 100) candidates.add(x);
const place = (x) => source.replace(LINE, (_, head, _x, tail) => head + x + tail);
function passes(text) {
  const front = describe(text).furniture.find((f) => f.id === "sink")?.clear?.front;
  return compile(text).warnings.length + lint(text).length === 0 && front?.measured >= front?.declared;
}
const best = [...candidates]
  .filter((x) => passes(place(x)))
  .sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || Math.abs(a - from) - Math.abs(b - from) || a - b)[0];
if (best === undefined) refuse("No position passes.");
if (Math.abs(best - target) > LIMIT) refuse(`The nearest passing position, ${best}, is over ${LIMIT} mm away.`);
writeFileSync(output, place(best), { flag: "wx" });
console.log(JSON.stringify({ x: best }));
