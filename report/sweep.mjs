// Run from the built repository root. No snapshots or internal ArchLang imports.
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { compile, renderPng, toPdf } from "../dist/index.js";

let seed = 0x060024;
function draw(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
}
const pick = (items) => items[draw(items.length)];
const iso = [
  [841, 1189],
  [594, 841],
  [420, 594],
  [297, 420],
  [210, 297],
];
const labels = ["", "Office", "L'été", "Δ", "户", "卧室", "🦉", "B & A", "平面", "욕실"];
const cases = new Set();
const counts = { plans: 0, multi: 0, pairs: 0, boundary: 0, pages: 0, pdf: 0, png: 0 };
const failures = new Map();

function generate(i) {
  const size = draw(5);
  const portrait = !!draw(2);
  const [w, h] = portrait ? iso[size] : [...iso[size]].reverse();
  const paper = "paper A" + size + (portrait ? " portrait" : " landscape");
  const prefix = 'plan "层' + i + '" { ' + paper;
  const label = pick(labels);
  const room = (x, y, name) => "room at (0,0) size " + x + "x" + y + ' label "' + name + '"';
  if (i >= 1536) {
    // Just under, at or over each available width, with no axes or dimensions.
    const max = [50, 100, 200, 500][i % 4];
    const delta = [-1, 0, 1][Math.floor(i / 4) % 3];
    const x = (w - 2 * 15) * max + delta;
    const y = 2500 + draw(900);
    const denom = [50, 100, 200, 500].find((n) => x <= (w - 30) * n) ?? 500;
    const grown = x > (w - 30) * denom;
    counts.boundary++;
    return {
      source: prefix + " " + room(x, y, label) + " }",
      denom,
      grown,
      mm: [Math.max(w, x / denom + 30), h],
      pages: [{ label, boxes: [[0, 0, x, y]] }],
    };
  }
  const denom = pick([50, 75, 100, 125, 200, 250, 500]);
  const x = 1500 + draw(901);
  const y = 1300 + draw(1001);
  const turn = draw(4);
  const mirror = pick(["", "x", "y"]);
  const multi = i % 8 === 0;
  counts.pairs++;
  if (multi) counts.multi++;
  const def = " component part() { " + room(x, y, label) + " } ";
  const pair =
    "place part() as west at (0,0) rotate " +
    90 * turn +
    (mirror ? " mirror " + mirror : "") +
    " place part() as east at (5000,0) mirror x";
  // Transform opposite corners by hand. Axis-aligned quarters keep them opposite.
  const dx = mirror === "x" ? -x : x;
  const dy = mirror === "y" ? -y : y;
  const [u, v] = [
    [dx, dy],
    [-dy, dx],
    [-dx, -dy],
    [dy, -dx],
  ][turn];
  const boxes = [
    [Math.min(0, u), Math.min(0, v), Math.max(0, u), Math.max(0, v)],
    [5000 - x, 0, 5000, y],
  ];
  const content = multi ? 'level 2 "上" { ' + pair + ' } level 0 "下" { ' + room(3000, 2500, "B") + " }" : pair;
  const pages = multi
    ? [
        { level: 0, label: "B", boxes: [[0, 0, 3000, 2500]] },
        { level: 2, label, boxes },
      ]
    : [{ label, boxes }];
  return { source: prefix + " scale 1:" + denom + def + content + " }", mm: [w, h], denom, grown: false, pages };
}

function pdfGeometry(bytes, expected, mm, denom) {
  const pdf = Buffer.from(bytes);
  const s = pdf.toString("latin1");
  assert.equal(s.match(/\/Type \/Page\b/g)?.length, 1);
  const media = s.match(/\/MediaBox \[0 0 ([.\d]+) ([.\d]+)\]/);
  for (const j of [0, 1]) assert.ok(Math.abs((+media[j + 1] * 25.4) / 72 - mm[j]) < 0.00001, "paper");
  // These plans have only plain rectangular rooms. Read their vector paths before the text.
  const ops = inflateSync(pdf.subarray(s.indexOf("stream\n") + 7)).toString();
  const k = +ops.match(/\n([\d.]+) 0 0 \1 0 0 cm\n/)[1];
  const paths = [...ops.matchAll(/(?:^-?[\d.]+ -?[\d.]+ [ml]\n){4}h$/gm)];
  for (const [i, box] of expected.boxes.entries()) {
    const pts = paths[i][0]
      .split("\n")
      .slice(0, 4)
      .map((line) => line.split(" ").slice(0, 2).map(Number));
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    assert.deepEqual([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], box);
    for (const j of [0, 1]) {
      const span = box[j + 2] - box[j];
      assert.ok(Math.abs((span * k * 25.4) / 72 - span / denom) < 0.1, "printed length off by >= 0.1 mm");
    }
  }
}

for (let i = 0; i < 2048; i++) {
  const { source, mm, denom, grown, pages } = generate(i);
  const width = 80 + draw(121);
  const scale = pick([0.5, 1, 1.5, 2]);
  cases.add(source);
  counts.plans++;
  try {
    const r = compile(source, { noCache: true });
    const actual = r.pages ?? [{ scene: r.scene }];
    assert.deepEqual(
      actual.map((p) => p.level),
      pages.map((p) => p.level),
    );
    assert.deepEqual(
      r.diagnostics.map((d) => d.code),
      grown ? ["W_SCALE_OVERFLOW"] : [],
    );
    for (const [j, expected] of pages.entries()) {
      counts.pages++;
      const scene = actual[j].scene;
      const pdfWarnings = [],
        pngWarnings = [];
      const pdf = await toPdf(scene, { onDiagnostic: (d) => pdfWarnings.push(d.code) });
      counts.pdf++;
      const png = Buffer.from(await renderPng(scene, { width, scale, onDiagnostic: (d) => pngWarnings.push(d.code) }));
      counts.png++;
      pdfGeometry(pdf, expected, mm, denom);
      assert.equal(scene.scale, "1:" + denom);
      assert.equal(png.toString("ascii", 12, 16), "IHDR");
      assert.equal(png.readUInt32BE(16), Math.round(width * scale));
      assert.ok(Math.abs(png.readUInt32BE(20) - (width * scale * mm[1]) / mm[0]) < 0.52, "raster height");
      const warnings = expected.label === "🦉" ? ["W_GLYPH_UNSUPPORTED"] : [];
      assert.deepEqual(pdfWarnings, warnings);
      assert.deepEqual(pngWarnings, warnings);
    }
  } catch (err) {
    const key = err.stack.split("\n").filter((l) => l.includes("sweep.mjs"))[0] ?? err.message;
    if (!failures.has(key)) {
      failures.set(key, 0);
      console.error({ i, source, width, scale }, err);
    }
    failures.set(key, failures.get(key) + 1);
  }
}
console.log({ unique: cases.size, ...counts, failures: [...failures], maxRSSKiB: process.resourceUsage().maxRSS });
if (cases.size !== 2048 || failures.size) process.exitCode = 1;
