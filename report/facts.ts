/** What a plan concludes, with position, listing order and words for a side removed. */
import { describe, lint, taste } from "../src/index.js";
type Any = any;
const SIDE = /\b(top|bottom|left|right|north|south|east|west|up|down|above|below|N|S|E|W|NE|NW|SE|SW)(-(left|right))?\b/g;
/** Names listed in source order inside one message are compared as a set. */
const names = (s: string): string => { const q = s.match(/"[^"]*"/g); if (!q || q.length < 2) return s; const o = [...q].sort(); let i = 0; return s.replace(/"[^"]*"/g, () => o[i++]!); };
export const norm = (s: string): string => names(s)
  .replace(/on the line [^,]*, [xy][^ ]* \S+/g, "on LINE")
  .replace(/on the line [xy] ?= ?\S+( ?(from|,) \S+( to \S+)?)?/g, "on LINE")
  .replace(/\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)/g, "(pt)")
  .replace(/\b([xy])\s*(=|from|to|at)?\s*-?\d[\d.]*/g, "xy")
  .replace(/(\d[\d.]*)\s*[x×]\s*(\d[\d.]*)/g, (_m, a, b) => [Number(a), Number(b)].sort((p, q) => p - q).join("x"))
  .replace(SIDE, "SIDE");
export interface Facts { codes: string[]; lint: string[]; hints: string[]; desc: Map<string, string>; score: Map<string, string>; errors: string[] }
const POS = new Set(["x", "y", "at", "bbox", "bbox_outer", "points", "floor_polygon", "polygon", "centreline_at", "caption", "diagnostics", "freedom", "derived_walls", "from", "to", "no", "span", "rotate", "mirror", "instances", "relation", "units", "path", "route", "line", "dxf_handle", "sheet", "floor_arcs", "plan", "center", "cx", "cy", "centre", "label_at", "toward", "side", "hinge", "swing", "slide", "rail", "walls", "facingPage", "counts", "hostWallId", "entranceId", "position", "adjacent_order"]);
export function facts(src: string, scores = true): Facts {
  return factsOf(describe(src) as Any, lint(src) as Any, scores ? (taste(src) as Any) : undefined);
}
export function factsOf(d: Any, ds: Any[], t?: Any): Facts {
  const desc = new Map<string, string>();
  const walk = (v: Any, path: string) => {
    if (v === null || typeof v !== "object") { desc.set(path, JSON.stringify(typeof v === "string" ? norm(v) : v)); return; }
    if (Array.isArray(v)) {
      if (v.every((x) => x === null || typeof x !== "object")) { desc.set(path, JSON.stringify([...v].map(String).sort())); return; }
      const ids = v.map((x, i) => (x?.fromRoomId ? `${x.fromRoomId}>${x.toRoomId}` : undefined) ?? x?.id ?? x?.doorId ?? x?.roomId ?? x?.room ?? x?.name ?? (x?.level !== undefined ? `L${x.level}` : undefined) ?? i);
      v.forEach((x, i) => walk(x, `${path}[${ids[i]}${ids.indexOf(ids[i]) !== i ? `#${i}` : ""}]`));
      return;
    }
    if (typeof v.w === "number" && typeof v.h === "number" && Object.keys(v).length === 2) { desc.set(path, [v.w, v.h].sort((a, b) => a - b).join("x")); return; }
    for (const k of Object.keys(v)) if (!POS.has(k)) walk(v[k], `${path}.${k}`);
  };
  walk(d, "");
  const score = new Map<string, string>();
  if (t) {
    score.set("score", String(t.score)); score.set("uncapped", String(t.uncapped));
    const cr = Array.isArray(t.criteria) ? t.criteria : Object.entries(t.criteria ?? {}).map(([id, v]) => ({ id, ...(v as Any) }));
    for (const c of cr) score.set(c.id, JSON.stringify([c.score, c.measured ?? null]));
  }
  const w = ds.filter((x: Any) => x.code);
  return {
    codes: w.map((x: Any) => `${x.code}@${x.level ?? ""}`).sort(),
    lint: w.map((x: Any) => `${x.code}@${x.level ?? ""} ${norm(x.message)}`).sort(),
    hints: w.map((x: Any) => `${x.code} ${(x.hints ?? []).map(norm).join(" / ")}`).sort(),
    desc, score, errors: (d.diagnostics ?? []).filter((x: Any) => x.severity === "error").map((x: Any) => `${x.code} ${x.message}`),
  };
}
export const multiDiff = (a: string[], b: string[]): string[] => {
  const out: string[] = []; const m = new Map<string, number>();
  for (const x of a) m.set(x, (m.get(x) ?? 0) + 1);
  for (const x of b) m.set(x, (m.get(x) ?? 0) - 1);
  for (const [k, n] of m) if (n) out.push(`${n > 0 ? "-" : "+"} ${k}`);
  return out.sort();
};
export const mapDiff = (a: Map<string, string>, b: Map<string, string>): string[] => {
  const out: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) if (a.get(k) !== b.get(k)) out.push(`${k}: ${a.get(k)} -> ${b.get(k)}`);
  return out;
};
