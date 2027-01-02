// node report/audit.mjs repair|suggest <from> <to> [seed-detail]   
// Build the library first: npx esbuild report/lib.ts --bundle --format=esm --platform=node --outfile=report/.lib.mjs
import { model, render } from "./gen.mjs";
import { compile, describe, lint, repair, resolvePlan, suggestTopology } from "./.lib.mjs";
const [, , mode, from, to, verbose] = process.argv;
const count = {}, hits = {};
const bump = (k, n = 1) => (count[k] = (count[k] ?? 0) + n);
const hit = (k, seed, note) => { const h = (hits[k] ??= { n: 0, seeds: [] }); h.n++; if (h.seeds.length < 12) h.seeds.push(seed); if (verbose) console.log(k, seed, note ?? ""); };
const near = (a, b) => Math.abs(a - b) < 0.01;
const stmt = (src, d) => (d.span ? src.slice(src.lastIndexOf("\n", d.span.start) + 1, d.span.start + 400).match(/^\s*(\w+)[^\n]*?(?:id=(\w+))?(?=[ \n])/)?.slice(0) : null);
const lineOf = (src, d) => (d.span ? src.slice(0, d.span.start).split("\n").length : 0);
/** Findings keyed by code and source line: no edit here adds or removes a line before the pasted one. */
const findings = (src) => {
  const out = new Map();
  for (const d of [...compile(src).diagnostics, ...lint(src)]) { const k = `${d.code}@${lineOf(src, d)}`; out.set(k, { code: d.code, line: lineOf(src, d), n: (out.get(k)?.n ?? 0) + 1, msg: d.message }); }
  return out;
};
const gained = (a, b) => [...b].filter(([k, v]) => v.n > (a.get(k)?.n ?? 0)).map(([, v]) => v);
const codes = (m) => JSON.stringify([...m.values()].map((v) => `${v.code}:${v.n}`).sort());
const MOVERS = new Set(["W_FURNITURE_WALL_COLLISION", "W_FURNITURE_OVERLAP", "W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED", "W_FIXTURE_WRONG_ROOM", "W_FIXTURE_FLOATING", "W_FIXTURE_BACK_TO_ROOM", "W_SEAT_FACING_WALL"]);
const pieces = (src) => new Map(resolvePlan(src).ir.elements.filter((f) => f.kind === "furniture").map((f) => [f.id, { x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h, rot: f.rotate ?? 0 }]));

