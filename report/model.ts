/** HUNT-52: resolve a plan, then write it back in absolute coordinates through an exact transform. */
import { resolvePlan } from "../src/resolve-full.js";
import { makeVirtualWorld } from "../src/index.js";

export type P = { x: number; y: number };
/** Column-major integer matrix plus a translation, in mm. */
export interface T {
  name: string;
  m: [number, number, number, number];
  t: P;
  /** Spelling switches. */
  reverse?: boolean; // every open/closed wall written from its other end
  shuffle?: number; // seed
  split?: boolean; // a collinear vertex in the longest run of each wall
  splitStatements?: boolean; // the wall written as two statements
  poly?: boolean; // rectangles as polygons
  units?: "m" | "cm" | "ft";
  snap?: number; // round every number to this lattice first (mm)
}
const I: T["m"] = [1, 0, 0, 1];
export const E0: T = { name: "e", m: I, t: { x: 0, y: 0 } };
export const D4: T[] = [
  { name: "r90", m: [0, -1, 1, 0], t: { x: 0, y: 0 } },
  { name: "r180", m: [-1, 0, 0, -1], t: { x: 0, y: 0 } },
  { name: "r270", m: [0, 1, -1, 0], t: { x: 0, y: 0 } },
  { name: "mx", m: [-1, 0, 0, 1], t: { x: 0, y: 0 } },
  { name: "my", m: [1, 0, 0, -1], t: { x: 0, y: 0 } },
  { name: "md", m: [0, 1, 1, 0], t: { x: 0, y: 0 } },
];
export const tr = (x: number, y: number): T => ({ name: `t(${x},${y})`, m: I, t: { x, y } });
export const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const dec = (n: number): string => {
  // Exact decimal sum of authored decimals: 1e-6 mm is far below every authored digit used here.
  const r = Math.round(n * 1e6) / 1e6;
  return Object.is(r, -0) ? "0" : String(r);
};
const SIDES = ["top", "right", "bottom", "left"] as const;
type Side = (typeof SIDES)[number];
const N: Record<Side, P> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

export class Unsupported extends Error {}

export function mapper(t: T) {
  const [a, b, c, d] = t.m;
  const pt = (p: P): P => ({ x: a * p.x + b * p.y + t.t.x, y: c * p.x + d * p.y + t.t.y });
  const vec = (p: P): P => ({ x: a * p.x + b * p.y, y: c * p.x + d * p.y });
  const side = (s: Side): Side => SIDES.find((q) => N[q].x === vec(N[s]).x && N[q].y === vec(N[s]).y)!;
  const rect = (at: P, s: { w: number; h: number }) => {
    const p = pt(at);
    const q = pt({ x: at.x + s.w, y: at.y + s.h });
    return { at: { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y) }, size: a === 0 ? { w: s.h, h: s.w } : s };
  };
  return { pt, vec, side, rect, reflected: a * d - b * c < 0, turned: a === 0 };
}

export function toSource(src: string, t: T, files: Record<string, string> = {}): string {
  const r = resolvePlan(src, { world: makeVirtualWorld(files) });
  if (!r.ir) throw new Unsupported("no ir");
  const all = [...(r.diagnostics ?? []), ...r.levels.flatMap((l: any) => l.diagnostics)];
  if (all.some((d: any) => d.severity === "error")) throw new Unsupported("error");
  return emit(r, t);
}

const id = (s: string | undefined) => {
  if (!s) return "";
  let v = s.replace(/[^A-Za-z0-9_]/g, "_");
  if (!/^[A-Za-z_]/.test(v)) v = "n" + v;
  return v;
};
const q = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\{/g, "\\{")}"`;

