import { createHash } from "node:crypto";
import { cli, api, rc } from "./pair.mjs";
import { inputs } from "./inputs.mjs";
import { isDeepStrictEqual as equal } from "node:util";
const js = JSON.stringify;
const hash = (s) => createHash("sha256").update(s).digest("hex");
const codes = (ds) => ds.map((d) => d.code);
const errors = (ds) => codes(ds.filter((d) => d.severity === "error"));
function diff(a, b, p = "", out = new Set()) {
  if (a === b) return out;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return out.add(p);
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.add(p + "#");
    for (let i = 0; i < Math.min(a.length, b.length); i++) diff(a[i], b[i], p + "[]", out);
  } else
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      diff(a[key], b[key], p ? p + "." + key : key, out);
    }
  return out;
}
const packed = (x) => JSON.parse(js(x));
const svg = (r) => [...(r.pages ?? [r])].map((p) => hash(p.svg ?? ""));
async function measure(i, row, mode) {
  const { src, opts = {}, brief, id } = row;
  const b = api[i],
    c = b.compile(src, opts),
    result = { errors: errors(c.diagnostics) };
  const pages = c.pages ?? (c.scene ? [c] : []);
  if (mode === "export") {
    result.pages = pages.length;
    result.dxf = [];
    result.txt = [];
    result.png = [];
    result.pdf = [];
    result.renderWarnings = [];
    const onDiagnostic = (d) => result.renderWarnings.push(d);
    for (const { scene } of pages) {
      result.dxf.push(hash(b.toDxf(scene)));
      result.txt.push(hash(b.renderAscii(scene)));
      result.pdf.push(hash(await b.toPdf(scene, { onDiagnostic })));
      const width = Math.max(1, Math.min(320, Math.floor((320 * scene.width) / scene.height)));
      result.png.push(hash(await b.renderPng(scene, { width, onDiagnostic })));
    }
    if (pages.length) {
      result.iso = svg(b.compile(src, { ...opts, view: "iso" }));
      result.axon = svg(b.compile(src, { ...opts, view: "axon" }));
      if (/\broof\b/.test(src)) result.overlay = svg(b.compile(src, { ...opts, overlays: ["headroom"] }));
    }
    return result;
  }
  if (mode === "cli" || mode === "edit") {
    const commands =
      mode === "cli" ? ["compile", "describe", "validate", "lint", "strict"] : ["fix", "fmt", "suggest", "repair"];
    const file = opts.world ? rc + "/" + id : "-";
    for (const cmd of commands) {
      const args = [cmd === "strict" ? "lint" : cmd, file, "--json"];
      if (cmd === "strict") args.push("--strict");
      if (cmd === "fix") args.push("--dry-run");
      const { code, out, json, err } = await cli(i, src, args);
      result[cmd] = { code, err, json: json ?? out };
    }
    return result;
  }
  const l = b.lint(src, opts);
  result.svg = svg(c);
  result.diagnostics = c.diagnostics;
  result.warnings = codes(c.diagnostics.filter((d) => d.severity === "warning"));
  result.lint = l;
  result.lintCodes = codes(l);
  result.text = [...c.diagnostics, ...l].map((d) => [d.code, d.message, d.hints, b.ERROR_CATALOG[d.code]?.fix]);
  result.fixes = [...c.diagnostics, ...l].flatMap((d) => d.fixes ?? (d.fix ? [d.fix] : []));
  result.describe = b.describe(src, opts);
  result.facts = b.describe(src, { ...opts, facts: b.DESCRIBE_FACTS });
  if (brief) {
    result.intent = b.validateIntent(src, brief, opts);
    result.violations = codes(result.intent.violations);
  }
  const p = b.planToJson(src, opts);
  result.planJson = p;
  result.round = (p.pages ?? (p.json ? [p] : [])).map(({ json }) => {
    const { source, diagnostics } = b.planJsonToArch(packed(json));
    if (!source) return { diagnostics };
    const back = b.compile(source);
    return {
      source,
      diagnostics,
      errors: errors(back.diagnostics),
      svg: svg(back),
      json: b.planToJson(source),
      lint: codes(b.lint(source)),
    };
  });
  return result;
}
const [mode = "core", filter] = process.argv.slice(2);
let n = 0;
let index = 0;
for (const row of inputs()) {
  if (++index <= Number(process.env.SKIP || 0)) continue;
  if (filter && filter !== row.id && filter !== row.group) continue;
  const values = [];
  for (const i of [0, 1]) values.push(packed(await measure(i, row, mode)));
  const [a, b] = values;
  const changes = {};
  for (const k of Object.keys({ ...a, ...b })) {
    if (!equal(a[k], b[k])) changes[k] = [...diff(a[k], b[k])];
    else if (js(a[k]) !== js(b[k])) changes[k] = ["(order)"];
  }
  const summary = (v) => ({
    errors: v.errors,
    warnings: v.warnings,
    lint: v.lintCodes,
    violations: v.violations,
    pass: v.intent?.ok,
    round: v.round?.map((r) => r.errors),
    pages: v.pages,
    exits: Object.fromEntries(
      Object.entries(v)
        .filter(([, o]) => Number.isInteger(o?.code))
        .map(([k, o]) => [k, o.code]),
    ),
  });
  if (filter === row.id) console.log(js({ src: row.src, brief: row.brief, values }, null, 2));
  else console.log(js({ id: row.id, group: row.group, input: hash(row.src), a: summary(a), b: summary(b), changes }));
  if (++n % 250 === 0) console.error(mode, n);
}
console.error(mode, "total", n);
