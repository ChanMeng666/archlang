import { clearCache, compile, describe, lint, resolvePlan } from "../../src/index.ts";
import { openingCut, PointInterner } from "../../src/geometry/band.ts";
import { doorLeaves } from "../../src/geometry.ts";
export { compile, describe, lint, resolvePlan, clearCache };
const G = globalThis as any;
export const MODES: Record<string, any> = { now: undefined, parallel: { door: "parallel", opening: "parallel" }, clear: { door: "clear", opening: "clear" } };
export const set = (m: string) => { G.__ARCH_JAMBS = MODES[m]; clearCache(); };
const d = (p: any, q: any) => Math.hypot(p.x - q.x, p.y - q.y);
export function measure(src: string, id: string, m: string, world?: any, lv?: number) { set(m);
  const r: any = resolvePlan(src, { world } as any); const irs = r.levels.length ? r.levels.map((l: any) => l.ir ?? l) : [r.ir];
  for (const ir of irs) { const w = ir.walls.find((w: any) => w.openings.some((o: any) => o.ownerId === id)); if (!w) continue; const op = w.openings.find((o: any) => o.ownerId === id); const el = ir.elements.find((e: any) => e.id === id);
    const loop: any = openingCut(w, op, new PointInterner()); const arc = el.host?.arc; if (!loop) return { cut: null, at: el.at, arc };
    const lines = loop.filter((e: any) => e.t === "line"); const c = arc.center; const far = (p: any) => d(p, c);
    const j = lines.map((l: any) => far(l.a) < far(l.b) ? [l.a, l.b] : [l.b, l.a]); // [narrow, wide]
    const a = j.map((q: any) => { const mid = { x: 0, y: 0 }; const n = { x: (el.at.x - c.x), y: (el.at.y - c.y) }; const L = Math.hypot(n.x, n.y); return q.map((p: any) => ((p.x - c.x) * n.y - (p.y - c.y) * n.x) / L); });
    const leaves = el.kind === "door" ? doorLeaves(el).map((l: any) => l.radius) : [];
    return { cut: loop, at: el.at, arc, t: w.thickness, narrow: d(j[0][0], j[1][0]), wide: d(j[0][1], j[1][1]), halves: a, corners: j, leaves }; } return null; }
export const f1 = (x: number) => x.toFixed(1);
