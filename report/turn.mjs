// node report/turn.mjs <seed>... : shrink a plan whose repair answer changes when it is turned or mirrored.
import { model, render } from "./gen.mjs";
import { compile, lint, repair, resolvePlan } from "./.lib.mjs";
const pieces = (s) => new Map(resolvePlan(s).ir.elements.filter((f) => f.kind === "furniture").map((f) => [f.id, { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h }]));
const codes = (s) => JSON.stringify([...compile(s).diagnostics, ...lint(s)].map((d) => d.code).sort());
const same = (t, p, q) => [...p].every(([id, f]) => { const g = q.get(id), b = t.box(f); return g && Math.abs(b[0] - g.x) < 0.01 && Math.abs(b[1] - g.y) < 0.01; });
const stated = (r) => r.changes.some((c) => /by edge order|written first|smallest wall id/.test(c.reason)) || r.unresolved.some((u) => /cycle/.test(u.reason));
function test(m) {
  const a = render(m).src; if (compile(a).errors.length) return;
  const r = repair(a), ca = codes(a), pa = pieces(a), pb = pieces(r.source);
  for (let op = 1; op < 8; op++) { const t = render(m, op); if (codes(t.src) !== ca || !same(t, pa, pieces(t.src))) continue; const rt = repair(t.src); if (!same(t, pb, pieces(rt.source)) && !stated(r) && !stated(rt)) return { a, r, op, b: t.src, rt }; }
}
for (const seed of process.argv.slice(2)) {
  let m = model(+seed, "repair"), h = test(m);
  if (!h) { console.log(seed, "none"); continue; }
  for (let go = true; go; ) { go = false; for (const k of ["keeps", "strips", "openings", "pieces", "rooms", "walls"]) for (let i = m[k].length - 1; i >= 0; i--) { const n = { ...m, [k]: m[k].filter((_, j) => j !== i) }; let g; try { g = test(n); } catch { continue; } if (g) { m = n; h = g; go = true; } } }
  const say = (r) => [...r.changes.map((c) => `  ${c.id} ${c.kind} (${c.from.x},${c.from.y})→(${c.to.x},${c.to.y}) ${c.reason}`), ...r.unresolved.map((u) => `  note ${u.id} ${u.reason}`)].join("\n");
  console.log(`--- ${seed} op ${h.op}\n${h.a}${say(h.r)}\n${h.b}${say(h.rt)}`);
}
