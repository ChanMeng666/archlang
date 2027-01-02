// node report/show.mjs repair|suggest <class> <seed>...  Shrinks each sample by deleting lines while the class stays.
import { model, render } from "./gen.mjs";
import { compile, lint, repair, suggestTopology } from "./.lib.mjs";
const [, , mode, cls, ...seeds] = process.argv;
const all = (s) => [...compile(s).diagnostics, ...lint(s)];
const name = (s, d) => `${d.code}@${d.span ? s.slice(0, d.span.start).split("\n").length : 0}`;
const gain = (a, b) => { const o = new Map(); for (const d of all(a)) o.set(name(a, d), (o.get(name(a, d)) ?? 0) + 1); return all(b).filter((d) => { const n = o.get(name(b, d)) ?? 0; o.set(name(b, d), n - 1); return n <= 0; }); };
const paste = (src, s, text) => { const at = s.insertAt ?? src.lastIndexOf("}"); return src.slice(0, at) + "  " + text + "\n" + src.slice(at); };
function test(src) {
  if (compile(src).errors.length) return null;
  if (mode === "repair") { const r = repair(src); const g = gain(src, r.source).filter((d) => d.code === cls); return g.length ? { r, g } : null; }
  for (const s of suggestTopology(src)) { const c = s.candidates[0]; if (s.code === "W_NO_ENTRANCE" && /REACH|VIA/.test(cls)) continue; const g = gain(src, paste(src, s, c.insertText)).filter((d) => d.code === cls); if (g.length) return { s, g }; }
  return null;
}
for (const seed of seeds) {
  let src = render(model(+seed, mode)).src, hit = test(src);
  if (!hit) { console.log(seed, "no hit"); continue; }
  for (let again = true; again; ) { again = false; const L = src.split("\n"); for (let i = L.length - 3; i > 0; i--) { const t = [...L.slice(0, i), ...L.slice(i + 1)].join("\n"); const h = test(t); if (h) { src = t; hit = h; again = true; break; } } }
  console.log(`--- ${seed}\n${src}${hit.g.map((d) => d.code + ": " + d.message).join("\n")}`);
  if (hit.r) { for (const c of hit.r.changes) console.log("  change", c.id, c.kind, JSON.stringify(c.from), JSON.stringify(c.to), c.fromRotate ?? "", c.toRotate ?? "", c.reason); for (const u of hit.r.unresolved) console.log("  note", u.id, u.reason); }
  else console.log("  ", hit.s.code, hit.s.roomId, JSON.stringify(hit.s.candidates, null, 1));
}
