// Seeded small edits of the repository's hand-written plans. node mutate.mjs <corpus.jsonl> <count> [seed]
import { readFileSync } from "node:fs";
const [f, n, seed = "49"] = process.argv.slice(2);
let s = Number(seed);
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (l) => l[Math.floor(rnd() * l.length)];
const rows = readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.src.length < 6000 && !/\bimport\b/.test(r.src) && /\bplan\b/.test(r.src) && !/^ *(while|#canary)/m.test(r.src));
for (let i = 0; i < Number(n); i++) {
  const r = pick(rows); let t = r.src; const ops = [];
  for (let k = 0; k < pick([1, 1, 2, 3]); k++) {
    const q = pick(["num", "num", "num", "drop", "demolish", "escalator", "sliding"]);
    if (q === "num") { const m = pick([...t.matchAll(/(?<=[ (,x])-?\d{2,5}(?=[ ),x\n])/g)]); if (!m) continue; const v = Number(m[0]); t = t.slice(0, m.index) + pick([v + 50, v - 50, v + 1, Math.round(v * 1.1), v + 300, v - 400, v + 1000, v * 2]) + t.slice(m.index + m[0].length); }
    if (q === "drop") { const l = t.split("\n"), c = l.map((x, j) => (/^\s*(wall|door|window|opening|void|furniture|room)\b.*[^{]$/.test(x) ? j : -1)).filter((j) => j >= 0); if (c.length) { l.splice(pick(c), 1); t = l.join("\n"); } }
    if (q === "demolish") { const m = pick([...t.matchAll(/wall (?:id=\w+ )?\w+ thickness \d+(?= \{)/g)]); if (m) t = t.slice(0, m.index + m[0].length) + " status demolish" + t.slice(m.index + m[0].length); }
    if (q === "escalator") t = t.replace(/\bstair (?=id=\w+ at [^\n{]*dir (?:up|down)\s*$)/gm, "escalator ");
  }
  if (t !== r.src) console.log(JSON.stringify({ id: `m${i}`, group: "mutant", from: r.id, src: t, edit: r.src }));
}