export function emit(r: any, t: T): string {
  const M = mapper(t);
  const rand = rng(t.shuffle ?? 1);
  const n = (v: number): string => {
    const s = dec(t.snap ? Math.sign(v) * Math.max(v === 0 ? 0 : 1, Math.round(Math.abs(v) / t.snap)) * t.snap : v);
    if (!t.units) return s;
    const neg = s.startsWith("-");
    const u = neg ? s.slice(1) : s;
    const x = Number(u);
    if (t.units === "ft") {
      if (x === 0 || x % 127 !== 0) return s;
      const inch = x / 25.4;
      const i = Math.round(inch);
      const ft = Math.floor(i / 12);
      return `${neg ? "-" : ""}${ft ? `${ft}ft` : ""}${i % 12 || !ft ? `${i % 12}in` : ""}`;
    }
    const [ip, fp = ""] = u.split(".");
    const k = t.units === "m" ? 3 : 1;
    const digits = ip!.padStart(k + 1, "0") + fp;
    const at = digits.length - fp.length - k;
    const body = `${digits.slice(0, at)}.${digits.slice(at)}`.replace(/\.?0+$/, "");
    return `${neg ? "-" : ""}${body}${t.units}`;
  };
  const pt = (p: P) => { const v = M.pt(p); return `(${n(v.x)},${n(v.y)})`; };
  const wh = (s: { w: number; h: number }) => `${n(s.w)}x${n(s.h)}`;
  const comps = new Map<string, string>();
  const ringStr = (ring: P[]) => ring.map(pt).join(" ");
  const storey = (ir: any, lvl: number | undefined): string[] => {
    const out: string[] = [];
    // Walls derived from rooms are in `ir.walls` only.
    const els = [...ir.walls.filter((w: any) => !ir.elements.includes(w)), ...ir.elements];
    const defaultH = ir.storeyHeight;
    const halves = new Map<string, P[]>(); // the second statement's points
    for (const e of els) {
      const k = e.kind;
      if (e._plugin) throw new Unsupported("plugin");
      if (k === "walls") continue;
      if (k === "wall") {
        let pts: P[] = [...e.points];
        let arcs: any[] = e.points.map((_: P, i: number) => e.arcs?.[i]);
        const hasArc = arcs.some(Boolean);
        let rev = false;
        if (t.reverse && !hasArc && !e.closed) { pts.reverse(); rev = true; }
        if (t.split && !hasArc) pts = splitLongest(pts, e.closed, e.openings);
        const fl = M.reflected;
        const walls: { id: string; pts: P[]; closed: boolean }[] = [];
        const wid = id(e.id);
        if (t.splitStatements && !hasArc && !e.closed) {
          const sp = splitLongest(pts, false, e.openings);
          if (sp.length > pts.length) {
            const at = sp.findIndex((p, i) => p !== pts[i]);
            walls.push({ id: wid, pts: sp.slice(0, at + 1), closed: false }, { id: `${wid}_b`, pts: sp.slice(at), closed: false });
            halves.set(e.id, sp.slice(at));
          }
        }
        if (!walls.length) walls.push({ id: wid, pts, closed: e.closed });
        for (const w of walls) {
          let body = "";
          for (let i = 0; i < w.pts.length; i++) body += ` ${pt(w.pts[i]!)}${""}`;
          if (hasArc) {
            body = ` ${pt(pts[0]!)}`;
            const segs = e.closed ? pts.length : pts.length - 1;
            for (let i = 0; i < segs; i++) {
              const to = pts[(i + 1) % pts.length]!;
              const a = arcs[i];
              if (!a) { if (i < pts.length - 1) body += ` ${pt(to)}`; continue; }
              body += ` ${arcText(a, to, pt, fl, n)}`;
            }
            if (e.closed && !arcs[pts.length - 1]) body += " close";
          } else if (w.closed) body += " close";
          const ret = e.retaining ? ` retaining ${(e.retaining === "left") !== (fl !== rev) ? "left" : "right"}` : "";
          const h = e._heightAuthored ? ` height ${n(e.height)}` : "";
          out.push(`wall id=${w.id} ${e.category} thickness ${n(e.thickness)}${h}${e.status ? ` status ${e.status}` : ""}${ret}${e.loadBearing ? " load_bearing" : ""} {${body} }`);
        }
        (e as any).__rev = rev;
        continue;
      }
      if (k === "room") {
        let shape: string;
        if (e.circle) shape = `circle at ${pt(e.circle.c)} radius ${n(e.circle.r)}`;
        else if (e.edges && e.edges.some?.((x: any) => x.arc)) throw new Unsupported("arc room");
        else if (e.edges && !Array.isArray(e.edges)) throw new Unsupported("arc room");
        else if (e.edges) throw new Unsupported("arc room");
        else if (e.poly) shape = `polygon ${ringStr(e.poly)}`;
        else if (t.poly) { const { at, size } = e; shape = `polygon ${ringStr([at, { x: at.x + size.w, y: at.y }, { x: at.x + size.w, y: at.y + size.h }, { x: at.x, y: at.y + size.h }])}`; }
        else { const b = M.rect(e.at, e.size); shape = `at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`; }
        out.push(`room id=${id(e.id)} ${shape}${e.label !== undefined ? ` label ${q(e.label)}` : ""}${e.uses?.length ? ` uses ${e.uses.join(" ")}` : ""}`);
        continue;
      }
      if (k === "door" || k === "window" || k === "opening") {
        if (e.on) throw new Unsupported("landing door");
        if (e._corner) throw new Unsupported("corner window");
        const hostW = e.host?.wallId ?? e.host?.wall?.id ?? e.host?.id;
        const w = ir.walls.find((x: any) => x.id === hostW) ?? ir.walls.find((x: any) => x.openings?.some((o: any) => o.ownerId === e.id));
        const rev = !!(t.reverse && w && !w.closed && !w.arcs?.some(Boolean));
        const swap = (s: string) => (s === "left" ? "right" : s === "right" ? "left" : s);
        let l = `${k} id=${id(e.id)}`;
        const kind = e.doorKind ?? e.windowKind;
        if (kind) l += ` ${kind}`;
        l += ` at ${pt(e.at)} width ${n(e.width)}`;
        if (w) {
            const b2 = halves.get(w.id);
            const far = b2?.some((p, i) => i > 0 && onSeg(e.at, b2[i - 1]!, p));
            l += ` wall ${id(w.id)}${far ? "_b" : ""}`;
          }
        const dk = e.doorKind ?? "hinged";
        if (k === "door") {
          if (dk === "hinged") l += ` hinge ${rev ? swap(e.hinge) : e.hinge}`;
          if (["hinged", "double", "barn", "bifold"].includes(dk)) {
            const fl = M.reflected !== rev;
            l += ` swing ${fl ? (e.swing === "in" ? "out" : "in") : e.swing}`;
          }
          if (e.slide && ["sliding", "pocket", "barn", "bifold"].includes(dk)) l += ` slide ${rev ? swap(e.slide) : e.slide}`;
          if (e.lift) { if (e.lift.kind && e.lift.kind !== 'sectional') l += ` lift ${e.lift.kind}`; }
          if (e._head !== undefined || e.lift) l += ` head ${n(e.head)}`;
        }
        if (k === "window") {
          if (e.hinge && kind && ["casement", "tilt_turn"].includes(kind)) l += ` hinge ${rev ? swap(e.hinge) : e.hinge}`;
          if (e._sillAuthored) l += ` sill ${n(e.sill)}`;
          if (e._head !== undefined) l += ` head ${n(e._head)}`;
        }
        if (k === "opening" && e._head !== undefined) l += ` head ${n(e._head)}`;
        out.push(l);
        continue;
      }
      if (k === "furniture") {
        const b = M.rect(e.at, e.size);
        const turn = ((e.rotate ?? 0) % 360 + 360) % 360;
        if (turn % 90) throw new Unsupported("oblique furniture");
        const back = SIDES[turn / 90]!;
        const rot = SIDES.indexOf(M.side(back)) * 90;
        const mir = M.reflected !== !!e._mirror;
        let l = `furniture id=${id(e.id)} ${e.category} at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`;
        if (e.label !== undefined) l += ` label ${q(e.label)}`;
        if (rot) l += ` rotate ${rot}`;
        if (mir) l += ` mirror`;
        if (e._clear) {
          const c = e._clear;
          const z = (name: string, v: any, al: any) => v === undefined ? "" : ` clear ${name} ${n(v)}${(al ?? []).map((a: any) => ` allow ${a.kind}${a.within !== undefined ? ` within ${n(a.within)}` : ""}`).join("")}`;
          // `clear left|right` is read in the symbol's frame (see furniture-frame.ts), so a mirror carries it.
          l += z("front", c.front, c.frontAllow) + z("sides", c.sides, c.sidesAllow) + z("left", c.left, c.leftAllow) + z("right", c.right, c.rightAllow);
        }
        if (e.room) l += ` in ${id(e.room)}`;
        out.push(l);
        continue;
      }
      if (k === "column") { const b = M.rect(e.at, e.size); out.push(`column id=${id(e.id)} at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`); continue; }
      if (k === "void") {
        if (e.rail?.length || e.railEdges?.length) throw new Unsupported("void rail");
        if (e.poly) out.push(`void id=${id(e.id)} polygon ${ringStr(e.poly)}`);
        else { const b = M.rect(e.at, e.size); out.push(`void id=${id(e.id)} at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`); }
        continue;
      }
      if (k === "outdoor") {
        let l = `outdoor id=${id(e.id)} ${e.surface} `;
        if (e.poly) l += `polygon ${ringStr(e.poly)}`;
        else { const b = M.rect(e.at, e.size); l += `at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`; }
        if (e.label !== undefined) l += ` label ${q(e.label)}`;
        if (e.rail && !e.railDerived) l += ` rail ${e.rail.length ? SIDES.filter((s) => e.rail.some((x: Side) => M.side(x) === s)).join(" ") : "none"}`;
        if (e.steps) l += ` steps ${e.steps.dir} ${M.side(e.steps.side)} risers ${e.steps.risers} going ${n(e.steps.going)}${e.steps.drop !== undefined ? ` drop ${n(e.steps.drop)}` : ""}`;
        out.push(l);
        continue;
      }
      if (k === "fence") { out.push(`fence id=${id(e.id)} ${e.style} { ${ringStr(e.points)}${e.closed ? " close" : ""} }`); continue; }
      if (k === "dim") {
        if (e._curve) continue;
        const off = M.reflected ? 0 - e.offset : e.offset;
        out.push(`dim ${pt(e.from)}->${pt(e.to)} offset ${n(off)}${e.text !== undefined ? ` text ${q(e.text)}` : ""}`);
        continue;
      }
      if (k === "stair" && e.flights) {
        const pieces: string[] = [];
        const seq = e.flights.length + e.landings.length;
        for (let i = 0; i < seq; i++) {
          const isF = i % 2 === 0;
          const pc = isF ? e.flights[i / 2] : e.landings[(i - 1) / 2];
          if (!pc) throw new Unsupported("stair pieces");
          const b = M.rect(pc.at, pc.size);
          let s = `${isF ? "flight" : "landing"} at (${n(b.at.x)},${n(b.at.y)}) size ${wh(b.size)}`;
          if (isF && pc.risers !== undefined) s += ` risers ${pc.risers}`;
          if (!isF && pc.winders !== undefined) { if (pc.exit) throw new Unsupported("winder exit"); s += ` winders ${pc.winders}`; }
          pieces.push(s);
        }
        out.push(`stair id=${id(e.id)} dir ${e.dir} width ${n(e.width)} { ${pieces.join(" ")} }`);
        continue;
      }
      if (k === "stair" || k === "escalator" || k === "elevator") {
        // Only `place` can say which end a run or a lift is entered from under every frame.
        const horiz = e.size.w > e.size.h;
        const foot: Side = horiz ? (e.dir === "up" ? "right" : "left") : e.dir === "up" ? "bottom" : "top";
        const flip = k !== "elevator" && e._tail !== undefined && e._tail !== foot;
        if (k === "elevator" && e._tail !== undefined) throw new Unsupported("placed elevator");
        const c = `c_${id(e.id)}_${lvl ?? 0}`.replace(/-/g, "m");
        comps.set(c, `component ${c}() { ${k} id=s at (0,0) size ${wh(e.size)}${e.dir ? ` dir ${e.dir}` : ""}${e._widthAuthored ? ` width ${n(e.width)}` : ""} }`);
        const F = flip ? (horiz ? [-1, 0, 0, 1] : [1, 0, 0, -1]) : [1, 0, 0, 1];
        const [a1, b1, c1, d1] = t.m;
        const L = [a1 * F[0]! + b1 * F[2]!, a1 * F[1]! + b1 * F[3]!, c1 * F[0]! + d1 * F[2]!, c1 * F[1]! + d1 * F[3]!];
        const at = flip ? (horiz ? { x: e.at.x + e.size.w, y: e.at.y } : { x: e.at.x, y: e.at.y + e.size.h }) : e.at;
        let how: string | undefined;
        for (const mirror of [undefined, "x"] as const) for (const rotate of [0, 90, 180, 270] as const) {
          const R = { 0: [1, 0, 0, 1], 90: [0, -1, 1, 0], 180: [-1, 0, 0, -1], 270: [0, 1, -1, 0] }[rotate]; // clockwise, y down
          const f = { a: mirror ? 0 - R[0]! : R[0], b: R[1], c: mirror ? 0 - R[2]! : R[2], d: R[3] };
          if (f.a === L[0] && f.b === L[1] && f.c === L[2] && f.d === L[3]) how ??= `${rotate ? ` rotate ${rotate}` : ""}${mirror ? " mirror x" : ""}`;
        }
        out.push(`place ${c}() as ${id(e.id)} at ${pt(at)}${how}`);
        continue;
      }
      if (k === "route" || k === "section") continue;
      throw new Unsupported(k);
    }
    if (t.shuffle) for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
    void defaultH;
    return out;
  };
  const head: string[] = [];
  const ir0 = r.ir;
  // `grid` is never written: it would snap the resolved coordinates a second time.
  // Compass: a turn carries `north`; a mirror keeps it (compass rules are left out of the comparison there).
  const nd = typeof ir0.north === "string" ? { up: 0, right: 90, down: 180, left: 270 }[ir0.north as "up"]! : (ir0.north.deg ?? 0);
  const back = SIDES.indexOf(M.side("top")) * 90;
  const north = M.reflected ? nd : (nd + back) % 360;
  if (north) head.push(`north ${north}`);
  if (ir0.site) {
    if (M.reflected) throw new Unsupported("site under a mirror");
    head.push(`site { street ${ir0.site.street}${ir0.site.hemisphere ? ` hemisphere ${ir0.site.hemisphere}` : ""} }`);
  }
  const multi = r.levels?.length > 0 && r.levels.some((l: any) => l.ir.level !== undefined);
  const body: string[] = [];
  if (!multi) {
    if (ir0.storeyHeight !== 3000) head.push(`height ${n(ir0.storeyHeight)}`);
    body.push(...storey(ir0, undefined));
  } else for (const l of r.levels) body.push(`level ${l.level}${l.ir.storeyHeight !== 3000 || /\bheight\s+3(000|m)\b/.test(r.src ?? "") ? ` height ${n(l.ir.storeyHeight)}` : ""} {\n    ${storey(l.ir, l.level).join("\n    ")}\n  }`);
  return `plan "P" {\n  ${[...head, ...comps.values(), ...body].join("\n  ")}\n}\n`;
}

