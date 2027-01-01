// Runs one build over a JSONL corpus. node run.mjs <package root> <inputs.jsonl> <out.jsonl> [shard/of]
// Row: { id, group, src, edit?, brief?, file?, opts? }. `edit` is the "after" plan of diff/impact.
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, resolve, relative } from "node:path";
import { pathToFileURL } from "node:url";
const [root, input, output, shard = "0/1"] = process.argv.slice(2);
const [k, of] = shard.split("/").map(Number);
const b = await import(pathToFileURL(resolve(root, "dist/index.js")).href);
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 20);
const guard = (f) => {
  try {
    return f();
  } catch (e) {
    return { threw: String(e?.message ?? e).slice(0, 300) };
  }
};
const diags = (ds) => (ds ?? []).map((d) => ({ code: d.code, severity: d.severity, message: d.message, hints: d.hints, fix: d.fix, fixes: d.fixes, span: d.span, level: d.level, expectation: d.expectation }));
const out = createWriteStream(output);
let n = 0;
for await (const line of createInterface({ input: createReadStream(input) })) {
  if (!line || n++ % of !== k) continue;
  const row = JSON.parse(line);
  const o = { ...(row.opts ?? {}) };
  if (row.file) {
    // A minimal read-only world for plans with imports: files beside the plan.
    const dir = dirname(row.file);
    o.world = { ...b.NULL_WORLD, readFile: (p) => (existsSync(resolve(dir, p)) ? readFileSync(resolve(dir, p), "utf8") : undefined) };
    if (/\bimport\b/.test(row.src)) { out.write(JSON.stringify({ id: row.id, group: row.group, skipped: "import" }) + "\n"); continue; }
    delete o.world;
  }
  const t = performance.now();
  const c = guard(() => b.compile(row.src, o));
  const pages = c.pages ?? [c];
  const r = {
    id: row.id, group: row.group,
    svg: pages.map((p) => sha(p.svg ?? "")),
    walls: pages.map((p) => p.scene?.walls?.map((w) => w.thickness).length),
    dxf: row.exports ? pages.map((p) => guard(() => (p.scene ? sha(b.toDxf(p.scene)) : null))) : undefined,
    txt: pages.map((p) => guard(() => (p.scene ? sha(b.renderAscii(p.scene)) : null))),
    compile: c.threw ? c : diags(c.diagnostics),
    describe: guard(() => b.describe(row.src, o)),
    facts: guard(() => b.describe(row.src, { ...o, facts: b.DESCRIBE_FACTS })),
    lint: guard(() => diags(b.lint(row.src, o))),
    coverage: guard(() => b.lintCoverage(row.src, o)),
  };
  r.cn = guard(() => diags(b.lint(row.src, { ...o, profile: "cn-residential-advisory" })));
  r.score = guard(() => { const x = b.taste(row.src, o); return x; });
  if (row.brief) r.brief = guard(() => { const v = b.validateIntent(row.src, row.brief, o); return { ...v, feedback: b.feedbackForResult(v) }; });
  if (row.edit) {
    r.diff = guard(() => b.diffPlans(row.src, row.edit, o));
    r.impact = guard(() => b.impact(row.src, row.edit, o));
  }
  r.ms = Math.round(performance.now() - t);
  out.write(JSON.stringify(r) + "\n");
}
out.end();
