// A whole-file import placed in eight poses: every corner of the mesh must be the unplaced file's corner, moved.
// node report/placed.mjs DIR, where DIR holds mod.arch.
import { readFileSync } from "node:fs";
import { core, read } from "./measure.mjs";
const src = readFileSync(`${process.argv[2]}/mod.arch`, "utf8");
const world = core.makeVirtualWorld({ "mod.arch": src, "./mod.arch": src });
const all = (r) => r.nodes.flatMap((n) => n.shells.flatMap((s) => s.t.flat().map((v) => [`${n.kind}:${n.part ?? ""}`, ...v])));
const base = all(read(src));
for (const rot of [0, 90, 180, 270]) for (const m of ["", " mirror x", " mirror y"]) {
  const r = read(`plan "P" {\n units mm\n import "./mod.arch" as m\n place m() as k at (20000,10000) rotate ${rot}${m}\n}\n`, world);
  if (!r.levels) { console.log(rot, m, r.errors?.[0]?.message ?? r.refusal); continue; }
  const got = all(r), a = (rot * Math.PI) / 180, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a));
  const mv = base.map(([k, x, y, z]) => { if (m === " mirror x") x = -x; if (m === " mirror y") y = -y; return [k, x * c - y * s, x * s + y * c, z]; });
  const lo = (ps) => [1, 2].map((i) => ps.reduce((q, p) => Math.min(q, p[i]), Infinity));
  const W = (ps) => ps.filter((p) => /^(slab)/.test(p[0]));
  const A = lo(W(mv)), B = lo(W(got)), key = (p, o) => `${p[0]} ${Math.round((p[1] - o[0]) / 3)} ${Math.round((p[2] - o[1]) / 3)} ${Math.round(p[3] / 3)}`;
  const near = (set, p, o) => { for (const i of [0, -3, 3]) for (const j of [0, -3, 3]) for (const k of [0, -3, 3]) if (set.has(key([p[0], p[1] + i, p[2] + j, p[3] + k], o))) return true; return false; };
  const sb = new Set(got.map((p) => key(p, B))), sa = new Set(mv.map((p) => key(p, A)));
  const miss = mv.filter((p) => !near(sb, p, A)), more = got.filter((p) => !near(sa, p, B));
  const tell = (ps) => [...ps.reduce((q, p) => q.set(p[0], (q.get(p[0]) ?? 0) + 1), new Map())].map((e) => e.join(" ")).join(", ");
  console.log(`rotate ${rot}${m}: ${mv.length} corners, ${miss.length} missing [${tell(miss)}], ${more.length} extra [${tell(more)}]`);
}