function auditRepair(seed) {
  const m = model(seed, mode), base = render(m, 0), src = base.src;
  const before = findings(src);
  const r = repair(src), out = r.source;
  if (!r.changed) bump("unchanged"); else bump("changed");
  if ((out !== src) !== r.changed) hit("changed flag", seed);
  if (r.changed) {
    if (compile(out).errors.length) return hit("repair breaks compile", seed);
    const r2 = repair(out);
    if (r2.source !== out) hit("second run changes", seed);
    const after = findings(out);
    for (const v of gained(before, after)) hit(`new ${v.code}`, seed, v.msg);
    const a = src.split("\n"), b = out.split("\n");
    const moved = new Set(r.changes.map((c) => c.id));
    a.forEach((l, i) => { if (l !== b[i] && !moved.has(l.match(/id=(\w+)/)?.[1])) hit("edited another line", seed, l); });
    // A move must be provoked by something: remove-nothing control, read from the input's own findings.
    const cats = new Map(m.pieces.map((p) => [p.id, p.cat]));
    const text = [...before.values()].filter((v) => MOVERS.has(v.code)).map((v) => v.msg + " @" + a[v.line - 1]).join("\n");
    for (const c of r.changes) if (!new RegExp(`\\b(${c.id}|${cats.get(c.id)})\\b`).test(text)) hit(`moved an unaccused piece (${c.kind})`, seed, c.reason);
    for (const c of r.changes) if (c.kind === "moved" && near(c.from.x, c.to.x) && near(c.from.y, c.to.y)) hit("empty move", seed);
    for (const k of describe(src).keeps ?? []) { const g = (describe(out).keeps ?? [])[0]; if (k.holds && !g?.holds) hit("hard keep broken", seed, JSON.stringify(r.changes.map((c) => c.reason)) + JSON.stringify(r.unresolved)); }
    if (m.keeps.length) bump("with keep");
  }
  const after = findings(out), bl = out.split("\n");
  const noted = r.unresolved.map((u) => u.id + " " + u.reason).join("\n");
  const movedIds = new Set(r.changes.map((c) => c.id));
  for (const v of after.values()) if (MOVERS.has(v.code)) { const id = bl[v.line - 1].match(/furniture .*?id=(\w+)/)?.[1]; if (v.code === "W_SEAT_FACING_WALL" && !movedIds.has(id)) continue; if (id ? !new RegExp(`\\b${id}\\b`).test(noted) : !r.unresolved.length) hit(`silent leftover ${v.code}`, seed, v.msg); }
  const tie = (x) => x.changes.some((c) => /by edge order|written first|by the smallest wall id/.test(c.reason)) || x.unresolved.some((u) => /cycle/.test(u.reason));
  const pb = pieces(out), pi = pieces(src);
  for (const op of [1 + (seed % 3), 4 + (seed % 4)]) {
    const t = render(m, op), bt = findings(t.src);
    if (codes(bt) !== codes(before)) { bump("turned input reads differently"); if (verbose) console.log("input differs", op, codes(before), codes(bt)); continue; }
    const pt = pieces(t.src);
    const same = (p, q) => [...p].every(([id, f]) => { const g = q.get(id), b = t.box(f); return g && near(b[0], g.x) && near(b[1], g.y); });
    if (!same(pi, pt)) { bump("turned input placed differently"); continue; }
    bump("turned pairs");
    const rt = repair(t.src);
    const label = op < 4 ? "rotated" : "mirrored";
    if (rt.changed !== r.changed || !same(pb, pieces(rt.source))) { if (tie(r) || tie(rt)) bump(`differs by a stated tie (${label})`); else hit(`${label} answer differs`, seed, `op ${op} ` + JSON.stringify(r.changes.map((c) => [c.id, c.from, c.to, c.reason])) + "\n   " + JSON.stringify(rt.changes.map((c) => [c.id, c.from, c.to, c.reason]))+ "\n   " + JSON.stringify(r.unresolved) + "\n   " + JSON.stringify(rt.unresolved)); }
    else if (r.unresolved.length !== rt.unresolved.length) hit(`${label} notes differ`, seed, `op ${op}`+ JSON.stringify(r.unresolved.map((u) => u.id + u.reason)) + "\n   " + JSON.stringify(rt.unresolved.map((u) => u.id + u.reason)));
  }
}

