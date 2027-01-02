// node report/extra.mjs <from> <to> [v] : is the answer `repair` gave, or the refusal it printed, right in the finished plan?
import { model, render } from "./gen.mjs";
import { compile, lint, repair, resolvePlan } from "./.lib.mjs";
const [, , from, to, v] = process.argv;
const count = {}, hits = {};
const hit = (k, s, n) => { (hits[k] ??= { n: 0, seeds: [] }).n++; if (hits[k].seeds.length < 12) hits[k].seeds.push(s); if (v) console.log(k, s, n); };
const bump = (k) => (count[k] = (count[k] ?? 0) + 1);
const M = /^W_(FURNITURE_(WALL_COLLISION|OVERLAP)|DOORWAY_BLOCKED|SWING_OBSTRUCTED|FIXTURE_(WRONG_ROOM|FLOATING|BACK_TO_ROOM)|PATH_TOO_NARROW|ROOM_NO_CLEAR_PATH|EXIT_APPROACH_BLOCKED|KEEP_VIOLATED)$/;
const tally = (s) => { const o = new Map(); for (const d of [...compile(s).diagnostics, ...lint(s)]) if (M.test(d.code)) { const k = `${d.code}@${d.span ? s.slice(0, d.span.start).split("\n").length : 0}`; o.set(k, (o.get(k) ?? 0) + 1); } return o; };
const sum = (t) => [...t.values()].reduce((a, b) => a + b, 0);
const gained = (a, b) => [...b].some(([k, n]) => n > (a.get(k) ?? 0));
const furn = (s) => new Map(resolvePlan(s).ir.elements.filter((f) => f.kind === "furniture").map((f) => [f.id, f]));
const over = (a, b) => Math.min(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) > 1;
const R = (f) => ({ x: f.at.x, y: f.at.y, w: f.size.w, h: f.size.h });
/** The source with one piece at an absolute position; null when its statement is not a plain `at`. */
const inside = (m, f, p) => p.x >= -0.01 && p.y >= -0.01 && p.x + f.w <= m.W + 0.01 && p.y + f.h <= m.H + 0.01;
const put = (s, id, p) => { const re = new RegExp(`(furniture \\w+ id=${id} at )\\([^)]*\\)`); return re.test(s) ? s.replace(re, `$1(${p.x},${p.y})`) : null; };
const exits = (f, o) => [{ x: o.x - f.w, y: f.y }, { x: o.x + o.w, y: f.y }, { x: f.x, y: o.y - f.h }, { x: f.x, y: o.y + o.h }].map((p) => ({ ...p, d: Math.abs(p.x - f.x) + Math.abs(p.y - f.y) })).sort((a, b) => a.d - b.d);
for (let s = +from; s < +to; s++) {
  const m = model(s, "repair"), { src } = render(m);
  if (compile(src).errors.length) continue;
  bump("plans");
  const r = repair(src), out = r.source, tb = tally(src), ta = tally(out), fo = furn(out);
  for (const u of r.unresolved) {
    const mv = u.reason.match(/^moving it to \(([-\d.]+),([-\d.]+)\) would (.*?), which/);
    if (mv) {
      bump("refused moves");
      const t = put(out, u.id, { x: +mv[1], y: +mv[2] });
      if (t) { const tt = tally(t); if (!gained(ta, tt) && sum(tt) < sum(ta)) hit("refused, yet the move alone is clean and clears a warning", s, `${u.id} ${u.reason}`); }
    }
    if (/swap W and H/.test(u.reason)) {
      bump("swap advice");
      const line = new RegExp(`(furniture \\w+ id=${u.id} .*?size )([\\d.]+)x([\\d.]+)`), sw = out.replace(line, "$1$3x$2");
      if (sw !== out) { const again = repair(sw); const n = out.slice(0, out.search(line)).split("\n").length; const bad = compile(again.source).errors.length || [...tally(again.source).keys()].some((k) => k === `W_FIXTURE_BACK_TO_ROOM@${n}`); if (bad) hit("swap advice followed, back still to the room", s, u.id + again.unresolved.map((x) => x.reason)); }
    }
    if (/cycles between/.test(u.reason)) {
      bump("cycle notes");
      const at = furn(src).get(u.id), now = fo.get(u.id);
      if (at && now && (at.at.x !== now.at.x || at.at.y !== now.at.y)) {
        bump("cycle notes on a moved piece");
        const back = put(out, u.id, at.at); if (back) { const tt = tally(back); if (!gained(ta, tt) && sum(tt) < sum(ta)) hit("parked where it is worse than where it was written", s, u.reason); }
        const pos = [...u.reason.matchAll(/\(([-\d.]+),([-\d.]+)\)/g)].map((x) => ({ x: +x[1], y: +x[2] }));
        const scores = pos.map((p) => put(out, u.id, p)).filter(Boolean).map((t) => sum(tally(t)));
        if (scores.length && Math.min(...scores) < sum(ta)) hit("another position of its own cycle has fewer warnings", s, `${u.reason.slice(0, 120)} now ${sum(ta)} others ${scores}`);
      }
    }
  }
  for (const u of r.unresolved) if (/fixpoint ended/.test(u.reason)) {
    bump("fixpoint notes");
    const again = repair(out).unresolved.filter((x) => x.id === u.id).map((x) => x.reason);
    if (again.length && !again.includes(u.reason)) hit("note says the fixpoint ended, a second run names the reason", s, `${u.id} ${again[0]}`);
  }
  const list = [...fo.values()];
  for (const c of r.changes) if (c.reason === "separated from an overlapping piece") {
    const f = { ...R(fo.get(c.id)), ...c.from }, o = list.filter((g) => g.id !== c.id).map(R).find((g) => over(f, g));
    if (!o) continue;
    bump("plain separations");
    const went = Math.abs(c.to.x - c.from.x) + Math.abs(c.to.y - c.from.y);
    for (const e of exits(f, o)) if (e.d < went - (m.grid || 1)) { const t = inside(m, f, e) && put(out, c.id, e); if (t && !gained(ta, tally(t))) { hit("separated the long way round", s, `${c.id} went ${went}, ${e.d} was clean: (${e.x},${e.y})`); break; } }
  }
  for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) if (over(R(list[i]), R(list[j])) && ta.size && !/rug/.test(list[i].category + list[j].category)) {
    bump("overlaps left"); const b = list[i];
    for (const e of exits(R(b), R(list[j]))) { const t = inside(m, R(b), e) && put(out, b.id, e); if (t) { const tt = tally(t); if (!gained(ta, tt) && sum(tt) < sum(ta)) { hit("overlap left, yet one straight move clears it", s, `${b.id} → (${e.x},${e.y}) ` + r.unresolved.filter((u) => u.id === b.id).map((u) => u.reason)); break; } } }
  }
}
console.log(JSON.stringify({ mode: "extra", from, to, count, hits }));
