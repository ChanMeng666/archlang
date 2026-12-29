import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { compile, describe, lint, renderPng, toPdf } from "../dist/index.js";
import { cases, seed } from "./cases.mjs";

const out = "report/out/";
mkdirSync(out, { recursive: true });
const selected = process.argv.slice(2);
for (const key of selected) assert(cases.has(key), key);
const manifest = [];
for (const [id, source] of cases) {
  if (selected.length && !selected.includes(id)) continue;
  writeFileSync(out + id + ".arch", source);
  const r = compile(source);
  assert.deepEqual(r.errors, [], id);
  const d = describe(source);
  assert(d.ok, id);
  const diagnostics = lint(source);
  for (const p of r.pages ?? [r]) {
    const facts = d.levels ? d.levels.find((l) => l.level === p.level) : d;
    assert(facts, id);
    const key = id + (p.level === undefined ? "" : ".L" + p.level);
    const file = out + key;
    const { scene, svg } = p;
    const width = Math.min(2000, Math.round((3400 * scene.width) / scene.height));
    const png = [],
      pdf = [];
    writeFileSync(file + ".svg", svg);
    writeFileSync(file + ".png", await renderPng(scene, { width, onDiagnostic: (x) => png.push(x.code) }));
    writeFileSync(file + ".pdf", await toPdf(scene, { onDiagnostic: (x) => pdf.push(x.code) }));
    const meta = {
      id,
      key,
      level: p.level,
      width,
      sheet: scene.sheet,
      chrome: scene.chrome,
      facts,
      warnings: { compile: r.diagnostics.map((x) => x.code), lint: diagnostics.map((x) => x.code), png, pdf },
      messages: [...r.diagnostics, ...diagnostics].map((x) => [x.code, x.message]),
    };
    writeFileSync(file + ".json", JSON.stringify(meta, null, 2));
    manifest.push(key);
    if (manifest.length % 20 === 0) console.log(manifest.length, key);
  }
}
if (!selected.length) writeFileSync(out + "pages.json", JSON.stringify(manifest));
console.log({ seed, plans: selected.length || cases.size, pages: manifest.length });
