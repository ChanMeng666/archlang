import { compile, describe, renderAscii, renderPng, toPdf, toDxf, lint } from "../dist/index.js";
import { inkWidth, textWidth } from "../src/text-metrics.ts";
import { browserRun } from "./common.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const names = {
  zh: "房间 12",
  ja: "へや 12",
  ko: "거실 12",
  ar: "غرفة 12",
  he: "חדר 12",
  th: "ห้อง 12",
  acute: "Café 12",
  combining: "Cafe\u0301 12",
  emoji: "👩‍💻 12",
  mixed: "室Č 12",
  ga: "ガ",
  kana: "カ\u3099",
  hangul: "각",
  jamo: "각",
  rtl: "12 غرفة 34",
  heb: "12 חדר 34",
  wide: "大厅".repeat(5) + " " + "茶室".repeat(5),
  long: "Room ".repeat(19) + "Hall",
  nfc: "é".repeat(16) + " " + "é".repeat(16),
  nfd: "e\u0301".repeat(16) + " " + "e\u0301".repeat(16),
  joined: "👩‍💻".repeat(5),
  cjk: "大厅".repeat(10),
  latin: "W".repeat(25),
};
const rows = [];
await browserRun(async (browser) => {
  const p = await browser.newPage({ viewport: { width: 800, height: 600 } });
  for (const [id, name] of Object.entries(names)) {
    const src =
      'plan "Sample" { schedule rooms room id=r at (0,0) size 4000x2000 label "' +
      name +
      '" walls from rooms exterior 200 partition 100 }';
    const { scene, errors, svg } = compile(src, { annotate: true, accessible: true });
    assert.deepEqual(errors, []);
    const s = describe(src, { captionAreaBasis: true });
    assert.equal(s.rooms[0].label, name);
    assert.equal(s.rooms[0].net_area_m2, 6.84);
    assert.equal(s.caption, scene.caption);
    const n = scene.nodes.find((x) => x.elementId === "r" && x.prim.t === "text").prim;
    await p.setContent(svg);
    await p.evaluate(() => document.fonts.ready);
    const metrics = await p.evaluate(() => {
      const t = document.querySelector("text[data-arch-id]");
      const row = [...document.querySelectorAll("text")].find((t) => t.textContent === "01");
      const cell = row.nextElementSibling;
      const digitX = [...t.textContent.matchAll(/\d/g)].map((m) => [
        m[0],
        Math.round(t.getStartPositionOfChar(m.index).x),
      ]);
      return {
        width: Math.round(t.getComputedTextLength()),
        label: t.textContent,
        digitX,
        table: cell.textContent,
        end: Math.round(cell.getBBox().x + cell.getBBox().width),
        areaStart: Math.round(cell.nextElementSibling.getBBox().x),
      };
    });
    assert.equal(metrics.label, name);
    const pngWarn = [],
      pdfWarn = [];
    const png = await renderPng(scene, { scale: 0.16, onDiagnostic: (d) => pngWarn.push(d.code) });
    const pdf = await toPdf(scene, { onDiagnostic: (d) => pdfWarn.push(d.code) });
    const dxf = toDxf(scene);
    const txt = renderAscii(scene, { cols: 24, charset: "ascii" })
      .split("\n")
      .find((x) => /[^\-+| ]/.test(x));
    const lines = n.block?.lines ?? [n.value];
    console.log(
      id,
      src,
      JSON.stringify({
        txt,
        lines,
        size: n.size,
        estimate: textWidth(name, n.size),
        ink: inkWidth(name, n.size),
        ...metrics,
        pngWarn,
        pdfWarn,
        lint: lint(src).map((d) => d.code),
      }),
    );
    rows.push({
      id,
      lines,
      txt,
      dxf,
      svg: await p
        .locator("svg")
        .screenshot()
        .then((x) => x.toString("base64")),
      pdf: Buffer.from(pdf).toString("base64"),
      png: Buffer.from(png).toString("base64"),
    });
  }
});
const result = execFileSync("python3", ["report/readback.py", ...process.argv.slice(2)], {
  input: JSON.stringify(rows),
  maxBuffer: 16000000,
});
process.stdout.write(result);
