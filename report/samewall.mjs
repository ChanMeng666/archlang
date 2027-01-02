// node report/samewall.mjs <from> <to> : the first choice meets furniture, a leaf or a wall. Is another spot on the SAME wall, between the same rooms, clean?
import { model, render } from "./gen.mjs";
import { compile, lint, resolvePlan, suggestTopology } from "./.lib.mjs";
const PHYS = /^W_(SWING_OBSTRUCTED|DOORWAY_BLOCKED|OPENING_AT_JUNCTION|EXIT_APPROACH_BLOCKED|LEAF_ACROSS_DOORWAY|DOOR_NEAR_CORNER|PATH_TOO_NARROW)$/;
const tally = (s) => { const o = new Map(); for (const d of [...compile(s).diagnostics, ...lint(s)]) if (PHYS.test(d.code)) { const k = `${d.code}@${d.span ? s.slice(0, d.span.start).split("\n").length : 0}`; o.set(k, (o.get(k) ?? 0) + 1); } return o; };
const gains = (a, b) => [...new Set([...b].filter(([k, n]) => n > (a.get(k) ?? 0)).map(([k]) => k.split("@")[0]))];
const paste = (src, t) => { const i = src.lastIndexOf("}"); return src.slice(0, i) + "  " + t + "\n" + src.slice(i); };
const n = {}, show = {}; let s = +process.argv[2]; const end = Date.now() + 52000;
for (; s < +process.argv[3] && Date.now() < end; s++) {
  const m = model(s, "suggest"), { src } = render(m); if (compile(src).errors.length) continue;
  const before = tally(src);
  for (const x of suggestTopology(src)) {
    const c = x.candidates[0], ed = paste(src, c.insertText), g = gains(before, tally(ed)); n.all = (n.all ?? 0) + 1;
    if (!g.length) continue;
    const old = new Set(resolvePlan(src).ir.elements.filter((e) => /door|window/.test(e.kind)).map((e) => String([e.at.x, e.at.y])));
    const o = resolvePlan(ed).ir.elements.find((e) => /door|window/.test(e.kind) && !old.has(String([e.at.x, e.at.y])));
    if (!o) continue;
    const vert = o.host.a.x === o.host.b.x, q = m.rooms.find((r) => r.id === x.roomId), to = m.rooms.find((r) => c.rationale.includes(`to "${r.id}"`));
    const lo = Math.max(vert ? q.y : q.x, to ? (vert ? to.y : to.x) : 0), hi = Math.min(vert ? q.y + q.h : q.x + q.w, to ? (vert ? to.y + to.h : to.x + to.w) : 1e9);
    let found; for (let t = lo + o.width / 2 + 50; t <= hi - o.width / 2 - 50 && !found; t += 50) for (const h of o.kind === "door" ? [" hinge left", " hinge right"] : [""]) { const e2 = paste(src, `${o.kind} at (${vert ? [o.at.x, t] : [t, o.at.y]}) width ${o.width} wall ${to ? "partition" : "exterior"}${h}`); if (!compile(e2).errors.length && !gains(before, tally(e2)).length) { found = `${t}${h}`; break; } }
    for (const k of g) { const e = (n[k] ??= { first: 0, clean: 0 }); e.first++; if (found) { e.clean++; (show[k] ??= []).push(`${s}:${x.code}:${found}`); } }
  }
}
console.log("up to", s, JSON.stringify(n), JSON.stringify(Object.fromEntries(Object.entries(show).map(([k, l]) => [k, l.slice(0, 5)]))));
