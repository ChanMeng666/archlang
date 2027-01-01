// Rename every written id and binding to several names; facts must stay, and renaming back must restore the text.
import { readFileSync, readdirSync } from "node:fs";
import { core, facts, faults, rng, root } from "./lib.mjs";
import { plan } from "./gen.mjs";
const [lo, hi] = process.argv.slice(2).map(Number);
const src = [];
for (const d of ["examples", "test/fixtures"]) for (const f of readdirSync(`${root}/${d}`)) if (f.endsWith(".arch")) src.push([f, readFileSync(`${root}/${d}/${f}`, "utf8")]);
for (let i = 1; i <= 60; i++) src.push([`gen${i}`, plan(rng(1000 + i))]);
const apply = (s, e) => [...e].sort((a, b) => b.span.start - a.span.start).reduce((t, x) => t.slice(0, x.span.start) + x.newText + t.slice(x.span.end), s);
let n = 0, refused = 0;
const sig = (s) => JSON.stringify([...facts(s).values()]).length + ":" + JSON.stringify([...facts(s).values()].map((v) => JSON.stringify(v)).sort());
for (const [name, s] of src.slice(lo, hi)) {
  if (s.length > 9000) continue;
  const f0 = faults(s);
  if (f0.errors.length) continue;
  const s0 = sig(s), w0 = f0.warn.length;
  const at = [...s.matchAll(/(?<=\bid=|\blet |\bcomponent | as |\bfor |\bzone )[A-Za-z_]\w*/g)];
  const seen = new Set();
  for (const m of at) {
    if (seen.has(m[0])) continue;
    seen.add(m[0]);
    for (const to of ["zz9", "start", "W", "top", "bed"]) {
      const out = core.renameOutcome(s, m.index, to);
      if (!out?.edits) { refused++; continue; }
      n++;
      const t = apply(s, out.edits);
      const f1 = faults(t);
      const say = (c, d) => console.log(JSON.stringify({ file: name, op: `${m[0]}->${to}`, check: c, detail: d, seed: name, step: 0, before: s, after: t }));
      if (f1.errors.length) { say("rename-breaks", f1.errors.join()); continue; }
      if (sig(t) !== s0) say("rename-moves", "");
      if (f1.warn.length !== w0) say("rename-warnings", `${w0}->${f1.warn.length}`);
      const pos = m.index + out.edits.filter((e) => e.span.start < m.index).length * (to.length - m[0].length);
      const back = core.renameOutcome(t, pos, m[0]);
      if (!back?.edits) say("rename-no-undo", JSON.stringify(back));
      else if (apply(t, back.edits) !== s) say("rename-undo-differs", "");
    }
  }
}
console.error(JSON.stringify({ renames: n, refused }));
process.exit(0);
