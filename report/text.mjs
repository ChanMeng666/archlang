import assert from "node:assert/strict";
import {
  compile,
  describe,
  resolvePlan,
  planToJson,
  offsetToLineCol,
  derivePoche,
  hexToHsl,
  hslToHex,
} from "../dist/index.js";
import { sample, expose, counts, random } from "./probe.mjs";
expose({
  "src/num-format.ts": "mulDigits,addDigits",
  "src/feet-inches.ts": "mulDigits,addDigits",
  "playground/src/snapshots.ts": "esc",
  "packages/archlang-3d/src/replay/html.ts": "escapeHtml",
});
const fmt = await import("../src/num-format.ts");
const ft = await import("../src/feet-inches.ts");
const { lineCol, escapeHtml: markdown } = await import("../packages/markdown/src/render.ts");
const { escapeHtml: panel } = await import("../playground/src/escape.ts");
const { escapeHtml: replay } = await import("../packages/archlang-3d/src/replay/html.ts");
const { esc } = await import("../playground/src/snapshots.ts");
const { sourceLines, factsLine } = await import("../playground/src/facts-line.js");
const { num, xml } = await import("../packages/archlang-3d/src/drawing/svg.ts");
const { xmlText } = await import("../src/text-safe.ts");
const { svgTexts } = await import("../src/backends/png.ts");
const { scaleDenominator } = await import("../src/sheet.ts");
const { parseHexColor } = await import("../src/elements/glyph-lib.ts");
const { um } = await import("../packages/archlang-3d/src/units.ts");
const rng = random(4507);
const groups = {};
function compare(group, ...values) {
  for (let i = 1; i < values.length; i++)
    for (let j = 0; j < i; j++) {
      assert.deepEqual(values[i], values[j], group + " " + i + " vs " + j);
      groups[group] = (groups[group] ?? 0) + 1;
    }
}
const chars = Array.from("A & B<>.🟦北'\"/");
const pick = (a) => a[rng(a.length)];
for (let i = 0; i < 512; i++) {
  const label = Array.from({ length: 4 + rng(20) }, () => pick(chars)).join("");
  const endings = ["\n", "\r", "\r\n"];
  const text = (i % 2 ? "" : "\ufeff") + label + pick(endings) + "北" + pick(endings) + label;
  for (let j = 0; j <= text.length; j++) compare("locations", lineCol(text, j), offsetToLineCol(text, j));
  compare("escaped", ...[markdown, panel, replay, esc, xmlText].map((fn) => fn(label)));
  compare("decoded", ...[xmlText, xml].map((fn) => svgTexts("<text>" + fn(label) + "</text>")[0]), label);
  const v = (rng(20000001) - 10000000) / 2000;
  compare("rounding", fmt.fmt3(v), num(v), String(um(v) / 1000));
  const a = String(rng(1000000000)),
    b = String(rng(1000000000)),
    k = rng(255);
  compare("add", fmt.addDigits(a, b), ft.addDigits(a, b), String(BigInt(a) + BigInt(b)));
  compare("multiply", fmt.mulDigits(a, k), ft.mulDigits(a, k));
  const d = pick([1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 192]);
  const left = 1 + rng(200);
  compare("scale", ft.readArchScale(ft.fmtArchScale(d)), scaleDenominator(left + ":" + left * d), d);
  const hex =
    "#" +
    rng(2 ** 24)
      .toString(16)
      .padStart(6, "0");
  const { h, s, l } = hexToHsl(hex);
  compare(
    "channels",
    parseHexColor(hex),
    parseHexColor(hslToHex(h, s, l)),
    [1, 3, 5].map((j) => Number.parseInt(hex.slice(j, j + 2), 16)),
  );
}
console.log(groups);
const seen = new Set(),
  lineResults = [],
  colorResults = [],
  scales = [];
for (let i = 0; i <= 32; i++) {
  const w = i ? 3000 + i * 10 + rng(10) : 3000;
  const sep = ["\r", "\n", "\r\n"];
  for (const [a, b] of [
    [sep[0], sep[1]],
    [sep[2], sep[2]],
    [sep[1], sep[1]],
    [sep[0], sep[0]],
  ]) {
    const source = 'plan "P" {' + a + "room at (0,0) size " + w + "x3000" + b + "}";
    const summary = describe(source);
    assert.ok(summary.ok && !seen.has(source));
    seen.add(source);
    sample(source);
    const loc = offsetToLineCol(source, source.length);
    compare("last", lineCol(source, source.length), loc);
    const fact = factsLine(source, summary, null);
    assert.ok(fact.startsWith(sourceLines(source) + " lines"));
    if (!i) console.log(JSON.stringify(source), loc, fact);
    lineResults.push(sourceLines(source) !== loc.line);
  }
  const hex = i ? (256 + i * 100 + rng(100)).toString(16) : "abc";
  const short = "#" + hex,
    full = "#" + hex.replace(/./g, (c) => c + c);
  const shades = [];
  for (const c of [short, full]) {
    const source = 'plan "P" {theme from "' + c + '" wall exterior thickness 100 {(0,0) (3000,0)}}';
    const r = compile(source);
    assert.ok(!seen.has(source) && r.svg && !r.diagnostics.length);
    seen.add(source);
    sample(source, true);
    const colours = Array.from(new Set(r.svg.match(/#[0-9a-f]{6}\b/gi)));
    const d = derivePoche(c);
    const values = d.pocheBase ? [d.pocheBase, d.pocheHatch] : ["#e9e4db", "#b9b1a4"];
    assert.ok(values.every((x) => colours.includes(x)));
    if (!i) console.log(source, parseHexColor(c), values);
    shades.push(values);
  }
  compare("expanded", parseHexColor(short), parseHexColor(full));
  colorResults.push(shades[0].join() !== shades[1].join());
  const numerator = 1 + rng(17),
    denom = 50 + rng(151),
    ratio = numerator + ":" + denom;
  const src = `plan "P" {paper A4 scale ${ratio} room at (0,0) size ${w}x3000}`;
  assert.ok(!seen.has(src));
  seen.add(src);
  sample(src);
  const val = resolvePlan(src).ir.sheet.denom;
  const printed = planToJson(src).json.scale;
  scales.push(val !== denom / numerator || scaleDenominator(printed) !== val);
}
counts("N1", lineResults);
console.log("colour pairs", colorResults.length, "different", colorResults.filter(Boolean).length);
counts("paper", scales);
console.log("distinct inputs", seen.size);
