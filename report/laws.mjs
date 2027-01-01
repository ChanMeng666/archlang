// Independent checks on one build. node laws.mjs <package root> [law...]
// Expected values are computed here from the documented rule, never read back from the compiler.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [root, ...only] = process.argv.slice(2);
const b = await import(pathToFileURL(resolve(root, "dist/index.js")).href);
let s = 49;
const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const int = (a, c, st = 1) => a + st * Math.floor(rnd() * (Math.floor((c - a) / st) + 1));
const pick = (l) => l[Math.floor(rnd() * l.length)];
const chance = (p) => rnd() < p;
const tally = {};
const seen = {};
const check = (law, ok, src, why) => {
  const t = (tally[law] ??= [0, 0]);
  t[0]++;
  if (ok) return;
  t[1]++;
  const key = law + String(why).replace(/-?[\d.]+/g, "#").slice(0, 120);
  if ((seen[key] = (seen[key] ?? 0) + 1) <= 2) console.log(`FAIL ${law}: ${why}\n${src}\n`);
};
const codes = (src, c) => b.lint(src).filter((d) => d.code === c);
const comp = (src, c) => b.compile(src).diagnostics.filter((d) => d.code === c);
const errs = (src) => b.compile(src).diagnostics.filter((d) => d.severity === "error").map((d) => d.code + " " + d.message);
const LAWS = {
  // Gross internal area of a surveyed ring: each band clipped at its written station.
  step() {
    for (let i = 0; i < 700; i++) {
      const n = int(2, 5), xs = [0], T = [], D = int(2600, 6000, 10), te = pick([200, 300, 450]), tw = pick([200, 365]), ts = pick([200, 300]);
      for (let k = 0; k < n; k++) { T.push(pick([100, 175, 200, 300, 450, 720])); xs.push(xs[k] + int(1200, 4200, 5)); }
      const X = xs[n], bar = (t, p, q) => (chance(0.5) ? `wall exterior thickness ${t} face left { (${p}) (${q}) }` : `wall exterior thickness ${t} face right { (${q}) (${p}) }`);
      const w = T.map((t, k) => bar(t, `${xs[k]},0`, `${xs[k + 1]},0`)).concat(bar(te, `${X},0`, `${X},${D}`), bar(ts, `${X},${D}`, `0,${D}`), bar(tw, `0,${D}`, "0,0"));
      // A free-standing partition just beside a step touches nothing at the joint.
      const pt = [];
      const extra = chance(0.4) ? int(1, n - 1) : 0;
      if (extra) { const dx = pick([61, 90, 200, 300, -61, -150]); pt.push(`wall partition thickness 120 { (${xs[extra] + dx},${dx > 0 ? T[extra] : T[extra - 1]}) (${xs[extra] + dx},${D - ts}) }`); }
      if (chance(0.5)) w.reverse();
      const frame = chance(0.6), rot = pick([0, 90, 180, 270]), m = pick(["", " mirror x", " mirror y"]);
      const body = [...w, ...pt].join("\n");
      const src = frame ? `plan "P" {\ngrid 0\ncomponent c() {\n${body}\n}\nplace c() as k at (${int(-9, 9) * 1000},500) rotate ${rot}${m}\n}` : `plan "P" {\ngrid 0\n${body}\n}`;
      let want = 0;
      for (let k = 0; k < n; k++) want += (Math.min(xs[k + 1], X - te) - Math.max(xs[k], tw)) * (D - ts - T[k]);
      const t = b.describe(src).totals;
      const got = t.gross_internal_area_m2;
      check("step", got !== undefined && Math.abs(got - want / 1e6) < 0.0051, src, `gross ${got} (${t.gross_internal_area_omitted}), by hand ${(want / 1e6).toFixed(4)} ${errs(src)}`);
    }
  },
  // The overrun hint, applied, removes that warning and adds no error.
  overrun() {
    for (let i = 0; i < 700; i++) {
      const t1 = pick([200, 300, 450, 720]), t2 = pick([100, 200, 300, 450]), L = int(2000, 6000, 10), g = pick([0, 0, 5, 10, 50]);
      const kind = pick(["miss", "tee", "slope", "step"]), d = pick([1, 5, 10, 40, 100]) * (g ? g : 1);
      const f = (t) => (chance(0.8) ? ` face ${"left"}` : "");
      const a = `wall exterior thickness ${t1} face left { (0,0) (${L},0) }`;
      const c = { miss: `wall exterior thickness ${t2} face left { (${L},${d}) (${L},4000) }`, tee: `wall partition thickness ${t2} { (${L / 2 + d},${pick([0, 10, 50])}) (${L / 2 + d},3000) }`, slope: `wall partition thickness ${t2} { (${L / 2},${pick([0, 20])}) (${L / 2 + int(200, 2500, 10)},3000) }`, step: `wall exterior thickness ${t2} face left { (${L},0) (${L + 3000},0) }\nwall partition thickness 100 { (${L + d},0) (${L + d},3000) }` }[kind];
      const fr = chance(0.5) ? ["component c() {\n", `\n}\nplace c() as k at (1000,700) rotate ${pick([0, 90, 180, 270])}${pick(["", " mirror x", " mirror y"])}`] : ["", ""];
      const mk = (x) => `plan "P" {\ngrid ${g}\n${fr[0]}${x}${fr[1]}\n}`;
      const src = mk(a + "\n" + c);
      const [w] = comp(src, "W_WALL_FACE_OVERRUN");
      if (!w || errs(src).length) continue;
      const hint = w.hints[0], pts = [...hint.matchAll(/\((-?[\d.]+),(-?[\d.]+)\)/g)].map((m) => m[0]);
      if (!pts.length) { check("overrun-generic", true); continue; }
      const sp = [w.span, w.relatedSpans[0].span];
      let out = src;
      const put = hint.startsWith("Use") ? [pts[0], pts[0]] : [pts[0], pts[1]];
      [[sp[0], put[0]], [sp[1], put[1]]].filter((x) => x[1]).sort((p, q) => q[0].start - p[0].start).forEach(([at, p]) => { out = out.slice(0, at.start) + p + out.slice(at.end); });
      const left = comp(out, "W_WALL_FACE_OVERRUN"), e = errs(out);
      check(`overrun-${kind}${g ? "-grid" : ""}`, !left.length && !e.length, src, `hint "${hint}" leaves ${left.map((x) => x.message)} ${e} :: ${out.replaceAll("\n", " ")}`);
    }
  },
  // One wall with both ends free: the warning fires exactly when a jamb passes an end, unless the centre is on
  // the run and the opening is wider than it. Its first `at` clears it.
  ends() {
    for (let i = 0; i < 1500; i++) {
      const t = pick([100, 200, 300, 450]), L = int(1500, 5000, 50), w = int(300, 1800, 50), at = pick([-1, 1]) > 0 ? int(-1500, 400, 25) : L - int(-1500, 400, 25), deg = pick([0, 0, 90, 180, 30, 45]), rev = chance(0.5), kind = pick(["door", "window", "opening"]);
      const r = (x) => Math.round(x * 1e4) / 1e4, P = (u) => `(${r(700 + u * Math.cos((deg * Math.PI) / 180))},${r(-300 + u * Math.sin((deg * Math.PI) / 180))})`;
      const src = `plan "P" {\ngrid 0\nwall id=w exterior thickness ${t} { ${rev ? `${P(L)} ${P(0)}` : `${P(0)} ${P(L)}`} }\n${kind} id=o at ${P(at)} width ${w}\n}`;
      const past = Math.max(w / 2 - at, at + w / 2 - L), on = at >= 0 && at <= L;
      const want = past > 0.01 && !(on && w > L);
      const got = codes(src, "W_OPENING_PAST_WALL_END");
      check("ends", got.length === (want ? 1 : 0), src, `expected ${want} (past ${past}) got ${got.map((d) => d.message)}`);
      if (!got.length || !want) continue;
      check("ends-amount", got[0].message.includes(` ${Math.round(past)} mm past`) || Math.abs(past - Math.round(past)) > 0.4, src, `past ${past}: ${got[0].message}`);
      const m = /`at (\([^)]*\))`/.exec(got[0].hints[0]);
      if (m) { const fix = src.replace(`at ${P(at)}`, `at ${m[1]}`); const left = b.lint(fix).concat(b.compile(fix).diagnostics).filter((d) => /PAST_WALL_END|OFF_WALL|LONGER/.test(d.code)); check("ends-hint", !left.length, src, `${m[1]} leaves ${left.map((d) => d.message)}`); }
      const x = got[0].hints.find((h) => h.startsWith("Or extend"));
      if (x) { const by = Number(/at least ([\d.]+) mm/.exec(x)[1]); const e = at > L / 2 ? [0, L + by] : [-by, L]; const fix = src.replace(/thickness (\d+) \{[^}]*\}/, `thickness $1 { ${P(e[0])} ${P(e[1])} }`); const left = codes(fix, "W_OPENING_PAST_WALL_END"); check("ends-extend", !left.length, src, `${x} leaves ${left.map((d) => d.message)}`); }
    }
  },
  // Escalators on rectangular halls: covered if some strip across the run wider than 1 mm is floor from end to end.
  escalator() {
    for (let i = 0; i < 700; i++) {
      const W = 12000, D = 9000, p = chance(0.5), a = pick([1000, 1200]), len = int(3000, 6000, 250), x = int(600, 3000, 100), y = int(600, 2500, 100), [w, h] = p ? [a, len] : [len, a];
      const V = []; const nv = int(0, 2);
      for (let k = 0; k < nv; k++) { const f = pick(["full", "cross", "side", "off"]); const q = int(0, len - 500, 100), z = int(200, 500, 100); V.push(f === "full" ? [x, y, w, h] : f === "cross" ? (p ? [x - 100, y + q, a + 200, z] : [x + q, y - 100, z, a + 200]) : f === "side" ? (p ? [x + (k ? a / 2 : 0), y, a / 2, len] : [x, y + (k ? a / 2 : 0), len, a / 2]) : [x + w + 300, y, 500, 500]); }
      const hole = (v) => (p ? v[1] < y + len && v[1] + v[3] > y : v[0] < x + len && v[0] + v[2] > x);
      let iv = V.filter(hole).map((v) => (p ? [v[0], v[0] + v[2]] : [v[1], v[1] + v[3]])).sort((m, n) => m[0] - n[0]);
      let at = p ? x : y; const end = at + a; let open = false;
      for (const [m, n] of iv) { if (m - at > 1 && at < end) open = true; at = Math.max(at, n); }
      if (end - at > 1) open = true;
      const d = pick(["up", "down"]), hall = `room id=h at (0,0) size ${W}x${D} uses hall\nwalls from rooms exterior 200 partition 100\nescalator id=v at (${x},${y}) size ${w}x${h} dir ${d}\n`;
      const src = `plan "P" {\nlevel 0 {\n${hall}door on h.left at center width 1000\n}\nlevel 1 {\n${hall}${V.map((v) => `void at (${v[0]},${v[1]}) size ${v[2]}x${v[3]}\n`).join("")}}\n}`;
      const got = codes(src, "W_STAIR_NO_VOID");
      check("escalator", got.length === (open ? 1 : 0), src, `expected ${open} got ${got.map((g) => g.message)}`);
      if (got.length) { const v = /`(void at [^`]*)`/.exec(got[0].hints[0])[1]; const fix = src.replace(/\}\n\}$/, `${v}\n}\n}`); check("escalator-hint", !codes(fix, "W_STAIR_NO_VOID").length && !errs(fix).length, src, `${v} leaves the warning ${errs(fix)}`); }
    }
  },
  // Rooms built to share, or not to share, a boundary run. Frame and order never change the answer.
  adjacent() {
    for (let i = 0; i < 900; i++) {
      const r = int(600, 6000, 100), n = (x) => Math.round(x * (kind === "facet" ? 1e9 : 1e3)) / (kind === "facet" ? 1e9 : 1e3), kind = pick(["half", "cap", "split", "corner", "tangent", "tri", "ring", "gap", "facet"]);
      const P = (x, y) => [x, y], poly = (...v) => "polygon " + v.map((q) => (typeof q === "string" ? q : `(${n(q[0])},${n(q[1])})`)).join(" ");
      const deg = (g, R = r) => P(R * Math.cos((g * Math.PI) / 180), R * Math.sin((g * Math.PI) / 180));
      const arc = (q, R, w) => `arc (${n(q[0])},${n(q[1])}) radius ${R} ${w}`;
      const A = int(20, 160, 5), st = int(0, 355, 5);
      const C = {
        half: [poly(P(-r, 0), arc(P(r, 0), r, "cw")), poly(P(-r, 0), P(r, 0), P(r, 900), P(-r, 900)), true],
        // a sector and the block outside it share the arc
        cap: [poly(P(0, 0), deg(st), arc(deg(st + A), r, "cw")), poly(deg(st), arc(deg(st + A), r, "cw"), deg(st + A, r * 3), deg(st + A / 2, r * 6), deg(st, r * 3)), true],
        // the outer block takes only part of the arc
        split: [poly(P(0, 0), deg(st), arc(deg(st + A), r, "cw")), poly(deg(st + A / 2), arc(deg(st + A), r, "cw"), deg(st + A, r * 3), deg(st + A / 2, r * 3)), true],
        corner: [poly(P(0, 0), P(r, 0), P(r, r), P(0, r)), poly(P(r, r), P(2 * r, r), P(2 * r, 2 * r), P(r, 2 * r)), false],
        tangent: [`circle at (0,0) radius ${r}`, `circle at (${n(r * 1.6 * 0.6)},${n(r * 1.6 * 0.8)}) radius ${n(r * 0.6)}`, false],
        tri: [poly(P(0, 0), P(r, r), P(0, r)), poly(P(0, 0), P(r, r), P(r, 0)), true],
        ring: [`circle at (0,0) radius ${r}`, `circle at (0,0) radius ${r + 100}`, true],
        gap: [poly(P(0, 0), P(r, 0), P(r, r), P(0, r)), poly(P(r + 250, 0), P(2 * r, 0), P(2 * r, r), P(r + 250, r)), false],
        facet: [`circle at (0,0) radius ${r}`, poly(...Array.from({ length: 13 }, (_, k) => deg(st + k * 5)), deg(st + 60, 3 * r), deg(st + 30, 4 * r), deg(st, 3 * r)), true],
      }[kind];
      const bodies = [`room id=a ${C[0]}`, `room id=b ${C[1]}`];
      if (chance(0.5)) bodies.reverse();
      const src = `plan "P" {\ngrid 0\ncomponent c() {\n${bodies.join("\n")}\n}\nplace c() as k at (${pick([0, 1234.5, 100000])},${pick([0, -777.25, 20000])}) rotate ${pick([0, 90, 180, 270])}${pick(["", " mirror x", " mirror y"])}\n}`;
      const e = errs(src); if (e.length) { check("adjacent-skip", true); continue; }
      const R = b.describe(src).rooms.map((q) => q.adjacent.length > 0);
      check(`adjacent-${kind}`, R[0] === C[2] && R[1] === C[2], src, `${kind} expected ${C[2]} got ${R}`);
    }
  },
  // Furniture of bare calls: counts balance, a piece standing still has no row, and a move has the call's own shift.
  calls() {
    for (let i = 0; i < 900; i++) {
      const n = int(2, 4), two = chance(0.4), lets = chance(0.6), M = Array.from({ length: n }, (_, k) => ({ x: k * 6000, w: int(30, 50) * 100, v: `W${k}` }));
      const names = chance(0.5);
      const prog = (L) => `plan "P" {\ngrid 0\n${lets ? L.map((m) => `let ${m.v} = ${m.w}`).join("\n") : ""}\ncomponent wing(x, w) {\nroom at (x,0) size w x 4000 uses bedroom\nfurniture bed at (x+w-1600,200) size 1500x2000\n${two ? "furniture desk at (x+w-700,3000) size 600x600" : ""}\n}\n${L.map((m) => `wing(${m.x},${lets ? m.v : m.w})`).join("\n")}\n}`;
      const A = M, B = M.map((m) => ({ ...m })), op = pick(["del", "par", "delpar", "add", "swap", "dup"]);
      if (op === "par" || op === "delpar") B[n - 1].w += pick([200, 300, -100]);
      if (op === "del" || op === "delpar") B.splice(int(0, n - 2), 1);
      if (op === "add") B.unshift({ x: -7000, w: 3300, v: "WN" });
      if (op === "swap") B.reverse();
      if (op === "dup") B.splice(1, 0, { ...B[1], x: B[1].x + 30000, v: "WD" });
      const a = prog(A), c = prog(B);
      const r = b.impact(a, c);
      const f = r.changed.filter((q) => q.kind === "furniture");
      const per = two ? 2 : 1, want = A.length * per - f.filter((q) => q.change === "removed").length + f.filter((q) => q.change === "added").length;
      const src = `${op}\n${a}\n==>\n${c}`;
      check("calls-balance", r.ok && want === B.length * per, src, f.map((q) => q.detail));
      const still = A.filter((m) => B.some((q) => q.x === m.x && q.w === m.w)).length * per;
      check("calls-still", f.filter((q) => q.change !== "added").length <= A.length * per - still, src, `${still} stand still; ${f.map((q) => q.name + " " + q.detail)}`);
      const shifts = new Set(A.flatMap((m) => B.filter((q) => q.v === m.v).map((q) => q.x + q.w - m.x - m.w)));
      check("calls-move", f.every((q) => { const m = /moved ([\d.]+) mm (right|left)/.exec(q.detail); return !m || shifts.has((m[2] === "left" ? -1 : 1) * Number(m[1])); }), src, f.map((q) => q.detail));
      if (lets && op === "delpar") check("calls-follow", f.filter((q) => q.change === "moved").length === per, src, f.map((q) => q.detail));
    }
  },
  // Area limits: whole mm², halves up, equality passes. BigInt hand product.
  area() {
    for (let i = 0; i < 900; i++) {
      const dec = (k) => Math.round(rnd() * 10 ** k) / 10 ** k, k = pick([0, 1, 2, 3]);
      const w = int(900, 5000) + dec(k), h = int(900, 5000) + dec(k);
      const q = (x) => BigInt(Math.round(x * 1000)), u = q(w) * q(h); // 1e-6 mm²
      const mm2 = Number((2n * u + 1000000n) / 2000000n);
      const lim = (mm2 + pick([0, 0, 1, -1])) / 1e6, max = chance(0.5), f3 = (x) => String(Math.round(x * 1000) / 1000);
      const brief = { totalAreaM2: { [max ? "max" : "min"]: lim, source: "b" }, roomsInclude: [{ concept: "bedroom", min: 1, areaM2: { [max ? "max" : "min"]: lim }, source: "b" }] };
      const ox = pick([0, 100, 12345, -50000.5]), oy = pick([0, 777, 1e6]);
      const form = pick(["size", "poly", "place", "walls"]);
      const X = ox + w, Y = oy + h;
      const body = { size: `room id=a at (${ox},${oy}) size ${w}x${h} uses bedroom`, poly: `room id=a polygon (${ox},${oy}) (${f3(X)},${oy}) (${f3(X)},${f3(Y)}) (${ox},${f3(Y)}) uses bedroom`, place: `component c() { room id=a at (0,0) size ${w}x${h} uses bedroom }\nplace c() as k at (${ox},${oy}) rotate ${pick([0, 90, 180, 270])}`, walls: `wall exterior thickness 200 { (${ox},${oy}) (${f3(X)},${oy}) (${f3(X)},${f3(Y)}) (${ox},${f3(Y)}) close }\nroom id=a from walls at (${ox + 400},${oy + 400}) uses bedroom` }[form];
      const src = `plan "P" {\ngrid 0\n${body}\n}`;
      const want = max ? mm2 / 1e6 <= lim : mm2 / 1e6 >= lim;
      const v = b.validateIntent(src, brief);
      const got = ["total-area", "room-area"].map((n) => v.assertions?.filter((z) => z.predicate.kind === n).map((z) => z.pass)).flat();
      if (!got.length) throw new Error(Object.keys(v).join());
      check(`area-${form}`, got.every((g) => g === want), src, `${JSON.stringify(brief.totalAreaM2)} ${mm2} want ${want} got ${got} ${errs(src)} ${v.assertions.map((z) => z.detail)}`);
    }
  },
};
for (const [k, f] of Object.entries(LAWS)) if (!only.length || only.includes(k)) { s = 49; f(); }
console.log(JSON.stringify(tally));
