import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { compile, describe, renderAscii } from "../dist/index.js";
import { browserRun, cli } from "./common.mjs";

const wall = " walls from rooms exterior 200 partition 100";
const cases = [
  ["Thai", "กิ"],
  ["Arabic", "بَ"],
  ["Hebrew", "בּ"],
  ["emoji", "👩‍💻"],
  ["tone", "👍🏽"],
  ["Latin", "e\u0301"],
  ["Chinese", "大厅"],
  ["Japanese", "カ\u3099"],
  ["Korean", "가"],
  ["variation", "🛏️"],
  ["flag", "🇯🇵"],
  ["plain", "A"],
];
const rows = [];
for (const [key, name] of cases) {
  const src = 'plan "P" { room at (0,0) size 4000x2000 label "' + name + '"' + wall + " }";
  const out = compile(src, { annotate: true });
  const txt = renderAscii(out.scene, { cols: 24, charset: "ascii" });
  if (key === "Thai")
    assert.equal(cli(src, "compile", "-f", "txt", "--cols", "24", "--charset", "ascii", "-o", "-"), txt);
  const row = txt.split("\n").find((x) => x.includes(name));
  assert(row);
  rows.push([key, name, row, src]);
}
console.log(
  execFileSync(
    "python3",
    [
      "-c",
      `
import sys, json, wcwidth as w
print('wcwidth', w.__version__)
for k,n,row,s in json.load(sys.stdin):
 print(k, s, repr(row), w.wcswidth(n),w.wcswidth(row))
`,
    ],
    { input: JSON.stringify(rows), encoding: "utf8" },
  ),
);

await browserRun(async (browser) => {
  const p = await browser.newPage({ viewport: { width: 1100, height: 450 } });
  for (const [a, b] of [
    ["אב", "גד"],
    ["باب", "دار"],
    ["חדר 12", "חדר 34"],
    ["غرفة 12", "غرفة 34"],
    ["A 12", "B 34"],
  ]) {
    const src =
      'plan "Pair" { room at (0,0) size 3000x2000 label "' +
      a +
      '" room at (3000,0) size 3000x2000 label "' +
      b +
      '"' +
      wall +
      " }";
    const r = compile(src, { annotate: true });
    assert.equal(describe(src).rooms[0].label, a);
    const txt = renderAscii(r.scene, { cols: 48, charset: "ascii" });
    if (a === "אב")
      assert.equal(cli(src, "compile", "-f", "txt", "--cols", "48", "--charset", "ascii", "-o", "-"), txt);
    const line = txt.split("\n").find((x) => x.includes(a));
    console.log(src, JSON.stringify(line));
    await p.setContent("<pre></pre>" + r.svg);
    const result = await p.evaluate(
      ({ a, b, line }) => {
        const pre = document.querySelector("pre");
        pre.textContent = line;
        const l = pre.getBoundingClientRect().left;
        const x = (i, len = 1) => {
          const range = document.createRange();
          range.setStart(pre.firstChild, i);
          range.setEnd(pre.firstChild, i + len);
          const rect = range.getBoundingClientRect();
          return [rect.left - l, rect.right - l].map((v) => +v.toFixed(1));
        };
        return {
          svg: [...document.querySelectorAll('text[font-weight="600"]')].map((t) => [
            t.textContent,
            t.getAttribute("x"),
          ]),
          partition: x(line.indexOf("|", line.indexOf(a) + a.length)),
          leftName: x(line.indexOf(a), a.length),
          rightName: x(line.indexOf(b), b.length),
          digits: [...line.matchAll(/\d/g)].map((m) => [m[0], x(m.index)[0]]),
        };
      },
      { a, b, line },
    );
    console.log(JSON.stringify(result));
    assert.equal(result.leftName[0] > result.rightName[0], a !== "A 12");
    assert.deepEqual(
      result.svg.map((x) => x[1]),
      ["1500", "4500"],
    );
  }
});
