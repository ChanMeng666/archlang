/** node --import tsx report/rare.ts <shard> <of> <out.jsonl>
 *  Hand-written plans for the rules the corpus seldom fires: each is written by functions of a frame, so roofs, sheets,
 *  auto dimensions and expectations are turned, mirrored, moved and respelled too. */
import { writeFileSync } from "node:fs";
import { describe, lint } from "../src/index.js";
import { D4, E0, mapper, tr, type T } from "./model.js";
import { mapDiff, multiDiff, factsOf } from "./facts.js";
const [, , shard = "0", of = "1", out = "rare.jsonl"] = process.argv;
const num = (v: number) => String(Math.round(v * 1e6) / 1e6);
function F(t: T) {
  const M = mapper(t);
  const n = (v: number): string => t.units === "m" ? `${num(v / 1000)}m` : num(v);
  const p = (x: number, y: number) => { const q = M.pt({ x, y }); return `(${n(q.x)},${n(q.y)})`; };
  const r = (x: number, y: number, w: number, h: number) => { const q = M.rect({ x, y }, { w, h }); return `at (${n(q.at.x)},${n(q.at.y)}) size ${n(q.size.w)}x${n(q.size.h)}`; };
  const ring = (...c: number[][]) => c.map(([x, y]) => p(x!, y!)).join(" ");
  const turn = M.side("top"), q0 = (["top", "right", "bottom", "left"] as const).indexOf(turn) * 90;
  return {
    /** The frame as a `place` clause: a mirror first, then the turn. */
    how: M.reflected ? `rotate ${q0} mirror x` : `rotate ${q0}`,
    n, p, r, ring,
    room: (id: string, x: number, y: number, w: number, h: number, rest: string) => `room id=${id} ${t.poly ? `polygon ${ring([x, y], [x + w, y], [x + w, y + h], [x, y + h])}` : r(x, y, w, h)} ${rest}`,
    shell: (w: number, h: number, th = 200, id = "s") => `wall id=${id} exterior thickness ${n(th)} { ${ring([0, 0], [w, 0], [w, h], [0, h])} close }`,
    side: (s: "top" | "right" | "bottom" | "left") => M.side(s),
    up: (s: "up" | "right" | "down" | "left") => { const q = M.side(({ up: "top", down: "bottom", left: "left", right: "right" } as const)[s]); return ({ top: "up", bottom: "down", left: "left", right: "right" } as const)[q]; },
    ridge: (a: "x" | "y") => (M.turned ? (a === "x" ? "y" : "x") : a),
    rot: (deg: number) => { const S = ["top", "right", "bottom", "left"] as const; return `rotate ${S.indexOf(M.side(S[deg / 90]!)) * 90}`; },
    rf: M.reflected, dim: (a: number[], b: number[], off: number, rest = "") => `dim ${p(a[0]!, a[1]!)}->${p(b[0]!, b[1]!)} offset ${n(M.reflected ? -off : off)} ${rest}`,
  };
}
type Fr = ReturnType<typeof F>;
const door = (f: Fr, id: string, x: number, y: number, w: number, wall: string, into = "", kind = "") => `door id=${id} ${kind} at ${f.p(x, y)} width ${f.n(w)} wall ${wall} ${into ? `swing into ${into}` : ""}`;
const two = (f: Fr) => `${f.shell(8000, 5000)}\nwall id=m partition thickness ${f.n(100)} { ${f.ring([4000, 0], [4000, 5000])} }\n${f.room("a", 0, 0, 4000, 5000, 'label "Study" uses office')}\n${f.room("b", 4000, 0, 4000, 5000, 'label "Gallery" uses living')}\n${door(f, "front", 0, 2500, 900, "s", "a")}\n`;
const P: Record<string, (f: Fr) => string> = {};
for (const d of [0, 100, 150, 290]) P[`door-onto-void@${d}`] = (f) => two(f) + `${door(f, "d", 4000, 2500, 900, "m", "a")}\nvoid id=v ${f.r(4050 + d, 1000, 3000, 3000)}`;
for (const d of [10, 40, 500]) P[`furniture-on-void@${d}`] = (f) => two(f) + `${door(f, "d", 4000, 4300, 900, "m", "a")}\nvoid id=v ${f.r(5000, 500, 2500, 2500)}\nfurniture sofa ${f.r(5000, 3000 - d, 2000, 900)}`;
for (const c of [400, 700, 900]) {
  P[`clear-front@${c}`] = (f) => two(f) + `${door(f, "d", 4000, 4300, 900, "m", "a")}\nfurniture wardrobe ${f.r(4500, 100, 1800, 600)} ${f.rot(0)} clear front ${f.n(c)}\nfurniture cabinet ${f.r(4500, 700 + c - 100, 1500, 500)} ${f.rot(180)}`;
  P[`clear-sides@${c}`] = (f) => two(f) + `${door(f, "d", 4000, 4300, 900, "m", "a")}\nfurniture wardrobe ${f.r(5500, 100, 1000, 600)} ${f.rot(0)} clear sides ${f.n(c)}\nfurniture cabinet ${f.r(6500 + c - 100, 100, 200, 600)} ${f.rot(0)}`;
}
for (const o of [500, 1200, 2000]) P[`dim-inside@${o}`] = (f) => two(f) + `${door(f, "d", 4000, 2500, 900, "m", "a")}\n${f.dim([0, 0], [8000, 0], -o)}\n${f.dim([0, 0], [4000, 0], 800, `text "4100"`)}`;
for (const w of [2000, 3000, 20000]) P[`opening-longer@${w}`] = (f) => `${f.shell(8000, 5000)}\nwall id=m partition thickness ${f.n(100)} { ${f.ring([4000, 1000], [4000, 1900])} }\n${f.room("a", 0, 0, 8000, 5000, "uses living")}\n${door(f, "front", 0, 2500, 900, "s", "a")}\nopening id=o at ${f.p(4000, 1400)} width ${f.n(w)} wall m`;
for (const y of [2500, 2700, 2900]) P[`opening-past-end@${y}`] = (f) => `${f.shell(8000, 5000)}\nwall id=m partition thickness ${f.n(100)} { ${f.ring([4000, 0], [4000, 2800])} }\n${f.room("a", 0, 0, 8000, 5000, "uses living")}\n${door(f, "front", 0, 2500, 900, "s", "a")}\nopening id=o at ${f.p(4000, y)} width ${f.n(900)} wall m`;
for (const [i, pitch] of [[0, 30], [1, 45], [2, 20], [3, 42], [4, 40]] as const) {
  const shed = (f: Fr, more: string) => `${f.shell(8000, 6000)}\n${f.room("a", 0, 0, 8000, 6000, "uses living")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\n${more}`;
  P[`above-lining@${i}`] = (f) => shed(f, `roof overhang ${f.n(500)} wall s ridge ${f.ridge("y")} pitch ${pitch} eaves ${f.n(1200)} ceiling ${f.n(1000)}\nwindow id=w at ${f.p(1300 + 50 * i, 0)} width ${f.n(1000)} wall s head ${f.n(2100)}`);
  P[`above-roof@${i}`] = (f) => shed(f, `roof overhang ${f.n(500)} wall s ridge ${f.ridge("y")} pitch ${pitch} eaves ${f.n(1200)}\nwindow id=w at ${f.p(0, 4000)} width ${f.n(1000)} wall s head ${f.n(2100)}`);
  P[`roof-rise@${i}`] = (f) => shed(f, `roof overhang ${f.n(500)} wall s rise ${f.up("right")} pitch ${pitch / 2} eaves ${f.n(1200)}\nwindow id=w at ${f.p(1500, 0)} width ${f.n(1000)} wall s head ${f.n(2100)}`);
  P[`roof-conflict@${i}`] = (f) => shed(f, `roof overhang ${f.n(400)} wall s ridge ${f.ridge("x")} pitch ${pitch} eaves ${f.n(2400)}\nroof overhang ${f.n(400)} wall s rise ${f.up("up")} pitch ${pitch} eaves ${f.n(2400)}`);
  const attic = (f: Fr, lo: string, hi: string) => `level 1 height ${f.n(2600)} { ${f.shell(8000, 6000)}\n${f.room("a", 0, 0, 8000, 6000, "uses living")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\nroof overhang ${f.n(500)} wall s ridge ${f.ridge("x")} pitch ${pitch} eaves ${f.n(1600)}\n${lo} }\nlevel 2 height ${f.n(2600)} { ${hi} }`;
  P[`room-past-roof@${i}`] = (f) => attic(f, "", f.room("b", 0, 0, 8000, 6000, 'label "Attic" uses storage'));
  // `place` carries the climb: a stair's foot cannot be written for every frame otherwise.
  for (const y of [200, 2550]) P[`stair-under-roof@${i}/${y}`] = (f) => `component st_up() { stair id=t at (0,0) size ${f.n(3000)}x${f.n(900)} dir up }\ncomponent st_dn() { stair id=t at (0,0) size ${f.n(3000)}x${f.n(900)} dir down }\n` + attic(f, `place st_up() as k at ${f.p(3000, y)} ${f.how}`, `place st_dn() as k at ${f.p(3000, y)} ${f.how}\nvoid ${f.r(3000, y, 3000, 900)}\n${f.room("b", 1000, 2500, 6000, 1000, "uses storage")}`);
}
for (const w of [2100, 1700, 1900, 2600]) P[`narrow@${w}`] = (f) => `${f.shell(w, 4000, 200)}\n${f.room("a", 0, 0, w, 4000, 'label "Bedroom" uses bedroom')}\n${door(f, "front", w / 2, 4000, 800, "s", "a")}\nwindow id=w at ${f.p(w / 2, 0)} width ${f.n(900)} wall s`;
for (const d of [900, 1300, 2000]) P[`unmatched@${d}`] = (f) => `level 1 { ${f.shell(6000, 5000)}\n${f.room("a", 0, 0, 6000, 5000, "uses hall")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\nelevator id=t ${f.r(3000, 500, d, d)} }\nlevel 2 { ${f.shell(6000, 5000)}\n${f.room("a", 0, 0, 6000, 5000, "uses hall")} }`;
for (const d of [4000, 1500, 600]) P[`wall-outside@${d}`] = (f) => two(f) + `${door(f, "d", 4000, 2500, 900, "m", "a")}\nwall id=x partition thickness ${f.n(100)} { ${f.ring([-d, 0], [-d, 5000])} }`;
for (const k of ["W_ROOM_DISCONNECTED", "W_HABITABLE_NO_WINDOW", "W_ROOM_TOO_SMALL"]) P[`unfulfilled@${k}`] = (f) => `${f.shell(4000, 3000)}\nexpect ${k} reason "checked"\n${f.room("a", 0, 0, 4000, 3000, 'label "Store" uses storage')}\n${door(f, "front", 0, 1500, 900, "s", "a")}`;
for (const d of [350, 300, 200]) P[`seat-twice@${d}`] = (f) => `${f.shell(6000, 5000)}\n${f.room("a", 0, 0, 6000, 5000, "uses dining")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\nfurniture dining_table ${f.r(2000, 2000, 1800, 1000)} ${f.rot(0)}\nfurniture chair ${f.r(2300, 3000 - d, 450, 450)} ${f.rot(180)}`;
for (const d of [1, 2, 3]) P[`detour@${d}`] = (f) => `${f.shell(12000, 4000)}\nwall id=m partition thickness ${f.n(100)} { ${f.ring([0, 2000], [12000, 2000])} }\n${f.room("a", 0, 0, 12000, 2000, "uses circulation")}\n${f.room("b", 0, 2000, 12000 - 500 * d, 2000, "uses office")}\n${door(f, "front", 500, 0, 900, "s", "a")}\n${door(f, "d", 10000 - 500 * d, 2000, 900, "m", "a")}\nwall id=k partition thickness ${f.n(100)} { ${f.ring([3000, 2000], [3000, 4000])} }\n${""}`;
for (const d of [700, 800, 900]) P[`circuit@${d}`] = (f) => `${f.shell(12000, 4100)}\nwall id=m partition thickness ${f.n(100)} { ${f.ring([0, 2000], [12000, 2000])} }\n${f.room("a", 0, 0, 12000, 2000, "uses circulation")}\n${f.room("b", 0, 2000, 3000, 2100, "uses storage")}\n${f.room("c", 3000, 2000, 9000, 2100, "uses office")}\nwall id=k partition thickness ${f.n(100)} { ${f.ring([3000, 2000], [3000, 4100])} }\n${door(f, "front", 1500, 0, 900, "s", "a")}\n${door(f, "d", 11000, 2000, d, "m", "a")}\n${door(f, "e", 3000, 3100, d, "k", "c")}`;
for (const o of [110, 400, 900]) P[`wrong-room@${o}`] = (f) => two(f) + `${door(f, "d", 4000, 4300, 900, "m", "a")}\nfurniture sofa ${f.r(4000 - o, 1000, 2000, 900)} in b`;
for (const w of [2000, 2200, 2400]) P[`garage-opening@${w}`] = (f) => `${f.shell(7000, 6000)}\n${f.room("a", 0, 0, 7000, 6000, 'label "Garage" uses garage')}\n${door(f, "front", 3500, 6000, w, "s", "", "garage")}`;
for (const l of ["Desk Nook", "Piano Room", "Sofa Corner"]) P[`label-piece@${l.replace(/\W/g, "")}`] = (f) => `${f.shell(3000, 3000)}\n${f.room("a", 0, 0, 3000, 3000, `label "${l}"`)}\n${door(f, "front", 0, 2000, 800, "s", "a")}`;
for (const d of [0, 300, 600]) P[`onto-roof@${d}`] = (f) => `level 1 { ${f.shell(8000, 5000)}\n${f.room("a", 0, 0, 8000, 5000, "uses living")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\nelevator id=t ${f.r(1000, 3000, 1500, 1500)} }\nlevel 2 { wall id=u exterior thickness ${f.n(200)} { ${f.ring([0, 0], [5000 - d, 0], [5000 - d, 5000], [0, 5000])} close }\n${f.room("b", 0, 0, 5000 - d, 5000, "uses hall")}\nelevator id=t ${f.r(1000, 3000, 1500, 1500)}\n${door(f, "e", 5000 - d, 1500, 900, "u", "b")} }`;
for (const s of [50, 100, 200]) P[`sheet-scale@${s}`] = (f) => `scale 1:${s}\n` + two(f) + door(f, "d", 4000, 2500, 900, "m", "a");
for (const w of [1200, 1300, 1400]) P[`thickness-unplaced@${w}`] = (f) => `paper A4 landscape\nscale 1:100\ndims auto all\n${f.shell(w, w)}\n${f.room("r", 0, 0, w, w, 'label "WC"')}\nwindow id=w1 at ${f.p(600, 0)} width ${f.n(400)} wall s\nwindow id=w2 at ${f.p(w, 600)} width ${f.n(400)} wall s`;
for (const w of [1000, 1200, 1400]) P[`not-dimensioned@${w}`] = (f) => `dims auto all\nwall id=s exterior thickness ${f.n(200)} { ${f.ring([0, 0], [6000, 0], [6000, 4000], [2000, 6000], [0, 4000])} close }\nroom id=r polygon ${f.ring([0, 0], [6000, 0], [6000, 4000], [2000, 6000], [0, 4000])} uses living\nwindow id=w at ${f.p(4000, 5000)} width ${f.n(w)} wall s\n${door(f, "front", 0, 2000, 900, "s", "r")}`;
for (const n of [60, 90, 120]) P[`title-overflow@${n}`] = (f) => `paper A4 landscape\nscale 1:100\ntitle { project "${"Long project name ".repeat(n / 15)}" }\n` + two(f) + door(f, "d", 4000, 2500, 900, "m", "a");
for (const d of [900, 1000, 1100]) P[`footprint@${d}`] = (f) => `level 1 { ${f.shell(8000, 5000)}\n${f.room("a", 0, 0, 8000, 5000, "uses living")}\n${door(f, "front", 0, 1000, 900, "s", "a")}\nelevator id=t ${f.r(1000, 3000, d, 1500)} }\nlevel 2 { ${f.shell(8000, 5000)}\n${f.room("a", 0, 0, 8000, 5000, "uses hall")}\nelevator id=t ${f.r(4000, 1000, d, 1500)} }`;
for (const d of [0, 100, 200]) P[`no-transfer@${d}`] = (f) => {
  const st = (id: string, x: number, dir: string) => `place ${dir}_run() as ${id} at ${f.p(x, 3000)} ${f.how}`;
  const shell = f.shell(8000, 8000, 200, "w"), wall = `wall id=p partition thickness ${f.n(100)} { ${f.ring([2250, 100], [2250, 7900 - d])} }`;
  return `component up_run() { stair id=s at (0,0) size ${f.n(1000)}x${f.n(3000)} dir up }\ncomponent down_run() { stair id=s at (0,0) size ${f.n(1000)}x${f.n(3000)} dir down }\nlevel 1 { ${shell}\n${f.room("a", 0, 0, 8000, 8000, "uses living")}\n${door(f, "front", 6000, 8000, 1000, "w", "a")}\n${st("s1", 1000, "up")} }\nlevel 2 { ${shell}\n${f.room("b", 0, 0, 8000, 8000, "uses hall")}\n${wall}\n${st("s1", 1000, "down")}\n${st("s2", 2500, "up")}\nvoid ${f.r(1000, 3000, 1000, 3000)} }\nlevel 3 { ${shell}\n${f.room("c", 0, 0, 8000, 8000, "uses hall")}\n${st("s2", 2500, "down")}\nvoid ${f.r(2500, 3000, 1000, 3000)} }`;
};
const VAR: T[] = [...D4, tr(5000, -3000), tr(0.3, 0.7), tr(1234.1, 9.9), tr(123456, 7.1), { ...E0, name: "poly", poly: true }, { ...E0, name: "m", units: "m" }, { ...D4[0]!, name: "r90+t", t: { x: 700, y: 300 } }, { ...D4[3]!, name: "mx+t", t: { x: 9000, y: 100 } }];
const rows: any[] = [], bad: string[] = [];
Object.entries(P).forEach(([name, f], i) => {
  if (i % +of !== +shard) return;
  const src = (t: T) => `plan "R" {\n${f(F(t))}\n}`;
  // The default ruleset asks no room a width.
  const opts = name.startsWith("narrow@") ? { profile: "uk-residential-advisory" } : {};
  const at = (s: string) => factsOf(describe(s) as any, lint(s, opts) as any);
  const a = at(src(E0));
  if (a.errors.length) { bad.push(`${name}: ${a.errors[0]}`); return; }
  rows.push({ base: name, t: "e", codes: a.codes });
  for (const t of VAR) {
    const s = f(F(t)); if (!s || src(t) === src(E0)) continue;
    const b = at(src(t)); const row: any = { base: name, t: t.name === "r90+t" ? "r90" : t.name === "mx+t" ? "mx" : t.name };
    if (b.errors.length) row.err = b.errors;
    else { const c = multiDiff(a.codes, b.codes), l = multiDiff(a.lint, b.lint), h = multiDiff(a.hints, b.hints), d = mapDiff(a.desc, b.desc); if (c.length) row.codes = c; if (l.length) row.lint = l; if (h.length) row.hints = h; if (d.length) row.desc = d.slice(0, 8); }
    if (Object.keys(row).length === 2) row.same = 1;
    rows.push(row);
  }
});
writeFileSync(out, rows.map((x) => JSON.stringify(x)).join("\n") + "\n");
console.log(JSON.stringify({ shard, bases: rows.filter((r) => r.t === "e").length, pairs: rows.filter((r) => r.t !== "e").length, same: rows.filter((r) => r.same).length, errs: rows.filter((r) => r.err).map((r) => r.base + " " + r.t + " " + r.err[0]).slice(0, 8), bad }, null, 1));
