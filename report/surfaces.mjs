// The other library surfaces, both builds in one process. node surfaces.mjs <old root> <new root> <inputs.jsonl> [shard/of]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [o, n, file, shard = "0/1"] = process.argv.slice(2);
const [k, of] = shard.split("/").map(Number);
const [A, B] = await Promise.all([o, n].map((r) => import(pathToFileURL(resolve(r, "dist/index.js")).href)));
const sha = (x) => createHash("sha256").update(x).digest("hex");
const tr = async (f) => { try { return await f(); } catch (e) { return "threw " + e.message; } };
const SURF = {
  dxf: (b, s, c) => (c.pages ?? [c]).map((p) => p.scene && b.toDxf(p.scene)),
  iso: (b, s) => { const r = b.compile(s, { view: "iso" }); return (r.pages ?? [r]).map((p) => p.svg); },
  pdf: async (b, s, c) => Promise.all((c.pages ?? [c]).slice(0, 1).map(async (p) => p.scene && sha(await b.toPdf(p.scene)))),
  format: (b, s) => b.format(s),
  repair: (b, s) => b.repair(s),
  suggest: (b, s) => b.suggestTopology(s),
  finish: (b, s) => b.finish(s),
  planJson: (b, s) => b.planToJson(s),
  takeoff: (b, s) => b.takeoffSummary?.(b.resolvePlan(s)),
  complete: (b, s) => { const out = []; for (let i = 7; i < s.length; i += Math.max(97, Math.floor(s.length / 12))) out.push(b.completion(s, i), b.hover(s, i)); return out; },
  net: (b, s) => b.describe(s, { netFloorRings: true }),
};
let i = 0, n0 = 0; const t = {};
for (const l of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
  if (i++ % of !== k) continue;
  const r = JSON.parse(l); if (/\bimport\b/.test(r.src)) continue; n0++;
  const ca = A.compile(r.src), cb = B.compile(r.src);
  for (const [name, f] of Object.entries(SURF)) {
    if (name === "pdf" && n0 % 4) continue;
    const x = JSON.stringify(await tr(() => f(A, r.src, ca))), y = JSON.stringify(await tr(() => f(B, r.src, cb)));
    if (x !== y) { (t[name] ??= []).push(r.id); if (process.env.SHOW === name && t[name].length <= 4) { let j = 0; while (x?.[j] === y?.[j]) j++; console.log(name, r.id, "\n -", x?.slice(Math.max(0, j - 200), j + 300), "\n +", y?.slice(Math.max(0, j - 200), j + 300)); } }
  }
}
console.log(shard, "plans", n0, JSON.stringify(Object.fromEntries(Object.entries(t).map(([q, v]) => [q, [v.length, v.slice(0, 12)]]))));
