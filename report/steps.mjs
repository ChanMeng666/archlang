// Everything a written face step can meet, swept; prints each diagnostic code one build gives and the other does not.
// node steps.mjs <old root> <new root> [shard/of]
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [o, n, shard = "0/1"] = process.argv.slice(2), [k, of] = shard.split("/").map(Number);
const [A, B] = await Promise.all([o, n].map((r) => import(pathToFileURL(resolve(r, "dist/index.js")).href)));
const mk = (a, b, more, side = "left", cat = "exterior") => {
  const w = (id, t, p, q) => `wall id=${id} ${cat} thickness ${t} face ${side} { ${side === "left" ? `${p} ${q}` : `${q} ${p}`} }`;
  return `plan "P" {\ngrid 0\n${w("a", a, "(0,0)", "(4000,0)")}\n${w("b", b, "(4000,0)", "(8000,0)")}\n${w("e", 200, "(8000,0)", "(8000,5000)")}\n${w("s", 200, "(8000,5000)", "(0,5000)")}\n${w("w", 200, "(0,5000)", "(0,0)")}\n${more}\n}`;
};
const PAIRS = [[300, 200], [450, 200], [200, 450], [720, 300], [720, 450], [600, 100], [100, 600]], F = {};
for (const x of [3500, 3700, 3850, 3900, 3950, 3990, 4000, 4010, 4050, 4080, 4120, 4160, 4200, 4300, 4450, 4600]) {
  for (const w of [300, 900]) for (const q of ["window", "door", "opening"]) { F[`${q} ${w} at ${x}`] = () => `${q} at (${x},0) width ${w} wall a`.replace("wall a", ""); F[`${q} ${w} on run ${x}`] = () => `${q} on ${x < 4000 ? "a" : "b"} at ${x < 4000 ? x : x - 4000} width ${w}`; }
  F[`partition ${x}`] = (a, b) => `wall id=p partition thickness 100 { (${x},${x < 4000 ? a : b}) (${x},4900) }`;
  F[`partition deep ${x}`] = () => `wall id=p partition thickness 100 { (${x},100) (${x},4900) }`;
  F[`stub ${x}`] = (a, b) => `wall id=p partition thickness 100 { (${x},${Math.max(a, b) + 60}) (${x},4900) }`;
  F[`out ${x}`] = () => `wall id=p exterior thickness 150 { (${x},-2000) (${x},0) }`;
  F[`sofa ${x}`] = (a, b) => `room id=r from walls at (6000,2500)\nfurniture id=f sofa at (${x},${x < 4000 ? a : b}) size 900x900`;
  F[`column ${x}`] = (a, b) => `column at (${x},${x < 4000 ? a : b}) size 200x200`;
}
F.room = () => "room id=r from walls at (6000,2500) uses living";
F["room dims"] = () => "room id=r at (0,0) size 8000x5000 uses living\ndims auto\npaper A3\nscale 1:50";
F["rooms both"] = (a, b) => "wall id=p partition thickness 100 { (4000,0) (4000,5000) }\nroom id=r from walls at (6000,2500)\nroom id=l from walls at (2000,2500)";
F["outer deck"] = () => "outdoor id=d deck at (3000,-2000) size 2000x2000";
F["roof"] = () => "roof gable over (0,0) (8000,5000) overhang 400";
const t = {}; let plans = 0, i = 0;
for (const [a, b] of PAIRS) for (const side of ["left", "right"]) for (const [name, f] of Object.entries(F)) {
  if (i++ % of !== k) continue;
  const s = mk(a, b, f(a, b), side); plans++;
  const g = (z) => { const m = {}; for (const d of [...z.compile(s).diagnostics, ...z.lint(s)]) m[d.code] = (m[d.code] ?? 0) + 1; return m; };
  const x = g(A), y = g(B);
  for (const c of new Set([...Object.keys(x), ...Object.keys(y)])) { const d = (y[c] ?? 0) - (x[c] ?? 0); if (d) (t[`${d > 0 ? "new" : "old"} ${c}`] ??= []).push(`${a}/${b} ${side} ${name}`); }
}
console.log(JSON.stringify({ shard, plans }));
for (const [c, v] of Object.entries(t)) console.log(c, v.length, "::", v.slice(0, Number(process.env.N ?? 14)).join(" | "));
