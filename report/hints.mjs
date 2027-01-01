// Paste every whole statement a lint or compile hint quotes, as the next step, and see whether its warning goes. node report/hints.mjs lo hi
import { core, faults, rng } from "./lib.mjs";
import { plan } from "./gen.mjs";
import { ownerLevel } from "./level.mjs";
const [lo, hi] = process.argv.slice(2).map(Number);
let n = 0, pasted = 0;
const all = (s) => { const c = core.compile(s, { noCache: true }).diagnostics; return c.some((d) => d.severity === "error") ? c : [...c, ...core.lint(s)]; };
const key = (d) => `${d.code}|${d.message}`;
for (let seed = lo; seed <= hi; seed++) {
  const r = rng(seed * 11 + 5);
  let s = plan(r);
  for (let i = 0; i < 3; i++) {
    const nums = [...s.matchAll(/(?<=size |at |from |width |\(|x)\d{3,4}\b/g)], q = r.pick(nums);
    const v = Number(q[0]) + 50 * r.pick([-8, -4, 3, 6, 11]), t = s.slice(0, q.index) + v + s.slice(q.index + q[0].length);
    if (v > 0 && !faults(t).errors.length) s = t;
  }
  if (r.chance(0.3)) s = s.split("\n").filter((l) => !/^\s*(door id=d1|walls from)/.test(l)).join("\n");
  n++;
  const ds = all(s);
  if (ds.some((d) => d.severity === "error")) continue;
  const cnt = (l, c) => l.filter((d) => d.code === c).length;
  for (const d of ds) for (const h of d.hints ?? []) {
    for (const m of h.matchAll(/`((?:wall|door|window|opening|void|furniture|column|room|stair|outdoor|walls|dim)\s[^`]*\d[^`]*)`/g)) {
      if (/[<…]/.test(m[1]) || /^(wall|door|window|furniture) \w+$/.test(m[1])) continue;
      const at = ownerLevel(s, d.span?.start ?? 0);
      const word = m[1].split(" ")[0], old = d.span ? s.slice(d.span.start, d.span.end) : "";
      // A hint that rewrites the door it is about quotes the whole new statement: put it in the old one's place.
      const t = /pocket|instead|rewrite|Or hang|Hang/.test(h) && old.startsWith(word) ? s.slice(0, d.span.start) + m[1] + s.slice(d.span.end) : `${s.slice(0, at)}\n  ${m[1]}\n${s.slice(at)}`;
      pasted++;
      const a = all(t), e = a.filter((x) => x.severity === "error");
      const say = (check, detail) => console.log(JSON.stringify({ seed, step: 0, op: d.code, check, detail: `${m[1]} || ${detail} || hint: ${h.slice(0, 260)}`, before: s, after: t }));
      if (e.length) say(`hint-error:${d.code}`, `${e[0].code} ${e[0].message}`);
      else if (cnt(a, d.code) >= cnt(ds, d.code) && a.some((x) => key(x) === key(d))) say(`hint-no-cure:${d.code}`, d.message);
    }
  }
}
console.error(JSON.stringify({ plans: n, pasted }));
process.exit(0);
