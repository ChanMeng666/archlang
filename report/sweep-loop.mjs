// repair and fix in turn, as each tool's reply asks, until both rest: they must settle, and not leave more warnings than they found.
import { core, faults, mcp, rng } from "./lib.mjs";
import { plan } from "./gen.mjs";
const [lo, hi] = process.argv.slice(2).map(Number);
let n = 0;
for (let seed = lo; seed <= hi; seed++) for (const unsafe of [false, true]) {
  const s = plan(rng(seed));
  const say = (c, d, t) => console.log(JSON.stringify({ seed, step: 0, op: unsafe ? "unsafe" : "safe", check: c, detail: d, before: s, after: t }));
  n++;
  let t = s; const seen = [s]; let rounds = 0, loop = -1;
  for (; rounds < 8; rounds++) {
    const a = await mcp("repair", { source: t });
    const b = await mcp("fix", { source: a.source, ...(unsafe ? { unsafe } : {}) });
    if (b.source === t) break;
    t = b.source;
    loop = seen.indexOf(t);
    if (loop >= 0) break;
    seen.push(t);
  }
  if (loop >= 0) say("loop", `returns to round ${loop} after ${rounds + 1}`, t);
  else if (rounds === 8) say("no-rest", "", t);
  const f0 = faults(s), f1 = faults(t);
  if (f1.errors.length) say("errors", f1.errors.join(), t);
  const c = (l) => l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
  const A = c(f0.warn), gain = [...c(f1.warn)].filter(([k, v]) => v > (A.get(k) ?? 0)).map(([k]) => k);
  if (gain.length) say(f1.warn.length > f0.warn.length ? "worse" : "gained", `${f0.warn.length}->${f1.warn.length} ${gain}`, t);
}
console.error(JSON.stringify({ plans: n }));
void core;
process.exit(0);