function arcText(a: any, to: P, pt: (p: P) => string, fl: boolean, n: (v: number) => string): string {
  const sweep = a.sweep ?? a.sweepAngle;
  if (typeof sweep !== "number" || typeof a.r !== "number") throw new Unsupported("arc shape " + Object.keys(a));
  // y grows down, so a positive sweep turns clockwise as drawn.
  const cw = sweep > 0 !== fl;
  return `arc ${pt(to)} radius ${n(a.r)} ${cw ? "cw" : "ccw"}${Math.abs(sweep) > Math.PI + 1e-9 ? " major" : ""}`;
}

const onSeg = (p: P, a: P, b: P): boolean => Math.abs(Math.hypot(p.x - a.x, p.y - a.y) + Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(a.x - b.x, a.y - b.y)) < 1e-6;

/** Add a collinear vertex in the longest axis-aligned edge, at a whole mm and clear of every opening. */
function splitLongest(pts: P[], closed: boolean, openings: any[]): P[] {
  let best = -1, len = 0;
  const e = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < e; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    if (a.x !== b.x && a.y !== b.y) continue;
    const l = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (l > len) { len = l; best = i; }
  }
  if (best < 0) return pts;
  const a = pts[best]!, b = pts[(best + 1) % pts.length]!;
  const d = { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) };
  const busy = (openings ?? []).map((o: any) => { const s = (o.at.x - a.x) * d.x + (o.at.y - a.y) * d.y; return [s - o.width / 2 - 250, s + o.width / 2 + 250]; });
  for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const s = Math.round(len * f);
    if (busy.some(([x, y]) => s > x! && s < y!)) continue;
    const v = { x: a.x + d.x * s, y: a.y + d.y * s };
    return [...pts.slice(0, best + 1), v, ...pts.slice(best + 1)];
  }
  return pts;
}
