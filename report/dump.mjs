// Compile cases in-process with the built core and write each page as SVG, DXF, PDF (the same calls
// `archlang compile -f dxf|pdf` makes: src/cli/serialize.ts). Usage: node report/dump.mjs <examples|random> <out> <shard> <shards> [n]
import { mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { compile, toDxf, toPdf } from "../dist/index.js";
import { randomPlan } from "./gen.mjs";
const [mode, out, shard = "0", shards = "1", count = "400"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const walk = (d) => readdirSync(d).sort().flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".arch") ? [p] : []; });
export const PAPERS = ["A4", "A3", "A2", "A1", "A0"];
export const SCALES = [null, 20, 50, 100, 200, 500];
/** The example with its own paper/scale statements replaced. `hidden` survives: it is not under test. */
function sheet(src, paper, scale) {
  let s = src.replace(/^[ \t]*(?:paper[ \t]+A\d\b|scale[ \t]+1:)[^\n]*$/gm, "");
  const at = s.search(/^[ \t]*plan[ \t]+"/m);
  const open = s.indexOf("{", s.indexOf('"', s.indexOf('"', at) + 1));
  return s.slice(0, open + 1) + `\n  paper ${paper}\n` + (scale ? `  scale 1:${scale}\n` : "") + s.slice(open + 1);
}
function* cases() {
  if (mode === "random") { for (let i = 0; i < Number(count); i++) { const r = randomPlan(i); yield { name: `r${String(i).padStart(4, "0")}`, src: r.src, dir: ".", truth: r.truth }; } return; }
  for (const f of walk("examples")) {
    const src = readFileSync(f, "utf8");
    if (!/^[ \t]*plan[ \t]+"/m.test(src)) continue;
    const stem = f.replace(/^examples\//, "").replace(/\.arch$/, "").replaceAll("/", "__");
    yield { name: `${stem}@own`, src, dir: dirname(f) };
    yield { name: `${stem}@none`, src: src.replace(/^[ \t]*(?:paper[ \t]+A\d\b|scale[ \t]+1:)[^\n]*$/gm, ""), dir: dirname(f) };
    let k = 0;
    for (const p of PAPERS) for (const s of SCALES) yield { name: `${stem}@${p}-${s ?? "auto"}-${k % 2 ? "P" : "L"}`, src: sheet(src, `${p} ${k++ % 2 ? "portrait" : "landscape"}`, s), dir: dirname(f) };
  }
}
let i = 0, done = 0;
const index = [];
for (const c of cases()) {
  if (i++ % Number(shards) !== Number(shard)) continue;
  const world = { read: (p) => { for (const q of [p, join(c.dir, p), normalize(p)]) if (existsSync(q)) return readFileSync(q, "utf8"); return null; } };
  const r = compile(c.src, { noCache: true, world });
  const errs = r.diagnostics.filter((d) => d.severity === "error").map((d) => `${d.code}: ${d.message}`);
  const row = { name: c.name, errs, truth: c.truth, pages: [] };
  writeFileSync(join(out, `${c.name}.arch`), c.src);
  if (!errs.length) for (const p of r.pages ?? [{ svg: r.svg, scene: r.scene }]) {
    const stem = p.level === undefined ? c.name : `${c.name}.L${p.level}`;
    const dx = [], pd = [];
    writeFileSync(join(out, `${stem}.svg`), p.svg);
    writeFileSync(join(out, `${stem}.dxf`), toDxf(p.scene, { roomAreas: true, onDiagnostic: (d) => dx.push(d.code) }));
    writeFileSync(join(out, `${stem}.pdf`), await toPdf(p.scene, { onDiagnostic: (d) => pd.push(`${d.code}: ${d.message}`) }));
    row.pages.push({ stem, dxfDiags: dx, pdfDiags: pd, codes: r.diagnostics.map((d) => d.code) });
  }
  index.push(row); done++;
}
writeFileSync(join(out, `index.${mode}.${shard}.json`), JSON.stringify(index));
console.log(mode, shard, done, "cases", index.reduce((n, r) => n + r.pages.length, 0), "pages", index.filter((r) => r.errs.length).length, "refused");
