/** tsx hunt53/o3d.ts <n> [seed0]: seeded OpenPlan3D web projects; every import that says ok must compile, count every entity, and keep what it says it keeps. */
import { compile, describe as d, openPlan3dToArch, planJsonToArch, planToJson } from "../src/index.js";
let s = 0;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1)), pick = <T,>(l: readonly T[]) => l[int(0, l.length - 1)]!, ch = (p: number) => rnd() < p;
export function project(seed: number, safe = false): any {
  s = seed * 7919 + 53;
  const floors = Array.from({ length: pick([1, 1, 2, 3]) }, (_, fi) => {
    const X = int(40, 90) * 10, Y = int(30, 70) * 10, m = int(15, 25) * 10, o = int(-3, 3) * 50, h = pick([240, 270, 300]), t = pick([10, 15, 20, 30.5]);
    const W: any[] = [["n", 0, 0, X, 0], ["e", X, 0, X, Y], ["s", X, Y, 0, Y], ["w", 0, Y, 0, 0], ["p", m, 0, m, Y]].map(([id, a, b, c, e]: any) => ({ id: `w-${id}`, start: { x: a + o, y: b + o }, end: { x: c + o, y: e + o }, thickness: id === "p" ? 10 : t, height: safe ? h : pick([h, h, h, 110]) }));
    if (ch(0.25)) W[0].curvePoint = { x: X / 2 + o, y: o - int(5, 20) * 10 };
    if (ch(0.3)) W.push({ id: "w-q", start: { x: m + o, y: Y / 2 + o }, end: { x: X + o, y: Y / 2 + o }, thickness: 12, height: h });
    const D = Array.from({ length: int(1, 4) }, (_, i) => ({ id: `d${i}`, wallId: pick(W).id, position: safe ? pick([0.3, 0.5, 0.7]) : rnd(), width: pick([70, 80, 90]), ...(ch(0.7) ? { height: 210 } : {}), type: pick(["single", "double", "sliding", "french", "pocket", "bifold", "opening", "garage"]), swingDirection: pick(["left", "right"]), flipSide: ch(0.5) }));
    const V = Array.from({ length: int(0, 3) }, (_, i) => ({ id: `v${i}`, wallId: pick(W).id, position: safe ? pick([0.15, 0.85]) : rnd(), width: pick([60, 120]), height: 120, sillHeight: pick([0, 90]), type: pick(["standard", "fixed", "casement", "sliding", "bay"]) }));
    const F = Array.from({ length: int(0, 5) }, (_, i) => ({ id: `f${i}`, catalogId: pick(["sofa", "bed_queen", "toilet", "stove", "desk", "rug", "dining_table"]), position: { x: int(0, X) + o, y: int(0, Y) + o }, rotation: pick([0, 90, 180, 270, -90, 45]), scale: { x: pick([1, -1, 1.5]), y: pick([1, 1, -1]), z: 1 } }));
    const R = [{ id: "r1", name: pick(["Living", "A \"b\" {c}", "", "客厅"]), walls: ["w-n", "w-w", "w-s", "w-p"], roomType: "indoor", ...(ch(0.5) ? { details: { roomType: "livingRoom" } } : {}), ...(ch(0.1) ? { floorOpening: true } : {}) }];
    const S = ch(0.3) ? [{ id: "st", position: { x: m / 2 + o, y: Y / 2 + o }, rotation: pick([0, 90, 180, 270]), width: 90, depth: 260, riserCount: 14, direction: pick(["up", "down"]) }] : [];
    return { id: `fl${fi}`, name: `F${fi}`, level: fi, elevation: fi * 300, walls: W, doors: D, windows: V, furniture: F, rooms: R, stairs: S, columns: ch(0.3) ? [{ id: "c", position: { x: m + o, y: Y / 2 + o }, rotation: 0, shape: pick(["round", "square"]), diameter: 30, height: 270 }] : [] };
  });
  return { id: "x", name: "P", floors };
}
/** Hand geometry against the emitted source, straight walls only: opening centres, furniture boxes, the sum of the room areas. */
function check(p: any, r: any, bad: (k: string, m: string) => void) {
  const lists = p.floors.length > 1 ? r.source.split(/^  level /m).slice(1) : [r.source];
  p.floors.forEach((f: any, i: number) => {
    const body: string = p.floors.length > 1 ? lists[i].slice(lists[i].indexOf("{") + 1, lists[i].indexOf("\n  }")).replace(/^.*place .*$/gm, "") + "\n}" : "";
    const j: any = planToJson(p.floors.length > 1 ? `plan "x" {\n units mm\n${body}` : r.source).json;
    const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
    for (const o of [...f.doors, ...f.windows]) {
      const w = f.walls.find((x: any) => x.id === o.wallId); if (w.curvePoint) continue;
      const got = j.openings.find((x: any) => x.id === o.id); if (!got) { bad("opening lost", o.id); continue; }
      const x = (w.start.x + o.position * (w.end.x - w.start.x)) * 10, y = (w.start.y + o.position * (w.end.y - w.start.y)) * 10;
      if (!near(got.x, x) || !near(got.y, y) || !near(got.width, o.width * 10)) bad("opening moved", `${o.id} ${got.x},${got.y} want ${x},${y}`);
    }
    for (const o of f.furniture) {
      const got = j.furniture.find((x: any) => x.id === o.id); if (!got) { if (!r.report.dropped.some((q: any) => q.id === o.id)) bad("furniture lost", o.id); continue; }
      if (!near(got.x + got.width / 2, o.position.x * 10) || !near(got.y + got.height / 2, o.position.y * 10)) bad("furniture moved", o.id);
    }
    if (!f.walls[0].curvePoint && !f.rooms[0].floorOpening) { const a = j.rooms.reduce((t: number, q: any) => t + q.area, 0), X = f.walls[0].end.x - f.walls[0].start.x, Y = f.walls[1].end.y - f.walls[1].start.y; if (Math.abs(a - (X * Y) / 1e4) > 0.03) bad("area", `${a} want ${(X * Y) / 1e4}`); }
  });
}
/** The same walls, doors and windows as a prepared interchange file (metres). */
export function handoff(p: any): any {
  const T = (x: number, y: number, a = 1, b = 0) => [a, 0, b, 0, 0, 1, 0, 0, -b, 0, a, 0, x / 100, 1, y / 100, 1], out: any = { openplanPrepared: true, openplanHandoffVersion: 1, walls: [], doors: [], windows: [], openings: [], objects: [], sections: [] };
  for (const f of p.floors) {
    const host = new Map<string, any>();
    for (const w of f.walls) { const dx = w.end.x - w.start.x, dy = w.end.y - w.start.y, L = Math.sqrt(dx * dx + dy * dy); host.set(w.id, { w, dx, dy, L }); out.walls.push({ identifier: `${f.id}-${w.id}`, story: f.level, dimensions: [L / 100, w.height / 100, w.thickness / 100], transform: T((w.start.x + w.end.x) / 2, (w.start.y + w.end.y) / 2, dx / L, dy / L) }); }
    for (const [k, l] of [["doors", f.doors], ["windows", f.windows]] as const) for (const o of l) { const { w, dx, dy, L } = host.get(o.wallId); out[k].push({ identifier: `${f.id}-${o.id}`, story: f.level, parentIdentifier: `${f.id}-${w.id}`, dimensions: [o.width / 100, (o.height ?? 210) / 100], transform: T(w.start.x + o.position * dx, w.start.y + o.position * dy, dx / L, dy / L), ...(k === "windows" ? { sillHeight: o.sillHeight / 100 } : {}) }); }
  }
  return out;
}
if (process.argv[1]?.endsWith("o3d.ts")) {
  const n = +process.argv[2]!, seed0 = +(process.argv[3] ?? 0), tally = new Map<string, { n: number; ids: number[]; msg: string }>();
  const hit = (k: string, id: number, msg = "") => { const t = tally.get(k) ?? { n: 0, ids: [], msg }; t.n++; if (t.ids.length < 6) t.ids.push(id); tally.set(k, t); };
  for (const safe of [true, false]) for (let i = seed0; i < seed0 + n; i++) {
    const tag = safe ? "ordinary " : "any ", p = project(i, safe), r = openPlan3dToArch(p);
    hit(tag + "run", i); if (!r.ok) { hit(tag + "refused " + r.diagnostics[0]?.code, i, r.diagnostics[0]?.message); continue; }
    for (const [k, c] of Object.entries(r.report!.counts)) if (c.in !== c.mapped + c.dropped) hit(tag + "count " + k, i);
    const errs = compile(r.source!).diagnostics.filter((x) => x.severity === "error");
    if (errs.length) { for (const c of new Set(errs.map((e) => e.code))) hit(tag + "ok:true but does not compile " + c, i, errs.find((e) => e.code === c)!.message); continue; }
    check(p, r, (k, m) => hit(tag + k, i, m));
    const h = openPlan3dToArch(handoff(p), { name: "P" }); hit(tag + "interchange run", i);
    if (!h.ok) hit(tag + "interchange refused", i, h.diagnostics[0]?.message);
    else { const e = compile(h.source!).diagnostics.filter((x) => x.severity === "error"); if (e.length) hit(tag + "interchange does not compile", i, e[0]!.message); else if (!p.floors.some((f: any) => f.rooms[0].floorOpening || f.walls.some((w: any) => w.curvePoint))) { const a: any = d(r.source!), c: any = d(h.source!), g = (x: any) => JSON.stringify((x.levels ?? [x]).map((l: any) => l.rooms.map((q: any) => [q.area_m2, q.net_area_m2]))); if (g(a) !== g(c)) hit(tag + "interchange areas differ", i, g(a) + " / " + g(c)); } }
    const j = planToJson(r.source!), b = planJsonToArch(j.json); if (!b.source || compile(b.source).diagnostics.some((x) => x.severity === "error")) hit(tag + "then Plan JSON way back fails", i, b.diagnostics[0]?.message);
  }
  for (const [k, v] of tally) console.log(v.n, k, v.ids.join(","), v.msg.slice(0, 260));
}
