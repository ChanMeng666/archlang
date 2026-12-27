// Raw PDF drawing operators, Poppler extraction, fontkit's cmap and decoded PNG pixels.
import { execFileSync } from "node:child_process";
import { inflateSync } from "node:zlib";
import { openSync } from "fontkit";
import { PNG } from "pngjs";
import { Resvg } from "@resvg/resvg-js";
import { fontPath } from "@chanmeng666/archlang-font-cjk";
import { compile, renderPng, toPdf } from "../dist/index.js";

function readPdf(raw) {
  const bytes = Buffer.from(raw);
  const text = bytes.toString("latin1");
  const ops = inflateSync(bytes.subarray(text.indexOf("stream\n") + 7)).toString();
  const media = text
    .match(/\/MediaBox \[0 0 ([.\d]+) ([.\d]+)\]/)
    .slice(1)
    .map(Number);
  const k = +(ops.match(/\n([\d.]+) 0 0 \1 0 0 cm\n/)?.[1] ?? 1);
  return { bytes, media, ops, k };
}
function extract(bytes) {
  return execFileSync("pdftotext", ["-", "-"], { input: bytes, encoding: "utf8", timeout: 3000 }).trim();
}
const codes = (r) => r.diagnostics.map((d) => d.code);
for (const [scale, size] of [
  ["1:100000", "20000000x10000000"],
  ["1:112977", "20000000x10000000"],
  ["1:112978", "20000000x10000000"],
  ["1:0", "4000x3000"],
  ["0:1", "4000x3000"],
  ["25000:1", "0.006x0.004"],
  ["1:1", "5050x3000"],
  ["1:1", "5051x3000"],
]) {
  const input = 'plan "P" { paper A4 scale ' + scale + " room at (0,0) size " + size + " }";
  const r = compile(input);
  console.log(input, codes(r));
  if (!r.scene) continue;
  const { bytes, media, k, ops } = readPdf(await toPdf(r.scene));
  const edge = +ops.match(/^0 0 m\n([\d.]+) 0 l$/m)[1];
  const [a, b] = scale.split(":").map(Number);
  console.log({
    media,
    k,
    edge,
    expectedMm: a && b ? (edge * a) / b : "invalid scale",
    printedMm: (edge * k * 25.4) / 72,
    stamp: extract(bytes).split("\n").at(-1),
  });
  if (scale === "1:1") continue;
  const png = PNG.sync.read(Buffer.from(await renderPng(r.scene, { width: 594 })));
  let floorPixels = 0;
  for (let i = 0; i < png.data.length; i += 4) if (png.data.readUInt32BE(i) === 0xfbfaf7ff) floorPixels++;
  console.log(
    "PNG",
    png.width,
    png.height,
    "room fill pixels",
    floorPixels,
    r.svg.match(/<polygon points="[^"]+"/)?.[0],
  );
}

// No-sheet controls use a single room, with the documented 17% margins on both sides.
for (const width of [4000, 30000]) {
  const r = compile('plan "P" { room at (0,0) size ' + width + "x3000 }");
  const { media } = readPdf(await toPdf(r.scene));
  console.log("no paper", width, media, "expected long side", Math.min(width * 1.34, 14400));
  if (width === 4000) {
    const png = Buffer.from(await renderPng(r.scene));
    console.log("native PNG", png.readUInt32BE(16), png.readUInt32BE(20), "expected 5360 x 4360");
  }
}

const fontFiles = ["assets/fonts/Roboto-Regular.ttf", fontPath];
const faces = fontFiles.map((f) => openSync(f));
for (const label of ["室Č", "室室Č", "室", "Č"]) {
  const source = 'plan "P" { room at (0,0) size 4000x3000 label "' + label + '" }';
  const r = compile(source, { width: 800 });
  const warnings = [];
  const onDiagnostic = (d) => warnings.push(d.code);
  const { bytes, ops } = readPdf(await toPdf(r.scene, { onDiagnostic }));
  const png = await renderPng(r.scene, { width: 800, onDiagnostic });
  // Bypass the exporter's font planner. Give resvg both faces directly.
  const other = new Resvg(r.svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Roboto" } }).render();
  const a = PNG.sync.read(Buffer.from(png)).data,
    b = other.pixels;
  let differentRed = 0;
  const box = [Infinity, Infinity, -1, -1];
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] === b[i]) continue;
    differentRed++;
    const x = (i / 4) % 800,
      y = Math.floor(i / 4 / 800);
    box[0] = Math.min(x, box[0]);
    box[1] = Math.min(y, box[1]);
    box[2] = Math.max(x, box[2]);
    box[3] = Math.max(y, box[3]);
  }
  console.log({
    label,
    glyphs: [...label].map((ch) => faces.map((f) => f.glyphForCodePoint(ch.codePointAt(0)).id)),
    pdf: ops.match(/\[.*\] TJ/)[0],
    extracted: extract(bytes),
    warnings,
    differentRed,
    box: differentRed ? box : null,
  });
}