const CODES = ["W_ROOM_UNREACHABLE", "W_BEDROOM_NO_WINDOW", "W_NO_ENTRANCE", "W_BATH_VIA_BEDROOM"];
const paste = (src, s, text) => { const at = s.insertAt ?? src.lastIndexOf("}"); return src.slice(0, at) + "  " + text + "\n" + src.slice(at); };
const target = (src, v) => `${v.code}|${v.code === "W_NO_ENTRANCE" ? "" : src.split("\n")[v.line - 1]?.match(/room id=(\w+)/)?.[1]}`;
const openingAt = (src) => resolvePlan(src).ir.elements.filter((e) => e.kind === "door" || e.kind === "window").map((o) => [o.at.x, o.at.y]);
function auditSuggest(seed) {
  const m = model(seed, mode), base = render(m, 0), src = base.src;
  const before = findings(src);
  const reach = (k) => k.replace("W_ROOM_DISCONNECTED", "W_ROOM_UNREACHABLE");
  const want = new Set([...before.values()].filter((v) => CODES.includes(v.code) || v.code === "W_ROOM_DISCONNECTED").map((v) => reach(target(src, v))));
  let partial = false;
  const sug = suggestTopology(src, {}, () => { partial = true; });
  if (partial) bump("incomplete");
  bump("suggestions", sug.length); if (sug.length) bump("plans with suggestions");
  const seen = new Set(), where = new Map();
  for (const s of sug) {
    const key = `${s.code}|${s.code === "W_NO_ENTRANCE" ? "" : s.roomId}`;
    seen.add(key);
    if (!want.has(key)) hit(`suggests for no warning ${s.code}`, seed, key);
    const old = new Set(openingAt(src).map(String)), at = [];
    s.candidates.forEach((c, i) => {
      bump("candidates");
      const ed = paste(src, s, c.insertText);
      if (compile(ed).errors.length) return hit("paste does not compile", seed, c.insertText);
      const after = findings(ed);
      if ([...after.values()].some((v) => reach(target(ed, v)) === key)) hit(`paste leaves ${s.code}`, seed, c.insertText);
      const line = ed.split("\n").length - 2;
      const g = gained(before, after);
      for (const v of g) if (s.code === "W_NO_ENTRANCE" && ["W_ROOM_UNREACHABLE", "W_BATH_VIA_BEDROOM", "W_ROOM_VIA_PRIVATE"].includes(v.code)) bump(`entrance exposes ${v.code}`); else hit(`${i ? "later" : "first"} choice adds ${v.code}`, seed, c.insertText + " :: " + v.msg);
      at.push(openingAt(ed).find((p) => !old.has(String(p))));
    });
    where.set(key, at);
  }
  for (const k of want) if (!seen.has(k)) bump(`warned, nothing suggested ${k.split("|")[0]}`);
  // Follow the first choice until nothing is offered.
  let cur = src, steps = seed % 4 ? 11 : 0;
  for (; steps < 10; steps++) { const s = suggestTopology(cur)[0]; if (!s) break; cur = paste(cur, s, s.candidates[0].insertText); if (compile(cur).errors.length) { hit("chain breaks compile", seed); break; } }
  if (steps === 10) hit("chain never ends", seed);
  // Together
  if (sug.length > 1) { let all = src; for (const s of sug) all = paste(all, s, s.candidates[0].insertText); const c = compile(all); if (c.errors.length) hit("first choices together do not compile", seed, c.errors[0].message); }
  for (const op of [seed % 2 ? 1 + ((seed >> 1) % 3) : 4 + ((seed >> 1) % 4)]) {
    const t = render(m, op);
    if (codes(findings(t.src)) !== codes(before)) { bump("turned input reads differently"); if (verbose) console.log("input differs", op, codes(before), codes(findings(t.src))); continue; }
    bump("turned pairs");
    const label = op < 4 ? "rotated" : "mirrored";
    const ts = suggestTopology(t.src);
    const tk = new Map(ts.map((s) => [`${s.code}|${s.code === "W_NO_ENTRANCE" ? "" : s.roomId}`, s]));
    for (const k of new Set([...seen, ...tk.keys()])) {
      if (!seen.has(k) || !tk.has(k)) { hit(`${label}: offered on one side only`, seed, `op ${op} ${k}`); continue; }
      const s = tk.get(k), old = new Set(openingAt(t.src).map(String));
      const got = s.candidates.map((c) => openingAt(paste(t.src, s, c.insertText)).find((p) => !old.has(String(p))));
      const exp = where.get(k).map((p) => p && t.pt(p));
      const str = (l) => l.map((p) => p?.map((v) => Math.round(v)).join());
      const a = str(exp), b = str(got);
      if (a.join(";") === b.join(";")) continue;
      const na = exp.map(String);
      if ([...a].sort().join(";") === [...b].sort().join(";")) hit(`${label}: same choices, other order`, seed, `op ${op} ${k} ${a} / ${b}`);
      else if (a.length !== b.length) hit(`${label}: other number of choices`, seed, `op ${op} ${k} ${a.join(" ")} / ${b.join(" ")}`);
      else hit(`${label}: other positions`, seed, `op ${op} ${k} ${a.join(" ")} / ${b.join(" ")}`);
    }
  }
}
const t0 = Date.now();
for (let s = +from; s < +to; s++) {
  const errs = compile(render(model(s, mode)).src).errors;
  if (errs.length) { bump("invalid"); if (verbose) console.log(errs[0].message, render(model(s, mode)).src); continue; }
  bump("plans");
  (mode === "repair" ? auditRepair : auditSuggest)(s);
}
console.log(JSON.stringify({ mode, from, to, count, hits }));
console.error(mode, from, to, Math.round((Date.now() - t0) / 1000) + "s");
