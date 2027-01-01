// node compare.mjs <old.jsonl...> -- <new.jsonl...> : lists every surface that differs, and the lint codes gained/lost.
import { readFileSync } from "node:fs";
const args = process.argv.slice(2);
const at = args.indexOf("--");
const load = (fs) => new Map(fs.flatMap((f) => readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))).map((r) => [r.id, r]));
const A = load(args.slice(0, at)), B = load(args.slice(at + 1));
const SURF = ["svg", "dxf", "txt", "compile", "describe", "facts", "lint", "cn", "coverage", "score", "brief", "diff", "impact"];
const js = JSON.stringify;
const paths = (a, b, p, out) => {
  if (js(a) === js(b)) return out;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") { out.add(p); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) paths(a[k], b[k], p + "." + (/^\d+$/.test(k) ? "*" : k), out);
  return out;
};
const bag = (l) => { const m = new Map(); for (const d of Array.isArray(l) ? l : []) m.set(d.code, (m.get(d.code) ?? 0) + 1); return m; };
const delta = (a, b) => { const x = bag(a), y = bag(b), o = []; for (const c of new Set([...x.keys(), ...y.keys()])) { const n = (y.get(c) ?? 0) - (x.get(c) ?? 0); if (n) o.push((n > 0 ? "+" : "") + n + c); } return o.join(" "); };
let total = 0, changed = 0; const classes = new Map();
for (const [id, a] of A) {
  const b = B.get(id); if (!b) { console.log("MISSING", id); continue; }
  if (a.skipped) continue;
  total++;
  const s = SURF.filter((k) => js(a[k]) !== js(b[k]));
  if (js(a).includes('"threw"') || js(b).includes('"threw"')) console.log("THREW", id);
  if (!s.length) continue;
  changed++;
  const desc = [...paths(a.describe, b.describe, "", new Set()), ...paths(a.facts, b.facts, "F", new Set())].filter((p, i, l) => l.indexOf(p) === i).slice(0, 8);
  const key = `[${s.filter((x) => x !== "facts" || !s.includes("describe")).join(",")}] compile:{${delta(a.compile, b.compile)}} lint:{${delta(a.lint, b.lint)}} describe:{${desc.filter((p) => !p.startsWith("F") || !desc.includes(p.slice(1)))}}`;
  if (!classes.has(key)) classes.set(key, []);
  classes.get(key).push(id);
}
console.log(`compared ${total}, changed ${changed}`);
for (const [k, ids] of [...classes].sort((x, y) => y[1].length - x[1].length)) console.log(ids.length, k, "\n     ", ids.slice(0, 6).join(" "));
