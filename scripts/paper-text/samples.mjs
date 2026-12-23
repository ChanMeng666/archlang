// Paired controls for RM9.371. Only the probe edits the snippets or isolates SVG paint.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contacts, gap, readSheet } from "./ink.mjs";

const design = readFileSync("docs/plans/product-roadmap/design/tsdraft.md", "utf8").replaceAll("\r\n", "\n");
export const t1 = design.match(/plan "Partition" .+?\n}/s)[0];
export const t2 = t1.replaceAll("4500", "5000").replace("7500", "7000");
const pair = readFileSync(new URL("pair.arch", import.meta.url), "utf8")
  .replaceAll("\r\n", "\n")
  .trim();
assert.equal(pair.replace(/dim \(4000[^\n]+\n {2}dim \(4000[^\n]+/, "dims auto all"), t1);

export function controls({ compile, lint }, fonts) {
  const results = {};
  function sheet(src) {
    const result = compile(src);
    assert.deepEqual(result.errors, []);
    return readSheet(result, fonts);
  }
  const conversions = [35 / 20, ...[50, 100, 200].map((d) => 35 / sheet(t1.replace("1:100", `1:${d}`)).denom)];
  assert.deepEqual(conversions, [1.75, 0.7, 0.35, 0.175]);
  results.mm = conversions;
  assert.equal(sheet(t1.replace("paper A3 landscape", "")).reason, "no paper");
  const wrong = compile(t1);
  assert.equal(
    readSheet({ ...wrong, svg: wrong.svg.replace('width="420mm"', 'width="210mm"') }, fonts).reason,
    "scale unconfirmed",
  );
  assert.equal(fonts("\u{10FFFF}"), null);

  const warnings = lint(pair);
  assert.deepEqual(
    warnings.map((w) => w.code),
    ["W_DIM_OVERLAP"],
  );
  const [edit] = warnings[0].fixes[0].edits;
  // The control source is ASCII, so byte and string offsets agree.
  const fixed = pair.slice(0, edit.span.start) + edit.newText + pair.slice(edit.span.end);
  assert.deepEqual(lint(fixed), []);
  results.edit = edit.newText;
  for (const [key, src] of [
    ["text", pair],
    ["fixed", fixed],
  ]) {
    const { texts, denom } = sheet(src);
    const dims = texts.filter((t) => t.value === "4000");
    assert.equal(dims.length, 2);
    results[key] = gap(dims[0], dims[1], denom);
  }
  assert.equal(results.text, 0);
  assert.equal(results.fixed, ">=3");
  assert.equal(contacts(sheet(fixed)).length, 0);

  function axis(label, x) {
    const src = t1.replace("Living", label).replace("dims auto all", `axes { x at ${x} }`);
    const { texts, lines, denom } = sheet(src);
    const t = texts.find((t) => t.value === label);
    const line = lines.find((l) => l.layer === "A-GRID" && l.x === x && l.x2 === x);
    assert.deepEqual(lint(src), []);
    return gap(t, line, denom);
  }
  for (const [key, value, x] of [
    ["far", "Living", 3000],
    ["near", "Living", 2750],
    ["edge", "Living", 2650],
    ["centre", "Living", 2250],
    ["throughSpace", "I I", 2250],
    ["throughStem", "I I", 2350],
    ["hanClear", "客厅", 2750],
    ["hanHit", "客厅", 2350],
  ])
    results[key] = axis(value, x);
  for (const key of ["edge", "throughStem", "hanHit"]) assert.equal(results[key], 0);
  for (const key of ["near", "throughSpace", "hanClear"]) assert(results[key] > 0);
  assert(results.far === ">=3" || results.far > 2);

  const tile = sheet(t1.replace("uses living", "uses living floor tile"));
  const name = tile.texts.find((t) => t.value === "Living");
  const [hatch] = tile.masks;
  results.mask = gap(name, hatch, tile.denom);
  results.exposed = gap(name, { body: hatch.raw }, tile.denom);
  assert(results.mask > 0);
  assert.equal(results.exposed, 0);

  // Cross the actual turned dimension, first between the two Is, then on a stem.
  for (const sign of [1, -1]) {
    const src = t1.replace("dims auto all", `dim (4000,${sign * 4000})->(0,0) offset 500 text "I I"`);
    const { texts, denom } = sheet(src);
    const t = texts.find((t) => t.value === "I I");
    assert.equal(t.rotate, 45 * sign);
    function across(shift) {
      const x = t.x + shift;
      const y = t.y + sign * shift;
      const body = `<line x1="${x + 300}" y1="${y - 300 * sign}" x2="${x - 300}" y2="${y + 300 * sign}" stroke="black" stroke-width="18"/>`;
      return gap(t, { body }, denom);
    }
    const clear = across(0);
    const hit = across(50);
    assert(clear > 0);
    assert.equal(hit, 0);
    results[`turn${t.rotate}`] = [clear, hit];
  }
  return results;
}
