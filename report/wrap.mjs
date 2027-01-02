// node report/wrap.mjs <from> <to> [v] : the same plan written flat, inside a placed component, and as one of two storeys.
import { model, render } from "./gen.mjs";
import { compile, lint, repair, resolvePlan, suggestTopology } from "./.lib.mjs";
const [, , from, to, v] = process.argv, count = {}, hits = {};
const bump = (k) => (count[k] = (count[k] ?? 0) + 1);
const hit = (k, s, n) => { (hits[k] ??= { n: 0, seeds: [] }).n++; if (hits[k].seeds.length < 12) hits[k].seeds.push(s); if (v) console.log(k, s, n); };
const body = (s) => s.split("\n").slice(2, -2);
const at = (ir, pre = "") => ir.elements.filter((e) => e.kind === "furniture").map((f) => `${f.id.replace(pre, "")}:${f.at.x},${f.at.y},${f.rotate ?? 0}`).sort().join(" ");
const both = (s) => { const r = resolvePlan(s); return r.levels.length ? r.levels.map((l) => at(l.ir)) : [at(r.ir, "u.")]; };
const word = (x) => x.changes.map((c) => c.id + c.reason) + " | " + x.unresolved.map((c) => c.id + c.reason);
for (let s = +from; s < +to; s++) {
  const m = model(s, "repair"); m.keeps = []; m.grid = 0;
  const flat = render(m).src; if (compile(flat).errors.length) continue;
  const B = body(flat), r = repair(flat), want = both(r.source)[0];
  const comp = `plan "P" {\n  units mm\n  component kit() {\n${B.join("\n")}\n  }\n  place kit() as u at (0,0)\n}\n`;
  if (compile(comp).errors.length) bump("component does not compile");
  else { bump("component"); const c = repair(comp), got = both(c.source)[0]; if (got !== want) hit("component answer differs", s, `\n ${want}\n ${got}\n ${word(r)}\n ${word(c)}`); if (repair(c.source).source !== c.source) hit("component second run changes", s); }
  const n = model(s + 50000, "repair"); n.keeps = []; n.grid = 0; const other = render(n).src; if (compile(other).errors.length) continue;
  const two = `plan "P" {\n  units mm\n  level 0 {\n${B.join("\n")}\n  }\n  level 1 {\n${body(other).join("\n")}\n  }\n}\n`;
  if (compile(two).errors.length) { bump("storeys do not compile"); continue; }
  bump("storeys"); const t = repair(two), got = both(t.source), w1 = both(repair(other).source)[0];
  if (got[0] !== want) hit("storey 0 answer differs", s, `\n ${want}\n ${got[0]}\n ${word(r)}\n ${word(t)}`);
  if (got[1] !== w1) hit("storey 1 answer differs", s, `\n ${w1}\n ${got[1]}`);
  if (repair(t.source).source !== t.source) hit("storeys second run changes", s);
}
console.log(JSON.stringify({ mode: "wrap", from, to, count, hits }));
