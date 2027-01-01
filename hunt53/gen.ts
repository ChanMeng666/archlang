/** Seeded plans. `plan(kind, seed)` -> source. Same seed, same text. */
let s = 0;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a: number, b: number, st = 1) => a + st * Math.floor(rnd() * (Math.floor((b - a) / st) + 1));
const pick = <T,>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
const ch = (p: number) => rnd() < p;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const shuffle = <T,>(l: T[]) => { for (let i = l.length - 1; i > 0; i--) { const j = int(0, i); [l[i], l[j]] = [l[j]!, l[i]!]; } return l; };
const USES = ["living", "kitchen", "bedroom", "bath", "wc", "hall", "storage", "office", "dining", "entry", "circulation"];
const LABELS = ["Living", "Hall", "Bedroom 2", "主卧", "Café \\\"B\\\"", "", "WC", "Store # 1", "Kitchen / Dining"];
const FURN: [string, number, number][] = [["sofa", 2000, 900], ["double_bed", 1600, 2000], ["desk", 1400, 700], ["table", 1200, 800], ["chair", 450, 450], ["wardrobe", 1200, 600], ["wc", 400, 700], ["sofa_l", 2600, 1800], ["stove", 600, 600], ["mystery", 700, 500], ["bathtub", 1700, 750], ["basin", 600, 450]];

const doorTail = () => {
  const k = ch(0.4) ? pick(["double", "sliding", "pocket", "bifold", "garage", "barn", "glazed_sliding"]) : "";
  const w = pick([700, 800, 900, 915.5, 1200]);
  let t = "";
  if (k === "" || k === "double") { if (k === "" && ch(0.6)) t += ` hinge ${pick(["left", "right", "near start", "near end"])}`; if (ch(0.6)) t += ` swing ${pick(["in", "out", "inward", "outward"])}`; }
  if (k === "sliding" || k === "pocket" || k === "barn") { if (ch(0.5)) t += ` slide ${pick(["left", "right"])}`; if (ch(0.3)) t += ` open ${pick([0, 0.3, 30, 100])}`; }
  return { k: k ? ` ${k}` : "", w, t };
};
const winTail = () => { const k = ch(0.5) ? pick(["fixed", "casement", "sliding", "tilt", "tilt_turn"]) : ""; return { k: k ? ` ${k}` : "", w: pick([600, 900, 1200, 1234]), t: (k === "casement" || k === "tilt_turn") && ch(0.5) ? ` hinge ${pick(["left", "right"])}` : "" }; };
const pos = (dec: boolean) => pick(["center", `${int(700, 1500, dec ? 7 : 50)} from start`, `${int(700, 1500, 50)} from end`, "40%", "55%", `${int(800, 1700, dec ? 13 : 50)}`, `${int(300, 900, 50)} from start to jamb`, `${int(200, 700, 50)} from face end to jamb`]);
const relpos = (dec: boolean) => pos(dec).replace(/^(\d+%|\d+)$/, "center");

