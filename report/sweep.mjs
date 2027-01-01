// node report/sweep.mjs [from] [to] [--src SEED] [--list]: random plans, every difference grouped by what it is.
import { compare } from "./compare.mjs";
import { KINDS, plan } from "./gen.mjs";
import { read } from "./measure.mjs";
const av = process.argv.slice(2);
if (av[0] === "--src") { console.log(plan(+av[1]).src); process.exit(); }
const [from, to] = [+(av[0] ?? 0), +(av[1] ?? 839)];
const list = av.includes("--list");
const sum = {}, kinds = {}, total = {}, refused = {};
let plans = 0, bad = 0;
const only = av.find((a) => a.startsWith("--kind="))?.slice(7).split(",");
for (let s = from; s <= to; s++) {
  if (only && !only.includes(KINDS[s % KINDS.length])) continue;
  const { kind, src } = plan(s);
  const r = read(src);
  if (!r.levels) { const c = r.refusal?.code ?? r.errors[0].code; refused[`${kind} ${c}`] = (refused[`${kind} ${c}`] ?? 0) + 1; if (list) console.log(s, kind, "refused", JSON.stringify(r.refusal ?? r.errors[0].message).slice(0, 200)); continue; }
  plans++;
  kinds[kind] = (kinds[kind] ?? 0) + 1;
  const { out, stat } = compare(r, { seed: s, many: 150, net: av.includes("--net") });
  for (const k in stat) total[k] = (total[k] ?? 0) + stat[k];
  if (out.length) bad++;
  for (const o of out) { const k = `${kind} | ${o.what.replace(/ \(\d+ points\)/, "")}`; (sum[k] ??= new Set()).add(s); if (list) console.log(s, kind, `L${o.level}`, o.what, JSON.stringify(o.at), "plan", o.plan, "3D", o.model); }
}
console.log(JSON.stringify({ from, to, plans, differing: bad, refused, kinds, measured: total }));
for (const [k, v] of Object.entries(sum).sort()) console.log(`${v.size}\t${k}\t${[...v].slice(0, 12).join(" ")}`);