/** Rooms in rows. Every id written. Returns statements in an order that keeps the document's own unless `mess`. */
function rooms(o: { heights?: boolean; mess?: boolean; imperial?: boolean; roomIds?: string } = {}) {
  const P = o.roomIds ?? "r", dec = ch(0.3), st = dec ? pick([1, 12.5, 0.1, 33]) : 100;
  const cols = int(1, 3), nr = int(1, 2), W = Array.from({ length: cols }, () => r3(int(20, 50) * 100 + (dec ? int(0, 9) * st : 0))), H = Array.from({ length: nr }, () => r3(int(20, 45) * 100 + (dec ? int(0, 9) * st : 0)));
  const ox = ch(0.3) ? int(-30, 30) * 100 : 0, oy = ch(0.3) ? int(-30, 30) * 100 : 0;
  const R: string[] = [], rel = ch(0.3), A: any[] = [];
  let y = oy;
  for (let j = 0; j < nr; j++) { let x = ox; for (let i = 0; i < cols; i++) {
    const id = `${P}${j}${i}`, n = j * cols + i;
    const where = rel && n ? (i ? `right-of ${P}${j}${i - 1}` : `below ${P}${j - 1}0`) : `at (${x},${y})`;
    const u = ch(0.6) ? ` uses ${pick(USES)}${ch(0.15) ? " " + pick(USES) : ""}` : "", lab = ch(0.5) ? ` label "${pick(LABELS)}"` : "", fl = ch(0.2) ? ` floor ${pick(["tile", "timber", "paving"])}` : ch(0.05) ? " floor boards 200x1800" : "";
    R.push(`room id=${id} ${where} size ${W[i]}x${H[j]}${lab}${u}${fl}`);
    A.push({ id, x, y, w: W[i], h: H[j], i, j }); x = r3(x + W[i]!); } y = r3(y + H[j]!); }
  const X = A[A.length - 1].x + A[A.length - 1].w, Y = y;
  const ex = pick([150, 200, 300, 365]), pt = pick([75, 100, 150]), derived = ch(0.55), walls: string[] = [];
  const mat = () => (ch(0.2) ? ` material ${pick(["brick", "concrete", "insulation", "poche"])}${ch(0.5) ? ` scale ${pick([2, 0.5])}` : ""}${ch(0.3) ? " angle 30" : ""}` : "") + (o.heights && ch(0.3) ? ` height ${pick([2400, 2700, 1100])}` : "") + (ch(0.07) ? ` status ${pick(["new", "existing"])}` : "");
  if (derived) { const cl: string[] = []; if (cols > 1 && ch(0.3)) cl.push(`open ${ch(0.5) ? "id=gap " : ""}between ${P}00 and ${P}01${ch(0.4) ? " width 1100" : ""}`); if (nr > 1 && ch(0.3)) cl.push(`between ${P}00 and ${P}10 thickness 125`); walls.push(`walls from rooms exterior ${ex} partition ${pt}${cl.length ? ` { ${cl.join("\n ")} }` : ""}`); }
  else {
    if (ch(0.25)) walls.push(`wall id=ext exterior thickness ${ex}${mat()} around [${A.map((r) => r.id).join(" ")}]`);
    else walls.push(`wall id=ext exterior thickness ${ex}${mat()} { (${ox},${oy}) (${X},${oy}) (${X},${Y}) (${ox},${Y}) close }`);
    let x = ox; W.slice(0, -1).forEach((w, i) => { x = r3(x + w); walls.push(`wall id=pv${i} ${pick(["partition", "partition", "party"])} thickness ${pt}${mat()} { (${x},${oy}) (${x},${Y}) }`); });
    let yy = oy; H.slice(0, -1).forEach((h, i) => { yy = r3(yy + h); walls.push(`wall id=ph${i} partition thickness ${pick([pt, pt, 120])}${mat()} { (${ox},${yy}) (${X},${yy}) }`); });
  }
  const O: string[] = []; let n = 0;
  const head = (k: string) => (o.heights && ch(0.4) ? (k === "window" && ch(0.6) ? ` sill ${pick([0, 450, 900])} head 2100` : ` head ${pick([2000, 2100])}`) : "");
  for (const r of A) {
    const right = A.find((q) => q.j === r.j && q.i === r.i + 1), down = A.find((q) => q.i === r.i && q.j === r.j + 1);
    const open = derived && walls[0]!.includes(`open`) && r.i === 0 && r.j === 0;
    if (right && !open && ch(0.8)) { const d = doorTail(); O.push(ch(0.6) ? `door${d.k} id=d${P}${n++} between ${ch(0.5) ? `${r.id} and ${right.id}` : `${right.id} and ${r.id}`} at ${relpos(dec)} width ${d.w}${d.t}${ch(0.15) && !d.k ? ` swing into ${r.id}`.repeat(d.t.includes("swing") ? 0 : 1) : ""}${head("door")}` : `door${d.k} id=d${P}${n++} at (${right.x},${r3(r.y + r.h / 2 + pick([0, 0, 7.3]))}) width ${d.w}${d.t}${head("door")}`); }
    if (down && ch(0.5)) { const d = doorTail(); O.push(!derived && ch(0.5) ? `door${d.k} id=d${P}${n++} on ph${r.j} at ${ch(0.5) ? `${r3(r.x - ox + r.w / 2)}` : `${Math.round(((r.x - ox + r.w / 2) / (X - ox)) * 100)}%`} width ${d.w}${d.t}${head("door")}` : `opening id=d${P}${n++} between ${r.id} and ${down.id} at ${relpos(dec)} width 900`); }
    if (r.j === 0 && ch(0.7)) { const d = winTail(); O.push(ch(0.6) ? `window${d.k} id=w${P}${n++} on ${r.id}.top${ch(0.7) ? ` at ${relpos(dec)}` : ""} width ${d.w}${d.t}${head("window")}` : `window${d.k} id=w${P}${n++} at (${r3(r.x + r.w / 2)},${r.y}) width ${d.w}${ch(0.5) ? " wall exterior" : ""}${d.t}${head("window")}`); }
    if (r.j === 0 && r.i === 0) { const d = doorTail(); O.push(`door${d.k} id=front${P} on ${r.id}.left at center width ${d.w}${d.t}${head("door")}`); if (ch(0.3)) O.push(`window id=jam${P} on ${r.id}.left at ${int(100, 300, 50)} from front${P}.${pick(["start", "end"])} to jamb width 500`); }
  }
  const F: string[] = [];
  for (const r of A) for (let k = 0; k < int(0, 3); k++) {
    const [f, w, d] = pick(FURN), id = `f${P}${n++}`, size = f === "wc" && ch(0.5) ? "" : ` size ${w}x${d}`;
    const extra = (ch(0.2) ? " mirror" : "") + (ch(0.25) ? ` clear front ${int(400, 900, 50)}${ch(0.4) ? " allow chair" : ""}` : "") + (ch(0.15) ? ` clear sides 500${ch(0.5) ? " allow bedside_table within 600" : ""}` : ch(0.1) ? " clear left 450 clear right 300" : "") + (ch(0.2) ? ` label "${pick(LABELS)}"` : "");
    const q = int(0, 6);
    if (q === 0) F.push(`furniture id=${id} ${f} in ${r.id} centered${size}${ch(0.4) ? ` rotate ${pick([90, 180, 270, -90, 0])}` : ""}${extra}`);
    else if (q === 1) F.push(`furniture id=${id} ${f} in ${r.id} anchor ${pick(["top-left", "top", "bottom-right", "left", "bottom", "right", "center"])}${ch(0.5) ? " flush" : ""}${ch(0.4) ? ` inset ${pick([50, 125, 33])}` : ""}${size}${ch(0.3) ? ` rotate ${pick([0, 90, 180])}` : ""}${extra}`.replace("center flush", "center"));
    else if (q === 2) F.push(`furniture id=${id} ${f} against ${r.id}.${pick(["top", "bottom", "left", "right"])}${ch(0.5) ? ` offset ${int(700, 1500, 25)}` : ""}${size}${extra}`);
    else if (q === 3 && !derived) F.push(`furniture id=${id} ${f} against wall ext segment ${ch(0.5) ? int(0, 3) : pick(["north", "south", "east", `containing ${r.id}.top`])}${ch(0.5) ? ` offset ${int(700, 1500, 25)}` : ""}${ch(0.5) ? ` side ${pick(["left", "right"])}` : ` in ${r.id}`}${size}${extra}`);
    else F.push(`furniture id=${id} ${f} at (${r3(r.x + int(200, 900, dec ? 3 : 50))},${r3(r.y + int(200, 900, 50))})${size}${q === 4 && f !== "table" && f !== "mystery" ? ` facing ${r.id}`.repeat(0) + ` rotate ${pick([90, 180, 270, 450])}` : ""}${extra}${ch(0.5) ? ` in ${r.id}` : ""}`);
  }
  if (F.length > 1 && ch(0.5)) { const t = F[0]!.match(/id=(\w+)/)![1]; F.push(`furniture id=face${P} chair at (${A[0].x + 1500},${A[0].y + 1500}) size 450x450 facing ${t}`); }
  const C = ch(0.3) ? [`column id=c${P} at (${A[0].x + 300},${A[0].y + 300}) size ${pick([300, 237])}x300`] : [];
  const G = ch(0.25) ? [`outdoor id=g${P} ${pick(["lawn", "patio", "deck", "balcony", "gravel"])} at (${ox},${Y}) size ${r3(X - ox)}x1500${ch(0.4) ? " label \"Yard\"" : ""}`] : [];
  if (ch(0.15)) G.push(`outdoor id=h${P} paving polygon (${ox},${r3(Y + 1500)}) (${X},${r3(Y + 1500)}) (${X},${r3(Y + 2500.5)})`);
  const K = ch(0.2) ? [`fence id=k${P} ${pick(["picket", "panel", "post"])} { (${ox},${r3(Y + 3000)}) (${X},${r3(Y + 3000)}) }`] : [];
  const D: string[] = [];
  if (ch(0.4)) D.push(`dim (${ox},${Y})->(${X},${Y}) offset ${int(500, 1200, 50)}${ch(0.3) ? ' text "Overall {1 + 1}"' : ""}`);
  if (ch(0.25)) D.push(`dim ${pick(["faces", "clear"])} (${A[0].x},${A[0].y + 1000})->(${r3(A[0].x + A[0].w)},${A[0].y + 1000}) offset 0`);
  const KP = ch(0.3) ? [`keep ${pick([`fixed ${P}00.left at ${ox}`, `min clear ${P}00 1500`, `offset front${P} from ${P}00.top 900`, `align ${P}00.top ${P}00.top`, `equal width ${P}00 ${A[A.length - 1].id}`])}${ch(0.3) ? pick([" hard", " soft", " advisory"]) : ""}`] : [];
  let all = [...walls, ...R, ...G, ...O, ...F, ...C, ...K, ...D, ...KP];
  if (o.mess) all = shuffle(all);
  return all;
}
const heads = (o: { grid?: readonly number[]; heights?: boolean }) => {
  const h = ["units mm", `grid ${pick(o.grid ?? [0, 0, 1, 50, 100, 25])}`];
  if (ch(0.3)) h.push(`paper ${pick(["A4", "A3", "A2"])} ${pick(["landscape", "portrait"])}`); if (ch(0.3)) h.push(`scale 1:${pick([50, 100, 75, 33.3])}`);
  if (ch(0.5)) h.push(`north ${pick(["up", "right", "down", "left", "30", "337.5"])}`); if (ch(0.25)) h.push(`site { street ${pick(["north", "south", "east", "west"])}${ch(0.3) ? " hemisphere south" : ""} }`);
  if (ch(0.4)) h.push(`dims auto ${pick(["overall", "rooms", "all", "walls"])}`); if (ch(0.15)) h.push("schedule fixtures");
  if (o.heights) h.push(`height ${pick([2400, 2700, 3000, 3200])}`);
  if (ch(0.25)) h.push('title { project "P \\"q\\"" drawn_by "A" number "1" revision "B" }');
  return h;
};
/** A taped ring, its rooms read from the walls. */
function face() {
  const W = int(40, 90) * 100 + int(0, 9) * 10, D = int(30, 60) * 100, t = [0, 0, 0, 0].map(() => pick([200, 300, 450, 720, 330])), b: string[] = [];
  const bar = (id: string, i: number, p: string, q: string) => b.push(ch(0.5) ? `wall id=${id} exterior thickness ${t[i]} face left { ${p} ${q} }` : `wall id=${id} exterior thickness ${t[i]} face right { ${q} ${p} }`);
  const split = ch(0.4) ? int(15, 25) * 100 : 0;
  if (split) { bar("n0", 0, "(0,0)", `(${split},0)`); const was = t[0]; t[0] = pick([was!, 300, 450]); bar("n", 0, `(${split},0)`, `(${W},0)`); } else bar("n", 0, "(0,0)", `(${W},0)`);
  bar("e", 1, `(${W},0)`, `(${W},${D})`); bar("s", 2, `(${W},${D})`, `(0,${D})`); bar("w", 3, `(0,${D})`, "(0,0)");
  const px = Math.round(W / 2 / 10) * 10 + (ch(0.4) ? 5 : 0), two = ch(0.7), pt = pick([100, 120, 75]);
  if (two) b.push(`wall id=p partition thickness ${pt} { (${px},${t[0]! / 2}) (${px},${D - t[2]! / 2}) }`);
  b.push(`room id=a from walls at (1000,1000)${ch(0.5) ? ' label "A"' : ""}${ch(0.5) ? " uses living" : ""}`); if (two) b.push(`room id=b from walls at (${W - 1000},1000) uses ${pick(USES)}`);
  const d = doorTail(), w = winTail();
  b.push(ch(0.5) ? `door${d.k} id=d on w at ${pos(false)} width ${d.w}${d.t}` : `door${d.k} id=d on a.left at ${relpos(false)} width ${d.w}${d.t}`);
  if (two) b.push(ch(0.5) ? `door id=i between a and b at ${relpos(false)} width 800` : `door id=i on p at ${pos(false)} width 800 hinge ${pick(["left", "right"])}`);
  b.push(`window${w.k} id=v on ${pick(["n", "s", "e"])} at ${pos(false)} width ${w.w}${w.t}`);
  if (ch(0.5)) b.push(`furniture id=f desk ${pick(["against a.top", "in a anchor bottom-left flush", "against wall s in a", "in a centered"])} size 1400x700`);
  if (ch(0.3)) b.push(`dim faces (0,1500)->(${W},1500) offset 0`);
  return b;
}
/** Curved walls and rooms. */
function arcs() {
  const W = int(40, 80) * 100, D = int(30, 60) * 100, c = int(15, 30) * 100, r = Math.round(c * pick([0.5, 0.6, 0.8, 1.3])), dir = pick(["cw", "ccw", ""]), mj = ch(0.1) ? " major" : "";
  const a = (W - c) / 2, z = (W + c) / 2, ring = `(0,0) (${a},0) arc (${z},0) radius ${r} ${dir}${mj} (${W},0) (${W},${D}) (0,${D})`;
  const b = [`wall id=shell exterior thickness ${pick([150, 200, 300])} { ${ring} close }`, `room id=a polygon ${ring} label "Bay"${ch(0.5) ? " uses living" : ""}`];
  if (ch(0.4)) b.push(`wall id=free partition thickness 100 { (${W + 1000},0) arc (${W + 3000},${int(0, 20) * 100}) radius ${int(20, 40) * 100} ${dir} (${W + 3000},4000) }`, `door id=fd on free at ${int(600, 2500, 50)} width 800${ch(0.5) ? " hinge right swing out" : ""}`);
  b.push(`door id=d on shell at ${ch(0.5) ? `${int(5, 95)}%` : int(600, 2 * (W + D) - 1000, 50)} width ${pick([800, 900])}`);
  b.push(`window id=v on shell at ${int(600, 2 * (W + D) - 1000, 50)} width ${pick([600, 1200])}`);
  if (ch(0.5)) b.push(`furniture id=f sofa at (500,500) size 2000x900${ch(0.5) ? " in a" : ""}`);
  if (ch(0.3)) b.push(`furniture id=g desk against wall shell segment ${pick([0, 2, 3, 4, 5])} size 1000x500 in a`);
  return b;
}
function components(nest: boolean) {
  const P = "q", body = rooms({ roomIds: P }).filter((l) => !l.startsWith("keep") || ch(0.5)), two = ch(0.4);
  const out = [`component unit(${two ? "k" : ""}) {\n ${body.join("\n ")}${two ? `\n furniture id=var desk at (700, 700 + k * 100) size 1400x700\n if k > 1 { column id=extra at (1500,1500) size 200x200 }` : ""}\n}`];
  const bare = ch(0.15); const n = int(1, 3); const root = ch(0.4) ? rooms({ roomIds: "r" }) : [];
  const calls = Array.from({ length: n }, (_, i) => bare && n === 1 ? `unit(${two ? i : ""})` : `place unit(${two ? i : ""}) as u${i} at (${(i + 1) * 20000},${pick([0, 300, -500.5])})${ch(0.6) ? ` rotate ${pick([0, 90, 180, 270])}` : ""}${ch(0.5) ? ` mirror ${pick(["x", "y"])}` : ""}`);
  if (nest) { out.push(`component pair() {\n ${calls.join("\n ")}\n}`); return [...out, ...root, "place pair() as z at (0,0)"]; }
  return ch(0.5) ? [...out, ...root, ...calls] : [...out, ...calls, ...root];
}
const KINDS = ["rooms", "fine", "heights", "mess", "face", "arcs", "components", "levels", "loops", "imperial", "roof", "noid"] as const;
export const kinds = KINDS;
export function plan(kind: string, seed: number): string {
  s = (seed * 1000003 + KINDS.indexOf(kind as any) * 7919) | 0;
  let h = heads({}), b: string[] = [];
  if (kind === "rooms") b = rooms();
  if (kind === "fine") { h = heads({ grid: [0] }); b = rooms(); }
  if (kind === "heights") { h = heads({ heights: true }); b = rooms({ heights: true }); }
  if (kind === "mess") b = rooms({ mess: true, heights: false });
  if (kind === "face") { h = heads({ grid: [0, 5] }); b = face(); }
  if (kind === "arcs") { h = heads({ grid: [0, 0, 1] }); b = arcs(); }
  if (kind === "components") b = components(ch(0.1));
  if (kind === "levels") { h = heads({}).filter((l) => !/^(height|title)/.test(l)); const n = int(2, 3), hs = ch(0.5); b = Array.from({ length: n }, (_, i) => `level ${i}${ch(0.4) ? ` "F${i}"` : ""}${hs ? ` height ${pick([2700, 3000])}` : ""} {\n${rooms({ heights: hs }).join("\n")}\n}`); }
  if (kind === "loops") { const n = int(2, 4), w = int(25, 40) * 100; b = [`let w = ${w}`, `let d = ${pick([3000, 3333, 2750])}`, `for i in 0..${n} {\n room id=m{i} at (i * w, 0) size w x d uses ${pick(USES)}\n}`.replace("id=m{i} ", ""), `wall id=ext exterior thickness 200 { (0,0) (${n} * w,0) (${n} * w,d) (0,d) close }`, `for i in 1..${n} { wall partition thickness 100 { (i * w,0) (i * w,d) } door at (i * w, d / 2) width 800${ch(0.5) ? " hinge right" : ""} }`, `for i in 0..${n} { window on ext at (i * w + w / 2) width ${pick([800, 1200])} }`, ...(ch(0.6) ? [`for i in 0..${n} { dim (i * w, d + 100)->((i + 1) * w, d + 100) offset 600 }`] : []), `for i in 0..${n} { furniture desk at (i * w + 200, 200 + i * 33.3) size 1400x700 }`]; }
  if (kind === "imperial") { const ft = (i: number) => `${Math.floor(i / 12)}'-${i % 12}"`; const f2 = (i: number) => (i % 12 ? `${Math.floor(i / 12)}ft${i % 12}in` : `${i / 12}ft`); const w = int(100, 190), q = int(100, 170), w2 = int(90, 150); h = heads({ grid: [0] }); b = [`walls from rooms exterior ${pick([6, 8])}in partition 4in`, `room id=a at (0,0) size ${f2(w)} x ${f2(q)} uses bedroom`, `room id=b right-of a size ${f2(w2)} x ${f2(q)} uses bath`, `door id=d between a and b at ${pick(["center", "3ft from start", "30in from end"])} width ${pick([28, 30, 32])}in`, `door id=e on a.left at center width 3ft`, `window id=v on a.top width ${int(24, 48)}in`, `furniture id=f double_bed in a anchor bottom-left flush size 5ft x 6ft8in clear right ${int(18, 40)}in`]; void ft; }
  if (kind === "roof") b = [...rooms(), `roof overhang ${pick([400, 600])}`];
  if (kind === "noid") b = rooms().map((l) => { const id = l.match(/id=(f\w+|d\w+|w\w+|c\w+|g\w+|h\w+|k\w+) /); return id && !/front|face/.test(l) && ch(0.9) ? l.replace(id[0], "") : l; });
  return `plan "R ${kind} ${seed}" {\n${[...h, ...b].join("\n")}\n}\n`;
}
